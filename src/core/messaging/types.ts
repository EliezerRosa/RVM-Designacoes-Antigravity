/**
 * Contratos do Bounded Context de Mensageria Unificada & FinOps IA (`src/core/messaging/` — Onda 4 · M5).
 */

export type MessageChannel = 'whatsapp' | 'push' | 'email' | 'in_app';

export type MessageResolution = 'deterministic' | 'cache' | 'verifier' | 'llm' | 'human';

export type AiDecisionLayer =
  | 'L0_rules'
  | 'L1_cache'
  | 'L2_verifier'
  | 'L3_small_llm'
  | 'L4_frontier'
  | 'L5_human';

export type AiDecisionChannel =
  | 'conversa'
  | 'mobile'
  | 'whatsapp'
  | 'cron'
  | 'classic_rvm'
  | 'desktop_suite';

export type KillSwitchLevel = 'normal' | 'degraded_l3_off' | 'strict_l0_l1_only';

export type PiiScope = 'none' | 'pseudonymized' | 'minimal';

export interface MessageButtonSpec {
  readonly id: string;
  readonly label: string;
}

export interface MessageTemplateRecord {
  readonly key: string;
  readonly channel: MessageChannel;
  readonly titlePt: string;
  readonly bodyPt: string;
  readonly buttons: MessageButtonSpec[];
  readonly tone: 'irmao' | 'irma' | 'neutro';
  readonly requiresConsent: boolean;
  readonly version: number;
}

export interface EnqueueMessageInput {
  readonly templateKey: string;
  readonly publisherId?: string | null;
  readonly channel?: MessageChannel;
  readonly payload?: Record<string, unknown>;
  readonly dedupeKey?: string | null;
  readonly notBefore?: string | null;
}

export interface EnqueueMessageResult {
  readonly queueId: string;
  readonly status: 'QUEUED' | 'DEDUPLICATED';
  readonly deduplicated: boolean;
  readonly dedupeKey: string | null;
}

export interface UnifiedMessageTimelineItem {
  readonly eventId: string;
  readonly eventAt: string;
  readonly channel: string;
  readonly direction: string;
  readonly publisherId: string | null;
  readonly partId: string | null;
  readonly eventType: string;
  readonly status: string;
  readonly resolution: string;
  readonly summaryText: string | null;
  readonly sourceTable: string;
}

export interface UnifiedMessageTimelineResult {
  readonly scope: 'congregation' | 'publisher';
  readonly publisherId: string | null;
  readonly total: number;
  readonly items: UnifiedMessageTimelineItem[];
}

export interface RecordAiDecisionInput {
  readonly layer: AiDecisionLayer;
  readonly channel?: AiDecisionChannel;
  readonly contextClass?: string | null;
  readonly actionId?: string | null;
  readonly provider?: string | null;
  readonly model?: string | null;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly costUsd?: number;
  readonly latencyMs?: number;
  readonly confidence?: number | null;
  readonly resolvedBy?: string | null;
  readonly piiScope?: PiiScope;
  readonly shadowMode?: boolean;
}

export interface RecordAiDecisionResult {
  readonly id: string;
  readonly layer: AiDecisionLayer;
  readonly costUsd: number;
}

export interface AiFinOpsLayerBreakdown {
  readonly layer: AiDecisionLayer;
  readonly provider: string;
  readonly model: string;
  readonly decisionCount: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly costUsd: number;
  readonly avgLatencyMs: number;
}

export interface AiFinOpsSummary {
  readonly monthYm: string;
  readonly monthlyBudgetUsd: number;
  readonly spentUsd: number;
  readonly utilizationPct: number;
  readonly warnThresholdPct: number;
  readonly hardStopPct: number;
  readonly killSwitchLevel: KillSwitchLevel;
  readonly l2ShadowMode: boolean;
  readonly l3Enabled: boolean;
  readonly totalDecisions: number;
  readonly deterministicDecisions: number;
  readonly deterministicRatio: number;
  readonly byLayer: AiFinOpsLayerBreakdown[];
}

export interface SetAiBudgetPolicyInput {
  readonly monthlyBudgetUsd: number;
  readonly warnThresholdPct?: number;
  readonly hardStopPct?: number;
  readonly l2ShadowMode?: boolean;
  readonly l3Enabled?: boolean;
}

export interface AiBudgetPolicyRecord {
  readonly congregationId: string;
  readonly monthlyBudgetUsd: number;
  readonly warnThresholdPct: number;
  readonly hardStopPct: number;
  readonly l2ShadowMode: boolean;
  readonly l3Enabled: boolean;
}

export interface MessagingDataSource {
  listTemplates(channel?: MessageChannel | null): Promise<{ templates: MessageTemplateRecord[]; total: number }>;
  enqueue(input: EnqueueMessageInput): Promise<EnqueueMessageResult>;
  getTimeline(params: { publisherId?: string | null; limit?: number }): Promise<UnifiedMessageTimelineResult>;
  recordAiDecision(input: RecordAiDecisionInput): Promise<RecordAiDecisionResult>;
  getAiFinOpsSummary(monthYm?: string | null): Promise<AiFinOpsSummary>;
  setAiBudgetPolicy(input: SetAiBudgetPolicyInput): Promise<AiBudgetPolicyRecord>;
}
