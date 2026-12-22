/**
 * Handlers Soberanos de Secretaria (`src/core/actions/secretariatHandlers.ts`).
 *
 * Conecta as Micro-Funções Atômicas de Secretaria (Bloco 1B — Ausências, Assistência S-88,
 * Relatórios S-4/S-1, Contatos de Emergência, Delegação Familiar, Áreas de Notificação e
 * Formulários Oficiais) ao Portão Único DAV (`executeAtomicAction`).
 */

import {
    closeSecretariatMonth,
    deletePublisherAbsence,
    getCircuitOverseerVisitPackage,
    getCongregationS10Analysis,
    getPublisherS21Card,
    listFamilyContext,
    listMissingMonthlyReports,
    listMonthS4Reports,
    queryS88Summary,
    queueMissingS4Reminders,
    recordMeetingAttendance,
    recordOfficialFormInstance,
    setFamilyDelegation,
    setNotificationAreaRecipient,
    submitMonthlyS4Report,
    supabaseSecretariatDataSource,
    upsertEmergencyContact,
    upsertPublisherAbsence,
    type AttendanceRecordInput,
    type EmergencyContactInput,
    type FamilyDelegationInput,
    type FormInstanceInput,
    type MonthClosureInput,
    type NotificationRecipientInput,
    type PublisherAbsenceInput,
    type QueueMissingRemindersInput,
    type S4ReportInput,
    type SecretariatDataSource,
} from '../secretariat';
import { executeAtomicAction } from './actionDispatcher';
import type { ActionActorContext, ActionExecutionOptions } from './types';

export async function runAbsenceUpsert(
    input: PublisherAbsenceInput,
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    return executeAtomicAction(
        'absence.upsert',
        input,
        actor,
        async (payload) => upsertPublisherAbsence(payload, deps),
        {
            ...options,
            target: options.target || { targetPublisherId: input.publisherId },
        }
    );
}

export async function runAbsenceDelete(
    input: { absenceId: string; publisherId?: string },
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    return executeAtomicAction(
        'absence.delete',
        input,
        actor,
        async (payload) => deletePublisherAbsence(payload.absenceId, deps),
        {
            ...options,
            target: options.target || { targetPublisherId: input.publisherId ?? actor.actorPublisherId },
        }
    );
}

export async function runAttendanceRecordMeeting(
    input: AttendanceRecordInput,
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    return executeAtomicAction(
        'attendance.recordMeeting',
        input,
        actor,
        async (payload) => recordMeetingAttendance(payload, deps),
        options
    );
}

export async function runAttendanceGetS88Summary(
    filters: { serviceYear?: number; referenceYear?: number; referenceMonth?: number } | undefined,
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    return executeAtomicAction(
        'attendance.getS88Summary',
        filters,
        actor,
        async (payload) => queryS88Summary(payload, deps),
        options
    );
}

export async function runReportSubmitS4(
    input: S4ReportInput,
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    return executeAtomicAction(
        'report.submitS4',
        input,
        actor,
        async (payload) => submitMonthlyS4Report(payload, deps),
        {
            ...options,
            target: options.target || { targetPublisherId: input.publisherId },
        }
    );
}

export async function runReportListMissing(
    params: { referenceYear: number; referenceMonth: number; fieldGroupId?: string | null },
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    return executeAtomicAction(
        'report.listMissing',
        params,
        actor,
        async (payload) => listMissingMonthlyReports(payload, deps),
        {
            ...options,
            target: options.target || { targetFieldGroupId: params.fieldGroupId ?? actor.actorFieldGroupId },
        }
    );
}

export async function runReportCloseMonth(
    input: MonthClosureInput,
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    return executeAtomicAction(
        'report.closeMonth',
        input,
        actor,
        async (payload) => closeSecretariatMonth(payload, deps),
        options
    );
}

export async function runDirectoryUpsertEmergencyContact(
    input: EmergencyContactInput,
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    return executeAtomicAction(
        'directory.upsertEmergencyContact',
        input,
        actor,
        async (payload) => upsertEmergencyContact(payload, deps),
        {
            ...options,
            target: options.target || { targetPublisherId: input.publisherId },
        }
    );
}

export async function runDirectorySetFamilyDelegation(
    input: FamilyDelegationInput,
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    return executeAtomicAction(
        'directory.setFamilyDelegation',
        input,
        actor,
        async (payload) => setFamilyDelegation(payload, deps),
        {
            ...options,
            target: options.target || { targetPublisherId: input.delegatorPublisherId },
        }
    );
}

export async function runDirectoryListFamilyDelegations(
    params: { targetPublisherId?: string | null } = {},
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    return executeAtomicAction(
        'directory.listFamilyDelegations',
        params,
        actor,
        async (payload) => listFamilyContext(payload.targetPublisherId ?? null, deps),
        {
            ...options,
            target: options.target || { targetPublisherId: params.targetPublisherId ?? null },
        }
    );
}

export async function runSelfGetFamilyContext(
    params: Record<string, never> = {},
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    return executeAtomicAction(
        'self.getFamilyContext',
        params,
        actor,
        async () => listFamilyContext(actor.actorPublisherId ?? null, deps),
        {
            ...options,
            target: options.target || { targetPublisherId: actor.actorPublisherId ?? null },
        }
    );
}

export async function runSelfSetFamilyDelegation(
    input: Omit<FamilyDelegationInput, 'delegatorPublisherId'> & { readonly delegatorPublisherId?: string },
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    const delegatorId = (input.delegatorPublisherId || actor.actorPublisherId || '').trim();
    return executeAtomicAction(
        'self.setFamilyDelegation',
        { ...input, delegatorPublisherId: delegatorId },
        actor,
        async (payload) => setFamilyDelegation(payload, deps),
        {
            ...options,
            target: options.target || { targetPublisherId: delegatorId || null },
        }
    );
}

export async function runDirectorySetNotificationRecipient(
    input: NotificationRecipientInput,
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    return executeAtomicAction(
        'directory.setNotificationRecipient',
        input,
        actor,
        async (payload) => setNotificationAreaRecipient(payload, deps),
        {
            ...options,
            target: options.target || { targetPublisherId: input.publisherId },
        }
    );
}

export async function runFormRecordOfficialInstance(
    input: FormInstanceInput,
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    return executeAtomicAction(
        'form.recordOfficialInstance',
        input,
        actor,
        async (payload) => recordOfficialFormInstance(payload, deps),
        options
    );
}

/**
 * Lançamento de S-4 em nome de outro publicador (Secretário via `reports.enterCongregation`
 * ou Dirigente de Grupo via `reports.enterGroup`, respeitando escopo de grupo).
 */
export async function runReportSubmitS4ForPublisher(
    input: S4ReportInput & { readonly targetFieldGroupId?: string | null },
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    const canEnterCongregation = actor.isAdmin || actor.capabilities.has('reports.field_service.enter');
    const actionId = canEnterCongregation ? 'reports.enterCongregation' : 'reports.enterGroup';
    return executeAtomicAction(
        actionId,
        input,
        actor,
        async (payload) => submitMonthlyS4Report(payload, deps),
        {
            ...options,
            target: options.target || {
                targetPublisherId: input.publisherId,
                targetFieldGroupId: input.targetFieldGroupId ?? null,
            },
        }
    );
}

export async function runReportListMonthReports(
    params: { referenceYear: number; referenceMonth: number; fieldGroupId?: string | null },
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    const canAll = actor.isAdmin || actor.capabilities.has('reports.field_service.enter');
    return executeAtomicAction(
        'report.listMonthReports',
        params,
        actor,
        async (payload) => listMonthS4Reports(payload, deps),
        {
            ...options,
            target: options.target || (canAll ? undefined : { targetFieldGroupId: params.fieldGroupId ?? actor.actorFieldGroupId }),
        }
    );
}

export async function runReportGetS21Card(
    params: { publisherId: string; serviceYear?: number | null; targetFieldGroupId?: string | null },
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    const canAll = actor.isAdmin || actor.capabilities.has('reports.field_service.enter');
    return executeAtomicAction(
        'report.getS21Card',
        params,
        actor,
        async (payload) => getPublisherS21Card(payload, deps),
        {
            ...options,
            target: options.target || (canAll ? undefined : { targetFieldGroupId: params.targetFieldGroupId ?? actor.actorFieldGroupId }),
        }
    );
}

export async function runReportGetS10Analysis(
    params: { serviceYear?: number | null },
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    return executeAtomicAction(
        'report.getS10Analysis',
        params,
        actor,
        async (payload) => getCongregationS10Analysis(payload, deps),
        options
    );
}

export async function runReportGetCoVisitPackage(
    params: { serviceYear?: number | null },
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    return executeAtomicAction(
        'report.getCoVisitPackage',
        params,
        actor,
        async (payload) => getCircuitOverseerVisitPackage(payload, deps),
        options
    );
}

export async function runReportQueueMissingReminders(
    input: QueueMissingRemindersInput & { readonly fieldGroupId?: string | null },
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    const canAll = actor.isAdmin || actor.capabilities.has('reports.field_service.enter');
    return executeAtomicAction(
        'report.queueMissingReminders',
        input,
        actor,
        async (payload) => queueMissingS4Reminders(payload, deps),
        {
            ...options,
            target: options.target || (canAll ? undefined : { targetFieldGroupId: input.fieldGroupId ?? actor.actorFieldGroupId }),
        }
    );
}

export async function runSelfRegisterAbsence(
    input: Omit<PublisherAbsenceInput, 'publisherId'> & { readonly publisherId?: string },
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    const resolvedPublisherId = input.publisherId ?? actor.actorPublisherId ?? '';
    return executeAtomicAction(
        'self.registerAbsence',
        { ...input, publisherId: resolvedPublisherId },
        actor,
        async (payload) => upsertPublisherAbsence(payload, deps),
        {
            ...options,
            target: options.target || { targetPublisherId: resolvedPublisherId || null },
        }
    );
}

export async function runReportViewGroup(
    params: { referenceYear: number; referenceMonth: number; fieldGroupId?: string | null },
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
) {
    const targetGroupId = params.fieldGroupId ?? actor.actorFieldGroupId ?? null;
    return executeAtomicAction(
        'reports.viewGroup',
        { ...params, fieldGroupId: targetGroupId },
        actor,
        async (payload) => listMonthS4Reports(payload, deps),
        {
            ...options,
            target: options.target || { targetFieldGroupId: targetGroupId },
        }
    );
}
