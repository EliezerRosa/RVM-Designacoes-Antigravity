/**
 * Serviço Soberano do Bounded Context `src/core/lifecycle/` (Onda 4 · M3 + Fase 3).
 */

import { supabaseLifecycleDataSource } from './lifecycleRepository';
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

export async function getMidweekRotationAuditMatrix(
  params: { monthsBack?: number } = {},
  deps: LifecycleDataSource = supabaseLifecycleDataSource
): Promise<RotationAuditMatrix> {
  const months = Math.max(1, Math.min(36, Math.round(params.monthsBack ?? 12)));
  return deps.getRotationAuditMatrix({ monthsBack: months });
}

export async function getMidweekProgramSheet(
  params: { weekId?: string | null } = {},
  deps: LifecycleDataSource = supabaseLifecycleDataSource
): Promise<MidweekProgramSheet> {
  return deps.getWeekProgramSheet({ weekId: params.weekId?.trim() || null });
}

export async function reassignMidweekPart(
  input: ReassignMidweekPartInput,
  deps: LifecycleDataSource = supabaseLifecycleDataSource
): Promise<ReassignMidweekPartResult> {
  const cleanPartId = (input.partId ?? '').trim();
  const cleanPubId = (input.newPublisherId ?? '').trim();
  if (!cleanPartId) {
    throw new Error('ID da parte obrigatório para redesignação.');
  }
  if (!cleanPubId) {
    throw new Error('Publicador de destino obrigatório para redesignação.');
  }
  return deps.reassignMidweekPart({
    partId: cleanPartId,
    newPublisherId: cleanPubId,
    reason: input.reason?.trim() || null,
    isSubstitution: input.isSubstitution ?? true,
  });
}

export async function setMidweekReassignmentFlag(
  input: SetReassignmentFlagInput,
  deps: LifecycleDataSource = supabaseLifecycleDataSource
): Promise<SetReassignmentFlagResult> {
  const cleanPartId = (input.partId ?? '').trim();
  if (!cleanPartId) {
    throw new Error('ID da parte obrigatório para sinalização de substituição.');
  }
  return deps.setReassignmentFlag({
    partId: cleanPartId,
    needsReassignment: Boolean(input.needsReassignment),
    reason: input.reason?.trim() || null,
  });
}
