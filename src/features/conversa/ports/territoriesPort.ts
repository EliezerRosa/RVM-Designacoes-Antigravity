/**
 * TerritoriesPort — Adaptador da UI 2 (Conversa RVM) para o Portão DAV de Territórios S-13 (M7).
 */

import {
  runTerritoryListAvailable,
  runTerritoryListMyRecords,
  runTerritoryListRequests,
  runTerritoryRenderS13,
  runTerritoryRequest,
  runTerritoryReturn,
  type ActionActorContext,
} from '../../../core/actions';
import type {
  MyTerritoryRecord,
  S13Summary,
  TerritoryRequestRecord,
  TerritorySummaryRecord,
} from '../../../core/territories';
import type { ActionExecutionResult } from './actionPort';

export interface TerritoriesPortInterface {
  listAvailable(
    actor: ActionActorContext
  ): Promise<{ ok: boolean; rows: TerritorySummaryRecord[]; error?: string }>;
  listMine(actor: ActionActorContext): Promise<{ ok: boolean; rows: MyTerritoryRecord[]; error?: string }>;
  listPendingRequests(
    actor: ActionActorContext
  ): Promise<{ ok: boolean; rows: TerritoryRequestRecord[]; error?: string }>;
  getS13Summary(
    actor: ActionActorContext
  ): Promise<{ ok: boolean; summary?: S13Summary; serviceYear?: number; filename?: string; error?: string }>;
  requestTerritory(
    params: { territoryId?: string | null; territoryNumber?: string | null },
    actor: ActionActorContext
  ): Promise<ActionExecutionResult>;
  returnTerritory(
    params: { territoryId: string; territoryNumber: string },
    actor: ActionActorContext
  ): Promise<ActionExecutionResult>;
}

export const territoriesPort: TerritoriesPortInterface = {
  async listAvailable(actor) {
    const res = await runTerritoryListAvailable({ includeCheckedOut: false }, actor, { shell: 'conversa' });
    if (!res.ok) return { ok: false, rows: [], error: res.error || 'Sem permissão para territórios.' };
    return { ok: true, rows: res.data || [] };
  },

  async listMine(actor) {
    const res = await runTerritoryListMyRecords({ includeReturned: false }, actor, { shell: 'conversa' });
    if (!res.ok) return { ok: false, rows: [], error: res.error || 'Não foi possível listar seus territórios.' };
    return { ok: true, rows: res.data || [] };
  },

  async listPendingRequests(actor) {
    const res = await runTerritoryListRequests({ status: 'pending' }, actor, { shell: 'conversa' });
    if (!res.ok) return { ok: false, rows: [], error: res.error || 'Sem permissão para pedidos de território.' };
    return { ok: true, rows: res.data || [] };
  },

  async getS13Summary(actor) {
    const res = await runTerritoryRenderS13({}, actor, { shell: 'conversa' });
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error || 'Sem permissão para o Registro S-13.' };
    }
    return {
      ok: true,
      summary: res.data.report.summary,
      serviceYear: res.data.report.serviceYear,
      filename: res.data.filename,
    };
  },

  async requestTerritory(params, actor) {
    const res = await runTerritoryRequest({ territoryId: params.territoryId ?? null }, actor, {
      shell: 'conversa',
      confirmed: true,
    });
    if (!res.ok || !res.data) {
      return {
        success: false,
        actionType: 'UPDATE_PUBLISHER',
        message: res.error || 'Não foi possível registrar o pedido de território.',
      };
    }
    const label = params.territoryNumber ? `território ${params.territoryNumber}` : 'um território';
    return {
      success: true,
      actionType: 'UPDATE_PUBLISHER',
      message: `Pedido de ${label} registrado e enviado à fila de aprovação do Servo de Territórios.`,
      details: { requestId: res.data.id },
    };
  },

  async returnTerritory(params, actor) {
    const res = await runTerritoryReturn({ territoryId: params.territoryId, completed: true }, actor, {
      shell: 'conversa',
      confirmed: true,
    });
    if (!res.ok || !res.data) {
      return {
        success: false,
        actionType: 'UPDATE_PUBLISHER',
        message: res.error || 'Não foi possível devolver o território.',
      };
    }
    return {
      success: true,
      actionType: 'UPDATE_PUBLISHER',
      message: `Território ${params.territoryNumber} devolvido como concluído em ${res.data.returnedAt}.`,
      details: { recordId: res.data.recordId },
    };
  },
};
