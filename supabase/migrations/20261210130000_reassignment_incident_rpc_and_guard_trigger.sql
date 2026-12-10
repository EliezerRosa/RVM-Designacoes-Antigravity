-- ============================================================================
-- Migration: Invariante de Identidade de Incidentes em Trigger + RPCs (Modelo 1)
-- Data: 2026-12-10
--
-- Garante que TODA abertura ou fechamento de `needs_reassignment` em `workbook_parts`
-- (vindo de UI 1, UI 2, UI 3, UI 4/DAV, Portal S-89, disponibilidade, hg-sync ou bots)
-- mantenha sempre preenchidos deterministicamente:
--   - `reassignment_incident_id` (UUID único por incidente aberto)
--   - `reassignment_kind` ('refusal' | 'availability' | 'privilege' | 'removed' | 'manual_review')
--   - `reassignment_resolution` ('open' | 'auto_swap_approved' | 'manual_decision'
--                                | 'kept_this_time' | 'auto_recovered' | 'replaced' | 'dismissed')
-- ============================================================================

CREATE OR REPLACE FUNCTION public.enforce_workbook_part_reassignment_identity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_was_open boolean := CASE WHEN TG_OP = 'UPDATE' THEN COALESCE(OLD.needs_reassignment, false) ELSE false END;
    v_is_open boolean := COALESCE(NEW.needs_reassignment, false);
    v_reason_lower text := lower(COALESCE(NEW.reassignment_reason, ''));
BEGIN
    -- 1. Abertura de novo incidente (INSERT com needs_reassignment=true ou transição false -> true)
    IF v_is_open AND NOT v_was_open THEN
        -- Gera novo UUID se não informado ou se ainda carrega o UUID de um incidente já encerrado
        IF NEW.reassignment_incident_id IS NULL
           OR (TG_OP = 'UPDATE' AND OLD.reassignment_incident_id IS NOT NULL AND NEW.reassignment_incident_id = OLD.reassignment_incident_id)
        THEN
            NEW.reassignment_incident_id := gen_random_uuid();
        END IF;

        IF NEW.reassignment_kind IS NULL THEN
            NEW.reassignment_kind := CASE
                WHEN NEW.reassignment_reason = 'availability_conflict'
                     OR v_reason_lower ~ '(aus[eê]nc|indispon|availability_conflict|f[eé]rias|viagem)' THEN 'availability'
                WHEN NEW.reassignment_reason IN ('refused_via_portal', 'refused_via_hg')
                     OR (COALESCE(NEW.had_refusal, false) = true AND (TG_OP = 'INSERT' OR COALESCE(OLD.had_refusal, false) = false))
                     OR v_reason_lower ~ '(recus|refused|n[aã]o pode|declin)' THEN 'refusal'
                WHEN v_reason_lower ~ '(exclu[ií]do|removido do|inativ|revogado|desativad)' THEN 'removed'
                WHEN v_reason_lower ~ '(privil[eé]gio|sem privil|apenas como ajudante|condi[cç][aã]o|exige irm[aã]o|exige anci[aã]o)' THEN 'privilege'
                ELSE 'manual_review'
            END;
        END IF;

        IF NEW.reassignment_resolution IS NULL
           OR NEW.reassignment_resolution NOT IN ('open', 'auto_swap_approved', 'manual_decision')
        THEN
            NEW.reassignment_resolution := 'open';
        END IF;

        IF NEW.reassignment_marked_at IS NULL THEN
            NEW.reassignment_marked_at := now();
        END IF;

    -- 2. Fechamento de incidente (transição true -> false)
    ELSIF TG_OP = 'UPDATE' AND v_was_open AND NOT v_is_open THEN
        IF NEW.reassignment_resolution IS NULL
           OR NEW.reassignment_resolution IN ('open', 'auto_swap_approved', 'manual_decision')
        THEN
            IF NEW.resolved_publisher_id IS DISTINCT FROM OLD.resolved_publisher_id
               AND NEW.resolved_publisher_id IS NOT NULL
            THEN
                NEW.reassignment_resolution := 'replaced';
            ELSE
                NEW.reassignment_resolution := 'dismissed';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_workbook_parts_reassignment_identity ON public.workbook_parts;
CREATE TRIGGER trg_workbook_parts_reassignment_identity
BEFORE INSERT OR UPDATE ON public.workbook_parts
FOR EACH ROW
EXECUTE FUNCTION public.enforce_workbook_part_reassignment_identity();

-- ----------------------------------------------------------------------------
-- Atualização explícita (100% retrocompatível) das RPCs canônicas
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.clear_part_reassignment_flag(p_part_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'unauthorized');
    END IF;
    UPDATE workbook_parts
       SET needs_reassignment = FALSE,
           reassignment_reason = NULL,
           reassignment_marked_at = NULL,
           reassignment_resolution = CASE
               WHEN needs_reassignment = TRUE THEN 'dismissed'
               ELSE reassignment_resolution
           END
     WHERE id = p_part_id;
    RETURN jsonb_build_object('success', true);
END;
$$;
GRANT EXECUTE ON FUNCTION public.clear_part_reassignment_flag(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.midweek_reassign_part(
    p_part_id uuid,
    p_new_publisher_id text,
    p_reason text DEFAULT NULL,
    p_is_substitution boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_part record;
    v_new_pub_name text;
    v_actor_pub text;
    v_prev_name text;
    v_effective_sub boolean;
    v_summary text;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        PERFORM public.assert_capability('schedules.midweek.manage', 'midweek.reassignPart', p_part_id::text);
    END IF;

    SELECT id, week_id, tipo_parte, part_title, resolved_publisher_id, resolved_publisher_name, raw_publisher_name, status, needs_reassignment
    INTO v_part
    FROM public.workbook_parts
    WHERE id = p_part_id;

    IF v_part.id IS NULL THEN
        RAISE EXCEPTION 'Parte de Meio de Semana não encontrada: %', p_part_id USING ERRCODE = 'P0002';
    END IF;

    IF coalesce(v_part.tipo_parte, '') ILIKE 'Cântico%' THEN
        RAISE EXCEPTION 'Cânticos da apostila não aceitam designação de publicador.' USING ERRCODE = '22023';
    END IF;

    IF coalesce(v_part.status, '') IN ('CANCELADA', 'CONCLUIDA') THEN
        RAISE EXCEPTION 'Não é possível redesignar uma parte já %.', v_part.status USING ERRCODE = '22023';
    END IF;

    SELECT data ->> 'name' INTO v_new_pub_name
    FROM public.publishers
    WHERE id = p_new_publisher_id AND congregation_id = v_cong_id;

    IF v_new_pub_name IS NULL THEN
        RAISE EXCEPTION 'Publicador de destino não encontrado: %', p_new_publisher_id USING ERRCODE = 'P0002';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    v_prev_name := coalesce(v_part.resolved_publisher_name, v_part.raw_publisher_name);
    v_effective_sub := coalesce(p_is_substitution, true)
        AND v_part.resolved_publisher_id IS NOT NULL
        AND v_part.resolved_publisher_id <> p_new_publisher_id;

    UPDATE public.workbook_parts
    SET resolved_publisher_id = p_new_publisher_id,
        resolved_publisher_name = v_new_pub_name,
        raw_publisher_name = v_new_pub_name,
        status = 'DESIGNADA',
        status_changed_at = now(),
        is_manual_override = true,
        is_substitution = v_effective_sub,
        substituted_publisher_name = CASE WHEN v_effective_sub THEN v_prev_name ELSE substituted_publisher_name END,
        needs_reassignment = false,
        reassignment_reason = NULL,
        reassignment_marked_at = NULL,
        reassignment_resolution = CASE WHEN coalesce(v_part.needs_reassignment, false) THEN 'replaced' ELSE reassignment_resolution END,
        updated_at = now()
    WHERE id = p_part_id;

    v_summary := CASE
        WHEN v_effective_sub THEN
            format('Substituição DAV: %s → %s.%s',
                coalesce(v_prev_name, 'Sem titular'),
                v_new_pub_name,
                CASE WHEN nullif(trim(coalesce(p_reason, '')), '') IS NOT NULL THEN ' Motivo: ' || trim(p_reason) ELSE '' END
            )
        ELSE
            format('Designação manual DAV para %s.%s',
                v_new_pub_name,
                CASE WHEN nullif(trim(coalesce(p_reason, '')), '') IS NOT NULL THEN ' Motivo: ' || trim(p_reason) ELSE '' END
            )
    END;

    INSERT INTO public.assignment_explanations (
        congregation_id, workbook_part_id, publisher_id, derived_state,
        decision_source, rules_version, summary_pt, factors, created_by
    ) VALUES (
        v_cong_id,
        p_part_id,
        p_new_publisher_id,
        CASE WHEN v_effective_sub THEN 'REASSIGNED' ELSE 'UNSENT' END,
        CASE WHEN v_effective_sub THEN 'substitution' ELSE 'manual_override' END,
        'dav-p3-v1',
        v_summary,
        jsonb_build_array(
            jsonb_build_object(
                'code', 'dav_manual_reassignment',
                'label', 'Redesignação Auditável DAV',
                'passed', true,
                'detail', v_summary
            )
        ),
        coalesce(v_actor_pub, auth.uid()::text, 'system')
    );

    RETURN jsonb_build_object(
        'partId', p_part_id,
        'weekId', v_part.week_id,
        'previousPublisherName', v_prev_name,
        'newPublisherId', p_new_publisher_id,
        'newPublisherName', v_new_pub_name,
        'isSubstitution', v_effective_sub,
        'status', 'DESIGNADA'
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.midweek_set_reassignment_flag(
    p_part_id uuid,
    p_needs_reassignment boolean,
    p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_part record;
    v_actor_pub text;
    v_clean_reason text := nullif(trim(coalesce(p_reason, '')), '');
    v_summary text;
    v_flag boolean := coalesce(p_needs_reassignment, false);
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
        PERFORM public.assert_capability('schedules.midweek.manage', 'midweek.setReassignmentFlag', p_part_id::text);
    END IF;

    SELECT id, week_id, tipo_parte, resolved_publisher_id, resolved_publisher_name, needs_reassignment
    INTO v_part
    FROM public.workbook_parts
    WHERE id = p_part_id;

    IF v_part.id IS NULL THEN
        RAISE EXCEPTION 'Parte de Meio de Semana não encontrada: %', p_part_id USING ERRCODE = 'P0002';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    UPDATE public.workbook_parts
    SET needs_reassignment = v_flag,
        reassignment_reason = CASE WHEN v_flag THEN coalesce(v_clean_reason, 'Marcada manualmente para substituição') ELSE NULL END,
        reassignment_marked_at = CASE WHEN v_flag THEN now() ELSE NULL END,
        reassignment_incident_id = CASE WHEN v_flag THEN gen_random_uuid() ELSE reassignment_incident_id END,
        reassignment_kind = CASE WHEN v_flag THEN 'manual_review' ELSE reassignment_kind END,
        reassignment_resolution = CASE
            WHEN v_flag THEN 'open'
            WHEN coalesce(v_part.needs_reassignment, false) THEN 'dismissed'
            ELSE reassignment_resolution
        END,
        updated_at = now()
    WHERE id = p_part_id;

    v_summary := CASE
        WHEN v_flag THEN
            'Marcada para substituição via DAV' || coalesce(': ' || v_clean_reason, '.')
        ELSE
            'Sinalização de substituição limpa manualmente via DAV.'
    END;

    INSERT INTO public.assignment_explanations (
        congregation_id, workbook_part_id, publisher_id, derived_state,
        decision_source, rules_version, summary_pt, factors, created_by
    ) VALUES (
        v_cong_id,
        p_part_id,
        v_part.resolved_publisher_id,
        CASE WHEN v_flag THEN 'DECLINED' ELSE 'PENDING' END,
        'manual_override',
        'dav-p3-v1',
        v_summary,
        jsonb_build_array(
            jsonb_build_object(
                'code', 'dav_reassignment_flag',
                'label', 'Sinalização de Substituição',
                'passed', NOT v_flag,
                'detail', v_summary
            )
        ),
        coalesce(v_actor_pub, auth.uid()::text, 'system')
    );

    RETURN jsonb_build_object(
        'partId', p_part_id,
        'needsReassignment', v_flag,
        'reassignmentReason', CASE WHEN v_flag THEN coalesce(v_clean_reason, 'Marcada manualmente para substituição') ELSE NULL END
    );
END;
$function$;
