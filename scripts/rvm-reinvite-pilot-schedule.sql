-- Optional, separate from migrations. Apply only after reviewing this environment.
-- Requires pg_cron, pg_net and Vault secrets rvm_pilot_supabase_url and rvm_pilot_service_key.
-- Installation is dry-run only: it intentionally does NOT set x-rvm-reinvite-mode.
-- To remove it: select cron.unschedule('rvm-reinvite-pilot-dry-run');
do $setup$
begin
    if current_setting('rvm.allow_reinvite_dry_run_schedule', true) is distinct from 'on' then
        raise exception 'Explicit dry-run scheduling approval is required in this session.';
    end if;
    perform cron.schedule(
        'rvm-reinvite-pilot-dry-run',
        '20 13 * * *',
        $job$
        select net.http_post(
            url := rtrim(project_secret.decrypted_secret, '/') || '/functions/v1/rvm-reinvite-pilot',
            headers := jsonb_build_object(
                'Content-Type', 'application/json',
                'Authorization', 'Bearer ' || key_secret.decrypted_secret
            ),
            body := '{}'::jsonb
        )
        from vault.decrypted_secrets project_secret
        cross join vault.decrypted_secrets key_secret
        where project_secret.name = 'rvm_pilot_supabase_url'
          and key_secret.name = 'rvm_pilot_service_key'
        $job$
    );
end
$setup$;
