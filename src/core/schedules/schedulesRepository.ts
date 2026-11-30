/**
 * Repositório Supabase do Bounded Context de Escalas M6 (`src/core/schedules/schedulesRepository.ts`).
 */

import { supabase } from '../../lib/supabase';
import type {
  CalendarEventCategory,
  CalendarFeedItem,
  CalendarFeedResult,
  OutlineUpsertInput,
  PwAvailabilityInput,
  PwPeriod,
  PwShiftAssignInput,
  SchedulesDataSource,
  SpeakerUpsertInput,
  SupportScheduleTypeCode,
  SupportSlotAssignInput,
  SupportSlotRecord,
  SupportSlotStatus,
  WeekendProgramRecord,
  WeekendProgramUpsertInput,
} from './types';

function asRec(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' ? (val as Record<string, unknown>) : {};
}

export const supabaseSchedulesDataSource: SchedulesDataSource = {
  async assignSupportSlotRpc(input: SupportSlotAssignInput): Promise<SupportSlotRecord> {
    const { data, error } = await supabase.rpc('schedules_assign_support_slot', {
      p_slot_date: input.slotDate,
      p_schedule_type_code: input.scheduleTypeCode,
      p_template_code: input.templateCode,
      p_publisher_id: input.publisherId ?? null,
      p_field_group_id: input.fieldGroupId ?? null,
      p_notes: input.notes ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      id: String(r.id ?? ''),
      slotDate: String(r.slot_date ?? input.slotDate),
      scheduleTypeCode: (r.schedule_type_code as SupportScheduleTypeCode) ?? input.scheduleTypeCode,
      templateCode: String(r.template_code ?? input.templateCode),
      templateLabel: String(r.template_label ?? input.templateCode),
      assigneePublisherId: r.assignee_publisher_id ? String(r.assignee_publisher_id) : null,
      assigneeName: r.assignee_name ? String(r.assignee_name) : null,
      assignedFieldGroupId: r.assigned_field_group_id ? String(r.assigned_field_group_id) : null,
      assignedFieldGroupName: r.assigned_field_group_name ? String(r.assigned_field_group_name) : null,
      status: (r.status as SupportSlotStatus) ?? 'assigned',
    };
  },

  async listSupportSlotsRpc(params): Promise<SupportSlotRecord[]> {
    const { data, error } = await supabase.rpc('schedules_list_support_slots', {
      p_start_date: params.startDate,
      p_end_date: params.endDate,
      p_schedule_type_code: params.scheduleTypeCode ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    const rows = Array.isArray(r.rows) ? r.rows : [];
    return rows.map((entry) => {
      const e = asRec(entry);
      return {
        id: String(e.id ?? ''),
        slotDate: String(e.slot_date ?? ''),
        scheduleTypeCode: (e.schedule_type_code as SupportScheduleTypeCode) ?? 'custom',
        scheduleTypeLabel: e.schedule_type_label ? String(e.schedule_type_label) : undefined,
        templateCode: String(e.template_code ?? ''),
        templateLabel: String(e.template_label ?? ''),
        assigneePublisherId: e.assignee_publisher_id ? String(e.assignee_publisher_id) : null,
        assigneeName: e.assignee_name ? String(e.assignee_name) : null,
        assignedFieldGroupId: e.assigned_field_group_id ? String(e.assigned_field_group_id) : null,
        assignedFieldGroupName: e.assigned_field_group_name ? String(e.assigned_field_group_name) : null,
        status: (e.status as SupportSlotStatus) ?? 'assigned',
        notes: e.notes ? String(e.notes) : null,
      };
    });
  },

  async confirmSupportSlotRpc(params) {
    const { data, error } = await supabase.rpc('schedules_confirm_support_slot', {
      p_slot_id: params.slotId,
      p_accept: params.accept,
      p_notes: params.notes ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      id: String(r.id ?? params.slotId),
      status: (r.status as SupportSlotStatus) ?? (params.accept ? 'confirmed' : 'refused'),
    };
  },

  async upsertWeekendProgramRpc(input: WeekendProgramUpsertInput) {
    const { data, error } = await supabase.rpc('weekend_upsert_program', {
      p_meeting_date: input.meetingDate,
      p_chairman_publisher_id: input.chairmanPublisherId ?? null,
      p_watchtower_reader_publisher_id: input.watchtowerReaderPublisherId ?? null,
      p_speaker_id: input.speakerId ?? null,
      p_outline_number: input.outlineNumber ?? null,
      p_talk_title_override: input.talkTitleOverride ?? null,
      p_hospitality_group_id: input.hospitalityGroupId ?? null,
      p_is_circuit_overseer_visit: input.isCircuitOverseerVisit ?? false,
      p_notes: input.notes ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      id: String(r.id ?? ''),
      meetingDate: String(r.meeting_date ?? input.meetingDate),
      outlineId: r.outline_id ? String(r.outline_id) : null,
      status: String(r.status ?? 'scheduled'),
    };
  },

  async listWeekendProgramsRpc(params): Promise<WeekendProgramRecord[]> {
    const { data, error } = await supabase.rpc('weekend_list_programs', {
      p_start_date: params.startDate,
      p_end_date: params.endDate,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    const rows = Array.isArray(r.rows) ? r.rows : [];
    return rows.map((entry) => {
      const e = asRec(entry);
      return {
        id: String(e.id ?? ''),
        meetingDate: String(e.meeting_date ?? ''),
        chairmanPublisherId: e.chairman_publisher_id ? String(e.chairman_publisher_id) : null,
        chairmanName: e.chairman_name ? String(e.chairman_name) : null,
        watchtowerReaderPublisherId: e.watchtower_reader_publisher_id
          ? String(e.watchtower_reader_publisher_id)
          : null,
        watchtowerReaderName: e.watchtower_reader_name ? String(e.watchtower_reader_name) : null,
        speakerId: e.speaker_id ? String(e.speaker_id) : null,
        speakerName: e.speaker_name ? String(e.speaker_name) : null,
        speakerCongregationName: e.speaker_congregation_name ? String(e.speaker_congregation_name) : null,
        outlineNumber: e.outline_number !== null && e.outline_number !== undefined ? Number(e.outline_number) : null,
        talkTitle: e.talk_title ? String(e.talk_title) : null,
        hospitalityGroupName: e.hospitality_group_name ? String(e.hospitality_group_name) : null,
        isCircuitOverseerVisit: Boolean(e.is_circuit_overseer_visit),
        status: String(e.status ?? 'scheduled'),
        notes: e.notes ? String(e.notes) : null,
      };
    });
  },

  async upsertSpeakerRpc(input: SpeakerUpsertInput) {
    const { data, error } = await supabase.rpc('weekend_upsert_speaker', {
      p_speaker_name: input.speakerName,
      p_is_local: input.isLocal ?? true,
      p_publisher_id: input.publisherId ?? null,
      p_other_congregation_name: input.otherCongregationName ?? null,
      p_phone: input.phone ?? null,
      p_can_travel: input.canTravel ?? true,
      p_outline_numbers: input.outlineNumbers ? [...input.outlineNumbers] : null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      id: String(r.id ?? ''),
      speakerName: String(r.speaker_name ?? input.speakerName),
      isLocal: Boolean(r.is_local),
    };
  },

  async upsertOutlineRpc(input: OutlineUpsertInput) {
    const { data, error } = await supabase.rpc('weekend_upsert_outline', {
      p_outline_number: input.outlineNumber,
      p_title: input.title,
      p_last_date_given: input.lastDateGiven ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      id: String(r.id ?? ''),
      outlineNumber: Number(r.outline_number ?? input.outlineNumber),
      title: String(r.title ?? input.title),
      lastDateGiven: r.last_date_given ? String(r.last_date_given) : null,
    };
  },

  async assignPwShiftRpc(input: PwShiftAssignInput) {
    const { data, error } = await supabase.rpc('pw_assign_shift', {
      p_shift_date: input.shiftDate,
      p_start_time: input.startTime,
      p_end_time: input.endTime,
      p_location_code: input.locationCode ?? 'ponto_central',
      p_publisher_ids: [...input.publisherIds],
      p_notes: input.notes ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      shiftId: String(r.shift_id ?? ''),
      shiftDate: String(r.shift_date ?? input.shiftDate),
      startTime: String(r.start_time ?? input.startTime),
      endTime: String(r.end_time ?? input.endTime),
      assignedCount: Number(r.assigned_count ?? input.publisherIds.length),
    };
  },

  async setPwAvailabilityRpc(input: PwAvailabilityInput) {
    const { data, error } = await supabase.rpc('pw_set_availability', {
      p_publisher_id: input.publisherId,
      p_weekday: input.weekday,
      p_period: input.period,
      p_is_available: input.isAvailable ?? true,
      p_notes: input.notes ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      id: String(r.id ?? ''),
      publisherId: String(r.publisher_id ?? input.publisherId),
      weekday: Number(r.weekday ?? input.weekday),
      period: (r.period as PwPeriod) ?? input.period,
      isAvailable: Boolean(r.is_available),
    };
  },

  async getMyCalendarFeedRpc(params): Promise<CalendarFeedResult> {
    const { data, error } = await supabase.rpc('calendar_get_my_feed', {
      p_publisher_id: params.publisherId,
      p_start_date: params.startDate ?? null,
      p_end_date: params.endDate ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    const rawItems = Array.isArray(r.items) ? r.items : [];
    const items: CalendarFeedItem[] = rawItems.map((entry) => {
      const e = asRec(entry);
      return {
        uid: String(e.uid ?? ''),
        category: (e.category as CalendarEventCategory) ?? 'midweek',
        eventDate: String(e.event_date ?? ''),
        endDate: String(e.end_date ?? e.event_date ?? ''),
        title: String(e.title ?? ''),
        subtitle: e.subtitle ? String(e.subtitle) : null,
        startTime: e.start_time ? String(e.start_time) : null,
        endTime: e.end_time ? String(e.end_time) : null,
        location: e.location ? String(e.location) : null,
      };
    });
    return {
      publisherId: String(r.publisher_id ?? params.publisherId),
      startDate: String(r.start_date ?? params.startDate ?? ''),
      endDate: String(r.end_date ?? params.endDate ?? ''),
      items,
    };
  },
};
