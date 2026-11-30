/**
 * SecretariatPort — Adaptador da UI 2 (Conversa RVM) para o Portão DAV de Secretaria.
 *
 * Toda operação de Assistência (S-88) e Relatórios (S-4 / Pendentes) passa estritamente
 * pelas Micro-Funções Atômicas de `src/core/actions/secretariatHandlers.ts`.
 */

import {
  runAttendanceGetS88Summary,
  runAttendanceRecordMeeting,
  runReportListMissing,
  runReportSubmitS4,
  type ActionActorContext,
} from '../../../core/actions';
import type {
  AttendanceRecordInput,
  MissingReportsSummary,
  S4ReportInput,
  S88MonthlyRow,
} from '../../../core/secretariat';
import type { ActionExecutionResult } from './actionPort';

export interface SecretariatPortInterface {
  recordAttendance(
    input: AttendanceRecordInput,
    actor: ActionActorContext
  ): Promise<ActionExecutionResult>;
  getS88Summary(
    filters: { serviceYear?: number; referenceYear?: number; referenceMonth?: number } | undefined,
    actor: ActionActorContext
  ): Promise<{ ok: boolean; rows: S88MonthlyRow[]; error?: string }>;
  submitS4(
    input: S4ReportInput,
    actor: ActionActorContext
  ): Promise<ActionExecutionResult>;
  listMissingReports(
    params: { referenceYear: number; referenceMonth: number; fieldGroupId?: string | null },
    actor: ActionActorContext
  ): Promise<{ ok: boolean; summary?: MissingReportsSummary; error?: string }>;
}

const MEETING_TYPE_LABEL: Record<AttendanceRecordInput['meetingType'], string> = {
  midweek: 'Meio de Semana',
  weekend: 'Fim de Semana',
  memorial: 'Celebração',
  special: 'Especial',
};

export const secretariatPort: SecretariatPortInterface = {
  async recordAttendance(input, actor) {
    const res = await runAttendanceRecordMeeting(input, actor, {
      shell: 'conversa',
      confirmed: true,
    });
    if (!res.ok || !res.data) {
      return {
        success: false,
        actionType: 'UPDATE_PUBLISHER',
        message: res.error || 'Não foi possível registrar a assistência.',
      };
    }
    const avgPart =
      res.data.monthAverageS88 !== null
        ? ` · Média S-88 do mês: ${res.data.monthAverageS88}`
        : '';
    return {
      success: true,
      actionType: 'UPDATE_PUBLISHER',
      message: `Assistência (${MEETING_TYPE_LABEL[res.data.meetingType]} · ${res.data.meetingDate}) registrada: ${res.data.inPersonCount} presenciais + ${res.data.onlineCount} online = ${res.data.totalCount}${avgPart}.`,
      details: { attendanceId: res.data.id, totalCount: res.data.totalCount },
    };
  },

  async getS88Summary(filters, actor) {
    const res = await runAttendanceGetS88Summary(filters, actor, { shell: 'conversa' });
    if (!res.ok) {
      return { ok: false, rows: [], error: res.error || 'Sem permissão para consultar S-88.' };
    }
    return { ok: true, rows: res.data || [] };
  },

  async submitS4(input, actor) {
    const res = await runReportSubmitS4(input, actor, {
      shell: 'conversa',
      confirmed: true,
      target: { targetPublisherId: input.publisherId },
    });
    if (!res.ok || !res.data) {
      return {
        success: false,
        actionType: 'UPDATE_PUBLISHER',
        message: res.error || 'Não foi possível enviar o relatório S-4.',
      };
    }
    const hoursTxt = res.data.hours !== null ? ` · ${res.data.hours}h` : '';
    const studiesTxt = res.data.bibleStudies > 0 ? ` · ${res.data.bibleStudies} estudo(s)` : '';
    return {
      success: true,
      actionType: 'UPDATE_PUBLISHER',
      message: `Relatório S-4 (${String(res.data.referenceMonth).padStart(2, '0')}/${res.data.referenceYear}) de ${res.data.publisherName} registrado: ${res.data.hasPreached ? 'Pregou' : 'Não pregou'}${hoursTxt}${studiesTxt}.`,
      details: { reportId: res.data.id },
    };
  },

  async listMissingReports(params, actor) {
    const res = await runReportListMissing(params, actor, {
      shell: 'conversa',
      target: { targetFieldGroupId: params.fieldGroupId ?? actor.actorFieldGroupId },
    });
    if (!res.ok || !res.data) {
      return {
        ok: false,
        error: res.error || 'Sem permissão para listar relatórios em falta.',
      };
    }
    return { ok: true, summary: res.data };
  },
};
