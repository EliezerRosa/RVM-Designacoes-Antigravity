-- ============================================================================
-- Onda 0 (Roadmap v2 / V-7 & V-8): Portão Único de Micro-Funções Atômicas DAV
-- & Concessão em 2 Níveis para Todas as UIs (`governance.ui.*`).
--
-- 100% ADITIVO (Expand-and-Bridge):
-- - Zero alteração em tabelas legadas ou no motor M-0…M-12.
-- - Adiciona 4 capabilities técnicas de entrada por UI (`governance.ui.*`),
--   automaticamente protegidas pela trava dura SQL V-6 (`42501`).
-- - Cria `has_effective_capability()` e `assert_capability()` como guarda
--   fail-closed única para todas as RPCs das Ondas 0–5.
-- - Cria RPCs soberanas `governance_set_ui_access()` e `governance_list_ui_access()`.
-- ============================================================================

-- 1. Inserir os 4 Portões de Entrada por UI no catálogo canônico (28 -> 32 chaves)
INSERT INTO public.capability_catalog (key, label, is_technical_governance)
VALUES
    ('governance.ui.classic_rvm', 'Acesso de Entrada — UI 1 Console Original RVM', true),
    ('governance.ui.conversa', 'Acesso de Entrada — UI 2 Conversa RVM', true),
    ('governance.ui.mobile', 'Acesso de Entrada — UI 3 Experiência Celular Android', true),
    ('governance.ui.desktop_suite', 'Acesso de Entrada — UI 4 Console Desktop Modular', true)
ON CONFLICT (key) DO UPDATE
SET label = EXCLUDED.label,
    is_technical_governance = EXCLUDED.is_technical_governance;

-- 2. Função de leitura O(1) para verificar se o usuário autenticado possui uma capability efetiva
CREATE OR REPLACE FUNCTION public.has_effective_capability(p_capability text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_profile record;
    v_has boolean := false;
BEGIN
    IF v_uid IS NULL OR p_capability IS NULL OR length(trim(p_capability)) = 0 THEN
        RETURN false;
    END IF;

    SELECT id, publisher_id, role
    INTO v_profile
    FROM public.profiles
    WHERE id = v_uid
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    -- Admin Técnico possui todas as capabilities ativas do catálogo
    IF v_profile.role = 'admin' THEN
        RETURN EXISTS (
            SELECT 1
            FROM public.capability_catalog cc
            WHERE cc.key = p_capability
              AND cc.is_active = true
        );
    END IF;

    IF v_profile.publisher_id IS NULL THEN
        RETURN false;
    END IF;

    -- Alias retrocompatível: quem recebeu `governance.console` manual também satisfaz `governance.ui.classic_rvm`
    SELECT EXISTS (
        SELECT 1
        FROM public.publisher_capabilities pc
        JOIN public.capability_catalog cc
          ON cc.key = pc.capability_key
         AND cc.is_active = true
        WHERE pc.publisher_id = v_profile.publisher_id
          AND (
              pc.capability_key = p_capability
              OR (p_capability = 'governance.ui.classic_rvm' AND pc.capability_key = 'governance.console')
          )
          AND (cc.is_technical_governance = false OR pc.source = 'manual_technical_admin')
    )
    INTO v_has;

    RETURN COALESCE(v_has, false);
END;
$$;

GRANT EXECUTE ON FUNCTION public.has_effective_capability(text) TO authenticated;

-- 3. Guarda Fail-Closed Única para Micro-Funções Atômicas DAV (`assert_capability`)
--    Valida: autenticação + capability (ou 'self') + escopo ('self_only' | 'group_only' | 'congregation' | 'technical_admin')
--    + fronteira de congregação/grupo + trava dura V-6 para `governance.*`.
CREATE OR REPLACE FUNCTION public.assert_capability(
    p_capability text,
    p_scope text DEFAULT 'congregation',
    p_target_publisher_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_profile record;
    v_actor_cong uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_group uuid := NULL;
    v_target_cong uuid := NULL;
    v_target_group uuid := NULL;
    v_is_tech boolean := false;
    v_norm_scope text := COALESCE(NULLIF(trim(p_scope), ''), 'congregation');
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Autenticação obrigatória para executar esta operação.'
            USING ERRCODE = '42501';
    END IF;

    IF v_norm_scope NOT IN ('self_only', 'group_only', 'congregation', 'technical_admin') THEN
        RAISE EXCEPTION 'Escopo de autorização inválido: %.', v_norm_scope
            USING ERRCODE = '22023';
    END IF;

    SELECT id, publisher_id, role
    INTO v_profile
    FROM public.profiles
    WHERE id = v_uid
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Perfil autenticado não localizado.'
            USING ERRCODE = '42501';
    END IF;

    IF v_profile.publisher_id IS NOT NULL THEN
        SELECT COALESCE(p.congregation_id, v_actor_cong), p.field_group_id
        INTO v_actor_cong, v_actor_group
        FROM public.publishers p
        WHERE p.id = v_profile.publisher_id;
    END IF;

    -- Admin Técnico tem passagem integral (respeitando catálogo ativo)
    IF v_profile.role = 'admin' THEN
        RETURN jsonb_build_object(
            'authorized', true,
            'isAdmin', true,
            'profileId', v_profile.id,
            'actorPublisherId', v_profile.publisher_id,
            'congregationId', v_actor_cong,
            'fieldGroupId', v_actor_group,
            'scope', v_norm_scope
        );
    END IF;

    -- Escopo `self_only`: qualquer usuário autenticado agindo apenas sobre si mesmo
    IF v_norm_scope = 'self_only' THEN
        IF v_profile.publisher_id IS NULL THEN
            RAISE EXCEPTION 'Perfil sem publicador vinculado para operação pessoal.'
                USING ERRCODE = '42501';
        END IF;
        IF p_target_publisher_id IS NOT NULL AND p_target_publisher_id <> v_profile.publisher_id THEN
            RAISE EXCEPTION 'Acesso negado: esta operação permite atuar apenas sobre o próprio cadastro.'
                USING ERRCODE = '42501';
        END IF;
        IF p_capability IS NOT NULL AND p_capability <> 'self' AND NOT public.has_effective_capability(p_capability) THEN
            RAISE EXCEPTION 'Permissão insuficiente: requer capability "%".', p_capability
                USING ERRCODE = '42501';
        END IF;

        RETURN jsonb_build_object(
            'authorized', true,
            'isAdmin', false,
            'profileId', v_profile.id,
            'actorPublisherId', v_profile.publisher_id,
            'congregationId', v_actor_cong,
            'fieldGroupId', v_actor_group,
            'scope', v_norm_scope
        );
    END IF;

    -- Demais escopos exigem capability explícita
    IF p_capability IS NULL OR length(trim(p_capability)) = 0 THEN
        RAISE EXCEPTION 'Capability obrigatória para o escopo "%".', v_norm_scope
            USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(cc.is_technical_governance, false)
    INTO v_is_tech
    FROM public.capability_catalog cc
    WHERE cc.key = p_capability;

    IF v_norm_scope = 'technical_admin' OR v_is_tech OR p_capability LIKE 'governance.%' THEN
        IF NOT public.has_effective_capability(p_capability) THEN
            RAISE EXCEPTION 'Invariante V-6: requer concessão técnica explícita para "%".', p_capability
                USING ERRCODE = '42501';
        END IF;
    ELSE
        IF NOT public.has_effective_capability(p_capability) THEN
            RAISE EXCEPTION 'Permissão insuficiente: requer capability "%".', p_capability
                USING ERRCODE = '42501';
        END IF;
    END IF;

    -- Validação de fronteira de grupo / congregação quando houver publicador alvo
    IF p_target_publisher_id IS NOT NULL THEN
        SELECT p.congregation_id, p.field_group_id
        INTO v_target_cong, v_target_group
        FROM public.publishers p
        WHERE p.id = p_target_publisher_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Publicador alvo "%" não encontrado.', p_target_publisher_id
                USING ERRCODE = 'P0002';
        END IF;

        IF v_target_cong IS DISTINCT FROM v_actor_cong THEN
            RAISE EXCEPTION 'Acesso negado: publicador pertence a outra congregação.'
                USING ERRCODE = '42501';
        END IF;

        IF v_norm_scope = 'group_only' THEN
            IF v_actor_group IS NULL OR v_target_group IS DISTINCT FROM v_actor_group THEN
                RAISE EXCEPTION 'Acesso negado: operação restrita ao próprio grupo de campo.'
                    USING ERRCODE = '42501';
            END IF;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'authorized', true,
        'isAdmin', false,
        'profileId', v_profile.id,
        'actorPublisherId', v_profile.publisher_id,
        'congregationId', v_actor_cong,
        'fieldGroupId', v_actor_group,
        'scope', v_norm_scope
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.assert_capability(text, text, text) TO authenticated;

-- 4. RPC Soberana para Admin Técnico conceder ou revogar entrada em qualquer UI (`governance.ui.*`)
CREATE OR REPLACE FUNCTION public.governance_set_ui_access(
    p_publisher_id text,
    p_ui_capability text,
    p_grant boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_pub record;
    v_now timestamptz := now();
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Invariante V-6: apenas o Administrador Técnico pode conceder ou revogar acesso às UIs.'
            USING ERRCODE = '42501';
    END IF;

    IF p_ui_capability NOT IN (
        'governance.ui.classic_rvm',
        'governance.ui.conversa',
        'governance.ui.mobile',
        'governance.ui.desktop_suite'
    ) THEN
        RAISE EXCEPTION 'Capability de UI inválida: "%".', p_ui_capability
            USING ERRCODE = '22023';
    END IF;

    SELECT id, congregation_id, COALESCE(data->>'name', id) AS name
    INTO v_pub
    FROM public.publishers
    WHERE id = p_publisher_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Publicador "%" não encontrado.', p_publisher_id
            USING ERRCODE = 'P0002';
    END IF;

    IF COALESCE(p_grant, true) THEN
        INSERT INTO public.publisher_capabilities (
            congregation_id, publisher_id, capability_key, source, granted_by, granted_at
        )
        VALUES (
            v_pub.congregation_id, p_publisher_id, p_ui_capability, 'manual_technical_admin', auth.uid(), v_now
        )
        ON CONFLICT (publisher_id, capability_key) DO UPDATE
        SET source = 'manual_technical_admin',
            granted_by = auth.uid(),
            granted_at = v_now;
    ELSE
        DELETE FROM public.publisher_capabilities
        WHERE publisher_id = p_publisher_id
          AND capability_key = p_ui_capability;
    END IF;

    RETURN jsonb_build_object(
        'publisherId', p_publisher_id,
        'publisherName', v_pub.name,
        'uiCapability', p_ui_capability,
        'granted', COALESCE(p_grant, true),
        'updatedAt', v_now
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.governance_set_ui_access(text, text, boolean) TO authenticated;

-- 5. RPC Soberana para Admin Técnico listar acessos concedidos às 4 UIs
CREATE OR REPLACE FUNCTION public.governance_list_ui_access()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_rows jsonb := '[]'::jsonb;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Acesso negado: apenas o Administrador Técnico pode listar acessos de UI.'
            USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'publisherId', pc.publisher_id,
                'publisherName', COALESCE(p.data->>'name', pc.publisher_id),
                'uiCapability', pc.capability_key,
                'source', pc.source,
                'grantedBy', pc.granted_by,
                'grantedAt', pc.granted_at
            )
            ORDER BY COALESCE(p.data->>'name', pc.publisher_id), pc.capability_key
        ),
        '[]'::jsonb
    )
    INTO v_rows
    FROM public.publisher_capabilities pc
    JOIN public.publishers p ON p.id = pc.publisher_id
    WHERE pc.capability_key LIKE 'governance.ui.%'
       OR pc.capability_key = 'governance.console';

    RETURN v_rows;
END;
$$;

GRANT EXECUTE ON FUNCTION public.governance_list_ui_access() TO authenticated;
