import test from 'node:test';
import assert from 'node:assert/strict';
import { findAvAssignmentForPublisher, getMechanicalAbsorptionLevel, type AvAssignment } from './avScheduleService';

test('findAvAssignmentForPublisher - matches by publisher_id and weekId', () => {
    const assignments: AvAssignment[] = [
        {
            id: 1,
            hg_id: 100,
            publisher_id: 'pub-1',
            publisher_name: 'Irmão Console',
            date: '2026-11-23',
            type: 'console',
            label: 'Áudio / Som',
            slot: 0
        },
        {
            id: 2,
            hg_id: 200,
            publisher_id: 'pub-2',
            publisher_name: 'Irmão Mics',
            date: '2026-11-23',
            type: 'mics',
            label: 'Microfones',
            slot: 0
        }
    ];

    const match1 = findAvAssignmentForPublisher(assignments, 'pub-1', 'Irmão Console', '2026-11-23');
    assert.ok(match1);
    assert.equal(match1.label, 'Áudio / Som');

    const match2 = findAvAssignmentForPublisher(assignments, 'pub-2', 'Irmão Mics', '2026-11-23');
    assert.ok(match2);
    assert.equal(match2.label, 'Microfones');

    // Outra semana não deve casar
    const matchWrongWeek = findAvAssignmentForPublisher(assignments, 'pub-1', 'Irmão Console', '2026-11-30');
    assert.equal(matchWrongWeek, undefined);

    // Outro publicador não deve casar
    const matchWrongPub = findAvAssignmentForPublisher(assignments, 'pub-999', 'Outro Irmão', '2026-11-23');
    assert.equal(matchWrongPub, undefined);
});

test('getMechanicalAbsorptionLevel - escalona cabine (4) > segurança (3) > indicador (2) > microfone/palco (1)', () => {
    assert.equal(getMechanicalAbsorptionLevel('audio_console', 'Operador de Áudio'), 4);
    assert.equal(getMechanicalAbsorptionLevel('video', 'Operador de Vídeo'), 4);
    assert.equal(getMechanicalAbsorptionLevel('zoom_attendant', 'Anfitrião Zoom'), 4);
    assert.equal(getMechanicalAbsorptionLevel('security_attendant', 'Indicador Segurança'), 3);
    assert.equal(getMechanicalAbsorptionLevel('attendant', 'Indicador Auditório'), 2);
    assert.equal(getMechanicalAbsorptionLevel('mics', 'Microfone Volante 1'), 1);
    assert.equal(getMechanicalAbsorptionLevel('stage', 'Palco'), 1);
});

test('findAvAssignmentForPublisher - retorna a função de maior absorção quando acumula duas na mesma reunião', () => {
    const assignments: AvAssignment[] = [
        { id: '1', publisher_id: 'pub-1', date: '2026-12-21', type: 'mics', label: 'Microfone Volante 1', slot: 0 },
        { id: '2', publisher_id: 'pub-1', date: '2026-12-21', type: 'audio_console', label: 'Operador de Áudio', slot: 0 },
    ];
    const best = findAvAssignmentForPublisher(assignments, 'pub-1', 'Qualquer Nome', '2026-12-21');
    assert.equal(best?.absorptionLevel, 4);
    assert.equal(best?.type, 'audio_console');
});
