import test from 'node:test';
import assert from 'node:assert/strict';
import type { Publisher } from '../types';
import {
    buildChronologicalUpcomingTimeline,
    buildUpcomingAssignmentsSummary,
    classifyMechanicalRole,
    formatUpcomingSummaryMessage,
    isRealUpcomingAssignment,
    shouldTriggerUpcomingSummaryAfterReminder,
    type UpcomingAssignmentItem,
    type UpcomingMechanicalItem,
} from './publisherUpcomingAssignmentsService';

const basePublisher: Publisher = {
    id: 'pub-54',
    name: 'Alexsandro Lopes',
    gender: 'brother',
    condition: 'Servo Ministerial',
    funcao: null,
    phone: '5511999999999',
    isBaptized: true,
    isServing: true,
    ageGroup: 'Adulto',
    parentIds: [],
    isHelperOnly: false,
    canPairWithNonParent: true,
    privileges: {
        canGiveTalks: true,
        canConductCBS: false,
        canReadCBS: true,
        canPray: true,
        canPreside: false,
    },
    privilegesBySection: {
        canParticipateInTreasures: true,
        canParticipateInMinistry: true,
        canParticipateInLife: true,
    },
    availability: { mode: 'always', exceptionDates: [], availableDates: [] },
    aliases: [],
};

test('isRealUpcomingAssignment - descarta partes secundárias/automáticas implícitas do presidente e cânticos', () => {
    // Partes que NÃO devem ser relacionadas no resumo
    assert.equal(isRealUpcomingAssignment('Oração Inicial'), false, 'Oração Inicial deve ser descartada');
    assert.equal(isRealUpcomingAssignment('Oracao Inicial'), false, 'Oracao Inicial sem acento deve ser descartada');
    assert.equal(isRealUpcomingAssignment('Comentários Iniciais'), false, 'Comentários Iniciais deve ser descartado');
    assert.equal(isRealUpcomingAssignment('Comentarios Iniciais'), false, 'Comentarios Iniciais sem acento deve ser descartado');
    assert.equal(isRealUpcomingAssignment('Elogios e Conselhos'), false, 'Elogios e Conselhos deve ser descartado');
    assert.equal(isRealUpcomingAssignment('elogios e conselhos'), false, 'Elogios e conselhos minúsculo deve ser descartado');
    assert.equal(isRealUpcomingAssignment('Comentários Finais'), false, 'Comentários Finais deve ser descartado');
    assert.equal(isRealUpcomingAssignment('Comentarios Finais'), false, 'Comentarios Finais sem acento deve ser descartado');
    assert.equal(isRealUpcomingAssignment('Cântico Inicial'), false, 'Cântico Inicial deve ser descartado');
    assert.equal(isRealUpcomingAssignment('Cântico do Meio'), false, 'Cântico do Meio deve ser descartado');
    assert.equal(isRealUpcomingAssignment('Cântico Final'), false, 'Cântico Final deve ser descartado');
    assert.equal(isRealUpcomingAssignment(''), false, 'Vazio deve ser descartado');
    assert.equal(isRealUpcomingAssignment(null), false, 'Null deve ser descartado');

    // Partes REAIS que DEVEM ser relacionadas
    assert.equal(isRealUpcomingAssignment('Presidente'), true, 'Presidente é a designação principal e deve ser relacionada');
    assert.equal(isRealUpcomingAssignment('Necessidades Locais'), true, 'Necessidades Locais deve ser relacionada');
    assert.equal(isRealUpcomingAssignment('Discurso Tesouros'), true, 'Discurso Tesouros deve ser relacionado');
    assert.equal(isRealUpcomingAssignment('Joias Espirituais'), true, 'Joias Espirituais deve ser relacionada');
    assert.equal(isRealUpcomingAssignment('Leitura da Bíblia'), true, 'Leitura da Bíblia deve ser relacionada');
    assert.equal(isRealUpcomingAssignment('Iniciando Conversas'), true, 'Iniciando Conversas deve ser relacionada');
    assert.equal(isRealUpcomingAssignment('Cultivando o Interesse'), true, 'Cultivando o Interesse deve ser relacionada');
    assert.equal(isRealUpcomingAssignment('Fazendo Discípulos'), true, 'Fazendo Discípulos deve ser relacionada');
    assert.equal(isRealUpcomingAssignment('Explicando Suas Crenças'), true, 'Explicando Suas Crenças deve ser relacionada');
    assert.equal(isRealUpcomingAssignment('Dirigente EBC'), true, 'Dirigente EBC deve ser relacionado');
    assert.equal(isRealUpcomingAssignment('Leitor EBC'), true, 'Leitor EBC deve ser relacionado');
    assert.equal(isRealUpcomingAssignment('Oração Final'), true, 'Oração Final é designação manual para outro varão e deve ser relacionada');
});

test('classifyMechanicalRole classifica funções mecânicas com categorias e ícones distintos', () => {
    assert.equal(classifyMechanicalRole('av_sound', 'Operador de Áudio').category, 'av_sound');
    assert.equal(classifyMechanicalRole('console', 'Áudio / Som').icon, '🎧');
    assert.equal(classifyMechanicalRole('attendants', 'Microfone Volante 1').category, 'mics');
    assert.equal(classifyMechanicalRole('attendants', 'Microfone Volante 1').icon, '🎤');
    assert.equal(classifyMechanicalRole('attendants', 'Indicador Segurança').category, 'security_attendant');
    assert.equal(classifyMechanicalRole('attendants', 'Indicador Segurança').icon, '🛡️');
    assert.equal(classifyMechanicalRole('attendants', 'Indicador Auditório').category, 'attendant');
    assert.equal(classifyMechanicalRole('attendants', 'Indicador Auditório').icon, '🚪');
    assert.equal(classifyMechanicalRole('cleaning', 'Limpeza').category, 'cleaning');
});

test('buildChronologicalUpcomingTimeline intercala RVM e mecânicas em ordem cronológica e destaca visualmente sem conflito', () => {
    const rvm1: UpcomingAssignmentItem = {
        partId: 'p1',
        realPartId: 'p1',
        weekId: '2026-12-07',
        weekDisplay: '7-13 de Dezembro',
        date: '2026-12-07',
        actualDate: '2026-12-10',
        meetingDisplayDate: 'quinta-feira, 10 de dezembro de 2026',
        shortDate: '10/12',
        tipoParte: 'Discurso Tesouros',
        tituloParte: '1. Mantenha a esperança viva',
        funcao: 'Titular',
        sala: 'Salão Principal',
        status: 'DESIGNADA',
        isConfirmed: true,
    };
    const rvm2: UpcomingAssignmentItem = {
        ...rvm1,
        partId: 'p2',
        realPartId: 'p2',
        weekId: '2026-12-21',
        weekDisplay: '21-27 de Dezembro',
        date: '2026-12-21',
        actualDate: '2026-12-24',
        meetingDisplayDate: 'quinta-feira, 24 de dezembro de 2026',
        shortDate: '24/12',
        tipoParte: 'Oração Final',
        tituloParte: undefined,
        status: 'PROPOSTA',
        isConfirmed: false,
    };
    const mechMid: UpcomingMechanicalItem = {
        id: 'm1',
        source: 'schedule_slots',
        scheduleTypeCode: 'av_sound',
        category: 'av_sound',
        roleLabel: 'Operador de Áudio',
        categoryLabel: 'Áudio, Vídeo & Transmissão',
        icon: '🎧',
        rawDate: '2026-12-14',
        actualDate: '2026-12-17',
        meetingDisplayDate: 'quinta-feira, 17 de dezembro de 2026',
        shortDate: '17/12',
    };

    const { timeline, conflictDates } = buildChronologicalUpcomingTimeline([rvm1, rvm2], [mechMid]);
    assert.deepEqual(conflictDates, []);
    assert.deepEqual(
        timeline.map(e => `${e.kind}:${e.actualDate}`),
        ['rvm:2026-12-10', 'mechanical:2026-12-17', 'rvm:2026-12-24']
    );

    const msg = formatUpcomingSummaryMessage({
        publisher: basePublisher,
        rvmAssignments: [rvm1, rvm2],
        mechanicalAssignments: [mechMid],
        timeline,
        conflictDates,
        greeting: 'Boa tarde',
    });

    assert.doesNotMatch(msg, /CONFLITO NO MESMO DIA/);
    assert.match(msg, /1️⃣ \*quinta-feira, 10 de dezembro de 2026\*/);
    assert.match(msg, /📖 \*\[RVM\]\* \*Discurso Tesouros\*/);
    assert.match(msg, /> 🔧 `ESCALA MECÂNICA \/ APOIO` · _quinta-feira, 17 de dezembro de 2026_/);
    assert.match(msg, /> 🎧 \*Operador de Áudio\*/);
    assert.match(msg, /2️⃣ \*quinta-feira, 24 de dezembro de 2026\*/);
    // Linha divisória por dia-parte (3 datas distintas => 3 divisórias)
    assert.equal((msg.match(/────────────────────/g) || []).length, 3, 'Deve renderizar 1 linha divisória por dia-parte distinto');
    // Ordem cronológica garantida no texto final
    assert.ok(msg.indexOf('10 de dezembro') < msg.indexOf('17 de dezembro'));
    assert.ok(msg.indexOf('17 de dezembro') < msg.indexOf('24 de dezembro'));
});

test('buildChronologicalUpcomingTimeline + formatUpcomingSummaryMessage detecta e destaca CONFLITO no mesmo dia de reunião', () => {
    const rvmSameDay: UpcomingAssignmentItem = {
        partId: 'p1',
        realPartId: 'p1',
        weekId: '2026-12-07',
        weekDisplay: '7-13 de Dezembro',
        date: '2026-12-07',
        actualDate: '2026-12-10',
        meetingDisplayDate: 'quinta-feira, 10 de dezembro de 2026',
        shortDate: '10/12',
        tipoParte: 'Discurso Tesouros',
        tituloParte: '1. Tema Teste',
        funcao: 'Titular',
        sala: 'Salão Principal',
        status: 'DESIGNADA',
        isConfirmed: true,
    };
    const mechSameDay: UpcomingMechanicalItem = {
        id: 'm1',
        source: 'schedule_slots',
        scheduleTypeCode: 'attendants',
        category: 'mics',
        roleLabel: 'Microfone Volante 1',
        categoryLabel: 'Indicadores & Microfones',
        icon: '🎤',
        rawDate: '2026-12-07',
        actualDate: '2026-12-10',
        meetingDisplayDate: 'quinta-feira, 10 de dezembro de 2026',
        shortDate: '10/12',
    };

    const { timeline, conflictDates } = buildChronologicalUpcomingTimeline([rvmSameDay], [mechSameDay]);
    assert.deepEqual(conflictDates, ['10/12']);
    assert.equal(timeline.length, 2);
    assert.equal(timeline[0].kind, 'rvm');
    assert.equal(timeline[0].hasSameDayConflict, true);
    assert.equal(timeline[1].kind, 'mechanical');
    assert.equal(timeline[1].hasSameDayConflict, true);

    const msg = formatUpcomingSummaryMessage({
        publisher: basePublisher,
        rvmAssignments: [rvmSameDay],
        mechanicalAssignments: [mechSameDay],
        timeline,
        conflictDates,
        greeting: 'Bom dia',
    });

    assert.match(msg, /🚨 \*ATENÇÃO — CONFLITO NO MESMO DIA DE REUNIÃO!\*/);
    assert.match(msg, /\*10\/12\*/);
    assert.match(msg, /⚠️ \*CONFLITO NESTA REUNIÃO\*/);
    assert.match(msg, /> 🚨 \*CONFLITO NA MESMA REUNIÃO \(10\/12\) —\* `ESCALA MECÂNICA \/ APOIO`/);
    assert.match(msg, /> 🎤 \*Microfone Volante 1\*/);
    assert.match(msg, /Choque de designação nesta mesma reunião/i);
    // Mesmo dia (RVM + Mecânica) fica agrupado sob 1 única divisória do dia
    assert.equal((msg.match(/────────────────────/g) || []).length, 1);
});

test('shouldTriggerUpcomingSummaryAfterReminder ativa após lembretes de contagem regressiva (D-9, D-7, D-2, D-1) e cobranças, nunca em alertas internos', () => {
    assert.equal(shouldTriggerUpcomingSummaryAfterReminder('LEMBRETE_D9', false), true);
    assert.equal(shouldTriggerUpcomingSummaryAfterReminder('LEMBRETE_D7', false), true);
    assert.equal(shouldTriggerUpcomingSummaryAfterReminder('LEMBRETE_D2', false), true);
    assert.equal(shouldTriggerUpcomingSummaryAfterReminder('LEMBRETE_D1', false), true);
    assert.equal(shouldTriggerUpcomingSummaryAfterReminder('COBRANCA_72H', false), true);
    assert.equal(shouldTriggerUpcomingSummaryAfterReminder('COBRANCA_D9', false), true);
    assert.equal(shouldTriggerUpcomingSummaryAfterReminder('OUTRO', true), true);
    assert.equal(shouldTriggerUpcomingSummaryAfterReminder('RELATORIO_LIDERANCA', false), false);
    assert.equal(shouldTriggerUpcomingSummaryAfterReminder('ALERTA_GHOSTING', false), false);
    assert.equal(shouldTriggerUpcomingSummaryAfterReminder('REPARO_ZAPI', false), false);
});

test('buildUpcomingAssignmentsSummary - returns null when publisher has less than 2 published parts', async () => {
    const dummyPublisher: Publisher = {
        ...basePublisher,
        id: 'non-existent-pub-999',
        name: 'Publicador Teste Inexistente',
    };

    const result = await buildUpcomingAssignmentsSummary(dummyPublisher.id, [dummyPublisher]);
    assert.equal(result, null, 'Deve retornar null quando houver menos que 2 designações');
});
