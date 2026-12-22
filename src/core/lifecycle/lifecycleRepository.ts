/**
 * Repositório Supabase do Bounded Context `src/core/lifecycle/` (Onda 4 · M3 + Fase 3).
 *
 * Acessa exclusivamente as RPCs SECURITY DEFINER de M3 e Fase 3.
 */

import { supabase } from '../../lib/supabase';
import type {
  AssignmentBoardRow,
  AssignmentDerivedState,
  AssignmentPartExplanation,
  DerivedStateSeverity,
  LifecycleDataSource,
  MidweekProgramSheet,
  ReassignMidweekPartInput,
  ReassignMidweekPartResult,
  RecordExplanationInput,
  RecordExplanationResult,
  RotationAuditMatrix,
  SetReassignmentFlagInput,
  SetReassignmentFlagResult,
  WeekAssignmentBoard,
} from './types';

function getTodayMondayIso(): string {
  const d = new Date();
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diff);
  const yyyy = mon.getFullYear();
  const mm = String(mon.getMonth() + 1).padStart(2, '0');
  const dd = String(mon.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function extractLeadingPartNumber(text?: string | null): string | null {
  const m = String(text || '').trim().match(/^(\d+)/);
  return m ? m[1] : null;
}

export const supabaseLifecycleDataSource: LifecycleDataSource = {
  async getWeekBoard(params) {
    const { data, error } = await supabase.rpc('assignment_get_week_board', {
      p_week_id: params.weekId ?? null,
      p_limit: params.limit ?? 80,
    });
    if (error) throw new Error(error.message);
    return data as WeekAssignmentBoard;
  },

  async listMyUpcomingParts(targetPublisherId?: string | null) {
    const todayMonday = getTodayMondayIso();
    const cleanTarget = targetPublisherId?.trim() || null;
    const { data: rpcData, error: rpcErr } = cleanTarget
      ? await supabase.rpc('get_family_workbook_parts', { p_target_publisher_id: cleanTarget })
      : await supabase.rpc('get_my_workbook_parts');
    if (rpcErr || !Array.isArray(rpcData)) {
      throw new Error(rpcErr?.message || 'Não foi possível consultar designações.');
    }

    const rawParts = (rpcData as Array<Record<string, unknown>>)
      .filter((r) => {
        const wid = String(r.week_id || '');
        const st = String(r.status || '').toUpperCase();
        const tipo = String(r.tipo_parte || '').toLowerCase();
        if (!wid || wid < todayMonday) return false;
        if (st === 'CANCELADA' || st === 'CONCLUIDA') return false;
        if (tipo.includes('cantico') || tipo.includes('cântico') || tipo.includes('comentarios') || tipo.includes('comentários')) {
          return false;
        }
        return true;
      })
      .sort((a, b) => String(a.week_id || '').localeCompare(String(b.week_id || '')) || Number(a.seq || 0) - Number(b.seq || 0));

    const uniqueWeeks = Array.from(new Set(rawParts.map((r) => String(r.week_id || '')).filter(Boolean)));
    const portalMap = new Map<string, 'confirmed' | 'refused'>();
    const weekPeers = new Map<string, Array<Record<string, unknown>>>();

    if (uniqueWeeks.length > 0) {
      const [portalResults, peerQuery] = await Promise.all([
        Promise.all(
          uniqueWeeks.map((wid) =>
            Promise.resolve(supabase.rpc('get_portal_responses_for_week', { p_week_id: wid })).then(
              (res) => (Array.isArray(res?.data) ? res.data : []),
              () => []
            )
          )
        ),
        Promise.resolve(
          supabase
            .from('workbook_parts')
            .select('id, week_id, seq, funcao, tipo_parte, part_title, modalidade, status, resolved_publisher_name')
            .in('week_id', uniqueWeeks)
        ).then((res) => (Array.isArray(res?.data) ? res.data : []), () => []),
      ]);

      for (const row of portalResults.flat() as Array<{ part_id?: string; response?: string }>) {
        const resp = String(row.response || '').toLowerCase();
        if (row.part_id && (resp === 'confirmed' || resp === 'refused')) {
          portalMap.set(String(row.part_id), resp);
        }
      }

      for (const peer of peerQuery as Array<Record<string, unknown>>) {
        const wid = String(peer.week_id || '');
        if (!wid) continue;
        const list = weekPeers.get(wid) || [];
        list.push(peer);
        weekPeers.set(wid, list);
      }
    }

    return rawParts.map((r): AssignmentBoardRow => {
      const id = String(r.id);
      const weekId = r.week_id ? String(r.week_id) : null;
      const rawStatus = String(r.status || 'PENDENTE').toUpperCase();
      const portalResp = portalMap.get(id);
      const hasConfirmed = portalResp === 'confirmed' || rawStatus === 'DESIGNADA' || rawStatus === 'CONFIRMADA' || rawStatus === 'APROVADA';
      const hadRefusal = portalResp === 'refused' || rawStatus === 'REJEITADA';

      let derivedState: AssignmentDerivedState = 'PENDING';
      let severity: DerivedStateSeverity = 'info';
      let explanationPt = 'Aguardando confirmação.';
      if (hadRefusal) {
        derivedState = 'DECLINED';
        severity = 'critical';
        explanationPt = 'Impossibilidade registrada.';
      } else if (hasConfirmed) {
        derivedState = 'ACCEPTED';
        severity = 'ok';
        explanationPt = 'Confirmada.';
      } else if (rawStatus === 'PENDENTE') {
        derivedState = 'UNSENT';
        severity = 'warning';
        explanationPt = 'Programada.';
      }

      const peers = weekId ? weekPeers.get(weekId) || [] : [];
      const selfNum = extractLeadingPartNumber(String(r.part_title || r.tipo_parte || ''));
      const selfSalaB = String(r.modalidade || '').toLowerCase().includes('b');
      const partner = peers.find((p) => {
        if (String(p.id) === id) return false;
        if (String(p.status || '').toUpperCase() === 'CANCELADA') return false;
        if (String(p.funcao || '') === String(r.funcao || '')) return false;
        const pSalaB = String(p.modalidade || '').toLowerCase().includes('b');
        if (pSalaB !== selfSalaB) return false;
        const pNum = extractLeadingPartNumber(String(p.part_title || p.tipo_parte || ''));
        if (selfNum && pNum) return selfNum === pNum;
        return String(p.tipo_parte || '') === String(r.tipo_parte || '');
      });

      return {
        id,
        week_id: weekId,
        week_display: r.week_display ? String(r.week_display) : null,
        part_date: r.date ? String(r.date) : weekId,
        seq: typeof r.seq === 'number' ? r.seq : null,
        section: r.section ? String(r.section) : null,
        tipo_parte: r.tipo_parte ? String(r.tipo_parte) : null,
        part_title: r.part_title ? String(r.part_title) : null,
        funcao: r.funcao ? String(r.funcao) : null,
        legacy_status: rawStatus,
        publisher_id: r.resolved_publisher_id ? String(r.resolved_publisher_id) : null,
        publisher_name: r.resolved_publisher_name ? String(r.resolved_publisher_name) : null,
        derived_state: derivedState,
        state_severity: severity,
        state_reason_code: hasConfirmed ? 'CONFIRMED' : hadRefusal ? 'REFUSED' : 'PENDING',
        state_explanation_pt: explanationPt,
        has_sent_dispatch: rawStatus === 'PROPOSTA' || rawStatus === 'DESIGNADA',
        has_confirmed: hasConfirmed,
        had_refusal: hadRefusal,
        needs_reassignment: false,
        reassignment_reason: null,
        is_substitution: false,
        substituted_publisher_name: null,
        has_absence_conflict: false,
        has_schedule_collision: false,
        is_tacit_eligible: false,
        is_chairman_derived: false,
        is_manual_override: false,
        modalidade: r.modalidade ? String(r.modalidade) : null,
        descricao: r.descricao ? String(r.descricao) : null,
        partner_name: partner?.resolved_publisher_name ? String(partner.resolved_publisher_name) : null,
      };
    });
  },

  async explainPart(partId) {
    const { data, error } = await supabase.rpc('assignment_explain_part', {
      p_part_id: partId,
    });
    if (error) throw new Error(error.message);
    return data as AssignmentPartExplanation;
  },

  async recordExplanation(input: RecordExplanationInput) {
    const { data, error } = await supabase.rpc('assignment_record_explanation', {
      p_part_id: input.partId,
      p_summary_pt: input.summaryPt,
      p_factors: input.factors ?? [],
      p_decision_source: input.decisionSource ?? 'deterministic_engine',
      p_rules_version: input.rulesVersion ?? null,
    });
    if (error) throw new Error(error.message);
    return data as RecordExplanationResult;
  },

  async getRotationAuditMatrix(params) {
    const { data, error } = await supabase.rpc('midweek_get_rotation_audit_matrix', {
      p_months_back: params.monthsBack ?? 12,
    });
    if (error) throw new Error(error.message);
    return data as RotationAuditMatrix;
  },

  async getWeekProgramSheet(params) {
    const { data, error } = await supabase.rpc('midweek_get_week_program_sheet', {
      p_week_id: params.weekId ?? '',
    });
    if (error) throw new Error(error.message);
    return data as MidweekProgramSheet;
  },

  async reassignMidweekPart(input: ReassignMidweekPartInput) {
    const { data, error } = await supabase.rpc('midweek_reassign_part', {
      p_part_id: input.partId,
      p_new_publisher_id: input.newPublisherId,
      p_reason: input.reason ?? null,
      p_is_substitution: input.isSubstitution ?? true,
    });
    if (error) throw new Error(error.message);
    return data as ReassignMidweekPartResult;
  },

  async setReassignmentFlag(input: SetReassignmentFlagInput) {
    const { data, error } = await supabase.rpc('midweek_set_reassignment_flag', {
      p_part_id: input.partId,
      p_needs_reassignment: input.needsReassignment,
      p_reason: input.reason ?? null,
    });
    if (error) throw new Error(error.message);
    return data as SetReassignmentFlagResult;
  },
};
