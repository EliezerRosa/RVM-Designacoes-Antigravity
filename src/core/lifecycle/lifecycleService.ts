/**
 * Serviço Soberano do Bounded Context `src/core/lifecycle/` (Onda 4 · M3).
 */

import { supabaseLifecycleDataSource } from './lifecycleRepository';
import type {
  AssignmentPartExplanation,
  LifecycleDataSource,
  RecordExplanationInput,
  RecordExplanationResult,
  WeekAssignmentBoard,
} from './types';

export async function getWeekAssignmentBoard(
  params: { weekId?: string | null; limit?: number } = {},
  deps: LifecycleDataSource = supabaseLifecycleDataSource
): Promise<WeekAssignmentBoard> {
  return deps.getWeekBoard({
    weekId: params.weekId?.trim() || null,
    limit: params.limit ?? 80,
  });
}

export async function explainAssignmentPart(
  partId: string,
  deps: LifecycleDataSource = supabaseLifecycleDataSource
): Promise<AssignmentPartExplanation> {
  const cleanId = (partId ?? '').trim();
  if (!cleanId) {
    throw new Error('ID da parte obrigatório para explicabilidade.');
  }
  return deps.explainPart(cleanId);
}

export async function recordAssignmentExplanation(
  input: RecordExplanationInput,
  deps: LifecycleDataSource = supabaseLifecycleDataSource
): Promise<RecordExplanationResult> {
  const cleanPartId = (input.partId ?? '').trim();
  const cleanSummary = (input.summaryPt ?? '').trim();
  if (!cleanPartId) {
    throw new Error('ID da parte obrigatório.');
  }
  if (!cleanSummary) {
    throw new Error('Resumo explicativo obrigatório.');
  }
  return deps.recordExplanation({
    ...input,
    partId: cleanPartId,
    summaryPt: cleanSummary,
  });
}
