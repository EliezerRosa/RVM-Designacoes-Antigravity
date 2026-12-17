import type { HistoryRecord, Publisher, WorkbookPart } from '../../types';
import { agentActionService, WRITE_AGENT_ACTIONS, type ActionResult, type AgentAction, type AgentActionType } from '../../services/agentActionService';
import { ALL_AGENT_ACTIONS, type PublisherAccessScope } from '../../services/permissionService';
import type { VoiceAgentToolPort, VoiceAgentToolRequest, VoiceAgentToolResult } from '../../features/voice-agent/ports/contracts';

interface RvmVoiceToolContext {
    parts: WorkbookPart[];
    publishers: Publisher[];
    history: HistoryRecord[];
    currentWeekId?: string;
    /** Nome canônico do usuário atual, usado apenas para a consulta explícita "minhas designações". */
    actorPublisherName?: string;
    publisherScope?: PublisherAccessScope;
    onActionResult?: (result: ActionResult) => void;
}

const KNOWN_ACTIONS = new Set<string>(ALL_AGENT_ACTIONS);
const SELF_SCOPED_PUBLISHER_QUERIES = new Set<AgentActionType>([
    'QUERY_PUBLISHER_ASSIGNMENTS',
    'QUERY_ELIGIBILITY',
    'QUERY_PUBLISHER_PROFILE',
    'QUERY_COOLDOWN_STATUS',
    'QUERY_LAST_PARTICIPATION',
]);
const SELF_SCOPED_BLOCKED_QUERIES = new Set<AgentActionType>([
    'QUERY_PUBLISHER_LIST',
    'QUERY_ANALYTICS',
    'GET_ANALYTICS',
    'FETCH_DATA',
]);
const UI_RESULT_ACTIONS = new Set<AgentActionType>(['NAVIGATE_WEEK', 'SHOW_MODAL']);
const CONFIRMATION_LABELS: Partial<Record<AgentActionType, string>> = {
    GENERATE_WEEK: 'gerar semana',
    ASSIGN_PART: 'designar parte',
    APPROVE_PROPOSAL: 'aprovar proposta',
    REJECT_PROPOSAL: 'recusar proposta',
    COMPLETE_PART: 'concluir parte',
    CLEAR_WEEK: 'limpar semana',
    CLEAR_RANGE: 'limpar período',
    UPDATE_AVAILABILITY: 'alterar disponibilidade',
    SEND_S89: 'enviar s 89',
    SEND_S140: 'enviar s 140',
};

/**
 * Único ponto em que o Voice Agent conhece o RVM legado.
 * A autorização real continua dentro de agentActionService e da RPC server-side.
 */
export class RvmVoiceToolAdapter implements VoiceAgentToolPort {
    private readonly context: () => RvmVoiceToolContext;

    constructor(context: () => RvmVoiceToolContext) {
        this.context = context;
    }

    async prepare(request: VoiceAgentToolRequest): Promise<VoiceAgentToolRequest> {
        const actionType = (typeof request.name === 'string' ? request.name.trim().toUpperCase() : '') as AgentActionType;
        if (!KNOWN_ACTIONS.has(actionType)) {
            return {
                ...request,
                name: actionType,
                kind: 'query',
                requiresConfirmation: false,
                rejectionReason: 'Essa ação não é reconhecida pelo sistema.',
            };
        }

        const current = this.context();
        const isWrite = WRITE_AGENT_ACTIONS.has(actionType);
        const input = { ...request.input };

        // Um perfil limitado nunca pode transformar a fala em consulta sobre
        // outro irmão: o alvo pessoal é reescrito pelo contexto autenticado.
        if (current.publisherScope?.accessLevel === 'self' && !current.publisherScope.isAdmin) {
            if (SELF_SCOPED_BLOCKED_QUERIES.has(actionType)) {
                return {
                    ...request,
                    name: actionType,
                    kind: 'query',
                    requiresConfirmation: false,
                    rejectionReason: 'Essa consulta não está disponível para o seu perfil de acesso.',
                };
            }
            if (SELF_SCOPED_PUBLISHER_QUERIES.has(actionType)) {
                if (!current.actorPublisherName) {
                    return {
                        ...request,
                        name: actionType,
                        kind: 'query',
                        requiresConfirmation: false,
                        rejectionReason: 'Não consegui identificar seu cadastro para esta consulta.',
                    };
                }
                input.publisherName = current.actorPublisherName;
                input.self = true;
            }
        } else if (actionType === 'QUERY_PUBLISHER_ASSIGNMENTS' && input.self === true && !input.publisherName && current.actorPublisherName) {
            // Mesmo em escopo amplo, "minhas designações" mantém o alvo explícito.
            input.publisherName = current.actorPublisherName;
        }

        return {
            ...request,
            name: actionType,
            input,
            kind: isWrite ? 'command' : 'query',
            requiresConfirmation: isWrite,
            confirmationLabel: isWrite
                ? (CONFIRMATION_LABELS[actionType] || actionType.toLowerCase().replace(/_/g, ' '))
                : undefined,
            rejectionReason: undefined,
        };
    }

    async execute(request: VoiceAgentToolRequest): Promise<VoiceAgentToolResult> {
        const actionType = request.name.trim().toUpperCase();
        if (!KNOWN_ACTIONS.has(actionType)) {
            return { ok: false, spokenSummary: 'Essa ação não é reconhecida pelo sistema.' };
        }

        const current = this.context();
        const action: AgentAction = {
            type: actionType as AgentActionType,
            params: request.input,
            description: `Comando por voz: ${request.name}`,
        };
        const result = await agentActionService.executeAction(
            action,
            current.parts,
            current.publishers,
            current.history,
            current.currentWeekId,
        );
        if (result.success && (WRITE_AGENT_ACTIONS.has(action.type) || (result.actionType && UI_RESULT_ACTIONS.has(result.actionType)))) {
            current.onActionResult?.(result);
        }
        return { ok: result.success, spokenSummary: result.message, data: result.data };
    }
}
