-- ============================================================================
-- Migration: 20261220180000_audit_publisher_privilege_impact_trigger.sql
-- Descrição:
--   Garante que TODA alteração de privilégios ou situação de serviço em
--   `public.publishers` (independentemente da origem: UI 1, DAV/UI 4,
--   `external_sync` ou SQL) audite automaticamente as partes futuras ativas
--   do publicador em `public.workbook_parts` (100% por ID):
--     1. Marca `needs_reassignment = true`, `reassignment_reason`,
--        `reassignment_marked_at`, `reassignment_incident_id`,
--        `reassignment_kind` e `reassignment_resolution = 'open'`.
--     2. Vincula `affected_part_ids` e `affected_part_count` na notificação
--        mais recente em `public.publisher_profile_change_notifications`.
--     3. Faz auto-recovery (`auto_recovered`) se o privilégio for restaurado
--        antes da substituição.
--
-- Segurança:
--   - 100% ADITIVA (zero DROP em tabelas existentes).
--   - Executa somente quando há diff real em privilégios/elegibilidade.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.audit_publisher_future_parts_eligibility(
    p_publisher_id text,
    p_pub_data jsonb,
    p_author_label text DEFAULT 'Sistema'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_now timestamptz := now();
    v_when_br text := to_char(v_now AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY, HH24:MI');
    v_author text := COALESCE(NULLIF(TRIM(p_author_label), ''), 'Sistema');
    v_today_monday text := to_char(date_trunc('week', (v_now AT TIME ZONE 'America/Sao_Paulo')::date)::date, 'YYYY-MM-DD');

    v_is_serving boolean := COALESCE((p_pub_data->>'isServing')::boolean, true);
    v_is_not_qualified boolean := COALESCE((p_pub_data->>'isNotQualified')::boolean, false);
    v_req_no_part boolean := COALESCE((p_pub_data->>'requestedNoParticipation')::boolean, false);
    v_indef_paused boolean := COALESCE((p_pub_data->>'isIndefinitelyPaused')::boolean, false);
    v_is_helper_only boolean := COALESCE((p_pub_data->>'isHelperOnly')::boolean, false);

    v_can_preside boolean := COALESCE((p_pub_data->'privileges'->>'canPreside')::boolean, false);
    v_can_talks boolean := COALESCE((p_pub_data->'privileges'->>'canGiveTalks')::boolean, false);
    v_can_student_talks boolean := COALESCE((p_pub_data->'privileges'->>'canGiveStudentTalks')::boolean, false);
    v_can_pray boolean := COALESCE((p_pub_data->'privileges'->>'canPray')::boolean, false);
    v_can_read_cbs boolean := COALESCE((p_pub_data->'privileges'->>'canReadCBS')::boolean, false);
    v_can_conduct_cbs boolean := COALESCE((p_pub_data->'privileges'->>'canConductCBS')::boolean, false);

    v_part record;
    v_tipo_norm text;
    v_mod_norm text;
    v_funcao text;
    v_ineligible_reason text;
    v_kind text;
    v_marked_ids uuid[] := '{}'::uuid[];
    v_marked_count integer := 0;
    v_recovered_count integer := 0;
    v_latest_notif_id bigint;
BEGIN
    IF NULLIF(TRIM(COALESCE(p_publisher_id, '')), '') IS NULL OR p_pub_data IS NULL THEN
        RETURN jsonb_build_object('marked', 0, 'recovered', 0, 'partIds', '[]'::jsonb);
    END IF;

    FOR v_part IN
        SELECT id, week_id, tipo_parte, modalidade, funcao, status,
               needs_reassignment, reassignment_kind, reassignment_resolution, is_chairman_derived
        FROM public.workbook_parts
        WHERE resolved_publisher_id = p_publisher_id
          AND week_id >= v_today_monday
          AND COALESCE(is_chairman_derived, false) = false
          AND UPPER(COALESCE(status, '')) NOT IN ('CONCLUIDA', 'CANCELADA', 'COMPLETED', 'CANCELLED')
    LOOP
        v_tipo_norm := lower(COALESCE(v_part.tipo_parte, ''));
        v_mod_norm := lower(COALESCE(v_part.modalidade, ''));
        v_funcao := COALESCE(v_part.funcao, 'Titular');
        v_ineligible_reason := NULL;

        -- Ignora partes administrativas/cânticos
        IF v_tipo_norm LIKE '%cantico%' OR v_tipo_norm LIKE '%cântico%' OR v_tipo_norm LIKE '%coment%' THEN
            CONTINUE;
        END IF;

        -- 1. Bloqueios globais
        IF NOT v_is_serving THEN
            v_ineligible_reason := 'Publicador inativado/excluído do cadastro';
        ELSIF v_is_not_qualified THEN
            v_ineligible_reason := '[Elegibilidade] Publicador marcado como não qualificado';
        ELSIF v_req_no_part THEN
            v_ineligible_reason := '[Elegibilidade] Publicador solicitou não participar';
        ELSIF v_indef_paused THEN
            v_ineligible_reason := '[Elegibilidade] Publicador em pausa indeterminada';
        ELSIF v_is_helper_only AND v_funcao <> 'Ajudante' THEN
            v_ineligible_reason := '[Elegibilidade] Publicador marcado como somente Ajudante';
        -- 2. Regras específicas por tipo/modalidade
        ELSIF (v_tipo_norm LIKE '%leitor%' AND (v_tipo_norm LIKE '%ebc%' OR v_tipo_norm LIKE '%estudo%'))
              OR v_mod_norm LIKE '%leitor%ebc%' THEN
            IF NOT v_can_read_cbs THEN
                v_ineligible_reason := '[Elegibilidade] Sem privilégio de Leitor do EBC';
            END IF;
        ELSIF (v_tipo_norm LIKE '%dirigente%' AND (v_tipo_norm LIKE '%ebc%' OR v_tipo_norm LIKE '%estudo%'))
              OR v_mod_norm LIKE '%dirigente%ebc%' THEN
            IF NOT v_can_conduct_cbs THEN
                v_ineligible_reason := '[Elegibilidade] Sem privilégio de Dirigente do EBC';
            END IF;
        ELSIF v_tipo_norm LIKE '%presidente%' OR v_mod_norm LIKE '%presid%' THEN
            IF NOT v_can_preside THEN
                v_ineligible_reason := '[Elegibilidade] Sem privilégio de Presidente da RVM';
            END IF;
        ELSIF v_tipo_norm LIKE '%oraç%' OR v_tipo_norm LIKE '%orac%' OR v_mod_norm LIKE '%oraç%' OR v_mod_norm LIKE '%orac%' THEN
            IF NOT v_can_pray THEN
                v_ineligible_reason := '[Elegibilidade] Sem privilégio de Oração';
            END IF;
        ELSIF v_mod_norm LIKE '%discurso de ensino%' OR v_tipo_norm LIKE '%discurso tesouros%' OR v_tipo_norm LIKE '%joias%' OR v_tipo_norm LIKE '%vida crist%' THEN
            IF NOT v_can_talks THEN
                v_ineligible_reason := '[Elegibilidade] Sem privilégio de Discurso de Ensino';
            END IF;
        ELSIF v_mod_norm LIKE '%discurso de estudante%' THEN
            IF NOT v_can_student_talks THEN
                v_ineligible_reason := '[Elegibilidade] Sem privilégio de Discurso de Estudante';
            END IF;
        END IF;

        IF v_ineligible_reason IS NOT NULL THEN
            IF NOT COALESCE(v_part.needs_reassignment, false) THEN
                v_kind := CASE WHEN NOT v_is_serving THEN 'removed' ELSE 'privilege' END;
                UPDATE public.workbook_parts
                   SET needs_reassignment = true,
                       reassignment_reason = v_ineligible_reason || ' (Alterado por ' || v_author || ' em ' || v_when_br || ')',
                       reassignment_marked_at = v_now,
                       reassignment_incident_id = COALESCE(reassignment_incident_id, gen_random_uuid()),
                       reassignment_kind = v_kind,
                       reassignment_resolution = 'open',
                       updated_at = v_now
                 WHERE id = v_part.id;
                v_marked_count := v_marked_count + 1;
                v_marked_ids := array_append(v_marked_ids, v_part.id);
            END IF;
        ELSIF COALESCE(v_part.needs_reassignment, false)
              AND v_part.reassignment_kind IN ('privilege', 'removed')
              AND COALESCE(v_part.reassignment_resolution, 'open') = 'open' THEN
            UPDATE public.workbook_parts
               SET needs_reassignment = false,
                   reassignment_reason = NULL,
                   reassignment_marked_at = NULL,
                   reassignment_resolution = 'auto_recovered',
                   updated_at = v_now
             WHERE id = v_part.id;
            v_recovered_count := v_recovered_count + 1;
        END IF;
    END LOOP;

    -- Vincula affected_part_ids à notificação de perfil mais recente aberta
    IF array_length(v_marked_ids, 1) > 0 THEN
        SELECT id INTO v_latest_notif_id
          FROM public.publisher_profile_change_notifications
         WHERE publisher_id = p_publisher_id
           AND dismissed_at IS NULL
         ORDER BY created_at DESC
         LIMIT 1;

        IF v_latest_notif_id IS NOT NULL THEN
            UPDATE public.publisher_profile_change_notifications
               SET affected_part_ids = v_marked_ids,
                   affected_part_count = array_length(v_marked_ids, 1),
                   severity = 'critical'
             WHERE id = v_latest_notif_id;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'marked', v_marked_count,
        'recovered', v_recovered_count,
        'partIds', to_jsonb(v_marked_ids)
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.trg_audit_publisher_privilege_impact_fn()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_author text;
    v_diff boolean := false;
BEGIN
    IF OLD.data IS NOT DISTINCT FROM NEW.data THEN
        RETURN NEW;
    END IF;

    v_diff := (
        COALESCE((OLD.data->>'isServing')::boolean, true) IS DISTINCT FROM COALESCE((NEW.data->>'isServing')::boolean, true)
        OR COALESCE((OLD.data->>'isNotQualified')::boolean, false) IS DISTINCT FROM COALESCE((NEW.data->>'isNotQualified')::boolean, false)
        OR COALESCE((OLD.data->>'requestedNoParticipation')::boolean, false) IS DISTINCT FROM COALESCE((NEW.data->>'requestedNoParticipation')::boolean, false)
        OR COALESCE((OLD.data->>'isIndefinitelyPaused')::boolean, false) IS DISTINCT FROM COALESCE((NEW.data->>'isIndefinitelyPaused')::boolean, false)
        OR COALESCE((OLD.data->>'isHelperOnly')::boolean, false) IS DISTINCT FROM COALESCE((NEW.data->>'isHelperOnly')::boolean, false)
        OR COALESCE(OLD.data->'privileges', '{}'::jsonb) IS DISTINCT FROM COALESCE(NEW.data->'privileges', '{}'::jsonb)
        OR COALESCE(OLD.data->'privilegesBySection', '{}'::jsonb) IS DISTINCT FROM COALESCE(NEW.data->'privilegesBySection', '{}'::jsonb)
        OR COALESCE(OLD.data->'canonicalProfile'->'extendedPrivileges', '[]'::jsonb) IS DISTINCT FROM COALESCE(NEW.data->'canonicalProfile'->'extendedPrivileges', '[]'::jsonb)
    );

    IF NOT v_diff THEN
        RETURN NEW;
    END IF;

    v_author := COALESCE(
        NULLIF(TRIM(NEW.data->'profileMeta'->>'updatedBy'), ''),
        NULLIF(TRIM(NEW.data->>'updatedBy'), ''),
        'Sistema'
    );

    PERFORM public.audit_publisher_future_parts_eligibility(NEW.id::text, NEW.data, v_author);
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_audit_publisher_privilege_impact ON public.publishers;
CREATE TRIGGER trg_audit_publisher_privilege_impact
    AFTER UPDATE OF data ON public.publishers
    FOR EACH ROW
    EXECUTE FUNCTION public.trg_audit_publisher_privilege_impact_fn();
