-- Apply once as postgres. The private schema is not exposed via PostgREST.
begin;
create schema serra_alertas;
revoke all on schema serra_alertas from public, anon, authenticated, service_role;
create table serra_alertas.recipient(singleton boolean primary key default true check(singleton), phone text not null check(phone ~ '^55[0-9]{11}$'), cep text not null check(cep ~ '^[0-9]{8}$'));
create table serra_alertas.jobs(id uuid primary key default gen_random_uuid(), created_at timestamptz default now(), state text default 'queued',ticket uuid unique default gen_random_uuid(),offer jsonb,request_id bigint);
create table serra_alertas.sent(fingerprint text primary key,created_at timestamptz default now());
revoke all on all tables in schema serra_alertas from public,anon,authenticated,service_role;
create function serra_alertas.submit(offer_json jsonb) returns uuid
language plpgsql security invoker set search_path='' as $$
declare j serra_alertas.jobs; rid bigint;
begin
 if offer_json is not null and (jsonb_typeof(offer_json)<>'object' or octet_length(offer_json::text)>6000) then raise exception 'invalid offer'; end if;
 insert into serra_alertas.jobs(offer) values(offer_json) returning * into j;
 select net.http_post(url:='https://pevstuyzlewvjidjkmea.supabase.co/functions/v1/serra-ofertas',
   headers:=jsonb_build_object('Authorization','Bearer '||j.ticket::text,'Content-Type','application/json'),
   body:='{}'::jsonb,timeout_milliseconds:=20000) into rid;
 update serra_alertas.jobs set request_id=rid where id=j.id;
 return j.id;
end $$;
revoke all on function serra_alertas.submit(jsonb) from public,anon,authenticated,service_role;
commit;
