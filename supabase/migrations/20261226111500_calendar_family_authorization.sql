-- Authorization-only correction: preserves both RPC signatures and business bodies.
-- Rollback: restore preceding reviewed definitions and ACL only after operator approval.
CREATE OR REPLACE FUNCTION public.calendar_get_my_feed(p_publisher_id text, p_start_date date DEFAULT CURRENT_DATE, p_end_date date DEFAULT (CURRENT_DATE + 90))
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_actor_pub text;
    v_caller_role text := COALESCE(NULLIF(current_setting('role', true), 'none'), session_user::text);
    v_privileged boolean := false;
    v_items jsonb;
BEGIN
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    -- Validate the invoker's database role, not the SECURITY DEFINER owner.
    v_privileged := v_caller_role IN ('postgres', 'service_role', 'supabase_admin');
    IF NULLIF(trim(p_publisher_id), '') IS NULL THEN
        RAISE EXCEPTION 'Acesso negado ao feed de calendario deste publicador.' USING ERRCODE = '42501';
    END IF;
    IF NOT COALESCE(v_privileged, false) THEN
        IF v_caller_role IS DISTINCT FROM 'authenticated' OR auth.uid() IS NULL
           OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid()) THEN
            RAISE EXCEPTION 'Acesso negado ao feed de calendario deste publicador.' USING ERRCODE = '42501';
        END IF;
        IF NOT COALESCE(public.is_admin(), false)
           AND NOT COALESCE(public.has_effective_capability('schedules.view'), false)
           AND v_actor_pub IS DISTINCT FROM p_publisher_id
       AND NOT COALESCE(public.is_active_family_delegate(p_publisher_id, 'any'), false)
        THEN
            RAISE EXCEPTION 'Acesso negado ao feed de calendario deste publicador.' USING ERRCODE = '42501';
        END IF;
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

CREATE OR REPLACE FUNCTION public.secretariat_set_family_delegation(p_delegator_publisher_id text, p_delegate_publisher_id text, p_can_confirm_assignments boolean DEFAULT true, p_can_submit_report boolean DEFAULT true, p_can_register_absence boolean DEFAULT true, p_is_active boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_actor_pub text;
    v_caller_role text := COALESCE(NULLIF(current_setting('role', true), 'none'), session_user::text);
    v_privileged boolean := false;
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_id uuid;
BEGIN
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    -- Validate the invoker's database role, not the SECURITY DEFINER owner.
    v_privileged := v_caller_role IN ('postgres', 'service_role', 'supabase_admin');
    IF NULLIF(trim(p_delegator_publisher_id), '') IS NULL THEN
        RAISE EXCEPTION 'Acesso negado para gerenciar delegação familiar.' USING ERRCODE = '42501';
    END IF;
    IF NOT COALESCE(v_privileged, false) THEN
        IF v_caller_role IS DISTINCT FROM 'authenticated' OR auth.uid() IS NULL
           OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid()) THEN
            RAISE EXCEPTION 'Acesso negado para gerenciar delegação familiar.' USING ERRCODE = '42501';
        END IF;
        IF NOT COALESCE(public.is_admin(), false)
           AND NOT COALESCE(public.has_effective_capability('congregation.admin'), false)
           AND v_actor_pub IS DISTINCT FROM p_delegator_publisher_id
        THEN
            RAISE EXCEPTION 'Acesso negado para gerenciar delegação familiar.' USING ERRCODE = '42501';
        END IF;
    END IF;

    INSERT INTO public.family_delegations (
        congregation_id, delegator_publisher_id, delegate_publisher_id,
        can_confirm_assignments, can_submit_report, can_register_absence, is_active, created_by
    ) VALUES (
        v_cong_id, p_delegator_publisher_id, p_delegate_publisher_id,
        coalesce(p_can_confirm_assignments, true),
        coalesce(p_can_submit_report, true),
        coalesce(p_can_register_absence, true),
        coalesce(p_is_active, true),
        coalesce(v_actor_pub, auth.uid()::text, 'system')
    )
    ON CONFLICT (delegator_publisher_id, delegate_publisher_id)
    DO UPDATE SET
        can_confirm_assignments = EXCLUDED.can_confirm_assignments,
        can_submit_report = EXCLUDED.can_submit_report,
        can_register_absence = EXCLUDED.can_register_absence,
        is_active = EXCLUDED.is_active,
        updated_at = now()
    RETURNING id INTO v_id;

    RETURN jsonb_build_object(
        'id', v_id,
        'delegator_publisher_id', p_delegator_publisher_id,
        'delegate_publisher_id', p_delegate_publisher_id,
        'is_active', coalesce(p_is_active, true)
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.calendar_get_my_feed(text,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.calendar_get_my_feed(text,date,date) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.secretariat_set_family_delegation(text,text,boolean,boolean,boolean,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.secretariat_set_family_delegation(text,text,boolean,boolean,boolean,boolean) TO authenticated,service_role;
