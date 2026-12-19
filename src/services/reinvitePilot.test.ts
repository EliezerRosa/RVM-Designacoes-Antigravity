import assert from 'node:assert/strict';
import test from 'node:test';
import { runPilot } from '../../supabase/functions/rvm-reinvite-pilot/pilot';

const row = { publisher_id: 'demo', consent_event_id: 1, cycle: '2026-12-01' };
function setup(): {
    trace: string[];
    actions: Parameters<typeof runPilot>[1];
} {
    const trace: string[] = [];
    return {
        trace, actions: {
            candidates: async () => [row],
            reserve: async () => { trace.push('reserve'); return row.cycle; },
            begin: async () => { trace.push('begin'); return 'fixture'; },
            send: async () => { trace.push('send'); return true; },
            finish: async (_id, _cycle, status) => { trace.push(status); },
        },
    };
}
const live = { allowlist: ['demo'], liveEnabled: true, requestLive: true };

test('default dry-run only lists metadata and never writes or sends', async () => {
    const { trace, actions } = setup();
    const result = await runPilot({ ...live, liveEnabled: false }, actions);
    assert.deepEqual(trace, []);
    assert.equal(result.eligible, 1);
    assert.equal(result.dryRun, true);
});
test('revocation while reserved and duplicate invocation never hit the transport', async () => {
    const { trace, actions } = setup();
    actions.begin = async () => null;
    await runPilot(live, actions);
    assert.deepEqual(trace, ['reserve']);
    trace.length = 0;
    actions.reserve = async () => null;
    await runPilot(live, actions);
    assert.deepEqual(trace, []);
});
test('transport errors are recorded as uncertain, without automatic retry', async () => {
    const { trace, actions } = setup();
    actions.send = async () => { trace.push('send'); throw new Error('timeout'); };
    assert.equal((await runPilot(live, actions)).uncertain, 1);
    assert.deepEqual(trace, ['reserve', 'begin', 'send', 'uncertain']);
});
test('sending is possible only with both switches and an explicit allowlist', async () => {
    const { trace, actions } = setup();
    await runPilot({ ...live, requestLive: false }, actions);
    await runPilot({ ...live, allowlist: [] }, actions);
    await runPilot({ ...live, allowlist: ['someone-else'] }, actions);
    assert.deepEqual(trace, []);
    assert.equal((await runPilot(live, actions)).sent, 1);
    assert.deepEqual(trace, ['reserve', 'begin', 'send', 'sent']);
});
