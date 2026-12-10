/**
 * History Index Service - RVM Designações
 *
 * Índice O(1) em WeakMap sobre arrays imutáveis de `HistoryRecord[]` para eliminar
 * varreduras O(H) repetidas no motor de rotação, cooldown e UI da Apostila.
 *
 * Invariantes de segurança e determinismo:
 * - Zero ciclos de importação (módulo folha: só depende de `types` e `canonicalPublisherContract`).
 * - Invalidação automática se o array for substituído ou sofrer mutação estrutural (`length`, `first`, `last`).
 * - Preserva 100% a ordem original dos registros e a semântica ID-first de `matchesHistoryPublisher`
 *   e de `cooldownService` (`isBlocked` / `getBlockInfo`).
 */

import type { HistoryRecord } from '../types';
import { normalizePublisherLookupKey } from '../contracts/canonicalPublisherContract';

/**
 * Identifica partes estritamente informativas no histórico (ex.: Dirigente de A Sentinela — Opção C).
 * Peso 0.00 no motor: nunca conta em `proximityCost`, `recentCount`, `lastAnyDate`, `totalCount`,
 * `cooldown`, `M-1` ou `M-13`; existe apenas para visibilidade na Régua Visual (`WeekHorizonStrip`).
 */
export function isInformativeOnlyPartType(tipoParte?: string | null): boolean {
    if (!tipoParte) return false;
    const norm = tipoParte
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    return norm.includes('dirigente') && norm.includes('sentinela');
}

export interface IndexedHistoryRecord {
    record: HistoryRecord;
    idx: number;
    dateStr: string;
    /** `new Date(h.date || '').getTime()` (mesma convenção usada em cooldownService e lookback). */
    dateMs: number;
    /** `new Date(h.date + 'T12:00:00').getTime()` (mesma convenção usada em proximity/FSM/janelas). */
    noonMs: number;
    /** Ano civil de `noonMs` (`NaN` se data inválida). */
    noonYear: number;
}

export interface GlobalHistoryStats {
    lastAnyDateById: Map<string, string>;
    totalCountById: Map<string, number>;
    lastAnyDateByNormName: Map<string, string>;
    totalCountByNormName: Map<string, number>;
}

interface HistoryIndexEntry {
    length: number;
    first?: HistoryRecord;
    last?: HistoryRecord;
    /** Registros COM `resolvedPublisherId` truthy, indexados por `String(resolvedPublisherId)`. */
    byId: Map<string, IndexedHistoryRecord[]>;
    /** Registros SEM `resolvedPublisherId`, indexados por nome normalizado (`resolvedPublisherName` / `rawPublisherName`). */
    byNormNameNoId: Map<string, IndexedHistoryRecord[]>;
    /** Todos os registros (com ou sem ID), indexados por nome normalizado (usado apenas quando `!publisherId`). */
    byNormNameAll: Map<string, IndexedHistoryRecord[]>;
    /** Todos os registros indexados por nome exato (`resolvedPublisherName` / `rawPublisherName`), para cooldown legado sem ID. */
    byExactNameAll: Map<string, IndexedHistoryRecord[]>;
    /** Registros de Titular indexados por `weekId`, para lookup O(1) de par recente em `wasRecentlyPairedWith`. */
    byWeekTitulars: Map<string, HistoryRecord[]>;
    /** Cache de agregação global (`lastAnyDate` / `totalCount`) por `${refStr}|${lookbackCutoffMs}`. */
    globalStatsCache: Map<string, GlobalHistoryStats>;
}

interface ExcludeWeekCacheEntry {
    length: number;
    first?: HistoryRecord;
    last?: HistoryRecord;
    byWeek: Map<string, HistoryRecord[]>;
}

const EMPTY_INDEXED: IndexedHistoryRecord[] = [];
const EMPTY_RECORDS: HistoryRecord[] = [];
const MAX_GLOBAL_STATS_CACHE = 64;
const MAX_EXCLUDE_WEEK_CACHE = 64;

const historyIndexCache = new WeakMap<HistoryRecord[], HistoryIndexEntry>();
const excludeWeekCache = new WeakMap<HistoryRecord[], ExcludeWeekCacheEntry>();

function pushToMapArray<T>(map: Map<string, T[]>, key: string, item: T): void {
    const arr = map.get(key);
    if (arr) {
        arr.push(item);
    } else {
        map.set(key, [item]);
    }
}

function buildHistoryIndex(history: HistoryRecord[]): HistoryIndexEntry {
    const byId = new Map<string, IndexedHistoryRecord[]>();
    const byNormNameNoId = new Map<string, IndexedHistoryRecord[]>();
    const byNormNameAll = new Map<string, IndexedHistoryRecord[]>();
    const byExactNameAll = new Map<string, IndexedHistoryRecord[]>();
    const byWeekTitulars = new Map<string, HistoryRecord[]>();

    for (let idx = 0; idx < history.length; idx++) {
        const record = history[idx];
        const dateStr = record.date || '';
        const dateMs = dateStr ? new Date(dateStr).getTime() : NaN;
        const noonDate = dateStr
            ? new Date(dateStr.includes('T') ? dateStr : dateStr + 'T12:00:00')
            : null;
        const noonMs = noonDate ? noonDate.getTime() : NaN;
        const noonYear = noonDate && !Number.isNaN(noonMs) ? noonDate.getFullYear() : NaN;

        const entry: IndexedHistoryRecord = {
            record,
            idx,
            dateStr,
            dateMs,
            noonMs,
            noonYear,
        };

        const resolvedId = record.resolvedPublisherId ? String(record.resolvedPublisherId) : '';
        const resolvedName = record.resolvedPublisherName || '';
        const rawName = record.rawPublisherName || '';
        const resolvedNorm = resolvedName ? normalizePublisherLookupKey(resolvedName) : '';
        const rawNorm = rawName ? normalizePublisherLookupKey(rawName) : '';

        if (resolvedId) {
            pushToMapArray(byId, resolvedId, entry);
        } else {
            if (resolvedNorm) pushToMapArray(byNormNameNoId, resolvedNorm, entry);
            if (rawNorm && rawNorm !== resolvedNorm) pushToMapArray(byNormNameNoId, rawNorm, entry);
        }

        if (resolvedNorm) pushToMapArray(byNormNameAll, resolvedNorm, entry);
        if (rawNorm && rawNorm !== resolvedNorm) pushToMapArray(byNormNameAll, rawNorm, entry);

        if (resolvedName) pushToMapArray(byExactNameAll, resolvedName, entry);
        if (rawName && rawName !== resolvedName) pushToMapArray(byExactNameAll, rawName, entry);

        if (record.funcao === 'Titular' && record.weekId) {
            pushToMapArray(byWeekTitulars, record.weekId, record);
        }
    }

    return {
        length: history.length,
        first: history[0],
        last: history.length > 0 ? history[history.length - 1] : undefined,
        byId,
        byNormNameNoId,
        byNormNameAll,
        byExactNameAll,
        byWeekTitulars,
        globalStatsCache: new Map(),
    };
}

function getHistoryIndex(history: HistoryRecord[]): HistoryIndexEntry {
    const cached = historyIndexCache.get(history);
    if (
        cached &&
        cached.length === history.length &&
        cached.first === history[0] &&
        cached.last === (history.length > 0 ? history[history.length - 1] : undefined)
    ) {
        return cached;
    }
    const built = buildHistoryIndex(history);
    historyIndexCache.set(history, built);
    return built;
}

/**
 * Retorna a fatia `history.filter(r => r.weekId !== weekId)` memoizada por `(history, weekId)`
 * para que todas as linhas da mesma semana compartilhem a MESMA referência de array e o MESMO índice O(1).
 */
export function getHistoryExcludingWeek(history: HistoryRecord[], weekId: string): HistoryRecord[] {
    if (!weekId || history.length === 0) return history;
    let entry = excludeWeekCache.get(history);
    const first = history[0];
    const last = history[history.length - 1];
    if (!entry || entry.length !== history.length || entry.first !== first || entry.last !== last) {
        entry = { length: history.length, first, last, byWeek: new Map() };
        excludeWeekCache.set(history, entry);
    }
    const cached = entry.byWeek.get(weekId);
    if (cached) return cached;

    const filtered = history.filter(record => record.weekId !== weekId);
    if (entry.byWeek.size >= MAX_EXCLUDE_WEEK_CACHE) {
        entry.byWeek.clear();
    }
    entry.byWeek.set(weekId, filtered);
    return filtered;
}

/**
 * Mescla buckets preservando deduplicação por `idx` e ordem original do array `history`.
 */
function mergeIndexedBuckets(buckets: IndexedHistoryRecord[][]): IndexedHistoryRecord[] {
    if (buckets.length === 0) return EMPTY_INDEXED;
    if (buckets.length === 1) return buckets[0];
    const seen = new Set<number>();
    const merged: IndexedHistoryRecord[] = [];
    for (const bucket of buckets) {
        for (const item of bucket) {
            if (!seen.has(item.idx)) {
                seen.add(item.idx);
                merged.push(item);
            }
        }
    }
    merged.sort((a, b) => a.idx - b.idx);
    return merged;
}

/**
 * Lookup O(1) 100% equivalente a `history.filter(h => matchesHistoryPublisher(h, publisherId, publisherName, knownNames))`,
 * preservando a ordem original dos registros.
 */
export function getIndexedHistoryForPublisher(
    history: HistoryRecord[],
    publisherId?: string,
    publisherName?: string,
    knownNames?: ReadonlySet<string>
): IndexedHistoryRecord[] {
    if (history.length === 0) return EMPTY_INDEXED;
    const index = getHistoryIndex(history);

    if (publisherId) {
        const idMatches = index.byId.get(String(publisherId));
        if (index.byNormNameNoId.size === 0) {
            return idMatches || EMPTY_INDEXED;
        }

        const extraBuckets: IndexedHistoryRecord[][] = [];
        if (idMatches && idMatches.length > 0) {
            extraBuckets.push(idMatches);
        }

        if (knownNames && knownNames.size > 0) {
            for (const key of knownNames) {
                const hit = index.byNormNameNoId.get(key);
                if (hit && hit.length > 0) extraBuckets.push(hit);
            }
        } else {
            const targetNorm = normalizePublisherLookupKey(publisherName || '');
            if (targetNorm) {
                const hit = index.byNormNameNoId.get(targetNorm);
                if (hit && hit.length > 0) extraBuckets.push(hit);
            }
        }

        return mergeIndexedBuckets(extraBuckets);
    }

    if (knownNames && knownNames.size > 0) {
        const buckets: IndexedHistoryRecord[][] = [];
        for (const key of knownNames) {
            const hit = index.byNormNameAll.get(key);
            if (hit && hit.length > 0) buckets.push(hit);
        }
        return mergeIndexedBuckets(buckets);
    }

    const targetNorm = normalizePublisherLookupKey(publisherName || '');
    if (!targetNorm) return EMPTY_INDEXED;
    return index.byNormNameAll.get(targetNorm) || EMPTY_INDEXED;
}

/**
 * Lookup O(1) 100% equivalente ao filtro de identidade de `cooldownService` (`isBlocked` / `getBlockInfo`):
 * - Quando `publisherId` é informado, casa EXCLUSIVAMENTE por `resolvedPublisherId === publisherId`.
 * - Quando `publisherId` não é informado, casa por igualdade exata de `resolvedPublisherName` ou `rawPublisherName`.
 */
export function getCooldownHistoryForPublisher(
    history: HistoryRecord[],
    publisherName: string,
    publisherId?: string
): IndexedHistoryRecord[] {
    if (history.length === 0) return EMPTY_INDEXED;
    const index = getHistoryIndex(history);

    if (publisherId) {
        return index.byId.get(String(publisherId)) || EMPTY_INDEXED;
    }

    if (!publisherName) {
        // Preserva comportamento extremo de igualdade literal `'' === ''` se algum teste legado passar nome vazio
        const out: IndexedHistoryRecord[] = [];
        for (let idx = 0; idx < history.length; idx++) {
            const record = history[idx];
            if (record.resolvedPublisherName === '' || record.rawPublisherName === '') {
                const dateStr = record.date || '';
                const dateMs = dateStr ? new Date(dateStr).getTime() : NaN;
                const noonDate = dateStr
                    ? new Date(dateStr.includes('T') ? dateStr : dateStr + 'T12:00:00')
                    : null;
                const noonMs = noonDate ? noonDate.getTime() : NaN;
                out.push({
                    record,
                    idx,
                    dateStr,
                    dateMs,
                    noonMs,
                    noonYear: noonDate && !Number.isNaN(noonMs) ? noonDate.getFullYear() : NaN,
                });
            }
        }
        return out;
    }

    return index.byExactNameAll.get(publisherName) || EMPTY_INDEXED;
}

/**
 * Lookup O(1) dos registros de `Titular` na mesma semana (para `wasRecentlyPairedWith`).
 */
export function getTitularsForWeek(history: HistoryRecord[], weekId: string): HistoryRecord[] {
    if (!weekId || history.length === 0) return EMPTY_RECORDS;
    const index = getHistoryIndex(history);
    return index.byWeekTitulars.get(weekId) || EMPTY_RECORDS;
}

/**
 * Pré-computação memoizada por `(history, refStr, lookbackCutoffMs)` de `lastAnyDate` e `totalCount`
 * usada pelos critérios 4 e 5 de desempate em `getRankedCandidates`.
 */
export function getGlobalHistoryStats(
    history: HistoryRecord[],
    refStr: string,
    lookbackCutoffMs: number
): GlobalHistoryStats {
    const index = getHistoryIndex(history);
    const cacheKey = `${refStr}|${lookbackCutoffMs}`;
    const cached = index.globalStatsCache.get(cacheKey);
    if (cached) return cached;

    const lastAnyDateById = new Map<string, string>();
    const totalCountById = new Map<string, number>();
    const lastAnyDateByNormName = new Map<string, string>();
    const totalCountByNormName = new Map<string, number>();

    for (const h of history) {
        if (isInformativeOnlyPartType(h.tipoParte)) continue; // Opção C: estritamente informativo (peso 0.00)
        if (h.date >= refStr) continue; // só passado
        const hMs = new Date(h.date).getTime();
        const inLookback = !Number.isNaN(hMs) && hMs >= lookbackCutoffMs;

        if (h.resolvedPublisherId) {
            const idKey = String(h.resolvedPublisherId);
            const prev = lastAnyDateById.get(idKey);
            if (!prev || h.date > prev) lastAnyDateById.set(idKey, h.date);
            if (inLookback) {
                totalCountById.set(idKey, (totalCountById.get(idKey) ?? 0) + 1);
            }
        } else {
            const nmKey = normalizePublisherLookupKey(h.resolvedPublisherName || h.rawPublisherName || '');
            if (!nmKey) continue;
            const prev = lastAnyDateByNormName.get(nmKey);
            if (!prev || h.date > prev) lastAnyDateByNormName.set(nmKey, h.date);
            if (inLookback) {
                totalCountByNormName.set(nmKey, (totalCountByNormName.get(nmKey) ?? 0) + 1);
            }
        }
    }

    const stats: GlobalHistoryStats = {
        lastAnyDateById,
        totalCountById,
        lastAnyDateByNormName,
        totalCountByNormName,
    };

    if (index.globalStatsCache.size >= MAX_GLOBAL_STATS_CACHE) {
        index.globalStatsCache.clear();
    }
    index.globalStatsCache.set(cacheKey, stats);
    return stats;
}
