import test from 'node:test';
import assert from 'node:assert/strict';
import type { Publisher, WorkbookPart, HistoryRecord } from '../types';
import { HistoryStatus } from '../types';
import { buildWeekHorizon, formatCompactHorizonBlocks } from './weekHorizonService';
import type { AvAssignment } from './avScheduleService';

const pub: Publisher = {
    id: 'pub-20',
    name: 'Emerson Souza',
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
    privileges: {
        canGiveTalks: true,
        canGiveStudentTalks: false,
        canConductCBS: true,
        canReadCBS: true,
        canPray: true,
        canPreside: true,
    },
    privilegesBySection: {
        canParticipateInTreasures: true,
        canParticipateInMinistry: true,
        canParticipateInLife: true,
    },
    availability: { mode: 'always', exceptionDates: [], availableDates: [] },
    aliases: ['Emerson'],
};

const targetPart: WorkbookPart = {
    id: 'part-target',
    weekId: '2026-12-21',
    weekDisplay: '21-27 Dez',
    date: '2026-12-21',
    section: 'Nossa Vida Cristã',
    tipoParte: 'Parte Vida Cristã',
    modalidade: 'Discurso de Ensino',
    tituloParte: '7. Pense nas consequências',
    descricaoParte: '',
    detalhesParte: '',
    seq: 19,
    funcao: 'Titular',
    duracao: '15 min',
    horaInicio: '20:19',
    horaFim: '20:34',
    rawPublisherName: '',
    status: 'PENDENTE',
    createdAt: '2026-11-01T00:00:00Z',
};

test('weekHorizonService (Opção B) - candidato alternativo: livre 🟩, apoio ⬜, outra sem. 🟦 e repetição 🟨', () => {
    const history: HistoryRecord[] = [
        {
            id: 'h-1',
            weekId: '2026-12-07',
            weekDisplay: '07-13 Dez',
            date: '2026-12-07',
            section: 'Tesouros',
            tipoParte: 'Discurso Tesouros',
            modalidade: 'Discurso de Ensino',
            tituloParte: '1. Tema',
            descricaoParte: '',
            detalhesParte: '',
            seq: 5,
            funcao: 'Titular',
            duracao: 10,
            horaInicio: '',
            horaFim: '',
            rawPublisherName: 'Emerson',
            resolvedPublisherName: 'Emerson',
            resolvedPublisherId: 'pub-20',
            status: HistoryStatus.APPROVED,
            importSource: 'AUTO_INJECTED',
            importBatchId: '',
            createdAt: '',
        },
        {
            id: 'h-2',
            weekId: '2026-12-28',
            weekDisplay: '28 Dez',
            date: '2026-12-28',
            section: 'Nossa Vida Cristã',
            tipoParte: 'Parte na Vida Cristã',
            modalidade: 'Discurso de Ensino',
            tituloParte: '7. Salve a si mesmo',
            descricaoParte: '',
            detalhesParte: '',
            seq: 19,
            funcao: 'Titular',
            duracao: 15,
            horaInicio: '',
            horaFim: '',
            rawPublisherName: 'Emerson Souza',
            resolvedPublisherName: 'Emerson Souza',
            resolvedPublisherId: 'pub-20',
            status: HistoryStatus.APPROVED,
            importSource: 'AUTO_INJECTED',
            importBatchId: '',
            createdAt: '',
        },
    ];

    const av: AvAssignment[] = [
        {
            id: 'av-1',
            publisher_id: 'pub-20',
            date: '2026-12-21',
            type: 'attendant',
            label: 'Indicador Auditório',
            slot: 0,
            absorptionLevel: 2,
        },
    ];

    const cells = buildWeekHorizon(targetPart, pub, history, av);
    assert.equal(cells.length, 7);
    assert.equal(cells[0].kind, 'free');       // 30/11 (-3)
    assert.equal(cells[1].kind, 'rvm_other');  // 07/12 (-2) Discurso Tesouros
    assert.equal(cells[2].kind, 'free');       // 14/12 (-1)
    assert.equal(cells[3].kind, 'mechanical'); // 21/12 (0 alvo) Indicador
    assert.equal(cells[3].isTargetWeek, true);
    assert.equal(cells[3].isCurrentSlotAssignee, false);
    assert.equal(cells[3].badgeText, 'AP2');
    assert.equal(cells[4].kind, 'same_part');  // 28/12 (+1) Parte na Vida Cristã (normalizado === Parte Vida Cristã)
    assert.equal(cells[4].badgeText, 'REPET.');
    assert.equal(cells[5].kind, 'free');       // 04/01 (+2)
    assert.equal(cells[6].kind, 'free');       // 11/01 (+3)

    assert.equal(formatCompactHorizonBlocks(cells), '🟩🟦🟩[⬜]🟨🟩🟩');
});

test('weekHorizonService (Opção B) - designado atual do slot exibe 🟪 AQUI (com +AP se houver apoio) e 🟥 +1 em conflito na mesma semana', () => {
    const assignedPart: WorkbookPart = {
        ...targetPart,
        resolvedPublisherId: 'pub-20',
        resolvedPublisherName: 'Emerson Souza',
        status: 'DESIGNADA',
    };

    const avSameWeek: AvAssignment[] = [
        {
            id: 'av-mic',
            publisher_id: 'pub-20',
            date: '2026-12-21',
            type: 'mics',
            label: 'Microfone Volante 1',
            slot: 0,
            absorptionLevel: 1,
        },
    ];

    // 1) Designado atual + apoio mecânico no mesmo dia -> 🟪 AQUI + micro-selo +AP1
    const cellsCurrentWithAv = buildWeekHorizon(assignedPart, pub, [], avSameWeek);
    assert.equal(cellsCurrentWithAv[3].kind, 'current_slot');
    assert.equal(cellsCurrentWithAv[3].isCurrentSlotAssignee, true);
    assert.equal(cellsCurrentWithAv[3].badgeText, 'AQUI');
    assert.equal(cellsCurrentWithAv[3].secondaryBadgeText, '+AP1');
    assert.equal(formatCompactHorizonBlocks(cellsCurrentWithAv), '🟩🟩🟩[🟪]🟩🟩🟩');

    // 2) Designado atual + OUTRA parte RVM na mesma semana -> 🟥 +1 com selo AQUI
    const otherSameWeekPart: WorkbookPart = {
        ...targetPart,
        id: 'part-other-same-week',
        section: 'Tesouros da Palavra de Deus',
        tipoParte: 'Discurso Tesouros',
        tituloParte: '1. Tema',
        resolvedPublisherId: 'pub-20',
        resolvedPublisherName: 'Emerson Souza',
        status: 'DESIGNADA',
    };
    const cellsDuplicate = buildWeekHorizon(assignedPart, pub, [], [], [assignedPart, otherSameWeekPart]);
    assert.equal(cellsDuplicate[3].kind, 'same_week_conflict');
    assert.equal(cellsDuplicate[3].isCurrentSlotAssignee, true);
    assert.equal(cellsDuplicate[3].badgeText, '+1');
    assert.equal(cellsDuplicate[3].secondaryBadgeText, 'AQUI');
    assert.equal(formatCompactHorizonBlocks(cellsDuplicate), '🟩🟩🟩[🟥]🟩🟩🟩');

    // 3) Candidato alternativo (NÃO é o atual do slot) que tem outra RVM na mesma semana -> 🟥 +1 sem selo AQUI
    const cellsAltConflict = buildWeekHorizon(targetPart, pub, [], [], [targetPart, otherSameWeekPart]);
    assert.equal(cellsAltConflict[3].kind, 'same_week_conflict');
    assert.equal(cellsAltConflict[3].isCurrentSlotAssignee, false);
    assert.equal(cellsAltConflict[3].badgeText, '+1');
    assert.equal(cellsAltConflict[3].secondaryBadgeText, undefined);
    assert.equal(formatCompactHorizonBlocks(cellsAltConflict), '🟩🟩🟩[🟥]🟩🟩🟩');
});

test('weekHorizonService - indexação O(1) evita congelamento da main thread em 14 linhas x 80 opções x 1300 históricos', () => {
    const pubs: Publisher[] = Array.from({ length: 80 }, (_, i) => ({
        ...pub,
        id: `perf-pub-${i}`,
        name: `Publicador Perf ${i}`,
        aliases: [`Apelido Perf ${i}`],
    }));
    const bigHistory: HistoryRecord[] = Array.from({ length: 1300 }, (_, i) => ({
        id: `perf-h-${i}`,
        weekId: `2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 7)).padStart(2, '0')}`,
        weekDisplay: 'Semana',
        date: '2026-12-07',
        section: 'Nossa Vida Cristã',
        tipoParte: i % 3 === 0 ? 'Parte na Vida Cristã' : 'Discurso Tesouros',
        modalidade: 'Discurso de Ensino',
        tituloParte: `Parte ${i}`,
        descricaoParte: '',
        detalhesParte: '',
        seq: 10,
        funcao: 'Titular',
        duracao: 10,
        horaInicio: '',
        horaFim: '',
        rawPublisherName: `Publicador Perf ${i % 80}`,
        resolvedPublisherName: `Publicador Perf ${i % 80}`,
        resolvedPublisherId: `perf-pub-${i % 80}`,
        status: HistoryStatus.APPROVED,
        importSource: 'AUTO_INJECTED',
        importBatchId: '',
        createdAt: '',
    }));
    const bigAv: AvAssignment[] = Array.from({ length: 124 }, (_, i) => ({
        id: `perf-av-${i}`,
        publisher_id: `perf-pub-${i % 40}`,
        publisher_name: `Publicador Perf ${i % 40}`,
        date: '2026-12-21',
        type: 'attendant',
        label: 'Indicador',
        slot: 1,
        absorptionLevel: 2,
    }));

    const t0 = performance.now();
    let sampleBlocks = '';
    for (let row = 0; row < 14; row++) {
        for (const p of pubs) {
            const cells = buildWeekHorizon(targetPart, p, bigHistory, bigAv, []);
            sampleBlocks = formatCompactHorizonBlocks(cells);
        }
    }
    const elapsedMs = performance.now() - t0;

    assert.ok(sampleBlocks.length > 0);
    assert.ok(elapsedMs < 500, `Esperado < 500ms após indexação O(1), levou ${elapsedMs.toFixed(1)}ms`);
});

test('buildWeekHorizon (Opção C): Dirigente de A Sentinela aparece como info_das/DAS ou +DAS sem gerar conflito vermelho', () => {
    const elder: Publisher = {
        id: 'pub-das',
        name: 'Ancião Dirigente',
        gender: 'brother',
        condition: 'Ancião',
        funcao: 'Ancião',
        phone: '',
        isBaptized: true,
        isServing: true,
        ageGroup: 'Adulto',
        parentIds: [],
        isHelperOnly: false,
        canPairWithNonParent: true,
        privileges: { canGiveTalks: true, canConductCBS: true, canReadCBS: true, canPray: true, canPreside: true },
        privilegesBySection: { canParticipateInTreasures: true, canParticipateInMinistry: true, canParticipateInLife: true },
        availability: { mode: 'always', exceptionDates: [], availableDates: [] },
        aliases: [],
    };
    const targetPart: WorkbookPart = {
        id: 'part-rvm-1',
        weekId: '2026-12-14',
        weekDisplay: '14-20 Dez',
        date: '2026-12-17',
        section: 'Tesouros da Palavra de Deus',
        tipoParte: 'Discurso Tesouros',
        modalidade: 'Discurso de Ensino',
        tituloParte: 'Tesouros',
        descricaoParte: '',
        detalhesParte: '',
        seq: 3,
        funcao: 'Titular',
        duracao: '10',
        horaInicio: '19:30',
        horaFim: '19:40',
        rawPublisherName: '',
        status: 'PROPOSTA',
        createdAt: '',
    };
    const dasHistory: HistoryRecord[] = [
        {
            id: 'hg-wt-conductor-2026-12-14',
            weekId: '2026-12-14',
            weekDisplay: '14-20 Dez',
            date: '2026-12-20',
            section: 'Fim de Semana',
            tipoParte: 'Dirigente de A Sentinela',
            modalidade: 'Discurso de Ensino',
            tituloParte: 'Estudo de A Sentinela',
            descricaoParte: '',
            detalhesParte: '',
            seq: 90,
            funcao: 'Titular',
            duracao: 60,
            horaInicio: '',
            horaFim: '',
            rawPublisherName: 'Ancião Dirigente',
            resolvedPublisherName: 'Ancião Dirigente',
            resolvedPublisherId: 'pub-das',
            status: HistoryStatus.APPROVED,
            importSource: 'AUTO_INJECTED',
            importBatchId: '',
            createdAt: '',
        },
    ];

    // 1. Candidato livre na RVM mas DAS no domingo da semana-alvo → bloco informativo `info_das` (nunca `same_week_conflict`)
    const cellsFree = buildWeekHorizon(targetPart, elder, dasHistory, [], []);
    const targetCellFree = cellsFree.find(c => c.isTargetWeek)!;
    assert.equal(targetCellFree.kind, 'info_das');
    assert.equal(targetCellFree.badgeText, 'DAS');
    assert.ok(targetCellFree.details.some(d => d.includes('Informativo FDS (peso 0)')));
    assert.ok(formatCompactHorizonBlocks(cellsFree).includes('[🔹]'));

    // 2. Quando o ancião é o designado ATUAL do slot RVM e também DAS no domingo → mantém `current_slot` + selo `+DAS`
    const assignedPart: WorkbookPart = {
        ...targetPart,
        resolvedPublisherId: 'pub-das',
        resolvedPublisherName: 'Ancião Dirigente',
    };
    const cellsAssigned = buildWeekHorizon(assignedPart, elder, dasHistory, [], [assignedPart]);
    const targetCellAssigned = cellsAssigned.find(c => c.isTargetWeek)!;
    assert.equal(targetCellAssigned.kind, 'current_slot');
    assert.equal(targetCellAssigned.badgeText, 'AQUI');
    assert.equal(targetCellAssigned.secondaryBadgeText, '+DAS');
});
