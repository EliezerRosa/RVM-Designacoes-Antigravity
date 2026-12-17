import assert from 'node:assert/strict';
import test from 'node:test';
import { ResilientVoiceModel } from '../application/resilientVoiceModel';
import type { VoiceAgentModelPort } from '../ports/contracts';

const input = {
    transcript: 'Minhas designações',
    identity: { userId: 'u-1', displayName: 'Teste', capabilities: [] },
    previousTurns: [],
};

test('ResilientVoiceModel prioriza o modelo local quando ele responde', async () => {
    const primary: VoiceAgentModelPort = { respond: async () => ({ spokenText: 'Resposta local.' }) };
    const fallback: VoiceAgentModelPort = { respond: async () => ({ spokenText: 'Fallback.' }) };
    const model = new ResilientVoiceModel(primary, fallback);

    assert.equal((await model.respond(input)).spokenText, 'Resposta local.');
});

test('ResilientVoiceModel usa fallback determinístico quando o modelo local falha', async () => {
    const primary: VoiceAgentModelPort = { respond: async () => { throw new Error('offline'); } };
    const fallback: VoiceAgentModelPort = { respond: async () => ({ spokenText: 'Resposta determinística.' }) };
    const model = new ResilientVoiceModel(primary, fallback);

    assert.equal((await model.respond(input)).spokenText, 'Resposta determinística.');
});
