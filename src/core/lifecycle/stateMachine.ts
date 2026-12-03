/**
 * Máquina Pura dos 7 Estados Derivados & Explicabilidade (`src/core/lifecycle/stateMachine.ts`).
 *
 * Espelha 1:1 a função SQL `public.fn_derive_assignment_state(...)` garantindo
 * comportamento 100% determinístico entre banco, UI 2, UI 3 e futuros clientes.
 */

import type {
  AssignmentBoardRow,
  AssignmentDerivedState,
  AssignmentStateDisplayMeta,
  AssignmentStateInput,
  DerivedStateResult,
  ExplanationFactor,
} from './types';

export const ASSIGNMENT_STATE_DISPLAY: Readonly<Record<AssignmentDerivedState, AssignmentStateDisplayMeta>> = {
  UNSENT: {
    state: 'UNSENT',
    labelPt: 'Não Enviado',
    shortLabelPt: 'Não env.',
    icon: '○',
    colorHex: '#64748b',
    severity: 'info',
  },
  PENDING: {
    state: 'PENDING',
    labelPt: 'Aguardando Resposta',
    shortLabelPt: 'Pendente',
    icon: '⏳',
    colorHex: '#0284c7',
    severity: 'info',
  },
  ACCEPTED: {
    state: 'ACCEPTED',
    labelPt: 'Confirmado',
    shortLabelPt: 'Confirm.',
    icon: '✓',
    colorHex: '#16a34a',
    severity: 'ok',
  },
  DECLINED: {
    state: 'DECLINED',
    labelPt: 'Recusado',
    shortLabelPt: 'Recusado',
    icon: '✕',
    colorHex: '#dc2626',
    severity: 'critical',
  },
  REASSIGNED: {
    state: 'REASSIGNED',
    labelPt: 'Substituído (Reenviar)',
    shortLabelPt: 'Substit.',
    icon: '↻',
    colorHex: '#7c3aed',
    severity: 'warning',
  },
  CONFLICTING_ABSENCE: {
    state: 'CONFLICTING_ABSENCE',
    labelPt: 'Conflito de Ausência',
    shortLabelPt: 'Ausência',
    icon: '✈',
    colorHex: '#b91c1c',
    severity: 'critical',
  },
  POTENTIAL_CONFLICT: {
    state: 'POTENTIAL_CONFLICT',
    labelPt: 'Conflito Potencial',
    shortLabelPt: 'Conflito',
    icon: '⚠',
    colorHex: '#d97706',
    severity: 'warning',
  },
  COMPLETED: {
    state: 'COMPLETED',
    labelPt: 'Concluída',
    shortLabelPt: 'Concluída',
    icon: '★',
    colorHex: '#0f766e',
    severity: 'ok',
  },
};

export function getStateDisplayMeta(state: AssignmentDerivedState): AssignmentStateDisplayMeta {
  return ASSIGNMENT_STATE_DISPLAY[state] ?? ASSIGNMENT_STATE_DISPLAY.UNSENT;
}

function diffCalendarDays(targetIso: string, refIso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetIso) || !/^\d{4}-\d{2}-\d{2}$/.test(refIso)) {
    return null;
  }
  const targetMs = Date.parse(`${targetIso}T00:00:00Z`);
  const refMs = Date.parse(`${refIso}T00:00:00Z`);
  if (Number.isNaN(targetMs) || Number.isNaN(refMs)) return null;
  return Math.round((targetMs - refMs) / 86_400_000);
}

/**
 * Deriva deterministicamente o estado canônico do designado.
 * Precedência idêntica à função SQL `fn_derive_assignment_state`.
 */
export function deriveAssignmentState(input: AssignmentStateInput): DerivedStateResult {
  const normStatus = (input.legacyStatus ?? '').trim().toUpperCase();
  const reason = (input.reassignmentReason ?? '').trim();
  const resolvedSubstitution =
    Boolean(input.isSubstitution) &&
    !Boolean(input.needsReassignment) &&
    normStatus !== 'REJEITADA';

  if (normStatus === 'CONCLUIDA') {
    return {
      state: 'COMPLETED',
      severity: 'ok',
      reasonCode: 'completed',
      explanationPt: 'Designação concluída e registrada no histórico de rotação.',
    };
  }

  if (!input.publisherId || !input.publisherId.trim()) {
    return {
      state: 'UNSENT',
      severity: 'info',
      reasonCode: 'unassigned',
      explanationPt: 'Parte ainda sem publicador designado ou convite não enviado.',
    };
  }

  if (input.hasAbsenceConflict) {
    return {
      state: 'CONFLICTING_ABSENCE',
      severity: 'critical',
      reasonCode: 'absence_overlap',
      explanationPt: 'Conflito de ausência: o publicador possui indisponibilidade ativa cobrindo a data desta reunião.',
    };
  }

  if (normStatus === 'REJEITADA' || (input.hadRefusal && !(resolvedSubstitution && input.hasConfirmed))) {
    return {
      state: 'DECLINED',
      severity: 'critical',
      reasonCode: 'publisher_declined',
      explanationPt: 'O designado informou impossibilidade (recusa registrada); aguardando substituição.',
    };
  }

  if (resolvedSubstitution && !input.hasSentDispatch && !input.hasConfirmed) {
    return {
      state: 'REASSIGNED',
      severity: 'warning',
      reasonCode: 'substituted_unsent',
      explanationPt: 'Designação substituída; novo convite S-89 ainda pendente de envio ao substituto.',
    };
  }

  if (input.needsReassignment) {
    return {
      state: 'POTENTIAL_CONFLICT',
      severity: 'warning',
      reasonCode: reason ? 'needs_reassignment' : 'conflict_flagged',
      explanationPt: reason
        ? `Sinalizada para revisão/substituição: ${reason}`
        : 'Sinalizada para revisão de elegibilidade ou conflito de escala.',
    };
  }

  if (input.hasScheduleCollision && !input.isChairmanDerived) {
    return {
      state: 'POTENTIAL_CONFLICT',
      severity: 'warning',
      reasonCode: 'same_date_collision',
      explanationPt: 'Conflito potencial: o publicador possui outra designação ou escala de apoio na mesma data.',
    };
  }

  if (input.hasConfirmed) {
    return {
      state: 'ACCEPTED',
      severity: 'ok',
      reasonCode: 'explicit_confirmation',
      explanationPt: 'Designação confirmada explicitamente pelo designado.',
    };
  }

  if (input.hasSentDispatch && input.isTacitEligible && input.partDate) {
    const refIso = input.referenceDate ?? new Date().toISOString().slice(0, 10);
    const daysAhead = diffCalendarDays(input.partDate, refIso);
    if (daysAhead !== null && daysAhead <= 2) {
      return {
        state: 'ACCEPTED',
        severity: 'ok',
        reasonCode: 'tacit_acceptance_d2',
        explanationPt: 'Aceite tácito aplicado em D-2 (Ancião/Servo Ministerial sem recusa após envio do S-89).',
      };
    }
  }

  if (input.hasSentDispatch) {
    return {
      state: 'PENDING',
      severity: 'info',
      reasonCode: 'awaiting_response',
      explanationPt: 'Convite S-89 enviado com sucesso; aguardando confirmação do designado.',
    };
  }

  return {
    state: 'UNSENT',
    severity: 'info',
    reasonCode: 'not_published_yet',
    explanationPt: 'Publicador escalado, mas o convite S-89 ainda não foi enviado.',
  };
}

export function buildExplanationFactors(input: AssignmentStateInput & { publisherName?: string | null }): ExplanationFactor[] {
  return [
    {
      code: 'assignment_present',
      label: 'Publicador designado',
      passed: Boolean(input.publisherId && input.publisherId.trim()),
      detail: input.publisherName?.trim() || 'Sem designado',
    },
    {
      code: 'absence_check',
      label: 'Sem conflito de ausência',
      passed: !input.hasAbsenceConflict,
      detail: input.hasAbsenceConflict
        ? 'Ausência ativa cobre a data da reunião'
        : 'Disponível na data',
    },
    {
      code: 'collision_check',
      label: 'Sem colisão na mesma data',
      passed: !input.hasScheduleCollision || Boolean(input.isChairmanDerived),
      detail:
        input.hasScheduleCollision && !input.isChairmanDerived
          ? 'Outra parte ou escala de apoio na mesma data'
          : 'Sem colisões detectadas',
    },
    {
      code: 'dispatch_status',
      label: 'Envio S-89',
      passed: Boolean(input.hasSentDispatch),
      detail: input.hasSentDispatch
        ? 'Convite S-89 enviado com sucesso'
        : 'Ainda não publicado/enviado',
    },
    {
      code: 'confirmation_status',
      label: 'Resposta do designado',
      passed: Boolean(input.hasConfirmed && !input.hadRefusal),
      detail: input.hadRefusal
        ? 'Recusa registrada'
        : input.hasConfirmed
          ? 'Confirmado explicitamente'
          : input.isTacitEligible
            ? 'Elegível para aceite tácito em D-2'
            : 'Aguardando resposta',
    },
  ];
}

export function summarizeWeekBoardCounts(rows: readonly Pick<AssignmentBoardRow, 'derived_state'>[]): {
  total: number;
  criticalCount: number;
  warningCount: number;
  counts: Partial<Record<AssignmentDerivedState, number>>;
} {
  const counts: Partial<Record<AssignmentDerivedState, number>> = {};
  let criticalCount = 0;
  let warningCount = 0;

  for (const row of rows) {
    counts[row.derived_state] = (counts[row.derived_state] ?? 0) + 1;
    const meta = getStateDisplayMeta(row.derived_state);
    if (meta.severity === 'critical') criticalCount += 1;
    if (meta.severity === 'warning') warningCount += 1;
  }

  return {
    total: rows.length,
    criticalCount,
    warningCount,
    counts,
  };
}

/**
 * Identifica cânticos estruturais da apostila (`Cântico Inicial`, `Cântico do Meio`,
 * `Cântico Final`), que não são partes designáveis e pertencem apenas à aba Apostila
 * da UI 1 (por opção) e ao S-140.
 */
export function isNonAssignableSongPart(
  tipoParte?: string | null,
  partTitle?: string | null
): boolean {
  const norm = `${tipoParte ?? ''} ${partTitle ?? ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return /\bcantico\b/.test(norm);
}

/**
 * Filtra cânticos não-designáveis (sempre excluídos do quadro de designações) e as
 * partes herdadas automaticamente do Presidente (`is_chairman_derived = true`),
 * ocultas por padrão nas UIs (exibidas apenas sob opção explícita do usuário),
 * recalculando contadores e total para manter os chips do quadro 100% fiéis.
 */
export function filterWeekBoardRows<
  TRow extends Pick<AssignmentBoardRow, 'derived_state' | 'is_chairman_derived'> & {
    tipo_parte?: string | null;
    part_title?: string | null;
  }
>(
  rows: readonly TRow[],
  options: { readonly includeChairmanDerived?: boolean } = {}
): {
  visibleRows: TRow[];
  hiddenChairmanCount: number;
  summary: ReturnType<typeof summarizeWeekBoardCounts>;
} {
  const includeChairman = options.includeChairmanDerived === true;
  let hiddenChairmanCount = 0;
  const visibleRows: TRow[] = [];

  for (const row of rows) {
    if (isNonAssignableSongPart(row.tipo_parte, row.part_title)) {
      continue;
    }
    if (!includeChairman && row.is_chairman_derived) {
      hiddenChairmanCount += 1;
      continue;
    }
    visibleRows.push(row);
  }

  return {
    visibleRows,
    hiddenChairmanCount,
    summary: summarizeWeekBoardCounts(visibleRows),
  };
}
