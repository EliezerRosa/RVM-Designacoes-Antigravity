/**
 * Repositório Supabase do Bounded Context de Escalas M6 + Fase 2
 * (`src/core/schedules/schedulesRepository.ts`).
 */

import { supabase } from '../../lib/supabase';
import type {
  AwayTalkRecord,
  AwayTalkUpsertInput,
  CalendarEventCategory,
  CalendarFeedItem,
  CalendarFeedResult,
  CongregationEventRecord,
  CongregationEventType,
  CongregationEventUpsertInput,
  OtherCongregationRecord,
  OtherCongregationUpsertInput,
  OutlineRecord,
  OutlineUpsertInput,
  PwAvailabilityInput,
  PwAvailabilityRecord,
  PwLocationRecord,
  PwLocationUpsertInput,
  PwPeriod,
  PwShiftAssignInput,
  PwShiftRecord,
  SchedulesDataSource,
  SlotTemplateRecord,
  SlotTemplateUpsertInput,
  SpeakerRecord,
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
        templateLocation: e.template_location ? String(e.template_location) : null,
        requiredPrivilegeKey: e.required_privilege_key ? String(e.required_privilege_key) : null,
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

  async listSlotTemplatesRpc(params = {}): Promise<SlotTemplateRecord[]> {
    const { data, error } = await supabase.rpc('schedules_list_slot_templates', {
      p_schedule_type_code: params.scheduleTypeCode ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    const rows = Array.isArray(r.rows) ? r.rows : [];
    return rows.map((entry) => {
      const e = asRec(entry);
      return {
        id: String(e.id ?? ''),
        scheduleTypeCode: (e.schedule_type_code as SupportScheduleTypeCode) ?? 'custom',
        scheduleTypeLabel: String(e.schedule_type_label ?? ''),
        supportsFieldGroup: Boolean(e.supports_field_group),
        code: String(e.code ?? ''),
        label: String(e.label ?? ''),
        requiredPrivilegeKey: e.required_privilege_key ? String(e.required_privilege_key) : null,
        location: e.location ? String(e.location) : null,
        defaultSlotsPerEvent: Number(e.default_slots_per_event ?? 1),
        sortOrder: Number(e.sort_order ?? 100),
        isActive: e.is_active !== false,
      };
    });
  },

  async upsertSlotTemplateRpc(input: SlotTemplateUpsertInput) {
    const { data, error } = await supabase.rpc('schedules_upsert_slot_template', {
      p_schedule_type_code: input.scheduleTypeCode,
      p_code: input.code,
      p_label: input.label,
      p_required_privilege_key: input.requiredPrivilegeKey ?? null,
      p_location: input.location ?? null,
      p_sort_order: input.sortOrder ?? 100,
      p_is_active: input.isActive ?? true,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      id: String(r.id ?? ''),
      scheduleTypeCode: (r.schedule_type_code as SupportScheduleTypeCode) ?? input.scheduleTypeCode,
      code: String(r.code ?? input.code),
      label: String(r.label ?? input.label),
      location: r.location ? String(r.location) : null,
    };
  },

  async upsertWeekendProgramRpc(input: WeekendProgramUpsertInput) {
    const { data, error } = await supabase.rpc('weekend_upsert_program', {
      p_meeting_date: input.meetingDate,
      p_chairman_publisher_id: input.chairmanPublisherId ?? null,
      p_watchtower_conductor_publisher_id: input.watchtowerConductorPublisherId ?? null,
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
        watchtowerConductorPublisherId: e.watchtower_conductor_publisher_id
          ? String(e.watchtower_conductor_publisher_id)
          : null,
        watchtowerConductorName: e.watchtower_conductor_name ? String(e.watchtower_conductor_name) : null,
        watchtowerReaderPublisherId: e.watchtower_reader_publisher_id
          ? String(e.watchtower_reader_publisher_id)
          : null,
        watchtowerReaderName: e.watchtower_reader_name ? String(e.watchtower_reader_name) : null,
        speakerId: e.speaker_id ? String(e.speaker_id) : null,
        speakerName: e.speaker_name ? String(e.speaker_name) : null,
        speakerCongregationName: e.speaker_congregation_name ? String(e.speaker_congregation_name) : null,
        outlineNumber: e.outline_number !== null && e.outline_number !== undefined ? Number(e.outline_number) : null,
        talkTitle: e.talk_title ? String(e.talk_title) : null,
        hospitalityGroupId: e.hospitality_group_id ? String(e.hospitality_group_id) : null,
        hospitalityGroupName: e.hospitality_group_name ? String(e.hospitality_group_name) : null,
        isCircuitOverseerVisit: Boolean(e.is_circuit_overseer_visit),
        isAssemblyOrConvention: Boolean(e.is_assembly_or_convention),
        status: String(e.status ?? 'scheduled'),
        notes: e.notes ? String(e.notes) : null,
      };
    });
  },

  async listSpeakersRpc(params = {}): Promise<SpeakerRecord[]> {
    const { data, error } = await supabase.rpc('weekend_list_speakers', {
      p_include_visiting: params.includeVisiting ?? true,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    const rows = Array.isArray(r.rows) ? r.rows : [];
    return rows.map((entry) => {
      const e = asRec(entry);
      const rawNums = Array.isArray(e.outline_numbers) ? e.outline_numbers : [];
      return {
        id: String(e.id ?? ''),
        publisherId: e.publisher_id ? String(e.publisher_id) : null,
        otherCongregationId: e.other_congregation_id ? String(e.other_congregation_id) : null,
        otherCongregationName: e.other_congregation_name ? String(e.other_congregation_name) : null,
        speakerName: String(e.speaker_name ?? ''),
        phone: e.phone ? String(e.phone) : null,
        isLocal: Boolean(e.is_local),
        canTravel: Boolean(e.can_travel),
        notes: e.notes ? String(e.notes) : null,
        isActive: e.is_active !== false,
        outlineNumbers: rawNums.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0),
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

  async listOutlinesRpc(): Promise<OutlineRecord[]> {
    const { data, error } = await supabase.rpc('weekend_list_outlines');
    if (error) throw new Error(error.message);
    const r = asRec(data);
    const rows = Array.isArray(r.rows) ? r.rows : [];
    return rows.map((entry) => {
      const e = asRec(entry);
      return {
        id: String(e.id ?? ''),
        outlineNumber: Number(e.outline_number ?? 0),
        title: String(e.title ?? ''),
        lastDateGiven: e.last_date_given ? String(e.last_date_given) : null,
        timesGiven: Number(e.times_given ?? 0),
        isActive: e.is_active !== false,
      };
    });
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

  async listOtherCongregationsRpc(): Promise<OtherCongregationRecord[]> {
    const { data, error } = await supabase.rpc('weekend_list_other_congregations');
    if (error) throw new Error(error.message);
    const r = asRec(data);
    const rows = Array.isArray(r.rows) ? r.rows : [];
    return rows.map((entry) => {
      const e = asRec(entry);
      return {
        id: String(e.id ?? ''),
        name: String(e.name ?? ''),
        city: e.city ? String(e.city) : null,
        meetingDay: e.meeting_day ? String(e.meeting_day) : null,
        meetingTime: e.meeting_time ? String(e.meeting_time) : null,
        coordinatorName: e.coordinator_name ? String(e.coordinator_name) : null,
        coordinatorPhone: e.coordinator_phone ? String(e.coordinator_phone) : null,
        directExchange: Boolean(e.direct_exchange),
      };
    });
  },

  async upsertOtherCongregationRpc(input: OtherCongregationUpsertInput): Promise<OtherCongregationRecord> {
    const { data, error } = await supabase.rpc('weekend_upsert_other_congregation', {
      p_name: input.name,
      p_city: input.city ?? null,
      p_meeting_day: input.meetingDay ?? null,
      p_meeting_time: input.meetingTime ?? null,
      p_coordinator_name: input.coordinatorName ?? null,
      p_coordinator_phone: input.coordinatorPhone ?? null,
      p_direct_exchange: input.directExchange ?? false,
      p_id: input.id ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      id: String(r.id ?? ''),
      name: String(r.name ?? input.name),
      city: r.city ? String(r.city) : null,
      meetingDay: r.meeting_day ? String(r.meeting_day) : null,
      meetingTime: r.meeting_time ? String(r.meeting_time) : null,
      coordinatorName: r.coordinator_name ? String(r.coordinator_name) : null,
      coordinatorPhone: r.coordinator_phone ? String(r.coordinator_phone) : null,
      directExchange: Boolean(r.direct_exchange),
    };
  },

  async listAwayTalksRpc(params): Promise<AwayTalkRecord[]> {
    const { data, error } = await supabase.rpc('weekend_list_away_talks', {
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
        talkDate: String(e.talk_date ?? ''),
        speakerId: String(e.speaker_id ?? ''),
        speakerName: String(e.speaker_name ?? ''),
        publisherId: e.publisher_id ? String(e.publisher_id) : null,
        destinationCongregationId: e.destination_congregation_id ? String(e.destination_congregation_id) : null,
        destinationCongregationName: e.destination_congregation_name ? String(e.destination_congregation_name) : null,
        destinationCity: e.destination_city ? String(e.destination_city) : null,
        outlineNumber: e.outline_number !== null && e.outline_number !== undefined ? Number(e.outline_number) : null,
        talkTitle: e.talk_title ? String(e.talk_title) : null,
        status: (e.status as AwayTalkRecord['status']) ?? 'scheduled',
        notes: e.notes ? String(e.notes) : null,
      };
    });
  },

  async upsertAwayTalkRpc(input: AwayTalkUpsertInput) {
    const { data, error } = await supabase.rpc('weekend_upsert_away_talk', {
      p_talk_date: input.talkDate,
      p_speaker_id: input.speakerId,
      p_destination_congregation_id: input.destinationCongregationId ?? null,
      p_destination_congregation_name: input.destinationCongregationName ?? null,
      p_outline_number: input.outlineNumber ?? null,
      p_talk_title_override: input.talkTitleOverride ?? null,
      p_status: input.status ?? 'scheduled',
      p_notes: input.notes ?? null,
      p_id: input.id ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      id: String(r.id ?? ''),
      talkDate: String(r.talk_date ?? input.talkDate),
      speakerId: String(r.speaker_id ?? input.speakerId),
      status: String(r.status ?? input.status ?? 'scheduled'),
    };
  },

  async listCongregationEventsRpc(params = {}): Promise<CongregationEventRecord[]> {
    const { data, error } = await supabase.rpc('events_list_congregation_events', {
      p_start_date: params.startDate ?? null,
      p_end_date: params.endDate ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    const rows = Array.isArray(r.rows) ? r.rows : [];
    return rows.map((entry) => {
      const e = asRec(entry);
      return {
        id: String(e.id ?? ''),
        eventType: (e.event_type as CongregationEventType) ?? 'custom',
        title: String(e.title ?? ''),
        startDate: String(e.start_date ?? ''),
        endDate: String(e.end_date ?? ''),
        customNewWeekday:
          e.custom_new_weekday !== null && e.custom_new_weekday !== undefined
            ? Number(e.custom_new_weekday)
            : null,
        showOnMeetingSchedule: e.show_on_meeting_schedule !== false,
        cancelsMidweek: Boolean(e.cancels_midweek),
        cancelsWeekend: Boolean(e.cancels_weekend),
        notes: e.notes ? String(e.notes) : null,
      };
    });
  },

  async upsertCongregationEventRpc(input: CongregationEventUpsertInput): Promise<CongregationEventRecord> {
    const { data, error } = await supabase.rpc('events_upsert_congregation_event', {
      p_event_type: input.eventType,
      p_title: input.title,
      p_start_date: input.startDate,
      p_end_date: input.endDate,
      p_custom_new_weekday: input.customNewWeekday ?? null,
      p_show_on_meeting_schedule: input.showOnMeetingSchedule ?? true,
      p_cancels_midweek: input.cancelsMidweek ?? false,
      p_cancels_weekend: input.cancelsWeekend ?? false,
      p_notes: input.notes ?? null,
      p_id: input.id ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      id: String(r.id ?? ''),
      eventType: (r.event_type as CongregationEventType) ?? input.eventType,
      title: String(r.title ?? input.title),
      startDate: String(r.start_date ?? input.startDate),
      endDate: String(r.end_date ?? input.endDate),
      customNewWeekday:
        r.custom_new_weekday !== null && r.custom_new_weekday !== undefined
          ? Number(r.custom_new_weekday)
          : null,
      showOnMeetingSchedule: r.show_on_meeting_schedule !== false,
      cancelsMidweek: Boolean(r.cancels_midweek),
      cancelsWeekend: Boolean(r.cancels_weekend),
      notes: r.notes ? String(r.notes) : null,
    };
  },

  async deleteCongregationEventRpc(id: string) {
    const { data, error } = await supabase.rpc('events_delete_congregation_event', {
      p_id: id,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      id: String(r.id ?? id),
      deleted: Boolean(r.deleted),
    };
  },

  async listPwLocationsRpc(): Promise<PwLocationRecord[]> {
    const { data, error } = await supabase.rpc('pw_list_locations');
    if (error) throw new Error(error.message);
    const r = asRec(data);
    const rows = Array.isArray(r.rows) ? r.rows : [];
    return rows.map((entry) => {
      const e = asRec(entry);
      return {
        id: String(e.id ?? ''),
        code: String(e.code ?? ''),
        name: String(e.name ?? ''),
        address: e.address ? String(e.address) : null,
        isActive: e.is_active !== false,
      };
    });
  },

  async upsertPwLocationRpc(input: PwLocationUpsertInput): Promise<PwLocationRecord> {
    const { data, error } = await supabase.rpc('pw_upsert_location', {
      p_code: input.code,
      p_name: input.name,
      p_address: input.address ?? null,
      p_is_active: input.isActive ?? true,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      id: String(r.id ?? ''),
      code: String(r.code ?? input.code),
      name: String(r.name ?? input.name),
      address: r.address ? String(r.address) : null,
      isActive: r.is_active !== false,
    };
  },

  async listPwShiftsRpc(params): Promise<PwShiftRecord[]> {
    const { data, error } = await supabase.rpc('pw_list_shifts', {
      p_start_date: params.startDate,
      p_end_date: params.endDate,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    const rows = Array.isArray(r.rows) ? r.rows : [];
    return rows.map((entry) => {
      const e = asRec(entry);
      const rawAsg = Array.isArray(e.assignments) ? e.assignments : [];
      return {
        id: String(e.id ?? ''),
        shiftDate: String(e.shift_date ?? ''),
        startTime: String(e.start_time ?? ''),
        endTime: String(e.end_time ?? ''),
        locationId: String(e.location_id ?? ''),
        locationCode: String(e.location_code ?? ''),
        locationName: String(e.location_name ?? ''),
        locationAddress: e.location_address ? String(e.location_address) : null,
        notes: e.notes ? String(e.notes) : null,
        assignments: rawAsg.map((a) => {
          const ar = asRec(a);
          return {
            publisherId: String(ar.publisher_id ?? ''),
            publisherName: String(ar.publisher_name ?? ''),
            status: String(ar.status ?? 'assigned'),
          };
        }),
      };
    });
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

  async listPwAvailabilityRpc(params = {}): Promise<PwAvailabilityRecord[]> {
    const { data, error } = await supabase.rpc('pw_list_availability', {
      p_publisher_id: params.publisherId ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    const rows = Array.isArray(r.rows) ? r.rows : [];
    return rows.map((entry) => {
      const e = asRec(entry);
      return {
        id: String(e.id ?? ''),
        publisherId: String(e.publisher_id ?? ''),
        publisherName: String(e.publisher_name ?? ''),
        weekday: Number(e.weekday ?? 0),
        period: (e.period as PwPeriod) ?? 'morning',
        isAvailable: Boolean(e.is_available),
        notes: e.notes ? String(e.notes) : null,
      };
    });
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
    const rpcArgs: Record<string, string> = {
      p_publisher_id: params.publisherId,
    };
    if (params.startDate) rpcArgs.p_start_date = params.startDate;
    if (params.endDate) rpcArgs.p_end_date = params.endDate;
    const { data, error } = await supabase.rpc('calendar_get_my_feed', rpcArgs);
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
