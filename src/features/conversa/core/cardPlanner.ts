/**
 * CardPlanner — Orquestrador de Visualizações e Micro-Painéis Derivados da Intenção
 *
 * Mapeia o resultado do NLU, verifica permissões com o PolicyGuard,
 * resolve entidades reais e gera a estrutura exata do card a ser renderizado na UI.
 */

import type { PermissionGate } from '../../../services/permissionService';
import type { Publisher } from '../../../types';
import type { L0ParseResult, ParsedSlots } from './nlu/l0Grammar';
import type { NLUResolution } from './nlu/l2Classifier';
import type { ChatMessageItem, ConversaContextState } from './conversationState';
import { buildActorContextFromGate, checkIntentPermission } from './policyGuard';
import { getCurrentWeekMondayIso, resolvePublisher, resolveWeek } from './entityResolver';
import { queryPort } from '../ports/queryPort';
import { documentPort, formatDateBr } from '../ports/documentPort';
import { knowledgePort, type SpecialistContextInput } from '../ports/knowledgePort';
import { humanizePartTypeForLayperson } from '../knowledge/rvmVocabularyDictionary';
import {
  actionPort,
  expandAbsenceDateRange,
  type ActionExecutionResult,
} from '../ports/actionPort';
import { directoryPort, type DirectoryPortInterface } from '../ports/directoryPort';
import { secretariatPort, type SecretariatPortInterface } from '../ports/secretariatPort';
import { schedulesPort, type SchedulesPortInterface } from '../ports/schedulesPort';
import { territoriesPort, type TerritoriesPortInterface } from '../ports/territoriesPort';
import {
  lifecycleMessagingPort,
  type LifecycleMessagingPortInterface,
} from '../ports/lifecycleMessagingPort';
import {
  filterWeekBoardRows,
  getStateDisplayMeta,
  type AssignmentDerivedState,
} from '../../../core/lifecycle';
import {
  runActivityListCongregationLog,
  runAdminCanonical5WLog,
  runAnnouncementList,
  runCongregationGetSettings,
  runDirectoryListFieldGroups,
  runEventsListCongregationEvents,
  runMidweekListFsmRoleInversions,
  runPwListLocations,
  runPwListShifts,
  runReportGetS10Analysis,
  runSelfConfirmOrRefuseAssignment,
  runSelfGetFamilyContext,
  runSelfQueryMyAssignments,
  runSelfRequestFsmRoleInversion,
  runWeekendListSpeakers,
} from '../../../core/actions';
import {
  resolveDefaultPendingReportPeriod,
  type FamilyDelegatorItem,
  type MeetingAttendanceType,
} from '../../../core/secretariat';
import { buildFamilyActingBadge, resolveDelegatedFamilyTarget } from './familyDelegationHelper';
import { buildReportTextDownloadSpec } from './downloadHelper';
import type { SupportScheduleTypeCode } from '../../../core/schedules';
import type { UiShellKey } from '../../../core/directory/capabilityResolver';
import {
  formatIsoDatePt,
  humanizeAnnouncementCategoryPt,
  humanizeFsmInversionStatusPt,
  isProposalAssignmentStatus,
} from '../../../core/humanizePt';

export interface PlannedTurnResult {
  message: ChatMessageItem;
  updatedContext: ConversaContextState;
  spokenText?: string;
}

export interface PlanUserContext {
  publisherId?: string | null;
  publisherName?: string | null;
  isAdmin?: boolean;
  familyDelegators?: readonly FamilyDelegatorItem[];
}

export interface CardPlannerPorts {
  actions?: Pick<typeof actionPort, 'registerAbsence' | 'approveWeekProposal'> &
    Partial<
      Pick<
        typeof actionPort,
        | 'confirmAssignment'
        | 'refuseAssignment'
        | 'assignOrReplacePart'
        | 'rejectPartProposal'
        | 'generateWeekDesignations'
        | 'clearWeekDesignations'
        | 'completeWeekOrPart'
        | 'undoLastAction'
        | 'addLocalNeedToQueue'
      >
    >;
  queries?: Pick<
    typeof queryPort,
    'getPublisherAssignments' | 'getWeekParts' | 'getVacantParts' | 'getLastParticipation' | 'getPendingWeeks'
  > &
    Partial<
      Pick<
        typeof queryPort,
        | 'checkPublisherEligibility'
        | 'explainPartRanking'
        | 'getPublisherProfileSummary'
        | 'getPublisherListSummary'
        | 'getAnalyticsSummary'
      >
    >;
  documents?: Pick<typeof documentPort, 'getS140ChronologicalList' | 'getS89ChronologicalList'> &
    Partial<Pick<typeof documentPort, 'getS4ChronologicalList' | 'getS1ChronologicalList'>>;
  directory?: Partial<DirectoryPortInterface>;
  waveF3?: {
    listAnnouncements?: typeof runAnnouncementList;
    listEvents?: typeof runEventsListCongregationEvents;
    listPwShifts?: typeof runPwListShifts;
    listPwLocations?: typeof runPwListLocations;
    listSpeakers?: typeof runWeekendListSpeakers;
    listFieldGroups?: typeof runDirectoryListFieldGroups;
    getCongregationSettings?: typeof runCongregationGetSettings;
    getS10Analysis?: typeof runReportGetS10Analysis;
    listActivityLog?: typeof runActivityListCongregationLog;
    getCanonical5WLog?: typeof runAdminCanonical5WLog;
    requestFsmRoleInversion?: typeof runSelfRequestFsmRoleInversion;
    listFsmRoleInversions?: typeof runMidweekListFsmRoleInversions;
    queryMyAssignments?: typeof runSelfQueryMyAssignments;
    getFamilyContext?: typeof runSelfGetFamilyContext;
  };
  secretariat?: Partial<SecretariatPortInterface>;
  schedules?: Partial<SchedulesPortInterface>;
  territories?: Partial<TerritoriesPortInterface>;
  lifecycleMessaging?: Partial<LifecycleMessagingPortInterface>;
}

function parseUiShellFromText(rawText: string): UiShellKey | null {
  const n = normText(rawText);
  if (/\b(ui\s*4|desktop|gestao\s+desktop)\b/.test(n)) return 'desktop_suite';
  if (/\b(ui\s*3|celular|android|mobile)\b/.test(n)) return 'mobile';
  if (/\b(ui\s*2|conversa)\b/.test(n)) return 'conversa';
  if (/\b(ui\s*1|ui\s*0|console|classico|crise)\b/.test(n)) return 'classic_rvm';
  return null;
}

const UI_SHELL_NAMES: Record<UiShellKey, string> = {
  classic_rvm: 'UI 1 (Console Original RVM)',
  conversa: 'UI 2 (Conversa RVM)',
  mobile: 'UI 3 (Celular Android)',
  desktop_suite: 'UI 4 (Console Desktop Modular)',
};

function normText(value?: string | null): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

type InternalSlots = ParsedSlots & { chosenPublisherId?: string };

function mentionsSelf(rawText: string): boolean {
  return /\b(eu|meu|minha|meus|minhas|comigo|mim|vou|estarei|estou|nao poderei|não poderei)\b/i.test(rawText);
}

function resolveTargetPerson(
  resolvedPerson: Publisher | undefined,
  rawText: string,
  context: ConversaContextState,
  userContext: PlanUserContext,
  personNameSlot?: string
): { id?: string; name?: string; isSelf: boolean; isDelegatedFamily?: boolean } {
  if (resolvedPerson) {
    const isSelf = Boolean(userContext.publisherId && resolvedPerson.id === userContext.publisherId);
    const isDelegated =
      !isSelf &&
      Boolean(
        userContext.familyDelegators?.some(
          (d) => d.isActive && d.delegatorPublisherId === resolvedPerson.id
        )
      );
    return {
      id: resolvedPerson.id,
      name: resolvedPerson.name,
      isSelf,
      isDelegatedFamily: isDelegated,
    };
  }

  const delegatedMatch = resolveDelegatedFamilyTarget(
    rawText,
    personNameSlot,
    userContext.familyDelegators
  );
  if (delegatedMatch) {
    return {
      id: delegatedMatch.delegatorPublisherId,
      name: delegatedMatch.delegatorName,
      isSelf: false,
      isDelegatedFamily: true,
    };
  }

  if (mentionsSelf(rawText) && userContext.publisherId) {
    return {
      id: userContext.publisherId,
      name: userContext.publisherName || undefined,
      isSelf: true,
    };
  }

  const fallbackId = context.lastPersonId || userContext.publisherId || undefined;
  const fallbackName = context.lastPersonId
    ? context.lastPersonName
    : userContext.publisherName || undefined;

  return {
    id: fallbackId,
    name: fallbackName,
    isSelf: Boolean(userContext.publisherId && fallbackId === userContext.publisherId),
  };
}

const PART_TYPE_SYNONYMS: Record<string, string[]> = {
  bible_reading: ['leitura da biblia', 'leitura biblica', 'leitura'],
  spiritual_gems: ['joias espirituais', 'joias'],
  treasures_talk: ['tesouros da palavra', 'tesouros'],
  starting_conversations: ['iniciando conversas', 'primeira conversa', 'iniciando'],
  following_up: ['cultivando o interesse', 'revisita', 'cultivando'],
  making_disciples: ['fazendo discipulos', 'discipulos'],
  explaining_beliefs: ['explicando suas crencas', 'explicando crencas', 'crencas'],
  student_demo: ['demonstracao', 'iniciando', 'cultivando', 'discipulos'],
  student_talk: ['discurso de estudante', 'discurso'],
  living_part: ['nossa vida crista', 'vida crista'],
  local_needs: ['necessidades locais', 'necessidades'],
  cbs: ['estudo biblico de congregacao', 'estudo biblico', 'ebc', 'dirigente'],
  cbs_reader: ['leitor do ebc', 'leitor'],
  watchtower_reader: ['leitor de a sentinela', 'sentinela'],
  watchtower_conductor: ['dirigente de a sentinela', 'sentinela'],
  chairman: ['presidente', 'presidencia'],
  prayer: ['oracao'],
  attendant: ['indicador', 'indicadores'],
  av_audio: ['audio', 'video', 'som', 'microfone'],
  ajudante: ['ajudante'],
};

function matchesPartFilter(partText: string, partType: string): boolean {
  const hay = normText(partText);
  const key = normText(partType);
  if (!key) return true;
  if (hay.includes(key)) return true;
  const aliases = PART_TYPE_SYNONYMS[key];
  if (!aliases) return false;
  return aliases.some((alias) => hay.includes(alias));
}

const MONTH_NAME_TO_NUM: Record<string, string> = {
  janeiro: '01',
  fevereiro: '02',
  marco: '03',
  abril: '04',
  maio: '05',
  junho: '06',
  julho: '07',
  agosto: '08',
  setembro: '09',
  outubro: '10',
  novembro: '11',
  dezembro: '12',
};

function matchesMonthFilter(dateStr: string, monthSlot?: string): boolean {
  if (!monthSlot) return true;
  const now = new Date();
  let targetMm = MONTH_NAME_TO_NUM[normText(monthSlot)];
  let targetYear: number | undefined;

  if (monthSlot === 'current-month') {
    targetMm = String(now.getMonth() + 1).padStart(2, '0');
    targetYear = now.getFullYear();
  } else if (monthSlot === 'next-month') {
    const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    targetMm = String(next.getMonth() + 1).padStart(2, '0');
    targetYear = next.getFullYear();
  } else if (monthSlot === 'previous-month') {
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    targetMm = String(prev.getMonth() + 1).padStart(2, '0');
    targetYear = prev.getFullYear();
  }

  if (!targetMm) return true;
  if (targetYear !== undefined) {
    return dateStr.startsWith(`${targetYear}-${targetMm}-`);
  }
  return dateStr.includes(`-${targetMm}-`);
}

function isFollowUpEllipsis(rawText: string, slots: ParsedSlots): boolean {
  const norm = normText(rawText);
  if (!norm) return false;
  if (
    Boolean(slots.weekId || slots.month || slots.tense || slots.personName || slots.partType) &&
    !/\b(o que e|o que significa|como funciona|regra|invariante|organizados|wol)\b/.test(norm)
  ) {
    return true;
  }
  if (/^e\s+/.test(norm) && norm.length <= 48) {
    return true;
  }
  return false;
}

function resolveConversationalEllipsis(
  rawNlu: NLUResolution,
  context: ConversaContextState
): NLUResolution {
  const norm = normText(rawNlu.rawText);
  const slots: ParsedSlots = { ...rawNlu.slots };

  // 1. Resolução anafórica de pronomes de 3ª pessoa ("ele", "ela", "dele", "dela")
  if (
    !slots.personName &&
    context.lastPersonName &&
    /\b(ele|ela|dele|dela|nele|nela|desse irmao|dessa irma)\b/.test(norm)
  ) {
    slots.personName = context.lastPersonName;
  }

  // 2. Pergunta anafórica sobre o tema/documento/parte anterior ("o que é isso?", "explica melhor")
  if (
    !rawNlu.intentId &&
    /\b(o que e isso|como funciona isso|explica(?:r)? isso|o que significa isso|explica melhor)\b/.test(norm)
  ) {
    const topicHint = context.lastPartType || context.lastDocumentKind;
    if (topicHint) {
      return {
        ...rawNlu,
        intentId: 'explain-engine-rules',
        slots: { ...slots, ruleId: topicHint },
        confidence: 0.85,
        rawText: `${rawNlu.rawText} (${humanizePartTypeForLayperson(topicHint)})`,
      };
    }
  }

  // 3. Subentender ausência de substantivos / continuação implícita do turno anterior
  if (!rawNlu.intentId && context.lastIntentId && isFollowUpEllipsis(rawNlu.rawText, slots)) {
    let inheritedIntent = context.lastIntentId;

    // Alternância automática passado <-> futuro sobre partes/designações
    if (inheritedIntent === 'query-my-assignments' && slots.tense === 'past') {
      inheritedIntent = 'query-last-participation';
    } else if (
      inheritedIntent === 'query-last-participation' &&
      (slots.tense === 'future' ||
        slots.tense === 'present' ||
        slots.weekId === 'next-week' ||
        slots.weekId === 'current-week')
    ) {
      inheritedIntent = 'query-my-assignments';
    }

    // Subentender parte se usuário mudou apenas a pessoa ou a semana ("e o João?", "e na próxima?")
    if (
      !slots.partType &&
      context.lastPartType &&
      ['query-my-assignments', 'query-week-assignments', 'query-last-participation', 'query-eligibility'].includes(
        inheritedIntent
      )
    ) {
      slots.partType = context.lastPartType;
    }

    return {
      ...rawNlu,
      intentId: inheritedIntent,
      slots,
      confidence: Math.max(rawNlu.confidence, 0.82),
    };
  }

  return {
    ...rawNlu,
    slots,
  };
}

export async function planTurn(
  rawNlu: NLUResolution | L0ParseResult,
  context: ConversaContextState,
  gate: PermissionGate,
  allPublishers: Publisher[],
  availableWeeks: string[],
  userContext: PlanUserContext = {},
  ports: CardPlannerPorts = {}
): Promise<PlannedTurnResult> {
  const messageId = `msg_${Date.now()}`;
  const now = Date.now();
  const actions = ports.actions || actionPort;
  const queries = ports.queries || queryPort;
  const documents = ports.documents || documentPort;
  const normalizedNlu: NLUResolution = 'layer' in rawNlu
    ? rawNlu
    : {
        intentId: rawNlu.intentId,
        slots: rawNlu.slots,
        confidence: rawNlu.confidence,
        layer: rawNlu.resolvedBy,
        rawText: rawNlu.rawText,
      };
  const nlu =
    !context.activeDisambiguation && !context.pendingAction
      ? resolveConversationalEllipsis(normalizedNlu, context)
      : normalizedNlu;

  // 1. Resposta a Clarificação Numérica Ativa (0-based via L0 ou clique no card)
  if (context.activeDisambiguation && nlu.slots.choiceIndex !== undefined) {
    const idx = nlu.slots.choiceIndex;
    const chosen = context.activeDisambiguation.candidates[idx];
    if (chosen) {
      const intentId = context.activeDisambiguation.intentId;
      const updatedContext: ConversaContextState = {
        ...context,
        activeDisambiguation: undefined,
        lastPersonId: chosen.id,
        lastPersonName: chosen.label,
      };

      const resolvedSlots: InternalSlots = {
        ...context.activeDisambiguation.pendingSlots,
        personName: chosen.label,
        chosenPublisherId: chosen.id,
      };

      return planTurn(
        {
          intentId,
          slots: resolvedSlots,
          confidence: 1.0,
          layer: 'l0-grammar',
          rawText: chosen.label,
        },
        updatedContext,
        gate,
        allPublishers,
        availableWeeks,
        userContext,
        ports
      );
    }
  }

  // Cancelamento de Clarificação Ativa via "não" / "cancelar"
  if (context.activeDisambiguation && nlu.slots.confirmation === 'no') {
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: 'Seleção cancelada. Em que mais posso ajudar?',
        timestamp: now,
      },
      updatedContext: { ...context, activeDisambiguation: undefined },
      spokenText: 'Seleção cancelada.',
    };
  }

  // 2. Confirmação / Cancelamento de Ação Pendente
  if (context.pendingAction && nlu.slots.confirmation) {
    const action = context.pendingAction;
    const updatedContext: ConversaContextState = { ...context, pendingAction: undefined };

    if (nlu.slots.confirmation === 'yes') {
      let execResult: ActionExecutionResult | null = null;

      if (action.intentId === 'register-absence') {
        const personId = String(action.params.personId || '');
        const startDate = String(action.params.startDate || '');
        const endDate = action.params.endDate ? String(action.params.endDate) : undefined;
        const reason = action.params.reason ? String(action.params.reason) : undefined;

        if (!personId) {
          execResult = {
            success: false,
            actionType: 'UPDATE_AVAILABILITY',
            message: 'Não consegui identificar o publicador para registrar a ausência. Informe o nome completo ou vincule seu perfil.',
          };
        } else {
          execResult = await actions.registerAbsence(
            personId,
            startDate,
            endDate,
            reason,
            userContext.publisherName || 'Conversa IA'
          );
        }
      } else if (action.intentId === 'approve-week-proposal') {
        const weekId = String(action.params.weekId || '');
        if (!weekId) {
          execResult = {
            success: false,
            actionType: 'APPROVE_PROPOSAL',
            message: 'Semana não identificada para aprovação.',
          };
        } else {
          execResult = await actions.approveWeekProposal(
            weekId,
            userContext.publisherId || userContext.publisherName || 'conversa-ia'
          );
        }
      } else if (action.intentId === 'confirm-my-assignment') {
        const targetPubId = String(action.params.publisherId || '');
        const partId = String(action.params.partId || '');
        if (targetPubId && userContext.publisherId && targetPubId !== userContext.publisherId) {
          const baseActor = buildActorContextFromGate(gate, userContext.publisherId);
          const delegatedIds = new Set(
            (userContext.familyDelegators || [])
              .filter((d) => d.isActive && d.canConfirmAssignments)
              .map((d) => d.delegatorPublisherId)
          );
          const davRes = await runSelfConfirmOrRefuseAssignment(
            { partId, publisherId: targetPubId, response: 'confirmed' },
            { ...baseActor, delegatedPublisherIds: delegatedIds },
            { shell: 'conversa', confirmed: true, target: { targetPublisherId: targetPubId } }
          );
          const davMsg =
            davRes.ok && davRes.data && typeof davRes.data.message === 'string' && davRes.data.message
              ? davRes.data.message
              : davRes.ok
              ? 'Designação do familiar confirmada com sucesso!'
              : davRes.error || 'Não foi possível confirmar a designação do familiar.';
          execResult = {
            success: davRes.ok,
            actionType: 'CONFIRM_ASSIGNMENT',
            message: davMsg,
          };
        } else {
          const fn = actions.confirmAssignment || actionPort.confirmAssignment;
          execResult = await fn(partId, targetPubId);
        }
      } else if (action.intentId === 'refuse-my-assignment') {
        const targetPubId = String(action.params.publisherId || '');
        const partId = String(action.params.partId || '');
        const reason = action.params.reason ? String(action.params.reason) : undefined;
        if (targetPubId && userContext.publisherId && targetPubId !== userContext.publisherId) {
          const baseActor = buildActorContextFromGate(gate, userContext.publisherId);
          const delegatedIds = new Set(
            (userContext.familyDelegators || [])
              .filter((d) => d.isActive && d.canConfirmAssignments)
              .map((d) => d.delegatorPublisherId)
          );
          const davRes = await runSelfConfirmOrRefuseAssignment(
            { partId, publisherId: targetPubId, response: 'refused', reason },
            { ...baseActor, delegatedPublisherIds: delegatedIds },
            { shell: 'conversa', confirmed: true, target: { targetPublisherId: targetPubId } }
          );
          const davMsg =
            davRes.ok && davRes.data && typeof davRes.data.message === 'string' && davRes.data.message
              ? davRes.data.message
              : davRes.ok
              ? 'Recusa do familiar registrada com sucesso.'
              : davRes.error || 'Não foi possível registrar a recusa do familiar.';
          execResult = {
            success: davRes.ok,
            actionType: 'REFUSE_ASSIGNMENT',
            message: davMsg,
          };
        } else {
          const fn = actions.refuseAssignment || actionPort.refuseAssignment;
          execResult = await fn(partId, targetPubId, reason);
        }
      } else if (action.intentId === 'confirm-support-slot') {
        const confirmFn = ports.schedules?.confirmSupportSlot || schedulesPort.confirmSupportSlot;
        const targetPubId = String(action.params.assigneePublisherId || userContext.publisherId || '');
        const baseActor = buildActorContextFromGate(gate, userContext.publisherId);
        const delegatedIds = new Set(
          (userContext.familyDelegators || [])
            .filter((d) => d.isActive && d.canConfirmAssignments)
            .map((d) => d.delegatorPublisherId)
        );
        const res = confirmFn
          ? await confirmFn(
              {
                slotId: String(action.params.slotId || ''),
                accept: true,
                assigneePublisherId: targetPubId || null,
              },
              { ...baseActor, delegatedPublisherIds: delegatedIds }
            )
          : { ok: false, error: 'Confirmação de escala de apoio indisponível.' };
        execResult = {
          success: res.ok,
          actionType: 'CONFIRM_ASSIGNMENT',
          message: res.ok
            ? res.message || 'Escala de apoio confirmada com sucesso!'
            : res.error || 'Não foi possível confirmar a escala de apoio.',
        };
      } else if (action.intentId === 'request-fsm-role-inversion') {
        const actor = buildActorContextFromGate(gate, userContext.publisherId);
        const fn = ports.waveF3?.requestFsmRoleInversion || runSelfRequestFsmRoleInversion;
        const invRes = await fn(
          { partId: String(action.params.partId || '') },
          actor,
          {
            shell: 'conversa',
            confirmed: true,
            target: { targetPublisherId: userContext.publisherId ?? null },
          }
        );
        execResult = {
          success: invRes.ok,
          actionType: 'CONFIRM_ASSIGNMENT',
          message:
            invRes.ok && invRes.data
              ? invRes.data.message
              : invRes.error || 'Não foi possível enviar o pedido de inversão.',
        };
      } else if (action.intentId === 'reassign-part-assignee') {
        const fn = actions.assignOrReplacePart || actionPort.assignOrReplacePart;
        const newPubId = String(action.params.newPublisherId || '');
        const newPub = allPublishers.find((p) => p.id === newPubId);
        if (!newPub) {
          execResult = {
            success: false,
            actionType: 'ASSIGN_PART',
            message: 'Publicador substituto não encontrado no cadastro.',
          };
        } else {
          execResult = await fn(
            String(action.params.weekId || ''),
            action.params.partHint ? String(action.params.partHint) : undefined,
            newPub,
            allPublishers,
            action.params.currentAssignee ? String(action.params.currentAssignee) : undefined,
            true
          );
        }
      } else if (action.intentId === 'reject-part-proposal') {
        const fn = actions.rejectPartProposal || actionPort.rejectPartProposal;
        execResult = await fn(
          String(action.params.weekId || ''),
          action.params.partHint ? String(action.params.partHint) : undefined,
          action.params.currentAssignee ? String(action.params.currentAssignee) : undefined,
          action.params.reason ? String(action.params.reason) : undefined
        );
      } else if (action.intentId === 'generate-week') {
        const fn = actions.generateWeekDesignations || actionPort.generateWeekDesignations;
        execResult = await fn(String(action.params.weekId || ''), allPublishers);
      } else if (action.intentId === 'clear-week') {
        const fn = actions.clearWeekDesignations || actionPort.clearWeekDesignations;
        execResult = await fn(String(action.params.weekId || ''));
      } else if (action.intentId === 'complete-part') {
        const fn = actions.completeWeekOrPart || actionPort.completeWeekOrPart;
        execResult = await fn(
          String(action.params.weekId || ''),
          action.params.partHint ? String(action.params.partHint) : undefined
        );
      } else if (action.intentId === 'undo-last-action') {
        const fn = actions.undoLastAction || actionPort.undoLastAction;
        execResult = await fn();
      } else if (action.intentId === 'manage-local-needs') {
        const fn = actions.addLocalNeedToQueue || actionPort.addLocalNeedToQueue;
        execResult = await fn(
          String(action.params.theme || ''),
          String(action.params.assigneeName || 'A definir'),
          action.params.weekId ? String(action.params.weekId) : null
        );
      } else if (action.intentId === 'directory-set-field-group') {
        const dirPort = ports.directory?.setFieldGroup || directoryPort.setFieldGroup;
        const actor = buildActorContextFromGate(gate, userContext.publisherId);
        execResult = await dirPort(
          String(action.params.publisherId || ''),
          String(action.params.publisherName || ''),
          action.params.fieldGroupName ? String(action.params.fieldGroupName) : null,
          actor
        );
      } else if (action.intentId === 'governance-set-ui-access') {
        const govPort = ports.directory?.setUiAccess || directoryPort.setUiAccess;
        const actor = buildActorContextFromGate(gate, userContext.publisherId);
        execResult = await govPort(
          String(action.params.publisherId || ''),
          String(action.params.publisherName || ''),
          String(action.params.shell || 'conversa') as UiShellKey,
          Boolean(action.params.grant),
          actor
        );
      } else if (action.intentId === 'secretariat-record-attendance') {
        const recFn = ports.secretariat?.recordAttendance || secretariatPort.recordAttendance;
        const actor = buildActorContextFromGate(gate, userContext.publisherId);
        execResult = await recFn(
          {
            meetingDate: String(action.params.meetingDate || new Date().toISOString().slice(0, 10)),
            meetingType: String(action.params.meetingType || 'midweek') as MeetingAttendanceType,
            inPersonCount: Number(action.params.inPersonCount || 0),
            onlineCount: Number(action.params.onlineCount || 0),
          },
          actor
        );
      } else if (action.intentId === 'secretariat-submit-s4') {
        const s4Fn = ports.secretariat?.submitS4 || secretariatPort.submitS4;
        const actor = buildActorContextFromGate(gate, userContext.publisherId);
        execResult = await s4Fn(
          {
            publisherId: String(action.params.publisherId || userContext.publisherId || ''),
            referenceYear: Number(action.params.referenceYear),
            referenceMonth: Number(action.params.referenceMonth),
            hasPreached: Boolean(action.params.hasPreached),
            hours:
              action.params.hours !== undefined && action.params.hours !== null
                ? Number(action.params.hours)
                : null,
            bibleStudies: Number(action.params.bibleStudies || 0),
            isAuxiliaryPioneer: Boolean(action.params.isAuxiliaryPioneer),
          },
          actor
        );
      } else if (action.intentId === 'territory-request') {
        const reqFn = ports.territories?.requestTerritory || territoriesPort.requestTerritory;
        const actor = buildActorContextFromGate(gate, userContext.publisherId);
        execResult = await reqFn(
          {
            territoryId: action.params.territoryId ? String(action.params.territoryId) : null,
            territoryNumber: action.params.territoryNumber ? String(action.params.territoryNumber) : null,
          },
          actor
        );
      } else if (action.intentId === 'territory-return') {
        const retFn = ports.territories?.returnTerritory || territoriesPort.returnTerritory;
        const actor = buildActorContextFromGate(gate, userContext.publisherId);
        execResult = await retFn(
          {
            territoryId: String(action.params.territoryId || ''),
            territoryNumber: String(action.params.territoryNumber || ''),
          },
          actor
        );
      }

      if (!execResult) {
        return {
          message: {
            id: messageId,
            sender: 'assistant',
            text: `Esta operação (${action.title}) requer execução pela tela principal do RVM no momento.`,
            timestamp: now,
            cardType: 'micro-panel',
            cardData: { status: 'error', title: action.title, description: action.description },
          },
          updatedContext,
          spokenText: 'Esta ação deve ser feita pela tela principal do RVM.',
        };
      }

      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: execResult.message,
          timestamp: now,
          cardType: 'micro-panel',
          cardData: {
            status: execResult.success ? 'success' : 'error',
            title: action.title,
            description: execResult.message,
          },
        },
        updatedContext,
        spokenText: execResult.message,
      };
    } else {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: `Operação cancelada. Nenhuma alteração foi realizada.`,
          timestamp: now,
        },
        updatedContext,
        spokenText: 'Operação cancelada.',
      };
    }
  }

  const baseSpecialistCtx: SpecialistContextInput = {
    userContext,
    gate,
    allPublishers,
    availableWeeks,
    lastWeekId: context.lastWeekId,
    lastPersonName: context.lastPersonName,
  };

  // 3. Intenção não reconhecida -> Raciocínio contextual e resposta especialista assistida
  if (!nlu.intentId) {
    const expl = knowledgePort.getExplanation(nlu.rawText, baseSpecialistCtx);
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: expl.summary,
        timestamp: now,
        intentId: expl.found ? 'explain-engine-rules' : undefined,
        cardType: 'explain',
        cardData: expl,
      },
      updatedContext: context,
      spokenText: expl.summary,
    };
  }

  // 4. Verificação de Permissão (PolicyGuard)
  const perm = checkIntentPermission(nlu.intentId, gate, userContext.publisherId);
  if (!perm.allowed) {
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: perm.reason || 'Seu perfil de acesso não tem permissão para visualizar ou executar esta operação.',
        timestamp: now,
      },
      updatedContext: context,
      spokenText: 'Seu perfil não tem permissão para esta ação.',
    };
  }

  // 5. Resolução de Entidades (Pessoa e Semana)
  const chosenId = (nlu.slots as InternalSlots).chosenPublisherId;
  let resolvedPerson: Publisher | undefined;
  let explicitPersonNotFound = false;

  if (chosenId) {
    resolvedPerson = allPublishers.find((p) => p.id === chosenId) || ({
      id: chosenId,
      name: context.lastPersonName || chosenId,
    } as Publisher);
  } else if (nlu.slots.personName) {
    const pRes = resolvePublisher(nlu.slots.personName, allPublishers);
    if (pRes.disambiguationNeeded && pRes.candidates) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: `Encontrei mais de um irmão com o nome "${nlu.slots.personName}". Por favor, toque no irmão desejado:`,
          timestamp: now,
          cardType: 'clarify',
          cardData: {
            title: 'Qual irmão você se refere?',
            candidates: pRes.candidates,
          },
        },
        updatedContext: {
          ...context,
          activeDisambiguation: {
            intentId: nlu.intentId,
            slotName: 'personName',
            candidates: pRes.candidates,
            pendingSlots: nlu.slots,
          },
        },
        spokenText: `Encontrei mais de um publicador com o nome ${nlu.slots.personName}. Escolha uma das opções na tela.`,
      };
    }
    resolvedPerson = pRes.person;
    if (!resolvedPerson) {
      const delegatedFallback = resolveDelegatedFamilyTarget(
        nlu.rawText,
        nlu.slots.personName,
        userContext.familyDelegators
      );
      if (delegatedFallback) {
        resolvedPerson = {
          id: delegatedFallback.delegatorPublisherId,
          name: delegatedFallback.delegatorName,
        } as Publisher;
      } else {
        explicitPersonNotFound = true;
      }
    }
  }

  const weekRes = resolveWeek(nlu.slots.weekId, availableWeeks);
  const explicitWeekId = nlu.slots.weekId ? weekRes.weekId : undefined;
  const targetWeekId = weekRes.weekId || context.lastWeekId;

  const isSelfUtterance = mentionsSelf(nlu.rawText);

  // Atualizar contexto conversacional contínuo (suporta elipses, tempo verbal e pronomes)
  const updatedContext: ConversaContextState = {
    ...context,
    lastPersonId:
      resolvedPerson?.id ||
      (isSelfUtterance ? userContext.publisherId || undefined : context.lastPersonId),
    lastPersonName:
      resolvedPerson?.name ||
      (isSelfUtterance ? userContext.publisherName || undefined : context.lastPersonName),
    lastWeekId: targetWeekId,
    lastMonth: nlu.slots.month || context.lastMonth,
    lastIntentId: nlu.intentId || context.lastIntentId,
    lastPartType: nlu.slots.partType || context.lastPartType,
    lastTimeFrame: nlu.slots.tense || context.lastTimeFrame,
    lastDocumentKind:
      nlu.intentId === 'view-s89'
        ? 's89'
        : nlu.intentId === 'view-s140'
        ? 's140'
        : nlu.intentId === 'view-s4'
        ? 's4'
        : nlu.intentId === 'view-s1-consolidation'
        ? 's1'
        : context.lastDocumentKind,
    activeDisambiguation: undefined,
  };

  if (explicitPersonNotFound && nlu.slots.personName) {
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: `Não encontrei o publicador "${nlu.slots.personName}" no seu escopo de visualização.`,
        timestamp: now,
        intentId: nlu.intentId,
      },
      updatedContext,
      spokenText: `Não encontrei o publicador ${nlu.slots.personName}.`,
    };
  }

  // 6. Roteamento por Categoria de Intenção

  // A. EXPLICAÇÕES
  const turnSpecialistCtx: SpecialistContextInput = {
    userContext,
    gate,
    allPublishers,
    availableWeeks,
    lastWeekId: targetWeekId,
    lastPersonName: resolvedPerson?.name || context.lastPersonName,
  };

  if (nlu.intentId === 'control-voice-mode') {
    const cmd = nlu.slots.voiceCommand || 'resume-all';
    let nextVoiceActive = context.voiceActive;
    let nextTts = context.ttsEnabled ?? context.voiceActive;
    let nextStt = context.sttEnabled ?? context.voiceActive;
    let text = '';
    let spokenText: string | undefined;

    switch (cmd) {
      case 'pause-all':
        nextVoiceActive = false;
        nextTts = false;
        nextStt = false;
        text =
          'Modo texto ativado: pausei o microfone e a leitura em voz alta. Quando quiser voltar a falar e ouvir, diga ou escreva "ativar voz" ou toque no microfone.';
        spokenText = undefined;
        break;
      case 'pause-listening':
        nextStt = false;
        nextVoiceActive = nextTts;
        text =
          'Escuta por voz (microfone) pausada. Você pode digitar normalmente; para eu voltar a te ouvir, diga ou escreva "voltar a ouvir".';
        spokenText = nextTts ? 'Microfone pausado.' : undefined;
        break;
      case 'pause-speaking':
        nextTts = false;
        nextVoiceActive = nextStt;
        text =
          'Leitura em voz alta pausada. Continuo respondendo por texto e ouvindo se o microfone estiver ativo. Para voltar o áudio, diga ou escreva "voltar a falar".';
        spokenText = undefined;
        break;
      case 'resume-listening':
        nextStt = true;
        nextVoiceActive = true;
        text = 'Microfone ativado novamente. Pode falar sua pergunta.';
        spokenText = nextTts ? 'Microfone ativado. Pode falar.' : undefined;
        break;
      case 'resume-speaking':
        nextTts = true;
        nextVoiceActive = true;
        text = 'Leitura em voz alta ativada novamente.';
        spokenText = 'Leitura em voz alta ativada novamente.';
        break;
      case 'resume-all':
      default:
        nextVoiceActive = true;
        nextTts = true;
        nextStt = true;
        text =
          'Modo voz ativado! Estou priorizando falar e ouvir. Se tocar na caixa de texto, alterno automaticamente para digitação.';
        spokenText = 'Modo voz ativado! Pode falar.';
        break;
    }

    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text,
        timestamp: now,
        intentId: nlu.intentId,
      },
      updatedContext: {
        ...updatedContext,
        voiceActive: nextVoiceActive,
        ttsEnabled: nextTts,
        sttEnabled: nextStt,
      },
      spokenText,
    };
  }

  if (nlu.intentId === 'explain-engine-rules') {
    const isNarrowRule = ['oracao', 'presidente', 'intervalo', 'genero'].includes(nlu.slots.ruleId || '');
    const queryHint = isNarrowRule ? nlu.slots.ruleId! : nlu.rawText || nlu.slots.ruleId || nlu.slots.ruleName || '';
    const expl = knowledgePort.getExplanation(queryHint, turnSpecialistCtx);
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: expl.summary,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'explain',
        cardData: expl,
      },
      updatedContext,
      spokenText: expl.summary,
    };
  }

  if (nlu.intentId === 'explain-ranking') {
    if (availableWeeks.length === 0 && !ports.queries?.explainPartRanking) {
      const expl = knowledgePort.getExplanation(nlu.rawText, turnSpecialistCtx);
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: expl.summary,
          timestamp: now,
          intentId: nlu.intentId,
          cardType: 'explain',
          cardData: expl,
        },
        updatedContext,
        spokenText: expl.summary,
      };
    }

    const rankingFn = queries.explainPartRanking || queryPort.explainPartRanking.bind(queryPort);
    const res = await rankingFn(explicitWeekId || targetWeekId || availableWeeks[0], nlu.slots.partType, resolvedPerson, allPublishers);
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: res.summary,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: res.items.length ? 'micro-panel' : undefined,
        cardData: res.items.length
          ? {
            type: 'info-list',
            title: res.title,
            description: res.summary,
            items: res.items,
          }
          : undefined,
      },
      updatedContext,
      spokenText: res.summary,
    };
  }

  // B. DOCUMENTOS (Carrossel Cronológico)
  if (nlu.intentId === 'view-s140') {
    const items = await documents.getS140ChronologicalList(explicitWeekId, allPublishers);
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: items.length
          ? `Aqui está a programação semanal S-140. Você pode deslizar para navegar pelas semanas em ordem cronológica:`
          : `Nenhuma programação S-140 encontrada para as próximas semanas.`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: items.length ? 'document-carousel' : undefined,
        cardData: items.length
          ? { items, initialFocusId: items.find((i) => i.isInitialFocus)?.id }
          : undefined,
      },
      updatedContext,
      spokenText: items.length
        ? 'Exibindo programação S-140 no carrossel.'
        : 'Nenhuma programação S-140 encontrada.',
    };
  }

  if (nlu.intentId === 'view-s89') {
    const hasExplicitTarget = Boolean(resolvedPerson || mentionsSelf(nlu.rawText));
    const target = hasExplicitTarget
      ? resolveTargetPerson(resolvedPerson, nlu.rawText, context, userContext)
      : {
          id: userContext.publisherId || undefined,
          name: userContext.publisherName || undefined,
          isSelf: Boolean(userContext.publisherId || userContext.publisherName),
        };

    const filterPublisherId =
      resolvedPerson?.id ||
      (mentionsSelf(nlu.rawText)
        ? target.id
        : userContext.isAdmin
          ? undefined
          : target.id);

    const items = await documents.getS89ChronologicalList(
      filterPublisherId,
      explicitWeekId,
      target.isSelf,
      userContext.publisherId,
      userContext.publisherName
    );
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: items.length
          ? `Designações S-89 encontradas em ordem cronológica:`
          : `Nenhuma designação S-89 encontrada para o filtro especificado.`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: items.length ? 'document-carousel' : undefined,
        cardData: items.length ? { items } : undefined,
      },
      updatedContext,
      spokenText: items.length ? 'Exibindo designações S-89.' : 'Nenhuma designação encontrada.',
    };
  }

  if (nlu.intentId === 'view-s4') {
    const target = resolveTargetPerson(resolvedPerson, nlu.rawText, context, userContext);
    const targetName = resolvedPerson?.name || target.name || userContext.publisherName || undefined;
    const loader = documents.getS4ChronologicalList || documentPort.getS4ChronologicalList;
    const items = await loader(targetName, nlu.slots.month);

    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: items.length
          ? `Cartões S-4 de ${items[0].subtitle} em ordem cronológica:`
          : `Nenhum cartão S-4 disponível para visualização com o seu perfil atual.`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: items.length ? 'document-carousel' : undefined,
        cardData: items.length
          ? { items, initialFocusId: items.find((i) => i.isInitialFocus)?.id }
          : undefined,
      },
      updatedContext,
      spokenText: items.length
        ? 'Exibindo cartões S-4 no carrossel.'
        : 'Nenhum cartão S-4 disponível no momento.',
    };
  }

  if (nlu.intentId === 'view-s1-consolidation') {
    const loader = documents.getS1ChronologicalList || documentPort.getS1ChronologicalList;
    const items = await loader(nlu.slots.month);

    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: items.length
          ? `Relatórios mensais consolidados (S-1) em ordem cronológica:`
          : `Nenhuma consolidação mensal S-1 encontrada para o período solicitado.`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: items.length ? 'document-carousel' : undefined,
        cardData: items.length
          ? { items, initialFocusId: items.find((i) => i.isInitialFocus)?.id }
          : undefined,
      },
      updatedContext,
      spokenText: items.length
        ? 'Exibindo consolidação mensal S-1 no carrossel.'
        : 'Nenhuma consolidação S-1 encontrada.',
    };
  }

  if (nlu.intentId === 'proactive-briefing') {
    const target = resolveTargetPerson(resolvedPerson, nlu.rawText, context, userContext);
    const pubId = target.id;
    const pubName = target.name || 'Irmão';
    const assignments = pubId ? await queries.getPublisherAssignments(pubId, pubName, target.isSelf) : [];
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: assignments.length
          ? `Resumo das suas pendências (${pubName}): você tem ${assignments.length} designação(ões) próxima(s).`
          : `Tudo em dia! Você não possui designações pendentes no momento.`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: assignments.length ? 'micro-panel' : undefined,
        cardData: assignments.length
          ? {
            type: 'assignments-list',
            title: `Pendências de ${pubName}`,
            items: assignments,
          }
          : undefined,
      },
      updatedContext,
      spokenText: assignments.length
        ? `Você tem ${assignments.length} designações futuras.`
        : 'Tudo em dia com suas designações.',
    };
  }

  if (nlu.intentId === 'query-sync-status') {
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: 'A sincronização externa local opera de modo independente na estação do operador quando iniciada.',
        timestamp: now,
        intentId: nlu.intentId,
      },
      updatedContext,
      spokenText: 'O serviço de sincronização local opera na estação do operador quando ativo.',
    };
  }

  // C. CONSULTAS (Micro-Painéis)
  if (nlu.intentId === 'query-my-assignments') {
    const target = resolveTargetPerson(resolvedPerson, nlu.rawText, context, userContext);
    if (!target.id) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: 'Para consultar designações, informe o nome do publicador desejado ou vincule seu perfil ao cadastro de publicadores.',
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: 'De qual publicador você deseja consultar as designações?',
      };
    }

    const pubName = target.name || 'Publicador';
    const partLabel = nlu.slots.partType
      ? humanizePartTypeForLayperson(nlu.slots.partType)
      : '';

    // Se a intenção chegou como query-my-assignments mas com tempo verbal PASSADO, redirecionar para histórico
    if (nlu.slots.tense === 'past') {
      const allHistory = await queries.getLastParticipation(target.id, pubName);
      const partHistory = nlu.slots.partType
        ? allHistory.filter((h) =>
            matchesPartFilter(`${h.tipoParte} ${h.tituloParte || ''}`, nlu.slots.partType!)
          )
        : allHistory;
      const periodHistory = partHistory.filter(
        (h) =>
          (!explicitWeekId || h.weekId === explicitWeekId) &&
          matchesMonthFilter(h.weekId, nlu.slots.month)
      );
      const historyItems =
        periodHistory.length > 0
          ? periodHistory
          : (explicitWeekId || nlu.slots.month) && partHistory.length > 0
          ? partHistory
          : periodHistory;
      const pastFallbackUsed =
        (Boolean(explicitWeekId) || Boolean(nlu.slots.month)) &&
        periodHistory.length === 0 &&
        partHistory.length > 0;

      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: pastFallbackUsed
            ? `Não encontrei designação passada de ${pubName} exatamente nesse período, mas estas foram as últimas ${historyItems.length} participação(ões) registrada(s):`
            : historyItems.length
            ? `No passado, encontrei ${historyItems.length} participação(ões) registrada(s) de ${pubName}${partLabel ? ` (${partLabel})` : ''}:`
            : `Não encontrei participações anteriores registradas para ${pubName}${partLabel ? ` em ${partLabel}` : ''}.`,
          timestamp: now,
          intentId: nlu.intentId,
          cardType: historyItems.length ? 'micro-panel' : undefined,
          cardData: historyItems.length
            ? {
                type: 'assignments-list',
                title: `Histórico passado de ${pubName}`,
                items: historyItems,
              }
            : undefined,
        },
        updatedContext: {
          ...updatedContext,
          lastIntentId: 'query-last-participation',
          lastTimeFrame: 'past',
        },
        spokenText: historyItems.length
          ? `${pubName} participou por último na semana de ${formatDateBr(historyItems[0].weekId)}.`
          : `Sem participações anteriores registradas para ${pubName}.`,
      };
    }

    const allAssignments = await queries.getPublisherAssignments(target.id, pubName, target.isSelf);
    const partMatched = nlu.slots.partType
      ? allAssignments.filter((a) =>
          matchesPartFilter(`${a.tipoParte} ${a.tituloParte || ''}`, nlu.slots.partType!)
        )
      : allAssignments;
    const weekMatched = explicitWeekId
      ? partMatched.filter((a) => a.weekId === explicitWeekId)
      : partMatched;
    const monthMatched = nlu.slots.month
      ? weekMatched.filter((a) => matchesMonthFilter(a.weekId, nlu.slots.month))
      : weekMatched;

    const requestedWeekEmptyFallback =
      Boolean(explicitWeekId) && monthMatched.length === 0 && partMatched.length > 0;
    const requestedMonthEmptyFallback =
      !explicitWeekId && Boolean(nlu.slots.month) && monthMatched.length === 0 && partMatched.length > 0;
    const assignments =
      monthMatched.length > 0
        ? monthMatched
        : requestedWeekEmptyFallback || requestedMonthEmptyFallback
        ? partMatched
        : monthMatched;

    const delegatedMatch = resolveDelegatedFamilyTarget(
      nlu.rawText,
      nlu.slots.personName,
      userContext.familyDelegators
    );
    const actingForFamily = Boolean(
      delegatedMatch && delegatedMatch.delegatorPublisherId === target.id && !target.isSelf
    );
    const sortedAssignments = [...assignments].sort((a, b) =>
      String(a.dateStr || a.weekId || '').localeCompare(String(b.dateStr || b.weekId || ''))
    );

    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: requestedWeekEmptyFallback
          ? `${pubName} não tem designação na semana de ${formatDateBr(explicitWeekId!)}${partLabel ? ` para ${partLabel}` : ''}, mas encontrei ${sortedAssignments.length} designação(ões) futura(s):`
          : requestedMonthEmptyFallback
          ? `${pubName} não tem designação no mês informado${partLabel ? ` para ${partLabel}` : ''}, mas encontrei ${sortedAssignments.length} designação(ões) futura(s):`
          : sortedAssignments.length
          ? `Encontrei ${sortedAssignments.length} designação(ões)${partLabel ? ` (${partLabel})` : ''} para ${pubName}:`
          : `${pubName} não possui designações futuras${partLabel ? ` para "${partLabel}"` : ''} registradas no momento.`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: sortedAssignments.length ? 'micro-panel' : undefined,
        cardData: sortedAssignments.length
          ? {
            type: 'assignments-list',
            title: `Designações de ${pubName}`,
            subtitle: actingForFamily ? buildFamilyActingBadge(pubName) : undefined,
            items: sortedAssignments,
          }
          : undefined,
      },
      updatedContext,
      spokenText: requestedWeekEmptyFallback
        ? `${pubName} não tem parte na semana de ${formatDateBr(explicitWeekId!)}, mas tem ${sortedAssignments.length} em semanas próximas.`
        : sortedAssignments.length
        ? `${pubName} tem ${sortedAssignments.length} designações futuras.`
        : `${pubName} não tem designações futuras no momento.`,
    };
  }

  if (nlu.intentId === 'query-last-participation') {
    const target = resolveTargetPerson(resolvedPerson, nlu.rawText, context, userContext);
    if (!target.id) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: 'Informe de qual publicador você deseja consultar o histórico recente.',
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: 'De qual publicador você deseja consultar o histórico?',
      };
    }

    const pubName = target.name || 'Publicador';
    const partLabel = nlu.slots.partType
      ? humanizePartTypeForLayperson(nlu.slots.partType)
      : '';
    const allHistory = await queries.getLastParticipation(target.id, pubName);
    const partFiltered = nlu.slots.partType
      ? allHistory.filter((h) =>
          matchesPartFilter(`${h.tipoParte} ${h.tituloParte || ''}`, nlu.slots.partType!)
        )
      : allHistory;
    const periodFiltered = partFiltered.filter(
      (h) =>
        (!explicitWeekId || h.weekId === explicitWeekId) &&
        matchesMonthFilter(h.weekId, nlu.slots.month)
    );
    const fallbackToRecent =
      (Boolean(explicitWeekId) || Boolean(nlu.slots.month)) &&
      periodFiltered.length === 0 &&
      partFiltered.length > 0;
    const history = periodFiltered.length > 0 ? periodFiltered : fallbackToRecent ? partFiltered : periodFiltered;

    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: fallbackToRecent
          ? `Não encontrei participação de ${pubName} nesse período específico, mas estas foram as últimas ${history.length} registrada(s):`
          : history.length
          ? `No passado, última(s) ${history.length} participação(ões) registrada(s) de ${pubName}${partLabel ? ` (${partLabel})` : ''}:`
          : `Não encontrei participações anteriores registradas para ${pubName}${partLabel ? ` em ${partLabel}` : ''}.`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: history.length ? 'micro-panel' : undefined,
        cardData: history.length
          ? {
            type: 'assignments-list',
            title: `Histórico de ${pubName}`,
            items: history,
          }
          : undefined,
      },
      updatedContext,
      spokenText: history.length
        ? `${pubName} participou por último na semana de ${formatDateBr(history[0].weekId)}.`
        : `Sem participações anteriores registradas para ${pubName}.`,
    };
  }

  if (nlu.intentId === 'query-week-assignments') {
    const weekId = targetWeekId || availableWeeks[0];
    if (!weekId) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: 'Nenhuma semana cadastrada foi encontrada para consulta.',
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: 'Nenhuma semana disponível para consulta.',
      };
    }

    const currentMonday = getCurrentWeekMondayIso();
    const weekTenseLabel =
      weekId < currentMonday
        ? 'semana passada'
        : weekId === currentMonday
        ? 'esta semana'
        : 'semana futura';

    const allParts = await queries.getWeekParts(weekId);
    const partLabel = nlu.slots.partType
      ? humanizePartTypeForLayperson(nlu.slots.partType)
      : '';
    const filteredParts = nlu.slots.partType
      ? allParts.filter((p) =>
          matchesPartFilter(`${p.tipoParte} ${p.tituloParte || ''} ${p.modalidade || ''}`, nlu.slots.partType!)
        )
      : allParts;
    const parts = filteredParts.length ? filteredParts : allParts;
    const weekBr = formatDateBr(weekId);
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: parts.length
          ? `Designações da semana de ${weekBr} (${weekTenseLabel}${partLabel ? ` • ${partLabel}` : ''}):`
          : `Nenhuma parte encontrada para a semana de ${weekBr} (${weekTenseLabel}).`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: parts.length ? 'micro-panel' : undefined,
        cardData: parts.length
          ? {
            type: 'week-parts-list',
            title: `Semana de ${weekBr} (${weekTenseLabel})`,
            items: parts,
          }
          : undefined,
      },
      updatedContext,
      spokenText: parts.length
        ? `Exibindo ${parts.length} partes de ${weekTenseLabel}, semana de ${weekBr}.`
        : `Nenhuma parte encontrada para ${weekBr}.`,
    };
  }

  if (nlu.intentId === 'query-eligibility') {
    const target = resolveTargetPerson(resolvedPerson, nlu.rawText, context, userContext);
    const pub = target.id ? allPublishers.find((p) => p.id === target.id) : undefined;
    if (!pub) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: 'Informe de qual publicador você deseja verificar a elegibilidade (ex: "o irmão Carlos pode fazer leitura?").',
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: 'De qual publicador você deseja verificar a elegibilidade?',
      };
    }

    const eligFn = queries.checkPublisherEligibility || queryPort.checkPublisherEligibility.bind(queryPort);
    const res = await eligFn(pub, nlu.slots.partType, explicitWeekId || availableWeeks[0], allPublishers);
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: res.summary,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'info-list',
          title: res.title,
          description: res.summary,
          items: res.items,
        },
      },
      updatedContext,
      spokenText: res.summary,
    };
  }

  if (nlu.intentId === 'query-publisher-profile') {
    const target = resolveTargetPerson(resolvedPerson, nlu.rawText, context, userContext);
    const pub = target.id ? allPublishers.find((p) => p.id === target.id) : undefined;
    if (!pub) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: 'Informe o nome do publicador ou vincule seu perfil para consultar os privilégios e dados cadastrais.',
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: 'De qual publicador você deseja consultar o perfil?',
      };
    }

    const scope = typeof gate.getPublisherScope === 'function' ? gate.getPublisherScope() : undefined;
    const canSeeSensitive = Boolean(userContext.isAdmin || target.isSelf || scope?.canSeeSensitiveData);

    if (nlu.slots.filter === 'contact_info' && !canSeeSensitive) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: `Por motivos de privacidade e proteção de dados (LGPD/PII), informações de contato pessoal de outros publicadores não podem ser visualizadas com o seu perfil de acesso. Na escala pública, os dados teocráticos do publicador permanecem ativos.`,
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: 'Dados de contato pessoal estão protegidos por política de privacidade.',
      };
    }

    const profileFn = queries.getPublisherProfileSummary || queryPort.getPublisherProfileSummary.bind(queryPort);
    const res = profileFn(pub, canSeeSensitive);

    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: res.summary,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'info-list',
          title: res.title,
          description: res.summary,
          items: res.items,
        },
      },
      updatedContext,
      spokenText: res.summary,
    };
  }

  if (nlu.intentId === 'query-publisher-list') {
    const listFn = queries.getPublisherListSummary || queryPort.getPublisherListSummary.bind(queryPort);
    const res = listFn(allPublishers, nlu.slots.filter);
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: res.summary,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'info-list',
          title: res.title,
          description: res.summary,
          items: res.items,
        },
      },
      updatedContext,
      spokenText: res.summary,
    };
  }

  if (nlu.intentId === 'query-analytics') {
    const analyticsFn = queries.getAnalyticsSummary || queryPort.getAnalyticsSummary.bind(queryPort);
    const res = await analyticsFn(allPublishers, nlu.rawText);
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: res.summary,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'info-list',
          title: res.title,
          description: res.summary,
          items: res.items,
        },
      },
      updatedContext,
      spokenText: res.summary,
    };
  }

  if (nlu.intentId === 'query-vacant-parts') {
    // A consulta da proxima semana exige a semana civil exata, nao a
    // proxima entrada importada nem um fallback para a ultima semana.
    let vacantWeekId = targetWeekId;
    if (nlu.slots.weekId === 'next-week') {
      const nextMonday = new Date(getCurrentWeekMondayIso() + 'T00:00:00Z');
      nextMonday.setUTCDate(nextMonday.getUTCDate() + 7);
      vacantWeekId = nextMonday.toISOString().slice(0, 10);
      if (!availableWeeks.includes(vacantWeekId)) {
        const text = 'A programação da próxima semana (' + formatDateBr(vacantWeekId) + ') ainda não está disponível.';
        return {
          message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId },
          updatedContext: { ...updatedContext, lastWeekId: context.lastWeekId },
          spokenText: text,
        };
      }
    }
    let vacant: Awaited<ReturnType<typeof queries.getVacantParts>>;
    try {
      vacant = await queries.getVacantParts(vacantWeekId);
    } catch {
      const text = 'Não consegui consultar as partes vagas. Tente novamente.';
      return {
        message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId },
        updatedContext: { ...updatedContext, lastWeekId: vacantWeekId },
        spokenText: text,
      };
    }
    const noVacancies = vacantWeekId
      ? 'Não encontrei partes designáveis vagas ou pendentes na semana de ' + formatDateBr(vacantWeekId) + '.'
      : 'Não encontrei partes designáveis vagas ou pendentes.';
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: vacant.length
          ? `Encontrei ${vacant.length} parte(s) pendente(s) ou vaga(s):`
          : noVacancies,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: vacant.length ? 'micro-panel' : undefined,
        cardData: vacant.length
          ? {
            type: 'vacant-parts-list',
            title: 'Partes Vagas / Pendentes',
            items: vacant,
          }
          : undefined,
      },
      updatedContext: { ...updatedContext, lastWeekId: vacantWeekId },
      spokenText: vacant.length ? `Existem ${vacant.length} partes vagas.` : noVacancies,
    };
  }

  if (nlu.intentId === 'query-pending-weeks') {
    const pendingWeeks = await queries.getPendingWeeks();
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: pendingWeeks.length
          ? `Encontrei ${pendingWeeks.length} semana(s) futura(s) pendente(s) de aprovação ou publicação:`
          : 'Nenhuma semana futura está pendente de publicação no momento.',
        timestamp: now,
        intentId: nlu.intentId,
        cardType: pendingWeeks.length ? 'micro-panel' : undefined,
        cardData: pendingWeeks.length
          ? {
            type: 'pending-weeks-list',
            title: 'Semanas Pendentes',
            items: pendingWeeks.map((weekId) => ({ weekId })),
          }
          : undefined,
      },
      updatedContext,
      spokenText: pendingWeeks.length
        ? `Há ${pendingWeeks.length} semanas pendentes.`
        : 'Nenhuma semana pendente no momento.',
    };
  }

  // D. ESCRITAS COM PRÉVIA OBRIGATÓRIA
  if (nlu.intentId === 'register-absence') {
    const target = resolveTargetPerson(resolvedPerson, nlu.rawText, context, userContext);
    if (!target.id) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: 'Não consegui identificar para qual publicador registrar a ausência. Informe o nome completo ou vincule seu perfil.',
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: 'Informe para qual publicador registrar a ausência.',
      };
    }

    const startDate = nlu.slots.startDate;
    const endDate = nlu.slots.endDate;
    const expandedDates = startDate ? expandAbsenceDateRange(startDate, endDate) : [];
    if (!startDate || !expandedDates.length) {
      const invalidMsg = startDate
        ? `A data ou o intervalo informado (${formatDateBr(startDate)}${endDate ? ` até ${formatDateBr(endDate)}` : ''}) não é válido no calendário ou tem data final anterior à inicial. Informe datas válidas (ex.: "vou viajar de 18/05/2027 a 25/05/2027").`
        : `Informe o período exato da ausência (ex.: "vou viajar de 18/11 a 25/11") para registrar na disponibilidade de ${target.name || 'seu perfil'}.`;
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: invalidMsg,
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: startDate
          ? 'A data ou o intervalo informado não é válido. Por favor, verifique as datas.'
          : 'Informe a data inicial e final da ausência.',
      };
    }

    const personName = target.name || 'Você';
    const startBr = formatDateBr(startDate);
    const endBr = endDate ? formatDateBr(endDate) : undefined;
    const rangeLabel = endBr && endBr !== startBr ? `${startBr} a ${endBr}` : startBr;
    const expandedBr = expandedDates.map(formatDateBr);

    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: `Deseja registrar indisponibilidade para ${personName} (${expandedBr.length} data(s): ${expandedBr.join(', ')})?`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'action-preview',
        cardData: {
          title: 'Confirmar Registro de Ausência',
          description: `Período: ${rangeLabel} (${expandedBr.length} dia(s)) para ${personName}.`,
          requiresConfirmation: true,
          actionType: 'UPDATE_AVAILABILITY',
        },
      },
      updatedContext: {
        ...updatedContext,
        pendingAction: {
          intentId: nlu.intentId,
          title: 'Registro de Ausência',
          description: `${rangeLabel} (${personName})`,
          params: {
            personId: target.id,
            startDate,
            endDate,
            reason: nlu.slots.reason,
          },
          requiresConfirmation: true,
        },
      },
      spokenText: `Confirmar registro de ausência para ${personName}?`,
    };
  }

  if (nlu.intentId === 'approve-week-proposal') {
    const weekId = targetWeekId || availableWeeks[0];
    if (!weekId) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: 'Não consegui identificar qual semana aprovar. Informe a data da semana (ex: "aprovar semana de 24/11").',
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: 'Informe qual semana deseja aprovar.',
      };
    }

    const weekBr = formatDateBr(weekId);
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: `Deseja aprovar as propostas pendentes da semana de ${weekBr}?`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'action-preview',
        cardData: {
          title: 'Aprovar Proposta da Semana',
          description: `As partes em PROPOSTA na semana de ${weekBr} passarão para DESIGNADA.`,
          requiresConfirmation: true,
          actionType: 'APPROVE_PROPOSAL',
        },
      },
      updatedContext: {
        ...updatedContext,
        pendingAction: {
          intentId: nlu.intentId,
          title: `Aprovar Semana ${weekBr}`,
          description: `Propostas da semana de ${weekBr} -> DESIGNADA`,
          params: { weekId },
          requiresConfirmation: true,
        },
      },
      spokenText: `Confirmar aprovação da semana de ${weekBr}?`,
    };
  }

  if (nlu.intentId === 'confirm-my-assignment' || nlu.intentId === 'refuse-my-assignment') {
    const isConfirm = nlu.intentId === 'confirm-my-assignment';
    if (!userContext.publisherId) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: 'Vincule seu perfil de publicador no portal para confirmar ou recusar suas próprias designações.',
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: 'Vincule seu perfil de publicador primeiro.',
      };
    }

    const upcoming = await queries.getPublisherAssignments(userContext.publisherId, userContext.publisherName || 'Publicador', true);
    const publishedUpcoming = upcoming.filter((a) => !isProposalAssignmentStatus(a.status));
    const partHint = nlu.slots.partType ? normText(nlu.slots.partType) : '';
    const candidate =
      publishedUpcoming.find(
        (a) =>
          (!explicitWeekId || a.weekId === explicitWeekId) &&
          (!partHint || normText(`${a.tipoParte} ${a.tituloParte || ''}`).includes(partHint)) &&
          (!isConfirm || a.portalResponse !== 'confirmed')
      ) || publishedUpcoming[0];

    if (!candidate) {
      const onlyProposals = upcoming.length > 0 && publishedUpcoming.length === 0;
      const text = onlyProposals
        ? 'Suas próximas partes ainda estão como Proposta (semana ainda não publicada). A confirmação será liberada assim que a semana for publicada.'
        : isConfirm
        ? 'Você não possui designações publicadas aguardando confirmação no momento.'
        : 'Você não possui designações futuras publicadas para recusar.';
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text,
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: text,
      };
    }

    const label = `${candidate.tipoParte} (${formatDateBr(candidate.weekId)})`;
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: isConfirm
          ? `Deseja confirmar sua designação em ${label}?`
          : `Deseja recusar sua designação em ${label}?`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'action-preview',
        cardData: {
          title: isConfirm ? 'Confirmar Designação (S-89)' : 'Recusar Designação (S-89)',
          description: `${candidate.tituloParte || candidate.tipoParte} — Semana de ${formatDateBr(candidate.weekId)}. A confirmação ficará sincronizada com o WhatsApp e o painel.`,
          requiresConfirmation: true,
        },
      },
      updatedContext: {
        ...updatedContext,
        pendingAction: {
          intentId: nlu.intentId,
          title: isConfirm ? 'Confirmação de Designação' : 'Recusa de Designação',
          description: label,
          params: {
            partId: candidate.partId,
            publisherId: userContext.publisherId,
            reason: nlu.slots.reason,
          },
          requiresConfirmation: true,
        },
      },
      spokenText: isConfirm ? `Confirmar ${label}?` : `Recusar ${label}?`,
    };
  }

  if (nlu.intentId === 'reassign-part-assignee') {
    const weekId = targetWeekId || availableWeeks[0];
    const targetCandidateName = nlu.slots.newAssignee || nlu.slots.personName;
    const newPubRes = targetCandidateName ? resolvePublisher(targetCandidateName, allPublishers) : undefined;
    const newPub = resolvedPerson || newPubRes?.person;

    if (!weekId || !newPub || (!nlu.slots.partType && !nlu.slots.currentAssignee)) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: 'Informe a semana, a parte (ou atual designado) e o novo publicador (ex: "trocar João por Pedro na leitura da próxima semana").',
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: 'Informe a parte, o novo publicador e a semana para reatribuição.',
      };
    }

    const weekBr = formatDateBr(weekId);
    const partLabel = nlu.slots.partType || `parte de ${nlu.slots.currentAssignee}`;
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: `Deseja designar ${newPub.name} para ${partLabel} na semana de ${weekBr}?`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'action-preview',
        cardData: {
          title: 'Designar / Substituir Parte',
          description: `${newPub.name} em ${partLabel} — Semana de ${weekBr} (com checagem S-38/gênero).`,
          requiresConfirmation: true,
          actionType: 'ASSIGN_PART',
        },
      },
      updatedContext: {
        ...updatedContext,
        pendingAction: {
          intentId: nlu.intentId,
          title: 'Reatribuição de Parte',
          description: `${newPub.name} (${partLabel})`,
          params: {
            weekId,
            partHint: nlu.slots.partType,
            newPublisherId: newPub.id,
            currentAssignee: nlu.slots.currentAssignee,
          },
          requiresConfirmation: true,
        },
      },
      spokenText: `Confirmar substituição para ${newPub.name}?`,
    };
  }

  if (nlu.intentId === 'reject-part-proposal') {
    const weekId = targetWeekId || availableWeeks[0];
    const partHint = nlu.slots.partType;
    const currentAssignee = resolvedPerson?.name || nlu.slots.currentAssignee;
    if (!weekId || (!partHint && !currentAssignee)) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: 'Informe qual parte ou designado você deseja remover/rejeitar e a semana correspondente.',
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: 'Informe a parte e a semana.',
      };
    }

    const weekBr = formatDateBr(weekId);
    const targetLabel = partHint || currentAssignee || 'parte';
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: `Deseja rejeitar/remover a designação de "${targetLabel}" na semana de ${weekBr}?`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'action-preview',
        cardData: {
          title: 'Rejeitar Proposta / Remover Designado',
          description: `${targetLabel} retornará para o status PENDENTE na semana de ${weekBr}.`,
          requiresConfirmation: true,
          actionType: 'REJECT_PROPOSAL',
        },
      },
      updatedContext: {
        ...updatedContext,
        pendingAction: {
          intentId: nlu.intentId,
          title: 'Rejeitar Proposta',
          description: `${targetLabel} (${weekBr})`,
          params: { weekId, partHint, currentAssignee, reason: nlu.slots.reason },
          requiresConfirmation: true,
        },
      },
      spokenText: `Confirmar remoção de ${targetLabel}?`,
    };
  }

  if (nlu.intentId === 'generate-week' || nlu.intentId === 'clear-week' || nlu.intentId === 'complete-part') {
    const weekId = targetWeekId || availableWeeks[0];
    if (!weekId) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: 'Não encontrei uma semana alvo na apostila. Informe a data da semana.',
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: 'Informe a semana alvo.',
      };
    }

    const weekBr = formatDateBr(weekId);
    const meta =
      nlu.intentId === 'generate-week'
        ? {
          title: `Gerar Designações — ${weekBr}`,
          description: `O motor S-38 preencherá partes vagas da semana de ${weekBr} como PROPOSTA.`,
          actionType: 'GENERATE_WEEK' as const,
        }
        : nlu.intentId === 'clear-week'
          ? {
            title: `Limpar Semana — ${weekBr}`,
            description: `Todas as designações da semana de ${weekBr} voltarão para PENDENTE.`,
            actionType: 'CLEAR_WEEK' as const,
          }
          : {
            title: `Concluir Semana/Parte — ${weekBr}`,
            description: `As partes${nlu.slots.partType ? ` (${nlu.slots.partType})` : ''} da semana de ${weekBr} serão marcadas como CONCLUÍDA.`,
            actionType: 'COMPLETE_PART' as const,
          };

    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: `Deseja executar: ${meta.title}?`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'action-preview',
        cardData: {
          title: meta.title,
          description: meta.description,
          requiresConfirmation: true,
          actionType: meta.actionType,
        },
      },
      updatedContext: {
        ...updatedContext,
        pendingAction: {
          intentId: nlu.intentId,
          title: meta.title,
          description: meta.description,
          params: { weekId, partHint: nlu.slots.partType },
          requiresConfirmation: true,
        },
      },
      spokenText: `Confirmar ${meta.title}?`,
    };
  }

  if (nlu.intentId === 'undo-last-action') {
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: 'Deseja desfazer a última alteração realizada nesta sessão do Conversa RVM?',
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'action-preview',
        cardData: {
          title: 'Desfazer Última Ação',
          description: 'Restaura o estado anterior dos registros modificados na última operação.',
          requiresConfirmation: true,
          actionType: 'UNDO_LAST',
        },
      },
      updatedContext: {
        ...updatedContext,
        pendingAction: {
          intentId: nlu.intentId,
          title: 'Desfazer Última Ação',
          description: 'Restauração do snapshot anterior',
          params: {},
          requiresConfirmation: true,
        },
      },
      spokenText: 'Confirmar desfazer a última ação?',
    };
  }

  if (nlu.intentId === 'manage-local-needs') {
    const themeMatch = nlu.rawText.match(/(?:tema|sobre|titulo)\s+["']?([^"']+?)["']?(?:\s+(?:para|com|na\s+fila|na\s+semana)\b|$)/i);
    const extractedTheme = themeMatch?.[1]?.trim() || nlu.rawText.replace(/^(?:adicionar|incluir|inserir|cadastrar|colocar)\s+/i, '').trim();
    const assigneeName = resolvedPerson?.name || 'A definir';

    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: `Deseja adicionar "${extractedTheme}" (Orador: ${assigneeName}) à Fila de Necessidades Locais?`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'action-preview',
        cardData: {
          title: 'Adicionar à Fila de Necessidades Locais',
          description: `Tema: ${extractedTheme} · Orador: ${assigneeName}${explicitWeekId ? ` · Semana: ${formatDateBr(explicitWeekId)}` : ''}`,
          requiresConfirmation: true,
          actionType: 'MANAGE_LOCAL_NEEDS',
        },
      },
      updatedContext: {
        ...updatedContext,
        pendingAction: {
          intentId: nlu.intentId,
          title: 'Fila de Necessidades Locais',
          description: `${extractedTheme} (${assigneeName})`,
          params: {
            theme: extractedTheme,
            assigneeName,
            weekId: explicitWeekId,
          },
          requiresConfirmation: true,
        },
      },
      spokenText: 'Confirmar inclusão na Fila de Necessidades Locais?',
    };
  }

  // --- Onda 0: Diretório Soberano & Governança de UI via Portão DAV ---
  if (nlu.intentId === 'governance-list-ui-access') {
    const listFn = ports.directory?.listUiAccess || directoryPort.listUiAccess;
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const listRes = await listFn(actor);
    if (!listRes.ok) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: listRes.error || 'Não foi possível consultar os acessos de UI.',
          timestamp: now,
          intentId: nlu.intentId,
          cardType: 'micro-panel',
          cardData: { status: 'error', title: 'Acessos às UIs', description: listRes.error },
        },
        updatedContext,
        spokenText: listRes.error || 'Sem permissão.',
      };
    }

    const items = listRes.rows.map((r, idx) => ({
      id: `${nlu.intentId}-${idx}`,
      title: r.publisherName,
      subtitle: `${r.uiCapability} · origem: ${r.source}`,
      badge: 'Concedido',
      badgeColor: '#16a34a',
    }));

    const summaryText =
      items.length > 0
        ? `Há ${items.length} concessão(ões) explícita(s) de entrada nas UIs registradas (além do Administrador Técnico).`
        : 'Nenhuma concessão manual extra de UI registrada no momento (apenas o Administrador Técnico possui acesso).';

    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: summaryText,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          title: 'Acessos Concedidos às UIs (Nível 1)',
          subtitle: 'Concessão exclusiva do Administrador Técnico (Invariante V-6 / V-7)',
          items,
        },
      },
      updatedContext,
      spokenText: summaryText,
    };
  }

  if (nlu.intentId === 'governance-set-ui-access') {
    const targetShell = parseUiShellFromText(nlu.rawText);
    const isRevoke = /\b(revogar|remover|retirar|bloquear)\b/i.test(normText(nlu.rawText));
    const grant = !isRevoke;

    if (!targetShell || !resolvedPerson) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: 'Informe o nome do publicador e a interface desejada (ex.: "liberar acesso à UI 4 para o Edmardo" ou "revogar acesso ao celular para o Carlos").',
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: 'Informe o publicador e qual interface deseja liberar ou revogar.',
      };
    }

    const actionWord = grant ? 'Conceder' : 'Revogar';
    const shellName = UI_SHELL_NAMES[targetShell];
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: `Deseja ${actionWord.toLowerCase()} acesso de entrada à ${shellName} para ${resolvedPerson.name}?`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'action-preview',
        cardData: {
          title: `${actionWord} Acesso de UI`,
          description: `Publicador: ${resolvedPerson.name} · Interface: ${shellName} (Trava V-6 · Admin Técnico)`,
          requiresConfirmation: true,
          actionType: 'MANAGE_PERMISSIONS',
        },
      },
      updatedContext: {
        ...updatedContext,
        pendingAction: {
          intentId: nlu.intentId,
          title: `${actionWord} Acesso à ${shellName}`,
          description: `${resolvedPerson.name} · ${shellName}`,
          params: {
            publisherId: resolvedPerson.id,
            publisherName: resolvedPerson.name,
            shell: targetShell,
            grant,
          },
          requiresConfirmation: true,
        },
      },
      spokenText: `Confirmar ${actionWord.toLowerCase()} acesso à ${shellName} para ${resolvedPerson.name}?`,
    };
  }

  if (nlu.intentId === 'directory-set-field-group') {
    const grpMatch = nlu.rawText.match(/grupo(?:\s+de\s+campo)?\s+(?:n[º°o.]?\s*)?([A-Za-zÀ-ÿ0-9]+(?:\s+[A-Za-zÀ-ÿ0-9]+)?)/i);
    const extractedGroup = grpMatch ? `Grupo ${grpMatch[1].trim()}` : null;
    if (!resolvedPerson || !extractedGroup) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: 'Informe o publicador e o grupo de campo de destino (ex.: "mover o João para o grupo 3").',
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: 'Informe o publicador e o grupo de campo de destino.',
      };
    }

    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: `Deseja alterar o grupo de campo de ${resolvedPerson.name} para ${extractedGroup}?`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'action-preview',
        cardData: {
          title: 'Alterar Grupo de Campo (Diretório Soberano)',
          description: `Publicador: ${resolvedPerson.name} · Destino: ${extractedGroup}`,
          requiresConfirmation: true,
          actionType: 'UPDATE_PUBLISHER',
        },
      },
      updatedContext: {
        ...updatedContext,
        pendingAction: {
          intentId: nlu.intentId,
          title: 'Alterar Grupo de Campo',
          description: `${resolvedPerson.name} → ${extractedGroup}`,
          params: {
            publisherId: resolvedPerson.id,
            publisherName: resolvedPerson.name,
            fieldGroupName: extractedGroup,
          },
          requiresConfirmation: true,
        },
      },
      spokenText: `Confirmar mudança de ${resolvedPerson.name} para ${extractedGroup}?`,
    };
  }

  if (nlu.intentId === 'secretariat-record-attendance') {
    const rawTrimmed = nlu.rawText.trim();
    if (/(?:^|\s)-\s*\d+/.test(rawTrimmed)) {
      const text = 'A quantidade de assistência não pode ser negativa. Informe um número válido (ex.: "registrar assistência de hoje: 82 presenciais e 14 online").';
      return {
        message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId },
        updatedContext,
        spokenText: text,
      };
    }
    const norm = normText(nlu.rawText);
    const inPersonMatch = norm.match(/(\d+)\s*(?:presencia(?:l|is)|no\s+salao|salao)/);
    const onlineMatch = norm.match(/(\d+)\s*(?:online|zoom|remoto|virtual)/);
    const fallbackNumMatch = norm.match(/\b(\d+)\b/);
    const inPersonCount = inPersonMatch
      ? Number(inPersonMatch[1])
      : fallbackNumMatch
        ? Number(fallbackNumMatch[1])
        : null;
    const onlineCount = onlineMatch ? Number(onlineMatch[1]) : 0;

    if (inPersonCount === null || Number.isNaN(inPersonCount) || inPersonCount < 0 || inPersonCount > 5000 || onlineCount < 0 || onlineCount > 5000) {
      const text =
        inPersonCount !== null && (inPersonCount > 5000 || onlineCount > 5000)
          ? 'A quantidade informada está fora da faixa esperada (0 a 5.000). Verifique o número de assistência antes de registrar.'
          : 'Informe a quantidade de assistência (ex.: "registrar assistência de hoje: 82 presenciais e 14 online").';
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text,
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: text,
      };
    }

    let meetingType: MeetingAttendanceType = 'midweek';
    if (/\b(fim\s+de\s+semana|domingo|publica|sentinela)\b/.test(norm)) meetingType = 'weekend';
    else if (/\b(celebracao|memorial)\b/.test(norm)) meetingType = 'memorial';
    else if (/\b(especial|assembleia|congresso)\b/.test(norm)) meetingType = 'special';

    const meetingDate = nlu.slots.targetDate || new Date().toISOString().slice(0, 10);
    const totalCount = inPersonCount + onlineCount;
    const typeLabel =
      meetingType === 'weekend'
        ? 'Fim de Semana'
        : meetingType === 'memorial'
          ? 'Celebração'
          : meetingType === 'special'
            ? 'Especial'
            : 'Meio de Semana';

    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: `Deseja registrar a assistência de ${typeLabel} (${meetingDate}): ${inPersonCount} presenciais + ${onlineCount} online = ${totalCount} total?`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'action-preview',
        cardData: {
          title: 'Lançar Assistência de Reunião (S-88)',
          description: `${typeLabel} · ${meetingDate} · Presencial: ${inPersonCount} · Online: ${onlineCount} · Total: ${totalCount}`,
          requiresConfirmation: true,
          actionType: 'UPDATE_PUBLISHER',
        },
      },
      updatedContext: {
        ...updatedContext,
        pendingAction: {
          intentId: nlu.intentId,
          title: 'Lançar Assistência (S-88)',
          description: `${typeLabel} (${meetingDate}): ${totalCount}`,
          params: {
            meetingDate,
            meetingType,
            inPersonCount,
            onlineCount,
          },
          requiresConfirmation: true,
        },
      },
      spokenText: `Confirmar registro de assistência de ${totalCount} pessoas na reunião de ${typeLabel}?`,
    };
  }

  if (nlu.intentId === 'secretariat-query-s88') {
    const s88Fn = ports.secretariat?.getS88Summary || secretariatPort.getS88Summary;
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const res = await s88Fn(undefined, actor);
    if (!res.ok) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: res.error || 'Sem permissão para consultar o S-88.',
          timestamp: now,
          intentId: nlu.intentId,
          cardType: 'micro-panel',
          cardData: { status: 'error', title: 'Assistência S-88', description: res.error },
        },
        updatedContext,
        spokenText: res.error || 'Sem permissão.',
      };
    }

    const items = res.rows.slice(0, 8).map((r, idx) => ({
      id: `${nlu.intentId}-${idx}`,
      title: `${String(r.referenceMonth).padStart(2, '0')}/${r.referenceYear} · ${r.meetingType === 'weekend' ? 'Fim de Semana' : 'Meio de Semana'}`,
      subtitle: `${r.meetingsCount} reunião(ões) · Total: ${r.totalAttendance} (Presencial: ${r.totalInPerson}, Online: ${r.totalOnline})`,
      badge: `Média ${r.averageAttendance}`,
      badgeColor: '#2563eb',
    }));

    const summaryText =
      items.length > 0
        ? `Resumo S-88 disponível com ${items.length} período(s) registrado(s).`
        : 'Ainda não há lançamentos de assistência S-88 registrados no período.';

    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: summaryText,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          title: 'Resumo de Assistência às Reuniões (S-88)',
          subtitle: 'Calculado via Portão DAV (v_attendance_s88_monthly)',
          items,
        },
      },
      updatedContext,
      spokenText: summaryText,
    };
  }

  if (nlu.intentId === 'secretariat-list-missing-reports') {
    const missingFn = ports.secretariat?.listMissingReports || secretariatPort.listMissingReports;
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const period = resolveDefaultPendingReportPeriod();
    const res = await missingFn(
      { referenceYear: period.referenceYear, referenceMonth: period.referenceMonth },
      actor
    );
    if (!res.ok || !res.summary) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: res.error || 'Sem permissão para listar relatórios em falta.',
          timestamp: now,
          intentId: nlu.intentId,
          cardType: 'micro-panel',
          cardData: { status: 'error', title: 'Relatórios S-4 em Falta', description: res.error },
        },
        updatedContext,
        spokenText: res.error || 'Sem permissão.',
      };
    }

    const s = res.summary;
    const items = s.missingPublishers.slice(0, 15).map((p, idx) => ({
      id: `${nlu.intentId}-${idx}`,
      title: p.publisherName,
      subtitle: p.fieldGroupName ? `Grupo ${p.fieldGroupName}` : 'Sem grupo vinculado',
      badge: 'Pendente',
      badgeColor: '#ea580c',
    }));
    const mm = String(s.referenceMonth).padStart(2, '0');
    const summaryText = `Período ${mm}/${s.referenceYear}: ${s.submittedCount}/${s.totalActivePublishers} enviados · ${s.missingCount} relatório(s) S-4 em falta.`;

    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: summaryText,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'info-list',
          title: `Relatórios S-4 em Falta (${mm}/${s.referenceYear})`,
          subtitle: `Escopo: ${s.scope === 'congregation' ? 'Congregação' : 'Grupo de Campo'} · ${s.missingCount} pendente(s)`,
          items,
        },
      },
      updatedContext,
      spokenText: summaryText,
    };
  }

  if (nlu.intentId === 'secretariat-submit-s4') {
    const norm = normText(nlu.rawText);
    const delegatedTarget = resolveDelegatedFamilyTarget(
      nlu.rawText,
      nlu.slots.personName,
      userContext.familyDelegators
    );
    const actingForFamily = Boolean(
      delegatedTarget && delegatedTarget.canSubmitReport && delegatedTarget.delegatorPublisherId !== userContext.publisherId
    );
    const targetPubId = actingForFamily
      ? delegatedTarget!.delegatorPublisherId
      : resolvedPerson?.id || userContext.publisherId;
    const targetPubName = actingForFamily
      ? delegatedTarget!.delegatorName
      : resolvedPerson?.name || userContext.publisherName || 'Você';
    if (!targetPubId) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: 'Não consegui identificar seu perfil de publicador para enviar o S-4. Vincule seu perfil ou informe o nome.',
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: 'Não identifiquei seu perfil para enviar o relatório.',
      };
    }

    if (/(?:^|\s)-\s*\d+(?:[.,]\d+)?\s*(?:h|horas?|estudos?)/i.test(nlu.rawText)) {
      const text = 'Horas e estudos bíblicos não podem ser valores negativos. Informe quantidades válidas (ex.: "enviar relatório S-4: preguei, 2 estudos").';
      return {
        message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId },
        updatedContext,
        spokenText: text,
      };
    }
    const period = resolveDefaultPendingReportPeriod();
    const didNotPreach = /\b(nao\s+preguei|nao\s+participei|sem\s+campo)\b/.test(norm);
    const hasPreached = !didNotPreach;
    const studiesMatch = norm.match(/(\d{1,2})\s*estudos?/);
    const hoursMatch = norm.match(/(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:h|horas?)/);
    const isAuxiliaryPioneer = /\bpioneiro\s+auxiliar\b/.test(norm);
    const bibleStudies = studiesMatch ? Number(studiesMatch[1]) : 0;
    const hours = hoursMatch ? Number(hoursMatch[1].replace(',', '.')) : null;
    if ((hours !== null && (hours < 0 || hours > 744)) || bibleStudies < 0 || bibleStudies > 50) {
      const text = 'Os números informados para o relatório S-4 estão fora da faixa válida. Verifique horas e estudos bíblicos.';
      return {
        message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId },
        updatedContext,
        spokenText: text,
      };
    }
    const mm = String(period.referenceMonth).padStart(2, '0');

    const summaryDetails = `${hasPreached ? 'Pregou' : 'Não pregou'}${hours !== null ? ` · ${hours}h` : ''}${bibleStudies > 0 ? ` · ${bibleStudies} estudo(s)` : ''}${isAuxiliaryPioneer ? ' · Pioneiro Auxiliar' : ''}`;

    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: `Deseja enviar o relatório S-4 (${mm}/${period.referenceYear}) de ${targetPubName}: ${summaryDetails}?`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'action-preview',
        cardData: {
          title: `Enviar Relatório S-4 (${mm}/${period.referenceYear})`,
          subtitle: actingForFamily ? buildFamilyActingBadge(targetPubName) : undefined,
          description: `${targetPubName} · ${summaryDetails}`,
          requiresConfirmation: true,
          actionType: 'UPDATE_PUBLISHER',
        },
      },
      updatedContext: {
        ...updatedContext,
        pendingAction: {
          intentId: nlu.intentId,
          title: `Enviar S-4 (${mm}/${period.referenceYear})`,
          description: `${targetPubName} · ${summaryDetails}`,
          params: {
            publisherId: targetPubId,
            referenceYear: period.referenceYear,
            referenceMonth: period.referenceMonth,
            hasPreached,
            hours,
            bibleStudies,
            isAuxiliaryPioneer,
          },
          requiresConfirmation: true,
        },
      },
      spokenText: `Confirmar envio do relatório S-4 de ${mm}/${period.referenceYear} para ${targetPubName}?`,
    };
  }

  if (nlu.intentId === 'schedules-list-support') {
    const fn = ports.schedules?.listSupportSlots || schedulesPort.listSupportSlots;
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const norm = normText(nlu.rawText);
    let scheduleTypeCode: SupportScheduleTypeCode | undefined;
    if (/\b(som|audio|video|transmissao)\b/.test(norm)) scheduleTypeCode = 'av_sound';
    else if (/\b(indicador|microfone)\b/.test(norm)) scheduleTypeCode = 'attendants';
    else if (/\blimpeza\b/.test(norm)) scheduleTypeCode = 'cleaning';
    else if (/\bmanutencao\b/.test(norm)) scheduleTypeCode = 'maintenance';

    const today = new Date().toISOString().slice(0, 10);
    const endDate = new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10);
    const res = await fn({ startDate: today, endDate, scheduleTypeCode }, actor);
    if (!res.ok) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: res.error || 'Sem permissão para consultar escalas de apoio.',
          timestamp: now,
          intentId: nlu.intentId,
          cardType: 'micro-panel',
          cardData: { status: 'error', title: 'Escalas de Apoio', description: res.error },
        },
        updatedContext,
        spokenText: res.error || 'Sem permissão.',
      };
    }

    const items = res.rows.slice(0, 15).map((r, idx) => ({
      id: `${nlu.intentId}-${idx}`,
      title: `${r.slotDate} · ${r.templateLabel}`,
      subtitle: r.assigneeName || r.assignedFieldGroupName || 'A designar',
      badge: r.status,
      badgeColor: r.status === 'confirmed' ? '#16a34a' : '#2563eb',
    }));
    const summaryText =
      items.length > 0
        ? `Encontrei ${items.length} posto(s) de escala de apoio nos próximos 45 dias.`
        : 'Ainda não há escalas de apoio registradas para os próximos 45 dias.';

    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: summaryText,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'info-list',
          title: 'Escalas de Apoio (M6 · Portão DAV)',
          subtitle: scheduleTypeCode ? `Filtro: ${scheduleTypeCode}` : 'Todos os tipos de apoio',
          items,
          ...(items.length > 0
            ? {
                downloadLink: buildReportTextDownloadSpec({
                  fileName: `escalas-apoio-${today}.txt`,
                  title: 'Escalas de Apoio — Próximos 45 dias',
                  lines: items.map((it) => `${it.title} — ${it.subtitle} [${it.badge}]`),
                  label: 'Baixar / Abrir escala (.txt)',
                }),
              }
            : {}),
        },
      },
      updatedContext,
      spokenText: summaryText,
    };
  }

  if (nlu.intentId === 'schedules-list-weekend') {
    const fn = ports.schedules?.listWeekendPrograms || schedulesPort.listWeekendPrograms;
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const today = new Date().toISOString().slice(0, 10);
    const endDate = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
    const res = await fn({ startDate: today, endDate }, actor);
    if (!res.ok) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: res.error || 'Sem permissão para consultar reuniões de fim de semana.',
          timestamp: now,
          intentId: nlu.intentId,
          cardType: 'micro-panel',
          cardData: { status: 'error', title: 'Fim de Semana', description: res.error },
        },
        updatedContext,
        spokenText: res.error || 'Sem permissão.',
      };
    }

    const items = res.rows.slice(0, 10).map((r, idx) => ({
      id: `${nlu.intentId}-${idx}`,
      title: `${r.meetingDate} · ${r.talkTitle || 'Discurso Público'}`,
      subtitle: [
        `Pres.: ${r.chairmanName || '—'}`,
        !r.isAssemblyOrConvention && r.watchtowerConductorName
          ? `Dirigente de A Sentinela: ${r.watchtowerConductorName}`
          : null,
        `Leitor de A Sentinela: ${r.watchtowerReaderName || '—'}`,
        `Orador: ${r.speakerName || '—'}`,
      ].filter(Boolean).join(' · '),
      badge: r.isCircuitOverseerVisit ? 'Visita SC' : r.status,
      badgeColor: '#7c3aed',
    }));
    const summaryText =
      items.length > 0
        ? `Encontrei ${items.length} reunião(ões) de fim de semana agendadas.`
        : 'Nenhuma programação de fim de semana registrada para os próximos 60 dias.';

    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: summaryText,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'info-list',
          title: 'Programação — Reunião de Fim de Semana',
          subtitle: 'Próximos 60 dias (Portão DAV)',
          items,
          ...(items.length > 0
            ? {
                downloadLink: buildReportTextDownloadSpec({
                  fileName: `programacao-fim-de-semana-${today}.txt`,
                  title: 'Programação — Reunião de Fim de Semana',
                  lines: items.map((it) => `${it.title}\n  ${it.subtitle} [${it.badge}]`),
                  label: 'Baixar / Abrir programação (.txt)',
                }),
              }
            : {}),
        },
      },
      updatedContext,
      spokenText: summaryText,
    };
  }

  if (nlu.intentId === 'calendar-subscribe') {
    const summaryText = 'Abra o painel privado para criar, renovar ou revogar a assinatura da sua agenda. O link não fica no histórico.';
    return { message: {id:messageId,sender:'assistant',text:summaryText,timestamp:now,intentId:nlu.intentId,
      cardType:'micro-panel',cardData:{title:'Agenda viva',description:summaryText,status:'success'}},updatedContext,spokenText:summaryText };
  }

  if (nlu.intentId === 'calendar-export-ics') {
    const fn = ports.schedules?.exportMyCalendarIcs || schedulesPort.exportMyCalendarIcs;
    const pubId = userContext.publisherId;
    if (!pubId) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: 'Vincule seu perfil de publicador para gerar sua agenda pessoal em .ics.',
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: 'Vincule seu perfil para exportar sua agenda.',
      };
    }
    const actor = buildActorContextFromGate(gate, pubId);
    const res = await fn(pubId, actor);
    if (!res.ok) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: res.error || 'Não foi possível gerar o arquivo .ics.',
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: res.error || 'Falha ao gerar calendário.',
      };
    }

    const fileName = res.filename || 'rvm-agenda.ics';
    const summaryText = `Agenda unificada pronta (${res.count} evento(s) no arquivo ${fileName}) — clique abaixo para salvar ou abrir diretamente no seu calendário.`;
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: summaryText,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          status: 'success',
          title: 'Calendário Unificado (.ics)',
          description: summaryText,
          ...(res.icsContent
            ? {
                downloadLink: {
                  fileName,
                  mimeType: 'text/calendar;charset=utf-8',
                  content: res.icsContent,
                  label: `Baixar / Abrir ${fileName}`,
                },
              }
            : {}),
        },
      },
      updatedContext,
      spokenText: summaryText,
    };
  }

  if (nlu.intentId === 'territory-list-available') {
    const fn = ports.territories?.listAvailable || territoriesPort.listAvailable;
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const res = await fn(actor);
    if (!res.ok) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: res.error || 'Sem permissão para consultar territórios.',
          timestamp: now,
          intentId: nlu.intentId,
          cardType: 'micro-panel',
          cardData: { status: 'error', title: 'Territórios', description: res.error },
        },
        updatedContext,
        spokenText: res.error || 'Sem permissão.',
      };
    }
    const items = res.rows.slice(0, 12).map((t, idx) => ({
      id: `${nlu.intentId}-${idx}`,
      title: `Território ${t.number}${t.neighborhoodName ? ` · ${t.neighborhoodName}` : ''}`,
      subtitle: t.lastCompletedAt ? `Último trabalho: ${formatDateBr(t.lastCompletedAt)}` : 'Nunca trabalhado',
      badge: t.doNotCallCount > 0 ? `${t.doNotCallCount} não visitar` : 'Livre',
      badgeColor: '#16a34a',
    }));
    const summaryText =
      res.rows.length > 0
        ? `Há ${res.rows.length} território(s) disponível(is); mostrando os mais antigos primeiro.`
        : 'No momento não há territórios disponíveis.';
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: summaryText,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: { title: 'Territórios Disponíveis (S-13)', subtitle: 'Portão DAV', items },
      },
      updatedContext,
      spokenText: summaryText,
    };
  }

  if (nlu.intentId === 'territory-list-my') {
    const fn = ports.territories?.listMine || territoriesPort.listMine;
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const res = await fn(actor);
    if (!res.ok) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: res.error || 'Não foi possível listar seus territórios.',
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: res.error || 'Falha ao listar territórios.',
      };
    }
    const items = res.rows.map((r, idx) => ({
      id: `${nlu.intentId}-${idx}`,
      title: `Território ${r.number}${r.neighborhoodName ? ` · ${r.neighborhoodName}` : ''}`,
      subtitle: `Retirado em ${formatDateBr(r.checkedOutAt)} · prazo ${formatDateBr(r.dueAt)}`,
      badge: r.status === 'overdue' ? 'Vencido' : `${r.daysUntilDue} dia(s)`,
      badgeColor: r.status === 'overdue' ? '#dc2626' : '#2563eb',
    }));
    const summaryText =
      items.length > 0
        ? `Você está com ${items.length} território(s) designado(s).`
        : 'Você não possui nenhum território designado no momento.';
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: summaryText,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: { title: 'Meus Territórios', subtitle: 'Prazos S-13', items },
      },
      updatedContext,
      spokenText: summaryText,
    };
  }

  if (nlu.intentId === 'territory-list-requests') {
    const fn = ports.territories?.listPendingRequests || territoriesPort.listPendingRequests;
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const res = await fn(actor);
    if (!res.ok) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: res.error || 'Sem permissão para pedidos de território.',
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: res.error || 'Sem permissão.',
      };
    }
    const items = res.rows.slice(0, 12).map((r, idx) => ({
      id: `${nlu.intentId}-${idx}`,
      title: `${r.publisherName || r.publisherId} → ${r.territoryNumber ? `Território ${r.territoryNumber}` : 'Qualquer território'}`,
      subtitle: `Pedido em ${formatDateBr(r.requestedAt.slice(0, 10))}${r.notes ? ` · ${r.notes}` : ''}`,
      badge: 'Pendente',
      badgeColor: '#ca8a04',
    }));
    const summaryText =
      items.length > 0 ? `Há ${items.length} pedido(s) de território aguardando decisão.` : 'Nenhum pedido de território pendente.';
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: summaryText,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: { title: 'Pedidos de Território', subtitle: 'Fila do Servo de Territórios', items },
      },
      updatedContext,
      spokenText: summaryText,
    };
  }

  if (nlu.intentId === 'territory-s13-summary') {
    const fn = ports.territories?.getS13Summary || territoriesPort.getS13Summary;
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const res = await fn(actor);
    if (!res.ok || !res.summary) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: res.error || 'Sem permissão para o Registro S-13.',
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: res.error || 'Sem permissão.',
      };
    }
    const s = res.summary;
    const summaryText = `S-13 ${res.serviceYear ? `(ano de serviço ${res.serviceYear - 1}/${res.serviceYear})` : ''}: ${s.total} territórios — ${s.available} disponíveis, ${s.checkedOut} em uso, ${s.overdue} vencidos e ${s.neverWorked} nunca trabalhados.`;
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: summaryText,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          status: s.overdue > 0 ? 'error' : 'success',
          title: 'Registro de Territórios (S-13)',
          description: summaryText,
        },
      },
      updatedContext,
      spokenText: summaryText,
    };
  }

  if (nlu.intentId === 'territory-request') {
    if (/territ[oó]rio\s*(?:n[uú]mero|n[o°]?)?\s*-\s*\d+/i.test(nlu.rawText)) {
      const text = 'O número do território informado é inválido. Informe um número positivo ou diga apenas "pedir território" para o Servo de Territórios escolher.';
      return {
        message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId },
        updatedContext,
        spokenText: text,
      };
    }
    const norm = normText(nlu.rawText);
    const numMatch = norm.match(/territorio\s*(?:numero|n[o°]?)?\s*(\d{1,3})/);
    const territoryNumber = numMatch ? numMatch[1] : null;
    let territoryId: string | null = null;

    if (territoryNumber) {
      const listFn = ports.territories?.listAvailable || territoriesPort.listAvailable;
      const actorForList = buildActorContextFromGate(gate, userContext.publisherId);
      const avail = await listFn(actorForList);
      const found = avail.ok ? avail.rows.find((t) => t.number === territoryNumber) : undefined;
      if (!found) {
        const text = `O território ${territoryNumber} não está disponível no momento. Peça "territórios disponíveis" para ver a lista.`;
        return {
          message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId },
          updatedContext,
          spokenText: text,
        };
      }
      territoryId = found.id;
    }

    const label = territoryNumber ? `o território ${territoryNumber}` : 'um território (o Servo de Territórios escolherá)';
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: `Deseja pedir ${label}?`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'action-preview',
        cardData: {
          title: 'Pedir Território',
          description: `Pedido de ${label} em seu nome.`,
          requiresConfirmation: true,
          actionType: 'UPDATE_PUBLISHER',
        },
      },
      updatedContext: {
        ...updatedContext,
        pendingAction: {
          intentId: nlu.intentId,
          title: 'Pedir Território',
          description: `Pedido de ${label}.`,
          params: { territoryId, territoryNumber },
          requiresConfirmation: true,
        },
      },
      spokenText: `Confirmar o pedido de ${label}?`,
    };
  }

  if (nlu.intentId === 'territory-return') {
    const norm = normText(nlu.rawText);
    const numMatch = norm.match(/territorio\s*(?:numero|n[o°]?)?\s*(\d{1,3})/);
    const wantedNumber = numMatch ? numMatch[1] : null;
    const listFn = ports.territories?.listMine || territoriesPort.listMine;
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const mine = await listFn(actor);
    if (!mine.ok) {
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text: mine.error || 'Não foi possível consultar seus territórios.',
          timestamp: now,
          intentId: nlu.intentId,
        },
        updatedContext,
        spokenText: mine.error || 'Falha ao consultar territórios.',
      };
    }
    const open = mine.rows.filter((r) => r.status !== 'returned');
    const target = wantedNumber ? open.find((r) => r.number === wantedNumber) : open.length === 1 ? open[0] : undefined;
    if (!target) {
      const text =
        open.length === 0
          ? 'Você não possui território designado para devolver.'
          : `Você está com ${open.length} territórios (${open.map((r) => r.number).join(', ')}). Diga qual deseja devolver, por exemplo: "devolver o território ${open[0].number}".`;
      return {
        message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId },
        updatedContext,
        spokenText: text,
      };
    }
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: `Deseja devolver o território ${target.number} como concluído?`,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'action-preview',
        cardData: {
          title: `Devolver Território ${target.number}`,
          description: `Retirado em ${formatDateBr(target.checkedOutAt)} · prazo ${formatDateBr(target.dueAt)}.`,
          requiresConfirmation: true,
          actionType: 'UPDATE_PUBLISHER',
        },
      },
      updatedContext: {
        ...updatedContext,
        pendingAction: {
          intentId: nlu.intentId,
          title: `Devolver Território ${target.number}`,
          description: `Devolução do território ${target.number}.`,
          params: { territoryId: target.territoryId, territoryNumber: target.number },
          requiresConfirmation: true,
        },
      },
      spokenText: `Confirmar a devolução do território ${target.number}?`,
    };
  }

  // --- ONDA 4: CICLO DE VIDA M3 (7 ESTADOS) & MENSAGERIA / FINOPS IA M5 ---
  if (nlu.intentId === 'assignment-week-board') {
    const fn = ports.lifecycleMessaging?.getWeekBoard || lifecycleMessagingPort.getWeekBoard;
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const res = await fn({ weekId: nlu.slots.weekId ?? null }, actor);
    if (!res.ok || !res.board) {
      const text = res.error || 'Sem permissão para consultar o quadro semanal de 7 estados.';
      return {
        message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId },
        updatedContext,
        spokenText: text,
      };
    }
    const { board } = res;
    const { visibleRows, summary } = filterWeekBoardRows(board.rows, {
      includeChairmanDerived: false,
    });
    const effectiveCounts =
      visibleRows.length > 0 ? summary.counts : board.counts || {};
    const effectiveTotal = visibleRows.length > 0 ? summary.total : board.total;
    const summaryPairs = Object.entries(effectiveCounts)
      .map(([st, cnt]) => {
        const meta = getStateDisplayMeta(st as AssignmentDerivedState);
        return `${meta.icon} ${meta.labelPt}: ${cnt}`;
      })
      .join(' · ');
    const text =
      effectiveTotal === 0
        ? 'Nenhuma designação encontrada para o quadro semanal.'
        : `Quadro de 7 estados (${board.weekId || 'próxima semana'} — ${effectiveTotal} parte(s)): ${summaryPairs}`;
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'assignment-week-board',
          title: `Quadro de 7 Estados · ${board.weekId || 'Semana'}`,
          items: visibleRows.slice(0, 20).map((r) => {
            const meta = getStateDisplayMeta(r.derived_state);
            return {
              id: r.id,
              title: `${meta.icon} ${r.tipo_parte || r.part_title || 'Parte'} — ${r.publisher_name || 'Sem designado'}`,
              subtitle: `${meta.labelPt} · ${r.state_explanation_pt}`,
              badge: meta.shortLabelPt,
            };
          }),
        },
      },
      updatedContext,
      spokenText: text,
    };
  }

  if (nlu.intentId === 'messaging-timeline') {
    const fn = ports.lifecycleMessaging?.getTimeline || lifecycleMessagingPort.getTimeline;
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const res = await fn({ limit: 15 }, actor);
    if (!res.ok || !res.timeline) {
      const text = res.error || 'Não foi possível consultar a timeline de mensagens.';
      return {
        message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId },
        updatedContext,
        spokenText: text,
      };
    }
    const { timeline } = res;
    const text =
      timeline.total === 0
        ? 'Nenhum registro recente na timeline unificada de mensagens.'
        : `Timeline unificada (${timeline.scope === 'congregation' ? 'congregação' : 'suas mensagens'}): ${timeline.total} evento(s) recente(s).`;
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'messaging-timeline',
          title: 'Timeline Unificada de Mensagens',
          items: timeline.items.slice(0, 15).map((item) => ({
            id: item.eventId,
            title: `[${item.channel}/${item.direction}] ${item.eventType}`,
            subtitle: `${item.summaryText || item.status} · resolução: ${item.resolution}`,
            badge: item.status,
          })),
        },
      },
      updatedContext,
      spokenText: text,
    };
  }

  if (nlu.intentId === 'ai-finops-summary') {
    const fn = ports.lifecycleMessaging?.getFinOpsSummary || lifecycleMessagingPort.getFinOpsSummary;
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const res = await fn(null, actor);
    if (!res.ok || !res.summary) {
      const text = res.error || 'Acesso restrito ao painel FinOps de IA (Governança Técnica).';
      return {
        message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId },
        updatedContext,
        spokenText: text,
      };
    }
    const s = res.summary;
    const text = `FinOps IA (${s.monthYm}): gasto US$ ${Number(s.spentUsd).toFixed(4)} / US$ ${Number(s.monthlyBudgetUsd).toFixed(2)} (${s.utilizationPct}%) · kill-switch: ${s.killSwitchLevel} · determinístico (L0+L1): ${s.deterministicRatio}% (${s.totalDecisions} decisões).`;
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'ai-finops-summary',
          title: `FinOps IA · ${s.monthYm}`,
          items: [
            {
              id: 'budget',
              title: `Orçamento: US$ ${Number(s.spentUsd).toFixed(4)} / US$ ${Number(s.monthlyBudgetUsd).toFixed(2)}`,
              subtitle: `Uso: ${s.utilizationPct}% · Kill-switch: ${s.killSwitchLevel}`,
              badge: `${s.utilizationPct}%`,
            },
            {
              id: 'deterministic',
              title: `Taxa determinística (L0 + L1): ${s.deterministicRatio}%`,
              subtitle: `L2 modo sombra: ${s.l2ShadowMode ? 'ativo' : 'desligado'} · L3 habilitada: ${s.l3Enabled ? 'sim' : 'não'}`,
              badge: `${s.totalDecisions} dec.`,
            },
            ...s.byLayer.map((row, idx) => ({
              id: `layer-${idx}`,
              title: `${row.layer} · ${row.model}`,
              subtitle: `${row.decisionCount} decisões · ${row.inputTokens + row.outputTokens} tokens · ${row.avgLatencyMs}ms`,
              badge: `$${Number(row.costUsd).toFixed(4)}`,
            })),
          ],
        },
      },
      updatedContext,
      spokenText: text,
    };
  }

  // --- ONDA F3: 10 NOVAS INTENÇÕES L0 ($0) SOBRE DAV ---
  if (nlu.intentId === 'announcement-list') {
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const fn = ports.waveF3?.listAnnouncements || runAnnouncementList;
    const res = await fn({ includeArchived: false }, actor, { shell: 'conversa' });
    if (!res.ok || !res.data) {
      const text = res.error || 'Não foi possível consultar o Quadro de Anúncios.';
      return { message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId }, updatedContext, spokenText: text };
    }
    const rows = res.data.rows;
    const text = rows.length === 0
      ? 'Não há anúncios ativos no Quadro de Anúncios da congregação.'
      : `Encontrei ${rows.length} anúncio(s) ativo(s) no Quadro de Anúncios.`;
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'info-list',
          title: 'Quadro de Anúncios',
          description: text,
          items: rows.slice(0, 15).map((a) => ({
            id: a.id,
            title: `${a.pinned ? '📌 ' : ''}${a.title}`,
            subtitle: `${a.body.slice(0, 110)}${a.expiresAt ? ` · até ${formatIsoDatePt(a.expiresAt)}` : ''}`,
            badge: humanizeAnnouncementCategoryPt(a.category),
          })),
        },
      },
      updatedContext,
      spokenText: text,
    };
  }

  if (nlu.intentId === 'events-list') {
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const fn = ports.waveF3?.listEvents || runEventsListCongregationEvents;
    const todayIso = new Date().toISOString().slice(0, 10);
    const futureDate = new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10);
    const res = await fn({ startDate: todayIso, endDate: futureDate }, actor, { shell: 'conversa' });
    if (!res.ok || !res.data) {
      const text = res.error || 'Não foi possível consultar os eventos especiais.';
      return { message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId }, updatedContext, spokenText: text };
    }
    const text = res.data.length === 0
      ? 'Nenhum evento especial agendado para os próximos 6 meses.'
      : `Encontrei ${res.data.length} evento(s) especial(is) agendado(s).`;
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'info-list',
          title: 'Eventos Especiais da Congregação',
          description: text,
          items: res.data.slice(0, 15).map((ev) => ({
            id: ev.id,
            title: ev.title,
            subtitle: `${formatDateBr(ev.startDate)}${ev.endDate !== ev.startDate ? ` a ${formatDateBr(ev.endDate)}` : ''}${ev.notes ? ` · ${ev.notes}` : ''}`,
            badge: ev.eventType,
          })),
        },
      },
      updatedContext,
      spokenText: text,
    };
  }

  if (nlu.intentId === 'pw-list-shifts') {
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const fn = ports.waveF3?.listPwShifts || runPwListShifts;
    const todayIso = new Date().toISOString().slice(0, 10);
    const endIso = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const res = await fn({ startDate: todayIso, endDate: endIso }, actor, { shell: 'conversa' });
    if (!res.ok || !res.data) {
      const text = res.error || 'Não foi possível consultar os turnos do Testemunho Público.';
      return { message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId }, updatedContext, spokenText: text };
    }
    const text = res.data.length === 0
      ? 'Nenhum turno de Testemunho Público encontrado nos próximos 30 dias.'
      : `Encontrei ${res.data.length} turno(s) de Testemunho Público nos próximos 30 dias.`;
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'info-list',
          title: 'Turnos de Testemunho Público',
          description: text,
          items: res.data.slice(0, 20).map((sh) => ({
            id: sh.id,
            title: `${formatDateBr(sh.shiftDate)} · ${sh.locationName || sh.locationCode}`,
            subtitle: `${sh.startTime.slice(0, 5)}–${sh.endTime.slice(0, 5)} · ${sh.assignments.map((p) => p.publisherName).join(', ') || 'Sem designados'}`,
            badge: sh.assignments.length ? `${sh.assignments.length} designado(s)` : undefined,
          })),
        },
      },
      updatedContext,
      spokenText: text,
    };
  }

  if (nlu.intentId === 'pw-list-locations') {
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const fn = ports.waveF3?.listPwLocations || runPwListLocations;
    const res = await fn(actor, { shell: 'conversa' });
    if (!res.ok || !res.data) {
      const text = res.error || 'Não foi possível consultar os pontos de carrinho.';
      return { message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId }, updatedContext, spokenText: text };
    }
    const text = `Encontrei ${res.data.length} ponto(s) de Testemunho Público cadastrado(s).`;
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'info-list',
          title: 'Pontos de Testemunho Público',
          description: text,
          items: res.data.map((loc) => ({
            id: loc.id,
            title: loc.name,
            subtitle: `${loc.code}${loc.address ? ` · ${loc.address}` : ''}`,
            badge: loc.isActive ? 'Ativo' : 'Inativo',
          })),
        },
      },
      updatedContext,
      spokenText: text,
    };
  }

  if (nlu.intentId === 'weekend-list-speakers') {
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const fn = ports.waveF3?.listSpeakers || runWeekendListSpeakers;
    const res = await fn({ includeVisiting: true }, actor, { shell: 'conversa' });
    if (!res.ok || !res.data) {
      const text = res.error || 'Sem permissão para consultar o catálogo de oradores.';
      return { message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId }, updatedContext, spokenText: text };
    }
    const text = `Catálogo com ${res.data.length} orador(es) de Discurso Público.`;
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'info-list',
          title: 'Oradores de Discurso Público',
          description: text,
          items: res.data.slice(0, 25).map((sp) => ({
            id: sp.id,
            title: sp.speakerName,
            subtitle: `${sp.otherCongregationName || (sp.isLocal ? 'Local' : 'Visitante')}${sp.outlineNumbers.length ? ` · Esboços: ${sp.outlineNumbers.slice(0, 6).join(', ')}` : ''}`,
            badge: !sp.isLocal ? 'Visitante' : 'Local',
          })),
        },
      },
      updatedContext,
      spokenText: text,
    };
  }

  if (nlu.intentId === 'directory-list-field-groups') {
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const fn = ports.waveF3?.listFieldGroups || runDirectoryListFieldGroups;
    const res = await fn({}, actor, { shell: 'conversa' });
    if (!res.ok || !res.data) {
      const text = res.error || 'Sem permissão para listar grupos de campo.';
      return { message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId }, updatedContext, spokenText: text };
    }
    const text = `A congregação possui ${res.data.length} grupo(s) de campo cadastrado(s).`;
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'info-list',
          title: 'Grupos de Campo',
          description: text,
          items: res.data.map((g) => ({
            id: g.id,
            title: g.name,
            subtitle: `Dirigente: ${g.overseerName || '—'} · Ajudante: ${g.assistantName || '—'}`,
            badge: `${g.memberCount} pub.`,
          })),
        },
      },
      updatedContext,
      spokenText: text,
    };
  }

  if (nlu.intentId === 'congregation-settings') {
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const fn = ports.waveF3?.getCongregationSettings || runCongregationGetSettings;
    const res = await fn({}, actor, { shell: 'conversa' });
    if (!res.ok || !res.data) {
      const text = res.error || 'Não foi possível consultar os dados da congregação.';
      return { message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId }, updatedContext, spokenText: text };
    }
    const c = res.data;
    const text = `${c.name}: Meio de Semana às ${c.midweekTime.slice(0, 5)} (dia ${c.midweekDow}) · Fim de Semana às ${c.weekendTime.slice(0, 5)} (dia ${c.weekendDow}).`;
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'info-list',
          title: c.name,
          description: text,
          items: [
            { id: 'cong', title: c.name, subtitle: `Nº ${c.congregationNumber || '—'} · Fuso ${c.timezone}`, badge: `${c.schoolSize} sala(s)` },
            { id: 'midweek', title: 'Meio de Semana (RVM)', subtitle: `Dia ${c.midweekDow} às ${c.midweekTime.slice(0, 5)}`, badge: 'RVM' },
            { id: 'weekend', title: 'Fim de Semana', subtitle: `Dia ${c.weekendDow} às ${c.weekendTime.slice(0, 5)}`, badge: 'FDS' },
          ],
        },
      },
      updatedContext,
      spokenText: text,
    };
  }

  if (nlu.intentId === 'report-s10-analysis') {
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const fn = ports.waveF3?.getS10Analysis || runReportGetS10Analysis;
    const res = await fn({}, actor, { shell: 'conversa' });
    if (!res.ok || !res.data) {
      const text = res.error || 'Sem permissão para consultar a Análise Anual S-10.';
      return { message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId }, updatedContext, spokenText: text };
    }
    const s = res.data;
    const text = `Análise S-10 (${s.serviceYear}): ${s.headcount.activePublishers} publicadores ativos · ${s.headcount.regularPioneers} pioneiros regulares · ${s.headcount.inactivePublishers} inativos.`;
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'info-list',
          title: `Análise Anual S-10 (${s.serviceYear})`,
          description: text,
          items: [
            { id: 'summary', title: `${s.headcount.activePublishers} publicadores ativos`, subtitle: `${s.headcount.regularPioneers} pioneiros regulares`, badge: `S-10` },
            ...s.monthly.map((m) => ({
              id: `s10-${m.referenceYear}-${m.referenceMonth}`,
              title: `${String(m.referenceMonth).padStart(2, '0')}/${m.referenceYear}`,
              subtitle: `${m.totalReporting} relatórios · ${m.totalHours}h · ${m.totalStudies} estudos`,
              badge: `${m.regPioneersCount} PR`,
            })),
          ],
        },
      },
      updatedContext,
      spokenText: text,
    };
  }

  if (nlu.intentId === 'activity-congregation-log') {
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const fn = ports.waveF3?.listActivityLog || runActivityListCongregationLog;
    const res = await fn({ daysBack: 14, limit: 25 }, actor, { shell: 'conversa' });
    if (!res.ok || !res.data) {
      const text = res.error || 'Sem permissão para consultar o Log Consolidado de Atividade.';
      return { message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId }, updatedContext, spokenText: text };
    }
    const text = `Log de Atividade (14 dias): ${res.data.total} registro(s) encontrado(s).`;
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'info-list',
          title: 'Log Consolidado de Atividade (14d)',
          description: text,
          items: res.data.items.slice(0, 20).map((it) => ({
            id: it.id,
            title: `[${it.category}] ${it.actorLabel}`,
            subtitle: `${it.occurredAt.slice(0, 16).replace('T', ' ')} · ${it.summary}`,
            badge: it.status,
          })),
        },
      },
      updatedContext,
      spokenText: text,
    };
  }

  if (nlu.intentId === 'admin-canonical-5w-log') {
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const fn = ports.waveF3?.getCanonical5WLog || runAdminCanonical5WLog;
    const res = await fn({ daysBack: 7, limit: 25 }, actor, { shell: 'conversa' });
    if (!res.ok || !res.data) {
      const text = res.error || 'Acesso restrito ao Log Canônico 5 W\'s (Administrador Técnico).';
      return { message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId }, updatedContext, spokenText: text };
    }
    const errs = (res.data.summaryBySeverity.error || 0) + (res.data.summaryBySeverity.critical || 0);
    const text = `Log Canônico 5 W's (7 dias): ${res.data.total} evento(s) · ${errs} erro(s)/crítico(s).`;
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'info-list',
          title: 'Log Canônico 5 W\'s (Admin · 7d)',
          description: text,
          items: res.data.items.slice(0, 20).map((it) => ({
            id: it.id,
            title: `[${it.category}] ${it.whoActor} → ${it.whoTarget}`,
            subtitle: `${it.occurredAtBrt} · ${it.whatSummary} (${it.whyReason})`,
            badge: it.severity.toUpperCase(),
          })),
        },
      },
      updatedContext,
      spokenText: text,
    };
  }

  if (nlu.intentId === 'request-fsm-role-inversion') {
    const delegatedInversionAttempt = resolveDelegatedFamilyTarget(
      nlu.rawText,
      nlu.slots.personName,
      userContext.familyDelegators
    );
    if (delegatedInversionAttempt) {
      const text =
        `A inversão de papéis (Titular → Ajudante) é exclusiva do próprio designado ou parceiro afetado — não pode ser solicitada em nome de ${delegatedInversionAttempt.delegatorName} por delegação familiar.`;
      return {
        message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId },
        updatedContext,
        spokenText: text,
      };
    }
    if (!userContext.publisherId) {
      const text = 'Seu acesso precisa estar vinculado ao seu cadastro de publicador para solicitar inversão como Titular.';
      return {
        message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId },
        updatedContext,
        spokenText: text,
      };
    }
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const listMine = ports.waveF3?.queryMyAssignments || runSelfQueryMyAssignments;
    const mineRes = await listMine({}, actor, { shell: 'conversa' });
    const demos = (mineRes.ok && mineRes.data ? mineRes.data : []).filter((row) => {
      if (row.funcao !== 'Titular') return false;
      if (row.derived_state === 'COMPLETED' || row.derived_state === 'DECLINED') return false;
      const norm = String(row.part_title || row.tipo_parte || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (norm.includes('o que voce diria') || norm.includes('discurso') || norm.includes('leitura')) return false;
      return (
        norm.includes('iniciando') ||
        norm.includes('cultivando') ||
        norm.includes('fazendo disc') ||
        norm.includes('explicando')
      );
    });
    const chosen = (nlu.slots.weekId ? demos.find((d) => d.week_id === nlu.slots.weekId) : undefined) || demos[0];
    if (!chosen) {
      const text =
        'Não encontrei nenhuma demonstração futura onde você esteja designado(a) como Titular. A inversão aplica-se somente no sentido Titular → Ajudante em demonstrações.';
      return {
        message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId },
        updatedContext,
        spokenText: text,
      };
    }

    const partTitle = chosen.part_title || chosen.tipo_parte || 'Demonstração';
    const previewText =
      `Vou encaminhar ao seu parceiro no WhatsApp o pedido de inversão (Titular → Ajudante) para "${partTitle}" (${chosen.week_id || 'próxima semana'}). ` +
      'Importante: a troca só será efetivada se seu parceiro confirmar pelo botão no WhatsApp ou pelo app (com lembrete diário às 08h enquanto pendente), e na sua próxima 1 demonstração você atuará como Ajudante. Posso enviar?';

    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: previewText,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'action-preview',
        cardData: {
          title: 'Solicitar Inversão (Titular → Ajudante)',
          description: previewText,
          requiresConfirmation: true,
          actionLabel: 'Enviar pedido ao parceiro no WhatsApp',
          details: [
            `Parte: ${partTitle}`,
            `Semana: ${chosen.week_id || '—'}`,
            'Aceite: exclusivo do parceiro afetado pelo botão no WhatsApp ou nas UIs 2 e 3 (lembrete diário às 08h)',
            'Regra temporária: próxima 1 demonstração como Ajudante',
          ],
        },
      },
      updatedContext: {
        ...updatedContext,
        pendingAction: {
          intentId: 'request-fsm-role-inversion',
          title: 'Solicitar Inversão (Titular → Ajudante)',
          description: previewText,
          params: {
            partId: chosen.id,
            partTitle,
            weekId: chosen.week_id || '',
          },
          requiresConfirmation: true,
        },
      },
      spokenText: previewText,
    };
  }

  if (nlu.intentId === 'list-fsm-role-inversions') {
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const fn = ports.waveF3?.listFsmRoleInversions || runMidweekListFsmRoleInversions;
    const res = await fn({ status: 'all' }, actor, { shell: 'conversa' });
    if (!res.ok || !res.data) {
      const text = res.error || 'Não foi possível consultar pedidos de inversão no momento.';
      return {
        message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId },
        updatedContext,
        spokenText: text,
      };
    }
    const pendingCount = res.data.filter((r) => r.status === 'pending').length;
    const text =
      res.data.length === 0
        ? 'Não há pedidos de inversão registrados no momento.'
        : `Encontrei ${res.data.length} pedido(s) de inversão (${pendingCount} aguardando confirmação no WhatsApp).`;
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'info-list',
          title: 'Pedidos de Inversão FSM',
          description: `${text} O parceiro afetado pode aceitar ou manter como está pelo botão no WhatsApp, no S-89 ou no Briefing desta interface.`,
          items: res.data.slice(0, 15).map((r) => ({
            id: r.id,
            title: `${r.partTitle || 'Demonstração'} (${formatIsoDatePt(r.weekId)})`,
            subtitle:
              r.status === 'pending'
                ? `${r.requesterPublisherName} → Ajudante · Aguarda confirmação de ${r.partnerPublisherName} (WhatsApp ou app · lembrete diário 08h)`
                : `${r.requesterPublisherName} ↔ ${r.partnerPublisherName}${r.responseNote ? ` · ${r.responseNote}` : ''}`,
            badge: humanizeFsmInversionStatusPt(r.status),
          })),
        },
      },
      updatedContext,
      spokenText: text,
    };
  }

  if (nlu.intentId === 'self-family-context') {
    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const fn = ports.waveF3?.getFamilyContext || runSelfGetFamilyContext;
    const res = await fn({}, actor, { shell: 'conversa' });
    if (!res.ok || !res.data) {
      const text = res.error || 'Não foi possível consultar suas delegações familiares no momento.';
      return {
        message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId },
        updatedContext,
        spokenText: text,
      };
    }
    const { delegators, delegates } = res.data;
    const activeDelegates = delegates.filter((d) => d.isActive);
    const items = [
      ...delegators.map((d) => ({
        id: `delegator-${d.delegatorPublisherId}`,
        title: `Representar: ${d.delegatorName}`,
        subtitle: [
          d.canConfirmAssignments ? 'Confirmar partes' : null,
          d.canSubmitReport ? 'S-4' : null,
          d.canRegisterAbsence ? 'Ausências' : null,
        ]
          .filter(Boolean)
          .join(' · '),
        badge: 'Você age por',
      })),
      ...activeDelegates.map((d) => ({
        id: `delegate-${d.delegatePublisherId}`,
        title: `Autorizado por você: ${d.delegateName}`,
        subtitle: [
          d.canConfirmAssignments ? 'Confirmar partes' : null,
          d.canSubmitReport ? 'S-4' : null,
          d.canRegisterAbsence ? 'Ausências' : null,
        ]
          .filter(Boolean)
          .join(' · '),
        badge: 'Age por você',
      })),
    ];
    const text =
      items.length === 0
        ? 'Você não possui delegações familiares ativas no momento.'
        : `Encontrei ${delegators.length} familiar(es) que você pode representar e ${activeDelegates.length} autorizado(s) a agir em seu nome.`;
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'micro-panel',
        cardData: {
          type: 'info-list',
          title: 'Minha Família — Delegações Ativas',
          description: text,
          items,
        },
      },
      updatedContext,
      spokenText: text,
    };
  }

  if (nlu.intentId === 'confirm-support-slot') {
    const listFn = ports.schedules?.listSupportSlots || schedulesPort.listSupportSlots;
    const rawDelegatedTarget = resolveDelegatedFamilyTarget(
      nlu.rawText,
      nlu.slots.personName,
      userContext.familyDelegators
    );
    if (rawDelegatedTarget && !rawDelegatedTarget.canConfirmAssignments) {
      const text = `Você não tem permissão delegada para confirmar escalas em nome de ${rawDelegatedTarget.delegatorName}.`;
      return {
        message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId },
        updatedContext,
        spokenText: text,
      };
    }
    const delegatedTarget = rawDelegatedTarget;
    const targetPubId = delegatedTarget?.delegatorPublisherId || userContext.publisherId;
    const targetPubName = delegatedTarget?.delegatorName || userContext.publisherName || 'você';

    if (!targetPubId) {
      const text = 'Vincule seu perfil de publicador para confirmar escalas de apoio.';
      return {
        message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId },
        updatedContext,
        spokenText: text,
      };
    }

    const norm = normText(nlu.rawText);
    let scheduleTypeCode: SupportScheduleTypeCode | undefined;
    if (/\b(som|audio|video|transmissao|palco|zoom)\b/.test(norm)) scheduleTypeCode = 'av_sound';
    else if (/\b(indicador|microfone)\b/.test(norm)) scheduleTypeCode = 'attendants';
    else if (/\blimpeza\b/.test(norm)) scheduleTypeCode = 'cleaning';
    else if (/\bmanutencao\b/.test(norm)) scheduleTypeCode = 'maintenance';

    const actor = buildActorContextFromGate(gate, userContext.publisherId);
    const today = new Date().toISOString().slice(0, 10);
    const endDate = new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10);
    const listRes = await listFn({ startDate: today, endDate, scheduleTypeCode }, actor);

    if (!listRes.ok) {
      const text = listRes.error || 'Não foi possível consultar suas escalas de apoio pendentes.';
      return {
        message: {
          id: messageId,
          sender: 'assistant',
          text,
          timestamp: now,
          intentId: nlu.intentId,
          cardType: 'micro-panel',
          cardData: { status: 'error', title: 'Confirmar Escala de Apoio', description: text },
        },
        updatedContext,
        spokenText: text,
      };
    }

    const myPendingSlots = listRes.rows
      .filter((r) => r.assigneePublisherId === targetPubId && r.status !== 'confirmed')
      .sort((a, b) => a.slotDate.localeCompare(b.slotDate));

    if (myPendingSlots.length === 0) {
      const text = delegatedTarget
        ? `Não encontrei escala de apoio pendente de confirmação para ${targetPubName} nos próximos 45 dias.`
        : 'Não encontrei nenhuma escala de apoio pendente de confirmação para você nos próximos 45 dias.';
      return {
        message: { id: messageId, sender: 'assistant', text, timestamp: now, intentId: nlu.intentId },
        updatedContext,
        spokenText: text,
      };
    }

    const slot = myPendingSlots[0];
    const badge = delegatedTarget ? buildFamilyActingBadge(delegatedTarget.delegatorName) : undefined;
    const desc = `Confirmar a escala de ${slot.templateLabel} em ${formatDateBr(slot.slotDate)} para ${targetPubName}?`;
    updatedContext.pendingAction = {
      intentId: 'confirm-support-slot',
      title: 'Confirmar Escala de Apoio',
      description: desc,
      params: {
        slotId: slot.id,
        assigneePublisherId: targetPubId,
      },
      requiresConfirmation: true,
    };

    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text: desc,
        timestamp: now,
        intentId: nlu.intentId,
        cardType: 'action-preview',
        cardData: {
          title: 'Confirmar Escala de Apoio',
          subtitle: badge,
          description: desc,
          requiresConfirmation: true,
          actionLabel: 'Confirmar escala',
          actionType: 'support.confirmSlot',
        },
      },
      updatedContext,
      spokenText: desc,
    };
  }

  if (nlu.intentId === 'clarify-ambiguity') {
    const text = 'Não há nenhuma ação ou escolha aguardando confirmação no momento. Como posso ajudar?';
    return {
      message: {
        id: messageId,
        sender: 'assistant',
        text,
        timestamp: now,
        intentId: nlu.intentId,
      },
      updatedContext,
      spokenText: text,
    };
  }

  // Fallback honesto para intenções catalogadas ainda sem execução direta neste canal
  return {
    message: {
      id: messageId,
      sender: 'assistant',
      text: 'Esta operação específica ainda não possui execução direta por aqui. Você pode consultar designações, semanas vagas, histórico, pendências, abrir S-140/S-89, registrar ausências, aprovar semanas ou tirar dúvidas sobre regras do motor.',
      timestamp: now,
      intentId: nlu.intentId,
    },
    updatedContext,
    spokenText: 'Esta operação ainda não é executada diretamente por este chat.',
  };
}
