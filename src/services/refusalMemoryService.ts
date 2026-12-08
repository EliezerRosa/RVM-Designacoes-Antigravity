import { supabase } from '../lib/supabase';

// Memória de Recusa (M-12): quem recusou numa semana fica inelegível para QUALQUER parte dessa semana.
// Fonte: refusal_logs (portal, Z-API e agente gravam ali). Cache curto + deduplicação in-flight para
// evitar rajadas de N selects simultâneos na mesma semana e jamais envenenar o cache em caso de erro.
const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { names: string[]; ts: number }>();
const inFlight = new Map<string, Promise<string[]>>();

function isTransientAbortError(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;
    const e = err as { name?: string; message?: string };
    return e.name === 'AbortError' || /aborted/i.test(String(e.message || ''));
}

async function fetchRefusalLogsWithRetry(weekIds: string[]): Promise<{
    data: Array<{ week_id?: string | null; publisher_name?: string | null }> | null;
    error: { name?: string; message?: string } | null;
}> {
    let data: Array<{ week_id?: string | null; publisher_name?: string | null }> | null = null;
    let error: { name?: string; message?: string } | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
        const res = await supabase
            .from('refusal_logs')
            .select('week_id, publisher_name')
            .in('week_id', weekIds);
        data = (res.data as Array<{ week_id?: string | null; publisher_name?: string | null }> | null) ?? null;
        error = res.error;
        if (!error || !isTransientAbortError(error)) break;
        await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
    }
    return { data, error };
}

export async function loadRefusedNamesByWeek(weekIds: string[]): Promise<Record<string, string[]>> {
    const result: Record<string, string[]> = {};
    const unique = [...new Set(weekIds.filter(Boolean))];
    const toFetch: string[] = [];
    const pendingWaits: Array<{ weekId: string; promise: Promise<string[]> }> = [];
    const now = Date.now();

    for (const weekId of unique) {
        const hit = cache.get(weekId);
        if (hit && now - hit.ts < CACHE_TTL_MS) {
            result[weekId] = hit.names;
            continue;
        }
        const existingFlight = inFlight.get(weekId);
        if (existingFlight) {
            pendingWaits.push({ weekId, promise: existingFlight });
            continue;
        }
        toFetch.push(weekId);
    }

    if (toFetch.length > 0) {
        const batchPromise = fetchRefusalLogsWithRetry(toFetch);

        for (const weekId of toFetch) {
            const weekPromise = batchPromise
                .then(({ data, error }) => {
                    if (error) {
                        // Nunca grava lista vazia no cache em caso de erro (evita ocultar recusas M-12 por 60s)
                        return cache.get(weekId)?.names || [];
                    }
                    const names = [...new Set((data || [])
                        .filter(row => row.week_id === weekId)
                        .map(row => String(row.publisher_name || '').trim())
                        .filter(Boolean))];
                    cache.set(weekId, { names, ts: Date.now() });
                    return names;
                })
                .finally(() => {
                    if (inFlight.get(weekId) === weekPromise) {
                        inFlight.delete(weekId);
                    }
                });
            inFlight.set(weekId, weekPromise);
            pendingWaits.push({ weekId, promise: weekPromise });
        }

        const { error } = await batchPromise;
        if (error) {
            console.error('[refusalMemoryService] Erro ao carregar refusal_logs:', error);
        }
    }

    if (pendingWaits.length > 0) {
        const resolved = await Promise.all(pendingWaits.map(async item => ({
            weekId: item.weekId,
            names: await item.promise,
        })));
        for (const item of resolved) {
            result[item.weekId] = item.names;
        }
    }

    return result;
}

export async function loadRefusedNamesForWeek(weekId: string): Promise<string[]> {
    const byWeek = await loadRefusedNamesByWeek([weekId]);
    return byWeek[weekId] || [];
}

export async function loadLastRefusedNameForPart(partId: string): Promise<string | null> {
    const { data, error } = await supabase
        .from('refusal_logs')
        .select('publisher_name, created_at')
        .eq('part_id', partId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

    if (error) {
        console.error('[refusalMemoryService] Erro ao buscar última recusa da parte:', error);
        return null;
    }
    const name = String(data?.publisher_name || '').trim();
    return name || null;
}

export function invalidateRefusalMemoryCache(): void {
    cache.clear();
    inFlight.clear();
}
