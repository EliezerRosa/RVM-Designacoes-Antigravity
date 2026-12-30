-- HG is authoritative only within individual DAV/Z-API reconciliation when
-- the installation's existing live publisher synchronization is enabled.
-- The current app_settings master is installation-wide, not tenant-scoped:
-- never implicitly apply an enabled master to multiple active congregations.
CREATE FUNCTION public.rvm_identity_membership_authority(p_publisher_id text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
 v_cong uuid;
 v_cfg jsonb;
BEGIN
 SELECT p.congregation_id INTO v_cong FROM public.publishers p
 JOIN public.congregations c ON c.id=p.congregation_id AND c.is_active
 WHERE p.id=p_publisher_id;
 IF v_cong IS NULL THEN RETURN 'unknown'; END IF;
 SELECT value INTO v_cfg FROM public.app_settings WHERE key='bidirectional_sync_config';
 -- The existing worker defaults an absent flag to disabled/dry_run.
 IF v_cfg IS NULL OR v_cfg='null'::jsonb THEN RETURN 'rvm'; END IF;
 IF jsonb_typeof(v_cfg)<>'object' THEN RETURN 'unknown'; END IF;
 IF v_cfg->'enabled' IS NULL OR v_cfg->'enabled'='false'::jsonb THEN RETURN 'rvm'; END IF;
 IF v_cfg->'enabled' IS DISTINCT FROM 'true'::jsonb THEN RETURN 'unknown'; END IF;
 IF v_cfg->>'mode' IS NULL OR v_cfg->>'mode'='dry_run' THEN RETURN 'rvm'; END IF;
 IF v_cfg->>'mode'<>'apply' THEN RETURN 'unknown'; END IF;
 IF v_cfg->'domains' IS NULL THEN RETURN 'rvm'; END IF;
 IF jsonb_typeof(v_cfg->'domains')<>'object' THEN RETURN 'unknown'; END IF;
 IF v_cfg->'domains'->'publishers' IS NULL OR v_cfg->'domains'->'publishers'='false'::jsonb THEN RETURN 'rvm'; END IF;
 IF v_cfg->'domains'->'publishers' IS DISTINCT FROM 'true'::jsonb THEN RETURN 'unknown'; END IF;
 IF (SELECT count(*) FROM public.congregations WHERE is_active)<>1 THEN RETURN 'unknown'; END IF;
 RETURN 'hg';
END $$;
REVOKE ALL ON FUNCTION public.rvm_identity_membership_authority(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rvm_identity_membership_authority(text) TO service_role;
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

-- Preserve the exact existing RPC, guards, DAV, grants and audit vocabulary.
DO $patch$
DECLARE
 d text := pg_get_functiondef('public.admin_reconcile_whatsapp_identity(text,uuid,text)'::regprocedure);
 marker text := ' IF p_profile_id IS NULL THEN';
BEGIN
 IF md5(d) <> 'eb8d866191c8b13d35029a2dc6f5db8d' OR strpos(d,marker)=0
 THEN RAISE EXCEPTION 'HG identity: source drift, stop'; END IF;
 d:=replace(d,marker,E' IF public.rvm_identity_membership_authority(p_publisher_id) = ''unknown'' OR (public.rvm_identity_membership_authority(p_publisher_id) = ''hg'' AND NOT public.rvm_hg_identity_membership(p_publisher_id)) THEN\n  RETURN jsonb_build_object(''success'',false,''error'',''Autoridade de pertencimento inconclusiva ou vinculo HG ausente; aprovacao retida.'');\n END IF;\n'||marker);
 EXECUTE d;
END $patch$;


-- The new UI passes the authority it actually observed. Retain the legacy
-- three-argument admin RPC for old clients; both paths use its exact DAV gates.
-- Lock the existing configuration row during this individual approval so an
-- HG-only selection cannot silently turn into an RVM-only approval.
CREATE FUNCTION public.admin_reconcile_whatsapp_identity(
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
