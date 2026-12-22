import test from 'node:test';
import assert from 'node:assert/strict';
import { WorkbookStatus, type Publisher } from '../types';
import { buildWorkbookPart } from '../test/factories';
import {
    shouldIncludePartForGeneration,
    excludeRegeneratedFromHistory,
    buildSyntheticHistoryRecord,
    findSanityCheckInvalidPartIds,
} from './generationService';

const requestedWeek = '2026-06-15';
const today = new Date('2026-06-01T12:00:00');

test('requested weeks form a hard boundary for cleanup parts from other weeks', () => {
    const parts = [
        buildWorkbookPart({
            id: 'cleanup-other-week',
            weekId: '2026-06-08',
            weekDisplay: '08/06/2026',
            date: '2026-06-08',
            tipoParte: 'Oração Inicial',
            modalidade: 'Oração',
            tituloParte: 'Oração Inicial',
            status: WorkbookStatus.DESIGNADA,
            resolvedPublisherName: 'Edmardo Queiroz',
            rawPublisherName: 'Edmardo Queiroz',
        }),
        buildWorkbookPart({
            id: 'requested-week-part',
            weekId: requestedWeek,
            weekDisplay: '15/06/2026',
            date: '2026-06-15',
            tipoParte: 'Presidente',
            modalidade: 'Presidência',
            tituloParte: 'Presidente',
            status: WorkbookStatus.PENDENTE,
        }),
    ];

    const selected = parts
        .filter(part => shouldIncludePartForGeneration(part, [], today, { isDryRun: false, generationWeeks: [requestedWeek] }))
        .map(part => part.id);

    assert.deepEqual(selected, ['requested-week-part']);
});

test('cleanup parts inside the requested week remain eligible for cleanup', () => {
    const cleanupInsideRequestedWeek = buildWorkbookPart({
        id: 'cleanup-requested-week',
        weekId: requestedWeek,
        weekDisplay: '15/06/2026',
        date: '2026-06-15',
        tipoParte: 'Oração Inicial',
        modalidade: 'Oração',
        tituloParte: 'Oração Inicial',
        status: WorkbookStatus.DESIGNADA,
        resolvedPublisherName: 'Edmardo Queiroz',
        rawPublisherName: 'Edmardo Queiroz',
    });

    const include = shouldIncludePartForGeneration(
        cleanupInsideRequestedWeek,
        [],
        today,
        { isDryRun: false, generationWeeks: [requestedWeek] },
    );

    assert.equal(include, true);
});

test('excludeRegeneratedFromHistory remove só as partes do escopo, preservando a mesma semana fora dele', () => {
    const regen = buildWorkbookPart({ id: 'p-regen', weekId: requestedWeek, date: requestedWeek });
    const kept = buildWorkbookPart({ id: 'p-kept', weekId: requestedWeek, date: requestedWeek, tipoParte: 'Dirigente EBC' });
    const history = [regen, kept].map(p => ({ ...buildSyntheticHistoryRecord(p, { id: '1', name: 'A' }), id: p.id }));

    const filtered = excludeRegeneratedFromHistory(history, [regen]);

    assert.deepEqual(filtered.map(h => h.id), ['p-kept']);
});

test('buildSyntheticHistoryRecord carrega resolvedPublisherId e omite para pré-designação', () => {
    const part = buildWorkbookPart({ id: 'p-1', funcao: 'Ajudante' });

    const withId = buildSyntheticHistoryRecord(part, { id: '42', name: 'Fulano' });
    assert.equal(withId.resolvedPublisherId, '42');
    assert.equal(withId.resolvedPublisherName, 'Fulano');
    assert.equal(withId.funcao, 'Ajudante');
    assert.equal(withId.importSource, 'AUTO_INJECTED');

    const preassigned = buildSyntheticHistoryRecord(part, { id: 'preassigned', name: 'Beltrano' });
    assert.equal(preassigned.resolvedPublisherId, undefined);
});


test('buildSyntheticHistoryRecord mantém resolvedPublisherId íntegro para checagem anti-duplicidade na mesma semana', () => {
    const part = buildWorkbookPart({
        id: 'p-pres',
        weekId: requestedWeek,
        date: requestedWeek,
        tipoParte: 'Presidente',
        modalidade: 'Presidência',
        tituloParte: 'Presidente',
    });
    const record = buildSyntheticHistoryRecord(part, { id: '23', name: 'Edmardo José Queiroz' });
    assert.equal(record.resolvedPublisherId, '23');
    assert.equal(record.resolvedPublisherName, 'Edmardo José Queiroz');
    assert.equal(record.weekId, requestedWeek);
});

test('findSanityCheckInvalidPartIds (Fase 0.5 / M-14): invalida par pré-preenchido de menor restrito com terceiro e preserva par com responsável', () => {
    const basePub = {
        funcao: null,
        gender: 'sister' as const,
        condition: 'Publicador' as const,
        phone: '',
        isBaptized: false,
        isServing: true,
        isHelperOnly: false,
        isNotQualified: false,
        requestedNoParticipation: false,
        isIndefinitelyPaused: false,
        canPairWithFamily: true,
        privileges: {
            canGiveTalks: false,
            canConductCBS: false,
            canReadCBS: false,
            canPray: false,
            canPreside: false,
            canGiveStudentTalks: false,
        },
        privilegesBySection: {
            canParticipateInTreasures: false,
            canParticipateInMinistry: true,
            canParticipateInLife: false,
        },
        availability: { mode: 'always' as const, exceptionDates: [], availableDates: [] },
        aliases: [],
    };

    const minor: Publisher = {
        ...basePub,
        id: 'pub-minor',
        name: 'Sofia Ficticia',
        ageGroup: 'Jovem',
        canPairWithNonParent: false,
        parentIds: ['pub-mom'],
    };
    const mom: Publisher = {
        ...basePub,
        id: 'pub-mom',
        name: 'Lucia Mae',
        ageGroup: 'Adulto',
        canPairWithNonParent: true,
        parentIds: [],
    };
    const outsider: Publisher = {
        ...basePub,
        id: 'pub-out',
        name: 'Helena Terceira',
        ageGroup: 'Adulto',
        canPairWithNonParent: true,
        parentIds: [],
    };

    // Par inválido: menor restrita como Titular + terceira como Ajudante
    const badTitular = buildWorkbookPart({
        id: 'p-bad-tit',
        weekId: '2027-01-18',
        date: '2027-01-18',
        section: 'Faça Seu Melhor no Ministério',
        tipoParte: 'Iniciando Conversas',
        modalidade: 'Demonstração',
        tituloParte: '4. Iniciando conversas',
        seq: 4,
        funcao: 'Titular',
        status: WorkbookStatus.PROPOSTA,
        resolvedPublisherId: 'pub-minor',
        resolvedPublisherName: 'Sofia Nome Antigo', // valida resolução ID-first
    });
    const badHelper = buildWorkbookPart({
        id: 'p-bad-ajud',
        weekId: '2027-01-18',
        date: '2027-01-18',
        section: 'Faça Seu Melhor no Ministério',
        tipoParte: 'Iniciando Conversas (Ajudante)',
        modalidade: 'Demonstração',
        tituloParte: '4. Iniciando conversas - Ajudante',
        seq: 5,
        funcao: 'Ajudante',
        status: WorkbookStatus.PROPOSTA,
        resolvedPublisherId: 'pub-out',
        resolvedPublisherName: 'Helena Terceira',
    });

    // Par válido na semana seguinte: menor restrita como Titular + mãe como Ajudante
    const goodTitular = buildWorkbookPart({
        ...badTitular,
        id: 'p-good-tit',
        weekId: '2027-01-25',
        date: '2027-01-25',
        resolvedPublisherName: 'Sofia Ficticia',
    });
    const goodHelper = buildWorkbookPart({
        ...badHelper,
        id: 'p-good-ajud',
        weekId: '2027-01-25',
        date: '2027-01-25',
        resolvedPublisherId: 'pub-mom',
        resolvedPublisherName: 'Lucia Mae',
    });

    const allParts = [badTitular, badHelper, goodTitular, goodHelper];
    const invalidIds = findSanityCheckInvalidPartIds(
        allParts,
        weekId => allParts.filter(p => p.weekId === weekId),
        [minor, mom, outsider],
    );

    assert.equal(invalidIds.has('p-bad-tit'), true);
    assert.equal(invalidIds.has('p-bad-ajud'), true);
    assert.equal(invalidIds.has('p-good-tit'), false);
    assert.equal(invalidIds.has('p-good-ajud'), false);
});
