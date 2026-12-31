\set ON_ERROR_STOP on
BEGIN;
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
GRANT USAGE ON SCHEMA auth TO authenticated,service_role;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated,service_role;
CREATE TABLE public.congregations(id uuid PRIMARY KEY,is_active boolean);
CREATE TABLE public.app_settings(key text PRIMARY KEY,value jsonb);
CREATE TABLE public.publishers(id text PRIMARY KEY,data jsonb,hg_id bigint,congregation_id uuid);
CREATE TABLE public.external_identities(entity_id text,congregation_id uuid,entity_type text,provider text,external_id text,status text);
CREATE TABLE public.profiles(id uuid PRIMARY KEY,publisher_id text,role text,email text,phone text,whatsapp_verified boolean DEFAULT false,updated_at timestamptz DEFAULT now());
CREATE TABLE public.zapi_smart_interactions(publisher_id text,phone text,inbound_message_id text);
CREATE TABLE public.whatsapp_2fa_preapprovals(publisher_id text PRIMARY KEY,phone text,preapproved_by uuid,reason text,consumed_at timestamptz,consumed_profile_id uuid);
CREATE TABLE public.auth_logs(profile_id uuid,email text,event_type text,metadata jsonb);
CREATE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin')$$;
CREATE FUNCTION public.admin_assert_admin() RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$BEGIN IF NOT public.is_admin() THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF; END $$;
CREATE FUNCTION public.assert_bench(p_ok boolean,p_test text) RETURNS text LANGUAGE plpgsql AS $$BEGIN IF p_ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL: %',p_test; END IF;RETURN 'PASS: '||p_test;END $$;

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


CREATE OR REPLACE FUNCTION public.rvm_exact_national_phone(p_phone text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN length(n) IN (12,13) AND left(n,2)='55' THEN substr(n,3) ELSE n END
 FROM (SELECT regexp_replace(coalesce(p_phone,''),'[^0-9]','','g') AS n) t
$$;

CREATE OR REPLACE FUNCTION public.rvm_whatsapp_identity_evidence(p_publisher_id text,p_phone text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_catalog AS $$
 SELECT length(p_phone) IN (10,11)
 AND EXISTS(SELECT 1 FROM public.publishers p WHERE p.id=p_publisher_id
  AND public.rvm_exact_national_phone(coalesce(nullif(p.data->>'phone',''),p.data->>'contact_phone'))=p_phone)
 AND (SELECT count(*) FROM public.publishers p
  WHERE public.rvm_exact_national_phone(coalesce(nullif(p.data->>'phone',''),p.data->>'contact_phone'))=p_phone)=1
 AND EXISTS(SELECT 1 FROM public.zapi_smart_interactions i WHERE i.publisher_id=p_publisher_id
  AND public.rvm_exact_national_phone(i.phone)=p_phone AND nullif(trim(i.inbound_message_id),'') IS NOT NULL)
$$;
REVOKE ALL ON FUNCTION public.rvm_whatsapp_identity_evidence(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rvm_whatsapp_identity_evidence(text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.rvm_whatsapp_profile_email_match(p_publisher_id text,p_profile_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_catalog AS $$
 SELECT EXISTS(
 SELECT 1 FROM public.profiles f JOIN auth.users u ON u.id=f.id JOIN public.publishers p ON p.id=p_publisher_id
 WHERE f.id=p_profile_id AND f.role='publicador' AND f.publisher_id=p.id
 AND u.email_confirmed_at IS NOT NULL AND nullif(trim(u.email),'') IS NOT NULL
 AND lower(trim(u.email))=lower(trim(f.email))
 AND lower(trim(u.email))=lower(trim(p.data->>'email'))
 AND (SELECT count(*) FROM public.publishers pp WHERE lower(trim(pp.data->>'email'))=lower(trim(u.email)))=1
 )
$$;
REVOKE ALL ON FUNCTION public.rvm_whatsapp_profile_email_match(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rvm_whatsapp_profile_email_match(text,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.admin_reconcile_whatsapp_identity(p_publisher_id text,p_profile_id uuid,p_phone text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
DECLARE
 v_phone text:=public.rvm_exact_national_phone(p_phone);
 v_profile public.profiles%ROWTYPE;
 v_pub public.publishers%ROWTYPE;
 v_status text;
BEGIN
 PERFORM public.admin_assert_admin();
 -- Serialize all canonical approval and automatic link operations with the same target lock.
 PERFORM pg_advisory_xact_lock(hashtextextended('rvm-profile-link:'||coalesce(p_publisher_id,''),0));
 PERFORM pg_advisory_xact_lock(hashtextextended('rvm-2fa-phone:'||v_phone,0));
 SELECT * INTO v_pub FROM public.publishers WHERE id=p_publisher_id FOR UPDATE;
 IF NOT FOUND OR NOT public.rvm_whatsapp_identity_evidence(p_publisher_id,v_phone) THEN
  RETURN jsonb_build_object('success',false,'error','Telefone não exclusivo, divergente ou sem interação recebida verificável.');
 END IF;
 IF public.rvm_identity_membership_authority(p_publisher_id) = 'unknown' OR (public.rvm_identity_membership_authority(p_publisher_id) = 'hg' AND NOT public.rvm_hg_identity_membership(p_publisher_id)) THEN
  RETURN jsonb_build_object('success',false,'error','Autoridade de pertencimento inconclusiva ou vinculo HG ausente; aprovacao retida.');
 END IF;
 IF p_profile_id IS NULL THEN
  IF EXISTS (SELECT 1 FROM public.profiles WHERE publisher_id=p_publisher_id OR public.rvm_exact_national_phone(phone)=v_phone)
      OR nullif(trim(v_pub.data->>'email'),'') IS NULL
      OR (SELECT count(*) FROM public.publishers p WHERE lower(trim(p.data->>'email'))=lower(trim(v_pub.data->>'email')))<>1 THEN
   RETURN jsonb_build_object('success',false,'error','Pré-aprovação exige cadastro inequívoco e ausência de perfil existente.');
  END IF;
  INSERT INTO public.whatsapp_2fa_preapprovals(publisher_id,phone,preapproved_by,reason)
    VALUES(p_publisher_id,v_phone,auth.uid(),'whatsapp_inbound_verified')
  ON CONFLICT (publisher_id) DO UPDATE SET phone=excluded.phone,preapproved_by=excluded.preapproved_by,reason=excluded.reason
    WHERE public.whatsapp_2fa_preapprovals.consumed_at IS NULL;
  IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','Pré-aprovação já consumida.'); END IF;
  v_status:='preapproved';
 ELSE
  SELECT * INTO v_profile FROM public.profiles WHERE id=p_profile_id FOR UPDATE;
  IF NOT FOUND OR NOT public.rvm_whatsapp_profile_email_match(p_publisher_id,p_profile_id)
     OR EXISTS(SELECT 1 FROM public.profiles f WHERE f.id<>p_profile_id AND (f.publisher_id=p_publisher_id OR public.rvm_exact_national_phone(f.phone)=v_phone))
     OR (nullif(trim(v_profile.phone),'') IS NOT NULL AND public.rvm_exact_national_phone(v_profile.phone)<>v_phone) THEN
   RETURN jsonb_build_object('success',false,'error','Perfil, e-mail ou telefone não correspondem inequivocamente ao publicador.');
  END IF;
  IF v_profile.whatsapp_verified THEN
   IF public.rvm_exact_national_phone(v_profile.phone)<>v_phone THEN
    RETURN jsonb_build_object('success',false,'error','Perfil já verificado com telefone diferente.');
   END IF;
   v_status:='already_verified';
  ELSE
   UPDATE public.profiles SET phone=v_phone,whatsapp_verified=true,updated_at=now()
    WHERE id=p_profile_id AND publisher_id=p_publisher_id AND NOT coalesce(whatsapp_verified,false);
   IF NOT FOUND THEN RAISE EXCEPTION 'Perfil alterado durante aprovação'; END IF;
   v_status:='verified';
  END IF;
 END IF;
 INSERT INTO public.auth_logs(profile_id,email,event_type,metadata)
 SELECT auth.uid(),p.email,'admin_identity_reconciliation',
   jsonb_build_object('publisher_id',p_publisher_id,'target_profile_id',p_profile_id,'status',v_status,'source','dav-zapi-inbound')
 FROM public.profiles p WHERE p.id=auth.uid();
 RETURN jsonb_build_object('success',true,'status',v_status,'publisher_id',p_publisher_id,'profile_id',p_profile_id);
END $$;
REVOKE ALL ON FUNCTION public.admin_reconcile_whatsapp_identity(text,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_reconcile_whatsapp_identity(text,uuid,text) TO authenticated;


\ir ../supabase/migrations/20261231165000_hg_identity_attestation.sql
INSERT INTO public.congregations VALUES('00000000-0000-4000-8000-000000000010',true);
INSERT INTO public.app_settings VALUES('bidirectional_sync_config','{"enabled":true,"mode":"apply","domains":{"publishers":true}}');
INSERT INTO public.publishers VALUES
 ('fiction-alias','{"email":"contact@example.invalid","phone":"00000000001"}',90001,'00000000-0000-4000-8000-000000000010'),
 ('fiction-no-inbound','{"email":"single@example.invalid","phone":"00000000002"}',90002,'00000000-0000-4000-8000-000000000010'),
 ('fiction-legacy','{"email":"legacy@example.invalid","phone":"00000000003"}',90003,'00000000-0000-4000-8000-000000000010');
INSERT INTO public.external_identities SELECT id,congregation_id,'publisher','hg',hg_id::text,'linked' FROM public.publishers;
INSERT INTO auth.users VALUES
 ('00000000-0000-4000-8000-000000000001','login@example.invalid',now()),
 ('00000000-0000-4000-8000-000000000002','single@example.invalid',now()),
 ('00000000-0000-4000-8000-000000000003','legacy@example.invalid',now()),
 ('00000000-0000-4000-8000-000000000099','admin@example.invalid',now());
INSERT INTO public.profiles(id,publisher_id,role,email) VALUES
 ('00000000-0000-4000-8000-000000000001','fiction-alias','publicador','login@example.invalid'),
 ('00000000-0000-4000-8000-000000000002','fiction-no-inbound','publicador','single@example.invalid'),
 ('00000000-0000-4000-8000-000000000003','fiction-legacy','publicador','legacy@example.invalid'),
 ('00000000-0000-4000-8000-000000000099',NULL,'admin','admin@example.invalid');
INSERT INTO public.zapi_smart_interactions VALUES ('fiction-alias','00000000001','mock-one'),('fiction-legacy','00000000003','mock-three');
SELECT public.assert_bench(NOT has_table_privilege('authenticated','public.hg_identity_attestations','SELECT') AND
 NOT has_table_privilege('authenticated','public.hg_identity_attestations','INSERT') AND
 NOT has_function_privilege('authenticated','public.rvm_stage_hg_identity_attestation(text,uuid,text,text,text,text,timestamptz)','EXECUTE') AND
 has_function_privilege('service_role','public.rvm_stage_hg_identity_attestation(text,uuid,text,text,text,text,timestamptz)','EXECUTE'),'no client grant; service only staging');
SELECT public.assert_bench(NOT (public.rvm_stage_hg_identity_attestation('fiction-alias','00000000-0000-4000-8000-000000000001','90001',repeat('0',64),public.rvm_hg_identity_digest('login@example.invalid'),public.rvm_hg_identity_digest('00000000001'),now())->>'success')::boolean,'forged canonical contact denied');
SELECT public.assert_bench(NOT (public.rvm_stage_hg_identity_attestation('fiction-alias','00000000-0000-4000-8000-000000000001','90001',public.rvm_hg_identity_digest('contact@example.invalid'),public.rvm_hg_identity_digest('login@example.invalid'),public.rvm_hg_identity_digest('00000000001'),now()-interval '6 minutes')->>'success')::boolean,'stale source denied');
SELECT public.assert_bench(NOT (public.rvm_stage_hg_identity_attestation('fiction-alias','00000000-0000-4000-8000-000000000001','90002',public.rvm_hg_identity_digest('contact@example.invalid'),public.rvm_hg_identity_digest('login@example.invalid'),public.rvm_hg_identity_digest('00000000001'),now())->>'success')::boolean,'wrong HG id denied');
SELECT public.assert_bench((public.rvm_stage_hg_identity_attestation('fiction-alias','00000000-0000-4000-8000-000000000001','90001',public.rvm_hg_identity_digest('contact@example.invalid'),public.rvm_hg_identity_digest('login@example.invalid'),public.rvm_hg_identity_digest('00000000001'),now())->>'success')::boolean,'two HG emails staged without replacing RVM primary');
SELECT public.assert_bench((public.rvm_stage_hg_identity_attestation('fiction-no-inbound','00000000-0000-4000-8000-000000000002','90002',public.rvm_hg_identity_digest('single@example.invalid'),NULL,public.rvm_hg_identity_digest('00000000002'),now())->>'success')::boolean,'single HG email staged without inbound');
SELECT public.assert_bench(NOT (SELECT whatsapp_verified FROM public.profiles WHERE publisher_id='fiction-alias'),'staging never approves');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
DO $$BEGIN PERFORM public.admin_reconcile_whatsapp_identity('fiction-alias','00000000-0000-4000-8000-000000000001','00000000001','hg',false); RAISE EXCEPTION 'non-admin accepted'; EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS non-admin rejected';END$$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000099',false);
SELECT public.assert_bench((SELECT eligible AND hg_identity_verified AND NOT inbound_verified FROM public.admin_list_whatsapp_identity_candidates() WHERE publisher_id='fiction-no-inbound'),'fresh HG listed without fabricated inbound');
SELECT public.assert_bench((SELECT eligible AND hg_identity_verified FROM public.admin_list_whatsapp_identity_candidates() WHERE publisher_id='fiction-alias'),'login alias listed');
SELECT public.assert_bench(NOT (public.admin_reconcile_whatsapp_identity('fiction-alias','00000000-0000-4000-8000-000000000001','00000000001','rvm',true)->>'success')::boolean,'authority mismatch held');
RESET ROLE;
UPDATE public.app_settings SET value='{"enabled":false}' WHERE key='bidirectional_sync_config';
SET ROLE authenticated;
SELECT public.assert_bench(NOT (public.admin_reconcile_whatsapp_identity('fiction-no-inbound','00000000-0000-4000-8000-000000000002','00000000002','rvm',true)->>'success')::boolean,'inactive HG cannot replace inbound');
RESET ROLE;
UPDATE public.app_settings SET value='{"enabled":true,"mode":"apply","domains":{"publishers":true}}' WHERE key='bidirectional_sync_config';
UPDATE public.hg_identity_attestations SET observed_at=now()-interval '21 minutes' WHERE publisher_id='fiction-no-inbound';
SET ROLE authenticated;
SELECT public.assert_bench(NOT (public.admin_reconcile_whatsapp_identity('fiction-no-inbound','00000000-0000-4000-8000-000000000002','00000000002','hg',false)->>'success')::boolean,'expired HG evidence held');
RESET ROLE;
SELECT public.assert_bench(NOT EXISTS(SELECT 1 FROM public.hg_identity_attestations WHERE publisher_id='fiction-no-inbound'),'expired unused digests removed on next approval attempt');
SELECT public.assert_bench((public.rvm_stage_hg_identity_attestation('fiction-no-inbound','00000000-0000-4000-8000-000000000002','90002',public.rvm_hg_identity_digest('single@example.invalid'),NULL,public.rvm_hg_identity_digest('00000000002'),now())->>'success')::boolean,'fresh replacement of expired proof');
UPDATE public.publishers SET data=jsonb_set(data,'{phone}','"00000000002"') WHERE id='fiction-legacy';
SET ROLE authenticated;
SELECT public.assert_bench(NOT (public.admin_reconcile_whatsapp_identity('fiction-no-inbound','00000000-0000-4000-8000-000000000002','00000000002','hg',false)->>'success')::boolean,'shared phone after stage held');
RESET ROLE;
UPDATE public.publishers SET data=jsonb_set(data,'{phone}','"00000000003"') WHERE id='fiction-legacy';
SET ROLE authenticated;
SELECT public.assert_bench((public.admin_reconcile_whatsapp_identity('fiction-no-inbound','00000000-0000-4000-8000-000000000002','00000000002','hg',false)->>'evidence_source')='hg-attestation','HG only administrative approval');
SELECT public.assert_bench((public.admin_reconcile_whatsapp_identity('fiction-alias','00000000-0000-4000-8000-000000000001','00000000001','hg',false)->>'evidence_source')='hg-attestation','HG login alias administrative approval');
SELECT public.assert_bench(NOT (public.admin_reconcile_whatsapp_identity('fiction-no-inbound','00000000-0000-4000-8000-000000000002','00000000002','hg',false)->>'success')::boolean,'consumed evidence cannot repeat');
SELECT public.assert_bench((public.admin_reconcile_whatsapp_identity('fiction-legacy','00000000-0000-4000-8000-000000000003','00000000003','hg',true)->>'success')::boolean,'legacy inbound still works');
RESET ROLE;
SELECT public.assert_bench((SELECT count(*)=2 FROM public.auth_logs WHERE metadata->>'source'='dav-hg-attestation' AND metadata->>'whatsapp_possession_verified'='false'),'audit distinguishes administrative evidence from possession');
SELECT public.assert_bench((SELECT count(*)=1 FROM public.auth_logs WHERE metadata->>'email_match'='hg-login-email'),'audit identifies login email match kind');
SELECT public.assert_bench((SELECT data->>'email'='contact@example.invalid' FROM public.publishers WHERE id='fiction-alias'),'canonical contact preserved');
SELECT public.assert_bench((SELECT count(*)=2 FROM public.hg_identity_attestations WHERE consumed_at IS NOT NULL),'both proofs consumed');
SELECT public.assert_bench((SELECT count(*)=2 FROM public.hg_identity_attestations WHERE consumed_at IS NOT NULL AND contact_digest IS NULL AND login_digest IS NULL AND phone_digest IS NULL),'consumed digests erased');

-- Audit unchanged consumers: the existing account unlocks only its existing UID;
-- a second Google account does not inherit or steal the publisher link.
CREATE UNIQUE INDEX fixture_single_publisher_profile ON public.profiles(publisher_id) WHERE publisher_id IS NOT NULL;
CREATE TABLE public.publisher_portal_tokens(id uuid PRIMARY KEY,publisher_id text,token text,is_active boolean,is_blocked boolean,bound_email text);
CREATE TABLE public.onboarding_tokens(token uuid PRIMARY KEY,publisher_id text,phone text,expires_at timestamptz,used_at timestamptz);
CREATE TABLE public.publisher_form_tokens(id uuid PRIMARY KEY,token text,label text,role text,created_at timestamptz,revoked_at timestamptz,expires_at timestamptz,publisher_id text,bound_email text,last_used_at timestamptz,use_count integer);
CREATE TABLE public.publisher_form_token_uses(token_id uuid,user_publisher_id text,user_publisher_name text,user_agent text);
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT '{}'::jsonb$$;
CREATE FUNCTION public.normalize_phone_text(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$SELECT public.rvm_exact_national_phone(p)$$;
CREATE OR REPLACE FUNCTION public.rvm_actor_verified()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_catalog
AS $$
 SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid()
    AND (role='admin' OR coalesce(whatsapp_verified,false)));
$$;
REVOKE ALL ON FUNCTION public.rvm_actor_verified() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rvm_actor_verified() TO anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.sync_profile_publisher_link()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog
AS $function$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_uid uuid:=auth.uid();
  v_email text;
  v_phone text;
  v_target text;
  v_count integer;
  v_reason text;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success',false,'error','not_authenticated'); END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE id=v_uid FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','profile_not_found'); END IF;
  IF v_profile.role='admin' THEN RETURN jsonb_build_object('success',true,'publisher_id',v_profile.publisher_id,'matched',false,'reason','admin'); END IF;
  SELECT lower(trim(email)) INTO v_email FROM auth.users WHERE id=v_uid AND email_confirmed_at IS NOT NULL
    AND lower(trim(email))=lower(trim(v_profile.email));
  IF v_profile.publisher_id IS NOT NULL THEN
    IF coalesce(v_email,'')<>'' THEN
      UPDATE public.publishers SET data=jsonb_set(coalesce(data,'{}'::jsonb),'{email}',to_jsonb(v_email),true)
        WHERE id=v_profile.publisher_id AND coalesce(trim(data->>'email'),'')='';
    END IF;
    RETURN jsonb_build_object('success',true,'publisher_id',v_profile.publisher_id,'matched',true,'reason','already_linked');
  END IF;
  IF coalesce(v_email,'')<>'' THEN
    SELECT count(*),min(id) INTO v_count,v_target FROM public.publishers
      WHERE lower(trim(coalesce(data->>'email','')))=v_email;
    IF v_count>1 THEN RETURN jsonb_build_object('success',true,'matched',false,'reason','ambiguous_email'); END IF;
    IF v_count=1 THEN v_reason:='linked_by_email'; END IF;
  END IF;
  IF v_reason IS NULL AND coalesce(v_profile.whatsapp_verified,false) THEN
    v_phone:=public.normalize_phone_text(v_profile.phone);
    IF length(v_phone)>=10 THEN
      SELECT count(*),min(id) INTO v_count,v_target FROM public.publishers
        WHERE public.normalize_phone_text(coalesce(data->>'phone',data->>'contact_phone',''))=v_phone;
      IF v_count>1 THEN RETURN jsonb_build_object('success',true,'matched',false,'reason','ambiguous_phone'); END IF;
      IF v_count=1 THEN v_reason:='linked_by_phone'; END IF;
    END IF;
  END IF;
  IF v_reason IS NULL THEN RETURN jsonb_build_object('success',true,'matched',false,'reason','manual_link_required'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('rvm-profile-link:'||v_target,0));
  IF EXISTS(SELECT 1 FROM public.profiles WHERE publisher_id=v_target AND id<>v_uid) THEN
    RETURN jsonb_build_object('success',true,'matched',false,'reason','publisher_already_linked');
  END IF;
  UPDATE public.profiles SET publisher_id=v_target,updated_at=now() WHERE id=v_uid;
  PERFORM public.consume_whatsapp_2fa_preapproval(v_target,v_uid);
  IF coalesce(v_email,'')<>'' THEN
    UPDATE public.publishers SET data=jsonb_set(coalesce(data,'{}'::jsonb),'{email}',to_jsonb(v_email),true)
      WHERE id=v_target AND coalesce(trim(data->>'email'),'')='';
  END IF;
  RETURN jsonb_build_object('success',true,'publisher_id',v_target,'matched',true,'reason',v_reason);
END;
$function$;
REVOKE ALL ON FUNCTION public.sync_profile_publisher_link() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sync_profile_publisher_link() TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.consume_whatsapp_2fa_preapproval(p_publisher_id text,p_profile_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
DECLARE v_phone text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('rvm-profile-link:'||coalesce(p_publisher_id,''),0));
 SELECT public.rvm_exact_national_phone(phone) INTO v_phone FROM public.whatsapp_2fa_preapprovals
  WHERE publisher_id=p_publisher_id AND consumed_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('rvm-2fa-phone:'||v_phone,0));
 IF NOT public.rvm_whatsapp_identity_evidence(p_publisher_id,v_phone)
 OR NOT public.rvm_whatsapp_profile_email_match(p_publisher_id,p_profile_id)
 OR EXISTS(SELECT 1 FROM public.profiles f WHERE f.id<>p_profile_id AND (f.publisher_id=p_publisher_id OR public.rvm_exact_national_phone(f.phone)=v_phone))
 OR EXISTS(SELECT 1 FROM public.profiles f WHERE f.id=p_profile_id AND nullif(trim(f.phone),'') IS NOT NULL AND public.rvm_exact_national_phone(f.phone)<>v_phone) THEN
  RETURN false;
 END IF;
 UPDATE public.profiles SET whatsapp_verified=true,phone=v_phone,updated_at=now()
 WHERE id=p_profile_id AND publisher_id=p_publisher_id;
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE public.whatsapp_2fa_preapprovals SET consumed_at=now(),consumed_profile_id=p_profile_id
 WHERE publisher_id=p_publisher_id AND consumed_at IS NULL;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.consume_whatsapp_2fa_preapproval(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.consume_whatsapp_2fa_preapproval(text,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.authorize_my_assignments_portal(p_publisher_id text,p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
DECLARE e text; admin boolean; t public.publisher_portal_tokens%ROWTYPE; pub jsonb; blocked boolean; first_access boolean;
BEGIN
 SELECT lower(trim(email)) INTO e FROM auth.users WHERE id=auth.uid() AND email_confirmed_at IS NOT NULL;
 IF e IS NULL OR e='' THEN RETURN jsonb_build_object('authorized',false,'reason','authentication_required'); END IF;
 admin:=public.is_admin();
 SELECT COALESCE((value->>'blocked')::boolean,false) INTO blocked FROM app_settings WHERE key='my_assignments_portal_global_block';
 blocked:=COALESCE(blocked,false);
 IF blocked AND NOT admin THEN RETURN jsonb_build_object('authorized',false,'reason','global_block'); END IF;
 SELECT * INTO t FROM publisher_portal_tokens WHERE publisher_id=p_publisher_id AND token=p_token AND is_active FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('authorized',false,'reason','invalid_token'); END IF;
 IF t.is_blocked AND NOT admin THEN RETURN jsonb_build_object('authorized',false,'reason','publisher_blocked'); END IF;
 SELECT data INTO pub FROM publishers WHERE id=p_publisher_id;
 IF pub IS NULL THEN RETURN jsonb_build_object('authorized',false,'reason','invalid_token'); END IF;
 IF NOT admin AND (lower(trim(COALESCE(pub->>'email','')))<>e
 OR (SELECT count(*) FROM publishers WHERE lower(trim(data->>'email'))=e)<>1
 OR (t.bound_email IS NOT NULL AND lower(trim(t.bound_email))<>e)) THEN
  RETURN jsonb_build_object('authorized',false,'reason','email_mismatch');
 END IF;
 first_access:=t.bound_email IS NULL AND NOT admin;
 IF first_access THEN UPDATE publisher_portal_tokens SET bound_email=e WHERE id=t.id; END IF;
 RETURN jsonb_build_object('authorized',true,'first_access',first_access,'publisher_id',p_publisher_id,
 'publisher_name',COALESCE(pub->>'name',''),'bound_email',CASE WHEN admin THEN t.bound_email ELSE e END,
 'is_admin',admin,'is_blocked',t.is_blocked,'global_blocked',blocked);
END $$;
REVOKE EXECUTE ON FUNCTION public.authorize_my_assignments_portal(text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.authorize_my_assignments_portal(text,text) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.consume_onboarding_token(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
DECLARE v_uid uuid:=auth.uid(); v_token public.onboarding_tokens%ROWTYPE; v_profile public.profiles%ROWTYPE;
 v_pub public.publishers%ROWTYPE; v_phone text; v_email text;
BEGIN
 IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
 SELECT * INTO v_token FROM public.onboarding_tokens WHERE token=p_token FOR UPDATE;
 IF NOT FOUND OR v_token.used_at IS NOT NULL OR v_token.expires_at<=now() THEN RAISE EXCEPTION 'Convite inválido, utilizado ou expirado'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('rvm-profile-link:'||v_token.publisher_id,0));
 v_phone:=public.rvm_exact_national_phone(v_token.phone);
 PERFORM pg_advisory_xact_lock(hashtextextended('rvm-2fa-phone:'||v_phone,0));
 SELECT * INTO v_pub FROM public.publishers WHERE id=v_token.publisher_id FOR UPDATE;
 SELECT lower(trim(email)) INTO v_email FROM auth.users WHERE id=v_uid AND email_confirmed_at IS NOT NULL;
 SELECT * INTO v_profile FROM public.profiles WHERE id=v_uid FOR UPDATE;
 IF NOT FOUND OR v_profile.role<>'publicador' OR nullif(v_email,'') IS NULL
    OR lower(trim(v_profile.email)) IS DISTINCT FROM v_email
    OR lower(trim(v_pub.data->>'email')) IS DISTINCT FROM v_email
    OR (SELECT count(*) FROM public.publishers p WHERE lower(trim(p.data->>'email'))=v_email)<>1
    OR length(v_phone) NOT IN (10,11)
    OR public.rvm_exact_national_phone(coalesce(nullif(v_pub.data->>'phone',''),v_pub.data->>'contact_phone'))<>v_phone
    OR (SELECT count(*) FROM public.publishers p WHERE public.rvm_exact_national_phone(coalesce(nullif(p.data->>'phone',''),p.data->>'contact_phone'))=v_phone)<>1
    OR (v_profile.publisher_id IS NOT NULL AND v_profile.publisher_id<>v_token.publisher_id)
    OR EXISTS(SELECT 1 FROM public.profiles f WHERE f.id<>v_uid AND (f.publisher_id=v_token.publisher_id OR public.rvm_exact_national_phone(f.phone)=v_phone))
    OR (nullif(trim(v_profile.phone),'') IS NOT NULL AND public.rvm_exact_national_phone(v_profile.phone)<>v_phone) THEN
   RAISE EXCEPTION 'Convite não corresponde à identidade confirmada; solicite revisão administrativa';
 END IF;
 UPDATE public.profiles SET publisher_id=v_token.publisher_id,phone=v_phone,whatsapp_verified=true,updated_at=now() WHERE id=v_uid;
 UPDATE public.onboarding_tokens SET used_at=now() WHERE token=p_token;
 INSERT INTO public.auth_logs(profile_id,email,event_type,metadata)
 VALUES(v_uid,v_email,'2fa_verified',jsonb_build_object('source','vip-confirmed-link'));
 RETURN jsonb_build_object('success',true,'publisher_id',v_token.publisher_id);
END $$;
REVOKE ALL ON FUNCTION public.consume_onboarding_token(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.consume_onboarding_token(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.authorize_publisher_form_token(
    p_token text,
    p_user_publisher_id text DEFAULT NULL::text,
    p_user_publisher_name text DEFAULT NULL::text,
    p_user_agent text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_token_id uuid;
    v_label text;
    v_role text;
    v_created_at timestamptz;
    v_revoked_at timestamptz;
    v_expires_at timestamptz;
    v_token_pub_id text;
    v_bound_email text;
    v_resolved_name text;
    v_caller_email text;
    v_caller_uid uuid;
    v_is_admin boolean := false;
BEGIN
    -- 1. Busca o token
    SELECT id, label, role, created_at, revoked_at, expires_at, publisher_id, bound_email
    INTO v_token_id, v_label, v_role, v_created_at, v_revoked_at, v_expires_at, v_token_pub_id, v_bound_email
    FROM publisher_form_tokens
    WHERE token = p_token;

    IF v_token_id IS NULL THEN
        RETURN jsonb_build_object('authorized', false, 'reason', 'invalid_token');
    END IF;

    IF v_revoked_at IS NOT NULL THEN
        RETURN jsonb_build_object('authorized', false, 'reason', 'revoked');
    END IF;

    IF v_expires_at IS NOT NULL AND v_expires_at < now() THEN
        RETURN jsonb_build_object('authorized', false, 'reason', 'expired');
    END IF;

    -- 2. Determinação estrita da identidade do publicador (antes de validar e-mail)
    -- NOTA: O publisher_id gravado no token é a ÚNICA fonte de verdade,
    -- impedindo qualquer tentativa de falsificação via URL (?u=).
    IF v_token_pub_id IS NOT NULL THEN
        SELECT data->>'name'
        INTO v_resolved_name
        FROM publishers
        WHERE id = v_token_pub_id;
    ELSE
        -- Fallback apenas se o token for legado e não tiver publisher_id
        IF p_user_publisher_id IS NOT NULL THEN
            SELECT data->>'name'
            INTO v_resolved_name
            FROM publishers
            WHERE id = p_user_publisher_id;
            v_token_pub_id := p_user_publisher_id;
        END IF;
    END IF;

    -- 3. Identifica o usuário logado via Supabase Auth
    v_caller_uid := auth.uid();
    IF v_caller_uid IS NOT NULL THEN
        SELECT email INTO v_caller_email
        FROM profiles
        WHERE id = v_caller_uid;

        IF v_caller_email IS NULL THEN
            v_caller_email := auth.jwt() ->> 'email';
        END IF;

        -- Verifica se o chamador é admin
        v_is_admin := public.is_admin();
    ELSE
        -- Usuário não está logado
        RETURN jsonb_build_object(
            'authorized', false,
            'reason', 'authentication_required',
            'label', v_label,
            'role', v_role
        );
    END IF;

    -- 4. Validação e Amarração de E-mail (bound_email)
    IF v_bound_email IS NULL THEN
        -- First-access binding: vincula permanentemente a conta Google logada ao token!
        v_bound_email := LOWER(TRIM(v_caller_email));
        UPDATE publisher_form_tokens
           SET bound_email = v_bound_email
         WHERE id = v_token_id;

        -- Se o cadastro do publicador ainda não tiver e-mail, sincroniza no cadastro também
        IF v_token_pub_id IS NOT NULL THEN
            UPDATE publishers
               SET data = jsonb_set(COALESCE(data, '{}'::jsonb), '{email}', to_jsonb(v_bound_email), false)
             WHERE id = v_token_pub_id
               AND (data->>'email' IS NULL OR data->>'email' = '');
        END IF;
    ELSE
        -- Validação estrita de e-mail (Admin tem bypass)
        IF NOT v_is_admin AND LOWER(TRIM(v_caller_email)) <> LOWER(TRIM(v_bound_email)) THEN
            RETURN jsonb_build_object(
                'authorized', false,
                'reason', 'email_mismatch',
                'bound_email', v_bound_email,
                'expected_email', v_bound_email,
                'caller_email', v_caller_email,
                'label', v_label,
                'expected_publisher_name', COALESCE(v_resolved_name, v_label)
            );
        END IF;
    END IF;

    -- 5. Atualiza estatísticas de uso
    UPDATE publisher_form_tokens
    SET last_used_at = now(),
        use_count = COALESCE(use_count, 0) + 1
    WHERE id = v_token_id;

    -- 6. Log de auditoria de uso
    BEGIN
        INSERT INTO publisher_form_token_uses (token_id, user_publisher_id, user_publisher_name, user_agent)
        VALUES (
            v_token_id,
            v_token_pub_id,
            COALESCE(v_resolved_name, p_user_publisher_name, v_caller_email),
            format('%s [auth: %s]', COALESCE(p_user_agent, ''), v_caller_email)
        );
    EXCEPTION WHEN OTHERS THEN
        NULL;
    END;

    RETURN jsonb_build_object(
        'authorized', true,
        'token', p_token,
        'label', v_label,
        'role', v_role,
        'publisher_id', v_token_pub_id,
        'publisher_name', COALESCE(v_resolved_name, v_label),
        'bound_email', v_bound_email,
        'created_at', v_created_at
    );
END;
$function$;

INSERT INTO public.publisher_portal_tokens VALUES
('00000000-0000-4000-8000-000000000080','fiction-alias','fixture-token-alias',true,false,'contact@example.invalid'),
('00000000-0000-4000-8000-000000000081','fiction-no-inbound','fixture-token-single',true,false,'single@example.invalid'),
('00000000-0000-4000-8000-000000000084','fiction-alias','fixture-token-unbound',true,false,NULL);
INSERT INTO public.onboarding_tokens VALUES
('00000000-0000-4000-8000-000000000082','fiction-alias','00000000001',now()+interval '1 day',NULL);
INSERT INTO public.publisher_form_tokens VALUES
('00000000-0000-4000-8000-000000000083','fixture-form-alias','Fixture','SRVM',now(),NULL,now()+interval '1 day','fiction-alias','contact@example.invalid',NULL,0);
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
SELECT public.assert_bench(public.rvm_actor_verified(),'existing alias login passes unchanged UID actor gate');
SELECT public.assert_bench((public.sync_profile_publisher_link()->>'reason')='already_linked','existing identity not remapped or duplicated');
SELECT public.assert_bench((public.authorize_my_assignments_portal('fiction-alias','fixture-token-alias')->>'reason')='email_mismatch','legacy assignments portal remains strict for dual email');
SELECT public.assert_bench((public.authorize_my_assignments_portal('fiction-alias','fixture-token-unbound')->>'reason')='email_mismatch','first access to unbound token still requires canonical email');
SELECT public.assert_bench((public.authorize_publisher_form_token('fixture-form-alias')->>'reason')='email_mismatch','existing form token cannot change bound recipient');
DO $$BEGIN PERFORM public.consume_onboarding_token('00000000-0000-4000-8000-000000000082'); RAISE EXCEPTION 'unexpected invite success'; EXCEPTION WHEN OTHERS THEN IF SQLERRM='unexpected invite success' THEN RAISE; END IF; RAISE NOTICE 'PASS legacy VIP invite remains strict'; END$$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
SELECT public.assert_bench((public.authorize_my_assignments_portal('fiction-no-inbound','fixture-token-single')->>'authorized')='true','single matching email keeps existing portal behavior');
RESET ROLE;
INSERT INTO auth.users VALUES ('00000000-0000-4000-8000-000000000004','contact@example.invalid',now());
INSERT INTO public.profiles(id,publisher_id,role,email) VALUES ('00000000-0000-4000-8000-000000000004',NULL,'publicador','contact@example.invalid');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',false);
SELECT public.assert_bench((public.sync_profile_publisher_link()->>'reason')='publisher_already_linked','second account cannot steal existing publisher link');
SELECT public.assert_bench(NOT public.rvm_actor_verified(),'second account remains without verified actor access');
DO $$BEGIN PERFORM public.consume_onboarding_token('00000000-0000-4000-8000-000000000082'); RAISE EXCEPTION 'unexpected invite transfer'; EXCEPTION WHEN OTHERS THEN IF SQLERRM='unexpected invite transfer' THEN RAISE; END IF; RAISE NOTICE 'PASS invite cannot transfer publisher to second account'; END$$;
RESET ROLE;
SELECT public.assert_bench((SELECT count(*)=1 FROM public.profiles WHERE publisher_id='fiction-alias'),'one and only one linked profile');
SELECT public.assert_bench((SELECT role='publicador' AND email='login@example.invalid' FROM public.profiles WHERE publisher_id='fiction-alias'),'role and Google login retained');
SELECT public.assert_bench((SELECT used_at IS NULL FROM public.onboarding_tokens WHERE token='00000000-0000-4000-8000-000000000082'),'failed invites never consumed');
SELECT public.assert_bench((SELECT bound_email IS NULL FROM public.publisher_portal_tokens WHERE token='fixture-token-unbound'),'failed first access does not bind token');

\ir rollback-hg-identity-attestation.sql
SELECT public.assert_bench(to_regclass('public.hg_identity_attestations') IS NULL AND to_regprocedure('public.rvm_stage_hg_identity_attestation(text,uuid,text,text,text,text,timestamptz)') IS NULL,'rollback removes private staging and proof table');
SELECT public.assert_bench((SELECT whatsapp_verified FROM public.profiles WHERE publisher_id='fiction-alias'),'rollback preserves individual approval and audit provenance');
ROLLBACK;
