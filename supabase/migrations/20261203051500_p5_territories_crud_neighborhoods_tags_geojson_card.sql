-- ============================================================================
-- Fase 5 — Territórios Completo (CRUD Territórios/Bairros/Tags/Limites GeoJSON
--          & Dados Completos para Mapa Interativo e Cartão Visual Imprimível)
-- ============================================================================
-- Padrão: Expand-and-Bridge (100% ADITIVO — zero DROP, zero alteração no motor
--         M-0..M-12 e zero alteração na UI 1).
--
-- Alterações:
--   1. Coluna aditiva `tags text[]` em `public.territories`
--   2. 6 novas RPCs SECURITY DEFINER fail-closed:
--      - territory_list_catalog()
--      - territory_upsert_territory(...)
--      - territory_list_neighborhoods()
--      - territory_upsert_neighborhood(...)
--      - territory_list_congregation_boundaries()
--      - territory_upsert_congregation_boundary(...)
-- ============================================================================

ALTER TABLE public.territories
    ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT ARRAY[]::text[];

-- 1. CATÁLOGO COMPLETO DE TERRITÓRIOS (com descrição, map_url, tags, boundary_geojson e status S-13)
CREATE OR REPLACE FUNCTION public.territory_list_catalog()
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
       AND NOT public.has_effective_capability('territories.view')
       AND NOT public.has_effective_capability('territories.manage')
    THEN
        RAISE EXCEPTION 'Acesso negado ao catálogo completo de territórios.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(
        jsonb_agg(
            row_to_json(t)
            ORDER BY
                CASE WHEN t.number ~ '^\d+$' THEN lpad(t.number, 8, '0') ELSE t.number END ASC
        ),
        '[]'::jsonb
    )
    INTO v_rows
    FROM (
        SELECT
            ter.id,
            ter.number,
            ter.neighborhood_id,
            nb.name AS neighborhood_name,
            ter.kind,
            ter.description,
            ter.map_url,
            ter.tags,
            ter.boundary_geojson,
            ter.is_active,
            ter.last_worked_at,
            coalesce(vs.status, 'available') AS status,
            vs.checked_out_at,
            vs.due_at,
            vs.last_completed_at,
            pub.data ->> 'name' AS assignee_name,
            (
                SELECT count(*)::int FROM public.territory_addresses ta
                WHERE ta.territory_id = ter.id AND ta.do_not_call = true
            ) AS do_not_call_count
        FROM public.territories ter
        LEFT JOIN public.neighborhoods nb ON nb.id = ter.neighborhood_id
        LEFT JOIN public.v_territory_status vs ON vs.territory_id = ter.id
        LEFT JOIN public.publishers pub ON pub.id = vs.assignee_publisher_id
        WHERE ter.congregation_id = v_cong_id
    ) t;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

-- 2. CRIAR / ATUALIZAR TERRITÓRIO (incluindo bairro, tipo, limites/descrição, map_url, tags e GeoJSON)
CREATE OR REPLACE FUNCTION public.territory_upsert_territory(
    p_number text,
    p_neighborhood_id uuid DEFAULT NULL,
    p_kind text DEFAULT 'residential',
    p_description text DEFAULT NULL,
    p_map_url text DEFAULT NULL,
    p_tags text[] DEFAULT NULL,
    p_boundary_geojson jsonb DEFAULT NULL,
    p_is_active boolean DEFAULT true,
    p_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_clean_num text := trim(coalesce(p_number, ''));
    v_clean_tags text[];
    v_id uuid;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        PERFORM public.assert_capability('territories.manage', 'territory.upsertTerritory', coalesce(p_id::text, v_clean_num));
    END IF;

    IF v_clean_num = '' THEN
        RAISE EXCEPTION 'Número/código do território é obrigatório.' USING ERRCODE = '22023';
    END IF;

    IF coalesce(p_kind, 'residential') NOT IN ('residential', 'business', 'rural', 'phone', 'letter', 'other') THEN
        RAISE EXCEPTION 'Tipo de território inválido: %', p_kind USING ERRCODE = '22023';
    END IF;

    IF p_tags IS NOT NULL THEN
        SELECT coalesce(array_agg(DISTINCT trim(t) ORDER BY trim(t)), ARRAY[]::text[])
        INTO v_clean_tags
        FROM unnest(p_tags) AS t
        WHERE trim(coalesce(t, '')) <> '';
    END IF;

    IF p_id IS NOT NULL THEN
        UPDATE public.territories
        SET number = v_clean_num,
            neighborhood_id = p_neighborhood_id,
            kind = coalesce(p_kind, 'residential'),
            description = nullif(trim(coalesce(p_description, '')), ''),
            map_url = nullif(trim(coalesce(p_map_url, '')), ''),
            tags = coalesce(v_clean_tags, tags),
            boundary_geojson = CASE WHEN p_boundary_geojson IS NOT NULL THEN p_boundary_geojson ELSE boundary_geojson END,
            is_active = coalesce(p_is_active, true),
            updated_at = now()
        WHERE id = p_id AND congregation_id = v_cong_id
        RETURNING id INTO v_id;
    END IF;

    IF v_id IS NULL THEN
        SELECT id INTO v_id
        FROM public.territories
        WHERE congregation_id = v_cong_id AND lower(trim(number)) = lower(v_clean_num)
        LIMIT 1;

        IF v_id IS NOT NULL THEN
            UPDATE public.territories
            SET neighborhood_id = coalesce(p_neighborhood_id, neighborhood_id),
                kind = coalesce(p_kind, kind),
                description = coalesce(nullif(trim(coalesce(p_description, '')), ''), description),
                map_url = coalesce(nullif(trim(coalesce(p_map_url, '')), ''), map_url),
                tags = coalesce(v_clean_tags, tags),
                boundary_geojson = coalesce(p_boundary_geojson, boundary_geojson),
                is_active = coalesce(p_is_active, is_active),
                updated_at = now()
            WHERE id = v_id;
        ELSE
            INSERT INTO public.territories (
                congregation_id, number, neighborhood_id, kind, description,
                map_url, tags, boundary_geojson, is_active
            ) VALUES (
                v_cong_id,
                v_clean_num,
                p_neighborhood_id,
                coalesce(p_kind, 'residential'),
                nullif(trim(coalesce(p_description, '')), ''),
                nullif(trim(coalesce(p_map_url, '')), ''),
                coalesce(v_clean_tags, ARRAY[]::text[]),
                p_boundary_geojson,
                coalesce(p_is_active, true)
            )
            RETURNING id INTO v_id;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'id', v_id,
        'number', v_clean_num,
        'kind', coalesce(p_kind, 'residential'),
        'isActive', coalesce(p_is_active, true)
    );
END;
$function$;

-- 3. LISTAR BAIRROS (com contagem de territórios)
CREATE OR REPLACE FUNCTION public.territory_list_neighborhoods()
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
        RAISE EXCEPTION 'Autenticação obrigatória para listar bairros.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.name ASC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            nb.id,
            nb.name,
            nb.city,
            nb.notes,
            (
                SELECT count(*)::int FROM public.territories ter
                WHERE ter.neighborhood_id = nb.id AND ter.congregation_id = v_cong_id AND ter.is_active = true
            ) AS territory_count
        FROM public.neighborhoods nb
        WHERE nb.congregation_id = v_cong_id
    ) t;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

-- 4. CRIAR / ATUALIZAR BAIRRO
CREATE OR REPLACE FUNCTION public.territory_upsert_neighborhood(
    p_name text,
    p_city text DEFAULT NULL,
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
    v_clean_name text := trim(coalesce(p_name, ''));
    v_id uuid;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        PERFORM public.assert_capability('territories.manage', 'territory.upsertNeighborhood', v_cong_id::text);
    END IF;

    IF v_clean_name = '' THEN
        RAISE EXCEPTION 'Nome do bairro é obrigatório.' USING ERRCODE = '22023';
    END IF;

    IF p_id IS NOT NULL THEN
        UPDATE public.neighborhoods
        SET name = v_clean_name,
            city = nullif(trim(coalesce(p_city, '')), ''),
            notes = nullif(trim(coalesce(p_notes, '')), ''),
            updated_at = now()
        WHERE id = p_id AND congregation_id = v_cong_id
        RETURNING id INTO v_id;
    END IF;

    IF v_id IS NULL THEN
        SELECT id INTO v_id
        FROM public.neighborhoods
        WHERE congregation_id = v_cong_id AND lower(trim(name)) = lower(v_clean_name)
        LIMIT 1;

        IF v_id IS NOT NULL THEN
            UPDATE public.neighborhoods
            SET city = coalesce(nullif(trim(coalesce(p_city, '')), ''), city),
                notes = coalesce(nullif(trim(coalesce(p_notes, '')), ''), notes),
                updated_at = now()
            WHERE id = v_id;
        ELSE
            INSERT INTO public.neighborhoods (congregation_id, name, city, notes)
            VALUES (
                v_cong_id,
                v_clean_name,
                nullif(trim(coalesce(p_city, '')), ''),
                nullif(trim(coalesce(p_notes, '')), '')
            )
            RETURNING id INTO v_id;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'id', v_id,
        'name', v_clean_name,
        'city', nullif(trim(coalesce(p_city, '')), ''),
        'notes', nullif(trim(coalesce(p_notes, '')), '')
    );
END;
$function$;

-- 5. LISTAR LIMITES DA CONGREGAÇÃO (GeoJSON)
CREATE OR REPLACE FUNCTION public.territory_list_congregation_boundaries()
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
        RAISE EXCEPTION 'Autenticação obrigatória para listar limites da congregação.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.name ASC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT id, name, geojson, is_active, updated_at
        FROM public.congregation_boundaries
        WHERE congregation_id = v_cong_id
    ) t;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

-- 6. CRIAR / ATUALIZAR LIMITE DA CONGREGAÇÃO (GeoJSON)
CREATE OR REPLACE FUNCTION public.territory_upsert_congregation_boundary(
    p_name text,
    p_geojson jsonb,
    p_is_active boolean DEFAULT true,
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
        PERFORM public.assert_capability('territories.manage', 'territory.upsertBoundary', v_cong_id::text);
    END IF;

    IF v_clean_name = '' OR p_geojson IS NULL THEN
        RAISE EXCEPTION 'Nome e geometria GeoJSON do limite da congregação são obrigatórios.' USING ERRCODE = '22023';
    END IF;

    IF p_id IS NOT NULL THEN
        UPDATE public.congregation_boundaries
        SET name = v_clean_name,
            geojson = p_geojson,
            is_active = coalesce(p_is_active, true),
            updated_at = now()
        WHERE id = p_id AND congregation_id = v_cong_id
        RETURNING id INTO v_id;
    END IF;

    IF v_id IS NULL THEN
        INSERT INTO public.congregation_boundaries (congregation_id, name, geojson, is_active)
        VALUES (v_cong_id, v_clean_name, p_geojson, coalesce(p_is_active, true))
        RETURNING id INTO v_id;
    END IF;

    RETURN jsonb_build_object(
        'id', v_id,
        'name', v_clean_name,
        'isActive', coalesce(p_is_active, true)
    );
END;
$function$;

-- GRANTS EXPLÍCITOS
REVOKE ALL ON FUNCTION public.territory_list_catalog() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_list_catalog() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.territory_upsert_territory(text, uuid, text, text, text, text[], jsonb, boolean, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_upsert_territory(text, uuid, text, text, text, text[], jsonb, boolean, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.territory_list_neighborhoods() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_list_neighborhoods() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.territory_upsert_neighborhood(text, text, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_upsert_neighborhood(text, text, text, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.territory_list_congregation_boundaries() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_list_congregation_boundaries() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.territory_upsert_congregation_boundary(text, jsonb, boolean, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_upsert_congregation_boundary(text, jsonb, boolean, uuid) TO authenticated, service_role;
