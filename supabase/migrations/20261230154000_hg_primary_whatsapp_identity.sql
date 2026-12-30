-- HG is authoritative only within the individual DAV/Z-API reconciliation.
-- WhatsApp group membership is a supplementary observation, never an identity credential.
-- No data backfill, no revocation, no change to OTP or existing grants.
CREATE FUNCTION public.rvm_hg_identity_membership(p_publisher_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT EXISTS (
   SELECT 1 FROM public.publishers p
   JOIN public.external_identities e ON e.entity_id=p.id AND e.congregation_id=p.congregation_id
   WHERE p.id=p_publisher_id AND e.entity_type='publisher' AND e.provider='hg'
   AND e.status='linked' AND nullif(trim(e.external_id),'') IS NOT NULL
   AND (SELECT count(*) FROM public.external_identities x WHERE x.entity_type='publisher'
        AND x.provider='hg' AND x.entity_id=p.id AND x.status='linked')=1
   AND (SELECT count(*) FROM public.external_identities x WHERE x.entity_type='publisher'
        AND x.provider='hg' AND x.external_id=e.external_id AND x.status='linked')=1
 )
$$;
REVOKE ALL ON FUNCTION public.rvm_hg_identity_membership(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rvm_hg_identity_membership(text) TO service_role;

-- Minimal admin-only projection; no messages, raw data or authentication secrets returned.
CREATE FUNCTION public.admin_list_whatsapp_identity_candidates()
RETURNS TABLE(publisher_id text,profile_id uuid,hg_verified boolean,inbound_verified boolean,eligible boolean)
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
       public.rvm_whatsapp_identity_evidence(c.pid,c.phone) inbound FROM candidates c
 )
 SELECT f.pid,f.fid,f.hg,f.inbound,
    f.hg AND f.inbound AND NOT coalesce(f.whatsapp_verified,false) AND
    CASE WHEN f.fid IS NULL THEN
      nullif(trim(f.data->>'email'),'') IS NOT NULL
      AND (SELECT count(*) FROM public.publishers p WHERE lower(trim(p.data->>'email'))=lower(trim(f.data->>'email')))=1
      AND NOT EXISTS(SELECT 1 FROM public.profiles x WHERE x.publisher_id=f.pid OR public.rvm_exact_national_phone(x.phone)=f.phone)
    ELSE
      public.rvm_whatsapp_profile_email_match(f.pid,f.fid)
      AND NOT EXISTS(SELECT 1 FROM public.profiles x WHERE x.id<>f.fid AND (x.publisher_id=f.pid OR public.rvm_exact_national_phone(x.phone)=f.phone))
      AND (nullif(trim(f.existing_phone),'') IS NULL OR public.rvm_exact_national_phone(f.existing_phone)=f.phone)
    END
 FROM facts f;
END $$;
REVOKE ALL ON FUNCTION public.admin_list_whatsapp_identity_candidates() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_list_whatsapp_identity_candidates() TO authenticated;

-- Preserve the exact existing RPC, guards, DAV, grants and audit vocabulary.
DO $patch$
DECLARE
 d text := pg_get_functiondef('public.admin_reconcile_whatsapp_identity(text,uuid,text)'::regprocedure);
 marker text := ' IF p_profile_id IS NULL THEN';
BEGIN
 IF md5(d) <> 'eb8d866191c8b13d35029a2dc6f5db8d' OR strpos(d,marker)=0
 THEN RAISE EXCEPTION 'HG identity: source drift, stop'; END IF;
 d:=replace(d,marker,E' IF NOT public.rvm_hg_identity_membership(p_publisher_id) THEN\n  RETURN jsonb_build_object(''success'',false,''error'',''Vinculo Hourglass ausente ou ambiguo; aprovacao retida.'');\n END IF;\n'||marker);
 EXECUTE d;
END $patch$;
