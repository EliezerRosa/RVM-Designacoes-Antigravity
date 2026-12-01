-- ============================================================================
-- Onda 4 (M3 + M5) — 7 Estados Derivados & Explicabilidade de Designações +
--                    Mensageria Unificada & FinOps IA Observável
-- ============================================================================
-- Padrão: Expand-and-Bridge (100% aditivo; zero alteração no motor M-0…M-12,
-- zero alteração nos 6 logs legados de mensageria e zero alteração na UI 1).
--
-- M3 (Estados Derivados & Explicabilidade):
--   - Tabela `public.assignment_explanations`
--   - Função pura `public.fn_derive_assignment_state(...)`
--   - View `public.v_assignment_board` (security_invoker)
--   - RPCs SECURITY DEFINER:
--       assignment_get_week_board, assignment_explain_part,
--       assignment_record_explanation
--
-- M5 (Mensageria Unificada & FinOps IA):
--   - Tabelas `message_templates`, `message_queue` (I-M1 dedupe_key),
--     `message_dispatches`, `message_interactions`, `ai_decision_log`,
--     `ai_budget_policies`
--   - Views `v_unified_message_timeline`, `v_ai_finops_monthly` (security_invoker)
--   - RPCs SECURITY DEFINER:
--       messaging_list_templates, messaging_enqueue, messaging_get_timeline,
--       ai_record_decision, ai_get_finops_summary, ai_set_budget_policy
--
-- Rollback:
--   DROP das 9 RPCs + fn_derive_assignment_state, das 3 views e das 7 tabelas
--   aditivas abaixo. Nenhuma tabela pré-existente é modificada.
-- ============================================================================

-- ============================================================================
-- 1. M3 — TABELA DE EXPLICABILIDADE DE DESIGNAÇÕES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.assignment_explanations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL
        DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id) ON DELETE RESTRICT,
    workbook_part_id uuid NOT NULL
        REFERENCES public.workbook_parts(id) ON DELETE CASCADE,
    publisher_id text
        REFERENCES public.publishers(id) ON DELETE SET NULL,
    derived_state text NOT NULL CHECK (derived_state IN (
        'UNSENT',
        'PENDING',
        'ACCEPTED',
        'DECLINED',
        'REASSIGNED',
        'CONFLICTING_ABSENCE',
        'POTENTIAL_CONFLICT',
        'COMPLETED'
    )),
    decision_source text NOT NULL DEFAULT 'deterministic_engine' CHECK (decision_source IN (
        'deterministic_engine',
        'manual_override',
        'substitution',
        'state_derivation'
    )),
    rules_version text,
    summary_pt text NOT NULL,
    factors jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_by text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_assignment_explanations_part
    ON public.assignment_explanations (workbook_part_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_assignment_explanations_pub
    ON public.assignment_explanations (publisher_id, created_at DESC);

ALTER TABLE public.assignment_explanations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS assignment_explanations_select ON public.assignment_explanations;
CREATE POLICY assignment_explanations_select ON public.assignment_explanations
    FOR SELECT TO authenticated USING (
        public.is_admin()
        OR public.has_effective_capability('schedules.view')
        OR public.has_effective_capability('schedules.midweek.manage')
        OR publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    );

DROP POLICY IF EXISTS assignment_explanations_write ON public.assignment_explanations;
CREATE POLICY assignment_explanations_write ON public.assignment_explanations
    FOR ALL TO authenticated
    USING (public.is_admin() OR public.has_effective_capability('schedules.midweek.manage'))
    WITH CHECK (public.is_admin() OR public.has_effective_capability('schedules.midweek.manage'));

-- ============================================================================
-- 2. M3 — FUNÇÃO PURA DOS 7 ESTADOS DERIVADOS (`fn_derive_assignment_state`)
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
AS $$
DECLARE
    v_norm_status text := UPPER(COALESCE(trim(p_status), ''));
    v_reason text := COALESCE(NULLIF(trim(p_reassignment_reason), ''), '');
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

    IF v_norm_status = 'REJEITADA' OR COALESCE(p_has_refusal, false) THEN
        RETURN jsonb_build_object(
            'state', 'DECLINED',
            'severity', 'critical',
            'reason_code', 'publisher_declined',
            'explanation_pt', 'O designado informou impossibilidade (recusa registrada); aguardando substituição.'
        );
    END IF;

    IF COALESCE(p_is_substitution, false) AND COALESCE(p_needs_reassignment, false) = false AND NOT COALESCE(p_has_sent_dispatch, false) THEN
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

-- ============================================================================
-- 3. M3 — VIEW OFICIAL `v_assignment_board` (7 Estados Derivados ao Vivo)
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
        COALESCE(wp.had_refusal, false) AS had_refusal,
        COALESCE(wp.needs_reassignment, false) AS needs_reassignment,
        wp.reassignment_reason,
        COALESCE(wp.is_substitution, false) AS is_substitution,
        wp.substituted_publisher_name,
        COALESCE(wp.is_chairman_derived, false) AS is_chairman_derived,
        COALESCE(wp.is_manual_override, false) AS is_manual_override
    FROM public.workbook_parts wp
),
enriched AS (
    SELECT
        pp.*,
        EXISTS (
            SELECT 1
            FROM public.zapi_dispatch_log z
            WHERE z.part_id = pp.id::text
              AND z.dispatch_type = 'PUBLICACAO_S89'
              AND UPPER(COALESCE(z.status, '')) = 'SUCCESS'
        ) AS has_sent_dispatch,
        (
            EXISTS (
                SELECT 1
                FROM public.confirmation_portal_responses cpr
                WHERE cpr.part_id = pp.id::text
                  AND UPPER(COALESCE(cpr.response, '')) IN ('CONFIRMED', 'CONFIRMAR', 'ACCEPTED')
            )
            OR EXISTS (
                SELECT 1
                FROM public.zapi_smart_interactions zsi
                WHERE zsi.workbook_part_id = pp.id
                  AND UPPER(COALESCE(zsi.detected_intent, '')) IN ('CONFIRMAR', 'CONFIRM')
                  AND UPPER(COALESCE(zsi.action_taken, '')) NOT IN ('IGNORED', 'ERROR')
            )
        ) AS has_confirmed,
        (
            pp.publisher_id IS NOT NULL
            AND pp.part_date IS NOT NULL
            AND EXISTS (
                SELECT 1
                FROM public.publisher_absences pa
                WHERE pa.publisher_id = pp.publisher_id
                  AND pa.is_active = true
                  AND pa.pw_only = false
                  AND pp.part_date BETWEEN pa.start_date AND pa.end_date
            )
        ) AS has_absence_conflict,
        (
            pp.publisher_id IS NOT NULL
            AND pp.part_date IS NOT NULL
            AND NOT pp.is_chairman_derived
            AND (
                EXISTS (
                    SELECT 1
                    FROM public.workbook_parts other_wp
                    WHERE other_wp.id <> pp.id
                      AND other_wp.resolved_publisher_id = pp.publisher_id
                      AND other_wp.week_id = pp.week_id
                      AND COALESCE(other_wp.is_chairman_derived, false) = false
                      AND UPPER(COALESCE(other_wp.status, '')) NOT IN ('CANCELADA', 'REJEITADA')
                )
                OR EXISTS (
                    SELECT 1
                    FROM public.schedule_slots ss
                    WHERE ss.assignee_publisher_id = pp.publisher_id
                      AND ss.slot_date = pp.part_date
                      AND ss.status NOT IN ('CANCELLED', 'DECLINED')
                )
            )
        ) AS has_schedule_collision,
        EXISTS (
            SELECT 1
            FROM public.publishers pub
            WHERE pub.id = pp.publisher_id
              AND COALESCE(pub.data->>'condition', '') IN ('Ancião', 'Servo Ministerial')
        ) AS is_tacit_eligible
    FROM parsed_parts pp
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

-- ============================================================================
-- 4. M3 — RPCs TRANSACIONAIS SECURITY DEFINER
-- ============================================================================
CREATE OR REPLACE FUNCTION public.assignment_get_week_board(
    p_week_id text DEFAULT NULL,
    p_limit integer DEFAULT 80
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_profile record;
    v_can_view_all boolean := false;
    v_target_week text := NULLIF(trim(COALESCE(p_week_id, '')), '');
    v_rows jsonb := '[]'::jsonb;
    v_counts jsonb := '{}'::jsonb;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
    END IF;

    SELECT id, publisher_id, role
    INTO v_profile
    FROM public.profiles
    WHERE id = v_uid
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Perfil autenticado não localizado.' USING ERRCODE = '42501';
    END IF;

    v_can_view_all := (
        v_profile.role = 'admin'
        OR public.has_effective_capability('schedules.view')
        OR public.has_effective_capability('schedules.midweek.manage')
    );

    IF NOT v_can_view_all AND v_profile.publisher_id IS NULL THEN
        RAISE EXCEPTION 'Permissão insuficiente para consultar o quadro de designações.'
            USING ERRCODE = '42501';
    END IF;

    IF v_target_week IS NULL THEN
        SELECT b.week_id
        INTO v_target_week
        FROM public.v_assignment_board b
        WHERE b.part_date >= CURRENT_DATE - 3
        ORDER BY b.part_date ASC NULLS LAST
        LIMIT 1;

        IF v_target_week IS NULL THEN
            SELECT b.week_id
            INTO v_target_week
            FROM public.v_assignment_board b
            ORDER BY b.part_date DESC NULLS LAST
            LIMIT 1;
        END IF;
    END IF;

    WITH scoped AS (
        SELECT *
        FROM public.v_assignment_board b
        WHERE (v_target_week IS NULL OR b.week_id = v_target_week)
          AND (v_can_view_all OR b.publisher_id = v_profile.publisher_id)
        ORDER BY b.part_date ASC NULLS LAST, b.seq ASC NULLS LAST
        LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 80), 200))
    )
    SELECT
        COALESCE(jsonb_agg(to_jsonb(scoped)), '[]'::jsonb),
        COALESCE((
            SELECT jsonb_object_agg(derived_state, cnt)
            FROM (
                SELECT derived_state, count(*)::int AS cnt
                FROM scoped
                GROUP BY derived_state
            ) c
        ), '{}'::jsonb)
    INTO v_rows, v_counts
    FROM scoped;

    RETURN jsonb_build_object(
        'weekId', v_target_week,
        'scope', CASE WHEN v_can_view_all THEN 'congregation' ELSE 'self_only' END,
        'total', jsonb_array_length(v_rows),
        'counts', v_counts,
        'rows', v_rows
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.assignment_explain_part(
    p_part_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_profile record;
    v_can_view_all boolean := false;
    v_board record;
    v_history jsonb := '[]'::jsonb;
    v_factors jsonb := '[]'::jsonb;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
    END IF;

    SELECT id, publisher_id, role
    INTO v_profile
    FROM public.profiles
    WHERE id = v_uid
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Perfil autenticado não localizado.' USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO v_board
    FROM public.v_assignment_board b
    WHERE b.id = p_part_id
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Parte não localizada: %.', p_part_id USING ERRCODE = 'P0002';
    END IF;

    v_can_view_all := (
        v_profile.role = 'admin'
        OR public.has_effective_capability('schedules.view')
        OR public.has_effective_capability('schedules.midweek.manage')
    );

    IF NOT v_can_view_all AND v_board.publisher_id IS DISTINCT FROM v_profile.publisher_id THEN
        RAISE EXCEPTION 'Permissão insuficiente para inspecionar esta designação.'
            USING ERRCODE = '42501';
    END IF;

    v_factors := jsonb_build_array(
        jsonb_build_object(
            'code', 'assignment_present',
            'label', 'Publicador designado',
            'passed', v_board.publisher_id IS NOT NULL,
            'detail', COALESCE(v_board.publisher_name, 'Sem designado')
        ),
        jsonb_build_object(
            'code', 'absence_check',
            'label', 'Sem conflito de ausência',
            'passed', NOT v_board.has_absence_conflict,
            'detail', CASE WHEN v_board.has_absence_conflict THEN 'Ausência ativa cobre a data da reunião' ELSE 'Disponível na data' END
        ),
        jsonb_build_object(
            'code', 'collision_check',
            'label', 'Sem colisão na mesma data',
            'passed', NOT v_board.has_schedule_collision,
            'detail', CASE WHEN v_board.has_schedule_collision THEN 'Outra parte ou escala de apoio na mesma data' ELSE 'Sem colisões detectadas' END
        ),
        jsonb_build_object(
            'code', 'dispatch_status',
            'label', 'Envio S-89',
            'passed', v_board.has_sent_dispatch,
            'detail', CASE WHEN v_board.has_sent_dispatch THEN 'Convite S-89 enviado com sucesso' ELSE 'Ainda não publicado/enviado' END
        ),
        jsonb_build_object(
            'code', 'confirmation_status',
            'label', 'Resposta do designado',
            'passed', v_board.has_confirmed AND NOT v_board.had_refusal,
            'detail', CASE
                WHEN v_board.had_refusal THEN 'Recusa registrada'
                WHEN v_board.has_confirmed THEN 'Confirmado explicitamente'
                WHEN v_board.is_tacit_eligible THEN 'Elegível para aceite tácito em D-2'
                ELSE 'Aguardando resposta'
            END
        )
    );

    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', ae.id,
            'derivedState', ae.derived_state,
            'decisionSource', ae.decision_source,
            'rulesVersion', ae.rules_version,
            'summaryPt', ae.summary_pt,
            'factors', ae.factors,
            'createdBy', ae.created_by,
            'createdAt', ae.created_at
        ) ORDER BY ae.created_at DESC
    ), '[]'::jsonb)
    INTO v_history
    FROM public.assignment_explanations ae
    WHERE ae.workbook_part_id = p_part_id;

    RETURN jsonb_build_object(
        'part', to_jsonb(v_board),
        'liveFactors', v_factors,
        'recordedExplanations', v_history
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.assignment_record_explanation(
    p_part_id uuid,
    p_summary_pt text,
    p_factors jsonb DEFAULT '[]'::jsonb,
    p_decision_source text DEFAULT 'deterministic_engine',
    p_rules_version text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_auth jsonb;
    v_board record;
    v_id uuid;
BEGIN
    v_auth := public.assert_capability('schedules.midweek.manage', 'congregation', NULL);

    IF NULLIF(trim(COALESCE(p_summary_pt, '')), '') IS NULL THEN
        RAISE EXCEPTION 'Resumo explicativo obrigatório.' USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_board
    FROM public.v_assignment_board b
    WHERE b.id = p_part_id
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Parte não localizada: %.', p_part_id USING ERRCODE = 'P0002';
    END IF;

    INSERT INTO public.assignment_explanations (
        congregation_id,
        workbook_part_id,
        publisher_id,
        derived_state,
        decision_source,
        rules_version,
        summary_pt,
        factors,
        created_by
    ) VALUES (
        (v_auth->>'congregationId')::uuid,
        p_part_id,
        v_board.publisher_id,
        v_board.derived_state,
        COALESCE(NULLIF(trim(p_decision_source), ''), 'deterministic_engine'),
        NULLIF(trim(COALESCE(p_rules_version, '')), ''),
        trim(p_summary_pt),
        COALESCE(p_factors, '[]'::jsonb),
        COALESCE(v_auth->>'actorPublisherId', v_auth->>'profileId')
    )
    RETURNING id INTO v_id;

    RETURN jsonb_build_object(
        'id', v_id,
        'partId', p_part_id,
        'derivedState', v_board.derived_state,
        'summaryPt', trim(p_summary_pt)
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.assignment_get_week_board(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assignment_explain_part(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assignment_record_explanation(uuid, text, jsonb, text, text) TO authenticated;

-- ============================================================================
-- 5. M5 — MENSAGERIA UNIFICADA (Templates, Fila Idempotente, Envios, Respostas)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.message_templates (
    key text PRIMARY KEY,
    channel text NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp', 'push', 'email', 'in_app')),
    title_pt text NOT NULL,
    body_pt text NOT NULL,
    buttons jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(buttons) = 'array' AND jsonb_array_length(buttons) <= 3),
    tone text NOT NULL DEFAULT 'neutro' CHECK (tone IN ('irmao', 'irma', 'neutro')),
    requires_consent boolean NOT NULL DEFAULT false,
    version smallint NOT NULL DEFAULT 1,
    is_active boolean NOT NULL DEFAULT true,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.message_queue (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL
        DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id) ON DELETE RESTRICT,
    template_key text NOT NULL REFERENCES public.message_templates(key) ON DELETE RESTRICT,
    publisher_id text REFERENCES public.publishers(id) ON DELETE SET NULL,
    channel text NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp', 'push', 'email', 'in_app')),
    payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    status text NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'SENDING', 'SENT', 'FAILED', 'CANCELLED')),
    attempts smallint NOT NULL DEFAULT 0,
    not_before timestamptz NOT NULL DEFAULT now(),
    dedupe_key text,
    created_by text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Invariante I-M1: idempotência por janela via dedupe_key único por congregação
CREATE UNIQUE INDEX IF NOT EXISTS uq_message_queue_dedupe
    ON public.message_queue (congregation_id, dedupe_key)
    WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_message_queue_status
    ON public.message_queue (status, not_before);

CREATE TABLE IF NOT EXISTS public.message_dispatches (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL
        DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id) ON DELETE RESTRICT,
    queue_id uuid REFERENCES public.message_queue(id) ON DELETE SET NULL,
    template_key text REFERENCES public.message_templates(key) ON DELETE SET NULL,
    publisher_id text REFERENCES public.publishers(id) ON DELETE SET NULL,
    channel text NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp', 'push', 'email', 'in_app')),
    provider text NOT NULL DEFAULT 'zapi',
    provider_message_id text,
    workbook_part_id uuid REFERENCES public.workbook_parts(id) ON DELETE SET NULL,
    schedule_slot_id uuid REFERENCES public.schedule_slots(id) ON DELETE SET NULL,
    form_instance_id uuid REFERENCES public.form_instances(id) ON DELETE SET NULL,
    status text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'delivered', 'read', 'failed')),
    content_preview text,
    sent_at timestamptz NOT NULL DEFAULT now(),
    error text
);

CREATE INDEX IF NOT EXISTS idx_message_dispatches_pub
    ON public.message_dispatches (publisher_id, sent_at DESC);

CREATE TABLE IF NOT EXISTS public.message_interactions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL
        DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id) ON DELETE RESTRICT,
    dispatch_id uuid REFERENCES public.message_dispatches(id) ON DELETE SET NULL,
    publisher_id text REFERENCES public.publishers(id) ON DELETE SET NULL,
    kind text NOT NULL DEFAULT 'text' CHECK (kind IN ('button', 'text', 'audio', 'image', 'list')),
    raw_text text,
    button_id text,
    resolution text NOT NULL DEFAULT 'deterministic' CHECK (resolution IN ('deterministic', 'cache', 'verifier', 'llm', 'human')),
    resolved_intent text,
    confidence numeric(5,4),
    received_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_message_interactions_pub
    ON public.message_interactions (publisher_id, received_at DESC);

-- Seed idempotente dos templates canônicos (≤ 3 botões nativos cada)
INSERT INTO public.message_templates (key, channel, title_pt, body_pt, buttons, tone, requires_consent, version)
VALUES
    ('S89_CONVITE', 'whatsapp', 'Convite de Designação S-89',
     'Olá {{nome}}, você tem uma designação em {{data}}: {{parte}}. Toque em Confirmar ou Informar impedimento.',
     '[{"id":"CONFIRMAR","label":"Confirmar"},{"id":"RECUSAR","label":"Não poderei"}]'::jsonb, 'neutro', false, 1),
    ('LEMBRETE_D7', 'whatsapp', 'Lembrete de Designação (D-7)',
     'Lembrete cordial: sua designação ({{parte}}) está agendada para {{data}}.',
     '[{"id":"CONFIRMAR","label":"Confirmar"},{"id":"RECUSAR","label":"Não poderei"}]'::jsonb, 'neutro', false, 1),
    ('LEMBRETE_D2', 'whatsapp', 'Lembrete de Designação (D-2)',
     'Sua designação ({{parte}}) será em 2 dias ({{data}}). Obrigado pelo seu empenho!',
     '[{"id":"CONFIRMAR","label":"Confirmado"}]'::jsonb, 'neutro', false, 1),
    ('RESUMO_PROXIMAS', 'whatsapp', 'Resumo de Próximas Designações',
     'Resumo das suas próximas designações programadas: {{lista}}',
     '[]'::jsonb, 'neutro', false, 1),
    ('RM_COBRANCA', 'whatsapp', 'Lembrete de Relatório Mensal (S-4)',
     'Olá {{nome}}, já está aberto o envio do relatório de serviço de campo de {{mes}}.',
     '[{"id":"PREGUEI","label":"Participei"},{"id":"NAO_PREGUEI","label":"Não participei"}]'::jsonb, 'neutro', false, 1),
    ('TERRITORIO_VENCIDO', 'whatsapp', 'Aviso de Prazo de Território (S-13)',
     'O território {{codigo}} ({{nome_territorio}}) completou o prazo de 4 meses. Deseja devolver ou renovar?',
     '[{"id":"DEVOLVER","label":"Devolver"},{"id":"MANTER","label":"Concluindo"}]'::jsonb, 'neutro', false, 1)
ON CONFLICT (key) DO NOTHING;

-- ============================================================================
-- 6. M5 — FINOPS IA OBSERVÁVEL (`ai_decision_log` + `ai_budget_policies`)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ai_decision_log (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL
        DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id) ON DELETE RESTRICT,
    layer text NOT NULL CHECK (layer IN (
        'L0_rules',
        'L1_cache',
        'L2_verifier',
        'L3_small_llm',
        'L4_frontier',
        'L5_human'
    )),
    channel text NOT NULL DEFAULT 'conversa' CHECK (channel IN ('conversa', 'mobile', 'whatsapp', 'cron', 'classic_rvm', 'desktop_suite')),
    context_class text,
    action_id text,
    provider text,
    model text,
    prompt_version text,
    input_tokens integer NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
    output_tokens integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
    cost_usd numeric(12,6) NOT NULL DEFAULT 0 CHECK (cost_usd >= 0),
    latency_ms integer NOT NULL DEFAULT 0 CHECK (latency_ms >= 0),
    confidence numeric(5,4),
    resolved_by text,
    pii_scope text NOT NULL DEFAULT 'none' CHECK (pii_scope IN ('none', 'pseudonymized', 'minimal')),
    shadow_mode boolean NOT NULL DEFAULT false,
    interaction_id uuid REFERENCES public.message_interactions(id) ON DELETE SET NULL,
    actor_publisher_id text REFERENCES public.publishers(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_decision_log_month_layer
    ON public.ai_decision_log (congregation_id, created_at DESC, layer);

CREATE TABLE IF NOT EXISTS public.ai_budget_policies (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    congregation_id uuid NOT NULL UNIQUE
        DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
        REFERENCES public.congregations(id) ON DELETE RESTRICT,
    monthly_budget_usd numeric(10,4) NOT NULL DEFAULT 3.0000 CHECK (monthly_budget_usd >= 0),
    warn_threshold_pct numeric(5,2) NOT NULL DEFAULT 80.00 CHECK (warn_threshold_pct > 0 AND warn_threshold_pct <= 100),
    hard_stop_pct numeric(5,2) NOT NULL DEFAULT 100.00 CHECK (hard_stop_pct >= warn_threshold_pct AND hard_stop_pct <= 100),
    l2_shadow_mode boolean NOT NULL DEFAULT true,
    l3_enabled boolean NOT NULL DEFAULT true,
    updated_by text,
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.ai_budget_policies (congregation_id, monthly_budget_usd, warn_threshold_pct, hard_stop_pct, l2_shadow_mode, l3_enabled)
VALUES ('40a1feb0-25eb-4290-9083-31c771248c5f'::uuid, 3.0000, 80.00, 100.00, true, true)
ON CONFLICT (congregation_id) DO NOTHING;

-- RLS estrita em todas as 6 tabelas de M5
ALTER TABLE public.message_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_dispatches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_interactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_decision_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_budget_policies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS message_templates_select ON public.message_templates;
CREATE POLICY message_templates_select ON public.message_templates
    FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS message_templates_write ON public.message_templates;
CREATE POLICY message_templates_write ON public.message_templates
    FOR ALL TO authenticated
    USING (public.is_admin() OR public.has_effective_capability('governance.integrations'))
    WITH CHECK (public.is_admin() OR public.has_effective_capability('governance.integrations'));

DROP POLICY IF EXISTS message_queue_select ON public.message_queue;
CREATE POLICY message_queue_select ON public.message_queue
    FOR SELECT TO authenticated USING (
        public.is_admin()
        OR public.has_effective_capability('governance.integrations')
        OR public.has_effective_capability('schedules.midweek.manage')
        OR publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    );
DROP POLICY IF EXISTS message_queue_write ON public.message_queue;
CREATE POLICY message_queue_write ON public.message_queue
    FOR ALL TO authenticated
    USING (
        public.is_admin()
        OR public.has_effective_capability('governance.integrations')
        OR public.has_effective_capability('schedules.midweek.manage')
    )
    WITH CHECK (
        public.is_admin()
        OR public.has_effective_capability('governance.integrations')
        OR public.has_effective_capability('schedules.midweek.manage')
    );

DROP POLICY IF EXISTS message_dispatches_select ON public.message_dispatches;
CREATE POLICY message_dispatches_select ON public.message_dispatches
    FOR SELECT TO authenticated USING (
        public.is_admin()
        OR public.has_effective_capability('governance.integrations')
        OR public.has_effective_capability('congregation.view_all')
        OR public.has_effective_capability('schedules.view')
        OR publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    );
DROP POLICY IF EXISTS message_dispatches_write ON public.message_dispatches;
CREATE POLICY message_dispatches_write ON public.message_dispatches
    FOR ALL TO authenticated
    USING (public.is_admin() OR public.has_effective_capability('governance.integrations'))
    WITH CHECK (public.is_admin() OR public.has_effective_capability('governance.integrations'));

DROP POLICY IF EXISTS message_interactions_select ON public.message_interactions;
CREATE POLICY message_interactions_select ON public.message_interactions
    FOR SELECT TO authenticated USING (
        public.is_admin()
        OR public.has_effective_capability('governance.integrations')
        OR public.has_effective_capability('congregation.view_all')
        OR public.has_effective_capability('schedules.view')
        OR publisher_id = (SELECT p.publisher_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1)
    );
DROP POLICY IF EXISTS message_interactions_write ON public.message_interactions;
CREATE POLICY message_interactions_write ON public.message_interactions
    FOR ALL TO authenticated
    USING (public.is_admin() OR public.has_effective_capability('governance.integrations'))
    WITH CHECK (public.is_admin() OR public.has_effective_capability('governance.integrations'));

DROP POLICY IF EXISTS ai_decision_log_select ON public.ai_decision_log;
CREATE POLICY ai_decision_log_select ON public.ai_decision_log
    FOR SELECT TO authenticated USING (
        public.is_admin()
        OR public.has_effective_capability('governance.integrations')
        OR public.has_effective_capability('governance.console')
    );
DROP POLICY IF EXISTS ai_decision_log_insert ON public.ai_decision_log;
CREATE POLICY ai_decision_log_insert ON public.ai_decision_log
    FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS ai_budget_policies_select ON public.ai_budget_policies;
CREATE POLICY ai_budget_policies_select ON public.ai_budget_policies
    FOR SELECT TO authenticated USING (
        public.is_admin()
        OR public.has_effective_capability('governance.integrations')
        OR public.has_effective_capability('governance.console')
    );
DROP POLICY IF EXISTS ai_budget_policies_write ON public.ai_budget_policies;
CREATE POLICY ai_budget_policies_write ON public.ai_budget_policies
    FOR ALL TO authenticated
    USING (public.is_admin() OR public.has_effective_capability('governance.integrations'))
    WITH CHECK (public.is_admin() OR public.has_effective_capability('governance.integrations'));

-- ============================================================================
-- 7. M5 — VIEWS UNIFICADAS (`security_invoker = true`)
-- ============================================================================
CREATE OR REPLACE VIEW public.v_unified_message_timeline
WITH (security_invoker = true) AS
SELECT
    md.id::text AS event_id,
    md.sent_at AS event_at,
    md.channel,
    'OUTBOUND'::text AS direction,
    md.publisher_id,
    md.workbook_part_id::text AS part_id,
    COALESCE(md.template_key, 'DISPATCH') AS event_type,
    md.status,
    'deterministic'::text AS resolution,
    COALESCE(md.content_preview, md.template_key) AS summary_text,
    'unified_dispatch'::text AS source_table
FROM public.message_dispatches md
UNION ALL
SELECT
    mi.id::text AS event_id,
    mi.received_at AS event_at,
    'whatsapp'::text AS channel,
    'INBOUND'::text AS direction,
    mi.publisher_id,
    NULL::text AS part_id,
    COALESCE(mi.resolved_intent, mi.kind) AS event_type,
    COALESCE(mi.button_id, mi.kind) AS status,
    mi.resolution,
    COALESCE(mi.raw_text, mi.button_id, mi.resolved_intent) AS summary_text,
    'unified_interaction'::text AS source_table
FROM public.message_interactions mi
UNION ALL
SELECT
    c.id::text AS event_id,
    c.log_timestamp AS event_at,
    COALESCE(c.channel, 'whatsapp') AS channel,
    COALESCE(c.direction, 'OUTBOUND') AS direction,
    c.publisher_id,
    c.part_id,
    COALESCE(c.interaction_type, 'LEGACY') AS event_type,
    COALESCE(c.status_or_action, 'OK') AS status,
    'deterministic'::text AS resolution,
    COALESCE(c.content, c.interaction_type) AS summary_text,
    'canonical_legacy'::text AS source_table
FROM public.vw_canonical_communication_log c;

GRANT SELECT ON public.v_unified_message_timeline TO authenticated;

CREATE OR REPLACE VIEW public.v_ai_finops_monthly
WITH (security_invoker = true) AS
SELECT
    adl.congregation_id,
    to_char(adl.created_at AT TIME ZONE 'UTC', 'YYYY-MM') AS month_ym,
    adl.layer,
    COALESCE(adl.provider, 'local') AS provider,
    COALESCE(adl.model, 'deterministic') AS model,
    count(*)::int AS decision_count,
    COALESCE(sum(adl.input_tokens), 0)::bigint AS total_input_tokens,
    COALESCE(sum(adl.output_tokens), 0)::bigint AS total_output_tokens,
    COALESCE(sum(adl.cost_usd), 0)::numeric(12,6) AS total_cost_usd,
    COALESCE(round(avg(adl.latency_ms))::int, 0) AS avg_latency_ms
FROM public.ai_decision_log adl
GROUP BY 1, 2, 3, 4, 5;

GRANT SELECT ON public.v_ai_finops_monthly TO authenticated;

-- ============================================================================
-- 8. M5 — RPCs TRANSACIONAIS SECURITY DEFINER
-- ============================================================================
CREATE OR REPLACE FUNCTION public.messaging_list_templates(
    p_channel text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_items jsonb := '[]'::jsonb;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
    END IF;

    IF NOT (
        public.is_admin()
        OR public.has_effective_capability('schedules.view')
        OR public.has_effective_capability('congregation.view_all')
        OR public.has_effective_capability('governance.integrations')
    ) THEN
        RAISE EXCEPTION 'Permissão insuficiente para listar templates de mensageria.'
            USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'key', t.key,
            'channel', t.channel,
            'titlePt', t.title_pt,
            'bodyPt', t.body_pt,
            'buttons', t.buttons,
            'tone', t.tone,
            'requiresConsent', t.requires_consent,
            'version', t.version
        ) ORDER BY t.key
    ), '[]'::jsonb)
    INTO v_items
    FROM public.message_templates t
    WHERE t.is_active = true
      AND (NULLIF(trim(COALESCE(p_channel, '')), '') IS NULL OR t.channel = trim(p_channel));

    RETURN jsonb_build_object('templates', v_items, 'total', jsonb_array_length(v_items));
END;
$$;

CREATE OR REPLACE FUNCTION public.messaging_enqueue(
    p_template_key text,
    p_publisher_id text,
    p_channel text DEFAULT 'whatsapp',
    p_payload jsonb DEFAULT '{}'::jsonb,
    p_dedupe_key text DEFAULT NULL,
    p_not_before timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_auth jsonb;
    v_cong_id uuid;
    v_existing_id uuid;
    v_new_id uuid;
    v_clean_dedupe text := NULLIF(trim(COALESCE(p_dedupe_key, '')), '');
BEGIN
    v_auth := public.assert_capability('schedules.midweek.manage', 'congregation', NULL);
    v_cong_id := (v_auth->>'congregationId')::uuid;

    IF NOT EXISTS (SELECT 1 FROM public.message_templates WHERE key = p_template_key AND is_active = true) THEN
        RAISE EXCEPTION 'Template de mensagem inválido ou inativo: %.', p_template_key
            USING ERRCODE = '22023';
    END IF;

    IF v_clean_dedupe IS NOT NULL THEN
        SELECT id INTO v_existing_id
        FROM public.message_queue
        WHERE congregation_id = v_cong_id
          AND dedupe_key = v_clean_dedupe
        LIMIT 1;

        IF v_existing_id IS NOT NULL THEN
            RETURN jsonb_build_object(
                'queueId', v_existing_id,
                'status', 'DEDUPLICATED',
                'deduplicated', true,
                'dedupeKey', v_clean_dedupe
            );
        END IF;
    END IF;

    INSERT INTO public.message_queue (
        congregation_id,
        template_key,
        publisher_id,
        channel,
        payload,
        status,
        not_before,
        dedupe_key,
        created_by
    ) VALUES (
        v_cong_id,
        p_template_key,
        NULLIF(trim(COALESCE(p_publisher_id, '')), ''),
        COALESCE(NULLIF(trim(COALESCE(p_channel, '')), ''), 'whatsapp'),
        COALESCE(p_payload, '{}'::jsonb),
        'QUEUED',
        COALESCE(p_not_before, now()),
        v_clean_dedupe,
        COALESCE(v_auth->>'actorPublisherId', v_auth->>'profileId')
    )
    RETURNING id INTO v_new_id;

    RETURN jsonb_build_object(
        'queueId', v_new_id,
        'status', 'QUEUED',
        'deduplicated', false,
        'dedupeKey', v_clean_dedupe
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.messaging_get_timeline(
    p_publisher_id text DEFAULT NULL,
    p_limit integer DEFAULT 40
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_profile record;
    v_can_view_all boolean := false;
    v_target_pub text := NULLIF(trim(COALESCE(p_publisher_id, '')), '');
    v_items jsonb := '[]'::jsonb;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
    END IF;

    SELECT id, publisher_id, role
    INTO v_profile
    FROM public.profiles
    WHERE id = v_uid
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Perfil autenticado não localizado.' USING ERRCODE = '42501';
    END IF;

    v_can_view_all := (
        v_profile.role = 'admin'
        OR public.has_effective_capability('governance.integrations')
        OR public.has_effective_capability('congregation.view_all')
        OR public.has_effective_capability('schedules.view')
    );

    IF NOT v_can_view_all THEN
        IF v_profile.publisher_id IS NULL THEN
            RAISE EXCEPTION 'Perfil sem publicador vinculado.' USING ERRCODE = '42501';
        END IF;
        IF v_target_pub IS NOT NULL AND v_target_pub <> v_profile.publisher_id THEN
            RAISE EXCEPTION 'Acesso negado: você só pode consultar sua própria timeline de mensagens.'
                USING ERRCODE = '42501';
        END IF;
        v_target_pub := v_profile.publisher_id;
    END IF;

    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'eventId', t.event_id,
            'eventAt', t.event_at,
            'channel', t.channel,
            'direction', t.direction,
            'publisherId', t.publisher_id,
            'partId', t.part_id,
            'eventType', t.event_type,
            'status', t.status,
            'resolution', t.resolution,
            'summaryText', t.summary_text,
            'sourceTable', t.source_table
        )
    ), '[]'::jsonb)
    INTO v_items
    FROM (
        SELECT *
        FROM public.v_unified_message_timeline u
        WHERE (v_target_pub IS NULL OR u.publisher_id = v_target_pub)
        ORDER BY u.event_at DESC NULLS LAST
        LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 40), 100))
    ) t;

    RETURN jsonb_build_object(
        'scope', CASE WHEN v_can_view_all AND v_target_pub IS NULL THEN 'congregation' ELSE 'publisher' END,
        'publisherId', v_target_pub,
        'total', jsonb_array_length(v_items),
        'items', v_items
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.ai_record_decision(
    p_layer text,
    p_channel text DEFAULT 'conversa',
    p_context_class text DEFAULT NULL,
    p_action_id text DEFAULT NULL,
    p_provider text DEFAULT NULL,
    p_model text DEFAULT NULL,
    p_input_tokens integer DEFAULT 0,
    p_output_tokens integer DEFAULT 0,
    p_cost_usd numeric DEFAULT 0,
    p_latency_ms integer DEFAULT 0,
    p_confidence numeric DEFAULT NULL,
    p_resolved_by text DEFAULT NULL,
    p_pii_scope text DEFAULT 'none',
    p_shadow_mode boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_profile record;
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_id uuid;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
    END IF;

    SELECT id, publisher_id
    INTO v_profile
    FROM public.profiles
    WHERE id = v_uid
    LIMIT 1;

    IF v_profile.publisher_id IS NOT NULL THEN
        SELECT COALESCE(p.congregation_id, v_cong_id)
        INTO v_cong_id
        FROM public.publishers p
        WHERE p.id = v_profile.publisher_id;
    END IF;

    INSERT INTO public.ai_decision_log (
        congregation_id,
        layer,
        channel,
        context_class,
        action_id,
        provider,
        model,
        input_tokens,
        output_tokens,
        cost_usd,
        latency_ms,
        confidence,
        resolved_by,
        pii_scope,
        shadow_mode,
        actor_publisher_id
    ) VALUES (
        v_cong_id,
        p_layer,
        COALESCE(NULLIF(trim(COALESCE(p_channel, '')), ''), 'conversa'),
        NULLIF(trim(COALESCE(p_context_class, '')), ''),
        NULLIF(trim(COALESCE(p_action_id, '')), ''),
        NULLIF(trim(COALESCE(p_provider, '')), ''),
        NULLIF(trim(COALESCE(p_model, '')), ''),
        GREATEST(0, COALESCE(p_input_tokens, 0)),
        GREATEST(0, COALESCE(p_output_tokens, 0)),
        GREATEST(0, COALESCE(p_cost_usd, 0)),
        GREATEST(0, COALESCE(p_latency_ms, 0)),
        p_confidence,
        NULLIF(trim(COALESCE(p_resolved_by, '')), ''),
        COALESCE(NULLIF(trim(COALESCE(p_pii_scope, '')), ''), 'none'),
        COALESCE(p_shadow_mode, false),
        v_profile.publisher_id
    )
    RETURNING id INTO v_id;

    RETURN jsonb_build_object(
        'id', v_id,
        'layer', p_layer,
        'costUsd', GREATEST(0, COALESCE(p_cost_usd, 0))
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.ai_get_finops_summary(
    p_month_ym text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_auth jsonb;
    v_cong_id uuid;
    v_month text := COALESCE(NULLIF(trim(COALESCE(p_month_ym, '')), ''), to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM'));
    v_policy record;
    v_spent numeric(12,6) := 0;
    v_total integer := 0;
    v_det integer := 0;
    v_util numeric(6,2) := 0;
    v_ks text := 'normal';
    v_by_layer jsonb := '[]'::jsonb;
BEGIN
    v_auth := public.assert_capability('governance.integrations', 'technical_admin', NULL);
    v_cong_id := (v_auth->>'congregationId')::uuid;

    SELECT monthly_budget_usd, warn_threshold_pct, hard_stop_pct, l2_shadow_mode, l3_enabled
    INTO v_policy
    FROM public.ai_budget_policies
    WHERE congregation_id = v_cong_id
    LIMIT 1;

    IF NOT FOUND THEN
        v_policy := ROW(3.0000::numeric, 80.00::numeric, 100.00::numeric, true, true);
    END IF;

    SELECT
        COALESCE(sum(cost_usd), 0),
        count(*)::int,
        count(*) FILTER (WHERE layer IN ('L0_rules', 'L1_cache'))::int
    INTO v_spent, v_total, v_det
    FROM public.ai_decision_log
    WHERE congregation_id = v_cong_id
      AND to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM') = v_month;

    IF v_policy.monthly_budget_usd > 0 THEN
        v_util := round((v_spent / v_policy.monthly_budget_usd) * 100, 2);
    ELSE
        v_util := CASE WHEN v_spent > 0 THEN 100.00 ELSE 0.00 END;
    END IF;

    IF v_util >= v_policy.hard_stop_pct THEN
        v_ks := 'strict_l0_l1_only';
    ELSIF v_util >= v_policy.warn_threshold_pct OR NOT v_policy.l3_enabled THEN
        v_ks := 'degraded_l3_off';
    ELSE
        v_ks := 'normal';
    END IF;

    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'layer', m.layer,
            'provider', m.provider,
            'model', m.model,
            'decisionCount', m.decision_count,
            'inputTokens', m.total_input_tokens,
            'outputTokens', m.total_output_tokens,
            'costUsd', m.total_cost_usd,
            'avgLatencyMs', m.avg_latency_ms
        ) ORDER BY m.layer, m.total_cost_usd DESC
    ), '[]'::jsonb)
    INTO v_by_layer
    FROM public.v_ai_finops_monthly m
    WHERE m.congregation_id = v_cong_id
      AND m.month_ym = v_month;

    RETURN jsonb_build_object(
        'monthYm', v_month,
        'monthlyBudgetUsd', v_policy.monthly_budget_usd,
        'spentUsd', v_spent,
        'utilizationPct', v_util,
        'warnThresholdPct', v_policy.warn_threshold_pct,
        'hardStopPct', v_policy.hard_stop_pct,
        'killSwitchLevel', v_ks,
        'l2ShadowMode', v_policy.l2_shadow_mode,
        'l3Enabled', v_policy.l3_enabled,
        'totalDecisions', v_total,
        'deterministicDecisions', v_det,
        'deterministicRatio', CASE WHEN v_total > 0 THEN round((v_det::numeric / v_total) * 100, 1) ELSE 100.0 END,
        'byLayer', v_by_layer
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.ai_set_budget_policy(
    p_monthly_budget_usd numeric,
    p_warn_threshold_pct numeric DEFAULT 80.00,
    p_hard_stop_pct numeric DEFAULT 100.00,
    p_l2_shadow_mode boolean DEFAULT true,
    p_l3_enabled boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_auth jsonb;
    v_cong_id uuid;
BEGIN
    v_auth := public.assert_capability('governance.integrations', 'technical_admin', NULL);
    v_cong_id := (v_auth->>'congregationId')::uuid;

    IF p_monthly_budget_usd IS NULL OR p_monthly_budget_usd < 0 THEN
        RAISE EXCEPTION 'Orçamento mensal deve ser >= 0.' USING ERRCODE = '22023';
    END IF;
    IF p_warn_threshold_pct <= 0 OR p_warn_threshold_pct > 100 OR p_hard_stop_pct < p_warn_threshold_pct OR p_hard_stop_pct > 100 THEN
        RAISE EXCEPTION 'Limiares de kill-switch inválidos (warn=% / hard=%).', p_warn_threshold_pct, p_hard_stop_pct
            USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.ai_budget_policies (
        congregation_id,
        monthly_budget_usd,
        warn_threshold_pct,
        hard_stop_pct,
        l2_shadow_mode,
        l3_enabled,
        updated_by,
        updated_at
    ) VALUES (
        v_cong_id,
        p_monthly_budget_usd,
        p_warn_threshold_pct,
        p_hard_stop_pct,
        COALESCE(p_l2_shadow_mode, true),
        COALESCE(p_l3_enabled, true),
        COALESCE(v_auth->>'actorPublisherId', v_auth->>'profileId'),
        now()
    )
    ON CONFLICT (congregation_id) DO UPDATE SET
        monthly_budget_usd = EXCLUDED.monthly_budget_usd,
        warn_threshold_pct = EXCLUDED.warn_threshold_pct,
        hard_stop_pct = EXCLUDED.hard_stop_pct,
        l2_shadow_mode = EXCLUDED.l2_shadow_mode,
        l3_enabled = EXCLUDED.l3_enabled,
        updated_by = EXCLUDED.updated_by,
        updated_at = now();

    RETURN jsonb_build_object(
        'congregationId', v_cong_id,
        'monthlyBudgetUsd', p_monthly_budget_usd,
        'warnThresholdPct', p_warn_threshold_pct,
        'hardStopPct', p_hard_stop_pct,
        'l2ShadowMode', COALESCE(p_l2_shadow_mode, true),
        'l3Enabled', COALESCE(p_l3_enabled, true)
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.messaging_list_templates(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.messaging_enqueue(text, text, text, jsonb, text, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.messaging_get_timeline(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ai_record_decision(text, text, text, text, text, text, integer, integer, numeric, integer, numeric, text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ai_get_finops_summary(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ai_set_budget_policy(numeric, numeric, numeric, boolean, boolean) TO authenticated;
