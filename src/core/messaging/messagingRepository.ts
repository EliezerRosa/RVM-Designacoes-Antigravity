/**
 * Repositório Supabase do Bounded Context `src/core/messaging/` (Onda 4 · M5).
 */

import { supabase } from '../../lib/supabase';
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

export const supabaseMessagingDataSource: MessagingDataSource = {
  async listTemplates(channel?: MessageChannel | null) {
    const { data, error } = await supabase.rpc('messaging_list_templates', {
      p_channel: channel ?? null,
    });
    if (error) throw new Error(error.message);
    return data as { templates: MessageTemplateRecord[]; total: number };
  },

  async enqueue(input: EnqueueMessageInput) {
    const { data, error } = await supabase.rpc('messaging_enqueue', {
      p_template_key: input.templateKey,
      p_publisher_id: input.publisherId ?? null,
      p_channel: input.channel ?? 'whatsapp',
      p_payload: input.payload ?? {},
      p_dedupe_key: input.dedupeKey ?? null,
      p_not_before: input.notBefore ?? new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    return data as EnqueueMessageResult;
  },

  async getTimeline(params) {
    const { data, error } = await supabase.rpc('messaging_get_timeline', {
      p_publisher_id: params.publisherId ?? null,
      p_limit: params.limit ?? 40,
    });
    if (error) throw new Error(error.message);
    return data as UnifiedMessageTimelineResult;
  },

  async recordAiDecision(input: RecordAiDecisionInput) {
    const { data, error } = await supabase.rpc('ai_record_decision', {
      p_layer: input.layer,
      p_channel: input.channel ?? 'conversa',
      p_context_class: input.contextClass ?? null,
      p_action_id: input.actionId ?? null,
      p_provider: input.provider ?? null,
      p_model: input.model ?? null,
      p_input_tokens: input.inputTokens ?? 0,
      p_output_tokens: input.outputTokens ?? 0,
      p_cost_usd: input.costUsd ?? 0,
      p_latency_ms: input.latencyMs ?? 0,
      p_confidence: input.confidence ?? null,
      p_resolved_by: input.resolvedBy ?? null,
      p_pii_scope: input.piiScope ?? 'none',
      p_shadow_mode: input.shadowMode ?? false,
    });
    if (error) throw new Error(error.message);
    return data as RecordAiDecisionResult;
  },

  async getAiFinOpsSummary(monthYm?: string | null) {
    const { data, error } = await supabase.rpc('ai_get_finops_summary', {
      p_month_ym: monthYm ?? null,
    });
    if (error) throw new Error(error.message);
    return data as AiFinOpsSummary;
  },

  async setAiBudgetPolicy(input: SetAiBudgetPolicyInput) {
    const { data, error } = await supabase.rpc('ai_set_budget_policy', {
      p_monthly_budget_usd: input.monthlyBudgetUsd,
      p_warn_threshold_pct: input.warnThresholdPct ?? 80,
      p_hard_stop_pct: input.hardStopPct ?? 100,
      p_l2_shadow_mode: input.l2ShadowMode ?? true,
      p_l3_enabled: input.l3Enabled ?? true,
    });
    if (error) throw new Error(error.message);
    return data as AiBudgetPolicyRecord;
  },
};
