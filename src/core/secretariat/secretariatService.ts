/**
 * Serviços de Domínio da Secretaria (`src/core/secretariat/secretariatService.ts`).
 *
 * Aplica validações determinísticas antes de invocar o repositório Supabase (injetável
 * em testes unitários sem rede).
 */

import { computeDeterministicRenderHash } from './s88Calculator';
import { supabaseSecretariatDataSource } from './secretariatRepository';
import type {
    AttendanceRecordInput,
    AttendanceRecordResult,
    CoVisitPackageData,
    EmergencyContactInput,
    EmergencyContactResult,
    FamilyContextData,
    FamilyDelegationInput,
    FamilyDelegationResult,
    FormInstanceInput,
    FormInstanceResult,
    MissingReportsSummary,
    MonthClosureInput,
    MonthClosureResult,
    MonthReportsListing,
    NotificationRecipientInput,
    NotificationRecipientResult,
    PublisherAbsenceInput,
    PublisherAbsenceRecord,
    QueueMissingRemindersInput,
    QueueMissingRemindersResult,
    S10AnalysisData,
    S21CardData,
    S4ReportInput,
    S4ReportResult,
    S88MonthlyRow,
    SecretariatDataSource,
} from './types';

export interface SecretariatCommandResult<T> {
    readonly ok: boolean;
    readonly data?: T;
    readonly error?: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function upsertPublisherAbsence(
    input: PublisherAbsenceInput,
    deps: SecretariatDataSource = supabaseSecretariatDataSource
): Promise<SecretariatCommandResult<PublisherAbsenceRecord>> {
    if (!input.publisherId.trim()) {
        return { ok: false, error: 'Publicador obrigatório para registrar ausência.' };
    }
    if (!ISO_DATE_RE.test(input.startDate) || !ISO_DATE_RE.test(input.endDate)) {
        return { ok: false, error: 'Datas de ausência devem estar no formato YYYY-MM-DD.' };
    }
    if (input.endDate < input.startDate) {
        return { ok: false, error: 'Data final não pode ser anterior à data inicial.' };
    }
    try {
        const data = await deps.upsertAbsenceRpc(input);
        return { ok: true, data };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Falha ao salvar ausência.' };
    }
}

export async function deletePublisherAbsence(
    absenceId: string,
    deps: SecretariatDataSource = supabaseSecretariatDataSource
): Promise<SecretariatCommandResult<{ id: string; publisherId: string; removed: boolean }>> {
    if (!absenceId.trim()) {
        return { ok: false, error: 'Identificador da ausência é obrigatório.' };
    }
    try {
        const data = await deps.deleteAbsenceRpc(absenceId);
        return { ok: true, data };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Falha ao remover ausência.' };
    }
}

export async function recordMeetingAttendance(
    input: AttendanceRecordInput,
    deps: SecretariatDataSource = supabaseSecretariatDataSource
): Promise<SecretariatCommandResult<AttendanceRecordResult>> {
    if (!ISO_DATE_RE.test(input.meetingDate)) {
        return { ok: false, error: 'Data da reunião inválida (use YYYY-MM-DD).' };
    }
    if (input.inPersonCount < 0 || (input.onlineCount ?? 0) < 0) {
        return { ok: false, error: 'Contagens de assistência não podem ser negativas.' };
    }
    try {
        const data = await deps.recordAttendanceRpc(input);
        return { ok: true, data };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Falha ao lançar assistência.' };
    }
}

export async function queryS88Summary(
    filters?: { serviceYear?: number; referenceYear?: number; referenceMonth?: number },
    deps: SecretariatDataSource = supabaseSecretariatDataSource
): Promise<SecretariatCommandResult<S88MonthlyRow[]>> {
    try {
        const data = await deps.getS88SummaryRpc(filters);
        return { ok: true, data };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Falha ao consultar S-88.' };
    }
}

export async function submitMonthlyS4Report(
    input: S4ReportInput,
    deps: SecretariatDataSource = supabaseSecretariatDataSource
): Promise<SecretariatCommandResult<S4ReportResult>> {
    if (!input.publisherId.trim()) {
        return { ok: false, error: 'Publicador obrigatório para envio do S-4.' };
    }
    if (input.referenceMonth < 1 || input.referenceMonth > 12) {
        return { ok: false, error: 'Mês de referência deve estar entre 1 e 12.' };
    }
    if ((input.bibleStudies ?? 0) < 0) {
        return { ok: false, error: 'Estudos bíblicos não podem ser negativos.' };
    }
    if (input.hours !== null && input.hours !== undefined && input.hours < 0) {
        return { ok: false, error: 'Horas não podem ser negativas.' };
    }
    try {
        const data = await deps.submitS4ReportRpc(input);
        return { ok: true, data };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Falha ao enviar S-4.' };
    }
}

export async function listMissingMonthlyReports(
    params: { referenceYear: number; referenceMonth: number; fieldGroupId?: string | null },
    deps: SecretariatDataSource = supabaseSecretariatDataSource
): Promise<SecretariatCommandResult<MissingReportsSummary>> {
    if (params.referenceMonth < 1 || params.referenceMonth > 12) {
        return { ok: false, error: 'Mês de referência deve estar entre 1 e 12.' };
    }
    try {
        const data = await deps.listMissingReportsRpc(params);
        return { ok: true, data };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Falha ao listar pendentes.' };
    }
}

export async function closeSecretariatMonth(
    input: MonthClosureInput,
    deps: SecretariatDataSource = supabaseSecretariatDataSource
): Promise<SecretariatCommandResult<MonthClosureResult>> {
    if (input.referenceMonth < 1 || input.referenceMonth > 12) {
        return { ok: false, error: 'Mês de referência deve estar entre 1 e 12.' };
    }
    try {
        const data = await deps.closeMonthRpc(input);
        return { ok: true, data };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Falha ao fechar mês.' };
    }
}

export async function upsertEmergencyContact(
    input: EmergencyContactInput,
    deps: SecretariatDataSource = supabaseSecretariatDataSource
): Promise<SecretariatCommandResult<EmergencyContactResult>> {
    if (!input.publisherId.trim() || !input.contactName.trim()) {
        return { ok: false, error: 'Publicador e nome do contato de emergência são obrigatórios.' };
    }
    try {
        const data = await deps.upsertEmergencyContactRpc(input);
        return { ok: true, data };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Falha ao salvar contato.' };
    }
}

export async function setFamilyDelegation(
    input: FamilyDelegationInput,
    deps: SecretariatDataSource = supabaseSecretariatDataSource
): Promise<SecretariatCommandResult<FamilyDelegationResult>> {
    if (!input.delegatorPublisherId.trim() || !input.delegatePublisherId.trim()) {
        return { ok: false, error: 'Titular e delegado são obrigatórios.' };
    }
    if (input.delegatorPublisherId === input.delegatePublisherId) {
        return { ok: false, error: 'Um publicador não pode delegar para si mesmo.' };
    }
    try {
        const data = await deps.setFamilyDelegationRpc(input);
        return { ok: true, data };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Falha ao definir delegação.' };
    }
}

export async function listFamilyContext(
    targetPublisherId?: string | null,
    deps: SecretariatDataSource = supabaseSecretariatDataSource
): Promise<SecretariatCommandResult<FamilyContextData>> {
    if (typeof deps.listFamilyContextRpc !== 'function') {
        return { ok: false, error: 'Provedor de leitura de contexto familiar indisponível.' };
    }
    try {
        const data = await deps.listFamilyContextRpc(targetPublisherId ?? null);
        return { ok: true, data };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Falha ao consultar contexto familiar.' };
    }
}

export async function setNotificationAreaRecipient(
    input: NotificationRecipientInput,
    deps: SecretariatDataSource = supabaseSecretariatDataSource
): Promise<SecretariatCommandResult<NotificationRecipientResult>> {
    if (!input.areaCode.trim() || !input.publisherId.trim()) {
        return { ok: false, error: 'Área de notificação e publicador são obrigatórios.' };
    }
    try {
        const data = await deps.setNotificationRecipientRpc(input);
        return { ok: true, data };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Falha ao atualizar destinatário.' };
    }
}

export async function recordOfficialFormInstance(
    input: FormInstanceInput,
    deps: SecretariatDataSource = supabaseSecretariatDataSource
): Promise<SecretariatCommandResult<FormInstanceResult>> {
    try {
        const renderHash = computeDeterministicRenderHash(input.payload);
        const data = await deps.recordFormInstanceRpc({ ...input, renderHash });
        return { ok: true, data };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Falha ao registrar formulário.' };
    }
}

export async function listMonthS4Reports(
    params: { referenceYear: number; referenceMonth: number; fieldGroupId?: string | null },
    deps: SecretariatDataSource = supabaseSecretariatDataSource
): Promise<SecretariatCommandResult<MonthReportsListing>> {
    if (params.referenceMonth < 1 || params.referenceMonth > 12) {
        return { ok: false, error: 'Mês de referência deve estar entre 1 e 12.' };
    }
    try {
        const data = await deps.listMonthReportsRpc(params);
        return { ok: true, data };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Falha ao listar relatórios do mês.' };
    }
}

export async function getPublisherS21Card(
    params: { publisherId: string; serviceYear?: number | null },
    deps: SecretariatDataSource = supabaseSecretariatDataSource
): Promise<SecretariatCommandResult<S21CardData>> {
    if (!params.publisherId.trim()) {
        return { ok: false, error: 'Publicador obrigatório para gerar Cartão S-21.' };
    }
    try {
        const data = await deps.getS21CardRpc(params);
        return { ok: true, data };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Falha ao gerar Cartão S-21.' };
    }
}

export async function getCongregationS10Analysis(
    params: { serviceYear?: number | null } = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
): Promise<SecretariatCommandResult<S10AnalysisData>> {
    try {
        const data = await deps.getS10AnalysisRpc(params);
        return { ok: true, data };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Falha ao gerar Análise S-10.' };
    }
}

export async function getCircuitOverseerVisitPackage(
    params: { serviceYear?: number | null } = {},
    deps: SecretariatDataSource = supabaseSecretariatDataSource
): Promise<SecretariatCommandResult<CoVisitPackageData>> {
    try {
        const data = await deps.getCoVisitPackageRpc(params);
        return { ok: true, data };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Falha ao gerar Pacote da Visita do SC.' };
    }
}

export async function queueMissingS4Reminders(
    input: QueueMissingRemindersInput,
    deps: SecretariatDataSource = supabaseSecretariatDataSource
): Promise<SecretariatCommandResult<QueueMissingRemindersResult>> {
    if (input.referenceMonth < 1 || input.referenceMonth > 12) {
        return { ok: false, error: 'Mês de referência deve estar entre 1 e 12.' };
    }
    try {
        const data = await deps.queueMissingRemindersRpc(input);
        return { ok: true, data };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Falha ao enfileirar lembretes S-4.' };
    }
}
