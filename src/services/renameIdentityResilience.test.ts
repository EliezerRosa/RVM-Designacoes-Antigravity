import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSessionReport } from './analyticsService';
import { resolveS89CardParams } from './weekPublishService';
import type { HistoryRecord, Publisher, WorkbookPart } from '../types';

function mkPub(id: string, name: string, aliases: string[] = []): Publisher {
    return {
        id,
        name,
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
        privileges: { canGiveTalks: true, canConductCBS: true, canReadCBS: true, canPray: true, canPreside: true },
        privilegesBySection: { canParticipateInLife: true, canParticipateInMinistry: true, canParticipateInTreasures: true },
        availability: { mode: 'always', exceptionDates: [], availableDates: [] },
        aliases,
    };
}

function mkPart(overrides: Partial<WorkbookPart>): WorkbookPart {
    return {
        id: 'part-1',
        year: 2026,
        weekId: '2026-12-28',
        weekDisplay: '28 de Dezembro',
        date: '2026-12-28',
        section: 'Faça Seu Melhor no Ministério',
        tipoParte: 'Iniciando Conversas',
        modalidade: 'Demonstração',
        tituloParte: '4. Iniciando conversas',
        descricaoParte: '',
        detalhesParte: '',
        seq: 9,
        funcao: 'Titular',
        duracao: '3',
        horaInicio: '19:50',
        horaFim: '19:53',
        rawPublisherName: '',
        resolvedPublisherId: undefined,
        resolvedPublisherName: '',
        status: 'DESIGNADA',
        createdAt: '2026-12-01T00:00:00Z',
        ...overrides,
    };
}

test('MEDIDA 1 — analyticsService agrega por ID/aliases sem zerar nem duplicar publicadores renomeados', () => {
    const emerson = mkPub('20', 'Emerson Souza', ['Emerson França']);
    const elisa = { ...mkPub('843', 'Elisa Oliveira'), gender: 'sister' as const, condition: 'Publicador' as const };

    const history: HistoryRecord[] = [
        {
            ...mkPart({ id: 'h1', date: '2026-10-05', weekId: '2026-10-05', tipoParte: 'Parte Vida Cristã', resolvedPublisherId: '20', resolvedPublisherName: 'Emerson França' }),
            duracao: 10,
            funcao: 'Titular',
            status: 'APPROVED' as any,
            importSource: 'Excel',
            importBatchId: 'b1',
        },
        {
            ...mkPart({ id: 'h2', date: '2026-10-12', weekId: '2026-10-12', tipoParte: 'Parte Vida Cristã', resolvedPublisherId: '20', resolvedPublisherName: 'Emerson França' }),
            duracao: 10,
            funcao: 'Titular',
            status: 'APPROVED' as any,
            importSource: 'Excel',
            importBatchId: 'b1',
        },
        {
            ...mkPart({ id: 'h3', date: '2026-10-26', weekId: '2026-10-26', tipoParte: 'Iniciando Conversas', resolvedPublisherId: '843', resolvedPublisherName: 'Elisa Oliveira ' }),
            duracao: 3,
            funcao: 'Titular',
            status: 'APPROVED' as any,
            importSource: 'Excel',
            importBatchId: 'b1',
        },
    ];

    const currentParts: WorkbookPart[] = [
        mkPart({ id: 'c1', date: '2026-12-28', weekId: '2026-12-28', tipoParte: 'Parte Vida Cristã', resolvedPublisherId: '20', resolvedPublisherName: 'Emerson Souza', status: 'PROPOSTA' }),
    ];

    const report = generateSessionReport(currentParts, [emerson, elisa], history);
    const emersonEntry = report.topDesignated.find(x => x.name === 'Emerson Souza');
    const elisaEntry = report.topDesignated.find(x => x.name === 'Elisa Oliveira');

    assert.equal(emersonEntry?.count, 3, 'As 2 partes antigas (Emerson França) + 1 nova (Emerson Souza) devem consolidar em 3');
    assert.equal(elisaEntry?.count, 1, 'Nome com espaço sobrando deve consolidar via ID em Elisa Oliveira');
    assert.equal(report.topDesignated.some(x => x.name === 'Emerson França'), false, 'Nome antigo não pode aparecer separado');
    assert.equal((report.bumpChartData as any)?.trackedKeys?.includes('Emerson Souza'), true);
    assert.equal((report.bumpChartData as any)?.trackedKeys?.includes('Emerson França'), false);
});

test('MEDIDA 1 — resolveS89CardParams resolve nomes vivos por ID para Titular e Ajudante', () => {
    const titularPub = mkPub('9', 'Victor Correa Atual', ['Victor Antigo']);
    const ajudantePub = mkPub('117', 'Suellen Correa Atual', ['Suellen Antiga']);

    const titularPart = mkPart({
        id: 'p-tit',
        seq: 9,
        funcao: 'Titular',
        tituloParte: '4. Iniciando conversas',
        resolvedPublisherId: '9',
        resolvedPublisherName: 'Victor Antigo',
    });
    const ajudantePart = mkPart({
        id: 'p-aj',
        seq: 10,
        funcao: 'Ajudante',
        tipoParte: 'Iniciando Conversas (Ajudante)',
        tituloParte: '4. Iniciando conversas - Ajudante',
        resolvedPublisherId: '117',
        resolvedPublisherName: 'Suellen Antiga',
    });

    const paramsForTitular = resolveS89CardParams(titularPart, [titularPart, ajudantePart], [titularPub, ajudantePub]);
    assert.equal(paramsForTitular.partForPdf.resolvedPublisherName, 'Victor Correa Atual');
    assert.equal(paramsForTitular.assistantName, 'Suellen Correa Atual');

    const paramsForAssistant = resolveS89CardParams(ajudantePart, [titularPart, ajudantePart], [titularPub, ajudantePub]);
    assert.equal(paramsForAssistant.partForPdf.resolvedPublisherName, 'Victor Correa Atual');
    assert.equal(paramsForAssistant.assistantName, 'Suellen Correa Atual');
});
