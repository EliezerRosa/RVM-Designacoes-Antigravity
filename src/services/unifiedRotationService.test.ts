import test from 'node:test';
import assert from 'node:assert/strict';
import {
    calculateScore,
    getMostRecentFSMRole,
    getProximityDistanceFactor,
    getProximityPartWeight,
    getRankedCandidates,
    isMainPart,
    isMidweekPresidentPart,
    isStatPart,
    isWeekendPartType,
    normPartType,
    wasRecentlyPairedWith,
} from './unifiedRotationService';
import { getGlobalHistoryStats } from './historyIndexService';
import { getParticipationCategory } from './cooldownService';
import type { Publisher, HistoryRecord } from '../types';

// ---------- Helpers ----------
function mkPub(id: string, name: string): Publisher {
    return {
        id,
        name,
        gender: 'brother' as any,
        condition: 'Ancião' as any,
        funcao: 'Ancião' as any,
        phone: '',
        isBaptized: true,
        isServing: true,
        ageGroup: 'Adulto' as any,
        parentIds: [],
        isHelperOnly: false,
        canPairWithNonParent: true,
        privileges: {} as any,
        privilegesBySection: {} as any,
        availability: {} as any,
        aliases: [],
    };
}

function mkHist(opts: {
    name: string;
    date: string;            // YYYY-MM-DD
    weekId: string;          // YYYY-MM-DD (segunda-feira)
    tipoParte: string;
    section?: string;
}): HistoryRecord {
    return {
        id: `${opts.name}-${opts.date}-${opts.tipoParte}`,
        weekId: opts.weekId,
        weekDisplay: opts.weekId,
        date: opts.date,
        section: opts.section || '',
        tipoParte: opts.tipoParte,
        modalidade: opts.tipoParte,
        tituloParte: opts.tipoParte,
        descricaoParte: '',
        detalhesParte: '',
        seq: 1,
        funcao: 'Titular',
        duracao: 0,
        horaInicio: '',
        horaFim: '',
        rawPublisherName: opts.name,
        resolvedPublisherName: opts.name,
        status: 'approved' as any,
        importSource: 'Manual',
        importBatchId: 'test',
        createdAt: '2026-01-01T00:00:00Z',
    };
}

// ---------- Cenário do bug reportado (print do usuário) ----------
// Semana alvo: 2026-05-11 (Presidente)
// Marcus Vinícius é o designado e aparece em ambos: lista do Agente (1580) e card (3100/118).
// Reproduzimos: histórico geral suficiente para gerar penalty + uma participação como Presidente
// já gravada NA PRÓPRIA semana (loop de auto-influência).

const TARGET_WEEK = '2026-05-11';
const TARGET_DATE = new Date(TARGET_WEEK + 'T12:00:00');
const PART_TYPE = 'Presidente';

const marcus = mkPub('p-marcus', 'Marcus Vinícius');
const eliezer = mkPub('p-eliezer', 'Eliezer Rosa');
const emerson = mkPub('p-emerson', 'Emerson França');

// Histórico geral nos últimos 3 meses para Marcus (penalidade de frequência)
// + uma participação como "Presidente" cravada NA semana corrente (simula o loop)
const history: HistoryRecord[] = [
    // Semana corrente — designação do próprio Marcus como Presidente (loop)
    mkHist({ name: 'Marcus Vinícius', date: TARGET_WEEK, weekId: TARGET_WEEK, tipoParte: 'Presidente' }),
    // Frequência recente (últimas ~12 semanas) — não é Presidente, mas conta para freq
    mkHist({ name: 'Marcus Vinícius', date: '2026-04-13', weekId: '2026-04-13', tipoParte: 'Joias espirituais' }),
    mkHist({ name: 'Marcus Vinícius', date: '2026-03-30', weekId: '2026-03-30', tipoParte: 'Discurso' }),
    mkHist({ name: 'Marcus Vinícius', date: '2026-03-16', weekId: '2026-03-16', tipoParte: 'Joias espirituais' }),
    // Última vez como Presidente — bem antiga (gera timeBonus alto se não filtrar)
    mkHist({ name: 'Marcus Vinícius', date: '2025-08-04', weekId: '2025-08-04', tipoParte: 'Presidente' }),
    // Outros candidatos sem histórico recente (controle)
    mkHist({ name: 'Eliezer Rosa', date: '2025-10-06', weekId: '2025-10-06', tipoParte: 'Presidente' }),
    mkHist({ name: 'Emerson França', date: '2025-09-22', weekId: '2025-09-22', tipoParte: 'Presidente' }),
];

test('PROTEÇÃO: mesmo sem pré-filtrar a semana corrente, calculateScore com TARGET_DATE descarta a própria data e evita o loop', () => {
    // Com a proteção interna (h.date < refDateStrForFilter), o motor descarta automaticamente a designação da própria TARGET_DATE
    const scoreLoop = calculateScore(marcus, PART_TYPE, history, TARGET_DATE);
    assert.ok(scoreLoop.weeksSinceLast >= 35 && scoreLoop.weeksSinceLast <= 45, 'weeksSinceLast protegido contra loop');
});

test('FIX: filtrando a semana corrente, weeksSinceLast reflete realidade', () => {
    const historyFiltered = history.filter(h => h.weekId !== TARGET_WEEK);
    const scoreFixed = calculateScore(marcus, PART_TYPE, historyFiltered, TARGET_DATE);
    // Última vez como Presidente foi 2025-08-04 → ~40 semanas antes de 2026-05-11
    assert.ok(scoreFixed.weeksSinceLast >= 35 && scoreFixed.weeksSinceLast <= 45,
        `esperado ~40 semanas, obtido ${scoreFixed.weeksSinceLast}`);
    assert.equal(scoreFixed.details.recentCount, 3, '3 partes na janela ±12 semanas');
});

test('CONSISTÊNCIA: getRankedCandidates com referenceDate produz mesmas chaves que calculateScore direto', () => {
    const historyFiltered = history.filter(h => h.weekId !== TARGET_WEEK);
    const ranked = getRankedCandidates(
        [marcus, eliezer, emerson],
        PART_TYPE,
        historyFiltered,
        undefined,
        TARGET_DATE,
    );
    const direct = calculateScore(marcus, PART_TYPE, historyFiltered, TARGET_DATE);
    const rankedMarcus = ranked.find(r => r.publisher.id === marcus.id)!;
    assert.equal(rankedMarcus.scoreData.explanation, direct.explanation,
        'lista do agente DEVE bater com o card de detalhes');
});

test('REGRESSÃO: getRankedCandidates SEM referenceDate (default = hoje) diverge do card', () => {
    // Simula o bug original: agente não passava referenceDate → calculateScore usava new Date()
    const rankedAgentOld = getRankedCandidates(
        [marcus, eliezer, emerson],
        PART_TYPE,
        history,           // SEM filtrar
        undefined,
        undefined,         // SEM referenceDate (= bug)
    );
    const cardScore = calculateScore(
        marcus,
        PART_TYPE,
        history.filter(h => h.weekId !== TARGET_WEEK),
        TARGET_DATE,
    );
    const agentMarcus = rankedAgentOld.find(r => r.publisher.id === marcus.id)!;
    assert.notEqual(agentMarcus.scoreData.explanation, cardScore.explanation,
        'reproduz a inconsistência observada no print');
});

test('CONSISTÊNCIA TOTAL após fix: agente e card produzem mesma decomposição para o designado', () => {
    const historyFiltered = history.filter(h => h.weekId !== TARGET_WEEK);
    const agentRanked = getRankedCandidates(
        [marcus, eliezer, emerson],
        PART_TYPE,
        historyFiltered,
        undefined,
        TARGET_DATE,
    );
    const cardScore = calculateScore(marcus, PART_TYPE, historyFiltered, TARGET_DATE);
    const agentMarcus = agentRanked.find(r => r.publisher.id === marcus.id)!;
    assert.equal(agentMarcus.scoreData.explanation, cardScore.explanation);
    assert.equal(agentMarcus.scoreData.weeksSinceLast, cardScore.weeksSinceLast);
    assert.equal(agentMarcus.scoreData.details.recentCount, cardScore.details.recentCount);
    assert.equal(agentMarcus.scoreData.details.proximityCost, cardScore.details.proximityCost);
});

// ---------- Gate duro: NÃO repetir a MESMA parte na janela de proximidade (±4 sem, simétrico) ----------

test('SAME-PART GATE: mesma parte 3 semanas ANTES dentro da janela → samePartConflict=true', () => {
    // Israel presidiu 01/06; alvo 22/06 (3 sem) → dentro de ±4 → conflito.
    const ref = new Date('2026-06-22T12:00:00');
    const hist: HistoryRecord[] = [
        mkHist({ name: 'Israel Vieira', date: '2026-06-01', weekId: '2026-06-01', tipoParte: 'Presidente' }),
    ];
    const sd = calculateScore(mkPub('p-israel', 'Israel Vieira'), 'Presidente', hist, ref);
    assert.equal(sd.details.samePartConflict, true, 'deve marcar conflito de mesma parte na janela');
    assert.equal(sd.details.samePartConflictDate, '2026-06-01');
});

test('SAME-PART GATE: mesma parte 2 semanas DEPOIS (futuro) também conta (simétrico)', () => {
    const ref = new Date('2026-06-22T12:00:00');
    const hist: HistoryRecord[] = [
        mkHist({ name: 'Israel Vieira', date: '2026-07-06', weekId: '2026-07-06', tipoParte: 'Presidente' }),
    ];
    const sd = calculateScore(mkPub('p-israel', 'Israel Vieira'), 'Presidente', hist, ref);
    assert.equal(sd.details.samePartConflict, true, 'janela é simétrica: futuro dentro de ±4 conta');
});

test('SAME-PART GATE: mesma parte FORA da janela (6 semanas) → sem conflito', () => {
    const ref = new Date('2026-06-22T12:00:00');
    const hist: HistoryRecord[] = [
        mkHist({ name: 'Israel Vieira', date: '2026-05-11', weekId: '2026-05-11', tipoParte: 'Presidente' }),
    ];
    const sd = calculateScore(mkPub('p-israel', 'Israel Vieira'), 'Presidente', hist, ref);
    assert.equal(sd.details.samePartConflict, false, '6 semanas está fora de ±4 → sem conflito');
});

test('SAME-PART GATE: parte DIFERENTE na janela NÃO dispara o gate (é só proximidade mole)', () => {
    const ref = new Date('2026-06-22T12:00:00');
    const hist: HistoryRecord[] = [
        // Parte diferente (Vida Cristã) 1 semana antes — conta para proximityCost, NÃO para o gate.
        mkHist({ name: 'Diego Resmann', date: '2026-06-15', weekId: '2026-06-15', tipoParte: 'Parte Vida Cristã' }),
    ];
    const sd = calculateScore(mkPub('p-diego', 'Diego Resmann'), 'Presidente', hist, ref);
    assert.equal(sd.details.samePartConflict, false, 'parte diferente não dispara gate de mesma-parte');
    assert.ok(sd.details.proximityCost > 0, 'mas continua pagando proximidade mole (part-agnóstica)');
});

test('FSM: titular de demonstração conta como "mesma parte" para o tipo canônico Parte de Estudante', () => {
    const ref = new Date('2026-06-22T12:00:00');
    const hist: HistoryRecord[] = [
        { ...mkHist({ name: 'Ana', date: '2026-06-08', weekId: '2026-06-08', tipoParte: 'Iniciando Conversas' }), modalidade: 'Demonstração' },
    ];
    const sd = calculateScore(mkPub('p-ana', 'Ana'), 'Parte de Estudante', hist, ref);
    assert.equal(sd.weeksSinceLast, 2, 'timeBonus deve enxergar a demo como titular há 2 semanas (antes: 52)');
    assert.equal(sd.details.samePartConflict, true, 'demo em ±4 semanas dispara o gate de mesma-parte');

    const sdOther = calculateScore(mkPub('p-ana', 'Ana'), 'Discurso Tesouros', hist, ref);
    assert.equal(sdOther.details.samePartConflict, false, 'para outro tipo de parte a demo não é "mesma parte"');
});

// ---------- Gate cruzado de Alta Visibilidade (Presidente ↔ Dirigente EBC em ±3 semanas) ----------

test('ALTA VISIBILIDADE: Presidente 1 semana ANTES de Dirigente EBC dispara highVisibilityConflict (simétrico)', () => {
    const renato = mkPub('p-renato', 'Renato Oliveira');
    const hist: HistoryRecord[] = [
        mkHist({ name: 'Renato Oliveira', date: '2026-11-30', weekId: '2026-11-30', tipoParte: 'Presidente' }),
    ];
    const sd = calculateScore(renato, 'Dirigente EBC', hist, new Date('2026-12-07T12:00:00'));
    assert.equal(sd.details.highVisibilityConflict, true);
    assert.equal(sd.details.highVisibilityConflictDate, '2026-11-30');
    assert.equal(sd.details.highVisibilityConflictPart, 'Presidente');
    assert.equal(sd.details.samePartConflict, false, 'não deve duplicar samePartConflict');
});

test('ALTA VISIBILIDADE: Dirigente EBC 2 semanas DEPOIS (futuro) de Presidente também dispara conflito cruzado', () => {
    const elder = mkPub('p-elder', 'Ancião Futuro');
    const hist: HistoryRecord[] = [
        mkHist({ name: 'Ancião Futuro', date: '2026-12-21', weekId: '2026-12-21', tipoParte: 'Dirigente do EBC' }),
    ];
    const sd = calculateScore(elder, 'Presidente', hist, new Date('2026-12-07T12:00:00'));
    assert.equal(sd.details.highVisibilityConflict, true);
    assert.equal(sd.details.highVisibilityConflictDate, '2026-12-21');
    assert.equal(sd.details.samePartConflict, false);
});

test('ALTA VISIBILIDADE: fora da janela (±3 sem → 4 sem de distância) ou parte comum não dispara conflito', () => {
    const elder = mkPub('p-elder', 'Ancião Livre');
    const histFar: HistoryRecord[] = [
        mkHist({ name: 'Ancião Livre', date: '2026-11-09', weekId: '2026-11-09', tipoParte: 'Presidente' }),
    ];
    const sdFar = calculateScore(elder, 'Dirigente EBC', histFar, new Date('2026-12-07T12:00:00'));
    assert.equal(sdFar.details.highVisibilityConflict, false, '4 semanas está fora do raio ±3 de alta visibilidade');

    const histCommon: HistoryRecord[] = [
        mkHist({ name: 'Ancião Livre', date: '2026-11-30', weekId: '2026-11-30', tipoParte: 'Joias Espirituais' }),
    ];
    const sdCommon = calculateScore(elder, 'Dirigente EBC', histCommon, new Date('2026-12-07T12:00:00'));
    assert.equal(sdCommon.details.highVisibilityConflict, false, 'Joias Espirituais não é papel de alta visibilidade');

    const histSame: HistoryRecord[] = [
        mkHist({ name: 'Ancião Livre', date: '2026-11-30', weekId: '2026-11-30', tipoParte: 'Presidente' }),
    ];
    const sdSame = calculateScore(elder, 'Presidente', histSame, new Date('2026-12-14T12:00:00'));
    assert.equal(sdSame.details.samePartConflict, true);
    assert.equal(sdSame.details.highVisibilityConflict, false, 'mesma parte fica em samePartConflict sem duplicar');
});

test('NÍVEL 1 — normPartType unifica acentos e preposições (Parte Vida Cristã === Parte na Vida Cristã)', () => {
    assert.equal(normPartType('Parte Vida Cristã'), normPartType('Parte na Vida Cristã'));
    assert.equal(normPartType('Discurso Tesouros'), normPartType('Discurso na Tesouros'));
    assert.equal(normPartType('Jóias Espirituais'), normPartType('Joias Espirituais'));
    assert.equal(normPartType('Dirigente EBC'), normPartType('Dirigente do EBC'));
});

test('NÍVEL 1 — getMostRecentFSMRole e wasRecentlyPairedWith operam ID-first e casam seq consecutivo (N e N+1)', () => {
    const ref = new Date('2026-12-21T12:00:00');
    const hist: HistoryRecord[] = [
        {
            ...mkHist({ name: 'Titular Antigo', date: '2026-12-07', weekId: '2026-12-07', tipoParte: 'Iniciando Conversas' }),
            resolvedPublisherId: 'p-tit',
            modalidade: 'Demonstração',
            funcao: 'Titular',
            seq: 9,
            tituloParte: '4. Iniciando conversas',
        },
        {
            ...mkHist({ name: 'Ajudante Antigo', date: '2026-12-07', weekId: '2026-12-07', tipoParte: 'Iniciando Conversas (Ajudante)' }),
            resolvedPublisherId: 'p-aj',
            modalidade: 'Demonstração',
            funcao: 'Ajudante',
            seq: 10,
            tituloParte: '4. Iniciando conversas - Ajudante',
        },
    ];

    assert.equal(
        getMostRecentFSMRole('Ajudante Novo', hist, ref, 4, 'p-aj'),
        'Ajudante',
        'Q2 deve localizar papel anterior por ID mesmo após renomeação'
    );
    assert.equal(
        wasRecentlyPairedWith('Ajudante Novo', 'Titular Novo', hist, ref, 4, 'p-aj', 'p-tit'),
        true,
        'Q3 deve localizar par recente por ID mesmo com Titular em seq=9 e Ajudante em seq=10'
    );
});

test('NÍVEL 1 — getRankedCandidates desempates 4 e 5 usam ID-first contra histórico com nome antigo ou espaço final', () => {
    const renomeado = { ...mkPub('79', 'Ágatha Silva'), aliases: ['Ágatha do Nascimento'] };
    const poucoUsado = mkPub('843', 'Elisa Oliveira');
    const hist: HistoryRecord[] = [
        { ...mkHist({ name: 'Ágatha do Nascimento', date: '2026-09-28', weekId: '2026-09-28', tipoParte: 'Iniciando Conversas' }), resolvedPublisherId: '79', modalidade: 'Demonstração' },
        { ...mkHist({ name: 'Ágatha do Nascimento', date: '2026-08-10', weekId: '2026-08-10', tipoParte: 'Iniciando Conversas' }), resolvedPublisherId: '79', modalidade: 'Demonstração' },
        { ...mkHist({ name: 'Elisa Oliveira ', date: '2026-06-15', weekId: '2026-06-15', tipoParte: 'Iniciando Conversas' }), resolvedPublisherId: '843', modalidade: 'Demonstração' },
    ];

    const ranked = getRankedCandidates([renomeado, poucoUsado], 'Parte de Estudante', hist, undefined, new Date('2027-01-25T12:00:00'));
    assert.equal(ranked[0].publisher.id, '843', 'Desempate 4/5 por ID reconhece histórico renomeado e promove quem está há mais tempo sem parte');
});

test('PRESIDENTE FDS: isolado de samePartConflict e highVisibilityConflict da RVM, mantendo peso próprio (0.65) na proximidade', () => {
    assert.equal(isWeekendPartType('Presidente FDS', 'Fim de Semana'), true);
    assert.equal(isMidweekPresidentPart('Presidente FDS', 'Fim de Semana'), false);
    assert.equal(isMidweekPresidentPart('Presidente', 'Início da Reunião'), true);

    const renato = mkPub('19', 'Renato Oliveira');
    const hist: HistoryRecord[] = [
        {
            ...mkHist({ name: 'Renato Oliveira', date: '2026-12-06', weekId: '2026-11-30', tipoParte: 'Presidente FDS' }),
            resolvedPublisherId: '19',
            section: 'Fim de Semana',
        },
    ];
    const ref = new Date('2026-12-14T12:00:00');
    const sdPres = calculateScore(renato, 'Presidente', hist, ref);
    assert.equal(sdPres.details.samePartConflict, false, 'Presidente FDS não dispara samePartConflict para Presidente RVM');
    assert.equal(sdPres.weeksSinceLast, 52, 'Presidente FDS não zera weeksSinceLast de Presidente RVM');
    assert.ok(sdPres.details.proximityCost > 0, 'Presidente FDS continua contribuindo com peso próprio na proximidade geral');

    const sdEbc = calculateScore(renato, 'Dirigente EBC', hist, ref);
    assert.equal(sdEbc.details.highVisibilityConflict, false, 'Presidente FDS não dispara gate M-13 (Presidente RVM ↔ Dirigente EBC)');
});

test('AJUSTE FINO PROXIMITY (2026-12-10.01): pesos por classe, curva convexa, multiplicador 1.5x mesma parte e dedup semanal', () => {
    assert.equal(getProximityPartWeight('Presidente', 'Titular', 'Início da Reunião'), 1.5);
    assert.equal(getProximityPartWeight('Dirigente EBC', 'Titular', 'Nossa Vida Cristã'), 1.5);
    assert.equal(getProximityPartWeight('Discurso Público', 'Titular', 'Fim de Semana'), 1.5);
    assert.equal(getProximityPartWeight('Discurso Tesouros', 'Titular', 'Tesouros da Palavra de Deus'), 1.0);
    assert.equal(getProximityPartWeight('Joias Espirituais', 'Titular', 'Tesouros da Palavra de Deus'), 0.65);
    assert.equal(getProximityPartWeight('Presidente FDS', 'Titular', 'Fim de Semana'), 0.65);
    assert.equal(getProximityPartWeight('Evento Especial', 'Titular', 'Nossa Vida Cristã'), 0.5);
    assert.equal(getProximityPartWeight('Oração Final', 'Titular', 'Final da Reunião'), 0);

    assert.equal(getProximityDistanceFactor(1, 4), 1.0);
    assert.equal(getProximityDistanceFactor(2, 4), 0.45);
    assert.equal(getProximityDistanceFactor(3, 4), 0.20);
    assert.equal(getProximityDistanceFactor(4, 4), 0);

    // Deduplicação semanal: Presidente + Evento Especial (Boletim CG) na mesma semana 30/11 cobra só max(Presidente), não dobra
    const ref = new Date('2026-12-14T12:00:00');
    const renato = mkPub('19', 'Renato Oliveira');
    const histDuasNaMesmaSemana: HistoryRecord[] = [
        { ...mkHist({ name: 'Renato Oliveira', date: '2026-11-30', weekId: '2026-11-30', tipoParte: 'Presidente' }), resolvedPublisherId: '19' },
        { ...mkHist({ name: 'Renato Oliveira', date: '2026-11-30', weekId: '2026-11-30', tipoParte: 'Evento Especial' }), resolvedPublisherId: '19' },
        { ...mkHist({ name: 'Renato Oliveira', date: '2026-12-28', weekId: '2026-12-28', tipoParte: 'Joias Espirituais' }), resolvedPublisherId: '19' },
    ];
    const sdRenato = calculateScore(renato, 'Presidente', histDuasNaMesmaSemana, ref);
    // 30/11 (-2s): max(1.5 * 0.45 * 1.5 = 1.0125, 0.5 * 0.45 = 0.225) = 1.0125
    // 28/12 (+2s): 0.65 * 0.45 = 0.2925 → total = 1.305
    assert.equal(sdRenato.details.proximityCost, 1.305);

    const eliezer = mkPub('3', 'Eliezer Josias Rosa');
    const histEliezer: HistoryRecord[] = [
        { ...mkHist({ name: 'Eliezer Josias Rosa', date: '2026-11-23', weekId: '2026-11-23', tipoParte: 'Joias Espirituais' }), resolvedPublisherId: '3' },
        { ...mkHist({ name: 'Eliezer Josias Rosa', date: '2026-12-07', weekId: '2026-12-07', tipoParte: 'Presidente' }), resolvedPublisherId: '3' },
        { ...mkHist({ name: 'Eliezer Josias Rosa', date: '2026-12-28', weekId: '2026-12-28', tipoParte: 'Discurso Tesouros' }), resolvedPublisherId: '3' },
        { ...mkHist({ name: 'Eliezer Josias Rosa', date: '2027-01-04', weekId: '2027-01-04', tipoParte: 'Dirigente EBC' }), resolvedPublisherId: '3' },
    ];
    const sdEliezer = calculateScore(eliezer, 'Presidente', histEliezer, ref);
    // 23/11 (-3s): 0.65 * 0.20 = 0.13
    // 07/12 (-1s): 1.5 * 1.00 * 1.5 = 2.25
    // 28/12 (+2s): 1.0 * 0.45 = 0.45
    // 04/01 (+3s): 1.5 * 0.20 = 0.30 → total = 3.13
    assert.equal(sdEliezer.details.proximityCost, 3.13);
    assert.ok(sdRenato.details.proximityCost < sdEliezer.details.proximityCost, 'Renato deve ter proximidade muito menor que Eliezer');
});

test('Dirigente de A Sentinela (Opção C — apenas informativo): peso 0.00 e impacto estritamente zero no motor e cooldown', () => {
    assert.equal(isMainPart('Dirigente de A Sentinela'), false);
    assert.equal(isStatPart('Dirigente de A Sentinela'), false);
    assert.equal(getProximityPartWeight('Dirigente de A Sentinela', 'Titular', 'Fim de Semana'), 0);
    assert.equal(getParticipationCategory('Dirigente de A Sentinela'), 'IGNORED');

    // Dirigente EBC continua sendo parte normal de alta visibilidade (1.50) — sem falso positivo
    assert.equal(isMainPart('Dirigente EBC'), true);
    assert.equal(isStatPart('Dirigente EBC'), true);
    assert.equal(getProximityPartWeight('Dirigente EBC', 'Titular', 'Nossa Vida Cristã'), 1.5);

    const ref = new Date('2026-12-14T12:00:00');
    const pubA = mkPub('10', 'Ancião Dirigente Fixo');
    const pubB = mkPub('20', 'Ancião Outro');
    const dasOnlyHistory: HistoryRecord[] = [
        { ...mkHist({ name: 'Ancião Dirigente Fixo', date: '2026-12-06', weekId: '2026-11-30', tipoParte: 'Dirigente de A Sentinela', section: 'Fim de Semana' }), resolvedPublisherId: '10' },
        { ...mkHist({ name: 'Ancião Dirigente Fixo', date: '2026-12-13', weekId: '2026-12-07', tipoParte: 'Dirigente de A Sentinela', section: 'Fim de Semana' }), resolvedPublisherId: '10' },
        { ...mkHist({ name: 'Ancião Dirigente Fixo', date: '2026-12-20', weekId: '2026-12-14', tipoParte: 'Dirigente de A Sentinela', section: 'Fim de Semana' }), resolvedPublisherId: '10' },
    ];

    const scoreWithDas = calculateScore(pubA, 'Discurso Tesouros', dasOnlyHistory, ref);
    const scoreEmpty = calculateScore(pubA, 'Discurso Tesouros', [], ref);
    assert.equal(scoreWithDas.details.proximityCost, 0);
    assert.equal(scoreWithDas.details.recentCount, 0);
    assert.equal(scoreWithDas.details.samePartConflict, false);
    assert.equal(scoreWithDas.details.highVisibilityConflict, false);
    assert.equal(scoreWithDas.weeksSinceLast, scoreEmpty.weeksSinceLast);

    const globalStats = getGlobalHistoryStats(dasOnlyHistory, '2026-12-14', new Date('2025-12-14').getTime());
    assert.equal(globalStats.lastAnyDateById.get('10'), undefined);
    assert.equal(globalStats.totalCountById.get('10'), undefined);

    const ranked = getRankedCandidates([pubA, pubB], 'Discurso Tesouros', dasOnlyHistory, undefined, ref);
    assert.equal(ranked[0].publisher.id, '10');
});


test('same-part proximity evidence comes from the exact motor gate, including future occurrences', () => {
    const pub = mkPub('p-alert', 'Candidato Teste');
    const dates = ['2026-05-04', '2026-05-18', '2026-06-08', '2026-06-15'];
    const rows = dates.map(date => mkHist({ name: pub.name, date, weekId: date, tipoParte: 'Joias espirituais' }));
    const unrelated = mkHist({ name: pub.name, date: '2026-05-25', weekId: '2026-05-25', tipoParte: 'Presidente' });
    const wrongId = { ...rows[0], id: 'other', resolvedPublisherId: 'p-other' };
    const score = calculateScore(pub, 'Joias Espirituais', [...rows, unrelated, wrongId], TARGET_DATE);
    assert.equal(score.details.samePartConflict, true);
    assert.deepEqual(score.details.samePartConflicts?.map(entry => entry.date).sort(), dates.slice(0, 3));
    assert.equal(score.details.samePartConflicts?.some(entry => entry.partId === 'other'), false);
    assert.equal(calculateScore(pub, 'Joias Espirituais', [unrelated], TARGET_DATE).details.samePartConflicts?.length, 0);
});
