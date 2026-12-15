-- ============================================================================
-- Migration: 20261215120000_fix_fsm_inversion_rls_capability.sql
-- Descrição:
--   Alinha a policy de SELECT de `public.fsm_role_inversion_requests` à
--   capability canônica `schedules.midweek.manage` (SRVM / gestores RVM),
--   mantendo visibilidade aos dois publicadores envolvidos e a `is_admin()`.
-- ============================================================================

DROP POLICY IF EXISTS "fsm_role_inv_select_authorized" ON public.fsm_role_inversion_requests;
CREATE POLICY "fsm_role_inv_select_authorized"
    ON public.fsm_role_inversion_requests
    FOR SELECT
    TO authenticated
    USING (
        public.is_admin()
        OR public.has_effective_capability('schedules.midweek.manage')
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
