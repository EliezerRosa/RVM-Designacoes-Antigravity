-- ============================================================================
-- Fase 6 — Transversais (Quadro de Anúncios com anexos PDF, Log Consolidado
--          de Atividade Congregacional e Acesso Somente-Leitura por Código
--          de Circuito do SC com expiração e hash SHA-256)
-- ============================================================================
-- Padrão: Expand-and-Bridge (100% ADITIVO — zero DROP, zero alteração no motor
--         M-0..M-12 e zero alteração na UI 1).
--
-- Alterações:
--   1. Tabela `public.congregation_announcements` + bucket Storage privado
--      `congregation-announcements` (PDF/imagens até 5 MB)
--   2. Tabela `public.circuit_overseer_access_codes` (hash SHA-256, prefixo
--      mascarado, expiração e revogação instantânea)
--   3. 8 novas RPCs SECURITY DEFINER fail-closed:
--      - announcements_list(p_include_archived, p_category)
--      - announcements_upsert(...)
--      - announcements_archive(p_id, p_archived)
--      - congregation_get_activity_log(p_days_back, p_category, p_limit)
--      - co_access_list_codes()
--      - co_access_create_code(p_label, p_valid_days)
--      - co_access_revoke_code(p_id)
--      - co_access_validate_snapshot(p_code)
-- ============================================================================

-- 1. QUADRO DE ANÚNCIOS CONGREGACIONAL
CREATE TABLE IF NOT EXISTS public.congregation_announcements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    title text NOT NULL,
    body text NOT NULL DEFAULT '',
    category text NOT NULL DEFAULT 'general'
        CHECK (category IN ('general', 'field_service', 'meetings', 'assembly', 'maintenance', 'elders')),
    audience text NOT NULL DEFAULT 'all'
        CHECK (audience IN ('all', 'publishers', 'elders_ms', 'elders')),
    pinned boolean NOT NULL DEFAULT false,
    published_at timestamptz NOT NULL DEFAULT now(),
    expires_at date NULL,
    attachment_name text NULL,
    attachment_url text NULL,
    attachment_storage_path text NULL,
    attachment_mime text NULL,
    attachment_size_bytes integer NULL,
    is_archived boolean NOT NULL DEFAULT false,
    created_by text NULL,
    updated_by text NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_congregation_announcements_active
    ON public.congregation_announcements (congregation_id, is_archived, pinned DESC, published_at DESC);

ALTER TABLE public.congregation_announcements ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'congregation_announcements'
          AND policyname = 'congregation_announcements_read_auth'
    ) THEN
        CREATE POLICY congregation_announcements_read_auth
            ON public.congregation_announcements
            FOR SELECT
            TO authenticated
            USING (
                NOT is_archived
                AND (expires_at IS NULL OR expires_at >= current_date)
                AND audience IN ('all', 'publishers')
            );
    END IF;
END $$;

-- Bucket privado de Storage para anexos PDF/imagens do Quadro de Anúncios (5 MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'congregation-announcements',
    'congregation-announcements',
    false,
    5242880,
    ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'storage'
          AND tablename = 'objects'
          AND policyname = 'announcements_storage_read_auth'
    ) THEN
        CREATE POLICY announcements_storage_read_auth
            ON storage.objects
            FOR SELECT
            TO authenticated
            USING (bucket_id = 'congregation-announcements');
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'storage'
          AND tablename = 'objects'
          AND policyname = 'announcements_storage_write_board'
    ) THEN
        CREATE POLICY announcements_storage_write_board
            ON storage.objects
            FOR INSERT
            TO authenticated
            WITH CHECK (
                bucket_id = 'congregation-announcements'
                AND (
                    public.is_admin()
                    OR public.has_effective_capability('congregation.information_board')
                    OR public.has_effective_capability('congregation.admin')
                )
            );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'storage'
          AND tablename = 'objects'
          AND policyname = 'announcements_storage_delete_board'
    ) THEN
        CREATE POLICY announcements_storage_delete_board
            ON storage.objects
            FOR DELETE
            TO authenticated
            USING (
                bucket_id = 'congregation-announcements'
                AND (
                    public.is_admin()
                    OR public.has_effective_capability('congregation.information_board')
                    OR public.has_effective_capability('congregation.admin')
                )
            );
    END IF;
END $$;

-- 2. CÓDIGOS DE ACESSO SOMENTE-LEITURA DO SUPERINTENDENTE DE CIRCUITO (SC)
CREATE TABLE IF NOT EXISTS public.circuit_overseer_access_codes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    label text NOT NULL,
    code_prefix text NOT NULL,
    code_hash text NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz NULL,
    revoked_by text NULL,
    last_accessed_at timestamptz NULL,
    access_count integer NOT NULL DEFAULT 0,
    created_by text NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_co_access_codes_cong_expires
    ON public.circuit_overseer_access_codes (congregation_id, expires_at DESC);

ALTER TABLE public.circuit_overseer_access_codes ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- RPC 1: announcements_list
-- ============================================================================
CREATE OR REPLACE FUNCTION public.announcements_list(
    p_include_archived boolean DEFAULT false,
    p_category text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub_id text;
    v_actor_cond text := '';
    v_can_manage boolean := false;
    v_can_see_elders boolean := false;
    v_can_see_elders_ms boolean := false;
    v_rows jsonb;
BEGIN
    IF current_user IN ('postgres', 'service_role', 'supabase_admin') THEN
        v_can_manage := true;
        v_can_see_elders := true;
        v_can_see_elders_ms := true;
    ELSE
        IF auth.uid() IS NULL THEN
            RAISE EXCEPTION 'Autenticação obrigatória para ler o Quadro de Anúncios.' USING ERRCODE = '42501';
        END IF;

        v_can_manage := public.is_admin()
            OR public.has_effective_capability('congregation.information_board')
            OR public.has_effective_capability('congregation.admin');

        SELECT p.publisher_id INTO v_actor_pub_id
        FROM public.profiles p
        WHERE p.id = auth.uid();

        IF v_actor_pub_id IS NOT NULL THEN
            SELECT coalesce(pub.data ->> 'condition', '') INTO v_actor_cond
            FROM public.publishers pub
            WHERE pub.id = v_actor_pub_id;
        END IF;

        v_can_see_elders := v_can_manage OR v_actor_cond = 'Ancião';
        v_can_see_elders_ms := v_can_see_elders OR v_actor_cond = 'Servo Ministerial';
    END IF;

    SELECT coalesce(
        jsonb_agg(
            jsonb_build_object(
                'id', a.id,
                'title', a.title,
                'body', a.body,
                'category', a.category,
                'audience', a.audience,
                'pinned', a.pinned,
                'publishedAt', a.published_at,
                'expiresAt', a.expires_at,
                'attachmentName', a.attachment_name,
                'attachmentUrl', a.attachment_url,
                'attachmentStoragePath', a.attachment_storage_path,
                'attachmentMime', a.attachment_mime,
                'attachmentSizeBytes', a.attachment_size_bytes,
                'isArchived', a.is_archived,
                'isExpired', (a.expires_at IS NOT NULL AND a.expires_at < current_date),
                'createdBy', a.created_by,
                'updatedAt', a.updated_at
            )
            ORDER BY a.is_archived ASC, a.pinned DESC, a.published_at DESC
        ),
        '[]'::jsonb
    )
    INTO v_rows
    FROM public.congregation_announcements a
    WHERE a.congregation_id = v_cong_id
      AND (p_category IS NULL OR a.category = p_category)
      AND (
          (p_include_archived AND v_can_manage)
          OR (NOT a.is_archived AND (a.expires_at IS NULL OR a.expires_at >= current_date))
      )
      AND (
          a.audience IN ('all', 'publishers')
          OR (a.audience = 'elders_ms' AND v_can_see_elders_ms)
          OR (a.audience = 'elders' AND v_can_see_elders)
      );

    RETURN jsonb_build_object(
        'canManage', v_can_manage,
        'rows', v_rows
    );
END;
$function$;

-- ============================================================================
-- RPC 2: announcements_upsert
-- ============================================================================
CREATE OR REPLACE FUNCTION public.announcements_upsert(
    p_title text,
    p_body text DEFAULT '',
    p_category text DEFAULT 'general',
    p_audience text DEFAULT 'all',
    p_pinned boolean DEFAULT false,
    p_expires_at date DEFAULT NULL,
    p_attachment_name text DEFAULT NULL,
    p_attachment_url text DEFAULT NULL,
    p_attachment_storage_path text DEFAULT NULL,
    p_attachment_mime text DEFAULT NULL,
    p_attachment_size_bytes integer DEFAULT NULL,
    p_is_archived boolean DEFAULT false,
    p_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_title text := trim(coalesce(p_title, ''));
    v_actor_label text := 'Sistema';
    v_id uuid;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        IF NOT public.is_admin()
           AND NOT public.has_effective_capability('congregation.information_board')
           AND NOT public.has_effective_capability('congregation.admin')
        THEN
            PERFORM public.assert_capability('congregation.information_board', 'announcement.upsert', coalesce(p_id::text, v_title));
        END IF;

        SELECT coalesce(p.full_name, p.email, auth.uid()::text)
        INTO v_actor_label
        FROM public.profiles p
        WHERE p.id = auth.uid();
    END IF;

    IF v_title = '' THEN
        RAISE EXCEPTION 'Título do anúncio é obrigatório.' USING ERRCODE = '22023';
    END IF;

    IF coalesce(p_category, 'general') NOT IN ('general', 'field_service', 'meetings', 'assembly', 'maintenance', 'elders') THEN
        RAISE EXCEPTION 'Categoria de anúncio inválida: %', p_category USING ERRCODE = '22023';
    END IF;

    IF coalesce(p_audience, 'all') NOT IN ('all', 'publishers', 'elders_ms', 'elders') THEN
        RAISE EXCEPTION 'Público-alvo inválido: %', p_audience USING ERRCODE = '22023';
    END IF;

    IF p_attachment_url IS NOT NULL AND trim(p_attachment_url) <> ''
       AND trim(p_attachment_url) !~* '^https?://'
    THEN
        RAISE EXCEPTION 'URL de anexo deve iniciar com http:// ou https://.' USING ERRCODE = '22023';
    END IF;

    IF p_id IS NOT NULL THEN
        UPDATE public.congregation_announcements
        SET title = v_title,
            body = coalesce(p_body, ''),
            category = coalesce(p_category, 'general'),
            audience = coalesce(p_audience, 'all'),
            pinned = coalesce(p_pinned, false),
            expires_at = p_expires_at,
            attachment_name = nullif(trim(coalesce(p_attachment_name, '')), ''),
            attachment_url = nullif(trim(coalesce(p_attachment_url, '')), ''),
            attachment_storage_path = nullif(trim(coalesce(p_attachment_storage_path, '')), ''),
            attachment_mime = nullif(trim(coalesce(p_attachment_mime, '')), ''),
            attachment_size_bytes = p_attachment_size_bytes,
            is_archived = coalesce(p_is_archived, false),
            updated_by = v_actor_label,
            updated_at = now()
        WHERE id = p_id AND congregation_id = v_cong_id
        RETURNING id INTO v_id;
    END IF;

    IF v_id IS NULL THEN
        INSERT INTO public.congregation_announcements (
            congregation_id, title, body, category, audience, pinned, expires_at,
            attachment_name, attachment_url, attachment_storage_path, attachment_mime,
            attachment_size_bytes, is_archived, created_by, updated_by
        )
        VALUES (
            v_cong_id,
            v_title,
            coalesce(p_body, ''),
            coalesce(p_category, 'general'),
            coalesce(p_audience, 'all'),
            coalesce(p_pinned, false),
            p_expires_at,
            nullif(trim(coalesce(p_attachment_name, '')), ''),
            nullif(trim(coalesce(p_attachment_url, '')), ''),
            nullif(trim(coalesce(p_attachment_storage_path, '')), ''),
            nullif(trim(coalesce(p_attachment_mime, '')), ''),
            p_attachment_size_bytes,
            coalesce(p_is_archived, false),
            v_actor_label,
            v_actor_label
        )
        RETURNING id INTO v_id;
    END IF;

    RETURN jsonb_build_object(
        'id', v_id,
        'title', v_title,
        'category', coalesce(p_category, 'general'),
        'audience', coalesce(p_audience, 'all'),
        'pinned', coalesce(p_pinned, false),
        'isArchived', coalesce(p_is_archived, false)
    );
END;
$function$;

-- ============================================================================
-- RPC 3: announcements_archive
-- ============================================================================
CREATE OR REPLACE FUNCTION public.announcements_archive(
    p_id uuid,
    p_archived boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_label text := 'Sistema';
    v_title text;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        IF NOT public.is_admin()
           AND NOT public.has_effective_capability('congregation.information_board')
           AND NOT public.has_effective_capability('congregation.admin')
        THEN
            PERFORM public.assert_capability('congregation.information_board', 'announcement.archive', p_id::text);
        END IF;

        SELECT coalesce(p.full_name, p.email, auth.uid()::text)
        INTO v_actor_label
        FROM public.profiles p
        WHERE p.id = auth.uid();
    END IF;

    UPDATE public.congregation_announcements
    SET is_archived = coalesce(p_archived, true),
        updated_by = v_actor_label,
        updated_at = now()
    WHERE id = p_id AND congregation_id = v_cong_id
    RETURNING title INTO v_title;

    IF v_title IS NULL THEN
        RAISE EXCEPTION 'Anúncio não encontrado.' USING ERRCODE = 'P0002';
    END IF;

    RETURN jsonb_build_object(
        'id', p_id,
        'title', v_title,
        'isArchived', coalesce(p_archived, true)
    );
END;
$function$;

-- ============================================================================
-- RPC 4: congregation_get_activity_log (Log Consolidado de Atividade)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.congregation_get_activity_log(
    p_days_back integer DEFAULT 30,
    p_category text DEFAULT NULL,
    p_limit integer DEFAULT 150
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_days integer := greatest(1, least(coalesce(p_days_back, 30), 365));
    v_lim integer := greatest(10, least(coalesce(p_limit, 150), 500));
    v_cutoff timestamptz := now() - make_interval(days => v_days);
    v_items jsonb;
    v_by_cat jsonb;
    v_total integer := 0;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('congregation.view_all')
       AND NOT public.has_effective_capability('congregation.admin')
    THEN
        RAISE EXCEPTION 'Acesso negado ao Log Consolidado de Atividade.' USING ERRCODE = '42501';
    END IF;

    WITH unified AS (
        -- 1. Interações operacionais e notificações (`activity_logs`)
        SELECT
            'act:' || al.id::text AS id,
            al.created_at AS occurred_at,
            CASE
                WHEN al.type = 'CO_CODE_ACCESS' THEN 'co_access'
                WHEN al.type IN ('CONFIRMATION', 'REFUSAL') THEN 'midweek'
                ELSE 'messaging'
            END AS category,
            coalesce(al.type, 'EVENT') AS action,
            coalesce(nullif(al.publisher_name, ''), 'Sistema') AS actor_label,
            coalesce(nullif(al.details, ''), al.type) AS summary,
            coalesce(al.status, 'OK') AS status,
            'activity_logs'::text AS source_table
        FROM public.activity_logs al
        WHERE al.created_at >= v_cutoff

        UNION ALL

        -- 2. Auditoria de alterações estruturais (`audit_log`, sem dados sensíveis)
        SELECT
            'aud:' || au.id::text AS id,
            au.changed_at AS occurred_at,
            CASE
                WHEN au.table_name IN ('workbook_parts', 'workbook_batches') THEN 'midweek'
                WHEN au.table_name = 'publishers' THEN 'publishers'
                WHEN au.table_name = 'notifications' THEN 'messaging'
                ELSE 'system'
            END AS category,
            au.table_name || ':' || au.operation AS action,
            coalesce(
                au.new_data ->> 'name',
                au.new_data ->> 'resolved_publisher_name',
                au.old_data ->> 'name',
                'Operação BD'
            ) AS actor_label,
            au.operation || ' em ' || au.table_name ||
            CASE
                WHEN coalesce(au.new_data ->> 'tipo_parte', '') <> ''
                    THEN ' (' || (au.new_data ->> 'tipo_parte') || ' · ' || coalesce(au.new_data ->> 'week_id', '') || ')'
                WHEN coalesce(au.new_data ->> 'name', '') <> ''
                    THEN ' (' || (au.new_data ->> 'name') || ')'
                ELSE ' (id ' || left(coalesce(au.record_id, ''), 12) || ')'
            END AS summary,
            au.operation AS status,
            'audit_log'::text AS source_table
        FROM public.audit_log au
        WHERE au.changed_at >= v_cutoff

        UNION ALL

        -- 3. Decisões e substituições auditáveis DAV (`assignment_explanations`)
        SELECT
            'exp:' || ae.id::text AS id,
            ae.created_at AS occurred_at,
            'midweek'::text AS category,
            coalesce(ae.decision_source, 'dav') AS action,
            coalesce(ae.created_by, 'Motor/DAV') AS actor_label,
            coalesce(ae.summary_pt, 'Explicação de designação registrada') AS summary,
            coalesce(ae.derived_state, 'RECORDED') AS status,
            'assignment_explanations'::text AS source_table
        FROM public.assignment_explanations ae
        WHERE ae.congregation_id = v_cong_id
          AND ae.created_at >= v_cutoff

        UNION ALL

        -- 4. Fechamentos mensais da Secretaria (`month_closures`)
        SELECT
            'cls:' || mc.id::text AS id,
            coalesce(mc.updated_at, mc.created_at) AS occurred_at,
            'secretariat'::text AS category,
            'month_closure:' || mc.status AS action,
            coalesce(mc.closed_by, 'Secretaria') AS actor_label,
            'Mês ' || lpad(mc.reference_month::text, 2, '0') || '/' || mc.reference_year::text ||
            ' — status ' || mc.status || coalesce(' · ' || nullif(mc.notes, ''), '') AS summary,
            mc.status AS status,
            'month_closures'::text AS source_table
        FROM public.month_closures mc
        WHERE mc.congregation_id = v_cong_id
          AND coalesce(mc.updated_at, mc.created_at) >= v_cutoff

        UNION ALL

        -- 5. Retiradas e devoluções de Territórios (`territory_records`)
        SELECT
            'ter:' || tr.id::text AS id,
            coalesce(tr.updated_at, tr.created_at) AS occurred_at,
            'territories'::text AS category,
            CASE WHEN tr.returned_at IS NOT NULL THEN 'territory_return' ELSE 'territory_checkout' END AS action,
            coalesce(pub.data ->> 'name', tr.created_by, 'Territórios') AS actor_label,
            'Território nº ' || coalesce(t.number, '?') ||
            CASE
                WHEN tr.returned_at IS NOT NULL THEN ' devolvido em ' || tr.returned_at::text
                ELSE ' retirado em ' || tr.checked_out_at::text || ' (prazo ' || tr.due_at::text || ')'
            END AS summary,
            CASE WHEN tr.returned_at IS NOT NULL THEN 'RETURNED' ELSE 'CHECKED_OUT' END AS status,
            'territory_records'::text AS source_table
        FROM public.territory_records tr
        LEFT JOIN public.territories t ON t.id = tr.territory_id
        LEFT JOIN public.publishers pub ON pub.id = tr.publisher_id
        WHERE tr.congregation_id = v_cong_id
          AND coalesce(tr.updated_at, tr.created_at) >= v_cutoff

        UNION ALL

        -- 6. Quadro de Anúncios (`congregation_announcements`)
        SELECT
            'ann:' || ca.id::text AS id,
            coalesce(ca.updated_at, ca.created_at) AS occurred_at,
            'announcements'::text AS category,
            CASE WHEN ca.is_archived THEN 'announcement_archived' ELSE 'announcement_published' END AS action,
            coalesce(ca.updated_by, ca.created_by, 'Quadro de Anúncios') AS actor_label,
            ca.title || ' [' || ca.category || ' / ' || ca.audience || ']' AS summary,
            CASE WHEN ca.is_archived THEN 'ARCHIVED' ELSE 'PUBLISHED' END AS status,
            'congregation_announcements'::text AS source_table
        FROM public.congregation_announcements ca
        WHERE ca.congregation_id = v_cong_id
          AND coalesce(ca.updated_at, ca.created_at) >= v_cutoff

        UNION ALL

        -- 7. Emissão/revogação de Códigos SC (`circuit_overseer_access_codes`)
        SELECT
            'co:' || co.id::text AS id,
            coalesce(co.revoked_at, co.created_at) AS occurred_at,
            'co_access'::text AS category,
            CASE WHEN co.revoked_at IS NOT NULL THEN 'co_code_revoked' ELSE 'co_code_created' END AS action,
            coalesce(co.revoked_by, co.created_by, 'Administração') AS actor_label,
            'Código SC ' || co.code_prefix || ' ("' || co.label || '")' AS summary,
            CASE WHEN co.revoked_at IS NOT NULL THEN 'REVOKED' ELSE 'CREATED' END AS status,
            'circuit_overseer_access_codes'::text AS source_table
        FROM public.circuit_overseer_access_codes co
        WHERE co.congregation_id = v_cong_id
          AND coalesce(co.revoked_at, co.created_at) >= v_cutoff
    ),
    filtered AS (
        SELECT *
        FROM unified
        WHERE p_category IS NULL OR p_category = '' OR category = p_category
    ),
    limited AS (
        SELECT *
        FROM filtered
        ORDER BY occurred_at DESC
        LIMIT v_lim
    )
    SELECT
        (SELECT count(*)::int FROM filtered),
        coalesce(
            (SELECT jsonb_object_agg(cat, cnt)
             FROM (SELECT category AS cat, count(*)::int AS cnt FROM unified GROUP BY category) s),
            '{}'::jsonb
        ),
        coalesce(
            (SELECT jsonb_agg(
                jsonb_build_object(
                    'id', l.id,
                    'occurredAt', l.occurred_at,
                    'category', l.category,
                    'action', l.action,
                    'actorLabel', l.actor_label,
                    'summary', l.summary,
                    'status', l.status,
                    'sourceTable', l.source_table
                )
                ORDER BY l.occurred_at DESC
            ) FROM limited l),
            '[]'::jsonb
        )
    INTO v_total, v_by_cat, v_items;

    RETURN jsonb_build_object(
        'daysBack', v_days,
        'total', coalesce(v_total, 0),
        'byCategory', v_by_cat,
        'items', v_items
    );
END;
$function$;

-- ============================================================================
-- RPC 5: co_access_list_codes
-- ============================================================================
CREATE OR REPLACE FUNCTION public.co_access_list_codes()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_rows jsonb;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('congregation.admin')
       AND NOT public.has_effective_capability('reports.field_service.enter')
    THEN
        RAISE EXCEPTION 'Acesso negado à gestão de Códigos do Superintendente de Circuito.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(
        jsonb_agg(
            jsonb_build_object(
                'id', c.id,
                'label', c.label,
                'codePrefix', c.code_prefix,
                'expiresAt', c.expires_at,
                'revokedAt', c.revoked_at,
                'revokedBy', c.revoked_by,
                'lastAccessedAt', c.last_accessed_at,
                'accessCount', c.access_count,
                'createdBy', c.created_by,
                'createdAt', c.created_at,
                'status', CASE
                    WHEN c.revoked_at IS NOT NULL THEN 'revoked'
                    WHEN c.expires_at <= now() THEN 'expired'
                    ELSE 'active'
                END
            )
            ORDER BY c.created_at DESC
        ),
        '[]'::jsonb
    )
    INTO v_rows
    FROM public.circuit_overseer_access_codes c
    WHERE c.congregation_id = v_cong_id;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

-- ============================================================================
-- RPC 6: co_access_create_code (gera código SC-XXXX-XXXX, armazena só SHA-256)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.co_access_create_code(
    p_label text,
    p_valid_days integer DEFAULT 14
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_label text := trim(coalesce(p_label, ''));
    v_days integer := greatest(1, least(coalesce(p_valid_days, 14), 60));
    v_alphabet text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
    v_bytes bytea := extensions.gen_random_bytes(8);
    v_raw text := '';
    v_i integer;
    v_code text;
    v_prefix text;
    v_hash text;
    v_expires timestamptz := now() + make_interval(days => v_days);
    v_actor_label text := 'Sistema';
    v_id uuid;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        IF NOT public.is_admin()
           AND NOT public.has_effective_capability('congregation.admin')
        THEN
            PERFORM public.assert_capability('congregation.admin', 'coAccess.createCode', v_label);
        END IF;

        SELECT coalesce(p.full_name, p.email, auth.uid()::text)
        INTO v_actor_label
        FROM public.profiles p
        WHERE p.id = auth.uid();
    END IF;

    IF v_label = '' THEN
        v_label := 'Visita SC (' || to_char(now(), 'YYYY-MM') || ')';
    END IF;

    FOR v_i IN 0..7 LOOP
        v_raw := v_raw || substr(v_alphabet, (get_byte(v_bytes, v_i) % length(v_alphabet)) + 1, 1);
    END LOOP;

    v_code := 'SC-' || substr(v_raw, 1, 4) || '-' || substr(v_raw, 5, 4);
    v_prefix := 'SC-' || substr(v_raw, 1, 4) || '-****';
    v_hash := encode(extensions.digest('SC' || v_raw, 'sha256'), 'hex');

    INSERT INTO public.circuit_overseer_access_codes (
        congregation_id, label, code_prefix, code_hash, expires_at, created_by
    )
    VALUES (
        v_cong_id, v_label, v_prefix, v_hash, v_expires, v_actor_label
    )
    RETURNING id INTO v_id;

    RETURN jsonb_build_object(
        'id', v_id,
        'label', v_label,
        'code', v_code,
        'codePrefix', v_prefix,
        'expiresAt', v_expires,
        'validDays', v_days
    );
END;
$function$;

-- ============================================================================
-- RPC 7: co_access_revoke_code
-- ============================================================================
CREATE OR REPLACE FUNCTION public.co_access_revoke_code(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_label text := 'Sistema';
    v_prefix text;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        IF NOT public.is_admin()
           AND NOT public.has_effective_capability('congregation.admin')
        THEN
            PERFORM public.assert_capability('congregation.admin', 'coAccess.revokeCode', p_id::text);
        END IF;

        SELECT coalesce(p.full_name, p.email, auth.uid()::text)
        INTO v_actor_label
        FROM public.profiles p
        WHERE p.id = auth.uid();
    END IF;

    UPDATE public.circuit_overseer_access_codes
    SET revoked_at = coalesce(revoked_at, now()),
        revoked_by = v_actor_label
    WHERE id = p_id AND congregation_id = v_cong_id
    RETURNING code_prefix INTO v_prefix;

    IF v_prefix IS NULL THEN
        RAISE EXCEPTION 'Código de acesso SC não encontrado.' USING ERRCODE = 'P0002';
    END IF;

    RETURN jsonb_build_object(
        'id', p_id,
        'codePrefix', v_prefix,
        'revoked', true
    );
END;
$function$;

-- ============================================================================
-- RPC 8: co_access_validate_snapshot (Leitura somente-leitura pelo Código SC)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.co_access_validate_snapshot(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $function$
DECLARE
    v_norm text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
    v_hash text;
    v_code_rec record;
    v_cong jsonb;
    v_groups jsonb;
    v_pub_summary jsonb;
    v_s88 jsonb;
    v_territories jsonb;
    v_events jsonb;
    v_announcements jsonb;
    v_pioneers jsonb;
    v_attention jsonb;
    v_sy integer := CASE WHEN extract(month FROM current_date) >= 9
                         THEN extract(year FROM current_date)::int + 1
                         ELSE extract(year FROM current_date)::int END;
BEGIN
    IF length(v_norm) < 8 THEN
        RAISE EXCEPTION 'Código de Circuito inválido ou expirado.' USING ERRCODE = '42501';
    END IF;

    v_hash := encode(extensions.digest(v_norm, 'sha256'), 'hex');

    SELECT *
    INTO v_code_rec
    FROM public.circuit_overseer_access_codes
    WHERE code_hash = v_hash
      AND revoked_at IS NULL
      AND expires_at > now()
    LIMIT 1;

    IF v_code_rec.id IS NULL THEN
        RAISE EXCEPTION 'Código de Circuito inválido, revogado ou expirado.' USING ERRCODE = '42501';
    END IF;

    UPDATE public.circuit_overseer_access_codes
    SET access_count = access_count + 1,
        last_accessed_at = now()
    WHERE id = v_code_rec.id;

    INSERT INTO public.activity_logs (type, publisher_name, details, status)
    VALUES (
        'CO_CODE_ACCESS',
        'Superintendente de Circuito',
        'Consulta somente-leitura via código ' || v_code_rec.code_prefix || ' (' || v_code_rec.label || ')',
        'READ_ONLY'
    );

    -- 1. Dados da congregação
    SELECT jsonb_build_object(
        'name', c.name,
        'congregationNumber', c.congregation_number,
        'midweekDow', c.midweek_dow,
        'midweekTime', to_char(c.midweek_time, 'HH24:MI'),
        'weekendDow', c.weekend_dow,
        'weekendTime', to_char(c.weekend_time, 'HH24:MI'),
        'schoolSize', coalesce(c.school_size, 1)
    )
    INTO v_cong
    FROM public.congregations c
    WHERE c.id = v_code_rec.congregation_id;

    -- 2. Grupos de campo (nomes apenas, zero PII de contato)
    SELECT coalesce(
        jsonb_agg(
            jsonb_build_object(
                'id', fg.id,
                'groupNumber', fg.group_number,
                'name', fg.name,
                'overseerName', ov.data ->> 'name',
                'assistantName', ast.data ->> 'name',
                'memberCount', (
                    SELECT count(*)::int
                    FROM public.publishers p
                    WHERE p.field_group_id = fg.id
                      AND coalesce((p.data ->> 'isServing')::boolean, false) = true
                )
            )
            ORDER BY fg.group_number ASC NULLS LAST, fg.name ASC
        ),
        '[]'::jsonb
    )
    INTO v_groups
    FROM public.field_groups fg
    LEFT JOIN public.publishers ov ON ov.id = fg.overseer_publisher_id
    LEFT JOIN public.publishers ast ON ast.id = fg.assistant_publisher_id
    WHERE fg.congregation_id = v_code_rec.congregation_id
      AND fg.is_active = true;

    -- 3. Quadro numérico de publicadores (sem telefones/e-mails)
    SELECT jsonb_build_object(
        'totalActive', count(*) FILTER (WHERE coalesce((p.data ->> 'isServing')::boolean, false) = true)::int,
        'elders', count(*) FILTER (WHERE coalesce((p.data ->> 'isServing')::boolean, false) = true AND coalesce(p.data ->> 'condition', '') IN ('Ancião', 'Anciao'))::int,
        'ministerialServants', count(*) FILTER (WHERE coalesce((p.data ->> 'isServing')::boolean, false) = true AND coalesce(p.data ->> 'condition', '') = 'Servo Ministerial')::int,
        'publishers', count(*) FILTER (WHERE coalesce((p.data ->> 'isServing')::boolean, false) = true AND coalesce(p.data ->> 'condition', '') NOT IN ('Ancião', 'Anciao', 'Servo Ministerial'))::int,
        'regularPioneers', count(*) FILTER (WHERE coalesce((p.data ->> 'isServing')::boolean, false) = true AND coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', '') = 'regular_pioneer')::int
    )
    INTO v_pub_summary
    FROM public.publishers p
    WHERE p.congregation_id = v_code_rec.congregation_id;

    -- 4. Lista de pioneiros regulares (nome + grupo)
    SELECT coalesce(
        jsonb_agg(
            jsonb_build_object(
                'name', p.data ->> 'name',
                'fieldGroupName', fg.name
            )
            ORDER BY p.data ->> 'name' ASC
        ),
        '[]'::jsonb
    )
    INTO v_pioneers
    FROM public.publishers p
    LEFT JOIN public.field_groups fg ON fg.id = p.field_group_id
    WHERE p.congregation_id = v_code_rec.congregation_id
      AND coalesce((p.data ->> 'isServing')::boolean, false) = true
      AND coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', '') = 'regular_pioneer';

    -- 5. Atenção pastoral (irregulares / inativos nos últimos 6 meses via v_secretariat_monthly_reports)
    SELECT coalesce(
        jsonb_agg(row_to_json(att) ORDER BY att.name ASC),
        '[]'::jsonb
    )
    INTO v_attention
    FROM (
        SELECT
            p.data ->> 'name' AS name,
            fg.name AS "fieldGroupName",
            count(r.id) FILTER (WHERE r.has_preached = true)::int AS "monthsPreachedLast6",
            CASE
                WHEN count(r.id) FILTER (WHERE r.has_preached = true) = 0 THEN 'inactive'
                ELSE 'irregular'
            END AS status
        FROM public.publishers p
        LEFT JOIN public.field_groups fg ON fg.id = p.field_group_id
        LEFT JOIN public.v_secretariat_monthly_reports r
            ON r.publisher_id = p.id
           AND make_date(r.reference_year, r.reference_month, 1) >= (date_trunc('month', current_date)::date - interval '6 months')
        WHERE p.congregation_id = v_code_rec.congregation_id
          AND coalesce((p.data ->> 'isServing')::boolean, false) = true
        GROUP BY p.id, p.data ->> 'name', fg.name
        HAVING count(r.id) FILTER (WHERE r.has_preached = true) < 6
    ) att;

    -- 6. Assistência recente S-88 (últimos 6 meses)
    SELECT coalesce(
        jsonb_agg(
            jsonb_build_object(
                'referenceYear', s.reference_year,
                'referenceMonth', s.reference_month,
                'midweekAvg', s.midweek_avg,
                'weekendAvg', s.weekend_avg
            )
            ORDER BY s.reference_year DESC, s.reference_month DESC
        ),
        '[]'::jsonb
    )
    INTO v_s88
    FROM (
        SELECT
            reference_year,
            reference_month,
            max(average_attendance) FILTER (WHERE meeting_type = 'midweek') AS midweek_avg,
            max(average_attendance) FILTER (WHERE meeting_type = 'weekend') AS weekend_avg
        FROM public.v_attendance_s88_monthly
        WHERE congregation_id = v_code_rec.congregation_id
        GROUP BY reference_year, reference_month
        ORDER BY reference_year DESC, reference_month DESC
        LIMIT 6
    ) s;

    -- 7. Resumo de Territórios S-13
    SELECT jsonb_build_object(
        'total', count(*)::int,
        'available', count(*) FILTER (WHERE coalesce(status, 'available') = 'available')::int,
        'checkedOut', count(*) FILTER (WHERE status = 'checked_out')::int,
        'overdue', count(*) FILTER (WHERE status = 'overdue')::int
    )
    INTO v_territories
    FROM public.v_territory_status
    WHERE congregation_id = v_code_rec.congregation_id;

    -- 8. Próximos eventos congregacionais
    SELECT coalesce(
        jsonb_agg(
            jsonb_build_object(
                'title', e.title,
                'eventType', e.event_type,
                'startDate', e.start_date,
                'endDate', e.end_date,
                'notes', e.notes
            )
            ORDER BY e.start_date ASC
        ),
        '[]'::jsonb
    )
    INTO v_events
    FROM public.congregation_events e
    WHERE e.congregation_id = v_code_rec.congregation_id
      AND e.end_date >= current_date - 7;

    -- 9. Anúncios ativos no Quadro
    SELECT coalesce(
        jsonb_agg(
            jsonb_build_object(
                'id', a.id,
                'title', a.title,
                'body', a.body,
                'category', a.category,
                'audience', a.audience,
                'pinned', a.pinned,
                'publishedAt', a.published_at,
                'expiresAt', a.expires_at,
                'attachmentName', a.attachment_name,
                'attachmentUrl', a.attachment_url
            )
            ORDER BY a.pinned DESC, a.published_at DESC
        ),
        '[]'::jsonb
    )
    INTO v_announcements
    FROM public.congregation_announcements a
    WHERE a.congregation_id = v_code_rec.congregation_id
      AND NOT a.is_archived
      AND (a.expires_at IS NULL OR a.expires_at >= current_date);

    RETURN jsonb_build_object(
        'readOnly', true,
        'serviceYear', v_sy,
        'generatedAt', now(),
        'codeMeta', jsonb_build_object(
            'label', v_code_rec.label,
            'codePrefix', v_code_rec.code_prefix,
            'expiresAt', v_code_rec.expires_at,
            'accessCount', v_code_rec.access_count + 1
        ),
        'congregation', v_cong,
        'publishersSummary', v_pub_summary,
        'fieldGroups', v_groups,
        'regularPioneers', v_pioneers,
        'pastoralAttention', v_attention,
        'attendanceRecent', v_s88,
        'territoriesSummary', v_territories,
        'upcomingEvents', v_events,
        'activeAnnouncements', v_announcements
    );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.announcements_list(boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.announcements_upsert(text, text, text, text, boolean, date, text, text, text, text, integer, boolean, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.announcements_archive(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.congregation_get_activity_log(integer, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.co_access_list_codes() TO authenticated;
GRANT EXECUTE ON FUNCTION public.co_access_create_code(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.co_access_revoke_code(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.co_access_validate_snapshot(text) TO anon, authenticated;
