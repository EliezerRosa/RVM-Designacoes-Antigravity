\set ON_ERROR_STOP on

-- Isolated empty PostgreSQL only. Never point this harness at a linked project.
do $$ begin
    if current_database() <> 'rvm_reinvite_test' or to_regclass('public.publishers') is not null then
        raise exception 'This smoke test requires a disposable empty rvm_reinvite_test database';
    end if;
end $$;
begin;
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql as
$$select nullif(current_setting('rvm_test.uid',true),'')::uuid$$;
create table public.publishers(id text primary key,data jsonb not null);
create table public.publisher_portal_tokens(
    publisher_id text, token text, bound_email text, is_active boolean, is_blocked boolean
);
\ir ../supabase/migrations/20261219190000_rvm_reinvite_consent.sql
\ir ../supabase/migrations/20261219190100_rvm_reinvite_pilot.sql

insert into auth.users values
('00000000-0000-0000-0000-000000000011','a@example.invalid',now()),
('00000000-0000-0000-0000-000000000012','b@example.invalid',now());
insert into public.publishers values
('a','{"isServing":true,"requestedNoParticipation":true,"phone":"00000000000"}'),
('b','{"isServing":true,"isHelperOnly":true,"phone":"00000000001"}');
insert into public.publisher_portal_tokens values
('a','token-a','a@example.invalid',true,false),
('b','token-b','b@example.invalid',true,false);
set local role authenticated;
select set_config('rvm_test.uid','00000000-0000-0000-0000-000000000011',true);
do $$
begin
    if public.rvm_reinvite_consent('a','token-a') <> 'not_recorded' then raise exception 'unexpected default'; end if;
    if public.rvm_reinvite_consent('a','token-a','granted') <> 'granted' then raise exception 'grant'; end if;
    begin
        perform public.rvm_reinvite_consent('b','token-b','granted');
        raise exception 'cross-account access unexpectedly allowed';
    exception when insufficient_privilege then null;
    end;
    if has_table_privilege(current_user,'public.rvm_reinvite_consent_events','INSERT') then
        raise exception 'direct grant is writable';
    end if;
end $$;
reset role;
set local role service_role;
do $$
declare row_value record; actual_cycle date;
begin
    select * into row_value from public.rvm_reinvite_candidates(array['a','b']);
    if row_value.publisher_id is distinct from 'a' then raise exception 'no-grant candidate escaped'; end if;
    actual_cycle := public.rvm_reserve_reinvite('a',row_value.consent_event_id);
    if actual_cycle is null then raise exception 'no reservation'; end if;
    if public.rvm_reserve_reinvite('a',row_value.consent_event_id) is not null then raise exception 'duplicate reservation'; end if;
end $$;
reset role;
set local role authenticated;
do $$ begin
    if public.rvm_reinvite_consent('a','token-a','revoked') <> 'revoked' then raise exception 'revocation'; end if;
end $$;
select set_config('rvm_test.uid','00000000-0000-0000-0000-000000000012',true);
do $$ begin
    if public.rvm_reinvite_consent('b','token-b','granted') <> 'granted' then raise exception 'second grant'; end if;
end $$;
reset role;
set local role service_role;
do $$
declare b_record record; actual_cycle date := date_trunc('month',now() at time zone 'America/Sao_Paulo')::date;
begin
    if public.rvm_begin_reinvite('a',actual_cycle) is not null then raise exception 'revoked contact escaped'; end if;
    select * into b_record from public.rvm_reinvite_candidates(array['b']);
    if public.rvm_reserve_reinvite('b',b_record.consent_event_id) is null then raise exception 'second reservation'; end if;
    if public.rvm_begin_reinvite('b',actual_cycle) is distinct from '00000000001' then raise exception 'revalidation'; end if;
    if public.rvm_begin_reinvite('b',actual_cycle) is not null then raise exception 'duplicate send attempt'; end if;
end $$;
reset role;
insert into public.publishers values ('c','{"isServing":true,"isHelperOnly":true,"phone":"00000000002"}');
insert into public.rvm_reinvite_consent_events(publisher_id,decision,actor_id)
values ('c','granted','00000000-0000-0000-0000-000000000012');
select public.rvm_reserve_reinvite('c',(select id from public.rvm_reinvite_consent_events where publisher_id='c'));
update public.publishers set data=data || '{"isIndefinitelyPaused":true}'::jsonb where id='c';
set local role service_role;
do $$ begin
    if public.rvm_begin_reinvite('c',date_trunc('month',now() at time zone 'America/Sao_Paulo')::date) is not null then
        raise exception 'post-reservation pause escaped';
    end if;
end $$;
reset role;
do $$ begin
    if (select data->'requestedNoParticipation' from public.publishers where id='a') is distinct from 'true'::jsonb
       or (select data->'isHelperOnly' from public.publishers where id='b') is distinct from 'true'::jsonb then
        raise exception 'consent affected participation';
    end if;
end $$;
rollback;
select 'RVM reinvite SQL smoke: OK' as status;
