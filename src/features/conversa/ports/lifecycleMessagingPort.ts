/**
 * LifecycleMessagingPort — Adaptador da UI 2 (Conversa RVM) para o Portão DAV
 * de Ciclo de Vida M3 (7 Estados & Explicabilidade) e Mensageria/FinOps IA M5.
 */

import {
  runAiGetFinOpsSummary,
  runAssignmentExplainPart,
  runAssignmentGetWeekBoard,
  runMessagingGetTimeline,
  runMessagingListTemplates,
  type ActionActorContext,
} from '../../../core/actions';
import type {
  AssignmentPartExplanation,
  WeekAssignmentBoard,
} from '../../../core/lifecycle';
import type {
  AiFinOpsSummary,
  MessageTemplateRecord,
  UnifiedMessageTimelineResult,
} from '../../../core/messaging';

export interface LifecycleMessagingPortInterface {
  getWeekBoard(
    params: { weekId?: string | null },
    actor: ActionActorContext
  ): Promise<{ ok: boolean; board?: WeekAssignmentBoard; error?: string }>;
  explainPart(
    partId: string,
    actor: ActionActorContext
  ): Promise<{ ok: boolean; explanation?: AssignmentPartExplanation; error?: string }>;
  getTimeline(
    params: { publisherId?: string | null; limit?: number },
    actor: ActionActorContext
  ): Promise<{ ok: boolean; timeline?: UnifiedMessageTimelineResult; error?: string }>;
  listTemplates(
    actor: ActionActorContext
  ): Promise<{ ok: boolean; templates: MessageTemplateRecord[]; error?: string }>;
  getFinOpsSummary(
    monthYm: string | null,
    actor: ActionActorContext
  ): Promise<{ ok: boolean; summary?: AiFinOpsSummary; error?: string }>;
}

export const lifecycleMessagingPort: LifecycleMessagingPortInterface = {
  async getWeekBoard(params, actor) {
    const res = await runAssignmentGetWeekBoard({ weekId: params.weekId ?? null }, actor, {
      shell: 'conversa',
    });
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error || 'Sem permissão para o quadro semanal de estados.' };
    }
    return { ok: true, board: res.data };
  },

  async explainPart(partId, actor) {
    const res = await runAssignmentExplainPart({ partId }, actor, { shell: 'conversa' });
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error || 'Não foi possível explicar esta designação.' };
    }
    return { ok: true, explanation: res.data };
  },

  async getTimeline(params, actor) {
    const res = await runMessagingGetTimeline(
      { publisherId: params.publisherId ?? null, limit: params.limit ?? 20 },
      actor,
      { shell: 'conversa' }
    );
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error || 'Não foi possível consultar a timeline de mensagens.' };
    }
    return { ok: true, timeline: res.data };
  },

  async listTemplates(actor) {
    const res = await runMessagingListTemplates({}, actor, { shell: 'conversa' });
    if (!res.ok || !res.data) {
      return { ok: false, templates: [], error: res.error || 'Sem permissão para templates.' };
    }
    return { ok: true, templates: res.data.templates };
  },

  async getFinOpsSummary(monthYm, actor) {
    const res = await runAiGetFinOpsSummary({ monthYm }, actor, { shell: 'conversa' });
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error || 'Acesso restrito ao FinOps de IA (Governança Técnica).' };
    }
    return { ok: true, summary: res.data };
  },
};
