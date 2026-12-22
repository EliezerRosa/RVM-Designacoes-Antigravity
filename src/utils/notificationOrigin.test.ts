import test from 'node:test';
import assert from 'node:assert/strict';
import {
    DEFAULT_EXTERNAL_APP_ORIGIN_LABEL,
    DEFAULT_INTERNAL_APP_ORIGIN_LABEL,
    appendNotificationOrigin,
    formatNotificationOriginLine,
    isExternalSyncSource,
    resolveBellNotificationOriginLabel,
    resolveNotificationOriginLabels,
    resolveStimulusOriginLabel,
} from './notificationOrigin';

test('notificationOrigin - usa fallbacks blindados App-Terceiros e App-Nosso por padrão', () => {
    assert.equal(DEFAULT_EXTERNAL_APP_ORIGIN_LABEL, 'App-Terceiros');
    assert.equal(DEFAULT_INTERNAL_APP_ORIGIN_LABEL, 'App-Nosso');

    const labels = resolveNotificationOriginLabels(null);
    assert.deepEqual(labels, { external: 'App-Terceiros', internal: 'App-Nosso' });
});

test('notificationOrigin - aceita rótulos dinâmicos configurados e prioriza sourceLabel explícito', () => {
    const labels = resolveNotificationOriginLabels({
        externalOriginLabel: 'Sistema Externo Por Extenso',
        internalOriginLabel: 'Sistema Interno',
    });

    assert.equal(isExternalSyncSource('external_sync'), true);
    assert.equal(isExternalSyncSource('bridge-sync-inbound'), true);
    assert.equal(isExternalSyncSource('whatsapp_webhook'), false);

    assert.equal(
        resolveStimulusOriginLabel({ source: 'external_sync', sourceLabel: 'Origem Explícita' }, labels),
        'Origem Explícita'
    );
    assert.equal(
        resolveStimulusOriginLabel({ source: 'external_sync' }, labels),
        'Sistema Externo Por Extenso'
    );
    assert.equal(
        resolveStimulusOriginLabel({ source: 'confirmation-portal' }, labels),
        'Sistema Interno (Portal)'
    );
    assert.equal(
        resolveStimulusOriginLabel({ source: 'panel' }, labels),
        'Sistema Interno (Painel)'
    );
    assert.equal(
        resolveStimulusOriginLabel({ source: 'whatsapp_webhook' }, labels),
        'Sistema Interno (WhatsApp)'
    );
});

test('notificationOrigin - anexa rodapé de origem de forma idempotente', () => {
    const base = '✅ *Confirmação Registrada!*';
    const withOrigin = appendNotificationOrigin(base, 'App-Terceiros');
    assert.equal(withOrigin, `${base}\n\n${formatNotificationOriginLine('App-Terceiros')}`);
    assert.equal(appendNotificationOrigin(withOrigin, 'App-Nosso'), withOrigin);
});

test('notificationOrigin - resolveBellNotificationOriginLabel distingue todos os canais do sino Admin sem vazamento', () => {
    assert.equal(resolveBellNotificationOriginLabel('external_sync'), 'App-Terceiros');
    assert.equal(resolveBellNotificationOriginLabel('sync'), 'App-Terceiros');
    assert.equal(resolveBellNotificationOriginLabel('whatsapp_webhook'), 'App-Nosso (WhatsApp)');
    assert.equal(resolveBellNotificationOriginLabel('confirmation_portal'), 'App-Nosso (Portal)');
    assert.equal(resolveBellNotificationOriginLabel('publisher_portal'), 'App-Nosso (Portal)');
    assert.equal(resolveBellNotificationOriginLabel('publisher_form_portal'), 'App-Nosso (Portal)');
    assert.equal(resolveBellNotificationOriginLabel('admin_app'), 'App-Nosso (Painel)');
    assert.equal(resolveBellNotificationOriginLabel('conversa'), 'App-Nosso (Conversa)');
    assert.equal(resolveBellNotificationOriginLabel('mobile'), 'App-Nosso (Mobile)');
    assert.equal(resolveBellNotificationOriginLabel(''), 'App-Nosso');
});
