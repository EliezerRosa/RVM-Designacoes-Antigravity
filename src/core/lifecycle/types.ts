/**
 * Contratos do Bounded Context de Ciclo de Vida & Explicabilidade (`src/core/lifecycle/` — Onda 4 · M3).
 *
 * 100% isolado da UI 1 e do motor legado M-0…M-12; vocabulário neutro canônico.
 */

export type AssignmentDerivedState =
  | 'UNSENT'
  | 'PENDING'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'REASSIGNED'
  | 'CONFLICTING_ABSENCE'
  | 'POTENTIAL_CONFLICT'
  | 'COMPLETED';

export type DerivedStateSeverity = 'ok' | 'info' | 'warning' | 'critical';

export type ExplanationDecisionSource =
  | 'deterministic_engine'
  | 'manual_override'
  | 'substitution'
  | 'state_derivation';

export interface AssignmentStateDisplayMeta {
  readonly state: AssignmentDerivedState;
  readonly labelPt: string;
  readonly shortLabelPt: string;
  readonly icon: string;
  readonly colorHex: string;
  readonly severity: DerivedStateSeverity;
}

export interface AssignmentStateInput {
  readonly legacyStatus?: string | null;
  readonly publisherId?: string | null;
  readonly partDate?: string | null;
  readonly referenceDate?: string | null;
  readonly hasSentDispatch?: boolean;
  readonly hasConfirmed?: boolean;
  readonly hadRefusal?: boolean;
  readonly needsReassignment?: boolean;
  readonly reassignmentReason?: string | null;
  readonly isSubstitution?: boolean;
  readonly hasAbsenceConflict?: boolean;
  readonly hasScheduleCollision?: boolean;
  readonly isTacitEligible?: boolean;
  readonly isChairmanDerived?: boolean;
}

export interface DerivedStateResult {
  readonly state: AssignmentDerivedState;
  readonly severity: DerivedStateSeverity;
  readonly reasonCode: string;
  readonly explanationPt: string;
}

export interface ExplanationFactor {
  readonly code: string;
  readonly label: string;
  readonly passed: boolean;
  readonly detail: string;
}

export interface AssignmentBoardRow {
  readonly id: string;
  readonly week_id: string | null;
  readonly week_display: string | null;
  readonly part_date: string | null;
  readonly seq: number | null;
  readonly section: string | null;
  readonly tipo_parte: string | null;
  readonly part_title: string | null;
  readonly funcao: string | null;
  readonly legacy_status: string | null;
  readonly publisher_id: string | null;
  readonly publisher_name: string | null;
  readonly derived_state: AssignmentDerivedState;
  readonly state_severity: DerivedStateSeverity;
  readonly state_reason_code: string;
  readonly state_explanation_pt: string;
  readonly has_sent_dispatch: boolean;
  readonly has_confirmed: boolean;
  readonly had_refusal: boolean;
  readonly needs_reassignment: boolean;
  readonly reassignment_reason: string | null;
  readonly is_substitution: boolean;
  readonly substituted_publisher_name: string | null;
  readonly has_absence_conflict: boolean;
  readonly has_schedule_collision: boolean;
  readonly is_tacit_eligible: boolean;
  readonly is_chairman_derived: boolean;
  readonly is_manual_override: boolean;
}

export interface WeekAssignmentBoard {
  readonly weekId: string | null;
  readonly scope: 'congregation' | 'self_only';
  readonly total: number;
  readonly counts: Partial<Record<AssignmentDerivedState, number>>;
  readonly rows: AssignmentBoardRow[];
}

export interface RecordedAssignmentExplanation {
  readonly id: string;
  readonly derivedState: AssignmentDerivedState;
  readonly decisionSource: ExplanationDecisionSource;
  readonly rulesVersion: string | null;
  readonly summaryPt: string;
  readonly factors: ExplanationFactor[];
  readonly createdBy: string | null;
  readonly createdAt: string;
}

export interface AssignmentPartExplanation {
  readonly part: AssignmentBoardRow;
  readonly liveFactors: ExplanationFactor[];
  readonly recordedExplanations: RecordedAssignmentExplanation[];
}

export interface RecordExplanationInput {
  readonly partId: string;
  readonly summaryPt: string;
  readonly factors?: ExplanationFactor[];
  readonly decisionSource?: ExplanationDecisionSource;
  readonly rulesVersion?: string | null;
}

export interface RecordExplanationResult {
  readonly id: string;
  readonly partId: string;
  readonly derivedState: AssignmentDerivedState;
  readonly summaryPt: string;
}

export interface LifecycleDataSource {
  getWeekBoard(params: { weekId?: string | null; limit?: number }): Promise<WeekAssignmentBoard>;
  explainPart(partId: string): Promise<AssignmentPartExplanation>;
  recordExplanation(input: RecordExplanationInput): Promise<RecordExplanationResult>;
}
