/**
 * Repositório Supabase do Bounded Context de Secretaria (`src/core/secretariat/secretariatRepository.ts`).
 *
 * Consome exclusivamente as RPCs transacionais SECURITY DEFINER criadas na migration
 * `20261130020000_o1b_secretariat_m4_and_bloco1.sql` — zero acesso direto a tabela.
 */

import { supabase } from '../../lib/supabase';
import type {
    AttendanceRecordInput,
    AttendanceRecordResult,
    CoVisitPackageData,
    EmergencyContactInput,
    EmergencyContactResult,
    FamilyContextData,
    FamilyDelegationInput,
    FamilyDelegationResult,
    FamilyRelationshipKind,
    FormInstanceInput,
    FormInstanceResult,
    MeetingAttendanceType,
    MissingReportPublisher,
    MissingReportsSummary,
    MonthClosureInput,
    MonthClosureResult,
    MonthClosureStatus,
    MonthReportsListing,
    NotificationChannel,
    NotificationRecipientInput,
    NotificationRecipientResult,
    OfficialFormCode,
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

function asRecord(val: unknown): Record<string, unknown> {
    return val && typeof val === 'object' ? (val as Record<string, unknown>) : {};
}

export const supabaseSecretariatDataSource: SecretariatDataSource = {
    async upsertAbsenceRpc(input: PublisherAbsenceInput): Promise<PublisherAbsenceRecord> {
        const { data, error } = await supabase.rpc('secretariat_upsert_absence', {
            p_publisher_id: input.publisherId,
            p_start_date: input.startDate,
            p_end_date: input.endDate,
            p_pw_only: input.pwOnly ?? false,
            p_reason: input.reason ?? null,
            p_absence_id: input.absenceId ?? null,
        });
        if (error) throw new Error(error.message);
        const r = asRecord(data);
        return {
            id: String(r.id ?? ''),
            publisherId: String(r.publisher_id ?? input.publisherId),
            startDate: String(r.start_date ?? input.startDate),
            endDate: String(r.end_date ?? input.endDate),
            pwOnly: Boolean(r.pw_only),
            reason: r.reason ? String(r.reason) : null,
            mirroredExceptionDates: Array.isArray(r.mirrored_exception_dates)
                ? r.mirrored_exception_dates.map(String)
                : [],
        };
    },

    async deleteAbsenceRpc(absenceId: string) {
        const { data, error } = await supabase.rpc('secretariat_delete_absence', {
            p_absence_id: absenceId,
        });
        if (error) throw new Error(error.message);
        const r = asRecord(data);
        return {
            id: String(r.id ?? absenceId),
            publisherId: String(r.publisher_id ?? ''),
            removed: Boolean(r.removed),
        };
    },

    async recordAttendanceRpc(input: AttendanceRecordInput): Promise<AttendanceRecordResult> {
        const { data, error } = await supabase.rpc('secretariat_record_attendance', {
            p_meeting_date: input.meetingDate,
            p_meeting_type: input.meetingType,
            p_in_person_count: input.inPersonCount,
            p_online_count: input.onlineCount ?? 0,
            p_group_code: input.groupCode ?? 'main_hall',
            p_notes: input.notes ?? null,
        });
        if (error) throw new Error(error.message);
        const r = asRecord(data);
        return {
            id: String(r.id ?? ''),
            meetingDate: String(r.meeting_date ?? input.meetingDate),
            meetingType: (r.meeting_type as MeetingAttendanceType) ?? input.meetingType,
            inPersonCount: Number(r.in_person_count ?? input.inPersonCount),
            onlineCount: Number(r.online_count ?? input.onlineCount ?? 0),
            totalCount: Number(r.total_count ?? input.inPersonCount + (input.onlineCount ?? 0)),
            monthAverageS88:
                r.month_average_s88 !== null && r.month_average_s88 !== undefined
                    ? Number(r.month_average_s88)
                    : null,
        };
    },

    async getS88SummaryRpc(filters): Promise<S88MonthlyRow[]> {
        const { data, error } = await supabase.rpc('secretariat_get_s88_summary', {
            p_service_year: filters?.serviceYear ?? null,
            p_reference_year: filters?.referenceYear ?? null,
            p_reference_month: filters?.referenceMonth ?? null,
        });
        if (error) throw new Error(error.message);
        const r = asRecord(data);
        const rawRows = Array.isArray(r.rows) ? r.rows : [];
        return rawRows.map((item) => {
            const row = asRecord(item);
            return {
                serviceYear: Number(row.service_year ?? 0),
                referenceYear: Number(row.reference_year ?? 0),
                referenceMonth: Number(row.reference_month ?? 0),
                meetingType: (row.meeting_type as MeetingAttendanceType) ?? 'midweek',
                meetingsCount: Number(row.meetings_count ?? 0),
                totalInPerson: Number(row.total_in_person ?? 0),
                totalOnline: Number(row.total_online ?? 0),
                totalAttendance: Number(row.total_attendance ?? 0),
                averageAttendance: Number(row.average_attendance ?? 0),
            };
        });
    },

    async submitS4ReportRpc(input: S4ReportInput): Promise<S4ReportResult> {
        const { data, error } = await supabase.rpc('secretariat_submit_s4_report', {
            p_publisher_id: input.publisherId,
            p_reference_year: input.referenceYear,
            p_reference_month: input.referenceMonth,
            p_has_preached: input.hasPreached,
            p_hours: input.hours ?? null,
            p_bible_studies: input.bibleStudies ?? 0,
            p_is_auxiliary_pioneer: input.isAuxiliaryPioneer ?? false,
            p_notes: input.notes ?? null,
        });
        if (error) throw new Error(error.message);
        const r = asRecord(data);
        return {
            id: String(r.id ?? ''),
            publisherId: String(r.publisher_id ?? input.publisherId),
            publisherName: String(r.publisher_name ?? ''),
            referenceYear: Number(r.reference_year ?? input.referenceYear),
            referenceMonth: Number(r.reference_month ?? input.referenceMonth),
            serviceYear: Number(r.service_year ?? 0),
            hasPreached: Boolean(r.has_preached),
            hours: r.hours !== null && r.hours !== undefined ? Number(r.hours) : null,
            bibleStudies: Number(r.bible_studies ?? 0),
            isAuxiliaryPioneer: Boolean(r.is_auxiliary_pioneer),
        };
    },

    async listMissingReportsRpc(params): Promise<MissingReportsSummary> {
        const { data, error } = await supabase.rpc('secretariat_list_missing_reports', {
            p_reference_year: params.referenceYear,
            p_reference_month: params.referenceMonth,
            p_field_group_id: params.fieldGroupId ?? null,
        });
        if (error) throw new Error(error.message);
        const r = asRecord(data);
        const rawList = Array.isArray(r.missing_publishers) ? r.missing_publishers : [];
        const missingPublishers: MissingReportPublisher[] = rawList.map((entry) => {
            const e = asRecord(entry);
            return {
                publisherId: String(e.publisher_id ?? ''),
                publisherName: String(e.publisher_name ?? ''),
                fieldGroupId: e.field_group_id ? String(e.field_group_id) : null,
                fieldGroupName: e.field_group_name ? String(e.field_group_name) : null,
            };
        });
        return {
            referenceYear: Number(r.reference_year ?? params.referenceYear),
            referenceMonth: Number(r.reference_month ?? params.referenceMonth),
            scope: r.scope === 'congregation' ? 'congregation' : 'group',
            fieldGroupId: r.field_group_id ? String(r.field_group_id) : null,
            totalActivePublishers: Number(r.total_active_publishers ?? 0),
            submittedCount: Number(r.submitted_count ?? 0),
            missingCount: Number(r.missing_count ?? 0),
            missingPublishers,
        };
    },

    async closeMonthRpc(input: MonthClosureInput): Promise<MonthClosureResult> {
        const { data, error } = await supabase.rpc('secretariat_close_month', {
            p_reference_year: input.referenceYear,
            p_reference_month: input.referenceMonth,
            p_status: input.status,
            p_notes: input.notes ?? null,
        });
        if (error) throw new Error(error.message);
        const r = asRecord(data);
        const s = asRecord(r.summary);
        return {
            id: String(r.id ?? ''),
            referenceYear: Number(r.reference_year ?? input.referenceYear),
            referenceMonth: Number(r.reference_month ?? input.referenceMonth),
            serviceYear: Number(r.service_year ?? 0),
            status: (r.status as MonthClosureStatus) ?? input.status,
            summary: {
                reportsCount: Number(s.reports_count ?? 0),
                preachedCount: Number(s.preached_count ?? 0),
                totalBibleStudies: Number(s.total_bible_studies ?? 0),
                auxiliaryPioneersCount: Number(s.auxiliary_pioneers_count ?? 0),
                auxiliaryPioneersHours: Number(s.auxiliary_pioneers_hours ?? 0),
                regularPioneersCount: Number(s.regular_pioneers_count ?? 0),
                regularPioneersHours: Number(s.regular_pioneers_hours ?? 0),
            },
        };
    },

    async upsertEmergencyContactRpc(input: EmergencyContactInput): Promise<EmergencyContactResult> {
        const { data, error } = await supabase.rpc('secretariat_upsert_emergency_contact', {
            p_publisher_id: input.publisherId,
            p_contact_name: input.contactName,
            p_relationship: input.relationship ?? null,
            p_phone: input.phone ?? null,
            p_alt_phone: input.altPhone ?? null,
            p_notes: input.notes ?? null,
            p_is_primary: input.isPrimary ?? true,
        });
        if (error) throw new Error(error.message);
        const r = asRecord(data);
        return {
            id: String(r.id ?? ''),
            publisherId: String(r.publisher_id ?? input.publisherId),
            contactName: String(r.contact_name ?? input.contactName),
            relationship: r.relationship ? String(r.relationship) : null,
            isPrimary: Boolean(r.is_primary),
        };
    },

    async setFamilyDelegationRpc(input: FamilyDelegationInput): Promise<FamilyDelegationResult> {
        const { data, error } = await supabase.rpc('secretariat_set_family_delegation', {
            p_delegator_publisher_id: input.delegatorPublisherId,
            p_delegate_publisher_id: input.delegatePublisherId,
            p_can_confirm_assignments: input.canConfirmAssignments ?? true,
            p_can_submit_report: input.canSubmitReport ?? true,
            p_can_register_absence: input.canRegisterAbsence ?? true,
            p_is_active: input.isActive ?? true,
        });
        if (error) throw new Error(error.message);
        const r = asRecord(data);
        return {
            id: String(r.id ?? ''),
            delegatorPublisherId: String(r.delegator_publisher_id ?? input.delegatorPublisherId),
            delegatePublisherId: String(r.delegate_publisher_id ?? input.delegatePublisherId),
            isActive: Boolean(r.is_active),
        };
    },

    async listFamilyContextRpc(targetPublisherId?: string | null): Promise<FamilyContextData> {
        const { data, error } = await supabase.rpc('family_list_my_context', {
            p_target_publisher_id: targetPublisherId?.trim() || null,
        });
        if (error) throw new Error(error.message);
        const r = asRecord(data);
        const rawDelegators = Array.isArray(r.delegators) ? r.delegators : [];
        const rawDelegates = Array.isArray(r.delegates) ? r.delegates : [];
        const rawSuggestions = Array.isArray(r.suggestions) ? r.suggestions : [];

        return {
            actorPublisherId: r.actor_publisher_id ? String(r.actor_publisher_id) : null,
            targetPublisherId: r.target_publisher_id ? String(r.target_publisher_id) : null,
            delegators: rawDelegators.map((item) => {
                const row = asRecord(item);
                return {
                    id: String(row.id ?? ''),
                    delegatorPublisherId: String(row.delegator_publisher_id ?? ''),
                    delegatorName: String(row.delegator_name ?? ''),
                    canConfirmAssignments: Boolean(row.can_confirm_assignments),
                    canSubmitReport: Boolean(row.can_submit_report),
                    canRegisterAbsence: Boolean(row.can_register_absence),
                    isActive: Boolean(row.is_active),
                    notes: row.notes ? String(row.notes) : null,
                    updatedAt: row.updated_at ? String(row.updated_at) : null,
                };
            }),
            delegates: rawDelegates.map((item) => {
                const row = asRecord(item);
                return {
                    id: String(row.id ?? ''),
                    delegatePublisherId: String(row.delegate_publisher_id ?? ''),
                    delegateName: String(row.delegate_name ?? ''),
                    canConfirmAssignments: Boolean(row.can_confirm_assignments),
                    canSubmitReport: Boolean(row.can_submit_report),
                    canRegisterAbsence: Boolean(row.can_register_absence),
                    isActive: Boolean(row.is_active),
                    notes: row.notes ? String(row.notes) : null,
                    updatedAt: row.updated_at ? String(row.updated_at) : null,
                };
            }),
            suggestions: rawSuggestions.map((item) => {
                const row = asRecord(item);
                const rel = String(row.relationship ?? 'spouse');
                const relationship: FamilyRelationshipKind =
                    rel === 'parent' || rel === 'child' ? rel : 'spouse';
                return {
                    publisherId: String(row.publisher_id ?? ''),
                    publisherName: String(row.publisher_name ?? ''),
                    relationship,
                };
            }),
        };
    },

    async setNotificationRecipientRpc(
        input: NotificationRecipientInput
    ): Promise<NotificationRecipientResult> {
        const { data, error } = await supabase.rpc('secretariat_set_notification_recipient', {
            p_area_code: input.areaCode,
            p_publisher_id: input.publisherId,
            p_enabled: input.enabled ?? true,
            p_channel: input.channel ?? 'whatsapp',
        });
        if (error) throw new Error(error.message);
        const r = asRecord(data);
        return {
            id: String(r.id ?? ''),
            areaCode: String(r.area_code ?? input.areaCode),
            publisherId: String(r.publisher_id ?? input.publisherId),
            channel: (r.channel as NotificationChannel) ?? input.channel ?? 'whatsapp',
            isActive: Boolean(r.is_active),
        };
    },

    async recordFormInstanceRpc(
        input: FormInstanceInput & { readonly renderHash: string }
    ): Promise<FormInstanceResult> {
        const { data, error } = await supabase.rpc('secretariat_record_form_instance', {
            p_form_code: input.formCode,
            p_reference_year: input.referenceYear ?? null,
            p_reference_month: input.referenceMonth ?? null,
            p_publisher_id: input.publisherId ?? null,
            p_payload_json: input.payload,
            p_render_hash: input.renderHash,
            p_form_version: input.formVersion ?? '1.0',
        });
        if (error) throw new Error(error.message);
        const r = asRecord(data);
        return {
            id: String(r.id ?? ''),
            formCode: (r.form_code as OfficialFormCode) ?? input.formCode,
            renderHash: String(r.render_hash ?? input.renderHash),
        };
    },

    async listMonthReportsRpc(params): Promise<MonthReportsListing> {
        const { data, error } = await supabase.rpc('secretariat_list_month_reports', {
            p_reference_year: params.referenceYear,
            p_reference_month: params.referenceMonth,
            p_field_group_id: params.fieldGroupId ?? null,
        });
        if (error) throw new Error(error.message);
        return data as MonthReportsListing;
    },

    async getS21CardRpc(params): Promise<S21CardData> {
        const { data, error } = await supabase.rpc('secretariat_get_s21_card', {
            p_publisher_id: params.publisherId,
            p_service_year: params.serviceYear ?? null,
        });
        if (error) throw new Error(error.message);
        return data as S21CardData;
    },

    async getS10AnalysisRpc(params = {}): Promise<S10AnalysisData> {
        const { data, error } = await supabase.rpc('secretariat_get_s10_analysis', {
            p_service_year: params.serviceYear ?? null,
        });
        if (error) throw new Error(error.message);
        return data as S10AnalysisData;
    },

    async getCoVisitPackageRpc(params = {}): Promise<CoVisitPackageData> {
        const { data, error } = await supabase.rpc('secretariat_get_co_visit_package', {
            p_service_year: params.serviceYear ?? null,
        });
        if (error) throw new Error(error.message);
        return data as CoVisitPackageData;
    },

    async queueMissingRemindersRpc(input: QueueMissingRemindersInput): Promise<QueueMissingRemindersResult> {
        const { data, error } = await supabase.rpc('secretariat_queue_missing_report_reminders', {
            p_reference_year: input.referenceYear,
            p_reference_month: input.referenceMonth,
            p_publisher_ids: input.publisherIds ? [...input.publisherIds] : null,
            p_custom_message: input.customMessage ?? null,
        });
        if (error) throw new Error(error.message);
        return data as QueueMissingRemindersResult;
    },
};
