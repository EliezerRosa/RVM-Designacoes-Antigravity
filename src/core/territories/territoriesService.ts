/**
 * Serviços de Domínio de Territórios M7 (`src/core/territories/territoriesService.ts`).
 * Validação determinística de entrada; a autoridade final é sempre a RPC `SECURITY DEFINER`.
 */

import { validateGeoJsonPolygon } from './geojsonUtils';
import { isIsoDate, renderS13Csv } from './territoryRules';
import { supabaseTerritoriesDataSource } from './territoriesRepository';
import type {
  AddressVisitResult,
  CongregationBoundaryRecord,
  CongregationBoundaryUpsertInput,
  DoNotCallInput,
  MyTerritoryRecord,
  NeighborhoodRecord,
  NeighborhoodUpsertInput,
  RecordVisitInput,
  S13Report,
  TerritoriesDataSource,
  TerritoryAddressRecord,
  TerritoryCatalogRecord,
  TerritoryCheckoutInput,
  TerritoryDecideInput,
  TerritoryRequestInput,
  TerritoryRequestRecord,
  TerritoryRequestStatus,
  TerritoryReturnInput,
  TerritorySummaryRecord,
  TerritoryUpsertInput,
} from './types';

export interface TerritoriesCommandResult<T> {
  readonly ok: boolean;
  readonly data?: T;
  readonly error?: string;
}

const VISIT_RESULTS: readonly AddressVisitResult[] = [
  'not_home',
  'contacted',
  'return_visit',
  'bible_study',
  'literature_left',
  'do_not_call',
  'other',
];

function fail(err: unknown, fallback: string): { ok: false; error: string } {
  return { ok: false, error: err instanceof Error ? err.message : fallback };
}

export async function listAvailableTerritories(
  params: { includeCheckedOut?: boolean } = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
): Promise<TerritoriesCommandResult<TerritorySummaryRecord[]>> {
  try {
    return { ok: true, data: await deps.listAvailableRpc(params) };
  } catch (err) {
    return fail(err, 'Falha ao listar territórios.');
  }
}

export async function listMyTerritoryRecords(
  params: { includeReturned?: boolean } = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
): Promise<TerritoriesCommandResult<MyTerritoryRecord[]>> {
  try {
    return { ok: true, data: await deps.listMyRecordsRpc(params) };
  } catch (err) {
    return fail(err, 'Falha ao listar seus territórios.');
  }
}

export async function requestTerritory(
  input: TerritoryRequestInput,
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  try {
    return { ok: true as const, data: await deps.requestRpc(input) };
  } catch (err) {
    return fail(err, 'Falha ao registrar pedido de território.');
  }
}

export async function listTerritoryRequests(
  params: { status?: TerritoryRequestStatus | null } = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
): Promise<TerritoriesCommandResult<TerritoryRequestRecord[]>> {
  try {
    return { ok: true, data: await deps.listRequestsRpc({ status: params.status ?? 'pending' }) };
  } catch (err) {
    return fail(err, 'Falha ao listar pedidos de território.');
  }
}

export async function decideTerritoryRequest(
  input: TerritoryDecideInput,
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  if (!input.requestId.trim()) {
    return { ok: false as const, error: 'Identificador do pedido é obrigatório.' };
  }
  try {
    return { ok: true as const, data: await deps.decideRequestRpc(input) };
  } catch (err) {
    return fail(err, 'Falha ao decidir pedido de território.');
  }
}

export async function checkoutTerritory(
  input: TerritoryCheckoutInput,
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  if (!input.territoryId.trim() || !input.publisherId.trim()) {
    return { ok: false as const, error: 'Território e publicador são obrigatórios.' };
  }
  if (input.checkedOutAt && !isIsoDate(input.checkedOutAt)) {
    return { ok: false as const, error: 'Data de retirada inválida (use YYYY-MM-DD).' };
  }
  if (input.dueDays !== undefined && (!Number.isFinite(input.dueDays) || input.dueDays < 1 || input.dueDays > 365)) {
    return { ok: false as const, error: 'Prazo deve estar entre 1 e 365 dias.' };
  }
  try {
    return { ok: true as const, data: await deps.checkoutRpc(input) };
  } catch (err) {
    return fail(err, 'Falha ao designar território.');
  }
}

export async function returnTerritory(
  input: TerritoryReturnInput,
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  if (!input.territoryId.trim()) {
    return { ok: false as const, error: 'Território é obrigatório.' };
  }
  if (input.returnedAt && !isIsoDate(input.returnedAt)) {
    return { ok: false as const, error: 'Data de devolução inválida (use YYYY-MM-DD).' };
  }
  try {
    return { ok: true as const, data: await deps.returnRpc(input) };
  } catch (err) {
    return fail(err, 'Falha ao devolver território.');
  }
}

export async function listTerritoryAddresses(
  params: { territoryId: string },
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
): Promise<TerritoriesCommandResult<TerritoryAddressRecord[]>> {
  if (!params.territoryId.trim()) {
    return { ok: false, error: 'Território é obrigatório.' };
  }
  try {
    return { ok: true, data: await deps.listAddressesRpc(params) };
  } catch (err) {
    return fail(err, 'Falha ao listar endereços.');
  }
}

export async function markAddressDoNotCall(
  input: DoNotCallInput,
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  if (!input.territoryId.trim() || !input.street.trim()) {
    return { ok: false as const, error: 'Território e rua são obrigatórios.' };
  }
  try {
    return { ok: true as const, data: await deps.markDoNotCallRpc(input) };
  } catch (err) {
    return fail(err, 'Falha ao marcar "Não Visitar".');
  }
}

export async function recordAddressVisit(
  input: RecordVisitInput,
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  if (!input.addressId.trim()) {
    return { ok: false as const, error: 'Endereço é obrigatório.' };
  }
  if (!VISIT_RESULTS.includes(input.result)) {
    return { ok: false as const, error: 'Resultado de visita inválido.' };
  }
  try {
    return { ok: true as const, data: await deps.recordVisitRpc(input) };
  } catch (err) {
    return fail(err, 'Falha ao registrar visita.');
  }
}

export async function renderTerritoryS13(
  params: { serviceYear?: number } = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
): Promise<TerritoriesCommandResult<{ report: S13Report; csvContent: string; filename: string }>> {
  try {
    const report = await deps.getS13Rpc(params);
    const csvContent = renderS13Csv(report.rows);
    return {
      ok: true,
      data: { report, csvContent, filename: `s13-registro-territorios-${report.serviceYear}.csv` },
    };
  } catch (err) {
    return fail(err, 'Falha ao gerar o Registro S-13.');
  }
}

export async function listTerritoryCatalog(
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
): Promise<TerritoriesCommandResult<TerritoryCatalogRecord[]>> {
  try {
    return { ok: true, data: await deps.listCatalogRpc() };
  } catch (err) {
    return fail(err, 'Falha ao listar catálogo completo de territórios.');
  }
}

export async function upsertTerritoryRecord(
  input: TerritoryUpsertInput,
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  if (!input.number.trim()) {
    return { ok: false as const, error: 'Número do território é obrigatório.' };
  }
  if (input.boundaryGeojson) {
    const check = validateGeoJsonPolygon(input.boundaryGeojson);
    if (!check.valid) {
      return { ok: false as const, error: check.error || 'GeoJSON de território inválido.' };
    }
  }
  try {
    return { ok: true as const, data: await deps.upsertTerritoryRpc(input) };
  } catch (err) {
    return fail(err, 'Falha ao salvar território.');
  }
}

export async function listNeighborhoods(
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
): Promise<TerritoriesCommandResult<NeighborhoodRecord[]>> {
  try {
    return { ok: true, data: await deps.listNeighborhoodsRpc() };
  } catch (err) {
    return fail(err, 'Falha ao listar bairros.');
  }
}

export async function upsertNeighborhood(
  input: NeighborhoodUpsertInput,
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  if (!input.name.trim()) {
    return { ok: false as const, error: 'Nome do bairro é obrigatório.' };
  }
  try {
    return { ok: true as const, data: await deps.upsertNeighborhoodRpc(input) };
  } catch (err) {
    return fail(err, 'Falha ao salvar bairro.');
  }
}

export async function listCongregationBoundaries(
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
): Promise<TerritoriesCommandResult<CongregationBoundaryRecord[]>> {
  try {
    return { ok: true, data: await deps.listBoundariesRpc() };
  } catch (err) {
    return fail(err, 'Falha ao listar limites da congregação.');
  }
}

export async function upsertCongregationBoundary(
  input: CongregationBoundaryUpsertInput,
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  if (!input.name.trim()) {
    return { ok: false as const, error: 'Nome do limite da congregação é obrigatório.' };
  }
  const check = validateGeoJsonPolygon(input.geojson);
  if (!check.valid) {
    return { ok: false as const, error: check.error || 'GeoJSON do limite inválido.' };
  }
  try {
    return { ok: true as const, data: await deps.upsertBoundaryRpc(input) };
  } catch (err) {
    return fail(err, 'Falha ao salvar limite da congregação.');
  }
}
