-- ============================================================================
-- Correção Forward — Escopo de `assert_capability()` nas RPCs das Ondas 1B e 2
-- ============================================================================
-- Causa-raiz: 8 RPCs SECURITY DEFINER chamavam
--   assert_capability(<capability>, '<actionId>', v_cong_id::text)
-- passando o identificador da micro-função no parâmetro `p_scope` e o UUID da
-- congregação em `p_target_publisher_id`. A guarda canônica aceita apenas os escopos
-- ('self_only' | 'group_only' | 'congregation' | 'technical_admin') e por isso rejeitava
-- (fail-closed) toda chamada feita por usuários autenticados.
--
-- Correção: recria as funções afetadas com a assinatura correta
--   assert_capability(<capability>, 'congregation', NULL)
-- preservando 100% da lógica de negócio, das assinaturas e dos GRANTs existentes.
--
-- Rollback:
--   Não recomendado (reintroduz a rejeição indevida). Para reverter, reaplicar os
--   blocos de função das migrations 20261130020000 e 20261130030000.
-- ============================================================================

-- pw_assign_shift: 1 chamada(s) corrigida(s)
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
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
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

-- schedules_assign_support_slot: 1 chamada(s) corrigida(s)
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
    SELECT required_capability INTO v_req_cap
    FROM public.schedule_types
    WHERE code = p_schedule_type_code;

    IF v_req_cap IS NULL THEN
        RAISE EXCEPTION 'Tipo de escala desconhecido: %', p_schedule_type_code USING ERRCODE = '22023';
    END IF;

    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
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

-- secretariat_close_month: 1 chamada(s) corrigida(s)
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
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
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

-- secretariat_record_attendance: 1 chamada(s) corrigida(s)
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
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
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

-- secretariat_set_notification_recipient: 1 chamada(s) corrigida(s)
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
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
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

-- weekend_upsert_outline: 1 chamada(s) corrigida(s)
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
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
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

-- weekend_upsert_program: 1 chamada(s) corrigida(s)
CREATE OR REPLACE FUNCTION public.weekend_upsert_program(p_meeting_date date, p_chairman_publisher_id text DEFAULT NULL::text, p_watchtower_reader_publisher_id text DEFAULT NULL::text, p_speaker_id uuid DEFAULT NULL::uuid, p_outline_number integer DEFAULT NULL::integer, p_talk_title_override text DEFAULT NULL::text, p_hospitality_group_id uuid DEFAULT NULL::uuid, p_is_circuit_overseer_visit boolean DEFAULT false, p_notes text DEFAULT NULL::text)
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
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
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
        congregation_id, meeting_date, chairman_publisher_id, watchtower_reader_publisher_id,
        speaker_id, outline_id, talk_title_override, hospitality_group_id,
        is_circuit_overseer_visit, notes, updated_by
    ) VALUES (
        v_cong_id, p_meeting_date, p_chairman_publisher_id, p_watchtower_reader_publisher_id,
        p_speaker_id, v_outline_id, p_talk_title_override, p_hospitality_group_id,
        coalesce(p_is_circuit_overseer_visit, false), p_notes, coalesce(v_actor_pub, auth.uid()::text, 'system')
    )
    ON CONFLICT (congregation_id, meeting_date)
    DO UPDATE SET
        chairman_publisher_id = coalesce(EXCLUDED.chairman_publisher_id, public.weekend_programs.chairman_publisher_id),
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

-- weekend_upsert_speaker: 1 chamada(s) corrigida(s)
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
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        PERFORM public.assert_capability('schedules.weekend.manage', 'congregation', NULL);
    END IF;

    IF NOT coalesce(p_is_local, true) AND nullif(trim(p_other_congregation_name), '') IS NOT NULL THEN
        INSERT INTO public.other_congregations (congregation_id, name)
        VALUES (v_cong_id, trim(p_other_congregation_name))
        ON CONFLICT (congregation_id, name) DO UPDATE SET updated_at = now()
        RETURNING id INTO v_other_cong_id;
    END IF;

    INSERT INTO public.speakers (
        congregation_id, publisher_id, other_congregation_id, speaker_name, phone, is_local, can_travel
    ) VALUES (
        v_cong_id, p_publisher_id, v_other_cong_id, trim(p_speaker_name), p_phone,
        coalesce(p_is_local, true), coalesce(p_can_travel, true)
    )
    RETURNING id INTO v_speaker_id;

    IF p_outline_numbers IS NOT NULL THEN
        FOREACH v_num IN ARRAY p_outline_numbers LOOP
            INSERT INTO public.public_talk_outlines (congregation_id, outline_number, title)
            VALUES (v_cong_id, v_num, 'Esboço #' || v_num::text)
            ON CONFLICT (congregation_id, outline_number) DO UPDATE SET updated_at = now()
            RETURNING id INTO v_ol_id;

            INSERT INTO public.speaker_outlines (speaker_id, outline_id)
            VALUES (v_speaker_id, v_ol_id)
            ON CONFLICT DO NOTHING;
        END LOOP;
    END IF;

    RETURN jsonb_build_object(
        'id', v_speaker_id,
        'speaker_name', trim(p_speaker_name),
        'is_local', coalesce(p_is_local, true)
    );
END;
$function$;

