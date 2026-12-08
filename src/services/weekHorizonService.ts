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

function isSamePartType(targetTipo: string, candidateTipo: string): boolean {
    const a = normPartType(targetTipo);
    const b = normPartType(candidateTipo);
    if (!a || !b) return false;
    return a === b || a.includes(b) || b.includes(a);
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
    const baseMonday = parseIsoMonday(targetPart.weekId) || parseIsoMonday(targetPart.date);
    if (!baseMonday) return [];

    const knownNames = collectPublisherKnownNames(publisher);
    const weekIds = OFFSETS.map(offset => addDaysIso(baseMonday, offset * 7));
    const weekIdSet = new Set(weekIds);

    const isAssignedToTargetSlot =
        targetPart.status !== 'CANCELADA' &&
        recordMatchesPublisher(targetPart, publisher, knownNames);
    const targetSlotLabel = targetPart.tituloParte?.trim()
        ? `${targetPart.tipoParte}: ${targetPart.tituloParte.trim()}`
        : targetPart.tipoParte;

    const rvmByWeek = new Map<string, Array<{ tipoParte: string; label: string; isSame: boolean }>>();

    const registerRvm = (weekId: string, tipoParte: string, titulo?: string) => {
        if (!weekIdSet.has(weekId)) return;
        if (!tipoParte || isCleanablePart(tipoParte) || isAutoAssignedToChairman(tipoParte)) return;
        const list = rvmByWeek.get(weekId) || [];
        const label = titulo && titulo.trim() ? `${tipoParte}: ${titulo.trim()}` : tipoParte;
        if (list.some(item => item.label === label)) return;
        list.push({
            tipoParte,
            label,
            isSame: isSamePartType(targetPart.tipoParte, tipoParte),
        });
        rvmByWeek.set(weekId, list);
    };

    for (const rec of historyRecords) {
        if (rec.id === targetPart.id) continue;
        const recMonday = parseIsoMonday(rec.weekId) || parseIsoMonday(rec.date);
        if (!recMonday) continue;
        const recWeekId = recMonday.toISOString().slice(0, 10);
        if (!weekIdSet.has(recWeekId)) continue;
        if (!recordMatchesPublisher(rec, publisher, knownNames)) continue;
        registerRvm(recWeekId, rec.tipoParte, rec.tituloParte);
    }

    for (const wp of weekParts || []) {
        if (wp.id === targetPart.id) continue;
        if (wp.status === 'CANCELADA') continue;
        const wpMonday = parseIsoMonday(wp.weekId) || parseIsoMonday(wp.date);
        if (!wpMonday) continue;
        const wpWeekId = wpMonday.toISOString().slice(0, 10);
        if (!weekIdSet.has(wpWeekId)) continue;
        if (!recordMatchesPublisher(wp, publisher, knownNames)) continue;
        registerRvm(wpWeekId, wp.tipoParte, wp.tituloParte);
    }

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
        const rvmList = rvmByWeek.get(weekId) || [];
        const mech = mechByWeek.get(weekId);
        const mechLevel: MechanicalAbsorptionLevel = mech
            ? (mech.absorptionLevel ?? getMechanicalAbsorptionLevel(mech.type, mech.label))
            : 0;

        const hasSame = rvmList.some(r => r.isSame);
        const hasOtherRvm = rvmList.length > 0;

        let kind: WeekHorizonCellKind = 'free';
        let badgeText = '—';
        let secondaryBadgeText: string | undefined;

        if (isTargetWeek) {
            if (hasOtherRvm) {
                kind = 'same_week_conflict';
                badgeText = '+1';
                if (isCurrentSlotAssignee) {
                    secondaryBadgeText = 'AQUI';
                }
            } else if (isCurrentSlotAssignee) {
                kind = 'current_slot';
                badgeText = 'AQUI';
                if (mech && mechLevel > 0) {
                    secondaryBadgeText = `+AP${mechLevel}`;
                }
            } else if (mech) {
                kind = 'mechanical';
                badgeText = `AP${mechLevel}`;
            }
        } else {
            if (hasSame) {
                kind = 'same_part';
                badgeText = 'REPET.';
            } else if (hasOtherRvm) {
                kind = 'rvm_other';
                badgeText = 'RVM';
            } else if (mech) {
                kind = 'mechanical';
                badgeText = `AP${mechLevel}`;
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
        if (mech) {
            details.push(`Apoio mecânico (nível ${mechLevel}): ${mech.label}`);
        }
        if (details.length === 0) {
            details.push('Livre');
        }

        return {
            offset,
            weekId,
            shortLabel: formatShortDdMm(weekId),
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
                                    : '🟩';
            return cell.isTargetWeek ? `[${sq}]` : sq;
        })
        .join('');
}
