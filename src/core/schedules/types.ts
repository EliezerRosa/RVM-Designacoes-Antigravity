/**
 * Contratos do Bounded Context de Escalas de Apoio, Fim de Semana, Eventos Congregacionais,
 * Testemunho Público e Calendário `.ics` (`src/core/schedules/types.ts` — Onda 2 / M6 + Fase 2).
 */

export type SupportScheduleTypeCode =
  | 'av_sound'
  | 'attendants'
  | 'cleaning'
  | 'field_service_meeting'
  | 'maintenance'
  | 'memorial'
  | 'custom';

export type SupportSlotStatus =
  | 'draft'
  | 'assigned'
  | 'confirmed'
  | 'refused'
  | 'completed'
  | 'cancelled';

export type PwPeriod = 'morning' | 'afternoon' | 'evening' | 'full_day';

export type CalendarEventCategory =
  | 'midweek'
  | 'support'
  | 'weekend'
  | 'public_witnessing'
  | 'absence';

export type CongregationEventType =
  | 'co_visit'
  | 'circuit_assembly'
  | 'regional_convention'
  | 'memorial'
  | 'special_talk'
  | 'no_meeting'
  | 'custom';

export interface SupportSlotAssignInput {
  readonly slotDate: string;
  readonly scheduleTypeCode: SupportScheduleTypeCode;
  readonly templateCode: string;
  readonly publisherId?: string | null;
  readonly fieldGroupId?: string | null;
  readonly notes?: string;
}

export interface SupportSlotRecord {
  readonly id: string;
  readonly slotDate: string;
  readonly scheduleTypeCode: SupportScheduleTypeCode;
  readonly scheduleTypeLabel?: string;
  readonly templateCode: string;
  readonly templateLabel: string;
  readonly templateLocation?: string | null;
  readonly requiredPrivilegeKey?: string | null;
  readonly assigneePublisherId: string | null;
  readonly assigneeName: string | null;
  readonly assignedFieldGroupId: string | null;
  readonly assignedFieldGroupName: string | null;
  readonly status: SupportSlotStatus;
  readonly notes?: string | null;
}

export interface SlotTemplateRecord {
  readonly id: string;
  readonly scheduleTypeCode: SupportScheduleTypeCode;
  readonly scheduleTypeLabel: string;
  readonly supportsFieldGroup: boolean;
  readonly code: string;
  readonly label: string;
  readonly requiredPrivilegeKey: string | null;
  readonly location: string | null;
  readonly defaultSlotsPerEvent: number;
  readonly sortOrder: number;
  readonly isActive: boolean;
}

export interface SlotTemplateUpsertInput {
  readonly scheduleTypeCode: SupportScheduleTypeCode;
  readonly code: string;
  readonly label: string;
  readonly requiredPrivilegeKey?: string | null;
  readonly location?: string | null;
  readonly sortOrder?: number;
  readonly isActive?: boolean;
}

export interface WeekendProgramUpsertInput {
  readonly meetingDate: string;
  readonly chairmanPublisherId?: string | null;
  readonly watchtowerConductorPublisherId?: string | null;
  readonly watchtowerReaderPublisherId?: string | null;
  readonly speakerId?: string | null;
  readonly outlineNumber?: number | null;
  readonly talkTitleOverride?: string | null;
  readonly hospitalityGroupId?: string | null;
  readonly isCircuitOverseerVisit?: boolean;
  readonly notes?: string;
}

export interface WeekendProgramRecord {
  readonly id: string;
  readonly meetingDate: string;
  readonly chairmanPublisherId: string | null;
  readonly chairmanName: string | null;
  readonly watchtowerConductorPublisherId: string | null;
  readonly watchtowerConductorName: string | null;
  readonly watchtowerReaderPublisherId: string | null;
  readonly watchtowerReaderName: string | null;
  readonly speakerId: string | null;
  readonly speakerName: string | null;
  readonly speakerCongregationName: string | null;
  readonly outlineNumber: number | null;
  readonly talkTitle: string | null;
  readonly hospitalityGroupId?: string | null;
  readonly hospitalityGroupName: string | null;
  readonly isCircuitOverseerVisit: boolean;
  readonly isAssemblyOrConvention?: boolean;
  readonly status: string;
  readonly notes: string | null;
}

export interface SpeakerUpsertInput {
  readonly speakerName: string;
  readonly isLocal?: boolean;
  readonly publisherId?: string | null;
  readonly otherCongregationName?: string | null;
  readonly phone?: string | null;
  readonly canTravel?: boolean;
  readonly outlineNumbers?: readonly number[];
}

export interface SpeakerRecord {
  readonly id: string;
  readonly publisherId: string | null;
  readonly otherCongregationId: string | null;
  readonly otherCongregationName: string | null;
  readonly speakerName: string;
  readonly phone: string | null;
  readonly isLocal: boolean;
  readonly canTravel: boolean;
  readonly notes: string | null;
  readonly isActive: boolean;
  readonly outlineNumbers: readonly number[];
}

export interface OutlineUpsertInput {
  readonly outlineNumber: number;
  readonly title: string;
  readonly lastDateGiven?: string | null;
}

export interface OutlineRecord {
  readonly id: string;
  readonly outlineNumber: number;
  readonly title: string;
  readonly lastDateGiven: string | null;
  readonly timesGiven: number;
  readonly isActive: boolean;
}

export interface OtherCongregationRecord {
  readonly id: string;
  readonly name: string;
  readonly city: string | null;
  readonly meetingDay: string | null;
  readonly meetingTime: string | null;
  readonly coordinatorName: string | null;
  readonly coordinatorPhone: string | null;
  readonly directExchange: boolean;
}

export interface OtherCongregationUpsertInput {
  readonly id?: string | null;
  readonly name: string;
  readonly city?: string | null;
  readonly meetingDay?: string | null;
  readonly meetingTime?: string | null;
  readonly coordinatorName?: string | null;
  readonly coordinatorPhone?: string | null;
  readonly directExchange?: boolean;
}

export interface AwayTalkRecord {
  readonly id: string;
  readonly talkDate: string;
  readonly speakerId: string;
  readonly speakerName: string;
  readonly publisherId: string | null;
  readonly destinationCongregationId: string | null;
  readonly destinationCongregationName: string | null;
  readonly destinationCity: string | null;
  readonly outlineNumber: number | null;
  readonly talkTitle: string | null;
  readonly status: 'scheduled' | 'confirmed' | 'completed' | 'cancelled';
  readonly notes: string | null;
}

export interface AwayTalkUpsertInput {
  readonly id?: string | null;
  readonly talkDate: string;
  readonly speakerId: string;
  readonly destinationCongregationId?: string | null;
  readonly destinationCongregationName?: string | null;
  readonly outlineNumber?: number | null;
  readonly talkTitleOverride?: string | null;
  readonly status?: 'scheduled' | 'confirmed' | 'completed' | 'cancelled';
  readonly notes?: string | null;
}

export interface CongregationEventRecord {
  readonly id: string;
  readonly eventType: CongregationEventType;
  readonly title: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly customNewWeekday: number | null;
  readonly showOnMeetingSchedule: boolean;
  readonly cancelsMidweek: boolean;
  readonly cancelsWeekend: boolean;
  readonly notes: string | null;
}

export interface CongregationEventUpsertInput {
  readonly id?: string | null;
  readonly eventType: CongregationEventType;
  readonly title: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly customNewWeekday?: number | null;
  readonly showOnMeetingSchedule?: boolean;
  readonly cancelsMidweek?: boolean;
  readonly cancelsWeekend?: boolean;
  readonly notes?: string | null;
}

export interface PwLocationRecord {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly address: string | null;
  readonly isActive: boolean;
}

export interface PwLocationUpsertInput {
  readonly code: string;
  readonly name: string;
  readonly address?: string | null;
  readonly isActive?: boolean;
}

export interface PwShiftAssignmentItem {
  readonly publisherId: string;
  readonly publisherName: string;
  readonly status: string;
}

export interface PwShiftRecord {
  readonly id: string;
  readonly shiftDate: string;
  readonly startTime: string;
  readonly endTime: string;
  readonly locationId: string;
  readonly locationCode: string;
  readonly locationName: string;
  readonly locationAddress: string | null;
  readonly notes: string | null;
  readonly assignments: readonly PwShiftAssignmentItem[];
}

export interface PwShiftAssignInput {
  readonly shiftDate: string;
  readonly startTime: string;
  readonly endTime: string;
  readonly locationCode?: string;
  readonly publisherIds: readonly string[];
  readonly notes?: string;
}

export interface PwAvailabilityInput {
  readonly publisherId: string;
  readonly weekday: number;
  readonly period: PwPeriod;
  readonly isAvailable?: boolean;
  readonly notes?: string;
}

export interface PwAvailabilityRecord {
  readonly id: string;
  readonly publisherId: string;
  readonly publisherName: string;
  readonly weekday: number;
  readonly period: PwPeriod;
  readonly isAvailable: boolean;
  readonly notes: string | null;
}

export interface CalendarFeedItem {
  readonly uid: string;
  readonly category: CalendarEventCategory;
  readonly eventDate: string;
  readonly endDate: string;
  readonly title: string;
  readonly subtitle: string | null;
  readonly startTime: string | null;
  readonly endTime: string | null;
  readonly location: string | null;
}

export interface CalendarFeedResult {
  readonly publisherId: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly items: readonly CalendarFeedItem[];
}

export interface SchedulesDataSource {
  assignSupportSlotRpc(input: SupportSlotAssignInput): Promise<SupportSlotRecord>;
  listSupportSlotsRpc(params: {
    startDate: string;
    endDate: string;
    scheduleTypeCode?: SupportScheduleTypeCode;
  }): Promise<SupportSlotRecord[]>;
  confirmSupportSlotRpc(params: {
    slotId: string;
    accept: boolean;
    notes?: string;
  }): Promise<{ id: string; status: SupportSlotStatus }>;
  listSlotTemplatesRpc(params?: {
    scheduleTypeCode?: SupportScheduleTypeCode;
  }): Promise<SlotTemplateRecord[]>;
  upsertSlotTemplateRpc(input: SlotTemplateUpsertInput): Promise<{
    id: string;
    scheduleTypeCode: SupportScheduleTypeCode;
    code: string;
    label: string;
    location: string | null;
  }>;
  upsertWeekendProgramRpc(input: WeekendProgramUpsertInput): Promise<{
    id: string;
    meetingDate: string;
    outlineId: string | null;
    status: string;
  }>;
  listWeekendProgramsRpc(params: {
    startDate: string;
    endDate: string;
  }): Promise<WeekendProgramRecord[]>;
  listSpeakersRpc(params?: { includeVisiting?: boolean }): Promise<SpeakerRecord[]>;
  upsertSpeakerRpc(input: SpeakerUpsertInput): Promise<{
    id: string;
    speakerName: string;
    isLocal: boolean;
  }>;
  listOutlinesRpc(): Promise<OutlineRecord[]>;
  upsertOutlineRpc(input: OutlineUpsertInput): Promise<{
    id: string;
    outlineNumber: number;
    title: string;
    lastDateGiven: string | null;
  }>;
  listOtherCongregationsRpc(): Promise<OtherCongregationRecord[]>;
  upsertOtherCongregationRpc(input: OtherCongregationUpsertInput): Promise<OtherCongregationRecord>;
  listAwayTalksRpc(params: { startDate: string; endDate: string }): Promise<AwayTalkRecord[]>;
  upsertAwayTalkRpc(input: AwayTalkUpsertInput): Promise<{
    id: string;
    talkDate: string;
    speakerId: string;
    status: string;
  }>;
  listCongregationEventsRpc(params?: {
    startDate?: string;
    endDate?: string;
  }): Promise<CongregationEventRecord[]>;
  upsertCongregationEventRpc(input: CongregationEventUpsertInput): Promise<CongregationEventRecord>;
  deleteCongregationEventRpc(id: string): Promise<{ id: string; deleted: boolean }>;
  listPwLocationsRpc(): Promise<PwLocationRecord[]>;
  upsertPwLocationRpc(input: PwLocationUpsertInput): Promise<PwLocationRecord>;
  listPwShiftsRpc(params: { startDate: string; endDate: string }): Promise<PwShiftRecord[]>;
  assignPwShiftRpc(input: PwShiftAssignInput): Promise<{
    shiftId: string;
    shiftDate: string;
    startTime: string;
    endTime: string;
    assignedCount: number;
  }>;
  listPwAvailabilityRpc(params?: { publisherId?: string | null }): Promise<PwAvailabilityRecord[]>;
  setPwAvailabilityRpc(input: PwAvailabilityInput): Promise<{
    id: string;
    publisherId: string;
    weekday: number;
    period: PwPeriod;
    isAvailable: boolean;
  }>;
  getMyCalendarFeedRpc(params: {
    publisherId: string;
    startDate?: string;
    endDate?: string;
  }): Promise<CalendarFeedResult>;
}
