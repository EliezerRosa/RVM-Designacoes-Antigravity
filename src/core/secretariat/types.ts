/**
 * Contratos puros do Bounded Context de Secretaria (`src/core/secretariat/types.ts`).
 *
 * Cobre M4 + Bloco 1 (Ausências por intervalo, Assistência S-88, Relatórios S-4/S-1,
 * Fechamento Mensal, Contatos de Emergência, Delegação Familiar, Áreas de Notificação
 * e Instâncias de Formulários Oficiais) — 100% neutro e desacoplado de UI 1 e motor legado.
 */

export type MeetingAttendanceType = 'midweek' | 'weekend' | 'memorial' | 'special';

export type MonthClosureStatus = 'open' | 'closed' | 'submitted_branch';

export type NotificationChannel = 'whatsapp' | 'web_push' | 'email' | 'in_app';

export type OfficialFormCode = 'S-4' | 'S-1' | 'S-21' | 'S-10' | 'S-88' | 'S-89' | 'S-140' | 'S-13';

export interface PublisherAbsenceInput {
    readonly publisherId: string;
    readonly startDate: string;
    readonly endDate: string;
    readonly pwOnly?: boolean;
    readonly reason?: string;
    readonly absenceId?: string;
}

export interface PublisherAbsenceRecord {
    readonly id: string;
    readonly publisherId: string;
    readonly startDate: string;
    readonly endDate: string;
    readonly pwOnly: boolean;
    readonly reason: string | null;
    readonly mirroredExceptionDates?: readonly string[];
}

export interface AttendanceRecordInput {
    readonly meetingDate: string;
    readonly meetingType: MeetingAttendanceType;
    readonly inPersonCount: number;
    readonly onlineCount?: number;
    readonly groupCode?: string;
    readonly notes?: string;
}

export interface AttendanceRecordResult {
    readonly id: string;
    readonly meetingDate: string;
    readonly meetingType: MeetingAttendanceType;
    readonly inPersonCount: number;
    readonly onlineCount: number;
    readonly totalCount: number;
    readonly monthAverageS88: number | null;
}

export interface S88MonthlyRow {
    readonly serviceYear: number;
    readonly referenceYear: number;
    readonly referenceMonth: number;
    readonly meetingType: MeetingAttendanceType;
    readonly meetingsCount: number;
    readonly totalInPerson: number;
    readonly totalOnline: number;
    readonly totalAttendance: number;
    readonly averageAttendance: number;
}

export interface S4ReportInput {
    readonly publisherId: string;
    readonly referenceYear: number;
    readonly referenceMonth: number;
    readonly hasPreached: boolean;
    readonly hours?: number | null;
    readonly bibleStudies?: number;
    readonly isAuxiliaryPioneer?: boolean;
    readonly notes?: string;
}

export interface S4ReportResult {
    readonly id: string;
    readonly publisherId: string;
    readonly publisherName: string;
    readonly referenceYear: number;
    readonly referenceMonth: number;
    readonly serviceYear: number;
    readonly hasPreached: boolean;
    readonly hours: number | null;
    readonly bibleStudies: number;
    readonly isAuxiliaryPioneer: boolean;
}

export interface MissingReportPublisher {
    readonly publisherId: string;
    readonly publisherName: string;
    readonly fieldGroupId: string | null;
    readonly fieldGroupName: string | null;
}

export interface MissingReportsSummary {
    readonly referenceYear: number;
    readonly referenceMonth: number;
    readonly scope: 'congregation' | 'group';
    readonly fieldGroupId: string | null;
    readonly totalActivePublishers: number;
    readonly submittedCount: number;
    readonly missingCount: number;
    readonly missingPublishers: readonly MissingReportPublisher[];
}

export interface MonthClosureInput {
    readonly referenceYear: number;
    readonly referenceMonth: number;
    readonly status: MonthClosureStatus;
    readonly notes?: string;
}

export interface MonthClosureSummary {
    readonly reportsCount: number;
    readonly preachedCount: number;
    readonly totalBibleStudies: number;
    readonly auxiliaryPioneersCount: number;
    readonly auxiliaryPioneersHours: number;
    readonly regularPioneersCount: number;
    readonly regularPioneersHours: number;
}

export interface MonthClosureResult {
    readonly id: string;
    readonly referenceYear: number;
    readonly referenceMonth: number;
    readonly serviceYear: number;
    readonly status: MonthClosureStatus;
    readonly summary: MonthClosureSummary;
}

export interface EmergencyContactInput {
    readonly publisherId: string;
    readonly contactName: string;
    readonly relationship?: string;
    readonly phone?: string;
    readonly altPhone?: string;
    readonly notes?: string;
    readonly isPrimary?: boolean;
}

export interface EmergencyContactResult {
    readonly id: string;
    readonly publisherId: string;
    readonly contactName: string;
    readonly relationship: string | null;
    readonly isPrimary: boolean;
}

export interface FamilyDelegationInput {
    readonly delegatorPublisherId: string;
    readonly delegatePublisherId: string;
    readonly canConfirmAssignments?: boolean;
    readonly canSubmitReport?: boolean;
    readonly canRegisterAbsence?: boolean;
    readonly isActive?: boolean;
}

export interface FamilyDelegationResult {
    readonly id: string;
    readonly delegatorPublisherId: string;
    readonly delegatePublisherId: string;
    readonly isActive: boolean;
}

export interface NotificationRecipientInput {
    readonly areaCode: string;
    readonly publisherId: string;
    readonly enabled?: boolean;
    readonly channel?: NotificationChannel;
}

export interface NotificationRecipientResult {
    readonly id: string;
    readonly areaCode: string;
    readonly publisherId: string;
    readonly channel: NotificationChannel;
    readonly isActive: boolean;
}

export interface FormInstanceInput {
    readonly formCode: OfficialFormCode;
    readonly referenceYear?: number | null;
    readonly referenceMonth?: number | null;
    readonly publisherId?: string | null;
    readonly payload: Record<string, unknown>;
    readonly formVersion?: string;
}

export interface FormInstanceResult {
    readonly id: string;
    readonly formCode: OfficialFormCode;
    readonly renderHash: string;
}

export interface SecretariatDataSource {
    upsertAbsenceRpc(input: PublisherAbsenceInput): Promise<PublisherAbsenceRecord>;
    deleteAbsenceRpc(absenceId: string): Promise<{ id: string; publisherId: string; removed: boolean }>;
    recordAttendanceRpc(input: AttendanceRecordInput): Promise<AttendanceRecordResult>;
    getS88SummaryRpc(filters?: {
        serviceYear?: number;
        referenceYear?: number;
        referenceMonth?: number;
    }): Promise<S88MonthlyRow[]>;
    submitS4ReportRpc(input: S4ReportInput): Promise<S4ReportResult>;
    listMissingReportsRpc(params: {
        referenceYear: number;
        referenceMonth: number;
        fieldGroupId?: string | null;
    }): Promise<MissingReportsSummary>;
    closeMonthRpc(input: MonthClosureInput): Promise<MonthClosureResult>;
    upsertEmergencyContactRpc(input: EmergencyContactInput): Promise<EmergencyContactResult>;
    setFamilyDelegationRpc(input: FamilyDelegationInput): Promise<FamilyDelegationResult>;
    setNotificationRecipientRpc(input: NotificationRecipientInput): Promise<NotificationRecipientResult>;
    recordFormInstanceRpc(
        input: FormInstanceInput & { readonly renderHash: string }
    ): Promise<FormInstanceResult>;
}
