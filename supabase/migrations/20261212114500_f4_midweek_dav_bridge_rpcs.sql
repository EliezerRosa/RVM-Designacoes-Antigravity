-- ============================================================================
-- Migration: 20261212114500_f4_midweek_dav_bridge_rpcs.sql
-- Descrição (Onda F4 — Ponte Gradual UI 1 & Higiene UI 2):
--   1. Cria RPC soberana `public.midweek_enqueue_local_needs` (SECURITY DEFINER,
--      fail-closed via `is_admin()` ou `has_effective_capability('schedules.midweek.manage')`)
--      para enfileirar Necessidades Locais atomicamente em `local_needs_preassignments`.
--   2. Cria RPC soberana `public.midweek_update_part_assignment` (SECURITY DEFINER,
--      fail-closed) para atualizar atribuição/status de uma parte em `workbook_parts`
--      sob o trigger Modelo 1 (`trg_workbook_parts_reassignment_identity`), eliminando
--      escritas diretas `supabase.from('workbook_parts').update(...)` em `actionPort.ts`.
--
-- Segurança:
--   - 100% ADITIVA (zero DROP, zero alteração no motor M-0..M-13).
--   - Verifica `auth.role()` / `auth.uid()` + `is_admin()` / `has_effective_capability`.
--   - Não-autorizado recebe ERRCODE 42501.
--
-- ROLLBACK_SQL:
--   REVOKE ALL ON FUNCTION public.midweek_enqueue_local_needs(text, text, text) FROM authenticated, service_role;
--   DROP FUNCTION IF EXISTS public.midweek_enqueue_local_needs(text, text, text);
--   REVOKE ALL ON FUNCTION public.midweek_update_part_assignment(uuid, text, text, text, boolean, boolean, text, text, boolean, text, boolean) FROM authenticated, service_role;
--   DROP FUNCTION IF EXISTS public.midweek_update_part_assignment(uuid, text, text, text, boolean, boolean, text, text, boolean, text, boolean);
-- ============================================================================

CREATE OR REPLACE FUNCTION public.midweek_enqueue_local_needs(
    p_theme text,
    p_assignee_name text,
    p_target_week text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_theme text := trim(coalesce(p_theme, ''));
    v_assignee text := trim(coalesce(p_assignee_name, ''));
    v_target_week text := nullif(trim(coalesce(p_target_week, '')), '');
    v_next_pos integer := 1;
    v_row public.local_needs_preassignments%ROWTYPE;
BEGIN
    IF coalesce(auth.role(), '') = 'service_role' THEN
        NULL;
    ELSIF auth.uid() IS NULL
      AND coalesce(current_setting('request.jwt.claim.role', true), '') = ''
      AND session_user IN ('postgres', 'supabase_admin', 'service_role')
    THEN
        NULL;
    ELSIF NOT public.is_admin()
      AND NOT public.has_effective_capability('schedules.midweek.manage')
    THEN
        RAISE EXCEPTION 'Acesso negado: requer permissão schedules.midweek.manage ou Admin.'
            USING ERRCODE = '42501';
    END IF;

    IF v_theme = '' THEN
        RAISE EXCEPTION 'Tema de Necessidades Locais é obrigatório.' USING ERRCODE = '22023';
    END IF;
    IF v_assignee = '' THEN
        RAISE EXCEPTION 'Designado de Necessidades Locais é obrigatório.' USING ERRCODE = '22023';
    END IF;

    SELECT coalesce(max(order_position), 0) + 1
    INTO v_next_pos
    FROM public.local_needs_preassignments
    WHERE assigned_to_part_id IS NULL;

    INSERT INTO public.local_needs_preassignments (
        theme,
        assignee_name,
        order_position,
        target_week
    )
    VALUES (
        v_theme,
        v_assignee,
        v_next_pos,
        v_target_week
    )
    RETURNING * INTO v_row;

    RETURN jsonb_build_object(
        'id', v_row.id,
        'theme', v_row.theme,
        'assigneeName', v_row.assignee_name,
        'orderPosition', v_row.order_position,
        'targetWeek', v_row.target_week,
        'assignedToPartId', v_row.assigned_to_part_id,
        'assignedAt', v_row.assigned_at,
        'createdAt', v_row.created_at,
        'updatedAt', v_row.updated_at
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.midweek_enqueue_local_needs(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.midweek_enqueue_local_needs(text, text, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.midweek_enqueue_local_needs(text, text, text) IS
  'Onda F4 (DAV midweek.enqueueLocalNeeds): adiciona tema à fila de Necessidades Locais atomicamente com validação de capability.';

-- ============================================================================
-- RPC 2: midweek_update_part_assignment
-- ============================================================================
CREATE OR REPLACE FUNCTION public.midweek_update_part_assignment(
    p_part_id uuid,
    p_publisher_id text DEFAULT NULL,
    p_publisher_name text DEFAULT NULL,
    p_status text DEFAULT NULL,
    p_is_manual_override boolean DEFAULT NULL,
    p_is_substitution boolean DEFAULT NULL,
    p_substituted_publisher_name text DEFAULT NULL,
    p_rejected_reason text DEFAULT NULL,
    p_clear_reassignment boolean DEFAULT NULL,
    p_reassignment_resolution text DEFAULT NULL,
    p_clear_publisher boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_status text := upper(nullif(trim(coalesce(p_status, '')), ''));
    v_now timestamptz := now();
    v_row public.workbook_parts%ROWTYPE;
BEGIN
    IF coalesce(auth.role(), '') = 'service_role' THEN
        NULL;
    ELSIF auth.uid() IS NULL
      AND coalesce(current_setting('request.jwt.claim.role', true), '') = ''
      AND session_user IN ('postgres', 'supabase_admin', 'service_role')
    THEN
        NULL;
    ELSIF NOT public.is_admin()
      AND NOT public.has_effective_capability('schedules.midweek.manage')
    THEN
        RAISE EXCEPTION 'Acesso negado: requer permissão schedules.midweek.manage ou Admin.'
            USING ERRCODE = '42501';
    END IF;

    IF v_status IS NOT NULL AND v_status NOT IN ('PENDENTE', 'PROPOSTA', 'APROVADA', 'DESIGNADA', 'CONCLUIDA', 'CANCELADA', 'REJEITADA') THEN
        RAISE EXCEPTION 'Status inválido para workbook_parts: %', v_status USING ERRCODE = '22023';
    END IF;

    UPDATE public.workbook_parts
    SET
        resolved_publisher_id = CASE
            WHEN p_clear_publisher THEN NULL
            WHEN p_publisher_id IS NOT NULL THEN nullif(trim(p_publisher_id), '')
            ELSE resolved_publisher_id
        END,
        resolved_publisher_name = CASE
            WHEN p_clear_publisher THEN ''
            WHEN p_publisher_name IS NOT NULL THEN trim(p_publisher_name)
            ELSE resolved_publisher_name
        END,
        raw_publisher_name = CASE
            WHEN p_clear_publisher THEN ''
            WHEN p_publisher_name IS NOT NULL THEN trim(p_publisher_name)
            ELSE raw_publisher_name
        END,
        status = coalesce(v_status, status),
        is_manual_override = coalesce(p_is_manual_override, is_manual_override),
        is_substitution = coalesce(p_is_substitution, is_substitution),
        substituted_publisher_name = CASE
            WHEN p_clear_publisher THEN NULL
            WHEN p_substituted_publisher_name IS NOT NULL THEN nullif(trim(p_substituted_publisher_name), '')
            ELSE substituted_publisher_name
        END,
        rejected_reason = CASE
            WHEN p_rejected_reason IS NOT NULL THEN nullif(trim(p_rejected_reason), '')
            ELSE rejected_reason
        END,
        needs_reassignment = CASE
            WHEN p_clear_reassignment IS TRUE THEN false
            ELSE needs_reassignment
        END,
        reassignment_resolution = CASE
            WHEN p_reassignment_resolution IS NOT NULL THEN nullif(trim(p_reassignment_resolution), '')
            ELSE reassignment_resolution
        END,
        approved_at = CASE WHEN v_status = 'APROVADA' THEN v_now ELSE approved_at END,
        completed_at = CASE WHEN v_status = 'CONCLUIDA' THEN v_now ELSE completed_at END,
        status_changed_at = CASE WHEN v_status IS NOT NULL THEN v_now ELSE status_changed_at END,
        updated_at = v_now
    WHERE id = p_part_id
    RETURNING * INTO v_row;

    IF v_row.id IS NULL THEN
        RAISE EXCEPTION 'Parte não encontrada: %', p_part_id USING ERRCODE = 'P0002';
    END IF;

    RETURN jsonb_build_object(
        'id', v_row.id,
        'weekId', v_row.week_id,
        'status', v_row.status,
        'resolvedPublisherId', v_row.resolved_publisher_id,
        'resolvedPublisherName', v_row.resolved_publisher_name,
        'updatedAt', v_row.updated_at
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.midweek_update_part_assignment(uuid, text, text, text, boolean, boolean, text, text, boolean, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.midweek_update_part_assignment(uuid, text, text, text, boolean, boolean, text, text, boolean, text, boolean) TO authenticated, service_role;

COMMENT ON FUNCTION public.midweek_update_part_assignment(uuid, text, text, text, boolean, boolean, text, text, boolean, text, boolean) IS
  'Onda F4 (Ponte Gradual UI 1/UI 2): atualiza atribuição/status de workbook_parts via RPC SECURITY DEFINER fail-closed sob o trigger Modelo 1.';
