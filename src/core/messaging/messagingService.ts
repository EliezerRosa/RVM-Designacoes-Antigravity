/**
 * Serviço Soberano do Bounded Context `src/core/messaging/` (Onda 4 · M5).
 */

import { buildMessageDedupeKey } from './finopsPolicy';
import { supabaseMessagingDataSource } from './messagingRepository';
import type {
  AiBudgetPolicyRecord,
  AiFinOpsSummary,
  EnqueueMessageInput,
  EnqueueMessageResult,
  MessageChannel,
  MessageTemplateRecord,
  MessagingDataSource,
  RecordAiDecisionInput,
  RecordAiDecisionResult,
  SetAiBudgetPolicyInput,
  UnifiedMessageTimelineResult,
} from './types';

export async function listMessageTemplates(
  channel: MessageChannel | null = null,
  deps: MessagingDataSource = supabaseMessagingDataSource
): Promise<{ templates: MessageTemplateRecord[]; total: number }> {
  return deps.listTemplates(channel);
}

export async function enqueueUnifiedMessage(
  input: EnqueueMessageInput,
  deps: MessagingDataSource = supabaseMessagingDataSource
): Promise<EnqueueMessageResult> {
  const cleanTemplate = (input.templateKey ?? '').trim();
  if (!cleanTemplate) {
    throw new Error('Template de mensagem obrigatório.');
  }
  const dedupeKey =
    input.dedupeKey !== undefined
      ? input.dedupeKey
      : buildMessageDedupeKey(cleanTemplate, input.publisherId);

  return deps.enqueue({
    ...input,
    templateKey: cleanTemplate,
    dedupeKey,
  });
}

export async function getUnifiedMessageTimeline(
  params: { publisherId?: string | null; limit?: number } = {},
  deps: MessagingDataSource = supabaseMessagingDataSource
): Promise<UnifiedMessageTimelineResult> {
  return deps.getTimeline({
    publisherId: params.publisherId?.trim() || null,
    limit: params.limit ?? 40,
  });
}

export async function recordAiDecision(
  input: RecordAiDecisionInput,
  deps: MessagingDataSource = supabaseMessagingDataSource
): Promise<RecordAiDecisionResult> {
  return deps.recordAiDecision(input);
}

export async function getAiFinOpsSummary(
  monthYm: string | null = null,
  deps: MessagingDataSource = supabaseMessagingDataSource
): Promise<AiFinOpsSummary> {
  return deps.getAiFinOpsSummary(monthYm?.trim() || null);
}

export async function setAiBudgetPolicy(
  input: SetAiBudgetPolicyInput,
  deps: MessagingDataSource = supabaseMessagingDataSource
): Promise<AiBudgetPolicyRecord> {
  if (!Number.isFinite(input.monthlyBudgetUsd) || input.monthlyBudgetUsd < 0) {
    throw new Error('Orçamento mensal deve ser >= 0.');
  }
  const warn = input.warnThresholdPct ?? 80;
  const hard = input.hardStopPct ?? 100;
  if (warn <= 0 || warn > 100 || hard < warn || hard > 100) {
    throw new Error('Limiares de kill-switch inválidos (esperado 0 < warn <= hard <= 100).');
  }
  return deps.setAiBudgetPolicy({
    ...input,
    warnThresholdPct: warn,
    hardStopPct: hard,
  });
}
