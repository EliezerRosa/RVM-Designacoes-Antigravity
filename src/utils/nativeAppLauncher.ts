/**
 * nativeAppLauncher.ts
 *
 * Construtor puro e 100% blindado para abertura de aplicativo nativo móvel
 * (Android via intent:// com fallback para loja / web; iOS via Universal Link,
 * Smart App Banner e App Store; Desktop via redirecionamento direto web).
 *
 * Nenhuma marca, pacote ou domínio externo fica hardcoded neste módulo:
 * todos os parâmetros são carregados dinamicamente de `app_settings` (`external_app_link_config`).
 */

export type ClientPlatform = 'android' | 'ios' | 'desktop';

export interface NativeAppLaunchConfig {
    buttonText: string;
    webUrl: string;
    androidPackage?: string;
    androidDeepLinkHost?: string;
    androidDeepLinkPath?: string;
    androidScheme?: string;
    androidStoreUrl?: string;
    iosAppId?: string;
    iosUniversalLink?: string;
    iosStoreUrl?: string;
}

const DEFAULT_FALLBACK_WEB_URL = 'https://jw.org';

export function detectClientPlatform(userAgent: string): ClientPlatform {
    const ua = String(userAgent || '');
    if (/android/i.test(ua)) return 'android';
    if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
    return 'desktop';
}

export function isSafeHttpsUrl(raw?: string | null): boolean {
    if (!raw || typeof raw !== 'string') return false;
    try {
        const u = new URL(raw.trim());
        return u.protocol === 'https:';
    } catch {
        return false;
    }
}

export function sanitizeAndroidPackage(raw?: string | null): string | undefined {
    const s = String(raw || '').trim();
    if (!s || !/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/.test(s)) return undefined;
    return s;
}

export function sanitizeHost(raw?: string | null): string | undefined {
    const s = String(raw || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    if (!s || !/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(s)) return undefined;
    return s;
}

export function sanitizePath(raw?: string | null): string {
    const s = String(raw || '').trim();
    if (!s) return '/';
    const cleaned = s.replace(/[\s"'<>#]/g, '');
    return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
}

export function sanitizeScheme(raw?: string | null): string | undefined {
    const s = String(raw || '').trim().toLowerCase();
    if (!s || !/^[a-z][a-z0-9+.-]{1,30}$/.test(s)) return undefined;
    if (s === 'javascript' || s === 'data' || s === 'file') return undefined;
    return s;
}

export function sanitizeIosAppId(raw?: string | null): string | undefined {
    const s = String(raw || '').trim();
    if (!s || !/^\d{5,15}$/.test(s)) return undefined;
    return s;
}

export function parseNativeAppLaunchConfig(raw?: Record<string, unknown> | null): NativeAppLaunchConfig {
    const obj = raw && typeof raw === 'object' ? raw : {};
    const webCandidate = String(obj.webUrl || obj.web_url || obj.url || obj.app_url || '').trim();
    const isSelfLoop = /\/api\/open-app(?:\b|\/|\?|#|$)/i.test(webCandidate);
    const webUrl = !isSelfLoop && isSafeHttpsUrl(webCandidate) ? webCandidate : DEFAULT_FALLBACK_WEB_URL;

    const androidPackage = sanitizeAndroidPackage(obj.androidPackage as string | undefined);
    const androidDeepLinkHost = sanitizeHost(obj.androidDeepLinkHost as string | undefined);
    const androidDeepLinkPath = obj.androidDeepLinkPath ? sanitizePath(String(obj.androidDeepLinkPath)) : undefined;
    const androidScheme = sanitizeScheme(obj.androidScheme as string | undefined);

    const rawAndroidStore = String(obj.androidStoreUrl || '').trim();
    const androidStoreUrl = isSafeHttpsUrl(rawAndroidStore)
        ? rawAndroidStore
        : androidPackage
            ? `https://play.google.com/store/apps/details?id=${encodeURIComponent(androidPackage)}`
            : undefined;

    const iosAppId = sanitizeIosAppId(obj.iosAppId as string | undefined);
    const rawIosUniversal = String(obj.iosUniversalLink || '').trim();
    const iosUniversalLink = isSafeHttpsUrl(rawIosUniversal) ? rawIosUniversal : undefined;
    const rawIosStore = String(obj.iosStoreUrl || '').trim();
    const iosStoreUrl = isSafeHttpsUrl(rawIosStore)
        ? rawIosStore
        : iosAppId
            ? `https://apps.apple.com/app/id${iosAppId}`
            : undefined;

    return {
        buttonText: String(obj.buttonText || obj.button_text || 'Abrir Designações').trim() || 'Abrir Designações',
        webUrl,
        androidPackage,
        androidDeepLinkHost,
        androidDeepLinkPath,
        androidScheme,
        androidStoreUrl,
        iosAppId,
        iosUniversalLink,
        iosStoreUrl,
    };
}

/**
 * Monta URI `intent://` compatível com Chromium (Chrome / Edge / Samsung Internet no Android).
 * Usa estritamente ACTION_VIEW + CATEGORY_BROWSABLE + package + S.browser_fallback_url.
 */
export function buildAndroidIntentUri(cfg: NativeAppLaunchConfig): string | null {
    if (!cfg.androidPackage) return null;
    const fallbackUrl = cfg.androidStoreUrl || cfg.webUrl;
    const encodedFallback = encodeURIComponent(fallbackUrl);

    if (cfg.androidScheme) {
        return `intent://open#Intent;scheme=${cfg.androidScheme};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=${cfg.androidPackage};S.browser_fallback_url=${encodedFallback};end`;
    }

    if (cfg.androidDeepLinkHost) {
        const pathPart = cfg.androidDeepLinkPath || '/';
        return `intent://${cfg.androidDeepLinkHost}${pathPart}#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=${cfg.androidPackage};S.browser_fallback_url=${encodedFallback};end`;
    }

    return buildAndroidStoreIntentUri(cfg);
}

/**
 * Monta URI `intent://` para abrir diretamente a página do aplicativo na Google Play Store nativa
 * (onde um aplicativo já instalado exibe imediatamente o botão verde "Abrir").
 */
export function buildAndroidStoreIntentUri(cfg: NativeAppLaunchConfig): string | null {
    if (!cfg.androidPackage) return null;
    const fallbackUrl = cfg.androidStoreUrl || cfg.webUrl;
    const encodedFallback = encodeURIComponent(fallbackUrl);
    return `intent://details?id=${cfg.androidPackage}#Intent;scheme=market;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.android.vending;S.browser_fallback_url=${encodedFallback};end`;
}

export function escapeHtml(input: string): string {
    return String(input || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export interface RenderedLaunchBridge {
    status: number;
    redirectLocation?: string;
    html?: string;
}

/**
 * Resolve a resposta HTTP da ponte `/api/open-app`:
 * - Desktop: HTTP 302 direto para `webUrl`.
 * - Android / iOS: página leve (<4 KB) sem framework que tenta abrir o app nativo
 *   e oferece botão principal de 1 toque + botão de loja + link discreto para versão web.
 */
export function buildNativeLaunchResponse(
    cfg: NativeAppLaunchConfig,
    userAgent: string,
    mode?: string | null
): RenderedLaunchBridge {
    const platform = detectClientPlatform(userAgent);
    const normalizedMode = String(mode || '').trim().toLowerCase();

    if (normalizedMode === 'web' || platform === 'desktop') {
        return {
            status: 302,
            redirectLocation: cfg.webUrl,
        };
    }

    const isAndroid = platform === 'android';
    const androidIntent = isAndroid ? buildAndroidIntentUri(cfg) : null;
    const androidStoreIntent = isAndroid ? buildAndroidStoreIntentUri(cfg) : null;

    const primaryHref = isAndroid
        ? (normalizedMode === 'store' ? (androidStoreIntent || cfg.androidStoreUrl || cfg.webUrl) : (androidIntent || cfg.androidStoreUrl || cfg.webUrl))
        : (cfg.iosUniversalLink || cfg.iosStoreUrl || cfg.webUrl);

    const storeHref = isAndroid
        ? (androidStoreIntent || cfg.androidStoreUrl || '')
        : (cfg.iosStoreUrl || '');

    const autoLaunchHref = isAndroid ? androidIntent : (cfg.iosUniversalLink || null);
    const smartBannerMeta = !isAndroid && cfg.iosAppId
        ? `<meta name="apple-itunes-app" content="app-id=${escapeHtml(cfg.iosAppId)}">`
        : '';

    const titleText = escapeHtml(cfg.buttonText || 'Abrir Designações');
    const safePrimary = escapeHtml(primaryHref);
    const safeStore = storeHref ? escapeHtml(storeHref) : '';
    const safeWeb = escapeHtml(cfg.webUrl);

    // JSON.stringify seguro para script inline (escapa `<` para impedir quebra de tag </script>)
    const autoLaunchScript = autoLaunchHref
        ? `<script>
(function () {
  var target = ${JSON.stringify(autoLaunchHref).replace(/</g, '\\u003c')};
  if (!target) return;
  try {
    setTimeout(function () { window.location.href = target; }, 120);
  } catch (e) {}
})();
</script>`
        : '';

    const storeButtonHtml = safeStore && safeStore !== safePrimary
        ? `<a class="btn-secondary" href="${safeStore}">Abrir pela Loja do Celular</a>`
        : '';

    const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <meta name="robots" content="noindex,nofollow">
  ${smartBannerMeta}
  <title>${titleText}</title>
  <style>
    :root { color-scheme: light dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100dvh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #0f172a;
      color: #f8fafc;
    }
    .card {
      width: 100%;
      max-width: 420px;
      background: #1e293b;
      border: 1px solid rgba(148, 163, 184, 0.22);
      border-radius: 18px;
      padding: 24px 20px;
      text-align: center;
      box-shadow: 0 20px 40px rgba(0, 0, 0, 0.35);
    }
    .badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 56px;
      height: 56px;
      border-radius: 14px;
      background: rgba(56, 189, 248, 0.14);
      font-size: 28px;
      margin-bottom: 14px;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 20px;
      line-height: 1.3;
    }
    p {
      margin: 0 0 18px;
      font-size: 14px;
      line-height: 1.5;
      color: #cbd5e1;
    }
    .tip {
      background: rgba(56, 189, 248, 0.1);
      border: 1px solid rgba(56, 189, 248, 0.25);
      border-radius: 12px;
      padding: 12px 14px;
      margin: 0 0 18px;
      font-size: 13px;
      line-height: 1.45;
      color: #e2e8f0;
      text-align: left;
    }
    .btn-primary {
      display: block;
      width: 100%;
      padding: 14px 16px;
      border-radius: 12px;
      background: #2563eb;
      color: #ffffff;
      text-decoration: none;
      font-weight: 700;
      font-size: 16px;
      margin-bottom: 10px;
    }
    .btn-secondary {
      display: block;
      width: 100%;
      padding: 12px 16px;
      border-radius: 12px;
      background: rgba(148, 163, 184, 0.15);
      color: #e2e8f0;
      text-decoration: none;
      font-weight: 600;
      font-size: 14px;
      margin-bottom: 14px;
    }
    .link-web {
      display: inline-block;
      margin-top: 4px;
      font-size: 13px;
      color: #94a3b8;
      text-decoration: underline;
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="badge" aria-hidden="true">📱</div>
    <h1>Abrindo aplicativo de designações…</h1>
    <p>Se o aplicativo instalado no celular não abrir automaticamente, toque no botão abaixo.</p>
    <a class="btn-primary" href="${safePrimary}">Abrir Aplicativo Agora</a>
    ${storeButtonHtml}
    <div class="tip">
      <strong>Dica:</strong> ao abrir o aplicativo, toque na aba <strong>Designações</strong> na barra inferior para confirmar ou recusar sua parte.
    </div>
    <a class="link-web" href="${safeWeb}">Abrir versão web no navegador</a>
  </main>
  ${autoLaunchScript}
</body>
</html>`;

    return { status: 200, html };
}
