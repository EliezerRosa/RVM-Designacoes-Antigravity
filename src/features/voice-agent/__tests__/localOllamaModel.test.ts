import assert from 'node:assert/strict';
import test from 'node:test';
import { LocalOllamaModel } from '../infra/localOllamaModel';

const input = {
    transcript: 'Minhas designações',
    identity: { userId: 'u-1', displayName: 'Teste', capabilities: ['QUERY_PUBLISHER_ASSIGNMENTS'] },
    previousTurns: ['Usuário: Olá'],
};

test('LocalOllamaModel chama apenas o endpoint local e interpreta JSON de tool', async () => {
    let receivedBody = '';
    const model = new LocalOllamaModel(
        'http://127.0.0.1:11434/api/generate',
        'modelo-teste',
        async (_url, init) => {
            receivedBody = String(init?.body || '');
            return new Response(JSON.stringify({
                response: '{"spokenText":"Vou consultar.","tool":{"name":"QUERY_PUBLISHER_ASSIGNMENTS","input":{"self":true}}}',
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        },
    );

    const reply = await model.respond(input);
    assert.equal(reply.spokenText, 'Vou consultar.');
    assert.equal(reply.tool?.name, 'QUERY_PUBLISHER_ASSIGNMENTS');
    assert.deepEqual(reply.tool?.input, { self: true });
    assert.match(receivedBody, /modelo-teste/);
    assert.match(receivedBody, /QUERY_PUBLISHER_ASSIGNMENTS/);
});

test('LocalOllamaModel bloqueia endpoint remoto antes de enviar o transcript', async () => {
    let calls = 0;
    const model = new LocalOllamaModel(
        'https://example.com/api/generate',
        'modelo-teste',
        async () => {
            calls++;
            return new Response('{}');
        },
    );

    await assert.rejects(model.respond(input), /endereço local/i);
    assert.equal(calls, 0);
});

test('LocalOllamaModel aborta resposta local que excede o limite de tempo', async () => {
    const model = new LocalOllamaModel(
        'http://localhost:11434/api/generate',
        'modelo-teste',
        async (_url, init) => new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
        1,
    );

    await assert.rejects(model.respond(input), /não respondeu a tempo/i);
});
