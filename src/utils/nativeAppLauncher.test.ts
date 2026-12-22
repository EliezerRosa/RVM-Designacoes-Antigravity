import test from 'node:test';
import assert from 'node:assert/strict';
import {
    buildAndroidIntentUri,
    buildAndroidStoreIntentUri,
    buildNativeLaunchResponse,
    detectClientPlatform,
    parseNativeAppLaunchConfig,
} from './nativeAppLauncher';

test('nativeAppLauncher - detecta Android, iOS e Desktop corretamente', () => {
    assert.equal(
        detectClientPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36'),
        'android'
    );
    assert.equal(
        detectClientPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'),
        'ios'
    );
    assert.equal(
        detectClientPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'),
        'desktop'
    );
});

test('nativeAppLauncher - sanitiza entradas inválidas e monta intent:// Chromium-safe com fallback para loja', () => {
    const cfg = parseNativeAppLaunchConfig({
        buttonText: 'Abrir Designações',
        webUrl: 'https://exemplo-externo.org/app/mm',
        androidPackage: 'com.exemplo.appexterno',
        androidDeepLinkHost: 'app.exemplo-externo.org',
        androidDeepLinkPath: '/report/submit/open',
        iosAppId: '123456789',
        iosUniversalLink: 'https://app.exemplo-externo.org/report/submit/open',
    });

    const intent = buildAndroidIntentUri(cfg)!;
    assert.match(intent, /^intent:\/\/app\.exemplo-externo\.org\/report\/submit\/open#Intent;/);
    assert.match(intent, /scheme=https;/);
    assert.match(intent, /action=android\.intent\.action\.VIEW;/);
    assert.match(intent, /category=android\.intent\.category\.BROWSABLE;/);
    assert.match(intent, /package=com\.exemplo\.appexterno;/);
    assert.match(intent, /S\.browser_fallback_url=https%3A%2F%2Fplay\.google\.com%2Fstore%2Fapps%2Fdetails%3Fid%3Dcom\.exemplo\.appexterno;end$/);

    const storeIntent = buildAndroidStoreIntentUri(cfg)!;
    assert.match(storeIntent, /^intent:\/\/details\?id=com\.exemplo\.appexterno#Intent;scheme=market;/);

    // Rejeita entradas maliciosas / esquemas perigosos e evita auto-redirecionamento infinito
    const unsafe = parseNativeAppLaunchConfig({
        webUrl: 'javascript:alert(1)',
        androidPackage: 'bad package;rm',
        androidScheme: 'javascript',
        iosAppId: 'abc',
    });
    assert.equal(unsafe.webUrl, 'https://jw.org');
    assert.equal(unsafe.androidPackage, undefined);
    assert.equal(unsafe.androidScheme, undefined);
    assert.equal(unsafe.iosAppId, undefined);

    const selfLoop = parseNativeAppLaunchConfig({
        url: 'https://rvm-designacoes-antigravity.vercel.app/api/open-app',
    });
    assert.equal(selfLoop.webUrl, 'https://jw.org');
});

test('nativeAppLauncher - Desktop redireciona 302 para webUrl; Android gera intent:// e iOS gera Smart App Banner', () => {
    const cfg = parseNativeAppLaunchConfig({
        buttonText: 'Abrir Designações',
        webUrl: 'https://app.exemplo-externo.org/v2/mm',
        androidPackage: 'com.exemplo.appexterno',
        androidDeepLinkHost: 'app.exemplo-externo.org',
        androidDeepLinkPath: '/report/submit/open',
        iosAppId: '987654321',
        iosUniversalLink: 'https://app.exemplo-externo.org/report/submit/open',
    });

    const desktopRes = buildNativeLaunchResponse(cfg, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)');
    assert.equal(desktopRes.status, 302);
    assert.equal(desktopRes.redirectLocation, 'https://app.exemplo-externo.org/v2/mm');

    const androidRes = buildNativeLaunchResponse(cfg, 'Mozilla/5.0 (Linux; Android 14; SM-S918B)');
    assert.equal(androidRes.status, 200);
    assert.ok(androidRes.html?.includes('intent://app.exemplo-externo.org/report/submit/open#Intent;'));
    assert.ok(androidRes.html?.includes('intent://details?id=com.exemplo.appexterno#Intent;scheme=market;'));
    assert.ok(androidRes.html?.includes('Abrir Aplicativo Agora'));

    const iosRes = buildNativeLaunchResponse(cfg, 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)');
    assert.equal(iosRes.status, 200);
    assert.ok(iosRes.html?.includes('<meta name="apple-itunes-app" content="app-id=987654321">'));
    assert.ok(iosRes.html?.includes('https://apps.apple.com/app/id987654321'));
});
