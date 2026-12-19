-- Dedicated outbox. Nothing here enables a schedule or sends a message.
create table public.rvm_reinvite_dispatch (
    publisher_id text not null,
    cycle date not null check (extract(day from cycle) = 1),
    consent_event_id bigint not null references public.rvm_reinvite_consent_events(id),
    status text not null default 'reserved' check (status in ('reserved','sending','sent','skipped','uncertain')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (publisher_id,cycle)
);
alter table public.rvm_reinvite_dispatch enable row level security;
revoke all on public.rvm_reinvite_dispatch from public, anon, authenticated;
grant select, update on public.rvm_reinvite_dispatch to service_role;

create function public.rvm_reinvite_candidates(p_allowlist text[])
returns table(publisher_id text, consent_event_id bigint, cycle date)
language sql stable security definer set search_path = ''
as $$
    select p.id, e.id, date_trunc('month',now() at time zone 'America/Sao_Paulo')::date
    from public.publishers p
    cross join lateral (
        select id,decision,recorded_at from public.rvm_reinvite_consent_events
        where publisher_id = p.id order by id desc limit 1
    ) e
    where p.id = any(p_allowlist) and cardinality(p_allowlist) between 1 and 20
      and e.decision = 'granted'
      and p.data->'isServing' = 'true'::jsonb
      and p.data->'isNotQualified' is distinct from 'true'::jsonb
      and p.data->'isIndefinitelyPaused' is distinct from 'true'::jsonb
      and (p.data->'requestedNoParticipation' = 'true'::jsonb or p.data->'isHelperOnly' = 'true'::jsonb)
      and length(regexp_replace(coalesce(p.data->>'phone',''),'[^0-9]','','g')) between 10 and 15
      and not exists (
          select 1 from public.rvm_reinvite_dispatch d
          where d.publisher_id = p.id and d.cycle = date_trunc('month',now() at time zone 'America/Sao_Paulo')::date
      )
    order by p.id
$$;

create function public.rvm_reserve_reinvite(p_publisher_id text, p_consent_event_id bigint)
returns date
language plpgsql security definer set search_path = ''
as $$
declare v_cycle date;
begin
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('rvm-reinvite:' || p_publisher_id,0));
    insert into public.rvm_reinvite_dispatch(publisher_id,cycle,consent_event_id)
    select c.publisher_id,c.cycle,c.consent_event_id
    from public.rvm_reinvite_candidates(array[p_publisher_id]) c
    where c.consent_event_id=p_consent_event_id
    on conflict do nothing returning cycle into v_cycle;
    return v_cycle;
end
$$;

create function public.rvm_begin_reinvite(p_publisher_id text, p_cycle date)
returns text
language plpgsql security definer set search_path = ''
as $$
declare v_phone text;
begin
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('rvm-reinvite:' || p_publisher_id,0));
    select regexp_replace(coalesce(p.data->>'phone',''),'[^0-9]','','g') into v_phone
    from public.publishers p
    join public.rvm_reinvite_dispatch d on d.publisher_id=p.id and d.cycle=p_cycle and d.status='reserved'
    cross join lateral (
        select id,decision from public.rvm_reinvite_consent_events
        where publisher_id=p.id order by id desc limit 1
    ) e
    where p.id=p_publisher_id and e.id=d.consent_event_id and e.decision='granted'
      and p_cycle=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date
      and p.data->'isServing'='true'::jsonb
      and p.data->'isNotQualified' is distinct from 'true'::jsonb
      and p.data->'isIndefinitelyPaused' is distinct from 'true'::jsonb
      and (p.data->'requestedNoParticipation'='true'::jsonb or p.data->'isHelperOnly'='true'::jsonb);
    if coalesce(length(v_phone),0) not between 10 and 15 then
        update public.rvm_reinvite_dispatch set status='skipped',updated_at=now()
        where publisher_id=p_publisher_id and cycle=p_cycle and status='reserved';
        return null;
    end if;
    update public.rvm_reinvite_dispatch set status='sending',updated_at=now()
    where publisher_id=p_publisher_id and cycle=p_cycle and status='reserved';
    if not found then return null; end if;
    return v_phone;
end
$$;

revoke all on function public.rvm_reinvite_candidates(text[]) from public, anon, authenticated;
revoke all on function public.rvm_reserve_reinvite(text,bigint) from public, anon, authenticated;
revoke all on function public.rvm_begin_reinvite(text,date) from public, anon, authenticated;
grant execute on function public.rvm_reinvite_candidates(text[]) to service_role;
grant execute on function public.rvm_reserve_reinvite(text,bigint) to service_role;
grant execute on function public.rvm_begin_reinvite(text,date) to service_role;
