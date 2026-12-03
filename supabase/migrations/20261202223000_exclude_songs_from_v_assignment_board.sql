-- ============================================================================
-- Correção M3 — Exclui Cânticos não-designáveis de `v_assignment_board`
-- Data: 2026-12-02
--
-- Regra canônica do RVM: Cânticos (`Cântico Inicial`, `Cântico do Meio`,
-- `Cântico Final`) permanecem intactos em `public.workbook_parts` para a aba
-- Apostila da UI 1 (exibição opcional) e para o S-140, mas não são partes
-- designáveis e não devem compor o quadro de 7 estados (`v_assignment_board`)
-- nem inflar os contadores de `UNSENT` ("A designar / Não Enviado").
-- ============================================================================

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
    WHERE LOWER(COALESCE(wp.tipo_parte, '')) NOT LIKE 'c%ntico%'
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
