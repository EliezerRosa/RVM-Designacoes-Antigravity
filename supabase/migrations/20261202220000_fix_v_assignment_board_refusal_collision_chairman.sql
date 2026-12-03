-- ============================================================================
-- Correção Cirúrgica M3 — `fn_derive_assignment_state` & `v_assignment_board`
-- Data: 2026-12-02
--
-- Corrige 3 divergências reais detectadas na semana 2026-11-30 entre UI 1 e UI 4
-- (100% aditivo — sem DROP, sem alteração de colunas da view, impacto zero no
-- motor M-0…M-12 e na UI 1):
--   1. Recusa histórica vs substituição resolvida: `had_refusal` em
--      `workbook_parts` guarda o histórico do titular anterior. `v_assignment_board`
--      agora escopa envios, confirmações e recusas pelo `publisher_id` do
--      designado ATUAL e respeita a cronologia mais recente (confirmar vs recusar).
--      Se a parte já foi substituída (`is_substitution = true` e
--      `needs_reassignment = false`) e o substituto atual não recusou, não marca
--      falsamente `DECLINED`.
--   2. Falso conflito `Presidente` × `Evento Especial` (ex.: Boletim do Corpo
--      Governante) e `Cântico*`: exclui falsas colisões entre o Presidente e
--      eventos especiais conduzidos pelo próprio Presidente.
--   3. Partes derivadas do Presidente (`is_chairman_derived = true` e
--      `Evento Especial` conduzido pelo Presidente): herdam `has_sent_dispatch`
--      e `has_confirmed` do registro `Presidente` da mesma semana.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_derive_assignment_state(
    p_status text,
    p_publisher_id text,
    p_part_date date,
    p_has_sent_dispatch boolean,
    p_has_confirmed boolean,
    p_has_refusal boolean,
    p_needs_reassignment boolean,
    p_reassignment_reason text,
    p_is_substitution boolean,
    p_has_absence_conflict boolean,
    p_has_schedule_collision boolean,
    p_is_tacit_eligible boolean,
    p_is_chairman_derived boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
    v_norm_status text := UPPER(COALESCE(trim(p_status), ''));
    v_reason text := COALESCE(NULLIF(trim(p_reassignment_reason), ''), '');
    v_resolved_substitution boolean := (
        COALESCE(p_is_substitution, false)
        AND NOT COALESCE(p_needs_reassignment, false)
        AND v_norm_status <> 'REJEITADA'
    );
BEGIN
    IF v_norm_status = 'CONCLUIDA' THEN
        RETURN jsonb_build_object(
            'state', 'COMPLETED',
            'severity', 'ok',
            'reason_code', 'completed',
            'explanation_pt', 'Designação concluída e registrada no histórico de rotação.'
        );
    END IF;

    IF p_publisher_id IS NULL OR trim(p_publisher_id) = '' THEN
        RETURN jsonb_build_object(
            'state', 'UNSENT',
            'severity', 'info',
            'reason_code', 'unassigned',
            'explanation_pt', 'Parte ainda sem publicador designado ou convite não enviado.'
        );
    END IF;

    IF COALESCE(p_has_absence_conflict, false) THEN
        RETURN jsonb_build_object(
            'state', 'CONFLICTING_ABSENCE',
            'severity', 'critical',
            'reason_code', 'absence_overlap',
            'explanation_pt', 'Conflito de ausência: o publicador possui indisponibilidade ativa cobrindo a data desta reunião.'
        );
    END IF;

    -- Recusa ativa: status REJEITADA ou recusa do designado atual.
    -- Quando a parte já foi substituída com sucesso e o novo titular já confirmou,
    -- uma flag histórica `had_refusal` da parte não sobrescreve a confirmação atual.
    IF v_norm_status = 'REJEITADA'
       OR (COALESCE(p_has_refusal, false) AND NOT (v_resolved_substitution AND COALESCE(p_has_confirmed, false))) THEN
        RETURN jsonb_build_object(
            'state', 'DECLINED',
            'severity', 'critical',
            'reason_code', 'publisher_declined',
            'explanation_pt', 'O designado informou impossibilidade (recusa registrada); aguardando substituição.'
        );
    END IF;

    IF v_resolved_substitution AND NOT COALESCE(p_has_sent_dispatch, false) AND NOT COALESCE(p_has_confirmed, false) THEN
        RETURN jsonb_build_object(
            'state', 'REASSIGNED',
            'severity', 'warning',
            'reason_code', 'substituted_unsent',
            'explanation_pt', 'Designação substituída; novo convite S-89 ainda pendente de envio ao substituto.'
        );
    END IF;

    IF COALESCE(p_needs_reassignment, false) THEN
        RETURN jsonb_build_object(
            'state', 'POTENTIAL_CONFLICT',
            'severity', 'warning',
            'reason_code', CASE WHEN v_reason <> '' THEN 'needs_reassignment' ELSE 'conflict_flagged' END,
            'explanation_pt', CASE
                WHEN v_reason <> '' THEN 'Sinalizada para revisão/substituição: ' || v_reason
                ELSE 'Sinalizada para revisão de elegibilidade ou conflito de escala.'
            END
        );
    END IF;

    IF COALESCE(p_has_schedule_collision, false) AND NOT COALESCE(p_is_chairman_derived, false) THEN
        RETURN jsonb_build_object(
            'state', 'POTENTIAL_CONFLICT',
            'severity', 'warning',
            'reason_code', 'same_date_collision',
            'explanation_pt', 'Conflito potencial: o publicador possui outra designação ou escala de apoio na mesma data.'
        );
    END IF;

    IF COALESCE(p_has_confirmed, false) THEN
        RETURN jsonb_build_object(
            'state', 'ACCEPTED',
            'severity', 'ok',
            'reason_code', 'explicit_confirmation',
            'explanation_pt', 'Designação confirmada explicitamente pelo designado.'
        );
    END IF;

    IF COALESCE(p_has_sent_dispatch, false) AND COALESCE(p_is_tacit_eligible, false) AND p_part_date IS NOT NULL AND p_part_date <= (CURRENT_DATE + 2) THEN
        RETURN jsonb_build_object(
            'state', 'ACCEPTED',
            'severity', 'ok',
            'reason_code', 'tacit_acceptance_d2',
            'explanation_pt', 'Aceite tácito aplicado em D-2 (Ancião/Servo Ministerial sem recusa após envio do S-89).'
        );
    END IF;

    IF COALESCE(p_has_sent_dispatch, false) THEN
        RETURN jsonb_build_object(
            'state', 'PENDING',
            'severity', 'info',
            'reason_code', 'awaiting_response',
            'explanation_pt', 'Convite S-89 enviado com sucesso; aguardando confirmação do designado.'
        );
    END IF;

    RETURN jsonb_build_object(
        'state', 'UNSENT',
        'severity', 'info',
        'reason_code', 'not_published_yet',
        'explanation_pt', 'Publicador escalado, mas o convite S-89 ainda não foi enviado.'
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.fn_derive_assignment_state(
    text, text, date, boolean, boolean, boolean, boolean, text, boolean, boolean, boolean, boolean, boolean
) TO authenticated;

CREATE OR REPLACE VIEW public.v_assignment_board
WITH (security_invoker = true) AS
WITH parsed_parts AS (
    SELECT
        wp.id,
        wp.week_id,
        wp.week_display,
        wp.date AS raw_date,
        CASE
            WHEN wp.date ~ '^\d{4}-\d{2}-\d{2}$' THEN wp.date::date
            ELSE NULL
        END AS part_date,
        wp.seq,
        wp.section,
        wp.tipo_parte,
        wp.part_title,
        wp.funcao,
        wp.status,
        wp.resolved_publisher_id AS publisher_id,
        COALESCE(wp.resolved_publisher_name, wp.raw_publisher_name) AS publisher_name,
        COALESCE(wp.had_refusal, false) AS raw_had_refusal,
        COALESCE(wp.needs_reassignment, false) AS needs_reassignment,
        wp.reassignment_reason,
        COALESCE(wp.is_substitution, false) AS is_substitution,
        wp.substituted_publisher_name,
        COALESCE(wp.is_chairman_derived, false) AS is_chairman_derived,
        COALESCE(wp.is_manual_override, false) AS is_manual_override
    FROM public.workbook_parts wp
),
own_events AS (
    SELECT
        pp.*,
        EXISTS (
            SELECT 1
            FROM public.zapi_dispatch_log z
            WHERE z.part_id = pp.id::text
              AND z.dispatch_type = 'PUBLICACAO_S89'
              AND UPPER(COALESCE(z.status, '')) = 'SUCCESS'
              AND (
                  z.publisher_id = pp.publisher_id
                  OR (z.publisher_id IS NULL AND NOT pp.is_substitution)
              )
        ) AS own_has_sent_dispatch,
        GREATEST(
            (
                SELECT MAX(cpr.created_at)
                FROM public.confirmation_portal_responses cpr
                WHERE cpr.part_id = pp.id::text
                  AND UPPER(COALESCE(cpr.response, '')) IN ('CONFIRMED', 'CONFIRMAR', 'ACCEPTED')
                  AND (
                      cpr.publisher_id = pp.publisher_id
                      OR (cpr.publisher_id IS NULL AND NOT pp.is_substitution)
                  )
            ),
            (
                SELECT MAX(zsi.created_at)
                FROM public.zapi_smart_interactions zsi
                WHERE zsi.workbook_part_id = pp.id
                  AND UPPER(COALESCE(zsi.detected_intent, '')) IN ('CONFIRMAR', 'CONFIRM')
                  AND UPPER(COALESCE(zsi.action_taken, '')) NOT IN ('IGNORED', 'ERROR')
                  AND (
                      zsi.publisher_id = pp.publisher_id
                      OR (zsi.publisher_id IS NULL AND NOT pp.is_substitution)
                  )
            )
        ) AS last_confirmed_at,
        GREATEST(
            (
                SELECT MAX(cpr.created_at)
                FROM public.confirmation_portal_responses cpr
                WHERE cpr.part_id = pp.id::text
                  AND UPPER(COALESCE(cpr.response, '')) IN ('REFUSED', 'RECUSAR', 'DECLINED')
                  AND (
                      cpr.publisher_id = pp.publisher_id
                      OR (cpr.publisher_id IS NULL AND NOT pp.is_substitution)
                  )
            ),
            (
                SELECT MAX(zsi.created_at)
                FROM public.zapi_smart_interactions zsi
                WHERE zsi.workbook_part_id = pp.id
                  AND UPPER(COALESCE(zsi.detected_intent, '')) IN ('RECUSAR', 'DECLINE', 'REFUSE')
                  AND UPPER(COALESCE(zsi.action_taken, '')) NOT IN ('IGNORED', 'ERROR')
                  AND (
                      zsi.publisher_id = pp.publisher_id
                      OR (zsi.publisher_id IS NULL AND NOT pp.is_substitution)
                  )
            )
        ) AS last_refused_at
    FROM parsed_parts pp
),
chairman_week_status AS (
    SELECT
        oe.week_id,
        oe.publisher_id,
        BOOL_OR(oe.own_has_sent_dispatch) AS chairman_has_sent,
        BOOL_OR(
            oe.last_confirmed_at IS NOT NULL
            AND (oe.last_refused_at IS NULL OR oe.last_confirmed_at >= oe.last_refused_at)
        ) AS chairman_has_confirmed
    FROM own_events oe
    WHERE LOWER(COALESCE(oe.tipo_parte, '')) = 'presidente'
      AND oe.publisher_id IS NOT NULL
    GROUP BY oe.week_id, oe.publisher_id
),
enriched AS (
    SELECT
        oe.*,
        (
            oe.own_has_sent_dispatch
            OR (
                (oe.is_chairman_derived OR LOWER(COALESCE(oe.tipo_parte, '')) = 'evento especial')
                AND COALESCE(cws.chairman_has_sent, false)
            )
        ) AS has_sent_dispatch,
        (
            (
                oe.last_confirmed_at IS NOT NULL
                AND (oe.last_refused_at IS NULL OR oe.last_confirmed_at >= oe.last_refused_at)
            )
            OR (
                (oe.is_chairman_derived OR LOWER(COALESCE(oe.tipo_parte, '')) = 'evento especial')
                AND oe.last_refused_at IS NULL
                AND COALESCE(cws.chairman_has_confirmed, false)
            )
        ) AS has_confirmed,
        (
            (
                oe.last_refused_at IS NOT NULL
                AND (oe.last_confirmed_at IS NULL OR oe.last_refused_at > oe.last_confirmed_at)
            )
            OR (
                oe.raw_had_refusal
                AND NOT (oe.is_substitution AND NOT oe.needs_reassignment)
                AND NOT (
                    oe.last_confirmed_at IS NOT NULL
                    AND (oe.last_refused_at IS NULL OR oe.last_confirmed_at >= oe.last_refused_at)
                )
            )
        ) AS had_refusal,
        (
            oe.publisher_id IS NOT NULL
            AND oe.part_date IS NOT NULL
            AND EXISTS (
                SELECT 1
                FROM public.publisher_absences pa
                WHERE pa.publisher_id = oe.publisher_id
                  AND pa.is_active = true
                  AND pa.pw_only = false
                  AND oe.part_date BETWEEN pa.start_date AND pa.end_date
            )
        ) AS has_absence_conflict,
        (
            oe.publisher_id IS NOT NULL
            AND oe.part_date IS NOT NULL
            AND NOT oe.is_chairman_derived
            AND LOWER(COALESCE(oe.tipo_parte, '')) NOT LIKE 'c%ntico%'
            AND (
                EXISTS (
                    SELECT 1
                    FROM public.workbook_parts other_wp
                    WHERE other_wp.id <> oe.id
                      AND other_wp.resolved_publisher_id = oe.publisher_id
                      AND other_wp.week_id = oe.week_id
                      AND COALESCE(other_wp.is_chairman_derived, false) = false
                      AND UPPER(COALESCE(other_wp.status, '')) NOT IN ('CANCELADA', 'REJEITADA')
                      AND LOWER(COALESCE(other_wp.tipo_parte, '')) NOT LIKE 'c%ntico%'
                      -- Presidente conduzindo Evento Especial (ex.: Boletim do CG) não é colisão
                      AND NOT (
                          (LOWER(COALESCE(oe.tipo_parte, '')) = 'presidente' AND LOWER(COALESCE(other_wp.tipo_parte, '')) = 'evento especial')
                          OR (LOWER(COALESCE(oe.tipo_parte, '')) = 'evento especial' AND LOWER(COALESCE(other_wp.tipo_parte, '')) = 'presidente')
                      )
                )
                OR EXISTS (
                    SELECT 1
                    FROM public.schedule_slots ss
                    WHERE ss.assignee_publisher_id = oe.publisher_id
                      AND ss.slot_date = oe.part_date
                      AND ss.status NOT IN ('CANCELLED', 'DECLINED')
                )
            )
        ) AS has_schedule_collision,
        EXISTS (
            SELECT 1
            FROM public.publishers pub
            WHERE pub.id = oe.publisher_id
              AND COALESCE(pub.data->>'condition', '') IN ('Ancião', 'Servo Ministerial')
        ) AS is_tacit_eligible
    FROM own_events oe
    LEFT JOIN chairman_week_status cws
      ON cws.week_id = oe.week_id
     AND cws.publisher_id = oe.publisher_id
),
derived AS (
    SELECT
        e.*,
        public.fn_derive_assignment_state(
            e.status,
            e.publisher_id,
            e.part_date,
            e.has_sent_dispatch,
            e.has_confirmed,
            e.had_refusal,
            e.needs_reassignment,
            e.reassignment_reason,
            e.is_substitution,
            e.has_absence_conflict,
            e.has_schedule_collision,
            e.is_tacit_eligible,
            e.is_chairman_derived
        ) AS state_obj
    FROM enriched e
)
SELECT
    d.id,
    d.week_id,
    d.week_display,
    d.part_date,
    d.seq,
    d.section,
    d.tipo_parte,
    d.part_title,
    d.funcao,
    d.status AS legacy_status,
    d.publisher_id,
    d.publisher_name,
    d.state_obj->>'state' AS derived_state,
    d.state_obj->>'severity' AS state_severity,
    d.state_obj->>'reason_code' AS state_reason_code,
    d.state_obj->>'explanation_pt' AS state_explanation_pt,
    d.has_sent_dispatch,
    d.has_confirmed,
    d.had_refusal,
    d.needs_reassignment,
    d.reassignment_reason,
    d.is_substitution,
    d.substituted_publisher_name,
    d.has_absence_conflict,
    d.has_schedule_collision,
    d.is_tacit_eligible,
    d.is_chairman_derived,
    d.is_manual_override
FROM derived d;

GRANT SELECT ON public.v_assignment_board TO authenticated;
