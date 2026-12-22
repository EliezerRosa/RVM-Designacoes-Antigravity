import { supabase } from '../lib/supabase';
import { formatWeekFromDate } from '../utils/dateUtils';

/**
 * Memória de Recusa (M-12) com rastreabilidade completa dos 5 W's:
 * - What (O quê): recusa ou troca manual com bloqueio explícito + parte/semana
 * - Who (Quem): publicador recusante/bloqueado (+ quem substituiu ou registrou a troca)
 * - When (Quando): data e hora exatas em America/Sao_Paulo
 * - Why (Por quê): motivo real registrado
 * - Where/How (Onde/Como): canal de origem (Botão WhatsApp, Portal, Troca manual no Painel, Agente IA)
 *
 * Fonte principal: `refusal_logs` (enriquecida best-effort com `confirmation_change_notifications`).
 * Regra M-12 atualizada: trocas administrativas NÃO bloqueiam o publicador na semana,
 * EXCETO quando na troca o operador indicar explicitamente que deve bloquear (gravado via `recordManualSwapWeekBlock`).
 */

export interface RefusalMemoryEntry {
    kind: 'refusal' | 'blocked_swap';
    weekId: string;
    partId?: string | null;
    tipoParte?: string | null;
    publisherName: string;
    reason?: string | null;
    createdAt?: string | null;
    source?: string | null;
    actorName?: string | null;
    replacedByName?: string | null;
}

export interface Refusal5WDetails {
    kind: 'refusal' | 'blocked_swap';
    what: string;
    who: string;
    when: string;
    why: string;
    whereHow: string;
    /** Linha canônica usada no campo `reason` de elegibilidade (preserva o marcador "Memória de Recusa"). */
    eligibilityReason: string;
    /** Rótulo conciso para a `<option>` do dropdown. */
    dropdownTag: string;
    /** Texto multi-linha com os 5 W's para tooltip/hover e modais. */
    tooltipText: string;
}

const CACHE_TTL_MS = 60_000;
const entriesCache = new Map<string, { entries: RefusalMemoryEntry[]; ts: number }>();
const entriesInFlight = new Map<string, Promise<RefusalMemoryEntry[]>>();

const MANUAL_BLOCK_MARKER = 'Bloqueio na semana indicado na troca';

function isTransientAbortError(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;
    const e = err as { name?: string; message?: string };
    return e.name === 'AbortError' || /aborted/i.test(String(e.message || ''));
}

export function formatRefusalTimestampPtBr(iso?: string | null): string {
    const raw = String(iso || '').trim();
    if (!raw) return 'data não registrada';
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return raw;
    try {
        return parsed.toLocaleString('pt-BR', {
            timeZone: 'America/Sao_Paulo',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
    } catch {
        return parsed.toISOString().slice(0, 16).replace('T', ' ');
    }
}

export function formatRefusalShortTimestampPtBr(iso?: string | null): string {
    const raw = String(iso || '').trim();
    if (!raw) return '';
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return '';
    try {
        return parsed.toLocaleString('pt-BR', {
            timeZone: 'America/Sao_Paulo',
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
        }).replace(',', '');
    } catch {
        return '';
    }
}

export function humanizeRefusalChannel(source?: string | null, reason?: string | null): string {
    const src = String(source || '').toLowerCase().trim();
    const rsn = String(reason || '').toLowerCase();

    if (src === 'external_sync' || src.endsWith('-sync-inbound')) {
        return 'App-Terceiros (Sincronização Externa)';
    }
    if (src === 'family_delegate') {
        return 'App-Nosso (Delegação Familiar)';
    }
    if (src === 'manual_replacement' || rsn.includes('indicado na troca') || rsn.includes('troca manual')) {
        return 'Troca manual no Painel (bloqueio explícito)';
    }
    if (src === 'admin_app' || src === 'classic_rvm' || src === 'desktop_suite') {
        return 'App-Nosso (Painel)';
    }
    if (src === 'whatsapp_webhook' || src === 'zapi' || src === 'whatsapp') {
        if (rsn.includes('não poderei') || rsn.includes('nao poderei')) {
            return 'Botão WhatsApp ("❌ Não poderei")';
        }
        return 'WhatsApp';
    }
    if (
        src === 'confirmation_portal' ||
        src === 'publisher_portal' ||
        src === 'publisher_form_portal' ||
        src === 'portal' ||
        src === 'public_portal'
    ) {
        return 'Portal do Publicador';
    }
    if (src === 'ai_agent' || src === 'agent' || rsn.includes('jev ai')) {
        return 'WhatsApp (via Agente IA)';
    }
    if (rsn.includes('whatsapp')) {
        return 'WhatsApp';
    }
    if (rsn.includes('portal')) {
        return 'Portal do Publicador';
    }
    if (rsn.includes('não poderei') || rsn.includes('nao poderei')) {
        return 'Botão WhatsApp';
    }
    return 'Registro do sistema (RVM)';
}

function parseManualBlockMetadata(rawReason?: string | null): {
    isManualBlock: boolean;
    cleanReason: string;
    actorName?: string;
    replacedByName?: string;
} {
    const raw = String(rawReason || '').trim();
    if (!raw) return { isManualBlock: false, cleanReason: '' };
    const isManualBlock = raw.toLowerCase().includes(MANUAL_BLOCK_MARKER.toLowerCase());
    if (!isManualBlock) {
        return { isManualBlock: false, cleanReason: raw };
    }
    // Formato gravado por recordManualSwapWeekBlock:
    // "<motivo> | Bloqueio na semana indicado na troca por <ator> (assumida por <novo>)"
    const [beforePipe, afterPipe = ''] = raw.split('|').map(s => s.trim());
    const actorMatch = afterPipe.match(/indicado na troca(?:\s+por\s+([^()|]+?))?(?:\s*\(|$)/i);
    const replacedMatch = afterPipe.match(/assumida por\s+([^()|]+?)\)/i);
    const cleanReason = beforePipe && !beforePipe.toLowerCase().includes(MANUAL_BLOCK_MARKER.toLowerCase())
        ? beforePipe
        : 'Bloqueio na semana indicado na troca manual';
    return {
        isManualBlock: true,
        cleanReason,
        actorName: actorMatch?.[1]?.trim() || undefined,
        replacedByName: replacedMatch?.[1]?.trim() || undefined,
    };
}

export function formatRefusal5W(
    entry: RefusalMemoryEntry,
    options?: { weekDisplay?: string }
): Refusal5WDetails {
    const parsed = parseManualBlockMetadata(entry.reason);
    const kind: 'refusal' | 'blocked_swap' =
        entry.kind === 'blocked_swap' || parsed.isManualBlock ? 'blocked_swap' : 'refusal';

    const partName = String(entry.tipoParte || '').trim() || 'parte da semana';
    const weekLabel = options?.weekDisplay || (entry.weekId ? formatWeekFromDate(entry.weekId) : '');
    const weekSuffix = weekLabel ? ` (${weekLabel})` : '';
    const when = formatRefusalTimestampPtBr(entry.createdAt);
    const shortWhen = formatRefusalShortTimestampPtBr(entry.createdAt);
    const why = parsed.cleanReason || (kind === 'blocked_swap' ? 'Bloqueio na semana indicado durante a troca' : 'Recusa sem justificativa em texto');
    const whereHow = humanizeRefusalChannel(
        entry.source || (kind === 'blocked_swap' ? 'manual_replacement' : undefined),
        entry.reason
    );

    const actor = entry.actorName || parsed.actorName;
    const replacedBy = entry.replacedByName || parsed.replacedByName;

    const what = kind === 'blocked_swap'
        ? `Troca com bloqueio na semana — ${partName}${weekSuffix}${replacedBy ? ` → assumida por ${replacedBy}` : ''}`
        : `Recusa na parte ${partName}${weekSuffix}`;

    const who = kind === 'blocked_swap'
        ? `${entry.publisherName}${actor ? ` (bloqueio marcado por ${actor})` : ''}`
        : `${entry.publisherName}${actor && actor.toLowerCase() !== entry.publisherName.toLowerCase() ? ` (registrado por ${actor})` : ''}`;

    const actionVerb = kind === 'blocked_swap' ? 'Bloqueado na troca' : 'Recusou';
    const shortWhy = why.length > 70 ? `${why.slice(0, 67)}…` : why;
    const eligibilityReason =
        `${actionVerb} ${partName}` +
        `${shortWhen ? ` em ${shortWhen}` : ''}` +
        `${shortWhy ? ` — "${shortWhy}"` : ''}` +
        ` (${whereHow}) (Memória de Recusa)`;

    const dropdownTag = kind === 'blocked_swap'
        ? `Bloqueado na troca: ${partName}${shortWhen ? ` · ${shortWhen}` : ''} — forçar`
        : `Recusou ${partName}${shortWhen ? ` · ${shortWhen}` : ''} — forçar`;

    const tooltipLines = [
        kind === 'blocked_swap' ? '🚫 Troca com bloqueio na semana (Memória de Recusa)' : '🚫 Recusa registrada nesta semana (Memória de Recusa)',
        `• O quê: ${what}`,
        `• Quem: ${who}`,
        `• Quando: ${when}`,
        `• Por quê: ${why}`,
        `• Onde/Como: ${whereHow}`,
    ];

    return {
        kind,
        what,
        who,
        when,
        why,
        whereHow,
        eligibilityReason,
        dropdownTag,
        tooltipText: tooltipLines.join('\n'),
    };
}

interface RawRefusalRow {
    week_id?: string | null;
    part_id?: string | null;
    publisher_name?: string | null;
    tipo_parte?: string | null;
    reason?: string | null;
    created_at?: string | null;
}

interface RawConfirmationNotifRow {
    part_id?: string | null;
    publisher_name?: string | null;
    source?: string | null;
    author_label?: string | null;
    reason?: string | null;
    created_at?: string | null;
}

async function fetchRefusalLogsWithRetry(weekIds: string[]): Promise<{
    data: RawRefusalRow[] | null;
    error: { name?: string; message?: string } | null;
}> {
    let data: RawRefusalRow[] | null = null;
    let error: { name?: string; message?: string } | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
        const res = await supabase
            .from('refusal_logs')
            .select('week_id, part_id, publisher_name, tipo_parte, reason, created_at')
            .in('week_id', weekIds)
            .order('created_at', { ascending: false });
        data = (res.data as RawRefusalRow[] | null) ?? null;
        error = res.error;
        if (!error || !isTransientAbortError(error)) break;
        await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
    }
    return { data, error };
}

/**
 * Função pura de junção entre linhas de `refusal_logs` e notificações de recusa.
 * Só aceita notificação do MESMO publicador naquela parte — nunca aplica fallback
 * apenas por `part_id`, o que atribuía a recusa de um irmão ao autor de outra recusa
 * na mesma parte (ex.: "registrado por Marcos Santos").
 */
export function mergeRefusalRowsWithNotifications(
    rows: RawRefusalRow[],
    notifs: RawConfirmationNotifRow[]
): RefusalMemoryEntry[] {
    const notifByPartAndName = new Map<string, RawConfirmationNotifRow>();
    for (const n of notifs) {
        const pid = String(n.part_id || '').trim();
        const pname = String(n.publisher_name || '').trim().toLowerCase();
        if (!pid) continue;
        if (pname && !notifByPartAndName.has(`${pid}::${pname}`)) {
            notifByPartAndName.set(`${pid}::${pname}`, n);
        }
    }

    return rows
        .map((row): RefusalMemoryEntry | null => {
            const publisherName = String(row.publisher_name || '').trim();
            const weekId = String(row.week_id || '').trim();
            if (!publisherName || !weekId) return null;

            const partId = String(row.part_id || '').trim() || null;
            const matchedNotif = partId
                ? notifByPartAndName.get(`${partId}::${publisherName.toLowerCase()}`)
                : undefined;

            const parsed = parseManualBlockMetadata(row.reason);
            const isManualBlock = parsed.isManualBlock;

            return {
                kind: isManualBlock ? 'blocked_swap' : 'refusal',
                weekId,
                partId,
                tipoParte: row.tipo_parte ? String(row.tipo_parte).trim() : null,
                publisherName,
                reason: row.reason ? String(row.reason).trim() : (matchedNotif?.reason || null),
                createdAt: row.created_at || matchedNotif?.created_at || null,
                source: isManualBlock ? 'manual_replacement' : (matchedNotif?.source || null),
                actorName: parsed.actorName || matchedNotif?.author_label || null,
                replacedByName: parsed.replacedByName || null,
            };
        })
        .filter((e): e is RefusalMemoryEntry => e !== null);
}

async function enrichEntriesWithConfirmationNotifs(rows: RawRefusalRow[]): Promise<RefusalMemoryEntry[]> {
    const partIds = [...new Set(rows.map(r => String(r.part_id || '').trim()).filter(Boolean))];
    let notifs: RawConfirmationNotifRow[] = [];

    if (partIds.length > 0) {
        try {
            const { data } = await supabase
                .from('confirmation_change_notifications')
                .select('part_id, publisher_name, source, author_label, reason, created_at')
                .eq('response', 'refused')
                .in('part_id', partIds)
                .order('created_at', { ascending: false });

            notifs = (data as RawConfirmationNotifRow[] | null) || [];
        } catch {
            // Melhor esforço: se indisponível ou bloqueado por RLS, segue com os campos de refusal_logs
        }
    }

    return mergeRefusalRowsWithNotifications(rows, notifs);
}

export async function loadRefusalEntriesByWeek(weekIds: string[]): Promise<Record<string, RefusalMemoryEntry[]>> {
    const result: Record<string, RefusalMemoryEntry[]> = {};
    const unique = [...new Set(weekIds.filter(Boolean))];
    const toFetch: string[] = [];
    const pendingWaits: Array<{ weekId: string; promise: Promise<RefusalMemoryEntry[]> }> = [];
    const now = Date.now();

    for (const weekId of unique) {
        const hit = entriesCache.get(weekId);
        if (hit && now - hit.ts < CACHE_TTL_MS) {
            result[weekId] = hit.entries;
            continue;
        }
        const existingFlight = entriesInFlight.get(weekId);
        if (existingFlight) {
            pendingWaits.push({ weekId, promise: existingFlight });
            continue;
        }
        toFetch.push(weekId);
    }

    if (toFetch.length > 0) {
        const batchPromise = fetchRefusalLogsWithRetry(toFetch).then(async ({ data, error }) => {
            if (error || !data) {
                return { entries: [] as RefusalMemoryEntry[], error };
            }
            const enriched = await enrichEntriesWithConfirmationNotifs(data);
            return { entries: enriched, error: null };
        });

        for (const weekId of toFetch) {
            const weekPromise = batchPromise
                .then(({ entries, error }) => {
                    if (error) {
                        // Nunca grava lista vazia no cache em caso de erro (evita ocultar recusas M-12 por 60s)
                        return entriesCache.get(weekId)?.entries || [];
                    }
                    const weekEntries = entries.filter(e => e.weekId === weekId);
                    entriesCache.set(weekId, { entries: weekEntries, ts: Date.now() });
                    return weekEntries;
                })
                .finally(() => {
                    if (entriesInFlight.get(weekId) === weekPromise) {
                        entriesInFlight.delete(weekId);
                    }
                });
            entriesInFlight.set(weekId, weekPromise);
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
            entries: await item.promise,
        })));
        for (const item of resolved) {
            result[item.weekId] = item.entries;
        }
    }

    return result;
}

export async function loadRefusalEntriesForWeek(weekId: string): Promise<RefusalMemoryEntry[]> {
    if (!weekId) return [];
    const byWeek = await loadRefusalEntriesByWeek([weekId]);
    return byWeek[weekId] || [];
}

export async function loadRefusedNamesByWeek(weekIds: string[]): Promise<Record<string, string[]>> {
    const entriesByWeek = await loadRefusalEntriesByWeek(weekIds);
    const result: Record<string, string[]> = {};
    for (const [weekId, entries] of Object.entries(entriesByWeek)) {
        result[weekId] = [...new Set(entries.map(e => e.publisherName).filter(Boolean))];
    }
    return result;
}

export async function loadRefusedNamesForWeek(weekId: string): Promise<string[]> {
    const byWeek = await loadRefusedNamesByWeek([weekId]);
    return byWeek[weekId] || [];
}

export async function loadLastRefusalEntryForPart(partId: string): Promise<RefusalMemoryEntry | null> {
    if (!partId) return null;
    const { data, error } = await supabase
        .from('refusal_logs')
        .select('week_id, part_id, publisher_name, tipo_parte, reason, created_at')
        .eq('part_id', partId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

    if (error || !data) {
        if (error) {
            console.error('[refusalMemoryService] Erro ao buscar última recusa da parte:', error);
        }
        return null;
    }

    const enriched = await enrichEntriesWithConfirmationNotifs([data as RawRefusalRow]);
    return enriched[0] || null;
}

export async function loadLastRefusedNameForPart(partId: string): Promise<string | null> {
    const entry = await loadLastRefusalEntryForPart(partId);
    return entry?.publisherName || null;
}

/**
 * Grava em `refusal_logs` um bloqueio explícito na semana (M-12) indicado pelo operador
 * durante uma troca manual — preservando todos os 5 W's sem necessidade de migration.
 */
export async function recordManualSwapWeekBlock(params: {
    weekId: string;
    partId: string;
    tipoParte: string;
    oldPublisherName: string;
    newPublisherName?: string;
    reason?: string;
    actorName?: string;
}): Promise<{ ok: boolean; error?: string }> {
    const publisherName = String(params.oldPublisherName || '').trim();
    if (!publisherName || !params.weekId) {
        return { ok: false, error: 'Dados incompletos para registrar bloqueio na semana.' };
    }

    const cleanReason = String(params.reason || '').trim() || 'Indisponibilidade informada na troca manual';
    const actorSegment = params.actorName ? ` por ${params.actorName.trim()}` : '';
    const replacedSegment = params.newPublisherName ? ` (assumida por ${params.newPublisherName.trim()})` : '';
    const reasonPayload = `${cleanReason} | ${MANUAL_BLOCK_MARKER}${actorSegment}${replacedSegment}`;

    const { error } = await supabase.from('refusal_logs').insert({
        part_id: params.partId,
        week_id: params.weekId,
        tipo_parte: params.tipoParte,
        publisher_name: publisherName,
        reason: reasonPayload,
    });

    if (error) {
        console.error('[refusalMemoryService] Erro ao gravar bloqueio manual M-12:', error);
        return { ok: false, error: error.message };
    }

    invalidateRefusalMemoryCache();
    return { ok: true };
}

export function invalidateRefusalMemoryCache(): void {
    entriesCache.clear();
    entriesInFlight.clear();
}
