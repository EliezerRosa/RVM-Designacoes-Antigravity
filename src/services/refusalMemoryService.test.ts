import test from 'node:test';
import assert from 'node:assert/strict';
import { formatRefusal5W, mergeRefusalRowsWithNotifications } from './refusalMemoryService';

test('REGRESSÃO 6bf8888: notificação de recusa de um irmão na mesma parte NÃO é atribuída a outros recusantes nos 5 W\'s', () => {
    const partId = '46e22bf9-faf0-416b-b19e-f0c62532b970';
    const rows = [
        {
            id: 'r-marcos',
            week_id: '2026-12-14',
            part_id: partId,
            tipo_parte: 'Presidente',
            publisher_name: 'Marcos Santos',
            reason: '❌ Não poderei',
            created_at: '2026-12-09T11:08:10.279Z',
        },
        {
            id: 'r-edmardo',
            week_id: '2026-12-14',
            part_id: partId,
            tipo_parte: 'Presidente',
            publisher_name: 'Edmardo Queiroz',
            reason: 'Impossibilidade informada via WhatsApp.',
            created_at: '2026-11-23T15:20:32.143Z',
        },
        {
            id: 'r-jairo',
            week_id: '2026-12-14',
            part_id: partId,
            tipo_parte: 'Presidente',
            publisher_name: 'Jairo Santos',
            reason: 'Impossibilidade informada via WhatsApp.',
            created_at: '2026-11-23T14:26:27.584Z',
        },
    ];

    const notifs = [
        {
            part_id: partId,
            publisher_name: 'Marcos Santos',
            source: 'zapi_button',
            author_label: 'Marcos Santos',
            reason: '❌ Não poderei',
            created_at: '2026-12-09T11:08:10.279Z',
        },
    ];

    const merged = mergeRefusalRowsWithNotifications(rows, notifs);
    assert.equal(merged.length, 3);

    const marcos = merged.find(e => e.publisherName === 'Marcos Santos')!;
    const edmardo = merged.find(e => e.publisherName === 'Edmardo Queiroz')!;
    const jairo = merged.find(e => e.publisherName === 'Jairo Santos')!;

    assert.equal(marcos.actorName, 'Marcos Santos');
    assert.equal(marcos.source, 'zapi_button');

    assert.equal(edmardo.actorName, null, 'Edmardo não pode herdar actorName de Marcos Santos');
    assert.equal(jairo.actorName, null, 'Jairo não pode herdar actorName de Marcos Santos');

    const w5Edmardo = formatRefusal5W(edmardo);
    const w5Jairo = formatRefusal5W(jairo);
    assert.equal(w5Edmardo.who, 'Edmardo Queiroz');
    assert.equal(w5Jairo.who, 'Jairo Santos');
    assert.doesNotMatch(w5Edmardo.who, /Marcos Santos/i);
    assert.doesNotMatch(w5Jairo.who, /Marcos Santos/i);
});
