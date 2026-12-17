import type { HistoryRecord, Publisher, WorkbookPart } from '../../types';
import { agentActionService, type AgentAction, type AgentActionType } from '../../services/agentActionService';
import { ALL_AGENT_ACTIONS } from '../../services/permissionService';
import type { VoiceAgentToolPort, VoiceAgentToolRequest, VoiceAgentToolResult } from '../../features/voice-agent/ports/contracts';

interface RvmVoiceToolContext {
    parts: WorkbookPart[];
    publishers: Publisher[];
    history: HistoryRecord[];
    currentWeekId?: string;
}

const KNOWN_ACTIONS = new Set<string>(ALL_AGENT_ACTIONS);

/**
 * Único ponto em que o Voice Agent conhece o RVM legado.
 * A autorização real continua dentro de agentActionService e da RPC server-side.
 */
export class RvmVoiceToolAdapter implements VoiceAgentToolPort {
    constructor(private readonly context: () => RvmVoiceToolContext) {}

    async execute(request: VoiceAgentToolRequest): Promise<VoiceAgentToolResult> {
        const actionType = request.name.toUpperCase();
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
        return { ok: result.success, spokenSummary: result.message, data: result.data };
    }
}
