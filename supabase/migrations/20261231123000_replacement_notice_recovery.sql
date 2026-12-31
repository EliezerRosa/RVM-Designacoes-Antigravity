-- Recovery is delivery-only; no writes to workbook_parts, refusal logs, motor or credentials.
-- Each proven pre-provider failure is claimable once, by the existing DAV editor gate.
CREATE TABLE public.replacement_notice_recovery (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source_part_id uuid NOT NULL REFERENCES public.workbook_parts(id) ON DELETE CASCADE,
    target_part_id uuid NOT NULL REFERENCES public.workbook_parts(id) ON DELETE CASCADE,
    source_publisher_id text NOT NULL,
    target_publisher_id text NOT NULL,
    source_updated_at timestamptz NOT NULL,
    target_updated_at timestamptz NOT NULL,
    stage text NOT NULL CHECK (stage IN ('new','partner','leadership')),
    recipient_phone text NOT NULL CHECK (recipient_phone ~ '^[0-9]{10,15}$'),
    is_manual boolean NOT NULL,
    failed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    state text NOT NULL DEFAULT 'ready' CHECK (state IN ('ready','claimed','sent','review')),
    claimed_by uuid,
    claimed_at timestamptz,
    finished_at timestamptz,
    UNIQUE(source_part_id, source_updated_at, stage, target_part_id, recipient_phone)
);
ALTER TABLE public.replacement_notice_recovery ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.replacement_notice_recovery FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.replacement_notice_recovery TO authenticated;
CREATE POLICY replacement_notice_recovery_read ON public.replacement_notice_recovery
    FOR SELECT TO authenticated USING (public.is_editor());

CREATE OR REPLACE FUNCTION public.rvm_record_replacement_notice_failure(
    p_source uuid, p_target uuid, p_source_pub text, p_target_pub text,
    p_stage text, p_phone text, p_manual boolean, p_source_updated_at timestamptz, p_target_updated_at timestamptz, p_disposition text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
DECLARE s public.workbook_parts%ROWTYPE; t public.workbook_parts%ROWTYPE; k uuid; ph text;
BEGIN
    IF NOT public.is_editor() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
    ph := regexp_replace(coalesce(p_phone,''), '[^0-9]', '', 'g');
    IF p_disposition NOT IN ('ready','review') OR p_stage NOT IN ('new','partner','leadership') OR ph !~ '^[0-9]{10,15}$' THEN RETURN NULL; END IF;
    SELECT * INTO s FROM public.workbook_parts WHERE id=p_source;
    SELECT * INTO t FROM public.workbook_parts WHERE id=p_target;
    IF s.id IS NULL OR t.id IS NULL OR NOT coalesce(s.is_substitution,false)
       OR coalesce(s.needs_reassignment,false) OR coalesce(t.needs_reassignment,false) OR s.resolved_publisher_id IS DISTINCT FROM p_source_pub
       OR t.resolved_publisher_id IS DISTINCT FROM p_target_pub OR s.updated_at IS NULL
       OR s.updated_at IS DISTINCT FROM p_source_updated_at OR t.updated_at IS DISTINCT FROM p_target_updated_at
       OR coalesce(s.status,'') NOT IN ('PROPOSTA','DESIGNADA') OR coalesce(t.status,'') NOT IN ('PROPOSTA','DESIGNADA')
       OR s.week_id IS DISTINCT FROM t.week_id THEN RETURN NULL; END IF;
    IF (p_stage IN ('new','leadership') AND s.id<>t.id)
       OR (p_stage='partner' AND (s.id=t.id OR (abs(s.seq-t.seq)>1 OR s.funcao=t.funcao OR s.modalidade IS DISTINCT FROM t.modalidade OR substring(coalesce(s.titulo_parte,s.tipo_parte) from '^([0-9]+)') IS NULL OR substring(coalesce(s.titulo_parte,s.tipo_parte) from '^([0-9]+)') IS DISTINCT FROM substring(coalesce(t.titulo_parte,t.tipo_parte) from '^([0-9]+)')))) THEN RETURN NULL; END IF;
    INSERT INTO public.replacement_notice_recovery(source_part_id,target_part_id,source_publisher_id,target_publisher_id,source_updated_at,target_updated_at,stage,recipient_phone,is_manual,state)
    VALUES(s.id,t.id,p_source_pub,p_target_pub,s.updated_at,t.updated_at,p_stage,ph,p_manual,p_disposition)
    ON CONFLICT(source_part_id,source_updated_at,stage,target_part_id,recipient_phone) DO NOTHING
    RETURNING id INTO k;
    RETURN k;
END $$;
REVOKE ALL ON FUNCTION public.rvm_record_replacement_notice_failure(uuid,uuid,text,text,text,text,boolean,timestamptz,timestamptz,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rvm_record_replacement_notice_failure(uuid,uuid,text,text,text,text,boolean,timestamptz,timestamptz,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.rvm_claim_replacement_notice(p_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
DECLARE r public.replacement_notice_recovery%ROWTYPE; s public.workbook_parts%ROWTYPE; t public.workbook_parts%ROWTYPE;
BEGIN
    IF NOT public.is_editor() OR auth.uid() IS NULL THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
    SELECT * INTO r FROM public.replacement_notice_recovery WHERE id=p_id FOR UPDATE;
    IF r.id IS NULL OR r.state<>'ready' THEN RETURN false; END IF;
    SELECT * INTO s FROM public.workbook_parts WHERE id=r.source_part_id;
    SELECT * INTO t FROM public.workbook_parts WHERE id=r.target_part_id;
    IF s.id IS NULL OR t.id IS NULL OR s.updated_at IS DISTINCT FROM r.source_updated_at OR t.updated_at IS DISTINCT FROM r.target_updated_at
       OR s.resolved_publisher_id IS DISTINCT FROM r.source_publisher_id
       OR t.resolved_publisher_id IS DISTINCT FROM r.target_publisher_id
       OR NOT coalesce(s.is_substitution,false) OR coalesce(s.needs_reassignment,false)
       OR coalesce(t.needs_reassignment,false) OR s.status NOT IN ('PROPOSTA','DESIGNADA')
       OR t.status NOT IN ('PROPOSTA','DESIGNADA')
       OR s.week_id IS DISTINCT FROM t.week_id
       OR (r.stage='partner' AND (abs(s.seq-t.seq)>1 OR s.funcao=t.funcao OR s.modalidade IS DISTINCT FROM t.modalidade OR substring(coalesce(s.titulo_parte,s.tipo_parte) from '^([0-9]+)') IS NULL OR substring(coalesce(s.titulo_parte,s.tipo_parte) from '^([0-9]+)') IS DISTINCT FROM substring(coalesce(t.titulo_parte,t.tipo_parte) from '^([0-9]+)')))

       OR (r.stage <> 'leadership' AND (
           NOT EXISTS (SELECT 1 FROM public.publishers p WHERE p.id=r.target_publisher_id
                     AND regexp_replace(coalesce(p.data->>'phone',''),'[^0-9]','','g')=r.recipient_phone)
           OR EXISTS (SELECT 1 FROM public.publishers p WHERE p.id<>r.target_publisher_id
                     AND regexp_replace(coalesce(p.data->>'phone',''),'[^0-9]','','g')=r.recipient_phone)))
       OR (r.stage='leadership' AND NOT EXISTS (
           SELECT 1 FROM public.publishers p
           WHERE regexp_replace(coalesce(p.data->>'phone',p.data->>'contact_phone',''),'[^0-9]','','g')=r.recipient_phone
             AND ((p.data->>'funcao') IN ('Superintendente da Reunião Vida e Ministério','Ajudante do Superintendente da Reunião Vida e Ministério')
                 OR EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.role='admin' AND pr.email=p.data->>'email'))
       ))
       OR EXISTS (
           SELECT 1 FROM public.zapi_dispatch_log l
           WHERE regexp_replace(coalesce(l.part_id,''), '-(titular|ajudante)$', '', 'i')=r.target_part_id::text
             AND regexp_replace(coalesce(l.recipient_phone,''), '[^0-9]', '', 'g')=r.recipient_phone
             AND l.dispatched_at>=r.failed_at
             AND (l.status LIKE 'SUCCESS%' OR l.status='PREPARED_MANUAL')
             AND (CASE WHEN r.stage='leadership' THEN l.dispatch_type='ALERTA_LIDERANCA_SUBSTITUICAO'
                       ELSE l.dispatch_type='PUBLICACAO_S89' END)
       ) THEN
        UPDATE public.replacement_notice_recovery SET state='review',finished_at=clock_timestamp() WHERE id=r.id;
        RETURN false;
    END IF;
    UPDATE public.replacement_notice_recovery SET state='claimed',claimed_by=auth.uid(),claimed_at=clock_timestamp() WHERE id=r.id;
    RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.rvm_claim_replacement_notice(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rvm_claim_replacement_notice(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.rvm_finish_replacement_notice(p_id uuid,p_result text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
BEGIN
    IF NOT public.is_editor() OR auth.uid() IS NULL THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
    IF p_result NOT IN ('sent','review','ready') THEN RETURN false; END IF;
    UPDATE public.replacement_notice_recovery SET state=p_result,finished_at=clock_timestamp(),
      claimed_by=CASE WHEN p_result='ready' THEN NULL ELSE claimed_by END
    WHERE id=p_id AND state='claimed' AND claimed_by=auth.uid();
    RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.rvm_finish_replacement_notice(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rvm_finish_replacement_notice(uuid,text) TO authenticated;
