/**
 * Week Horizon Service — Régua de ±3 Semanas em Blocos Coloridos de Alto Contraste (Opção B)
 *
 * Constrói uma visão compacta e nítida de 7 semanas centrada na semana-alvo
 * (-3, -2, -1, [0], +1, +2, +3), distinguindo visualmente o elo candidato ↔ slot:
 *   - 'current_slot'       (Violeta 🟪): designado ATUAL deste slot na semana-alvo (`AQUI`)
 *   - 'same_week_conflict' (Vermelho 🟥): `+1 Outra` — outra parte RVM NA MESMA SEMANA (conflito/duplicidade)
 *   - 'same_part'          (Amarelo 🟨): `Repetição` — mesmo tipo de parte em semana vizinha (±3 sem.)
 *   - 'rvm_other'          (Azul 🟦): `Outra sem.` — outra parte RVM em semana vizinha (±3 sem.)
 *   - 'mechanical'         (Branco-cinza ⬜): `Apoio (1–4)` — apoio mecânico nítido sobre fundo escuro
 *   - 'free'               (Verde 🟩): `Livre` — sem designação naquela semana
 *
 * Projetado para máxima legibilidade em telas desktop e mobile (substituindo bolinhas pequenas).
 */
import type { HistoryRecord, Publisher, WorkbookPart } from '../types';
import { isAutoAssignedToChairman, isCleanablePart } from '../constants/mappings';
import { collectPublisherKnownNames, normalizePublisherLookupKey } from '../contracts/canonicalPublisherContract';
import { normPartType } from './unifiedRotationService';
import { isInformativeOnlyPartType } from './historyIndexService';
import {
    findMechanicalAssignmentsByWeek,
    getMechanicalAbsorptionLevel,
    type AvAssignment,
    type MechanicalAbsorptionLevel,
} from './avScheduleService';

export type WeekHorizonCellKind =
    | 'current_slot'
    | 'same_week_conflict'
    | 'same_part'
    | 'rvm_other'
    | 'mechanical'
    | 'info_das'
    | 'free';

export interface WeekHorizonCell {
    offset: number; // -3..+3
    weekId: string; // YYYY-MM-DD (segunda-feira)
    shortLabel: string; // DD/MM
    isTargetWeek: boolean;
    /** True na semana-alvo (offset === 0) quando esta pessoa é a designada ATUAL deste slot. */
    isCurrentSlotAssignee: boolean;
    kind: WeekHorizonCellKind;
    /** Rótulo curto de alta nitidez no bloco (ex.: 'AQUI', '+1', 'REPET.', 'RVM', 'AP2', '—'). */
    badgeText: string;
    /** Micro-indicador secundário no bloco central (ex.: '+AP1' quando atual+apoio, ou 'AQUI' quando atual+duplicidade). */
    secondaryBadgeText?: string;
    /** Detalhes humanos legíveis para tooltip. */
    details: string[];
    /** Nível mecânico (1..4) quando houver apoio mecânico na semana. */
    mechanicalLevel: MechanicalAbsorptionLevel;
}

const OFFSETS = [-3, -2, -1, 0, 1, 2, 3] as const;

function parseIsoMonday(weekOrDate?: string | null): Date | null {
    const m = String(weekOrDate || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    const dow = d.getUTCDay(); // 0=dom, 1=seg..6=sab
    const diffToMonday = dow === 0 ? -6 : 1 - dow;
    d.setUTCDate(d.getUTCDate() + diffToMonday);
    return d;
}

function addDaysIso(baseMonday: Date, days: number): string {
    const d = new Date(baseMonday.getTime());
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

function formatShortDdMm(iso: string): string {
    const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}/${m[2]}` : iso;
}

const weekWindowCache = new Map<string, { weekIds: string[]; shortLabels: string[] }>();

function getWeekWindow(weekOrDate?: string | null): { weekIds: string[]; shortLabels: string[] } | null {
    const raw = String(weekOrDate || '').trim();
    if (!raw) return null;
    const cached = weekWindowCache.get(raw);
    if (cached) return cached;
    const baseMonday = parseIsoMonday(raw);
    if (!baseMonday) return null;
    const weekIds = OFFSETS.map(offset => addDaysIso(baseMonday, offset * 7));
    const shortLabels = weekIds.map(formatShortDdMm);
    const entry = { weekIds, shortLabels };
    weekWindowCache.set(raw, entry);
    return entry;
}

function isSamePartTypeNorm(targetNorm: string, candidateNorm: string): boolean {
    if (!targetNorm || !candidateNorm) return false;
    return targetNorm === candidateNorm || targetNorm.includes(candidateNorm) || candidateNorm.includes(targetNorm);
}

interface IndexedHorizonEntry {
    id: string;
    tipoParte: string;
    normTipo: string;
    label: string;
}

interface IndexedWeekBucket {
    byPubId: Map<string, IndexedHorizonEntry[]>;
    byNormName: Map<string, IndexedHorizonEntry[]>;
}

interface HorizonArrayIndex {
    length: number;
    byWeek: Map<string, IndexedWeekBucket>;
}

const historyIndexCache = new WeakMap<readonly HistoryRecord[], HorizonArrayIndex>();
const weekPartsIndexCache = new WeakMap<readonly WorkbookPart[], HorizonArrayIndex>();
const knownNamesCache = new WeakMap<Publisher, ReadonlySet<string>>();

function getCachedKnownNames(publisher: Publisher): ReadonlySet<string> {
    let set = knownNamesCache.get(publisher);
    if (!set) {
        set = collectPublisherKnownNames(publisher);
        knownNamesCache.set(publisher, set);
    }
    return set;
}

function appendToBucket(
    byWeek: Map<string, IndexedWeekBucket>,
    weekId: string,
    entry: IndexedHorizonEntry,
    pubId?: string | null,
    resolvedName?: string | null,
    rawName?: string | null,
): void {
    let bucket = byWeek.get(weekId);
    if (!bucket) {
        bucket = { byPubId: new Map(), byNormName: new Map() };
        byWeek.set(weekId, bucket);
    }
    if (pubId) {
        const key = String(pubId);
        let list = bucket.byPubId.get(key);
        if (!list) {
            list = [];
            bucket.byPubId.set(key, list);
        }
        list.push(entry);
    }
    const seenNameKeys = new Set<string>();
    for (const raw of [resolvedName, rawName]) {
        if (!raw) continue;
        const normKey = normalizePublisherLookupKey(raw);
        if (!normKey || seenNameKeys.has(normKey)) continue;
        seenNameKeys.add(normKey);
        let list = bucket.byNormName.get(normKey);
        if (!list) {
            list = [];
            bucket.byNormName.set(normKey, list);
        }
        list.push(entry);
    }
}

function getHistoryIndex(records: readonly HistoryRecord[]): Map<string, IndexedWeekBucket> {
    const cached = historyIndexCache.get(records);
    if (cached && cached.length === records.length) {
        return cached.byWeek;
    }
    const byWeek = new Map<string, IndexedWeekBucket>();
    for (const rec of records) {
        if (!rec.tipoParte || isCleanablePart(rec.tipoParte) || isAutoAssignedToChairman(rec.tipoParte)) continue;
        const recMonday = parseIsoMonday(rec.weekId) || parseIsoMonday(rec.date);
        if (!recMonday) continue;
        const recWeekId = recMonday.toISOString().slice(0, 10);
        const label = rec.tituloParte && rec.tituloParte.trim()
            ? `${rec.tipoParte}: ${rec.tituloParte.trim()}`
            : rec.tipoParte;
        appendToBucket(
            byWeek,
            recWeekId,
            { id: rec.id, tipoParte: rec.tipoParte, normTipo: normPartType(rec.tipoParte), label },
            rec.resolvedPublisherId,
            rec.resolvedPublisherName,
            rec.rawPublisherName,
        );
    }
    historyIndexCache.set(records, { length: records.length, byWeek });
    return byWeek;
}

function getWeekPartsIndex(weekParts: readonly WorkbookPart[]): Map<string, IndexedWeekBucket> {
    const cached = weekPartsIndexCache.get(weekParts);
    if (cached && cached.length === weekParts.length) {
        return cached.byWeek;
    }
    const byWeek = new Map<string, IndexedWeekBucket>();
    for (const wp of weekParts) {
        if (wp.status === 'CANCELADA') continue;
        if (!wp.tipoParte || isCleanablePart(wp.tipoParte) || isAutoAssignedToChairman(wp.tipoParte)) continue;
        const wpMonday = parseIsoMonday(wp.weekId) || parseIsoMonday(wp.date);
        if (!wpMonday) continue;
        const wpWeekId = wpMonday.toISOString().slice(0, 10);
        const label = wp.tituloParte && wp.tituloParte.trim()
            ? `${wp.tipoParte}: ${wp.tituloParte.trim()}`
            : wp.tipoParte;
        appendToBucket(
            byWeek,
            wpWeekId,
            { id: wp.id, tipoParte: wp.tipoParte, normTipo: normPartType(wp.tipoParte), label },
            wp.resolvedPublisherId,
            wp.resolvedPublisherName,
            wp.rawPublisherName,
        );
    }
    weekPartsIndexCache.set(weekParts, { length: weekParts.length, byWeek });
    return byWeek;
}

function formatStatusLabel(status?: string | null): string {
    const st = String(status || '').toUpperCase().trim();
    if (st === 'DESIGNADA' || st === 'APROVADA') return 'confirmada';
    if (st === 'PROPOSTA') return 'proposta';
    if (st === 'CONCLUIDA') return 'concluída';
    if (st === 'EM_SUBSTITUICAO') return 'em substituição';
    return 'atual';
}

function recordMatchesPublisher(
    rec: { resolvedPublisherId?: string | null; resolvedPublisherName?: string | null; rawPublisherName?: string | null },
    publisher: Publisher,
    knownNames: ReadonlySet<string>
): boolean {
    if (rec.resolvedPublisherId && String(rec.resolvedPublisherId) === String(publisher.id)) {
        return true;
    }
    for (const raw of [rec.resolvedPublisherName, rec.rawPublisherName]) {
        if (!raw) continue;
        if (raw === publisher.name) return true;
        const k = normalizePublisherLookupKey(raw);
        if (k && knownNames.has(k)) return true;
    }
    return false;
}

export function buildWeekHorizon(
    targetPart: Pick<WorkbookPart, 'id' | 'weekId' | 'date' | 'tipoParte'> &
        Partial<Pick<WorkbookPart, 'tituloParte' | 'resolvedPublisherId' | 'resolvedPublisherName' | 'rawPublisherName' | 'status'>>,
    publisher: Publisher,
    historyRecords: HistoryRecord[],
    mechanicalAssignments: AvAssignment[] = [],
    weekParts?: WorkbookPart[],
): WeekHorizonCell[] {
    const windowInfo = getWeekWindow(targetPart.weekId) || getWeekWindow(targetPart.date);
    if (!windowInfo) return [];

    const knownNames = getCachedKnownNames(publisher);
    const { weekIds, shortLabels } = windowInfo;
    const targetNormTipo = normPartType(targetPart.tipoParte);
    const pubIdStr = String(publisher.id);

    const isAssignedToTargetSlot =
        targetPart.status !== 'CANCELADA' &&
        recordMatchesPublisher(targetPart, publisher, knownNames);
    const targetSlotLabel = targetPart.tituloParte?.trim()
        ? `${targetPart.tipoParte}: ${targetPart.tituloParte.trim()}`
        : targetPart.tipoParte;

    const historyByWeek = getHistoryIndex(historyRecords);
    const weekPartsByWeek = weekParts && weekParts.length > 0 ? getWeekPartsIndex(weekParts) : null;

    const collectRvmForWeek = (weekId: string): Array<{ tipoParte: string; label: string; isSame: boolean }> => {
        const list: Array<{ tipoParte: string; label: string; isSame: boolean }> = [];
        const seenLabels = new Set<string>();

        const scanBucket = (bucket: IndexedWeekBucket | undefined) => {
            if (!bucket) return;
            const byId = bucket.byPubId.get(pubIdStr);
            if (byId) {
                for (const entry of byId) {
                    if (entry.id === targetPart.id || seenLabels.has(entry.label)) continue;
                    seenLabels.add(entry.label);
                    list.push({
                        tipoParte: entry.tipoParte,
                        label: entry.label,
                        isSame: isSamePartTypeNorm(targetNormTipo, entry.normTipo),
                    });
                }
            }
            for (const nameKey of knownNames) {
                const byName = bucket.byNormName.get(nameKey);
                if (!byName) continue;
                for (const entry of byName) {
                    if (entry.id === targetPart.id || seenLabels.has(entry.label)) continue;
                    seenLabels.add(entry.label);
                    list.push({
                        tipoParte: entry.tipoParte,
                        label: entry.label,
                        isSame: isSamePartTypeNorm(targetNormTipo, entry.normTipo),
                    });
                }
            }
        };

        scanBucket(historyByWeek.get(weekId));
        if (weekPartsByWeek) {
            scanBucket(weekPartsByWeek.get(weekId));
        }
        return list;
    };

    const mechByWeek = findMechanicalAssignmentsByWeek(
        mechanicalAssignments,
        publisher.id,
        publisher.name,
        weekIds,
        knownNames,
    );

    return OFFSETS.map((offset, idx) => {
        const weekId = weekIds[idx];
        const isTargetWeek = offset === 0;
        const isCurrentSlotAssignee = isTargetWeek && isAssignedToTargetSlot;
        const allWeekItems = collectRvmForWeek(weekId);
        const dasList = allWeekItems.filter(r => isInformativeOnlyPartType(r.tipoParte));
        const rvmList = allWeekItems.filter(r => !isInformativeOnlyPartType(r.tipoParte));
        const mech = mechByWeek.get(weekId);
        const mechLevel: MechanicalAbsorptionLevel = mech
            ? (mech.absorptionLevel ?? getMechanicalAbsorptionLevel(mech.type, mech.label))
            : 0;

        const hasSame = rvmList.some(r => r.isSame);
        const hasOtherRvm = rvmList.length > 0;
        const hasDas = dasList.length > 0;

        let kind: WeekHorizonCellKind = 'free';
        let badgeText = '—';
        let secondaryBadgeText: string | undefined;

        if (isTargetWeek) {
            if (hasOtherRvm) {
                kind = 'same_week_conflict';
                badgeText = '+1';
                if (isCurrentSlotAssignee) {
                    secondaryBadgeText = 'AQUI';
                } else if (hasDas) {
                    secondaryBadgeText = '+DAS';
                }
            } else if (isCurrentSlotAssignee) {
                kind = 'current_slot';
                badgeText = 'AQUI';
                if (mech && mechLevel > 0) {
                    secondaryBadgeText = `+AP${mechLevel}`;
                } else if (hasDas) {
                    secondaryBadgeText = '+DAS';
                }
            } else if (mech) {
                kind = 'mechanical';
                badgeText = `AP${mechLevel}`;
                if (hasDas) {
                    secondaryBadgeText = '+DAS';
                }
            } else if (hasDas) {
                kind = 'info_das';
                badgeText = 'DAS';
            }
        } else {
            if (hasSame) {
                kind = 'same_part';
                badgeText = 'REPET.';
                if (hasDas) secondaryBadgeText = '+DAS';
            } else if (hasOtherRvm) {
                kind = 'rvm_other';
                badgeText = 'RVM';
                if (hasDas) secondaryBadgeText = '+DAS';
            } else if (mech) {
                kind = 'mechanical';
                badgeText = `AP${mechLevel}`;
                if (hasDas) secondaryBadgeText = '+DAS';
            } else if (hasDas) {
                kind = 'info_das';
                badgeText = 'DAS';
            }
        }

        const details: string[] = [];
        if (isCurrentSlotAssignee) {
            details.push(`Designado neste slot (${formatStatusLabel(targetPart.status)}): ${targetSlotLabel}`);
        }
        for (const r of rvmList) {
            if (isTargetWeek) {
                details.push(`+1 Outra nesta semana: ${r.label}`);
            } else {
                details.push(r.isSame ? `Repetição do mesmo tipo: ${r.label}` : `Outra semana (RVM): ${r.label}`);
            }
        }
        for (const d of dasList) {
            details.push(`Informativo FDS (peso 0): ${d.label}`);
        }
        if (mech) {
            details.push(`Apoio mecânico (nível ${mechLevel}): ${mech.label}`);
        }
        if (details.length === 0) {
            details.push('Livre');
        }

        return {
            offset,
            weekId,
            shortLabel: shortLabels[idx],
            isTargetWeek,
            isCurrentSlotAssignee,
            kind,
            badgeText,
            secondaryBadgeText,
            details,
            mechanicalLevel: mechLevel,
        };
    });
}

/**
 * Representação compacta em blocos coloridos de alto contraste para `<option>` nativo
 * (muito mais nítida no celular do que bolinhas monocromáticas).
 */
export function formatCompactHorizonBlocks(cells: WeekHorizonCell[]): string {
    if (!cells || cells.length === 0) return '';
    return cells
        .map(cell => {
            const sq =
                cell.kind === 'current_slot'
                    ? '🟪'
                    : cell.kind === 'same_week_conflict'
                        ? '🟥'
                        : cell.kind === 'same_part'
                            ? '🟨'
                            : cell.kind === 'rvm_other'
                                ? '🟦'
                                : cell.kind === 'mechanical'
                                    ? '⬜'
                                    : cell.kind === 'info_das'
                                        ? '🔹'
                                        : '🟩';
            return cell.isTargetWeek ? `[${sq}]` : sq;
        })
        .join('');
}
