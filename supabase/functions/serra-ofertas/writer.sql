-- Dedicated NOLOGIN capability. No membership is granted to existing roles.
begin;
create role serra_offer_writer nologin noinherit;
grant usage on schema serra_alertas to serra_offer_writer;
alter function serra_alertas.submit(jsonb) security definer;
grant execute on function serra_alertas.submit(jsonb) to serra_offer_writer;
commit;
