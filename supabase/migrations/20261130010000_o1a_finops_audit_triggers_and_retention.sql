-- ============================================================================
-- Onda 1 (Bloco 1A) — Higiene FinOps Definitiva do Banco de Dados
-- ============================================================================
-- Objetivo:
--   1. Corrigir causa-raiz de inflação em rm.submission_audit (ignorar UPDATEs
--      sem mudança semântica real, ex.: re-importações idênticas variando apenas
--      updated_at/submitted_at/created_at).
--   2. Corrigir causa-raiz de inflação em public.audit_log (ignorar UPDATEs
--      no-op onde apenas updated_at ou nenhum campo mudou).
--   3. Criar RPCs administrativas de observabilidade (finops_storage_overview)
--      e retenção governada com dry-run seguro por padrão (finops_run_log_retention).
--
-- Segurança:
--   - Esta migration é 100% NÃO-DESTRUTIVA (não apaga nenhum registro).
--   - O expurgo de histórico redundante exige chamada explícita com
--     p_dry_run = false após backup frio e autorização do Responsável Epistêmico.
--
-- Rollback:
--   Restaurar rm.trg_audit_submission() e public.audit_trigger_fn() a partir do
--   snapshot pre_change_audit_functions.sql e revogar/substituir as funções
--   finops_storage_overview / finops_run_log_retention se desejado.
-- ============================================================================

-- 1. Causa-raiz #1: rm.trg_audit_submission() ignora UPDATE sem mudança semântica
CREATE OR REPLACE FUNCTION rm.trg_audit_submission()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
    v_changed_by uuid := auth.uid();
    v_volatile_keys text[] := ARRAY['updated_at', 'submitted_at', 'created_at'];
BEGIN
    IF TG_OP = 'DELETE' THEN
        INSERT INTO rm.submission_audit (monthly_report_id, changed_by, action, previous_data)
        VALUES (OLD.id, v_changed_by, 'DELETE', to_jsonb(OLD));
        RETURN OLD;
    ELSIF TG_OP = 'UPDATE' THEN
        IF (to_jsonb(OLD) - v_volatile_keys) IS NOT DISTINCT FROM (to_jsonb(NEW) - v_volatile_keys) THEN
            RETURN NEW;
        END IF;
        INSERT INTO rm.submission_audit (monthly_report_id, changed_by, action, previous_data)
        VALUES (NEW.id, v_changed_by, 'UPDATE', to_jsonb(OLD));
        RETURN NEW;
    ELSE
        INSERT INTO rm.submission_audit (monthly_report_id, changed_by, action, previous_data)
        VALUES (NEW.id, v_changed_by, 'INSERT', NULL);
        RETURN NEW;
    END IF;
END;
$function$;

-- 2. Causa-raiz #2: public.audit_trigger_fn() ignora UPDATE no-op
CREATE OR REPLACE FUNCTION public.audit_trigger_fn()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
    v_old_json jsonb;
    v_new_json jsonb;
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO public.audit_log (table_name, operation, record_id, old_data, new_data)
        VALUES (TG_TABLE_NAME, 'INSERT', NEW.id::TEXT, NULL, to_jsonb(NEW));
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        v_old_json := to_jsonb(OLD);
        v_new_json := to_jsonb(NEW);
        IF (v_old_json - 'updated_at') IS NOT DISTINCT FROM (v_new_json - 'updated_at') THEN
            RETURN NEW;
        END IF;
        INSERT INTO public.audit_log (table_name, operation, record_id, old_data, new_data)
        VALUES (TG_TABLE_NAME, 'UPDATE', NEW.id::TEXT, v_old_json, v_new_json);
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        INSERT INTO public.audit_log (table_name, operation, record_id, old_data, new_data)
        VALUES (TG_TABLE_NAME, 'DELETE', OLD.id::TEXT, to_jsonb(OLD), NULL);
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$function$;

-- 3. Observabilidade FinOps (Admin Técnico ou service_role)
CREATE OR REPLACE FUNCTION public.finops_storage_overview()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, rm, pg_catalog
AS $function$
DECLARE
    v_db_bytes bigint;
    v_top_tables jsonb;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'Acesso negado: apenas Administrador Técnico pode consultar telemetria FinOps.'
            USING ERRCODE = '42501';
    END IF;

    v_db_bytes := pg_database_size(current_database());

    SELECT coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb)
    INTO v_top_tables
    FROM (
        SELECT
            n.nspname AS schema_name,
            c.relname AS table_name,
            round(pg_total_relation_size(c.oid) / 1048576.0, 2) AS total_mb,
            round(pg_relation_size(c.oid) / 1048576.0, 2) AS heap_mb,
            round(pg_indexes_size(c.oid) / 1048576.0, 2) AS index_mb,
            greatest(c.reltuples::bigint, 0) AS est_rows
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE c.relkind = 'r'
          AND n.nspname IN ('public', 'rm')
        ORDER BY pg_total_relation_size(c.oid) DESC
        LIMIT 12
    ) t;

    RETURN jsonb_build_object(
        'measured_at', now(),
        'database_mb', round(v_db_bytes / 1048576.0, 2),
        'free_quota_mb', 500,
        'free_quota_used_pct', round((v_db_bytes / 1048576.0) / 500.0 * 100.0, 1),
        'top_tables', v_top_tables
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.finops_storage_overview() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finops_storage_overview() TO authenticated, service_role;

-- 4. Política de Retenção Governada (Dry-Run por padrão — seguro contra execução acidental)
CREATE OR REPLACE FUNCTION public.finops_run_log_retention(
    p_audit_retention_days integer DEFAULT 180,
    p_zapi_payload_days integer DEFAULT 30,
    p_zapi_noise_days integer DEFAULT 30,
    p_dedupe_rm_audit boolean DEFAULT true,
    p_dry_run boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, rm, pg_catalog
AS $function$
DECLARE
    v_rm_dup_count bigint := 0;
    v_rm_total_before bigint := 0;
    v_audit_purge_count bigint := 0;
    v_audit_total_before bigint := 0;
    v_zapi_noise_count bigint := 0;
    v_zapi_payload_null_count bigint := 0;
    v_zapi_total_before bigint := 0;
    v_volatile_rm_keys text[] := ARRAY['updated_at', 'submitted_at', 'created_at', 'imported_at', 'synced_at'];
    v_noise_actions text[] := ARRAY[
        'PROCESSING',
        'IGNORED',
        'IGNORED_DUE_TO_INVARIANT',
        'IGNORED_NO_PRECEDING_DISPATCH',
        'IGNORED_RECENT_DUPLICATE'
    ];
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'Acesso negado: apenas Administrador Técnico pode executar retenção FinOps.'
            USING ERRCODE = '42501';
    END IF;

    IF p_audit_retention_days < 30 OR p_zapi_payload_days < 7 OR p_zapi_noise_days < 7 THEN
        RAISE EXCEPTION 'Parâmetros de retenção abaixo do mínimo de segurança (audit>=30d, zapi>=7d).'
            USING ERRCODE = '22023';
    END IF;

    SELECT count(*) INTO v_rm_total_before FROM rm.submission_audit;
    SELECT count(*) INTO v_audit_total_before FROM public.audit_log;
    SELECT count(*) INTO v_zapi_total_before FROM public.zapi_smart_interactions;

    IF p_dry_run THEN
        IF p_dedupe_rm_audit THEN
            WITH ordered AS (
                SELECT
                    id,
                    action,
                    previous_data - v_volatile_rm_keys AS core_prev,
                    lag(previous_data - v_volatile_rm_keys) OVER (
                        PARTITION BY monthly_report_id
                        ORDER BY changed_at, id
                    ) AS prior_core_prev
                FROM rm.submission_audit
            )
            SELECT count(*) INTO v_rm_dup_count
            FROM ordered
            WHERE action = 'UPDATE'
              AND core_prev IS NOT DISTINCT FROM prior_core_prev;
        END IF;

        SELECT count(*) INTO v_audit_purge_count
        FROM public.audit_log
        WHERE changed_at < now() - make_interval(days => p_audit_retention_days)
           OR (
               operation = 'UPDATE'
               AND old_data IS NOT NULL
               AND new_data IS NOT NULL
               AND (old_data - 'updated_at') IS NOT DISTINCT FROM (new_data - 'updated_at')
           );

        SELECT count(*) INTO v_zapi_noise_count
        FROM public.zapi_smart_interactions
        WHERE created_at < now() - make_interval(days => p_zapi_noise_days)
          AND action_taken = ANY(v_noise_actions);

        SELECT count(*) INTO v_zapi_payload_null_count
        FROM public.zapi_smart_interactions
        WHERE created_at < now() - make_interval(days => p_zapi_payload_days)
          AND raw_payload IS NOT NULL
          AND NOT (
              created_at < now() - make_interval(days => p_zapi_noise_days)
              AND action_taken = ANY(v_noise_actions)
          );
    ELSE
        -- Execução real (somente com p_dry_run = false explícito)
        IF p_dedupe_rm_audit THEN
            WITH ordered AS (
                SELECT
                    id,
                    action,
                    previous_data - v_volatile_rm_keys AS core_prev,
                    lag(previous_data - v_volatile_rm_keys) OVER (
                        PARTITION BY monthly_report_id
                        ORDER BY changed_at, id
                    ) AS prior_core_prev
                FROM rm.submission_audit
            ),
            victim_ids AS (
                SELECT id
                FROM ordered
                WHERE action = 'UPDATE'
                  AND core_prev IS NOT DISTINCT FROM prior_core_prev
            )
            DELETE FROM rm.submission_audit s
            USING victim_ids v
            WHERE s.id = v.id;
            GET DIAGNOSTICS v_rm_dup_count = ROW_COUNT;
        END IF;

        DELETE FROM public.audit_log
        WHERE changed_at < now() - make_interval(days => p_audit_retention_days)
           OR (
               operation = 'UPDATE'
               AND old_data IS NOT NULL
               AND new_data IS NOT NULL
               AND (old_data - 'updated_at') IS NOT DISTINCT FROM (new_data - 'updated_at')
           );
        GET DIAGNOSTICS v_audit_purge_count = ROW_COUNT;

        DELETE FROM public.zapi_smart_interactions
        WHERE created_at < now() - make_interval(days => p_zapi_noise_days)
          AND action_taken = ANY(v_noise_actions);
        GET DIAGNOSTICS v_zapi_noise_count = ROW_COUNT;

        UPDATE public.zapi_smart_interactions
        SET raw_payload = NULL
        WHERE created_at < now() - make_interval(days => p_zapi_payload_days)
          AND raw_payload IS NOT NULL;
        GET DIAGNOSTICS v_zapi_payload_null_count = ROW_COUNT;
    END IF;

    RETURN jsonb_build_object(
        'dry_run', p_dry_run,
        'executed_at', now(),
        'params', jsonb_build_object(
            'audit_retention_days', p_audit_retention_days,
            'zapi_payload_days', p_zapi_payload_days,
            'zapi_noise_days', p_zapi_noise_days,
            'dedupe_rm_audit', p_dedupe_rm_audit
        ),
        'rm_submission_audit', jsonb_build_object(
            'before', v_rm_total_before,
            'to_remove', v_rm_dup_count,
            'remaining', v_rm_total_before - v_rm_dup_count
        ),
        'public_audit_log', jsonb_build_object(
            'before', v_audit_total_before,
            'to_remove', v_audit_purge_count,
            'remaining', v_audit_total_before - v_audit_purge_count
        ),
        'public_zapi_smart_interactions', jsonb_build_object(
            'before', v_zapi_total_before,
            'noise_to_remove', v_zapi_noise_count,
            'raw_payload_to_nullify', v_zapi_payload_null_count,
            'remaining', v_zapi_total_before - v_zapi_noise_count
        )
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.finops_run_log_retention(integer, integer, integer, boolean, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finops_run_log_retention(integer, integer, integer, boolean, boolean) TO authenticated, service_role;
