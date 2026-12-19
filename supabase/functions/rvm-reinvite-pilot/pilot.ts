export type Candidate = { publisher_id: string; consent_event_id: number; cycle: string };
export type Outcome = 'sent' | 'uncertain';

type Operations = {
    candidates: (allowlist: string[]) => Promise<Candidate[]>;
    reserve: (candidate: Candidate) => Promise<string | null>;
    begin: (publisherId: string, cycle: string) => Promise<string | null>;
    send: (phone: string) => Promise<boolean>;
    finish: (publisherId: string, cycle: string, outcome: Outcome) => Promise<void>;
};

export async function runPilot(config: {
    allowlist: string[];
    liveEnabled: boolean;
    requestLive: boolean;
}, actions: Operations) {
    const allowlist = [...new Set(config.allowlist.map(id => id.trim()).filter(Boolean))];
    if (allowlist.length > 20) throw new Error('Invalid pilot scope');
    const dryRun = !config.liveEnabled || !config.requestLive;
    const counts = { dryRun, eligible: 0, skipped: 0, sent: 0, uncertain: 0, pendingReview: 0 };
    if (!allowlist.length) return counts;
    const candidates = (await actions.candidates(allowlist)).filter(row => allowlist.includes(row.publisher_id));
    counts.eligible = candidates.length;
    if (dryRun) return counts;
    for (const candidate of candidates) {
        const cycle = await actions.reserve(candidate);
        if (!cycle) { counts.skipped++; continue; }
        const phone = await actions.begin(candidate.publisher_id, cycle);
        if (!phone) { counts.skipped++; continue; }
        let outcome: Outcome = 'uncertain';
        try {
            if (await actions.send(phone)) outcome = 'sent';
        } catch { /* Never retry an ambiguous remote outcome. */ }
        counts[outcome]++;
        try {
            await actions.finish(candidate.publisher_id, cycle, outcome);
        } catch {
            // The "sending" reservation still prevents duplicate delivery.
            counts.pendingReview++;
        }
    }
    return counts;
}
