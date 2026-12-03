-- ============================================================================
-- Fase 2 — Fim de Semana, Eventos Congregacionais, Oradores/Discursos Fora,
--          Escalas de Apoio Dinâmicas (RSC/Personalizadas) & TP Completo
-- ============================================================================
-- Padrão: Expand-and-Bridge (100% ADITIVO — zero DROP, zero alteração no motor
--         M-0..M-12 da UI 1 e zero acoplamento a `special_events` da apostila).
--
-- Objetos adicionados:
--   1. public.congregation_events (Visita SC, Assembleia, Congresso, Celebração, Custom)
--   2. public.away_public_talks (Discursos públicos fora / congregações vizinhas)
--   3. public.slot_templates.location (local opcional para RSC e escalas personalizadas)
--   4. 15 novas RPCs SECURITY DEFINER fail-closed + enriquecimento de 3 RPCs M6
-- ============================================================================

-- 1. EVENTOS CONGREGACIONAIS (isolado de `special_events` da UI 1 — invariante V-3)
CREATE TABLE IF NOT EXISTS public.congregation_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    event_type text NOT NULL DEFAULT 'custom'
        CHECK (event_type IN (
            'co_visit',
            'circuit_assembly',
            'regional_convention',
            'memorial',
            'special_talk',
            'no_meeting',
            'custom'
        )),
    title text NOT NULL,
    start_date date NOT NULL,
    end_date date NOT NULL,
    custom_new_weekday smallint CHECK (custom_new_weekday IS NULL OR custom_new_weekday BETWEEN 0 AND 6),
    show_on_meeting_schedule boolean NOT NULL DEFAULT true,
    cancels_midweek boolean NOT NULL DEFAULT false,
    cancels_weekend boolean NOT NULL DEFAULT false,
    notes text,
    created_by text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_congregation_events_dates CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_congregation_events_dates
    ON public.congregation_events (congregation_id, start_date, end_date);

ALTER TABLE public.congregation_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS congregation_events_select ON public.congregation_events;
CREATE POLICY congregation_events_select ON public.congregation_events
    FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS congregation_events_write ON public.congregation_events;
CREATE POLICY congregation_events_write ON public.congregation_events
    FOR ALL USING (
        public.is_admin()
        OR public.has_effective_capability('congregation.admin')
        OR public.has_effective_capability('schedules.weekend.manage')
        OR public.has_effective_capability('schedules.midweek.manage')
    );

-- 2. DISCURSOS PÚBLICOS FORA (oradores locais viajando para congregações vizinhas)
CREATE TABLE IF NOT EXISTS public.away_public_talks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    talk_date date NOT NULL,
    speaker_id uuid NOT NULL REFERENCES public.speakers(id) ON DELETE CASCADE,
    destination_congregation_id uuid REFERENCES public.other_congregations(id) ON DELETE SET NULL,
    destination_congregation_name text,
    outline_id uuid REFERENCES public.public_talk_outlines(id) ON DELETE SET NULL,
    talk_title_override text,
    status text NOT NULL DEFAULT 'scheduled'
        CHECK (status IN ('scheduled', 'confirmed', 'completed', 'cancelled')),
    notes text,
    updated_by text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_away_public_talks_date
    ON public.away_public_talks (congregation_id, talk_date DESC);

ALTER TABLE public.away_public_talks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS away_public_talks_select ON public.away_public_talks;
CREATE POLICY away_public_talks_select ON public.away_public_talks
    FOR SELECT USING (
        public.is_admin()
        OR public.has_effective_capability('schedules.view')
        OR public.has_effective_capability('schedules.weekend.manage')
        OR public.has_effective_capability('schedules.weekend.view_speakers')
    );

DROP POLICY IF EXISTS away_public_talks_write ON public.away_public_talks;
CREATE POLICY away_public_talks_write ON public.away_public_talks
    FOR ALL USING (
        public.is_admin()
        OR public.has_effective_capability('schedules.weekend.manage')
    );

-- 3. EXTENSÃO ADITIVA EM `slot_templates` (local padrão para RSC & Escalas Personalizadas)
ALTER TABLE public.slot_templates
    ADD COLUMN IF NOT EXISTS location text;

UPDATE public.slot_templates
SET location = coalesce(location, 'Salão do Reino')
WHERE schedule_type_code = 'field_service_meeting' AND location IS NULL;

-- ============================================================================
-- 4. ENRIQUECIMENTO RETROCOMPATÍVEL DAS RPCs M6 EXISTENTES
-- ============================================================================

-- 4.1 `weekend_list_programs` passa a expor `hospitality_group_id` e `is_assembly_or_convention`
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

-- 4.2 `weekend_upsert_speaker` evita duplicidade atualizando orador existente
CREATE OR REPLACE FUNCTION public.weekend_upsert_speaker(
    p_speaker_name text,
    p_is_local boolean DEFAULT true,
    p_publisher_id text DEFAULT NULL,
    p_other_congregation_name text DEFAULT NULL,
    p_phone text DEFAULT NULL,
    p_can_travel boolean DEFAULT true,
    p_outline_numbers integer[] DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_other_cong_id uuid;
    v_speaker_id uuid;
    v_num integer;
    v_ol_id uuid;
    v_clean_name text := trim(coalesce(p_speaker_name, ''));
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        PERFORM public.assert_capability('schedules.weekend.manage', 'weekend.upsertSpeaker', v_cong_id::text);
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

    -- Localiza existente por publisher_id (se local) ou por (nome, is_local)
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

-- 4.3 `schedules_list_support_slots` expõe `template_location` e inclui capabilities maintenance/custom
CREATE OR REPLACE FUNCTION public.schedules_list_support_slots(
    p_start_date date,
    p_end_date date,
    p_schedule_type_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_can_view_all boolean := false;
    v_rows jsonb;
BEGIN
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    v_can_view_all :=
        current_user IN ('postgres', 'service_role', 'supabase_admin')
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

-- ============================================================================
-- 5. NOVAS RPCs TRANSACIONAIS DAV DA FASE 2
-- ============================================================================

-- 5.1 Listar Oradores Públicos (locais e/ou visitantes + esboços vinculados)
CREATE OR REPLACE FUNCTION public.weekend_list_speakers(
    p_include_visiting boolean DEFAULT true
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

-- 5.2 Listar Esboços de Discursos Públicos
CREATE OR REPLACE FUNCTION public.weekend_list_outlines()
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

-- 5.3 Listar Congregações Vizinhas
CREATE OR REPLACE FUNCTION public.weekend_list_other_congregations()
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

-- 5.4 Upsert Congregação Vizinha
CREATE OR REPLACE FUNCTION public.weekend_upsert_other_congregation(
    p_name text,
    p_city text DEFAULT NULL,
    p_meeting_day text DEFAULT NULL,
    p_meeting_time text DEFAULT NULL,
    p_coordinator_name text DEFAULT NULL,
    p_coordinator_phone text DEFAULT NULL,
    p_direct_exchange boolean DEFAULT false,
    p_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_clean_name text := trim(coalesce(p_name, ''));
    v_id uuid;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        PERFORM public.assert_capability('schedules.weekend.manage', 'weekend.upsertOtherCongregation', v_cong_id::text);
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

-- 5.5 Listar Discursos Públicos Fora
CREATE OR REPLACE FUNCTION public.weekend_list_away_talks(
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

-- 5.6 Upsert Discurso Público Fora
CREATE OR REPLACE FUNCTION public.weekend_upsert_away_talk(
    p_talk_date date,
    p_speaker_id uuid,
    p_destination_congregation_id uuid DEFAULT NULL,
    p_destination_congregation_name text DEFAULT NULL,
    p_outline_number integer DEFAULT NULL,
    p_talk_title_override text DEFAULT NULL,
    p_status text DEFAULT 'scheduled',
    p_notes text DEFAULT NULL,
    p_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_outline_id uuid;
    v_actor_pub text;
    v_id uuid;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        PERFORM public.assert_capability('schedules.weekend.manage', 'weekend.upsertAwayTalk', v_cong_id::text);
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

-- 5.7 Eventos Congregacionais: Listar
CREATE OR REPLACE FUNCTION public.events_list_congregation_events(
    p_start_date date DEFAULT NULL,
    p_end_date date DEFAULT NULL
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

-- 5.8 Eventos Congregacionais: Upsert
CREATE OR REPLACE FUNCTION public.events_upsert_congregation_event(
    p_event_type text,
    p_title text,
    p_start_date date,
    p_end_date date,
    p_custom_new_weekday smallint DEFAULT NULL,
    p_show_on_meeting_schedule boolean DEFAULT true,
    p_cancels_midweek boolean DEFAULT false,
    p_cancels_weekend boolean DEFAULT false,
    p_notes text DEFAULT NULL,
    p_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_clean_title text := trim(coalesce(p_title, ''));
    v_actor_pub text;
    v_id uuid;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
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
            custom_new_weekday = p_custom_new_weekday,
            show_on_meeting_schedule = coalesce(p_show_on_meeting_schedule, true),
            cancels_midweek = coalesce(p_cancels_midweek, false),
            cancels_weekend = coalesce(p_cancels_weekend, false),
            notes = nullif(trim(coalesce(p_notes, '')), ''),
            updated_at = now()
        WHERE id = p_id AND congregation_id = v_cong_id
        RETURNING id INTO v_id;
    END IF;

    IF v_id IS NULL THEN
        INSERT INTO public.congregation_events (
            congregation_id, event_type, title, start_date, end_date,
            custom_new_weekday, show_on_meeting_schedule, cancels_midweek,
            cancels_weekend, notes, created_by
        ) VALUES (
            v_cong_id, p_event_type, v_clean_title, p_start_date, p_end_date,
            p_custom_new_weekday, coalesce(p_show_on_meeting_schedule, true),
            coalesce(p_cancels_midweek, false), coalesce(p_cancels_weekend, false),
            nullif(trim(coalesce(p_notes, '')), ''), coalesce(v_actor_pub, auth.uid()::text, 'system')
        )
        RETURNING id INTO v_id;
    END IF;

    RETURN jsonb_build_object(
        'id', v_id,
        'event_type', p_event_type,
        'title', v_clean_title,
        'start_date', p_start_date,
        'end_date', p_end_date,
        'custom_new_weekday', p_custom_new_weekday,
        'show_on_meeting_schedule', coalesce(p_show_on_meeting_schedule, true),
        'cancels_midweek', coalesce(p_cancels_midweek, false),
        'cancels_weekend', coalesce(p_cancels_weekend, false),
        'notes', nullif(trim(coalesce(p_notes, '')), '')
    );
END;
$function$;

-- 5.9 Eventos Congregacionais: Excluir
CREATE OR REPLACE FUNCTION public.events_delete_congregation_event(
    p_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_deleted integer := 0;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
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

-- 5.10 Listar Modelos de Postos de Apoio (dinâmico — elimina divergência entre UI e BD)
CREATE OR REPLACE FUNCTION public.schedules_list_slot_templates(
    p_schedule_type_code text DEFAULT NULL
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

-- 5.11 Upsert Modelo de Posto de Apoio (para RSC com locais e Escalas Personalizadas)
CREATE OR REPLACE FUNCTION public.schedules_upsert_slot_template(
    p_schedule_type_code text,
    p_code text,
    p_label text,
    p_required_privilege_key text DEFAULT NULL,
    p_location text DEFAULT NULL,
    p_sort_order integer DEFAULT 100,
    p_is_active boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_req_cap text;
    v_clean_code text := lower(regexp_replace(trim(coalesce(p_code, '')), '[^a-zA-Z0-9_]+', '_', 'g'));
    v_clean_label text := trim(coalesce(p_label, ''));
    v_id uuid;
BEGIN
    SELECT required_capability INTO v_req_cap
    FROM public.schedule_types
    WHERE code = p_schedule_type_code;

    IF v_req_cap IS NULL THEN
        RAISE EXCEPTION 'Tipo de escala inválido: %', p_schedule_type_code USING ERRCODE = '22023';
    END IF;

    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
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

-- 5.12 Testemunho Público: Listar Pontos/Locais
CREATE OR REPLACE FUNCTION public.pw_list_locations()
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

-- 5.13 Testemunho Público: Upsert Ponto/Local
CREATE OR REPLACE FUNCTION public.pw_upsert_location(
    p_code text,
    p_name text,
    p_address text DEFAULT NULL,
    p_is_active boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_clean_code text := lower(regexp_replace(trim(coalesce(p_code, '')), '[^a-zA-Z0-9_]+', '_', 'g'));
    v_clean_name text := trim(coalesce(p_name, ''));
    v_id uuid;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        PERFORM public.assert_capability('schedules.public_witnessing.manage', 'pw.upsertLocation', v_cong_id::text);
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

-- 5.14 Testemunho Público: Listar Turnos Agendados
CREATE OR REPLACE FUNCTION public.pw_list_shifts(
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

-- 5.15 Testemunho Público: Listar Grade de Disponibilidade Semanal
CREATE OR REPLACE FUNCTION public.pw_list_availability(
    p_publisher_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_can_manage boolean := false;
    v_effective_pub text;
    v_rows jsonb;
BEGIN
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    v_can_manage :=
        current_user IN ('postgres', 'service_role', 'supabase_admin')
        OR public.is_admin()
        OR public.has_effective_capability('schedules.public_witnessing.manage');

    IF NOT v_can_manage THEN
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

-- ============================================================================
-- 6. GRANTS EXPLÍCITOS
-- ============================================================================
REVOKE ALL ON FUNCTION public.weekend_list_speakers(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.weekend_list_speakers(boolean) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.weekend_list_outlines() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.weekend_list_outlines() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.weekend_list_other_congregations() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.weekend_list_other_congregations() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.weekend_upsert_other_congregation(text, text, text, text, text, text, boolean, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.weekend_upsert_other_congregation(text, text, text, text, text, text, boolean, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.weekend_list_away_talks(date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.weekend_list_away_talks(date, date) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.weekend_upsert_away_talk(date, uuid, uuid, text, integer, text, text, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.weekend_upsert_away_talk(date, uuid, uuid, text, integer, text, text, text, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.events_list_congregation_events(date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.events_list_congregation_events(date, date) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.events_upsert_congregation_event(text, text, date, date, smallint, boolean, boolean, boolean, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.events_upsert_congregation_event(text, text, date, date, smallint, boolean, boolean, boolean, text, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.events_delete_congregation_event(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.events_delete_congregation_event(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.schedules_list_slot_templates(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.schedules_list_slot_templates(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.schedules_upsert_slot_template(text, text, text, text, text, integer, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.schedules_upsert_slot_template(text, text, text, text, text, integer, boolean) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.pw_list_locations() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pw_list_locations() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.pw_upsert_location(text, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pw_upsert_location(text, text, text, boolean) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.pw_list_shifts(date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pw_list_shifts(date, date) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.pw_list_availability(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pw_list_availability(text) TO authenticated, service_role;
