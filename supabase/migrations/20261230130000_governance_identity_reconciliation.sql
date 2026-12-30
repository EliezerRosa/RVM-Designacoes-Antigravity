-- Candidate only. Apply strictly after 20261228212000 in isolated homologation.
-- Preserve the existing auth log vocabulary and add an explicit action event.
ALTER TABLE public.auth_logs DROP CONSTRAINT auth_logs_event_type_check;
ALTER TABLE public.auth_logs ADD CONSTRAINT auth_logs_event_type_check CHECK (
 event_type IN ('login','logout','2fa_request','2fa_verified','2fa_failed','device_biometric_login','device_biometric_registered','webauthn_unsupported','rate_limited','admin_security_reset','admin_identity_reconciliation'));
-- Read-only administrative visibility; writes exclusively through the canonical RPC.
DROP POLICY IF EXISTS "admin manages whatsapp_2fa_preapprovals" ON public.whatsapp_2fa_preapprovals;
CREATE POLICY "admin reads whatsapp_2fa_preapprovals" ON public.whatsapp_2fa_preapprovals FOR SELECT TO authenticated USING(public.is_admin());
-- Canonical approval: existing administrative action, no edit of publisher catalogue.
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

-- Pre-approval cannot authenticate a different account or a shared phone.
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

-- Close old direct profile update route without affecting server OTP, reset or link RPCs.
DROP POLICY IF EXISTS "Admins can reconcile profile phone and verification" ON public.profiles;
CREATE OR REPLACE FUNCTION public.rvm_protect_profile_identity()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_catalog AS $$
BEGIN
 IF current_user IN ('postgres','supabase_admin','service_role') THEN RETURN NEW; END IF;
 IF NEW.id IS DISTINCT FROM OLD.id OR NEW.role IS DISTINCT FROM OLD.role
 OR NEW.publisher_id IS DISTINCT FROM OLD.publisher_id OR NEW.email IS DISTINCT FROM OLD.email
 OR NEW.full_name IS DISTINCT FROM OLD.full_name OR NEW.created_at IS DISTINCT FROM OLD.created_at
 OR NEW.whatsapp_verified IS DISTINCT FROM OLD.whatsapp_verified OR NEW.phone IS DISTINCT FROM OLD.phone THEN
  RAISE EXCEPTION 'Identidade/verificação somente por operação autorizada do servidor' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;

-- Existing VIP route remains available, but never transfers an existing link to another Google identity.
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

-- Keep unrelated legacy settings unchanged. The settings governed here are admin-only writes.
CREATE POLICY rvm_governance_setting_insert ON public.app_settings AS RESTRICTIVE FOR INSERT TO anon,authenticated
 WITH CHECK(key NOT IN ('zapi_automation_active','zapi_group_id','zapi_instance_id','zapi_instance_token','zapi_client_token','my_assignments_portal_global_block') OR public.is_admin());
CREATE POLICY rvm_governance_setting_update ON public.app_settings AS RESTRICTIVE FOR UPDATE TO anon,authenticated
 USING(key NOT IN ('zapi_automation_active','zapi_group_id','zapi_instance_id','zapi_instance_token','zapi_client_token','my_assignments_portal_global_block') OR public.is_admin())
 WITH CHECK(key NOT IN ('zapi_automation_active','zapi_group_id','zapi_instance_id','zapi_instance_token','zapi_client_token','my_assignments_portal_global_block') OR public.is_admin());
CREATE POLICY rvm_governance_setting_delete ON public.app_settings AS RESTRICTIVE FOR DELETE TO anon,authenticated
 USING(key NOT IN ('zapi_automation_active','zapi_group_id','zapi_instance_id','zapi_instance_token','zapi_client_token','my_assignments_portal_global_block') OR public.is_admin());
