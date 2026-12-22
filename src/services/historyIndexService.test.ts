import test from 'node:test';
import assert from 'node:assert/strict';
import type { HistoryRecord, Publisher, WorkbookPart } from '../types';
import { EnumFuncao, EnumModalidade, EnumSecao } from '../types';
import { collectPublisherKnownNames } from '../contracts/canonicalPublisherContract';
import {
    getCooldownHistoryForPublisher,
    getHistoryExcludingWeek,
    getIndexedHistoryForPublisher,
    getTitularsForWeek,
} from './historyIndexService';
import { matchesHistoryPublisher } from './unifiedRotationService';
import { getRankedEligibleForPart } from './rankedEligibleService';

function makeRecord(partial: Partial<HistoryRecord> & { id: string }): HistoryRecord {
    return {
        weekId: '2026-11-02',
        weekDisplay: '2-8 de Novembro',
        date: '2026-11-05',
        section: 'Tesouros da Palavra de Deus',
        tipoParte: 'Discurso Tesouros',
        modalidade: EnumModalidade.DISCURSO_ENSINO,
        tituloParte: '1. Tesouros',
        seq: 1,
        funcao: 'Titular',
        rawPublisherName: 'João Silva',
        resolvedPublisherName: 'João Silva',
        status: 'APPROVED',
        descricaoParte: '',
        detalhesParte: '',
        duracao: 10,
        horaInicio: '',
        horaFim: '',
        importSource: 'Manual',
        importBatchId: 'batch-test',
        createdAt: '2026-11-05T00:00:00Z',
        ...partial,
    };
}

test('historyIndexService - paridade estrita ID-first com matchesHistoryPublisher (com ID, legado sem ID e sem publisherId)', () => {
    const history: HistoryRecord[] = [
        makeRecord({ id: 'h1', resolvedPublisherId: 'p1', resolvedPublisherName: 'Nome Antigo', rawPublisherName: 'Nome Antigo', date: '2026-09-03' }),
        makeRecord({ id: 'h2', resolvedPublisherId: 'p2', resolvedPublisherName: 'João Silva', rawPublisherName: 'João Silva', date: '2026-09-10' }),
        makeRecord({ id: 'h3', resolvedPublisherId: undefined, resolvedPublisherName: 'Joao   Silva', rawPublisherName: 'Joao Silva', date: '2026-09-17' }),
        makeRecord({ id: 'h4', resolvedPublisherId: undefined, resolvedPublisherName: 'Jão', rawPublisherName: 'Jão', date: '2026-09-24' }),
        makeRecord({ id: 'h5', resolvedPublisherId: 'p1', resolvedPublisherName: 'João Silva', rawPublisherName: 'João Silva', date: '2026-10-01' }),
    ];

    const knownNames = collectPublisherKnownNames({ name: 'João Silva', aliases: ['Jão'] });

    // Com publisherId='p1': casa h1 (ID), h3 (sem ID por nome), h4 (sem ID por alias), h5 (ID); NÃO casa h2 (ID p2 diferente!)
    const indexedWithId = getIndexedHistoryForPublisher(history, 'p1', 'João Silva', knownNames).map(e => e.record.id);
    const directWithId = history.filter(h => matchesHistoryPublisher(h, 'p1', 'João Silva', knownNames)).map(h => h.id);
    assert.deepEqual(indexedWithId, directWithId);
    assert.deepEqual(indexedWithId, ['h1', 'h3', 'h4', 'h5']);

    // Sem publisherId: casa por nome normalizado + alias (inclusive h2 que tem ID p2)
    const indexedNoId = getIndexedHistoryForPublisher(history, undefined, 'João Silva', knownNames).map(e => e.record.id);
    const directNoId = history.filter(h => matchesHistoryPublisher(h, undefined, 'João Silva', knownNames)).map(h => h.id);
    assert.deepEqual(indexedNoId, directNoId);
    assert.deepEqual(indexedNoId, ['h2', 'h3', 'h4', 'h5']);

    // Cooldown com publisherId='p1': casa EXCLUSIVAMENTE por resolvedPublisherId === 'p1' (h1, h5)
    const cdWithId = getCooldownHistoryForPublisher(history, 'João Silva', 'p1').map(e => e.record.id);
    assert.deepEqual(cdWithId, ['h1', 'h5']);

    // Cooldown sem publisherId: casa por nome exato (h2, h5 — não casa 'Joao   Silva' sem acento)
    const cdNoId = getCooldownHistoryForPublisher(history, 'João Silva').map(e => e.record.id);
    assert.deepEqual(cdNoId, ['h2', 'h5']);
});

test('historyIndexService - invalida índice automaticamente após push estrutural e compartilha fatia por semana', () => {
    const history: HistoryRecord[] = [
        makeRecord({ id: 'h1', weekId: '2026-11-02', resolvedPublisherId: 'p1', seq: 4, funcao: 'Titular' }),
        makeRecord({ id: 'h2', weekId: '2026-11-09', resolvedPublisherId: 'p1', seq: 4, funcao: 'Titular' }),
    ];

    const excl1 = getHistoryExcludingWeek(history, '2026-11-09');
    const excl2 = getHistoryExcludingWeek(history, '2026-11-09');
    assert.equal(excl1, excl2);
    assert.deepEqual(excl1.map(h => h.id), ['h1']);
    assert.equal(getTitularsForWeek(history, '2026-11-02').length, 1);

    // Mutação estrutural no mesmo array invalida WeakMap automaticamente
    history.push(makeRecord({ id: 'h3', weekId: '2026-11-16', resolvedPublisherId: 'p1', seq: 5, funcao: 'Titular' }));
    assert.equal(getIndexedHistoryForPublisher(history, 'p1', 'João Silva').length, 3);
    const excl3 = getHistoryExcludingWeek(history, '2026-11-09');
    assert.deepEqual(excl3.map(h => h.id), ['h1', 'h3']);
});

test('historyIndexService - guarda de performance O(1) para semana completa (14 partes x 140 publicadores x 1400 históricos)', () => {
    const publishers: Publisher[] = Array.from({ length: 140 }, (_, i) => ({
        id: `pub-${i}`,
        name: `Publicador ${i}`,
        gender: i % 2 === 0 ? 'brother' : 'sister',
        condition: i < 12 ? 'Ancião' : i < 24 ? 'Servo Ministerial' : 'Publicador',
        funcao: null,
        phone: '',
        isBaptized: true,
        isServing: true,
        ageGroup: 'Adulto',
        parentIds: [],
        isHelperOnly: false,
        canPairWithNonParent: true,
        privileges: {
            canGiveTalks: i < 24,
            canGiveStudentTalks: i % 2 === 0,
            canConductCBS: i < 12,
            canReadCBS: i % 2 === 0,
            canPray: i % 2 === 0,
            canPreside: i < 12,
            elderCanDoStudentParts: false,
        },
        privilegesBySection: {
            canParticipateInTreasures: i % 2 === 0,
            canParticipateInMinistry: true,
            canParticipateInLife: i < 24,
        },
        availability: { mode: 'always', exceptionDates: [], availableDates: [] },
        aliases: [],
    }));

    const history: HistoryRecord[] = Array.from({ length: 1400 }, (_, i) => {
        const pub = publishers[i % publishers.length];
        const weekOffset = Math.floor(i / 14);
        const d = new Date(Date.UTC(2025, 0, 6 + weekOffset * 7));
        const iso = d.toISOString().slice(0, 10);
        return makeRecord({
            id: `hist-${i}`,
            weekId: iso,
            date: iso,
            seq: (i % 14) + 1,
            resolvedPublisherId: pub.id,
            resolvedPublisherName: pub.name,
            rawPublisherName: pub.name,
            tipoParte: i % 3 === 0 ? 'Iniciando Conversas' : i % 3 === 1 ? 'Discurso Tesouros' : 'Presidente',
            modalidade: i % 3 === 0 ? EnumModalidade.DEMONSTRACAO : i % 3 === 1 ? EnumModalidade.DISCURSO_ENSINO : EnumModalidade.PRESIDENCIA,
            funcao: i % 5 === 0 ? 'Ajudante' : 'Titular',
        });
    });

    const weekParts: WorkbookPart[] = [
        { id: 'wp-0', section: EnumSecao.INICIO_REUNIAO, tipoParte: 'Presidente', modalidade: EnumModalidade.PRESIDENCIA, tituloParte: 'Presidente', seq: 1, funcao: EnumFuncao.TITULAR },
        { id: 'wp-1', section: EnumSecao.TESOUROS, tipoParte: 'Discurso Tesouros', modalidade: EnumModalidade.DISCURSO_ENSINO, tituloParte: '1. Tesouros', seq: 2, funcao: EnumFuncao.TITULAR },
        { id: 'wp-2', section: EnumSecao.TESOUROS, tipoParte: 'Joias Espirituais', modalidade: EnumModalidade.DISCURSO_ENSINO, tituloParte: '2. Joias', seq: 3, funcao: EnumFuncao.TITULAR },
        { id: 'wp-3', section: EnumSecao.TESOUROS, tipoParte: 'Leitura da Bíblia', modalidade: EnumModalidade.LEITURA_ESTUDANTE, tituloParte: '3. Leitura da Bíblia', seq: 4, funcao: EnumFuncao.TITULAR },
        { id: 'wp-4', section: EnumSecao.MINISTERIO, tipoParte: 'Iniciando Conversas', modalidade: EnumModalidade.DEMONSTRACAO, tituloParte: '4. Iniciando conversas', seq: 5, funcao: EnumFuncao.TITULAR, resolvedPublisherId: 'pub-1', resolvedPublisherName: 'Publicador 1' },
        { id: 'wp-5', section: EnumSecao.MINISTERIO, tipoParte: 'Iniciando Conversas', modalidade: EnumModalidade.DEMONSTRACAO, tituloParte: '4. Iniciando conversas - Ajudante', seq: 5, funcao: EnumFuncao.AJUDANTE },
        { id: 'wp-6', section: EnumSecao.MINISTERIO, tipoParte: 'Cultivando o Interesse', modalidade: EnumModalidade.DEMONSTRACAO, tituloParte: '5. Cultivando o interesse', seq: 6, funcao: EnumFuncao.TITULAR, resolvedPublisherId: 'pub-3', resolvedPublisherName: 'Publicador 3' },
        { id: 'wp-7', section: EnumSecao.MINISTERIO, tipoParte: 'Cultivando o Interesse', modalidade: EnumModalidade.DEMONSTRACAO, tituloParte: '5. Cultivando o interesse - Ajudante', seq: 6, funcao: EnumFuncao.AJUDANTE },
        { id: 'wp-8', section: EnumSecao.MINISTERIO, tipoParte: 'Fazendo Discípulos', modalidade: EnumModalidade.DEMONSTRACAO, tituloParte: '6. Fazendo discípulos', seq: 7, funcao: EnumFuncao.TITULAR, resolvedPublisherId: 'pub-5', resolvedPublisherName: 'Publicador 5' },
        { id: 'wp-9', section: EnumSecao.MINISTERIO, tipoParte: 'Fazendo Discípulos', modalidade: EnumModalidade.DEMONSTRACAO, tituloParte: '6. Fazendo discípulos - Ajudante', seq: 7, funcao: EnumFuncao.AJUDANTE },
        { id: 'wp-10', section: EnumSecao.VIDA_CRISTA, tipoParte: 'Parte Vida Cristã', modalidade: EnumModalidade.DISCURSO_ENSINO, tituloParte: '7. Vida Cristã', seq: 8, funcao: EnumFuncao.TITULAR },
        { id: 'wp-11', section: EnumSecao.VIDA_CRISTA, tipoParte: 'Dirigente EBC', modalidade: EnumModalidade.DIRIGENTE_EBC, tituloParte: '8. Estudo bíblico de congregação', seq: 9, funcao: EnumFuncao.TITULAR },
        { id: 'wp-12', section: EnumSecao.VIDA_CRISTA, tipoParte: 'Leitor EBC', modalidade: EnumModalidade.LEITOR_EBC, tituloParte: 'Leitor EBC', seq: 10, funcao: EnumFuncao.TITULAR },
        { id: 'wp-13', section: EnumSecao.FINAL_REUNIAO, tipoParte: 'Oração Final', modalidade: EnumModalidade.ORACAO, tituloParte: 'Oração Final', seq: 11, funcao: EnumFuncao.TITULAR },
    ].map(spec => ({
        year: 2026,
        descricaoParte: '',
        detalhesParte: '',
        weekId: '2026-12-14',
        weekDisplay: '14-20 de Dezembro',
        date: '2026-12-17',
        duracao: '5',
        horaInicio: '19:30',
        horaFim: '19:35',
        rawPublisherName: '',
        status: 'PENDENTE' as const,
        createdAt: '2026-12-01T00:00:00Z',
        ...spec,
    }));

    const t0 = performance.now();
    for (const part of weekParts) {
        const res = getRankedEligibleForPart(part, weekParts, publishers, history);
        assert.equal(res.allCandidates.length, publishers.length);
        assert.ok(res.eligibleCandidates.length > 0);
    }
    const elapsedMs = performance.now() - t0;
    assert.ok(elapsedMs < 2000, `Semana completa deveria rodar em < 2000 ms (O(1)), mas levou ${elapsedMs.toFixed(1)} ms`);
});
