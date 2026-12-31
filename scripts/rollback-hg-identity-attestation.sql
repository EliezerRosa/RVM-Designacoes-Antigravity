-- Privileged operator rollback, only after separate publication authorization.
-- Restores old RPC contracts; never reverses already approved profiles or audit history.
DROP FUNCTION public.admin_list_whatsapp_identity_candidates();
CREATE FUNCTION public.admin_list_whatsapp_identity_candidates()
RETURNS TABLE(publisher_id text,profile_id uuid,hg_verified boolean,inbound_verified boolean,eligible boolean,membership_authority text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NOT public.is_admin() THEN RAISE EXCEPTION 'Acesso administrativo exigido' USING ERRCODE='42501'; END IF;
 PERFORM public.admin_assert_admin();
 RETURN QUERY
 WITH candidates AS (
   SELECT p.id pid,f.id fid,p.data,
      public.rvm_exact_national_phone(coalesce(nullif(p.data->>'phone',''),p.data->>'contact_phone')) phone,
      f.phone existing_phone, f.whatsapp_verified
   FROM public.publishers p LEFT JOIN public.profiles f ON f.publisher_id=p.id
 ), facts AS (
   SELECT c.*, public.rvm_hg_identity_membership(c.pid) hg,
       public.rvm_identity_membership_authority(c.pid) authority,
       public.rvm_whatsapp_identity_evidence(c.pid,c.phone) inbound FROM candidates c
 )
 SELECT f.pid,f.fid,f.hg,f.inbound,
    (f.authority='rvm' OR (f.authority='hg' AND f.hg)) AND f.inbound AND NOT coalesce(f.whatsapp_verified,false) AND
    CASE WHEN f.fid IS NULL THEN
      nullif(trim(f.data->>'email'),'') IS NOT NULL
      AND (SELECT count(*) FROM public.publishers p WHERE lower(trim(p.data->>'email'))=lower(trim(f.data->>'email')))=1
      AND NOT EXISTS(SELECT 1 FROM public.profiles x WHERE x.publisher_id=f.pid OR public.rvm_exact_national_phone(x.phone)=f.phone)
    ELSE
      public.rvm_whatsapp_profile_email_match(f.pid,f.fid)
      AND NOT EXISTS(SELECT 1 FROM public.profiles x WHERE x.id<>f.fid AND (x.publisher_id=f.pid OR public.rvm_exact_national_phone(x.phone)=f.phone))
      AND (nullif(trim(f.existing_phone),'') IS NULL OR public.rvm_exact_national_phone(f.existing_phone)=f.phone)
    END, f.authority
 FROM facts f;
END $$;
REVOKE ALL ON FUNCTION public.admin_list_whatsapp_identity_candidates() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_list_whatsapp_identity_candidates() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_reconcile_whatsapp_identity(
 p_publisher_id text,p_profile_id uuid,p_phone text,
 p_expected_authority text,p_group_present boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
 v_authority text;
 v_result jsonb;
BEGIN
 PERFORM public.admin_assert_admin();
 IF NOT public.is_admin() THEN RAISE EXCEPTION 'Acesso administrativo exigido' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.app_settings WHERE key='bidirectional_sync_config' FOR SHARE;
 v_authority:=public.rvm_identity_membership_authority(p_publisher_id);
 IF v_authority='unknown' OR v_authority IS DISTINCT FROM p_expected_authority
    OR (v_authority='rvm' AND p_group_present IS DISTINCT FROM true) THEN
   RETURN jsonb_build_object('success',false,'error','Configuracao HG/grupo mudou ou esta inconclusiva; atualize a consulta.');
 END IF;
 v_result:=public.admin_reconcile_whatsapp_identity(p_publisher_id,p_profile_id,p_phone);
 RETURN v_result || jsonb_build_object('membership_authority',v_authority);
END $$;
REVOKE ALL ON FUNCTION public.admin_reconcile_whatsapp_identity(text,uuid,text,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_reconcile_whatsapp_identity(text,uuid,text,text,boolean) TO authenticated;

DROP FUNCTION public.rvm_stage_hg_identity_attestation(text,uuid,text,text,text,text,timestamptz);
DROP FUNCTION public.rvm_fresh_hg_identity_attestation(text,uuid,text);
DROP FUNCTION public.rvm_hg_identity_binding_matches(text,uuid,uuid,text,text,text,text);
DROP FUNCTION public.rvm_hg_identity_digest(text);
DROP TABLE public.hg_identity_attestations;
