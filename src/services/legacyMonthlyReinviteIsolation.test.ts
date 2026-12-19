import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function readSource(relative: string) {
    const url = new URL(relative, import.meta.url);
    return ts.createSourceFile(url.pathname, readFileSync(url, 'utf8'), ts.ScriptTarget.Latest, true);
}
const cron = readSource('../../supabase/functions/cron-whatsapp-reminders/index.ts');
const webhook = readSource('../../supabase/functions/zapi-smart-webhook/index.ts');

test('ciclo mensal mantém importação e aviso CS/SRVM/Admin sem reconvites diretos', async () => {
    const monthly = cron.statements.find((n): n is ts.FunctionDeclaration =>
        ts.isFunctionDeclaration(n) && n.name?.text === 'runMonthlyCycle');
    assert.ok(monthly);
    const js = ts.transpileModule(monthly.getText(cron), {
        compilerOptions: { target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const sent: Array<[string, string]> = [];
    const logs: string[] = [];
    const settings: string[] = [];
    let duplicateSrvm = false;
    const table = {
        select: () => table,
        in: async () => ({ data: [] }),
        eq: () => table,
        maybeSingle: async () => ({ data: null }),
        upsert: async (row: { key: string }) => { settings.push(row.key); },
        then: (cb: (value: { data: unknown[] }) => unknown) => Promise.resolve({ data: [] }).then(cb),
    };
    const run = runInNewContext(js + '\nrunMonthlyCycle;', {
        supabase: { from: () => table },
        ACQUIESCENCE_CONDITIONS: ['Ancião'],
        APP_BASE_URL: 'https://example.invalid',
        checkDispatched: async (id: string) => duplicateSrvm && id === 'srvm',
        sendButtonActionsViaEdge: async () => { assert.fail('reconvite legado não pode enviar botões'); },
        sendTextViaEdge: async (to: string, body: string) => {
            sent.push([to, body]);
            return { ok: true, messageId: 'simulado' };
        },
        logDispatchDirect: async (_: string, key: string) => { logs.push(key); },
    }) as (people: object[], date: Date) => Promise<string[]>;
    const people = [
        { id: 'no', name: 'Pessoa A', phone: 'no', isServing: true, requestedNoParticipation: true },
        { id: 'helper', name: 'Pessoa B', phone: 'helper', isServing: true, isHelperOnly: true },
        { id: 'cs', name: 'CS', phone: 'cs', funcao: 'Secretário' },
        { id: 'srvm', name: 'SRVM', phone: 'srvm', funcao: 'Superintendente da Reunião Vida e Ministério' },
        { id: 'admin', name: 'Admin', phone: 'admin', role: 'admin' },
    ];
    const date = new Date(2026, 11, 1, 12);
    await run(people, date);
    assert.deepEqual(sent.map(([to]) => to), ['cs', 'srvm', 'admin']);
    assert.ok(sent.every(([, body]) => body.includes('Pessoa A') && body.includes('Pessoa B')));
    assert.deepEqual(settings, ['pending_auto_import']);
    assert.deepEqual(logs, ['cs', 'srvm', 'admin'].map(id => 'RELATORIO_COMISSAO_2026-12_' + id));

    duplicateSrvm = true;
    sent.length = 0;
    await run(people, date);
    assert.deepEqual(sent.map(([to]) => to), ['cs', 'admin']);
});

test('eventos antigos não gravam preferência nem enviam mensagens', () => {
    const names = ['REVERTER_NAO_PARTICIPAR', 'REVERTER_SO_AJUDANTE'];
    let legacy: ts.IfStatement | undefined;
    function scan(n: ts.Node) {
        if (ts.isIfStatement(n) && names.every(name => n.expression.getText(webhook).includes(name))) legacy = n;
        ts.forEachChild(n, scan);
    }
    scan(webhook);
    assert.ok(legacy);
    const branch = legacy as ts.IfStatement;
    for (const intent of names) {
        const script = branch.getText(webhook).slice(0, branch.thenStatement.end - branch.getStart(webhook));
        const ctx = { detectedIntent: intent, actionTaken: 'NONE' };
        runInNewContext(script, ctx); // No database or messaging dependencies.
        assert.equal(ctx.actionTaken, 'IGNORED_LEGACY_MONTHLY_REINVITE');
    }
    assert.ok(branch.elseStatement?.getText(webhook).startsWith('if (detectedIntent === "CONFIRMAR")'));
});
