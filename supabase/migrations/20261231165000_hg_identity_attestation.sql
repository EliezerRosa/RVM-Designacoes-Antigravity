-- Candidate: a fresh, single-use attestation from the trusted HG service/operator.
-- No raw emails/phones, no automatic approval, no change to canonical contacts or legacy OTP.
-- Rollback: scripts/rollback-hg-identity-attestation.sql restores the prior projection/5-argument RPC and removes private attestations. Existing administrative approvals and audit logs are preserved; individual revocation is a separate authorized security operation.
CREATE TABLE public.hg_identity_attestations (
 publisher_id text PRIMARY KEY,
 profile_id uuid NOT NULL,
 congregation_id uuid NOT NULL,
 hg_external_id text NOT NULL,
 contact_digest text,
 login_digest text,
 phone_digest text,
 observed_at timestamptz NOT NULL,
 consumed_at timestamptz,
 CHECK ((consumed_at IS NULL AND phone_digest IS NOT NULL AND (contact_digest IS NOT NULL OR login_digest IS NOT NULL))
     OR (consumed_at IS NOT NULL AND contact_digest IS NULL AND login_digest IS NULL AND phone_digest IS NULL)),
 CHECK (contact_digest IS NULL OR contact_digest ~ '^[0-9a-f]{64}$'),
 CHECK (login_digest IS NULL OR login_digest ~ '^[0-9a-f]{64}$'),
 CHECK (phone_digest ~ '^[0-9a-f]{64}$')
);
ALTER TABLE public.hg_identity_attestations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hg_identity_attestations FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON TABLE public.hg_identity_attestations IS 'Private, short-lived HG identity attestation; administrative approval is not proof of WhatsApp possession.';

CREATE FUNCTION public.rvm_hg_identity_digest(p_value text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
 SELECT encode(sha256(convert_to(lower(trim(p_value)),'UTF8')),'hex')
$$;
REVOKE ALL ON FUNCTION public.rvm_hg_identity_digest(text) FROM PUBLIC,anon,authenticated,service_role;

-- Check live RVM identity against the protected HG snapshot. The canonical
-- contact remains the HG contact (or login only when contact is absent).
CREATE FUNCTION public.rvm_hg_identity_binding_matches(
 p_publisher_id text,p_profile_id uuid,p_congregation_id uuid,p_hg_id text,
 p_contact_digest text,p_login_digest text,p_phone_digest text
) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT p_profile_id IS NOT NULL AND EXISTS(
  SELECT 1 FROM public.publishers p
  JOIN public.external_identities e ON e.entity_id=p.id AND e.congregation_id=p.congregation_id
  JOIN public.profiles f ON f.publisher_id=p.id AND f.id=p_profile_id
  JOIN auth.users u ON u.id=f.id
  WHERE p.id=p_publisher_id AND p.congregation_id=p_congregation_id
   AND p.hg_id::text=p_hg_id AND e.entity_type='publisher' AND e.provider='hg'
   AND e.external_id=p_hg_id AND e.status='linked'
   AND public.rvm_identity_membership_authority(p.id)='hg'
   AND public.rvm_hg_identity_membership(p.id)
   AND f.role='publicador' AND u.email_confirmed_at IS NOT NULL
   AND nullif(trim(u.email),'') IS NOT NULL AND lower(trim(u.email))=lower(trim(f.email))
   AND public.rvm_hg_identity_digest(u.email) IN (p_contact_digest,p_login_digest)
   AND nullif(trim(p.data->>'email'),'') IS NOT NULL
   AND public.rvm_hg_identity_digest(p.data->>'email')=coalesce(p_contact_digest,p_login_digest)
   AND NOT EXISTS(SELECT 1 FROM public.publishers x WHERE x.id<>p.id AND
       public.rvm_hg_identity_digest(x.data->>'email') IN (p_contact_digest,p_login_digest))
   AND NOT EXISTS(SELECT 1 FROM auth.users x WHERE x.id<>u.id
       AND public.rvm_hg_identity_digest(x.email) IN (p_contact_digest,p_login_digest))
   AND NOT EXISTS(SELECT 1 FROM public.profiles x WHERE x.id<>f.id AND
       (x.publisher_id=p.id OR public.rvm_hg_identity_digest(x.email) IN (p_contact_digest,p_login_digest)
        OR public.rvm_hg_identity_digest(public.rvm_exact_national_phone(x.phone))=p_phone_digest))
   AND length(public.rvm_exact_national_phone(coalesce(nullif(p.data->>'phone',''),p.data->>'contact_phone'))) IN (10,11)
   AND public.rvm_hg_identity_digest(public.rvm_exact_national_phone(coalesce(nullif(p.data->>'phone',''),p.data->>'contact_phone')))=p_phone_digest
   AND NOT EXISTS(SELECT 1 FROM public.publishers x WHERE x.id<>p.id AND
       public.rvm_hg_identity_digest(public.rvm_exact_national_phone(coalesce(nullif(x.data->>'phone',''),x.data->>'contact_phone')))=p_phone_digest)
   AND (nullif(trim(f.phone),'') IS NULL OR
       public.rvm_hg_identity_digest(public.rvm_exact_national_phone(f.phone))=p_phone_digest)
 )
$$;
REVOKE ALL ON FUNCTION public.rvm_hg_identity_binding_matches(text,uuid,uuid,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;

-- Only a trusted service/operator which read the full, live HG snapshot may stage
-- an attestation. The service checks active status, no revocation and uniqueness
-- across BOTH HG email fields and all telephone fields before calling this RPC.
CREATE FUNCTION public.rvm_stage_hg_identity_attestation(
 p_publisher_id text,p_profile_id uuid,p_hg_id text,p_contact_digest text,
 p_login_digest text,p_phone_digest text,p_observed_at timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE v_cong uuid;
BEGIN
 -- Remove stale unconsumed attestations on the next trusted staging operation.
 DELETE FROM public.hg_identity_attestations WHERE consumed_at IS NULL
  AND observed_at<=clock_timestamp()-interval '20 minutes';
 IF p_observed_at IS NULL OR p_observed_at>clock_timestamp() OR p_observed_at<clock_timestamp()-interval '5 minutes'
    OR p_hg_id IS NULL OR p_hg_id !~ '^[0-9]+$'
    OR p_phone_digest IS NULL OR p_phone_digest !~ '^[0-9a-f]{64}$'
    OR (p_contact_digest IS NULL AND p_login_digest IS NULL)
    OR (p_contact_digest IS NOT NULL AND p_contact_digest !~ '^[0-9a-f]{64}$')
    OR (p_login_digest IS NOT NULL AND p_login_digest !~ '^[0-9a-f]{64}$') THEN
  RETURN jsonb_build_object('success',false,'error','Evidência HG malformada ou vencida.');
 END IF;
 PERFORM 1 FROM public.app_settings WHERE key='bidirectional_sync_config' FOR SHARE;
 PERFORM pg_advisory_xact_lock(hashtextextended('rvm-profile-link:'||coalesce(p_publisher_id,''),0));
 SELECT congregation_id INTO v_cong FROM public.publishers WHERE id=p_publisher_id FOR UPDATE;
 IF NOT FOUND OR NOT public.rvm_hg_identity_binding_matches(p_publisher_id,p_profile_id,v_cong,p_hg_id,p_contact_digest,p_login_digest,p_phone_digest)
    OR NOT EXISTS(SELECT 1 FROM public.profiles f WHERE f.id=p_profile_id AND NOT coalesce(f.whatsapp_verified,false)) THEN
  RETURN jsonb_build_object('success',false,'error','Vínculo HG/RVM não inequívoco ou perfil já aprovado.');
 END IF;
 INSERT INTO public.hg_identity_attestations(publisher_id,profile_id,congregation_id,hg_external_id,contact_digest,login_digest,phone_digest,observed_at,consumed_at)
 VALUES(p_publisher_id,p_profile_id,v_cong,p_hg_id,p_contact_digest,p_login_digest,p_phone_digest,p_observed_at,NULL)
 ON CONFLICT(publisher_id) DO UPDATE SET profile_id=excluded.profile_id,congregation_id=excluded.congregation_id,
 hg_external_id=excluded.hg_external_id,contact_digest=excluded.contact_digest,login_digest=excluded.login_digest,
 phone_digest=excluded.phone_digest,observed_at=excluded.observed_at,consumed_at=NULL
 WHERE excluded.observed_at>hg_identity_attestations.observed_at;
 IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','Evidência HG repetida ou antiga.'); END IF;
 RETURN jsonb_build_object('success',true,'expires_at',p_observed_at+interval '20 minutes');
END $$;
REVOKE ALL ON FUNCTION public.rvm_stage_hg_identity_attestation(text,uuid,text,text,text,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rvm_stage_hg_identity_attestation(text,uuid,text,text,text,text,timestamptz) TO service_role;

CREATE FUNCTION public.rvm_fresh_hg_identity_attestation(p_publisher_id text,p_profile_id uuid,p_phone text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(SELECT 1 FROM public.hg_identity_attestations a
  WHERE a.publisher_id=p_publisher_id AND a.profile_id=p_profile_id AND a.consumed_at IS NULL
   AND a.observed_at<=now() AND a.observed_at>now()-interval '20 minutes'
   AND a.phone_digest=public.rvm_hg_identity_digest(p_phone)
   AND public.rvm_hg_identity_binding_matches(a.publisher_id,a.profile_id,a.congregation_id,a.hg_external_id,a.contact_digest,a.login_digest,a.phone_digest))
$$;
REVOKE ALL ON FUNCTION public.rvm_fresh_hg_identity_attestation(text,uuid,text) FROM PUBLIC,anon,authenticated,service_role;

-- Same DAV entry point. No new public approval RPC; existing three-argument
-- legacy/WhatsApp path, pre-approvals and OTP remain strictly unchanged.
CREATE OR REPLACE FUNCTION public.admin_reconcile_whatsapp_identity(
 p_publisher_id text,p_profile_id uuid,p_phone text,
 p_expected_authority text,p_group_present boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE v_authority text; v_result jsonb; v_phone text:=public.rvm_exact_national_phone(p_phone);
 v_attestation public.hg_identity_attestations%ROWTYPE; v_match text;
BEGIN
 PERFORM public.admin_assert_admin();
 IF NOT public.is_admin() THEN RAISE EXCEPTION 'Acesso administrativo exigido' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.app_settings WHERE key='bidirectional_sync_config' FOR SHARE;
 v_authority:=public.rvm_identity_membership_authority(p_publisher_id);
 IF v_authority='unknown' OR v_authority IS DISTINCT FROM p_expected_authority
    OR (v_authority='rvm' AND p_group_present IS DISTINCT FROM true) THEN
   RETURN jsonb_build_object('success',false,'error','Configuracao HG/grupo mudou ou esta inconclusiva; atualize a consulta.');
 END IF;
 IF v_authority='hg' AND p_profile_id IS NOT NULL THEN
  PERFORM pg_advisory_xact_lock(hashtextextended('rvm-profile-link:'||coalesce(p_publisher_id,''),0));
  PERFORM pg_advisory_xact_lock(hashtextextended('rvm-2fa-phone:'||v_phone,0));
  PERFORM 1 FROM public.publishers WHERE id=p_publisher_id FOR UPDATE;
  PERFORM 1 FROM public.profiles WHERE id=p_profile_id FOR UPDATE;
  DELETE FROM public.hg_identity_attestations WHERE publisher_id=p_publisher_id AND consumed_at IS NULL
   AND observed_at<=clock_timestamp()-interval '20 minutes';
  SELECT * INTO v_attestation FROM public.hg_identity_attestations WHERE publisher_id=p_publisher_id FOR UPDATE;
  IF FOUND AND public.rvm_fresh_hg_identity_attestation(p_publisher_id,p_profile_id,v_phone) THEN
   SELECT CASE WHEN public.rvm_hg_identity_digest(email)=v_attestation.contact_digest THEN 'hg-contact-email' ELSE 'hg-login-email' END
    INTO v_match FROM public.profiles WHERE id=p_profile_id;
   UPDATE public.profiles SET phone=v_phone,whatsapp_verified=true,updated_at=now()
    WHERE id=p_profile_id AND publisher_id=p_publisher_id AND NOT coalesce(whatsapp_verified,false);
   IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','Perfil alterado ou já aprovado.'); END IF;
   UPDATE public.hg_identity_attestations SET consumed_at=now(),contact_digest=NULL,login_digest=NULL,phone_digest=NULL WHERE publisher_id=p_publisher_id AND consumed_at IS NULL;
   IF NOT FOUND THEN RAISE EXCEPTION 'Evidência HG já consumida'; END IF;
   INSERT INTO public.auth_logs(profile_id,email,event_type,metadata)
    SELECT auth.uid(),p.email,'admin_identity_reconciliation',
     jsonb_build_object('publisher_id',p_publisher_id,'target_profile_id',p_profile_id,'status','verified','source','dav-hg-attestation',
      'observed_at',v_attestation.observed_at,'email_match',v_match,'whatsapp_possession_verified',false)
    FROM public.profiles p WHERE p.id=auth.uid();
   RETURN jsonb_build_object('success',true,'status','verified','publisher_id',p_publisher_id,'profile_id',p_profile_id,'membership_authority',v_authority,'evidence_source','hg-attestation');
  END IF;
 END IF;
 v_result:=public.admin_reconcile_whatsapp_identity(p_publisher_id,p_profile_id,p_phone);
 RETURN v_result || jsonb_build_object('membership_authority',v_authority);
END $$;
REVOKE ALL ON FUNCTION public.admin_reconcile_whatsapp_identity(text,uuid,text,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_reconcile_whatsapp_identity(text,uuid,text,text,boolean) TO authenticated;

-- Extend the admin projection with an independent proof flag. Never manufacture
-- inbound evidence; old clients remain fail-closed for HG-only candidates.
DROP FUNCTION public.admin_list_whatsapp_identity_candidates();
CREATE FUNCTION public.admin_list_whatsapp_identity_candidates()
RETURNS TABLE(publisher_id text,profile_id uuid,hg_verified boolean,inbound_verified boolean,eligible boolean,membership_authority text,hg_identity_verified boolean)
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
       public.rvm_whatsapp_identity_evidence(c.pid,c.phone) inbound,
       public.rvm_fresh_hg_identity_attestation(c.pid,c.fid,c.phone) hg_identity FROM candidates c
 )
 SELECT f.pid,f.fid,f.hg,f.inbound,
    (f.authority='rvm' OR (f.authority='hg' AND f.hg)) AND NOT coalesce(f.whatsapp_verified,false) AND
    CASE WHEN f.fid IS NULL THEN
      f.inbound AND nullif(trim(f.data->>'email'),'') IS NOT NULL
      AND (SELECT count(*) FROM public.publishers p WHERE lower(trim(p.data->>'email'))=lower(trim(f.data->>'email')))=1
      AND NOT EXISTS(SELECT 1 FROM public.profiles x WHERE x.publisher_id=f.pid OR public.rvm_exact_national_phone(x.phone)=f.phone)
    ELSE
      ((f.authority='hg' AND f.hg_identity) OR
       (f.inbound AND public.rvm_whatsapp_profile_email_match(f.pid,f.fid)))
      AND NOT EXISTS(SELECT 1 FROM public.profiles x WHERE x.id<>f.fid AND (x.publisher_id=f.pid OR public.rvm_exact_national_phone(x.phone)=f.phone))
      AND (nullif(trim(f.existing_phone),'') IS NULL OR public.rvm_exact_national_phone(f.existing_phone)=f.phone)
    END, f.authority, f.hg_identity
 FROM facts f;
END $$;
REVOKE ALL ON FUNCTION public.admin_list_whatsapp_identity_candidates() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_list_whatsapp_identity_candidates() TO authenticated;
