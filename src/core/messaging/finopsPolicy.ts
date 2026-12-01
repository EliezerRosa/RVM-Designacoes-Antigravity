/**
 * Regras Puras de Mensageria Unificada & FinOps IA (`src/core/messaging/finopsPolicy.ts`).
 *
 * Implementa as invariantes I-M1 (debounce/dedupe_key), limite de ≤ 3 botões nativos
 * e kill-switch determinístico por orçamento mensal (80% desliga L3/L4, 100% mantém L0/L1/L5).
 */

import type {
  AiDecisionLayer,
  KillSwitchLevel,
  MessageButtonSpec,
} from './types';

export const MAX_NATIVE_BUTTONS = 3;
export const DEFAULT_MONTHLY_BUDGET_USD = 3.0;
export const DEFAULT_WARN_THRESHOLD_PCT = 80.0;
export const DEFAULT_HARD_STOP_PCT = 100.0;

export interface BudgetPolicyParams {
  readonly monthlyBudgetUsd: number;
  readonly warnThresholdPct?: number;
  readonly hardStopPct?: number;
  readonly l3Enabled?: boolean;
}

export function evaluateKillSwitch(
  spentUsd: number,
  policy: BudgetPolicyParams
): { utilizationPct: number; killSwitchLevel: KillSwitchLevel } {
  const safeSpent = Math.max(0, Number.isFinite(spentUsd) ? spentUsd : 0);
  const budget = Math.max(0, Number.isFinite(policy.monthlyBudgetUsd) ? policy.monthlyBudgetUsd : 0);
  const warnPct = policy.warnThresholdPct ?? DEFAULT_WARN_THRESHOLD_PCT;
  const hardPct = policy.hardStopPct ?? DEFAULT_HARD_STOP_PCT;
  const l3Enabled = policy.l3Enabled ?? true;

  const utilizationPct =
    budget > 0
      ? Math.round((safeSpent / budget) * 10000) / 100
      : safeSpent > 0
        ? 100
        : 0;

  if (utilizationPct >= hardPct) {
    return { utilizationPct, killSwitchLevel: 'strict_l0_l1_only' };
  }
  if (utilizationPct >= warnPct || !l3Enabled) {
    return { utilizationPct, killSwitchLevel: 'degraded_l3_off' };
  }
  return { utilizationPct, killSwitchLevel: 'normal' };
}

/**
 * O RVM nunca para por falta de IA: L0 (regras), L1 (cache) e L5 (humano)
 * permanecem sempre liberados mesmo sob kill-switch total.
 */
export function isLayerAllowedUnderKillSwitch(
  layer: AiDecisionLayer,
  level: KillSwitchLevel
): boolean {
  if (layer === 'L0_rules' || layer === 'L1_cache' || layer === 'L5_human') {
    return true;
  }
  if (level === 'strict_l0_l1_only') {
    return false;
  }
  if (level === 'degraded_l3_off') {
    return layer === 'L2_verifier';
  }
  return true;
}

export function computeDeterministicRatio(
  totalDecisions: number,
  deterministicDecisions: number
): number {
  if (totalDecisions <= 0) return 100.0;
  const clamped = Math.max(0, Math.min(totalDecisions, deterministicDecisions));
  return Math.round((clamped / totalDecisions) * 1000) / 10;
}

/**
 * Invariante I-M1: gera chave de deduplicação por janela (padrão 10 minutos).
 */
export function buildMessageDedupeKey(
  templateKey: string,
  publisherId: string | null | undefined,
  referenceEpochMs: number = Date.now(),
  windowMinutes: number = 10
): string {
  const safeWindow = Math.max(1, Math.floor(windowMinutes));
  const bucket = Math.floor(referenceEpochMs / (safeWindow * 60_000));
  const pubPart = (publisherId ?? 'broadcast').trim() || 'broadcast';
  return `${templateKey.trim().toUpperCase()}:${pubPart}:w${safeWindow}:${bucket}`;
}

export function validateTemplateButtons(buttons: readonly MessageButtonSpec[]): {
  valid: boolean;
  reason?: string;
} {
  if (buttons.length > MAX_NATIVE_BUTTONS) {
    return {
      valid: false,
      reason: `Máximo de ${MAX_NATIVE_BUTTONS} botões nativos permitidos (recebido ${buttons.length}); use lista interativa.`,
    };
  }
  for (const btn of buttons) {
    if (!btn.id.trim() || !btn.label.trim()) {
      return { valid: false, reason: 'Cada botão precisa de id e label não vazios.' };
    }
  }
  return { valid: true };
}
