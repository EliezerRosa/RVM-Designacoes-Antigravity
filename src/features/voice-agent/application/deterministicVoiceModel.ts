import type { VoiceAgentModelPort, VoiceAgentToolRequest } from '../ports/contracts';

function makeTool(name: string, input: Record<string, unknown> = {}): VoiceAgentToolRequest {
    const normalized = name.toUpperCase();
    const writes = new Set(['GENERATE_WEEK', 'ASSIGN_PART', 'CLEAR_WEEK', 'CLEAR_RANGE', 'SEND_S89', 'SEND_S140', 'UPDATE_AVAILABILITY']);
    return { id: crypto.randomUUID(), kind: writes.has(normalized) ? 'command' : 'query', name: normalized, input, requiresConfirmation: writes.has(normalized) };
}

/**
 * Primeiro nível gratuito: cobre comandos seguros mesmo quando nenhum modelo
 * local/cloud está disponível. Perguntas não reconhecidas recebem resposta
 * honesta em vez de fingir conhecimento.
 */
export const deterministicVoiceModel: VoiceAgentModelPort = {
    async respond({ transcript }) {
        const text = transcript.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        if (/minhas? designac/.test(text)) {
            return { spokenText: 'Vou consultar suas designações.', tool: makeTool('QUERY_PUBLISHER_ASSIGNMENTS', { self: true }) };
        }
        if (/partes? (vagas|pendentes)|falta designar/.test(text)) {
            return { spokenText: 'Vou verificar as partes pendentes.', tool: makeTool('QUERY_VACANT_PARTS') };
        }
        if (/regras?|elegibilidade/.test(text)) {
            return { spokenText: 'Vou consultar as regras de elegibilidade.', tool: makeTool('GET_ENGINE_RULES') };
        }
        return { spokenText: 'Ainda não tenho um modelo de linguagem local configurado para essa pergunta aberta. Posso consultar suas designações, partes pendentes ou explicar regras do RVM.' };
    },
};
