/**
 * Handlers Soberanos de Escalas M6, Eventos Congregacionais & Calendário `.ics`
 * (`src/core/actions/schedulesHandlers.ts`).
 */

import {
  assignPwShift,
  assignSupportSlot,
  confirmSupportSlot,
  deleteCongregationEvent,
  exportPublisherCalendarIcs,
  listAwayTalks,
  listCongregationEvents,
  listOtherCongregations,
  listPublicTalkOutlines,
  listPwAvailability,
  listPwLocations,
  listPwShifts,
  listSlotTemplates,
  listSpeakers,
  listSupportSlots,
  listWeekendPrograms,
  setPwAvailability,
  supabaseSchedulesDataSource,
  upsertAwayTalk,
  upsertCongregationEvent,
  upsertOtherCongregation,
  upsertPublicTalkOutline,
  upsertPwLocation,
  upsertSlotTemplate,
  upsertSpeaker,
  upsertWeekendProgram,
  type AwayTalkUpsertInput,
  type CongregationEventUpsertInput,
  type OtherCongregationUpsertInput,
  type OutlineUpsertInput,
  type PwAvailabilityInput,
  type PwLocationUpsertInput,
  type PwShiftAssignInput,
  type SchedulesDataSource,
  type SlotTemplateUpsertInput,
  type SpeakerUpsertInput,
  type SupportScheduleTypeCode,
  type SupportSlotAssignInput,
  type WeekendProgramUpsertInput,
} from '../schedules';
import { executeAtomicAction } from './actionDispatcher';
import type { ActionActorContext, ActionExecutionOptions } from './types';

export function resolveSupportAssignActionId(typeCode: SupportScheduleTypeCode): string {
  if (typeCode === 'attendants') return 'support.assignAttendantSlot';
  if (typeCode === 'cleaning') return 'support.assignCleaningSlot';
  if (typeCode === 'field_service_meeting') return 'support.assignFieldMinistrySlot';
  if (typeCode === 'maintenance') return 'support.assignMaintenanceSlot';
  if (typeCode === 'custom') return 'support.assignCustomSlot';
  return 'support.assignAvSlot';
}

export async function runSupportListSlots(
  params: { startDate: string; endDate: string; scheduleTypeCode?: SupportScheduleTypeCode },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'support.listSlots',
    params,
    actor,
    async (payload) => listSupportSlots(payload, deps),
    options
  );
}

export async function runSupportAssignSlot(
  input: SupportSlotAssignInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  const actionId = resolveSupportAssignActionId(input.scheduleTypeCode);
  return executeAtomicAction(
    actionId,
    input,
    actor,
    async (payload) => assignSupportSlot(payload, deps),
    {
      ...options,
      target: options.target || { targetPublisherId: input.publisherId ?? null },
    }
  );
}

export async function runSupportConfirmSlot(
  params: { slotId: string; accept: boolean; notes?: string; assigneePublisherId?: string | null },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'support.confirmSlot',
    params,
    actor,
    async (payload) => confirmSupportSlot(payload, deps),
    {
      ...options,
      target: options.target || {
        targetPublisherId: params.assigneePublisherId ?? actor.actorPublisherId,
      },
    }
  );
}

export async function runSupportListTemplates(
  params: { scheduleTypeCode?: SupportScheduleTypeCode },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'support.listTemplates',
    params,
    actor,
    async (payload) => listSlotTemplates(payload, deps),
    options
  );
}

export async function runSupportUpsertTemplate(
  input: SlotTemplateUpsertInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'support.upsertTemplate',
    input,
    actor,
    async (payload) => upsertSlotTemplate(payload, deps),
    options
  );
}

export async function runWeekendListPrograms(
  params: { startDate: string; endDate: string },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'weekend.listPrograms',
    params,
    actor,
    async (payload) => listWeekendPrograms(payload, deps),
    options
  );
}

export async function runWeekendUpsertProgram(
  input: WeekendProgramUpsertInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'weekend.upsertProgram',
    input,
    actor,
    async (payload) => upsertWeekendProgram(payload, deps),
    options
  );
}

export async function runWeekendListSpeakers(
  params: { includeVisiting?: boolean },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'weekend.listSpeakers',
    params,
    actor,
    async (payload) => listSpeakers(payload, deps),
    options
  );
}

export async function runWeekendUpsertSpeaker(
  input: SpeakerUpsertInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'weekend.upsertSpeaker',
    input,
    actor,
    async (payload) => upsertSpeaker(payload, deps),
    options
  );
}

export async function runWeekendListOutlines(
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'weekend.listOutlines',
    {},
    actor,
    async () => listPublicTalkOutlines(deps),
    options
  );
}

export async function runWeekendUpsertOutline(
  input: OutlineUpsertInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'weekend.upsertOutline',
    input,
    actor,
    async (payload) => upsertPublicTalkOutline(payload, deps),
    options
  );
}

export async function runWeekendListOtherCongregations(
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'weekend.listOtherCongregations',
    {},
    actor,
    async () => listOtherCongregations(deps),
    options
  );
}

export async function runWeekendUpsertOtherCongregation(
  input: OtherCongregationUpsertInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'weekend.upsertOtherCongregation',
    input,
    actor,
    async (payload) => upsertOtherCongregation(payload, deps),
    options
  );
}

export async function runWeekendListAwayTalks(
  params: { startDate: string; endDate: string },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'weekend.listAwayTalks',
    params,
    actor,
    async (payload) => listAwayTalks(payload, deps),
    options
  );
}

export async function runWeekendUpsertAwayTalk(
  input: AwayTalkUpsertInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'weekend.upsertAwayTalk',
    input,
    actor,
    async (payload) => upsertAwayTalk(payload, deps),
    options
  );
}

export async function runEventsListCongregationEvents(
  params: { startDate?: string; endDate?: string },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'events.listCongregationEvents',
    params,
    actor,
    async (payload) => listCongregationEvents(payload, deps),
    options
  );
}

export async function runEventsUpsertCongregationEvent(
  input: CongregationEventUpsertInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'events.upsertCongregationEvent',
    input,
    actor,
    async (payload) => upsertCongregationEvent(payload, deps),
    options
  );
}

export async function runEventsDeleteCongregationEvent(
  params: { id: string },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'events.deleteCongregationEvent',
    params,
    actor,
    async (payload) => deleteCongregationEvent(payload.id, deps),
    options
  );
}

export async function runPwListLocations(
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'pw.listLocations',
    {},
    actor,
    async () => listPwLocations(deps),
    options
  );
}

export async function runPwUpsertLocation(
  input: PwLocationUpsertInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'pw.upsertLocation',
    input,
    actor,
    async (payload) => upsertPwLocation(payload, deps),
    options
  );
}

export async function runPwListShifts(
  params: { startDate: string; endDate: string },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'pw.listShifts',
    params,
    actor,
    async (payload) => listPwShifts(payload, deps),
    options
  );
}

export async function runPwAssignShift(
  input: PwShiftAssignInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'pw.assignShift',
    input,
    actor,
    async (payload) => assignPwShift(payload, deps),
    options
  );
}

export async function runPwListAvailability(
  params: { publisherId?: string | null },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'pw.listAvailability',
    params,
    actor,
    async (payload) => listPwAvailability(payload, deps),
    options
  );
}

export async function runPwSetAvailability(
  input: PwAvailabilityInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'pw.setAvailability',
    input,
    actor,
    async (payload) => setPwAvailability(payload, deps),
    {
      ...options,
      target: options.target || { targetPublisherId: input.publisherId },
    }
  );
}

export async function runPwManageAvailability(
  input: PwAvailabilityInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'pw.manageAvailability',
    input,
    actor,
    async (payload) => setPwAvailability(payload, deps),
    options
  );
}

export async function runCalendarExportIcs(
  params: { publisherId: string; startDate?: string; endDate?: string; calendarName?: string },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  return executeAtomicAction(
    'calendar.exportIcs',
    params,
    actor,
    async (payload) => exportPublisherCalendarIcs(payload, deps),
    {
      ...options,
      target: options.target || { targetPublisherId: params.publisherId },
    }
  );
}
