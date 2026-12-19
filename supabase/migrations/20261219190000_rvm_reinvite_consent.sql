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
