-- ============================================================================
-- Onda B0 — Governança de Sincronismo Bidirecional & Console Local (Admin-Only)
-- ============================================================================
-- 100% ADITIVO & NEUTRO (Invariantes V-1, V-3, V-6, V-7).
-- Proteção fail-closed exclusiva do Admin Técnico (`governance.integrations` /
-- `technical_admin`). Zero alteração em tabelas ou lógica do Motor M-0..M-12.
-- ============================================================================

-- 1. Seeds neutros idempotentes em `public.app_settings`
INSERT INTO public.app_settings (key, value, updated_at)
VALUES (
    'bidirectional_sync_config',
    jsonb_build_object(
        'enabled', false,
        'mode', 'dry_run',
        'domains', jsonb_build_object(
            'midweek', true,
            'absences', true,
            'reports', false,
            'attendance', false,
            'territories', false,
            'events', false,
            'weekend', false,
            'support_av', false,
            'cleaning', false,
            'publishers', false,
            'rsc', false,
            'public_witnessing', false,
            'speakers', false,
            'tags', false,
            'announcements', false
        ),
        'firstSyncCompleted', jsonb_build_object(
            'reports', false,
            'territories', false
        ),
        'updatedAt', NULL,
        'updatedBy', NULL
    ),
    now()
)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.app_settings (key, value, updated_at)
VALUES (
    'local_sync_console_url',
    jsonb_build_object(
        'url', 'http://localhost:4610',
        'label', 'Console Sync Local'
    ),
    now()
)
ON CONFLICT (key) DO NOTHING;

-- 2. RPC de Leitura (Exclusiva do Admin Técnico — Trava V-6)
CREATE OR REPLACE FUNCTION public.governance_get_sync_config()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_auth jsonb;
    v_sync jsonb;
    v_console jsonb;
    v_default_domains jsonb := jsonb_build_object(
        'midweek', true,
        'absences', true,
        'reports', false,
        'attendance', false,
        'territories', false,
        'events', false,
        'weekend', false,
        'support_av', false,
        'cleaning', false,
        'publishers', false,
        'rsc', false,
        'public_witnessing', false,
        'speakers', false,
        'tags', false,
        'announcements', false
    );
    v_default_first jsonb := jsonb_build_object(
        'reports', false,
        'territories', false
    );
BEGIN
    v_auth := public.assert_capability('governance.integrations', 'technical_admin', NULL);

    SELECT value INTO v_sync
    FROM public.app_settings
    WHERE key = 'bidirectional_sync_config';

    SELECT value INTO v_console
    FROM public.app_settings
    WHERE key = 'local_sync_console_url';

    v_sync := COALESCE(v_sync, '{}'::jsonb);
    v_console := COALESCE(v_console, '{}'::jsonb);

    RETURN jsonb_build_object(
        'enabled', COALESCE((v_sync->>'enabled')::boolean, false),
        'mode', COALESCE(NULLIF(v_sync->>'mode', ''), 'dry_run'),
        'domains', v_default_domains || COALESCE(v_sync->'domains', '{}'::jsonb),
        'firstSyncCompleted', v_default_first || COALESCE(v_sync->'firstSyncCompleted', '{}'::jsonb),
        'localConsoleUrl', COALESCE(NULLIF(v_console->>'url', ''), 'http://localhost:4610'),
        'localConsoleLabel', COALESCE(NULLIF(v_console->>'label', ''), 'Console Sync Local'),
        'updatedAt', v_sync->>'updatedAt',
        'updatedBy', v_sync->>'updatedBy'
    );
END;
$$;

-- 3. RPC de Atualização (Exclusiva do Admin Técnico — Trava V-6)
CREATE OR REPLACE FUNCTION public.governance_set_sync_config(
    p_enabled boolean DEFAULT NULL,
    p_mode text DEFAULT NULL,
    p_domains jsonb DEFAULT NULL,
    p_first_sync_completed jsonb DEFAULT NULL,
    p_local_console_url text DEFAULT NULL,
    p_local_console_label text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_auth jsonb;
    v_actor text;
    v_current jsonb;
    v_console jsonb;
    v_next_mode text;
    v_next_sync jsonb;
    v_clean_url text;
    v_clean_label text;
    v_default_domains jsonb := jsonb_build_object(
        'midweek', true,
        'absences', true,
        'reports', false,
        'attendance', false,
        'territories', false,
        'events', false,
        'weekend', false,
        'support_av', false,
        'cleaning', false,
        'publishers', false,
        'rsc', false,
        'public_witnessing', false,
        'speakers', false,
        'tags', false,
        'announcements', false
    );
    v_default_first jsonb := jsonb_build_object(
        'reports', false,
        'territories', false
    );
BEGIN
    v_auth := public.assert_capability('governance.integrations', 'technical_admin', NULL);
    v_actor := COALESCE(v_auth->>'actorPublisherId', v_auth->>'profileId', 'admin');

    IF p_mode IS NOT NULL AND p_mode NOT IN ('dry_run', 'apply') THEN
        RAISE EXCEPTION 'Modo de sincronismo inválido: %. Use dry_run ou apply.', p_mode
            USING ERRCODE = '22023';
    END IF;

    IF p_domains IS NOT NULL AND jsonb_typeof(p_domains) <> 'object' THEN
        RAISE EXCEPTION 'p_domains deve ser um objeto JSON.' USING ERRCODE = '22023';
    END IF;

    IF p_first_sync_completed IS NOT NULL AND jsonb_typeof(p_first_sync_completed) <> 'object' THEN
        RAISE EXCEPTION 'p_first_sync_completed deve ser um objeto JSON.' USING ERRCODE = '22023';
    END IF;

    IF p_local_console_url IS NOT NULL THEN
        v_clean_url := btrim(p_local_console_url);
        IF v_clean_url <> '' AND v_clean_url !~* '^https?://' THEN
            RAISE EXCEPTION 'URL do console local deve iniciar com http:// ou https://.'
                USING ERRCODE = '22023';
        END IF;
    END IF;

    SELECT value INTO v_current
    FROM public.app_settings
    WHERE key = 'bidirectional_sync_config';

    v_current := COALESCE(v_current, '{}'::jsonb);
    v_next_mode := COALESCE(p_mode, NULLIF(v_current->>'mode', ''), 'dry_run');

    v_next_sync := jsonb_build_object(
        'enabled', COALESCE(p_enabled, COALESCE((v_current->>'enabled')::boolean, false)),
        'mode', v_next_mode,
        'domains', v_default_domains || COALESCE(v_current->'domains', '{}'::jsonb) || COALESCE(p_domains, '{}'::jsonb),
        'firstSyncCompleted', v_default_first || COALESCE(v_current->'firstSyncCompleted', '{}'::jsonb) || COALESCE(p_first_sync_completed, '{}'::jsonb),
        'updatedAt', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        'updatedBy', v_actor
    );

    INSERT INTO public.app_settings (key, value, updated_at)
    VALUES ('bidirectional_sync_config', v_next_sync, now())
    ON CONFLICT (key) DO UPDATE SET
        value = EXCLUDED.value,
        updated_at = now();

    IF p_local_console_url IS NOT NULL OR p_local_console_label IS NOT NULL THEN
        SELECT value INTO v_console
        FROM public.app_settings
        WHERE key = 'local_sync_console_url';

        v_console := COALESCE(v_console, '{}'::jsonb);
        v_clean_url := COALESCE(NULLIF(btrim(COALESCE(p_local_console_url, '')), ''), COALESCE(NULLIF(v_console->>'url', ''), 'http://localhost:4610'));
        v_clean_label := COALESCE(NULLIF(btrim(COALESCE(p_local_console_label, '')), ''), COALESCE(NULLIF(v_console->>'label', ''), 'Console Sync Local'));

        INSERT INTO public.app_settings (key, value, updated_at)
        VALUES (
            'local_sync_console_url',
            jsonb_build_object('url', v_clean_url, 'label', v_clean_label),
            now()
        )
        ON CONFLICT (key) DO UPDATE SET
            value = EXCLUDED.value,
            updated_at = now();
    END IF;

    RETURN public.governance_get_sync_config();
END;
$$;

GRANT EXECUTE ON FUNCTION public.governance_get_sync_config() TO authenticated;
GRANT EXECUTE ON FUNCTION public.governance_set_sync_config(boolean, text, jsonb, jsonb, text, text) TO authenticated;

-- Rollback:
-- DROP FUNCTION IF EXISTS public.governance_set_sync_config(boolean, text, jsonb, jsonb, text, text);
-- DROP FUNCTION IF EXISTS public.governance_get_sync_config();
-- DELETE FROM public.app_settings WHERE key IN ('bidirectional_sync_config', 'local_sync_console_url');
