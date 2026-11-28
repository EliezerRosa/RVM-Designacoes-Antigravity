-- ============================================================================
-- Fatia de Ouro MER — M0: Fundação Multi-Congregação, Grupos de Campo e
-- Identidades Externas Genéricas (100% aditivo, zero quebra no legado).
--
-- Alinhado a `.agents/workflows/visao-arquitetural-rvm.intent.md` (V-1, V-2, V-6).
-- ============================================================================

-- 1. Congregações (núcleo multi-tenant desde a raiz)
CREATE TABLE IF NOT EXISTS public.congregations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_number text UNIQUE,
    name text NOT NULL,
    timezone text NOT NULL DEFAULT 'America/Sao_Paulo',
    locale text NOT NULL DEFAULT 'pt-BR',
    midweek_dow smallint NOT NULL DEFAULT 4 CHECK (midweek_dow BETWEEN 1 AND 7),
    midweek_time time NOT NULL DEFAULT '19:30',
    weekend_dow smallint NOT NULL DEFAULT 7 CHECK (weekend_dow BETWEEN 1 AND 7),
    weekend_time time NOT NULL DEFAULT '18:00',
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Seed idempotente da congregação ativa (reaproveita o mesmo UUID de rm.congregations)
INSERT INTO public.congregations (id, congregation_number, name, timezone, locale, midweek_dow, midweek_time, weekend_dow, weekend_time, is_active)
VALUES (
    '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid,
    '93880',
    'Parque Jacaraípe Serra - ES',
    'America/Sao_Paulo',
    'pt-BR',
    4,
    '19:30',
    7,
    '18:00',
    true
)
ON CONFLICT (id) DO NOTHING;

-- 2. Grupos de Campo (vinculados à congregação)
CREATE TABLE IF NOT EXISTS public.field_groups (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL REFERENCES public.congregations(id) ON DELETE RESTRICT,
    group_number smallint NOT NULL,
    name text NOT NULL,
    overseer_publisher_id text REFERENCES public.publishers(id) ON DELETE SET NULL,
    assistant_publisher_id text REFERENCES public.publishers(id) ON DELETE SET NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (congregation_id, group_number),
    UNIQUE (congregation_id, name)
);

CREATE INDEX IF NOT EXISTS idx_field_groups_congregation ON public.field_groups (congregation_id);

-- Seed idempotente dos 7 grupos de campo (mesmos UUIDs do schema rm.field_groups)
INSERT INTO public.field_groups (id, congregation_id, group_number, name, is_active)
VALUES
    ('06ecd7e5-16c4-45c6-bf7b-0368395b3bc4'::uuid, '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid, 1, 'Castelândia', true),
    ('0d43e796-62ef-4585-87a1-19e2e30c499d'::uuid, '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid, 2, 'Belém', true),
    ('937d802a-c325-40c3-81a7-00915160d7ae'::uuid, '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid, 3, 'Portal', true),
    ('598314a6-95da-4d03-99d4-1b624e353841'::uuid, '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid, 4, 'São Patrício', true),
    ('1f43e7d9-bde5-4f2b-afce-32b49ebf3ca6'::uuid, '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid, 5, 'Salão do Reino', true),
    ('7eed293d-8e2b-4aef-843d-caf994b3d3a9'::uuid, '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid, 6, 'Conjunto Jacaraípe', true),
    ('17a93879-07bc-4de8-b35e-eb4d8b6f5353'::uuid, '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid, 7, 'Parque Jacaraípe', true)
ON CONFLICT (id) DO NOTHING;

-- 3. Colunas aditivas em public.publishers (preserva integralmente id, data e contratos legados)
ALTER TABLE public.publishers
    ADD COLUMN IF NOT EXISTS congregation_id uuid NOT NULL
        DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id) ON DELETE RESTRICT;

ALTER TABLE public.publishers
    ADD COLUMN IF NOT EXISTS field_group_id uuid
        REFERENCES public.field_groups(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_publishers_congregation_id ON public.publishers (congregation_id);
CREATE INDEX IF NOT EXISTS idx_publishers_field_group_id ON public.publishers (field_group_id);

-- Backfill idempotente de field_group_id a partir de data->'canonicalProfile'->>'fieldGroupName'
UPDATE public.publishers p
SET field_group_id = fg.id
FROM public.field_groups fg
WHERE fg.congregation_id = p.congregation_id
  AND p.field_group_id IS NULL
  AND p.data ? 'canonicalProfile'
  AND lower(trim(COALESCE(p.data->'canonicalProfile'->>'fieldGroupName', ''))) = lower(trim(fg.name));

-- 4. Identidades Externas Genéricas (Anti-Corruption Layer multi-provedor — V-2)
CREATE TABLE IF NOT EXISTS public.external_identities (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL REFERENCES public.congregations(id) ON DELETE RESTRICT,
    entity_type text NOT NULL CHECK (entity_type IN ('publisher', 'field_group', 'territory', 'event')),
    entity_id text NOT NULL,
    provider text NOT NULL,
    external_id text NOT NULL,
    external_name text,
    status text NOT NULL DEFAULT 'linked' CHECK (status IN ('linked', 'missing_in_source', 'unlinked')),
    synced_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (congregation_id, entity_type, provider, external_id)
);

CREATE INDEX IF NOT EXISTS idx_external_identities_entity
    ON public.external_identities (congregation_id, entity_type, entity_id);

-- Backfill idempotente a partir de public.publishers.data->'externalLinks'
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
SELECT DISTINCT ON (p.congregation_id, trim(link->>'provider'), trim(link->>'externalId'))
    p.congregation_id,
    'publisher',
    p.id,
    trim(link->>'provider'),
    trim(link->>'externalId'),
    NULLIF(trim(COALESCE(link->>'externalName', '')), ''),
    CASE
        WHEN link->>'status' IN ('linked', 'missing_in_source', 'unlinked') THEN link->>'status'
        ELSE 'linked'
    END,
    COALESCE(NULLIF(link->>'syncedAt', '')::timestamptz, now())
FROM public.publishers p,
     LATERAL jsonb_array_elements(
         CASE
             WHEN jsonb_typeof(p.data->'externalLinks') = 'array' THEN p.data->'externalLinks'
             ELSE '[]'::jsonb
         END
     ) AS link
WHERE COALESCE(trim(link->>'provider'), '') <> ''
  AND COALESCE(trim(link->>'externalId'), '') <> ''
ORDER BY p.congregation_id, trim(link->>'provider'), trim(link->>'externalId'), p.id
ON CONFLICT (congregation_id, entity_type, provider, external_id) DO UPDATE
SET entity_id = EXCLUDED.entity_id,
    external_name = COALESCE(EXCLUDED.external_name, public.external_identities.external_name),
    status = EXCLUDED.status,
    synced_at = EXCLUDED.synced_at,
    updated_at = now();

-- Backfill idempotente dos vínculos legados de rm.publisher_sync_map (quando o schema rm existir)
DO $$
BEGIN
    IF to_regclass('rm.publisher_sync_map') IS NOT NULL THEN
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
        SELECT DISTINCT ON (p.congregation_id, m.rm_publisher_id::text)
            p.congregation_id,
            'publisher',
            p.id,
            'rm_legacy',
            m.rm_publisher_id::text,
            m.matched_name,
            'linked',
            COALESCE(m.matched_at, m.updated_at, now())
        FROM rm.publisher_sync_map m
        JOIN public.publishers p ON p.id = m.rvm_publisher_id
        WHERE m.match_status IN ('auto', 'confirmed')
          AND m.rm_publisher_id IS NOT NULL
        ORDER BY p.congregation_id, m.rm_publisher_id::text, p.id
        ON CONFLICT (congregation_id, entity_type, provider, external_id) DO UPDATE
        SET entity_id = EXCLUDED.entity_id,
            external_name = COALESCE(EXCLUDED.external_name, public.external_identities.external_name),
            status = EXCLUDED.status,
            synced_at = EXCLUDED.synced_at,
            updated_at = now();
    END IF;
END $$;

-- 5. RLS estrita nas novas tabelas M0
ALTER TABLE public.congregations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.field_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.external_identities ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS congregations_select_authenticated ON public.congregations;
CREATE POLICY congregations_select_authenticated
    ON public.congregations FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS congregations_manage_admin ON public.congregations;
CREATE POLICY congregations_manage_admin
    ON public.congregations FOR ALL
    TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS field_groups_select_authenticated ON public.field_groups;
CREATE POLICY field_groups_select_authenticated
    ON public.field_groups FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS field_groups_manage_editors ON public.field_groups;
CREATE POLICY field_groups_manage_editors
    ON public.field_groups FOR ALL
    TO authenticated
    USING (public.is_editor())
    WITH CHECK (public.is_editor());

DROP POLICY IF EXISTS external_identities_select_scoped ON public.external_identities;
CREATE POLICY external_identities_select_scoped
    ON public.external_identities FOR SELECT
    TO authenticated
    USING (
        public.is_editor()
        OR (
            entity_type = 'publisher'
            AND EXISTS (
                SELECT 1
                FROM public.profiles pr
                WHERE pr.id = auth.uid()
                  AND pr.publisher_id = public.external_identities.entity_id
            )
        )
    );

DROP POLICY IF EXISTS external_identities_manage_editors ON public.external_identities;
CREATE POLICY external_identities_manage_editors
    ON public.external_identities FOR ALL
    TO authenticated
    USING (public.is_editor())
    WITH CHECK (public.is_editor());
