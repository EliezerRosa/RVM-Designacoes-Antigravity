-- ============================================================================
-- Onda 2 (M6) — Escalas de Apoio Genéricas, Fim de Semana & Oradores,
--               Testemunho Público & Feed Unificado de Calendário (.ics)
-- ============================================================================
-- Padrão: Expand-and-Bridge (100% ADITIVO — zero quebra na UI 1 e motor M-0..M-12).
--
-- Tabelas criadas (multi-congregação desde a raiz):
--   1. public.schedule_types + public.slot_templates + public.schedule_slots
--   2. public.pw_locations + public.pw_shifts + public.pw_shift_assignments + public.pw_availability
--   3. public.other_congregations + public.public_talk_outlines + public.speakers
--      + public.speaker_outlines + public.weekend_programs
--
-- RPCs transacionais SECURITY DEFINER (validação fail-closed via assert_capability):
--   - schedules_assign_support_slot / schedules_list_support_slots / schedules_confirm_support_slot
--   - weekend_upsert_program / weekend_list_programs / weekend_upsert_speaker / weekend_upsert_outline
--   - pw_assign_shift / pw_set_availability
--   - calendar_get_my_feed (unifica meio de semana, apoio, fim de semana, TP e ausências p/ .ics)
--
-- Rollback:
--   Esta migration é estritamente aditiva. Para reverter sem afetar tabelas anteriores,
--   remover apenas as funções schedules_*/weekend_*/pw_*/calendar_get_my_feed e as
--   tabelas M6 listadas acima.
-- ============================================================================

-- ============================================================================
-- 1. ESCALAS DE APOIO GENÉRICAS (A/V, Indicadores, Microfones, Limpeza, RSC, etc.)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.schedule_types (
    code text PRIMARY KEY,
    label text NOT NULL,
    required_capability text NOT NULL REFERENCES public.capability_catalog(key),
    supports_field_group boolean NOT NULL DEFAULT false,
    sort_order integer NOT NULL DEFAULT 100,
    created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.schedule_types (code, label, required_capability, supports_field_group, sort_order) VALUES
    ('av_sound', 'Áudio, Vídeo & Transmissão', 'schedules.av.manage', false, 10),
    ('attendants', 'Indicadores & Microfones', 'schedules.attendants.manage', false, 20),
    ('cleaning', 'Limpeza do Salão', 'schedules.cleaning.manage', true, 30),
    ('field_service_meeting', 'Reunião para Serviço de Campo', 'schedules.field_ministry.manage', true, 40),
    ('maintenance', 'Manutenção', 'schedules.maintenance.manage', true, 50),
    ('memorial', 'Celebração', 'schedules.midweek.manage', false, 60),
    ('custom', 'Escala Personalizada', 'schedules.custom.manage', true, 70)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.slot_templates (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    schedule_type_code text NOT NULL REFERENCES public.schedule_types(code) ON DELETE CASCADE,
    code text NOT NULL,
    label text NOT NULL,
    required_privilege_key text REFERENCES public.privilege_catalog(key),
    default_slots_per_event integer NOT NULL DEFAULT 1 CHECK (default_slots_per_event >= 1),
    sort_order integer NOT NULL DEFAULT 100,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_slot_templates_cong_code UNIQUE (congregation_id, schedule_type_code, code)
);

INSERT INTO public.slot_templates (schedule_type_code, code, label, required_privilege_key, sort_order) VALUES
    ('av_sound', 'audio_console', 'Operador de Áudio', 'support.audio_console', 10),
    ('av_sound', 'video_operator', 'Operador de Vídeo', 'support.video', 20),
    ('av_sound', 'stream_zoom', 'Transmissão / Zoom', 'support.stream', 30),
    ('av_sound', 'stage', 'Palco', 'support.stage', 40),
    ('attendants', 'attendant_auditorium', 'Indicador Auditório', 'support.attendant', 10),
    ('attendants', 'attendant_entrance', 'Indicador Entrada', 'support.attendant', 20),
    ('attendants', 'security_attendant', 'Indicador Segurança', 'support.security_attendant', 30),
    ('attendants', 'mic_1', 'Microfone Volante 1', 'support.microphones', 40),
    ('attendants', 'mic_2', 'Microfone Volante 2', 'support.microphones', 50),
    ('attendants', 'zoom_attendant', 'Indicador de Zoom', 'support.zoom_attendant', 60),
    ('cleaning', 'cleaning_post_meeting', 'Limpeza Pós-Reunião', 'cleaning.general', 10),
    ('cleaning', 'cleaning_deep', 'Limpeza Geral Semanal', 'cleaning.general', 20),
    ('field_service_meeting', 'fsm_conductor', 'Dirigente de Saída de Campo', 'field.conduct_meeting', 10),
    ('maintenance', 'maintenance_team', 'Equipe de Manutenção', NULL, 10),
    ('memorial', 'memorial_emblems', 'Servir Emblemas / Apoio Celebração', 'support.attendant', 10),
    ('custom', 'custom_slot', 'Posto Personalizado', NULL, 10)
ON CONFLICT (congregation_id, schedule_type_code, code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.schedule_slots (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    slot_date date NOT NULL,
    schedule_type_code text NOT NULL REFERENCES public.schedule_types(code),
    template_id uuid NOT NULL REFERENCES public.slot_templates(id) ON DELETE CASCADE,
    assignee_publisher_id text REFERENCES public.publishers(id) ON DELETE SET NULL,
    assigned_field_group_id uuid REFERENCES public.field_groups(id) ON DELETE SET NULL,
    status text NOT NULL DEFAULT 'assigned'
        CHECK (status IN ('draft', 'assigned', 'confirmed', 'refused', 'completed', 'cancelled')),
    notes text,
    confirmed_at timestamptz,
    assigned_by text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_schedule_slots_date_template UNIQUE (congregation_id, slot_date, template_id)
);

CREATE INDEX IF NOT EXISTS idx_schedule_slots_date_type
    ON public.schedule_slots (congregation_id, slot_date, schedule_type_code);

CREATE INDEX IF NOT EXISTS idx_schedule_slots_assignee
    ON public.schedule_slots (assignee_publisher_id, slot_date)
    WHERE assignee_publisher_id IS NOT NULL;

ALTER TABLE public.schedule_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.slot_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedule_slots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS schedule_types_select ON public.schedule_types;
CREATE POLICY schedule_types_select ON public.schedule_types FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS slot_templates_select ON public.slot_templates;
CREATE POLICY slot_templates_select ON public.slot_templates FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS slot_templates_write ON public.slot_templates;
CREATE POLICY slot_templates_write ON public.slot_templates FOR ALL USING (
    public.is_admin() OR public.has_effective_capability('congregation.admin')
);

DROP POLICY IF EXISTS schedule_slots_select ON public.schedule_slots;
CREATE POLICY schedule_slots_select ON public.schedule_slots FOR SELECT USING (
    public.is_admin()
    OR public.has_effective_capability('schedules.view')
    OR public.has_effective_capability('schedules.av.manage')
    OR public.has_effective_capability('schedules.attendants.manage')
    OR public.has_effective_capability('schedules.cleaning.manage')
    OR public.has_effective_capability('schedules.field_ministry.manage')
    OR public.has_effective_capability('schedules.maintenance.manage')
    OR public.has_effective_capability('schedules.custom.manage')
    OR assignee_publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
);

DROP POLICY IF EXISTS schedule_slots_write ON public.schedule_slots;
CREATE POLICY schedule_slots_write ON public.schedule_slots FOR ALL USING (
    public.is_admin()
    OR public.has_effective_capability('schedules.av.manage')
    OR public.has_effective_capability('schedules.attendants.manage')
    OR public.has_effective_capability('schedules.cleaning.manage')
    OR public.has_effective_capability('schedules.field_ministry.manage')
    OR public.has_effective_capability('schedules.maintenance.manage')
    OR public.has_effective_capability('schedules.custom.manage')
);

-- ============================================================================
-- 2. TESTEMUNHO PÚBLICO (pw_locations, pw_shifts, pw_shift_assignments, pw_availability)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.pw_locations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    code text NOT NULL,
    name text NOT NULL,
    address text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_pw_locations_cong_code UNIQUE (congregation_id, code)
);

INSERT INTO public.pw_locations (code, name, address) VALUES
    ('ponto_central', 'Ponto Central (Carrinho)', 'Praça / Ponto Principal')
ON CONFLICT (congregation_id, code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.pw_shifts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    location_id uuid NOT NULL REFERENCES public.pw_locations(id) ON DELETE CASCADE,
    shift_date date NOT NULL,
    start_time text NOT NULL,
    end_time text NOT NULL,
    notes text,
    created_by text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_pw_shifts_slot UNIQUE (congregation_id, location_id, shift_date, start_time)
);

CREATE TABLE IF NOT EXISTS public.pw_shift_assignments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    shift_id uuid NOT NULL REFERENCES public.pw_shifts(id) ON DELETE CASCADE,
    publisher_id text NOT NULL REFERENCES public.publishers(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned', 'confirmed', 'refused', 'cancelled')),
    confirmed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_pw_shift_assignment UNIQUE (shift_id, publisher_id)
);

CREATE TABLE IF NOT EXISTS public.pw_availability (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    publisher_id text NOT NULL REFERENCES public.publishers(id) ON DELETE CASCADE,
    weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
    period text NOT NULL CHECK (period IN ('morning', 'afternoon', 'evening', 'full_day')),
    is_available boolean NOT NULL DEFAULT true,
    notes text,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_pw_availability UNIQUE (congregation_id, publisher_id, weekday, period)
);

ALTER TABLE public.pw_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pw_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pw_shift_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pw_availability ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pw_locations_select ON public.pw_locations;
CREATE POLICY pw_locations_select ON public.pw_locations FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS pw_shifts_select ON public.pw_shifts;
CREATE POLICY pw_shifts_select ON public.pw_shifts FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS pw_shift_assignments_select ON public.pw_shift_assignments;
CREATE POLICY pw_shift_assignments_select ON public.pw_shift_assignments FOR SELECT USING (
    public.is_admin()
    OR public.has_effective_capability('schedules.public_witnessing.manage')
    OR public.has_effective_capability('schedules.view')
    OR publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
);

DROP POLICY IF EXISTS pw_availability_select ON public.pw_availability;
CREATE POLICY pw_availability_select ON public.pw_availability FOR SELECT USING (
    public.is_admin()
    OR public.has_effective_capability('schedules.public_witnessing.manage')
    OR publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
);

-- ============================================================================
-- 3. REUNIÃO DE FIM DE SEMANA, ORADORES & ESBOÇOS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.other_congregations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    name text NOT NULL,
    city text,
    meeting_day text,
    meeting_time text,
    coordinator_name text,
    coordinator_phone text,
    direct_exchange boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_other_congregations_name UNIQUE (congregation_id, name)
);

CREATE TABLE IF NOT EXISTS public.public_talk_outlines (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    outline_number integer NOT NULL CHECK (outline_number > 0),
    title text NOT NULL,
    last_date_given date,
    times_given integer NOT NULL DEFAULT 0 CHECK (times_given >= 0),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_public_talk_outlines_num UNIQUE (congregation_id, outline_number)
);

CREATE TABLE IF NOT EXISTS public.speakers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    publisher_id text REFERENCES public.publishers(id) ON DELETE SET NULL,
    other_congregation_id uuid REFERENCES public.other_congregations(id) ON DELETE SET NULL,
    speaker_name text NOT NULL,
    phone text,
    is_local boolean NOT NULL DEFAULT true,
    can_travel boolean NOT NULL DEFAULT true,
    notes text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_speakers_cong_name ON public.speakers (congregation_id, speaker_name);

CREATE TABLE IF NOT EXISTS public.speaker_outlines (
    speaker_id uuid NOT NULL REFERENCES public.speakers(id) ON DELETE CASCADE,
    outline_id uuid NOT NULL REFERENCES public.public_talk_outlines(id) ON DELETE CASCADE,
    PRIMARY KEY (speaker_id, outline_id)
);

CREATE TABLE IF NOT EXISTS public.weekend_programs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    meeting_date date NOT NULL,
    chairman_publisher_id text REFERENCES public.publishers(id) ON DELETE SET NULL,
    watchtower_reader_publisher_id text REFERENCES public.publishers(id) ON DELETE SET NULL,
    speaker_id uuid REFERENCES public.speakers(id) ON DELETE SET NULL,
    outline_id uuid REFERENCES public.public_talk_outlines(id) ON DELETE SET NULL,
    talk_title_override text,
    hospitality_group_id uuid REFERENCES public.field_groups(id) ON DELETE SET NULL,
    hospitality_host_publisher_id text REFERENCES public.publishers(id) ON DELETE SET NULL,
    is_circuit_overseer_visit boolean NOT NULL DEFAULT false,
    is_assembly_or_convention boolean NOT NULL DEFAULT false,
    outgoing_speaker_notes text,
    status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('draft', 'scheduled', 'confirmed', 'completed', 'cancelled')),
    notes text,
    updated_by text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_weekend_programs_date UNIQUE (congregation_id, meeting_date)
);

CREATE INDEX IF NOT EXISTS idx_weekend_programs_date ON public.weekend_programs (congregation_id, meeting_date DESC);

ALTER TABLE public.other_congregations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_talk_outlines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.speakers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.speaker_outlines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weekend_programs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS other_congregations_select ON public.other_congregations;
CREATE POLICY other_congregations_select ON public.other_congregations FOR SELECT USING (
    public.is_admin()
    OR public.has_effective_capability('schedules.weekend.manage')
    OR public.has_effective_capability('schedules.weekend.view_speakers')
);

DROP POLICY IF EXISTS public_talk_outlines_select ON public.public_talk_outlines;
CREATE POLICY public_talk_outlines_select ON public.public_talk_outlines FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS speakers_select ON public.speakers;
CREATE POLICY speakers_select ON public.speakers FOR SELECT USING (
    public.is_admin()
    OR public.has_effective_capability('schedules.weekend.manage')
    OR public.has_effective_capability('schedules.weekend.view_speakers')
    OR public.has_effective_capability('schedules.view')
);

DROP POLICY IF EXISTS speaker_outlines_select ON public.speaker_outlines;
CREATE POLICY speaker_outlines_select ON public.speaker_outlines FOR SELECT USING (
    public.is_admin()
    OR public.has_effective_capability('schedules.weekend.manage')
    OR public.has_effective_capability('schedules.weekend.view_speakers')
);

DROP POLICY IF EXISTS weekend_programs_select ON public.weekend_programs;
CREATE POLICY weekend_programs_select ON public.weekend_programs FOR SELECT USING (
    public.is_admin()
    OR public.has_effective_capability('schedules.view')
    OR public.has_effective_capability('schedules.weekend.manage')
    OR chairman_publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    OR watchtower_reader_publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    OR hospitality_host_publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
);

-- ============================================================================
-- 4. RPCs TRANSACIONAIS SOBERANAS DAV (SECURITY DEFINER + assert_capability)
-- ============================================================================

-- 4.1 Designar Posto de Apoio (A/V, Indicadores, Microfones, Limpeza, RSC, etc.)
CREATE OR REPLACE FUNCTION public.schedules_assign_support_slot(
    p_slot_date date,
    p_schedule_type_code text,
    p_template_code text,
    p_publisher_id text DEFAULT NULL,
    p_field_group_id uuid DEFAULT NULL,
    p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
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
        PERFORM public.assert_capability(v_req_cap, 'support.assignSlot', v_cong_id::text);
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

-- 4.2 Listar Escalas de Apoio por Período / Tipo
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
        OR public.has_effective_capability('schedules.field_ministry.manage');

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

-- 4.3 Confirmar ou Recusar Posto de Apoio (próprio designado ou gestor)
CREATE OR REPLACE FUNCTION public.schedules_confirm_support_slot(
    p_slot_id uuid,
    p_accept boolean,
    p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_assignee text;
    v_req_cap text;
    v_actor_pub text;
    v_new_status text := CASE WHEN p_accept THEN 'confirmed' ELSE 'refused' END;
BEGIN
    SELECT ss.assignee_publisher_id, st.required_capability
    INTO v_assignee, v_req_cap
    FROM public.schedule_slots ss
    JOIN public.schedule_types st ON st.code = ss.schedule_type_code
    WHERE ss.id = p_slot_id;

    IF v_req_cap IS NULL THEN
        RAISE EXCEPTION 'Posto % não encontrado.', p_slot_id USING ERRCODE = 'P0002';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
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

-- 4.4 Reunião de Fim de Semana: Upsert Programação
CREATE OR REPLACE FUNCTION public.weekend_upsert_program(
    p_meeting_date date,
    p_chairman_publisher_id text DEFAULT NULL,
    p_watchtower_reader_publisher_id text DEFAULT NULL,
    p_speaker_id uuid DEFAULT NULL,
    p_outline_number integer DEFAULT NULL,
    p_talk_title_override text DEFAULT NULL,
    p_hospitality_group_id uuid DEFAULT NULL,
    p_is_circuit_overseer_visit boolean DEFAULT false,
    p_notes text DEFAULT NULL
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

-- 4.5 Reunião de Fim de Semana: Listar Programações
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
            fg.name AS hospitality_group_name,
            wp.is_circuit_overseer_visit,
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

-- 4.6 Oradores: Upsert (local ou visitante + vínculos de esboços)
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
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        PERFORM public.assert_capability('schedules.weekend.manage', 'weekend.upsertSpeaker', v_cong_id::text);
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

-- 4.7 Esboços de Discursos Públicos: Upsert
CREATE OR REPLACE FUNCTION public.weekend_upsert_outline(
    p_outline_number integer,
    p_title text,
    p_last_date_given date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_id uuid;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        PERFORM public.assert_capability('schedules.weekend.manage', 'weekend.upsertOutline', v_cong_id::text);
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

-- 4.8 Testemunho Público: Escalar Turno
CREATE OR REPLACE FUNCTION public.pw_assign_shift(
    p_shift_date date,
    p_start_time text,
    p_end_time text,
    p_location_code text DEFAULT 'ponto_central',
    p_publisher_ids text[] DEFAULT ARRAY[]::text[],
    p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_loc_id uuid;
    v_shift_id uuid;
    v_actor_pub text;
    v_pid text;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        PERFORM public.assert_capability('schedules.public_witnessing.manage', 'pw.assignShift', v_cong_id::text);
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

-- 4.9 Testemunho Público: Disponibilidade Pessoal
CREATE OR REPLACE FUNCTION public.pw_set_availability(
    p_publisher_id text,
    p_weekday smallint,
    p_period text,
    p_is_available boolean DEFAULT true,
    p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_id uuid;
BEGIN
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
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

-- 4.10 Feed Unificado de Calendário (.ics + Widget de Agenda UI 3)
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

        -- 3. Fim de Semana (Presidente, Leitor Sentinela, Orador Local, Hospitalidade)
        SELECT
            'weekend-' || wk.id::text AS uid,
            'weekend' AS category,
            wk.meeting_date AS event_date,
            wk.meeting_date AS end_date,
            CASE
                WHEN wk.chairman_publisher_id = p_publisher_id THEN 'Presidente — Reunião Fim de Semana'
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

-- Grants explícitos
REVOKE ALL ON FUNCTION public.schedules_assign_support_slot(date, text, text, text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.schedules_assign_support_slot(date, text, text, text, uuid, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.schedules_list_support_slots(date, date, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.schedules_list_support_slots(date, date, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.schedules_confirm_support_slot(uuid, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.schedules_confirm_support_slot(uuid, boolean, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.weekend_upsert_program(date, text, text, uuid, integer, text, uuid, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.weekend_upsert_program(date, text, text, uuid, integer, text, uuid, boolean, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.weekend_list_programs(date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.weekend_list_programs(date, date) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.weekend_upsert_speaker(text, boolean, text, text, text, boolean, integer[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.weekend_upsert_speaker(text, boolean, text, text, text, boolean, integer[]) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.weekend_upsert_outline(integer, text, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.weekend_upsert_outline(integer, text, date) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.pw_assign_shift(date, text, text, text, text[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pw_assign_shift(date, text, text, text, text[], text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.pw_set_availability(text, smallint, text, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pw_set_availability(text, smallint, text, boolean, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.calendar_get_my_feed(text, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.calendar_get_my_feed(text, date, date) TO authenticated, service_role;
