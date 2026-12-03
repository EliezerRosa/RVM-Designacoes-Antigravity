/**
 * Handlers Soberanos de Territórios M7 (`src/core/actions/territoriesHandlers.ts`).
 */

import {
  checkoutTerritory,
  decideTerritoryRequest,
  listAvailableTerritories,
  listCongregationBoundaries,
  listMyTerritoryRecords,
  listNeighborhoods,
  listTerritoryAddresses,
  listTerritoryCatalog,
  listTerritoryRequests,
  markAddressDoNotCall,
  recordAddressVisit,
  renderTerritoryS13,
  requestTerritory,
  returnTerritory,
  supabaseTerritoriesDataSource,
  upsertCongregationBoundary,
  upsertNeighborhood,
  upsertTerritoryRecord,
  type CongregationBoundaryUpsertInput,
  type DoNotCallInput,
  type NeighborhoodUpsertInput,
  type RecordVisitInput,
  type TerritoriesDataSource,
  type TerritoryCheckoutInput,
  type TerritoryDecideInput,
  type TerritoryRequestInput,
  type TerritoryRequestStatus,
  type TerritoryReturnInput,
  type TerritoryUpsertInput,
} from '../territories';
import { executeAtomicAction } from './actionDispatcher';
import type { ActionActorContext, ActionExecutionOptions } from './types';

export async function runTerritoryListAvailable(
  params: { includeCheckedOut?: boolean },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  return executeAtomicAction(
    'territory.listAvailable',
    params,
    actor,
    async (payload) => listAvailableTerritories(payload, deps),
    options
  );
}

export async function runTerritoryListMyRecords(
  params: { includeReturned?: boolean },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  return executeAtomicAction(
    'territory.listMyRecords',
    params,
    actor,
    async (payload) => listMyTerritoryRecords(payload, deps),
    options
  );
}

export async function runTerritoryRequest(
  input: TerritoryRequestInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  return executeAtomicAction(
    'territory.request',
    input,
    actor,
    async (payload) => requestTerritory(payload, deps),
    {
      ...options,
      target: options.target || { targetPublisherId: actor.actorPublisherId },
    }
  );
}

export async function runTerritoryListRequests(
  params: { status?: TerritoryRequestStatus | null },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  return executeAtomicAction(
    'territory.listRequests',
    params,
    actor,
    async (payload) => listTerritoryRequests(payload, deps),
    options
  );
}

export async function runTerritoryApproveRequest(
  input: TerritoryDecideInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  return executeAtomicAction(
    'territory.approveRequest',
    input,
    actor,
    async (payload) => decideTerritoryRequest(payload, deps),
    options
  );
}

export async function runTerritoryCheckout(
  input: TerritoryCheckoutInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  return executeAtomicAction(
    'territory.checkout',
    input,
    actor,
    async (payload) => checkoutTerritory(payload, deps),
    options
  );
}

export async function runTerritoryReturn(
  input: TerritoryReturnInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  return executeAtomicAction(
    'territory.return',
    input,
    actor,
    async (payload) => returnTerritory(payload, deps),
    options
  );
}

export async function runTerritoryListAddresses(
  params: { territoryId: string },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  return executeAtomicAction(
    'territory.listAddresses',
    params,
    actor,
    async (payload) => listTerritoryAddresses(payload, deps),
    options
  );
}

export async function runTerritoryMarkDoNotCall(
  input: DoNotCallInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  return executeAtomicAction(
    'territory.markDoNotCall',
    input,
    actor,
    async (payload) => markAddressDoNotCall(payload, deps),
    options
  );
}

export async function runTerritoryRecordVisit(
  input: RecordVisitInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  return executeAtomicAction(
    'territory.recordVisit',
    input,
    actor,
    async (payload) => recordAddressVisit(payload, deps),
    options
  );
}

export async function runTerritoryRenderS13(
  params: { serviceYear?: number },
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  return executeAtomicAction(
    'territory.renderS13',
    params,
    actor,
    async (payload) => renderTerritoryS13(payload, deps),
    options
  );
}

// ============================================================================
// FASE 5 — CRUD TERRITÓRIOS, BAIRROS, TAGS & LIMITES GEOJSON
// ============================================================================

export async function runTerritoryListCatalog(
  params: Record<string, never>,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  return executeAtomicAction(
    'territory.listCatalog',
    params,
    actor,
    async () => listTerritoryCatalog(deps),
    options
  );
}

export async function runTerritoryUpsertTerritory(
  input: TerritoryUpsertInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  return executeAtomicAction(
    'territory.upsertTerritory',
    input,
    actor,
    async (payload) => upsertTerritoryRecord(payload, deps),
    options
  );
}

export async function runTerritoryListNeighborhoods(
  params: Record<string, never>,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  return executeAtomicAction(
    'territory.listNeighborhoods',
    params,
    actor,
    async () => listNeighborhoods(deps),
    options
  );
}

export async function runTerritoryUpsertNeighborhood(
  input: NeighborhoodUpsertInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  return executeAtomicAction(
    'territory.upsertNeighborhood',
    input,
    actor,
    async (payload) => upsertNeighborhood(payload, deps),
    options
  );
}

export async function runTerritoryListBoundaries(
  params: Record<string, never>,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  return executeAtomicAction(
    'territory.listBoundaries',
    params,
    actor,
    async () => listCongregationBoundaries(deps),
    options
  );
}

export async function runTerritoryUpsertBoundary(
  input: CongregationBoundaryUpsertInput,
  actor: ActionActorContext,
  options: ActionExecutionOptions = {},
  deps: TerritoriesDataSource = supabaseTerritoriesDataSource
) {
  return executeAtomicAction(
    'territory.upsertBoundary',
    input,
    actor,
    async (payload) => upsertCongregationBoundary(payload, deps),
    options
  );
}
