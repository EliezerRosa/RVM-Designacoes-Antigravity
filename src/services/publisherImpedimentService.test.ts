import test from 'node:test';
import assert from 'node:assert/strict';
import { WorkbookStatus, type Publisher } from '../types';
import { buildWorkbookPart } from '../test/factories';
import { findPublisherImpediments } from './publisherImpedimentService';

function buildTestPublisher(overrides: Partial<Publisher> = {}): Publisher {
    return {
        id: 'pub-base',
        name: 'Sofia Ficticia',
        gender: 'sister',
        condition: 'Publicador',
        phone: '',
        isBaptized: false,
        isServing: true,
        ageGroup: 'Jovem',
        parentIds: ['pub-mom'],
        canPairWithNonParent: true,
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
        availability: {
            mode: 'always',
            exceptionDates: [],
            availableDates: [],
        },
        aliases: [],
        ...overrides,
    };
}

test('findPublisherImpediments (M-14): alerta ao ativar restrição de pais em demonstração futura com terceiro', () => {
    const minorOld = buildTestPublisher({
        id: 'pub-minor',
        name: 'Sofia Ficticia',
        canPairWithNonParent: true,
        parentIds: ['pub-mom'],
    });
    const minorUpdated = { ...minorOld, canPairWithNonParent: false };
    const mom = buildTestPublisher({ id: 'pub-mom', name: 'Lucia Mae', ageGroup: 'Adulto', parentIds: [] });
    const outsider = buildTestPublisher({ id: 'pub-out', name: 'Helena Terceira', ageGroup: 'Adulto', parentIds: [] });

    const weekParts = [
        buildWorkbookPart({
            id: 'p-tit',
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
            resolvedPublisherName: 'Sofia Ficticia',
        }),
        buildWorkbookPart({
            id: 'p-ajud',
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
        }),
    ];

    const impediments = findPublisherImpediments(
        minorOld,
        minorUpdated,
        weekParts,
        [minorOld, mom, outsider],
        '2027-01-01'
    );

    assert.equal(impediments.length, 1);
    assert.equal(impediments[0].part.id, 'p-tit');
    assert.match(impediments[0].reason, /pais\/responsáveis/i);
});

test('findPublisherImpediments (M-14): não gera impedimento quando parceiro consta em parentIds e detecta remoção de parentIds mesmo após renomeação (ID-first)', () => {
    const minorOld = buildTestPublisher({
        id: 'pub-minor',
        name: 'Sofia Ficticia',
        canPairWithNonParent: false,
        parentIds: ['pub-mom'],
    });
    const mom = buildTestPublisher({ id: 'pub-mom', name: 'Lucia Mae', ageGroup: 'Adulto', parentIds: [] });

    const weekParts = [
        buildWorkbookPart({
            id: 'p-tit',
            weekId: '2027-01-18',
            date: '2027-01-18',
            section: 'Faça Seu Melhor no Ministério',
            tipoParte: 'Iniciando Conversas',
            modalidade: 'Demonstração',
            tituloParte: '4. Iniciando conversas',
            seq: 4,
            funcao: 'Titular',
            status: WorkbookStatus.PROPOSTA,
            resolvedPublisherId: 'pub-mom',
            resolvedPublisherName: 'Lucia Mae',
        }),
        buildWorkbookPart({
            id: 'p-ajud',
            weekId: '2027-01-18',
            date: '2027-01-18',
            section: 'Faça Seu Melhor no Ministério',
            tipoParte: 'Iniciando Conversas (Ajudante)',
            modalidade: 'Demonstração',
            tituloParte: '4. Iniciando conversas - Ajudante',
            seq: 5,
            funcao: 'Ajudante',
            status: WorkbookStatus.PROPOSTA,
            resolvedPublisherId: 'pub-minor',
            resolvedPublisherName: 'Sofia Ficticia',
        }),
    ];

    // Ainda vinculada à mãe → sem impedimento mesmo alterando outro campo (ex.: isBaptized)
    const okImpediments = findPublisherImpediments(
        minorOld,
        { ...minorOld, isBaptized: true },
        weekParts,
        [minorOld, mom],
        '2027-01-01'
    );
    assert.equal(okImpediments.length, 0);

    // Removendo a mãe de parentIds E renomeando a publicadora → ainda encontra parte futura por ID e acusa impedimento
    const brokenImpediments = findPublisherImpediments(
        minorOld,
        { ...minorOld, name: 'Sofia Ficticia Renomeada', parentIds: [] },
        weekParts,
        [minorOld, mom],
        '2027-01-01'
    );
    assert.equal(brokenImpediments.length, 1);
    assert.equal(brokenImpediments[0].part.id, 'p-ajud');
    assert.match(brokenImpediments[0].reason, /pais\/responsáveis/i);
});
