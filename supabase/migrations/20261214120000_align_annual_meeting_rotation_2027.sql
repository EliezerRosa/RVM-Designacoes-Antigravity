-- Migration: 20261214120000_align_annual_meeting_rotation_2027.sql
-- Descrição:
--   1. Atualiza `get_portal_part_data` para resolver `meetingDay` via `resolve_effective_midweek_date(week_id)`
--      (exceção semanal -> rodízio anual -> horário vigente -> fallback quinta).
--   2. Atualiza `authorize_availability_portal` para retornar também `meeting_schedule` (`congregation_meeting_schedule`),
--      permitindo ao portal exibir o dia correto semana a semana na virada de ano.
--   3. Atualiza `calendar_get_my_feed` para emitir a data efetiva da reunião de meio de semana
--      (`resolve_effective_midweek_date(wp.week_id)`) em vez da segunda-feira `wp.date`.
--   4. Atualiza `congregation_update_settings` para manter `app_settings.congregation_meeting_schedule`
--      sincronizado automaticamente com `public.congregations` (horário vigente + rodízio futuro).
--   5. Alinha o rodízio anual 2027 em `public.congregations` e `app_settings.congregation_meeting_schedule`
--      com vigência `2027-01-06` (Quarta 19:30 / Sábado 19:00; semana 2026-12-28 permanece Qui 31/12 e Dom 03/01).

-- ============================================================================
-- 1. get_portal_part_data: usar resolve_effective_midweek_date(week_id)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_portal_part_data(p_part_id text, p_publisher_id text, p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_part_uuid uuid;
    v_token confirmation_portal_tokens%ROWTYPE;
    v_part_row record;
    v_partner_row record;
    v_partner_phone text;
    v_partner_found boolean := false;
    v_meeting_date date;
    v_meeting_day integer := 4;
    v_part_num text;
    v_solo_modalidades text[] := ARRAY['Discurso (Estudante)', 'Leitura (Estudante)'];
    v_titular_mod text;
BEGIN
    BEGIN
        v_part_uuid := nullif(trim(p_part_id), '')::uuid;
    EXCEPTION
        WHEN invalid_text_representation THEN
            RETURN jsonb_build_object('error', 'invalid_uuid');
    END;

    SELECT *
    INTO v_token
    FROM confirmation_portal_tokens
    WHERE part_id = p_part_id
      AND publisher_id = p_publisher_id
      AND token::text = trim(p_token)
      AND expires_at > now()
    ORDER BY created_at DESC
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('error', 'invalid_or_expired_token');
    END IF;

    SELECT * INTO v_part_row
    FROM workbook_parts
    WHERE id = v_part_uuid
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('error', 'part_not_found');
    END IF;

    v_meeting_date := public.resolve_effective_midweek_date(v_part_row.week_id);
    IF v_meeting_date IS NOT NULL THEN
        v_meeting_day := EXTRACT(DOW FROM v_meeting_date)::integer;
    END IF;

    v_part_num := substring(COALESCE(v_part_row.part_title, v_part_row.tipo_parte, '') from '^(\d+)');

    SELECT p.* INTO v_partner_row
    FROM workbook_parts p
    WHERE p.week_id = v_part_row.week_id
      AND p.id != v_part_row.id
      AND (p.resolved_publisher_name IS NOT NULL OR p.raw_publisher_name IS NOT NULL)
      AND p.funcao != v_part_row.funcao
      AND (
          (v_part_num IS NOT NULL AND substring(COALESCE(p.part_title, p.tipo_parte, '') from '^(\d+)') = v_part_num)
          OR
          (v_part_num IS NULL AND p.tipo_parte = v_part_row.tipo_parte)
      )
    LIMIT 1;

    v_partner_found := FOUND;

    IF v_partner_found THEN
        IF v_part_row.funcao = 'Ajudante' THEN
            v_titular_mod := COALESCE(v_partner_row.modalidade, '');
        ELSE
            v_titular_mod := COALESCE(v_part_row.modalidade, '');
        END IF;

        IF v_titular_mod = ANY(v_solo_modalidades) THEN
            v_partner_found := false;
        END IF;
    END IF;

    IF v_partner_found THEN
        SELECT data->>'phone' INTO v_partner_phone
        FROM publishers
        WHERE btrim(data->>'name') = btrim(COALESCE(v_partner_row.resolved_publisher_name, v_partner_row.raw_publisher_name))
        LIMIT 1;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'part', row_to_json(v_part_row),
        'meetingDay', v_meeting_day,
        'partner', CASE
            WHEN v_partner_found THEN
                jsonb_build_object(
                    'name', COALESCE(v_partner_row.resolved_publisher_name, v_partner_row.raw_publisher_name),
                    'funcao', v_partner_row.funcao,
                    'phone', v_partner_phone
                )
            ELSE NULL
        END
    );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_portal_part_data(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_portal_part_data(text, text, text) TO anon;

-- ============================================================================
-- 2. authorize_availability_portal: incluir meeting_schedule no retorno
-- ============================================================================
CREATE OR REPLACE FUNCTION public.authorize_availability_portal(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_pub_id text;
  v_pub_data jsonb;
  v_meeting_days jsonb;
  v_meeting_schedule jsonb;
BEGIN
  IF p_token IS NULL OR p_token = '' THEN
    RETURN jsonb_build_object('authorized', false, 'reason', 'missing_token');
  END IF;

  -- 1. Tenta encontrar token ativo em app_settings
  SELECT (t->>'publisherId') INTO v_pub_id
  FROM app_settings s, jsonb_array_elements(s.value) t
  WHERE s.key = 'availability_tokens'
    AND jsonb_typeof(s.value) = 'array'
    AND t->>'token' = p_token
    AND COALESCE((t->>'active')::boolean, true) = true
  LIMIT 1;

  -- 2. Fallback: tenta encontrar em settings
  IF v_pub_id IS NULL THEN
    SELECT (t->>'publisherId') INTO v_pub_id
    FROM settings s, jsonb_array_elements(s.value) t
    WHERE s.key = 'availability_tokens'
      AND jsonb_typeof(s.value) = 'array'
      AND t->>'token' = p_token
      AND COALESCE((t->>'active')::boolean, true) = true
    LIMIT 1;
  END IF;

  IF v_pub_id IS NULL THEN
    RETURN jsonb_build_object('authorized', false, 'reason', 'invalid_or_revoked_token');
  END IF;

  SELECT data INTO v_pub_data FROM publishers WHERE id = v_pub_id;

  IF v_pub_data IS NULL THEN
    RETURN jsonb_build_object('authorized', false, 'reason', 'publisher_not_found');
  END IF;

  SELECT value INTO v_meeting_days FROM app_settings WHERE key = 's89_meeting_day_by_week' LIMIT 1;
  IF v_meeting_days IS NULL THEN
    SELECT value INTO v_meeting_days FROM settings WHERE key = 's89_meeting_day_by_week' LIMIT 1;
  END IF;

  SELECT value INTO v_meeting_schedule FROM app_settings WHERE key = 'congregation_meeting_schedule' LIMIT 1;

  RETURN jsonb_build_object(
    'authorized', true,
    'publisher_id', v_pub_id,
    'publisher_name', v_pub_data->>'name',
    'availability', COALESCE(v_pub_data->'availability', '{}'::jsonb),
    'meeting_day_by_week', COALESCE(v_meeting_days, '{}'::jsonb),
    'meeting_schedule', COALESCE(v_meeting_schedule, 'null'::jsonb)
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.authorize_availability_portal(text) TO anon, authenticated;

-- ============================================================================
-- 3. calendar_get_my_feed: usar data efetiva da reunião de meio de semana
-- ============================================================================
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
    THEN
        RAISE EXCEPTION 'Acesso negado ao feed de calendário deste publicador.' USING ERRCODE = '42501';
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
        -- 1. Meio de Semana (workbook_parts com data efetiva do rodízio/exceção)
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

REVOKE ALL ON FUNCTION public.calendar_get_my_feed(text, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.calendar_get_my_feed(text, date, date) TO authenticated, service_role;

-- ============================================================================
-- 4. congregation_update_settings: espelhar em app_settings.congregation_meeting_schedule
-- ============================================================================
CREATE OR REPLACE FUNCTION public.congregation_update_settings(
    p_name text,
    p_congregation_number text DEFAULT NULL::text,
    p_timezone text DEFAULT 'America/Sao_Paulo'::text,
    p_midweek_dow smallint DEFAULT 4,
    p_midweek_time text DEFAULT '19:30'::text,
    p_weekend_dow smallint DEFAULT 7,
    p_weekend_time text DEFAULT '18:00'::text,
    p_school_size smallint DEFAULT 1,
    p_future_midweek_dow smallint DEFAULT NULL::smallint,
    p_future_midweek_time text DEFAULT NULL::text,
    p_future_weekend_dow smallint DEFAULT NULL::smallint,
    p_future_weekend_time text DEFAULT NULL::text,
    p_future_effective_date date DEFAULT NULL::date,
    p_congregation_id uuid DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_cong_id uuid := COALESCE(p_congregation_id, '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid);
    v_clean_name text := NULLIF(trim(COALESCE(p_name, '')), '');
    v_prev_sched jsonb;
    v_rotations jsonb := '[]'::jsonb;
    v_mw_time text := to_char(p_midweek_time::time, 'HH24:MI');
    v_wk_time text := to_char(p_weekend_time::time, 'HH24:MI');
    v_fmw_time text;
    v_fwk_time text;
BEGIN
    PERFORM public.assert_capability('congregation.admin');

    IF v_clean_name IS NULL THEN
        RAISE EXCEPTION 'Nome da congregação é obrigatório.' USING ERRCODE = '22023';
    END IF;
    IF p_midweek_dow NOT BETWEEN 1 AND 7 OR p_weekend_dow NOT BETWEEN 1 AND 7 THEN
        RAISE EXCEPTION 'Dia da semana deve estar entre 1 (segunda) e 7 (domingo).' USING ERRCODE = '22023';
    END IF;
    IF p_school_size NOT BETWEEN 1 AND 3 THEN
        RAISE EXCEPTION 'Número de salas deve estar entre 1 e 3.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.congregations
    SET name = v_clean_name,
        congregation_number = NULLIF(trim(COALESCE(p_congregation_number, '')), ''),
        timezone = COALESCE(NULLIF(trim(COALESCE(p_timezone, '')), ''), timezone),
        midweek_dow = p_midweek_dow,
        midweek_time = p_midweek_time::time,
        weekend_dow = p_weekend_dow,
        weekend_time = p_weekend_time::time,
        school_size = p_school_size,
        future_midweek_dow = p_future_midweek_dow,
        future_midweek_time = CASE WHEN NULLIF(trim(COALESCE(p_future_midweek_time, '')), '') IS NOT NULL THEN trim(p_future_midweek_time)::time ELSE NULL END,
        future_weekend_dow = p_future_weekend_dow,
        future_weekend_time = CASE WHEN NULLIF(trim(COALESCE(p_future_weekend_time, '')), '') IS NOT NULL THEN trim(p_future_weekend_time)::time ELSE NULL END,
        future_effective_date = p_future_effective_date,
        updated_at = now()
    WHERE id = v_cong_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Congregação não localizada.' USING ERRCODE = 'P0002';
    END IF;

    -- Espelhar automaticamente na chave canônica consumida por UI 1, Portais, S-89 e Edge Functions
    SELECT value INTO v_prev_sched FROM public.app_settings WHERE key = 'congregation_meeting_schedule' LIMIT 1;

    IF p_future_effective_date IS NOT NULL AND (p_future_midweek_dow IS NOT NULL OR p_future_weekend_dow IS NOT NULL) THEN
        v_fmw_time := CASE WHEN NULLIF(trim(COALESCE(p_future_midweek_time, '')), '') IS NOT NULL THEN to_char(trim(p_future_midweek_time)::time, 'HH24:MI') ELSE v_mw_time END;
        v_fwk_time := CASE WHEN NULLIF(trim(COALESCE(p_future_weekend_time, '')), '') IS NOT NULL THEN to_char(trim(p_future_weekend_time)::time, 'HH24:MI') ELSE v_wk_time END;
        v_rotations := jsonb_build_array(
            jsonb_build_object(
                'effectiveFrom', to_char(p_future_effective_date, 'YYYY-MM-DD'),
                'midweekDow', COALESCE(p_future_midweek_dow, p_midweek_dow),
                'midweekTime', v_fmw_time,
                'weekendDow', COALESCE(p_future_weekend_dow, p_weekend_dow),
                'weekendTime', v_fwk_time,
                'note', 'Rodízio agendado a partir de ' || to_char(p_future_effective_date, 'DD/MM/YYYY')
            )
        );
    END IF;

    INSERT INTO public.app_settings (key, value, updated_at)
    VALUES (
        'congregation_meeting_schedule',
        jsonb_build_object(
            'congregationName', v_clean_name,
            'congregationNumber', COALESCE(NULLIF(trim(COALESCE(p_congregation_number, '')), ''), v_prev_sched->>'congregationNumber'),
            'jworgLangCode', COALESCE(v_prev_sched->>'jworgLangCode', 'T'),
            'current', jsonb_build_object(
                'midweekDow', p_midweek_dow,
                'midweekTime', v_mw_time,
                'weekendDow', p_weekend_dow,
                'weekendTime', v_wk_time
            ),
            'rotations', v_rotations,
            'updatedAt', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        ),
        now()
    )
    ON CONFLICT (key) DO UPDATE
    SET value = EXCLUDED.value,
        updated_at = now();

    RETURN public.congregation_get_settings(v_cong_id);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.congregation_update_settings(
    text, text, text, smallint, text, smallint, text, smallint, smallint, text, smallint, text, date, uuid
) TO authenticated;

-- ============================================================================
-- 5. Alinhar dados ao vivo do rodízio anual 2027 (início em 2027-01-06)
-- ============================================================================
UPDATE public.congregations
SET future_midweek_dow = 3,
    future_midweek_time = '19:30:00'::time,
    future_weekend_dow = 6,
    future_weekend_time = '19:00:00'::time,
    future_effective_date = '2027-01-06'::date,
    updated_at = now()
WHERE id = '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;

UPDATE public.app_settings
SET value = jsonb_set(
        jsonb_set(
            value,
            '{rotations}',
            jsonb_build_array(
                jsonb_build_object(
                    'effectiveFrom', '2027-01-06',
                    'midweekDow', 3,
                    'midweekTime', '19:30',
                    'weekendDow', 6,
                    'weekendTime', '19:00',
                    'note', 'Rodízio anual 2027 (Quarta 19h30 / Sábado 19h — início 06/01/2027)'
                )
            ),
            true
        ),
        '{updatedAt}',
        to_jsonb(to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
        true
    ),
    updated_at = now()
WHERE key = 'congregation_meeting_schedule';
