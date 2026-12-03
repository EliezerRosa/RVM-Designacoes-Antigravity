/**
 * Handlers Soberanos de Ciclo de Vida M3, Meio de Semana Operacional (Fase 3)
 * & Mensageria/FinOps IA M5 (`src/core/actions/lifecycleMessagingHandlers.ts`).
 */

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
