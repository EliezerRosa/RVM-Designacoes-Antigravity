import type { VoiceAgentModelPort, VoiceAgentToolRequest } from '../ports/contracts';

interface OllamaResponse {
    response?: string;
}

interface LocalVoiceAgentReply {
    spokenText?: unknown;
    tool?: Partial<VoiceAgentToolRequest>;
}

type VoiceAgentFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
const MAX_SPOKEN_TEXT_LENGTH = 600;

function asSafeSpokenText(value: unknown, fallback: string): string {
    if (typeof value !== 'string') return fallback;
    return value.trim().slice(0, MAX_SPOKEN_TEXT_LENGTH) || fallback;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireLoopbackEndpoint(value: string): string {
    let url: URL;
    try {
        url = new URL(value);
    } catch {
        throw new Error('O endereço do modelo local é inválido.');
    }
    const host = url.hostname.toLowerCase();
    const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
    if (!isLoopback || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
        throw new Error('Por privacidade, o modelo de voz deve usar um endereço local (localhost).');
    }
    return url.toString();
}

function parseReply(raw: string): { spokenText: string; tool?: VoiceAgentToolRequest } {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start < 0 || end <= start) return { spokenText: asSafeSpokenText(raw, 'Não consegui formular uma resposta.') };
    try {
        const parsed = JSON.parse(raw.slice(start, end + 1)) as LocalVoiceAgentReply;
        const spokenText = asSafeSpokenText(parsed.spokenText, '');
        const candidate = parsed.tool;
        const name = typeof candidate?.name === 'string' ? candidate.name.trim() : '';
        if (!candidate || !name || name.length > 80) return { spokenText: spokenText || 'Não consegui formular uma resposta.' };
        return {
            spokenText: spokenText || 'Vou preparar essa ação.',
            tool: {
                id: crypto.randomUUID(),
                // Estes campos são deliberadamente reclassificados pelo adaptador.
                kind: candidate.kind === 'command' ? 'command' : 'query',
                name,
                input: isPlainRecord(candidate.input) ? candidate.input : {},
                requiresConfirmation: Boolean(candidate.requiresConfirmation),
            },
        };
    } catch {
        return { spokenText: asSafeSpokenText(raw, 'Não consegui entender a resposta do modelo local.') };
    }
}

/** Modelo local Ollama: sem chave e sem envio de dados para provedores externos. */
export class LocalOllamaModel implements VoiceAgentModelPort {
    private readonly endpoint: string;
    private readonly model: string;
    private readonly fetchImpl: VoiceAgentFetch;
    private readonly timeoutMs: number;

    constructor(
        endpoint = import.meta.env.VITE_VOICE_AGENT_OLLAMA_URL || 'http://127.0.0.1:11434/api/generate',
        model = import.meta.env.VITE_VOICE_AGENT_OLLAMA_MODEL || 'qwen3:8b',
        fetchImpl: VoiceAgentFetch = (input, init) => fetch(input, init),
        timeoutMs = 15_000,
    ) {
        this.endpoint = endpoint;
        this.model = model;
        this.fetchImpl = fetchImpl;
        this.timeoutMs = timeoutMs;
    }

    async respond({ transcript, identity, previousTurns }: Parameters<VoiceAgentModelPort['respond']>[0]) {
        const prompt = [
            'Voce e um assistente de voz conciso. Responda em pt-BR.',
            'Nunca invente fatos do RVM. Para executar uma ferramenta, responda SOMENTE JSON:',
            '{"spokenText":"frase curta", "tool":{"name":"NOME_DA_ACAO_RVM", "input":{}}}',
            'Para perguntas sem ferramenta, responda JSON: {"spokenText":"frase curta"}.',
            `Usuario: ${identity.displayName}. Ações permitidas: ${identity.capabilities.join(', ') || 'nenhuma'}. Use somente essa lista.`,
            ...previousTurns,
            `Pedido atual: ${transcript}`,
        ].join('\n');
        const endpoint = requireLoopbackEndpoint(this.endpoint);
        const controller = new AbortController();
        const timeoutId = globalThis.setTimeout(() => controller.abort(), this.timeoutMs);
        try {
            const response = await this.fetchImpl(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ model: this.model, prompt, stream: false, format: 'json', options: { temperature: 0.2 } }),
                signal: controller.signal,
            });
            if (!response.ok) throw new Error(`Modelo local indisponível (${response.status}).`);
            const data = await response.json() as OllamaResponse;
            return parseReply(data.response || '');
        } catch (error) {
            if (controller.signal.aborted) throw new Error('Modelo local não respondeu a tempo.');
            throw error;
        } finally {
            globalThis.clearTimeout(timeoutId);
        }
    }
}
