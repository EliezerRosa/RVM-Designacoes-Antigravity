/**
 * Planejador Determinístico de Rotação para Escalas de Apoio (`src/core/schedules/supportRotationPlanner.ts`).
 *
 * Totalmente independente do motor M-0…M-12 (Reunião Meio de Semana).
 * Usa ordem lexicográfica estrita:
 *   1. Possui privilégio exigido e está ativo (`isServing`);
 *   2. Não está ausente na data do posto nem já alocado na mesma data;
 *   3. Mais tempo sem fazer aquele posto (`lastAssignedDate` ASC, `null` primeiro);
 *   4. Menor carga total no período (`totalAssignmentsInWindow` ASC);
 *   5. Ordem alfabética estável (`name`).
 */

export interface SupportCandidate {
  readonly publisherId: string;
  readonly name: string;
  readonly isServing: boolean;
  readonly privileges: readonly string[];
  readonly absentDates: readonly string[];
  readonly lastAssignedDate: string | null;
  readonly totalAssignmentsInWindow: number;
}

export interface SupportSlotDemand {
  readonly slotDate: string;
  readonly templateCode: string;
  readonly requiredPrivilegeKey: string | null;
}

export interface SupportRotationSuggestion {
  readonly slotDate: string;
  readonly templateCode: string;
  readonly suggestedPublisherId: string | null;
  readonly suggestedPublisherName: string | null;
  readonly reason: string;
}

export function planSupportRotation(
  demands: readonly SupportSlotDemand[],
  candidates: readonly SupportCandidate[]
): SupportRotationSuggestion[] {
  const assignedByDate = new Map<string, Set<string>>();
  const loadCounter = new Map<string, number>(
    candidates.map((c) => [c.publisherId, c.totalAssignmentsInWindow])
  );
  const lastDateByPub = new Map<string, string | null>(
    candidates.map((c) => [c.publisherId, c.lastAssignedDate])
  );

  const suggestions: SupportRotationSuggestion[] = [];

  for (const demand of demands) {
    const busyToday = assignedByDate.get(demand.slotDate) ?? new Set<string>();

    const eligible = candidates
      .filter((c) => {
        if (!c.isServing) return false;
        if (busyToday.has(c.publisherId)) return false;
        if (c.absentDates.includes(demand.slotDate)) return false;
        if (demand.requiredPrivilegeKey && !c.privileges.includes(demand.requiredPrivilegeKey)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const lastA = lastDateByPub.get(a.publisherId) ?? '';
        const lastB = lastDateByPub.get(b.publisherId) ?? '';
        if (lastA !== lastB) return lastA.localeCompare(lastB);
        const loadA = loadCounter.get(a.publisherId) ?? 0;
        const loadB = loadCounter.get(b.publisherId) ?? 0;
        if (loadA !== loadB) return loadA - loadB;
        return a.name.localeCompare(b.name, 'pt-BR');
      });

    const chosen = eligible[0];
    if (!chosen) {
      suggestions.push({
        slotDate: demand.slotDate,
        templateCode: demand.templateCode,
        suggestedPublisherId: null,
        suggestedPublisherName: null,
        reason: 'Nenhum candidato elegível e disponível para este posto na data.',
      });
      continue;
    }

    busyToday.add(chosen.publisherId);
    assignedByDate.set(demand.slotDate, busyToday);
    loadCounter.set(chosen.publisherId, (loadCounter.get(chosen.publisherId) ?? 0) + 1);
    const prevLast = lastDateByPub.get(chosen.publisherId);
    lastDateByPub.set(chosen.publisherId, demand.slotDate);

    suggestions.push({
      slotDate: demand.slotDate,
      templateCode: demand.templateCode,
      suggestedPublisherId: chosen.publisherId,
      suggestedPublisherName: chosen.name,
      reason: prevLast
        ? `Maior intervalo desde última escala (${prevLast}) com menor carga.`
        : 'Nunca designado anteriormente para este posto.',
    });
  }

  return suggestions;
}
