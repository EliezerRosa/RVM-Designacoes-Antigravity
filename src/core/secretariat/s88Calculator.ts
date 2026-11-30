/**
 * Regras puras e cálculos oficiais da Secretaria (`src/core/secretariat/s88Calculator.ts`).
 *
 * Implementa as invariantes canônicas I-1 (ano de serviço), I-2 (mês pendente),
 * I-4/I-6 (horas apenas para pioneiros) e agregações determinísticas do S-88.
 */

import type { MeetingAttendanceType, S88MonthlyRow } from './types';

export interface AttendanceSample {
    readonly meetingDate: string;
    readonly meetingType: MeetingAttendanceType;
    readonly inPersonCount: number;
    readonly onlineCount: number;
}

/** Invariante I-1: ano de serviço vai de setembro a agosto (`mês >= 9 ? ano + 1 : ano`). */
export function computeServiceYear(referenceYear: number, referenceMonth: number): number {
    return referenceMonth >= 9 ? referenceYear + 1 : referenceYear;
}

/** Invariante I-2: mês pendente padrão é o mês civil imediatamente anterior ao atual. */
export function resolveDefaultPendingReportPeriod(now: Date = new Date()): {
    referenceYear: number;
    referenceMonth: number;
    serviceYear: number;
} {
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const referenceYear = month === 1 ? year - 1 : year;
    const referenceMonth = month === 1 ? 12 : month - 1;
    return {
        referenceYear,
        referenceMonth,
        serviceYear: computeServiceYear(referenceYear, referenceMonth),
    };
}

/** Invariante I-6: horas só devem ser registradas para pioneiros (regular, especial ou auxiliar). */
export function sanitizeS4Hours(
    hours: number | null | undefined,
    isPioneer: boolean
): number | null {
    if (!isPioneer) return null;
    if (hours === null || hours === undefined || Number.isNaN(hours)) return 0;
    return Math.max(0, Math.round(hours * 100) / 100);
}

/** Calcula agregação oficial S-88 (média por tipo de reunião por mês). */
export function computeS88MonthlySummaries(samples: readonly AttendanceSample[]): S88MonthlyRow[] {
    interface Bucket {
        serviceYear: number;
        referenceYear: number;
        referenceMonth: number;
        meetingType: MeetingAttendanceType;
        distinctDates: Set<string>;
        totalInPerson: number;
        totalOnline: number;
    }

    const buckets = new Map<string, Bucket>();

    for (const s of samples) {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.meetingDate);
        if (!match) continue;
        const referenceYear = Number(match[1]);
        const referenceMonth = Number(match[2]);
        const serviceYear = computeServiceYear(referenceYear, referenceMonth);
        const key = `${referenceYear}-${referenceMonth}-${s.meetingType}`;

        const existing = buckets.get(key);
        const inPerson = Math.max(0, Math.trunc(s.inPersonCount));
        const online = Math.max(0, Math.trunc(s.onlineCount));

        if (existing) {
            existing.distinctDates.add(s.meetingDate);
            existing.totalInPerson += inPerson;
            existing.totalOnline += online;
        } else {
            buckets.set(key, {
                serviceYear,
                referenceYear,
                referenceMonth,
                meetingType: s.meetingType,
                distinctDates: new Set([s.meetingDate]),
                totalInPerson: inPerson,
                totalOnline: online,
            });
        }
    }

    return Array.from(buckets.values())
        .map((b) => {
            const meetingsCount = b.distinctDates.size;
            const totalAttendance = b.totalInPerson + b.totalOnline;
            const averageAttendance =
                meetingsCount > 0 ? Math.round((totalAttendance / meetingsCount) * 10) / 10 : 0;
            return {
                serviceYear: b.serviceYear,
                referenceYear: b.referenceYear,
                referenceMonth: b.referenceMonth,
                meetingType: b.meetingType,
                meetingsCount,
                totalInPerson: b.totalInPerson,
                totalOnline: b.totalOnline,
                totalAttendance,
                averageAttendance,
            };
        })
        .sort(
            (a, b) =>
                b.referenceYear - a.referenceYear ||
                b.referenceMonth - a.referenceMonth ||
                a.meetingType.localeCompare(b.meetingType)
        );
}

/** Hash determinístico FNV-1a 64-bit compatível com browser e Node para `form_instances.render_hash`. */
export function computeDeterministicRenderHash(payload: Record<string, unknown>): string {
    const canonical = stableStringify(payload);
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < canonical.length; i++) {
        const ch = canonical.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
        h2 = Math.imul(h2 ^ (ch + i), 0x01000193) >>> 0;
    }
    return `fnv1a-${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function stableStringify(value: unknown): string {
    if (value === null || typeof value !== 'object') {
        return JSON.stringify(value);
    }
    if (Array.isArray(value)) {
        return `[${value.map((v) => stableStringify(v)).join(',')}]`;
    }
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
        a.localeCompare(b)
    );
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}
