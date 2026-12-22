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
  type FsmRoleInversionRequestRecord,
  type FsmRoleInversionStatus,
  type LifecycleDataSource,
  type ReassignMidweekPartInput,
  type RecordExplanationInput,
  type RequestFsmRoleInversionInput,
  type RequestFsmRoleInversionResult,
  type RespondFsmRoleInversionInput,
  type RespondFsmRoleInversionResult,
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
      if (!payload.weekId && typeof deps.listMyUpcomingParts === 'function') {
        try {
          const allMine = await deps.listMyUpcomingParts(targetPublisherId);
          const filtered = targetPublisherId
            ? allMine.filter((item) => !item.publisher_id || String(item.publisher_id) === String(targetPublisherId))
            : allMine;
          return { ok: true, data: filtered.slice(0, payload.limit ?? 100) };
        } catch {
          // fallback seguro para assignment_get_week_board
        }
      }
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
    partId?: string | null;
    publisherId?: string | null;
    response: 'confirmed' | 'refused';
    reason?: string | null;
    shell?: string | null;
  }): Promise<Record<string, unknown>>;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveShellDisplayChannel(shell?: string | null): string {
  if (shell === 'conversa') return 'Conversa';
  if (shell === 'mobile') return 'Mobile';
  if (shell === 'desktop_suite') return 'Desktop';
  if (shell === 'classic_rvm') return 'Painel';
  return 'Delegação Familiar';
}

async function dispatchFamilyDelegateMirrorReceipts(
  result: Record<string, unknown>,
  targetPublisherId: string,
  accept: boolean,
  reason: string | null,
  shell?: string | null
): Promise<void> {
  if (result.is_family_delegate !== true) return;
  const actorId = typeof result.actor_publisher_id === 'string' ? result.actor_publisher_id.trim() : '';
  const actorName = String(result.actor_publisher_name || 'Familiar autorizado').trim();
  const targetName = String(result.target_publisher_name || 'Publicador').trim();
  const partTitle = String(result.part_title || 'Designação').trim();
  const retained = result.retained_for_leadership === true;
  const originLine = `📍 *Origem:* App-Nosso (${resolveShellDisplayChannel(shell)})`;

  const lookupIds = Array.from(new Set([targetPublisherId, actorId].filter(Boolean)));
  if (lookupIds.length === 0) return;

  try {
    const { data: pubRows } = await supabase
      .from('publishers')
      .select('id, data')
      .in('id', lookupIds);
    const phoneById = new Map<string, string>();
    for (const row of (pubRows || []) as Array<{ id?: string; data?: Record<string, unknown> }>) {
      const phone = typeof row.data?.phone === 'string' ? row.data.phone.trim() : '';
      if (row.id && phone) phoneById.set(String(row.id), phone);
    }

    const actionText = accept
      ? `confirmou a designação *${partTitle}*`
      : retained
        ? `registrou impossibilidade para a designação já confirmada *${partTitle}* (retida para revisão da liderança)`
        : `informou impossibilidade para a designação *${partTitle}*`;
    const reasonSuffix = !accept && reason ? `\nMotivo informado: _${reason}_` : '';

    const targetPhone = phoneById.get(targetPublisherId);
    if (targetPhone) {
      const targetMsg = `👨‍👩‍👧 *Aviso de Delegação Familiar*\n\nOlá, ${targetName}! *${actorName}* ${actionText} em seu nome.${reasonSuffix}\n\n${originLine}`;
      await supabase.functions.invoke('send-whatsapp', {
        body: { action: 'send-text', phone: targetPhone, message: targetMsg },
      });
    }

    const actorPhone = actorId ? phoneById.get(actorId) : undefined;
    if (actorPhone && actorPhone !== targetPhone) {
      const actorMsg = `✅ *Recibo de Ação Familiar*\n\nVocê ${actionText} em nome de *${targetName}*.${reasonSuffix}\n\n${originLine}`;
      await supabase.functions.invoke('send-whatsapp', {
        body: { action: 'send-text', phone: actorPhone, message: actorMsg },
      });
    }
  } catch {
    // Recibo espelho é best-effort e nunca reverte a transação gravada no banco
  }
}

export const supabaseSelfConfirmationDataSource: SelfConfirmationDataSource = {
  async submitConfirmationResponse(params) {
    const effectivePartId = (params.partId || (UUID_PATTERN.test(params.token) ? params.token : '')).trim();
    const effectivePublisherId = (params.publisherId || '').trim();
    const accept = params.response === 'confirmed';

    if (effectivePartId && effectivePublisherId) {
      let effectiveToken = UUID_PATTERN.test(params.token) ? '' : params.token.trim();
      if (!effectiveToken) {
        const { data: tokData, error: tokErr } = await supabase.rpc('create_confirmation_portal_token', {
          p_part_id: effectivePartId,
          p_publisher_id: effectivePublisherId,
        });
        if (tokErr) throw new Error(tokErr.message);
        const tokObj = (tokData && typeof tokData === 'object' ? tokData : {}) as {
          success?: boolean;
          token?: string;
          error?: string;
        };
        if (!tokObj.success || !tokObj.token) {
          throw new Error(tokObj.error || 'Não foi possível gerar token de confirmação.');
        }
        effectiveToken = tokObj.token;
      }

      const { data, error } = await supabase.rpc('submit_confirmation_portal_response', {
        p_part_id: effectivePartId,
        p_publisher_id: effectivePublisherId,
        p_token: effectiveToken,
        p_accept: accept,
        p_reason: params.reason ?? null,
      });
      if (error) throw new Error(error.message);
      const resObj = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
      if (resObj.success === false) {
        throw new Error(String(resObj.error || 'Não foi possível registrar a resposta.'));
      }
      if (resObj.is_family_delegate === true) {
        void dispatchFamilyDelegateMirrorReceipts(
          resObj,
          effectivePublisherId,
          accept,
          params.reason ?? null,
          params.shell ?? null
        );
      }
      return resObj;
    }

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
    token?: string;
    partId?: string | null;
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
      const cleanToken = (payload.token ?? '').trim();
      const cleanPartId = (payload.partId ?? '').trim();
      if (!cleanToken && !cleanPartId) {
        return { ok: false, error: 'Token ou identificador da parte é obrigatório.' };
      }
      const res = await deps.submitConfirmationResponse({
        token: cleanToken || cleanPartId,
        partId: cleanPartId || null,
        publisherId: targetPublisherId,
        response: payload.response,
        reason: payload.reason ?? null,
        shell: options.shell ?? null,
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

// ============================================================================
// INVERSÃO BILATERAL FSM (Titular → Ajudante · Titular × Afetado)
// ============================================================================

export interface FsmRoleInversionDataSource {
  requestInversion(params: { partId: string; shell: string }): Promise<RequestFsmRoleInversionResult>;
  respondInversion?(params: {
    requestId: string;
    decision: 'accept' | 'decline';
    shell: 'conversa' | 'mobile';
  }): Promise<RespondFsmRoleInversionResult>;
  listInversions(params: {
    weekId?: string | null;
    status?: FsmRoleInversionStatus | 'all';
  }): Promise<FsmRoleInversionRequestRecord[]>;
}

export const supabaseFsmRoleInversionDataSource: FsmRoleInversionDataSource = {
  async requestInversion(params) {
    const { data, error } = await supabase.functions.invoke('request-fsm-role-inversion', {
      body: { partId: params.partId, shell: params.shell },
    });
    if (error) {
      let detail = error.message;
      try {
        const ctx = (error as { context?: Response }).context;
        if (ctx && typeof ctx.json === 'function') {
          const parsed = await ctx.json();
          if (parsed?.error) detail = String(parsed.error);
        }
      } catch {
        // ignore parse failure
      }
      throw new Error(detail || 'Falha ao solicitar inversão de papéis.');
    }
    const res = data as (RequestFsmRoleInversionResult & { error?: string }) | null;
    if (!res || !res.ok) {
      throw new Error(res?.error || 'Não foi possível encaminhar o pedido de inversão.');
    }
    return res;
  },

  async respondInversion(params) {
    const { data, error } = await supabase.functions.invoke('respond-fsm-role-inversion', {
      body: { requestId: params.requestId, decision: params.decision, shell: params.shell },
    });
    if (error) {
      let detail = error.message;
      try {
        const ctx = (error as { context?: Response }).context;
        if (ctx && typeof ctx.json === 'function') {
          const parsed = await ctx.json();
          if (parsed?.error) detail = String(parsed.error);
        }
      } catch {
        // ignore parse failure
      }
      throw new Error(detail || 'Falha ao responder ao pedido de inversão.');
    }
    const res = data as (RespondFsmRoleInversionResult & { error?: string }) | null;
    if (!res || !res.ok) {
      throw new Error(res?.error || 'Não foi possível processar a resposta ao pedido de inversão.');
    }
    return res;
  },

  async listInversions(params) {
    let q = supabase
      .from('fsm_role_inversion_requests')
      .select(
        'id, week_id, titular_part_id, assistant_part_id, requester_publisher_id, requester_publisher_name, partner_publisher_id, partner_publisher_name, part_title, status, requested_at, responded_at, response_note'
      )
      .order('requested_at', { ascending: false })
      .limit(80);

    if (params.weekId) {
      q = q.eq('week_id', params.weekId);
    }
    if (params.status && params.status !== 'all') {
      q = q.eq('status', params.status);
    }

    const { data, error } = await q;
    if (error) throw new Error(error.message);

    return (data || []).map((row: Record<string, unknown>) => ({
      id: String(row.id),
      weekId: String(row.week_id),
      titularPartId: String(row.titular_part_id),
      assistantPartId: String(row.assistant_part_id),
      requesterPublisherId: String(row.requester_publisher_id),
      requesterPublisherName: String(row.requester_publisher_name),
      partnerPublisherId: String(row.partner_publisher_id),
      partnerPublisherName: String(row.partner_publisher_name),
      partTitle: row.part_title ? String(row.part_title) : null,
      status: String(row.status) as FsmRoleInversionStatus,
      requestedAt: String(row.requested_at),
      respondedAt: row.responded_at ? String(row.responded_at) : null,
      responseNote: row.response_note ? String(row.response_note) : null,
    }));
  },
};

export async function runSelfRequestFsmRoleInversion(
  input: RequestFsmRoleInversionInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: FsmRoleInversionDataSource = supabaseFsmRoleInversionDataSource
) {
  return executeAtomicAction(
    'self.requestFsmRoleInversion',
    input,
    actor,
    async (payload) => {
      if (!payload.partId?.trim()) {
        return { ok: false, error: 'Selecione a demonstração para solicitar inversão.' };
      }
      const shell = options.shell === 'conversa' ? 'conversa' : 'mobile';
      return { ok: true, data: await deps.requestInversion({ partId: payload.partId.trim(), shell }) };
    },
    options
  );
}

export async function runSelfRespondFsmRoleInversion(
  input: RespondFsmRoleInversionInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: FsmRoleInversionDataSource = supabaseFsmRoleInversionDataSource
) {
  return executeAtomicAction(
    'self.respondFsmRoleInversion',
    input,
    actor,
    async (payload) => {
      if (!payload.requestId?.trim()) {
        return { ok: false, error: 'Identificador do pedido de inversão é obrigatório.' };
      }
      if (payload.decision !== 'accept' && payload.decision !== 'decline') {
        return { ok: false, error: 'Decisão inválida para o pedido de inversão.' };
      }
      if (options.shell !== 'conversa' && options.shell !== 'mobile') {
        return {
          ok: false,
          error: 'Aceitar ou recusar inversão é permitido apenas nas UIs 2 (Conversa), 3 (Mobile) ou WhatsApp.',
        };
      }
      if (typeof deps.respondInversion !== 'function') {
        return { ok: false, error: 'Provedor de resposta à inversão indisponível.' };
      }
      return {
        ok: true,
        data: await deps.respondInversion({
          requestId: payload.requestId.trim(),
          decision: payload.decision,
          shell: options.shell,
        }),
      };
    },
    {
      ...options,
      target: options.target || { targetPublisherId: actor.actorPublisherId ?? null },
    }
  );
}

export async function runMidweekRequestFsmRoleInversion(
  input: RequestFsmRoleInversionInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: FsmRoleInversionDataSource = supabaseFsmRoleInversionDataSource
) {
  return executeAtomicAction(
    'midweek.requestFsmRoleInversion',
    input,
    actor,
    async (payload) => {
      if (!payload.partId?.trim()) {
        return { ok: false, error: 'Selecione a demonstração para encaminhar o pedido de inversão.' };
      }
      const shell = options.shell === 'classic_rvm' ? 'classic_rvm' : 'desktop_suite';
      return { ok: true, data: await deps.requestInversion({ partId: payload.partId.trim(), shell }) };
    },
    options
  );
}

export async function runMidweekListFsmRoleInversions(
  params: { weekId?: string | null; status?: FsmRoleInversionStatus | 'all' } = {},
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: FsmRoleInversionDataSource = supabaseFsmRoleInversionDataSource
) {
  return executeAtomicAction(
    'midweek.listFsmRoleInversions',
    params,
    actor,
    async (payload) => ({ ok: true, data: await deps.listInversions(payload) }),
    options
  );
}
