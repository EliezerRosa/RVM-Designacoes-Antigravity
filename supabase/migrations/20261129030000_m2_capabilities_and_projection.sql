-- ============================================================================
-- Fatia de Ouro MER — M2: Capabilities Unificadas (28), Trava Dura SQL V-6
-- (governance.*), Projeção Automática JSONB -> MER, Views Unificadas e
-- RPCs Transacionais Soberanas para UI 2 (Conversa) e UI 3 (Celular Android).
-- ============================================================================

-- 1. Catálogo de Capabilities (28 chaves neutras — 1:1 com canonicalPublisherContract.ts)
CREATE TABLE IF NOT EXISTS public.capability_catalog (
    key text PRIMARY KEY,
    label text NOT NULL,
    is_technical_governance boolean NOT NULL DEFAULT false,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.capability_catalog (key, label, is_technical_governance)
VALUES
    -- Governança Técnica (estritamente manual pelo Admin Técnico — V-6)
    ('governance.console', 'Console Técnico de Governança e Crises (UI 1)', true),
    ('governance.permissions', 'Gerenciar Políticas e Overrides de Acesso', true),
    ('governance.integrations', 'Gerenciar Webhooks, Credenciais e Integrações', true),
    -- Gestão Congregacional (UI 2 Conversa + UI 3 Celular Android)
    ('congregation.admin', 'Administração Congregacional (Papel Congregacional)', false),
    ('congregation.view_all', 'Visualizar Dados Gerais da Congregação', false),
    ('congregation.view_personal_details', 'Visualizar Dados Pessoais', false),
    ('congregation.update_privileges', 'Atualizar Privilégios de Publicadores', false),
    ('congregation.send_invitations', 'Enviar Convites de Acesso', false),
    ('congregation.information_board', 'Gerenciar Quadro de Anúncios', false),
    ('schedules.view', 'Visualizar Programações e Escalas', false),
    ('schedules.midweek.manage', 'Gerenciar Escala da Reunião de Meio de Semana', false),
    ('schedules.weekend.manage', 'Gerenciar Escala de Fim de Semana', false),
    ('schedules.weekend.view_speakers', 'Visualizar Oradores Públicos', false),
    ('schedules.av.manage', 'Gerenciar Escala de Áudio e Vídeo', false),
    ('schedules.attendants.manage', 'Gerenciar Escala de Indicadores', false),
    ('schedules.cleaning.manage', 'Gerenciar Escala de Limpeza', false),
    ('schedules.field_ministry.manage', 'Gerenciar Saídas de Campo', false),
    ('schedules.public_witnessing.manage', 'Gerenciar Testemunho Público', false),
    ('schedules.maintenance.manage', 'Gerenciar Escala de Manutenção', false),
    ('schedules.custom.manage', 'Gerenciar Escalas Personalizadas', false),
    ('reports.group.view', 'Visualizar Relatórios do Grupo', false),
    ('reports.group.enter', 'Lançar Relatórios do Grupo', false),
    ('reports.field_service.enter', 'Lançar Relatórios de Serviço de Campo', false),
    ('reports.group.update_contacts', 'Atualizar Contatos do Grupo', false),
    ('attendance.enter', 'Registrar Assistência às Reuniões (S-88)', false),
    ('territories.view', 'Visualizar Territórios', false),
    ('territories.manage', 'Gerenciar Territórios e S-13', false),
    ('calendar.sync', 'Assinar / Sincronizar Calendário (.ics)', false)
ON CONFLICT (key) DO UPDATE
SET label = EXCLUDED.label,
    is_technical_governance = EXCLUDED.is_technical_governance;

-- 2. Vínculos Publicador × Capability
CREATE TABLE IF NOT EXISTS public.publisher_capabilities (
    congregation_id uuid NOT NULL REFERENCES public.congregations(id) ON DELETE RESTRICT,
    publisher_id text NOT NULL REFERENCES public.publishers(id) ON DELETE CASCADE,
    capability_key text NOT NULL REFERENCES public.capability_catalog(key) ON DELETE RESTRICT,
    source text NOT NULL DEFAULT 'projection'
        CHECK (source IN ('manual_technical_admin', 'manual_congregation', 'projection', 'migration')),
    granted_by uuid,
    granted_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (publisher_id, capability_key)
);

CREATE INDEX IF NOT EXISTS idx_publisher_capabilities_cong_key
    ON public.publisher_capabilities (congregation_id, capability_key);

-- 3. TRAVA DURA SQL (Invariante V-6): nenhuma capability `governance.*` pode ser
--    concedida por projeção, papel congregacional ou sincronização externa.
CREATE OR REPLACE FUNCTION public.enforce_technical_governance_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    v_is_tech boolean := false;
BEGIN
    SELECT COALESCE(is_technical_governance, false)
    INTO v_is_tech
    FROM public.capability_catalog
    WHERE key = NEW.capability_key;

    IF v_is_tech OR NEW.capability_key LIKE 'governance.%' THEN
        IF NEW.source <> 'manual_technical_admin' THEN
            RAISE EXCEPTION
                'Invariante V-6: capability de governança técnica (%) exige concessão manual exclusiva (source = manual_technical_admin, recebido = %).',
                NEW.capability_key,
                NEW.source
                USING ERRCODE = '42501';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_technical_governance_guard ON public.publisher_capabilities;
CREATE TRIGGER trg_enforce_technical_governance_guard
    BEFORE INSERT OR UPDATE ON public.publisher_capabilities
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_technical_governance_guard();

-- Backfill idempotente das capabilities não-técnicas a partir de canonicalProfile.domainCapabilities
INSERT INTO public.publisher_capabilities (congregation_id, publisher_id, capability_key, source)
SELECT DISTINCT
    p.congregation_id,
    p.id,
    cap_key,
    'migration'
FROM public.publishers p,
     LATERAL jsonb_array_elements_text(
         CASE
             WHEN jsonb_typeof(p.data->'canonicalProfile'->'domainCapabilities') = 'array'
             THEN p.data->'canonicalProfile'->'domainCapabilities'
             ELSE '[]'::jsonb
         END
     ) AS cap_key
JOIN public.capability_catalog cc
  ON cc.key = cap_key
 AND cc.is_technical_governance = false
 AND cap_key NOT LIKE 'governance.%'
ON CONFLICT (publisher_id, capability_key) DO NOTHING;

-- 4. Trigger leve anti-loop: projeta automaticamente alterações em public.publishers.data
--    (vindas da UI 1 ou de pontes externas opcionais) para as tabelas M0–M2.
CREATE OR REPLACE FUNCTION public.sync_publisher_jsonb_to_mer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_canon jsonb;
    v_group_name text;
    v_group_id uuid;
    v_privs text[];
    v_roles text[];
    v_caps text[];
BEGIN
    -- Guarda anti-loop (RPCs soberanas desabilitam projeção reversa dentro da própria transação)
    IF current_setting('app.skip_mer_projection', true) = 'on' OR pg_trigger_depth() > 1 THEN
        RETURN NEW;
    END IF;

    v_canon := NEW.data->'canonicalProfile';

    -- 4a. Grupo de campo (quando presente em canonicalProfile.fieldGroupName)
    IF v_canon IS NOT NULL AND v_canon ? 'fieldGroupName' THEN
        v_group_name := NULLIF(trim(COALESCE(v_canon->>'fieldGroupName', '')), '');
        IF v_group_name IS NULL THEN
            v_group_id := NULL;
        ELSE
            SELECT fg.id INTO v_group_id
            FROM public.field_groups fg
            WHERE fg.congregation_id = NEW.congregation_id
              AND lower(trim(fg.name)) = lower(v_group_name)
            LIMIT 1;
        END IF;

        IF v_group_id IS DISTINCT FROM NEW.field_group_id THEN
            -- UPDATE apenas em field_group_id não redispara trigger OF data
            UPDATE public.publishers
            SET field_group_id = v_group_id
            WHERE id = NEW.id;
        END IF;
    END IF;

    -- 4b. Privilégios (M1)
    IF v_canon IS NOT NULL AND jsonb_typeof(v_canon->'extendedPrivileges') = 'array' THEN
        SELECT COALESCE(array_agg(DISTINCT pc.key), ARRAY[]::text[])
        INTO v_privs
        FROM jsonb_array_elements_text(v_canon->'extendedPrivileges') AS raw_k
        JOIN public.privilege_catalog pc ON pc.key = raw_k;

        DELETE FROM public.publisher_privileges
        WHERE publisher_id = NEW.id
          AND source IN ('projection', 'migration')
          AND NOT (privilege_key = ANY(v_privs));

        INSERT INTO public.publisher_privileges (congregation_id, publisher_id, privilege_key, source)
        SELECT NEW.congregation_id, NEW.id, k, 'projection'
        FROM unnest(v_privs) AS k
        ON CONFLICT (publisher_id, privilege_key) DO NOTHING;
    END IF;

    -- 4c. Papéis congregacionais (M1)
    IF v_canon IS NOT NULL AND jsonb_typeof(v_canon->'congregationRoles') = 'array' THEN
        SELECT COALESCE(array_agg(DISTINCT rc.key), ARRAY[]::text[])
        INTO v_roles
        FROM jsonb_array_elements_text(v_canon->'congregationRoles') AS raw_k
        JOIN public.congregation_role_catalog rc ON rc.key = raw_k;

        DELETE FROM public.publisher_congregation_roles
        WHERE publisher_id = NEW.id
          AND source IN ('projection', 'migration')
          AND NOT (role_key = ANY(v_roles));

        INSERT INTO public.publisher_congregation_roles (congregation_id, publisher_id, role_key, source)
        SELECT NEW.congregation_id, NEW.id, k, 'projection'
        FROM unnest(v_roles) AS k
        ON CONFLICT (publisher_id, role_key) DO NOTHING;
    END IF;

    -- 4d. Capabilities de domínio (M2) — estritamente não-governance (preserva manual_technical_admin)
    IF v_canon IS NOT NULL AND jsonb_typeof(v_canon->'domainCapabilities') = 'array' THEN
        SELECT COALESCE(array_agg(DISTINCT cc.key), ARRAY[]::text[])
        INTO v_caps
        FROM jsonb_array_elements_text(v_canon->'domainCapabilities') AS raw_k
        JOIN public.capability_catalog cc
          ON cc.key = raw_k
         AND cc.is_technical_governance = false
         AND raw_k NOT LIKE 'governance.%';

        DELETE FROM public.publisher_capabilities
        WHERE publisher_id = NEW.id
          AND source IN ('projection', 'migration')
          AND NOT (capability_key = ANY(v_caps));

        INSERT INTO public.publisher_capabilities (congregation_id, publisher_id, capability_key, source)
        SELECT NEW.congregation_id, NEW.id, k, 'projection'
        FROM unnest(v_caps) AS k
        ON CONFLICT (publisher_id, capability_key) DO NOTHING;
    END IF;

    -- 4e. Identidades externas (M0)
    IF jsonb_typeof(NEW.data->'externalLinks') = 'array' THEN
        INSERT INTO public.external_identities (
            congregation_id,
            entity_type,
            entity_id,
            provider,
            external_id,
            external_name,
            status,
            synced_at
        )
        SELECT DISTINCT ON (trim(link->>'provider'), trim(link->>'externalId'))
            NEW.congregation_id,
            'publisher',
            NEW.id,
            trim(link->>'provider'),
            trim(link->>'externalId'),
            NULLIF(trim(COALESCE(link->>'externalName', '')), ''),
            CASE
                WHEN link->>'status' IN ('linked', 'missing_in_source', 'unlinked') THEN link->>'status'
                ELSE 'linked'
            END,
            COALESCE(NULLIF(link->>'syncedAt', '')::timestamptz, now())
        FROM jsonb_array_elements(NEW.data->'externalLinks') AS link
        WHERE COALESCE(trim(link->>'provider'), '') <> ''
          AND COALESCE(trim(link->>'externalId'), '') <> ''
        ORDER BY trim(link->>'provider'), trim(link->>'externalId')
        ON CONFLICT (congregation_id, entity_type, provider, external_id) DO UPDATE
        SET entity_id = EXCLUDED.entity_id,
            external_name = COALESCE(EXCLUDED.external_name, public.external_identities.external_name),
            status = EXCLUDED.status,
            synced_at = EXCLUDED.synced_at,
            updated_at = now();
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_publisher_jsonb_to_mer ON public.publishers;
CREATE TRIGGER trg_sync_publisher_jsonb_to_mer
    AFTER INSERT OR UPDATE OF data ON public.publishers
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_publisher_jsonb_to_mer();

-- 5. Views Unificadas (security_invoker = true para respeitar estritamente RLS)
CREATE OR REPLACE VIEW public.v_unified_publishers
WITH (security_invoker = true) AS
SELECT
    p.id,
    p.congregation_id,
    c.name AS congregation_name,
    p.field_group_id,
    fg.name AS field_group_name,
    p.data->>'name' AS name,
    p.data->>'gender' AS gender,
    p.data->>'condition' AS condition,
    NULLIF(trim(COALESCE(p.data->>'funcao', '')), '') AS funcao,
    COALESCE((p.data->>'isBaptized')::boolean, false) AS is_baptized,
    COALESCE((p.data->>'isServing')::boolean, true) AS is_serving,
    COALESCE((p.data->>'isHelperOnly')::boolean, false) AS is_helper_only,
    COALESCE(p.data->'canonicalProfile'->>'serviceStatus', CASE WHEN COALESCE((p.data->>'isBaptized')::boolean, false) THEN 'baptized_publisher' ELSE 'unbaptized_publisher' END) AS service_status,
    COALESCE(privs.keys, ARRAY[]::text[]) AS extended_privileges,
    COALESCE(roles.keys, ARRAY[]::text[]) AS congregation_roles,
    COALESCE(caps.keys, ARRAY[]::text[]) AS domain_capabilities,
    COALESCE(exts.links, '[]'::jsonb) AS external_identities,
    p.data AS raw_data,
    p.created_at
FROM public.publishers p
JOIN public.congregations c ON c.id = p.congregation_id
LEFT JOIN public.field_groups fg ON fg.id = p.field_group_id
LEFT JOIN LATERAL (
    SELECT array_agg(pp.privilege_key ORDER BY pp.privilege_key) AS keys
    FROM public.publisher_privileges pp
    WHERE pp.publisher_id = p.id
) privs ON true
LEFT JOIN LATERAL (
    SELECT array_agg(pr.role_key ORDER BY pr.role_key) AS keys
    FROM public.publisher_congregation_roles pr
    WHERE pr.publisher_id = p.id
) roles ON true
LEFT JOIN LATERAL (
    SELECT array_agg(pc.capability_key ORDER BY pc.capability_key) AS keys
    FROM public.publisher_capabilities pc
    WHERE pc.publisher_id = p.id
) caps ON true
LEFT JOIN LATERAL (
    SELECT jsonb_agg(
        jsonb_build_object(
            'provider', ei.provider,
            'externalId', ei.external_id,
            'externalName', ei.external_name,
            'status', ei.status,
            'syncedAt', ei.synced_at
        )
        ORDER BY ei.provider, ei.external_id
    ) AS links
    FROM public.external_identities ei
    WHERE ei.entity_type = 'publisher'
      AND ei.entity_id = p.id
) exts ON true;

CREATE OR REPLACE VIEW public.v_effective_user_capabilities
WITH (security_invoker = true) AS
SELECT
    pr.id AS profile_id,
    pr.publisher_id,
    pr.role AS profile_role,
    COALESCE(p.congregation_id, '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid) AS congregation_id,
    CASE
        WHEN pr.role = 'admin' THEN (
            SELECT COALESCE(array_agg(cc.key ORDER BY cc.key), ARRAY[]::text[])
            FROM public.capability_catalog cc
            WHERE cc.is_active = true
        )
        ELSE COALESCE((
            SELECT array_agg(DISTINCT pc.capability_key ORDER BY pc.capability_key)
            FROM public.publisher_capabilities pc
            JOIN public.capability_catalog cc ON cc.key = pc.capability_key AND cc.is_active = true
            WHERE pc.publisher_id = pr.publisher_id
              AND (cc.is_technical_governance = false OR pc.source = 'manual_technical_admin')
        ), ARRAY[]::text[])
    END AS capabilities
FROM public.profiles pr
LEFT JOIN public.publishers p ON p.id = pr.publisher_id;

-- 6. RPC curada SECURITY DEFINER para o usuário autenticado consultar SUAS PRÓPRIAS capabilities
--    (compatível com o endurecimento RLS de publishers_select_editor_only — Fase 4b/4c).
CREATE OR REPLACE FUNCTION public.get_my_effective_capabilities()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_profile record;
    v_caps text[] := ARRAY[]::text[];
    v_roles text[] := ARRAY[]::text[];
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object(
            'profileId', NULL,
            'publisherId', NULL,
            'isAdmin', false,
            'congregationId', v_cong_id,
            'capabilities', '[]'::jsonb,
            'congregationRoles', '[]'::jsonb
        );
    END IF;

    SELECT id, publisher_id, role
    INTO v_profile
    FROM public.profiles
    WHERE id = v_uid
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'profileId', v_uid,
            'publisherId', NULL,
            'isAdmin', false,
            'congregationId', v_cong_id,
            'capabilities', '[]'::jsonb,
            'congregationRoles', '[]'::jsonb
        );
    END IF;

    IF v_profile.publisher_id IS NOT NULL THEN
        SELECT COALESCE(p.congregation_id, v_cong_id)
        INTO v_cong_id
        FROM public.publishers p
        WHERE p.id = v_profile.publisher_id;

        SELECT COALESCE(array_agg(pr.role_key ORDER BY pr.role_key), ARRAY[]::text[])
        INTO v_roles
        FROM public.publisher_congregation_roles pr
        WHERE pr.publisher_id = v_profile.publisher_id;
    END IF;

    IF v_profile.role = 'admin' THEN
        SELECT COALESCE(array_agg(cc.key ORDER BY cc.key), ARRAY[]::text[])
        INTO v_caps
        FROM public.capability_catalog cc
        WHERE cc.is_active = true;
    ELSIF v_profile.publisher_id IS NOT NULL THEN
        SELECT COALESCE(array_agg(DISTINCT pc.capability_key ORDER BY pc.capability_key), ARRAY[]::text[])
        INTO v_caps
        FROM public.publisher_capabilities pc
        JOIN public.capability_catalog cc ON cc.key = pc.capability_key AND cc.is_active = true
        WHERE pc.publisher_id = v_profile.publisher_id
          AND (cc.is_technical_governance = false OR pc.source = 'manual_technical_admin');
    END IF;

    RETURN jsonb_build_object(
        'profileId', v_profile.id,
        'publisherId', v_profile.publisher_id,
        'isAdmin', v_profile.role = 'admin',
        'congregationId', v_cong_id,
        'capabilities', to_jsonb(v_caps),
        'congregationRoles', to_jsonb(v_roles)
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_effective_capabilities() TO authenticated;

-- 7. RPCs Transacionais Soberanas do Diretório (para UI 2 Conversa e futura UI 3 Celular Android)

-- 7a. Upsert soberano de publicador (grava em public.publishers + sincroniza M0–M2 atomicamente)
CREATE OR REPLACE FUNCTION public.directory_upsert_publisher(
    p_id text,
    p_data jsonb,
    p_congregation_id uuid DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid,
    p_field_group_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_cong_id uuid := COALESCE(p_congregation_id, '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid);
    v_group_id uuid := p_field_group_id;
    v_group_name text;
    v_next_data jsonb := p_data;
BEGIN
    IF NOT public.is_editor() THEN
        RAISE EXCEPTION 'Acesso negado: apenas editores ou administradores podem gravar publicadores.'
            USING ERRCODE = '42501';
    END IF;

    IF p_id IS NULL OR trim(p_id) = '' THEN
        RAISE EXCEPTION 'p_id é obrigatório.' USING ERRCODE = '22023';
    END IF;

    -- Resolve fieldGroupName <-> field_group_id de forma consistente
    IF v_group_id IS NOT NULL THEN
        SELECT fg.name INTO v_group_name
        FROM public.field_groups fg
        WHERE fg.id = v_group_id AND fg.congregation_id = v_cong_id;

        IF v_group_name IS NOT NULL AND v_next_data ? 'canonicalProfile' THEN
            v_next_data := jsonb_set(v_next_data, '{canonicalProfile,fieldGroupName}', to_jsonb(v_group_name), true);
        END IF;
    ELSIF v_next_data ? 'canonicalProfile' AND NULLIF(trim(COALESCE(v_next_data->'canonicalProfile'->>'fieldGroupName', '')), '') IS NOT NULL THEN
        SELECT fg.id INTO v_group_id
        FROM public.field_groups fg
        WHERE fg.congregation_id = v_cong_id
          AND lower(trim(fg.name)) = lower(trim(v_next_data->'canonicalProfile'->>'fieldGroupName'))
        LIMIT 1;
    END IF;

    INSERT INTO public.publishers (id, data, congregation_id, field_group_id)
    VALUES (p_id, v_next_data, v_cong_id, v_group_id)
    ON CONFLICT (id) DO UPDATE
    SET data = EXCLUDED.data,
        congregation_id = EXCLUDED.congregation_id,
        field_group_id = COALESCE(EXCLUDED.field_group_id, public.publishers.field_group_id);

    RETURN jsonb_build_object(
        'id', p_id,
        'congregationId', v_cong_id,
        'fieldGroupId', v_group_id
    );
END;
$$;

-- 7b. Definir privilégios canônicos de um publicador + projeção imediata para motor legado M-0…M-12
CREATE OR REPLACE FUNCTION public.directory_set_publisher_privileges(
    p_publisher_id text,
    p_privilege_keys text[],
    p_projected_privileges jsonb,
    p_projected_sections jsonb,
    p_is_helper_only boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_pub record;
    v_valid_keys text[];
    v_now text := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    v_next_canon jsonb;
    v_next_data jsonb;
BEGIN
    IF NOT public.is_editor() THEN
        RAISE EXCEPTION 'Acesso negado: apenas editores ou administradores podem alterar privilégios.'
            USING ERRCODE = '42501';
    END IF;

    SELECT id, congregation_id, data INTO v_pub
    FROM public.publishers
    WHERE id = p_publisher_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Publicador "%" não encontrado.', p_publisher_id USING ERRCODE = 'P0002';
    END IF;

    SELECT COALESCE(array_agg(DISTINCT pc.key ORDER BY pc.key), ARRAY[]::text[])
    INTO v_valid_keys
    FROM unnest(COALESCE(p_privilege_keys, ARRAY[]::text[])) AS raw_k
    JOIN public.privilege_catalog pc ON pc.key = raw_k AND pc.is_active = true;

    PERFORM set_config('app.skip_mer_projection', 'on', true);

    DELETE FROM public.publisher_privileges
    WHERE publisher_id = p_publisher_id
      AND NOT (privilege_key = ANY(v_valid_keys));

    INSERT INTO public.publisher_privileges (congregation_id, publisher_id, privilege_key, source, granted_by)
    SELECT v_pub.congregation_id, p_publisher_id, k, 'manual', auth.uid()
    FROM unnest(v_valid_keys) AS k
    ON CONFLICT (publisher_id, privilege_key) DO UPDATE
    SET source = 'manual',
        granted_by = auth.uid(),
        granted_at = now();

    v_next_canon := COALESCE(v_pub.data->'canonicalProfile', jsonb_build_object(
        'contractVersion', '2026-11-27.01',
        'extendedPrivileges', '[]'::jsonb,
        'congregationRoles', '[]'::jsonb,
        'domainCapabilities', '[]'::jsonb
    ));
    v_next_canon := v_next_canon || jsonb_build_object(
        'extendedPrivileges', to_jsonb(v_valid_keys),
        'updatedAt', v_now
    );

    v_next_data := v_pub.data
        || jsonb_build_object(
            'privileges', p_projected_privileges,
            'privilegesBySection', p_projected_sections,
            'isHelperOnly', p_is_helper_only,
            'canonicalProfile', v_next_canon
        );

    UPDATE public.publishers
    SET data = v_next_data
    WHERE id = p_publisher_id;

    RETURN jsonb_build_object(
        'publisherId', p_publisher_id,
        'extendedPrivileges', to_jsonb(v_valid_keys),
        'updatedAt', v_now
    );
END;
$$;

-- 7c. Definir papéis congregacionais de um publicador + projeção da funcao primária
CREATE OR REPLACE FUNCTION public.directory_set_publisher_roles(
    p_publisher_id text,
    p_role_keys text[],
    p_primary_funcao text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_pub record;
    v_valid_keys text[];
    v_now text := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    v_next_canon jsonb;
    v_next_data jsonb;
BEGIN
    IF NOT public.is_editor() THEN
        RAISE EXCEPTION 'Acesso negado: apenas editores ou administradores podem alterar papéis congregacionais.'
            USING ERRCODE = '42501';
    END IF;

    SELECT id, congregation_id, data INTO v_pub
    FROM public.publishers
    WHERE id = p_publisher_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Publicador "%" não encontrado.', p_publisher_id USING ERRCODE = 'P0002';
    END IF;

    SELECT COALESCE(array_agg(DISTINCT rc.key ORDER BY rc.key), ARRAY[]::text[])
    INTO v_valid_keys
    FROM unnest(COALESCE(p_role_keys, ARRAY[]::text[])) AS raw_k
    JOIN public.congregation_role_catalog rc ON rc.key = raw_k AND rc.is_active = true;

    PERFORM set_config('app.skip_mer_projection', 'on', true);

    DELETE FROM public.publisher_congregation_roles
    WHERE publisher_id = p_publisher_id
      AND NOT (role_key = ANY(v_valid_keys));

    INSERT INTO public.publisher_congregation_roles (congregation_id, publisher_id, role_key, source, assigned_by)
    SELECT v_pub.congregation_id, p_publisher_id, k, 'manual', auth.uid()
    FROM unnest(v_valid_keys) AS k
    ON CONFLICT (publisher_id, role_key) DO UPDATE
    SET source = 'manual',
        assigned_by = auth.uid(),
        assigned_at = now();

    v_next_canon := COALESCE(v_pub.data->'canonicalProfile', jsonb_build_object(
        'contractVersion', '2026-11-27.01',
        'extendedPrivileges', '[]'::jsonb,
        'congregationRoles', '[]'::jsonb,
        'domainCapabilities', '[]'::jsonb
    ));
    v_next_canon := v_next_canon || jsonb_build_object(
        'congregationRoles', to_jsonb(v_valid_keys),
        'updatedAt', v_now
    );

    v_next_data := v_pub.data || jsonb_build_object(
        'funcao', p_primary_funcao,
        'canonicalProfile', v_next_canon
    );

    UPDATE public.publishers
    SET data = v_next_data
    WHERE id = p_publisher_id;

    RETURN jsonb_build_object(
        'publisherId', p_publisher_id,
        'congregationRoles', to_jsonb(v_valid_keys),
        'funcao', p_primary_funcao,
        'updatedAt', v_now
    );
END;
$$;

-- 7d. Definir capabilities de domínio (com verificação de Admin Técnico para governance.*)
CREATE OR REPLACE FUNCTION public.directory_set_publisher_capabilities(
    p_publisher_id text,
    p_capability_keys text[],
    p_source text DEFAULT 'manual_congregation'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_pub record;
    v_has_gov boolean := false;
    v_valid_keys text[];
    v_non_gov_keys text[];
    v_now text := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    v_next_canon jsonb;
BEGIN
    SELECT EXISTS (
        SELECT 1
        FROM unnest(COALESCE(p_capability_keys, ARRAY[]::text[])) AS k
        LEFT JOIN public.capability_catalog cc ON cc.key = k
        WHERE k LIKE 'governance.%' OR COALESCE(cc.is_technical_governance, false) = true
    ) INTO v_has_gov;

    IF v_has_gov OR p_source = 'manual_technical_admin' THEN
        IF NOT public.is_admin() THEN
            RAISE EXCEPTION 'Invariante V-6: apenas o Administrador Técnico pode conceder/alterar capabilities de governança.'
                USING ERRCODE = '42501';
        END IF;
    ELSE
        IF NOT public.is_editor() THEN
            RAISE EXCEPTION 'Acesso negado: apenas editores ou administradores podem alterar capabilities.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    SELECT id, congregation_id, data INTO v_pub
    FROM public.publishers
    WHERE id = p_publisher_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Publicador "%" não encontrado.', p_publisher_id USING ERRCODE = 'P0002';
    END IF;

    SELECT COALESCE(array_agg(DISTINCT cc.key ORDER BY cc.key), ARRAY[]::text[])
    INTO v_valid_keys
    FROM unnest(COALESCE(p_capability_keys, ARRAY[]::text[])) AS raw_k
    JOIN public.capability_catalog cc ON cc.key = raw_k AND cc.is_active = true;

    PERFORM set_config('app.skip_mer_projection', 'on', true);

    IF p_source = 'manual_technical_admin' THEN
        DELETE FROM public.publisher_capabilities
        WHERE publisher_id = p_publisher_id
          AND NOT (capability_key = ANY(v_valid_keys));
    ELSE
        DELETE FROM public.publisher_capabilities
        WHERE publisher_id = p_publisher_id
          AND source <> 'manual_technical_admin'
          AND NOT (capability_key = ANY(v_valid_keys));
    END IF;

    INSERT INTO public.publisher_capabilities (congregation_id, publisher_id, capability_key, source, granted_by)
    SELECT v_pub.congregation_id, p_publisher_id, k, p_source, auth.uid()
    FROM unnest(v_valid_keys) AS k
    ON CONFLICT (publisher_id, capability_key) DO UPDATE
    SET source = CASE
            WHEN public.publisher_capabilities.source = 'manual_technical_admin' AND EXCLUDED.source <> 'manual_technical_admin'
            THEN public.publisher_capabilities.source
            ELSE EXCLUDED.source
        END,
        granted_by = auth.uid(),
        granted_at = now();

    SELECT COALESCE(array_agg(pc.capability_key ORDER BY pc.capability_key), ARRAY[]::text[])
    INTO v_non_gov_keys
    FROM public.publisher_capabilities pc
    JOIN public.capability_catalog cc ON cc.key = pc.capability_key
    WHERE pc.publisher_id = p_publisher_id
      AND cc.is_technical_governance = false;

    v_next_canon := COALESCE(v_pub.data->'canonicalProfile', jsonb_build_object(
        'contractVersion', '2026-11-27.01',
        'extendedPrivileges', '[]'::jsonb,
        'congregationRoles', '[]'::jsonb,
        'domainCapabilities', '[]'::jsonb
    ));
    v_next_canon := v_next_canon || jsonb_build_object(
        'domainCapabilities', to_jsonb(v_non_gov_keys),
        'updatedAt', v_now
    );

    UPDATE public.publishers
    SET data = v_pub.data || jsonb_build_object('canonicalProfile', v_next_canon)
    WHERE id = p_publisher_id;

    RETURN jsonb_build_object(
        'publisherId', p_publisher_id,
        'capabilities', to_jsonb(v_valid_keys),
        'updatedAt', v_now
    );
END;
$$;

-- 7e. Definir grupo de campo de um publicador atomicamente
CREATE OR REPLACE FUNCTION public.directory_set_publisher_field_group(
    p_publisher_id text,
    p_field_group_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_pub record;
    v_group_name text := NULL;
    v_now text := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
    v_next_canon jsonb;
BEGIN
    IF NOT public.is_editor() THEN
        RAISE EXCEPTION 'Acesso negado: apenas editores ou administradores podem alterar grupo de campo.'
            USING ERRCODE = '42501';
    END IF;

    SELECT id, congregation_id, data INTO v_pub
    FROM public.publishers
    WHERE id = p_publisher_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Publicador "%" não encontrado.', p_publisher_id USING ERRCODE = 'P0002';
    END IF;

    IF p_field_group_id IS NOT NULL THEN
        SELECT fg.name INTO v_group_name
        FROM public.field_groups fg
        WHERE fg.id = p_field_group_id AND fg.congregation_id = v_pub.congregation_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Grupo de campo não encontrado para esta congregação.' USING ERRCODE = 'P0002';
        END IF;
    END IF;

    PERFORM set_config('app.skip_mer_projection', 'on', true);

    v_next_canon := COALESCE(v_pub.data->'canonicalProfile', jsonb_build_object(
        'contractVersion', '2026-11-27.01',
        'extendedPrivileges', '[]'::jsonb,
        'congregationRoles', '[]'::jsonb,
        'domainCapabilities', '[]'::jsonb
    ));
    v_next_canon := v_next_canon || jsonb_build_object(
        'fieldGroupName', v_group_name,
        'updatedAt', v_now
    );

    UPDATE public.publishers
    SET field_group_id = p_field_group_id,
        data = v_pub.data || jsonb_build_object('canonicalProfile', v_next_canon)
    WHERE id = p_publisher_id;

    RETURN jsonb_build_object(
        'publisherId', p_publisher_id,
        'fieldGroupId', p_field_group_id,
        'fieldGroupName', v_group_name,
        'updatedAt', v_now
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.directory_upsert_publisher(text, jsonb, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.directory_set_publisher_privileges(text, text[], jsonb, jsonb, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.directory_set_publisher_roles(text, text[], text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.directory_set_publisher_capabilities(text, text[], text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.directory_set_publisher_field_group(text, uuid) TO authenticated;

-- 8. RLS estrita nas tabelas M2
ALTER TABLE public.capability_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.publisher_capabilities ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS capability_catalog_select_auth ON public.capability_catalog;
CREATE POLICY capability_catalog_select_auth
    ON public.capability_catalog FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS capability_catalog_manage_admin ON public.capability_catalog;
CREATE POLICY capability_catalog_manage_admin
    ON public.capability_catalog FOR ALL
    TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS publisher_capabilities_select_scoped ON public.publisher_capabilities;
CREATE POLICY publisher_capabilities_select_scoped
    ON public.publisher_capabilities FOR SELECT
    TO authenticated
    USING (
        public.is_editor()
        OR EXISTS (
            SELECT 1 FROM public.profiles pr
            WHERE pr.id = auth.uid()
              AND pr.publisher_id = public.publisher_capabilities.publisher_id
        )
    );

DROP POLICY IF EXISTS publisher_capabilities_manage_editors ON public.publisher_capabilities;
CREATE POLICY publisher_capabilities_manage_editors
    ON public.publisher_capabilities FOR ALL
    TO authenticated
    USING (public.is_editor())
    WITH CHECK (public.is_editor());
