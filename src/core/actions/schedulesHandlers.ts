/**
 * Handlers Soberanos de Escalas M6 & Calendário `.ics` (`src/core/actions/schedulesHandlers.ts`).
 */

import {
  assignPwShift,
  assignSupportSlot,
  confirmSupportSlot,
  exportPublisherCalendarIcs,
  listSupportSlots,
  listWeekendPrograms,
  setPwAvailability,
  supabaseSchedulesDataSource,
  upsertPublicTalkOutline,
  upsertSpeaker,
  upsertWeekendProgram,
  type OutlineUpsertInput,
  type PwAvailabilityInput,
  type PwShiftAssignInput,
  type SchedulesDataSource,
  type SpeakerUpsertInput,
  type SupportScheduleTypeCode,
  type SupportSlotAssignInput,
  type WeekendProgramUpsertInput,
} from '../schedules';
import { executeAtomicAction } from './actionDispatcher';
import type { ActionActorContext, ActionExecutionOptions } from './types';

function resolveSupportAssignActionId(typeCode: SupportScheduleTypeCode): string {
  if (typeCode === 'attendants') return 'support.assignAttendantSlot';
  if (typeCode === 'cleaning') return 'support.assignCleaningSlot';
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
