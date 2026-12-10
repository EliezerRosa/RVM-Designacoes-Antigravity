-- ============================================================================
-- Migration: Dirigente de A Sentinela em `weekend_programs` (Opção C — Informativo)
-- Data: 2026-12-10
--
-- Adiciona espelhamento completo de `watchtower_conductor_publisher_id`:
--   1. Coluna `weekend_programs.watchtower_conductor_publisher_id` (FK publishers)
--   2. Policy RLS `weekend_programs_select` permitindo o próprio dirigente ler sua escala
--   3. RPC `weekend_upsert_program` (parâmetro opcional `p_watchtower_conductor_publisher_id` no final — 100% retrocompatível)
--   4. RPC `weekend_list_programs` retornando `watchtower_conductor_publisher_id` e `watchtower_conductor_name`
--   5. RPC `calendar_get_my_feed` incluindo `Dirigente de A Sentinela` no feed pessoal (.ics / agenda)
--
-- Rollback: recriar `weekend_upsert_program` (9 params), `weekend_list_programs` e `calendar_get_my_feed`
--           de 20261130030000/20261202235000 e executar ALTER TABLE public.weekend_programs DROP COLUMN IF EXISTS watchtower_conductor_publisher_id;
-- ============================================================================

ALTER TABLE public.weekend_programs
    ADD COLUMN IF NOT EXISTS watchtower_conductor_publisher_id text
        REFERENCES public.publishers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_weekend_programs_wt_conductor
    ON public.weekend_programs (watchtower_conductor_publisher_id)
    WHERE watchtower_conductor_publisher_id IS NOT NULL;

DROP POLICY IF EXISTS weekend_programs_select ON public.weekend_programs;
CREATE POLICY weekend_programs_select ON public.weekend_programs FOR SELECT USING (
    public.is_admin()
    OR public.has_effective_capability('schedules.view')
    OR public.has_effective_capability('schedules.weekend.manage')
    OR chairman_publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    OR watchtower_conductor_publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    OR watchtower_reader_publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    OR hospitality_host_publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
);

-- Drop da sobrecarga antiga (9 parâmetros) antes de recriar com 10º parâmetro opcional (DEFAULT NULL)
-- para evitar ambiguidade de assinatura no PostgREST / RPC.
DROP FUNCTION IF EXISTS public.weekend_upsert_program(date, text, text, uuid, integer, text, uuid, boolean, text);

CREATE OR REPLACE FUNCTION public.weekend_upsert_program(
    p_meeting_date date,
    p_chairman_publisher_id text DEFAULT NULL,
    p_watchtower_reader_publisher_id text DEFAULT NULL,
    p_speaker_id uuid DEFAULT NULL,
    p_outline_number integer DEFAULT NULL,
    p_talk_title_override text DEFAULT NULL,
    p_hospitality_group_id uuid DEFAULT NULL,
    p_is_circuit_overseer_visit boolean DEFAULT false,
    p_notes text DEFAULT NULL,
    p_watchtower_conductor_publisher_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_outline_id uuid;
    v_prog_id uuid;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        PERFORM public.assert_capability('schedules.weekend.manage', 'weekend.upsertProgram', v_cong_id::text);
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

REVOKE ALL ON FUNCTION public.weekend_upsert_program(date, text, text, uuid, integer, text, uuid, boolean, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.weekend_upsert_program(date, text, text, uuid, integer, text, uuid, boolean, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.weekend_list_programs(
    p_start_date date,
    p_end_date date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_rows jsonb;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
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

CREATE OR REPLACE FUNCTION public.calendar_get_my_feed(
    p_publisher_id text,
    p_start_date date DEFAULT current_date,
    p_end_date date DEFAULT (current_date + 90)
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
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
    THEN
        RAISE EXCEPTION 'Acesso negado ao feed de calendário deste publicador.' USING ERRCODE = '42501';
    END IF;

    WITH unified AS (
        -- 1. Meio de Semana (workbook_parts)
        SELECT
            'midweek-' || wp.id::text AS uid,
            'midweek' AS category,
            wp.date::date AS event_date,
            wp.date::date AS end_date,
            coalesce(nullif(trim(wp.part_title), ''), wp.tipo_parte, 'Designação RVM') AS title,
            coalesce(wp.section, 'Reunião Meio de Semana') || ' · ' || coalesce(wp.status, 'DESIGNADA') AS subtitle,
            nullif(trim(wp.hora_inicio), '') AS start_time,
            nullif(trim(wp.hora_fim), '') AS end_time,
            'Salão do Reino'::text AS location
        FROM public.workbook_parts wp
        WHERE wp.resolved_publisher_id = p_publisher_id
          AND wp.date ~ '^\d{4}-\d{2}-\d{2}$'
          AND wp.date::date BETWEEN p_start_date AND p_end_date
          AND coalesce(wp.status, '') NOT IN ('CANCELADA', 'REJEITADA')

        UNION ALL

        -- 2. Escalas de Apoio (A/V, Indicadores, Limpeza, RSC...)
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

        -- 3. Fim de Semana (Presidente, Dirigente Sentinela, Leitor Sentinela, Orador Local, Hospitalidade)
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

        -- 4. Testemunho Público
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

        -- 5. Ausências Registradas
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
