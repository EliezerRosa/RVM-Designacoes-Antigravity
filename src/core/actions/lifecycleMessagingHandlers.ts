/**
 * Handlers Soberanos de Ciclo de Vida M3, Meio de Semana Operacional (Fase 3)
 * & Mensageria/FinOps IA M5 (`src/core/actions/lifecycleMessagingHandlers.ts`).
 */

import { supabase } from '../../lib/supabase';
import {
  explainAssignmentPart,
  getMidweekProgramSheet,
  getMidweekRotationAuditMatrix,
  getWeekAssignmentBoard,
  reassignMidweekPart,
  recordAssignmentExplanation,
  setMidweekReassignmentFlag,
  supabaseLifecycleDataSource,
  type LifecycleDataSource,
  type ReassignMidweekPartInput,
  type RecordExplanationInput,
  type SetReassignmentFlagInput,
} from '../lifecycle';
import {
  archiveAnnouncement,
  createCoAccessCode,
  enqueueUnifiedMessage,
  getAdminCanonical5WLog,
  getAiFinOpsSummary,
  getCongregationActivityLog,
  getSyncGovernanceConfig,
  getUnifiedMessageTimeline,
  listAnnouncements,
  listCoAccessCodes,
  listMessageTemplates,
  recordAiDecision,
  revokeCoAccessCode,
  setAiBudgetPolicy,
  setSyncGovernanceConfig,
  supabaseMessagingDataSource,
  supabaseSyncGovernanceDataSource,
  supabaseTransversalDataSource,
  upsertAnnouncement,
  type ActivityLogCategory,
  type AnnouncementCategory,
  type AnnouncementUpsertInput,
  type Canonical5WLogParams,
  type EnqueueMessageInput,
  type MessageChannel,
  type MessagingDataSource,
  type RecordAiDecisionInput,
  type SetAiBudgetPolicyInput,
  type SetSyncGovernanceConfigInput,
  type SyncGovernanceDataSource,
  type TransversalDataSource,
} from '../messaging';
import { executeAtomicAction } from './actionDispatcher';
import type { ActionActorContext, ActionExecutionOptions } from './types';

export async function runAssignmentGetWeekBoard(
  params: { weekId?: string | null; limit?: number },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: LifecycleDataSource = supabaseLifecycleDataSource
) {
  return executeAtomicAction(
    'assignment.getWeekBoard',
    params,
    actor,
    async (payload) => ({ ok: true, data: await getWeekAssignmentBoard(payload, deps) }),
    options
  );
}

export async function runAssignmentExplainPart(
  params: { partId: string },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: LifecycleDataSource = supabaseLifecycleDataSource
) {
  return executeAtomicAction(
    'assignment.explainPart',
    params,
    actor,
    async (payload) => ({ ok: true, data: await explainAssignmentPart(payload.partId, deps) }),
    options
  );
}

export async function runAssignmentRecordExplanation(
  input: RecordExplanationInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: LifecycleDataSource = supabaseLifecycleDataSource
) {
  return executeAtomicAction(
    'assignment.recordExplanation',
    input,
    actor,
    async (payload) => ({ ok: true, data: await recordAssignmentExplanation(payload, deps) }),
    options
  );
}

export async function runMidweekGetRotationAuditMatrix(
  params: { monthsBack?: number },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: LifecycleDataSource = supabaseLifecycleDataSource
) {
  return executeAtomicAction(
    'midweek.getRotationAuditMatrix',
    params,
    actor,
    async (payload) => ({ ok: true, data: await getMidweekRotationAuditMatrix(payload, deps) }),
    options
  );
}

export async function runMidweekGetProgramSheet(
  params: { weekId?: string | null },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: LifecycleDataSource = supabaseLifecycleDataSource
) {
  return executeAtomicAction(
    'midweek.getProgramSheet',
    params,
    actor,
    async (payload) => ({ ok: true, data: await getMidweekProgramSheet(payload, deps) }),
    options
  );
}

export async function runMidweekReassignPart(
  input: ReassignMidweekPartInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: LifecycleDataSource = supabaseLifecycleDataSource
) {
  return executeAtomicAction(
    'midweek.reassignPart',
    input,
    actor,
    async (payload) => ({ ok: true, data: await reassignMidweekPart(payload, deps) }),
    options
  );
}

export async function runMidweekSetReassignmentFlag(
  input: SetReassignmentFlagInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: LifecycleDataSource = supabaseLifecycleDataSource
) {
  return executeAtomicAction(
    'midweek.setReassignmentFlag',
    input,
    actor,
    async (payload) => ({ ok: true, data: await setMidweekReassignmentFlag(payload, deps) }),
    options
  );
}

export async function runMessagingListTemplates(
  params: { channel?: MessageChannel | null },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: MessagingDataSource = supabaseMessagingDataSource
) {
  return executeAtomicAction(
    'messaging.listTemplates',
    params,
    actor,
    async (payload) => ({ ok: true, data: await listMessageTemplates(payload.channel ?? null, deps) }),
    options
  );
}

export async function runMessagingEnqueue(
  input: EnqueueMessageInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: MessagingDataSource = supabaseMessagingDataSource
) {
  return executeAtomicAction(
    'messaging.enqueue',
    input,
    actor,
    async (payload) => ({ ok: true, data: await enqueueUnifiedMessage(payload, deps) }),
    options
  );
}

export async function runMessagingGetTimeline(
  params: { publisherId?: string | null; limit?: number },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: MessagingDataSource = supabaseMessagingDataSource
) {
  return executeAtomicAction(
    'messaging.getTimeline',
    params,
    actor,
    async (payload) => ({ ok: true, data: await getUnifiedMessageTimeline(payload, deps) }),
    {
      ...options,
      target: options.target || { targetPublisherId: actor.actorPublisherId },
    }
  );
}

export async function runAiRecordDecision(
  input: RecordAiDecisionInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: MessagingDataSource = supabaseMessagingDataSource
) {
  return executeAtomicAction(
    'ai.recordDecision',
    input,
    actor,
    async (payload) => ({ ok: true, data: await recordAiDecision(payload, deps) }),
    {
      ...options,
      target: options.target || { targetPublisherId: actor.actorPublisherId },
    }
  );
}

export async function runAiGetFinOpsSummary(
  params: { monthYm?: string | null },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: MessagingDataSource = supabaseMessagingDataSource
) {
  return executeAtomicAction(
    'ai.getFinOpsSummary',
    params,
    actor,
    async (payload) => ({ ok: true, data: await getAiFinOpsSummary(payload.monthYm ?? null, deps) }),
    options
  );
}

export async function runAiSetBudgetPolicy(
  input: SetAiBudgetPolicyInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: MessagingDataSource = supabaseMessagingDataSource
) {
  return executeAtomicAction(
    'ai.setBudgetPolicy',
    input,
    actor,
    async (payload) => ({ ok: true, data: await setAiBudgetPolicy(payload, deps) }),
    options
  );
}

// ============================================================================
// FASE 6 — TRANSVERSAIS (ANÚNCIOS PDF, LOG CONSOLIDADO & CÓDIGO SC)
// ============================================================================

export async function runAnnouncementList(
  params: { includeArchived?: boolean; category?: AnnouncementCategory | null },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TransversalDataSource = supabaseTransversalDataSource
) {
  return executeAtomicAction(
    'announcement.list',
    params,
    actor,
    async (payload) => ({ ok: true, data: await listAnnouncements(payload, deps) }),
    {
      ...options,
      target: options.target || { targetPublisherId: actor.actorPublisherId },
    }
  );
}

export async function runAnnouncementUpsert(
  input: AnnouncementUpsertInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TransversalDataSource = supabaseTransversalDataSource
) {
  return executeAtomicAction(
    'announcement.upsert',
    input,
    actor,
    async (payload) => ({ ok: true, data: await upsertAnnouncement(payload, deps) }),
    options
  );
}

export async function runAnnouncementArchive(
  params: { id: string; archived?: boolean },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TransversalDataSource = supabaseTransversalDataSource
) {
  return executeAtomicAction(
    'announcement.archive',
    params,
    actor,
    async (payload) => ({ ok: true, data: await archiveAnnouncement(payload, deps) }),
    options
  );
}

export async function runActivityListCongregationLog(
  params: { daysBack?: number; category?: ActivityLogCategory | null; limit?: number },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TransversalDataSource = supabaseTransversalDataSource
) {
  return executeAtomicAction(
    'activity.listCongregationLog',
    params,
    actor,
    async (payload) => ({ ok: true, data: await getCongregationActivityLog(payload, deps) }),
    options
  );
}

export async function runCoAccessListCodes(
  params: Record<string, never>,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TransversalDataSource = supabaseTransversalDataSource
) {
  return executeAtomicAction(
    'coAccess.listCodes',
    params,
    actor,
    async () => ({ ok: true, data: await listCoAccessCodes(deps) }),
    options
  );
}

export async function runCoAccessCreateCode(
  params: { label: string; validDays?: number },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TransversalDataSource = supabaseTransversalDataSource
) {
  return executeAtomicAction(
    'coAccess.createCode',
    params,
    actor,
    async (payload) => ({ ok: true, data: await createCoAccessCode(payload, deps) }),
    options
  );
}

export async function runCoAccessRevokeCode(
  params: { id: string },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TransversalDataSource = supabaseTransversalDataSource
) {
  return executeAtomicAction(
    'coAccess.revokeCode',
    params,
    actor,
    async (payload) => ({ ok: true, data: await revokeCoAccessCode(payload, deps) }),
    options
  );
}

// ============================================================================
// ONDA B0 — GOVERNANÇA DO SINCRONISMO BIDIRECIONAL & CONSOLE LOCAL (V-6)
// ============================================================================

export async function runGovernanceGetSyncConfig(
  params: Record<string, never>,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SyncGovernanceDataSource = supabaseSyncGovernanceDataSource
) {
  return executeAtomicAction(
    'governance.getSyncConfig',
    params,
    actor,
    async () => ({ ok: true, data: await getSyncGovernanceConfig(deps) }),
    options
  );
}

export async function runGovernanceSetSyncConfig(
  input: SetSyncGovernanceConfigInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SyncGovernanceDataSource = supabaseSyncGovernanceDataSource
) {
  return executeAtomicAction(
    'governance.setSyncConfig',
    input,
    actor,
    async (payload) => ({ ok: true, data: await setSyncGovernanceConfig(payload, deps) }),
    options
  );
}

// ============================================================================
// ONDA F0 — SANEAMENTO DAV (100% COBERTURA) & LOG CANÔNICO 5 W's ADMIN
// ============================================================================

export async function runSelfQueryMyAssignments(
  params: { publisherId?: string; weekId?: string | null; limit?: number } = {},
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: LifecycleDataSource = supabaseLifecycleDataSource
) {
  const targetPublisherId = params.publisherId ?? actor.actorPublisherId ?? null;
  return executeAtomicAction(
    'self.queryMyAssignments',
    params,
    actor,
    async (payload) => {
      const board = await getWeekAssignmentBoard(
        { weekId: payload.weekId ?? null, limit: payload.limit ?? 100 },
        deps
      );
      const rows = Array.isArray(board?.rows) ? board.rows : [];
      const filtered = targetPublisherId
        ? rows.filter(item => String(item.publisher_id ?? '') === String(targetPublisherId))
        : [];
      return { ok: true, data: filtered };
    },
    {
      ...options,
      target: options.target || { targetPublisherId },
    }
  );
}

export interface SelfConfirmationDataSource {
  submitConfirmationResponse(params: {
    token: string;
    response: 'confirmed' | 'refused';
    reason?: string | null;
  }): Promise<Record<string, unknown>>;
}

export const supabaseSelfConfirmationDataSource: SelfConfirmationDataSource = {
  async submitConfirmationResponse(params) {
    const { data, error } = await supabase.rpc('submit_confirmation_portal_response', {
      p_token: params.token,
      p_response: params.response,
      p_reason: params.reason ?? null,
    });
    if (error) throw new Error(error.message);
    return (data ?? {}) as Record<string, unknown>;
  },
};

export async function runSelfConfirmOrRefuseAssignment(
  params: {
    token: string;
    response: 'confirmed' | 'refused';
    reason?: string | null;
    publisherId?: string | null;
  },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SelfConfirmationDataSource = supabaseSelfConfirmationDataSource
) {
  const targetPublisherId = params.publisherId ?? actor.actorPublisherId ?? null;
  return executeAtomicAction(
    'self.confirmOrRefuseAssignment',
    params,
    actor,
    async (payload) => {
      if (!payload.token.trim()) {
        return { ok: false, error: 'Token de confirmação é obrigatório.' };
      }
      const res = await deps.submitConfirmationResponse({
        token: payload.token.trim(),
        response: payload.response,
        reason: payload.reason ?? null,
      });
      return { ok: true, data: res };
    },
    {
      ...options,
      target: options.target || { targetPublisherId },
    }
  );
}

export async function runMidweekQueryWeek(
  params: { weekId?: string | null } = {},
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: LifecycleDataSource = supabaseLifecycleDataSource
) {
  return executeAtomicAction(
    'midweek.queryWeek',
    params,
    actor,
    async (payload) => ({ ok: true, data: await getMidweekProgramSheet({ weekId: payload.weekId ?? null }, deps) }),
    options
  );
}

export async function runMidweekManageWeek(
  input: ReassignMidweekPartInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: LifecycleDataSource = supabaseLifecycleDataSource
) {
  return executeAtomicAction(
    'midweek.manageWeek',
    input,
    actor,
    async (payload) => ({ ok: true, data: await reassignMidweekPart(payload, deps) }),
    options
  );
}

export async function runAdminCanonical5WLog(
  params: Canonical5WLogParams = {},
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TransversalDataSource = supabaseTransversalDataSource
) {
  return executeAtomicAction(
    'audit.getCanonical5WLog',
    params,
    actor,
    async (payload) => ({ ok: true, data: await getAdminCanonical5WLog(payload, deps) }),
    options
  );
}

// ============================================================================
// ONDA F4 — PONTE GRADUAL UI 1 (AÇÕES EXCLUSIVAS DA APOSTILA NO DAV)
// ============================================================================

export interface EnqueueLocalNeedsInput {
  readonly theme: string;
  readonly assigneeName: string;
  readonly targetWeek?: string | null;
}

export interface EnqueueLocalNeedsResult {
  readonly id: string;
  readonly theme: string;
  readonly assigneeName: string;
  readonly orderPosition: number;
  readonly targetWeek: string | null;
  readonly createdAt: string;
}

export interface MidweekOperationsDataSource {
  enqueueLocalNeeds(input: EnqueueLocalNeedsInput): Promise<EnqueueLocalNeedsResult>;
  dispatchStatusPdf(): Promise<{ triggered: boolean; workflowId: string }>;
  generateWeek?(input: { weekIds: string[]; dryRun?: boolean }): Promise<Record<string, unknown>>;
  publishS89?(input: { weekId: string }): Promise<Record<string, unknown>>;
  requestCsClearance?(input: { publisherIds: string[]; weekId?: string | null }): Promise<Record<string, unknown>>;
}

export const supabaseMidweekOperationsDataSource: MidweekOperationsDataSource = {
  async enqueueLocalNeeds(input) {
    const { data, error } = await supabase.rpc('midweek_enqueue_local_needs', {
      p_theme: input.theme.trim(),
      p_assignee_name: input.assigneeName.trim(),
      p_target_week: input.targetWeek || null,
    });
    if (error) throw new Error(error.message);
    const rec = (data ?? {}) as Record<string, unknown>;
    return {
      id: String(rec.id ?? ''),
      theme: String(rec.theme ?? input.theme),
      assigneeName: String(rec.assigneeName ?? input.assigneeName),
      orderPosition: Number(rec.orderPosition ?? 0),
      targetWeek: rec.targetWeek ? String(rec.targetWeek) : null,
      createdAt: String(rec.createdAt ?? ''),
    };
  },

  async dispatchStatusPdf() {
    const { error } = await supabase.functions.invoke('trigger-github-workflow', {
      body: { action: 'trigger', workflow_id: 'status-pdf-bot.yml' },
    });
    if (error) throw new Error(error.message);
    return { triggered: true, workflowId: 'status-pdf-bot.yml' };
  },
};

export async function runMidweekEnqueueLocalNeeds(
  input: EnqueueLocalNeedsInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: MidweekOperationsDataSource = supabaseMidweekOperationsDataSource
) {
  return executeAtomicAction(
    'midweek.enqueueLocalNeeds',
    input,
    actor,
    async (payload) => {
      if (!payload.theme.trim() || !payload.assigneeName.trim()) {
        return { ok: false, error: 'Tema e designado são obrigatórios para a fila de Necessidades Locais.' };
      }
      return { ok: true, data: await deps.enqueueLocalNeeds(payload) };
    },
    options
  );
}

export async function runMidweekDispatchStatusPdf(
  params: Record<string, never> = {},
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: MidweekOperationsDataSource = supabaseMidweekOperationsDataSource
) {
  return executeAtomicAction(
    'midweek.dispatchStatusPdf',
    params,
    actor,
    async () => ({ ok: true, data: await deps.dispatchStatusPdf() }),
    options
  );
}

export async function runMidweekGenerateWeek(
  input: { weekIds: string[]; dryRun?: boolean },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: MidweekOperationsDataSource = supabaseMidweekOperationsDataSource
) {
  return executeAtomicAction(
    'midweek.generateWeek',
    input,
    actor,
    async (payload) => {
      if (!deps.generateWeek) {
        return { ok: false, error: 'Executor de geração determinística (M-0…M-13) deve ser injetado pela UI 1.' };
      }
      return { ok: true, data: await deps.generateWeek(payload) };
    },
    options
  );
}

export async function runMidweekPublishS89(
  input: { weekId: string },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: MidweekOperationsDataSource = supabaseMidweekOperationsDataSource
) {
  return executeAtomicAction(
    'midweek.publishS89',
    input,
    actor,
    async (payload) => {
      if (!deps.publishS89) {
        return { ok: false, error: 'Executor de publicação S-89/Z-API deve ser injetado pela UI 1.' };
      }
      return { ok: true, data: await deps.publishS89(payload) };
    },
    options
  );
}

export async function runMidweekRequestCsClearance(
  input: { publisherIds: string[]; weekId?: string | null },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: MidweekOperationsDataSource = supabaseMidweekOperationsDataSource
) {
  return executeAtomicAction(
    'midweek.requestCsClearance',
    input,
    actor,
    async (payload) => {
      if (!deps.requestCsClearance) {
        return { ok: false, error: 'Executor de solicitação de liberação à CS (Fase 9) deve ser injetado pela UI 1.' };
      }
      return { ok: true, data: await deps.requestCsClearance(payload) };
    },
    options
  );
}
