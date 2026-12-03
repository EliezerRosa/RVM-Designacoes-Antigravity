/**
 * Serviços de Domínio de Escalas M6, Eventos Congregacionais & Calendário `.ics`
 * (`src/core/schedules/schedulesService.ts`).
 */

import { generateIcsCalendar } from './icsGenerator';
import { supabaseSchedulesDataSource } from './schedulesRepository';
import type {
  AwayTalkRecord,
  AwayTalkUpsertInput,
  CalendarFeedResult,
  CongregationEventRecord,
  CongregationEventUpsertInput,
  OtherCongregationRecord,
  OtherCongregationUpsertInput,
  OutlineRecord,
  OutlineUpsertInput,
  PwAvailabilityInput,
  PwAvailabilityRecord,
  PwLocationRecord,
  PwLocationUpsertInput,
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
  WeekendProgramRecord,
  WeekendProgramUpsertInput,
} from './types';

export interface SchedulesCommandResult<T> {
  readonly ok: boolean;
  readonly data?: T;
  readonly error?: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function assignSupportSlot(
  input: SupportSlotAssignInput,
  deps: SchedulesDataSource = supabaseSchedulesDataSource
): Promise<SchedulesCommandResult<SupportSlotRecord>> {
  if (!ISO_DATE_RE.test(input.slotDate)) {
    return { ok: false, error: 'Data do posto deve estar no formato YYYY-MM-DD.' };
  }
  if (!input.publisherId && !input.fieldGroupId) {
    return { ok: false, error: 'Informe um publicador ou um grupo de campo para o posto.' };
  }
  try {
    const data = await deps.assignSupportSlotRpc(input);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao designar posto.' };
  }
}

export async function listSupportSlots(
  params: { startDate: string; endDate: string; scheduleTypeCode?: SupportScheduleTypeCode },
  deps: SchedulesDataSource = supabaseSchedulesDataSource
): Promise<SchedulesCommandResult<SupportSlotRecord[]>> {
  if (!ISO_DATE_RE.test(params.startDate) || !ISO_DATE_RE.test(params.endDate)) {
    return { ok: false, error: 'Intervalo de datas inválido (use YYYY-MM-DD).' };
  }
  try {
    const data = await deps.listSupportSlotsRpc(params);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao listar escalas.' };
  }
}

export async function confirmSupportSlot(
  params: { slotId: string; accept: boolean; notes?: string },
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  if (!params.slotId.trim()) {
    return { ok: false, error: 'Identificador do posto é obrigatório.' };
  }
  try {
    const data = await deps.confirmSupportSlotRpc(params);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao responder posto.' };
  }
}

export async function listSlotTemplates(
  params: { scheduleTypeCode?: SupportScheduleTypeCode } = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
): Promise<SchedulesCommandResult<SlotTemplateRecord[]>> {
  try {
    const data = await deps.listSlotTemplatesRpc(params);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao listar modelos de escalas.' };
  }
}

export async function upsertSlotTemplate(
  input: SlotTemplateUpsertInput,
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  if (!input.code.trim() || !input.label.trim()) {
    return { ok: false, error: 'Código e rótulo do posto são obrigatórios.' };
  }
  try {
    const data = await deps.upsertSlotTemplateRpc(input);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao salvar modelo de posto.' };
  }
}

export async function upsertWeekendProgram(
  input: WeekendProgramUpsertInput,
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  if (!ISO_DATE_RE.test(input.meetingDate)) {
    return { ok: false, error: 'Data da reunião de fim de semana inválida (use YYYY-MM-DD).' };
  }
  try {
    const data = await deps.upsertWeekendProgramRpc(input);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao salvar fim de semana.' };
  }
}

export async function listWeekendPrograms(
  params: { startDate: string; endDate: string },
  deps: SchedulesDataSource = supabaseSchedulesDataSource
): Promise<SchedulesCommandResult<WeekendProgramRecord[]>> {
  if (!ISO_DATE_RE.test(params.startDate) || !ISO_DATE_RE.test(params.endDate)) {
    return { ok: false, error: 'Período de consulta inválido.' };
  }
  try {
    const data = await deps.listWeekendProgramsRpc(params);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao listar fim de semana.' };
  }
}

export async function listSpeakers(
  params: { includeVisiting?: boolean } = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
): Promise<SchedulesCommandResult<SpeakerRecord[]>> {
  try {
    const data = await deps.listSpeakersRpc(params);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao listar oradores.' };
  }
}

export async function upsertSpeaker(
  input: SpeakerUpsertInput,
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  if (!input.speakerName.trim()) {
    return { ok: false, error: 'Nome do orador é obrigatório.' };
  }
  try {
    const data = await deps.upsertSpeakerRpc(input);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao salvar orador.' };
  }
}

export async function listPublicTalkOutlines(
  deps: SchedulesDataSource = supabaseSchedulesDataSource
): Promise<SchedulesCommandResult<OutlineRecord[]>> {
  try {
    const data = await deps.listOutlinesRpc();
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao listar esboços.' };
  }
}

export async function upsertPublicTalkOutline(
  input: OutlineUpsertInput,
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  if (!Number.isInteger(input.outlineNumber) || input.outlineNumber <= 0 || !input.title.trim()) {
    return { ok: false, error: 'Número positivo e título do esboço são obrigatórios.' };
  }
  try {
    const data = await deps.upsertOutlineRpc(input);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao salvar esboço.' };
  }
}

export async function listOtherCongregations(
  deps: SchedulesDataSource = supabaseSchedulesDataSource
): Promise<SchedulesCommandResult<OtherCongregationRecord[]>> {
  try {
    const data = await deps.listOtherCongregationsRpc();
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao listar congregações vizinhas.' };
  }
}

export async function upsertOtherCongregation(
  input: OtherCongregationUpsertInput,
  deps: SchedulesDataSource = supabaseSchedulesDataSource
): Promise<SchedulesCommandResult<OtherCongregationRecord>> {
  if (!input.name.trim()) {
    return { ok: false, error: 'Nome da congregação vizinha é obrigatório.' };
  }
  try {
    const data = await deps.upsertOtherCongregationRpc(input);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao salvar congregação vizinha.' };
  }
}

export async function listAwayTalks(
  params: { startDate: string; endDate: string },
  deps: SchedulesDataSource = supabaseSchedulesDataSource
): Promise<SchedulesCommandResult<AwayTalkRecord[]>> {
  if (!ISO_DATE_RE.test(params.startDate) || !ISO_DATE_RE.test(params.endDate)) {
    return { ok: false, error: 'Período de consulta inválido.' };
  }
  try {
    const data = await deps.listAwayTalksRpc(params);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao listar discursos fora.' };
  }
}

export async function upsertAwayTalk(
  input: AwayTalkUpsertInput,
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  if (!ISO_DATE_RE.test(input.talkDate)) {
    return { ok: false, error: 'Data do discurso fora inválida (use YYYY-MM-DD).' };
  }
  if (!input.speakerId.trim()) {
    return { ok: false, error: 'Selecione o orador para o discurso fora.' };
  }
  try {
    const data = await deps.upsertAwayTalkRpc(input);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao salvar discurso fora.' };
  }
}

export async function listCongregationEvents(
  params: { startDate?: string; endDate?: string } = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
): Promise<SchedulesCommandResult<CongregationEventRecord[]>> {
  try {
    const data = await deps.listCongregationEventsRpc(params);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao listar eventos congregacionais.' };
  }
}

export async function upsertCongregationEvent(
  input: CongregationEventUpsertInput,
  deps: SchedulesDataSource = supabaseSchedulesDataSource
): Promise<SchedulesCommandResult<CongregationEventRecord>> {
  if (!input.title.trim()) {
    return { ok: false, error: 'Título do evento congregacional é obrigatório.' };
  }
  if (!ISO_DATE_RE.test(input.startDate) || !ISO_DATE_RE.test(input.endDate)) {
    return { ok: false, error: 'Datas inicial e final do evento devem estar no formato YYYY-MM-DD.' };
  }
  if (input.endDate < input.startDate) {
    return { ok: false, error: 'Data final do evento não pode ser anterior à data inicial.' };
  }
  try {
    const data = await deps.upsertCongregationEventRpc(input);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao salvar evento congregacional.' };
  }
}

export async function deleteCongregationEvent(
  id: string,
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  if (!id.trim()) {
    return { ok: false, error: 'Identificador do evento é obrigatório.' };
  }
  try {
    const data = await deps.deleteCongregationEventRpc(id);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao remover evento congregacional.' };
  }
}

export async function listPwLocations(
  deps: SchedulesDataSource = supabaseSchedulesDataSource
): Promise<SchedulesCommandResult<PwLocationRecord[]>> {
  try {
    const data = await deps.listPwLocationsRpc();
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao listar pontos de TP.' };
  }
}

export async function upsertPwLocation(
  input: PwLocationUpsertInput,
  deps: SchedulesDataSource = supabaseSchedulesDataSource
): Promise<SchedulesCommandResult<PwLocationRecord>> {
  if (!input.code.trim() || !input.name.trim()) {
    return { ok: false, error: 'Código e nome do ponto de TP são obrigatórios.' };
  }
  try {
    const data = await deps.upsertPwLocationRpc(input);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao salvar ponto de TP.' };
  }
}

export async function listPwShifts(
  params: { startDate: string; endDate: string },
  deps: SchedulesDataSource = supabaseSchedulesDataSource
): Promise<SchedulesCommandResult<PwShiftRecord[]>> {
  if (!ISO_DATE_RE.test(params.startDate) || !ISO_DATE_RE.test(params.endDate)) {
    return { ok: false, error: 'Intervalo de datas inválido para listar turnos de TP.' };
  }
  try {
    const data = await deps.listPwShiftsRpc(params);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao listar turnos de TP.' };
  }
}

export async function assignPwShift(
  input: PwShiftAssignInput,
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  if (!ISO_DATE_RE.test(input.shiftDate)) {
    return { ok: false, error: 'Data do turno inválida (use YYYY-MM-DD).' };
  }
  if (!input.startTime.trim() || !input.endTime.trim()) {
    return { ok: false, error: 'Horários de início e fim do turno são obrigatórios.' };
  }
  try {
    const data = await deps.assignPwShiftRpc(input);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao escalar turno TP.' };
  }
}

export async function listPwAvailability(
  params: { publisherId?: string | null } = {},
  deps: SchedulesDataSource = supabaseSchedulesDataSource
): Promise<SchedulesCommandResult<PwAvailabilityRecord[]>> {
  try {
    const data = await deps.listPwAvailabilityRpc(params);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao listar disponibilidade de TP.' };
  }
}

export async function setPwAvailability(
  input: PwAvailabilityInput,
  deps: SchedulesDataSource = supabaseSchedulesDataSource
) {
  if (!input.publisherId.trim() || input.weekday < 0 || input.weekday > 6) {
    return { ok: false, error: 'Publicador e dia da semana (0–6) são obrigatórios.' };
  }
  try {
    const data = await deps.setPwAvailabilityRpc(input);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao salvar disponibilidade TP.' };
  }
}

export async function exportPublisherCalendarIcs(
  params: { publisherId: string; startDate?: string; endDate?: string; calendarName?: string },
  deps: SchedulesDataSource = supabaseSchedulesDataSource
): Promise<SchedulesCommandResult<{ feed: CalendarFeedResult; icsContent: string; filename: string }>> {
  if (!params.publisherId.trim()) {
    return { ok: false, error: 'Publicador obrigatório para exportar calendário .ics.' };
  }
  try {
    const feed = await deps.getMyCalendarFeedRpc(params);
    const icsContent = generateIcsCalendar(feed.items, { calendarName: params.calendarName });
    const filename = `rvm-agenda-${params.publisherId}.ics`;
    return { ok: true, data: { feed, icsContent, filename } };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Falha ao gerar calendário .ics.' };
  }
}
