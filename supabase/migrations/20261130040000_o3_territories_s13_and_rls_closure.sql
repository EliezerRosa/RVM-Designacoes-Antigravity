-- ============================================================================
-- Onda 3 (M7) — Territórios S-13, Pedidos, Endereços "Não Visitar", Visitas,
--               Fronteiras da Congregação & Fechamento de RLS do ecossistema
-- ============================================================================
-- Padrão: Expand-and-Bridge (aditivo nas tabelas novas; UI 1 preserva leitura e
-- os administradores preservam escrita direta em `territories`/`neighborhoods`).
--
-- 1. Fechamento de RLS (substitui as políticas permissivas `USING (true)` herdadas):
--      neighborhoods, territories, territory_assignments, blocks, houses, visits
--      → leitura apenas autenticada; escrita somente Admin Técnico ou `territories.manage`.
-- 2. Expansão aditiva: `territories` (+congregation_id, is_active, kind, boundary_geojson)
--    e `neighborhoods` (+congregation_id).
-- 3. Tabelas novas (multi-congregação, RLS estrita):
--      territory_records (S-13, prazo padrão 120 dias, OVERDUE derivado),
--      territory_requests, territory_addresses (do_not_call), address_visits,
--      congregation_boundaries (GeoJSON).
-- 4. View `v_territory_status` (security_invoker).
-- 5. RPCs SECURITY DEFINER (fail-closed):
--      territory_list_available, territory_list_my_records, territory_request,
--      territory_list_requests, territory_decide_request, territory_checkout,
--      territory_return, territory_list_addresses, territory_mark_do_not_call,
--      territory_record_visit, territory_get_s13.
--
-- Rollback:
--   (1) DROP das funções territory_* listadas acima e da view v_territory_status;
--   (2) DROP das tabelas territory_records, territory_requests, territory_addresses,
--       address_visits e congregation_boundaries (dados novos do M7);
--   (3) recriar, se necessário, as políticas anteriores
--       "Allow all public public.<tabela>" FOR ALL USING (true) WITH CHECK (true)
--       nas 6 tabelas legadas. As colunas aditivas podem permanecer sem efeito.
-- ============================================================================

-- ============================================================================
-- 1. FECHAMENTO DE RLS DO ECOSSISTEMA LEGADO DE TERRITÓRIOS
-- ============================================================================
ALTER TABLE public.neighborhoods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.territories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.territory_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.houses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all public public.neighborhoods" ON public.neighborhoods;
DROP POLICY IF EXISTS "Allow all public public.territories" ON public.territories;
DROP POLICY IF EXISTS "Allow all public public.territory_assignments" ON public.territory_assignments;
DROP POLICY IF EXISTS "Allow all public public.blocks" ON public.blocks;
DROP POLICY IF EXISTS "Allow all public public.houses" ON public.houses;
DROP POLICY IF EXISTS "Allow all public public.visits" ON public.visits;

-- neighborhoods
DROP POLICY IF EXISTS neighborhoods_select ON public.neighborhoods;
CREATE POLICY neighborhoods_select ON public.neighborhoods
    FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS neighborhoods_write ON public.neighborhoods;
CREATE POLICY neighborhoods_write ON public.neighborhoods
    FOR ALL TO authenticated
    USING (public.is_admin() OR public.has_effective_capability('territories.manage'))
    WITH CHECK (public.is_admin() OR public.has_effective_capability('territories.manage'));

-- territories
DROP POLICY IF EXISTS territories_select ON public.territories;
CREATE POLICY territories_select ON public.territories
    FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS territories_write ON public.territories;
CREATE POLICY territories_write ON public.territories
    FOR ALL TO authenticated
    USING (public.is_admin() OR public.has_effective_capability('territories.manage'))
    WITH CHECK (public.is_admin() OR public.has_effective_capability('territories.manage'));

-- territory_assignments (legado)
DROP POLICY IF EXISTS territory_assignments_select ON public.territory_assignments;
CREATE POLICY territory_assignments_select ON public.territory_assignments
    FOR SELECT TO authenticated USING (
        public.is_admin()
        OR public.has_effective_capability('territories.view')
        OR public.has_effective_capability('territories.manage')
        OR publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    );
DROP POLICY IF EXISTS territory_assignments_write ON public.territory_assignments;
CREATE POLICY territory_assignments_write ON public.territory_assignments
    FOR ALL TO authenticated
    USING (public.is_admin() OR public.has_effective_capability('territories.manage'))
    WITH CHECK (public.is_admin() OR public.has_effective_capability('territories.manage'));

-- blocks / houses / visits (legado)
DROP POLICY IF EXISTS blocks_select ON public.blocks;
CREATE POLICY blocks_select ON public.blocks
    FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS blocks_write ON public.blocks;
CREATE POLICY blocks_write ON public.blocks
    FOR ALL TO authenticated
    USING (public.is_admin() OR public.has_effective_capability('territories.manage'))
    WITH CHECK (public.is_admin() OR public.has_effective_capability('territories.manage'));

DROP POLICY IF EXISTS houses_select ON public.houses;
CREATE POLICY houses_select ON public.houses
    FOR SELECT TO authenticated USING (
        public.is_admin()
        OR public.has_effective_capability('territories.view')
        OR public.has_effective_capability('territories.manage')
    );
DROP POLICY IF EXISTS houses_write ON public.houses;
CREATE POLICY houses_write ON public.houses
    FOR ALL TO authenticated
    USING (public.is_admin() OR public.has_effective_capability('territories.manage'))
    WITH CHECK (public.is_admin() OR public.has_effective_capability('territories.manage'));

DROP POLICY IF EXISTS visits_select ON public.visits;
CREATE POLICY visits_select ON public.visits
    FOR SELECT TO authenticated USING (
        public.is_admin()
        OR public.has_effective_capability('territories.manage')
        OR publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    );
DROP POLICY IF EXISTS visits_write ON public.visits;
CREATE POLICY visits_write ON public.visits
    FOR ALL TO authenticated
    USING (public.is_admin() OR public.has_effective_capability('territories.manage'))
    WITH CHECK (public.is_admin() OR public.has_effective_capability('territories.manage'));

-- ============================================================================
-- 2. EXPANSÃO ADITIVA DE territories / neighborhoods
-- ============================================================================
ALTER TABLE public.neighborhoods
    ADD COLUMN IF NOT EXISTS congregation_id uuid NOT NULL
        DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid REFERENCES public.congregations(id);

ALTER TABLE public.territories
    ADD COLUMN IF NOT EXISTS congregation_id uuid NOT NULL
        DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid REFERENCES public.congregations(id),
    ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'residential',
    ADD COLUMN IF NOT EXISTS boundary_geojson jsonb;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_territories_kind'
    ) THEN
        ALTER TABLE public.territories
            ADD CONSTRAINT chk_territories_kind
            CHECK (kind IN ('residential', 'business', 'rural', 'phone', 'letter', 'other'));
    END IF;
END $$;

-- ============================================================================
-- 3. TABELAS NOVAS DO M7
-- ============================================================================

-- 3.1 Registros S-13 (designação de território com prazo e devolução)
CREATE TABLE IF NOT EXISTS public.territory_records (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    territory_id uuid NOT NULL REFERENCES public.territories(id) ON DELETE CASCADE,
    publisher_id text REFERENCES public.publishers(id) ON DELETE SET NULL,
    checked_out_at date NOT NULL DEFAULT current_date,
    due_at date NOT NULL,
    returned_at date,
    completed boolean NOT NULL DEFAULT false,
    is_campaign boolean NOT NULL DEFAULT false,
    source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'request', 'migration')),
    request_id uuid,
    notes text,
    created_by text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_territory_records_due CHECK (due_at >= checked_out_at),
    CONSTRAINT chk_territory_records_return CHECK (returned_at IS NULL OR returned_at >= checked_out_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_territory_records_open
    ON public.territory_records (territory_id)
    WHERE returned_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_territory_records_publisher
    ON public.territory_records (publisher_id, returned_at);

CREATE INDEX IF NOT EXISTS idx_territory_records_dates
    ON public.territory_records (congregation_id, checked_out_at, returned_at);

-- Ponte retrocompatível: importa designações legadas (se houver) sem duplicar
INSERT INTO public.territory_records (
    territory_id, publisher_id, checked_out_at, due_at, returned_at, completed, source, notes
)
SELECT
    ta.territory_id,
    ta.publisher_id,
    ta.assigned_at,
    ta.assigned_at + 120,
    ta.returned_at,
    ta.returned_at IS NOT NULL,
    'migration',
    'Importado de territory_assignments'
FROM public.territory_assignments ta
WHERE ta.assigned_at IS NOT NULL
  AND (ta.returned_at IS NULL OR ta.returned_at >= ta.assigned_at)
  AND NOT EXISTS (
      SELECT 1 FROM public.territory_records tr
      WHERE tr.territory_id = ta.territory_id
        AND tr.checked_out_at = ta.assigned_at
        AND tr.publisher_id IS NOT DISTINCT FROM ta.publisher_id
  )
  AND (
      ta.returned_at IS NOT NULL
      OR NOT EXISTS (
          SELECT 1 FROM public.territory_records tr2
          WHERE tr2.territory_id = ta.territory_id AND tr2.returned_at IS NULL
      )
  );

-- 3.2 Pedidos de Território
CREATE TABLE IF NOT EXISTS public.territory_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    territory_id uuid REFERENCES public.territories(id) ON DELETE SET NULL,
    publisher_id text NOT NULL REFERENCES public.publishers(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
    notes text,
    requested_at timestamptz NOT NULL DEFAULT now(),
    decided_at timestamptz,
    decided_by text,
    decision_notes text,
    record_id uuid REFERENCES public.territory_records(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_territory_requests_pending
    ON public.territory_requests (
        publisher_id,
        coalesce(territory_id, '00000000-0000-0000-0000-000000000000'::uuid)
    )
    WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_territory_requests_status
    ON public.territory_requests (congregation_id, status, requested_at);

-- 3.3 Endereços (com marcação "Não Visitar")
CREATE TABLE IF NOT EXISTS public.territory_addresses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    territory_id uuid NOT NULL REFERENCES public.territories(id) ON DELETE CASCADE,
    street text NOT NULL,
    house_number text,
    complement text,
    latitude numeric(9, 6),
    longitude numeric(9, 6),
    do_not_call boolean NOT NULL DEFAULT false,
    do_not_call_since date,
    do_not_call_reason text,
    do_not_call_review_at date,
    notes text,
    created_by text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_territory_addresses_identity
    ON public.territory_addresses (
        territory_id,
        lower(trim(street)),
        coalesce(lower(trim(house_number)), ''),
        coalesce(lower(trim(complement)), '')
    );

CREATE INDEX IF NOT EXISTS idx_territory_addresses_dnc
    ON public.territory_addresses (territory_id)
    WHERE do_not_call = true;

-- 3.4 Visitas por endereço
CREATE TABLE IF NOT EXISTS public.address_visits (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    address_id uuid NOT NULL REFERENCES public.territory_addresses(id) ON DELETE CASCADE,
    territory_id uuid NOT NULL REFERENCES public.territories(id) ON DELETE CASCADE,
    publisher_id text REFERENCES public.publishers(id) ON DELETE SET NULL,
    visited_at timestamptz NOT NULL DEFAULT now(),
    result text NOT NULL
        CHECK (result IN ('not_home', 'contacted', 'return_visit', 'bible_study', 'literature_left', 'do_not_call', 'other')),
    notes text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_address_visits_address
    ON public.address_visits (address_id, visited_at DESC);

-- 3.5 Fronteiras da Congregação (GeoJSON)
CREATE TABLE IF NOT EXISTS public.congregation_boundaries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id),
    name text NOT NULL,
    geojson jsonb NOT NULL CHECK (jsonb_typeof(geojson) = 'object'),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- RLS das tabelas novas
ALTER TABLE public.territory_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.territory_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.territory_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.address_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.congregation_boundaries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS territory_records_select ON public.territory_records;
CREATE POLICY territory_records_select ON public.territory_records
    FOR SELECT TO authenticated USING (
        public.is_admin()
        OR public.has_effective_capability('territories.view')
        OR public.has_effective_capability('territories.manage')
        OR publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    );
DROP POLICY IF EXISTS territory_records_write ON public.territory_records;
CREATE POLICY territory_records_write ON public.territory_records
    FOR ALL TO authenticated
    USING (public.is_admin() OR public.has_effective_capability('territories.manage'))
    WITH CHECK (public.is_admin() OR public.has_effective_capability('territories.manage'));

DROP POLICY IF EXISTS territory_requests_select ON public.territory_requests;
CREATE POLICY territory_requests_select ON public.territory_requests
    FOR SELECT TO authenticated USING (
        public.is_admin()
        OR public.has_effective_capability('territories.manage')
        OR publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    );
DROP POLICY IF EXISTS territory_requests_write ON public.territory_requests;
CREATE POLICY territory_requests_write ON public.territory_requests
    FOR ALL TO authenticated
    USING (public.is_admin() OR public.has_effective_capability('territories.manage'))
    WITH CHECK (public.is_admin() OR public.has_effective_capability('territories.manage'));

DROP POLICY IF EXISTS territory_addresses_select ON public.territory_addresses;
CREATE POLICY territory_addresses_select ON public.territory_addresses
    FOR SELECT TO authenticated USING (
        public.is_admin()
        OR public.has_effective_capability('territories.view')
        OR public.has_effective_capability('territories.manage')
        OR EXISTS (
            SELECT 1 FROM public.territory_records tr
            WHERE tr.territory_id = territory_addresses.territory_id
              AND tr.returned_at IS NULL
              AND tr.publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
        )
    );
DROP POLICY IF EXISTS territory_addresses_write ON public.territory_addresses;
CREATE POLICY territory_addresses_write ON public.territory_addresses
    FOR ALL TO authenticated
    USING (public.is_admin() OR public.has_effective_capability('territories.manage'))
    WITH CHECK (public.is_admin() OR public.has_effective_capability('territories.manage'));

DROP POLICY IF EXISTS address_visits_select ON public.address_visits;
CREATE POLICY address_visits_select ON public.address_visits
    FOR SELECT TO authenticated USING (
        public.is_admin()
        OR public.has_effective_capability('territories.manage')
        OR publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    );
DROP POLICY IF EXISTS address_visits_write ON public.address_visits;
CREATE POLICY address_visits_write ON public.address_visits
    FOR ALL TO authenticated
    USING (public.is_admin() OR public.has_effective_capability('territories.manage'))
    WITH CHECK (public.is_admin() OR public.has_effective_capability('territories.manage'));

DROP POLICY IF EXISTS congregation_boundaries_select ON public.congregation_boundaries;
CREATE POLICY congregation_boundaries_select ON public.congregation_boundaries
    FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS congregation_boundaries_write ON public.congregation_boundaries;
CREATE POLICY congregation_boundaries_write ON public.congregation_boundaries
    FOR ALL TO authenticated
    USING (public.is_admin() OR public.has_effective_capability('territories.manage'))
    WITH CHECK (public.is_admin() OR public.has_effective_capability('territories.manage'));

-- ============================================================================
-- 4. VIEW DE STATUS DERIVADO (available | checked_out | overdue)
-- ============================================================================
CREATE OR REPLACE VIEW public.v_territory_status
WITH (security_invoker = true) AS
SELECT
    t.id AS territory_id,
    t.congregation_id,
    t.number,
    n.name AS neighborhood_name,
    t.kind,
    t.is_active,
    (t.map_url IS NOT NULL AND length(trim(t.map_url)) > 0) AS has_map,
    r.id AS open_record_id,
    r.publisher_id AS assignee_publisher_id,
    r.checked_out_at,
    r.due_at,
    CASE
        WHEN r.id IS NULL THEN 'available'
        WHEN r.due_at < current_date THEN 'overdue'
        ELSE 'checked_out'
    END AS status,
    greatest(
        t.last_worked_at,
        (SELECT max(tr.returned_at) FROM public.territory_records tr
         WHERE tr.territory_id = t.id AND tr.completed = true)
    ) AS last_completed_at
FROM public.territories t
LEFT JOIN public.neighborhoods n ON n.id = t.neighborhood_id
LEFT JOIN public.territory_records r ON r.territory_id = t.id AND r.returned_at IS NULL;

-- ============================================================================
-- 5. RPCs TRANSACIONAIS SOBERANAS DAV (SECURITY DEFINER, fail-closed)
-- ============================================================================

-- Helper interno: o ator é gestor de territórios?
CREATE OR REPLACE FUNCTION public.territory_actor_is_manager()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
    SELECT current_user IN ('postgres', 'service_role', 'supabase_admin')
        OR public.is_admin()
        OR public.has_effective_capability('territories.manage');
$function$;

-- 5.1 Listar territórios (disponíveis primeiro, ordenados pelo trabalho mais antigo)
CREATE OR REPLACE FUNCTION public.territory_list_available(
    p_include_checked_out boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_can_see_names boolean;
    v_rows jsonb;
BEGIN
    IF auth.uid() IS NULL AND current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
    END IF;

    v_can_see_names := public.territory_actor_is_manager()
        OR public.has_effective_capability('territories.view');

    SELECT coalesce(jsonb_agg(row_to_json(x) ORDER BY x.status_rank, x.last_completed_at NULLS FIRST, x.number_sort, x.number), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            s.territory_id AS id,
            s.number,
            NULLIF(regexp_replace(s.number, '\D', '', 'g'), '')::int AS number_sort,
            s.neighborhood_name,
            s.kind,
            s.has_map,
            s.status,
            CASE s.status WHEN 'available' THEN 0 WHEN 'checked_out' THEN 1 ELSE 2 END AS status_rank,
            s.checked_out_at,
            s.due_at,
            s.last_completed_at,
            CASE WHEN v_can_see_names THEN p.data ->> 'name' ELSE NULL END AS assignee_name,
            (SELECT count(*) FROM public.territory_addresses a
             WHERE a.territory_id = s.territory_id AND a.do_not_call = true) AS do_not_call_count
        FROM public.v_territory_status s
        LEFT JOIN public.publishers p ON p.id = s.assignee_publisher_id
        WHERE s.congregation_id = v_cong_id
          AND s.is_active = true
          AND (p_include_checked_out OR s.status = 'available')
    ) x;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

-- 5.2 Meus territórios (designações em aberto e, opcionalmente, histórico)
CREATE OR REPLACE FUNCTION public.territory_list_my_records(
    p_include_returned boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_actor_pub text;
    v_rows jsonb;
BEGIN
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;
    IF v_actor_pub IS NULL THEN
        RAISE EXCEPTION 'Perfil sem publicador vinculado.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(jsonb_agg(row_to_json(x) ORDER BY x.returned_at NULLS FIRST, x.due_at ASC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            tr.id AS record_id,
            tr.territory_id,
            t.number,
            n.name AS neighborhood_name,
            t.map_url,
            tr.checked_out_at,
            tr.due_at,
            tr.returned_at,
            tr.completed,
            tr.is_campaign,
            CASE
                WHEN tr.returned_at IS NOT NULL THEN 'returned'
                WHEN tr.due_at < current_date THEN 'overdue'
                ELSE 'checked_out'
            END AS status,
            (tr.due_at - current_date) AS days_until_due
        FROM public.territory_records tr
        JOIN public.territories t ON t.id = tr.territory_id
        LEFT JOIN public.neighborhoods n ON n.id = t.neighborhood_id
        WHERE tr.publisher_id = v_actor_pub
          AND (p_include_returned OR tr.returned_at IS NULL)
    ) x;

    RETURN jsonb_build_object('publisher_id', v_actor_pub, 'rows', v_rows);
END;
$function$;

-- 5.3 Pedir território (próprio publicador)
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
        RAISE EXCEPTION 'Perfil sem publicador vinculado para pedir território.' USING ERRCODE = '42501';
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

-- 5.4 Listar pedidos (gestor vê todos; publicador vê os próprios)
CREATE OR REPLACE FUNCTION public.territory_list_requests(
    p_status text DEFAULT 'pending'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_is_manager boolean;
    v_rows jsonb;
BEGIN
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;
    v_is_manager := public.territory_actor_is_manager();

    IF NOT v_is_manager AND v_actor_pub IS NULL THEN
        RAISE EXCEPTION 'Acesso negado aos pedidos de território.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(jsonb_agg(row_to_json(x) ORDER BY x.requested_at ASC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            rq.id,
            rq.territory_id,
            t.number AS territory_number,
            rq.publisher_id,
            p.data ->> 'name' AS publisher_name,
            rq.status,
            rq.notes,
            rq.requested_at,
            rq.decided_at,
            rq.decision_notes,
            rq.record_id
        FROM public.territory_requests rq
        LEFT JOIN public.territories t ON t.id = rq.territory_id
        LEFT JOIN public.publishers p ON p.id = rq.publisher_id
        WHERE rq.congregation_id = v_cong_id
          AND (p_status IS NULL OR rq.status = p_status)
          AND (v_is_manager OR rq.publisher_id = v_actor_pub)
    ) x;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

-- 5.5 Decidir pedido (aprovar gera registro S-13; rejeitar encerra)
CREATE OR REPLACE FUNCTION public.territory_decide_request(
    p_request_id uuid,
    p_approve boolean,
    p_territory_id uuid DEFAULT NULL,
    p_due_days integer DEFAULT 120,
    p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_req record;
    v_actor_pub text;
    v_territory uuid;
    v_record_id uuid;
    v_due_days integer := greatest(coalesce(p_due_days, 120), 1);
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        PERFORM public.assert_capability('territories.manage', 'congregation', NULL);
    END IF;

    SELECT * INTO v_req FROM public.territory_requests WHERE id = p_request_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pedido de território não encontrado.' USING ERRCODE = 'P0002';
    END IF;
    IF v_req.status <> 'pending' THEN
        RAISE EXCEPTION 'Este pedido já foi decidido (%).', v_req.status USING ERRCODE = '22023';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    IF NOT coalesce(p_approve, false) THEN
        UPDATE public.territory_requests
        SET status = 'rejected', decided_at = now(),
            decided_by = coalesce(v_actor_pub, auth.uid()::text, 'system'),
            decision_notes = p_notes
        WHERE id = p_request_id;
        RETURN jsonb_build_object('id', p_request_id, 'status', 'rejected', 'record_id', NULL);
    END IF;

    v_territory := coalesce(p_territory_id, v_req.territory_id);
    IF v_territory IS NULL THEN
        RAISE EXCEPTION 'Informe o território a ser designado para aprovar este pedido.' USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.territory_records WHERE territory_id = v_territory AND returned_at IS NULL
    ) THEN
        RAISE EXCEPTION 'O território escolhido já está designado.' USING ERRCODE = '23505';
    END IF;

    INSERT INTO public.territory_records (
        congregation_id, territory_id, publisher_id, checked_out_at, due_at,
        source, request_id, notes, created_by
    ) VALUES (
        v_req.congregation_id, v_territory, v_req.publisher_id, current_date, current_date + v_due_days,
        'request', p_request_id, p_notes, coalesce(v_actor_pub, auth.uid()::text, 'system')
    )
    RETURNING id INTO v_record_id;

    UPDATE public.territory_requests
    SET status = 'approved', decided_at = now(),
        decided_by = coalesce(v_actor_pub, auth.uid()::text, 'system'),
        decision_notes = p_notes,
        territory_id = v_territory,
        record_id = v_record_id
    WHERE id = p_request_id;

    RETURN jsonb_build_object(
        'id', p_request_id,
        'status', 'approved',
        'record_id', v_record_id,
        'territory_id', v_territory,
        'due_at', current_date + v_due_days
    );
END;
$function$;

-- 5.6 Designar território diretamente (Servo de Territórios)
CREATE OR REPLACE FUNCTION public.territory_checkout(
    p_territory_id uuid,
    p_publisher_id text,
    p_checked_out_at date DEFAULT current_date,
    p_due_days integer DEFAULT 120,
    p_is_campaign boolean DEFAULT false,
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
    v_record_id uuid;
    v_checkout date := coalesce(p_checked_out_at, current_date);
    v_due date := coalesce(p_checked_out_at, current_date) + greatest(coalesce(p_due_days, 120), 1);
    v_pub_name text;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        PERFORM public.assert_capability('territories.manage', 'congregation', p_publisher_id);
    END IF;

    SELECT number INTO v_number FROM public.territories WHERE id = p_territory_id AND is_active = true;
    IF v_number IS NULL THEN
        RAISE EXCEPTION 'Território não encontrado ou inativo.' USING ERRCODE = 'P0002';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.territory_records WHERE territory_id = p_territory_id AND returned_at IS NULL
    ) THEN
        RAISE EXCEPTION 'O território % já está designado. Registre a devolução antes.', v_number USING ERRCODE = '23505';
    END IF;

    SELECT data ->> 'name' INTO v_pub_name FROM public.publishers WHERE id = p_publisher_id;
    IF v_pub_name IS NULL THEN
        RAISE EXCEPTION 'Publicador não encontrado.' USING ERRCODE = 'P0002';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    INSERT INTO public.territory_records (
        congregation_id, territory_id, publisher_id, checked_out_at, due_at,
        is_campaign, source, notes, created_by
    ) VALUES (
        v_cong_id, p_territory_id, p_publisher_id, v_checkout, v_due,
        coalesce(p_is_campaign, false), 'manual', p_notes, coalesce(v_actor_pub, auth.uid()::text, 'system')
    )
    RETURNING id INTO v_record_id;

    -- Pedidos pendentes do mesmo publicador para este território são atendidos automaticamente
    UPDATE public.territory_requests
    SET status = 'approved', decided_at = now(),
        decided_by = coalesce(v_actor_pub, auth.uid()::text, 'system'),
        record_id = v_record_id
    WHERE publisher_id = p_publisher_id
      AND status = 'pending'
      AND (territory_id = p_territory_id OR territory_id IS NULL);

    RETURN jsonb_build_object(
        'record_id', v_record_id,
        'territory_id', p_territory_id,
        'territory_number', v_number,
        'publisher_id', p_publisher_id,
        'publisher_name', v_pub_name,
        'checked_out_at', v_checkout,
        'due_at', v_due
    );
END;
$function$;

-- 5.7 Devolver território (titular ou gestor)
CREATE OR REPLACE FUNCTION public.territory_return(
    p_territory_id uuid,
    p_returned_at date DEFAULT current_date,
    p_completed boolean DEFAULT true,
    p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_actor_pub text;
    v_rec record;
    v_returned date := coalesce(p_returned_at, current_date);
BEGIN
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    SELECT tr.*, t.number INTO v_rec
    FROM public.territory_records tr
    JOIN public.territories t ON t.id = tr.territory_id
    WHERE tr.territory_id = p_territory_id AND tr.returned_at IS NULL
    FOR UPDATE OF tr;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Não há designação em aberto para este território.' USING ERRCODE = 'P0002';
    END IF;

    IF NOT public.territory_actor_is_manager()
       AND v_actor_pub IS DISTINCT FROM v_rec.publisher_id
    THEN
        RAISE EXCEPTION 'Somente o publicador designado ou o Servo de Territórios pode devolver este território.'
            USING ERRCODE = '42501';
    END IF;

    IF v_returned < v_rec.checked_out_at THEN
        RAISE EXCEPTION 'A data de devolução não pode ser anterior à retirada (%).', v_rec.checked_out_at
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.territory_records
    SET returned_at = v_returned,
        completed = coalesce(p_completed, true),
        notes = coalesce(p_notes, notes),
        updated_at = now()
    WHERE id = v_rec.id;

    IF coalesce(p_completed, true) THEN
        UPDATE public.territories
        SET last_worked_at = greatest(coalesce(last_worked_at, v_returned), v_returned),
            updated_at = now()
        WHERE id = p_territory_id;
    END IF;

    RETURN jsonb_build_object(
        'record_id', v_rec.id,
        'territory_id', p_territory_id,
        'territory_number', v_rec.number,
        'returned_at', v_returned,
        'completed', coalesce(p_completed, true)
    );
END;
$function$;

-- 5.8 Listar endereços do território (titular atual, visualizador ou gestor)
CREATE OR REPLACE FUNCTION public.territory_list_addresses(
    p_territory_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_actor_pub text;
    v_rows jsonb;
BEGIN
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    IF NOT public.territory_actor_is_manager()
       AND NOT public.has_effective_capability('territories.view')
       AND NOT EXISTS (
           SELECT 1 FROM public.territory_records tr
           WHERE tr.territory_id = p_territory_id AND tr.returned_at IS NULL
             AND tr.publisher_id = v_actor_pub
       )
    THEN
        RAISE EXCEPTION 'Acesso negado aos endereços deste território.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(jsonb_agg(row_to_json(x) ORDER BY x.street, x.house_number NULLS LAST), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            a.id,
            a.territory_id,
            a.street,
            a.house_number,
            a.complement,
            a.do_not_call,
            a.do_not_call_since,
            a.do_not_call_review_at,
            a.notes,
            lv.visited_at AS last_visit_at,
            lv.result AS last_visit_result
        FROM public.territory_addresses a
        LEFT JOIN LATERAL (
            SELECT v.visited_at, v.result FROM public.address_visits v
            WHERE v.address_id = a.id ORDER BY v.visited_at DESC LIMIT 1
        ) lv ON true
        WHERE a.territory_id = p_territory_id
    ) x;

    RETURN jsonb_build_object('territory_id', p_territory_id, 'rows', v_rows);
END;
$function$;

-- 5.9 Marcar / desmarcar "Não Visitar" (titular marca; somente gestor desmarca)
CREATE OR REPLACE FUNCTION public.territory_mark_do_not_call(
    p_territory_id uuid,
    p_street text,
    p_house_number text DEFAULT NULL,
    p_complement text DEFAULT NULL,
    p_reason text DEFAULT NULL,
    p_do_not_call boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_is_manager boolean;
    v_is_holder boolean;
    v_id uuid;
    v_flag boolean := coalesce(p_do_not_call, true);
BEGIN
    IF p_street IS NULL OR length(trim(p_street)) = 0 THEN
        RAISE EXCEPTION 'Informe a rua do endereço.' USING ERRCODE = '22023';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;
    v_is_manager := public.territory_actor_is_manager();
    v_is_holder := EXISTS (
        SELECT 1 FROM public.territory_records tr
        WHERE tr.territory_id = p_territory_id AND tr.returned_at IS NULL AND tr.publisher_id = v_actor_pub
    );

    IF NOT v_is_manager AND NOT (v_is_holder AND v_flag) THEN
        RAISE EXCEPTION 'Somente o titular atual pode marcar "Não Visitar"; a remoção é exclusiva do Servo de Territórios.'
            USING ERRCODE = '42501';
    END IF;

    SELECT id INTO v_id FROM public.territory_addresses
    WHERE territory_id = p_territory_id
      AND lower(trim(street)) = lower(trim(p_street))
      AND coalesce(lower(trim(house_number)), '') = coalesce(lower(trim(p_house_number)), '')
      AND coalesce(lower(trim(complement)), '') = coalesce(lower(trim(p_complement)), '')
    LIMIT 1;

    IF v_id IS NULL THEN
        INSERT INTO public.territory_addresses (
            congregation_id, territory_id, street, house_number, complement,
            do_not_call, do_not_call_since, do_not_call_reason, do_not_call_review_at, created_by
        ) VALUES (
            v_cong_id, p_territory_id, trim(p_street), nullif(trim(p_house_number), ''), nullif(trim(p_complement), ''),
            v_flag,
            CASE WHEN v_flag THEN current_date END,
            CASE WHEN v_flag THEN p_reason END,
            CASE WHEN v_flag THEN current_date + 365 END,
            coalesce(v_actor_pub, auth.uid()::text, 'system')
        )
        RETURNING id INTO v_id;
    ELSE
        UPDATE public.territory_addresses
        SET do_not_call = v_flag,
            do_not_call_since = CASE WHEN v_flag THEN coalesce(do_not_call_since, current_date) END,
            do_not_call_reason = CASE WHEN v_flag THEN coalesce(p_reason, do_not_call_reason) END,
            do_not_call_review_at = CASE WHEN v_flag THEN current_date + 365 END,
            updated_at = now()
        WHERE id = v_id;
    END IF;

    RETURN jsonb_build_object(
        'address_id', v_id,
        'territory_id', p_territory_id,
        'do_not_call', v_flag,
        'review_at', CASE WHEN v_flag THEN current_date + 365 END
    );
END;
$function$;

-- 5.10 Registrar visita em endereço (titular ou gestor)
CREATE OR REPLACE FUNCTION public.territory_record_visit(
    p_address_id uuid,
    p_result text,
    p_notes text DEFAULT NULL,
    p_visited_at timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_actor_pub text;
    v_addr record;
    v_id uuid;
BEGIN
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    SELECT * INTO v_addr FROM public.territory_addresses WHERE id = p_address_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Endereço não encontrado.' USING ERRCODE = 'P0002';
    END IF;

    IF NOT public.territory_actor_is_manager()
       AND NOT EXISTS (
           SELECT 1 FROM public.territory_records tr
           WHERE tr.territory_id = v_addr.territory_id AND tr.returned_at IS NULL
             AND tr.publisher_id = v_actor_pub
       )
    THEN
        RAISE EXCEPTION 'Somente o titular atual do território pode registrar visitas.' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.address_visits (
        congregation_id, address_id, territory_id, publisher_id, visited_at, result, notes
    ) VALUES (
        v_addr.congregation_id, p_address_id, v_addr.territory_id, v_actor_pub,
        coalesce(p_visited_at, now()), p_result, p_notes
    )
    RETURNING id INTO v_id;

    IF p_result = 'do_not_call' THEN
        UPDATE public.territory_addresses
        SET do_not_call = true,
            do_not_call_since = coalesce(do_not_call_since, current_date),
            do_not_call_reason = coalesce(p_notes, do_not_call_reason),
            do_not_call_review_at = current_date + 365,
            updated_at = now()
        WHERE id = p_address_id;
    END IF;

    RETURN jsonb_build_object(
        'visit_id', v_id,
        'address_id', p_address_id,
        'territory_id', v_addr.territory_id,
        'result', p_result,
        'do_not_call', (p_result = 'do_not_call' OR v_addr.do_not_call)
    );
END;
$function$;

-- 5.11 Registro de Designação de Território (S-13) por ano de serviço (set → ago)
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
    IF NOT public.territory_actor_is_manager()
       AND NOT public.has_effective_capability('territories.view')
    THEN
        RAISE EXCEPTION 'Acesso negado ao Registro S-13 (requer territories.view ou territories.manage).'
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
                SELECT max(tr.returned_at)
                FROM public.territory_records tr
                WHERE tr.territory_id = t.id AND tr.completed = true AND tr.returned_at < v_start
            ) AS last_completed_before_year,
            coalesce((
                SELECT jsonb_agg(jsonb_build_object(
                    'record_id', tr.id,
                    'publisher_id', tr.publisher_id,
                    'publisher_name', p.data ->> 'name',
                    'checked_out_at', tr.checked_out_at,
                    'due_at', tr.due_at,
                    'returned_at', tr.returned_at,
                    'completed', tr.completed,
                    'is_campaign', tr.is_campaign
                ) ORDER BY tr.checked_out_at)
                FROM public.territory_records tr
                LEFT JOIN public.publishers p ON p.id = tr.publisher_id
                WHERE tr.territory_id = t.id
                  AND tr.checked_out_at <= v_end
                  AND (tr.returned_at IS NULL OR tr.returned_at >= v_start)
            ), '[]'::jsonb) AS assignments
        FROM public.territories t
        LEFT JOIN public.neighborhoods n ON n.id = t.neighborhood_id
        WHERE t.congregation_id = v_cong_id AND t.is_active = true
    ) x;

    SELECT jsonb_build_object(
        'total', count(*),
        'available', count(*) FILTER (WHERE s.status = 'available'),
        'checked_out', count(*) FILTER (WHERE s.status = 'checked_out'),
        'overdue', count(*) FILTER (WHERE s.status = 'overdue'),
        'never_worked', count(*) FILTER (WHERE s.last_completed_at IS NULL),
        'stale_over_12_months', count(*) FILTER (
            WHERE s.last_completed_at IS NOT NULL AND s.last_completed_at < current_date - 365
        )
    )
    INTO v_summary
    FROM public.v_territory_status s
    WHERE s.congregation_id = v_cong_id AND s.is_active = true;

    RETURN jsonb_build_object(
        'service_year', v_year,
        'start_date', v_start,
        'end_date', v_end,
        'summary', v_summary,
        'rows', v_rows
    );
END;
$function$;

-- ============================================================================
-- 6. GRANTS EXPLÍCITOS
-- ============================================================================
REVOKE ALL ON FUNCTION public.territory_actor_is_manager() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_actor_is_manager() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.territory_list_available(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_list_available(boolean) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.territory_list_my_records(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_list_my_records(boolean) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.territory_request(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_request(uuid, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.territory_list_requests(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_list_requests(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.territory_decide_request(uuid, boolean, uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_decide_request(uuid, boolean, uuid, integer, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.territory_checkout(uuid, text, date, integer, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_checkout(uuid, text, date, integer, boolean, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.territory_return(uuid, date, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_return(uuid, date, boolean, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.territory_list_addresses(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_list_addresses(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.territory_mark_do_not_call(uuid, text, text, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_mark_do_not_call(uuid, text, text, text, text, boolean) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.territory_record_visit(uuid, text, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_record_visit(uuid, text, text, timestamptz) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.territory_get_s13(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_get_s13(integer) TO authenticated, service_role;
