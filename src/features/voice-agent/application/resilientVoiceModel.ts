import type { VoiceAgentModelPort } from '../ports/contracts';

/** Prioriza o modelo privado local e preserva comandos úteis quando ele estiver offline. */
export class ResilientVoiceModel implements VoiceAgentModelPort {
    private readonly primary: VoiceAgentModelPort;
    private readonly fallback: VoiceAgentModelPort;

    constructor(primary: VoiceAgentModelPort, fallback: VoiceAgentModelPort) {
        this.primary = primary;
        this.fallback = fallback;
    }

    async respond(input: Parameters<VoiceAgentModelPort['respond']>[0]) {
        try {
            return await this.primary.respond(input);
        } catch {
            return this.fallback.respond(input);
        }
    }
}
