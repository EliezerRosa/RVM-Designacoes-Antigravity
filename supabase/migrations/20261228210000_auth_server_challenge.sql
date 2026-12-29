-- P0 stage A (additive): install before the associated send-whatsapp Edge Function.
-- The OTP is returned ONLY to service_role; the Edge Function validates the caller's JWT.
-- No WhatsApp send occurs in this SQL and no historical data is changed.
CREATE OR REPLACE FUNCTION public.create_whatsapp_auth_request_for_profile(p_profile_id uuid,p_phone text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public,pg_catalog,extensions
AS $function$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_phone text := public.normalize_phone_text(p_phone);
  v_code text;
  v_random bytea;
BEGIN
  IF COALESCE(NULLIF(current_setting('role',true),'none'),session_user::text)
     NOT IN ('postgres','supabase_admin','service_role') THEN
    RAISE EXCEPTION 'Acesso restrito ao servidor' USING ERRCODE='42501';
  END IF;
  IF p_profile_id IS NULL OR length(v_phone) NOT BETWEEN 10 AND 15 THEN
    RETURN jsonb_build_object('success',false,'error','invalid_input');
  END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE id=p_profile_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','profile_not_found'); END IF;
  IF v_profile.role='admin' OR coalesce(v_profile.whatsapp_verified,false) THEN
    RETURN jsonb_build_object('success',false,'error','already_verified');
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles
      WHERE id<>p_profile_id AND coalesce(whatsapp_verified,false)
      AND public.normalize_phone_text(phone)=v_phone) THEN
    RETURN jsonb_build_object('success',false,'error','phone_already_in_use');
  END IF;
  IF EXISTS (SELECT 1 FROM public.auth_requests WHERE profile_id=p_profile_id
      AND created_at>now()-interval '2 minutes') THEN
    RETURN jsonb_build_object('success',false,'error','rate_limited',
      'message','Aguarde 2 minutos antes de solicitar um novo código.');
  END IF;
  v_random:=extensions.gen_random_bytes(3);
  v_code:=(100000+(get_byte(v_random,0)*65536+get_byte(v_random,1)*256+get_byte(v_random,2))%900000)::text;
  UPDATE public.auth_requests SET status='expired' WHERE profile_id=p_profile_id AND status='pending';
  INSERT INTO public.auth_requests(profile_id,phone,code,status)
    VALUES(p_profile_id,trim(p_phone),v_code,'pending');
  INSERT INTO public.auth_logs(profile_id,email,event_type,metadata)
    VALUES(p_profile_id,v_profile.email,'2fa_request','{"source":"server-v2"}'::jsonb);
  RETURN jsonb_build_object('success',true,'code',v_code);
END;
$function$;
REVOKE ALL ON FUNCTION public.create_whatsapp_auth_request_for_profile(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_whatsapp_auth_request_for_profile(uuid,text) TO service_role;
