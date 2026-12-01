import type { WorkbookPart } from '../types';
import type { RankedEligibleCandidate } from '../services/rankedEligibleService';

const REFUSAL_MEMORY_MARKER = 'Memória de Recusa';
const DEAD_STATUSES = new Set(['CANCELADA', 'REJEITADA']);

function normalizeName(name?: string | null): string {
    return String(name || '').trim().toLowerCase();
}

function isFinalPrayerPart(part: WorkbookPart): boolean {
    const tipo = normalizeName(part.tipoParte);
    const mod = normalizeName(part.modalidade);
    return tipo.includes('oração final') || tipo.includes('oracao final') || mod.includes('oração final') || mod.includes('oracao final');
}

function isAssignedElsewhereInSameWeek(
    candidate: RankedEligibleCandidate,
    targetPart: WorkbookPart,
    weekParts: readonly WorkbookPart[]
): boolean {
    if (isFinalPrayerPart(targetPart)) return false;

    const candId = candidate.publisher.id;
    const candName = normalizeName(candidate.publisher.name);

    return weekParts.some((wp) => {
        if (wp.id === targetPart.id) return false;
        if (wp.weekId !== targetPart.weekId) return false;
        if (wp.isChairmanDerived) return false;
        if (DEAD_STATUSES.has(String(wp.status || '').toUpperCase())) return false;

        if (wp.resolvedPublisherId && candId && wp.resolvedPublisherId === candId) {
            return true;
        }
        const assignedName = normalizeName(wp.resolvedPublisherName || wp.rawPublisherName);
        return Boolean(assignedName) && assignedName === candName;
    });
}

export interface SplitDropdownCandidatesResult {
    visibleOptions: RankedEligibleCandidate[];
    refusedOverrideOptions: RankedEligibleCandidate[];
    selectedIneligibleOption: RankedEligibleCandidate | undefined;
}

/**
 * Separa os candidatos do Dropdown da aba Apostila preservando a ordem do motor:
 * - `visibleOptions`: candidatos elegíveis normalmente (ordem do motor).
 * - `refusedOverrideOptions`: candidatos barrados EXCLUSIVAMENTE pela Memória de Recusa
 *   (recusa ou substituição na semana) que passaram na elegibilidade estrutural e não
 *   possuem outra parte ativa na mesma semana — exibidos ao final da lista com aviso
 *   para permitir forçar redesignação manual (M-11), enquanto o motor continua pulando-os (M-12).
 * - `selectedIneligibleOption`: opção desabilitada para seleção atual bloqueada por outro motivo.
 */
export function splitDropdownCandidates(
    sortedOptions: readonly RankedEligibleCandidate[],
    targetPart: WorkbookPart,
    weekParts: readonly WorkbookPart[],
    selectedValue?: string
): SplitDropdownCandidatesResult {
    const visibleOptions: RankedEligibleCandidate[] = [];
    const refusedOverrideOptions: RankedEligibleCandidate[] = [];

    for (const option of sortedOptions) {
        if (option.eligible) {
            visibleOptions.push(option);
            continue;
        }
        if (
            option.reason &&
            option.reason.includes(REFUSAL_MEMORY_MARKER) &&
            !isAssignedElsewhereInSameWeek(option, targetPart, weekParts)
        ) {
            refusedOverrideOptions.push(option);
        }
    }

    refusedOverrideOptions.sort((a, b) =>
        a.publisher.name.localeCompare(b.publisher.name, 'pt-BR')
    );

    const refusedIds = new Set(refusedOverrideOptions.map((o) => o.publisher.id));
    const selectedIneligibleOption = selectedValue
        ? sortedOptions.find(
              (o) => o.publisher.id === selectedValue && !o.eligible && !refusedIds.has(o.publisher.id)
          )
        : undefined;

    return {
        visibleOptions,
        refusedOverrideOptions,
        selectedIneligibleOption,
    };
}
