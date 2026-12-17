export type VoiceAgentToolKind = 'query' | 'command';

export interface VoiceAgentToolRequest {
    id: string;
    kind: VoiceAgentToolKind;
    name: string;
    input: Record<string, unknown>;
    /** Escritas nunca podem ser executadas sem confirmação contextual. */
    requiresConfirmation: boolean;
    /** Human-friendly label set by the host adapter, never by the model. */
    confirmationLabel?: string;
    /** Fail-closed rejection set by the host adapter before execution. */
    rejectionReason?: string;
}

export interface VoiceAgentToolResult {
    ok: boolean;
    spokenSummary: string;
    data?: unknown;
}

export interface VoiceAgentIdentity {
    userId: string | null;
    displayName: string;
    capabilities: readonly string[];
}

export interface VoiceAgentModelPort {
    respond(input: {
        transcript: string;
        identity: VoiceAgentIdentity;
        previousTurns: readonly string[];
    }): Promise<{ spokenText: string; tool?: VoiceAgentToolRequest }>;
}

export interface VoiceAgentToolPort {
    /** Reclassifica a tool no limite de confiança antes de qualquer execução. */
    prepare(request: VoiceAgentToolRequest): Promise<VoiceAgentToolRequest>;
    execute(request: VoiceAgentToolRequest): Promise<VoiceAgentToolResult>;
}
