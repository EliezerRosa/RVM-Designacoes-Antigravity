/**
 * Week Horizon Service — Régua de ±3 Semanas em Blocos Coloridos de Alto Contraste
 *
 * Constrói uma visão compacta e nítida de 7 semanas centrada na semana-alvo
 * (-3, -2, -1, [0], +1, +2, +3), distinguindo claramente:
 *   - 'same_part'  (Vermelho): mesma parte RVM naquela semana
 *   - 'rvm_other'  (Azul): outra parte RVM naquela semana
 *   - 'mechanical' (Âmbar): apenas apoio mecânico (com nível de absorção 1..4)
 *   - 'free'       (Verde): livre naquela semana
 *
 * Projetado para máxima legibilidade em telas desktop e mobile (substituindo bolinhas pequenas).
 */
import type { HistoryRecord, Publisher, WorkbookPart } from '../types';
import { isAutoAssignedToChairman, isCleanablePart } from '../constants/mappings';
import { collectPublisherKnownNames, normalizePublisherLookupKey } from '../contracts/canonicalPublisherContract';
import {
    findMechanicalAssignmentsByWeek,
    getMechanicalAbsorptionLevel,
    type AvAssignment,
    type MechanicalAbsorptionLevel,
} from './avScheduleService';

export type WeekHorizonCellKind = 'free' | 'mechanical' | 'rvm_other' | 'same_part';

export interface WeekHorizonCell {
    offset: number; // -3..+3
    weekId: string; // YYYY-MM-DD (segunda-feira)
    shortLabel: string; // DD/MM
    isTargetWeek: boolean;
    kind: WeekHorizonCellKind;
    /** Rótulo curto de alta nitidez no bloco (ex.: '—', 'AP4', 'RVM', 'MESMA'). */
    badgeText: string;
    /** Detalhes humanos legíveis para tooltip. */
    details: string[];
    /** Nível mecânico (1..4) quando houver apoio mecânico na semana. */
    mechanicalLevel: MechanicalAbsorptionLevel;
}

const OFFSETS = [-3, -2, -1, 0, 1, 2, 3] as const;

function norm(value?: string | null): string {
    return String(value || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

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
    const a = norm(targetTipo);
    const b = norm(candidateTipo);
    if (!a || !b) return false;
    return a === b || a.includes(b) || b.includes(a);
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
    targetPart: Pick<WorkbookPart, 'id' | 'weekId' | 'date' | 'tipoParte'>,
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
        const rvmList = rvmByWeek.get(weekId) || [];
        const mech = mechByWeek.get(weekId);
        const mechLevel: MechanicalAbsorptionLevel = mech
            ? (mech.absorptionLevel ?? getMechanicalAbsorptionLevel(mech.type, mech.label))
            : 0;

        const hasSame = rvmList.some(r => r.isSame);
        const hasOtherRvm = rvmList.length > 0;

        let kind: WeekHorizonCellKind = 'free';
        let badgeText = '—';
        if (hasSame) {
            kind = 'same_part';
            badgeText = 'MESMA';
        } else if (hasOtherRvm) {
            kind = 'rvm_other';
            badgeText = 'RVM';
        } else if (mech) {
            kind = 'mechanical';
            badgeText = `AP${mechLevel}`;
        }

        const details: string[] = [];
        for (const r of rvmList) {
            details.push(r.isSame ? `Mesma parte: ${r.label}` : `RVM: ${r.label}`);
        }
        if (mech) {
            details.push(`Apoio (nível ${mechLevel}): ${mech.label}`);
        }
        if (details.length === 0) {
            details.push('Livre');
        }

        return {
            offset,
            weekId,
            shortLabel: formatShortDdMm(weekId),
            isTargetWeek: offset === 0,
            kind,
            badgeText,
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
                cell.kind === 'same_part'
                    ? '🟥'
                    : cell.kind === 'rvm_other'
                        ? '🟦'
                        : cell.kind === 'mechanical'
                            ? '🟨'
                            : '🟩';
            return cell.isTargetWeek ? `[${sq}]` : sq;
        })
        .join('');
}
