-- LOCAL SYNTHETIC TEST DATABASE ONLY, fresh empty PostgreSQL cluster.
\set ON_ERROR_STOP on
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA extensions;
CREATE EXTENSION pgcrypto SCHEMA extensions;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
GRANT USAGE ON SCHEMA auth TO authenticated,service_role;
CREATE TABLE public.publishers(id text PRIMARY KEY);
CREATE TABLE public.profiles(id uuid PRIMARY KEY,publisher_id text);
CREATE TABLE public.family_delegations(id uuid PRIMARY KEY,delegator_publisher_id text,delegate_publisher_id text,is_active boolean,can_confirm_assignments boolean,can_register_absence boolean,updated_at timestamptz);
CREATE TABLE public.app_settings(key text PRIMARY KEY,value jsonb);
CREATE TABLE public.workbook_parts(id uuid PRIMARY KEY,resolved_publisher_id text,status text,tipo_parte text,week_id text);
CREATE TABLE public.slot_templates(id uuid PRIMARY KEY,label text);
CREATE TABLE public.schedule_slots(id uuid PRIMARY KEY,assignee_publisher_id text,status text,template_id uuid);
CREATE TABLE public.weekend_programs(id uuid PRIMARY KEY,status text);
CREATE TABLE public.pw_shift_assignments(id uuid PRIMARY KEY,publisher_id text,status text);
INSERT INTO auth.users VALUES('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002'),('00000000-0000-4000-8000-000000000003');
INSERT INTO public.publishers VALUES('self'),('child'),('other');
INSERT INTO public.profiles VALUES('00000000-0000-4000-8000-000000000001','self'),('00000000-0000-4000-8000-000000000002','child'),('00000000-0000-4000-8000-000000000003','other');
INSERT INTO public.family_delegations VALUES('00000000-0000-4000-8000-000000000010','child','self',true,true,false,now());
INSERT INTO public.app_settings VALUES('week_published','{"published":"2026-12-26T09:00:00Z"}');
INSERT INTO public.workbook_parts VALUES
('00000000-0000-4000-8000-000000000011','self','DESIGNADA','Leitura da Bíblia','published'),
('00000000-0000-4000-8000-000000000012','self','DESIGNADA','Segredo não publicado','draft'),
('00000000-0000-4000-8000-000000000013','self','PROPOSTA','Segredo proposta','published'),
('00000000-0000-4000-8000-000000000014','child','DESIGNADA','Discurso','published');
CREATE FUNCTION public.calendar_get_my_feed(p_publisher_id text,p_start_date date,p_end_date date) RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('items',(SELECT jsonb_agg(x) FROM (
  SELECT jsonb_build_object('uid','midweek-'||id::text,'category','midweek','event_date',p_start_date+8,'end_date',p_start_date+8,'title','PRIVATE NAME','subtitle','PRIVATE NOTE','location','PRIVATE ADDRESS') x
    FROM public.workbook_parts WHERE resolved_publisher_id=p_publisher_id
  UNION ALL SELECT jsonb_build_object('uid','absence-1','category','absence','event_date',p_start_date-2,'end_date',p_start_date+8,'title','REASON PRIVATE','subtitle','PRIVATE NOTE')
 ) q))
$$;
\ir ../supabase/migrations/20261226104500_calendar_live_subscriptions.sql
DO $$
DECLARE own_token text; child_token text; new_token text; feed jsonb;
BEGIN
 IF has_table_privilege('authenticated','public.calendar_subscription_tokens','SELECT') OR has_function_privilege('anon','public.calendar_get_feed_by_token(text)','EXECUTE') OR has_function_privilege('authenticated','public.calendar_get_feed_by_token(text)','EXECUTE') THEN RAISE EXCEPTION 'grant leak'; END IF;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
 own_token := public.calendar_get_or_create_subscription_token('self')->>'token';
 IF own_token !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'bad token'; END IF;
 IF public.calendar_get_or_create_subscription_token('self')->>'token'<>own_token THEN RAISE EXCEPTION 'not idempotent'; END IF;
 BEGIN PERFORM public.calendar_get_or_create_subscription_token('other'); RAISE EXCEPTION 'unauthorized accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 feed := public.calendar_get_feed_by_token(own_token);
 IF jsonb_array_length(feed->'items')<>2 OR feed::text LIKE '%PRIVATE%' OR feed::text LIKE '%Segredo%' THEN RAISE EXCEPTION 'privacy/publication fail'; END IF;
 UPDATE public.workbook_parts SET status='CANCELADA' WHERE id='00000000-0000-4000-8000-000000000011';
 IF jsonb_array_length(public.calendar_get_feed_by_token(own_token)->'items')<>1 THEN RAISE EXCEPTION 'cancellation not reflected'; END IF;
 child_token:=public.calendar_get_or_create_subscription_token('child')->>'token';
 IF jsonb_array_length(public.calendar_get_feed_by_token(child_token)->'items')<>1 THEN RAISE EXCEPTION 'delegate absence leak'; END IF;
 UPDATE public.family_delegations SET is_active=false;
 IF public.calendar_get_feed_by_token(child_token) IS NOT NULL THEN RAISE EXCEPTION 'revoked delegation accepted'; END IF;
 UPDATE public.family_delegations SET is_active=true;
 IF public.calendar_get_feed_by_token(child_token) IS NOT NULL THEN RAISE EXCEPTION 'old link revived'; END IF;
 new_token:=public.calendar_rotate_subscription_token('self',false)->>'token';
 IF own_token=new_token OR public.calendar_get_feed_by_token(own_token) IS NOT NULL THEN RAISE EXCEPTION 'rotation fail'; END IF;
 UPDATE public.profiles SET publisher_id='other' WHERE id='00000000-0000-4000-8000-000000000001';
 UPDATE public.profiles SET publisher_id='self' WHERE id='00000000-0000-4000-8000-000000000001';
 IF public.calendar_get_feed_by_token(new_token) IS NOT NULL THEN RAISE EXCEPTION 'profile link revived'; END IF;
 new_token:=public.calendar_get_or_create_subscription_token('self')->>'token';
 PERFORM public.calendar_rotate_subscription_token('self',true);
 IF public.calendar_get_feed_by_token(new_token) IS NOT NULL THEN RAISE EXCEPTION 'revocation fail'; END IF;
END $$;
\echo CALENDAR LIVE SQL TEST PASSED
