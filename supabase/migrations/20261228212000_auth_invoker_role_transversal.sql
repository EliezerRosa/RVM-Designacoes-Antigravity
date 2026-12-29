-- CANDIDATE stage C, independently homologate all affected modules before publication.
-- Replaces owner-dependent checks with the actual invoker. No business DML here.
CREATE OR REPLACE FUNCTION public.announcements_archive(p_id uuid, p_archived boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_label text := 'Sistema';
    v_title text;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        IF NOT public.is_admin()
           AND NOT public.has_effective_capability('congregation.information_board')
           AND NOT public.has_effective_capability('congregation.admin')
        THEN
            PERFORM public.assert_capability('congregation.information_board', 'congregation', NULL);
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

CREATE OR REPLACE FUNCTION public.announcements_list(p_include_archived boolean DEFAULT false, p_category text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_catalog'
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
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF public.rvm_is_trusted_db_caller() THEN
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

CREATE OR REPLACE FUNCTION public.announcements_upsert(p_title text, p_body text DEFAULT ''::text, p_category text DEFAULT 'general'::text, p_audience text DEFAULT 'all'::text, p_pinned boolean DEFAULT false, p_expires_at date DEFAULT NULL::date, p_attachment_name text DEFAULT NULL::text, p_attachment_url text DEFAULT NULL::text, p_attachment_storage_path text DEFAULT NULL::text, p_attachment_mime text DEFAULT NULL::text, p_attachment_size_bytes integer DEFAULT NULL::integer, p_is_archived boolean DEFAULT false, p_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_title text := trim(coalesce(p_title, ''));
    v_actor_label text := 'Sistema';
    v_id uuid;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        IF NOT public.is_admin()
           AND NOT public.has_effective_capability('congregation.information_board')
           AND NOT public.has_effective_capability('congregation.admin')
        THEN
            PERFORM public.assert_capability('congregation.information_board', 'congregation', NULL);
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

CREATE OR REPLACE FUNCTION public.co_access_create_code(p_label text, p_valid_days integer DEFAULT 14)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_catalog'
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
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        IF NOT public.is_admin()
           AND NOT public.has_effective_capability('congregation.admin')
        THEN
            PERFORM public.assert_capability('congregation.admin', 'congregation', NULL);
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

CREATE OR REPLACE FUNCTION public.co_access_list_codes()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_rows jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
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

CREATE OR REPLACE FUNCTION public.co_access_revoke_code(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_label text := 'Sistema';
    v_prefix text;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        IF NOT public.is_admin()
           AND NOT public.has_effective_capability('congregation.admin')
        THEN
            PERFORM public.assert_capability('congregation.admin', 'congregation', NULL);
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

CREATE OR REPLACE FUNCTION public.congregation_get_activity_log(p_days_back integer DEFAULT 30, p_category text DEFAULT NULL::text, p_limit integer DEFAULT 150)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_catalog'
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
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('congregation.view_all')
       AND NOT public.has_effective_capability('congregation.admin')
    THEN
        RAISE EXCEPTION 'Acesso negado ao Log Consolidado de Atividade.' USING ERRCODE = '42501';
    END IF;

    WITH unified AS (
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

CREATE OR REPLACE FUNCTION public.create_confirmation_portal_token(p_part_id text, p_publisher_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_actor_pub text;
    v_existing confirmation_portal_tokens%ROWTYPE;
    v_created confirmation_portal_tokens%ROWTYPE;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() AND NOT public.is_editor() THEN
        RETURN jsonb_build_object('success',false,'error','not_authorized');
    END IF;
    IF auth.uid() IS NULL AND NOT public.rvm_is_trusted_db_caller() AND NOT is_editor() THEN
        RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
    END IF;

    IF auth.uid() IS NOT NULL AND NOT public.rvm_is_trusted_db_caller() THEN
        SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;
        IF NOT public.is_admin()
           AND NOT public.is_editor()
           AND btrim(coalesce(v_actor_pub, '')) <> btrim(coalesce(p_publisher_id, ''))
           AND NOT public.is_active_family_delegate(p_publisher_id, 'confirm')
        THEN
            RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
        END IF;
    END IF;

    IF NOT confirmation_assignment_matches_publisher(p_part_id, p_publisher_id) THEN
        RETURN jsonb_build_object('success', false, 'error', 'assignment_mismatch');
    END IF;

    SELECT *
    INTO v_existing
    FROM confirmation_portal_tokens
    WHERE part_id = p_part_id
      AND publisher_id = p_publisher_id
      AND used_at IS NULL
      AND expires_at > now()
    ORDER BY created_at DESC
    LIMIT 1;

    IF FOUND THEN
        RETURN jsonb_build_object(
            'success', true,
            'token', v_existing.token,
            'expires_at', v_existing.expires_at
        );
    END IF;

    INSERT INTO confirmation_portal_tokens (part_id, publisher_id, created_by_profile_id)
    VALUES (p_part_id, p_publisher_id, auth.uid())
    RETURNING * INTO v_created;

    RETURN jsonb_build_object(
        'success', true,
        'token', v_created.token,
        'expires_at', v_created.expires_at
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.events_delete_congregation_event(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_deleted integer := 0;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('congregation.admin')
       AND NOT public.has_effective_capability('schedules.weekend.manage')
       AND NOT public.has_effective_capability('schedules.midweek.manage')
    THEN
        RAISE EXCEPTION 'Acesso negado para remover evento congregacional.' USING ERRCODE = '42501';
    END IF;

    DELETE FROM public.congregation_events
    WHERE id = p_id AND congregation_id = v_cong_id;

    GET DIAGNOSTICS v_deleted = ROW_COUNT;

    RETURN jsonb_build_object('id', p_id, 'deleted', v_deleted > 0);
END;
$function$;

CREATE OR REPLACE FUNCTION public.events_list_congregation_events(p_start_date date DEFAULT NULL::date, p_end_date date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_rows jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND auth.uid() IS NULL
    THEN
        RAISE EXCEPTION 'Autenticação obrigatória para listar eventos congregacionais.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.start_date ASC, t.title ASC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            id,
            event_type,
            title,
            start_date,
            end_date,
            coalesce(meeting_week, date_trunc('week', start_date)::date) AS meeting_week,
            linked_special_event_id,
            custom_new_weekday,
            show_on_meeting_schedule,
            cancels_midweek,
            cancels_weekend,
            notes
        FROM public.congregation_events
        WHERE congregation_id = v_cong_id
          AND (p_start_date IS NULL OR end_date >= p_start_date)
          AND (p_end_date IS NULL OR start_date <= p_end_date)
    ) t;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

CREATE OR REPLACE FUNCTION public.events_upsert_congregation_event(p_event_type text, p_title text, p_start_date date, p_end_date date, p_custom_new_weekday smallint DEFAULT NULL::smallint, p_show_on_meeting_schedule boolean DEFAULT true, p_cancels_midweek boolean DEFAULT false, p_cancels_weekend boolean DEFAULT false, p_notes text DEFAULT NULL::text, p_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_clean_title text := trim(coalesce(p_title, ''));
    v_meeting_week date := date_trunc('week', p_start_date)::date;
    v_actor_pub text;
    v_id uuid;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('congregation.admin')
       AND NOT public.has_effective_capability('schedules.weekend.manage')
       AND NOT public.has_effective_capability('schedules.midweek.manage')
    THEN
        RAISE EXCEPTION 'Acesso negado para cadastrar ou editar eventos congregacionais.' USING ERRCODE = '42501';
    END IF;

    IF v_clean_title = '' THEN
        RAISE EXCEPTION 'Título do evento é obrigatório.' USING ERRCODE = '22023';
    END IF;

    IF p_end_date < p_start_date THEN
        RAISE EXCEPTION 'Data final do evento deve ser igual ou posterior à data inicial.' USING ERRCODE = '22023';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    IF p_id IS NOT NULL THEN
        UPDATE public.congregation_events
        SET event_type = p_event_type,
            title = v_clean_title,
            start_date = p_start_date,
            end_date = p_end_date,
            meeting_week = v_meeting_week,
            custom_new_weekday = p_custom_new_weekday,
            show_on_meeting_schedule = coalesce(p_show_on_meeting_schedule, true),
            cancels_midweek = coalesce(p_cancels_midweek, false),
            cancels_weekend = coalesce(p_cancels_weekend, false),
            notes = nullif(trim(coalesce(p_notes, '')), ''),
            updated_at = now()
        WHERE id = p_id AND congregation_id = v_cong_id
        RETURNING id INTO v_id;

        IF v_id IS NULL THEN
            RAISE EXCEPTION 'Evento congregacional não encontrado.' USING ERRCODE = 'P0002';
        END IF;
    ELSE
        INSERT INTO public.congregation_events (
            congregation_id,
            event_type,
            title,
            start_date,
            end_date,
            meeting_week,
            custom_new_weekday,
            show_on_meeting_schedule,
            cancels_midweek,
            cancels_weekend,
            notes,
            created_by
        )
        VALUES (
            v_cong_id,
            p_event_type,
            v_clean_title,
            p_start_date,
            p_end_date,
            v_meeting_week,
            p_custom_new_weekday,
            coalesce(p_show_on_meeting_schedule, true),
            coalesce(p_cancels_midweek, false),
            coalesce(p_cancels_weekend, false),
            nullif(trim(coalesce(p_notes, '')), ''),
            v_actor_pub
        )
        RETURNING id INTO v_id;
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'id', v_id,
        'meeting_week', v_meeting_week
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.family_list_my_context(p_target_publisher_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_actor_pub text;
    v_target_pub text;
    v_target_data jsonb;
    v_delegators jsonb;
    v_delegates jsonb;
    v_suggestions jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    SELECT publisher_id INTO v_actor_pub
    FROM public.profiles
    WHERE id = auth.uid()
    LIMIT 1;

    v_target_pub := COALESCE(NULLIF(btrim(p_target_publisher_id), ''), v_actor_pub);

    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('congregation.admin')
       AND v_actor_pub IS DISTINCT FROM v_target_pub
    THEN
        RAISE EXCEPTION 'Acesso negado ao contexto familiar deste publicador.' USING ERRCODE = '42501';
    END IF;

    IF v_target_pub IS NULL THEN
        RETURN jsonb_build_object(
            'actor_publisher_id', v_actor_pub,
            'target_publisher_id', NULL,
            'delegators', '[]'::jsonb,
            'delegates', '[]'::jsonb,
            'suggestions', '[]'::jsonb
        );
    END IF;

    SELECT data INTO v_target_data
    FROM public.publishers
    WHERE id = v_target_pub
    LIMIT 1;

    -- Quem este publicador pode representar (delegantes ativos)
    SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.delegator_name ASC), '[]'::jsonb)
    INTO v_delegators
    FROM (
        SELECT
            fd.id,
            fd.delegator_publisher_id,
            coalesce(nullif(trim(p.data->>'name'), ''), fd.delegator_publisher_id) AS delegator_name,
            fd.can_confirm_assignments,
            fd.can_submit_report,
            fd.can_register_absence,
            fd.is_active,
            fd.notes,
            fd.updated_at
        FROM public.family_delegations fd
        JOIN public.publishers p ON p.id = fd.delegator_publisher_id
        WHERE fd.delegate_publisher_id = v_target_pub
          AND fd.is_active = true
          AND coalesce((p.data->>'isServing')::boolean, true) = true
    ) t;

    -- Quem pode representar este publicador (delegados cadastrados, ativos e inativos)
    SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.is_active DESC, t.delegate_name ASC), '[]'::jsonb)
    INTO v_delegates
    FROM (
        SELECT
            fd.id,
            fd.delegate_publisher_id,
            coalesce(nullif(trim(p.data->>'name'), ''), fd.delegate_publisher_id) AS delegate_name,
            fd.can_confirm_assignments,
            fd.can_submit_report,
            fd.can_register_absence,
            fd.is_active,
            fd.notes,
            fd.updated_at
        FROM public.family_delegations fd
        JOIN public.publishers p ON p.id = fd.delegate_publisher_id
        WHERE fd.delegator_publisher_id = v_target_pub
    ) t;

    -- Sugestoes assistidas de familiares cadastrados (spouseId e parentIds nos dois sentidos)
    SELECT coalesce(jsonb_agg(row_to_json(s) ORDER BY s.relationship ASC, s.publisher_name ASC), '[]'::jsonb)
    INTO v_suggestions
    FROM (
        SELECT DISTINCT ON (rel.publisher_id)
            rel.publisher_id,
            rel.publisher_name,
            rel.relationship
        FROM (
            SELECT
                p.id AS publisher_id,
                coalesce(nullif(trim(p.data->>'name'), ''), p.id) AS publisher_name,
                CASE
                    WHEN p.id = nullif(trim(v_target_data->>'spouseId'), '')
                      OR nullif(trim(p.data->>'spouseId'), '') = v_target_pub
                        THEN 'spouse'
                    WHEN jsonb_typeof(v_target_data->'parentIds') = 'array'
                      AND (v_target_data->'parentIds') ? p.id
                        THEN 'parent'
                    ELSE 'child'
                END AS relationship
            FROM public.publishers p
            WHERE p.id <> v_target_pub
              AND coalesce((p.data->>'isServing')::boolean, true) = true
              AND (
                  p.id = nullif(trim(v_target_data->>'spouseId'), '')
                  OR nullif(trim(p.data->>'spouseId'), '') = v_target_pub
                  OR (jsonb_typeof(v_target_data->'parentIds') = 'array' AND (v_target_data->'parentIds') ? p.id)
                  OR (jsonb_typeof(p.data->'parentIds') = 'array' AND (p.data->'parentIds') ? v_target_pub)
              )
        ) rel
        ORDER BY rel.publisher_id, rel.relationship
    ) s;

    RETURN jsonb_build_object(
        'actor_publisher_id', v_actor_pub,
        'target_publisher_id', v_target_pub,
        'delegators', v_delegators,
        'delegates', v_delegates,
        'suggestions', v_suggestions
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.finops_run_log_retention(p_audit_retention_days integer DEFAULT 180, p_zapi_payload_days integer DEFAULT 30, p_zapi_noise_days integer DEFAULT 30, p_dedupe_rm_audit boolean DEFAULT true, p_dry_run boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'rm', 'pg_catalog'
AS $function$
DECLARE
    v_rm_dup_count bigint := 0;
    v_rm_total_before bigint := 0;
    v_audit_purge_count bigint := 0;
    v_audit_total_before bigint := 0;
    v_zapi_noise_count bigint := 0;
    v_zapi_payload_null_count bigint := 0;
    v_zapi_total_before bigint := 0;
    v_volatile_rm_keys text[] := ARRAY['updated_at', 'submitted_at', 'created_at', 'imported_at', 'synced_at'];
    v_noise_actions text[] := ARRAY[
        'PROCESSING',
        'IGNORED',
        'IGNORED_DUE_TO_INVARIANT',
        'IGNORED_NO_PRECEDING_DISPATCH',
        'IGNORED_RECENT_DUPLICATE'
    ];
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'Acesso negado: apenas Administrador Técnico pode executar retenção FinOps.'
            USING ERRCODE = '42501';
    END IF;

    IF p_audit_retention_days < 30 OR p_zapi_payload_days < 7 OR p_zapi_noise_days < 7 THEN
        RAISE EXCEPTION 'Parâmetros de retenção abaixo do mínimo de segurança (audit>=30d, zapi>=7d).'
            USING ERRCODE = '22023';
    END IF;

    SELECT count(*) INTO v_rm_total_before FROM rm.submission_audit;
    SELECT count(*) INTO v_audit_total_before FROM public.audit_log;
    SELECT count(*) INTO v_zapi_total_before FROM public.zapi_smart_interactions;

    IF p_dry_run THEN
        IF p_dedupe_rm_audit THEN
            WITH ordered AS (
                SELECT
                    id,
                    action,
                    previous_data - v_volatile_rm_keys AS core_prev,
                    lag(previous_data - v_volatile_rm_keys) OVER (
                        PARTITION BY monthly_report_id
                        ORDER BY changed_at, id
                    ) AS prior_core_prev
                FROM rm.submission_audit
            )
            SELECT count(*) INTO v_rm_dup_count
            FROM ordered
            WHERE action = 'UPDATE'
              AND core_prev IS NOT DISTINCT FROM prior_core_prev;
        END IF;

        SELECT count(*) INTO v_audit_purge_count
        FROM public.audit_log
        WHERE changed_at < now() - make_interval(days => p_audit_retention_days)
           OR (
               operation = 'UPDATE'
               AND old_data IS NOT NULL
               AND new_data IS NOT NULL
               AND (old_data - 'updated_at') IS NOT DISTINCT FROM (new_data - 'updated_at')
           );

        SELECT count(*) INTO v_zapi_noise_count
        FROM public.zapi_smart_interactions
        WHERE created_at < now() - make_interval(days => p_zapi_noise_days)
          AND action_taken = ANY(v_noise_actions);

        SELECT count(*) INTO v_zapi_payload_null_count
        FROM public.zapi_smart_interactions
        WHERE created_at < now() - make_interval(days => p_zapi_payload_days)
          AND raw_payload IS NOT NULL
          AND NOT (
              created_at < now() - make_interval(days => p_zapi_noise_days)
              AND action_taken = ANY(v_noise_actions)
          );
    ELSE
        -- Execução real (somente com p_dry_run = false explícito)
        IF p_dedupe_rm_audit THEN
            WITH ordered AS (
                SELECT
                    id,
                    action,
                    previous_data - v_volatile_rm_keys AS core_prev,
                    lag(previous_data - v_volatile_rm_keys) OVER (
                        PARTITION BY monthly_report_id
                        ORDER BY changed_at, id
                    ) AS prior_core_prev
                FROM rm.submission_audit
            ),
            victim_ids AS (
                SELECT id
                FROM ordered
                WHERE action = 'UPDATE'
                  AND core_prev IS NOT DISTINCT FROM prior_core_prev
            )
            DELETE FROM rm.submission_audit s
            USING victim_ids v
            WHERE s.id = v.id;
            GET DIAGNOSTICS v_rm_dup_count = ROW_COUNT;
        END IF;

        DELETE FROM public.audit_log
        WHERE changed_at < now() - make_interval(days => p_audit_retention_days)
           OR (
               operation = 'UPDATE'
               AND old_data IS NOT NULL
               AND new_data IS NOT NULL
               AND (old_data - 'updated_at') IS NOT DISTINCT FROM (new_data - 'updated_at')
           );
        GET DIAGNOSTICS v_audit_purge_count = ROW_COUNT;

        DELETE FROM public.zapi_smart_interactions
        WHERE created_at < now() - make_interval(days => p_zapi_noise_days)
          AND action_taken = ANY(v_noise_actions);
        GET DIAGNOSTICS v_zapi_noise_count = ROW_COUNT;

        UPDATE public.zapi_smart_interactions
        SET raw_payload = NULL
        WHERE created_at < now() - make_interval(days => p_zapi_payload_days)
          AND raw_payload IS NOT NULL;
        GET DIAGNOSTICS v_zapi_payload_null_count = ROW_COUNT;
    END IF;

    RETURN jsonb_build_object(
        'dry_run', p_dry_run,
        'executed_at', now(),
        'params', jsonb_build_object(
            'audit_retention_days', p_audit_retention_days,
            'zapi_payload_days', p_zapi_payload_days,
            'zapi_noise_days', p_zapi_noise_days,
            'dedupe_rm_audit', p_dedupe_rm_audit
        ),
        'rm_submission_audit', jsonb_build_object(
            'before', v_rm_total_before,
            'to_remove', v_rm_dup_count,
            'remaining', v_rm_total_before - v_rm_dup_count
        ),
        'public_audit_log', jsonb_build_object(
            'before', v_audit_total_before,
            'to_remove', v_audit_purge_count,
            'remaining', v_audit_total_before - v_audit_purge_count
        ),
        'public_zapi_smart_interactions', jsonb_build_object(
            'before', v_zapi_total_before,
            'noise_to_remove', v_zapi_noise_count,
            'raw_payload_to_nullify', v_zapi_payload_null_count,
            'remaining', v_zapi_total_before - v_zapi_noise_count
        )
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.finops_storage_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'rm', 'pg_catalog'
AS $function$
DECLARE
    v_db_bytes bigint;
    v_top_tables jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'Acesso negado: apenas Administrador Técnico pode consultar telemetria FinOps.'
            USING ERRCODE = '42501';
    END IF;

    v_db_bytes := pg_database_size(current_database());

    SELECT coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb)
    INTO v_top_tables
    FROM (
        SELECT
            n.nspname AS schema_name,
            c.relname AS table_name,
            round(pg_total_relation_size(c.oid) / 1048576.0, 2) AS total_mb,
            round(pg_relation_size(c.oid) / 1048576.0, 2) AS heap_mb,
            round(pg_indexes_size(c.oid) / 1048576.0, 2) AS index_mb,
            greatest(c.reltuples::bigint, 0) AS est_rows
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE c.relkind = 'r'
          AND n.nspname IN ('public', 'rm')
        ORDER BY pg_total_relation_size(c.oid) DESC
        LIMIT 12
    ) t;

    RETURN jsonb_build_object(
        'measured_at', now(),
        'database_mb', round(v_db_bytes / 1048576.0, 2),
        'free_quota_mb', 500,
        'free_quota_used_pct', round((v_db_bytes / 1048576.0) / 500.0 * 100.0, 1),
        'top_tables', v_top_tables
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_family_workbook_parts(p_target_publisher_id text DEFAULT NULL::text)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_actor_pub text;
    v_target_pub text;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    SELECT publisher_id INTO v_actor_pub
    FROM public.profiles
    WHERE id = auth.uid()
    LIMIT 1;

    v_target_pub := COALESCE(NULLIF(btrim(p_target_publisher_id), ''), v_actor_pub);

    IF v_target_pub IS NULL THEN
        RETURN;
    END IF;

    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND v_actor_pub IS DISTINCT FROM v_target_pub
       AND NOT public.is_active_family_delegate(v_target_pub, 'confirm')
    THEN
        RAISE EXCEPTION 'Acesso negado as designacoes deste publicador.' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT to_jsonb(t) FROM (
        SELECT
            wp.id, wp.week_id, wp.week_display, wp.date, wp.section, wp.tipo_parte,
            wp.part_title, wp.descricao, wp.seq, wp.funcao, wp.duracao,
            wp.hora_inicio, wp.hora_fim, wp.resolved_publisher_id,
            wp.resolved_publisher_name, wp.status, wp.year, wp.modalidade,
            wp.detalhes_parte, wp.original_duration, wp.completed_at,
            wp.needs_reassignment, wp.reassignment_reason, wp.reassignment_resolution,
            wp.had_refusal, wp.created_at, wp.updated_at
        FROM public.workbook_parts wp
        WHERE wp.resolved_publisher_id = v_target_pub
        ORDER BY wp.year DESC, wp.week_id DESC, wp.seq
    ) t;
END;
$function$;

CREATE OR REPLACE FUNCTION public.midweek_get_rotation_audit_matrix(p_months_back integer DEFAULT 12)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_months integer := greatest(1, least(coalesce(p_months_back, 12), 36));
    v_cutoff date := (current_date - (v_months || ' months')::interval)::date;
    v_buckets text[] := ARRAY[
        'Presidente',
        'Discurso Tesouros',
        'Joias Espirituais',
        'Leitura da Bíblia',
        'Iniciando Conversas',
        'Cultivando o Interesse',
        'Fazendo Discípulos',
        'Explicando Crenças',
        'Discurso Estudante',
        'Ajudante',
        'Vida Cristã / Min.',
        'Necessidades Locais',
        'Dirigente EBC',
        'Leitor EBC',
        'Oração'
    ];
    v_rows jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('schedules.view')
       AND NOT public.has_effective_capability('schedules.midweek.manage')
       AND NOT public.has_effective_capability('congregation.view_all')
    THEN
        RAISE EXCEPTION 'Acesso negado para consultar matriz de auditoria de Meio de Semana.' USING ERRCODE = '42501';
    END IF;

    WITH raw_parts AS (
        SELECT
            wp.resolved_publisher_id AS publisher_id,
            CASE
                WHEN wp.date ~ '^\d{4}-\d{2}-\d{2}$' THEN wp.date::date
                WHEN wp.week_id ~ '^\d{4}-\d{2}-\d{2}$' THEN wp.week_id::date
                ELSE NULL
            END AS part_date,
            CASE
                WHEN wp.tipo_parte ILIKE '%Ajudante%' OR wp.funcao = 'Ajudante' THEN 'Ajudante'
                WHEN wp.tipo_parte = 'Presidente' THEN 'Presidente'
                WHEN wp.tipo_parte = 'Discurso Tesouros' THEN 'Discurso Tesouros'
                WHEN wp.tipo_parte = 'Joias Espirituais' THEN 'Joias Espirituais'
                WHEN wp.tipo_parte = 'Leitura da Bíblia' THEN 'Leitura da Bíblia'
                WHEN wp.tipo_parte = 'Iniciando Conversas' THEN 'Iniciando Conversas'
                WHEN wp.tipo_parte = 'Cultivando o Interesse' THEN 'Cultivando o Interesse'
                WHEN wp.tipo_parte = 'Fazendo Discípulos' THEN 'Fazendo Discípulos'
                WHEN wp.tipo_parte = 'Explicando Suas Crenças' THEN 'Explicando Crenças'
                WHEN wp.tipo_parte = 'Discurso de Estudante' THEN 'Discurso Estudante'
                WHEN wp.tipo_parte = 'Necessidades Locais' THEN 'Necessidades Locais'
                WHEN wp.tipo_parte = 'Dirigente EBC' THEN 'Dirigente EBC'
                WHEN wp.tipo_parte = 'Leitor EBC' THEN 'Leitor EBC'
                WHEN wp.tipo_parte IN ('Oração Inicial', 'Oração Final') THEN 'Oração'
                WHEN wp.tipo_parte IN ('Parte Vida Cristã', 'Parte Ministério', 'Evento Especial', 'Boletim') THEN 'Vida Cristã / Min.'
                ELSE NULL
            END AS bucket
        FROM public.workbook_parts wp
        WHERE wp.resolved_publisher_id IS NOT NULL
          AND coalesce(wp.status, '') NOT IN ('CANCELADA', 'REJEITADA')
          AND coalesce(wp.is_chairman_derived, false) = false
          AND coalesce(wp.tipo_parte, '') NOT ILIKE 'Cântico%'
    ),
    scoped_parts AS (
        SELECT publisher_id, part_date, bucket
        FROM raw_parts
        WHERE bucket IS NOT NULL
          AND part_date IS NOT NULL
          AND part_date >= v_cutoff
    ),
    per_bucket AS (
        SELECT
            publisher_id,
            bucket,
            count(*)::integer AS cnt,
            max(part_date) AS last_date,
            (current_date - max(part_date))::integer AS days_since
        FROM scoped_parts
        GROUP BY publisher_id, bucket
    ),
    per_pub_cells AS (
        SELECT
            publisher_id,
            jsonb_object_agg(
                bucket,
                jsonb_build_object(
                    'count', cnt,
                    'lastDate', to_char(last_date, 'YYYY-MM-DD'),
                    'daysSince', days_since
                )
            ) AS cells,
            sum(cnt)::integer AS total_assignments,
            max(last_date) AS last_overall_date
        FROM per_bucket
        GROUP BY publisher_id
    ),
    eligible_pubs AS (
        SELECT
            p.id AS publisher_id,
            coalesce(p.data ->> 'name', p.id) AS publisher_name,
            coalesce(p.data ->> 'condition', 'Publicador') AS condition,
            coalesce(p.data ->> 'gender', 'brother') AS gender,
            coalesce(fg.name, p.data -> 'canonicalProfile' ->> 'fieldGroupName') AS field_group_name,
            coalesce(c.total_assignments, 0) AS total_assignments,
            CASE WHEN c.last_overall_date IS NOT NULL THEN to_char(c.last_overall_date, 'YYYY-MM-DD') ELSE NULL END AS last_overall_date,
            CASE WHEN c.last_overall_date IS NOT NULL THEN (current_date - c.last_overall_date)::integer ELSE NULL END AS days_since_last,
            coalesce(c.cells, '{}'::jsonb) AS cells
        FROM public.publishers p
        LEFT JOIN public.field_groups fg ON fg.id = p.field_group_id
        LEFT JOIN per_pub_cells c ON c.publisher_id = p.id
        WHERE p.congregation_id = v_cong_id
          AND (
              coalesce((p.data ->> 'isServing')::boolean, false) = true
              OR c.publisher_id IS NOT NULL
          )
    )
    SELECT coalesce(jsonb_agg(row_to_json(ep) ORDER BY ep.publisher_name ASC), '[]'::jsonb)
    INTO v_rows
    FROM eligible_pubs ep;

    RETURN jsonb_build_object(
        'monthsBack', v_months,
        'cutoffDate', to_char(v_cutoff, 'YYYY-MM-DD'),
        'buckets', to_jsonb(v_buckets),
        'rows', v_rows
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.midweek_get_week_program_sheet(p_week_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_clean_week text := trim(coalesce(p_week_id, ''));
    v_week_start date;
    v_week_end date;
    v_cong jsonb;
    v_parts jsonb;
    v_events jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('schedules.view')
       AND NOT public.has_effective_capability('schedules.midweek.manage')
    THEN
        RAISE EXCEPTION 'Acesso negado para consultar programa semanal S-140 / Folha do Presidente.' USING ERRCODE = '42501';
    END IF;

    IF v_clean_week = '' THEN
        SELECT week_id INTO v_clean_week
        FROM public.workbook_parts
        WHERE week_id ~ '^\d{4}-\d{2}-\d{2}$'
          AND week_id::date >= (current_date - 7)
        ORDER BY week_id ASC
        LIMIT 1;
    END IF;

    IF v_clean_week IS NULL OR v_clean_week = '' THEN
        RETURN jsonb_build_object(
            'weekId', NULL,
            'weekDisplay', NULL,
            'congregation', '{}'::jsonb,
            'events', '[]'::jsonb,
            'parts', '[]'::jsonb
        );
    END IF;

    IF v_clean_week ~ '^\d{4}-\d{2}-\d{2}$' THEN
        v_week_start := v_clean_week::date;
        v_week_end := (v_week_start + 6);
    END IF;

    SELECT jsonb_build_object(
        'name', c.name,
        'congregationNumber', c.congregation_number,
        'midweekDow', c.midweek_dow,
        'midweekTime', c.midweek_time,
        'schoolSize', coalesce(c.school_size, 1)
    )
    INTO v_cong
    FROM public.congregations c
    WHERE c.id = v_cong_id;

    SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.seq ASC, t.created_at ASC), '[]'::jsonb)
    INTO v_parts
    FROM (
        SELECT
            wp.id,
            wp.week_id,
            wp.week_display,
            wp.date AS part_date,
            wp.seq,
            wp.section,
            wp.tipo_parte,
            wp.part_title,
            wp.descricao,
            wp.detalhes_parte,
            wp.local_needs_theme,
            wp.funcao,
            wp.duracao,
            wp.hora_inicio,
            wp.hora_fim,
            wp.resolved_publisher_id AS publisher_id,
            coalesce(wp.resolved_publisher_name, wp.raw_publisher_name) AS publisher_name,
            wp.status,
            coalesce(wp.is_chairman_derived, false) AS is_chairman_derived,
            coalesce(wp.is_substitution, false) AS is_substitution,
            wp.substituted_publisher_name,
            coalesce(wp.needs_reassignment, false) AS needs_reassignment,
            wp.reassignment_reason,
            wp.created_at
        FROM public.workbook_parts wp
        WHERE wp.week_id = v_clean_week
          AND coalesce(wp.status, '') <> 'CANCELADA'
    ) t;

    IF v_week_start IS NOT NULL THEN
        SELECT coalesce(jsonb_agg(row_to_json(e) ORDER BY e.start_date ASC), '[]'::jsonb)
        INTO v_events
        FROM (
            SELECT id, event_type, title, start_date, end_date, custom_new_weekday, cancels_midweek, notes
            FROM public.congregation_events
            WHERE congregation_id = v_cong_id
              AND show_on_meeting_schedule = true
              AND end_date >= v_week_start
              AND start_date <= v_week_end
        ) e;
    ELSE
        v_events := '[]'::jsonb;
    END IF;

    RETURN jsonb_build_object(
        'weekId', v_clean_week,
        'weekDisplay', (
            SELECT wp.week_display
            FROM public.workbook_parts wp
            WHERE wp.week_id = v_clean_week AND wp.week_display IS NOT NULL
            LIMIT 1
        ),
        'congregation', coalesce(v_cong, '{}'::jsonb),
        'events', coalesce(v_events, '[]'::jsonb),
        'parts', v_parts
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.midweek_reassign_part(p_part_id uuid, p_new_publisher_id text, p_reason text DEFAULT NULL::text, p_is_substitution boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_part record;
    v_new_pub_name text;
    v_actor_pub text;
    v_prev_name text;
    v_effective_sub boolean;
    v_summary text;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        PERFORM public.assert_capability('schedules.midweek.manage', 'congregation', NULL);
    END IF;

    SELECT id, week_id, tipo_parte, part_title, resolved_publisher_id, resolved_publisher_name, raw_publisher_name, status, needs_reassignment
    INTO v_part
    FROM public.workbook_parts
    WHERE id = p_part_id;

    IF v_part.id IS NULL THEN
        RAISE EXCEPTION 'Parte de Meio de Semana não encontrada: %', p_part_id USING ERRCODE = 'P0002';
    END IF;

    IF coalesce(v_part.tipo_parte, '') ILIKE 'Cântico%' THEN
        RAISE EXCEPTION 'Cânticos da apostila não aceitam designação de publicador.' USING ERRCODE = '22023';
    END IF;

    IF coalesce(v_part.status, '') IN ('CANCELADA', 'CONCLUIDA') THEN
        RAISE EXCEPTION 'Não é possível redesignar uma parte já %.', v_part.status USING ERRCODE = '22023';
    END IF;

    SELECT data ->> 'name' INTO v_new_pub_name
    FROM public.publishers
    WHERE id = p_new_publisher_id AND congregation_id = v_cong_id;

    IF v_new_pub_name IS NULL THEN
        RAISE EXCEPTION 'Publicador de destino não encontrado: %', p_new_publisher_id USING ERRCODE = 'P0002';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    v_prev_name := coalesce(v_part.resolved_publisher_name, v_part.raw_publisher_name);
    v_effective_sub := coalesce(p_is_substitution, true)
        AND v_part.resolved_publisher_id IS NOT NULL
        AND v_part.resolved_publisher_id <> p_new_publisher_id;

    UPDATE public.workbook_parts
    SET resolved_publisher_id = p_new_publisher_id,
        resolved_publisher_name = v_new_pub_name,
        raw_publisher_name = v_new_pub_name,
        status = 'DESIGNADA',
        status_changed_at = now(),
        is_manual_override = true,
        is_substitution = v_effective_sub,
        substituted_publisher_name = CASE WHEN v_effective_sub THEN v_prev_name ELSE substituted_publisher_name END,
        needs_reassignment = false,
        reassignment_reason = NULL,
        reassignment_marked_at = NULL,
        reassignment_resolution = CASE WHEN coalesce(v_part.needs_reassignment, false) THEN 'replaced' ELSE reassignment_resolution END,
        updated_at = now()
    WHERE id = p_part_id;

    v_summary := CASE
        WHEN v_effective_sub THEN
            format('Substituição DAV: %s → %s.%s',
                coalesce(v_prev_name, 'Sem titular'),
                v_new_pub_name,
                CASE WHEN nullif(trim(coalesce(p_reason, '')), '') IS NOT NULL THEN ' Motivo: ' || trim(p_reason) ELSE '' END
            )
        ELSE
            format('Designação manual DAV para %s.%s',
                v_new_pub_name,
                CASE WHEN nullif(trim(coalesce(p_reason, '')), '') IS NOT NULL THEN ' Motivo: ' || trim(p_reason) ELSE '' END
            )
    END;

    INSERT INTO public.assignment_explanations (
        congregation_id, workbook_part_id, publisher_id, derived_state,
        decision_source, rules_version, summary_pt, factors, created_by
    ) VALUES (
        v_cong_id,
        p_part_id,
        p_new_publisher_id,
        CASE WHEN v_effective_sub THEN 'REASSIGNED' ELSE 'UNSENT' END,
        CASE WHEN v_effective_sub THEN 'substitution' ELSE 'manual_override' END,
        'dav-p3-v1',
        v_summary,
        jsonb_build_array(
            jsonb_build_object(
                'code', 'dav_manual_reassignment',
                'label', 'Redesignação Auditável DAV',
                'passed', true,
                'detail', v_summary
            )
        ),
        coalesce(v_actor_pub, auth.uid()::text, 'system')
    );

    RETURN jsonb_build_object(
        'partId', p_part_id,
        'weekId', v_part.week_id,
        'previousPublisherName', v_prev_name,
        'newPublisherId', p_new_publisher_id,
        'newPublisherName', v_new_pub_name,
        'isSubstitution', v_effective_sub,
        'status', 'DESIGNADA'
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.midweek_set_reassignment_flag(p_part_id uuid, p_needs_reassignment boolean, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_part record;
    v_actor_pub text;
    v_clean_reason text := nullif(trim(coalesce(p_reason, '')), '');
    v_summary text;
    v_flag boolean := coalesce(p_needs_reassignment, false);
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        PERFORM public.assert_capability('schedules.midweek.manage', 'congregation', NULL);
    END IF;

    SELECT id, week_id, tipo_parte, resolved_publisher_id, resolved_publisher_name, needs_reassignment
    INTO v_part
    FROM public.workbook_parts
    WHERE id = p_part_id;

    IF v_part.id IS NULL THEN
        RAISE EXCEPTION 'Parte de Meio de Semana não encontrada: %', p_part_id USING ERRCODE = 'P0002';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    UPDATE public.workbook_parts
    SET needs_reassignment = v_flag,
        reassignment_reason = CASE WHEN v_flag THEN coalesce(v_clean_reason, 'Marcada manualmente para substituição') ELSE NULL END,
        reassignment_marked_at = CASE WHEN v_flag THEN now() ELSE NULL END,
        reassignment_incident_id = CASE WHEN v_flag THEN gen_random_uuid() ELSE reassignment_incident_id END,
        reassignment_kind = CASE WHEN v_flag THEN 'manual_review' ELSE reassignment_kind END,
        reassignment_resolution = CASE
            WHEN v_flag THEN 'open'
            WHEN coalesce(v_part.needs_reassignment, false) THEN 'dismissed'
            ELSE reassignment_resolution
        END,
        updated_at = now()
    WHERE id = p_part_id;

    v_summary := CASE
        WHEN v_flag THEN
            'Marcada para substituição via DAV' || coalesce(': ' || v_clean_reason, '.')
        ELSE
            'Sinalização de substituição limpa manualmente via DAV.'
    END;

    INSERT INTO public.assignment_explanations (
        congregation_id, workbook_part_id, publisher_id, derived_state,
        decision_source, rules_version, summary_pt, factors, created_by
    ) VALUES (
        v_cong_id,
        p_part_id,
        v_part.resolved_publisher_id,
        CASE WHEN v_flag THEN 'DECLINED' ELSE 'PENDING' END,
        'manual_override',
        'dav-p3-v1',
        v_summary,
        jsonb_build_array(
            jsonb_build_object(
                'code', 'dav_reassignment_flag',
                'label', 'Sinalização de Substituição',
                'passed', NOT v_flag,
                'detail', v_summary
            )
        ),
        coalesce(v_actor_pub, auth.uid()::text, 'system')
    );

    RETURN jsonb_build_object(
        'partId', p_part_id,
        'needsReassignment', v_flag,
        'reassignmentReason', CASE WHEN v_flag THEN coalesce(v_clean_reason, 'Marcada manualmente para substituição') ELSE NULL END
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.pw_assign_shift(p_shift_date date, p_start_time text, p_end_time text, p_location_code text DEFAULT 'ponto_central'::text, p_publisher_ids text[] DEFAULT ARRAY[]::text[], p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_loc_id uuid;
    v_shift_id uuid;
    v_actor_pub text;
    v_pid text;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        PERFORM public.assert_capability('schedules.public_witnessing.manage', 'congregation', NULL);
    END IF;

    SELECT id INTO v_loc_id
    FROM public.pw_locations
    WHERE congregation_id = v_cong_id AND code = coalesce(p_location_code, 'ponto_central')
    LIMIT 1;

    IF v_loc_id IS NULL THEN
        INSERT INTO public.pw_locations (congregation_id, code, name)
        VALUES (v_cong_id, coalesce(p_location_code, 'ponto_central'), coalesce(p_location_code, 'Ponto Central'))
        RETURNING id INTO v_loc_id;
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    INSERT INTO public.pw_shifts (
        congregation_id, location_id, shift_date, start_time, end_time, notes, created_by
    ) VALUES (
        v_cong_id, v_loc_id, p_shift_date, p_start_time, p_end_time, p_notes, coalesce(v_actor_pub, auth.uid()::text, 'system')
    )
    ON CONFLICT (congregation_id, location_id, shift_date, start_time)
    DO UPDATE SET
        end_time = EXCLUDED.end_time,
        notes = coalesce(EXCLUDED.notes, public.pw_shifts.notes),
        updated_at = now()
    RETURNING id INTO v_shift_id;

    DELETE FROM public.pw_shift_assignments WHERE shift_id = v_shift_id;

    FOREACH v_pid IN ARRAY coalesce(p_publisher_ids, ARRAY[]::text[]) LOOP
        INSERT INTO public.pw_shift_assignments (shift_id, publisher_id, status)
        VALUES (v_shift_id, v_pid, 'assigned')
        ON CONFLICT DO NOTHING;
    END LOOP;

    RETURN jsonb_build_object(
        'shift_id', v_shift_id,
        'shift_date', p_shift_date,
        'start_time', p_start_time,
        'end_time', p_end_time,
        'assigned_count', coalesce(array_length(p_publisher_ids, 1), 0)
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.pw_list_availability(p_publisher_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_can_manage boolean := false;
    v_effective_pub text;
    v_rows jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    v_can_manage :=
        public.rvm_is_trusted_db_caller()
        OR public.is_admin()
        OR public.has_effective_capability('schedules.public_witnessing.manage');

    IF NOT v_can_manage THEN
        IF v_actor_pub IS NULL THEN
            RAISE EXCEPTION 'Perfil sem publicador vinculado.' USING ERRCODE='42501';
        END IF;
        v_effective_pub := v_actor_pub;
        IF p_publisher_id IS NOT NULL AND p_publisher_id IS DISTINCT FROM v_actor_pub THEN
            RAISE EXCEPTION 'Acesso negado para consultar disponibilidade de outro publicador.' USING ERRCODE = '42501';
        END IF;
    ELSE
        v_effective_pub := p_publisher_id;
    END IF;

    SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.publisher_name ASC, t.weekday ASC, t.period ASC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            pa.id,
            pa.publisher_id,
            coalesce(pub.data ->> 'name', pa.publisher_id) AS publisher_name,
            pa.weekday,
            pa.period,
            pa.is_available,
            pa.notes
        FROM public.pw_availability pa
        LEFT JOIN public.publishers pub ON pub.id = pa.publisher_id
        WHERE pa.congregation_id = v_cong_id
          AND (v_effective_pub IS NULL OR pa.publisher_id = v_effective_pub)
    ) t;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

CREATE OR REPLACE FUNCTION public.pw_list_locations()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_rows jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND auth.uid() IS NULL
    THEN
        RAISE EXCEPTION 'Autenticação obrigatória para listar pontos de Testemunho Público.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.is_active DESC, t.name ASC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT id, code, name, address, is_active
        FROM public.pw_locations
        WHERE congregation_id = v_cong_id
    ) t;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

CREATE OR REPLACE FUNCTION public.pw_list_shifts(p_start_date date, p_end_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_rows jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('schedules.view')
       AND NOT public.has_effective_capability('schedules.public_witnessing.manage')
    THEN
        RAISE EXCEPTION 'Acesso negado para listar turnos de Testemunho Público.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.shift_date ASC, t.start_time ASC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            ps.id,
            ps.shift_date,
            ps.start_time,
            ps.end_time,
            ps.location_id,
            loc.code AS location_code,
            loc.name AS location_name,
            loc.address AS location_address,
            ps.notes,
            coalesce(
                (
                    SELECT jsonb_agg(
                        jsonb_build_object(
                            'publisher_id', psa.publisher_id,
                            'publisher_name', coalesce(pub.data ->> 'name', psa.publisher_id),
                            'status', psa.status
                        )
                        ORDER BY coalesce(pub.data ->> 'name', psa.publisher_id)
                    )
                    FROM public.pw_shift_assignments psa
                    LEFT JOIN public.publishers pub ON pub.id = psa.publisher_id
                    WHERE psa.shift_id = ps.id
                ),
                '[]'::jsonb
            ) AS assignments
        FROM public.pw_shifts ps
        JOIN public.pw_locations loc ON loc.id = ps.location_id
        WHERE ps.congregation_id = v_cong_id
          AND ps.shift_date BETWEEN p_start_date AND p_end_date
    ) t;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

CREATE OR REPLACE FUNCTION public.pw_set_availability(p_publisher_id text, p_weekday smallint, p_period text, p_is_available boolean DEFAULT true, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_id uuid;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('schedules.public_witnessing.manage')
       AND v_actor_pub IS DISTINCT FROM p_publisher_id
    THEN
        RAISE EXCEPTION 'Acesso negado para alterar disponibilidade de Testemunho Público.' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.pw_availability (
        congregation_id, publisher_id, weekday, period, is_available, notes
    ) VALUES (
        v_cong_id, p_publisher_id, p_weekday, p_period, coalesce(p_is_available, true), p_notes
    )
    ON CONFLICT (congregation_id, publisher_id, weekday, period)
    DO UPDATE SET
        is_available = EXCLUDED.is_available,
        notes = coalesce(EXCLUDED.notes, public.pw_availability.notes),
        updated_at = now()
    RETURNING id INTO v_id;

    RETURN jsonb_build_object(
        'id', v_id,
        'publisher_id', p_publisher_id,
        'weekday', p_weekday,
        'period', p_period,
        'is_available', coalesce(p_is_available, true)
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.pw_upsert_location(p_code text, p_name text, p_address text DEFAULT NULL::text, p_is_active boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_clean_code text := lower(regexp_replace(trim(coalesce(p_code, '')), '[^a-zA-Z0-9_]+', '_', 'g'));
    v_clean_name text := trim(coalesce(p_name, ''));
    v_id uuid;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        PERFORM public.assert_capability('schedules.public_witnessing.manage', 'congregation', NULL);
    END IF;

    IF v_clean_code = '' OR v_clean_name = '' THEN
        RAISE EXCEPTION 'Código e nome do ponto de Testemunho Público são obrigatórios.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.pw_locations (congregation_id, code, name, address, is_active)
    VALUES (
        v_cong_id,
        v_clean_code,
        v_clean_name,
        nullif(trim(coalesce(p_address, '')), ''),
        coalesce(p_is_active, true)
    )
    ON CONFLICT (congregation_id, code)
    DO UPDATE SET
        name = EXCLUDED.name,
        address = EXCLUDED.address,
        is_active = EXCLUDED.is_active
    RETURNING id INTO v_id;

    RETURN jsonb_build_object(
        'id', v_id,
        'code', v_clean_code,
        'name', v_clean_name,
        'address', nullif(trim(coalesce(p_address, '')), ''),
        'is_active', coalesce(p_is_active, true)
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.schedules_assign_support_slot(p_slot_date date, p_schedule_type_code text, p_template_code text, p_publisher_id text DEFAULT NULL::text, p_field_group_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_req_cap text;
    v_tpl_id uuid;
    v_tpl_label text;
    v_actor_pub text;
    v_slot_id uuid;
    v_pub_name text;
    v_grp_name text;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    SELECT required_capability INTO v_req_cap
    FROM public.schedule_types
    WHERE code = p_schedule_type_code;

    IF v_req_cap IS NULL THEN
        RAISE EXCEPTION 'Tipo de escala desconhecido: %', p_schedule_type_code USING ERRCODE = '22023';
    END IF;

    IF NOT public.rvm_is_trusted_db_caller() THEN
        PERFORM public.assert_capability(v_req_cap, 'congregation', NULL);
    END IF;

    SELECT id, label INTO v_tpl_id, v_tpl_label
    FROM public.slot_templates
    WHERE congregation_id = v_cong_id
      AND schedule_type_code = p_schedule_type_code
      AND code = p_template_code
    LIMIT 1;

    IF v_tpl_id IS NULL THEN
        RAISE EXCEPTION 'Posto "%" não encontrado na escala "%".', p_template_code, p_schedule_type_code
            USING ERRCODE = 'P0002';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    INSERT INTO public.schedule_slots (
        congregation_id, slot_date, schedule_type_code, template_id,
        assignee_publisher_id, assigned_field_group_id, status, notes, assigned_by
    ) VALUES (
        v_cong_id, p_slot_date, p_schedule_type_code, v_tpl_id,
        p_publisher_id, p_field_group_id, 'assigned', p_notes, coalesce(v_actor_pub, auth.uid()::text, 'system')
    )
    ON CONFLICT (congregation_id, slot_date, template_id)
    DO UPDATE SET
        assignee_publisher_id = EXCLUDED.assignee_publisher_id,
        assigned_field_group_id = EXCLUDED.assigned_field_group_id,
        status = 'assigned',
        confirmed_at = NULL,
        notes = coalesce(EXCLUDED.notes, public.schedule_slots.notes),
        assigned_by = EXCLUDED.assigned_by,
        updated_at = now()
    RETURNING id INTO v_slot_id;

    SELECT data ->> 'name' INTO v_pub_name FROM public.publishers WHERE id = p_publisher_id;
    SELECT name INTO v_grp_name FROM public.field_groups WHERE id = p_field_group_id;

    RETURN jsonb_build_object(
        'id', v_slot_id,
        'slot_date', p_slot_date,
        'schedule_type_code', p_schedule_type_code,
        'template_code', p_template_code,
        'template_label', v_tpl_label,
        'assignee_publisher_id', p_publisher_id,
        'assignee_name', v_pub_name,
        'assigned_field_group_id', p_field_group_id,
        'assigned_field_group_name', v_grp_name,
        'status', 'assigned'
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.schedules_confirm_support_slot(p_slot_id uuid, p_accept boolean, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_assignee text;
    v_req_cap text;
    v_actor_pub text;
    v_new_status text := CASE WHEN p_accept THEN 'confirmed' ELSE 'refused' END;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    SELECT ss.assignee_publisher_id, st.required_capability
    INTO v_assignee, v_req_cap
    FROM public.schedule_slots ss
    JOIN public.schedule_types st ON st.code = ss.schedule_type_code
    WHERE ss.id = p_slot_id;

    IF v_req_cap IS NULL THEN
        RAISE EXCEPTION 'Posto % não encontrado.', p_slot_id USING ERRCODE = 'P0002';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability(v_req_cap)
       AND v_actor_pub IS DISTINCT FROM v_assignee
       AND NOT public.is_active_family_delegate(v_assignee, 'confirm')
    THEN
        RAISE EXCEPTION 'Acesso negado para confirmar ou recusar este posto de apoio.' USING ERRCODE = '42501';
    END IF;

    UPDATE public.schedule_slots
    SET status = v_new_status,
        confirmed_at = CASE WHEN p_accept THEN now() ELSE NULL END,
        notes = coalesce(p_notes, notes),
        updated_at = now()
    WHERE id = p_slot_id;

    RETURN jsonb_build_object('id', p_slot_id, 'status', v_new_status);
END;
$function$;

CREATE OR REPLACE FUNCTION public.schedules_list_slot_templates(p_schedule_type_code text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_rows jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND auth.uid() IS NULL
    THEN
        RAISE EXCEPTION 'Autenticação obrigatória para listar modelos de escalas.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.type_sort ASC, t.sort_order ASC, t.label ASC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            tpl.id,
            tpl.schedule_type_code,
            st.label AS schedule_type_label,
            st.supports_field_group,
            st.sort_order AS type_sort,
            tpl.code,
            tpl.label,
            tpl.required_privilege_key,
            tpl.location,
            tpl.default_slots_per_event,
            tpl.sort_order,
            tpl.is_active
        FROM public.slot_templates tpl
        JOIN public.schedule_types st ON st.code = tpl.schedule_type_code
        WHERE tpl.congregation_id = v_cong_id
          AND tpl.is_active = true
          AND (p_schedule_type_code IS NULL OR tpl.schedule_type_code = p_schedule_type_code)
    ) t;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

CREATE OR REPLACE FUNCTION public.schedules_list_support_slots(p_start_date date, p_end_date date, p_schedule_type_code text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_can_view_all boolean := false;
    v_rows jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    v_can_view_all :=
        public.rvm_is_trusted_db_caller()
        OR public.is_admin()
        OR public.has_effective_capability('schedules.view')
        OR public.has_effective_capability('schedules.av.manage')
        OR public.has_effective_capability('schedules.attendants.manage')
        OR public.has_effective_capability('schedules.cleaning.manage')
        OR public.has_effective_capability('schedules.field_ministry.manage')
        OR public.has_effective_capability('schedules.maintenance.manage')
        OR public.has_effective_capability('schedules.custom.manage');

    SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.slot_date ASC, t.sort_order ASC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            ss.id,
            ss.slot_date,
            ss.schedule_type_code,
            st.label AS schedule_type_label,
            tpl.code AS template_code,
            tpl.label AS template_label,
            tpl.location AS template_location,
            tpl.required_privilege_key,
            tpl.sort_order,
            ss.assignee_publisher_id,
            p.data ->> 'name' AS assignee_name,
            ss.assigned_field_group_id,
            fg.name AS assigned_field_group_name,
            ss.status,
            ss.notes
        FROM public.schedule_slots ss
        JOIN public.schedule_types st ON st.code = ss.schedule_type_code
        JOIN public.slot_templates tpl ON tpl.id = ss.template_id
        LEFT JOIN public.publishers p ON p.id = ss.assignee_publisher_id
        LEFT JOIN public.field_groups fg ON fg.id = ss.assigned_field_group_id
        WHERE ss.congregation_id = v_cong_id
          AND ss.slot_date BETWEEN p_start_date AND p_end_date
          AND (p_schedule_type_code IS NULL OR ss.schedule_type_code = p_schedule_type_code)
          AND (v_can_view_all OR ss.assignee_publisher_id = v_actor_pub)
    ) t;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

CREATE OR REPLACE FUNCTION public.schedules_upsert_slot_template(p_schedule_type_code text, p_code text, p_label text, p_required_privilege_key text DEFAULT NULL::text, p_location text DEFAULT NULL::text, p_sort_order integer DEFAULT 100, p_is_active boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_req_cap text;
    v_clean_code text := lower(regexp_replace(trim(coalesce(p_code, '')), '[^a-zA-Z0-9_]+', '_', 'g'));
    v_clean_label text := trim(coalesce(p_label, ''));
    v_id uuid;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    SELECT required_capability INTO v_req_cap
    FROM public.schedule_types
    WHERE code = p_schedule_type_code;

    IF v_req_cap IS NULL THEN
        RAISE EXCEPTION 'Tipo de escala inválido: %', p_schedule_type_code USING ERRCODE = '22023';
    END IF;

    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('congregation.admin')
       AND NOT public.has_effective_capability(v_req_cap)
    THEN
        RAISE EXCEPTION 'Acesso negado para configurar modelos desta escala.' USING ERRCODE = '42501';
    END IF;

    IF v_clean_code = '' OR v_clean_label = '' THEN
        RAISE EXCEPTION 'Código e rótulo do posto são obrigatórios.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.slot_templates (
        congregation_id, schedule_type_code, code, label,
        required_privilege_key, location, sort_order, is_active
    ) VALUES (
        v_cong_id, p_schedule_type_code, v_clean_code, v_clean_label,
        nullif(trim(coalesce(p_required_privilege_key, '')), ''),
        nullif(trim(coalesce(p_location, '')), ''),
        coalesce(p_sort_order, 100),
        coalesce(p_is_active, true)
    )
    ON CONFLICT (congregation_id, schedule_type_code, code)
    DO UPDATE SET
        label = EXCLUDED.label,
        required_privilege_key = EXCLUDED.required_privilege_key,
        location = EXCLUDED.location,
        sort_order = EXCLUDED.sort_order,
        is_active = EXCLUDED.is_active
    RETURNING id INTO v_id;

    RETURN jsonb_build_object(
        'id', v_id,
        'schedule_type_code', p_schedule_type_code,
        'code', v_clean_code,
        'label', v_clean_label,
        'required_privilege_key', nullif(trim(coalesce(p_required_privilege_key, '')), ''),
        'location', nullif(trim(coalesce(p_location, '')), ''),
        'sort_order', coalesce(p_sort_order, 100),
        'is_active', coalesce(p_is_active, true)
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.secretariat_close_month(p_reference_year smallint, p_reference_month smallint, p_status text DEFAULT 'closed'::text, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'rm', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_service_year smallint := CASE WHEN p_reference_month >= 9 THEN p_reference_year + 1 ELSE p_reference_year END;
    v_summary jsonb;
    v_id uuid;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        PERFORM public.assert_capability('reports.field_service.enter', 'congregation', NULL);
    END IF;

    IF p_status NOT IN ('open', 'closed', 'submitted_branch') THEN
        RAISE EXCEPTION 'Status de fechamento inválido: %', p_status USING ERRCODE = '22023';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    SELECT jsonb_build_object(
        'reports_count', count(*)::int,
        'preached_count', count(*) FILTER (WHERE has_preached)::int,
        'total_bible_studies', coalesce(sum(bible_studies), 0)::int,
        'auxiliary_pioneers_count', count(*) FILTER (WHERE is_auxiliary_pioneer)::int,
        'auxiliary_pioneers_hours', coalesce(sum(hours) FILTER (WHERE is_auxiliary_pioneer), 0),
        'regular_pioneers_count', count(*) FILTER (WHERE is_regular_pioneer)::int,
        'regular_pioneers_hours', coalesce(sum(hours) FILTER (WHERE is_regular_pioneer), 0)
    )
    INTO v_summary
    FROM rm.monthly_reports
    WHERE congregation_id = v_cong_id
      AND reference_year = p_reference_year
      AND reference_month = p_reference_month;

    INSERT INTO public.month_closures (
        congregation_id, reference_year, reference_month, service_year,
        status, submitted_at, closed_by, summary_json, notes
    ) VALUES (
        v_cong_id, p_reference_year, p_reference_month, v_service_year,
        p_status,
        CASE WHEN p_status IN ('closed', 'submitted_branch') THEN now() ELSE NULL END,
        coalesce(v_actor_pub, auth.uid()::text, 'system'),
        v_summary,
        p_notes
    )
    ON CONFLICT (congregation_id, reference_year, reference_month)
    DO UPDATE SET
        status = EXCLUDED.status,
        submitted_at = coalesce(EXCLUDED.submitted_at, public.month_closures.submitted_at),
        closed_by = EXCLUDED.closed_by,
        summary_json = EXCLUDED.summary_json,
        notes = coalesce(EXCLUDED.notes, public.month_closures.notes),
        updated_at = now()
    RETURNING id INTO v_id;

    -- Espelho retrocompatível em rm.month_control
    INSERT INTO rm.month_control (
        congregation_id, reference_year, reference_month, is_open, closed_at
    ) VALUES (
        v_cong_id, p_reference_year, p_reference_month, (p_status = 'open'),
        CASE WHEN p_status = 'open' THEN NULL ELSE now() END
    )
    ON CONFLICT (congregation_id, reference_year, reference_month)
    DO UPDATE SET
        is_open = EXCLUDED.is_open,
        closed_at = EXCLUDED.closed_at,
        updated_at = now();

    RETURN jsonb_build_object(
        'id', v_id,
        'reference_year', p_reference_year,
        'reference_month', p_reference_month,
        'service_year', v_service_year,
        'status', p_status,
        'summary', v_summary
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.secretariat_delete_absence(p_absence_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_pub_id text;
    v_actor_pub text;
    v_mondays text[];
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    SELECT publisher_id INTO v_pub_id FROM public.publisher_absences WHERE id = p_absence_id;
    IF v_pub_id IS NULL THEN
        RAISE EXCEPTION 'Ausência % não encontrada.', p_absence_id USING ERRCODE = 'P0002';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('schedules.midweek.manage')
       AND NOT public.has_effective_capability('congregation.admin')
       AND v_actor_pub IS DISTINCT FROM v_pub_id
       AND NOT public.is_active_family_delegate(v_pub_id, 'absence')
    THEN
        RAISE EXCEPTION 'Acesso negado para remover ausência.' USING ERRCODE = '42501';
    END IF;

    UPDATE public.publisher_absences
    SET is_active = false, updated_at = now()
    WHERE id = p_absence_id;

    v_mondays := public.sync_publisher_absences_to_legacy_jsonb(v_pub_id);

    RETURN jsonb_build_object(
        'id', p_absence_id,
        'publisher_id', v_pub_id,
        'removed', true,
        'mirrored_exception_dates', to_jsonb(v_mondays)
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.secretariat_get_co_visit_package(p_service_year integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'rm', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_sy integer;
    v_s10 jsonb;
    v_next_visit jsonb;
    v_groups jsonb;
    v_pioneers jsonb;
    v_attention jsonb;
    v_latest_ym integer;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('reports.field_service.enter')
       AND NOT public.has_effective_capability('congregation.admin')
    THEN
        RAISE EXCEPTION 'Acesso negado para gerar Pacote da Visita do SC.' USING ERRCODE = '42501';
    END IF;

    v_sy := coalesce(
        p_service_year,
        CASE WHEN EXTRACT(MONTH FROM current_date)::int >= 9 THEN EXTRACT(YEAR FROM current_date)::int + 1 ELSE EXTRACT(YEAR FROM current_date)::int END
    );

    v_s10 := public.secretariat_get_s10_analysis(v_sy);

    SELECT jsonb_build_object(
        'title', ce.title,
        'startDate', ce.start_date,
        'endDate', ce.end_date,
        'notes', ce.notes
    )
    INTO v_next_visit
    FROM public.congregation_events ce
    WHERE ce.congregation_id = v_cong_id
      AND ce.event_type = 'co_visit'
      AND ce.end_date >= current_date
    ORDER BY ce.start_date ASC
    LIMIT 1;

    SELECT coalesce(jsonb_agg(row_to_json(g) ORDER BY g.group_number ASC, g.name ASC), '[]'::jsonb)
    INTO v_groups
    FROM (
        SELECT
            fg.id,
            fg.group_number,
            fg.name,
            p_over.data ->> 'name' AS overseer_name,
            p_asst.data ->> 'name' AS assistant_name,
            (
                SELECT count(*)::int FROM public.publishers p
                WHERE p.field_group_id = fg.id AND coalesce((p.data ->> 'isServing')::boolean, false) = true
            ) AS active_members
        FROM public.field_groups fg
        LEFT JOIN public.publishers p_over ON p_over.id = fg.overseer_publisher_id
        LEFT JOIN public.publishers p_asst ON p_asst.id = fg.assistant_publisher_id
        WHERE fg.congregation_id = v_cong_id AND fg.is_active = true
    ) g;

    SELECT coalesce(jsonb_agg(row_to_json(pr) ORDER BY pr.publisher_name ASC), '[]'::jsonb)
    INTO v_pioneers
    FROM (
        SELECT
            p.id AS publisher_id,
            coalesce(p.data ->> 'name', p.id) AS publisher_name,
            fg.name AS field_group_name,
            count(mr.id)::int AS months_reported,
            coalesce(sum(mr.hours), 0) AS total_hours,
            coalesce(round(avg(mr.hours) FILTER (WHERE mr.hours IS NOT NULL), 1), 0) AS avg_hours,
            coalesce(round(avg(mr.bible_studies) FILTER (WHERE mr.has_preached), 1), 0) AS avg_studies
        FROM public.publishers p
        LEFT JOIN public.field_groups fg ON fg.id = p.field_group_id
        LEFT JOIN public.v_secretariat_monthly_reports mr
            ON mr.publisher_id = p.id AND mr.service_year = v_sy AND mr.congregation_id = v_cong_id
        WHERE p.congregation_id = v_cong_id
          AND coalesce((p.data ->> 'isServing')::boolean, false) = true
          AND coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', '') IN ('regular_pioneer', 'special_pioneer')
        GROUP BY p.id, p.data, fg.name
    ) pr;

    SELECT coalesce(max(reference_year::int * 12 + reference_month::int), EXTRACT(YEAR FROM current_date)::int * 12 + EXTRACT(MONTH FROM current_date)::int - 1)
    INTO v_latest_ym
    FROM public.v_secretariat_monthly_reports
    WHERE congregation_id = v_cong_id;

    SELECT coalesce(jsonb_agg(row_to_json(att) ORDER BY att.missed_months DESC, att.publisher_name ASC), '[]'::jsonb)
    INTO v_attention
    FROM (
        SELECT
            p.id AS publisher_id,
            coalesce(p.data ->> 'name', p.id) AS publisher_name,
            fg.name AS field_group_name,
            CASE
                WHEN max(CASE WHEN mr.has_preached THEN mr.reference_year::int * 12 + mr.reference_month::int END) IS NULL THEN 6
                ELSE greatest(0, v_latest_ym - max(CASE WHEN mr.has_preached THEN mr.reference_year::int * 12 + mr.reference_month::int END))
            END AS missed_months
        FROM public.publishers p
        LEFT JOIN public.field_groups fg ON fg.id = p.field_group_id
        LEFT JOIN public.v_secretariat_monthly_reports mr
            ON mr.publisher_id = p.id AND mr.congregation_id = v_cong_id
        WHERE p.congregation_id = v_cong_id
          AND (
              coalesce((p.data ->> 'isServing')::boolean, false) = true
              OR coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', '') = 'inactive'
          )
        GROUP BY p.id, p.data, fg.name
        HAVING (
            max(CASE WHEN mr.has_preached THEN mr.reference_year::int * 12 + mr.reference_month::int END) IS NULL
            OR (v_latest_ym - max(CASE WHEN mr.has_preached THEN mr.reference_year::int * 12 + mr.reference_month::int END)) >= 1
        )
    ) att;

    RETURN jsonb_build_object(
        'generatedAt', now(),
        'serviceYear', v_sy,
        'nextCoVisit', v_next_visit,
        's10', v_s10,
        'fieldGroups', v_groups,
        'regularPioneers', v_pioneers,
        'pastoralAttention', v_attention
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.secretariat_get_s10_analysis(p_service_year integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'rm', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_sy integer;
    v_cong jsonb;
    v_headcount jsonb;
    v_monthly jsonb;
    v_annual jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('reports.field_service.enter')
       AND NOT public.has_effective_capability('congregation.admin')
    THEN
        RAISE EXCEPTION 'Acesso negado para consultar Análise Anual S-10.' USING ERRCODE = '42501';
    END IF;

    v_sy := coalesce(
        p_service_year,
        CASE WHEN EXTRACT(MONTH FROM current_date)::int >= 9 THEN EXTRACT(YEAR FROM current_date)::int + 1 ELSE EXTRACT(YEAR FROM current_date)::int END
    );

    SELECT jsonb_build_object(
        'name', c.name,
        'congregationNumber', c.congregation_number
    )
    INTO v_cong
    FROM public.congregations c
    WHERE c.id = v_cong_id;

    SELECT jsonb_build_object(
        'activePublishers', count(*) FILTER (WHERE coalesce((p.data ->> 'isServing')::boolean, false) = true)::int,
        'inactivePublishers', count(*) FILTER (
            WHERE coalesce((p.data ->> 'isServing')::boolean, false) = false
               OR coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', '') = 'inactive'
        )::int,
        'elders', count(*) FILTER (WHERE coalesce((p.data ->> 'isServing')::boolean, false) = true AND coalesce(p.data ->> 'condition', '') IN ('Ancião', 'Anciao'))::int,
        'ministerialServants', count(*) FILTER (WHERE coalesce((p.data ->> 'isServing')::boolean, false) = true AND coalesce(p.data ->> 'condition', '') = 'Servo Ministerial')::int,
        'regularPioneers', count(*) FILTER (WHERE coalesce((p.data ->> 'isServing')::boolean, false) = true AND coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', '') = 'regular_pioneer')::int,
        'continuousAuxPioneers', count(*) FILTER (WHERE coalesce((p.data ->> 'isServing')::boolean, false) = true AND coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', '') = 'continuous_auxiliary_pioneer')::int,
        'unbaptizedPublishers', count(*) FILTER (WHERE coalesce((p.data ->> 'isServing')::boolean, false) = true AND coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', '') = 'unbaptized_publisher')::int,
        'fieldGroups', (SELECT count(*)::int FROM public.field_groups fg WHERE fg.congregation_id = v_cong_id AND fg.is_active = true)
    )
    INTO v_headcount
    FROM public.publishers p
    WHERE p.congregation_id = v_cong_id;

    WITH sy_calendar AS (
        SELECT
            ord,
            CASE WHEN m >= 9 THEN (v_sy - 1) ELSE v_sy END AS ref_year,
            m AS ref_month
        FROM unnest(ARRAY[9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8]) WITH ORDINALITY AS t(m, ord)
    ),
    rep_agg AS (
        SELECT
            mr.reference_year,
            mr.reference_month,
            count(*) FILTER (WHERE mr.has_preached)::int AS total_active,
            count(*) FILTER (
                WHERE mr.has_preached AND NOT coalesce(mr.is_auxiliary_pioneer, false)
                  AND NOT coalesce(mr.is_regular_pioneer, false) AND NOT coalesce(mr.is_special_pioneer, false)
            )::int AS publishers_count,
            count(*) FILTER (WHERE mr.has_preached AND coalesce(mr.is_auxiliary_pioneer, false))::int AS aux_pioneers_count,
            count(*) FILTER (WHERE mr.has_preached AND coalesce(mr.is_regular_pioneer, false))::int AS reg_pioneers_count,
            coalesce(sum(mr.hours) FILTER (WHERE mr.has_preached), 0) AS total_hours,
            coalesce(sum(mr.bible_studies) FILTER (WHERE mr.has_preached), 0)::int AS total_studies
        FROM public.v_secretariat_monthly_reports mr
        WHERE mr.congregation_id = v_cong_id
          AND mr.service_year = v_sy
        GROUP BY mr.reference_year, mr.reference_month
    ),
    att_agg AS (
        SELECT
            reference_year,
            reference_month,
            max(average_attendance) FILTER (WHERE meeting_type = 'midweek') AS midweek_avg,
            max(average_attendance) FILTER (WHERE meeting_type = 'weekend') AS weekend_avg
        FROM public.v_attendance_s88_monthly
        WHERE congregation_id = v_cong_id
          AND service_year = v_sy
        GROUP BY reference_year, reference_month
    ),
    joined AS (
        SELECT
            c.ord,
            c.ref_year AS "referenceYear",
            c.ref_month AS "referenceMonth",
            coalesce(r.total_active, 0) AS "totalReporting",
            coalesce(r.publishers_count, 0) AS "publishersCount",
            coalesce(r.aux_pioneers_count, 0) AS "auxPioneersCount",
            coalesce(r.reg_pioneers_count, 0) AS "regPioneersCount",
            coalesce(r.total_hours, 0) AS "totalHours",
            coalesce(r.total_studies, 0) AS "totalStudies",
            a.midweek_avg AS "midweekAttendanceAvg",
            a.weekend_avg AS "weekendAttendanceAvg"
        FROM sy_calendar c
        LEFT JOIN rep_agg r ON r.reference_year = c.ref_year AND r.reference_month = c.ref_month
        LEFT JOIN att_agg a ON a.reference_year = c.ref_year AND a.reference_month = c.ref_month
    )
    SELECT
        coalesce(jsonb_agg(row_to_json(j) ORDER BY j.ord ASC), '[]'::jsonb),
        jsonb_build_object(
            'monthsWithData', count(*) FILTER (WHERE j."totalReporting" > 0)::int,
            'peakPublishers', coalesce(max(j."totalReporting"), 0)::int,
            'avgPublishers', coalesce(round(avg(j."totalReporting") FILTER (WHERE j."totalReporting" > 0), 1), 0),
            'avgAuxPioneers', coalesce(round(avg(j."auxPioneersCount") FILTER (WHERE j."totalReporting" > 0), 1), 0),
            'avgRegPioneers', coalesce(round(avg(j."regPioneersCount") FILTER (WHERE j."totalReporting" > 0), 1), 0),
            'totalHours', coalesce(sum(j."totalHours"), 0),
            'avgBibleStudies', coalesce(round(avg(j."totalStudies") FILTER (WHERE j."totalReporting" > 0), 1), 0),
            'avgMidweekAttendance', coalesce(round(avg(j."midweekAttendanceAvg") FILTER (WHERE j."midweekAttendanceAvg" IS NOT NULL), 1), 0),
            'avgWeekendAttendance', coalesce(round(avg(j."weekendAttendanceAvg") FILTER (WHERE j."weekendAttendanceAvg" IS NOT NULL), 1), 0)
        )
    INTO v_monthly, v_annual
    FROM joined j;

    RETURN jsonb_build_object(
        'serviceYear', v_sy,
        'congregation', coalesce(v_cong, '{}'::jsonb),
        'headcount', v_headcount,
        'monthly', v_monthly,
        'annual', v_annual
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.secretariat_get_s21_card(p_publisher_id text, p_service_year integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'rm', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_actor_group uuid;
    v_target_group uuid;
    v_sy integer;
    v_pub jsonb;
    v_cong jsonb;
    v_months jsonb;
    v_totals jsonb;
    v_avail_years jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;
    SELECT field_group_id INTO v_actor_group FROM public.publishers WHERE id = v_actor_pub;
    SELECT field_group_id INTO v_target_group FROM public.publishers WHERE id = p_publisher_id;

    IF NOT EXISTS (SELECT 1 FROM public.publishers WHERE id = p_publisher_id AND congregation_id = v_cong_id) THEN
        RAISE EXCEPTION 'Publicador % não encontrado.', p_publisher_id USING ERRCODE = 'P0002';
    END IF;

    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('reports.field_service.enter')
       AND NOT (public.has_effective_capability('reports.group.view') AND v_actor_group IS NOT NULL AND v_actor_group = v_target_group)
       AND v_actor_pub IS DISTINCT FROM p_publisher_id
    THEN
        RAISE EXCEPTION 'Acesso negado ao Cartão S-21 deste publicador.' USING ERRCODE = '42501';
    END IF;

    v_sy := coalesce(
        p_service_year,
        CASE WHEN EXTRACT(MONTH FROM current_date)::int >= 9 THEN EXTRACT(YEAR FROM current_date)::int + 1 ELSE EXTRACT(YEAR FROM current_date)::int END
    );

    SELECT jsonb_build_object(
        'name', c.name,
        'congregationNumber', c.congregation_number
    )
    INTO v_cong
    FROM public.congregations c
    WHERE c.id = v_cong_id;

    SELECT jsonb_build_object(
        'publisherId', p.id,
        'name', coalesce(p.data ->> 'name', p.id),
        'gender', coalesce(p.data ->> 'gender', 'brother'),
        'condition', coalesce(p.data ->> 'condition', 'Publicador'),
        'serviceStatus', coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', 'baptized_publisher'),
        'birthDate', coalesce(p.data -> 'canonicalProfile' ->> 'birthDate', to_char(rp.birth_date, 'YYYY-MM-DD')),
        'baptismDate', coalesce(p.data -> 'canonicalProfile' ->> 'baptismDate', to_char(rp.baptism_date, 'YYYY-MM-DD')),
        'hopeClass', coalesce(rp.hope_class, 'Outras Ovelhas'),
        'fieldGroupName', coalesce(fg.name, p.data -> 'canonicalProfile' ->> 'fieldGroupName'),
        'isElder', coalesce(p.data ->> 'condition', '') IN ('Ancião', 'Anciao'),
        'isMinisterialServant', coalesce(p.data ->> 'condition', '') = 'Servo Ministerial',
        'isRegularPioneer', coalesce(rp.is_regular_pioneer, (p.data -> 'canonicalProfile' ->> 'serviceStatus') = 'regular_pioneer'),
        'isSpecialPioneer', coalesce(rp.is_special_pioneer, (p.data -> 'canonicalProfile' ->> 'serviceStatus') = 'special_pioneer'),
        'pioneerStartDate', to_char(rp.pioneer_start_date, 'YYYY-MM-DD')
    )
    INTO v_pub
    FROM public.publishers p
    LEFT JOIN public.field_groups fg ON fg.id = p.field_group_id
    LEFT JOIN public.external_identities ei
        ON ei.entity_type = 'publisher' AND ei.provider = 'rm_legacy' AND ei.entity_id = p.id
    LEFT JOIN rm.publishers rp ON rp.id::text = ei.external_id
    WHERE p.id = p_publisher_id
    LIMIT 1;

    WITH sy_calendar AS (
        SELECT
            ord,
            CASE WHEN m >= 9 THEN (v_sy - 1) ELSE v_sy END AS ref_year,
            m AS ref_month
        FROM unnest(ARRAY[9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8]) WITH ORDINALITY AS t(m, ord)
    ),
    pub_reports AS (
        SELECT DISTINCT ON (v.reference_year, v.reference_month)
            v.reference_year,
            v.reference_month,
            v.has_preached,
            v.hours,
            v.bible_studies,
            v.is_auxiliary_pioneer,
            v.is_regular_pioneer,
            v.is_late_report,
            v.notes
        FROM public.v_secretariat_monthly_reports v
        WHERE v.congregation_id = v_cong_id
          AND v.publisher_id = p_publisher_id
          AND v.service_year = v_sy
        ORDER BY v.reference_year, v.reference_month, v.updated_at DESC NULLS LAST
    ),
    joined AS (
        SELECT
            c.ord,
            c.ref_year AS "referenceYear",
            c.ref_month AS "referenceMonth",
            (r.reference_month IS NOT NULL) AS submitted,
            coalesce(r.has_preached, false) AS "hasPreached",
            r.hours,
            coalesce(r.bible_studies, 0)::int AS "bibleStudies",
            coalesce(r.is_auxiliary_pioneer, false) AS "isAuxiliaryPioneer",
            coalesce(r.is_late_report, false) AS "isLateReport",
            r.notes
        FROM sy_calendar c
        LEFT JOIN pub_reports r
            ON r.reference_year = c.ref_year AND r.reference_month = c.ref_month
    )
    SELECT
        coalesce(jsonb_agg(row_to_json(j) ORDER BY j.ord ASC), '[]'::jsonb),
        jsonb_build_object(
            'monthsReported', count(*) FILTER (WHERE j.submitted)::int,
            'monthsPreached', count(*) FILTER (WHERE j."hasPreached")::int,
            'auxMonthsCount', count(*) FILTER (WHERE j."isAuxiliaryPioneer")::int,
            'totalHours', coalesce(sum(j.hours), 0),
            'totalStudies', coalesce(sum(j."bibleStudies"), 0)::int,
            'avgHours', coalesce(round(avg(j.hours) FILTER (WHERE j.hours IS NOT NULL), 1), 0),
            'avgStudies', coalesce(round(avg(j."bibleStudies") FILTER (WHERE j."hasPreached"), 1), 0)
        )
    INTO v_months, v_totals
    FROM joined j;

    SELECT coalesce(jsonb_agg(DISTINCT v.service_year ORDER BY v.service_year DESC), jsonb_build_array(v_sy))
    INTO v_avail_years
    FROM public.v_secretariat_monthly_reports v
    WHERE v.congregation_id = v_cong_id
      AND v.publisher_id = p_publisher_id;

    RETURN jsonb_build_object(
        'serviceYear', v_sy,
        'availableServiceYears', v_avail_years,
        'congregation', coalesce(v_cong, '{}'::jsonb),
        'publisher', v_pub,
        'months', v_months,
        'totals', v_totals
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.secretariat_get_s88_summary(p_service_year integer DEFAULT NULL::integer, p_reference_year integer DEFAULT NULL::integer, p_reference_month integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_rows jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('attendance.enter')
       AND NOT public.has_effective_capability('reports.field_service.enter')
       AND NOT public.has_effective_capability('reports.group.view')
    THEN
        RAISE EXCEPTION 'Acesso negado para consultar resumo S-88.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.reference_year DESC, t.reference_month DESC, t.meeting_type), '[]'::jsonb)
    INTO v_rows
    FROM public.v_attendance_s88_monthly t
    WHERE (p_service_year IS NULL OR t.service_year = p_service_year)
      AND (p_reference_year IS NULL OR t.reference_year = p_reference_year)
      AND (p_reference_month IS NULL OR t.reference_month = p_reference_month);

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

CREATE OR REPLACE FUNCTION public.secretariat_list_missing_reports(p_reference_year smallint, p_reference_month smallint, p_field_group_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'rm', 'pg_catalog'
AS $function$
DECLARE
    v_actor_pub text;
    v_actor_group uuid;
    v_effective_group uuid := p_field_group_id;
    v_is_cong_scope boolean := false;
    v_missing jsonb;
    v_total_active int;
    v_submitted int;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF public.rvm_is_trusted_db_caller()
       OR public.is_admin()
       OR public.has_effective_capability('reports.field_service.enter')
    THEN
        v_is_cong_scope := true;
    ELSIF public.has_effective_capability('reports.group.view') OR public.has_effective_capability('reports.group.enter') THEN
        SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;
        SELECT field_group_id INTO v_actor_group FROM public.publishers WHERE id = v_actor_pub;
        IF v_actor_group IS NULL THEN
            RAISE EXCEPTION 'Grupo de campo do dirigente não identificado.' USING ERRCODE = '42501';
        END IF;
        v_effective_group := v_actor_group;
    ELSE
        RAISE EXCEPTION 'Acesso negado para listar relatórios em falta.' USING ERRCODE = '42501';
    END IF;

    WITH active_pubs AS (
        SELECT
            p.id AS publisher_id,
            p.data ->> 'name' AS publisher_name,
            p.field_group_id,
            fg.name AS field_group_name
        FROM public.publishers p
        LEFT JOIN public.field_groups fg ON fg.id = p.field_group_id
        WHERE coalesce((p.data ->> 'isServing')::boolean, true) = true
          AND (v_effective_group IS NULL OR p.field_group_id = v_effective_group)
    ),
    reported AS (
        SELECT DISTINCT coalesce(mr.public_publisher_id, ei.entity_id) AS publisher_id
        FROM rm.monthly_reports mr
        LEFT JOIN public.external_identities ei
            ON ei.entity_type = 'publisher' AND ei.provider = 'rm_legacy' AND ei.external_id = mr.publisher_id::text
        WHERE mr.reference_year = p_reference_year
          AND mr.reference_month = p_reference_month
    )
    SELECT
        count(*)::int,
        count(*) FILTER (WHERE r.publisher_id IS NOT NULL)::int,
        coalesce(
            jsonb_agg(
                jsonb_build_object(
                    'publisher_id', ap.publisher_id,
                    'publisher_name', ap.publisher_name,
                    'field_group_id', ap.field_group_id,
                    'field_group_name', ap.field_group_name
                )
                ORDER BY ap.field_group_name NULLS LAST, ap.publisher_name
            ) FILTER (WHERE r.publisher_id IS NULL),
            '[]'::jsonb
        )
    INTO v_total_active, v_submitted, v_missing
    FROM active_pubs ap
    LEFT JOIN reported r ON r.publisher_id = ap.publisher_id;

    RETURN jsonb_build_object(
        'reference_year', p_reference_year,
        'reference_month', p_reference_month,
        'scope', CASE WHEN v_is_cong_scope AND v_effective_group IS NULL THEN 'congregation' ELSE 'group' END,
        'field_group_id', v_effective_group,
        'total_active_publishers', v_total_active,
        'submitted_count', v_submitted,
        'missing_count', v_total_active - v_submitted,
        'missing_publishers', v_missing
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.secretariat_list_month_reports(p_reference_year smallint, p_reference_month smallint, p_field_group_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'rm', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_actor_group uuid;
    v_can_all boolean := false;
    v_effective_group uuid;
    v_target_ym integer := (p_reference_year::int * 12) + p_reference_month::int;
    v_rows jsonb;
    v_s1 jsonb;
    v_closure jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF p_reference_month < 1 OR p_reference_month > 12 THEN
        RAISE EXCEPTION 'Mês de referência inválido: %', p_reference_month USING ERRCODE = '22023';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;
    SELECT field_group_id INTO v_actor_group FROM public.publishers WHERE id = v_actor_pub;

    v_can_all :=
        public.rvm_is_trusted_db_caller()
        OR public.is_admin()
        OR public.has_effective_capability('reports.field_service.enter');

    IF NOT v_can_all THEN
        IF NOT public.has_effective_capability('reports.group.view')
           AND NOT public.has_effective_capability('reports.group.enter')
        THEN
            RAISE EXCEPTION 'Acesso negado para consultar relatórios mensais S-4.' USING ERRCODE = '42501';
        END IF;
        IF v_actor_group IS NULL THEN
            RAISE EXCEPTION 'Seu perfil não possui grupo de campo vinculado.' USING ERRCODE = '42501';
        END IF;
        IF p_field_group_id IS NOT NULL AND p_field_group_id <> v_actor_group THEN
            RAISE EXCEPTION 'Acesso restrito aos relatórios do seu próprio grupo de campo.' USING ERRCODE = '42501';
        END IF;
        v_effective_group := v_actor_group;
    ELSE
        v_effective_group := p_field_group_id;
    END IF;

    WITH recent_window AS (
        SELECT
            v.publisher_id,
            max(CASE WHEN v.has_preached THEN (v.reference_year::int * 12 + v.reference_month::int) ELSE NULL END) AS last_preached_ym,
            count(*) FILTER (
                WHERE (v.reference_year::int * 12 + v.reference_month::int) BETWEEN (v_target_ym - 5) AND v_target_ym
                  AND v.has_preached
            )::int AS preached_last_6m
        FROM public.v_secretariat_monthly_reports v
        WHERE v.congregation_id = v_cong_id
          AND v.publisher_id IS NOT NULL
          AND (v.reference_year::int * 12 + v.reference_month::int) <= v_target_ym
        GROUP BY v.publisher_id
    ),
    month_rep AS (
        SELECT DISTINCT ON (v.publisher_id)
            v.id,
            v.publisher_id,
            v.has_preached,
            v.hours,
            v.bible_studies,
            v.is_regular_pioneer,
            v.is_auxiliary_pioneer,
            v.is_special_pioneer,
            v.is_late_report,
            v.notes,
            v.submitted_at
        FROM public.v_secretariat_monthly_reports v
        WHERE v.congregation_id = v_cong_id
          AND v.publisher_id IS NOT NULL
          AND v.reference_year = p_reference_year
          AND v.reference_month = p_reference_month
        ORDER BY v.publisher_id, v.updated_at DESC NULLS LAST
    ),
    combined AS (
        SELECT
            p.id AS publisher_id,
            coalesce(p.data ->> 'name', p.id) AS publisher_name,
            coalesce(p.data ->> 'condition', 'Publicador') AS condition,
            coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', 'baptized_publisher') AS service_status,
            p.field_group_id,
            coalesce(fg.name, p.data -> 'canonicalProfile' ->> 'fieldGroupName') AS field_group_name,
            coalesce((p.data ->> 'isServing')::boolean, false) AS is_serving,
            (mr.id IS NOT NULL) AS submitted,
            mr.id AS report_id,
            coalesce(mr.has_preached, false) AS has_preached,
            mr.hours,
            coalesce(mr.bible_studies, 0)::int AS bible_studies,
            coalesce(mr.is_auxiliary_pioneer, false) AS is_auxiliary_pioneer,
            coalesce(mr.is_regular_pioneer, (p.data -> 'canonicalProfile' ->> 'serviceStatus') = 'regular_pioneer') AS is_regular_pioneer,
            coalesce(mr.is_special_pioneer, (p.data -> 'canonicalProfile' ->> 'serviceStatus') = 'special_pioneer') AS is_special_pioneer,
            coalesce(mr.is_late_report, false) AS is_late_report,
            mr.notes,
            CASE
                WHEN rw.last_preached_ym IS NULL THEN 6
                ELSE greatest(0, v_target_ym - rw.last_preached_ym)
            END AS consecutive_missed_months,
            CASE
                WHEN coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', '') = 'inactive'
                     OR (rw.last_preached_ym IS NOT NULL AND (v_target_ym - rw.last_preached_ym) >= 6)
                     OR (rw.last_preached_ym IS NULL AND NOT coalesce((p.data ->> 'isServing')::boolean, false))
                THEN 'inactive'
                WHEN rw.last_preached_ym IS NOT NULL AND (v_target_ym - rw.last_preached_ym) BETWEEN 1 AND 5
                THEN 'irregular'
                ELSE 'active'
            END AS activity_status
        FROM public.publishers p
        LEFT JOIN public.field_groups fg ON fg.id = p.field_group_id
        LEFT JOIN month_rep mr ON mr.publisher_id = p.id
        LEFT JOIN recent_window rw ON rw.publisher_id = p.id
        WHERE p.congregation_id = v_cong_id
          AND (v_effective_group IS NULL OR p.field_group_id = v_effective_group)
          AND (
              coalesce((p.data ->> 'isServing')::boolean, false) = true
              OR mr.id IS NOT NULL
              OR coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', '') = 'inactive'
          )
    )
    SELECT coalesce(jsonb_agg(row_to_json(c) ORDER BY c.field_group_name NULLS LAST, c.publisher_name ASC), '[]'::jsonb)
    INTO v_rows
    FROM combined c;

    SELECT jsonb_build_object(
        'reportsCount', count(*)::int,
        'preachedCount', count(*) FILTER (WHERE mr.has_preached)::int,
        'publishersCount', count(*) FILTER (
            WHERE mr.has_preached AND NOT coalesce(mr.is_auxiliary_pioneer, false)
              AND NOT coalesce(mr.is_regular_pioneer, false) AND NOT coalesce(mr.is_special_pioneer, false)
        )::int,
        'publishersStudies', coalesce(sum(mr.bible_studies) FILTER (
            WHERE mr.has_preached AND NOT coalesce(mr.is_auxiliary_pioneer, false)
              AND NOT coalesce(mr.is_regular_pioneer, false) AND NOT coalesce(mr.is_special_pioneer, false)
        ), 0)::int,
        'auxiliaryPioneersCount', count(*) FILTER (WHERE mr.has_preached AND coalesce(mr.is_auxiliary_pioneer, false))::int,
        'auxiliaryPioneersHours', coalesce(sum(mr.hours) FILTER (WHERE mr.has_preached AND coalesce(mr.is_auxiliary_pioneer, false)), 0),
        'auxiliaryPioneersStudies', coalesce(sum(mr.bible_studies) FILTER (WHERE mr.has_preached AND coalesce(mr.is_auxiliary_pioneer, false)), 0)::int,
        'regularPioneersCount', count(*) FILTER (WHERE mr.has_preached AND coalesce(mr.is_regular_pioneer, false))::int,
        'regularPioneersHours', coalesce(sum(mr.hours) FILTER (WHERE mr.has_preached AND coalesce(mr.is_regular_pioneer, false)), 0),
        'regularPioneersStudies', coalesce(sum(mr.bible_studies) FILTER (WHERE mr.has_preached AND coalesce(mr.is_regular_pioneer, false)), 0)::int,
        'specialPioneersCount', count(*) FILTER (WHERE mr.has_preached AND coalesce(mr.is_special_pioneer, false))::int,
        'totalHours', coalesce(sum(mr.hours) FILTER (WHERE mr.has_preached), 0),
        'totalBibleStudies', coalesce(sum(mr.bible_studies) FILTER (WHERE mr.has_preached), 0)::int
    )
    INTO v_s1
    FROM public.v_secretariat_monthly_reports mr
    WHERE mr.congregation_id = v_cong_id
      AND mr.reference_year = p_reference_year
      AND mr.reference_month = p_reference_month
      AND (v_effective_group IS NULL OR mr.field_group_id = v_effective_group);

    SELECT jsonb_build_object(
        'status', mc.status,
        'submittedAt', mc.submitted_at,
        'notes', mc.notes
    )
    INTO v_closure
    FROM public.month_closures mc
    WHERE mc.congregation_id = v_cong_id
      AND mc.reference_year = p_reference_year
      AND mc.reference_month = p_reference_month
    LIMIT 1;

    RETURN jsonb_build_object(
        'referenceYear', p_reference_year,
        'referenceMonth', p_reference_month,
        'scope', CASE WHEN v_effective_group IS NULL THEN 'congregation' ELSE 'group' END,
        'fieldGroupId', v_effective_group,
        'closure', coalesce(v_closure, jsonb_build_object('status', 'open', 'submittedAt', NULL, 'notes', NULL)),
        's1Summary', coalesce(v_s1, '{}'::jsonb),
        'rows', v_rows
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.secretariat_queue_missing_report_reminders(p_reference_year smallint, p_reference_month smallint, p_publisher_ids text[] DEFAULT NULL::text[], p_custom_message text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'rm', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_actor_group uuid;
    v_can_all boolean := false;
    v_missing_json jsonb;
    v_entry jsonb;
    v_pub_id text;
    v_pub_name text;
    v_dedupe text;
    v_queued integer := 0;
    v_skipped integer := 0;
    v_recipients jsonb := '[]'::jsonb;
    v_period_label text := lpad(p_reference_month::text, 2, '0') || '/' || p_reference_year::text;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;
    SELECT field_group_id INTO v_actor_group FROM public.publishers WHERE id = v_actor_pub;

    v_can_all :=
        public.rvm_is_trusted_db_caller()
        OR public.is_admin()
        OR public.has_effective_capability('reports.field_service.enter');

    IF NOT v_can_all AND NOT public.has_effective_capability('reports.group.enter') THEN
        RAISE EXCEPTION 'Acesso negado para enfileirar lembretes de relatório S-4.' USING ERRCODE = '42501';
    END IF;

    v_missing_json := public.secretariat_list_missing_reports(
        p_reference_year,
        p_reference_month,
        CASE WHEN v_can_all THEN NULL ELSE v_actor_group END
    );

    FOR v_entry IN SELECT * FROM jsonb_array_elements(coalesce(v_missing_json -> 'missing_publishers', '[]'::jsonb)) LOOP
        v_pub_id := v_entry ->> 'publisher_id';
        v_pub_name := v_entry ->> 'publisher_name';

        IF p_publisher_ids IS NOT NULL AND NOT (v_pub_id = ANY(p_publisher_ids)) THEN
            CONTINUE;
        END IF;

        v_dedupe := format('s4-reminder:%s:%s-%s', v_pub_id, p_reference_year, lpad(p_reference_month::text, 2, '0'));

        IF EXISTS (
            SELECT 1 FROM public.message_queue
            WHERE congregation_id = v_cong_id AND dedupe_key = v_dedupe
        ) THEN
            v_skipped := v_skipped + 1;
            CONTINUE;
        END IF;

        INSERT INTO public.message_queue (
            congregation_id, template_key, publisher_id, channel, payload, status, dedupe_key, created_by
        ) VALUES (
            v_cong_id,
            'RM_COBRANCA',
            v_pub_id,
            'whatsapp',
            jsonb_build_object(
                'nome', v_pub_name,
                'mes', v_period_label,
                'reference_year', p_reference_year,
                'reference_month', p_reference_month,
                'custom_message', nullif(trim(coalesce(p_custom_message, '')), '')
            ),
            'QUEUED',
            v_dedupe,
            coalesce(v_actor_pub, auth.uid()::text, 'system')
        );

        v_queued := v_queued + 1;
        v_recipients := v_recipients || jsonb_build_array(
            jsonb_build_object('publisherId', v_pub_id, 'publisherName', v_pub_name)
        );
    END LOOP;

    RETURN jsonb_build_object(
        'referenceYear', p_reference_year,
        'referenceMonth', p_reference_month,
        'queuedCount', v_queued,
        'skippedDuplicates', v_skipped,
        'recipients', v_recipients
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.secretariat_record_attendance(p_meeting_date date, p_meeting_type text, p_in_person_count integer, p_online_count integer DEFAULT 0, p_group_code text DEFAULT 'main_hall'::text, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_group_id uuid;
    v_actor_pub text;
    v_rec_id uuid;
    v_total integer;
    v_month_avg numeric;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        PERFORM public.assert_capability('attendance.enter', 'congregation', NULL);
    END IF;

    IF p_meeting_type NOT IN ('midweek', 'weekend', 'memorial', 'special') THEN
        RAISE EXCEPTION 'Tipo de reunião inválido: %', p_meeting_type USING ERRCODE = '22023';
    END IF;

    IF p_in_person_count < 0 OR p_online_count < 0 THEN
        RAISE EXCEPTION 'Contagens de assistência não podem ser negativas.' USING ERRCODE = '22023';
    END IF;

    SELECT id INTO v_group_id
    FROM public.attendance_groups
    WHERE congregation_id = v_cong_id AND code = coalesce(p_group_code, 'main_hall')
    LIMIT 1;

    IF v_group_id IS NULL THEN
        INSERT INTO public.attendance_groups (congregation_id, code, label)
        VALUES (v_cong_id, coalesce(p_group_code, 'main_hall'), coalesce(p_group_code, 'Salão Principal'))
        RETURNING id INTO v_group_id;
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    INSERT INTO public.attendance_records (
        congregation_id, meeting_date, meeting_type, group_id,
        in_person_count, online_count, notes, recorded_by
    ) VALUES (
        v_cong_id, p_meeting_date, p_meeting_type, v_group_id,
        p_in_person_count, coalesce(p_online_count, 0), p_notes, coalesce(v_actor_pub, auth.uid()::text, 'system')
    )
    ON CONFLICT (congregation_id, meeting_date, meeting_type, group_id)
    DO UPDATE SET
        in_person_count = EXCLUDED.in_person_count,
        online_count = EXCLUDED.online_count,
        notes = coalesce(EXCLUDED.notes, public.attendance_records.notes),
        recorded_by = EXCLUDED.recorded_by,
        updated_at = now()
    RETURNING id, total_count INTO v_rec_id, v_total;

    SELECT average_attendance INTO v_month_avg
    FROM public.v_attendance_s88_monthly
    WHERE congregation_id = v_cong_id
      AND reference_year = EXTRACT(YEAR FROM p_meeting_date)::int
      AND reference_month = EXTRACT(MONTH FROM p_meeting_date)::int
      AND meeting_type = p_meeting_type
    LIMIT 1;

    RETURN jsonb_build_object(
        'id', v_rec_id,
        'meeting_date', p_meeting_date,
        'meeting_type', p_meeting_type,
        'in_person_count', p_in_person_count,
        'online_count', coalesce(p_online_count, 0),
        'total_count', v_total,
        'month_average_s88', v_month_avg
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.secretariat_record_form_instance(p_form_code text, p_reference_year smallint, p_reference_month smallint, p_publisher_id text, p_payload_json jsonb, p_render_hash text, p_form_version text DEFAULT '1.0'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_id uuid;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('reports.field_service.enter')
       AND NOT public.has_effective_capability('schedules.midweek.manage')
    THEN
        RAISE EXCEPTION 'Acesso negado para registrar instância de formulário oficial.' USING ERRCODE = '42501';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    INSERT INTO public.form_instances (
        congregation_id, form_code, form_version, reference_year, reference_month,
        publisher_id, payload_json, render_hash, generated_by
    ) VALUES (
        v_cong_id, p_form_code, coalesce(p_form_version, '1.0'), p_reference_year, p_reference_month,
        p_publisher_id, p_payload_json, p_render_hash, coalesce(v_actor_pub, auth.uid()::text, 'system')
    )
    RETURNING id INTO v_id;

    RETURN jsonb_build_object('id', v_id, 'form_code', p_form_code, 'render_hash', p_render_hash);
END;
$function$;

CREATE OR REPLACE FUNCTION public.secretariat_set_notification_recipient(p_area_code text, p_publisher_id text, p_enabled boolean DEFAULT true, p_channel text DEFAULT 'whatsapp'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_id uuid;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        PERFORM public.assert_capability('congregation.admin', 'congregation', NULL);
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    INSERT INTO public.notification_recipients (
        congregation_id, area_code, publisher_id, channel, is_active, updated_by
    ) VALUES (
        v_cong_id, p_area_code, p_publisher_id, coalesce(p_channel, 'whatsapp'), coalesce(p_enabled, true),
        coalesce(v_actor_pub, auth.uid()::text, 'system')
    )
    ON CONFLICT (congregation_id, area_code, publisher_id, channel)
    DO UPDATE SET
        is_active = EXCLUDED.is_active,
        updated_by = EXCLUDED.updated_by,
        updated_at = now()
    RETURNING id INTO v_id;

    RETURN jsonb_build_object(
        'id', v_id,
        'area_code', p_area_code,
        'publisher_id', p_publisher_id,
        'channel', coalesce(p_channel, 'whatsapp'),
        'is_active', coalesce(p_enabled, true)
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.secretariat_submit_s4_report(p_publisher_id text, p_reference_year smallint, p_reference_month smallint, p_has_preached boolean, p_hours numeric DEFAULT NULL::numeric, p_bible_studies smallint DEFAULT 0, p_is_auxiliary_pioneer boolean DEFAULT false, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'rm', 'pg_catalog'
AS $function$
DECLARE
    v_actor_pub text;
    v_actor_group uuid;
    v_target_group uuid;
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_rm_pub_id uuid;
    v_pub_name text;
    v_pub_gender text;
    v_pub_funcao text;
    v_is_reg_pioneer boolean := false;
    v_is_spec_pioneer boolean := false;
    v_service_year smallint;
    v_hours_clean numeric;
    v_report_id uuid;
    v_is_closed boolean := false;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF p_reference_month < 1 OR p_reference_month > 12 THEN
        RAISE EXCEPTION 'Mês de referência inválido: %', p_reference_month USING ERRCODE = '22023';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;
    SELECT field_group_id INTO v_actor_group FROM public.publishers WHERE id = v_actor_pub;
    SELECT field_group_id, coalesce(congregation_id, v_cong_id), data ->> 'name', data ->> 'gender', data ->> 'funcao'
    INTO v_target_group, v_cong_id, v_pub_name, v_pub_gender, v_pub_funcao
    FROM public.publishers
    WHERE id = p_publisher_id;

    IF v_pub_name IS NULL THEN
        RAISE EXCEPTION 'Publicador % não encontrado.', p_publisher_id USING ERRCODE = 'P0002';
    END IF;

    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('reports.field_service.enter')
       AND NOT (public.has_effective_capability('reports.group.enter') AND v_actor_group IS NOT NULL AND v_actor_group = v_target_group)
       AND v_actor_pub IS DISTINCT FROM p_publisher_id
       AND NOT public.is_active_family_delegate(p_publisher_id, 'report')
    THEN
        RAISE EXCEPTION 'Acesso negado para lançar relatório S-4 deste publicador.' USING ERRCODE = '42501';
    END IF;

    -- Verifica se mês já foi enviado à filial (bloqueia não-admin/não-secretário)
    SELECT (status = 'submitted_branch') INTO v_is_closed
    FROM public.month_closures
    WHERE congregation_id = v_cong_id
      AND reference_year = p_reference_year
      AND reference_month = p_reference_month;

    IF coalesce(v_is_closed, false)
       AND NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('reports.field_service.enter')
    THEN
        RAISE EXCEPTION 'O mês %/% já está fechado e consolidado.', p_reference_month, p_reference_year
            USING ERRCODE = '42501';
    END IF;

    -- Resolve ou provisiona vínculo rm.publishers via external_identities ('rm_legacy')
    SELECT external_id::uuid INTO v_rm_pub_id
    FROM public.external_identities
    WHERE entity_type = 'publisher' AND provider = 'rm_legacy' AND entity_id = p_publisher_id
    LIMIT 1;

    IF v_rm_pub_id IS NULL THEN
        SELECT id INTO v_rm_pub_id
        FROM rm.publishers
        WHERE lower(trim(name)) = lower(trim(v_pub_name))
        LIMIT 1;
    END IF;

    IF v_rm_pub_id IS NULL THEN
        INSERT INTO rm.publishers (congregation_id, current_group_id, name, funcao, gender, is_congregated)
        VALUES (
            v_cong_id,
            v_target_group,
            v_pub_name,
            coalesce(v_pub_funcao, 'Publicador'),
            CASE WHEN v_pub_gender = 'sister' THEN 'F' ELSE 'M' END,
            true
        )
        RETURNING id INTO v_rm_pub_id;

        INSERT INTO public.external_identities (congregation_id, entity_type, entity_id, provider, external_id, external_name, status)
        VALUES (v_cong_id, 'publisher', p_publisher_id, 'rm_legacy', v_rm_pub_id::text, v_pub_name, 'active')
        ON CONFLICT DO NOTHING;
    END IF;

    SELECT coalesce(is_regular_pioneer, false), coalesce(is_special_pioneer, false)
    INTO v_is_reg_pioneer, v_is_spec_pioneer
    FROM rm.publishers
    WHERE id = v_rm_pub_id;

    -- Invariante I-6: horas apenas para pioneiros (regular, especial ou auxiliar)
    IF v_is_reg_pioneer OR v_is_spec_pioneer OR coalesce(p_is_auxiliary_pioneer, false) THEN
        v_hours_clean := greatest(coalesce(p_hours, 0), 0);
    ELSE
        v_hours_clean := NULL;
    END IF;

    -- Invariante I-1: service_year = mês >= 9 ? ano + 1 : ano
    v_service_year := CASE WHEN p_reference_month >= 9 THEN p_reference_year + 1 ELSE p_reference_year END;

    INSERT INTO rm.monthly_reports (
        publisher_id,
        public_publisher_id,
        congregation_id,
        group_id,
        reference_year,
        reference_month,
        service_year,
        has_preached,
        hours,
        bible_studies,
        is_regular_pioneer,
        is_auxiliary_pioneer,
        is_special_pioneer,
        notes,
        submitted_at
    ) VALUES (
        v_rm_pub_id,
        p_publisher_id,
        v_cong_id,
        v_target_group,
        p_reference_year,
        p_reference_month,
        v_service_year,
        coalesce(p_has_preached, false),
        v_hours_clean,
        greatest(coalesce(p_bible_studies, 0), 0),
        v_is_reg_pioneer,
        coalesce(p_is_auxiliary_pioneer, false),
        v_is_spec_pioneer,
        p_notes,
        now()
    )
    ON CONFLICT (publisher_id, reference_year, reference_month)
    DO UPDATE SET
        public_publisher_id = EXCLUDED.public_publisher_id,
        has_preached = EXCLUDED.has_preached,
        hours = EXCLUDED.hours,
        bible_studies = EXCLUDED.bible_studies,
        is_auxiliary_pioneer = EXCLUDED.is_auxiliary_pioneer,
        notes = coalesce(EXCLUDED.notes, rm.monthly_reports.notes),
        submitted_at = now(),
        updated_at = now()
    RETURNING id INTO v_report_id;

    RETURN jsonb_build_object(
        'id', v_report_id,
        'publisher_id', p_publisher_id,
        'publisher_name', v_pub_name,
        'reference_year', p_reference_year,
        'reference_month', p_reference_month,
        'service_year', v_service_year,
        'has_preached', coalesce(p_has_preached, false),
        'hours', v_hours_clean,
        'bible_studies', greatest(coalesce(p_bible_studies, 0), 0),
        'is_auxiliary_pioneer', coalesce(p_is_auxiliary_pioneer, false)
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.secretariat_upsert_absence(p_publisher_id text, p_start_date date, p_end_date date, p_pw_only boolean DEFAULT false, p_reason text DEFAULT NULL::text, p_absence_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_actor_pub text;
    v_cong_id uuid;
    v_id uuid;
    v_mondays text[];
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF p_end_date < p_start_date THEN
        RAISE EXCEPTION 'Data final (%) anterior à data inicial (%).', p_end_date, p_start_date
            USING ERRCODE = '22023';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('schedules.midweek.manage')
       AND NOT public.has_effective_capability('congregation.admin')
       AND v_actor_pub IS DISTINCT FROM p_publisher_id
       AND NOT public.is_active_family_delegate(p_publisher_id, 'absence')
    THEN
        RAISE EXCEPTION 'Acesso negado para registrar ausência de outro publicador.'
            USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(congregation_id, '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid)
    INTO v_cong_id
    FROM public.publishers
    WHERE id = p_publisher_id;

    IF v_cong_id IS NULL THEN
        RAISE EXCEPTION 'Publicador % não encontrado.', p_publisher_id USING ERRCODE = 'P0002';
    END IF;

    IF p_absence_id IS NOT NULL THEN
        UPDATE public.publisher_absences
        SET start_date = p_start_date,
            end_date = p_end_date,
            pw_only = coalesce(p_pw_only, false),
            reason = p_reason,
            is_active = true,
            updated_at = now()
        WHERE id = p_absence_id AND publisher_id = p_publisher_id
        RETURNING id INTO v_id;
    END IF;

    IF v_id IS NULL THEN
        INSERT INTO public.publisher_absences (
            congregation_id, publisher_id, start_date, end_date, pw_only, reason, source, created_by
        ) VALUES (
            v_cong_id, p_publisher_id, p_start_date, p_end_date, coalesce(p_pw_only, false), p_reason, 'rvm_dav', coalesce(v_actor_pub, auth.uid()::text, 'system')
        )
        RETURNING id INTO v_id;
    END IF;

    v_mondays := public.sync_publisher_absences_to_legacy_jsonb(p_publisher_id);

    RETURN jsonb_build_object(
        'id', v_id,
        'publisher_id', p_publisher_id,
        'start_date', p_start_date,
        'end_date', p_end_date,
        'pw_only', coalesce(p_pw_only, false),
        'reason', p_reason,
        'mirrored_exception_dates', to_jsonb(v_mondays)
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.secretariat_upsert_emergency_contact(p_publisher_id text, p_contact_name text, p_relationship text DEFAULT NULL::text, p_phone text DEFAULT NULL::text, p_alt_phone text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_is_primary boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_actor_pub text;
    v_cong_id uuid;
    v_id uuid;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('congregation.admin')
       AND NOT public.has_effective_capability('reports.group.update_contacts')
       AND v_actor_pub IS DISTINCT FROM p_publisher_id
    THEN
        RAISE EXCEPTION 'Acesso negado para atualizar contato de emergência.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(congregation_id, '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid)
    INTO v_cong_id
    FROM public.publishers
    WHERE id = p_publisher_id;

    IF v_cong_id IS NULL THEN
        RAISE EXCEPTION 'Publicador % não encontrado.', p_publisher_id USING ERRCODE = 'P0002';
    END IF;

    IF coalesce(p_is_primary, true) THEN
        UPDATE public.emergency_contacts
        SET is_primary = false, updated_at = now()
        WHERE publisher_id = p_publisher_id AND is_primary = true;
    END IF;

    INSERT INTO public.emergency_contacts (
        congregation_id, publisher_id, contact_name, relationship, phone, alt_phone, notes, is_primary, updated_by
    ) VALUES (
        v_cong_id, p_publisher_id, trim(p_contact_name), p_relationship, p_phone, p_alt_phone, p_notes,
        coalesce(p_is_primary, true), coalesce(v_actor_pub, auth.uid()::text, 'system')
    )
    RETURNING id INTO v_id;

    RETURN jsonb_build_object(
        'id', v_id,
        'publisher_id', p_publisher_id,
        'contact_name', trim(p_contact_name),
        'relationship', p_relationship,
        'is_primary', coalesce(p_is_primary, true)
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.territory_actor_can_request(p_publisher_id text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_pub_id text := p_publisher_id;
    v_has boolean := false;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN RETURN false; END IF;
    IF public.rvm_is_trusted_db_caller() THEN
        RETURN true;
    END IF;

    IF public.is_admin() OR public.territory_actor_is_manager() THEN
        RETURN true;
    END IF;

    IF v_pub_id IS NULL THEN
        SELECT publisher_id INTO v_pub_id
        FROM public.profiles
        WHERE id = auth.uid()
        LIMIT 1;
    END IF;

    IF v_pub_id IS NULL THEN
        RETURN false;
    END IF;

    SELECT (
        EXISTS (
            SELECT 1
            FROM public.publishers p
            WHERE p.id = v_pub_id
              AND (
                  p.data ->> 'condition' IN ('Ancião', 'Servo Ministerial')
                  OR COALESCE((p.data -> 'extendedPrivileges' ->> 'field.conduct_meeting')::boolean, false) = true
              )
        )
        OR EXISTS (
            SELECT 1
            FROM public.publisher_privileges pp
            WHERE pp.publisher_id = v_pub_id
              AND pp.privilege_key = 'field.conduct_meeting'
        )
        OR EXISTS (
            SELECT 1
            FROM public.publisher_capabilities pc
            WHERE pc.publisher_id = v_pub_id
              AND pc.capability_key IN ('territories.request', 'territories.manage')
        )
    )
    INTO v_has;

    RETURN COALESCE(v_has, false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.territory_actor_is_manager()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
    SELECT public.rvm_is_trusted_db_caller()
        OR public.is_admin()
        OR public.has_effective_capability('territories.manage');
$function$;

CREATE OR REPLACE FUNCTION public.territory_checkout(p_territory_id uuid, p_publisher_id text, p_checked_out_at date DEFAULT CURRENT_DATE, p_due_days integer DEFAULT 120, p_is_campaign boolean DEFAULT false, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_number text;
    v_record_id uuid;
    v_checkout date := coalesce(p_checked_out_at, current_date);
    v_due date := coalesce(p_checked_out_at, current_date) + greatest(coalesce(p_due_days, 120), 1);
    v_pub_name text;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        PERFORM public.assert_capability('territories.manage', 'congregation', p_publisher_id);
    END IF;

    SELECT number INTO v_number FROM public.territories WHERE id = p_territory_id AND is_active = true;
    IF v_number IS NULL THEN
        RAISE EXCEPTION 'Território não encontrado ou inativo.' USING ERRCODE = 'P0002';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.territory_records WHERE territory_id = p_territory_id AND returned_at IS NULL
    ) THEN
        RAISE EXCEPTION 'O território % já está designado. Registre a devolução antes.', v_number USING ERRCODE = '23505';
    END IF;

    SELECT data ->> 'name' INTO v_pub_name FROM public.publishers WHERE id = p_publisher_id;
    IF v_pub_name IS NULL THEN
        RAISE EXCEPTION 'Publicador não encontrado.' USING ERRCODE = 'P0002';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    INSERT INTO public.territory_records (
        congregation_id, territory_id, publisher_id, checked_out_at, due_at,
        is_campaign, source, notes, created_by
    ) VALUES (
        v_cong_id, p_territory_id, p_publisher_id, v_checkout, v_due,
        coalesce(p_is_campaign, false), 'manual', p_notes, coalesce(v_actor_pub, auth.uid()::text, 'system')
    )
    RETURNING id INTO v_record_id;

    -- Pedidos pendentes do mesmo publicador para este território são atendidos automaticamente
    UPDATE public.territory_requests
    SET status = 'approved', decided_at = now(),
        decided_by = coalesce(v_actor_pub, auth.uid()::text, 'system'),
        record_id = v_record_id
    WHERE publisher_id = p_publisher_id
      AND status = 'pending'
      AND (territory_id = p_territory_id OR territory_id IS NULL);

    RETURN jsonb_build_object(
        'record_id', v_record_id,
        'territory_id', p_territory_id,
        'territory_number', v_number,
        'publisher_id', p_publisher_id,
        'publisher_name', v_pub_name,
        'checked_out_at', v_checkout,
        'due_at', v_due
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.territory_decide_request(p_request_id uuid, p_approve boolean, p_territory_id uuid DEFAULT NULL::uuid, p_due_days integer DEFAULT 120, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_req record;
    v_actor_pub text;
    v_territory uuid;
    v_record_id uuid;
    v_due_days integer := greatest(coalesce(p_due_days, 120), 1);
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        PERFORM public.assert_capability('territories.manage', 'congregation', NULL);
    END IF;

    SELECT * INTO v_req FROM public.territory_requests WHERE id = p_request_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pedido de território não encontrado.' USING ERRCODE = 'P0002';
    END IF;
    IF v_req.status <> 'pending' THEN
        RAISE EXCEPTION 'Este pedido já foi decidido (%).', v_req.status USING ERRCODE = '22023';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    IF NOT coalesce(p_approve, false) THEN
        UPDATE public.territory_requests
        SET status = 'rejected', decided_at = now(),
            decided_by = coalesce(v_actor_pub, auth.uid()::text, 'system'),
            decision_notes = p_notes
        WHERE id = p_request_id;
        RETURN jsonb_build_object('id', p_request_id, 'status', 'rejected', 'record_id', NULL);
    END IF;

    v_territory := coalesce(p_territory_id, v_req.territory_id);
    IF v_territory IS NULL THEN
        RAISE EXCEPTION 'Informe o território a ser designado para aprovar este pedido.' USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.territory_records WHERE territory_id = v_territory AND returned_at IS NULL
    ) THEN
        RAISE EXCEPTION 'O território escolhido já está designado.' USING ERRCODE = '23505';
    END IF;

    INSERT INTO public.territory_records (
        congregation_id, territory_id, publisher_id, checked_out_at, due_at,
        source, request_id, notes, created_by
    ) VALUES (
        v_req.congregation_id, v_territory, v_req.publisher_id, current_date, current_date + v_due_days,
        'request', p_request_id, p_notes, coalesce(v_actor_pub, auth.uid()::text, 'system')
    )
    RETURNING id INTO v_record_id;

    UPDATE public.territory_requests
    SET status = 'approved', decided_at = now(),
        decided_by = coalesce(v_actor_pub, auth.uid()::text, 'system'),
        decision_notes = p_notes,
        territory_id = v_territory,
        record_id = v_record_id
    WHERE id = p_request_id;

    RETURN jsonb_build_object(
        'id', p_request_id,
        'status', 'approved',
        'record_id', v_record_id,
        'territory_id', v_territory,
        'due_at', current_date + v_due_days
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.territory_list_available(p_include_checked_out boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_can_see_names boolean;
    v_rows jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF auth.uid() IS NULL AND NOT public.rvm_is_trusted_db_caller() THEN
        RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
    END IF;

    v_can_see_names := public.territory_actor_is_manager()
        OR public.has_effective_capability('territories.view');

    SELECT coalesce(jsonb_agg(row_to_json(x) ORDER BY x.status_rank, x.last_completed_at NULLS FIRST, x.number_sort, x.number), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            s.territory_id AS id,
            s.number,
            NULLIF(regexp_replace(s.number, '\D', '', 'g'), '')::int AS number_sort,
            s.neighborhood_name,
            s.kind,
            s.has_map,
            s.status,
            CASE s.status WHEN 'available' THEN 0 WHEN 'checked_out' THEN 1 ELSE 2 END AS status_rank,
            s.checked_out_at,
            s.due_at,
            s.last_completed_at,
            CASE WHEN v_can_see_names THEN p.data ->> 'name' ELSE NULL END AS assignee_name,
            (SELECT count(*) FROM public.territory_addresses a
             WHERE a.territory_id = s.territory_id AND a.do_not_call = true) AS do_not_call_count
        FROM public.v_territory_status s
        LEFT JOIN public.publishers p ON p.id = s.assignee_publisher_id
        WHERE s.congregation_id = v_cong_id
          AND s.is_active = true
          AND (p_include_checked_out OR s.status = 'available')
    ) x;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

CREATE OR REPLACE FUNCTION public.territory_list_catalog()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_rows jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('territories.view')
       AND NOT public.has_effective_capability('territories.manage')
    THEN
        RAISE EXCEPTION 'Acesso negado ao catálogo completo de territórios.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(
        jsonb_agg(
            row_to_json(t)
            ORDER BY
                CASE WHEN t.number ~ '^\d+$' THEN lpad(t.number, 8, '0') ELSE t.number END ASC
        ),
        '[]'::jsonb
    )
    INTO v_rows
    FROM (
        SELECT
            ter.id,
            ter.number,
            ter.neighborhood_id,
            nb.name AS neighborhood_name,
            ter.kind,
            ter.description,
            ter.map_url,
            ter.tags,
            ter.boundary_geojson,
            ter.is_active,
            ter.last_worked_at,
            coalesce(vs.status, 'available') AS status,
            vs.checked_out_at,
            vs.due_at,
            vs.last_completed_at,
            pub.data ->> 'name' AS assignee_name,
            (
                SELECT count(*)::int FROM public.territory_addresses ta
                WHERE ta.territory_id = ter.id AND ta.do_not_call = true
            ) AS do_not_call_count
        FROM public.territories ter
        LEFT JOIN public.neighborhoods nb ON nb.id = ter.neighborhood_id
        LEFT JOIN public.v_territory_status vs ON vs.territory_id = ter.id
        LEFT JOIN public.publishers pub ON pub.id = vs.assignee_publisher_id
        WHERE ter.congregation_id = v_cong_id
    ) t;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

CREATE OR REPLACE FUNCTION public.territory_list_congregation_boundaries()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_rows jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND auth.uid() IS NULL
    THEN
        RAISE EXCEPTION 'Autenticação obrigatória para listar limites da congregação.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.name ASC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT id, name, geojson, is_active, updated_at
        FROM public.congregation_boundaries
        WHERE congregation_id = v_cong_id
    ) t;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

CREATE OR REPLACE FUNCTION public.territory_list_neighborhoods()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_rows jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND auth.uid() IS NULL
    THEN
        RAISE EXCEPTION 'Autenticação obrigatória para listar bairros.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.name ASC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            nb.id,
            nb.name,
            nb.city,
            nb.notes,
            (
                SELECT count(*)::int FROM public.territories ter
                WHERE ter.neighborhood_id = nb.id AND ter.congregation_id = v_cong_id AND ter.is_active = true
            ) AS territory_count
        FROM public.neighborhoods nb
        WHERE nb.congregation_id = v_cong_id
    ) t;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

CREATE OR REPLACE FUNCTION public.territory_upsert_congregation_boundary(p_name text, p_geojson jsonb, p_is_active boolean DEFAULT true, p_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_clean_name text := trim(coalesce(p_name, ''));
    v_id uuid;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        PERFORM public.assert_capability('territories.manage', 'congregation', NULL);
    END IF;

    IF v_clean_name = '' OR p_geojson IS NULL THEN
        RAISE EXCEPTION 'Nome e geometria GeoJSON do limite da congregação são obrigatórios.' USING ERRCODE = '22023';
    END IF;

    IF p_id IS NOT NULL THEN
        UPDATE public.congregation_boundaries
        SET name = v_clean_name,
            geojson = p_geojson,
            is_active = coalesce(p_is_active, true),
            updated_at = now()
        WHERE id = p_id AND congregation_id = v_cong_id
        RETURNING id INTO v_id;
    END IF;

    IF v_id IS NULL THEN
        INSERT INTO public.congregation_boundaries (congregation_id, name, geojson, is_active)
        VALUES (v_cong_id, v_clean_name, p_geojson, coalesce(p_is_active, true))
        RETURNING id INTO v_id;
    END IF;

    RETURN jsonb_build_object(
        'id', v_id,
        'name', v_clean_name,
        'isActive', coalesce(p_is_active, true)
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.territory_upsert_neighborhood(p_name text, p_city text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_clean_name text := trim(coalesce(p_name, ''));
    v_id uuid;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        PERFORM public.assert_capability('territories.manage', 'congregation', NULL);
    END IF;

    IF v_clean_name = '' THEN
        RAISE EXCEPTION 'Nome do bairro é obrigatório.' USING ERRCODE = '22023';
    END IF;

    IF p_id IS NOT NULL THEN
        UPDATE public.neighborhoods
        SET name = v_clean_name,
            city = nullif(trim(coalesce(p_city, '')), ''),
            notes = nullif(trim(coalesce(p_notes, '')), ''),
            updated_at = now()
        WHERE id = p_id AND congregation_id = v_cong_id
        RETURNING id INTO v_id;
    END IF;

    IF v_id IS NULL THEN
        SELECT id INTO v_id
        FROM public.neighborhoods
        WHERE congregation_id = v_cong_id AND lower(trim(name)) = lower(v_clean_name)
        LIMIT 1;

        IF v_id IS NOT NULL THEN
            UPDATE public.neighborhoods
            SET city = coalesce(nullif(trim(coalesce(p_city, '')), ''), city),
                notes = coalesce(nullif(trim(coalesce(p_notes, '')), ''), notes),
                updated_at = now()
            WHERE id = v_id;
        ELSE
            INSERT INTO public.neighborhoods (congregation_id, name, city, notes)
            VALUES (
                v_cong_id,
                v_clean_name,
                nullif(trim(coalesce(p_city, '')), ''),
                nullif(trim(coalesce(p_notes, '')), '')
            )
            RETURNING id INTO v_id;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'id', v_id,
        'name', v_clean_name,
        'city', nullif(trim(coalesce(p_city, '')), ''),
        'notes', nullif(trim(coalesce(p_notes, '')), '')
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.territory_upsert_territory(p_number text, p_neighborhood_id uuid DEFAULT NULL::uuid, p_kind text DEFAULT 'residential'::text, p_description text DEFAULT NULL::text, p_map_url text DEFAULT NULL::text, p_tags text[] DEFAULT NULL::text[], p_boundary_geojson jsonb DEFAULT NULL::jsonb, p_is_active boolean DEFAULT true, p_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_clean_num text := trim(coalesce(p_number, ''));
    v_clean_tags text[];
    v_id uuid;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        PERFORM public.assert_capability('territories.manage', 'congregation', NULL);
    END IF;

    IF v_clean_num = '' THEN
        RAISE EXCEPTION 'Número/código do território é obrigatório.' USING ERRCODE = '22023';
    END IF;

    IF coalesce(p_kind, 'residential') NOT IN ('residential', 'business', 'rural', 'phone', 'letter', 'other') THEN
        RAISE EXCEPTION 'Tipo de território inválido: %', p_kind USING ERRCODE = '22023';
    END IF;

    IF p_tags IS NOT NULL THEN
        SELECT coalesce(array_agg(DISTINCT trim(t) ORDER BY trim(t)), ARRAY[]::text[])
        INTO v_clean_tags
        FROM unnest(p_tags) AS t
        WHERE trim(coalesce(t, '')) <> '';
    END IF;

    IF p_id IS NOT NULL THEN
        UPDATE public.territories
        SET number = v_clean_num,
            neighborhood_id = p_neighborhood_id,
            kind = coalesce(p_kind, 'residential'),
            description = nullif(trim(coalesce(p_description, '')), ''),
            map_url = nullif(trim(coalesce(p_map_url, '')), ''),
            tags = coalesce(v_clean_tags, tags),
            boundary_geojson = CASE WHEN p_boundary_geojson IS NOT NULL THEN p_boundary_geojson ELSE boundary_geojson END,
            is_active = coalesce(p_is_active, true),
            updated_at = now()
        WHERE id = p_id AND congregation_id = v_cong_id
        RETURNING id INTO v_id;
    END IF;

    IF v_id IS NULL THEN
        SELECT id INTO v_id
        FROM public.territories
        WHERE congregation_id = v_cong_id AND lower(trim(number)) = lower(v_clean_num)
        LIMIT 1;

        IF v_id IS NOT NULL THEN
            UPDATE public.territories
            SET neighborhood_id = coalesce(p_neighborhood_id, neighborhood_id),
                kind = coalesce(p_kind, kind),
                description = coalesce(nullif(trim(coalesce(p_description, '')), ''), description),
                map_url = coalesce(nullif(trim(coalesce(p_map_url, '')), ''), map_url),
                tags = coalesce(v_clean_tags, tags),
                boundary_geojson = coalesce(p_boundary_geojson, boundary_geojson),
                is_active = coalesce(p_is_active, is_active),
                updated_at = now()
            WHERE id = v_id;
        ELSE
            INSERT INTO public.territories (
                congregation_id, number, neighborhood_id, kind, description,
                map_url, tags, boundary_geojson, is_active
            ) VALUES (
                v_cong_id,
                v_clean_num,
                p_neighborhood_id,
                coalesce(p_kind, 'residential'),
                nullif(trim(coalesce(p_description, '')), ''),
                nullif(trim(coalesce(p_map_url, '')), ''),
                coalesce(v_clean_tags, ARRAY[]::text[]),
                p_boundary_geojson,
                coalesce(p_is_active, true)
            )
            RETURNING id INTO v_id;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'id', v_id,
        'number', v_clean_num,
        'kind', coalesce(p_kind, 'residential'),
        'isActive', coalesce(p_is_active, true)
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.weekend_list_away_talks(p_start_date date, p_end_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_rows jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('schedules.view')
       AND NOT public.has_effective_capability('schedules.weekend.manage')
       AND NOT public.has_effective_capability('schedules.weekend.view_speakers')
    THEN
        RAISE EXCEPTION 'Acesso negado para listar discursos públicos fora.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.talk_date ASC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            a.id,
            a.talk_date,
            a.speaker_id,
            s.speaker_name,
            s.publisher_id,
            a.destination_congregation_id,
            coalesce(oc.name, a.destination_congregation_name) AS destination_congregation_name,
            oc.city AS destination_city,
            ol.outline_number,
            coalesce(a.talk_title_override, ol.title) AS talk_title,
            a.status,
            a.notes
        FROM public.away_public_talks a
        JOIN public.speakers s ON s.id = a.speaker_id
        LEFT JOIN public.other_congregations oc ON oc.id = a.destination_congregation_id
        LEFT JOIN public.public_talk_outlines ol ON ol.id = a.outline_id
        WHERE a.congregation_id = v_cong_id
          AND a.talk_date BETWEEN p_start_date AND p_end_date
    ) t;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

CREATE OR REPLACE FUNCTION public.weekend_list_other_congregations()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_rows jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('schedules.view')
       AND NOT public.has_effective_capability('schedules.weekend.manage')
       AND NOT public.has_effective_capability('schedules.weekend.view_speakers')
    THEN
        RAISE EXCEPTION 'Acesso negado para listar congregações vizinhas.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.name ASC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            id,
            name,
            city,
            meeting_day,
            meeting_time,
            coordinator_name,
            coordinator_phone,
            direct_exchange
        FROM public.other_congregations
        WHERE congregation_id = v_cong_id
    ) t;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

CREATE OR REPLACE FUNCTION public.weekend_list_outlines()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_rows jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND auth.uid() IS NULL
    THEN
        RAISE EXCEPTION 'Autenticação obrigatória para listar esboços.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.outline_number ASC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            id,
            outline_number,
            title,
            last_date_given,
            times_given,
            is_active
        FROM public.public_talk_outlines
        WHERE congregation_id = v_cong_id
          AND is_active = true
    ) t;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

CREATE OR REPLACE FUNCTION public.weekend_list_programs(p_start_date date, p_end_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_rows jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('schedules.view')
       AND NOT public.has_effective_capability('schedules.weekend.manage')
    THEN
        RAISE EXCEPTION 'Acesso negado para consultar programação de fim de semana.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.meeting_date ASC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            wp.id,
            wp.meeting_date,
            wp.chairman_publisher_id,
            pc.data ->> 'name' AS chairman_name,
            wp.watchtower_conductor_publisher_id,
            pwd.data ->> 'name' AS watchtower_conductor_name,
            wp.watchtower_reader_publisher_id,
            pr.data ->> 'name' AS watchtower_reader_name,
            wp.speaker_id,
            sp.speaker_name,
            oc.name AS speaker_congregation_name,
            ol.outline_number,
            coalesce(wp.talk_title_override, ol.title) AS talk_title,
            wp.hospitality_group_id,
            fg.name AS hospitality_group_name,
            wp.is_circuit_overseer_visit,
            wp.is_assembly_or_convention,
            wp.status,
            wp.notes
        FROM public.weekend_programs wp
        LEFT JOIN public.publishers pc ON pc.id = wp.chairman_publisher_id
        LEFT JOIN public.publishers pwd ON pwd.id = wp.watchtower_conductor_publisher_id
        LEFT JOIN public.publishers pr ON pr.id = wp.watchtower_reader_publisher_id
        LEFT JOIN public.speakers sp ON sp.id = wp.speaker_id
        LEFT JOIN public.other_congregations oc ON oc.id = sp.other_congregation_id
        LEFT JOIN public.public_talk_outlines ol ON ol.id = wp.outline_id
        LEFT JOIN public.field_groups fg ON fg.id = wp.hospitality_group_id
        WHERE wp.congregation_id = v_cong_id
          AND wp.meeting_date BETWEEN p_start_date AND p_end_date
    ) t;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

CREATE OR REPLACE FUNCTION public.weekend_list_speakers(p_include_visiting boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_rows jsonb;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller()
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('schedules.view')
       AND NOT public.has_effective_capability('schedules.weekend.manage')
       AND NOT public.has_effective_capability('schedules.weekend.view_speakers')
    THEN
        RAISE EXCEPTION 'Acesso negado para listar oradores públicos.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.is_local DESC, t.speaker_name ASC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            s.id,
            s.publisher_id,
            s.other_congregation_id,
            oc.name AS other_congregation_name,
            s.speaker_name,
            s.phone,
            s.is_local,
            s.can_travel,
            s.notes,
            s.is_active,
            coalesce(
                (
                    SELECT array_agg(ol.outline_number ORDER BY ol.outline_number ASC)
                    FROM public.speaker_outlines so
                    JOIN public.public_talk_outlines ol ON ol.id = so.outline_id
                    WHERE so.speaker_id = s.id
                ),
                ARRAY[]::integer[]
            ) AS outline_numbers
        FROM public.speakers s
        LEFT JOIN public.other_congregations oc ON oc.id = s.other_congregation_id
        WHERE s.congregation_id = v_cong_id
          AND s.is_active = true
          AND (coalesce(p_include_visiting, true) OR s.is_local = true)
    ) t;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

CREATE OR REPLACE FUNCTION public.weekend_upsert_away_talk(p_talk_date date, p_speaker_id uuid, p_destination_congregation_id uuid DEFAULT NULL::uuid, p_destination_congregation_name text DEFAULT NULL::text, p_outline_number integer DEFAULT NULL::integer, p_talk_title_override text DEFAULT NULL::text, p_status text DEFAULT 'scheduled'::text, p_notes text DEFAULT NULL::text, p_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_outline_id uuid;
    v_actor_pub text;
    v_id uuid;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        PERFORM public.assert_capability('schedules.weekend.manage', 'congregation', NULL);
    END IF;

    IF p_outline_number IS NOT NULL AND p_outline_number > 0 THEN
        SELECT id INTO v_outline_id
        FROM public.public_talk_outlines
        WHERE congregation_id = v_cong_id AND outline_number = p_outline_number
        LIMIT 1;

        IF v_outline_id IS NULL THEN
            INSERT INTO public.public_talk_outlines (congregation_id, outline_number, title)
            VALUES (
                v_cong_id,
                p_outline_number,
                coalesce(nullif(trim(p_talk_title_override), ''), 'Esboço #' || p_outline_number::text)
            )
            RETURNING id INTO v_outline_id;
        END IF;
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    IF p_id IS NOT NULL THEN
        UPDATE public.away_public_talks
        SET talk_date = p_talk_date,
            speaker_id = p_speaker_id,
            destination_congregation_id = p_destination_congregation_id,
            destination_congregation_name = nullif(trim(coalesce(p_destination_congregation_name, '')), ''),
            outline_id = v_outline_id,
            talk_title_override = nullif(trim(coalesce(p_talk_title_override, '')), ''),
            status = coalesce(p_status, 'scheduled'),
            notes = nullif(trim(coalesce(p_notes, '')), ''),
            updated_by = coalesce(v_actor_pub, auth.uid()::text, 'system'),
            updated_at = now()
        WHERE id = p_id AND congregation_id = v_cong_id
        RETURNING id INTO v_id;
    END IF;

    IF v_id IS NULL THEN
        INSERT INTO public.away_public_talks (
            congregation_id, talk_date, speaker_id, destination_congregation_id,
            destination_congregation_name, outline_id, talk_title_override, status, notes, updated_by
        ) VALUES (
            v_cong_id, p_talk_date, p_speaker_id, p_destination_congregation_id,
            nullif(trim(coalesce(p_destination_congregation_name, '')), ''),
            v_outline_id,
            nullif(trim(coalesce(p_talk_title_override, '')), ''),
            coalesce(p_status, 'scheduled'),
            nullif(trim(coalesce(p_notes, '')), ''),
            coalesce(v_actor_pub, auth.uid()::text, 'system')
        )
        RETURNING id INTO v_id;
    END IF;

    RETURN jsonb_build_object(
        'id', v_id,
        'talk_date', p_talk_date,
        'speaker_id', p_speaker_id,
        'status', coalesce(p_status, 'scheduled')
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.weekend_upsert_other_congregation(p_name text, p_city text DEFAULT NULL::text, p_meeting_day text DEFAULT NULL::text, p_meeting_time text DEFAULT NULL::text, p_coordinator_name text DEFAULT NULL::text, p_coordinator_phone text DEFAULT NULL::text, p_direct_exchange boolean DEFAULT false, p_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_clean_name text := trim(coalesce(p_name, ''));
    v_id uuid;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        PERFORM public.assert_capability('schedules.weekend.manage', 'congregation', NULL);
    END IF;

    IF v_clean_name = '' THEN
        RAISE EXCEPTION 'Nome da congregação vizinha é obrigatório.' USING ERRCODE = '22023';
    END IF;

    IF p_id IS NOT NULL THEN
        UPDATE public.other_congregations
        SET name = v_clean_name,
            city = nullif(trim(coalesce(p_city, '')), ''),
            meeting_day = nullif(trim(coalesce(p_meeting_day, '')), ''),
            meeting_time = nullif(trim(coalesce(p_meeting_time, '')), ''),
            coordinator_name = nullif(trim(coalesce(p_coordinator_name, '')), ''),
            coordinator_phone = nullif(trim(coalesce(p_coordinator_phone, '')), ''),
            direct_exchange = coalesce(p_direct_exchange, false),
            updated_at = now()
        WHERE id = p_id AND congregation_id = v_cong_id
        RETURNING id INTO v_id;
    END IF;

    IF v_id IS NULL THEN
        INSERT INTO public.other_congregations (
            congregation_id, name, city, meeting_day, meeting_time,
            coordinator_name, coordinator_phone, direct_exchange
        ) VALUES (
            v_cong_id,
            v_clean_name,
            nullif(trim(coalesce(p_city, '')), ''),
            nullif(trim(coalesce(p_meeting_day, '')), ''),
            nullif(trim(coalesce(p_meeting_time, '')), ''),
            nullif(trim(coalesce(p_coordinator_name, '')), ''),
            nullif(trim(coalesce(p_coordinator_phone, '')), ''),
            coalesce(p_direct_exchange, false)
        )
        ON CONFLICT (congregation_id, name)
        DO UPDATE SET
            city = coalesce(EXCLUDED.city, public.other_congregations.city),
            meeting_day = coalesce(EXCLUDED.meeting_day, public.other_congregations.meeting_day),
            meeting_time = coalesce(EXCLUDED.meeting_time, public.other_congregations.meeting_time),
            coordinator_name = coalesce(EXCLUDED.coordinator_name, public.other_congregations.coordinator_name),
            coordinator_phone = coalesce(EXCLUDED.coordinator_phone, public.other_congregations.coordinator_phone),
            direct_exchange = EXCLUDED.direct_exchange,
            updated_at = now()
        RETURNING id INTO v_id;
    END IF;

    RETURN jsonb_build_object(
        'id', v_id,
        'name', v_clean_name,
        'city', nullif(trim(coalesce(p_city, '')), ''),
        'meeting_day', nullif(trim(coalesce(p_meeting_day, '')), ''),
        'meeting_time', nullif(trim(coalesce(p_meeting_time, '')), ''),
        'coordinator_name', nullif(trim(coalesce(p_coordinator_name, '')), ''),
        'coordinator_phone', nullif(trim(coalesce(p_coordinator_phone, '')), ''),
        'direct_exchange', coalesce(p_direct_exchange, false)
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.weekend_upsert_outline(p_outline_number integer, p_title text, p_last_date_given date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_id uuid;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        PERFORM public.assert_capability('schedules.weekend.manage', 'congregation', NULL);
    END IF;

    INSERT INTO public.public_talk_outlines (congregation_id, outline_number, title, last_date_given)
    VALUES (v_cong_id, p_outline_number, trim(p_title), p_last_date_given)
    ON CONFLICT (congregation_id, outline_number)
    DO UPDATE SET
        title = EXCLUDED.title,
        last_date_given = coalesce(EXCLUDED.last_date_given, public.public_talk_outlines.last_date_given),
        updated_at = now()
    RETURNING id INTO v_id;

    RETURN jsonb_build_object(
        'id', v_id,
        'outline_number', p_outline_number,
        'title', trim(p_title),
        'last_date_given', p_last_date_given
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.weekend_upsert_program(p_meeting_date date, p_chairman_publisher_id text DEFAULT NULL::text, p_watchtower_reader_publisher_id text DEFAULT NULL::text, p_speaker_id uuid DEFAULT NULL::uuid, p_outline_number integer DEFAULT NULL::integer, p_talk_title_override text DEFAULT NULL::text, p_hospitality_group_id uuid DEFAULT NULL::uuid, p_is_circuit_overseer_visit boolean DEFAULT false, p_notes text DEFAULT NULL::text, p_watchtower_conductor_publisher_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_outline_id uuid;
    v_prog_id uuid;
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        PERFORM public.assert_capability('schedules.weekend.manage', 'congregation', NULL);
    END IF;

    IF p_outline_number IS NOT NULL THEN
        SELECT id INTO v_outline_id
        FROM public.public_talk_outlines
        WHERE congregation_id = v_cong_id AND outline_number = p_outline_number
        LIMIT 1;

        IF v_outline_id IS NULL THEN
            INSERT INTO public.public_talk_outlines (congregation_id, outline_number, title, last_date_given, times_given)
            VALUES (
                v_cong_id,
                p_outline_number,
                coalesce(nullif(trim(p_talk_title_override), ''), 'Esboço #' || p_outline_number::text),
                p_meeting_date,
                1
            )
            RETURNING id INTO v_outline_id;
        ELSE
            UPDATE public.public_talk_outlines
            SET last_date_given = greatest(coalesce(last_date_given, p_meeting_date), p_meeting_date),
                times_given = times_given + 1,
                updated_at = now()
            WHERE id = v_outline_id;
        END IF;
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    INSERT INTO public.weekend_programs (
        congregation_id, meeting_date, chairman_publisher_id,
        watchtower_conductor_publisher_id, watchtower_reader_publisher_id,
        speaker_id, outline_id, talk_title_override, hospitality_group_id,
        is_circuit_overseer_visit, notes, updated_by
    ) VALUES (
        v_cong_id, p_meeting_date, p_chairman_publisher_id,
        p_watchtower_conductor_publisher_id, p_watchtower_reader_publisher_id,
        p_speaker_id, v_outline_id, p_talk_title_override, p_hospitality_group_id,
        coalesce(p_is_circuit_overseer_visit, false), p_notes, coalesce(v_actor_pub, auth.uid()::text, 'system')
    )
    ON CONFLICT (congregation_id, meeting_date)
    DO UPDATE SET
        chairman_publisher_id = coalesce(EXCLUDED.chairman_publisher_id, public.weekend_programs.chairman_publisher_id),
        watchtower_conductor_publisher_id = coalesce(EXCLUDED.watchtower_conductor_publisher_id, public.weekend_programs.watchtower_conductor_publisher_id),
        watchtower_reader_publisher_id = coalesce(EXCLUDED.watchtower_reader_publisher_id, public.weekend_programs.watchtower_reader_publisher_id),
        speaker_id = coalesce(EXCLUDED.speaker_id, public.weekend_programs.speaker_id),
        outline_id = coalesce(EXCLUDED.outline_id, public.weekend_programs.outline_id),
        talk_title_override = coalesce(EXCLUDED.talk_title_override, public.weekend_programs.talk_title_override),
        hospitality_group_id = coalesce(EXCLUDED.hospitality_group_id, public.weekend_programs.hospitality_group_id),
        is_circuit_overseer_visit = EXCLUDED.is_circuit_overseer_visit,
        notes = coalesce(EXCLUDED.notes, public.weekend_programs.notes),
        updated_by = EXCLUDED.updated_by,
        updated_at = now()
    RETURNING id INTO v_prog_id;

    RETURN jsonb_build_object(
        'id', v_prog_id,
        'meeting_date', p_meeting_date,
        'outline_id', v_outline_id,
        'status', 'scheduled'
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.weekend_upsert_speaker(p_speaker_name text, p_is_local boolean DEFAULT true, p_publisher_id text DEFAULT NULL::text, p_other_congregation_name text DEFAULT NULL::text, p_phone text DEFAULT NULL::text, p_can_travel boolean DEFAULT true, p_outline_numbers integer[] DEFAULT NULL::integer[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_other_cong_id uuid;
    v_speaker_id uuid;
    v_num integer;
    v_ol_id uuid;
    v_clean_name text := trim(coalesce(p_speaker_name, ''));
BEGIN
    IF NOT public.rvm_is_trusted_db_caller() AND NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Verificação do perfil obrigatória.' USING ERRCODE='42501';
    END IF;
    IF NOT public.rvm_is_trusted_db_caller() THEN
        PERFORM public.assert_capability('schedules.weekend.manage', 'congregation', NULL);
    END IF;

    IF v_clean_name = '' THEN
        RAISE EXCEPTION 'Nome do orador é obrigatório.' USING ERRCODE = '22023';
    END IF;

    IF NOT coalesce(p_is_local, true) AND nullif(trim(p_other_congregation_name), '') IS NOT NULL THEN
        INSERT INTO public.other_congregations (congregation_id, name)
        VALUES (v_cong_id, trim(p_other_congregation_name))
        ON CONFLICT (congregation_id, name) DO UPDATE SET updated_at = now()
        RETURNING id INTO v_other_cong_id;
    END IF;

    IF coalesce(p_is_local, true) AND p_publisher_id IS NOT NULL THEN
        SELECT id INTO v_speaker_id
        FROM public.speakers
        WHERE congregation_id = v_cong_id AND publisher_id = p_publisher_id
        LIMIT 1;
    END IF;

    IF v_speaker_id IS NULL THEN
        SELECT id INTO v_speaker_id
        FROM public.speakers
        WHERE congregation_id = v_cong_id
          AND is_local = coalesce(p_is_local, true)
          AND lower(trim(speaker_name)) = lower(v_clean_name)
        LIMIT 1;
    END IF;

    IF v_speaker_id IS NULL THEN
        INSERT INTO public.speakers (
            congregation_id, publisher_id, other_congregation_id, speaker_name, phone, is_local, can_travel
        ) VALUES (
            v_cong_id, p_publisher_id, v_other_cong_id, v_clean_name, p_phone,
            coalesce(p_is_local, true), coalesce(p_can_travel, true)
        )
        RETURNING id INTO v_speaker_id;
    ELSE
        UPDATE public.speakers
        SET speaker_name = v_clean_name,
            publisher_id = coalesce(p_publisher_id, publisher_id),
            other_congregation_id = coalesce(v_other_cong_id, other_congregation_id),
            phone = coalesce(p_phone, phone),
            can_travel = coalesce(p_can_travel, can_travel),
            is_active = true,
            updated_at = now()
        WHERE id = v_speaker_id;
    END IF;

    IF p_outline_numbers IS NOT NULL THEN
        DELETE FROM public.speaker_outlines WHERE speaker_id = v_speaker_id;
        FOREACH v_num IN ARRAY p_outline_numbers LOOP
            IF v_num > 0 THEN
                INSERT INTO public.public_talk_outlines (congregation_id, outline_number, title)
                VALUES (v_cong_id, v_num, 'Esboço #' || v_num::text)
                ON CONFLICT (congregation_id, outline_number) DO UPDATE SET updated_at = now()
                RETURNING id INTO v_ol_id;

                INSERT INTO public.speaker_outlines (speaker_id, outline_id)
                VALUES (v_speaker_id, v_ol_id)
                ON CONFLICT DO NOTHING;
            END IF;
        END LOOP;
    END IF;

    RETURN jsonb_build_object(
        'id', v_speaker_id,
        'speaker_name', v_clean_name,
        'is_local', coalesce(p_is_local, true)
    );
END;
$function$;
