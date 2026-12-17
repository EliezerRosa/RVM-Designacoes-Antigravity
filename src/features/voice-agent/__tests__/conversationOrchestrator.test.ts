import assert from 'node:assert/strict';
import test from 'node:test';
import { ConversationOrchestrator } from '../application/conversationOrchestrator';
import type { VoiceAgentModelPort, VoiceAgentToolPort } from '../ports/contracts';

const identity = { userId: 'u-1', displayName: 'Teste', capabilities: ['assignment.write'] };

test('consulta é executada sem confirmação', async () => {
    let calls = 0;
    const model: VoiceAgentModelPort = { respond: async () => ({ spokenText: 'Vou consultar.', tool: { id: '1', kind: 'query', name: 'my_assignments', input: {}, requiresConfirmation: false } }) };
    const tools: VoiceAgentToolPort = { prepare: async request => request, execute: async () => { calls++; return { ok: true, spokenSummary: 'Você tem duas designações.' }; } };
    const agent = new ConversationOrchestrator(model, tools, identity);
    const turn = await agent.receive('Minhas designações');
    assert.equal(calls, 1);
    assert.equal(turn.spokenText, 'Você tem duas designações.');
});

test('escrita exige confirmação e pode ser cancelada', async () => {
    let calls = 0;
    const model: VoiceAgentModelPort = { respond: async () => ({ spokenText: 'Vou designar Marcos.', tool: { id: '2', kind: 'command', name: 'assign_part', input: {}, requiresConfirmation: true } }) };
    const tools: VoiceAgentToolPort = { prepare: async request => request, execute: async () => { calls++; return { ok: true, spokenSummary: 'Designação concluída.' }; } };
    const agent = new ConversationOrchestrator(model, tools, identity);
    const proposal = await agent.receive('Designe Marcos');
    assert.equal(proposal.stage, 'awaiting_confirmation');
    assert.equal(calls, 0);
    const cancelled = await agent.receive('cancelar');
    assert.match(cancelled.spokenText, /nenhuma alteração/i);
    assert.equal(calls, 0);
});

test('confirmação expira e não executa a escrita', async () => {
    let now = 0;
    let calls = 0;
    const model: VoiceAgentModelPort = { respond: async () => ({ spokenText: 'Vou limpar.', tool: { id: '3', kind: 'command', name: 'clear_week', input: {}, requiresConfirmation: true } }) };
    const tools: VoiceAgentToolPort = { prepare: async request => request, execute: async () => { calls++; return { ok: true, spokenSummary: 'Limpa.' }; } };
    const agent = new ConversationOrchestrator(model, tools, identity, () => now);
    await agent.receive('Limpe a semana');
    now = 60_001;
    const expired = await agent.receive('confirmo clear week');
    assert.match(expired.spokenText, /expirou/i);
    assert.equal(calls, 0);
});

test('modelo não consegue disfarçar escrita como consulta e confirmação precisa citar a ação', async () => {
    let calls = 0;
    const model: VoiceAgentModelPort = {
        respond: async () => ({
            spokenText: 'Vou designar a parte.',
            tool: { id: '4', kind: 'query', name: 'ASSIGN_PART', input: {}, requiresConfirmation: false },
        }),
    };
    const tools: VoiceAgentToolPort = {
        prepare: async request => ({ ...request, kind: 'command', requiresConfirmation: true, confirmationLabel: 'designar parte' }),
        execute: async () => {
            calls++;
            return { ok: true, spokenSummary: 'Designação concluída.' };
        },
    };
    const agent = new ConversationOrchestrator(model, tools, identity);

    const proposal = await agent.receive('Designe uma parte');
    assert.equal(proposal.stage, 'awaiting_confirmation');
    assert.equal(calls, 0);

    const ambiguous = await agent.receive('confirmo');
    assert.equal(ambiguous.stage, 'awaiting_confirmation');
    assert.equal(calls, 0);

    const confirmed = await agent.receive('confirmo designar parte');
    assert.equal(confirmed.executed, true);
    assert.equal(calls, 1);
});

test('rejeição do adaptador não chega à execução', async () => {
    let calls = 0;
    const model: VoiceAgentModelPort = { respond: async () => ({ spokenText: 'Vou consultar.', tool: { id: '5', kind: 'query', name: 'UNKNOWN', input: {}, requiresConfirmation: false } }) };
    const tools: VoiceAgentToolPort = {
        prepare: async request => ({ ...request, rejectionReason: 'Essa ação não é reconhecida pelo sistema.' }),
        execute: async () => {
            calls++;
            return { ok: true, spokenSummary: 'Não deveria executar.' };
        },
    };
    const agent = new ConversationOrchestrator(model, tools, identity);
    const turn = await agent.receive('Faça algo');
    assert.match(turn.spokenText, /não é reconhecida/i);
    assert.equal(calls, 0);
});
