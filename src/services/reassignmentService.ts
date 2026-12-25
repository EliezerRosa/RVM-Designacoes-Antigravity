import { supabase } from '../lib/supabase';
import { isAutoAssignedToChairman } from '../constants/mappings';
import { loadCompletedParticipations } from './historyAdapter';
import { loadRefusalEntriesForWeek, type RefusalMemoryEntry } from './refusalMemoryService';
import { loadAvSchedule, type AvAssignment } from './avScheduleService';
import { getRankedEligibleForPart, type GateRelaxationInfo, type RankedEligibleCandidate } from './rankedEligibleService';
import { getRotationConfig, isHighVisibilityElderPart } from './unifiedRotationService';
import { workbookAssignmentService } from './workbookAssignmentService';
import { workbookService } from './workbookService';
import type { HistoryRecord, Publisher, WorkbookPart } from '../types';

export interface HighVisibilityRelaxationAlert {
    partId: string;
    weekId: string;
    partLabel: string;
    selectedPublisherId: string;
    selectedPublisherName: string;
    reason: string;
    samePartRelaxed: boolean;
    highVisibilityRelaxed: boolean;
    upcomingProposedParts: Array<{ weekId: string; date?: string; tipoParte: string }>;
}

export interface SamePartProximityAlert {
    partId: string;
    occurrences: Array<{ date: string; tipoParte: string; status?: WorkbookPart['status'] }>;
}

export function buildSamePartProximityAlert(
    targetPart: WorkbookPart,
    selectedCandidate: RankedEligibleCandidate | null | undefined,
    workbookParts: WorkbookPart[]
): SamePartProximityAlert | undefined {
    const conflicts = selectedCandidate?.scoreData.details.samePartConflicts;
    if (!conflicts?.length) return undefined;
    const byId = new Map(workbookParts.map(part => [part.id, part]));
    const occurrences = [...new Map(conflicts.map(conflict => [conflict.partId, conflict])).values()]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map(conflict => ({
            date: conflict.date,
            tipoParte: conflict.tipoParte,
            status: byId.get(conflict.partId)?.status,
        }));
    return { partId: targetPart.id, occurrences };
}

export interface ReassignResult {
    success: boolean;
    partsGenerated: number;
    warnings: string[];
    highVisibilityRelaxations?: HighVisibilityRelaxationAlert[];
    samePartProximityAlerts?: SamePartProximityAlert[];
}

export interface ReassignmentSuggestion {
    targetPart: WorkbookPart;
    selectedPublisher: Publisher | null;
    selectedCandidate?: RankedEligibleCandidate | null;
    rankedCandidates: RankedEligibleCandidate[];
    allCandidates?: RankedEligibleCandidate[];
    refusalEntries?: RefusalMemoryEntry[];
    gateRelaxation?: GateRelaxationInfo;
}

export function buildHighVisibilityRelaxationAlert(
    targetPart: WorkbookPart,
    selectedCandidate: RankedEligibleCandidate | null | undefined,
    allWorkbookParts: WorkbookPart[]
): HighVisibilityRelaxationAlert | null {
    if (!selectedCandidate) return null;
    if (!isHighVisibilityElderPart(targetPart.tipoParte, targetPart.funcao)) return null;
    if (!selectedCandidate.samePartBlocked && !selectedCandidate.highVisibilityBlocked) return null;

    const cfg = getRotationConfig();
    const reasons: string[] = [];
    if (selectedCandidate.samePartBlocked) {
        reasons.push(
            `repetiu ${targetPart.tipoParte} (outra em ${selectedCandidate.samePartConflictDate || 'data próxima'}, dentro de ±${cfg.HEAVY_ROLE_RADIUS} sem.)`
        );
    }
    if (selectedCandidate.highVisibilityBlocked) {
        reasons.push(
            `colou com ${selectedCandidate.highVisibilityConflictPart || 'outro papel de alta visibilidade'} em ${selectedCandidate.highVisibilityConflictDate || 'data próxima'} (dentro de ±${cfg.HIGH_VISIBILITY_ELDER_RADIUS_WEEKS ?? 3} sem.)`
        );
    }

    const refDateStr = targetPart.date || targetPart.weekId;
    const refMs = refDateStr ? new Date(refDateStr.includes('T') ? refDateStr : `${refDateStr}T12:00:00`).getTime() : NaN;
    const windowMs = Math.max(cfg.HEAVY_ROLE_RADIUS, 4) * 7 * 24 * 60 * 60 * 1000;

    const upcomingProposedParts = allWorkbookParts
        .filter(p => {
            if (p.id === targetPart.id || p.weekId === targetPart.weekId) return false;
            if (p.status !== 'PROPOSTA') return false;
            if (isAutoAssignedToChairman(p.tipoParte)) return false;
            const matchesPub = p.resolvedPublisherId
                ? p.resolvedPublisherId === selectedCandidate.publisher.id
                : (p.resolvedPublisherName || p.rawPublisherName) === selectedCandidate.publisher.name;
            if (!matchesPub) return false;
            if (Number.isNaN(refMs)) return true;
            const pDateStr = p.date || p.weekId;
            if (!pDateStr) return false;
            const pMs = new Date(pDateStr.includes('T') ? pDateStr : `${pDateStr}T12:00:00`).getTime();
            if (Number.isNaN(pMs)) return false;
            return Math.abs(pMs - refMs) <= windowMs;
        })
        .map(p => ({ weekId: p.weekId, date: p.date, tipoParte: p.tipoParte }))
        .sort((a, b) => (a.date || a.weekId).localeCompare(b.date || b.weekId));

    return {
        partId: targetPart.id,
        weekId: targetPart.weekId,
        partLabel: targetPart.tituloParte || targetPart.tipoParte,
        selectedPublisherId: selectedCandidate.publisher.id,
        selectedPublisherName: selectedCandidate.publisher.name,
        reason: reasons.join(' e '),
        samePartRelaxed: !!selectedCandidate.samePartBlocked,
        highVisibilityRelaxed: !!selectedCandidate.highVisibilityBlocked,
        upcomingProposedParts,
    };
}

function clearPartLocally(part: WorkbookPart): WorkbookPart {
    return {
        ...part,
        resolvedPublisherId: null as any,
        resolvedPublisherName: '',
        rawPublisherName: '',
        status: 'PENDENTE' as any,
    };
}

/**
 * Consulta pura do motor para uma única parte, sem escrever no banco.
 * Sempre usa o estado atual da semana foco e retorna a fila canônica já ordenada.
 */
export async function consultReassignmentSuggestion(
    targetPart: WorkbookPart,
    workbookParts: WorkbookPart[],
    publishers: Publisher[],
    history: HistoryRecord[] = [],
    originalPartForExclusion?: WorkbookPart,
    mechanicalAssignments?: AvAssignment[],
): Promise<ReassignmentSuggestion> {
    const weekParts = workbookParts.filter(part => part.weekId === targetPart.weekId);
    
    // Memória de Recusa da semana (refusal_logs: recusas reais + bloqueios explícitos de troca)
    const refusalEntries = await loadRefusalEntriesForWeek(targetPart.weekId);
    const excludedPublisherNames = [...new Set(refusalEntries.map(e => e.publisherName).filter(Boolean))];
    const resolvedMechanical = mechanicalAssignments ?? await loadAvSchedule().catch(() => []);

    // EVITA PING-PONG CYCLIC BUG: exclui o publicador que está saindo AGORA desta parte
    // (não bloqueia publicador de troca administrativa anterior gravado em substitutedPublisherName,
    // a menos que conste em refusal_logs com recusa ou bloqueio explícito).
    const pToExclude = originalPartForExclusion || targetPart;
    if (pToExclude.resolvedPublisherName && !excludedPublisherNames.includes(pToExclude.resolvedPublisherName)) {
        excludedPublisherNames.push(pToExclude.resolvedPublisherName);
    }
    if (pToExclude.rawPublisherName && !excludedPublisherNames.includes(pToExclude.rawPublisherName)) {
        excludedPublisherNames.push(pToExclude.rawPublisherName);
    }

    const rankedResult = getRankedEligibleForPart(
        targetPart,
        weekParts,
        publishers,
        history,
        {
            applyEngineRules: true,
            excludeAssignedInSameWeek: true,
            excludedPublisherNames,
            refusalEntries,
            mechanicalAssignments: resolvedMechanical,
        },
    );

    return {
        targetPart,
        selectedPublisher: rankedResult.eligibleCandidates[0]?.publisher || null,
        selectedCandidate: rankedResult.eligibleCandidates[0] || null,
        rankedCandidates: rankedResult.eligibleCandidates,
        allCandidates: rankedResult.allCandidates,
        refusalEntries,
        gateRelaxation: rankedResult.gateRelaxation,
    };
}

export interface ReassignOptions {
    /** Callback para refrescar a lista de partes na UI após a reatribuição. */
    onPartsRefresh?: () => Promise<void> | void;
    /**
     * Se true, força o motor a usar regras estritas de elegibilidade (cadeado fechado).
     * Default: true. Manter sempre true para automação headless.
     */
    applyEngineRules?: boolean;
}

/**
 * Reatribui um conjunto de parts de forma cirúrgica: consulta o motor por parte,
 * aplica apenas o candidato escolhido naquele slot e remove o flag
 * needs_reassignment somente quando houve redistribuição real.
 *
 * O 4º parâmetro aceita tanto um callback legado (retrocompatibilidade com UI)
 * quanto o novo objeto tipado ReassignOptions.
 */
export async function reassignParts(
    partIds: string[],
    publishers: Publisher[],
    workbookParts: WorkbookPart[],
    optionsOrCallback?: ReassignOptions | (() => Promise<void> | void),
): Promise<ReassignResult> {
    if (partIds.length === 0) {
        return { success: true, partsGenerated: 0, warnings: [] };
    }

    // Normalizar o parâmetro polimórfico
    const options: ReassignOptions = typeof optionsOrCallback === 'function'
        ? { onPartsRefresh: optionsOrCallback }
        : (optionsOrCallback || {});
    
    const { onPartsRefresh, applyEngineRules = true } = options;
    console.log(`[reassignmentService] reassignParts chamado para ${partIds.length} parte(s). applyEngineRules=${applyEngineRules}`);

    const [history, mechanicalAssignments] = await Promise.all([
        loadCompletedParticipations(),
        loadAvSchedule().catch(() => [] as AvAssignment[]),
    ]);
    const idsSet = new Set(partIds);
    let workingParts = workbookParts.map(part => idsSet.has(part.id) ? clearPartLocally(part) : part);
    const warnings: string[] = [];
    const highVisibilityRelaxations: HighVisibilityRelaxationAlert[] = [];
    const samePartProximityAlerts: SamePartProximityAlert[] = [];
    let partsGenerated = 0;

    for (const partId of partIds) {
        const originalPart = workbookParts.find(part => part.id === partId);
        const currentPart = workingParts.find(part => part.id === partId);
        if (!currentPart) {
            warnings.push(`Parte ${partId} não encontrada para reatribuição.`);
            continue;
        }

        try {
            // 1) Limpa apenas a parte alvo no banco e na visão local.
            await workbookService.updatePart(partId, {
                resolvedPublisherId: null as any,
                resolvedPublisherName: null as any,
                rawPublisherName: '',
                status: 'PENDENTE' as any,
            });

            workingParts = workingParts.map(part =>
                part.id === partId ? clearPartLocally(part) : part,
            );

            // 2) Consulta o motor somente para a parte atual, com o estado já limpo.
            const suggestion = await consultReassignmentSuggestion(
                workingParts.find(part => part.id === partId) || clearPartLocally(currentPart),
                workingParts,
                publishers,
                history,
                originalPart || currentPart, // Passa a parte original (pré-limpeza) para exclusão
                mechanicalAssignments,
            );

            if (!suggestion.selectedPublisher) {
                warnings.push(`Sem candidato elegível para ${currentPart.tipoParte} (${currentPart.weekDisplay}).`);
                continue;
            }

            // 3) Comita apenas a parte rejeitada.
            const updatedPart = await workbookAssignmentService.assignPublisher(
                partId,
                suggestion.selectedPublisher.name,
                suggestion.selectedPublisher.id,
                false,
            );

            partsGenerated += 1;
            const proximityAlert = buildSamePartProximityAlert(currentPart, suggestion.selectedCandidate, workingParts);
            if (proximityAlert) samePartProximityAlerts.push(proximityAlert);
            const hvAlert = buildHighVisibilityRelaxationAlert(currentPart, suggestion.selectedCandidate, workingParts);
            if (hvAlert) {
                highVisibilityRelaxations.push(hvAlert);
                warnings.push(`Alta visibilidade relaxada em ${hvAlert.partLabel} (${hvAlert.weekId}): ${hvAlert.selectedPublisherName} — ${hvAlert.reason}.`);
            }
            workingParts = workingParts.map(part =>
                part.id === partId
                    ? {
                        ...part,
                        resolvedPublisherId: updatedPart.resolvedPublisherId,
                        resolvedPublisherName: updatedPart.resolvedPublisherName || '',
                        rawPublisherName: updatedPart.rawPublisherName || '',
                        status: updatedPart.status,
                    }
                    : part,
            );

            try {
                await supabase.rpc('clear_part_reassignment_flag', { p_part_id: partId });
            } catch (e) {
                console.warn('[reassignmentService] clear flag err:', e);
            }
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            warnings.push(`Erro ao reatribuir ${currentPart.tipoParte}: ${message}`);
        }
    }

    // 4) Refresca workbook
    if (onPartsRefresh) await onPartsRefresh();

    return {
        success: true,
        partsGenerated,
        warnings,
        highVisibilityRelaxations,
        samePartProximityAlerts,
    };
}
