/**
 * Handlers Soberanos de Ciclo de Vida M3 & Mensageria/FinOps IA M5 (`src/core/actions/lifecycleMessagingHandlers.ts`).
 */

import {
  explainAssignmentPart,
  getWeekAssignmentBoard,
  recordAssignmentExplanation,
  supabaseLifecycleDataSource,
  type LifecycleDataSource,
  type RecordExplanationInput,
} from '../lifecycle';
import {
  enqueueUnifiedMessage,
  getAiFinOpsSummary,
  getUnifiedMessageTimeline,
  listMessageTemplates,
  recordAiDecision,
  setAiBudgetPolicy,
  supabaseMessagingDataSource,
  type EnqueueMessageInput,
  type MessageChannel,
  type MessagingDataSource,
  type RecordAiDecisionInput,
  type SetAiBudgetPolicyInput,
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
