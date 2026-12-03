/**
 * Repositório Supabase do Bounded Context de Territórios M7 (`src/core/territories/territoriesRepository.ts`).
 */

import { supabase } from '../../lib/supabase';
import type {
  AddressVisitResult,
  CongregationBoundaryRecord,
  MyTerritoryRecord,
  NeighborhoodRecord,
  S13Assignment,
  S13Report,
  S13Row,
  TerritoriesDataSource,
  TerritoryAddressRecord,
  TerritoryCatalogRecord,
  TerritoryKind,
  TerritoryRequestRecord,
  TerritoryRequestStatus,
  TerritoryStatus,
  TerritorySummaryRecord,
} from './types';

function asRec(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' ? (val as Record<string, unknown>) : {};
}

function asRows(val: unknown): Record<string, unknown>[] {
  const r = asRec(val);
  return Array.isArray(r.rows) ? r.rows.map(asRec) : [];
}

function optStr(v: unknown): string | null {
  return v === null || v === undefined || v === '' ? null : String(v);
}

export const supabaseTerritoriesDataSource: TerritoriesDataSource = {
  async listAvailableRpc(params): Promise<TerritorySummaryRecord[]> {
    const { data, error } = await supabase.rpc('territory_list_available', {
      p_include_checked_out: params.includeCheckedOut ?? false,
    });
    if (error) throw new Error(error.message);
    return asRows(data).map((e) => ({
      id: String(e.id ?? ''),
      number: String(e.number ?? ''),
      neighborhoodName: optStr(e.neighborhood_name),
      kind: String(e.kind ?? 'residential'),
      hasMap: Boolean(e.has_map),
      status: (e.status as TerritoryStatus) ?? 'available',
      checkedOutAt: optStr(e.checked_out_at),
      dueAt: optStr(e.due_at),
      lastCompletedAt: optStr(e.last_completed_at),
      assigneeName: optStr(e.assignee_name),
      doNotCallCount: Number(e.do_not_call_count ?? 0),
    }));
  },

  async listMyRecordsRpc(params): Promise<MyTerritoryRecord[]> {
    const { data, error } = await supabase.rpc('territory_list_my_records', {
      p_include_returned: params.includeReturned ?? false,
    });
    if (error) throw new Error(error.message);
    return asRows(data).map((e) => ({
      recordId: String(e.record_id ?? ''),
      territoryId: String(e.territory_id ?? ''),
      number: String(e.number ?? ''),
      neighborhoodName: optStr(e.neighborhood_name),
      mapUrl: optStr(e.map_url),
      checkedOutAt: String(e.checked_out_at ?? ''),
      dueAt: String(e.due_at ?? ''),
      returnedAt: optStr(e.returned_at),
      completed: Boolean(e.completed),
      isCampaign: Boolean(e.is_campaign),
      status: (e.status as MyTerritoryRecord['status']) ?? 'checked_out',
      daysUntilDue: Number(e.days_until_due ?? 0),
    }));
  },

  async requestRpc(input) {
    const { data, error } = await supabase.rpc('territory_request', {
      p_territory_id: input.territoryId ?? null,
      p_notes: input.notes ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      id: String(r.id ?? ''),
      territoryId: optStr(r.territory_id),
      territoryNumber: optStr(r.territory_number),
      status: (r.status as TerritoryRequestStatus) ?? 'pending',
    };
  },

  async listRequestsRpc(params): Promise<TerritoryRequestRecord[]> {
    const { data, error } = await supabase.rpc('territory_list_requests', {
      p_status: params.status ?? null,
    });
    if (error) throw new Error(error.message);
    return asRows(data).map((e) => ({
      id: String(e.id ?? ''),
      territoryId: optStr(e.territory_id),
      territoryNumber: optStr(e.territory_number),
      publisherId: String(e.publisher_id ?? ''),
      publisherName: optStr(e.publisher_name),
      status: (e.status as TerritoryRequestStatus) ?? 'pending',
      notes: optStr(e.notes),
      requestedAt: String(e.requested_at ?? ''),
      decidedAt: optStr(e.decided_at),
      decisionNotes: optStr(e.decision_notes),
      recordId: optStr(e.record_id),
    }));
  },

  async decideRequestRpc(input) {
    const { data, error } = await supabase.rpc('territory_decide_request', {
      p_request_id: input.requestId,
      p_approve: input.approve,
      p_territory_id: input.territoryId ?? null,
      p_due_days: input.dueDays ?? 120,
      p_notes: input.notes ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      id: String(r.id ?? input.requestId),
      status: (r.status as TerritoryRequestStatus) ?? (input.approve ? 'approved' : 'rejected'),
      recordId: optStr(r.record_id),
      dueAt: optStr(r.due_at),
    };
  },

  async checkoutRpc(input) {
    const { data, error } = await supabase.rpc('territory_checkout', {
      p_territory_id: input.territoryId,
      p_publisher_id: input.publisherId,
      p_checked_out_at: input.checkedOutAt ?? null,
      p_due_days: input.dueDays ?? 120,
      p_is_campaign: input.isCampaign ?? false,
      p_notes: input.notes ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      recordId: String(r.record_id ?? ''),
      territoryNumber: String(r.territory_number ?? ''),
      publisherName: String(r.publisher_name ?? ''),
      checkedOutAt: String(r.checked_out_at ?? ''),
      dueAt: String(r.due_at ?? ''),
    };
  },

  async returnRpc(input) {
    const { data, error } = await supabase.rpc('territory_return', {
      p_territory_id: input.territoryId,
      p_returned_at: input.returnedAt ?? null,
      p_completed: input.completed ?? true,
      p_notes: input.notes ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      recordId: String(r.record_id ?? ''),
      territoryNumber: String(r.territory_number ?? ''),
      returnedAt: String(r.returned_at ?? ''),
      completed: Boolean(r.completed),
    };
  },

  async listAddressesRpc(params): Promise<TerritoryAddressRecord[]> {
    const { data, error } = await supabase.rpc('territory_list_addresses', {
      p_territory_id: params.territoryId,
    });
    if (error) throw new Error(error.message);
    return asRows(data).map((e) => ({
      id: String(e.id ?? ''),
      territoryId: String(e.territory_id ?? params.territoryId),
      street: String(e.street ?? ''),
      houseNumber: optStr(e.house_number),
      complement: optStr(e.complement),
      doNotCall: Boolean(e.do_not_call),
      doNotCallSince: optStr(e.do_not_call_since),
      doNotCallReviewAt: optStr(e.do_not_call_review_at),
      notes: optStr(e.notes),
      lastVisitAt: optStr(e.last_visit_at),
      lastVisitResult: (optStr(e.last_visit_result) as AddressVisitResult | null) ?? null,
    }));
  },

  async markDoNotCallRpc(input) {
    const { data, error } = await supabase.rpc('territory_mark_do_not_call', {
      p_territory_id: input.territoryId,
      p_street: input.street,
      p_house_number: input.houseNumber ?? null,
      p_complement: input.complement ?? null,
      p_reason: input.reason ?? null,
      p_do_not_call: input.doNotCall ?? true,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      addressId: String(r.address_id ?? ''),
      doNotCall: Boolean(r.do_not_call),
      reviewAt: optStr(r.review_at),
    };
  },

  async recordVisitRpc(input) {
    const { data, error } = await supabase.rpc('territory_record_visit', {
      p_address_id: input.addressId,
      p_result: input.result,
      p_notes: input.notes ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      visitId: String(r.visit_id ?? ''),
      addressId: String(r.address_id ?? input.addressId),
      result: (r.result as AddressVisitResult) ?? input.result,
      doNotCall: Boolean(r.do_not_call),
    };
  },

  async getS13Rpc(params): Promise<S13Report> {
    const { data, error } = await supabase.rpc('territory_get_s13', {
      p_service_year: params.serviceYear ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    const s = asRec(r.summary);
    const rows: S13Row[] = (Array.isArray(r.rows) ? r.rows : []).map((raw) => {
      const e = asRec(raw);
      const assignments: S13Assignment[] = (Array.isArray(e.assignments) ? e.assignments : []).map((a) => {
        const x = asRec(a);
        return {
          recordId: String(x.record_id ?? ''),
          publisherId: optStr(x.publisher_id),
          publisherName: optStr(x.publisher_name),
          checkedOutAt: String(x.checked_out_at ?? ''),
          dueAt: String(x.due_at ?? ''),
          returnedAt: optStr(x.returned_at),
          completed: Boolean(x.completed),
          isCampaign: Boolean(x.is_campaign),
        };
      });
      return {
        territoryId: String(e.territory_id ?? ''),
        number: String(e.number ?? ''),
        neighborhoodName: optStr(e.neighborhood_name),
        lastCompletedBeforeYear: optStr(e.last_completed_before_year),
        assignments,
      };
    });
    return {
      serviceYear: Number(r.service_year ?? 0),
      startDate: String(r.start_date ?? ''),
      endDate: String(r.end_date ?? ''),
      summary: {
        total: Number(s.total ?? 0),
        available: Number(s.available ?? 0),
        checkedOut: Number(s.checked_out ?? 0),
        overdue: Number(s.overdue ?? 0),
        neverWorked: Number(s.never_worked ?? 0),
        staleOver12Months: Number(s.stale_over_12_months ?? 0),
      },
      rows,
    };
  },

  async listCatalogRpc(): Promise<TerritoryCatalogRecord[]> {
    const { data, error } = await supabase.rpc('territory_list_catalog');
    if (error) throw new Error(error.message);
    return asRows(data).map((e) => ({
      id: String(e.id ?? ''),
      number: String(e.number ?? ''),
      neighborhoodId: optStr(e.neighborhood_id),
      neighborhoodName: optStr(e.neighborhood_name),
      kind: (e.kind as TerritoryKind) ?? 'residential',
      description: optStr(e.description),
      mapUrl: optStr(e.map_url),
      tags: Array.isArray(e.tags) ? e.tags.map(String) : [],
      boundaryGeojson:
        e.boundary_geojson && typeof e.boundary_geojson === 'object'
          ? (e.boundary_geojson as Record<string, unknown>)
          : null,
      isActive: e.is_active !== false,
      lastWorkedAt: optStr(e.last_worked_at),
      status: (e.status as TerritoryStatus) ?? 'available',
      checkedOutAt: optStr(e.checked_out_at),
      dueAt: optStr(e.due_at),
      lastCompletedAt: optStr(e.last_completed_at),
      assigneeName: optStr(e.assignee_name),
      doNotCallCount: Number(e.do_not_call_count ?? 0),
    }));
  },

  async upsertTerritoryRpc(input) {
    const { data, error } = await supabase.rpc('territory_upsert_territory', {
      p_number: input.number,
      p_neighborhood_id: input.neighborhoodId ?? null,
      p_kind: input.kind ?? 'residential',
      p_description: input.description ?? null,
      p_map_url: input.mapUrl ?? null,
      p_tags: input.tags ? [...input.tags] : null,
      p_boundary_geojson: input.boundaryGeojson ?? null,
      p_is_active: input.isActive ?? true,
      p_id: input.id ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      id: String(r.id ?? ''),
      number: String(r.number ?? input.number),
      kind: (r.kind as TerritoryKind) ?? input.kind ?? 'residential',
      isActive: r.isActive !== false,
    };
  },

  async listNeighborhoodsRpc(): Promise<NeighborhoodRecord[]> {
    const { data, error } = await supabase.rpc('territory_list_neighborhoods');
    if (error) throw new Error(error.message);
    return asRows(data).map((e) => ({
      id: String(e.id ?? ''),
      name: String(e.name ?? ''),
      city: optStr(e.city),
      notes: optStr(e.notes),
      territoryCount: Number(e.territory_count ?? 0),
    }));
  },

  async upsertNeighborhoodRpc(input) {
    const { data, error } = await supabase.rpc('territory_upsert_neighborhood', {
      p_name: input.name,
      p_city: input.city ?? null,
      p_notes: input.notes ?? null,
      p_id: input.id ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      id: String(r.id ?? ''),
      name: String(r.name ?? input.name),
      city: optStr(r.city),
      notes: optStr(r.notes),
    };
  },

  async listBoundariesRpc(): Promise<CongregationBoundaryRecord[]> {
    const { data, error } = await supabase.rpc('territory_list_congregation_boundaries');
    if (error) throw new Error(error.message);
    return asRows(data).map((e) => ({
      id: String(e.id ?? ''),
      name: String(e.name ?? ''),
      geojson: (e.geojson && typeof e.geojson === 'object' ? e.geojson : {}) as Record<string, unknown>,
      isActive: e.is_active !== false,
      updatedAt: optStr(e.updated_at),
    }));
  },

  async upsertBoundaryRpc(input) {
    const { data, error } = await supabase.rpc('territory_upsert_congregation_boundary', {
      p_name: input.name,
      p_geojson: input.geojson,
      p_is_active: input.isActive ?? true,
      p_id: input.id ?? null,
    });
    if (error) throw new Error(error.message);
    const r = asRec(data);
    return {
      id: String(r.id ?? ''),
      name: String(r.name ?? input.name),
      isActive: r.isActive !== false,
    };
  },
};
