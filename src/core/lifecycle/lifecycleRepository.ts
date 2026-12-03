/**
 * Repositório Supabase do Bounded Context `src/core/lifecycle/` (Onda 4 · M3 + Fase 3).
 *
 * Acessa exclusivamente as RPCs SECURITY DEFINER de M3 e Fase 3.
 */

import { supabase } from '../../lib/supabase';
import type {
  AssignmentPartExplanation,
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

export const supabaseLifecycleDataSource: LifecycleDataSource = {
  async getWeekBoard(params) {
    const { data, error } = await supabase.rpc('assignment_get_week_board', {
      p_week_id: params.weekId ?? null,
      p_limit: params.limit ?? 80,
    });
    if (error) throw new Error(error.message);
    return data as WeekAssignmentBoard;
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
