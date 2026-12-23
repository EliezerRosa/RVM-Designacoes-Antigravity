/**
 * SchedulesPort — Adaptador da UI 2 (Conversa RVM) para o Portão DAV de Escalas M6 & `.ics`.
 */

import {
  runCalendarExportIcs,
  runSupportConfirmSlot,
  runSupportListSlots,
  runWeekendListPrograms,
  type ActionActorContext,
} from '../../../core/actions';
import type {
  SupportScheduleTypeCode,
  SupportSlotRecord,
  WeekendProgramRecord,
} from '../../../core/schedules';

export interface SchedulesPortInterface {
  listSupportSlots(
    params: { startDate: string; endDate: string; scheduleTypeCode?: SupportScheduleTypeCode },
    actor: ActionActorContext
  ): Promise<{ ok: boolean; rows: SupportSlotRecord[]; error?: string }>;
  listWeekendPrograms(
    params: { startDate: string; endDate: string },
    actor: ActionActorContext
  ): Promise<{ ok: boolean; rows: WeekendProgramRecord[]; error?: string }>;
  exportMyCalendarIcs(
    publisherId: string,
    actor: ActionActorContext
  ): Promise<{ ok: boolean; count: number; filename?: string; icsContent?: string; error?: string }>;
  confirmSupportSlot?(
    params: { slotId: string; accept: boolean; notes?: string; assigneePublisherId?: string | null },
    actor: ActionActorContext
  ): Promise<{ ok: boolean; message?: string; error?: string }>;
}

export const schedulesPort: SchedulesPortInterface = {
  async listSupportSlots(params, actor) {
    const res = await runSupportListSlots(params, actor, { shell: 'conversa' });
    if (!res.ok) return { ok: false, rows: [], error: res.error || 'Sem permissão para escalas de apoio.' };
    return { ok: true, rows: res.data || [] };
  },

  async listWeekendPrograms(params, actor) {
    const res = await runWeekendListPrograms(params, actor, { shell: 'conversa' });
    if (!res.ok) return { ok: false, rows: [], error: res.error || 'Sem permissão para fim de semana.' };
    return { ok: true, rows: res.data || [] };
  },

  async exportMyCalendarIcs(publisherId, actor) {
    const res = await runCalendarExportIcs({ publisherId }, actor, {
      shell: 'conversa',
      target: { targetPublisherId: publisherId },
    });
    if (!res.ok || !res.data) {
      return { ok: false, count: 0, error: res.error || 'Não foi possível gerar o calendário .ics.' };
    }
    return {
      ok: true,
      count: res.data.feed.items.length,
      filename: res.data.filename,
      icsContent: res.data.icsContent,
    };
  },

  async confirmSupportSlot(params, actor) {
    const res = await runSupportConfirmSlot(params, actor, {
      shell: 'conversa',
      confirmed: true,
      target: { targetPublisherId: params.assigneePublisherId ?? actor.actorPublisherId },
    });
    if (!res.ok) {
      return { ok: false, error: res.error || 'Não foi possível confirmar a escala de apoio.' };
    }
    return {
      ok: true,
      message: params.accept
        ? 'Escala de apoio confirmada com sucesso!'
        : 'Indisponibilidade na escala de apoio registrada com sucesso.',
    };
  },
};
