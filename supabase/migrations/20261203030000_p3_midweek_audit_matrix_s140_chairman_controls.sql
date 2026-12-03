-- ============================================================================
-- Fase 3 — Meio de Semana Operacional & Auditoria
--          (Matriz Pessoas × Tipo de Parte, Folha do Presidente / S-140 Limpo
--           e Controles DAV Auditáveis sem alterar o motor M-0..M-12)
-- ============================================================================
-- Padrão: Expand-and-Bridge (100% ADITIVO — zero DROP, zero alteração no motor
--         M-0..M-12 e zero alteração na UI 1).
--
-- RPCs criadas (SECURITY DEFINER + fail-closed):
--   1. public.midweek_get_rotation_audit_matrix(p_months_back integer DEFAULT 12)
--   2. public.midweek_get_week_program_sheet(p_week_id text)
--   3. public.midweek_reassign_part(p_part_id uuid, p_new_publisher_id text, p_reason text, p_is_substitution boolean)
--   4. public.midweek_set_reassignment_flag(p_part_id uuid, p_needs_reassignment boolean, p_reason text)
-- ============================================================================

-- 1. MATRIZ DE AUDITORIA DE ROTAÇÃO (Pessoas × Tipo de Parte — última vez, contagem, dias)
CREATE OR REPLACE FUNCTION public.midweek_get_rotation_audit_matrix(
    p_months_back integer DEFAULT 12
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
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
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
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

-- 2. PROGRAMA COMPLETO DA SEMANA (Folha do Presidente & Visualização/Impressão S-140 Limpa)
--    Inclui os cânticos da apostila EXCLUSIVAMENTE para S-140 / Folha do Presidente,
--    preservando `v_assignment_board` livre de cânticos.
CREATE OR REPLACE FUNCTION public.midweek_get_week_program_sheet(
    p_week_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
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
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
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

-- 3. REDESIGNAÇÃO / SUBSTITUIÇÃO MANUAL SEGURA VIA DAV (auditoria completa em assignment_explanations)
CREATE OR REPLACE FUNCTION public.midweek_reassign_part(
    p_part_id uuid,
    p_new_publisher_id text,
    p_reason text DEFAULT NULL,
    p_is_substitution boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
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
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        PERFORM public.assert_capability('schedules.midweek.manage', 'midweek.reassignPart', p_part_id::text);
    END IF;

    SELECT id, week_id, tipo_parte, part_title, resolved_publisher_id, resolved_publisher_name, raw_publisher_name, status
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

-- 4. MARCAR / LIMPAR SINALIZAÇÃO DE SUBSTITUIÇÃO NECESSÁRIA VIA DAV
CREATE OR REPLACE FUNCTION public.midweek_set_reassignment_flag(
    p_part_id uuid,
    p_needs_reassignment boolean,
    p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_part record;
    v_actor_pub text;
    v_clean_reason text := nullif(trim(coalesce(p_reason, '')), '');
    v_summary text;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        PERFORM public.assert_capability('schedules.midweek.manage', 'midweek.setReassignmentFlag', p_part_id::text);
    END IF;

    SELECT id, week_id, tipo_parte, resolved_publisher_id, resolved_publisher_name
    INTO v_part
    FROM public.workbook_parts
    WHERE id = p_part_id;

    IF v_part.id IS NULL THEN
        RAISE EXCEPTION 'Parte de Meio de Semana não encontrada: %', p_part_id USING ERRCODE = 'P0002';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    UPDATE public.workbook_parts
    SET needs_reassignment = coalesce(p_needs_reassignment, false),
        reassignment_reason = CASE WHEN coalesce(p_needs_reassignment, false) THEN coalesce(v_clean_reason, 'Marcada manualmente para substituição') ELSE NULL END,
        reassignment_marked_at = CASE WHEN coalesce(p_needs_reassignment, false) THEN now() ELSE NULL END,
        updated_at = now()
    WHERE id = p_part_id;

    v_summary := CASE
        WHEN coalesce(p_needs_reassignment, false) THEN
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
        CASE WHEN coalesce(p_needs_reassignment, false) THEN 'DECLINED' ELSE 'PENDING' END,
        'manual_override',
        'dav-p3-v1',
        v_summary,
        jsonb_build_array(
            jsonb_build_object(
                'code', 'dav_reassignment_flag',
                'label', 'Sinalização de Substituição',
                'passed', NOT coalesce(p_needs_reassignment, false),
                'detail', v_summary
            )
        ),
        coalesce(v_actor_pub, auth.uid()::text, 'system')
    );

    RETURN jsonb_build_object(
        'partId', p_part_id,
        'needsReassignment', coalesce(p_needs_reassignment, false),
        'reassignmentReason', CASE WHEN coalesce(p_needs_reassignment, false) THEN coalesce(v_clean_reason, 'Marcada manualmente para substituição') ELSE NULL END
    );
END;
$function$;

-- GRANTS EXPLÍCITOS
REVOKE ALL ON FUNCTION public.midweek_get_rotation_audit_matrix(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.midweek_get_rotation_audit_matrix(integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.midweek_get_week_program_sheet(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.midweek_get_week_program_sheet(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.midweek_reassign_part(uuid, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.midweek_reassign_part(uuid, text, text, boolean) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.midweek_set_reassignment_flag(uuid, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.midweek_set_reassignment_flag(uuid, boolean, text) TO authenticated, service_role;
