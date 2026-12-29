-- P0 stage B: only AFTER the Edge Function uses the service-only stage A RPC
-- and the frontend no longer logs OTPs. Do not deploy without operator approval.
-- The authenticated/anonymous browser does not inherit the SECURITY DEFINER owner.
CREATE OR REPLACE FUNCTION public.rvm_is_trusted_db_caller()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog
AS $$
 SELECT COALESCE(NULLIF(current_setting('role',true),'none'),session_user::text)
        IN ('postgres','supabase_admin','service_role');
$$;
REVOKE ALL ON FUNCTION public.rvm_is_trusted_db_caller() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rvm_is_trusted_db_caller() TO anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.rvm_actor_verified()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_catalog
AS $$
 SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid()
    AND (role='admin' OR coalesce(whatsapp_verified,false)));
$$;
REVOKE ALL ON FUNCTION public.rvm_actor_verified() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rvm_actor_verified() TO anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.is_editor()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_catalog
AS $function$
DECLARE v_role text; v_pub_id text; v_funcao text; v_headers json; v_bot_token text;
BEGIN
  IF public.rvm_is_trusted_db_caller() THEN RETURN true; END IF;
  BEGIN
    v_headers:=nullif(current_setting('request.headers',true),'')::json;
    v_bot_token:=v_headers->>'x-bot-token';
    IF v_bot_token IS NOT NULL AND public.verify_automation_bot_token(v_bot_token) THEN RETURN true; END IF;
  EXCEPTION WHEN invalid_text_representation THEN NULL;
  END;
  IF NOT public.rvm_actor_verified() THEN RETURN false; END IF;
  SELECT role,publisher_id INTO v_role,v_pub_id FROM public.profiles WHERE id=auth.uid();
  IF v_role='admin' THEN RETURN true; END IF;
  SELECT data->>'funcao' INTO v_funcao FROM public.publishers WHERE id=v_pub_id;
  RETURN coalesce(v_funcao,'') IN (
    'Superintendente da Reunião Vida e Ministério',
    'Ajudante do Superintendente da Reunião Vida e Ministério',
    'Coordenador do Corpo de Anciãos','Secretário','Superintendente de Serviço'
  );
END;
$function$;

-- Keep legitimate owner/service SECURITY DEFINER updates, and the administrator's
-- existing group reconciliation for phone+verification. Direct browser writes
-- to identity or authorization columns are never the authentication mechanism.
CREATE OR REPLACE FUNCTION public.rvm_protect_profile_identity()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_catalog
AS $function$
BEGIN
  IF current_user IN ('postgres','supabase_admin','service_role') THEN RETURN NEW; END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.role IS DISTINCT FROM OLD.role
      OR NEW.publisher_id IS DISTINCT FROM OLD.publisher_id OR NEW.email IS DISTINCT FROM OLD.email
      OR NEW.full_name IS DISTINCT FROM OLD.full_name OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Identidade/permissão somente por operação autorizada do servidor' USING ERRCODE='42501';
  END IF;
  IF (NEW.whatsapp_verified IS DISTINCT FROM OLD.whatsapp_verified OR NEW.phone IS DISTINCT FROM OLD.phone)
     AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Verificação de telefone somente pelo servidor' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS rvm_protect_profile_identity ON public.profiles;
CREATE TRIGGER rvm_protect_profile_identity BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.rvm_protect_profile_identity();
DROP POLICY IF EXISTS "Admins can reconcile profile phone and verification" ON public.profiles;
CREATE POLICY "Admins can reconcile profile phone and verification" ON public.profiles
  FOR UPDATE TO authenticated USING(public.is_admin()) WITH CHECK(public.is_admin());

-- The old permissive app_settings policy remains for unrelated settings today.
-- RESTRICTIVE policies override it specifically for authentication-critical keys.
DROP POLICY IF EXISTS rvm_auth_settings_read ON public.app_settings;
CREATE POLICY rvm_auth_settings_read ON public.app_settings AS RESTRICTIVE FOR SELECT TO anon,authenticated
 USING(key<>'automation_bot_token' AND (key<>'admin_seed_emails' OR public.is_admin()));
DROP POLICY IF EXISTS rvm_auth_settings_insert ON public.app_settings;
CREATE POLICY rvm_auth_settings_insert ON public.app_settings AS RESTRICTIVE FOR INSERT TO anon,authenticated
 WITH CHECK(key<>'automation_bot_token' AND (key NOT IN ('admin_seed_emails','auth_system_mode') OR public.is_admin()));
DROP POLICY IF EXISTS rvm_auth_settings_update ON public.app_settings;
CREATE POLICY rvm_auth_settings_update ON public.app_settings AS RESTRICTIVE FOR UPDATE TO anon,authenticated
 USING(key<>'automation_bot_token' AND (key NOT IN ('admin_seed_emails','auth_system_mode') OR public.is_admin()))
 WITH CHECK(key<>'automation_bot_token' AND (key NOT IN ('admin_seed_emails','auth_system_mode') OR public.is_admin()));
DROP POLICY IF EXISTS rvm_auth_settings_delete ON public.app_settings;
CREATE POLICY rvm_auth_settings_delete ON public.app_settings AS RESTRICTIVE FOR DELETE TO anon,authenticated
 USING(key<>'automation_bot_token' AND (key NOT IN ('admin_seed_emails','auth_system_mode') OR public.is_admin()));

-- A client can neither obtain a challenge's code nor create its own challenge.
-- Preserve the explicit admin relay (admin_list_auth_requests and admin RLS).
REVOKE ALL ON FUNCTION public.create_whatsapp_auth_request(text) FROM PUBLIC,anon,authenticated;
DROP POLICY IF EXISTS "Users can insert own requests" ON public.auth_requests;
DROP POLICY IF EXISTS "Users can view own requests" ON public.auth_requests;
-- Invalidate only challenges issued before activation; existing verified users
-- are not reset. Active onboarding users must request a fresh challenge.
UPDATE public.auth_requests SET status='expired' WHERE status='pending';

-- The server's OTP events are authoritative. Browser telemetry remains local to
-- its own authenticated ID and cannot record a successful or failed OTP.
DROP POLICY IF EXISTS "Authenticated can insert logs" ON public.auth_logs;
CREATE POLICY "Authenticated can insert logs" ON public.auth_logs FOR INSERT TO authenticated
 WITH CHECK(profile_id=auth.uid() AND event_type IN
   ('login','logout','device_biometric_login','device_biometric_registered','webauthn_unsupported')
   AND email=(SELECT p.email FROM public.profiles p WHERE p.id=auth.uid())
   AND NOT coalesce(metadata,'{}'::jsonb) ? 'code');
-- Preserve chronology and all non-OTP metadata, remove previously logged OTP values.
UPDATE public.auth_logs SET metadata=metadata-'code'
 WHERE event_type IN ('2fa_failed','2fa_verified','2fa_request') AND metadata ? 'code';

CREATE OR REPLACE FUNCTION public.verify_whatsapp_auth_code(p_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_request public.auth_requests%ROWTYPE;
  v_phone text;
  v_failed_count integer;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success',false,'error','not_authenticated'); END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE id=v_uid FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','profile_not_found'); END IF;
  SELECT count(*) INTO v_failed_count FROM public.auth_logs
    WHERE profile_id=v_uid AND event_type='2fa_failed' AND metadata->>'source'='server-v2'
      AND created_at>now()-interval '10 minutes';
  IF v_failed_count>=5 THEN
    RETURN jsonb_build_object('success',false,'error','rate_limited','message','Muitas tentativas. Aguarde 10 minutos.');
  END IF;
  UPDATE public.auth_requests SET status='expired' WHERE profile_id=v_uid AND status='pending' AND expires_at<=now();
  SELECT * INTO v_request FROM public.auth_requests
    WHERE profile_id=v_uid AND code=trim(p_code) AND status='pending' AND expires_at>now()
    ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.auth_logs(profile_id,email,event_type,metadata) VALUES
      (v_uid,v_profile.email,'2fa_failed','{"source":"server-v2"}'::jsonb);
    RETURN jsonb_build_object('success',false,'error','invalid_or_expired');
  END IF;
  v_phone:=public.normalize_phone_text(v_request.phone);
  PERFORM pg_advisory_xact_lock(hashtextextended('rvm-2fa-phone:'||v_phone,0));
  IF EXISTS(SELECT 1 FROM public.profiles WHERE id<>v_uid AND public.normalize_phone_text(phone)=v_phone) THEN
    RETURN jsonb_build_object('success',false,'error','phone_already_in_use');
  END IF;
  UPDATE public.auth_requests SET status='verified' WHERE id=v_request.id AND profile_id=v_uid AND status='pending';
  IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','invalid_or_expired'); END IF;
  UPDATE public.profiles SET whatsapp_verified=true,phone=v_request.phone,updated_at=now() WHERE id=v_uid;
  UPDATE public.auth_requests SET status='expired' WHERE profile_id=v_uid AND status='pending';
  INSERT INTO public.auth_logs(profile_id,email,event_type,metadata) VALUES
    (v_uid,v_profile.email,'2fa_verified','{"source":"server-v2"}'::jsonb);
  RETURN jsonb_build_object('success',true,'phone',v_request.phone);
EXCEPTION WHEN unique_violation THEN
  RETURN jsonb_build_object('success',false,'error','phone_already_in_use');
END;
$function$;
REVOKE ALL ON FUNCTION public.verify_whatsapp_auth_code(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.verify_whatsapp_auth_code(text) TO authenticated,service_role;

-- Pre-approval is internal to verified identity linkage or the explicit admin
-- linking RPC. It is never directly callable by a browser.
CREATE OR REPLACE FUNCTION public.consume_whatsapp_2fa_preapproval(p_publisher_id text,p_profile_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog
AS $function$
DECLARE v_found boolean:=false;
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_profile_id AND publisher_id=p_publisher_id) THEN
    RETURN false;
  END IF;
  UPDATE public.whatsapp_2fa_preapprovals SET consumed_at=now(),consumed_profile_id=p_profile_id
    WHERE publisher_id=p_publisher_id AND consumed_at IS NULL RETURNING true INTO v_found;
  IF coalesce(v_found,false) THEN
    UPDATE public.profiles SET whatsapp_verified=true,updated_at=now() WHERE id=p_profile_id;
  END IF;
  RETURN coalesce(v_found,false);
END;
$function$;
REVOKE ALL ON FUNCTION public.consume_whatsapp_2fa_preapproval(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.consume_whatsapp_2fa_preapproval(text,uuid) TO service_role;

-- Only a provider-confirmed e-mail or already verified phone proves identity.
-- A fuzzy name can assist a human admin, but cannot grant an account automatic access.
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
