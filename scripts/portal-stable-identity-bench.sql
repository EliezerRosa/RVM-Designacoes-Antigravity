\set ON_ERROR_STOP on
BEGIN;
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);
CREATE TABLE auth.identities(user_id uuid,provider text);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY,publisher_id text,role text,email text,whatsapp_verified boolean);
CREATE TABLE public.publishers(id text PRIMARY KEY,data jsonb,congregation_id uuid);
CREATE TABLE public.app_settings(key text PRIMARY KEY,value jsonb,updated_at timestamptz);
CREATE TABLE public.settings(key text PRIMARY KEY,value jsonb,updated_at timestamptz);
CREATE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin')$$;
CREATE FUNCTION public.rvm_actor_verified() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND (role='admin' OR coalesce(whatsapp_verified,false)))$$;
CREATE FUNCTION public.rvm_is_trusted_db_caller() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('role',true)='service_role' $$;
CREATE FUNCTION public.rvm_privacy_human_editor() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION public.assert_bench(ok boolean,label text) RETURNS text LANGUAGE plpgsql AS $$BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL: %',label;END IF;RETURN 'PASS: '||label;END$$;
-- ═══════════════════════════════════════════════════════════════════════
-- MY ASSIGNMENTS PORTAL — token table, RPCs, trigger
-- Portal URL: ?portal=my-assignments&publisher_id=<id>&token=<tok>
-- ═══════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────
-- 1. Token table
-- ─────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.publisher_portal_tokens (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    publisher_id    TEXT        NOT NULL,
    token           TEXT        NOT NULL UNIQUE DEFAULT gen_random_uuid()::text,
    bound_email     TEXT        NULL,        -- locked to first Google account on first use
    is_active       BOOLEAN     NOT NULL DEFAULT true,
    is_blocked      BOOLEAN     NOT NULL DEFAULT false,
    blocked_by      TEXT        NULL,        -- profile.id of blocking admin
    blocked_at      TIMESTAMPTZ NULL,
    block_reason    TEXT        NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ppt_publisher_id ON public.publisher_portal_tokens (publisher_id);
CREATE INDEX IF NOT EXISTS idx_ppt_token        ON public.publisher_portal_tokens (token) WHERE is_active = true;

-- ─────────────────────────────────────────────────────────────────────
-- 2. Auto-update timestamp
-- ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.ppt_set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS ppt_updated_at ON public.publisher_portal_tokens;
CREATE TRIGGER ppt_updated_at
    BEFORE UPDATE ON public.publisher_portal_tokens
    FOR EACH ROW EXECUTE FUNCTION public.ppt_set_updated_at();

-- ─────────────────────────────────────────────────────────────────────
-- 3. RLS
-- ─────────────────────────────────────────────────────────────────────
ALTER TABLE public.publisher_portal_tokens ENABLE ROW LEVEL SECURITY;

-- Drop and recreate policies to be idempotent
DROP POLICY IF EXISTS ppt_admin_all  ON public.publisher_portal_tokens;
DROP POLICY IF EXISTS ppt_anon_none  ON public.publisher_portal_tokens;

-- Admins can do everything
CREATE POLICY ppt_admin_all ON public.publisher_portal_tokens
    FOR ALL TO authenticated
    USING (
        (SELECT role FROM public.profiles WHERE id = auth.uid()) = 'admin'
    )
    WITH CHECK (
        (SELECT role FROM public.profiles WHERE id = auth.uid()) = 'admin'
    );

-- Non-admins have no direct access; all access goes through SECURITY DEFINER functions
CREATE POLICY ppt_anon_none ON public.publisher_portal_tokens
    FOR ALL TO authenticated
    USING (false);

-- ─────────────────────────────────────────────────────────────────────
-- 4. Trigger: auto-generate token when a publisher is inserted
-- ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.auto_create_publisher_portal_token()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
    INSERT INTO public.publisher_portal_tokens (publisher_id, token)
    SELECT NEW.id, gen_random_uuid()::text
    WHERE NOT EXISTS (
        SELECT 1 FROM public.publisher_portal_tokens
        WHERE publisher_id = NEW.id AND is_active = true
    );
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_publisher_portal_token ON public.publishers;
CREATE TRIGGER trg_auto_publisher_portal_token
    AFTER INSERT ON public.publishers
    FOR EACH ROW EXECUTE FUNCTION public.auto_create_publisher_portal_token();

-- ─────────────────────────────────────────────────────────────────────
-- 5. RPC: get_or_create_my_assignments_portal_token
--    Admin-only. Returns the active token for a publisher, creating one if needed.
-- ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_or_create_my_assignments_portal_token(
    p_publisher_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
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
        VALUES (p_publisher_id, v_token);
        v_bound_email := NULL;
        v_is_blocked  := false;
    END IF;

    RETURN jsonb_build_object(
        'token',       v_token,
        'bound_email', v_bound_email,
        'is_blocked',  COALESCE(v_is_blocked, false)
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_or_create_my_assignments_portal_token(text) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────
-- 6. RPC: regenerate_my_assignments_portal_token
--    Admin-only. Deactivates all existing tokens for the publisher and creates a fresh one.
-- ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.regenerate_my_assignments_portal_token(
    p_publisher_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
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

GRANT EXECUTE ON FUNCTION public.regenerate_my_assignments_portal_token(text) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────
-- 7. RPC: bulk_generate_my_assignments_portal_tokens
--    Admin-only. Creates tokens for all publishers that don't yet have one.
-- ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bulk_generate_my_assignments_portal_tokens()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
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

    -- Insert token for every publisher that has no active token
    INSERT INTO public.publisher_portal_tokens (publisher_id, token)
    SELECT p.id, gen_random_uuid()::text
    FROM public.publishers p
    WHERE NOT EXISTS (
        SELECT 1 FROM public.publisher_portal_tokens t
        WHERE t.publisher_id = p.id AND t.is_active = true
    );

    GET DIAGNOSTICS v_count = ROW_COUNT;

    RETURN jsonb_build_object('created', v_count);
END;
$$;

GRANT EXECUTE ON FUNCTION public.bulk_generate_my_assignments_portal_tokens() TO authenticated;

-- ─────────────────────────────────────────────────────────────────────
-- 8. RPC: authorize_my_assignments_portal
--    Called by authenticated users (Google OAuth, no WhatsApp 2FA required).
--    - Validates token
--    - Checks global block (app_settings key 'my_assignments_portal_global_block')
--    - Checks per-publisher block
--    - On first access: binds current Google email to the token
--    - On subsequent accesses: verifies email matches bound_email (unless admin)
-- ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.authorize_my_assignments_portal(
    p_publisher_id  TEXT,
    p_token         TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_caller_email  TEXT;
    v_caller_role   TEXT;
    v_is_admin      BOOLEAN;
    v_token_row     RECORD;
    v_global_block  BOOLEAN;
    v_pub_name      TEXT;
    v_setting       JSONB;
BEGIN
    -- Resolve caller identity
    SELECT email INTO v_caller_email FROM auth.users WHERE id = auth.uid();
    SELECT role  INTO v_caller_role  FROM public.profiles WHERE id = auth.uid();
    v_is_admin := COALESCE(v_caller_role = 'admin', false);

    -- Check global block (stored as JSONB in app_settings)
    SELECT value INTO v_setting
    FROM public.app_settings
    WHERE key = 'my_assignments_portal_global_block';

    IF v_setting IS NOT NULL THEN
        v_global_block := COALESCE((v_setting ->> 'blocked')::boolean, false);
    ELSE
        v_global_block := false;
    END IF;

    -- Admin bypasses global block for inspection, but we still report it
    IF v_global_block AND NOT v_is_admin THEN
        RETURN jsonb_build_object(
            'authorized', false,
            'reason',     'global_block'
        );
    END IF;

    -- Look up the token
    SELECT * INTO v_token_row
    FROM public.publisher_portal_tokens
    WHERE publisher_id = p_publisher_id
      AND token = p_token
      AND is_active = true
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'authorized', false,
            'reason',     'invalid_token'
        );
    END IF;

    -- Check per-publisher block
    IF v_token_row.is_blocked AND NOT v_is_admin THEN
        RETURN jsonb_build_object(
            'authorized', false,
            'reason',     'publisher_blocked'
        );
    END IF;

    -- Get publisher name
    SELECT (data ->> 'name') INTO v_pub_name
    FROM public.publishers
    WHERE id = p_publisher_id;

    -- First access: bind email
    IF v_token_row.bound_email IS NULL THEN
        UPDATE public.publisher_portal_tokens
        SET bound_email = v_caller_email
        WHERE id = v_token_row.id;

        RETURN jsonb_build_object(
            'authorized',      true,
            'first_access',    true,
            'publisher_id',    p_publisher_id,
            'publisher_name',  COALESCE(v_pub_name, ''),
            'bound_email',     v_caller_email,
            'is_admin',        v_is_admin,
            'global_blocked',  v_global_block
        );
    END IF;

    -- Subsequent accesses: check email matches (admin bypasses)
    IF NOT v_is_admin AND v_token_row.bound_email <> v_caller_email THEN
        RETURN jsonb_build_object(
            'authorized',   false,
            'reason',       'email_mismatch',
            'bound_email',  v_token_row.bound_email
        );
    END IF;

    RETURN jsonb_build_object(
        'authorized',      true,
        'first_access',    false,
        'publisher_id',    p_publisher_id,
        'publisher_name',  COALESCE(v_pub_name, ''),
        'bound_email',     v_token_row.bound_email,
        'is_admin',        v_is_admin,
        'is_blocked',      v_token_row.is_blocked,
        'global_blocked',  v_global_block
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.authorize_my_assignments_portal(text, text) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────
-- 9. RPC: admin_set_publisher_portal_block
--    Admin-only. Block or unblock a specific publisher's portal.
-- ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_set_publisher_portal_block(
    p_publisher_id  TEXT,
    p_blocked       BOOLEAN,
    p_reason        TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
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

GRANT EXECUTE ON FUNCTION public.admin_set_publisher_portal_block(text, boolean, text) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────
-- 10. RPC: admin_set_global_portal_block
--     Admin-only. Globally enable/disable the portal for all publishers.
-- ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_set_global_portal_block(
    p_blocked BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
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
        jsonb_build_object('blocked', p_blocked, 'set_by', auth.uid(), 'set_at', NOW()::text)
    )
    ON CONFLICT (key) DO UPDATE
    SET value = jsonb_build_object('blocked', p_blocked, 'set_by', auth.uid(), 'set_at', NOW()::text);

    RETURN jsonb_build_object('blocked', p_blocked);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_set_global_portal_block(boolean) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────
-- 11. RPC: admin_list_publisher_portal_tokens
--     Admin-only. Returns all publishers with their portal token status.
-- ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_list_publisher_portal_tokens()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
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

GRANT EXECUTE ON FUNCTION public.admin_list_publisher_portal_tokens() TO authenticated;

-- ─────────────────────────────────────────────────────────────────────
-- 12. Bulk-generate tokens for all existing publishers that have none
-- ─────────────────────────────────────────────────────────────────────
INSERT INTO public.publisher_portal_tokens (publisher_id, token)
SELECT p.id, gen_random_uuid()::text
FROM public.publishers p
WHERE NOT EXISTS (
    SELECT 1 FROM public.publisher_portal_tokens t
    WHERE t.publisher_id = p.id AND t.is_active = true
);

-- Separate, append-only authorization for RVM WhatsApp follow-ups.
create table public.rvm_reinvite_consent_events (
    id bigint generated always as identity primary key,
    publisher_id text not null,
    decision text not null check (decision in ('granted','declined','revoked')),
    purpose text not null default 'rvm_whatsapp_followup' check (purpose = 'rvm_whatsapp_followup'),
    channel text not null default 'my_assignments_portal' check (channel = 'my_assignments_portal'),
    actor_id uuid not null,
    recorded_at timestamptz not null default now()
);
create index rvm_reinvite_consent_latest on public.rvm_reinvite_consent_events(publisher_id,id desc);
alter table public.rvm_reinvite_consent_events enable row level security;
revoke all on public.rvm_reinvite_consent_events from public, anon, authenticated;
grant select on public.rvm_reinvite_consent_events to service_role;

create function public.rvm_reinvite_consent(p_publisher_id text, p_portal_token text, p_decision text default null)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
    v_actor uuid := auth.uid();
    v_previous text;
begin
    if v_actor is null or not exists (
        select 1 from public.publisher_portal_tokens t
        join auth.users u on u.id = v_actor
        where t.publisher_id = p_publisher_id and t.token = p_portal_token
          and t.is_active and not t.is_blocked and u.email_confirmed_at is not null
          and lower(t.bound_email) = lower(u.email)
    ) then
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
revoke all on function public.rvm_reinvite_consent(text,text,text) from public, anon;
grant execute on function public.rvm_reinvite_consent(text,text,text) to authenticated;

INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000001','alias@example.invalid',now());
INSERT INTO auth.identities VALUES ('00000000-0000-0000-0000-000000000001','google');
INSERT INTO public.profiles VALUES ('00000000-0000-0000-0000-000000000001','A','publisher','alias@example.invalid',true);
INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000002','other@example.invalid',now());
INSERT INTO auth.identities VALUES ('00000000-0000-0000-0000-000000000002','google');
INSERT INTO public.profiles VALUES ('00000000-0000-0000-0000-000000000002','B','publisher','other@example.invalid',true);
INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000003','pending@example.invalid',now());
INSERT INTO auth.identities VALUES ('00000000-0000-0000-0000-000000000003','google');
INSERT INTO public.profiles VALUES ('00000000-0000-0000-0000-000000000003','C','publisher','pending@example.invalid',false);
INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000004','legacy@example.invalid',now());
INSERT INTO auth.identities VALUES ('00000000-0000-0000-0000-000000000004','google');
INSERT INTO public.profiles VALUES ('00000000-0000-0000-0000-000000000004','D','publisher','legacy@example.invalid',true);
INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000005','conflict@example.invalid',now());
INSERT INTO auth.identities VALUES ('00000000-0000-0000-0000-000000000005','google');
INSERT INTO public.profiles VALUES ('00000000-0000-0000-0000-000000000005','E','publisher','conflict@example.invalid',true);
INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000006','admin@example.invalid',now());
INSERT INTO auth.identities VALUES ('00000000-0000-0000-0000-000000000006','google');
INSERT INTO public.profiles VALUES ('00000000-0000-0000-0000-000000000006',NULL,'admin','admin@example.invalid',true);
INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000007','nogoogle@example.invalid',now());
INSERT INTO auth.identities VALUES ('00000000-0000-0000-0000-000000000007','email');
INSERT INTO public.profiles VALUES ('00000000-0000-0000-0000-000000000007','F','publisher','nogoogle@example.invalid',true);
INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000008','unconfirmed@example.invalid',NULL);
INSERT INTO auth.identities VALUES ('00000000-0000-0000-0000-000000000008','google');
INSERT INTO public.profiles VALUES ('00000000-0000-0000-0000-000000000008','G','publisher','unconfirmed@example.invalid',true);
INSERT INTO public.publishers(id,data) VALUES ('A',jsonb_build_object('email','shared@example.invalid','name','Fixture A'));
INSERT INTO public.publishers(id,data) VALUES ('B',jsonb_build_object('email','shared@example.invalid','name','Fixture B'));
INSERT INTO public.publishers(id,data) VALUES ('C',jsonb_build_object('email','pending@example.invalid','name','Fixture C'));
INSERT INTO public.publishers(id,data) VALUES ('D',jsonb_build_object('email','legacy@example.invalid','name','Fixture D'));
INSERT INTO public.publishers(id,data) VALUES ('E',jsonb_build_object('email','conflict@example.invalid','name','Fixture E'));
INSERT INTO public.publishers(id,data) VALUES ('F',jsonb_build_object('email','nogoogle@example.invalid','name','Fixture F'));
INSERT INTO public.publishers(id,data) VALUES ('G',jsonb_build_object('email','unconfirmed@example.invalid','name','Fixture G'));
INSERT INTO public.publishers(id,data) VALUES ('H',jsonb_build_object('email','noaccount@example.invalid','name','Fixture H'));
UPDATE public.publisher_portal_tokens SET token='token-'||publisher_id;
UPDATE public.publisher_portal_tokens SET bound_email='legacy@example.invalid' WHERE publisher_id='D';
UPDATE public.publisher_portal_tokens SET bound_email='someone-else@example.invalid' WHERE publisher_id='E';
INSERT INTO public.publisher_portal_tokens(publisher_id,token) VALUES ('ORPHAN','token-orphan');
GRANT ALL ON public.publisher_portal_tokens TO anon,authenticated;
\ir ../supabase/migrations/20261231180000_portal_stable_identity.sql
SELECT assert_bench(NOT has_table_privilege('authenticated','public.publisher_portal_tokens','UPDATE'),'no direct token mutation');
SELECT assert_bench(NOT has_table_privilege('anon','public.publisher_portal_tokens','INSERT'),'no anon token insertion');
SELECT assert_bench((SELECT bound_profile_id IS NOT NULL FROM publisher_portal_tokens WHERE publisher_id='D'),'legacy unique backfilled');
SELECT assert_bench((SELECT bound_profile_id IS NULL FROM publisher_portal_tokens WHERE publisher_id='E'),'legacy conflict not transferred');
CREATE OR REPLACE FUNCTION public.rvm_get_or_create_availability_token(p_publisher_id text,p_assignment_portal_token text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
DECLARE a jsonb; selected jsonb; v_token text; target public.publishers%ROWTYPE;
BEGIN
 SELECT * INTO target FROM publishers WHERE id=p_publisher_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'publisher not found' USING ERRCODE='42501'; END IF;
 IF NOT public.rvm_is_trusted_db_caller() AND NOT public.is_admin() AND NOT (
   public.rvm_actor_verified() AND EXISTS(SELECT 1 FROM profiles p WHERE p.id=auth.uid() AND p.publisher_id=p_publisher_id)
 ) AND NOT (
   public.rvm_privacy_human_editor() AND EXISTS(SELECT 1 FROM profiles p JOIN publishers u ON u.id=p.publisher_id
      WHERE p.id=auth.uid() AND u.congregation_id=target.congregation_id)
 ) THEN
   IF p_assignment_portal_token IS NULL OR NOT COALESCE((public.authorize_my_assignments_portal(p_publisher_id,p_assignment_portal_token)->>'authorized')::boolean,false)
   THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('rvm.availability_tokens',0));
 SELECT value INTO a FROM app_settings WHERE key='availability_tokens';
 IF a IS NULL THEN SELECT value INTO a FROM settings WHERE key='availability_tokens'; END IF;
 a:=COALESCE(a,'[]'::jsonb);
 IF jsonb_typeof(a)<>'array' THEN RAISE EXCEPTION 'invalid map'; END IF;
 SELECT x INTO selected FROM jsonb_array_elements(a) x WHERE x->>'publisherId'=p_publisher_id AND x->>'active'='true' ORDER BY x->>'createdAt',x->>'token' LIMIT 1;
 v_token:=selected->>'token';
 IF v_token IS NOT NULL THEN RETURN v_token; END IF;
 v_token:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 a:=a||jsonb_build_array(jsonb_build_object('token',v_token,'publisherId',p_publisher_id,'publisherName',COALESCE(target.data->>'name',''),'createdAt',now(),'createdBy','server','active',true));
 INSERT INTO app_settings(key,value) VALUES('availability_tokens',a) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now();
 INSERT INTO settings(key,value) VALUES('availability_tokens',a) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now();
 RETURN v_token;
END $$;
CREATE TABLE public.workbook_parts(id text, week_id text, week_display text, date text, section text, tipo_parte text,
 part_title text, descricao text, seq int, funcao text, duracao int, hora_inicio text, hora_fim text,
 resolved_publisher_id text, resolved_publisher_name text, status text, year int, modalidade text,
 detalhes_parte jsonb, original_duration int, completed_at timestamptz, created_at timestamptz, updated_at timestamptz);
INSERT INTO workbook_parts(id,resolved_publisher_id) VALUES('part-a','A'),('part-b','B');
CREATE OR REPLACE FUNCTION public.get_my_workbook_parts()
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT to_jsonb(t) FROM (
    SELECT
      wp.id, wp.week_id, wp.week_display, wp.date, wp.section, wp.tipo_parte,
      wp.part_title, wp.descricao, wp.seq, wp.funcao, wp.duracao,
      wp.hora_inicio, wp.hora_fim, wp.resolved_publisher_id,
      wp.resolved_publisher_name, wp.status, wp.year, wp.modalidade,
      wp.detalhes_parte, wp.original_duration, wp.completed_at,
      wp.created_at, wp.updated_at
    FROM public.workbook_parts wp
    WHERE wp.resolved_publisher_id = (
      SELECT publisher_id FROM public.profiles WHERE id = auth.uid() AND public.rvm_actor_verified() LIMIT 1
    )
    ORDER BY wp.year DESC, wp.week_id DESC, wp.seq
  ) t
$function$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
SET ROLE authenticated;
SELECT assert_bench((SELECT count(*)=1 AND min(x->>'id')='part-b' FROM get_my_workbook_parts() x),'workbook RPC scoped to authenticated publisher');
RESET ROLE;

SELECT assert_bench(((authorize_my_assignments_portal('A','token-A')->>'reason')='identity_mismatch'),'stolen token rejected');
SET ROLE authenticated;
DO $$BEGIN
 PERFORM rvm_get_or_create_availability_token('A','token-A');
 RAISE EXCEPTION 'stolen availability unexpectedly succeeded';
EXCEPTION WHEN insufficient_privilege THEN NULL; END$$;
DO $$BEGIN
 PERFORM rvm_reinvite_consent('A','token-A','granted');
 RAISE EXCEPTION 'stolen consent unexpectedly succeeded';
EXCEPTION WHEN insufficient_privilege THEN NULL; END$$;
RESET ROLE;
SELECT assert_bench((SELECT bound_profile_id IS NULL FROM publisher_portal_tokens WHERE publisher_id='A'),'stolen downstream cannot bind token');
SELECT assert_bench(((authorize_my_assignments_portal('B','token-B')->>'authorized')::boolean),'shared contact legitimate own UID allowed');
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
SELECT assert_bench(((authorize_my_assignments_portal('A','token-A')->>'authorized')::boolean),'contact mismatch allowed by UID');
SELECT assert_bench(((SELECT bound_profile_id='00000000-0000-0000-0000-000000000001'::uuid FROM publisher_portal_tokens WHERE publisher_id='A')),'bound UID persisted');
SELECT assert_bench((rvm_reinvite_consent('A','token-A','granted')='granted'),'consent works for verified UID');
SELECT assert_bench((length(rvm_get_or_create_availability_token('A','token-A'))>0),'availability own verified UID');
UPDATE auth.users SET email='changed@example.invalid' WHERE id='00000000-0000-0000-0000-000000000001';
UPDATE profiles SET email='changed@example.invalid' WHERE id='00000000-0000-0000-0000-000000000001';
SELECT assert_bench(((authorize_my_assignments_portal('A','token-A')->>'authorized')::boolean),'same UID confirmed email change');
SELECT assert_bench((rvm_reinvite_consent('A','token-A','revoked')='revoked'),'consent after email change');
SELECT assert_bench(((SELECT data->>'email'='shared@example.invalid' FROM publishers WHERE id='A')),'contact preserved');
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
SET ROLE authenticated;
SELECT assert_bench((SELECT count(*)=0 FROM get_my_workbook_parts()),'unverified workbook RPC returns no rows');
SELECT assert_bench(((authorize_my_assignments_portal('C','token-C')->>'reason')='verification_required'),'unverified blocked');
RESET ROLE;
SELECT assert_bench(((SELECT bound_profile_id IS NULL FROM publisher_portal_tokens WHERE publisher_id='C')),'unverified cannot bind');
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
SELECT assert_bench(((authorize_my_assignments_portal('D','token-D')->>'authorized')::boolean),'legacy verified allowed');
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',true);
SELECT assert_bench(((authorize_my_assignments_portal('E','token-E')->>'reason')='identity_mismatch'),'legacy conflict denied');
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000007',true);
SELECT assert_bench(((authorize_my_assignments_portal('F','token-F')->>'reason')='authentication_required'),'no Google identity denied');
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000008',true);
SELECT assert_bench(((authorize_my_assignments_portal('G','token-G')->>'reason')='authentication_required'),'unconfirmed email denied');
SELECT set_config('request.jwt.claim.sub','',true);
SELECT assert_bench(((authorize_my_assignments_portal('A','token-A')->>'reason')='authentication_required'),'anonymous denied');
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000006',true);
SELECT assert_bench(((authorize_my_assignments_portal('H','token-H')->>'authorized')::boolean),'admin preview existing token');
SELECT assert_bench(((SELECT bound_profile_id IS NULL AND bound_email IS NULL FROM publisher_portal_tokens WHERE publisher_id='H')),'preview does not bind');
SELECT assert_bench(((authorize_my_assignments_portal('ORPHAN','token-orphan')->>'reason')='invalid_token'),'orphan denied');
SELECT assert_bench((admin_set_publisher_portal_block('A',true,null)->>'blocked'='true'),'admin block');
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
SELECT assert_bench(((authorize_my_assignments_portal('A','token-A')->>'reason')='publisher_blocked'),'block enforced');
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000006',true);
SELECT assert_bench((admin_set_publisher_portal_block('A',false,null)->>'blocked'='false'),'admin unblock');
SELECT assert_bench((admin_set_global_portal_block(true)->>'blocked'='true'),'global block');
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
SELECT assert_bench(((authorize_my_assignments_portal('A','token-A')->>'reason')='global_block'),'global block enforced');
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000006',true);
SELECT assert_bench((admin_set_global_portal_block(false)->>'blocked'='false'),'global unblock');
UPDATE profiles SET publisher_id=NULL WHERE id='00000000-0000-0000-0000-000000000001';
UPDATE profiles SET publisher_id='A' WHERE id='00000000-0000-0000-0000-000000000001';
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
SELECT assert_bench(((authorize_my_assignments_portal('A','token-A')->>'reason')='invalid_token'),'unlink and relink original UID invalidates URL');
UPDATE profiles SET publisher_id=NULL WHERE id='00000000-0000-0000-0000-000000000001';
UPDATE profiles SET publisher_id='A' WHERE id='00000000-0000-0000-0000-000000000002';
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
SELECT assert_bench(((authorize_my_assignments_portal('A','token-A')->>'reason')='invalid_token'),'replacement UID cannot reuse token');
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000006',true);
SELECT assert_bench((regenerate_my_assignments_portal_token('A')->>'token' IS NOT NULL),'admin explicit regeneration');
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
SELECT assert_bench(((authorize_my_assignments_portal('A','token-A')->>'reason')='invalid_token'),'prior link inactive');
SELECT assert_bench(((authorize_my_assignments_portal('A',(SELECT token FROM publisher_portal_tokens WHERE publisher_id='A' AND is_active))->>'authorized')::boolean),'new account may use newly issued token');
SELECT assert_bench((NOT has_function_privilege('anon','public.get_or_create_my_assignments_portal_token(text)','EXECUTE')),'anon create RPC revoked');
SELECT assert_bench((get_or_create_my_assignments_portal_token('H')->>'error'='unauthorized'),'nonadmin creation refused');
SELECT assert_bench((regenerate_my_assignments_portal_token('H')->>'error'='unauthorized'),'nonadmin reissue refused');
SELECT assert_bench((SELECT count(*)=1 FROM publisher_portal_tokens WHERE publisher_id='A' AND is_active),'one active token');
DO $$BEGIN
 UPDATE publisher_portal_tokens SET bound_profile_id=NULL WHERE publisher_id='A' AND is_active;
 RAISE EXCEPTION 'binding reset unexpectedly succeeded';
EXCEPTION WHEN insufficient_privilege THEN NULL; END$$;
SELECT assert_bench((SELECT bound_profile_id IS NOT NULL FROM publisher_portal_tokens WHERE publisher_id='A' AND is_active),'bound profile immutable');
DELETE FROM profiles WHERE id='00000000-0000-0000-0000-000000000002';
SELECT assert_bench((SELECT count(*)=0 FROM publisher_portal_tokens WHERE publisher_id='A' AND is_active),'deleted profile token retired');
SELECT assert_bench((SELECT count(*)>=1 FROM publisher_portal_tokens WHERE publisher_id='A' AND bound_profile_id IS NOT NULL),'tombstone retained after deletion');
\ir rollback-portal-stable-identity.sql
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
SELECT assert_bench((authorize_my_assignments_portal('D','token-D')->>'authorized')::boolean,'rollback permits safe legacy identity');
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
SELECT assert_bench(NOT (authorize_my_assignments_portal('A','token-A')->>'authorized')::boolean,'rollback does not reopen claimed link');
ROLLBACK;
