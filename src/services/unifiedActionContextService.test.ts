import test from 'node:test';
import assert from 'node:assert/strict';
import { EnumFuncao, EnumModalidade, type Publisher } from '../types';
import { createUnifiedActionContextService } from './unifiedActionContextServiceCore';
import { checkHardRuleViolation } from './unifiedActionService';

const publishers = [
    { id: 'pub-1', name: 'Carlos Dias', gender: 'brother' },
    { id: 'pub-2', name: 'Maria Souza', gender: 'sister' },
] as Publisher[];

test('resolvePublisherByName matches an exact publisher name ignoring case and whitespace', async () => {
    const service = createUnifiedActionContextService({
        publisherDirectoryReader: {
            loadAllPublishers: async () => publishers,
        },
        partContextReader: {
            getPartEligibilityRecord: async () => null,
            getWeekTitulares: async () => [],
        },
    });

    const publisher = await service.resolvePublisherByName('  carlos dias ');

    assert.equal(publisher?.id, 'pub-1');
});

test('buildEligibilityContext derives helper context and titular gender through the boundary', async () => {
    const service = createUnifiedActionContextService({
        publisherDirectoryReader: {
            loadAllPublishers: async () => publishers,
        },
        partContextReader: {
            getPartEligibilityRecord: async partId => {
                assert.equal(partId, 'part-1');
                return {
                    weekId: '2026-05-08',
                    tipoParte: 'Primeira Conversa',
                    modalidade: 'Demonstração',
                    date: '2026-05-08',
                    section: 'Faça Seu Melhor',
                    funcao: 'Ajudante',
                    partTitle: '5. Primeira Conversa - Ajudante',
                };
            },
            getWeekTitulares: async weekId => {
                assert.equal(weekId, '2026-05-08');
                return [{
                    partTitle: '5. Primeira Conversa',
                    resolvedPublisherName: 'Maria Souza',
                }];
            },
        },
    });

    const result = await service.buildEligibilityContext('part-1', 'Carlos Dias');

    assert.equal(result.publisher.id, 'pub-1');
    assert.equal(result.context.funcao, EnumFuncao.AJUDANTE);
    assert.equal(result.context.date, '2026-05-08');
    assert.equal(result.context.secao, 'Faça Seu Melhor');
    assert.equal(result.context.titularGender, 'sister');
});

test('buildEligibilityContext via getWeekParts propaga contexto M-14 bidirecional (Titular <-> Ajudante)', async () => {
    const familyPublishers = [
        { id: 'pub-minor', name: 'Sofia Ficticia', gender: 'sister', ageGroup: 'Jovem', canPairWithNonParent: false, parentIds: ['pub-mom'] },
        { id: 'pub-mom', name: 'Lucia Mae', gender: 'sister', ageGroup: 'Adulto', canPairWithNonParent: true, parentIds: [] },
        { id: 'pub-other', name: 'Helena Terceira', gender: 'sister', ageGroup: 'Adulto', canPairWithNonParent: true, parentIds: [] },
    ] as Publisher[];

    const weekParts = [
        {
            id: 'p-tit',
            weekId: '2027-01-18',
            date: '2027-01-18',
            section: 'Faça Seu Melhor no Ministério',
            tipoParte: 'Iniciando Conversas',
            modalidade: 'Demonstração',
            partTitle: '4. Iniciando conversas',
            seq: 4,
            funcao: 'Titular',
            resolvedPublisherId: 'pub-minor',
            resolvedPublisherName: 'Sofia Ficticia',
            status: 'PROPOSTA',
        },
        {
            id: 'p-ajud',
            weekId: '2027-01-18',
            date: '2027-01-18',
            section: 'Faça Seu Melhor no Ministério',
            tipoParte: 'Iniciando Conversas (Ajudante)',
            modalidade: 'Demonstração',
            partTitle: '4. Iniciando conversas - Ajudante',
            seq: 5,
            funcao: 'Ajudante',
            resolvedPublisherId: 'pub-other',
            resolvedPublisherName: 'Helena Terceira',
            status: 'PROPOSTA',
        },
    ];

    const service = createUnifiedActionContextService({
        publisherDirectoryReader: {
            loadAllPublishers: async () => familyPublishers,
        },
        partContextReader: {
            getPartEligibilityRecord: async partId => {
                const found = weekParts.find(p => p.id === partId);
                return found ? { ...found, date: found.date, section: found.section, tipoParte: found.tipoParte } : null;
            },
            getWeekTitulares: async () => [],
            getWeekParts: async () => weekParts,
        },
    });

    // Direção 1: avaliando terceira como Ajudante de titular menor restrita
    const helperRes = await service.buildEligibilityContext('p-ajud', 'Helena Terceira');
    assert.equal(helperRes.context.titularPublisherId, 'pub-minor');
    assert.equal(helperRes.context.titularCanPairWithNonParent, false);
    assert.deepEqual(helperRes.context.titularParentIds, ['pub-mom']);
    assert.match(checkHardRuleViolation(helperRes.publisher, helperRes.context) || '', /Hard Rule M-14/);

    // Mãe cadastrada em parentIds é liberada
    const momRes = await service.buildEligibilityContext('p-ajud', 'Lucia Mae');
    assert.equal(checkHardRuleViolation(momRes.publisher, momRes.context), null);

    // Direção 2: avaliando menor restrita como Titular quando já há terceira como Ajudante
    const titularRes = await service.buildEligibilityContext('p-tit', 'Sofia Ficticia');
    assert.equal(titularRes.context.assistantPublisherId, 'pub-other');
    assert.match(checkHardRuleViolation(titularRes.publisher, titularRes.context) || '', /Hard Rule M-14/);
});

test('checkHardRuleViolation (M-14) bloqueia menor sem parentIds e bloqueia titular não-parent de ajudante restrito', () => {
    const orphanMinor = {
        id: 'pub-orphan',
        name: 'Lucas SemPais',
        gender: 'brother',
        canPairWithNonParent: false,
        parentIds: [],
    } as unknown as Publisher;
    const minor = {
        id: 'pub-child',
        name: 'Sofia Ficticia',
        gender: 'sister',
        canPairWithNonParent: false,
        parentIds: ['pub-mom'],
    } as unknown as Publisher;
    const outsider = {
        id: 'pub-out',
        name: 'Helena Terceira',
        gender: 'sister',
        canPairWithNonParent: true,
        parentIds: [],
    } as unknown as Publisher;
    const mom = {
        id: 'pub-mom',
        name: 'Lucia Mae',
        gender: 'sister',
        canPairWithNonParent: true,
        parentIds: [],
    } as unknown as Publisher;

    // Menor sem parentIds bloqueado em demonstração
    assert.match(
        checkHardRuleViolation(orphanMinor, { modalidade: EnumModalidade.DEMONSTRACAO, funcao: EnumFuncao.TITULAR }) || '',
        /Hard Rule M-14/
    );

    // Titular fora da família quando ajudante é menor restrita
    assert.match(
        checkHardRuleViolation(outsider, {
            modalidade: EnumModalidade.DEMONSTRACAO,
            funcao: EnumFuncao.TITULAR,
            assistantPublisherId: 'pub-child',
            assistantGender: 'sister',
            assistantCanPairWithNonParent: false,
            assistantParentIds: ['pub-mom'],
        }) || '',
        /Hard Rule M-14/
    );

    // Mãe como titular com filha menor restrita como ajudante → liberado
    assert.equal(
        checkHardRuleViolation(mom, {
            modalidade: EnumModalidade.DEMONSTRACAO,
            funcao: EnumFuncao.TITULAR,
            assistantPublisherId: 'pub-child',
            assistantGender: 'sister',
            assistantCanPairWithNonParent: false,
            assistantParentIds: ['pub-mom'],
        }),
        null
    );

    // Menor restrita como ajudante com titular fora da família → bloqueado
    assert.match(
        checkHardRuleViolation(minor, {
            modalidade: EnumModalidade.DEMONSTRACAO,
            funcao: EnumFuncao.AJUDANTE,
            titularPublisherId: 'pub-out',
            titularGender: 'sister',
        }) || '',
        /Hard Rule M-14/
    );

    // Menor restrita como ajudante com a mãe como titular → liberado
    assert.equal(
        checkHardRuleViolation(minor, {
            modalidade: EnumModalidade.DEMONSTRACAO,
            funcao: EnumFuncao.AJUDANTE,
            titularPublisherId: 'pub-mom',
            titularGender: 'sister',
        }),
        null
    );
});