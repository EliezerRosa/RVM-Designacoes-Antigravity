/**
 * Humanização Canônica em Português (`src/core/humanizePt.ts`).
 *
 * Única fonte pura (sem React/Supabase/DOM) compartilhada pelas 4 UIs (UI 1, UI 2,
 * UI 3 e UI 4 via `@rvm/core`) para garantir:
 * 1. Mensagens, rótulos, categorias e status exclusivamente em português natural
 *    para o usuário final (sem termos crus em inglês).
 * 2. Regra universal de confirmação de designações: somente partes de semanas já
 *    publicadas (`DESIGNADA` / `APROVADA`) exibem botões de Confirmar/Recusar;
 *    partes em `PROPOSTA` permanecem estritamente informativas até a publicação.
 */

import { CANONICAL_CAPABILITY_CATALOG } from '../contracts/canonicalPublisherContract';

const CAPABILITY_LABELS_PT: ReadonlyMap<string, string> = new Map(
  CANONICAL_CAPABILITY_CATALOG.map((item) => [item.key, item.label])
);

const ANNOUNCEMENT_CATEGORY_PT: Readonly<Record<string, string>> = {
  general: 'Geral',
  field_service: 'Serviço de Campo',
  meeting: 'Reunião',
  congregation: 'Congregação',
  urgent: 'Urgente',
  public_witnessing: 'Testemunho Público',
  cleaning: 'Limpeza',
  maintenance: 'Manutenção',
  events: 'Eventos',
  territories: 'Territórios',
};

const TERRITORY_STATUS_PT: Readonly<Record<string, string>> = {
  available: 'Livre',
  free: 'Livre',
  checked_out: 'Em campo',
  assigned: 'Designado',
  overdue: 'Prazo vencido',
  pending: 'Aguardando aprovação',
  approved: 'Aprovado',
  rejected: 'Recusado',
  returned: 'Devolvido',
  completed: 'Concluído',
};

const SUPPORT_TYPE_PT: Readonly<Record<string, string>> = {
  attendants: 'Indicadores',
  av_sound: 'Áudio e Vídeo',
  cleaning: 'Limpeza',
  maintenance: 'Manutenção',
  field_ministry: 'Saída de Campo',
  custom: 'Escala Personalizada',
};

const SUPPORT_STATUS_PT: Readonly<Record<string, string>> = {
  assigned: 'Designado',
  confirmed: 'Confirmado',
  declined: 'Não poderá',
  refused: 'Recusado',
  pending: 'Pendente',
  cancelled: 'Cancelado',
  completed: 'Concluído',
};

const MEETING_KIND_PT: Readonly<Record<string, string>> = {
  midweek: 'Meio de semana',
  weekend: 'Fim de semana',
  special: 'Reunião especial',
};

const FAMILY_RELATIONSHIP_PT: Readonly<Record<string, string>> = {
  spouse: 'Cônjuge',
  child: 'Filho(a)',
  parent: 'Pai/Mãe',
  dependent: 'Dependente',
  guardian: 'Responsável',
  relative: 'Familiar',
};

const UI_SHELL_LABEL_PT: Readonly<Record<string, string>> = {
  classic_rvm: 'Painel Clássico (UI 1)',
  conversa: 'Conversa RVM (UI 2)',
  mobile: 'Aplicativo Celular (UI 3)',
  desktop_suite: 'Painel Desktop (UI 4)',
};

const CALENDAR_CATEGORY_PT: Readonly<Record<string, string>> = {
  midweek: 'Meio de semana',
  weekend: 'Fim de semana',
  support: 'Apoio',
  public_witnessing: 'Testemunho Público',
  absence: 'Ausência',
  event: 'Evento especial',
};

const FSM_INVERSION_STATUS_PT: Readonly<Record<string, string>> = {
  pending: 'Pendente',
  accepted: 'Aceita',
  declined: 'Recusada',
  cancelled: 'Cancelada',
  expired: 'Expirada',
};

const RISK_LABEL_PT: Readonly<Record<string, string>> = {
  low: 'Baixo',
  medium: 'Médio',
  high: 'Alto',
};

function normKey(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

/**
 * Regra universal de publicação de partes:
 * - `PROPOSTA` ainda está em revisão pastoral (semana não publicada) → SEM botões Confirmar/Recusar.
 * - `DESIGNADA` (ou `APROVADA` publicada) → botões Confirmar/Recusar habilitados.
 */
export function isProposalAssignmentStatus(status?: string | null): boolean {
  const s = String(status || '').trim().toUpperCase();
  return s === 'PROPOSTA' || s === 'RASCUNHO' || s === 'DRAFT';
}

export function isPublishedConfirmableAssignmentStatus(status?: string | null): boolean {
  const s = String(status || '').trim().toUpperCase();
  if (!s) return false;
  if (isProposalAssignmentStatus(s)) return false;
  return s === 'DESIGNADA' || s === 'APROVADA' || s === 'PENDENTE' || s === 'AGUARDANDO';
}

export function humanizeCapabilityLabelPt(capabilityKey: string): string {
  return CAPABILITY_LABELS_PT.get(capabilityKey) || 'permissão específica da congregação';
}

export function humanizeUiShellLabelPt(shell: string): string {
  return UI_SHELL_LABEL_PT[shell] || 'esta interface';
}

export function humanizeAnnouncementCategoryPt(category?: string | null): string {
  const key = normKey(category);
  return ANNOUNCEMENT_CATEGORY_PT[key] || 'Geral';
}

export function humanizeTerritoryStatusPt(status?: string | null): string {
  const key = normKey(status);
  return TERRITORY_STATUS_PT[key] || String(status || 'Livre');
}

export function humanizeSupportScheduleTypePt(code?: string | null): string {
  const key = normKey(code);
  return SUPPORT_TYPE_PT[key] || String(code || 'Apoio');
}

export function humanizeSupportStatusPt(status?: string | null): string {
  const key = normKey(status);
  return SUPPORT_STATUS_PT[key] || String(status || 'Designado');
}

export function humanizeMeetingKindPt(kind?: string | null): string {
  const key = normKey(kind);
  return MEETING_KIND_PT[key] || String(kind || 'Reunião');
}

export function humanizeFamilyRelationshipPt(rel?: string | null): string {
  const key = normKey(rel);
  return FAMILY_RELATIONSHIP_PT[key] || 'Familiar';
}

export function humanizeCalendarCategoryPt(category?: string | null): string {
  const key = normKey(category);
  return CALENDAR_CATEGORY_PT[key] || 'Compromisso';
}

export function humanizeFsmInversionStatusPt(status?: string | null): string {
  const key = normKey(status);
  return FSM_INVERSION_STATUS_PT[key] || 'Pendente';
}

export function humanizeRiskPt(risk?: string | null): string {
  const key = normKey(risk);
  return RISK_LABEL_PT[key] || 'Médio';
}

export function formatIsoDatePt(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = String(raw).trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const ym = /^(\d{4})-(\d{2})$/.exec(trimmed);
  if (ym) return `${ym[2]}/${ym[1]}`;
  return trimmed;
}

/**
 * Remove crases literais de Markdown e código inline para exibição limpa a leigos.
 */
export function stripMarkdownCodeTicksPt(text: string): string {
  return String(text || '').replace(/`([^`]+)`/g, '$1');
}
