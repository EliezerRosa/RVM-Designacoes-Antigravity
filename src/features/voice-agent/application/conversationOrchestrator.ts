import type {
    VoiceAgentIdentity,
    VoiceAgentModelPort,
    VoiceAgentToolPort,
    VoiceAgentToolRequest,
} from '../ports/contracts';

export type VoiceAgentStage = 'idle' | 'listening' | 'thinking' | 'awaiting_confirmation' | 'executing' | 'speaking';

export interface VoiceAgentTurn {
    stage: VoiceAgentStage;
    spokenText: string;
    executed?: boolean;
}

interface PendingConfirmation {
    request: VoiceAgentToolRequest;
    expiresAt: number;
}

const CONFIRMATION_TTL_MS = 60_000;

function normalize(text: string): string {
    return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
}

function isCancel(text: string): boolean {
    return /^(cancelar|cancela|nao|pare|parar)$/.test(normalize(text));
}

function isContextualConfirmation(text: string, request: VoiceAgentToolRequest): boolean {
    const normalized = normalize(text);
    if (!/^confirmo\b/.test(normalized)) return false;
    const label = normalize(request.confirmationLabel || request.name).replace(/[_-]/g, ' ');
    return normalized.includes(label);
}

/**
 * Núcleo puro do chat por voz. Não conhece React, Supabase, DAV nem tipos do RVM.
 * O adaptador hospedeiro é responsável por transformar tools em ações reais.
 */
export class ConversationOrchestrator {
    private pending: PendingConfirmation | null = null;
    private readonly previousTurns: string[] = [];
    private readonly model: VoiceAgentModelPort;
    private readonly tools: VoiceAgentToolPort;
    private readonly identity: VoiceAgentIdentity;
    private readonly now: () => number;

    constructor(
        model: VoiceAgentModelPort,
        tools: VoiceAgentToolPort,
        identity: VoiceAgentIdentity,
        now: () => number = () => Date.now(),
    ) {
        this.model = model;
        this.tools = tools;
        this.identity = identity;
        this.now = now;
    }

    async receive(transcript: string): Promise<VoiceAgentTurn> {
        const text = transcript.trim();
        if (!text) return { stage: 'idle', spokenText: 'Não consegui ouvir. Pode repetir?' };

        if (this.pending) {
            if (this.pending.expiresAt <= this.now()) {
                this.pending = null;
                return { stage: 'idle', spokenText: 'A confirmação expirou. Faça o pedido novamente.' };
            }
            if (isCancel(text)) {
                this.pending = null;
                return { stage: 'idle', spokenText: 'Certo, nenhuma alteração foi feita.' };
            }
            if (isContextualConfirmation(text, this.pending.request)) {
                const request = this.pending.request;
                this.pending = null;
                const result = await this.tools.execute(request);
                return { stage: 'speaking', spokenText: result.spokenSummary, executed: result.ok };
            }
            return { stage: 'awaiting_confirmation', spokenText: 'Para confirmar, diga “confirmo” ou diga “cancelar”.' };
        }

        if (isCancel(text)) return { stage: 'idle', spokenText: 'Não há nenhuma ação pendente.' };

        const response = await this.model.respond({ transcript: text, identity: this.identity, previousTurns: this.previousTurns.slice(-8) });
        this.previousTurns.push(`Usuário: ${text}`, `Agente: ${response.spokenText}`);
        if (this.previousTurns.length > 16) this.previousTurns.splice(0, this.previousTurns.length - 16);

        if (!response.tool) return { stage: 'speaking', spokenText: response.spokenText };
        // A tool vinda de um modelo nunca é confiável. O adaptador hospedeiro
        // decide se ela é leitura ou escrita antes de o núcleo agir.
        const tool = await this.tools.prepare(response.tool);
        if (tool.rejectionReason) return { stage: 'speaking', spokenText: tool.rejectionReason, executed: false };
        if (!tool.requiresConfirmation && tool.kind === 'query') {
            const result = await this.tools.execute(tool);
            return { stage: 'speaking', spokenText: result.spokenSummary, executed: result.ok };
        }

        this.pending = { request: tool, expiresAt: this.now() + CONFIRMATION_TTL_MS };
        return {
            stage: 'awaiting_confirmation',
            spokenText: `${response.spokenText} Para confirmar, diga “confirmo ${tool.confirmationLabel || tool.name.replace(/[_-]/g, ' ')}”.`,
        };
    }
}
