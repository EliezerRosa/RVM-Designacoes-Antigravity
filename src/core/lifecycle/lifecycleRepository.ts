/**
 * Repositório Supabase do Bounded Context `src/core/lifecycle/` (Onda 4 · M3).
 *
 * Acessa exclusivamente as RPCs SECURITY DEFINER de M3.
 */

import { supabase } from '../../lib/supabase';
import type {
  AssignmentPartExplanation,
  LifecycleDataSource,
  RecordExplanationInput,
  RecordExplanationResult,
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
};
