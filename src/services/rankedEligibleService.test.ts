import test from 'node:test';
import assert from 'node:assert/strict';
import type { Publisher, WorkbookPart, HistoryRecord } from '../types';
import { HistoryStatus } from '../types';
import { getRankedEligibleForPart } from './rankedEligibleService';
import { getModalidadeFromTipo } from '../constants/mappings';

const mockElder: Publisher = {
    id: 'pub-elder-1',
    name: 'Ancião Teste',
    gender: 'brother',
    condition: 'Ancião',
    funcao: null,
    phone: '27999990001',
    isBaptized: true,
    isServing: true,
    ageGroup: 'Adulto',
    parentIds: [],
    isHelperOnly: false,
    canPairWithNonParent: true,
    privileges: {
        canGiveTalks: true,
        canGiveStudentTalks: true,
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
    aliases: [],
};

const mockSister: Publisher = {
    id: 'pub-sister-1',
    name: 'Irmã Teste',
    gender: 'sister',
    condition: 'Publicador',
    funcao: null,
    phone: '27999990003',
    isBaptized: true,
    isServing: true,
    ageGroup: 'Adulto',
    parentIds: [],
    isHelperOnly: false,
    canPairWithNonParent: true,
    privileges: {
        canGiveTalks: false,
        canGiveStudentTalks: true,
        canConductCBS: false,
        canReadCBS: false,
        canPray: false,
        canPreside: false,
    },
    privilegesBySection: {
        canParticipateInTreasures: false,
        canParticipateInMinistry: true,
        canParticipateInLife: false,
    },
    availability: { mode: 'always', exceptionDates: [], availableDates: [] },
    aliases: [],
};

const targetTreasuresPart: WorkbookPart = {
    id: 'part-discurso-1',
    weekId: '2026-30',
    weekDisplay: 'Semana 30',
    date: '2026-08-10',
    section: 'Tesouros da Palavra de Deus',
    tipoParte: 'Discurso Tesouros',
    modalidade: 'Discurso de Ensino',
    tituloParte: 'Discurso na Tesouros',
    descricaoParte: '',
    detalhesParte: '',
    seq: 1,
    funcao: 'Titular',
    duracao: '10 min',
    horaInicio: '19:30',
    horaFim: '19:40',
    rawPublisherName: '',
    status: 'PENDENTE',
    createdAt: '2026-08-01T00:00:00Z',
};

const targetFSMPart: WorkbookPart = {
    id: 'part-fsm-1',
    weekId: '2026-30',
    weekDisplay: 'Semana 30',
    date: '2026-08-10',
    section: 'Faça Seu Melhor no Ministério',
    tipoParte: 'Iniciando Conversas',
    modalidade: 'Demonstração',
    tituloParte: 'Iniciando Conversas',
    descricaoParte: '',
    detalhesParte: '',
    seq: 3,
    funcao: 'Titular',
    duracao: '3 min',
    horaInicio: '19:50',
    horaFim: '19:53',
    rawPublisherName: '',
    status: 'PENDENTE',
    createdAt: '2026-08-01T00:00:00Z',
};

type HistorySeed = Pick<HistoryRecord, 'id' | 'weekId' | 'date' | 'section' | 'tipoParte' | 'modalidade'> & Partial<HistoryRecord>;
const h = (publisher: Publisher, seed: HistorySeed): HistoryRecord => ({
    weekDisplay: `Semana ${seed.weekId}`,
    tituloParte: seed.tipoParte,
    descricaoParte: '',
    detalhesParte: '',
    seq: 1,
    funcao: 'Titular',
    duracao: 0,
    horaInicio: '',
    horaFim: '',
    rawPublisherName: publisher.name,
    resolvedPublisherId: publisher.id,
    resolvedPublisherName: publisher.name,
    status: HistoryStatus.APPROVED,
    importSource: 'Manual',
    importBatchId: '',
    createdAt: `${seed.date}T00:00:00Z`,
    ...seed,
});

const TESOUROS = 'Tesouros da Palavra de Deus';

test('SECTION ROTATION GATE: marca sectionBlocked quando candidato deve outras partes elegíveis da seção', () => {
    const history = [
        h(mockElder, { id: 'h-1', weekId: '2026-25', date: '2026-07-01', section: TESOUROS, tipoParte: 'Discurso Tesouros', modalidade: 'Discurso de Ensino' }),
    ];

    const result = getRankedEligibleForPart(targetTreasuresPart, [targetTreasuresPart], [mockElder], history);
    const candidate = result.allCandidates.find(c => c.publisher.id === mockElder.id);

    assert.ok(candidate, 'Candidato deveria ser retornado');
    assert.equal(candidate?.sectionBlocked, true, 'Deveria estar sectionBlocked porque deve Joias');
    assert.ok((candidate?.sectionDebt || 0) >= 1, 'sectionDebt deveria ser >= 1');
});

test('SECTION ROTATION GATE: Leitura da Bíblia / Leitor EBC NÃO entram na dívida de seção (mesma classe apenas)', () => {
    const history = [
        h(mockElder, { id: 'h-dt', weekId: '2026-25', date: '2026-07-01', section: TESOUROS, tipoParte: 'Discurso Tesouros', modalidade: 'Discurso de Ensino' }),
        h(mockElder, { id: 'h-je', weekId: '2026-27', date: '2026-07-15', section: TESOUROS, tipoParte: 'Joias Espirituais', modalidade: 'Discurso de Ensino' }),
    ];

    const result = getRankedEligibleForPart(targetTreasuresPart, [targetTreasuresPart], [mockElder], history);
    const candidate = result.allCandidates.find(c => c.publisher.id === mockElder.id);

    assert.equal(candidate?.sectionDebt, 0, 'Fez Joias desde o último Discurso → dívida zero (Leitura não conta)');
    assert.equal(candidate?.sectionBlocked, false);
    assert.deepEqual(candidate?.unperformedSectionParts, []);
});

test('allCandidates inclui elegíveis barrados por gate, fora de eligibleCandidates, com flags', () => {
    const freeElder: Publisher = { ...mockElder, id: 'pub-elder-2', name: 'Ancião Livre' };
    const history = [
        h(mockElder, { id: 'h-gate', weekId: '2026-25', date: '2026-07-01', section: TESOUROS, tipoParte: 'Discurso Tesouros', modalidade: 'Discurso de Ensino' }),
    ];

    const result = getRankedEligibleForPart(targetTreasuresPart, [targetTreasuresPart], [mockElder, freeElder], history);

    assert.deepEqual(result.eligibleCandidates.map(c => c.publisher.id), [freeElder.id], 'Só o ancião livre passa no 1º passe');
    const gated = result.allCandidates.find(c => c.publisher.id === mockElder.id);
    assert.ok(gated, 'Barrado por gate deve aparecer em allCandidates');
    assert.equal(gated?.eligible, true);
    assert.equal(gated?.sectionBlocked, true);
    assert.equal(result.allCandidates.length, 2);
});

test('GARANTIA DE ESTUDANTE: ancião sem flag elderCanDoStudentParts NÃO vai ao bucket 0', () => {
    const history = [
        h(mockElder, { id: 'h-t1', weekId: '2026-20', date: '2026-05-15', section: TESOUROS, tipoParte: 'Discurso Tesouros', modalidade: 'Discurso de Ensino' }),
    ];

    const result = getRankedEligibleForPart(targetFSMPart, [targetFSMPart], [mockElder, mockSister], history);
    const elderCand = result.allCandidates.find(c => c.publisher.id === mockElder.id);
    const sisterCand = result.allCandidates.find(c => c.publisher.id === mockSister.id);

    assert.equal(sisterCand?.priorityBucket, 1, 'Irmã fica no Bucket 1');
    assert.equal(elderCand?.priorityBucket, 4, 'Ancião sem a flag permanece no bucket normal 4');
    assert.equal(result.eligibleCandidates[0]?.publisher.id, mockSister.id, 'Irmã é a primeira da fila');
});

test('GARANTIA DE ESTUDANTE: ancião COM flag elderCanDoStudentParts em seca vai ao bucket 0, antes da irmã', () => {
    const elderWithStudentPrivilege: Publisher = {
        ...mockElder,
        privileges: { ...mockElder.privileges, elderCanDoStudentParts: true },
    };
    const history = [
        h(elderWithStudentPrivilege, { id: 'h-t1', weekId: '2026-20', date: '2026-05-15', section: TESOUROS, tipoParte: 'Discurso Tesouros', modalidade: 'Discurso de Ensino' }),
    ];

    const result = getRankedEligibleForPart(targetFSMPart, [targetFSMPart], [elderWithStudentPrivilege, mockSister], history);
    const elderCand = result.allCandidates.find(c => c.publisher.id === elderWithStudentPrivilege.id);
    const sisterCand = result.allCandidates.find(c => c.publisher.id === mockSister.id);

    assert.equal(sisterCand?.priorityBucket, 1, 'Irmã fica no Bucket 1');
    assert.equal(elderCand?.priorityBucket, 0, 'Ancião com flag em seca vai ao Bucket 0');
    assert.equal(result.eligibleCandidates[0]?.publisher.id, elderWithStudentPrivilege.id, 'Ancião em seca com flag é o primeiro da fila');
});

test('GARANTIA DE ESTUDANTE: Servo Ministerial em seca vai ao bucket 0 SEM precisar de flag', () => {
    const mockMS: Publisher = {
        ...mockElder,
        id: 'pub-ms-1',
        name: 'Servo Teste',
        condition: 'Servo Ministerial',
        privileges: { ...mockElder.privileges, elderCanDoStudentParts: false },
    };
    const history = [
        h(mockMS, { id: 'h-ms1', weekId: '2026-20', date: '2026-05-15', section: TESOUROS, tipoParte: 'Leitor EBC', modalidade: 'Leitor EBC' }),
    ];

    const result = getRankedEligibleForPart(targetFSMPart, [targetFSMPart], [mockMS, mockSister], history);
    const msCand = result.allCandidates.find(c => c.publisher.id === mockMS.id);

    assert.equal(msCand?.priorityBucket, 0, 'Servo Ministerial em seca vai ao Bucket 0');
    assert.equal(result.eligibleCandidates[0]?.publisher.id, mockMS.id, 'SM em seca é o primeiro da fila');
});

test('GARANTIA DE ESTUDANTE: ajudante conta — ancião com flag que foi ajudante há 6 semanas NÃO está em seca', () => {
    const elderWithStudentPrivilege: Publisher = {
        ...mockElder,
        privileges: { ...mockElder.privileges, elderCanDoStudentParts: true },
    };
    const history = [
        h(elderWithStudentPrivilege, { id: 'h-aj', weekId: '2026-26', date: '2026-06-29', section: 'Faça Seu Melhor no Ministério', tipoParte: 'Iniciando Conversas (Ajudante)', modalidade: 'Demonstração', funcao: 'Ajudante' }),
    ];

    const result = getRankedEligibleForPart(targetFSMPart, [targetFSMPart], [elderWithStudentPrivilege, mockSister], history);
    const elderCand = result.allCandidates.find(c => c.publisher.id === elderWithStudentPrivilege.id);

    assert.equal(elderCand?.priorityBucket, 4, 'Fora da seca, ancião volta ao bucket 4 em demonstração');
    assert.equal(result.eligibleCandidates[0]?.publisher.id, mockSister.id);
});

test('GARANTIA DE ESTUDANTE: teto semanal — com 2 anciãos/SMs já em partes de estudante na semana, seca não promove', () => {
    const elderWithFlag: Publisher = {
        ...mockElder,
        privileges: { ...mockElder.privileges, elderCanDoStudentParts: true },
    };
    const elderB: Publisher = { ...elderWithFlag, id: 'pub-elder-b', name: 'Ancião B' };
    const elderC: Publisher = { ...elderWithFlag, id: 'pub-elder-c', name: 'Ancião C' };
    const weekParts: WorkbookPart[] = [
        targetFSMPart,
        { ...targetFSMPart, id: 'fsm-2', seq: 4, tipoParte: 'Cultivando o Interesse', resolvedPublisherId: elderB.id, resolvedPublisherName: elderB.name },
        { ...targetFSMPart, id: 'fsm-3', seq: 5, tipoParte: 'Leitura da Bíblia', modalidade: 'Leitura de Estudante', resolvedPublisherId: elderC.id, resolvedPublisherName: elderC.name },
    ];

    const result = getRankedEligibleForPart(targetFSMPart, weekParts, [elderWithFlag, mockSister, elderB, elderC], []);
    const elderCand = result.allCandidates.find(c => c.publisher.id === elderWithFlag.id);

    assert.equal(elderCand?.priorityBucket, 4, 'Teto atingido: ancião em seca fica no bucket normal');
    assert.equal(result.eligibleCandidates[0]?.publisher.id, mockSister.id);
});

test('BÔNUS DE INEDITISMO: candidato com 0 discursos de estudante no ano vence quem já tem discurso, mesmo com proximidade/carga de EBC', () => {
    const pubZeroTalks: Publisher = {
        ...mockElder,
        id: 'pub-zero',
        name: 'André Luiz',
        condition: 'Publicador',
        privileges: { ...mockElder.privileges, canGiveStudentTalks: true },
    };
    const pubOneTalk: Publisher = {
        ...mockElder,
        id: 'pub-one',
        name: 'Irmão com Discurso',
        condition: 'Publicador',
        privileges: { ...mockElder.privileges, canGiveStudentTalks: true },
    };

    const targetStudentTalkPart: WorkbookPart = {
        id: 'part-talk-1',
        weekId: '2026-30',
        weekDisplay: '27 de julho',
        descricaoParte: '',
        detalhesParte: '',
        horaInicio: '',
        horaFim: '',
        rawPublisherName: '',
        createdAt: '2026-07-27T00:00:00Z',
        date: '2026-07-27',
        section: 'Faça Seu Melhor no Ministério',
        tipoParte: 'Discurso de Estudante',
        modalidade: 'Discurso de Estudante',
        tituloParte: 'Discurso de Estudante',
        funcao: 'Titular',
        seq: 5,
        duracao: '5',
        status: 'PENDENTE',
    };

    const history = [
        h(pubOneTalk, {
            id: 'h-talk-1',
            weekId: '2026-04',
            date: '2026-01-26',
            section: 'Faça Seu Melhor no Ministério',
            tipoParte: 'Discurso de Estudante',
            modalidade: 'Discurso de Estudante',
            funcao: 'Titular',
        }),
        h(pubZeroTalks, {
            id: 'h-ebc-1',
            weekId: '2026-28',
            date: '2026-07-13',
            section: 'Nossa Vida Cristã',
            tipoParte: 'Leitor EBC',
            modalidade: 'Leitor EBC',
            funcao: 'Titular',
        }),
    ];

    const result = getRankedEligibleForPart(targetStudentTalkPart, [targetStudentTalkPart], [pubOneTalk, pubZeroTalks], history);
    assert.equal(result.eligibleCandidates[0]?.publisher.id, pubZeroTalks.id, 'Candidato com 0 discursos no ano deve ser o 1º da fila pelo Bônus de Ineditismo');
    assert.equal(result.eligibleCandidates[1]?.publisher.id, pubOneTalk.id, 'Candidato que já tem discurso no ano fica em 2º');
});

test('MAPEAMENTO S-38: "O que você diria?" mapeia como DISCURSO_ENSINO', () => {
    assert.equal(getModalidadeFromTipo('O que você diria?'), 'Discurso de Ensino');
    assert.equal(getModalidadeFromTipo('O que você diria'), 'Discurso de Ensino');
});

test('FILA DE PRESIDÊNCIA: bucket = nº de presidências na janela; quem presidiu menos vem antes', () => {
    const elderB: Publisher = { ...mockElder, id: 'pub-elder-b', name: 'Ancião B' };
    const presidentePart: WorkbookPart = { ...targetTreasuresPart, id: 'part-pres', section: 'Presidência', tipoParte: 'Presidente', modalidade: 'Presidência', tituloParte: 'Presidente' };
    const history = [
        h(mockElder, { id: 'p1', weekId: '2026-10', date: '2026-03-02', section: 'Presidência', tipoParte: 'Presidente', modalidade: 'Presidência' }),
        h(mockElder, { id: 'p2', weekId: '2026-18', date: '2026-04-27', section: 'Presidência', tipoParte: 'Presidente', modalidade: 'Presidência' }),
        h(elderB, { id: 'p3', weekId: '2026-14', date: '2026-03-30', section: 'Presidência', tipoParte: 'Presidente', modalidade: 'Presidência' }),
        // Ancião A com proximidade zero e carga menor; B com parte há 2 semanas — mesmo assim B vem antes, porque presidiu menos.
        h(elderB, { id: 'x1', weekId: '2026-29', date: '2026-07-27', section: TESOUROS, tipoParte: 'Joias Espirituais', modalidade: 'Discurso de Ensino' }),
    ];

    const result = getRankedEligibleForPart(presidentePart, [presidentePart], [mockElder, elderB], history);
    const a = result.allCandidates.find(c => c.publisher.id === mockElder.id);
    const b = result.allCandidates.find(c => c.publisher.id === elderB.id);

    assert.equal(a?.priorityBucket, 2);
    assert.equal(b?.priorityBucket, 1);
    assert.equal(result.eligibleCandidates[0]?.publisher.id, elderB.id, 'Fila cíclica vence proximidade/carga');
});

test('PRESIDÊNCIA: derivadas do presidente (Comentários/Oração Inicial) não excluem o próprio presidente ao avaliar a Presidência como vaga', () => {
    const presidentePart: WorkbookPart = { ...targetTreasuresPart, id: 'part-pres', section: 'Presidência', tipoParte: 'Presidente', modalidade: 'Presidência', tituloParte: 'Presidente' };
    const derived: WorkbookPart = { ...presidentePart, id: 'part-ci', tipoParte: 'Comentários Iniciais', modalidade: 'Comentários', tituloParte: 'Comentários Iniciais', resolvedPublisherId: mockElder.id, resolvedPublisherName: mockElder.name, rawPublisherName: mockElder.name };

    const result = getRankedEligibleForPart(presidentePart, [presidentePart, derived], [mockElder], []);
    const cand = result.allCandidates.find(c => c.publisher.id === mockElder.id);

    assert.equal(cand?.eligible, true, 'Derivada não conta como designação própria');
    assert.equal(cand?.inOtherPartSameWeek, undefined);
    assert.equal(result.eligibleCandidates[0]?.publisher.id, mockElder.id);
});

test('M-12 MEMÓRIA DE RECUSA: troca administrativa pura (sem recusa/bloqueio explícito) NÃO bloqueia na semana; bloqueio explícito na troca BLOQUEIA com 5 W\'s', () => {
    const elderB: Publisher = { ...mockElder, id: 'pub-elder-b', name: 'Ancião B' };
    const joias: WorkbookPart = {
        ...targetTreasuresPart,
        id: 'part-joias',
        tipoParte: 'Joias Espirituais',
        seq: 2,
        resolvedPublisherId: elderB.id,
        resolvedPublisherName: elderB.name,
        isSubstitution: true,
        substitutedPublisherName: mockElder.name,
    };

    // 1) Troca administrativa sem refusalEntries: mockElder continua elegível para outra parte na semana
    const adminSwapRes = getRankedEligibleForPart(targetTreasuresPart, [targetTreasuresPart, joias], [mockElder, elderB], []);
    const aOpen = adminSwapRes.allCandidates.find(c => c.publisher.id === mockElder.id);
    assert.equal(aOpen?.eligible, true, 'Troca administrativa sem indicação de bloqueio NÃO deve bloquear na semana');
    assert.deepEqual(adminSwapRes.eligibleCandidates.map(c => c.publisher.id), [mockElder.id]);

    // 2) Troca manual com indicação explícita de bloqueio na semana (via refusalEntries): BLOQUEIA com 5 W's completos
    const blockedSwapRes = getRankedEligibleForPart(
        targetTreasuresPart,
        [targetTreasuresPart, joias],
        [mockElder, elderB],
        [],
        {
            refusalEntries: [{
                kind: 'blocked_swap',
                weekId: targetTreasuresPart.weekId,
                partId: joias.id,
                tipoParte: 'Joias Espirituais',
                publisherName: mockElder.name,
                reason: 'Viagem a trabalho | Bloqueio na semana indicado na troca por Eliezer (assumida por Ancião B)',
                createdAt: '2026-08-10T11:30:00.000Z',
                source: 'manual_replacement',
                actorName: 'Eliezer',
                replacedByName: elderB.name,
            }],
        }
    );
    const aBlocked = blockedSwapRes.allCandidates.find(c => c.publisher.id === mockElder.id);
    assert.equal(aBlocked?.eligible, false);
    assert.match(aBlocked?.reason || '', /Memória de Recusa/);
    assert.match(aBlocked?.reason || '', /Bloqueado na troca/);
    assert.ok(aBlocked?.refusalDetails5W, 'Deve expor metadados 5 W\'s');
    assert.match(aBlocked?.refusalDetails5W?.tooltipText || '', /O quê:.*Joias Espirituais/);
    assert.match(aBlocked?.refusalDetails5W?.tooltipText || '', /Quem:.*Ancião Teste.*Eliezer/);
    assert.match(aBlocked?.refusalDetails5W?.tooltipText || '', /Quando:/);
    assert.match(aBlocked?.refusalDetails5W?.tooltipText || '', /Por quê:.*Viagem a trabalho/);
    assert.match(aBlocked?.refusalDetails5W?.tooltipText || '', /Onde\/Como:.*Troca manual/);
    assert.equal(blockedSwapRes.eligibleCandidates.length, 0, 'B já tem parte na semana e A teve bloqueio explícito na troca → ninguém');
});

test('M-12 MEMÓRIA DE RECUSA: excludedPublisherNames (refusal_logs) torna o recusante inelegível na semana', () => {
    const elderB: Publisher = { ...mockElder, id: 'pub-elder-b', name: 'Ancião B' };
    const result = getRankedEligibleForPart(targetTreasuresPart, [targetTreasuresPart], [mockElder, elderB], [], { excludedPublisherNames: [' Ancião Teste '] });

    assert.deepEqual(result.eligibleCandidates.map(c => c.publisher.id), [elderB.id]);
    assert.match(result.allCandidates.find(c => c.publisher.id === mockElder.id)?.reason || '', /Memória de Recusa/);
});

test('M-12 MEMÓRIA DE RECUSA: reconhece aliases históricos, nome preferencial e nome civil sem colisão pai/filho', () => {
    const renamedPub: Publisher = {
        ...mockElder,
        id: 'pub-renamed',
        name: 'Emerson Souza',
        aliases: ['Emerson França'],
        canonicalProfile: {
            contractVersion: '2026-12-06.01',
            firstName: 'Emerson',
            middleName: 'França',
            lastName: 'Souza',
            nameSuffix: null,
            preferredName: 'Emerson F.',
            extendedPrivileges: ['midweek.treasures_talk'],
            congregationRoles: [],
            domainCapabilities: [],
        },
    };
    const fatherPub: Publisher = {
        ...mockElder,
        id: 'pub-father',
        name: 'José Luiz Maciel',
        aliases: ['Fouraux'],
        canonicalProfile: {
            contractVersion: '2026-12-06.01',
            firstName: 'José Luiz',
            middleName: 'Fouraux',
            lastName: 'Maciel',
            nameSuffix: null,
            preferredName: 'Fouraux',
            extendedPrivileges: ['midweek.treasures_talk'],
            congregationRoles: [],
            domainCapabilities: [],
        },
    };
    const sonPub: Publisher = {
        ...mockElder,
        id: 'pub-son',
        name: 'José Luiz Maciel Júnior',
        aliases: [],
        canonicalProfile: {
            contractVersion: '2026-12-06.01',
            firstName: 'José Luiz',
            middleName: 'Fouraux',
            lastName: 'Maciel',
            nameSuffix: 'Júnior',
            preferredName: 'Júnior Fouraux',
            extendedPrivileges: ['midweek.treasures_talk'],
            congregationRoles: [],
            domainCapabilities: [],
        },
    };

    // Recusa histórica gravada sob alias antigo (e sem acento) + nome preferencial do filho
    const result = getRankedEligibleForPart(
        targetTreasuresPart,
        [targetTreasuresPart],
        [renamedPub, fatherPub, sonPub],
        [],
        { excludedPublisherNames: ['emerson franca', 'Junior Fouraux'] }
    );

    assert.deepEqual(
        result.eligibleCandidates.map(c => c.publisher.id),
        [fatherPub.id],
        'Alias histórico e nome preferencial do filho devem bloquear os respectivos publicadores sem bloquear o pai'
    );
    assert.match(result.allCandidates.find(c => c.publisher.id === renamedPub.id)?.reason || '', /Memória de Recusa/);
    assert.match(result.allCandidates.find(c => c.publisher.id === sonPub.id)?.reason || '', /Memória de Recusa/);
    assert.equal(result.allCandidates.find(c => c.publisher.id === fatherPub.id)?.eligible, true);
});

test('Q2 ALTERNÂNCIA: bloqueia enquanto há alternativa, mas relaxa (4º estágio) quando todos estão barrados', () => {
    const sisterB: Publisher = { ...mockSister, id: 'pub-sister-2', name: 'Irmã B' };
    const fsmTitular = (pub: Publisher, id: string, date: string) =>
        h(pub, { id, weekId: date, date, section: 'Faça Seu Melhor no Ministério', tipoParte: 'Iniciando Conversas', modalidade: 'Demonstração' });

    // Só a irmã A foi titular FSM há 2 semanas → Q2 a barra; irmã B passa.
    let result = getRankedEligibleForPart(targetFSMPart, [targetFSMPart], [mockSister, sisterB], [fsmTitular(mockSister, 'q2-a', '2026-07-27')]);
    assert.deepEqual(result.eligibleCandidates.map(c => c.publisher.id), [sisterB.id]);
    const gatedA = result.allCandidates.find(c => c.publisher.id === mockSister.id);
    assert.equal(gatedA?.eligible, true, 'Q2 não torna inelegível');
    assert.match(gatedA?.engineGateReason || '', /alternância FSM/);

    // Ambas foram titulares FSM há 2 semanas → pool esvazia → relaxamento libera as duas.
    result = getRankedEligibleForPart(targetFSMPart, [targetFSMPart], [mockSister, sisterB],
        [fsmTitular(mockSister, 'q2-a', '2026-07-27'), fsmTitular(sisterB, 'q2-b', '2026-07-27')]);
    assert.equal(result.eligibleCandidates.length, 2, 'Parte nunca fica desamparada por Q2');
});

test('FILA DE DIRIGENTE EBC: bucket = nº de conduções do EBC na janela; quem dirigiu menos vem antes', () => {
    const elderB: Publisher = { ...mockElder, id: 'pub-elder-b', name: 'Ancião B' };
    const ebcPart: WorkbookPart = {
        ...targetTreasuresPart,
        id: 'part-ebc',
        section: 'Nossa Vida Cristã',
        tipoParte: 'Dirigente EBC',
        modalidade: 'Dirigente de EBC',
        tituloParte: 'Estudo Bíblico de Congregação',
    };
    const history = [
        h(mockElder, { id: 'e1', weekId: '2026-10', date: '2026-03-02', section: 'Nossa Vida Cristã', tipoParte: 'Dirigente EBC', modalidade: 'Dirigente de EBC' }),
        h(mockElder, { id: 'e2', weekId: '2026-18', date: '2026-04-27', section: 'Nossa Vida Cristã', tipoParte: 'Dirigente EBC', modalidade: 'Dirigente de EBC' }),
        h(elderB, { id: 'e3', weekId: '2026-14', date: '2026-03-30', section: 'Nossa Vida Cristã', tipoParte: 'Dirigente EBC', modalidade: 'Dirigente de EBC' }),
        h(elderB, { id: 'j1', weekId: '2026-29', date: '2026-07-27', section: TESOUROS, tipoParte: 'Joias Espirituais', modalidade: 'Discurso de Ensino' }),
    ];

    const result = getRankedEligibleForPart(ebcPart, [ebcPart], [mockElder, elderB], history);
    const a = result.allCandidates.find(c => c.publisher.id === mockElder.id);
    const b = result.allCandidates.find(c => c.publisher.id === elderB.id);

    assert.equal(a?.priorityBucket, 2);
    assert.equal(b?.priorityBucket, 1);
    assert.equal(result.eligibleCandidates[0]?.publisher.id, elderB.id, 'Fila cíclica de EBC vence proximidade/carga');
});

test('ALTA VISIBILIDADE + SECTION GATE (Cenário Renato 03/12 + 10/12): ancião descansado com sectionBlocked vence quem presidiu 1 semana antes', () => {
    const renato: Publisher = { ...mockElder, id: 'pub-renato', name: 'Renato Oliveira' };
    const domingos: Publisher = { ...mockElder, id: 'pub-domingos', name: 'Domingos Leite' };
    const ebcDec07: WorkbookPart = {
        ...targetTreasuresPart,
        id: 'part-ebc-1207',
        weekId: '2026-12-07',
        date: '2026-12-07',
        section: 'Nossa Vida Cristã',
        tipoParte: 'Dirigente EBC',
        modalidade: 'Dirigente de EBC',
        tituloParte: 'Estudo Bíblico de Congregação',
    };
    const history = [
        // Renato fez EBC em 21/09 e PVC em 28/09 (sectionBlocked=false), MAS presidiu 1 semana antes (30/11)!
        h(renato, { id: 'r-ebc', weekId: '2026-09-21', date: '2026-09-21', section: 'Nossa Vida Cristã', tipoParte: 'Dirigente EBC', modalidade: 'Dirigente de EBC' }),
        h(renato, { id: 'r-pvc', weekId: '2026-09-28', date: '2026-09-28', section: 'Nossa Vida Cristã', tipoParte: 'Parte Vida Cristã', modalidade: 'Discurso de Ensino' }),
        h(renato, { id: 'r-pres', weekId: '2026-11-30', date: '2026-11-30', section: 'Início da Reunião', tipoParte: 'Presidente', modalidade: 'Presidência' }),
        // Domingos fez EBC em 14/09 (sectionBlocked=true pois deve PVC), MAS está 100% descansado (proximityCost=0)!
        h(domingos, { id: 'd-ebc', weekId: '2026-09-14', date: '2026-09-14', section: 'Nossa Vida Cristã', tipoParte: 'Dirigente EBC', modalidade: 'Dirigente de EBC' }),
    ];

    const result = getRankedEligibleForPart(ebcDec07, [ebcDec07], [renato, domingos], history);
    assert.deepEqual(result.eligibleCandidates.map(c => c.publisher.id), [domingos.id], 'Domingos (descansado) deve vencer Renato (presidiu há 1 semana)');
    const renatoCand = result.allCandidates.find(c => c.publisher.id === renato.id);
    assert.equal(renatoCand?.highVisibilityBlocked, true);
    assert.equal(renatoCand?.highVisibilityConflictPart, 'Presidente');
    assert.equal(result.gateRelaxation.highVisibilityRelaxed, false);
});

test('SECTION GATE NÃO DESTRUTIVO: não troca candidato descansado (proximityCost=0) por alguém com parte comum na semana anterior', () => {
    const recentElder: Publisher = { ...mockElder, id: 'pub-recent', name: 'Ancião Semana Anterior' };
    const restedElder: Publisher = { ...mockElder, id: 'pub-rested', name: 'Ancião Descansado' };
    const history = [
        // recentElder quitou dívida de seção com Joias há 1 semana (sectionBlocked=false, mas proximityCost=0.75)
        h(recentElder, { id: 'rec-dt', weekId: '2026-22', date: '2026-06-15', section: TESOUROS, tipoParte: 'Discurso Tesouros', modalidade: 'Discurso de Ensino' }),
        h(recentElder, { id: 'rec-je', weekId: '2026-29', date: '2026-08-03', section: TESOUROS, tipoParte: 'Joias Espirituais', modalidade: 'Discurso de Ensino' }),
        // restedElder deve Joias (sectionBlocked=true), mas está há 6 semanas sem parte (proximityCost=0)
        h(restedElder, { id: 'res-dt', weekId: '2026-24', date: '2026-06-29', section: TESOUROS, tipoParte: 'Discurso Tesouros', modalidade: 'Discurso de Ensino' }),
    ];

    const result = getRankedEligibleForPart(targetTreasuresPart, [targetTreasuresPart], [recentElder, restedElder], history);
    assert.equal(result.eligibleCandidates[0]?.publisher.id, restedElder.id, 'Candidato descansado vence sectionGate para não forçar semanas seguidas');
    assert.equal(result.gateRelaxation.sectionRelaxed, true);
});

test('ALTA VISIBILIDADE: relaxa em cascata quando não há outro ancião livre e reporta gateRelaxation com precisão', () => {
    const renato: Publisher = { ...mockElder, id: 'pub-renato', name: 'Renato Oliveira' };
    const presDec14: WorkbookPart = {
        ...targetTreasuresPart,
        id: 'part-pres-1214',
        weekId: '2026-12-14',
        date: '2026-12-14',
        section: 'Início da Reunião',
        tipoParte: 'Presidente',
        modalidade: 'Presidência',
        tituloParte: 'Presidente',
    };
    const historySamePart = [
        h(renato, { id: 'r-p1', weekId: '2026-11-30', date: '2026-11-30', section: 'Início da Reunião', tipoParte: 'Presidente', modalidade: 'Presidência' }),
    ];
    const resSame = getRankedEligibleForPart(presDec14, [presDec14], [renato], historySamePart);
    assert.equal(resSame.eligibleCandidates[0]?.publisher.id, renato.id);
    assert.equal(resSame.gateRelaxation.samePartRelaxed, true);
    assert.equal(resSame.gateRelaxation.highVisibilityRelaxed, false);

    const ebcDec07: WorkbookPart = {
        ...presDec14,
        id: 'part-ebc-1207',
        weekId: '2026-12-07',
        date: '2026-12-07',
        section: 'Nossa Vida Cristã',
        tipoParte: 'Dirigente EBC',
        modalidade: 'Dirigente de EBC',
        tituloParte: 'Dirigente EBC',
    };
    const resCross = getRankedEligibleForPart(ebcDec07, [ebcDec07], [renato], historySamePart);
    assert.equal(resCross.eligibleCandidates[0]?.publisher.id, renato.id);
    assert.equal(resCross.gateRelaxation.highVisibilityRelaxed, true);
    assert.equal(resCross.gateRelaxation.samePartRelaxed, false);
});

test('MESMA SEMANA (anti-duplicidade pós-renomeação): detecta presidente pelo id/alias mesmo com nome antigo na parte', () => {
    const edmardo: Publisher = {
        ...mockElder,
        id: '23',
        name: 'Edmardo José Queiroz',
        aliases: ['Edmardo Queiroz'],
    };
    const outroAnciao: Publisher = {
        ...mockElder,
        id: '28',
        name: 'Edmilson Monteiro',
    };

    const presPart: WorkbookPart = {
        ...targetTreasuresPart,
        id: 'part-pres-2412',
        weekId: '2026-12-21',
        date: '2026-12-21',
        section: 'Início da Reunião',
        tipoParte: 'Presidente',
        modalidade: 'Presidência',
        tituloParte: 'Presidente',
        resolvedPublisherId: '23',
        resolvedPublisherName: 'Edmardo Queiroz', // nome antigo gravado antes da renomeação
    };
    const vidaCristaPart: WorkbookPart = {
        ...targetTreasuresPart,
        id: 'part-vc-2412',
        weekId: '2026-12-21',
        date: '2026-12-21',
        section: 'Nossa Vida Cristã',
        tipoParte: 'Parte Vida Cristã',
        modalidade: 'Discurso de Ensino',
        tituloParte: '7. Pense nas consequências',
    };

    const result = getRankedEligibleForPart(
        vidaCristaPart,
        [presPart, vidaCristaPart],
        [edmardo, outroAnciao],
        [],
    );

    const edmardoCand = result.allCandidates.find(c => c.publisher.id === '23');
    assert.equal(edmardoCand?.eligible, false, 'Edmardo já é Presidente nesta semana e não pode ser duplicado');
    assert.equal(edmardoCand?.reason, 'Já tem designação nesta semana');
    assert.equal(result.eligibleCandidates[0]?.publisher.id, '28');
});

test('APOIO MECÂNICO ESCALONADO: relaxa primeiro Microfone (nível 1) e protege Cabine de Som (nível 4)', () => {
    const irmaoSom: Publisher = { ...mockElder, id: 'pub-som', name: 'A Irmão Som' };
    const irmaoMic: Publisher = { ...mockElder, id: 'pub-mic', name: 'B Irmão Microfone' };
    const parteAlvo: WorkbookPart = {
        ...targetTreasuresPart,
        id: 'part-vc-mech',
        weekId: '2026-12-21',
        date: '2026-12-21',
        section: 'Nossa Vida Cristã',
        tipoParte: 'Parte Vida Cristã',
        modalidade: 'Discurso de Ensino',
    };

    const result = getRankedEligibleForPart(
        parteAlvo,
        [parteAlvo],
        [irmaoSom, irmaoMic],
        [],
        {
            mechanicalAssignments: [
                { id: '1', publisher_id: 'pub-som', date: '2026-12-21', type: 'audio_console', label: 'Operador de Áudio', slot: 0 },
                { id: '2', publisher_id: 'pub-mic', date: '2026-12-21', type: 'mics', label: 'Microfone Volante 1', slot: 0 },
            ],
        },
    );

    assert.equal(result.eligibleCandidates[0]?.publisher.id, 'pub-mic', 'Relaxa para Microfone (nível 1) e preserva a Cabine de Som (nível 4)');
    assert.equal(result.eligibleCandidates[0]?.mechanicalConflictLevel, 1);
});

test('APOIO MECÂNICO BAIXO PESO: nunca troca candidato descansado na RVM por alguém com parte recente, nem distorce carga por Microfone', () => {
    const irmaoSomDescansado: Publisher = { ...mockElder, id: 'pub-som-desc', name: 'A Som Descansado' };
    const irmaoLivreRecente: Publisher = { ...mockElder, id: 'pub-livre-rec', name: 'B Livre Recente' };
    const parteAlvo: WorkbookPart = {
        ...targetTreasuresPart,
        id: 'part-vc-peso',
        weekId: '2026-12-21',
        date: '2026-12-21',
        section: 'Nossa Vida Cristã',
        tipoParte: 'Parte Vida Cristã',
        modalidade: 'Discurso de Ensino',
    };

    // Livre fez parte na semana anterior (proximityCost > 0); Som está descansado (proximityCost = 0)
    const history = [
        h(irmaoLivreRecente, { id: 'h-rec', weekId: '2026-12-14', date: '2026-12-14', section: 'Tesouros', tipoParte: 'Discurso Tesouros', modalidade: 'Discurso de Ensino' }),
    ];

    const resProx = getRankedEligibleForPart(
        parteAlvo,
        [parteAlvo],
        [irmaoSomDescansado, irmaoLivreRecente],
        history,
        {
            mechanicalAssignments: [
                { id: '1', publisher_id: 'pub-som-desc', date: '2026-12-21', type: 'audio_console', label: 'Operador de Áudio', slot: 0 },
            ],
        },
    );
    assert.equal(resProx.eligibleCandidates[0]?.publisher.id, 'pub-som-desc', 'Nunca sacrifica irmão descansado na RVM por irmão recente só por apoio mecânico');
    assert.equal(resProx.gateRelaxation.mechanicalConflictRelaxed, true);
    assert.equal(resProx.gateRelaxation.mechanicalConflictLevelUsed, 4);

    // Microfone (nível 1) com carga 0 deve vencer Livre (nível 0) com carga maior na janela ±12 sem.
    const irmaoMicLeve: Publisher = { ...mockElder, id: 'pub-mic-0', name: 'A Mic Carga Zero' };
    const irmaoLivreCarregado: Publisher = { ...mockElder, id: 'pub-livre-2', name: 'B Livre Carga Maior' };
    const historyLoad = [
        h(irmaoLivreCarregado, { id: 'hl-1', weekId: '2026-10-12', date: '2026-10-12', section: 'Tesouros', tipoParte: 'Discurso Tesouros', modalidade: 'Discurso de Ensino' }),
        h(irmaoLivreCarregado, { id: 'hl-2', weekId: '2026-11-02', date: '2026-11-02', section: 'Tesouros', tipoParte: 'Joias Espirituais', modalidade: 'Discurso de Ensino' }),
    ];
    const resMic = getRankedEligibleForPart(
        parteAlvo,
        [parteAlvo],
        [irmaoMicLeve, irmaoLivreCarregado],
        historyLoad,
        {
            mechanicalAssignments: [
                { id: '2', publisher_id: 'pub-mic-0', date: '2026-12-21', type: 'mics', label: 'Microfone Volante', slot: 0 },
            ],
        },
    );
    assert.equal(resMic.eligibleCandidates[0]?.publisher.id, 'pub-mic-0', 'Microfone (nível 1) não pode distorcer a carga teocrática da RVM');
});

test('ORAÇÃO FINAL: isenta de restrição mecânica e escalona relaxamento RVM do menos absorvente ao Presidente', () => {
    const presRenomeado: Publisher = { ...mockElder, id: 'p-pres', name: 'Edmardo José Queiroz', aliases: ['Edmardo Queiroz'] };
    const ebcPub: Publisher = { ...mockElder, id: 'p-ebc', name: 'Dirigente EBC' };
    const discursoPub: Publisher = { ...mockElder, id: 'p-disc', name: 'Discurso Tesouros' };
    const estudantePub: Publisher = { ...mockElder, id: 'p-est', name: 'Estudante Leitura' };

    const weekId = '2026-12-21';
    const oracaoFinal: WorkbookPart = {
        ...targetTreasuresPart,
        id: 'part-oracao-final',
        weekId,
        date: weekId,
        section: 'Final da Reunião',
        tipoParte: 'Oração Final',
        modalidade: 'Oração',
        tituloParte: 'Oração Final',
    };
    const weekParts: WorkbookPart[] = [
        { ...targetTreasuresPart, id: 'wp-1', weekId, date: weekId, tipoParte: 'Presidente', modalidade: 'Presidência', resolvedPublisherId: 'p-pres', resolvedPublisherName: 'Edmardo Queiroz' },
        { ...targetTreasuresPart, id: 'wp-2', weekId, date: weekId, tipoParte: 'Dirigente EBC', modalidade: 'Dirigente de EBC', resolvedPublisherId: 'p-ebc', resolvedPublisherName: 'Dirigente EBC' },
        { ...targetTreasuresPart, id: 'wp-3', weekId, date: weekId, tipoParte: 'Discurso Tesouros', modalidade: 'Discurso de Ensino', resolvedPublisherId: 'p-disc', resolvedPublisherName: 'Discurso Tesouros' },
        { ...targetTreasuresPart, id: 'wp-4', weekId, date: weekId, tipoParte: 'Leitura da Bíblia', modalidade: 'Leitura de Estudante', resolvedPublisherId: 'p-est', resolvedPublisherName: 'Estudante Leitura' },
        oracaoFinal,
    ];

    const res = getRankedEligibleForPart(oracaoFinal, weekParts, [presRenomeado, ebcPub, discursoPub, estudantePub], [], {
        mechanicalAssignments: [
            { id: '1', publisher_id: 'p-est', date: weekId, type: 'audio_console', label: 'Operador de Áudio', slot: 0 },
        ],
    });

    const bEst = res.allCandidates.find(c => c.publisher.id === 'p-est')?.priorityBucket;
    const bDisc = res.allCandidates.find(c => c.publisher.id === 'p-disc')?.priorityBucket;
    const bEbc = res.allCandidates.find(c => c.publisher.id === 'p-ebc')?.priorityBucket;
    const bPres = res.allCandidates.find(c => c.publisher.id === 'p-pres')?.priorityBucket;

    assert.equal(bEst, 2, 'Estudante/Ajudante = bucket 2 (primeiro a relaxar)');
    assert.equal(bDisc, 3, 'Discurso/Ensino = bucket 3');
    assert.equal(bEbc, 4, 'EBC (30 min) = bucket 4');
    assert.equal(bPres, 5, 'Presidente (mesmo renomeado) = bucket 5 (último recurso)');
    assert.equal(res.eligibleCandidates[0]?.publisher.id, 'p-est', 'Oração Final ignora cabine de som e escolhe parte menos absorvente');
});

test('NÍVEL 1 — Parte Vida Cristã resolve para Parte na Vida Cristã (bloqueia PVC recente e NÃO bloqueia Discurso Tesouros)', () => {
    const anciaoFezTesouros: Publisher = { ...mockElder, id: 'e-tes', name: 'Jairo Tesouros' };
    const anciaoFezPvc: Publisher = { ...mockElder, id: 'e-pvc', name: 'Diego Vida Crista' };

    const targetPvc: WorkbookPart = {
        ...targetTreasuresPart,
        id: 'part-vc-target',
        weekId: '2026-12-21',
        date: '2026-12-21',
        section: 'Nossa Vida Cristã',
        tipoParte: 'Parte Vida Cristã',
        modalidade: 'Discurso de Ensino',
        tituloParte: '7. Pense nas consequências',
    };

    const history: HistoryRecord[] = [
        h(anciaoFezTesouros, {
            id: 'h-tes',
            weekId: '2026-11-30',
            date: '2026-11-30',
            section: 'Tesouros da Palavra de Deus',
            tipoParte: 'Discurso Tesouros',
            modalidade: 'Discurso de Ensino',
        }),
        h(anciaoFezPvc, {
            id: 'h-pvc',
            weekId: '2026-12-14',
            date: '2026-12-14',
            section: 'Nossa Vida Cristã',
            tipoParte: 'Parte Vida Cristã',
            modalidade: 'Discurso de Ensino',
        }),
    ];

    const res = getRankedEligibleForPart(targetPvc, [targetPvc], [anciaoFezTesouros, anciaoFezPvc], history);
    assert.equal(res.scoringPartType, 'Parte na Vida Cristã');

    const cTes = res.allCandidates.find(c => c.publisher.id === 'e-tes');
    const cPvc = res.allCandidates.find(c => c.publisher.id === 'e-pvc');
    assert.equal(cTes?.samePartBlocked, false, 'Quem fez Discurso Tesouros NÃO pode sofrer samePartBlocked em Parte Vida Cristã');
    assert.equal(cPvc?.samePartBlocked, true, 'Quem fez Parte Vida Cristã na semana anterior DEVE sofrer samePartBlocked');
    assert.equal(res.eligibleCandidates[0]?.publisher.id, 'e-tes');
});

test('NÍVEL 1 — Consideração FSM e Necessidades Locais (modalidade Discurso de Ensino) resolvem tipo canônico próprio', () => {
    const elderA: Publisher = { ...mockElder, id: 'e-a', name: 'Ancião A' };
    const partFsmDisc: WorkbookPart = {
        ...targetTreasuresPart,
        id: 'part-fsm-disc',
        weekId: '2027-01-04',
        date: '2027-01-04',
        section: 'Faça Seu Melhor no Ministério',
        tipoParte: 'O que você diria?',
        modalidade: 'Discurso de Ensino',
        tituloParte: '6. O que você diria?',
    };
    const partLocalNeeds: WorkbookPart = {
        ...targetTreasuresPart,
        id: 'part-local-needs',
        weekId: '2027-01-04',
        date: '2027-01-04',
        section: 'Nossa Vida Cristã',
        tipoParte: 'Necessidades Locais',
        modalidade: 'Discurso de Ensino',
        tituloParte: '7. Necessidades locais',
    };

    const resFsm = getRankedEligibleForPart(partFsmDisc, [partFsmDisc], [elderA], []);
    const resLn = getRankedEligibleForPart(partLocalNeeds, [partLocalNeeds], [elderA], []);
    assert.equal(resFsm.scoringPartType, 'Consideração FSM');
    assert.equal(resLn.scoringPartType, 'Necessidades Locais');
});

test('NÍVEL 1 — Desempates 4 e 5 (ID-first) enxergam histórico de publicador renomeado e com espaço sobrando', () => {
    const renomeada: Publisher = {
        ...mockElder,
        id: '79',
        name: 'Ágatha Silva',
        gender: 'sister',
        condition: 'Publicador',
        aliases: ['Ágatha do Nascimento'],
        privileges: { canGiveTalks: false, canConductCBS: false, canReadCBS: false, canPray: false, canPreside: false },
        privilegesBySection: { canParticipateInMinistry: true, canParticipateInLife: false, canParticipateInTreasures: false },
    };
    const poucoUsada: Publisher = {
        ...renomeada,
        id: '843',
        name: 'Elisa Oliveira',
        aliases: [],
    };

    const targetDemo: WorkbookPart = {
        ...targetTreasuresPart,
        id: 'part-demo-id',
        weekId: '2027-01-25',
        date: '2027-01-25',
        section: 'Faça Seu Melhor no Ministério',
        tipoParte: 'Fazendo Discípulos',
        modalidade: 'Demonstração',
        tituloParte: '4. Fazendo discípulos',
    };

    // Ambas com proximityCost=0 e recentCount=0 (±12 sem), mas Ágatha teve 3 partes mais recentes sob o nome antigo
    // enquanto Elisa teve 1 parte mais antiga gravada com espaço no fim do nome.
    const history: HistoryRecord[] = [
        { ...h(renomeada, { id: 'h-ag-1', weekId: '2026-09-28', date: '2026-09-28', section: 'Faça Seu Melhor no Ministério', tipoParte: 'Iniciando Conversas', modalidade: 'Demonstração' }), resolvedPublisherName: 'Ágatha do Nascimento' },
        { ...h(renomeada, { id: 'h-ag-2', weekId: '2026-08-10', date: '2026-08-10', section: 'Faça Seu Melhor no Ministério', tipoParte: 'Iniciando Conversas', modalidade: 'Demonstração' }), resolvedPublisherName: 'Ágatha do Nascimento' },
        { ...h(poucoUsada, { id: 'h-el-1', weekId: '2026-06-15', date: '2026-06-15', section: 'Faça Seu Melhor no Ministério', tipoParte: 'Iniciando Conversas', modalidade: 'Demonstração' }), resolvedPublisherName: 'Elisa Oliveira ' },
    ];

    const res = getRankedEligibleForPart(targetDemo, [targetDemo], [renomeada, poucoUsada], history);
    assert.equal(res.eligibleCandidates[0]?.publisher.id, '843', 'Elisa (mais esquecida e menos participações) deve vencer Ágatha renomeada por ID-first');
});

test('NÍVEL 1 — Q2 (alternância) e Q3 (par recente) operam por ID e reconhecem pares em seq consecutivo (N e N+1)', () => {
    const titular: Publisher = {
        ...mockElder,
        id: 'pub-tit',
        name: 'Maria Nova',
        gender: 'sister',
        condition: 'Publicador',
        aliases: ['Maria Antiga'],
        privileges: { canGiveTalks: false, canConductCBS: false, canReadCBS: false, canPray: false, canPreside: false },
        privilegesBySection: { canParticipateInMinistry: true, canParticipateInLife: false, canParticipateInTreasures: false },
    };
    const ajudanteRepetida: Publisher = { ...titular, id: 'pub-aj-rep', name: 'Ana Nova', aliases: ['Ana Antiga'] };
    const ajudanteLivre: Publisher = { ...titular, id: 'pub-aj-livre', name: 'Carla Livre', aliases: [] };

    const titPart: WorkbookPart = {
        ...targetTreasuresPart,
        id: 'part-tit-w2',
        weekId: '2026-12-21',
        date: '2026-12-21',
        seq: 9,
        section: 'Faça Seu Melhor no Ministério',
        tipoParte: 'Iniciando Conversas',
        modalidade: 'Demonstração',
        funcao: 'Titular',
        tituloParte: '4. Iniciando conversas',
        resolvedPublisherId: 'pub-tit',
        resolvedPublisherName: 'Maria Antiga',
    };
    const ajPart: WorkbookPart = {
        ...titPart,
        id: 'part-aj-w2',
        seq: 10,
        tipoParte: 'Iniciando Conversas (Ajudante)',
        funcao: 'Ajudante',
        tituloParte: '4. Iniciando conversas - Ajudante',
        resolvedPublisherId: undefined,
        resolvedPublisherName: '',
    };

    // Histórico 2 semanas antes com Titular em seq=9 e Ajudante em seq=10, ambos sob nomes antigos
    const history: HistoryRecord[] = [
        {
            ...h(titular, { id: 'h-t-prev', weekId: '2026-12-07', date: '2026-12-07', seq: 9, section: 'Faça Seu Melhor no Ministério', tipoParte: 'Iniciando Conversas', modalidade: 'Demonstração', funcao: 'Titular', tituloParte: '4. Iniciando conversas' }),
            resolvedPublisherName: 'Maria Antiga',
        },
        {
            ...h(ajudanteRepetida, { id: 'h-a-prev', weekId: '2026-12-07', date: '2026-12-07', seq: 10, section: 'Faça Seu Melhor no Ministério', tipoParte: 'Iniciando Conversas (Ajudante)', modalidade: 'Demonstração', funcao: 'Ajudante', tituloParte: '4. Iniciando conversas - Ajudante' }),
            resolvedPublisherName: 'Ana Antiga',
        },
    ];

    const res = getRankedEligibleForPart(ajPart, [titPart, ajPart], [titular, ajudanteRepetida, ajudanteLivre], history);
    const cRep = res.allCandidates.find(c => c.publisher.id === 'pub-aj-rep');
    assert.ok(cRep?.engineGateReason, 'Ajudante renomeada com histórico recente (seq N+1) deve disparar gate Q2/Q3 por ID');
    assert.equal(res.eligibleCandidates[0]?.publisher.id, 'pub-aj-livre');
});

test('S-38-T §9: "O que você diria?" legado como Demonstração rankeia como Discurso de Ensino (midweek.ministry_discussion)', () => {
    const anciaoEnsino: Publisher = {
        ...mockElder,
        id: 'pub-anciao-ensino',
        name: 'Ancião Ensino',
        canonicalProfile: {
            contractVersion: '2026-12-06.01',
            firstName: 'Ancião',
            middleName: null,
            lastName: 'Ensino',
            nameSuffix: null,
            preferredName: null,
            extendedPrivileges: ['midweek.ministry_discussion'],
            congregationRoles: [],
            domainCapabilities: [],
        },
    };
    const irmaDemo: Publisher = {
        ...mockElder,
        id: 'pub-irma-demo',
        name: 'Irmã Demo',
        gender: 'sister',
        condition: 'Publicador',
        privileges: { canGiveTalks: false, canConductCBS: false, canReadCBS: false, canPray: false, canPreside: false },
        privilegesBySection: { canParticipateInMinistry: true, canParticipateInLife: false, canParticipateInTreasures: false },
        canonicalProfile: {
            contractVersion: '2026-12-06.01',
            firstName: 'Irmã',
            middleName: null,
            lastName: 'Demo',
            nameSuffix: null,
            preferredName: null,
            extendedPrivileges: ['midweek.student_init_call', 'midweek.student_return_visit', 'midweek.student_bible_study'],
            congregationRoles: [],
            domainCapabilities: [],
        },
    };

    const legacyOqvdPart: WorkbookPart = {
        ...targetTreasuresPart,
        id: 'part-oqvd-legacy',
        weekId: '2026-12-14',
        date: '2026-12-14',
        seq: 15,
        section: 'Faça Seu Melhor no Ministério',
        tipoParte: 'Parte Ministério',
        modalidade: 'Demonstração',
        funcao: 'Titular',
        tituloParte: '6. O que você diria?',
    };

    const res = getRankedEligibleForPart(legacyOqvdPart, [legacyOqvdPart], [anciaoEnsino, irmaDemo], []);
    assert.deepEqual(res.eligibleCandidates.map(c => c.publisher.id), ['pub-anciao-ensino']);
    const sisterCand = res.allCandidates.find(c => c.publisher.id === 'pub-irma-demo');
    assert.equal(sisterCand?.eligible, false);
});

test('S-38-T §6: ancião em parte de estudante depende de privilégio granular (e entra na Faixa 0 em seca sem flag legado)', () => {
    const anciaoComGranular: Publisher = {
        ...mockElder,
        id: 'pub-elder-gran',
        name: 'Ancião Granular',
        privileges: { ...mockElder.privileges, elderCanDoStudentParts: false },
        canonicalProfile: {
            contractVersion: '2026-12-06.01',
            firstName: 'Ancião',
            middleName: null,
            lastName: 'Granular',
            nameSuffix: null,
            preferredName: null,
            extendedPrivileges: ['midweek.student_talk'],
            congregationRoles: [],
            domainCapabilities: [],
        },
    };
    const anciaoSoLegado: Publisher = {
        ...mockElder,
        id: 'pub-elder-legacy-only',
        name: 'Ancião Só Legado',
        privileges: { ...mockElder.privileges, elderCanDoStudentParts: true },
        canonicalProfile: {
            contractVersion: '2026-12-06.01',
            firstName: 'Ancião',
            middleName: null,
            lastName: 'Só Legado',
            nameSuffix: null,
            preferredName: null,
            extendedPrivileges: ['midweek.treasures_talk'],
            congregationRoles: [],
            domainCapabilities: [],
        },
    };
    const estudanteDiscurso: WorkbookPart = {
        ...targetTreasuresPart,
        id: 'part-est-disc',
        weekId: '2027-01-18',
        date: '2027-01-18',
        seq: 13,
        section: 'Faça Seu Melhor no Ministério',
        tipoParte: 'Discurso de Estudante',
        modalidade: 'Discurso de Estudante',
        funcao: 'Titular',
        tituloParte: '6. Explicando suas crenças',
        descricaoParte: 'Discurso. ijwbq artigo 195 — Tema: O que a Bíblia diz?',
    };

    const res = getRankedEligibleForPart(estudanteDiscurso, [estudanteDiscurso], [anciaoComGranular, anciaoSoLegado], []);
    assert.deepEqual(res.eligibleCandidates.map(c => c.publisher.id), ['pub-elder-gran']);
    const legacyCand = res.allCandidates.find(c => c.publisher.id === 'pub-elder-legacy-only');
    assert.equal(legacyCand?.eligible, false);
});

test('REGRESSÃO 2026-12-14 (M-1 + Ajuste Fino 2026-12-10.01): Presidente FDS não infla bucket de Renato e Renato vence Eliezer (que presidiu semana anterior)', () => {
    const eliezer: Publisher = { ...mockElder, id: '3', name: 'Eliezer Josias Rosa', aliases: ['Eliezer Rosa'] };
    const renato: Publisher = { ...mockElder, id: '19', name: 'Renato Oliveira' };
    const presDec14: WorkbookPart = {
        ...targetTreasuresPart,
        id: 'part-pres-2026-12-14',
        weekId: '2026-12-14',
        date: '2026-12-14',
        seq: 1,
        section: 'Início da Reunião',
        tipoParte: 'Presidente',
        modalidade: 'Presidência',
        tituloParte: 'Presidente',
    };

    const history: HistoryRecord[] = [
        // 4 presidências RVM para Eliezer (inclui semana imediatamente anterior 07/12) + partes próximas
        h(eliezer, { id: 'e-p1', weekId: '2026-03-02', date: '2026-03-02', section: 'Início da Reunião', tipoParte: 'Presidente', modalidade: 'Presidência' }),
        h(eliezer, { id: 'e-p2', weekId: '2026-07-20', date: '2026-07-20', section: 'Início da Reunião', tipoParte: 'Presidente', modalidade: 'Presidência' }),
        h(eliezer, { id: 'e-p3', weekId: '2026-10-12', date: '2026-10-12', section: 'Início da Reunião', tipoParte: 'Presidente', modalidade: 'Presidência' }),
        h(eliezer, { id: 'e-j1', weekId: '2026-11-23', date: '2026-11-23', section: TESOUROS, tipoParte: 'Joias Espirituais', modalidade: 'Discurso de Ensino' }),
        h(eliezer, { id: 'e-p4', weekId: '2026-12-07', date: '2026-12-07', section: 'Início da Reunião', tipoParte: 'Presidente', modalidade: 'Presidência' }),
        h(eliezer, { id: 'e-t1', weekId: '2026-12-28', date: '2026-12-28', section: TESOUROS, tipoParte: 'Discurso Tesouros', modalidade: 'Discurso de Ensino' }),
        h(eliezer, { id: 'e-ebc', weekId: '2027-01-04', date: '2027-01-04', section: 'Nossa Vida Cristã', tipoParte: 'Dirigente EBC', modalidade: 'Dirigente de EBC' }),

        // 4 presidências RVM para Renato + 3 Presidente FDS (NÃO podem entrar no bucket M-1!) + Boletim CG em 30/11 + Joias em 28/12
        h(renato, { id: 'r-p1', weekId: '2026-01-05', date: '2026-01-05', section: 'Início da Reunião', tipoParte: 'Presidente', modalidade: 'Presidência' }),
        h(renato, { id: 'r-p2', weekId: '2026-04-27', date: '2026-04-27', section: 'Início da Reunião', tipoParte: 'Presidente', modalidade: 'Presidência' }),
        h(renato, { id: 'r-p3', weekId: '2026-07-06', date: '2026-07-06', section: 'Início da Reunião', tipoParte: 'Presidente', modalidade: 'Presidência' }),
        h(renato, { id: 'r-fds1', weekId: '2026-10-19', date: '2026-10-25', section: 'Fim de Semana', tipoParte: 'Presidente FDS', modalidade: 'Discurso de Ensino' }),
        h(renato, { id: 'r-fds2', weekId: '2026-10-26', date: '2026-11-01', section: 'Fim de Semana', tipoParte: 'Presidente FDS', modalidade: 'Discurso de Ensino' }),
        h(renato, { id: 'r-p4', weekId: '2026-11-30', date: '2026-11-30', section: 'Início da Reunião', tipoParte: 'Presidente', modalidade: 'Presidência' }),
        h(renato, { id: 'r-ev1', weekId: '2026-11-30', date: '2026-11-30', section: 'Nossa Vida Cristã', tipoParte: 'Evento Especial', modalidade: 'Discurso de Ensino' }),
        h(renato, { id: 'r-j1', weekId: '2026-12-28', date: '2026-12-28', section: TESOUROS, tipoParte: 'Joias Espirituais', modalidade: 'Discurso de Ensino' }),
        h(renato, { id: 'r-fds3', weekId: '2027-01-18', date: '2027-01-24', section: 'Fim de Semana', tipoParte: 'Presidente FDS', modalidade: 'Discurso de Ensino' }),
    ];

    const res = getRankedEligibleForPart(presDec14, [presDec14], [eliezer, renato], history);
    assert.deepEqual(res.eligibleCandidates.map(c => c.publisher.id), ['19', '3'], 'Renato deve ficar em 1º e Eliezer em 2º');
    const renatoCand = res.eligibleCandidates[0];
    const eliezerCand = res.eligibleCandidates[1];
    assert.equal(renatoCand.priorityBucket, 4, 'Presidente FDS não pode somar na fila M-1 de Presidência RVM');
    assert.equal(eliezerCand.priorityBucket, 4);
    assert.equal(renatoCand.scoreData.details.proximityCost, 1.305);
    assert.equal(eliezerCand.scoreData.details.proximityCost, 3.13);
});

test('Inversão FSM (1-shot no motor): exclui Titular de Demonstração, isenta Q2 como Ajudante na próxima 1 demonstração e volta ao normal depois', () => {
    const baseSister: Publisher = {
        ...mockElder,
        id: 'sis-inv',
        name: 'Marta Inversão',
        gender: 'sister',
        condition: 'Publicador',
        privileges: { canGiveTalks: false, canConductCBS: false, canReadCBS: false, canPray: false, canPreside: false },
        privilegesBySection: { canParticipateInMinistry: true, canParticipateInLife: false, canParticipateInTreasures: false },
        fsmNextAsHelperOnce: {
            active: true,
            sourceWeekId: '2027-01-04',
            sourcePartId: 'p-src',
            requestedAt: '2026-12-20T12:00:00Z',
        },
    };
    const titularSister: Publisher = {
        ...baseSister,
        id: 'sis-tit',
        name: 'Lúcia Titular',
        fsmNextAsHelperOnce: null,
    };

    const demoTitW2: WorkbookPart = {
        ...targetTreasuresPart,
        id: 'p-tit-w2',
        weekId: '2027-01-18',
        date: '2027-01-18',
        seq: 5,
        section: 'Faça Seu Melhor no Ministério',
        tipoParte: 'Iniciando Conversas',
        modalidade: 'Demonstração',
        funcao: 'Titular',
        tituloParte: '4. Iniciando conversas',
        resolvedPublisherId: undefined,
        resolvedPublisherName: '',
    };
    const demoTitFilledW2: WorkbookPart = {
        ...demoTitW2,
        resolvedPublisherId: titularSister.id,
        resolvedPublisherName: titularSister.name,
    };
    const demoAjW2: WorkbookPart = {
        ...demoTitW2,
        id: 'p-aj-w2',
        seq: 6,
        tipoParte: 'Iniciando Conversas (Ajudante)',
        funcao: 'Ajudante',
        tituloParte: '4. Iniciando conversas - Ajudante',
    };

    // Marta acabou de atuar como Ajudante em 2027-01-04 (porque a inversão foi aceita pelo parceiro)
    const historyAfterW1: HistoryRecord[] = [
        h(baseSister, {
            id: 'h-w1-aj',
            weekId: '2027-01-04',
            date: '2027-01-04',
            seq: 6,
            section: 'Faça Seu Melhor no Ministério',
            tipoParte: 'Iniciando Conversas (Ajudante)',
            modalidade: 'Demonstração',
            funcao: 'Ajudante',
            tituloParte: '4. Iniciando conversas - Ajudante',
        }),
    ];

    // Em 2027-01-18 (próxima demonstração após sourceWeekId):
    // 1) Marta NÃO é elegível como Titular
    const resTitW2 = getRankedEligibleForPart(demoTitW2, [demoTitW2], [baseSister, titularSister], historyAfterW1);
    const martaTitW2 = resTitW2.allCandidates.find(c => c.publisher.id === baseSister.id);
    assert.equal(martaTitW2?.eligible, false, 'Marta deve ficar bloqueada como Titular na próxima 1 demonstração');

    // 2) Marta É elegível como Ajudante e ISENTA do gate Q2 (não gera engineGateReason por ter sido Ajudante em 04/01)
    const resAjW2 = getRankedEligibleForPart(demoAjW2, [demoTitFilledW2, demoAjW2], [baseSister, titularSister], historyAfterW1);
    const martaAjW2 = resAjW2.allCandidates.find(c => c.publisher.id === baseSister.id);
    assert.equal(martaAjW2?.eligible, true, 'Marta deve estar elegível como Ajudante na próxima 1 demonstração');
    assert.equal(martaAjW2?.engineGateReason, undefined, 'Marta deve ficar isenta do gate Q2 de alternância para cumprir sua 1 demonstração como Ajudante');

    // Em 2027-02-01 (após cumprir 1 demonstração como Ajudante em 2027-01-18):
    // 3) Marta VOLTA ao normal e é elegível como Titular novamente!
    const historyAfterW2: HistoryRecord[] = [
        ...historyAfterW1,
        h(baseSister, {
            id: 'h-w2-aj',
            weekId: '2027-01-18',
            date: '2027-01-18',
            seq: 6,
            section: 'Faça Seu Melhor no Ministério',
            tipoParte: 'Iniciando Conversas (Ajudante)',
            modalidade: 'Demonstração',
            funcao: 'Ajudante',
            tituloParte: '4. Iniciando conversas - Ajudante',
        }),
    ];
    const demoTitW3: WorkbookPart = {
        ...demoTitW2,
        id: 'p-tit-w3',
        weekId: '2027-02-01',
        date: '2027-02-01',
    };
    const resTitW3 = getRankedEligibleForPart(demoTitW3, [demoTitW3], [baseSister, titularSister], historyAfterW2);
    const martaTitW3 = resTitW3.allCandidates.find(c => c.publisher.id === baseSister.id);
    assert.equal(martaTitW3?.eligible, true, 'Após cumprir 1 demonstração como Ajudante, Marta deve voltar a ser elegível como Titular');
});

test('M-14: menor restrito só pareia com pais em Ajudante e só é eleito Titular se houver responsável disponível/livre na semana', () => {
    const motherPub: Publisher = {
        ...mockSister,
        id: 'pub-mae-m14',
        name: 'Mãe Teste M14',
        parentIds: [],
        canPairWithNonParent: true,
    };
    const fatherPub: Publisher = {
        ...mockElder,
        id: 'pub-pai-m14',
        name: 'Pai Teste M14',
        parentIds: [],
        canPairWithNonParent: true,
    };
    const restrictedMinor: Publisher = {
        ...mockSister,
        id: 'pub-menor-m14',
        name: 'Filha Restrita M14',
        ageGroup: 'Jovem',
        canPairWithNonParent: false,
        parentIds: [motherPub.id, fatherPub.id],
    };
    const thirdPartySister: Publisher = {
        ...mockSister,
        id: 'pub-terceira-m14',
        name: 'Terceira Irmã M14',
        canPairWithNonParent: true,
    };

    const allPubs = [motherPub, fatherPub, restrictedMinor, thirdPartySister];

    const partTitularEmpty: WorkbookPart = {
        ...targetFSMPart,
        id: 'p-m14-tit',
        weekId: '2027-01-18',
        date: '2027-01-18',
        seq: 9,
        tipoParte: 'Iniciando Conversas',
        tituloParte: '4. Iniciando conversas',
        modalidade: 'Demonstração',
        funcao: 'Titular',
    };
    const partTitularMinor: WorkbookPart = {
        ...partTitularEmpty,
        resolvedPublisherId: restrictedMinor.id,
        resolvedPublisherName: restrictedMinor.name,
        rawPublisherName: restrictedMinor.name,
    };
    const partHelperEmpty: WorkbookPart = {
        ...partTitularEmpty,
        id: 'p-m14-aj',
        seq: 10,
        tipoParte: 'Iniciando Conversas (Ajudante)',
        tituloParte: '4. Iniciando conversas - Ajudante',
        funcao: 'Ajudante',
    };
    const fatherBusyPart: WorkbookPart = {
        ...targetTreasuresPart,
        id: 'p-m14-ebc',
        weekId: '2027-01-18',
        date: '2027-01-18',
        seq: 19,
        section: 'Nossa Vida Cristã',
        tipoParte: 'Dirigente EBC',
        tituloParte: '8. Estudo bíblico de congregação',
        modalidade: 'Dirigente EBC',
        funcao: 'Titular',
        resolvedPublisherId: fatherPub.id,
        resolvedPublisherName: fatherPub.name,
        rawPublisherName: fatherPub.name,
    };

    // 1. Com a menor como Titular e o Pai ocupado no EBC: Terceira Irmã é BLOQUEADA e apenas a Mãe é elegível como Ajudante
    const helperRanking = getRankedEligibleForPart(
        partHelperEmpty,
        [partTitularMinor, partHelperEmpty, fatherBusyPart],
        allPubs,
        []
    );
    const eligibleHelperIds = helperRanking.eligibleCandidates.map(c => c.publisher.id);
    assert.deepEqual(eligibleHelperIds, [motherPub.id], 'Somente a mãe livre deve ser elegível como ajudante da filha restrita');
    const thirdPartyStatus = helperRanking.allCandidates.find(c => c.publisher.id === thirdPartySister.id);
    assert.equal(thirdPartyStatus?.eligible, false);
    assert.match(thirdPartyStatus?.reason || '', /Titular menor\/restrito/i);

    // 2. Avaliando Titular com Mãe livre e Pai ocupado -> Filha Restrita É elegível
    const titularRankingMotherFree = getRankedEligibleForPart(
        partTitularEmpty,
        [partTitularEmpty, partHelperEmpty, fatherBusyPart],
        allPubs,
        []
    );
    const minorWhenMotherFree = titularRankingMotherFree.allCandidates.find(c => c.publisher.id === restrictedMinor.id);
    assert.equal(minorWhenMotherFree?.eligible, true, minorWhenMotherFree?.reason);

    // 3. Guarda anti-beco-sem-saída: Mãe também ocupada noutra parte da semana + Pai no EBC -> Filha Restrita NÃO é eleita Titular
    const motherBusyPart: WorkbookPart = {
        ...targetFSMPart,
        id: 'p-m14-other',
        weekId: '2027-01-18',
        date: '2027-01-18',
        seq: 12,
        tipoParte: 'Cultivando o Interesse',
        tituloParte: '5. Cultivando o interesse',
        resolvedPublisherId: motherPub.id,
        resolvedPublisherName: motherPub.name,
        rawPublisherName: motherPub.name,
    };
    const titularRankingNoParentFree = getRankedEligibleForPart(
        partTitularEmpty,
        [partTitularEmpty, partHelperEmpty, fatherBusyPart, motherBusyPart],
        allPubs,
        []
    );
    const minorWhenNoParentFree = titularRankingNoParentFree.allCandidates.find(c => c.publisher.id === restrictedMinor.id);
    assert.equal(minorWhenNoParentFree?.eligible, false);
    assert.match(minorWhenNoParentFree?.reason || '', /Nenhum pai\/responsável/i);

    // 4. S-38 §8 (Cultivando o Interesse): Pai livre (sexo oposto) + Mãe ocupada -> Filha Restrita é BLOQUEADA pois §8 exige mesmo sexo
    const partCultivandoTit: WorkbookPart = {
        ...partTitularEmpty,
        id: 'p-m14-cult',
        tipoParte: 'Cultivando o Interesse',
        tituloParte: '5. Cultivando o interesse',
    };
    const titularRankingCultOnlyFatherFree = getRankedEligibleForPart(
        partCultivandoTit,
        [partCultivandoTit, motherBusyPart],
        allPubs,
        []
    );
    const minorCultOnlyFatherFree = titularRankingCultOnlyFatherFree.allCandidates.find(c => c.publisher.id === restrictedMinor.id);
    assert.equal(minorCultOnlyFatherFree?.eligible, false, 'Em Cultivando o Interesse (§8), pai de sexo oposto não basta para liberar menor feminina');
});
