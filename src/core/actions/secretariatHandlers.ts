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
    listMissingMonthlyReports,
    queryS88Summary,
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
