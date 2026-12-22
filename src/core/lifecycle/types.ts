/**
 * Contratos do Bounded Context de Ciclo de Vida, Explicabilidade & Auditoria de Meio de Semana
 * (`src/core/lifecycle/` — Onda 4 · M3 + Fase 3).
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
  readonly modalidade?: string | null;
  readonly descricao?: string | null;
  readonly partner_name?: string | null;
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

// ============================================================================
// FASE 3 — MATRIZ DE AUDITORIA DE ROTAÇÃO, FOLHA DO PRESIDENTE / S-140 & DAVs
// ============================================================================

export interface RotationAuditCell {
  readonly count: number;
  readonly lastDate: string;
  readonly daysSince: number;
}

export interface RotationAuditRow {
  readonly publisher_id: string;
  readonly publisher_name: string;
  readonly condition: string;
  readonly gender: string;
  readonly field_group_name: string | null;
  readonly total_assignments: number;
  readonly last_overall_date: string | null;
  readonly days_since_last: number | null;
  readonly cells: Record<string, RotationAuditCell>;
}

export interface RotationAuditMatrix {
  readonly monthsBack: number;
  readonly cutoffDate: string;
  readonly buckets: string[];
  readonly rows: RotationAuditRow[];
}

export interface MidweekSheetPart {
  readonly id: string;
  readonly week_id: string | null;
  readonly week_display: string | null;
  readonly part_date: string | null;
  readonly seq: number | null;
  readonly section: string | null;
  readonly tipo_parte: string | null;
  readonly part_title: string | null;
  readonly descricao: string | null;
  readonly detalhes_parte: string | null;
  readonly local_needs_theme: string | null;
  readonly funcao: string | null;
  readonly duracao: string | null;
  readonly hora_inicio: string | null;
  readonly hora_fim: string | null;
  readonly publisher_id: string | null;
  readonly publisher_name: string | null;
  readonly status: string | null;
  readonly is_chairman_derived: boolean;
  readonly is_substitution: boolean;
  readonly substituted_publisher_name: string | null;
  readonly needs_reassignment: boolean;
  readonly reassignment_reason: string | null;
}

export interface MidweekSheetEventBanner {
  readonly id: string;
  readonly event_type: string;
  readonly title: string;
  readonly start_date: string;
  readonly end_date: string;
  readonly custom_new_weekday: number | null;
  readonly cancels_midweek: boolean;
  readonly notes: string | null;
}

export interface MidweekProgramSheet {
  readonly weekId: string | null;
  readonly weekDisplay: string | null;
  readonly congregation: {
    readonly name?: string | null;
    readonly congregationNumber?: string | null;
    readonly midweekDow?: number | null;
    readonly midweekTime?: string | null;
    readonly schoolSize?: number;
  };
  readonly events: MidweekSheetEventBanner[];
  readonly parts: MidweekSheetPart[];
}

export interface ReassignMidweekPartInput {
  readonly partId: string;
  readonly newPublisherId: string;
  readonly reason?: string | null;
  readonly isSubstitution?: boolean;
}

export interface ReassignMidweekPartResult {
  readonly partId: string;
  readonly weekId: string | null;
  readonly previousPublisherName: string | null;
  readonly newPublisherId: string;
  readonly newPublisherName: string;
  readonly isSubstitution: boolean;
  readonly status: string;
}

export interface SetReassignmentFlagInput {
  readonly partId: string;
  readonly needsReassignment: boolean;
  readonly reason?: string | null;
}

export interface SetReassignmentFlagResult {
  readonly partId: string;
  readonly needsReassignment: boolean;
  readonly reassignmentReason: string | null;
}

export type FsmRoleInversionStatus = 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired';

export interface FsmRoleInversionRequestRecord {
  readonly id: string;
  readonly weekId: string;
  readonly titularPartId: string;
  readonly assistantPartId: string;
  readonly requesterPublisherId: string;
  readonly requesterPublisherName: string;
  readonly partnerPublisherId: string;
  readonly partnerPublisherName: string;
  readonly partTitle: string | null;
  readonly status: FsmRoleInversionStatus;
  readonly requestedAt: string;
  readonly respondedAt: string | null;
  readonly responseNote: string | null;
}

export interface RequestFsmRoleInversionInput {
  readonly partId: string;
}

export interface RequestFsmRoleInversionResult {
  readonly ok: boolean;
  readonly alreadyPending?: boolean;
  readonly requestId: string;
  readonly titularName: string;
  readonly partnerName: string;
  readonly meetingLabel: string;
  readonly partTitle: string;
  readonly dispatchedToPartner?: boolean;
  readonly message: string;
}

export interface RespondFsmRoleInversionInput {
  readonly requestId: string;
  readonly decision: 'accept' | 'decline';
}

export interface RespondFsmRoleInversionResult {
  readonly ok: boolean;
  readonly decision: 'accept' | 'decline';
  readonly alreadyDecided?: boolean;
  readonly requestId: string;
  readonly newTitularName: string;
  readonly newAssistantName: string;
  readonly partTitle: string;
  readonly meetingLabel: string;
  readonly message: string;
}

export interface LifecycleDataSource {
  getWeekBoard(params: { weekId?: string | null; limit?: number }): Promise<WeekAssignmentBoard>;
  listMyUpcomingParts?(targetPublisherId?: string | null): Promise<AssignmentBoardRow[]>;
  explainPart(partId: string): Promise<AssignmentPartExplanation>;
  recordExplanation(input: RecordExplanationInput): Promise<RecordExplanationResult>;
  getRotationAuditMatrix(params: { monthsBack?: number }): Promise<RotationAuditMatrix>;
  getWeekProgramSheet(params: { weekId?: string | null }): Promise<MidweekProgramSheet>;
  reassignMidweekPart(input: ReassignMidweekPartInput): Promise<ReassignMidweekPartResult>;
  setReassignmentFlag(input: SetReassignmentFlagInput): Promise<SetReassignmentFlagResult>;
}
