-- ============================================================================
-- Migration: RM — Consolidação de Atrasados no S-1 (I-5), Visão Anual S-4 (I-1)
--            e Janela de Atraso Automática em rm.monthly_reports (I-3)
-- Data: 2026-12-21
-- Fonte canônica: .agents/workflows/rm-invariants.intent.md (I-1, I-3, I-5)
--
-- Rollback:
--   1) Restaurar `rm.v_s1_consolidation` original (agrupando apenas por
--      reference_year, reference_month, congregation_id) da migration
--      `20260710182400_rm_exclude_pe_from_s1.sql`;
--   2) DROP VIEW IF EXISTS rm.v_s4_annual;
--   3) DROP TRIGGER IF EXISTS trg_monthly_reports_defaults ON rm.monthly_reports;
--   4) DROP FUNCTION IF EXISTS rm.compute_monthly_report_defaults();
-- ============================================================================

-- 1) I-5: rm.v_s1_consolidation respeitando late_consolidation_period (YYYY-MM)
-- Mantém rigorosamente as 13 colunas originais (mesmos nomes e tipos) e acrescenta
-- `consolidation_period` e `reallocated_late_count` ao final para 100% compatibilidade
-- com `rm.get_service_year_stats` e `rmService.getConsolidation`.
CREATE OR REPLACE VIEW rm.v_s1_consolidation
WITH (security_invoker = true) AS
WITH normalized AS (
    SELECT
        r.*,
        CASE
            WHEN r.late_consolidation_period ~ '^\d{4}-(0[1-9]|1[0-2])$'
                THEN split_part(r.late_consolidation_period, '-', 1)::smallint
            ELSE r.reference_year
        END AS effective_year,
        CASE
            WHEN r.late_consolidation_period ~ '^\d{4}-(0[1-9]|1[0-2])$'
                THEN split_part(r.late_consolidation_period, '-', 2)::smallint
            ELSE r.reference_month
        END AS effective_month,
        COALESCE(
            NULLIF(
                CASE
                    WHEN r.late_consolidation_period ~ '^\d{4}-(0[1-9]|1[0-2])$'
                        THEN r.late_consolidation_period
                    ELSE NULL
                END,
                ''
            ),
            r.reference_year::text || '-' || lpad(r.reference_month::text, 2, '0')
        ) AS effective_period
    FROM rm.monthly_reports r
)
SELECT
    n.effective_year AS reference_year,
    n.effective_month AS reference_month,
    n.congregation_id,
    count(*) FILTER (WHERE NOT n.is_special_pioneer) AS total_reports,
    count(*) FILTER (WHERE n.has_preached AND NOT n.is_special_pioneer) AS total_preached,
    count(*) FILTER (
        WHERE n.has_preached
          AND NOT n.is_auxiliary_pioneer
          AND NOT n.is_regular_pioneer
          AND NOT n.is_special_pioneer
    ) AS publisher_count,
    count(*) FILTER (WHERE n.is_auxiliary_pioneer) AS auxiliary_pioneer_count,
    count(*) FILTER (WHERE n.is_regular_pioneer AND NOT n.is_auxiliary_pioneer) AS regular_pioneer_count,
    count(*) FILTER (WHERE n.is_special_pioneer) AS special_pioneer_count,
    COALESCE(sum(n.bible_studies) FILTER (WHERE NOT n.is_special_pioneer), 0::bigint) AS total_studies,
    COALESCE(sum(n.hours) FILTER (WHERE n.is_regular_pioneer AND NOT n.is_auxiliary_pioneer), 0::numeric) AS pioneer_hours,
    COALESCE(sum(n.hours) FILTER (WHERE n.is_auxiliary_pioneer), 0::numeric) AS auxiliary_hours,
    count(*) FILTER (WHERE n.is_late_report AND NOT n.is_special_pioneer) AS late_count,
    n.effective_period AS consolidation_period,
    count(*) FILTER (
        WHERE NOT n.is_special_pioneer
          AND (n.effective_year <> n.reference_year OR n.effective_month <> n.reference_month)
    ) AS reallocated_late_count
FROM normalized n
GROUP BY n.effective_year, n.effective_month, n.congregation_id, n.effective_period;

GRANT SELECT ON rm.v_s1_consolidation TO authenticated, service_role;

-- 2) I-1: Visão anual S-4 agrupada por service_year e publicador
CREATE OR REPLACE VIEW rm.v_s4_annual
WITH (security_invoker = true) AS
WITH scoped AS (
    SELECT
        r.publisher_id,
        COALESCE(r.congregation_id, p.congregation_id) AS congregation_id,
        COALESCE(
            r.service_year,
            (CASE WHEN r.reference_month >= 9 THEN r.reference_year + 1 ELSE r.reference_year END)::smallint
        ) AS service_year,
        p.name AS publisher_name,
        p.is_congregated,
        p.current_group_id,
        p.is_regular_pioneer AS current_is_regular_pioneer,
        p.is_special_pioneer AS current_is_special_pioneer,
        r.has_preached,
        r.hours,
        r.bible_studies,
        r.is_auxiliary_pioneer,
        r.is_regular_pioneer,
        r.is_special_pioneer,
        r.is_late_report,
        r.reference_year::text || '-' || lpad(r.reference_month::text, 2, '0') AS ref_period
    FROM rm.monthly_reports r
    JOIN rm.publishers p ON p.id = r.publisher_id
)
SELECT
    s.congregation_id,
    s.service_year,
    s.publisher_id,
    s.publisher_name,
    s.is_congregated,
    s.current_group_id,
    s.current_is_regular_pioneer AS is_regular_pioneer,
    s.current_is_special_pioneer AS is_special_pioneer,
    count(*) AS months_reported,
    count(*) FILTER (WHERE s.has_preached) AS months_preached,
    COALESCE(sum(s.hours), 0::numeric) AS total_hours,
    ROUND(COALESCE(avg(s.hours) FILTER (WHERE s.hours IS NOT NULL), 0::numeric), 2) AS avg_hours,
    COALESCE(sum(s.bible_studies), 0::bigint) AS total_studies,
    ROUND(COALESCE(avg(s.bible_studies), 0::numeric), 2) AS avg_studies,
    count(*) FILTER (WHERE s.is_auxiliary_pioneer) AS auxiliary_pioneer_months,
    count(*) FILTER (WHERE s.is_regular_pioneer AND NOT s.is_auxiliary_pioneer) AS regular_pioneer_months,
    count(*) FILTER (WHERE s.is_special_pioneer) AS special_pioneer_months,
    count(*) FILTER (WHERE s.is_late_report) AS late_reports_count,
    min(s.ref_period) AS first_reference_period,
    max(s.ref_period) AS last_reference_period
FROM scoped s
GROUP BY
    s.congregation_id,
    s.service_year,
    s.publisher_id,
    s.publisher_name,
    s.is_congregated,
    s.current_group_id,
    s.current_is_regular_pioneer,
    s.current_is_special_pioneer;

GRANT SELECT ON rm.v_s4_annual TO authenticated, service_role;

-- 3) I-3: Seed padrão em rm.settings (submission_window_end_day = '20')
INSERT INTO rm.settings (congregation_id, key, value)
SELECT c.id, 'submission_window_end_day', '20'
FROM rm.congregations c
WHERE NOT EXISTS (
    SELECT 1
    FROM rm.settings s
    WHERE s.congregation_id = c.id
      AND s.key = 'submission_window_end_day'
);

-- 4) I-1 + I-3: Trigger BEFORE INSERT OR UPDATE para service_year e is_late_report
CREATE OR REPLACE FUNCTION rm.compute_monthly_report_defaults()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = rm, public, pg_catalog
AS $$
DECLARE
    v_window_day integer := 20;
    v_cfg_value text;
    v_submitted_at timestamptz;
    v_deadline timestamptz;
    v_closed_before boolean := false;
BEGIN
    -- I-1: Deriva service_year canônico quando ausente ou quando período muda
    IF NEW.reference_year IS NOT NULL AND NEW.reference_month IS NOT NULL THEN
        IF NEW.service_year IS NULL
           OR TG_OP = 'INSERT'
           OR (TG_OP = 'UPDATE' AND (NEW.reference_year IS DISTINCT FROM OLD.reference_year OR NEW.reference_month IS DISTINCT FROM OLD.reference_month))
        THEN
            NEW.service_year := (CASE WHEN NEW.reference_month >= 9 THEN NEW.reference_year + 1 ELSE NEW.reference_year END)::smallint;
        END IF;
    END IF;

    -- I-3: Calcula is_late_report automaticamente para lançamentos manuais/UI (preserva imports históricos com glide_row_id)
    IF NEW.glide_row_id IS NULL
       AND NEW.reference_year IS NOT NULL
       AND NEW.reference_month BETWEEN 1 AND 12
       AND (
           TG_OP = 'INSERT'
           OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at
           OR NEW.reference_year IS DISTINCT FROM OLD.reference_year
           OR NEW.reference_month IS DISTINCT FROM OLD.reference_month
       )
    THEN
        v_submitted_at := COALESCE(NEW.submitted_at, now());
        NEW.submitted_at := v_submitted_at;

        SELECT s.value
          INTO v_cfg_value
          FROM rm.settings s
         WHERE s.key = 'submission_window_end_day'
           AND (s.congregation_id = NEW.congregation_id OR s.congregation_id IS NULL)
         ORDER BY CASE WHEN s.congregation_id = NEW.congregation_id THEN 0 ELSE 1 END
         LIMIT 1;

        IF v_cfg_value ~ '^\d+$' THEN
            v_window_day := LEAST(GREATEST(v_cfg_value::integer, 1), 28);
        END IF;

        v_deadline := (
            (make_date(NEW.reference_year::int, NEW.reference_month::int, 1)
             + interval '1 month'
             + ((v_window_day - 1) || ' days')::interval)::date
            + time '23:59:59.999'
        ) AT TIME ZONE 'America/Sao_Paulo';

        SELECT EXISTS (
            SELECT 1
              FROM rm.month_control mc
             WHERE mc.congregation_id = NEW.congregation_id
               AND mc.reference_year = NEW.reference_year
               AND mc.reference_month = NEW.reference_month
               AND mc.is_open = false
               AND mc.closed_at IS NOT NULL
               AND mc.closed_at < v_submitted_at
        ) INTO v_closed_before;

        NEW.is_late_report := (v_submitted_at > v_deadline) OR v_closed_before;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_monthly_reports_defaults ON rm.monthly_reports;
CREATE TRIGGER trg_monthly_reports_defaults
    BEFORE INSERT OR UPDATE ON rm.monthly_reports
    FOR EACH ROW
    EXECUTE FUNCTION rm.compute_monthly_report_defaults();
