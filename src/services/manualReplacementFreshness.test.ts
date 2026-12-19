import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('./replacementOrchestratorService.ts', import.meta.url), 'utf8');
const start = source.indexOf('    async assertManualReplacementStillEligible(');
const end = source.indexOf('    async directExecutePublisherUpdate(', start);
assert.ok(start >= 0 && end > start);
const js = ts.transpileModule('const guard = { ' + source.slice(start, end) + ' };', {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;

function guard(id: string, status: string, candidate: object) {
    const supabase = { from: (table: string) => ({
        select: () => ({ eq: () => ({ single: async () => ({
            data: table === 'publishers' ? { data: candidate } : { resolved_publisher_id: id, status },
        }) }) }),
    }) };
    return runInNewContext(js + '\nguard;', { supabase }).assertManualReplacementStillEligible({
        id: 'part', resolvedPublisherId: 'old', status: 'PROPOSTA',
    }, 'candidate') as Promise<void>;
}

test('troca recusa parte alterada enquanto o modal estava aberto', async () => {
    await assert.rejects(guard('other', 'PROPOSTA', { isServing: true }), /mudou/);
    await assert.rejects(guard('old', 'DESIGNADA', { isServing: true }), /mudou/);
});
test('troca recusa candidato que passou a estar pausado, impedido, inativo ou fora da participação', async () => {
    for (const data of [{isIndefinitelyPaused: true}, {isNotQualified: true}, {isServing: false}, {requestedNoParticipation: true}]) {
        await assert.rejects(guard('old', 'PROPOSTA', data), /nao esta mais elegivel/);
    }
    await assert.doesNotReject(guard('old', 'PROPOSTA', {isServing: true}));
});
