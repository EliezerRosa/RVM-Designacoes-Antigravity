-- ============================================================================
-- Regra Universal de Territórios (Todas as UIs — UI 1, UI 2, UI 3, UI 4)
--
-- Política canônica:
-- 1. Qualquer publicador autenticado (independente do nível) pode VER os
--    territórios (`territory_list_available`, `territory_list_my_records`).
-- 2. SOMENTE publicadores autorizados a liderar saída de campo
--    (`field.conduct_meeting`), Servos Ministeriais, Anciãos ou o Servo de
--    Territórios/Admin (`territories.manage`) podem SOLICITAR território
--    (`territory_request` / capability `territories.request`).
-- 3. SOMENTE o Servo de Territórios / Admin (`territories.manage`) pode
--    aprovar/rejeitar pedidos (liberando o território pedido OU outro via
--    `p_territory_id`), designar (`territory_checkout`) e gerar o Registro
--    S-13 congregacional completo (`territory_get_s13`).
--
-- 100% aditivo e reversível (zero DROP).
-- Rollback: restaurar definições anteriores de `territory_request`,
-- `territory_get_s13`, `has_effective_capability` e `get_my_effective_capabilities`.
-- ============================================================================

-- 1. Registrar capability canônica `territories.request` no catálogo
INSERT INTO public.capability_catalog (key, label, is_technical_governance)
VALUES (
    'territories.request',
    'Solicitar Territórios ao Servo de Territórios',
    false
)
ON CONFLICT (key) DO UPDATE
SET label = EXCLUDED.label,
    is_technical_governance = EXCLUDED.is_technical_governance,
    is_active = true;

-- 2. Função determinística única: quem pode solicitar território
CREATE OR REPLACE FUNCTION public.territory_actor_can_request(p_publisher_id text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_pub_id text := p_publisher_id;
    v_has boolean := false;
BEGIN
    IF current_user IN ('postgres', 'service_role', 'supabase_admin') THEN
        RETURN true;
    END IF;

    IF public.is_admin() OR public.territory_actor_is_manager() THEN
        RETURN true;
    END IF;

    IF v_pub_id IS NULL THEN
        SELECT publisher_id INTO v_pub_id
        FROM public.profiles
        WHERE id = auth.uid()
        LIMIT 1;
    END IF;

    IF v_pub_id IS NULL THEN
        RETURN false;
    END IF;

    -- Regra universal: Anciãos, Servos Ministeriais, dirigentes de saída de campo (`field.conduct_meeting`)
    -- ou portadores explícitos de `territories.request` / `territories.manage`.
    SELECT (
        EXISTS (
            SELECT 1
            FROM public.publishers p
            WHERE p.id = v_pub_id
              AND (
                  p.data ->> 'condition' IN ('Ancião', 'Servo Ministerial')
                  OR COALESCE((p.data -> 'extendedPrivileges' ->> 'field.conduct_meeting')::boolean, false) = true
              )
        )
        OR EXISTS (
            SELECT 1
            FROM public.publisher_privileges pp
            WHERE pp.publisher_id = v_pub_id
              AND pp.privilege_key = 'field.conduct_meeting'
        )
        OR EXISTS (
            SELECT 1
            FROM public.publisher_capabilities pc
            WHERE pc.publisher_id = v_pub_id
              AND pc.capability_key IN ('territories.request', 'territories.manage')
        )
    )
    INTO v_has;

    RETURN COALESCE(v_has, false);
END;
$function$;

REVOKE ALL ON FUNCTION public.territory_actor_can_request(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_actor_can_request(text) TO authenticated, service_role;

-- 3. Propagar derivação automática de `territories.request` em `has_effective_capability`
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

    IF p_capability = 'territories.request' AND public.territory_actor_can_request(v_profile.publisher_id) THEN
        RETURN true;
    END IF;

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

-- 4. Propagar derivação automática de `territories.request` em `get_my_effective_capabilities` (UI 1/2/3/4)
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

        IF public.territory_actor_can_request(v_profile.publisher_id)
           AND NOT ('territories.request' = ANY(v_caps))
        THEN
            SELECT COALESCE(array_agg(x ORDER BY x), ARRAY[]::text[])
            INTO v_caps
            FROM unnest(array_append(v_caps, 'territories.request')) AS x;
        END IF;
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

-- 5. Endurecer `territory_request` com a regra universal (fail-closed)
CREATE OR REPLACE FUNCTION public.territory_request(
    p_territory_id uuid DEFAULT NULL,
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
    v_number text;
    v_id uuid;
BEGIN
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;
    IF v_actor_pub IS NULL THEN
        RAISE EXCEPTION 'Perfil sem publicador vinculado para solicitar território.' USING ERRCODE = '42501';
    END IF;

    IF NOT public.territory_actor_can_request(v_actor_pub) THEN
        RAISE EXCEPTION 'Apenas dirigentes de saída de campo, Servos Ministeriais, Anciãos ou o Servo de Territórios podem solicitar territórios.'
            USING ERRCODE = '42501';
    END IF;

    IF p_territory_id IS NOT NULL THEN
        SELECT number INTO v_number FROM public.territories
        WHERE id = p_territory_id AND is_active = true;
        IF v_number IS NULL THEN
            RAISE EXCEPTION 'Território não encontrado ou inativo.' USING ERRCODE = 'P0002';
        END IF;
        IF EXISTS (
            SELECT 1 FROM public.territory_records
            WHERE territory_id = p_territory_id AND returned_at IS NULL
        ) THEN
            RAISE EXCEPTION 'O território % já está designado no momento.', v_number USING ERRCODE = '23505';
        END IF;
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.territory_requests
        WHERE publisher_id = v_actor_pub
          AND status = 'pending'
          AND territory_id IS NOT DISTINCT FROM p_territory_id
    ) THEN
        RAISE EXCEPTION 'Você já possui um pedido pendente para este território.' USING ERRCODE = '23505';
    END IF;

    INSERT INTO public.territory_requests (congregation_id, territory_id, publisher_id, notes)
    VALUES (v_cong_id, p_territory_id, v_actor_pub, p_notes)
    RETURNING id INTO v_id;

    RETURN jsonb_build_object(
        'id', v_id,
        'territory_id', p_territory_id,
        'territory_number', v_number,
        'publisher_id', v_actor_pub,
        'status', 'pending'
    );
END;
$function$;

-- 6. Restringir Registro S-13 congregacional completo ao Servo de Territórios / Admin
CREATE OR REPLACE FUNCTION public.territory_get_s13(
    p_service_year integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_year integer;
    v_start date;
    v_end date;
    v_rows jsonb;
    v_summary jsonb;
BEGIN
    IF NOT public.territory_actor_is_manager() THEN
        RAISE EXCEPTION 'Apenas o Servo de Territórios ou administradores podem consultar o Registro S-13 completo.'
            USING ERRCODE = '42501';
    END IF;

    v_year := coalesce(
        p_service_year,
        CASE WHEN extract(month FROM current_date) >= 9
             THEN extract(year FROM current_date)::int + 1
             ELSE extract(year FROM current_date)::int END
    );
    v_start := make_date(v_year - 1, 9, 1);
    v_end := make_date(v_year, 8, 31);

    SELECT coalesce(jsonb_agg(row_to_json(x) ORDER BY x.number_sort NULLS LAST, x.number), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            t.id AS territory_id,
            t.number,
            NULLIF(regexp_replace(t.number, '\D', '', 'g'), '')::int AS number_sort,
            n.name AS neighborhood_name,
            (
                SELECT coalesce(jsonb_agg(jsonb_build_object(
                    'record_id', r.id,
                    'publisher_id', r.publisher_id,
                    'publisher_name', p.data ->> 'name',
                    'checked_out_at', r.checked_out_at,
                    'due_at', r.due_at,
                    'returned_at', r.returned_at,
                    'is_campaign', r.is_campaign
                ) ORDER BY r.checked_out_at ASC), '[]'::jsonb)
                FROM public.territory_records r
                LEFT JOIN public.publishers p ON p.id = r.publisher_id
                WHERE r.territory_id = t.id
                  AND r.checked_out_at <= v_end
                  AND (r.returned_at IS NULL OR r.returned_at >= v_start)
            ) AS entries
        FROM public.territories t
        LEFT JOIN public.neighborhoods n ON n.id = t.neighborhood_id
        WHERE t.congregation_id = v_cong_id AND t.is_active = true
    ) x;

    SELECT jsonb_build_object(
        'service_year', v_year,
        'period_start', v_start,
        'period_end', v_end,
        'total_territories', (SELECT count(*) FROM public.territories WHERE congregation_id = v_cong_id AND is_active = true),
        'checked_out_now', (SELECT count(*) FROM public.territory_records WHERE congregation_id = v_cong_id AND returned_at IS NULL),
        'overdue_now', (SELECT count(*) FROM public.territory_records WHERE congregation_id = v_cong_id AND returned_at IS NULL AND due_at < current_date),
        'completed_in_year', (SELECT count(*) FROM public.territory_records WHERE congregation_id = v_cong_id AND returned_at BETWEEN v_start AND v_end)
    ) INTO v_summary;

    RETURN jsonb_build_object('summary', v_summary, 'rows', v_rows);
END;
$function$;
