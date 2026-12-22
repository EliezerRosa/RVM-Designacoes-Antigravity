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

export interface FamilyDelegatorItem {
    readonly id: string;
    readonly delegatorPublisherId: string;
    readonly delegatorName: string;
    readonly canConfirmAssignments: boolean;
    readonly canSubmitReport: boolean;
    readonly canRegisterAbsence: boolean;
    readonly isActive: boolean;
    readonly notes: string | null;
    readonly updatedAt: string | null;
}

export interface FamilyDelegateItem {
    readonly id: string;
    readonly delegatePublisherId: string;
    readonly delegateName: string;
    readonly canConfirmAssignments: boolean;
    readonly canSubmitReport: boolean;
    readonly canRegisterAbsence: boolean;
    readonly isActive: boolean;
    readonly notes: string | null;
    readonly updatedAt: string | null;
}

export type FamilyRelationshipKind = 'spouse' | 'parent' | 'child';

export interface FamilySuggestionItem {
    readonly publisherId: string;
    readonly publisherName: string;
    readonly relationship: FamilyRelationshipKind;
}

export interface FamilyContextData {
    readonly actorPublisherId: string | null;
    readonly targetPublisherId: string | null;
    readonly delegators: readonly FamilyDelegatorItem[];
    readonly delegates: readonly FamilyDelegateItem[];
    readonly suggestions: readonly FamilySuggestionItem[];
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

// ============================================================================
// FASE 4 — SECRETARIA COMPLETA (S-4 LOTE, S-21, S-10, PACOTE SC & LEMBRETES)
// ============================================================================

export type PublisherActivityStatus = 'active' | 'irregular' | 'inactive';

export interface MonthlyS4PublisherRow {
    readonly publisher_id: string;
    readonly publisher_name: string;
    readonly condition: string;
    readonly service_status: string;
    readonly field_group_id: string | null;
    readonly field_group_name: string | null;
    readonly is_serving: boolean;
    readonly submitted: boolean;
    readonly report_id: string | null;
    readonly has_preached: boolean;
    readonly hours: number | null;
    readonly bible_studies: number;
    readonly is_auxiliary_pioneer: boolean;
    readonly is_regular_pioneer: boolean;
    readonly is_special_pioneer: boolean;
    readonly is_late_report: boolean;
    readonly notes: string | null;
    readonly consecutive_missed_months: number;
    readonly activity_status: PublisherActivityStatus;
}

export interface MonthS1Summary {
    readonly reportsCount: number;
    readonly preachedCount: number;
    readonly publishersCount: number;
    readonly publishersStudies: number;
    readonly auxiliaryPioneersCount: number;
    readonly auxiliaryPioneersHours: number;
    readonly auxiliaryPioneersStudies: number;
    readonly regularPioneersCount: number;
    readonly regularPioneersHours: number;
    readonly regularPioneersStudies: number;
    readonly specialPioneersCount: number;
    readonly totalHours: number;
    readonly totalBibleStudies: number;
}

export interface MonthReportsListing {
    readonly referenceYear: number;
    readonly referenceMonth: number;
    readonly scope: 'congregation' | 'group';
    readonly fieldGroupId: string | null;
    readonly closure: {
        readonly status: MonthClosureStatus;
        readonly submittedAt: string | null;
        readonly notes: string | null;
    };
    readonly s1Summary: MonthS1Summary;
    readonly rows: readonly MonthlyS4PublisherRow[];
}

export interface S21MonthRow {
    readonly ord: number;
    readonly referenceYear: number;
    readonly referenceMonth: number;
    readonly submitted: boolean;
    readonly hasPreached: boolean;
    readonly hours: number | null;
    readonly bibleStudies: number;
    readonly isAuxiliaryPioneer: boolean;
    readonly isLateReport: boolean;
    readonly notes: string | null;
}

export interface S21CardData {
    readonly serviceYear: number;
    readonly availableServiceYears: readonly number[];
    readonly congregation: {
        readonly name?: string | null;
        readonly congregationNumber?: string | null;
    };
    readonly publisher: {
        readonly publisherId: string;
        readonly name: string;
        readonly gender: string;
        readonly condition: string;
        readonly serviceStatus: string;
        readonly birthDate: string | null;
        readonly baptismDate: string | null;
        readonly hopeClass: string;
        readonly fieldGroupName: string | null;
        readonly isElder: boolean;
        readonly isMinisterialServant: boolean;
        readonly isRegularPioneer: boolean;
        readonly isSpecialPioneer: boolean;
        readonly pioneerStartDate: string | null;
    };
    readonly months: readonly S21MonthRow[];
    readonly totals: {
        readonly monthsReported: number;
        readonly monthsPreached: number;
        readonly auxMonthsCount: number;
        readonly totalHours: number;
        readonly totalStudies: number;
        readonly avgHours: number;
        readonly avgStudies: number;
    };
}

export interface S10MonthlyRow {
    readonly ord: number;
    readonly referenceYear: number;
    readonly referenceMonth: number;
    readonly totalReporting: number;
    readonly publishersCount: number;
    readonly auxPioneersCount: number;
    readonly regPioneersCount: number;
    readonly totalHours: number;
    readonly totalStudies: number;
    readonly midweekAttendanceAvg: number | null;
    readonly weekendAttendanceAvg: number | null;
}

export interface S10AnalysisData {
    readonly serviceYear: number;
    readonly congregation: {
        readonly name?: string | null;
        readonly congregationNumber?: string | null;
    };
    readonly headcount: {
        readonly activePublishers: number;
        readonly inactivePublishers: number;
        readonly elders: number;
        readonly ministerialServants: number;
        readonly regularPioneers: number;
        readonly continuousAuxPioneers: number;
        readonly unbaptizedPublishers: number;
        readonly fieldGroups: number;
    };
    readonly monthly: readonly S10MonthlyRow[];
    readonly annual: {
        readonly monthsWithData: number;
        readonly peakPublishers: number;
        readonly avgPublishers: number;
        readonly avgAuxPioneers: number;
        readonly avgRegPioneers: number;
        readonly totalHours: number;
        readonly avgBibleStudies: number;
        readonly avgMidweekAttendance: number;
        readonly avgWeekendAttendance: number;
    };
}

export interface CoVisitPackageData {
    readonly generatedAt: string;
    readonly serviceYear: number;
    readonly nextCoVisit: {
        readonly title: string;
        readonly startDate: string;
        readonly endDate: string;
        readonly notes: string | null;
    } | null;
    readonly s10: S10AnalysisData;
    readonly fieldGroups: readonly {
        readonly id: string;
        readonly group_number: number;
        readonly name: string;
        readonly overseer_name: string | null;
        readonly assistant_name: string | null;
        readonly active_members: number;
    }[];
    readonly regularPioneers: readonly {
        readonly publisher_id: string;
        readonly publisher_name: string;
        readonly field_group_name: string | null;
        readonly months_reported: number;
        readonly total_hours: number;
        readonly avg_hours: number;
        readonly avg_studies: number;
    }[];
    readonly pastoralAttention: readonly {
        readonly publisher_id: string;
        readonly publisher_name: string;
        readonly field_group_name: string | null;
        readonly missed_months: number;
    }[];
}

export interface QueueMissingRemindersInput {
    readonly referenceYear: number;
    readonly referenceMonth: number;
    readonly publisherIds?: readonly string[];
    readonly customMessage?: string;
}

export interface QueueMissingRemindersResult {
    readonly referenceYear: number;
    readonly referenceMonth: number;
    readonly queuedCount: number;
    readonly skippedDuplicates: number;
    readonly recipients: readonly { readonly publisherId: string; readonly publisherName: string }[];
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
    listFamilyContextRpc?(targetPublisherId?: string | null): Promise<FamilyContextData>;
    setNotificationRecipientRpc(input: NotificationRecipientInput): Promise<NotificationRecipientResult>;
    recordFormInstanceRpc(
        input: FormInstanceInput & { readonly renderHash: string }
    ): Promise<FormInstanceResult>;
    listMonthReportsRpc(params: {
        referenceYear: number;
        referenceMonth: number;
        fieldGroupId?: string | null;
    }): Promise<MonthReportsListing>;
    getS21CardRpc(params: {
        publisherId: string;
        serviceYear?: number | null;
    }): Promise<S21CardData>;
    getS10AnalysisRpc(params?: { serviceYear?: number | null }): Promise<S10AnalysisData>;
    getCoVisitPackageRpc(params?: { serviceYear?: number | null }): Promise<CoVisitPackageData>;
    queueMissingRemindersRpc(input: QueueMissingRemindersInput): Promise<QueueMissingRemindersResult>;
}
