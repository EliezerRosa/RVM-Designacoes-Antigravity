-- Ondas D0 + D1: Delegacao Familiar (Leitura de contexto + Designacoes RVM + Calendario + Retencao de recusa DESIGNADA)
-- Sem DROP (somente CREATE OR REPLACE, retrocompativel e fail-closed 42501).

CREATE OR REPLACE FUNCTION public.is_active_family_delegate(p_delegator_id text, p_permission text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_actor_pub text;
BEGIN
    SELECT publisher_id INTO v_actor_pub
    FROM public.profiles
    WHERE id = auth.uid()
    LIMIT 1;

    IF v_actor_pub IS NULL OR p_delegator_id IS NULL THEN
        RETURN false;
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM public.family_delegations fd
        WHERE fd.delegator_publisher_id = p_delegator_id
          AND fd.delegate_publisher_id = v_actor_pub
          AND fd.is_active = true
          AND (
              (p_permission = 'confirm' AND fd.can_confirm_assignments)
              OR (p_permission = 'report' AND fd.can_submit_report)
              OR (p_permission = 'absence' AND fd.can_register_absence)
              OR (p_permission = 'any' AND (fd.can_confirm_assignments OR fd.can_submit_report OR fd.can_register_absence))
          )
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.family_list_my_context(p_target_publisher_id text DEFAULT NULL)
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
    SELECT publisher_id INTO v_actor_pub
    FROM public.profiles
    WHERE id = auth.uid()
    LIMIT 1;

    v_target_pub := COALESCE(NULLIF(btrim(p_target_publisher_id), ''), v_actor_pub);

    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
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

GRANT EXECUTE ON FUNCTION public.family_list_my_context(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_family_workbook_parts(p_target_publisher_id text DEFAULT NULL)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_actor_pub text;
    v_target_pub text;
BEGIN
    SELECT publisher_id INTO v_actor_pub
    FROM public.profiles
    WHERE id = auth.uid()
    LIMIT 1;

    v_target_pub := COALESCE(NULLIF(btrim(p_target_publisher_id), ''), v_actor_pub);

    IF v_target_pub IS NULL THEN
        RETURN;
    END IF;

    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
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

GRANT EXECUTE ON FUNCTION public.get_family_workbook_parts(text) TO authenticated;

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
    IF auth.uid() IS NULL AND current_user NOT IN ('postgres', 'service_role', 'supabase_admin') AND NOT is_editor() THEN
        RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
    END IF;

    IF auth.uid() IS NOT NULL AND current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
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

CREATE OR REPLACE FUNCTION public.submit_confirmation_portal_response(
    p_part_id text,
    p_publisher_id text,
    p_token text,
    p_accept boolean,
    p_reason text DEFAULT NULL::text
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_part_uuid uuid;
    v_profile profiles%ROWTYPE;
    v_part workbook_parts%ROWTYPE;
    v_token confirmation_portal_tokens%ROWTYPE;
    v_existing_response confirmation_portal_responses%ROWTYPE;
    v_trust_level text;
    v_actor_email text;
    v_actor_pub_id text;
    v_actor_pub_name text;
    v_is_family_delegate boolean := false;
    v_retained_for_leadership boolean := false;
    v_source text := 'confirmation_portal';
    v_target_name text;
    v_part_label text;
    v_reason_clean text;
    v_response text;
    v_part_status text;
    v_log_details text;
    v_enhanced_reason text;
    v_author_label text;
    v_summary text;
    v_severity text;
BEGIN
    BEGIN
        v_part_uuid := nullif(trim(p_part_id), '')::uuid;
    EXCEPTION
        WHEN invalid_text_representation THEN
            RETURN jsonb_build_object('success', false, 'error', 'invalid_assignment_identifier');
    END;

    SELECT * INTO v_token FROM confirmation_portal_tokens
     WHERE part_id = p_part_id AND publisher_id = p_publisher_id
       AND token::text = trim(p_token)
       AND expires_at > now()
       AND used_at IS NULL
     ORDER BY created_at DESC LIMIT 1;

    IF NOT FOUND THEN
        SELECT r.* INTO v_existing_response
        FROM confirmation_portal_responses r
        JOIN confirmation_portal_tokens t ON t.id = r.token_id
        WHERE t.part_id = p_part_id AND t.publisher_id = p_publisher_id
          AND t.token::text = trim(p_token)
        ORDER BY r.created_at DESC LIMIT 1;

        IF FOUND THEN
            RETURN jsonb_build_object('success', true, 'already_processed', true,
                'response_status', v_existing_response.response,
                'part_status', v_existing_response.part_status_after,
                'trust_level', v_existing_response.trust_level,
                'authenticated_email', v_existing_response.authenticated_email);
        END IF;

        RETURN jsonb_build_object('success', false, 'error', 'invalid_or_expired_token');
    END IF;

    IF auth.uid() IS NULL THEN
        v_trust_level := 'token_only';
    ELSE
        SELECT * INTO v_profile FROM profiles WHERE id = auth.uid();
        v_actor_pub_id := nullif(btrim(coalesce(v_profile.publisher_id, '')), '');

        IF v_actor_pub_id IS NOT NULL
           AND v_actor_pub_id <> btrim(p_publisher_id)
           AND public.is_active_family_delegate(p_publisher_id, 'confirm')
        THEN
            v_is_family_delegate := true;
            v_trust_level := 'family_delegate';
            v_source := 'family_delegate';
            SELECT nullif(trim(data->>'name'), '') INTO v_actor_pub_name
            FROM public.publishers
            WHERE id = v_actor_pub_id
            LIMIT 1;
        ELSIF v_profile.role = 'admin' THEN
            v_trust_level := 'admin';
        ELSIF v_actor_pub_id IS NOT NULL AND v_actor_pub_id = btrim(p_publisher_id) THEN
            v_trust_level := 'verified';
        ELSE
            v_trust_level := 'identified';
        END IF;
    END IF;

    v_actor_email := v_profile.email;

    SELECT * INTO v_part FROM workbook_parts WHERE id = v_part_uuid LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'assignment_not_found');
    END IF;

    v_target_name := COALESCE(nullif(trim(v_part.resolved_publisher_name), ''), nullif(trim(v_part.raw_publisher_name), ''), 'Publicador');
    v_part_label := COALESCE(nullif(trim(v_part.part_title), ''), nullif(trim(v_part.tipo_parte), ''), 'Designacao');
    v_reason_clean := COALESCE(nullif(trim(p_reason), ''), 'Motivo nao informado');

    IF v_is_family_delegate THEN
        v_author_label := COALESCE(v_actor_pub_name, v_actor_email, 'Familiar delegado');
    ELSE
        v_author_label := format('Publicador (portal): %s',
            COALESCE(v_part.resolved_publisher_name, v_part.raw_publisher_name,
                     COALESCE(v_actor_email, 'anonimo com token')));
    END IF;

    IF p_accept THEN
        UPDATE workbook_parts
           SET status = 'DESIGNADA',
               rejected_reason = NULL,
               status_changed_at = now(),
               updated_at = now()
         WHERE id = v_part_uuid;
        v_response := 'confirmed';
        v_part_status := 'DESIGNADA';
        v_severity := 'info';
        IF v_is_family_delegate THEN
            v_log_details := format('Confirmou participacao via delegacao familiar [%s] por %s.',
                v_trust_level, v_author_label);
            v_summary := format('%s CONFIRMOU a parte "%s" (registrado por %s).',
                v_target_name, v_part_label, v_author_label);
        ELSE
            v_log_details := format('Confirmou participacao via portal [%s]. Conta: %s',
                v_trust_level, COALESCE(v_actor_email, 'sem-email'));
            v_summary := format('%s confirmou participacao via portal.', v_target_name);
        END IF;
    ELSIF v_is_family_delegate AND upper(coalesce(v_part.status, '')) = 'DESIGNADA' THEN
        -- Decisao A1: recusa por familiar em parte ja confirmada (DESIGNADA) e retida para revisao da lideranca
        v_retained_for_leadership := true;
        v_enhanced_reason := format('[%s] Recusa via familiar (%s) sobre parte ja confirmada - aguardando revisao da lideranca: %s',
            to_char(now(), 'YYYY-MM-DD'),
            v_author_label,
            v_reason_clean);

        UPDATE workbook_parts
           SET needs_reassignment = TRUE,
               reassignment_kind = 'refusal',
               reassignment_resolution = 'manual_decision',
               reassignment_reason = v_enhanced_reason,
               reassignment_marked_at = now(),
               had_refusal = TRUE,
               updated_at = now()
         WHERE id = v_part_uuid;

        IF to_regclass('public.refusal_logs') IS NOT NULL THEN
            EXECUTE 'INSERT INTO refusal_logs (part_id, publisher_name, reason, week_id, tipo_parte) VALUES ($1,$2,$3,$4,$5)'
            USING v_part.id, v_target_name, v_enhanced_reason, v_part.week_id, v_part.tipo_parte;
        END IF;

        v_response := 'refused';
        v_part_status := 'DESIGNADA';
        v_log_details := format('Recusa via familiar (%s) sobre parte ja confirmada - retida para revisao da lideranca. Motivo: %s',
            v_author_label, v_reason_clean);
        v_severity := 'critical';
        v_summary := format('%s: recusa via familiar (%s) sobre "%s" ja confirmada - retida para revisao da lideranca.',
            v_target_name, v_author_label, v_part_label);
    ELSE
        v_enhanced_reason := CASE
            WHEN v_is_family_delegate THEN format('[%s] Recusado por %s (registrado por %s): %s',
                to_char(now(), 'YYYY-MM-DD'), v_target_name, v_author_label, v_reason_clean)
            ELSE format('[%s] Recusado por %s: %s',
                to_char(now(), 'YYYY-MM-DD'), v_target_name, v_reason_clean)
        END;

        UPDATE workbook_parts
           SET status = 'PENDENTE',
               rejected_reason = v_enhanced_reason,
               resolved_publisher_id = NULL,
               resolved_publisher_name = NULL,
               approved_by_id = NULL,
               approved_at = NULL,
               completed_at = NULL,
               needs_reassignment = TRUE,
               reassignment_kind = 'refusal',
               reassignment_resolution = 'open',
               reassignment_reason = CASE WHEN v_is_family_delegate THEN 'refused_via_family_delegate' ELSE 'refused_via_portal' END,
               reassignment_marked_at = now(),
               had_refusal = TRUE,
               status_changed_at = now(),
               updated_at = now()
         WHERE id = v_part_uuid;

        IF to_regclass('public.refusal_logs') IS NOT NULL THEN
            EXECUTE 'INSERT INTO refusal_logs (part_id, publisher_name, reason, week_id, tipo_parte) VALUES ($1,$2,$3,$4,$5)'
            USING v_part.id, v_target_name, v_reason_clean, v_part.week_id, v_part.tipo_parte;
        END IF;

        v_response := 'refused';
        v_part_status := 'PENDENTE';
        v_severity := 'critical';
        IF v_is_family_delegate THEN
            v_log_details := format('Recusou participacao via delegacao familiar [%s] por %s. Motivo: %s',
                v_trust_level, v_author_label, v_reason_clean);
            v_summary := format('%s RECUSOU "%s" (registrado por %s) - motivo: %s',
                v_target_name, v_part_label, v_author_label, v_reason_clean);
        ELSE
            v_log_details := format('Recusou participacao via portal [%s]. Conta: %s. Motivo: %s',
                v_trust_level, COALESCE(v_actor_email, 'sem-email'), v_reason_clean);
            v_summary := format('%s RECUSOU designacao via portal - motivo: %s', v_target_name, v_reason_clean);
        END IF;
    END IF;

    INSERT INTO confirmation_portal_responses
        (token_id, part_id, publisher_id, profile_id, authenticated_email,
         response, response_reason, part_status_after, trust_level)
    VALUES (v_token.id, v_part.id, p_publisher_id, auth.uid(), v_actor_email, v_response,
        CASE WHEN p_accept THEN NULL ELSE v_reason_clean END,
        v_part_status, v_trust_level);

    UPDATE confirmation_portal_tokens
       SET used_at = COALESCE(used_at, now()),
           used_by_profile_id = COALESCE(used_by_profile_id, auth.uid())
     WHERE id = v_token.id;

    INSERT INTO public.confirmation_change_notifications
        (part_id, publisher_id, publisher_name, severity, summary, response, reason,
         affected_part_ids, affected_part_count, source, author_label, author_email)
    VALUES
        (v_part.id::text, p_publisher_id, v_target_name,
         v_severity, v_summary, v_response,
         CASE WHEN p_accept THEN NULL ELSE v_reason_clean END,
         CASE WHEN p_accept THEN ARRAY[]::uuid[] ELSE ARRAY[v_part.id]::uuid[] END,
         CASE WHEN p_accept THEN 0 ELSE 1 END,
         v_source, v_author_label, v_actor_email);

    IF to_regclass('public.activity_logs') IS NOT NULL THEN
        EXECUTE 'INSERT INTO activity_logs (type, part_id, publisher_name, details, status) VALUES ($1,$2,$3,$4,$5)'
        USING CASE WHEN p_accept THEN 'CONFIRMATION' ELSE 'REFUSAL' END,
              v_part.id, v_target_name, v_log_details, v_part_status;
    END IF;

    IF to_regclass('public.transaction_logs') IS NOT NULL THEN
        EXECUTE 'INSERT INTO transaction_logs (profile_id, email, action, entity_type, entity_id, description, old_data, new_data) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)'
        USING auth.uid(), v_actor_email,
              CASE WHEN p_accept THEN 'portal_confirmation_accept' ELSE 'portal_confirmation_refuse' END,
              'workbook_part', v_part.id::text, v_log_details,
              jsonb_build_object('status', v_part.status,
                  'resolved_publisher_id', v_part.resolved_publisher_id,
                  'resolved_publisher_name', v_part.resolved_publisher_name),
              jsonb_build_object('status', v_part_status,
                  'authenticated_email', v_actor_email,
                  'actor_publisher_id', v_actor_pub_id,
                  'actor_publisher_name', v_actor_pub_name,
                  'is_family_delegate', v_is_family_delegate,
                  'retained_for_leadership', v_retained_for_leadership,
                  'publisher_id', p_publisher_id,
                  'token', trim(p_token),
                  'response', v_response,
                  'trust_level', v_trust_level,
                  'reason', CASE WHEN p_accept THEN NULL ELSE v_reason_clean END);
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'already_processed', false,
        'response_status', v_response,
        'part_status', v_part_status,
        'trust_level', v_trust_level,
        'authenticated_email', v_actor_email,
        'is_family_delegate', v_is_family_delegate,
        'retained_for_leadership', v_retained_for_leadership,
        'actor_publisher_id', v_actor_pub_id,
        'actor_publisher_name', v_actor_pub_name,
        'target_publisher_name', v_target_name,
        'part_title', v_part_label,
        'week_id', v_part.week_id,
        'date', v_part.date
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.calendar_get_my_feed(
    p_publisher_id text,
    p_start_date date DEFAULT CURRENT_DATE,
    p_end_date date DEFAULT (CURRENT_DATE + 90)
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_actor_pub text;
    v_items jsonb;
BEGIN
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('schedules.view')
       AND v_actor_pub IS DISTINCT FROM p_publisher_id
       AND NOT public.is_active_family_delegate(p_publisher_id, 'any')
    THEN
        RAISE EXCEPTION 'Acesso negado ao feed de calendario deste publicador.' USING ERRCODE = '42501';
    END IF;

    WITH midweek_resolved AS (
        SELECT
            wp.id,
            wp.part_title,
            wp.tipo_parte,
            wp.section,
            wp.status,
            wp.hora_inicio,
            wp.hora_fim,
            COALESCE(public.resolve_effective_midweek_date(wp.week_id), wp.date::date) AS eff_date
        FROM public.workbook_parts wp
        WHERE wp.resolved_publisher_id = p_publisher_id
          AND wp.date ~ '^\d{4}-\d{2}-\d{2}$'
          AND coalesce(wp.status, '') NOT IN ('CANCELADA', 'REJEITADA')
    ),
    unified AS (
        SELECT
            'midweek-' || mw.id::text AS uid,
            'midweek' AS category,
            mw.eff_date AS event_date,
            mw.eff_date AS end_date,
            coalesce(nullif(trim(mw.part_title), ''), mw.tipo_parte, 'Designação RVM') AS title,
            coalesce(mw.section, 'Reunião Meio de Semana') || ' · ' || coalesce(mw.status, 'DESIGNADA') AS subtitle,
            nullif(trim(mw.hora_inicio), '') AS start_time,
            nullif(trim(mw.hora_fim), '') AS end_time,
            'Salão do Reino'::text AS location
        FROM midweek_resolved mw
        WHERE mw.eff_date BETWEEN p_start_date AND p_end_date

        UNION ALL

        SELECT
            'support-' || ss.id::text AS uid,
            'support' AS category,
            ss.slot_date AS event_date,
            ss.slot_date AS end_date,
            tpl.label || ' (' || st.label || ')' AS title,
            'Status: ' || ss.status AS subtitle,
            NULL::text AS start_time,
            NULL::text AS end_time,
            'Salão do Reino'::text AS location
        FROM public.schedule_slots ss
        JOIN public.schedule_types st ON st.code = ss.schedule_type_code
        JOIN public.slot_templates tpl ON tpl.id = ss.template_id
        WHERE ss.assignee_publisher_id = p_publisher_id
          AND ss.slot_date BETWEEN p_start_date AND p_end_date
          AND ss.status NOT IN ('cancelled', 'refused')

        UNION ALL

        SELECT
            'weekend-' || wk.id::text AS uid,
            'weekend' AS category,
            wk.meeting_date AS event_date,
            wk.meeting_date AS end_date,
            CASE
                WHEN wk.chairman_publisher_id = p_publisher_id THEN 'Presidente — Reunião Fim de Semana'
                WHEN wk.watchtower_conductor_publisher_id = p_publisher_id THEN 'Dirigente de A Sentinela'
                WHEN wk.watchtower_reader_publisher_id = p_publisher_id THEN 'Leitor de A Sentinela'
                WHEN wk.hospitality_host_publisher_id = p_publisher_id THEN 'Hospitalidade ao Orador'
                ELSE 'Discurso Público'
            END AS title,
            coalesce(wk.talk_title_override, ol.title, 'Reunião de Fim de Semana') AS subtitle,
            NULL::text AS start_time,
            NULL::text AS end_time,
            'Salão do Reino'::text AS location
        FROM public.weekend_programs wk
        LEFT JOIN public.speakers sp ON sp.id = wk.speaker_id
        LEFT JOIN public.public_talk_outlines ol ON ol.id = wk.outline_id
        WHERE wk.meeting_date BETWEEN p_start_date AND p_end_date
          AND wk.status <> 'cancelled'
          AND (
              wk.chairman_publisher_id = p_publisher_id
              OR wk.watchtower_conductor_publisher_id = p_publisher_id
              OR wk.watchtower_reader_publisher_id = p_publisher_id
              OR wk.hospitality_host_publisher_id = p_publisher_id
              OR sp.publisher_id = p_publisher_id
          )

        UNION ALL

        SELECT
            'pw-' || psa.id::text AS uid,
            'public_witnessing' AS category,
            ps.shift_date AS event_date,
            ps.shift_date AS end_date,
            'Testemunho Público — ' || loc.name AS title,
            ps.start_time || '–' || ps.end_time AS subtitle,
            ps.start_time,
            ps.end_time,
            coalesce(loc.address, loc.name) AS location
        FROM public.pw_shift_assignments psa
        JOIN public.pw_shifts ps ON ps.id = psa.shift_id
        JOIN public.pw_locations loc ON loc.id = ps.location_id
        WHERE psa.publisher_id = p_publisher_id
          AND ps.shift_date BETWEEN p_start_date AND p_end_date
          AND psa.status NOT IN ('cancelled', 'refused')

        UNION ALL

        SELECT
            'absence-' || pa.id::text AS uid,
            'absence' AS category,
            pa.start_date AS event_date,
            pa.end_date AS end_date,
            coalesce('Ausência: ' || nullif(trim(pa.reason), ''), 'Período de Ausência') AS title,
            'até ' || to_char(pa.end_date, 'DD/MM/YYYY') AS subtitle,
            NULL::text AS start_time,
            NULL::text AS end_time,
            NULL::text AS location
        FROM public.publisher_absences pa
        WHERE pa.publisher_id = p_publisher_id
          AND pa.is_active = true
          AND pa.end_date >= p_start_date
          AND pa.start_date <= p_end_date
    )
    SELECT coalesce(jsonb_agg(row_to_json(u) ORDER BY u.event_date ASC, u.category ASC), '[]'::jsonb)
    INTO v_items
    FROM unified u;

    RETURN jsonb_build_object(
        'publisher_id', p_publisher_id,
        'start_date', p_start_date,
        'end_date', p_end_date,
        'items', v_items
    );
END;
$function$;
