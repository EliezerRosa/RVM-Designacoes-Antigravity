-- Stable portal identity: auth UID + verified, unique publisher link.
-- No deletion FK: preserve binding tombstone so account recreation cannot claim the URL.
ALTER TABLE public.publisher_portal_tokens ADD COLUMN IF NOT EXISTS bound_profile_id uuid;
COMMENT ON COLUMN public.publisher_portal_tokens.bound_profile_id IS
 'Immutable identity binding for this token; retained after account/profile deletion. Regenerate explicitly to reissue.';
-- Legacy binding already existed, so preserve it only when all old and new checks agree.
UPDATE public.publisher_portal_tokens t
SET bound_profile_id = p.id
FROM public.profiles p JOIN auth.users u ON u.id = p.id
JOIN public.publishers pub ON pub.id = p.publisher_id
WHERE t.publisher_id=p.publisher_id AND t.is_active AND t.bound_profile_id IS NULL
 AND NULLIF(trim(t.bound_email),'') IS NOT NULL
 AND u.email_confirmed_at IS NOT NULL
 AND EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id=u.id AND i.provider='google')
 AND lower(trim(t.bound_email))=lower(trim(u.email))
 AND lower(trim(p.email))=lower(trim(u.email))
 AND lower(trim(pub.data->>'email'))=lower(trim(u.email))
 AND coalesce(p.whatsapp_verified,false)
 AND (SELECT count(*) FROM public.profiles q WHERE q.publisher_id=p.publisher_id)=1
 AND (SELECT count(*) FROM auth.users a WHERE lower(trim(a.email))=lower(trim(u.email)))=1
 AND (SELECT count(*) FROM public.publishers x WHERE lower(trim(x.data->>'email'))=lower(trim(u.email)))=1;
-- Preserve an existing binding even if admin tooling edits metadata.
CREATE OR REPLACE FUNCTION public.rvm_portal_preserve_bound_profile()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF (OLD.bound_profile_id IS NOT NULL OR OLD.bound_email IS NOT NULL) AND (
  NEW.publisher_id IS DISTINCT FROM OLD.publisher_id OR NEW.token IS DISTINCT FROM OLD.token
  OR (NOT OLD.is_active AND NEW.is_active)
 ) THEN RAISE EXCEPTION 'Regenerate the portal token to change identity' USING ERRCODE='42501'; END IF;
 IF OLD.bound_profile_id IS NOT NULL AND NEW.bound_profile_id IS DISTINCT FROM OLD.bound_profile_id THEN
  RAISE EXCEPTION 'Regenerate the portal token to change identity' USING ERRCODE='42501';
 END IF;
 IF OLD.bound_profile_id IS NULL AND OLD.bound_email IS NOT NULL AND NEW.bound_email IS DISTINCT FROM OLD.bound_email THEN
  RAISE EXCEPTION 'Regenerate the legacy portal token to change identity' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.rvm_portal_preserve_bound_profile() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER rvm_portal_preserve_bound_profile BEFORE UPDATE ON public.publisher_portal_tokens
 FOR EACH ROW EXECUTE FUNCTION public.rvm_portal_preserve_bound_profile();

-- Removing or moving the identity invalidates the individual token even if the
-- same user is linked again later. A fresh URL requires explicit admin reissue.
CREATE OR REPLACE FUNCTION public.rvm_invalidate_portal_on_profile_unlink()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF TG_OP='DELETE' OR OLD.publisher_id IS DISTINCT FROM NEW.publisher_id THEN
  UPDATE public.publisher_portal_tokens SET is_active=false
  WHERE bound_profile_id=OLD.id AND is_active;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
CREATE TRIGGER rvm_invalidate_portal_on_profile_unlink
 AFTER UPDATE OF publisher_id OR DELETE ON public.profiles
 FOR EACH ROW EXECUTE FUNCTION public.rvm_invalidate_portal_on_profile_unlink();
REVOKE EXECUTE ON FUNCTION public.rvm_invalidate_portal_on_profile_unlink() FROM PUBLIC,anon,authenticated;

-- Conflicting legacy bindings remain non-null email + null UID, blocked below until reissue.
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
REVOKE EXECUTE ON FUNCTION public.authorize_my_assignments_portal(text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.authorize_my_assignments_portal(text,text) TO authenticated,service_role;

CREATE UNIQUE INDEX IF NOT EXISTS rvm_portal_one_active_per_publisher ON public.publisher_portal_tokens(publisher_id) WHERE is_active;
CREATE OR REPLACE FUNCTION public.auto_create_publisher_portal_token()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended('rvm-portal-token-write',0));
    INSERT INTO public.publisher_portal_tokens (publisher_id, token)
    SELECT NEW.id, gen_random_uuid()::text
    WHERE NOT EXISTS (
        SELECT 1 FROM public.publisher_portal_tokens
        WHERE publisher_id = NEW.id AND is_active = true
    ) ON CONFLICT (publisher_id) WHERE is_active DO NOTHING;
    RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.auto_create_publisher_portal_token() FROM PUBLIC,anon,authenticated;

-- Serialize token creation/regeneration for one publisher; first use locks the active token row.
CREATE OR REPLACE FUNCTION public.get_or_create_my_assignments_portal_token(
    p_publisher_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog,public
AS $$
DECLARE
    v_caller_role TEXT;
    v_token       TEXT;
    v_bound_email TEXT;
    v_is_blocked  BOOLEAN;
BEGIN
    -- Admin-only guard
    SELECT role INTO v_caller_role
    FROM public.profiles
    WHERE id = auth.uid();

    IF v_caller_role IS DISTINCT FROM 'admin' THEN
        RETURN jsonb_build_object('error', 'unauthorized');
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended('rvm-portal-token-write',0));
    -- Look for active token
    SELECT token, bound_email, is_blocked
    INTO v_token, v_bound_email, v_is_blocked
    FROM public.publisher_portal_tokens
    WHERE publisher_id = p_publisher_id AND is_active = true
    ORDER BY created_at DESC
    LIMIT 1;

    -- Create if none
    IF v_token IS NULL THEN
        v_token := gen_random_uuid()::text;
        INSERT INTO public.publisher_portal_tokens (publisher_id, token)
        VALUES (p_publisher_id, v_token)
        ON CONFLICT (publisher_id) WHERE is_active DO NOTHING;
        SELECT token,bound_email,is_blocked INTO v_token,v_bound_email,v_is_blocked
        FROM public.publisher_portal_tokens WHERE publisher_id=p_publisher_id AND is_active;
    END IF;

    RETURN jsonb_build_object(
        'token',       v_token,
        'bound_email', v_bound_email,
        'is_blocked',  COALESCE(v_is_blocked, false)
    );
END;
$$;
CREATE OR REPLACE FUNCTION public.regenerate_my_assignments_portal_token(
    p_publisher_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog,public
AS $$
DECLARE
    v_caller_role TEXT;
    v_token       TEXT;
BEGIN
    SELECT role INTO v_caller_role
    FROM public.profiles
    WHERE id = auth.uid();

    IF v_caller_role IS DISTINCT FROM 'admin' THEN
        RETURN jsonb_build_object('error', 'unauthorized');
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended('rvm-portal-token-write',0));
    -- Deactivate all existing tokens for this publisher
    UPDATE public.publisher_portal_tokens
    SET is_active = false
    WHERE publisher_id = p_publisher_id;

    -- Create fresh token (no bound_email)
    v_token := gen_random_uuid()::text;
    INSERT INTO public.publisher_portal_tokens (publisher_id, token, bound_email)
    VALUES (p_publisher_id, v_token, NULL);

    RETURN jsonb_build_object('token', v_token);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.get_or_create_my_assignments_portal_token(text) FROM PUBLIC,anon;
ALTER FUNCTION public.get_or_create_my_assignments_portal_token(text) SET search_path=pg_catalog,public;
REVOKE EXECUTE ON FUNCTION public.regenerate_my_assignments_portal_token(text) FROM PUBLIC,anon;
ALTER FUNCTION public.regenerate_my_assignments_portal_token(text) SET search_path=pg_catalog,public;
CREATE OR REPLACE FUNCTION public.bulk_generate_my_assignments_portal_tokens()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog,public
AS $$
DECLARE
    v_caller_role TEXT;
    v_count       INTEGER := 0;
BEGIN
    SELECT role INTO v_caller_role
    FROM public.profiles
    WHERE id = auth.uid();

    IF v_caller_role IS DISTINCT FROM 'admin' THEN
        RETURN jsonb_build_object('error', 'unauthorized');
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended('rvm-portal-token-write',0));
    -- Insert token for every publisher that has no active token
    INSERT INTO public.publisher_portal_tokens (publisher_id, token)
    SELECT p.id, gen_random_uuid()::text
    FROM public.publishers p
    WHERE NOT EXISTS (
        SELECT 1 FROM public.publisher_portal_tokens t
        WHERE t.publisher_id = p.id AND t.is_active = true
    ) ON CONFLICT (publisher_id) WHERE is_active DO NOTHING;

    GET DIAGNOSTICS v_count = ROW_COUNT;

    RETURN jsonb_build_object('created', v_count);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.bulk_generate_my_assignments_portal_tokens() FROM PUBLIC,anon;
ALTER FUNCTION public.bulk_generate_my_assignments_portal_tokens() SET search_path=pg_catalog,public;
CREATE OR REPLACE FUNCTION public.admin_set_publisher_portal_block(
    p_publisher_id  TEXT,
    p_blocked       BOOLEAN,
    p_reason        TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog,public
AS $$
DECLARE
    v_caller_role TEXT;
    v_rows        INTEGER;
BEGIN
    SELECT role INTO v_caller_role
    FROM public.profiles
    WHERE id = auth.uid();

    IF v_caller_role IS DISTINCT FROM 'admin' THEN
        RETURN jsonb_build_object('error', 'unauthorized');
    END IF;

    UPDATE public.publisher_portal_tokens
    SET
        is_blocked   = p_blocked,
        blocked_by   = CASE WHEN p_blocked THEN auth.uid()::text ELSE NULL END,
        blocked_at   = CASE WHEN p_blocked THEN NOW() ELSE NULL END,
        block_reason = CASE WHEN p_blocked THEN p_reason ELSE NULL END
    WHERE publisher_id = p_publisher_id AND is_active = true;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    RETURN jsonb_build_object('updated', v_rows, 'blocked', p_blocked);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_set_publisher_portal_block(text,boolean,text) FROM PUBLIC,anon;
ALTER FUNCTION public.admin_set_publisher_portal_block(text,boolean,text) SET search_path=pg_catalog,public;
CREATE OR REPLACE FUNCTION public.admin_set_global_portal_block(
    p_blocked BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog,public
AS $$
DECLARE
    v_caller_role TEXT;
BEGIN
    SELECT role INTO v_caller_role
    FROM public.profiles
    WHERE id = auth.uid();

    IF v_caller_role IS DISTINCT FROM 'admin' THEN
        RETURN jsonb_build_object('error', 'unauthorized');
    END IF;

    INSERT INTO public.app_settings (key, value)
    VALUES (
        'my_assignments_portal_global_block',
        jsonb_build_object('blocked', p_blocked, 'set_by', auth.uid()::text, 'set_at', NOW()::text)
    )
    ON CONFLICT (key) DO UPDATE
    SET value = jsonb_build_object('blocked', p_blocked, 'set_by', auth.uid()::text, 'set_at', NOW()::text);

    RETURN jsonb_build_object('blocked', p_blocked);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_set_global_portal_block(boolean) FROM PUBLIC,anon;
ALTER FUNCTION public.admin_set_global_portal_block(boolean) SET search_path=pg_catalog,public;
CREATE OR REPLACE FUNCTION public.admin_list_publisher_portal_tokens()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog,public
AS $$
DECLARE
    v_caller_role TEXT;
    v_result      JSONB;
BEGIN
    SELECT role INTO v_caller_role
    FROM public.profiles
    WHERE id = auth.uid();

    IF v_caller_role IS DISTINCT FROM 'admin' THEN
        RETURN jsonb_build_object('error', 'unauthorized');
    END IF;

    SELECT jsonb_agg(row_to_json(sub)::jsonb ORDER BY sub.publisher_name)
    INTO v_result
    FROM (
        SELECT
            p.id                AS publisher_id,
            (p.data ->> 'name') AS publisher_name,
            t.id                AS token_row_id,
            t.token,
            t.bound_email,
            (t.bound_profile_id IS NOT NULL) AS identity_bound,
            (t.bound_email IS NOT NULL AND t.bound_profile_id IS NULL) AS requires_reissue,
            t.is_active,
            t.is_blocked,
            t.block_reason,
            t.created_at,
            t.updated_at
        FROM public.publishers p
        LEFT JOIN LATERAL (
            SELECT *
            FROM public.publisher_portal_tokens tt
            WHERE tt.publisher_id = p.id AND tt.is_active = true
            ORDER BY tt.created_at DESC
            LIMIT 1
        ) t ON true
    ) sub;

    RETURN COALESCE(v_result, '[]'::jsonb);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_list_publisher_portal_tokens() FROM PUBLIC,anon;
ALTER FUNCTION public.admin_list_publisher_portal_tokens() SET search_path=pg_catalog,public;

CREATE OR REPLACE FUNCTION public.rvm_reinvite_consent(p_publisher_id text, p_portal_token text, p_decision text default null)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
    v_actor uuid := auth.uid();
    v_previous text;
    v_authorization jsonb;
begin
    -- Authorization takes the same row lock. Refuse unbound tokens without binding.
    if not exists (select 1 from public.publisher_portal_tokens t where t.publisher_id=p_publisher_id and t.token=p_portal_token and t.bound_profile_id=v_actor and t.is_active) then
        raise exception 'Not authorized for this publisher' using errcode = '42501';
    end if;
    v_authorization:=public.authorize_my_assignments_portal(p_publisher_id,p_portal_token);
    if v_actor is null or not exists (
        select 1 from public.publisher_portal_tokens t
        where t.publisher_id=p_publisher_id and t.token=p_portal_token
        and t.is_active and not t.is_blocked and t.bound_profile_id=v_actor
    ) or not coalesce((v_authorization->>'authorized')::boolean,false)
      or coalesce((v_authorization->>'is_admin')::boolean,true) then
        raise exception 'Not authorized for this publisher' using errcode = '42501';
    end if;
    if p_decision is not null then
        if p_decision not in ('granted','declined','revoked') then
            raise exception 'Invalid consent decision' using errcode = '22023';
        end if;
        -- Serialize decisions for the same publisher, not with unrelated messaging.
        perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('rvm-reinvite:' || p_publisher_id, 0));
    end if;
    select e.decision into v_previous from public.rvm_reinvite_consent_events e
        where e.publisher_id = p_publisher_id order by e.id desc limit 1;
    if p_decision is null or p_decision is not distinct from v_previous then
        return coalesce(v_previous,'not_recorded');
    end if;
    insert into public.rvm_reinvite_consent_events (publisher_id, decision, actor_id)
    values (p_publisher_id, p_decision, v_actor);
    return p_decision;
end
$$;

-- No frontend/API directly mutates token rows; existing admin RPCs are the
-- sole supported mutation path, including regeneration. Keep service grants.
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.publisher_portal_tokens FROM PUBLIC,anon,authenticated;
