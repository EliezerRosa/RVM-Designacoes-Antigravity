/**
 * Contratos do Bounded Context de Territórios S-13 (`src/core/territories/types.ts` — Onda 3 / M7).
 */

export type TerritoryStatus = 'available' | 'checked_out' | 'overdue';

export type TerritoryRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export type AddressVisitResult =
  | 'not_home'
  | 'contacted'
  | 'return_visit'
  | 'bible_study'
  | 'literature_left'
  | 'do_not_call'
  | 'other';

export interface TerritorySummaryRecord {
  readonly id: string;
  readonly number: string;
  readonly neighborhoodName: string | null;
  readonly kind: string;
  readonly hasMap: boolean;
  readonly status: TerritoryStatus;
  readonly checkedOutAt: string | null;
  readonly dueAt: string | null;
  readonly lastCompletedAt: string | null;
  readonly assigneeName: string | null;
  readonly doNotCallCount: number;
}

export interface MyTerritoryRecord {
  readonly recordId: string;
  readonly territoryId: string;
  readonly number: string;
  readonly neighborhoodName: string | null;
  readonly mapUrl: string | null;
  readonly checkedOutAt: string;
  readonly dueAt: string;
  readonly returnedAt: string | null;
  readonly completed: boolean;
  readonly isCampaign: boolean;
  readonly status: 'checked_out' | 'overdue' | 'returned';
  readonly daysUntilDue: number;
}

export interface TerritoryRequestRecord {
  readonly id: string;
  readonly territoryId: string | null;
  readonly territoryNumber: string | null;
  readonly publisherId: string;
  readonly publisherName: string | null;
  readonly status: TerritoryRequestStatus;
  readonly notes: string | null;
  readonly requestedAt: string;
  readonly decidedAt: string | null;
  readonly decisionNotes: string | null;
  readonly recordId: string | null;
}

export interface TerritoryAddressRecord {
  readonly id: string;
  readonly territoryId: string;
  readonly street: string;
  readonly houseNumber: string | null;
  readonly complement: string | null;
  readonly doNotCall: boolean;
  readonly doNotCallSince: string | null;
  readonly doNotCallReviewAt: string | null;
  readonly notes: string | null;
  readonly lastVisitAt: string | null;
  readonly lastVisitResult: AddressVisitResult | null;
}

export interface TerritoryRequestInput {
  readonly territoryId?: string | null;
  readonly notes?: string;
}

export interface TerritoryDecideInput {
  readonly requestId: string;
  readonly approve: boolean;
  readonly territoryId?: string | null;
  readonly dueDays?: number;
  readonly notes?: string;
}

export interface TerritoryCheckoutInput {
  readonly territoryId: string;
  readonly publisherId: string;
  readonly checkedOutAt?: string;
  readonly dueDays?: number;
  readonly isCampaign?: boolean;
  readonly notes?: string;
}

export interface TerritoryReturnInput {
  readonly territoryId: string;
  readonly returnedAt?: string;
  readonly completed?: boolean;
  readonly notes?: string;
}

export interface DoNotCallInput {
  readonly territoryId: string;
  readonly street: string;
  readonly houseNumber?: string | null;
  readonly complement?: string | null;
  readonly reason?: string;
  readonly doNotCall?: boolean;
}

export interface RecordVisitInput {
  readonly addressId: string;
  readonly result: AddressVisitResult;
  readonly notes?: string;
}

export interface S13Assignment {
  readonly recordId: string;
  readonly publisherId: string | null;
  readonly publisherName: string | null;
  readonly checkedOutAt: string;
  readonly dueAt: string;
  readonly returnedAt: string | null;
  readonly completed: boolean;
  readonly isCampaign: boolean;
}

export interface S13Row {
  readonly territoryId: string;
  readonly number: string;
  readonly neighborhoodName: string | null;
  readonly lastCompletedBeforeYear: string | null;
  readonly assignments: readonly S13Assignment[];
}

export interface S13Summary {
  readonly total: number;
  readonly available: number;
  readonly checkedOut: number;
  readonly overdue: number;
  readonly neverWorked: number;
  readonly staleOver12Months: number;
}

export interface S13Report {
  readonly serviceYear: number;
  readonly startDate: string;
  readonly endDate: string;
  readonly summary: S13Summary;
  readonly rows: readonly S13Row[];
}

// ============================================================================
// FASE 5 — CRUD TERRITÓRIOS, BAIRROS, TAGS & LIMITES GEOJSON
// ============================================================================

export type TerritoryKind = 'residential' | 'business' | 'rural' | 'phone' | 'letter' | 'other';

export interface TerritoryCatalogRecord {
  readonly id: string;
  readonly number: string;
  readonly neighborhoodId: string | null;
  readonly neighborhoodName: string | null;
  readonly kind: TerritoryKind;
  readonly description: string | null;
  readonly mapUrl: string | null;
  readonly tags: readonly string[];
  readonly boundaryGeojson: Record<string, unknown> | null;
  readonly isActive: boolean;
  readonly lastWorkedAt: string | null;
  readonly status: TerritoryStatus;
  readonly checkedOutAt: string | null;
  readonly dueAt: string | null;
  readonly lastCompletedAt: string | null;
  readonly assigneeName: string | null;
  readonly doNotCallCount: number;
}

export interface TerritoryUpsertInput {
  readonly id?: string | null;
  readonly number: string;
  readonly neighborhoodId?: string | null;
  readonly kind?: TerritoryKind;
  readonly description?: string | null;
  readonly mapUrl?: string | null;
  readonly tags?: readonly string[] | null;
  readonly boundaryGeojson?: Record<string, unknown> | null;
  readonly isActive?: boolean;
}

export interface NeighborhoodRecord {
  readonly id: string;
  readonly name: string;
  readonly city: string | null;
  readonly notes: string | null;
  readonly territoryCount: number;
}

export interface NeighborhoodUpsertInput {
  readonly id?: string | null;
  readonly name: string;
  readonly city?: string | null;
  readonly notes?: string | null;
}

export interface CongregationBoundaryRecord {
  readonly id: string;
  readonly name: string;
  readonly geojson: Record<string, unknown>;
  readonly isActive: boolean;
  readonly updatedAt: string | null;
}

export interface CongregationBoundaryUpsertInput {
  readonly id?: string | null;
  readonly name: string;
  readonly geojson: Record<string, unknown>;
  readonly isActive?: boolean;
}

export interface TerritoriesDataSource {
  listAvailableRpc(params: { includeCheckedOut?: boolean }): Promise<TerritorySummaryRecord[]>;
  listMyRecordsRpc(params: { includeReturned?: boolean }): Promise<MyTerritoryRecord[]>;
  requestRpc(input: TerritoryRequestInput): Promise<{
    id: string;
    territoryId: string | null;
    territoryNumber: string | null;
    status: TerritoryRequestStatus;
  }>;
  listRequestsRpc(params: { status?: TerritoryRequestStatus | null }): Promise<TerritoryRequestRecord[]>;
  decideRequestRpc(input: TerritoryDecideInput): Promise<{
    id: string;
    status: TerritoryRequestStatus;
    recordId: string | null;
    dueAt: string | null;
  }>;
  checkoutRpc(input: TerritoryCheckoutInput): Promise<{
    recordId: string;
    territoryNumber: string;
    publisherName: string;
    checkedOutAt: string;
    dueAt: string;
  }>;
  returnRpc(input: TerritoryReturnInput): Promise<{
    recordId: string;
    territoryNumber: string;
    returnedAt: string;
    completed: boolean;
  }>;
  listAddressesRpc(params: { territoryId: string }): Promise<TerritoryAddressRecord[]>;
  markDoNotCallRpc(input: DoNotCallInput): Promise<{
    addressId: string;
    doNotCall: boolean;
    reviewAt: string | null;
  }>;
  recordVisitRpc(input: RecordVisitInput): Promise<{
    visitId: string;
    addressId: string;
    result: AddressVisitResult;
    doNotCall: boolean;
  }>;
  getS13Rpc(params: { serviceYear?: number }): Promise<S13Report>;
  listCatalogRpc(): Promise<TerritoryCatalogRecord[]>;
  upsertTerritoryRpc(input: TerritoryUpsertInput): Promise<{
    id: string;
    number: string;
    kind: TerritoryKind;
    isActive: boolean;
  }>;
  listNeighborhoodsRpc(): Promise<NeighborhoodRecord[]>;
  upsertNeighborhoodRpc(input: NeighborhoodUpsertInput): Promise<{
    id: string;
    name: string;
    city: string | null;
    notes: string | null;
  }>;
  listBoundariesRpc(): Promise<CongregationBoundaryRecord[]>;
  upsertBoundaryRpc(input: CongregationBoundaryUpsertInput): Promise<{
    id: string;
    name: string;
    isActive: boolean;
  }>;
}
