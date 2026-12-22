import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { splitDropdownCandidates } from './publisherSelectHelper';
import type { RankedEligibleCandidate } from '../services/rankedEligibleService';
import type { Publisher, WorkbookPart } from '../types';

function makePublisher(id: string, name: string): Publisher {
    return {
        id,
        name,
        gender: 'brother',
        condition: 'Publicador',
        funcao: 'Publicador',
        phone: '',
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
}

function makePart(overrides: Partial<WorkbookPart> = {}): WorkbookPart {
    return {
        id: 'part-1',
        weekId: '2026-12-07',
        weekDisplay: '7-13 dez',
        date: '2026-12-10',
        section: 'Tesouros da Palavra de Deus',
        tipoParte: 'Leitura da Bíblia',
        modalidade: 'Leitura de Estudante',
        tituloParte: 'Leitura da Bíblia',
        descricaoParte: '',
        detalhesParte: '',
        seq: 3,
        funcao: 'Titular',
        duracao: '4',
        horaInicio: '19:45',
        horaFim: '19:49',
        rawPublisherName: '',
        resolvedPublisherName: '',
        status: 'PENDENTE' as WorkbookPart['status'],
        createdAt: '2026-12-01T00:00:00Z',
        ...overrides,
    };
}

function makeCandidate(
    id: string,
    name: string,
    eligible: boolean,
    reason?: string
): RankedEligibleCandidate {
    return {
        publisher: makePublisher(id, name),
        eligible,
        reason,
    } as unknown as RankedEligibleCandidate;
}

describe('PublisherSelect — override manual de Memória de Recusa no fim da lista (M-11 / M-12)', () => {
    it('coloca publicadores barrados apenas pela Memória de Recusa em refusedOverrideOptions (fim da lista), preservando elegíveis e bloqueando inelegíveis estruturais', () => {
        const part = makePart();
        const sorted: RankedEligibleCandidate[] = [
            makeCandidate('1', 'Carlos Elegível', true),
            makeCandidate('2', 'Bruno Recusou', false, 'Recusou ou foi substituído nesta semana (Memória de Recusa)'),
            makeCandidate('3', 'Ana Recusou', false, 'Recusou ou foi substituído nesta semana (Memória de Recusa)'),
            makeCandidate('4', 'Daniel Indisponível', false, 'Indisponível nesta data'),
        ];

        const res = splitDropdownCandidates(sorted, part, [part], '2');

        assert.deepEqual(
            res.visibleOptions.map((o) => o.publisher.name),
            ['Carlos Elegível']
        );
        assert.deepEqual(
            res.refusedOverrideOptions.map((o) => o.publisher.name),
            ['Ana Recusou', 'Bruno Recusou']
        );
        // Não deve duplicar Bruno em selectedIneligibleOption (disabled) já que está habilitado em refusedOverrideOptions
        assert.equal(res.selectedIneligibleOption, undefined);
    });

    it('não libera em refusedOverrideOptions se o publicador já estiver designado em outra parte ativa da mesma semana', () => {
        const targetPart = makePart({ id: 'part-1' });
        const otherPart = makePart({
            id: 'part-2',
            seq: 5,
            resolvedPublisherId: '2',
            resolvedPublisherName: 'Bruno Recusou',
            status: 'DESIGNADA',
        });
        const sorted: RankedEligibleCandidate[] = [
            makeCandidate('1', 'Carlos Elegível', true),
            makeCandidate('2', 'Bruno Recusou', false, 'Recusou ou foi substituído nesta semana (Memória de Recusa)'),
        ];

        const res = splitDropdownCandidates(sorted, targetPart, [targetPart, otherPart]);
        assert.equal(res.refusedOverrideOptions.length, 0);
    });

    it('mantém selectedIneligibleOption para bloqueios estruturais (ex.: indisponibilidade ou gênero)', () => {
        const part = makePart();
        const sorted: RankedEligibleCandidate[] = [
            makeCandidate('4', 'Daniel Indisponível', false, 'Indisponível nesta data'),
        ];

        const res = splitDropdownCandidates(sorted, part, [part], '4');
        assert.equal(res.refusedOverrideOptions.length, 0);
        assert.equal(res.selectedIneligibleOption?.publisher.id, '4');
    });
});
