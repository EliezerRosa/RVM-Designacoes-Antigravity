/**
 * Sugestões Contextuais da Conversa RVM (Onda U4 — `quickSuggestions.ts`).
 *
 * Função pura e determinística: retorna exatamente 4 atalhos humanos adaptados ao
 * perfil/capacidades do usuário, usando frases calibradas para o L0 ($0).
 */

export const QUICK_SUGGESTIONS_IDLE_MS = 6000;

export interface QuickSuggestionChip {
  readonly id: string;
  readonly icon: string;
  readonly label: string;
  readonly prompt: string;
}

export interface QuickSuggestionContext {
  readonly isAdmin?: boolean;
  readonly capabilities?: readonly string[];
}

export interface AssistantTechMeta {
  readonly layer?: 'l0-grammar' | 'l1-cache' | 'l1.5-semantic' | 'l2-classifier' | 'fallback';
  readonly intentId?: string | null;
  readonly confidence?: number;
  readonly actionType?: string;
}

const CHIP_MY_ASSIGNMENTS: QuickSuggestionChip = {
  id: 'my-assignments',
  icon: '📅',
  label: 'Minhas designações',
  prompt: 'minhas designações',
};

const CHIP_WEEK_S140: QuickSuggestionChip = {
  id: 'week-s140',
  icon: '📋',
  label: 'Programação da semana',
  prompt: 'ver programação da semana que vem',
};

const CHIP_MY_PENDING: QuickSuggestionChip = {
  id: 'my-pending',
  icon: '🔔',
  label: 'Minhas pendências',
  prompt: 'quais minhas pendências',
};

const CHIP_ANNOUNCEMENTS: QuickSuggestionChip = {
  id: 'announcements',
  icon: '📢',
  label: 'Quadro de anúncios',
  prompt: 'ver anúncios da congregação',
};

const CHIP_VACANT_PARTS: QuickSuggestionChip = {
  id: 'vacant-parts',
  icon: '⏳',
  label: 'Partes vagas',
  prompt: 'partes vagas da próxima semana',
};

const CHIP_ROTATION_RULES: QuickSuggestionChip = {
  id: 'rotation-rules',
  icon: '📖',
  label: 'Regras do rodízio',
  prompt: 'como funciona o rodízio',
};

const CHIP_MISSING_REPORTS: QuickSuggestionChip = {
  id: 'missing-reports',
  icon: '📊',
  label: 'Relatórios em falta',
  prompt: 'quem falta entregar relatório',
};

const CHIP_S88_SUMMARY: QuickSuggestionChip = {
  id: 's88-summary',
  icon: '📈',
  label: 'Média de assistência',
  prompt: 'média de assistência do mês',
};

function hasAnyCapability(caps: readonly string[], targets: readonly string[]): boolean {
  const set = new Set(caps);
  return targets.some((t) => set.has(t));
}

export function buildContextualQuickSuggestions(
  ctx: QuickSuggestionContext
): readonly QuickSuggestionChip[] {
  const caps = ctx.capabilities || [];

  if (ctx.isAdmin) {
    return [CHIP_VACANT_PARTS, CHIP_MISSING_REPORTS, CHIP_WEEK_S140, CHIP_MY_ASSIGNMENTS];
  }

  const hasMidweekLeadership = hasAnyCapability(caps, [
    'schedules.midweek.manage',
    'congregation.admin',
    'midweek.manage',
    'midweek.assign',
    'assignments.manage',
    'assignments.generate',
    'assignments.publish',
  ]);
  const hasSecretariatLeadership = hasAnyCapability(caps, [
    'reports.field_service.enter',
    'reports.group.view',
    'reports.group.enter',
    'attendance.enter',
    'congregation.admin',
    'reports.manage',
    'secretariat.manage',
    'secretariat.reports',
    'attendance.manage',
  ]);

  if (hasMidweekLeadership && hasSecretariatLeadership) {
    return [CHIP_VACANT_PARTS, CHIP_MISSING_REPORTS, CHIP_WEEK_S140, CHIP_MY_ASSIGNMENTS];
  }

  if (hasMidweekLeadership) {
    return [CHIP_VACANT_PARTS, CHIP_WEEK_S140, CHIP_MY_ASSIGNMENTS, CHIP_ROTATION_RULES];
  }

  if (hasSecretariatLeadership) {
    return [CHIP_MISSING_REPORTS, CHIP_S88_SUMMARY, CHIP_WEEK_S140, CHIP_MY_ASSIGNMENTS];
  }

  return [CHIP_MY_ASSIGNMENTS, CHIP_WEEK_S140, CHIP_MY_PENDING, CHIP_ANNOUNCEMENTS];
}

export function formatAssistantTechMetaLabel(meta?: AssistantTechMeta | null): string | null {
  if (!meta) return null;
  const parts: string[] = [];
  if (meta.layer) {
    const layerTag =
      meta.layer === 'l0-grammar'
        ? 'L0'
        : meta.layer === 'l1-cache'
        ? 'L1-cache'
        : meta.layer === 'l1.5-semantic'
        ? 'L1.5-semântico'
        : meta.layer === 'l2-classifier'
        ? 'L2'
        : 'fallback';
    parts.push(layerTag);
  }
  if (meta.intentId) {
    parts.push(meta.intentId);
  }
  if (typeof meta.confidence === 'number' && Number.isFinite(meta.confidence)) {
    parts.push(`${Math.round(meta.confidence * 100)}%`);
  }
  if (meta.actionType) {
    parts.push(meta.actionType);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}
