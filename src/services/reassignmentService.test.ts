import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWorkbookPart } from '../test/factories';
import type { Publisher } from '../types';
import { buildHighVisibilityRelaxationAlert, buildSamePartProximityAlert, consultReassignmentSuggestion } from './reassignmentService';

function buildPublisher(overrides: Partial<Publisher> = {}): Publisher {
    return {
        id: 'pub-1',
        name: 'Carlos Dias',
        gender: 'brother',
        condition: 'Ancião',
        funcao: null,
        phone: '',
        isBaptized: true,
        isServing: true,
        ageGroup: 'Adulto',
        parentIds: [],
        isHelperOnly: false,
        canPairWithNonParent: true,
        privileges: { canPreside: true, canPray: true } as any,
        privilegesBySection: {} as any,
        availability: {
            mode: 'always',
            availableDates: [],
            exceptionDates: [],
        } as any,
        aliases: [],
        ...overrides,
    };
}

test('consultReassignmentSuggestion returns the top eligible candidate for the target part only', async () => {
    const targetPart = buildWorkbookPart({
        id: 'part-1',
        weekId: '2026-06-08',
        weekDisplay: '08/06/2026',
        date: '2026-06-08',
        section: 'Início da Reunião',
        tipoParte: 'Presidente',
        modalidade: 'Presidência',
        tituloParte: 'Presidente',
        status: 'PENDENTE',
    });

    const competitor = buildPublisher({
        id: 'pub-2',
        name: 'Competidor Bloqueado',
        privileges: { canPreside: false, canPray: true } as any,
    });

    const ranked = await consultReassignmentSuggestion(
        targetPart,
        [targetPart],
        [buildPublisher(), competitor],
        [],
    );

    assert.equal(ranked.targetPart.id, 'part-1');
    assert.equal(ranked.selectedPublisher?.id, 'pub-1');
    assert.equal(ranked.rankedCandidates[0].publisher.id, 'pub-1');
    assert.equal(ranked.rankedCandidates.some(candidate => candidate.publisher.id === 'pub-2'), false);
});

test('buildHighVisibilityRelaxationAlert reports relaxed Presidente/EBC with nearby PROPOSTA parts and ignores normal parts', () => {
    const renato = buildPublisher({ id: '19', name: 'Renato Oliveira' });
    const presDec14 = buildWorkbookPart({
        id: 'part-pres-1214',
        weekId: '2026-12-14',
        date: '2026-12-14',
        tipoParte: 'Presidente',
        modalidade: 'Presidência',
        tituloParte: 'Presidente',
    });
    const joiasDec28 = buildWorkbookPart({
        id: 'part-joias-1228',
        weekId: '2026-12-28',
        date: '2026-12-28',
        tipoParte: 'Joias Espirituais',
        resolvedPublisherId: '19',
        resolvedPublisherName: 'Renato Oliveira',
        status: 'PROPOSTA',
    });
    const farProposed = buildWorkbookPart({
        id: 'part-far',
        weekId: '2027-02-15',
        date: '2027-02-15',
        tipoParte: 'Discurso Tesouros',
        resolvedPublisherId: '19',
        resolvedPublisherName: 'Renato Oliveira',
        status: 'PROPOSTA',
    });

    const relaxedCand: any = {
        publisher: renato,
        samePartBlocked: true,
        samePartConflictDate: '2026-11-30',
        highVisibilityBlocked: false,
    };

    const alert = buildHighVisibilityRelaxationAlert(presDec14, relaxedCand, [presDec14, joiasDec28, farProposed]);
    assert.ok(alert);
    assert.equal(alert?.samePartRelaxed, true);
    assert.equal(alert?.highVisibilityRelaxed, false);
    assert.match(alert?.reason || '', /repetiu Presidente.*2026-11-30/);
    assert.deepEqual(alert?.upcomingProposedParts, [{ weekId: '2026-12-28', date: '2026-12-28', tipoParte: 'Joias Espirituais' }]);

    const cleanCand: any = { publisher: renato, samePartBlocked: false, highVisibilityBlocked: false };
    assert.equal(buildHighVisibilityRelaxationAlert(presDec14, cleanCand, [presDec14]), null);
    assert.equal(buildHighVisibilityRelaxationAlert(joiasDec28, relaxedCand, [joiasDec28]), null);
});

test('same-part alert reuses selected candidate evidence and labels current workbook status by ID', async () => {
    const pub = buildPublisher();
    const target = buildWorkbookPart({ id: 'target', tipoParte: 'Presidente', date: '2026-06-08', weekId: '2026-06-08', section: 'Início da Reunião', modalidade: 'Presidência', tituloParte: 'Presidente', status: 'PENDENTE' });
    const proposed = buildWorkbookPart({ id: 'proposed', tipoParte: 'Presidente', date: '2026-06-22', weekId: '2026-06-22', resolvedPublisherId: pub.id, resolvedPublisherName: pub.name, status: 'PROPOSTA' });
    const { workbookPartToHistoryRecord } = await import('./historyAdapter');
    const suggestion = await consultReassignmentSuggestion(target, [target, proposed], [pub], [workbookPartToHistoryRecord(proposed)]);
    const alert = buildSamePartProximityAlert(target, suggestion.selectedCandidate, [target, proposed]);
    assert.deepEqual(alert, {
        partId: 'target',
        occurrences: [{ date: '2026-06-22', tipoParte: 'Presidente', status: 'PROPOSTA' }],
    });
    assert.equal(buildSamePartProximityAlert(target, null, [target, proposed]), undefined);
});
