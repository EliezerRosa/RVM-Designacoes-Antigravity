import { apiHeaders, publicKey } from '../supabase/functions/_shared/credentials';
/**
 * Vercel Edge Function — Ponte Leve de Abertura do Aplicativo Nativo (/api/open-app)
 *
 * Lê dinamicamente `public.app_settings` (`external_app_link_config`) no Supabase
 * (100% blindado: zero referência a marcas, pacotes ou URLs externas no repositório público).
 *
 * - Android: tenta abrir o app nativo via `intent://` (ACTION_VIEW + BROWSABLE + package)
 *   com fallback automático para a loja nativa e opção discreta de versão web.
 * - iOS: ativa Smart App Banner (`apple-itunes-app`), Universal Link e botão App Store.
 * - Desktop: redireciona HTTP 302 direto para `webUrl`.
 */

import { reportApiException } from './_sentryEdge';
import {
    buildNativeLaunchResponse,
    parseNativeAppLaunchConfig,
    type NativeAppLaunchConfig,
} from '../src/utils/nativeAppLauncher';

export const config = {
    runtime: 'edge',
};

const DEFAULT_SUPABASE_URL = 'https://pevstuyzlewvjidjkmea.supabase.co';

let cachedConfig: { value: NativeAppLaunchConfig; expiresAt: number } | null = null;

async function loadExternalLaunchConfig(): Promise<NativeAppLaunchConfig> {
    const now = Date.now();
    if (cachedConfig && now < cachedConfig.expiresAt) {
        return cachedConfig.value;
    }

    const procEnv = typeof process !== 'undefined' ? process.env : undefined;
    const supabaseUrl = (procEnv?.VITE_SUPABASE_URL || procEnv?.SUPABASE_URL || DEFAULT_SUPABASE_URL).trim();
    const apiKey = publicKey(name => name === 'RVM_SUPABASE_PUBLISHABLE_KEY' ? (procEnv?.RVM_SUPABASE_PUBLISHABLE_KEY || procEnv?.VITE_SUPABASE_PUBLISHABLE_KEY || (procEnv?.VITE_SUPABASE_ANON_KEY?.startsWith('sb_publishable_') ? procEnv.VITE_SUPABASE_ANON_KEY : undefined)) : name === 'SUPABASE_ANON_KEY' ? (procEnv?.SUPABASE_ANON_KEY || procEnv?.VITE_SUPABASE_ANON_KEY) : procEnv?.[name]).trim();

    if (!apiKey) {
        return parseNativeAppLaunchConfig(null);
    }

    try {
        const endpoint = `${supabaseUrl}/rest/v1/app_settings?key=eq.external_app_link_config&select=value&limit=1`;
        const res = await fetch(endpoint, {
            headers: {
                ...apiHeaders(apiKey),
                Accept: 'application/json',
            },
        });
        if (res.ok) {
            const rows = (await res.json()) as Array<{ value?: Record<string, unknown> }>;
            const parsed = parseNativeAppLaunchConfig(rows?.[0]?.value || null);
            cachedConfig = { value: parsed, expiresAt: now + 30_000 };
            return parsed;
        }
    } catch {
        // Fallback neutro seguro
    }

    return parseNativeAppLaunchConfig(null);
}

export default async function handler(req: Request): Promise<Response> {
    try {
        const reqUrl = new URL(req.url);
        const mode = reqUrl.searchParams.get('mode');
        const userAgent = req.headers.get('user-agent') || '';
        const launchCfg = await loadExternalLaunchConfig();
        const result = buildNativeLaunchResponse(launchCfg, userAgent, mode);

        if (result.status === 302 && result.redirectLocation) {
            return new Response(null, {
                status: 302,
                headers: {
                    Location: result.redirectLocation,
                    'Cache-Control': 'no-store, max-age=0',
                    'X-Robots-Tag': 'noindex, nofollow',
                },
            });
        }

        return new Response(result.html || '', {
            status: 200,
            headers: {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'no-store, max-age=0',
                'X-Robots-Tag': 'noindex, nofollow',
            },
        });
    } catch (err) {
        await reportApiException('/api/open-app', err);
        return new Response('Não foi possível abrir o redirecionamento no momento.', {
            status: 500,
            headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
        });
    }
}
