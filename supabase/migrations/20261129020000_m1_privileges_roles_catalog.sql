-- ============================================================================
-- Fatia de Ouro MER — M1: Catálogos e Vínculos Tipados de Privilégios (36)
-- e Papéis Congregacionais (17), alinhados 1:1 a canonicalPublisherContract.ts.
-- ============================================================================

-- 1. Catálogo de Privilégios (36 chaves neutras)
CREATE TABLE IF NOT EXISTS public.privilege_catalog (
    key text PRIMARY KEY,
    label text NOT NULL,
    domain text NOT NULL CHECK (domain IN ('midweek', 'weekend', 'support', 'field', 'cleaning')),
    sex_rule text NOT NULL CHECK (sex_rule IN ('male', 'any')),
    min_condition text NOT NULL CHECK (min_condition IN ('Publicador', 'Servo Ministerial', 'Ancião')),
    requires_baptism boolean NOT NULL DEFAULT false,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.privilege_catalog (key, label, domain, sex_rule, min_condition, requires_baptism)
VALUES
    -- Meio de Semana
    ('midweek.chairman', 'Presidente da RVM', 'midweek', 'male', 'Ancião', true),
    ('midweek.chairman_aux', 'Presidente Sala Auxiliar', 'midweek', 'male', 'Ancião', true),
    ('midweek.treasures_talk', 'Discurso / Joias (Tesouros)', 'midweek', 'male', 'Servo Ministerial', true),
    ('midweek.bible_reading', 'Leitura da Bíblia', 'midweek', 'male', 'Publicador', false),
    ('midweek.student_init_call', 'Iniciando Conversas', 'midweek', 'any', 'Publicador', false),
    ('midweek.student_return_visit', 'Cultivando o Interesse', 'midweek', 'any', 'Publicador', false),
    ('midweek.student_bible_study', 'Fazendo Discípulos / Estudo', 'midweek', 'any', 'Publicador', false),
    ('midweek.student_talk', 'Discurso de Estudante', 'midweek', 'male', 'Publicador', false),
    ('midweek.student_helper', 'Ajudante (Demonstrações)', 'midweek', 'any', 'Publicador', false),
    ('midweek.ministry_discussion', 'Consideração FSM', 'midweek', 'male', 'Servo Ministerial', true),
    ('midweek.life_talk', 'Nossa Vida Cristã', 'midweek', 'male', 'Servo Ministerial', true),
    ('midweek.local_needs', 'Necessidades Locais', 'midweek', 'male', 'Ancião', true),
    ('midweek.cbs_conductor', 'Dirigente do EBC', 'midweek', 'male', 'Ancião', true),
    ('midweek.cbs_reader', 'Leitor do EBC', 'midweek', 'male', 'Publicador', true),
    ('midweek.prayer', 'Oração', 'midweek', 'male', 'Publicador', true),
    ('midweek.open_prayer', 'Oração Inicial', 'midweek', 'male', 'Publicador', true),
    ('midweek.close_prayer', 'Oração Final', 'midweek', 'male', 'Publicador', true),
    -- Fim de Semana
    ('weekend.chairman', 'Presidente Fim de Semana', 'weekend', 'male', 'Servo Ministerial', true),
    ('weekend.public_talk_local', 'Orador Público (Local)', 'weekend', 'male', 'Servo Ministerial', true),
    ('weekend.public_talk_away', 'Orador Público (Fora)', 'weekend', 'male', 'Servo Ministerial', true),
    ('weekend.watchtower_conductor', 'Dirigente de A Sentinela', 'weekend', 'male', 'Ancião', true),
    ('weekend.watchtower_reader', 'Leitor de A Sentinela', 'weekend', 'male', 'Publicador', true),
    ('weekend.hospitality', 'Hospitalidade', 'weekend', 'any', 'Publicador', false),
    -- Apoio & Áudio/Vídeo
    ('support.attendant', 'Indicador', 'support', 'male', 'Publicador', true),
    ('support.security_attendant', 'Indicador de Segurança', 'support', 'male', 'Publicador', true),
    ('support.microphones', 'Microfones', 'support', 'male', 'Publicador', false),
    ('support.audio_console', 'Operador de Áudio', 'support', 'male', 'Publicador', false),
    ('support.video', 'Operador de Vídeo', 'support', 'male', 'Publicador', false),
    ('support.stage', 'Palco', 'support', 'male', 'Publicador', false),
    ('support.stream', 'Transmissão / Stream', 'support', 'male', 'Publicador', false),
    ('support.zoom_attendant', 'Indicador de Zoom', 'support', 'any', 'Publicador', false),
    ('support.interpreter', 'Intérprete', 'support', 'any', 'Publicador', false),
    -- Serviço de Campo & Limpeza
    ('field.conduct_meeting', 'Dirigente de Saída de Campo', 'field', 'male', 'Publicador', true),
    ('field.group_assistant', 'Ajudante de Grupo de Campo', 'field', 'male', 'Publicador', true),
    ('field.public_witnessing', 'Testemunho Público', 'field', 'any', 'Publicador', true),
    ('cleaning.general', 'Limpeza do Salão', 'cleaning', 'any', 'Publicador', false)
ON CONFLICT (key) DO UPDATE
SET label = EXCLUDED.label,
    domain = EXCLUDED.domain,
    sex_rule = EXCLUDED.sex_rule,
    min_condition = EXCLUDED.min_condition,
    requires_baptism = EXCLUDED.requires_baptism;

-- 2. Vínculos Publicador × Privilégio
CREATE TABLE IF NOT EXISTS public.publisher_privileges (
    congregation_id uuid NOT NULL REFERENCES public.congregations(id) ON DELETE RESTRICT,
    publisher_id text NOT NULL REFERENCES public.publishers(id) ON DELETE CASCADE,
    privilege_key text NOT NULL REFERENCES public.privilege_catalog(key) ON DELETE RESTRICT,
    source text NOT NULL DEFAULT 'projection' CHECK (source IN ('manual', 'projection', 'migration')),
    granted_by uuid,
    granted_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (publisher_id, privilege_key)
);

CREATE INDEX IF NOT EXISTS idx_publisher_privileges_cong_key
    ON public.publisher_privileges (congregation_id, privilege_key);

-- 3. Catálogo de Papéis Congregacionais (17 papéis)
CREATE TABLE IF NOT EXISTS public.congregation_role_catalog (
    key text PRIMARY KEY,
    label text NOT NULL,
    canonical_funcao text,
    precedence smallint NOT NULL DEFAULT 100,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.congregation_role_catalog (key, label, canonical_funcao, precedence)
VALUES
    ('rvm_overseer', 'Superintendente da Reunião Vida e Ministério', 'Superintendente da Reunião Vida e Ministério', 10),
    ('rvm_assistant', 'Ajudante do Superintendente da Reunião Vida e Ministério', 'Ajudante do Superintendente da Reunião Vida e Ministério', 20),
    ('cca', 'Coordenador do Corpo de Anciãos', 'Coordenador do Corpo de Anciãos', 30),
    ('secretary', 'Secretário', 'Secretário', 40),
    ('service_overseer', 'Superintendente de Serviço', 'Superintendente de Serviço', 50),
    ('announcement_board', 'Responsável pelo Quadro de Anúncios', 'Responsável pelo Quadro de Anúncios', 60),
    ('auxiliary_counselor', 'Conselheiro Assistente', NULL, 100),
    ('public_talks_coordinator', 'Coordenador dos Discursos Públicos', NULL, 110),
    ('territory_servant', 'Servo de Territórios', NULL, 120),
    ('av_servant', 'Servo de Áudio e Vídeo', NULL, 130),
    ('attendants_servant', 'Servo de Indicadores', NULL, 140),
    ('accounts_servant', 'Servo de Contas', NULL, 150),
    ('literature_servant', 'Servo de Publicações', NULL, 160),
    ('cleaning_coordinator', 'Coordenador de Limpeza', NULL, 170),
    ('maintenance_coordinator', 'Coordenador de Manutenção', NULL, 180),
    ('public_witnessing_coordinator', 'Coordenador do Testemunho Público', NULL, 190),
    ('kh_operating_committee', 'Comissão de Manutenção do Salão', NULL, 200)
ON CONFLICT (key) DO UPDATE
SET label = EXCLUDED.label,
    canonical_funcao = EXCLUDED.canonical_funcao,
    precedence = EXCLUDED.precedence;

-- 4. Vínculos Publicador × Papel Congregacional
CREATE TABLE IF NOT EXISTS public.publisher_congregation_roles (
    congregation_id uuid NOT NULL REFERENCES public.congregations(id) ON DELETE RESTRICT,
    publisher_id text NOT NULL REFERENCES public.publishers(id) ON DELETE CASCADE,
    role_key text NOT NULL REFERENCES public.congregation_role_catalog(key) ON DELETE RESTRICT,
    source text NOT NULL DEFAULT 'projection' CHECK (source IN ('manual', 'projection', 'migration')),
    assigned_by uuid,
    assigned_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (publisher_id, role_key)
);

CREATE INDEX IF NOT EXISTS idx_publisher_roles_cong_key
    ON public.publisher_congregation_roles (congregation_id, role_key);

-- 5. Backfill idempotente a partir de public.publishers.data->'canonicalProfile'
INSERT INTO public.publisher_privileges (congregation_id, publisher_id, privilege_key, source)
SELECT DISTINCT
    p.congregation_id,
    p.id,
    priv_key,
    'migration'
FROM public.publishers p,
     LATERAL jsonb_array_elements_text(
         CASE
             WHEN jsonb_typeof(p.data->'canonicalProfile'->'extendedPrivileges') = 'array'
             THEN p.data->'canonicalProfile'->'extendedPrivileges'
             ELSE '[]'::jsonb
         END
     ) AS priv_key
JOIN public.privilege_catalog pc ON pc.key = priv_key
ON CONFLICT (publisher_id, privilege_key) DO NOTHING;

INSERT INTO public.publisher_congregation_roles (congregation_id, publisher_id, role_key, source)
SELECT DISTINCT
    p.congregation_id,
    p.id,
    role_key,
    'migration'
FROM public.publishers p,
     LATERAL jsonb_array_elements_text(
         CASE
             WHEN jsonb_typeof(p.data->'canonicalProfile'->'congregationRoles') = 'array'
             THEN p.data->'canonicalProfile'->'congregationRoles'
             ELSE '[]'::jsonb
         END
     ) AS role_key
JOIN public.congregation_role_catalog rc ON rc.key = role_key
ON CONFLICT (publisher_id, role_key) DO NOTHING;

-- Também assegura backfill para cadastros antigos sem canonicalProfile mas com data->>'funcao' preenchida
INSERT INTO public.publisher_congregation_roles (congregation_id, publisher_id, role_key, source)
SELECT DISTINCT
    p.congregation_id,
    p.id,
    rc.key,
    'migration'
FROM public.publishers p
JOIN public.congregation_role_catalog rc
  ON rc.canonical_funcao IS NOT NULL
 AND rc.canonical_funcao = p.data->>'funcao'
ON CONFLICT (publisher_id, role_key) DO NOTHING;

-- 6. RLS estrita nas tabelas M1
ALTER TABLE public.privilege_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.publisher_privileges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.congregation_role_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.publisher_congregation_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS privilege_catalog_select_auth ON public.privilege_catalog;
CREATE POLICY privilege_catalog_select_auth
    ON public.privilege_catalog FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS privilege_catalog_manage_admin ON public.privilege_catalog;
CREATE POLICY privilege_catalog_manage_admin
    ON public.privilege_catalog FOR ALL
    TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS publisher_privileges_select_scoped ON public.publisher_privileges;
CREATE POLICY publisher_privileges_select_scoped
    ON public.publisher_privileges FOR SELECT
    TO authenticated
    USING (
        public.is_editor()
        OR EXISTS (
            SELECT 1 FROM public.profiles pr
            WHERE pr.id = auth.uid()
              AND pr.publisher_id = public.publisher_privileges.publisher_id
        )
    );

DROP POLICY IF EXISTS publisher_privileges_manage_editors ON public.publisher_privileges;
CREATE POLICY publisher_privileges_manage_editors
    ON public.publisher_privileges FOR ALL
    TO authenticated
    USING (public.is_editor())
    WITH CHECK (public.is_editor());

DROP POLICY IF EXISTS congregation_role_catalog_select_auth ON public.congregation_role_catalog;
CREATE POLICY congregation_role_catalog_select_auth
    ON public.congregation_role_catalog FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS congregation_role_catalog_manage_admin ON public.congregation_role_catalog;
CREATE POLICY congregation_role_catalog_manage_admin
    ON public.congregation_role_catalog FOR ALL
    TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS publisher_roles_select_scoped ON public.publisher_congregation_roles;
CREATE POLICY publisher_roles_select_scoped
    ON public.publisher_congregation_roles FOR SELECT
    TO authenticated
    USING (
        public.is_editor()
        OR EXISTS (
            SELECT 1 FROM public.profiles pr
            WHERE pr.id = auth.uid()
              AND pr.publisher_id = public.publisher_congregation_roles.publisher_id
        )
    );

DROP POLICY IF EXISTS publisher_roles_manage_editors ON public.publisher_congregation_roles;
CREATE POLICY publisher_roles_manage_editors
    ON public.publisher_congregation_roles FOR ALL
    TO authenticated
    USING (public.is_editor())
    WITH CHECK (public.is_editor());
