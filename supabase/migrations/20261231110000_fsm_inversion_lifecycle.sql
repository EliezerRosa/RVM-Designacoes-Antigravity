-- Close obsolete bilateral role-inversion requests atomically with assignment changes.
-- No automatic send on migration/backfill, only existing pending requests are closed.
CREATE OR REPLACE FUNCTION public.rvm_close_obsolete_fsm_inversion()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
    IF NEW.resolved_publisher_id IS DISTINCT FROM OLD.resolved_publisher_id
       OR (NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('CONCLUIDA','CANCELADA','REJEITADA','EM_SUBSTITUICAO')) THEN
      UPDATE public.fsm_role_inversion_requests r
      SET status='cancelled', responded_at=now(), updated_at=now(),
          response_note=CASE WHEN NEW.status='REJEITADA' AND NEW.reassignment_incident_id IS NOT NULL
            THEN 'Designacao recusada; incidente: ' || NEW.reassignment_incident_id::text
            ELSE 'Designacao alterada antes do aceite.' END
      WHERE r.status='pending'
        AND ((r.titular_part_id=NEW.id AND (NEW.resolved_publisher_id IS DISTINCT FROM r.requester_publisher_id OR NEW.status IN ('CONCLUIDA','CANCELADA','REJEITADA','EM_SUBSTITUICAO')))
          OR (r.assistant_part_id=NEW.id AND (NEW.resolved_publisher_id IS DISTINCT FROM r.partner_publisher_id OR NEW.status IN ('CONCLUIDA','CANCELADA','REJEITADA','EM_SUBSTITUICAO'))));
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.rvm_close_obsolete_fsm_inversion() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER rvm_close_obsolete_fsm_inversion
AFTER UPDATE OF status,resolved_publisher_id ON public.workbook_parts
FOR EACH ROW EXECUTE FUNCTION public.rvm_close_obsolete_fsm_inversion();

-- Prevent insertion of a request based on a stale snapshot; lock the pair in a stable order.
CREATE OR REPLACE FUNCTION public.rvm_validate_fsm_inversion_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
  IF NEW.status <> 'pending' THEN RETURN NEW; END IF;
  PERFORM id FROM public.workbook_parts
    WHERE id IN (NEW.titular_part_id,NEW.assistant_part_id) ORDER BY id FOR SHARE;
  IF NEW.titular_part_id=NEW.assistant_part_id OR NOT EXISTS (
    SELECT 1 FROM public.workbook_parts t JOIN public.workbook_parts a ON a.id=NEW.assistant_part_id
    WHERE t.id=NEW.titular_part_id AND t.week_id=NEW.week_id AND a.week_id=NEW.week_id
      AND t.resolved_publisher_id=NEW.requester_publisher_id AND a.resolved_publisher_id=NEW.partner_publisher_id
      AND t.status NOT IN ('CONCLUIDA','CANCELADA','REJEITADA','EM_SUBSTITUICAO')
      AND a.status NOT IN ('CONCLUIDA','CANCELADA','REJEITADA','EM_SUBSTITUICAO')
      AND NOT coalesce(t.needs_reassignment,false) AND NOT coalesce(a.needs_reassignment,false)
  ) THEN RAISE EXCEPTION 'FSM inversion no longer valid' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.rvm_validate_fsm_inversion_insert() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER rvm_validate_fsm_inversion_insert
BEFORE INSERT ON public.fsm_role_inversion_requests
FOR EACH ROW EXECUTE FUNCTION public.rvm_validate_fsm_inversion_insert();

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
    WHERE id = p_request_id;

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

    -- Lock the parts before their requests, matching the part-update trigger.
    PERFORM id FROM public.workbook_parts
    WHERE id IN (v_req.titular_part_id, v_req.assistant_part_id)
    ORDER BY id FOR UPDATE;

    SELECT * INTO v_req FROM public.fsm_role_inversion_requests
    WHERE id = p_request_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
    END IF;
    IF trim(coalesce(v_req.partner_publisher_id, '')) != trim(coalesce(p_partner_publisher_id, '')) THEN
        RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED_PARTNER', 'status', v_req.status);
    END IF;
    IF v_req.status != 'pending' THEN
        RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_DECIDED', 'status', v_req.status);
    END IF;
    SELECT * INTO v_titular FROM public.workbook_parts WHERE id = v_req.titular_part_id;
    SELECT * INTO v_assistant FROM public.workbook_parts WHERE id = v_req.assistant_part_id;

    IF v_titular.id IS NULL OR v_assistant.id IS NULL THEN
        UPDATE public.fsm_role_inversion_requests
        SET status = 'cancelled', responded_at = v_now, updated_at = v_now,
            response_note = 'Uma das partes não foi encontrada no banco.'
        WHERE id = v_req.id;
        RETURN jsonb_build_object('ok', false, 'code', 'PARTS_MISSING');
    END IF;

    IF v_titular.status IN ('CONCLUIDA', 'CANCELADA', 'REJEITADA', 'EM_SUBSTITUICAO')
       OR v_assistant.status IN ('CONCLUIDA', 'CANCELADA', 'REJEITADA', 'EM_SUBSTITUICAO')
       OR coalesce(v_titular.needs_reassignment, false) OR coalesce(v_assistant.needs_reassignment, false)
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

    UPDATE public.fsm_role_inversion_requests
    SET status = 'accepted',
        responded_at = v_now,
        updated_at = v_now,
        response_note = 'Inversão aceita pelo parceiro via WhatsApp.'
    WHERE id = v_req.id;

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
REVOKE ALL ON FUNCTION public.accept_fsm_role_inversion(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_fsm_role_inversion(uuid,text) TO authenticated, service_role;

UPDATE public.fsm_role_inversion_requests r
SET status='cancelled', responded_at=now(), updated_at=now(), response_note='Designacao alterada antes do aceite (reconciliacao).'
FROM public.workbook_parts t, public.workbook_parts a
WHERE r.status='pending' AND t.id=r.titular_part_id AND a.id=r.assistant_part_id
  AND (t.resolved_publisher_id IS DISTINCT FROM r.requester_publisher_id
    OR a.resolved_publisher_id IS DISTINCT FROM r.partner_publisher_id
    OR t.status IN ('CONCLUIDA','CANCELADA','REJEITADA','EM_SUBSTITUICAO')
    OR a.status IN ('CONCLUIDA','CANCELADA','REJEITADA','EM_SUBSTITUICAO'));
