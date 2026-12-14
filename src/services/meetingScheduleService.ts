/**
 * Meeting Schedule Service — Fonte Canônica do Dia e Horário das Reuniões
 *
 * Hierarquia determinística de 3 camadas (mês corrente, exceções pontuais e rodízio anual):
 *   1. Exceção da semana específica (`app_settings.s89_meeting_day_by_week[weekId]`) — ex.: Visita do SC, Celebração
 *   2. Regra de vigência / Rodízio Anual (`app_settings.congregation_meeting_schedule.rotations`)
 *   3. Horário vigente da congregação (`app_settings.congregation_meeting_schedule.current`)
 *   4. Fallback seguro: quinta-feira (4), 19:30
 */
import { supabase } from '../lib/supabase';

export const S89_MEETING_DAY_SETTING_KEY = 's89_meeting_day_by_week';
export const CONGREGATION_MEETING_SCHEDULE_KEY = 'congregation_meeting_schedule';

export const DEFAULT_MIDWEEK_DOW = 4; // Quinta-feira
export const DEFAULT_MIDWEEK_TIME = '19:30';
export const DEFAULT_WEEKEND_DOW = 7; // Domingo
export const DEFAULT_WEEKEND_TIME = '18:00';

export interface MeetingSchedulePeriod {
    midweekDow: number;   // 1=Seg, 2=Ter, 3=Qua, 4=Qui, 5=Sex
    midweekTime: string;  // "HH:MM"
    weekendDow: number;   // 6=Sáb, 7 ou 0=Dom
    weekendTime: string;  // "HH:MM"
}

export interface MeetingScheduleRotation extends MeetingSchedulePeriod {
    effectiveFrom: string; // YYYY-MM-DD (data inicial de vigência)
    note?: string;
}

export interface CongregationMeetingScheduleConfig {
    congregationNumber?: string;
    congregationName?: string;
    jworgLangCode?: string;
    current: MeetingSchedulePeriod;
    rotations: MeetingScheduleRotation[];
    updatedAt?: string;
}

export interface ResolvedMidweekMeeting {
    weekId: string;
    dayOfWeek: number;    // 0..6 (JS getDay: 1=Seg .. 5=Sex)
    time: string;         // "19:30"
    isoDate: string;      // YYYY-MM-DD (data efetiva da reunião)
    brDate: string;       // DD/MM/YYYY
    shortBrDate: string;  // DD/MM
    dayName: string;      // "quinta-feira"
    fullLabel: string;    // "quinta-feira, 24/12/2026"
    longLabel: string;    // "quinta-feira, 24 de dezembro de 2026"
    source: 'override' | 'rotation' | 'current' | 'default';
    rotationNote?: string;
}

const DIAS_PT = [
    'domingo',
    'segunda-feira',
    'terça-feira',
    'quarta-feira',
    'quinta-feira',
    'sexta-feira',
    'sábado',
];

const MESES_PT = [
    'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

interface CachedBundle {
    ts: number;
    overrides: Record<string, number>;
    schedule: CongregationMeetingScheduleConfig | null;
}

let _bundleCache: CachedBundle | null = null;
const CACHE_TTL_MS = 60_000;

export function clearMeetingScheduleCache(): void {
    _bundleCache = null;
}

export function normalizeMidweekDow(value?: unknown): number | null {
    const n = typeof value === 'number' ? value : Number(value);
    if (Number.isInteger(n) && n >= 0 && n <= 6) return n;
    return null;
}

export function normalizeTimeHHMM(value?: string | null, fallback = DEFAULT_MIDWEEK_TIME): string {
    const m = String(value || '').trim().match(/^(\d{1,2}):(\d{2})/);
    if (!m) return fallback;
    return `${m[1].padStart(2, '0')}:${m[2]}`;
}

function parseIsoDateUtc(isoStr?: string | null): Date | null {
    const m = String(isoStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function addDaysUtc(base: Date, days: number): Date {
    const d = new Date(base.getTime());
    d.setUTCDate(d.getUTCDate() + days);
    return d;
}

function toIsoUtc(d: Date): string {
    return d.toISOString().slice(0, 10);
}

/** Calcula a data UTC do dia da semana alvo (0..6) dentro da semana iniciada em `weekStartUtc`. */
export function computeMeetingDateInWeek(weekStartIso: string, targetDow: number): Date | null {
    const base = parseIsoDateUtc(weekStartIso);
    if (!base) return null;
    const baseDow = base.getUTCDay();
    const diff = (targetDow - baseDow + 7) % 7;
    return addDaysUtc(base, diff);
}

/**
 * Seleciona a regra de vigência aplicável (rodízio anual ou horário vigente) para uma semana `weekId`.
 * A comparação é feita contra a data efetiva da reunião naquela semana, tratando corretamente
 * semanas de virada de ano (ex.: 2026-12-28 ainda em 2026 vs 2027-01-04 já em 2027).
 */
export function selectActiveSchedulePeriod(
    weekId: string,
    schedule?: CongregationMeetingScheduleConfig | null,
): { period: MeetingSchedulePeriod; source: 'rotation' | 'current' | 'default'; rotationNote?: string } {
    if (!schedule) {
        return {
            period: {
                midweekDow: DEFAULT_MIDWEEK_DOW,
                midweekTime: DEFAULT_MIDWEEK_TIME,
                weekendDow: DEFAULT_WEEKEND_DOW,
                weekendTime: DEFAULT_WEEKEND_TIME,
            },
            source: 'default',
        };
    }

    const rotations = Array.isArray(schedule.rotations) ? [...schedule.rotations] : [];
    const sorted = rotations
        .filter(r => Boolean(parseIsoDateUtc(r?.effectiveFrom)))
        .sort((a, b) => String(b.effectiveFrom).localeCompare(String(a.effectiveFrom)));

    for (const rot of sorted) {
        const dow = normalizeMidweekDow(rot.midweekDow) ?? DEFAULT_MIDWEEK_DOW;
        const candidateDate = computeMeetingDateInWeek(weekId, dow);
        const candidateIso = candidateDate ? toIsoUtc(candidateDate) : weekId;
        if (candidateIso >= rot.effectiveFrom) {
            return {
                period: {
                    midweekDow: dow,
                    midweekTime: normalizeTimeHHMM(rot.midweekTime, DEFAULT_MIDWEEK_TIME),
                    weekendDow: typeof rot.weekendDow === 'number' ? rot.weekendDow : DEFAULT_WEEKEND_DOW,
                    weekendTime: normalizeTimeHHMM(rot.weekendTime, DEFAULT_WEEKEND_TIME),
                },
                source: 'rotation',
                rotationNote: rot.note,
            };
        }
    }

    const cur = schedule.current;
    if (cur && normalizeMidweekDow(cur.midweekDow) !== null) {
        return {
            period: {
                midweekDow: normalizeMidweekDow(cur.midweekDow)!,
                midweekTime: normalizeTimeHHMM(cur.midweekTime, DEFAULT_MIDWEEK_TIME),
                weekendDow: typeof cur.weekendDow === 'number' ? cur.weekendDow : DEFAULT_WEEKEND_DOW,
                weekendTime: normalizeTimeHHMM(cur.weekendTime, DEFAULT_WEEKEND_TIME),
            },
            source: 'current',
        };
    }

    return {
        period: {
            midweekDow: DEFAULT_MIDWEEK_DOW,
            midweekTime: DEFAULT_MIDWEEK_TIME,
            weekendDow: DEFAULT_WEEKEND_DOW,
            weekendTime: DEFAULT_WEEKEND_TIME,
        },
        source: 'default',
    };
}

/**
 * Resolve de forma determinística o dia, data efetiva e rótulos humanos de uma reunião de meio de semana.
 */
export function resolveMidweekMeetingInfo(
    weekId: string,
    overrides: Record<string, number> = {},
    schedule?: CongregationMeetingScheduleConfig | null,
): ResolvedMidweekMeeting | null {
    const base = parseIsoDateUtc(weekId);
    if (!base) return null;

    const active = selectActiveSchedulePeriod(weekId, schedule);
    const overrideDow = normalizeMidweekDow(overrides[weekId]);

    const dayOfWeek = overrideDow !== null ? overrideDow : active.period.midweekDow;
    const source: ResolvedMidweekMeeting['source'] = overrideDow !== null ? 'override' : active.source;
    const time = active.period.midweekTime;

    const meetingDate = computeMeetingDateInWeek(weekId, dayOfWeek) || base;
    const isoDate = toIsoUtc(meetingDate);
    const dd = String(meetingDate.getUTCDate()).padStart(2, '0');
    const mm = String(meetingDate.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = String(meetingDate.getUTCFullYear());
    const dayName = DIAS_PT[meetingDate.getUTCDay()] || 'quinta-feira';
    const monthName = MESES_PT[meetingDate.getUTCMonth()] || '';

    return {
        weekId,
        dayOfWeek,
        time,
        isoDate,
        brDate: `${dd}/${mm}/${yyyy}`,
        shortBrDate: `${dd}/${mm}`,
        dayName,
        fullLabel: `${dayName}, ${dd}/${mm}/${yyyy}`,
        longLabel: `${dayName}, ${meetingDate.getUTCDate()} de ${monthName} de ${yyyy}`,
        source,
        rotationNote: source === 'rotation' ? active.rotationNote : undefined,
    };
}

export interface ResolvedWeekendMeeting {
    weekId: string;
    dayOfWeek: number;    // 0=Dom, 6=Sáb (JS getDay)
    isoDow: number;       // 6=Sáb, 7=Dom
    time: string;         // "18:00" | "19:00"
    isoDate: string;      // YYYY-MM-DD
    brDate: string;       // DD/MM/YYYY
    dayName: string;      // "domingo" | "sábado"
    fullLabel: string;    // "sábado, 09/01/2027"
    source: 'rotation' | 'current' | 'default';
    rotationNote?: string;
}

export function normalizeWeekendIsoDow(value?: unknown): number | null {
    const n = typeof value === 'number' ? value : Number(value);
    if (n === 0 || n === 7) return 7; // Domingo
    if (n === 6) return 6;            // Sábado
    return null;
}

/**
 * Resolve de forma determinística a data efetiva da reunião de fim de semana
 * (ex.: Domingo 03/01/2027 antes de 2027-01-06 vs Sábado 09/01/2027 a partir de 2027-01-06).
 */
export function resolveWeekendMeetingInfo(
    weekId: string,
    schedule?: CongregationMeetingScheduleConfig | null,
): ResolvedWeekendMeeting | null {
    const base = parseIsoDateUtc(weekId);
    if (!base) return null;

    let isoDow = DEFAULT_WEEKEND_DOW;
    let time = DEFAULT_WEEKEND_TIME;
    let source: ResolvedWeekendMeeting['source'] = 'default';
    let rotationNote: string | undefined;

    if (schedule) {
        const rotations = Array.isArray(schedule.rotations) ? [...schedule.rotations] : [];
        const sorted = rotations
            .filter(r => Boolean(parseIsoDateUtc(r?.effectiveFrom)))
            .sort((a, b) => String(b.effectiveFrom).localeCompare(String(a.effectiveFrom)));

        let matchedRotation = false;
        for (const rot of sorted) {
            const rotIsoDow = normalizeWeekendIsoDow(rot.weekendDow) ?? DEFAULT_WEEKEND_DOW;
            const rotJsDow = rotIsoDow === 7 ? 0 : rotIsoDow;
            const candDate = computeMeetingDateInWeek(weekId, rotJsDow);
            const candIso = candDate ? toIsoUtc(candDate) : weekId;
            if (candIso >= rot.effectiveFrom) {
                isoDow = rotIsoDow;
                time = normalizeTimeHHMM(rot.weekendTime, DEFAULT_WEEKEND_TIME);
                source = 'rotation';
                rotationNote = rot.note;
                matchedRotation = true;
                break;
            }
        }

        if (!matchedRotation && schedule.current) {
            isoDow = normalizeWeekendIsoDow(schedule.current.weekendDow) ?? DEFAULT_WEEKEND_DOW;
            time = normalizeTimeHHMM(schedule.current.weekendTime, DEFAULT_WEEKEND_TIME);
            source = 'current';
        }
    }

    const jsDow = isoDow === 7 ? 0 : isoDow;
    const meetingDate = computeMeetingDateInWeek(weekId, jsDow) || base;
    const isoDate = toIsoUtc(meetingDate);
    const dd = String(meetingDate.getUTCDate()).padStart(2, '0');
    const mm = String(meetingDate.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = String(meetingDate.getUTCFullYear());
    const dayName = DIAS_PT[meetingDate.getUTCDay()] || 'domingo';

    return {
        weekId,
        dayOfWeek: jsDow,
        isoDow,
        time,
        isoDate,
        brDate: `${dd}/${mm}/${yyyy}`,
        dayName,
        fullLabel: `${dayName}, ${dd}/${mm}/${yyyy}`,
        source,
        rotationNote,
    };
}

/**
 * Link informativo opcional para conferência do horário publicado no JW.org
 * ("Encontre uma Reunião"), referenciando o número da congregação.
 * Nunca usado como dependência de runtime.
 */
export function getJwOrgMeetingReference(schedule?: CongregationMeetingScheduleConfig | null): {
    url: string;
    congregationNumber: string;
    label: string;
} {
    const lang = (schedule?.jworgLangCode || 'T').toUpperCase();
    const num = String(schedule?.congregationNumber || '').trim();
    return {
        url: `https://apps.jw.org/ui/${encodeURIComponent(lang)}/meeting-search.html#/weekly-meetings`,
        congregationNumber: num,
        label: num
            ? `Conferir horário publicado no JW.org (Congregação nº ${num})`
            : 'Conferir horário publicado no JW.org',
    };
}

export async function loadMeetingScheduleBundle(forceRefresh = false): Promise<{
    overrides: Record<string, number>;
    schedule: CongregationMeetingScheduleConfig | null;
}> {
    if (!forceRefresh && _bundleCache && Date.now() - _bundleCache.ts < CACHE_TTL_MS) {
        return { overrides: _bundleCache.overrides, schedule: _bundleCache.schedule };
    }

    try {
        const { data, error } = await supabase
            .from('app_settings')
            .select('key, value')
            .in('key', [S89_MEETING_DAY_SETTING_KEY, CONGREGATION_MEETING_SCHEDULE_KEY]);

        if (error || !Array.isArray(data)) {
            return { overrides: {}, schedule: null };
        }

        const overrideRow = data.find(r => r.key === S89_MEETING_DAY_SETTING_KEY);
        const scheduleRow = data.find(r => r.key === CONGREGATION_MEETING_SCHEDULE_KEY);

        const overrides = (overrideRow?.value && typeof overrideRow.value === 'object')
            ? (overrideRow.value as Record<string, number>)
            : {};
        const schedule = (scheduleRow?.value && typeof scheduleRow.value === 'object')
            ? (scheduleRow.value as CongregationMeetingScheduleConfig)
            : null;

        _bundleCache = { ts: Date.now(), overrides, schedule };
        return { overrides, schedule };
    } catch {
        return { overrides: {}, schedule: null };
    }
}

export async function resolveEffectiveMidweekDow(weekId?: string, providedValue?: number): Promise<number> {
    const provided = normalizeMidweekDow(providedValue);
    if (provided !== null) return provided;
    if (!weekId) return DEFAULT_MIDWEEK_DOW;

    const { overrides, schedule } = await loadMeetingScheduleBundle();
    const resolved = resolveMidweekMeetingInfo(weekId, overrides, schedule);
    return resolved ? resolved.dayOfWeek : DEFAULT_MIDWEEK_DOW;
}
