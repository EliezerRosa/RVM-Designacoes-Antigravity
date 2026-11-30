/**
 * Contratos do Bounded Context de Escalas de Apoio, Fim de Semana, Testemunho Público
 * e Calendário `.ics` (`src/core/schedules/types.ts` — Onda 2 / M6).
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
  readonly assigneePublisherId: string | null;
  readonly assigneeName: string | null;
  readonly assignedFieldGroupId: string | null;
  readonly assignedFieldGroupName: string | null;
  readonly status: SupportSlotStatus;
  readonly notes?: string | null;
}

export interface WeekendProgramUpsertInput {
  readonly meetingDate: string;
  readonly chairmanPublisherId?: string | null;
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
  readonly watchtowerReaderPublisherId: string | null;
  readonly watchtowerReaderName: string | null;
  readonly speakerId: string | null;
  readonly speakerName: string | null;
  readonly speakerCongregationName: string | null;
  readonly outlineNumber: number | null;
  readonly talkTitle: string | null;
  readonly hospitalityGroupName: string | null;
  readonly isCircuitOverseerVisit: boolean;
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

export interface OutlineUpsertInput {
  readonly outlineNumber: number;
  readonly title: string;
  readonly lastDateGiven?: string | null;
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
  upsertSpeakerRpc(input: SpeakerUpsertInput): Promise<{
    id: string;
    speakerName: string;
    isLocal: boolean;
  }>;
  upsertOutlineRpc(input: OutlineUpsertInput): Promise<{
    id: string;
    outlineNumber: number;
    title: string;
    lastDateGiven: string | null;
  }>;
  assignPwShiftRpc(input: PwShiftAssignInput): Promise<{
    shiftId: string;
    shiftDate: string;
    startTime: string;
    endTime: string;
    assignedCount: number;
  }>;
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
