import test from 'node:test';
import assert from 'node:assert/strict';
import {
    resolveMidweekMeetingInfo,
    getJwOrgMeetingReference,
    type CongregationMeetingScheduleConfig,
} from './meetingScheduleService';

const congConfig: CongregationMeetingScheduleConfig = {
    congregationNumber: '93880',
    congregationName: 'Parque Jacaraípe - Serra ES',
    jworgLangCode: 'T',
    current: {
        midweekDow: 4, // Quinta
        midweekTime: '19:30',
        weekendDow: 7, // Domingo
        weekendTime: '18:00',
    },
    rotations: [
        {
            effectiveFrom: '2027-01-01',
            midweekDow: 3, // Quarta
            midweekTime: '19:30',
            weekendDow: 6, // Sábado
            weekendTime: '19:00',
            note: 'Rodízio anual 2027 (Quarta 19h30 / Sábado 19h)',
        },
    ],
};

test('meetingScheduleService - resolve quinta-feira 24/12/2026 no período vigente (2026)', () => {
    const info = resolveMidweekMeetingInfo('2026-12-21', {}, congConfig);
    assert.ok(info);
    assert.equal(info.dayOfWeek, 4);
    assert.equal(info.isoDate, '2026-12-24');
    assert.equal(info.brDate, '24/12/2026');
    assert.equal(info.fullLabel, 'quinta-feira, 24/12/2026');
    assert.equal(info.source, 'current');
});

test('meetingScheduleService - mantém quinta-feira 31/12/2026 na última semana de 2026 e muda para quarta 06/01/2027 no rodízio anual', () => {
    const last2026 = resolveMidweekMeetingInfo('2026-12-28', {}, congConfig);
    assert.ok(last2026);
    assert.equal(last2026.isoDate, '2026-12-31');
    assert.equal(last2026.dayOfWeek, 4);
    assert.equal(last2026.source, 'current');

    const first2027 = resolveMidweekMeetingInfo('2027-01-04', {}, congConfig);
    assert.ok(first2027);
    assert.equal(first2027.isoDate, '2027-01-06');
    assert.equal(first2027.dayOfWeek, 3);
    assert.equal(first2027.dayName, 'quarta-feira');
    assert.equal(first2027.fullLabel, 'quarta-feira, 06/01/2027');
    assert.equal(first2027.time, '19:30');
    assert.equal(first2027.source, 'rotation');
});

test('meetingScheduleService - exceção pontual (Visita do SC / Celebração) vence o rodízio anual', () => {
    const override = resolveMidweekMeetingInfo('2027-01-04', { '2027-01-04': 2 }, congConfig);
    assert.ok(override);
    assert.equal(override.dayOfWeek, 2);
    assert.equal(override.isoDate, '2027-01-05');
    assert.equal(override.dayName, 'terça-feira');
    assert.equal(override.source, 'override');
});

test('meetingScheduleService - referência informativa JW.org inclui número da congregação', () => {
    const ref = getJwOrgMeetingReference(congConfig);
    assert.equal(ref.congregationNumber, '93880');
    assert.ok(ref.label.includes('93880'));
    assert.ok(ref.url.startsWith('https://apps.jw.org/ui/T/meeting-search.html'));
});
