-- ============================================================================
-- Migration: 20261214150000_fsm_role_inversion_requests.sql
-- Descrição:
--   1. Cria a tabela `public.fsm_role_inversion_requests` para controlar
--      pedidos bilaterais de inversão Titular -> Ajudante em demonstrações
--      de Faça Seu Melhor no Ministério (sentido único, dependente de aceite
--      expresso do parceiro).
--   2. Cria a RPC transacional `public.accept_fsm_role_inversion` (SECURITY
--      DEFINER, exclusiva de `service_role` / `is_admin()`) para efetivar a
--      troca atômica entre as duas linhas de `public.workbook_parts` sob lock
--      `FOR UPDATE`, evitando corridas ou inversões parciais.
--
-- Segurança:
--   - 100% ADITIVA (zero DROP, zero alteração estrutural em tabelas existentes).
--   - RLS habilitada com leitura restrita a admins, editores midweek ou os dois
--     publicadores envolvidos; escritas apenas via service_role / admin.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.fsm_role_inversion_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    week_id text NOT NULL,
    titular_part_id uuid NOT NULL REFERENCES public.workbook_parts(id) ON DELETE CASCADE,
    assistant_part_id uuid NOT NULL REFERENCES public.workbook_parts(id) ON DELETE CASCADE,
    requester_publisher_id text NOT NULL,
    requester_publisher_name text NOT NULL,
    partner_publisher_id text NOT NULL,
    partner_publisher_name text NOT NULL,
    part_title text,
    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled', 'expired')),
    requested_at timestamptz NOT NULL DEFAULT now(),
    responded_at timestamptz,
    response_note text,
    partner_dispatch_message_id text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fsm_role_inv_titular_status
    ON public.fsm_role_inversion_requests (titular_part_id, status);

CREATE INDEX IF NOT EXISTS idx_fsm_role_inv_partner_status
    ON public.fsm_role_inversion_requests (partner_publisher_id, status);

CREATE INDEX IF NOT EXISTS idx_fsm_role_inv_week_status
    ON public.fsm_role_inversion_requests (week_id, status);

ALTER TABLE public.fsm_role_inversion_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "fsm_role_inv_select_authorized" ON public.fsm_role_inversion_requests;
CREATE POLICY "fsm_role_inv_select_authorized"
    ON public.fsm_role_inversion_requests
    FOR SELECT
    TO authenticated
    USING (
        public.is_admin()
        OR public.has_effective_capability('midweek.view')
        OR EXISTS (
            SELECT 1
            FROM public.profiles pr
            WHERE pr.id = auth.uid()
              AND (
                  pr.publisher_id::text = requester_publisher_id
                  OR pr.publisher_id::text = partner_publisher_id
              )
        )
    );

DROP POLICY IF EXISTS "fsm_role_inv_admin_all" ON public.fsm_role_inversion_requests;
CREATE POLICY "fsm_role_inv_admin_all"
    ON public.fsm_role_inversion_requests
    FOR ALL
    TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

COMMENT ON TABLE public.fsm_role_inversion_requests IS
    'Pedidos de inversão bilateral Titular -> Ajudante em demonstrações FSM (sentido único, exige aceite do parceiro).';

-- ============================================================================
-- RPC transacional para aceite atômico da inversão (evita duplo clique / troca parcial)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.accept_fsm_role_inversion(
    p_request_id uuid,
    p_partner_publisher_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_req public.fsm_role_inversion_requests%ROWTYPE;
    v_titular public.workbook_parts%ROWTYPE;
    v_assistant public.workbook_parts%ROWTYPE;
    v_now timestamptz := now();
BEGIN
    IF coalesce(auth.role(), '') = 'service_role' THEN
        NULL;
    ELSIF auth.uid() IS NULL
      AND coalesce(current_setting('request.jwt.claim.role', true), '') = ''
      AND session_user IN ('postgres', 'supabase_admin', 'service_role')
    THEN
        NULL;
    ELSIF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Acesso negado para accept_fsm_role_inversion.'
            USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO v_req
    FROM public.fsm_role_inversion_requests
    WHERE id = p_request_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
    END IF;

    IF trim(coalesce(v_req.partner_publisher_id, '')) != trim(coalesce(p_partner_publisher_id, '')) THEN
        RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED_PARTNER', 'status', v_req.status);
    END IF;

    IF v_req.status != 'pending' THEN
        RETURN jsonb_build_object(
            'ok', false,
            'code', 'ALREADY_DECIDED',
            'status', v_req.status,
            'week_id', v_req.week_id,
            'part_title', v_req.part_title,
            'requester_publisher_id', v_req.requester_publisher_id,
            'requester_publisher_name', v_req.requester_publisher_name,
            'partner_publisher_id', v_req.partner_publisher_id,
            'partner_publisher_name', v_req.partner_publisher_name
        );
    END IF;

    SELECT * INTO v_titular
    FROM public.workbook_parts
    WHERE id = v_req.titular_part_id
    FOR UPDATE;

    SELECT * INTO v_assistant
    FROM public.workbook_parts
    WHERE id = v_req.assistant_part_id
    FOR UPDATE;

    IF v_titular.id IS NULL OR v_assistant.id IS NULL THEN
        UPDATE public.fsm_role_inversion_requests
        SET status = 'cancelled', responded_at = v_now, updated_at = v_now,
            response_note = 'Uma das partes não foi encontrada no banco.'
        WHERE id = v_req.id;
        RETURN jsonb_build_object('ok', false, 'code', 'PARTS_MISSING');
    END IF;

    IF v_titular.status IN ('CONCLUIDA', 'CANCELADA', 'REJEITADA', 'EM_SUBSTITUICAO')
       OR v_assistant.status IN ('CONCLUIDA', 'CANCELADA', 'REJEITADA', 'EM_SUBSTITUICAO')
    THEN
        UPDATE public.fsm_role_inversion_requests
        SET status = 'cancelled', responded_at = v_now, updated_at = v_now,
            response_note = 'Status da designação alterado antes do aceite.'
        WHERE id = v_req.id;
        RETURN jsonb_build_object('ok', false, 'code', 'PART_STATUS_INVALID');
    END IF;

    IF coalesce(v_titular.resolved_publisher_id, '') != v_req.requester_publisher_id
       OR coalesce(v_assistant.resolved_publisher_id, '') != v_req.partner_publisher_id
    THEN
        UPDATE public.fsm_role_inversion_requests
        SET status = 'cancelled', responded_at = v_now, updated_at = v_now,
            response_note = 'Os designados atuais divergem do pedido original.'
        WHERE id = v_req.id;
        RETURN jsonb_build_object('ok', false, 'code', 'ASSIGNEES_CHANGED');
    END IF;

    -- Troca atômica: Parceiro assume Titular; Solicitante assume Ajudante.
    UPDATE public.workbook_parts
    SET resolved_publisher_id = v_req.partner_publisher_id,
        resolved_publisher_name = v_req.partner_publisher_name,
        raw_publisher_name = v_req.partner_publisher_name,
        status = 'DESIGNADA',
        needs_reassignment = false,
        reassignment_reason = null,
        reassignment_marked_at = null,
        status_changed_at = v_now,
        updated_at = v_now
    WHERE id = v_titular.id;

    UPDATE public.workbook_parts
    SET resolved_publisher_id = v_req.requester_publisher_id,
        resolved_publisher_name = v_req.requester_publisher_name,
        raw_publisher_name = v_req.requester_publisher_name,
        status = 'DESIGNADA',
        needs_reassignment = false,
        reassignment_reason = null,
        reassignment_marked_at = null,
        status_changed_at = v_now,
        updated_at = v_now
    WHERE id = v_assistant.id;

    UPDATE public.fsm_role_inversion_requests
    SET status = 'accepted',
        responded_at = v_now,
        updated_at = v_now,
        response_note = 'Inversão aceita pelo parceiro via WhatsApp.'
    WHERE id = v_req.id;

    RETURN jsonb_build_object(
        'ok', true,
        'code', 'ACCEPTED',
        'request_id', v_req.id,
        'week_id', v_req.week_id,
        'date', v_titular.date,
        'part_title', coalesce(v_req.part_title, v_titular.part_title, v_titular.tipo_parte),
        'titular_part_id', v_titular.id,
        'assistant_part_id', v_assistant.id,
        'new_titular_id', v_req.partner_publisher_id,
        'new_titular_name', v_req.partner_publisher_name,
        'new_assistant_id', v_req.requester_publisher_id,
        'new_assistant_name', v_req.requester_publisher_name
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.accept_fsm_role_inversion(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_fsm_role_inversion(uuid, text) TO authenticated, service_role;
