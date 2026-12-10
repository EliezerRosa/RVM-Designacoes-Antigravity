-- ============================================================================
-- Migration: Identidade Determinística de Incidentes de Reatribuição (Modelo 1)
-- Data: 2026-12-10
--
-- Elimina a dependência frágil de parsing textual sobre `reassignment_reason`:
--   1. `workbook_parts.reassignment_incident_id` (UUID único por incidente aberto)
--   2. `workbook_parts.reassignment_kind` (enum fechado: refusal|availability|privilege|removed|manual_review)
--   3. `workbook_parts.reassignment_resolution` (enum fechado: open|auto_swap_approved|manual_decision|kept_this_time|auto_recovered|replaced|dismissed)
--   4. `zapi_dispatch_log.incident_id` (UUID de correlação 1:1 com o incidente)
-- ============================================================================

ALTER TABLE public.workbook_parts
    ADD COLUMN IF NOT EXISTS reassignment_incident_id uuid,
    ADD COLUMN IF NOT EXISTS reassignment_kind text,
    ADD COLUMN IF NOT EXISTS reassignment_resolution text;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'workbook_parts_reassignment_kind_chk'
          AND conrelid = 'public.workbook_parts'::regclass
    ) THEN
        ALTER TABLE public.workbook_parts
            ADD CONSTRAINT workbook_parts_reassignment_kind_chk
            CHECK (
                reassignment_kind IS NULL OR reassignment_kind IN (
                    'refusal',
                    'availability',
                    'privilege',
                    'removed',
                    'manual_review'
                )
            );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'workbook_parts_reassignment_resolution_chk'
          AND conrelid = 'public.workbook_parts'::regclass
    ) THEN
        ALTER TABLE public.workbook_parts
            ADD CONSTRAINT workbook_parts_reassignment_resolution_chk
            CHECK (
                reassignment_resolution IS NULL OR reassignment_resolution IN (
                    'open',
                    'auto_swap_approved',
                    'manual_decision',
                    'kept_this_time',
                    'auto_recovered',
                    'replaced',
                    'dismissed'
                )
            );
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_workbook_parts_reassignment_incident_id
    ON public.workbook_parts (reassignment_incident_id)
    WHERE reassignment_incident_id IS NOT NULL;

ALTER TABLE public.zapi_dispatch_log
    ADD COLUMN IF NOT EXISTS incident_id uuid;

CREATE INDEX IF NOT EXISTS idx_zapi_dispatch_log_incident_id
    ON public.zapi_dispatch_log (incident_id)
    WHERE incident_id IS NOT NULL;

-- Backfill seguro de partes atualmente abertas (`needs_reassignment = true`) sem identidade
UPDATE public.workbook_parts
SET
    reassignment_incident_id = COALESCE(reassignment_incident_id, gen_random_uuid()),
    reassignment_kind = COALESCE(
        reassignment_kind,
        CASE
            WHEN lower(COALESCE(reassignment_reason, '')) ~ '(exclu[ií]do|removido do|inativ|revogado|desativad)' THEN 'removed'
            WHEN lower(COALESCE(reassignment_reason, '')) ~ '(privil[eé]gio|sem privil|apenas como ajudante|condi[cç][aã]o|exige irm[aã]o|exige anci[aã]o)' THEN 'privilege'
            WHEN lower(COALESCE(reassignment_reason, '')) ~ '(aus[eê]nc|indispon|availability_conflict|f[eé]rias|viagem)' THEN 'availability'
            WHEN COALESCE(had_refusal, false) = true OR lower(COALESCE(reassignment_reason, '')) ~ '(recus|refused|n[aã]o pode|declin)' THEN 'refusal'
            ELSE 'manual_review'
        END
    ),
    reassignment_resolution = COALESCE(
        reassignment_resolution,
        CASE
            WHEN upper(COALESCE(status, '')) = 'EM_SUBSTITUICAO'
                 OR lower(COALESCE(reassignment_reason, '')) ~ 'substitui[cç][aã]o autorizada' THEN 'auto_swap_approved'
            WHEN lower(COALESCE(reassignment_reason, '')) ~ 'decis[aã]o manual escolhida' THEN 'manual_decision'
            WHEN lower(COALESCE(reassignment_reason, '')) ~ 'mantido esta vez' THEN 'kept_this_time'
            ELSE 'open'
        END
    )
WHERE needs_reassignment = true
  AND (reassignment_incident_id IS NULL OR reassignment_kind IS NULL OR reassignment_resolution IS NULL);

-- Vincula alertas C.1/C.2 recentes das partes abertas ao `reassignment_incident_id` recém-gerado
UPDATE public.zapi_dispatch_log z
SET incident_id = wp.reassignment_incident_id
FROM public.workbook_parts wp
WHERE z.incident_id IS NULL
  AND wp.needs_reassignment = true
  AND wp.reassignment_incident_id IS NOT NULL
  AND z.part_id = wp.id::text
  AND z.dispatch_type IN (
      'ALERTA_PRIVILEGIO_DECISAO',
      'ALERTA_PRIVILEGIO_CIENCIA',
      'ALERTA_EXCLUSAO_DECISAO',
      'ALERTA_EXCLUSAO_CIENCIA',
      'COBRANCA_DECISAO_72H'
  )
  AND z.dispatched_at >= COALESCE(wp.reassignment_marked_at, now() - interval '14 days') - interval '1 hour';
