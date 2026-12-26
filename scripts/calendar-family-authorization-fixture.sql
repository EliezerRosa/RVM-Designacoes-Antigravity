-- SYNTHETIC LOCAL DB ONLY; no real data. Run on freshly created DB.
\set ON_ERROR_STOP on
DO $roles$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticator') THEN CREATE ROLE authenticator; END IF;
END $roles$;
GRANT anon,authenticated,service_role TO authenticator;
CREATE SCHEMA auth;
CREATE SCHEMA extensions;
CREATE EXTENSION pgcrypto SCHEMA extensions;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
GRANT USAGE ON SCHEMA auth TO authenticated,service_role,anon;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE TABLE public.publishers(id text PRIMARY KEY);
CREATE TABLE public.profiles(id uuid PRIMARY KEY,publisher_id text,role text);
CREATE TABLE public.capability_catalog(key text PRIMARY KEY,is_active boolean,is_technical_governance boolean);
CREATE TABLE public.publisher_capabilities(publisher_id text,capability_key text,source text);
CREATE TABLE public.family_delegations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),congregation_id uuid,delegator_publisher_id text,delegate_publisher_id text,is_active boolean,can_confirm_assignments boolean,can_submit_report boolean,can_register_absence boolean,created_by text,updated_at timestamptz DEFAULT now(),UNIQUE(delegator_publisher_id,delegate_publisher_id));
CREATE TABLE public.app_settings(key text PRIMARY KEY,value jsonb);
CREATE TABLE public.workbook_parts(id uuid PRIMARY KEY,resolved_publisher_id text,status text,tipo_parte text,week_id text,part_title text,section text,hora_inicio text,hora_fim text,date text);
CREATE TABLE public.slot_templates(id uuid PRIMARY KEY,label text);
CREATE TABLE public.schedule_types(code text PRIMARY KEY,label text);
CREATE TABLE public.schedule_slots(id uuid PRIMARY KEY,assignee_publisher_id text,status text,template_id uuid,schedule_type_code text,slot_date date);
CREATE TABLE public.weekend_programs(id uuid PRIMARY KEY,status text,meeting_date date,chairman_publisher_id text,watchtower_conductor_publisher_id text,watchtower_reader_publisher_id text,hospitality_host_publisher_id text,speaker_id uuid,outline_id uuid,talk_title_override text);
CREATE TABLE public.speakers(id uuid PRIMARY KEY,publisher_id text);
CREATE TABLE public.public_talk_outlines(id uuid PRIMARY KEY,title text);
CREATE TABLE public.pw_shift_assignments(id uuid PRIMARY KEY,publisher_id text,status text,shift_id uuid);
CREATE TABLE public.pw_shifts(id uuid PRIMARY KEY,shift_date date,start_time text,end_time text,location_id uuid);
CREATE TABLE public.pw_locations(id uuid PRIMARY KEY,name text,address text);
CREATE TABLE public.publisher_absences(id uuid PRIMARY KEY,publisher_id text,start_date date,end_date date,reason text,is_active boolean);
CREATE FUNCTION public.resolve_effective_midweek_date(text) RETURNS date LANGUAGE sql AS $$ SELECT NULL::date $$;
CREATE FUNCTION public.territory_actor_can_request(text) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
INSERT INTO auth.users VALUES
('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002'),('00000000-0000-4000-8000-000000000003'),('00000000-0000-4000-8000-000000000004'),('00000000-0000-4000-8000-000000000005'),('00000000-0000-4000-8000-000000000006');
INSERT INTO public.publishers VALUES('self'),('child'),('other'),('viewer'),('manager');
INSERT INTO public.profiles VALUES
('00000000-0000-4000-8000-000000000001','self','publicador'),
('00000000-0000-4000-8000-000000000002','child','publicador'),
('00000000-0000-4000-8000-000000000003','other','publicador'),
('00000000-0000-4000-8000-000000000004','viewer','publicador'),
('00000000-0000-4000-8000-000000000005','manager','publicador'),
('00000000-0000-4000-8000-000000000006',NULL,'admin');
INSERT INTO public.capability_catalog VALUES('schedules.view',true,false),('congregation.admin',true,false);
INSERT INTO public.publisher_capabilities VALUES('viewer','schedules.view','manual'),('manager','congregation.admin','manual');
INSERT INTO public.family_delegations(delegator_publisher_id,delegate_publisher_id,is_active,can_confirm_assignments,can_submit_report,can_register_absence) VALUES('child','self',true,true,false,false);
INSERT INTO public.app_settings VALUES('week_published','{"pub":"2026-12-26T09:00:00Z"}');
INSERT INTO public.workbook_parts VALUES
('00000000-0000-4000-8000-000000000011','self','DESIGNADA','Leitura','pub','Leitura','Tesouros','19:00','19:05',CURRENT_DATE::text),
('00000000-0000-4000-8000-000000000012','self','PROPOSTA','Proposta','draft','Proposta','Tesouros','19:00','19:05',CURRENT_DATE::text),
('00000000-0000-4000-8000-000000000013','child','DESIGNADA','Discurso','pub','Discurso','Tesouros','19:00','19:05',CURRENT_DATE::text),
('00000000-0000-4000-8000-000000000014','other','DESIGNADA','Joias','pub','Joias','Tesouros','19:00','19:05',CURRENT_DATE::text);
INSERT INTO public.publisher_absences VALUES('00000000-0000-4000-8000-000000000015','child',CURRENT_DATE,CURRENT_DATE+1,'Motivo fictício',true);
CREATE OR REPLACE FUNCTION public.has_effective_capability(p_capability text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_uid uuid := auth.uid();
    v_profile record;
    v_has boolean := false;
BEGIN
    IF v_uid IS NULL OR p_capability IS NULL OR length(trim(p_capability)) = 0 THEN
        RETURN false;
    END IF;

    SELECT id, publisher_id, role
    INTO v_profile
    FROM public.profiles
    WHERE id = v_uid
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    IF v_profile.role = 'admin' THEN
        RETURN EXISTS (
            SELECT 1
            FROM public.capability_catalog cc
            WHERE cc.key = p_capability
              AND cc.is_active = true
        );
    END IF;

    IF v_profile.publisher_id IS NULL THEN
        RETURN false;
    END IF;

    IF p_capability = 'territories.request' AND public.territory_actor_can_request(v_profile.publisher_id) THEN
        RETURN true;
    END IF;

    SELECT EXISTS (
        SELECT 1
        FROM public.publisher_capabilities pc
        JOIN public.capability_catalog cc
          ON cc.key = pc.capability_key
         AND cc.is_active = true
        WHERE pc.publisher_id = v_profile.publisher_id
          AND (
              pc.capability_key = p_capability
              OR (p_capability = 'governance.ui.classic_rvm' AND pc.capability_key = 'governance.console')
          )
          AND (cc.is_technical_governance = false OR pc.source = 'manual_technical_admin')
    )
    INTO v_has;

    RETURN COALESCE(v_has, false);
END;
$function$;
CREATE OR REPLACE FUNCTION public.is_active_family_delegate(p_delegator_id text, p_permission text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_actor_pub text;
BEGIN
    SELECT publisher_id INTO v_actor_pub
    FROM public.profiles
    WHERE id = auth.uid()
    LIMIT 1;

    IF v_actor_pub IS NULL OR p_delegator_id IS NULL THEN
        RETURN false;
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM public.family_delegations fd
        WHERE fd.delegator_publisher_id = p_delegator_id
          AND fd.delegate_publisher_id = v_actor_pub
          AND fd.is_active = true
          AND (
              (p_permission = 'confirm' AND fd.can_confirm_assignments)
              OR (p_permission = 'report' AND fd.can_submit_report)
              OR (p_permission = 'absence' AND fd.can_register_absence)
              OR (p_permission = 'any' AND (fd.can_confirm_assignments OR fd.can_submit_report OR fd.can_register_absence))
          )
    );
END;
$function$;
CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  );
$function$;
\ir ../supabase/migrations/20261226111500_calendar_family_authorization.sql
-- Direct checks and proper PostgREST role simulation. Session role, not the JWT role claim.
DO $$ BEGIN
 IF has_function_privilege('anon','public.calendar_get_my_feed(text,date,date)','EXECUTE')
 OR has_function_privilege('anon','public.secretariat_set_family_delegation(text,text,boolean,boolean,boolean,boolean)','EXECUTE') THEN RAISE EXCEPTION 'anonymous privilege exposed'; END IF;
 IF NOT has_function_privilege('authenticated','public.calendar_get_my_feed(text,date,date)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.calendar_get_my_feed(text,date,date)','EXECUTE') THEN RAISE EXCEPTION 'legitimate privilege absent'; END IF;
END $$;
SET SESSION AUTHORIZATION authenticator;
SET ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM public.calendar_get_my_feed('self'); RAISE EXCEPTION 'anon calendar accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.secretariat_set_family_delegation('other','self'); RAISE EXCEPTION 'anon delegation accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','',false);
DO $$ BEGIN
 BEGIN PERFORM public.calendar_get_my_feed('self'); RAISE EXCEPTION 'no identity calendar accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.secretariat_set_family_delegation('other','self'); RAISE EXCEPTION 'no identity delegation accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
SELECT set_config('request.jwt.claim.role','service_role',false);
DO $$ DECLARE f jsonb; BEGIN
 f:=public.calendar_get_my_feed('self');
 IF f->>'publisher_id'<>'self' OR jsonb_array_length(f->'items')<>2 THEN RAISE EXCEPTION 'self feed regression'; END IF;
 f:=public.calendar_get_my_feed('child');
 IF f->>'publisher_id'<>'child' OR jsonb_array_length(f->'items')<>2 THEN RAISE EXCEPTION 'delegated feed regression'; END IF;
 BEGIN PERFORM public.calendar_get_my_feed('other'); RAISE EXCEPTION 'cross-scope calendar accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.secretariat_set_family_delegation('other','self'); RAISE EXCEPTION 'cross-scope delegation accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.secretariat_set_family_delegation('child','self'); RAISE EXCEPTION 'delegate modified delegator permission'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF public.secretariat_set_family_delegation('self','other',true,false,false,true)->>'is_active'<>'true' THEN RAISE EXCEPTION 'self delegation regression'; END IF;
 IF public.secretariat_set_family_delegation('self','other',false,false,false,false)->>'is_active'<>'false' THEN RAISE EXCEPTION 'self revoke regression'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',false);
DO $$ BEGIN
 IF public.calendar_get_my_feed('other')->>'publisher_id'<>'other' THEN RAISE EXCEPTION 'viewer denied'; END IF;
 BEGIN PERFORM public.secretariat_set_family_delegation('other','self'); RAISE EXCEPTION 'viewer authorized to mutate'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000005',false);
DO $$ BEGIN
 BEGIN PERFORM public.calendar_get_my_feed('other'); RAISE EXCEPTION 'manager without view capability accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF public.secretariat_set_family_delegation('other','manager',true,false,false,true)->>'is_active'<>'true' THEN RAISE EXCEPTION 'manager denied'; END IF;
 IF public.calendar_get_my_feed('other')->>'publisher_id'<>'other' THEN RAISE EXCEPTION 'newly authorized delegate denied'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000006',false);
DO $$ BEGIN
 IF public.calendar_get_my_feed('other')->>'publisher_id'<>'other' THEN RAISE EXCEPTION 'technical admin read denied'; END IF;
 IF public.secretariat_set_family_delegation('other','viewer',true,false,false,true)->>'is_active'<>'true' THEN RAISE EXCEPTION 'technical admin write denied'; END IF;
END $$;
SET ROLE service_role;
SELECT set_config('request.jwt.claim.sub','',false);
DO $$ BEGIN
 IF public.calendar_get_my_feed('self')->>'publisher_id'<>'self' THEN RAISE EXCEPTION 'service role read denied'; END IF;
 IF public.secretariat_set_family_delegation('other','viewer',true,false,false,false)->>'is_active'<>'false' THEN RAISE EXCEPTION 'service role mutation denied'; END IF;
END $$;
RESET ROLE;
RESET SESSION AUTHORIZATION;
\echo LEGACY AUTHORIZATION TESTS PASS
\if :{?agenda_migration}
\i :agenda_migration
SET SESSION AUTHORIZATION authenticator;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
DO $$ BEGIN
 PERFORM set_config('test.calendar.token',public.calendar_get_or_create_subscription_token('self')->>'token',false);
 PERFORM set_config('test.calendar.child_token',public.calendar_get_or_create_subscription_token('child')->>'token',false);
END $$;
SET ROLE service_role;
SELECT set_config('request.jwt.claim.sub','',false);
DO $$ DECLARE f jsonb; BEGIN
 f:=public.calendar_get_feed_by_token(current_setting('test.calendar.token'));
 IF jsonb_array_length(f->'items')<>1 OR f::text LIKE '%Proposta%' THEN RAISE EXCEPTION 'service feed filter/auth broken'; END IF;
 f:=public.calendar_get_feed_by_token(current_setting('test.calendar.child_token'));
 IF jsonb_array_length(f->'items')<>1 OR f::text LIKE '%Motivo%' THEN RAISE EXCEPTION 'delegated feed privacy broken'; END IF;
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
DO $$ BEGIN
 PERFORM public.secretariat_set_family_delegation('child','self',false,false,false,false);
END $$;
SET ROLE service_role;
DO $$ BEGIN
 IF public.calendar_get_feed_by_token(current_setting('test.calendar.child_token')) IS NOT NULL THEN RAISE EXCEPTION 'revocation broken'; END IF;
END $$;
RESET ROLE;
RESET SESSION AUTHORIZATION;
\echo COMBINED LIVE CALENDAR AUTHORIZATION TESTS PASS
\endif
