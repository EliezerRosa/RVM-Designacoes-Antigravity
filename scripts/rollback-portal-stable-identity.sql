-- Behavioral rollback: retain UID tombstones/index/triggers/grants.
-- Restore stricter contact-email rule without reopening claimed URLs or weakening DAV.
CREATE OR REPLACE FUNCTION public.authorize_my_assignments_portal(p_publisher_id text,p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e text; v_uid uuid:=auth.uid(); admin boolean; t public.publisher_portal_tokens%ROWTYPE;
 pub jsonb; blocked boolean; first_access boolean;
BEGIN
 SELECT lower(trim(email)) INTO e FROM auth.users WHERE id=v_uid AND email_confirmed_at IS NOT NULL;
 IF e IS NULL OR e='' OR NOT EXISTS(SELECT 1 FROM auth.identities i WHERE i.user_id=v_uid AND i.provider='google') THEN RETURN jsonb_build_object('authorized',false,'reason','authentication_required'); END IF;
 admin:=coalesce(public.is_admin(),false);
 -- Match lock order used by profile unlink trigger: profile first, token second.
 IF NOT admin THEN PERFORM 1 FROM public.profiles p WHERE p.id=v_uid FOR SHARE; END IF;
 SELECT COALESCE((value->>'blocked')::boolean,false) INTO blocked FROM public.app_settings WHERE key='my_assignments_portal_global_block';
 blocked:=coalesce(blocked,false);
 IF blocked AND NOT admin THEN RETURN jsonb_build_object('authorized',false,'reason','global_block'); END IF;
 SELECT * INTO t FROM public.publisher_portal_tokens WHERE publisher_id=p_publisher_id AND token=p_token AND is_active FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('authorized',false,'reason','invalid_token'); END IF;
 IF t.is_blocked AND NOT admin THEN RETURN jsonb_build_object('authorized',false,'reason','publisher_blocked'); END IF;
 SELECT data INTO pub FROM public.publishers WHERE id=p_publisher_id;
 IF pub IS NULL THEN RETURN jsonb_build_object('authorized',false,'reason','invalid_token'); END IF;
 IF NOT admin THEN
  -- Old contact/email rule is reimposed while retaining new UID and DAV gates.
  IF lower(trim(coalesce(pub->>'email','')))<>e
   OR (SELECT count(*) FROM public.publishers WHERE lower(trim(data->>'email'))=e)<>1
   OR (t.bound_email IS NOT NULL AND lower(trim(t.bound_email))<>e)
   THEN RETURN jsonb_build_object('authorized',false,'reason','email_mismatch'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=v_uid AND p.publisher_id IS NOT NULL)
   THEN RETURN jsonb_build_object('authorized',false,'reason','verification_required'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=v_uid AND p.publisher_id=p_publisher_id)
   THEN RETURN jsonb_build_object('authorized',false,'reason','identity_mismatch'); END IF;
  -- Lock the identity row so concurrent administrative changes cannot race first binding.
  PERFORM 1 FROM public.profiles p WHERE p.id=v_uid AND p.publisher_id=p_publisher_id
   AND coalesce(p.whatsapp_verified,false) FOR SHARE;
  IF NOT FOUND OR NOT public.rvm_actor_verified()
   OR (SELECT count(*) FROM auth.users u WHERE lower(trim(u.email))=e AND u.email_confirmed_at IS NOT NULL)<>1
   OR (SELECT count(*) FROM public.profiles q WHERE q.publisher_id=p_publisher_id)<>1
   THEN RETURN jsonb_build_object('authorized',false,'reason','verification_required'); END IF;
  IF (t.bound_profile_id IS NOT NULL AND t.bound_profile_id<>v_uid)
   OR (t.bound_profile_id IS NULL AND t.bound_email IS NOT NULL)
   THEN RETURN jsonb_build_object('authorized',false,'reason','identity_mismatch'); END IF;
 END IF;
 first_access:=t.bound_profile_id IS NULL AND NOT admin;
 IF first_access THEN
  UPDATE public.publisher_portal_tokens SET bound_profile_id=v_uid,bound_email=e WHERE id=t.id;
 END IF;
 RETURN jsonb_build_object('authorized',true,'first_access',first_access,'publisher_id',p_publisher_id,
 'publisher_name',coalesce(pub->>'name',''),'bound_email',CASE WHEN admin THEN t.bound_email ELSE e END,
 'is_admin',admin,'is_blocked',t.is_blocked,'global_blocked',blocked);
END $$;
