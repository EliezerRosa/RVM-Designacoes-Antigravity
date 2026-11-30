-- ============================================================================
-- Onda 1 (Bloco 1B) — Secretaria Completa (M4 + Bloco 1) & RPCs Soberanas DAV
-- ============================================================================
-- Padrão: Expand-and-Bridge (100% ADITIVO — zero quebra em UI 1, motor M-0..M-12
-- e tabelas legadas rm.*). Todas as tabelas nascem multi-congregação.
--
-- Conteúdo:
--   1. public.publisher_absences (+ espelho retrocompatível em publishers.data)
--   2. public.emergency_contacts
--   3. public.family_delegations
--   4. public.notification_areas + public.notification_recipients
--   5. public.tags + public.publisher_tags
--   6. public.attendance_groups + public.attendance_records + v_attendance_s88_monthly
--   7. Ponte aditiva rm.monthly_reports.public_publisher_id + v_secretariat_monthly_reports
--   8. public.month_closures (backfill de rm.month_control) + public.form_instances
--   9. RPCs transacionais SECURITY DEFINER com validação fail-closed assert_capability()
--
-- Rollback:
--   Esta migration é estritamente aditiva. Para reverter sem perda de tabelas
--   anteriores, remover apenas as novas funções secretariat_*, views v_* e
--   tabelas criadas abaixo, e a coluna aditiva rm.monthly_reports.public_publisher_id.
-- ============================================================================

-- ============================================================================
-- 1. AUSÊNCIAS POR INTERVALO (public.publisher_absences)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.publisher_absences (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    publisher_id text NOT NULL REFERENCES public.publishers(id) ON DELETE CASCADE,
    start_date date NOT NULL,
    end_date date NOT NULL,
    pw_only boolean NOT NULL DEFAULT false,
    reason text,
    source text NOT NULL DEFAULT 'rvm_dav',
    is_active boolean NOT NULL DEFAULT true,
    created_by text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_publisher_absences_dates CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_publisher_absences_pub_dates
    ON public.publisher_absences (publisher_id, start_date, end_date)
    WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_publisher_absences_cong_dates
    ON public.publisher_absences (congregation_id, start_date, end_date)
    WHERE is_active = true;

ALTER TABLE public.publisher_absences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS publisher_absences_select ON public.publisher_absences;
CREATE POLICY publisher_absences_select ON public.publisher_absences
    FOR SELECT USING (
        public.is_admin()
        OR public.has_effective_capability('schedules.view')
        OR public.has_effective_capability('congregation.view_all')
        OR publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    );

DROP POLICY IF EXISTS publisher_absences_write ON public.publisher_absences;
CREATE POLICY publisher_absences_write ON public.publisher_absences
    FOR ALL USING (
        public.is_admin()
        OR public.has_effective_capability('schedules.midweek.manage')
        OR public.has_effective_capability('congregation.admin')
        OR publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    );

-- Backfill idempotente de exceptionDates legados (YYYY-MM-DD -> semana [d, d + 6])
INSERT INTO public.publisher_absences (
    congregation_id,
    publisher_id,
    start_date,
    end_date,
    pw_only,
    reason,
    source,
    is_active
)
SELECT
    coalesce(p.congregation_id, '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid),
    p.id,
    d_val::date,
    (d_val::date + 6),
    false,
    'Importado de indisponibilidade semanal existente',
    'backfill_legacy',
    true
FROM public.publishers p,
     LATERAL jsonb_array_elements_text(
         CASE
             WHEN jsonb_typeof(p.data -> 'availability' -> 'exceptionDates') = 'array'
             THEN p.data -> 'availability' -> 'exceptionDates'
             ELSE '[]'::jsonb
         END
     ) AS d_val
WHERE d_val ~ '^\d{4}-\d{2}-\d{2}$'
  AND NOT EXISTS (
      SELECT 1
      FROM public.publisher_absences pa
      WHERE pa.publisher_id = p.id
        AND pa.start_date = d_val::date
        AND pa.is_active = true
  );

-- Helper: espelha ausências ativas (não pw_only) de volta em publishers.data.availability.exceptionDates
-- garantindo compatibilidade 100% transparente com o motor M-0..M-12.
CREATE OR REPLACE FUNCTION public.sync_publisher_absences_to_legacy_jsonb(p_publisher_id text)
RETURNS text[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_mondays text[];
    v_current_data jsonb;
BEGIN
    SELECT data INTO v_current_data
    FROM public.publishers
    WHERE id = p_publisher_id;

    IF v_current_data IS NULL THEN
        RETURN ARRAY[]::text[];
    END IF;

    -- Gera todas as segundas-feiras cobertas pelas ausências ativas não-pw_only
    SELECT coalesce(array_agg(DISTINCT to_char(week_monday, 'YYYY-MM-DD') ORDER BY to_char(week_monday, 'YYYY-MM-DD')), ARRAY[]::text[])
    INTO v_mondays
    FROM (
        SELECT date_trunc('week', gs::timestamp)::date AS week_monday
        FROM public.publisher_absences pa,
             LATERAL generate_series(pa.start_date::timestamp, pa.end_date::timestamp, interval '1 day') AS gs
        WHERE pa.publisher_id = p_publisher_id
          AND pa.is_active = true
          AND pa.pw_only = false
    ) sub;

    UPDATE public.publishers
    SET data = jsonb_set(
        CASE
            WHEN jsonb_typeof(data -> 'availability') = 'object' THEN data
            ELSE jsonb_set(data, '{availability}', '{"mode":"always","exceptionDates":[]}'::jsonb, true)
        END,
        '{availability,exceptionDates}',
        to_jsonb(v_mondays),
        true
    )
    WHERE id = p_publisher_id;

    RETURN v_mondays;
END;
$function$;

-- ============================================================================
-- 2. CONTATOS DE EMERGÊNCIA (public.emergency_contacts)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.emergency_contacts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    publisher_id text NOT NULL REFERENCES public.publishers(id) ON DELETE CASCADE,
    contact_name text NOT NULL,
    relationship text,
    phone text,
    alt_phone text,
    notes text,
    is_primary boolean NOT NULL DEFAULT true,
    updated_by text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_emergency_contacts_pub
    ON public.emergency_contacts (publisher_id);

ALTER TABLE public.emergency_contacts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS emergency_contacts_select ON public.emergency_contacts;
CREATE POLICY emergency_contacts_select ON public.emergency_contacts
    FOR SELECT USING (
        public.is_admin()
        OR public.has_effective_capability('congregation.view_personal_details')
        OR public.has_effective_capability('congregation.admin')
        OR public.has_effective_capability('reports.group.update_contacts')
        OR publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    );

DROP POLICY IF EXISTS emergency_contacts_write ON public.emergency_contacts;
CREATE POLICY emergency_contacts_write ON public.emergency_contacts
    FOR ALL USING (
        public.is_admin()
        OR public.has_effective_capability('congregation.admin')
        OR public.has_effective_capability('reports.group.update_contacts')
        OR publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    );

-- ============================================================================
-- 3. DELEGAÇÃO FAMILIAR (public.family_delegations)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.family_delegations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    delegator_publisher_id text NOT NULL REFERENCES public.publishers(id) ON DELETE CASCADE,
    delegate_publisher_id text NOT NULL REFERENCES public.publishers(id) ON DELETE CASCADE,
    can_confirm_assignments boolean NOT NULL DEFAULT true,
    can_submit_report boolean NOT NULL DEFAULT true,
    can_register_absence boolean NOT NULL DEFAULT true,
    notes text,
    is_active boolean NOT NULL DEFAULT true,
    created_by text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_family_delegations_pair UNIQUE (delegator_publisher_id, delegate_publisher_id),
    CONSTRAINT chk_family_delegations_distinct CHECK (delegator_publisher_id <> delegate_publisher_id)
);

ALTER TABLE public.family_delegations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS family_delegations_select ON public.family_delegations;
CREATE POLICY family_delegations_select ON public.family_delegations
    FOR SELECT USING (
        public.is_admin()
        OR public.has_effective_capability('congregation.admin')
        OR delegator_publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
        OR delegate_publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    );

DROP POLICY IF EXISTS family_delegations_write ON public.family_delegations;
CREATE POLICY family_delegations_write ON public.family_delegations
    FOR ALL USING (
        public.is_admin()
        OR public.has_effective_capability('congregation.admin')
        OR delegator_publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    );

-- ============================================================================
-- 4. ÁREAS & DESTINATÁRIOS DE NOTIFICAÇÃO
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.notification_areas (
    code text PRIMARY KEY,
    label text NOT NULL,
    description text,
    created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.notification_areas (code, label, description) VALUES
    ('midweek_schedules', 'Reunião Meio de Semana', 'Publicação de S-140/S-89 e mudanças de programação'),
    ('assignments_conflicts', 'Conflitos & Substituições', 'Recusas, conflitos de ausência e perda de elegibilidade'),
    ('service_committee', 'Comissão de Serviço', 'Alterações de cadastro, privilégios e status congregacional'),
    ('field_service_reports', 'Relatórios de Campo (S-4/S-1)', 'Envios, atrasos e fechamento mensal da congregação'),
    ('attendance_s88', 'Assistência às Reuniões (S-88)', 'Lançamentos e médias mensais de assistência'),
    ('territories', 'Territórios (S-13)', 'Pedidos, retiradas, vencimentos e devoluções'),
    ('support_schedules', 'Escalas de Apoio', 'Áudio/Vídeo, Indicadores, Limpeza e Testemunho Público'),
    ('announcements', 'Quadro de Anúncios', 'Avisos gerais da congregação'),
    ('technical_ops', 'Operações Técnicas', 'Alertas de conectividade, automações e governança técnica')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.notification_recipients (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    area_code text NOT NULL REFERENCES public.notification_areas(code) ON DELETE CASCADE,
    publisher_id text NOT NULL REFERENCES public.publishers(id) ON DELETE CASCADE,
    channel text NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp', 'web_push', 'email', 'in_app')),
    is_active boolean NOT NULL DEFAULT true,
    updated_by text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_notification_recipients UNIQUE (congregation_id, area_code, publisher_id, channel)
);

ALTER TABLE public.notification_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_recipients ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notification_areas_read ON public.notification_areas;
CREATE POLICY notification_areas_read ON public.notification_areas FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS notification_recipients_select ON public.notification_recipients;
CREATE POLICY notification_recipients_select ON public.notification_recipients
    FOR SELECT USING (
        public.is_admin()
        OR public.has_effective_capability('congregation.admin')
        OR publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    );

DROP POLICY IF EXISTS notification_recipients_write ON public.notification_recipients;
CREATE POLICY notification_recipients_write ON public.notification_recipients
    FOR ALL USING (
        public.is_admin()
        OR public.has_effective_capability('congregation.admin')
    );

-- ============================================================================
-- 5. ETIQUETAS TRANSVERSAIS (public.tags, public.publisher_tags)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.tags (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    slug text NOT NULL,
    label text NOT NULL,
    color text NOT NULL DEFAULT '#4f46e5',
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_tags_cong_slug UNIQUE (congregation_id, slug)
);

CREATE TABLE IF NOT EXISTS public.publisher_tags (
    publisher_id text NOT NULL REFERENCES public.publishers(id) ON DELETE CASCADE,
    tag_id uuid NOT NULL REFERENCES public.tags(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (publisher_id, tag_id)
);

ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.publisher_tags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tags_select ON public.tags;
CREATE POLICY tags_select ON public.tags FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS tags_write ON public.tags;
CREATE POLICY tags_write ON public.tags FOR ALL USING (
    public.is_admin() OR public.has_effective_capability('congregation.admin')
);

DROP POLICY IF EXISTS publisher_tags_select ON public.publisher_tags;
CREATE POLICY publisher_tags_select ON public.publisher_tags FOR SELECT USING (
    public.is_admin()
    OR public.has_effective_capability('congregation.view_all')
    OR publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
);

DROP POLICY IF EXISTS publisher_tags_write ON public.publisher_tags;
CREATE POLICY publisher_tags_write ON public.publisher_tags FOR ALL USING (
    public.is_admin() OR public.has_effective_capability('congregation.admin')
);

-- ============================================================================
-- 6. ASSISTÊNCIA ÀS REUNIÕES — S-88
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.attendance_groups (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    code text NOT NULL,
    label text NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_attendance_groups_cong_code UNIQUE (congregation_id, code)
);

INSERT INTO public.attendance_groups (code, label) VALUES
    ('main_hall', 'Salão Principal'),
    ('auxiliary_group', 'Grupo / Sala Auxiliar')
ON CONFLICT (congregation_id, code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.attendance_records (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    meeting_date date NOT NULL,
    meeting_type text NOT NULL CHECK (meeting_type IN ('midweek', 'weekend', 'memorial', 'special')),
    group_id uuid NOT NULL REFERENCES public.attendance_groups(id),
    in_person_count integer NOT NULL DEFAULT 0 CHECK (in_person_count >= 0),
    online_count integer NOT NULL DEFAULT 0 CHECK (online_count >= 0),
    total_count integer GENERATED ALWAYS AS (in_person_count + online_count) STORED,
    notes text,
    recorded_by text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_attendance_records_slot UNIQUE (congregation_id, meeting_date, meeting_type, group_id)
);

CREATE INDEX IF NOT EXISTS idx_attendance_records_date
    ON public.attendance_records (congregation_id, meeting_date DESC, meeting_type);

ALTER TABLE public.attendance_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS attendance_groups_select ON public.attendance_groups;
CREATE POLICY attendance_groups_select ON public.attendance_groups FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS attendance_groups_write ON public.attendance_groups;
CREATE POLICY attendance_groups_write ON public.attendance_groups FOR ALL USING (
    public.is_admin() OR public.has_effective_capability('attendance.enter')
);

DROP POLICY IF EXISTS attendance_records_select ON public.attendance_records;
CREATE POLICY attendance_records_select ON public.attendance_records FOR SELECT USING (
    public.is_admin()
    OR public.has_effective_capability('attendance.enter')
    OR public.has_effective_capability('reports.field_service.enter')
    OR public.has_effective_capability('reports.group.view')
    OR public.has_effective_capability('congregation.view_all')
);

DROP POLICY IF EXISTS attendance_records_write ON public.attendance_records;
CREATE POLICY attendance_records_write ON public.attendance_records FOR ALL USING (
    public.is_admin() OR public.has_effective_capability('attendance.enter')
);

-- View S-88 com security_invoker = true (Invariante I-1: service_year = mês >= 9 ? ano + 1 : ano)
CREATE OR REPLACE VIEW public.v_attendance_s88_monthly
WITH (security_invoker = true)
AS
SELECT
    ar.congregation_id,
    CASE
        WHEN EXTRACT(MONTH FROM ar.meeting_date)::int >= 9
        THEN (EXTRACT(YEAR FROM ar.meeting_date)::int + 1)
        ELSE EXTRACT(YEAR FROM ar.meeting_date)::int
    END AS service_year,
    EXTRACT(YEAR FROM ar.meeting_date)::int AS reference_year,
    EXTRACT(MONTH FROM ar.meeting_date)::int AS reference_month,
    ar.meeting_type,
    count(DISTINCT ar.meeting_date)::int AS meetings_count,
    sum(ar.in_person_count)::int AS total_in_person,
    sum(ar.online_count)::int AS total_online,
    sum(ar.total_count)::int AS total_attendance,
    round(
        sum(ar.total_count)::numeric / NULLIF(count(DISTINCT ar.meeting_date), 0),
        1
    ) AS average_attendance
FROM public.attendance_records ar
GROUP BY 1, 2, 3, 4, 5;

-- ============================================================================
-- 7. PONTE ADITIVA rm.monthly_reports <-> public.publishers + FECHAMENTO MENSAL
-- ============================================================================
ALTER TABLE rm.monthly_reports
    ADD COLUMN IF NOT EXISTS public_publisher_id text REFERENCES public.publishers(id);

CREATE INDEX IF NOT EXISTS idx_rm_monthly_reports_pub_pub_id
    ON rm.monthly_reports (public_publisher_id, reference_year DESC, reference_month DESC);

-- Backfill seguro via public.external_identities (provider = 'rm_legacy')
UPDATE rm.monthly_reports mr
SET public_publisher_id = ei.entity_id
FROM public.external_identities ei
WHERE ei.entity_type = 'publisher'
  AND ei.provider = 'rm_legacy'
  AND ei.external_id = mr.publisher_id::text
  AND mr.public_publisher_id IS NULL;

CREATE OR REPLACE VIEW public.v_secretariat_monthly_reports
WITH (security_invoker = true)
AS
SELECT
    mr.id,
    mr.congregation_id,
    coalesce(mr.public_publisher_id, ei.entity_id) AS publisher_id,
    mr.publisher_id AS rm_publisher_id,
    coalesce(p.data ->> 'name', rp.name) AS publisher_name,
    coalesce(p.field_group_id, mr.group_id) AS field_group_id,
    coalesce(fg.name, mr.group_at_time) AS field_group_name,
    mr.reference_year,
    mr.reference_month,
    mr.service_year,
    mr.has_preached,
    mr.hours,
    mr.bible_studies,
    mr.is_regular_pioneer,
    mr.is_auxiliary_pioneer,
    mr.is_special_pioneer,
    mr.is_late_report,
    mr.notes,
    mr.submitted_at,
    mr.updated_at
FROM rm.monthly_reports mr
LEFT JOIN public.external_identities ei
    ON ei.entity_type = 'publisher' AND ei.provider = 'rm_legacy' AND ei.external_id = mr.publisher_id::text
LEFT JOIN public.publishers p
    ON p.id = coalesce(mr.public_publisher_id, ei.entity_id)
LEFT JOIN rm.publishers rp
    ON rp.id = mr.publisher_id
LEFT JOIN public.field_groups fg
    ON fg.id = coalesce(p.field_group_id, mr.group_id);

CREATE TABLE IF NOT EXISTS public.month_closures (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    reference_year smallint NOT NULL,
    reference_month smallint NOT NULL CHECK (reference_month BETWEEN 1 AND 12),
    service_year smallint NOT NULL,
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'submitted_branch')),
    submitted_at timestamptz,
    closed_by text,
    summary_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_month_closures_period UNIQUE (congregation_id, reference_year, reference_month)
);

-- Backfill seguro de rm.month_control
INSERT INTO public.month_closures (
    congregation_id,
    reference_year,
    reference_month,
    service_year,
    status,
    submitted_at
)
SELECT
    mc.congregation_id,
    mc.reference_year,
    mc.reference_month,
    CASE WHEN mc.reference_month >= 9 THEN mc.reference_year + 1 ELSE mc.reference_year END,
    CASE WHEN mc.is_open THEN 'open' ELSE 'closed' END,
    mc.closed_at
FROM rm.month_control mc
ON CONFLICT (congregation_id, reference_year, reference_month) DO NOTHING;

ALTER TABLE public.month_closures ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS month_closures_select ON public.month_closures;
CREATE POLICY month_closures_select ON public.month_closures FOR SELECT USING (
    public.is_admin()
    OR public.has_effective_capability('reports.field_service.enter')
    OR public.has_effective_capability('reports.group.view')
);

DROP POLICY IF EXISTS month_closures_write ON public.month_closures;
CREATE POLICY month_closures_write ON public.month_closures FOR ALL USING (
    public.is_admin() OR public.has_effective_capability('reports.field_service.enter')
);

-- ============================================================================
-- 8. INSTÂNCIAS DE FORMULÁRIOS OFICIAIS (public.form_instances)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.form_instances (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    form_code text NOT NULL CHECK (form_code IN ('S-4', 'S-1', 'S-21', 'S-10', 'S-88', 'S-89', 'S-140', 'S-13')),
    form_version text NOT NULL DEFAULT '1.0',
    reference_year smallint,
    reference_month smallint,
    publisher_id text REFERENCES public.publishers(id) ON DELETE SET NULL,
    payload_json jsonb NOT NULL,
    render_hash text NOT NULL,
    generated_by text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_form_instances_lookup
    ON public.form_instances (congregation_id, form_code, reference_year DESC, reference_month DESC);

ALTER TABLE public.form_instances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS form_instances_select ON public.form_instances;
CREATE POLICY form_instances_select ON public.form_instances FOR SELECT USING (
    public.is_admin()
    OR public.has_effective_capability('reports.field_service.enter')
    OR public.has_effective_capability('schedules.midweek.manage')
    OR publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
);

DROP POLICY IF EXISTS form_instances_write ON public.form_instances;
CREATE POLICY form_instances_write ON public.form_instances FOR ALL USING (
    public.is_admin()
    OR public.has_effective_capability('reports.field_service.enter')
    OR public.has_effective_capability('schedules.midweek.manage')
);

-- ============================================================================
-- 9. RPCs TRANSACIONAIS SOBERANAS DAV (SECURITY DEFINER + assert_capability)
-- ============================================================================

-- Helper interno: resolve actor publisher_id e checa delegação ativa
CREATE OR REPLACE FUNCTION public.is_active_family_delegate(
    p_delegator_id text,
    p_permission text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_actor_pub text;
BEGIN
    SELECT publisher_id INTO v_actor_pub
    FROM public.profiles
    WHERE id = auth.uid()
    LIMIT 1;

    IF v_actor_pub IS NULL THEN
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
          )
    );
END;
$function$;

-- 9.1 Ausência: Criar / Atualizar (com espelho retrocompatível em publishers.data)
CREATE OR REPLACE FUNCTION public.secretariat_upsert_absence(
    p_publisher_id text,
    p_start_date date,
    p_end_date date,
    p_pw_only boolean DEFAULT false,
    p_reason text DEFAULT NULL,
    p_absence_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_actor_pub text;
    v_cong_id uuid;
    v_id uuid;
    v_mondays text[];
BEGIN
    IF p_end_date < p_start_date THEN
        RAISE EXCEPTION 'Data final (%) anterior à data inicial (%).', p_end_date, p_start_date
            USING ERRCODE = '22023';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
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

-- 9.2 Ausência: Remover (soft-delete + resincronização do espelho)
CREATE OR REPLACE FUNCTION public.secretariat_delete_absence(p_absence_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_pub_id text;
    v_actor_pub text;
    v_mondays text[];
BEGIN
    SELECT publisher_id INTO v_pub_id FROM public.publisher_absences WHERE id = p_absence_id;
    IF v_pub_id IS NULL THEN
        RAISE EXCEPTION 'Ausência % não encontrada.', p_absence_id USING ERRCODE = 'P0002';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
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

-- 9.3 Assistência S-88: Registrar Reunião
CREATE OR REPLACE FUNCTION public.secretariat_record_attendance(
    p_meeting_date date,
    p_meeting_type text,
    p_in_person_count integer,
    p_online_count integer DEFAULT 0,
    p_group_code text DEFAULT 'main_hall',
    p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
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
        PERFORM public.assert_capability('attendance.enter', 'attendance.recordMeeting', v_cong_id::text);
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

-- 9.4 Assistência S-88: Consultar Resumo Mensal
CREATE OR REPLACE FUNCTION public.secretariat_get_s88_summary(
    p_service_year integer DEFAULT NULL,
    p_reference_year integer DEFAULT NULL,
    p_reference_month integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_rows jsonb;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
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

-- 9.5 Relatório S-4: Enviar / Atualizar (ponte soberana -> rm.monthly_reports)
CREATE OR REPLACE FUNCTION public.secretariat_submit_s4_report(
    p_publisher_id text,
    p_reference_year smallint,
    p_reference_month smallint,
    p_has_preached boolean,
    p_hours numeric DEFAULT NULL,
    p_bible_studies smallint DEFAULT 0,
    p_is_auxiliary_pioneer boolean DEFAULT false,
    p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, rm, pg_catalog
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

    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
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
       AND current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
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

-- 9.6 Relatórios em Falta (por grupo ou congregação)
CREATE OR REPLACE FUNCTION public.secretariat_list_missing_reports(
    p_reference_year smallint,
    p_reference_month smallint,
    p_field_group_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, rm, pg_catalog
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
    IF current_user IN ('postgres', 'service_role', 'supabase_admin')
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

-- 9.7 Fechamento Mensal S-1 (month_closures + espelho rm.month_control)
CREATE OR REPLACE FUNCTION public.secretariat_close_month(
    p_reference_year smallint,
    p_reference_month smallint,
    p_status text DEFAULT 'closed',
    p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, rm, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_service_year smallint := CASE WHEN p_reference_month >= 9 THEN p_reference_year + 1 ELSE p_reference_year END;
    v_summary jsonb;
    v_id uuid;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        PERFORM public.assert_capability('reports.field_service.enter', 'report.closeMonth', v_cong_id::text);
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

-- 9.8 Contato de Emergência: Upsert
CREATE OR REPLACE FUNCTION public.secretariat_upsert_emergency_contact(
    p_publisher_id text,
    p_contact_name text,
    p_relationship text DEFAULT NULL,
    p_phone text DEFAULT NULL,
    p_alt_phone text DEFAULT NULL,
    p_notes text DEFAULT NULL,
    p_is_primary boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_actor_pub text;
    v_cong_id uuid;
    v_id uuid;
BEGIN
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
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

-- 9.9 Delegação Familiar: Definir / Revogar
CREATE OR REPLACE FUNCTION public.secretariat_set_family_delegation(
    p_delegator_publisher_id text,
    p_delegate_publisher_id text,
    p_can_confirm_assignments boolean DEFAULT true,
    p_can_submit_report boolean DEFAULT true,
    p_can_register_absence boolean DEFAULT true,
    p_is_active boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_actor_pub text;
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_id uuid;
BEGIN
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('congregation.admin')
       AND v_actor_pub IS DISTINCT FROM p_delegator_publisher_id
    THEN
        RAISE EXCEPTION 'Acesso negado para gerenciar delegação familiar.' USING ERRCODE = '42501';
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

-- 9.10 Áreas de Notificação: Adicionar / Remover destinatário
CREATE OR REPLACE FUNCTION public.secretariat_set_notification_recipient(
    p_area_code text,
    p_publisher_id text,
    p_enabled boolean DEFAULT true,
    p_channel text DEFAULT 'whatsapp'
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
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        PERFORM public.assert_capability('congregation.admin', 'directory.setNotificationRecipient', v_cong_id::text);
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

-- 9.11 Registrar Instância Imutável de Formulário Oficial (S-4, S-1, S-21, S-10, S-88...)
CREATE OR REPLACE FUNCTION public.secretariat_record_form_instance(
    p_form_code text,
    p_reference_year smallint,
    p_reference_month smallint,
    p_publisher_id text,
    p_payload_json jsonb,
    p_render_hash text,
    p_form_version text DEFAULT '1.0'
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
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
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

-- Permissões de execução das novas RPCs
REVOKE ALL ON FUNCTION public.secretariat_upsert_absence(text, date, date, boolean, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.secretariat_upsert_absence(text, date, date, boolean, text, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.secretariat_delete_absence(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.secretariat_delete_absence(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.secretariat_record_attendance(date, text, integer, integer, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.secretariat_record_attendance(date, text, integer, integer, text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.secretariat_get_s88_summary(integer, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.secretariat_get_s88_summary(integer, integer, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.secretariat_submit_s4_report(text, smallint, smallint, boolean, numeric, smallint, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.secretariat_submit_s4_report(text, smallint, smallint, boolean, numeric, smallint, boolean, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.secretariat_list_missing_reports(smallint, smallint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.secretariat_list_missing_reports(smallint, smallint, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.secretariat_close_month(smallint, smallint, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.secretariat_close_month(smallint, smallint, text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.secretariat_upsert_emergency_contact(text, text, text, text, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.secretariat_upsert_emergency_contact(text, text, text, text, text, text, boolean) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.secretariat_set_family_delegation(text, text, boolean, boolean, boolean, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.secretariat_set_family_delegation(text, text, boolean, boolean, boolean, boolean) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.secretariat_set_notification_recipient(text, text, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.secretariat_set_notification_recipient(text, text, boolean, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.secretariat_record_form_instance(text, smallint, smallint, text, jsonb, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.secretariat_record_form_instance(text, smallint, smallint, text, jsonb, text, text) TO authenticated, service_role;
