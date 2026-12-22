/**
 * rmConsolidation.ts — Regras puras do módulo RM (I-1, I-3, I-5)
 *
 * Fonte canônica: .agents/workflows/rm-invariants.intent.md
 *   - I-1: Ano de Serviço (setembro a agosto)
 *   - I-3: Janela de entrega sem atraso (dia configurável no mês M+1 ou fechamento prévio)
 *   - I-5: Consolidação S-1 de relatórios atrasados via `late_consolidation_period` (YYYY-MM)
 */

import type { RmMonthlyReport } from './rmService';

const PERIOD_REGEX = /^(\d{4})-(0[1-9]|1[0-2])$/;

/**
 * I-1: Calcula o Ano de Serviço JW a partir do ano e mês civis.
 * Setembro..Dezembro pertencem ao Ano de Serviço (year + 1).
 */
export function computeServiceYear(referenceYear: number, referenceMonth: number): number {
    return referenceMonth >= 9 ? referenceYear + 1 : referenceYear;
}

/**
 * Formata um período civil como YYYY-MM.
 */
export function formatReferencePeriod(year: number, month: number): string {
    return `${year}-${String(month).padStart(2, '0')}`;
}

export interface EffectiveConsolidationPeriod {
    year: number;
    month: number;
    period: string;
    isReallocated: boolean;
}

/**
 * I-5: Resolve o período efetivo de consolidação no S-1.
 * Quando `late_consolidation_period` traz um YYYY-MM válido, usa esse período;
 * caso contrário, usa `(reference_year, reference_month)`.
 */
export function resolveEffectiveConsolidationPeriod(input: {
    reference_year: number;
    reference_month: number;
    late_consolidation_period?: string | null;
}): EffectiveConsolidationPeriod {
    const raw = (input.late_consolidation_period || '').trim();
    const match = PERIOD_REGEX.exec(raw);
    if (match) {
        const year = Number(match[1]);
        const month = Number(match[2]);
        return {
            year,
            month,
            period: raw,
            isReallocated: year !== input.reference_year || month !== input.reference_month,
        };
    }

    return {
        year: input.reference_year,
        month: input.reference_month,
        period: formatReferencePeriod(input.reference_year, input.reference_month),
        isReallocated: false,
    };
}

export interface LateReportEvaluationInput {
    referenceYear: number;
    referenceMonth: number;
    submittedAtIso: string;
    windowEndDay?: number;
    isMonthOpen?: boolean;
    monthClosedAtIso?: string | null;
}

/**
 * I-3: Avalia se um relatório do mês M entregue em `submittedAtIso` está atrasado.
 * A janela padrão termina no fim do dia `windowEndDay` (padrão 20) do mês M+1 em BRT (UTC-3),
 * ou imediatamente após `monthClosedAtIso` quando o mês foi fechado antecipadamente.
 */
export function evaluateIsLateReport(input: LateReportEvaluationInput): boolean {
    const submittedMs = Date.parse(input.submittedAtIso);
    if (Number.isNaN(submittedMs)) return false;

    const clampedDay = Math.min(Math.max(Math.trunc(input.windowEndDay ?? 20), 1), 28);
    const nextMonth = input.referenceMonth === 12 ? 1 : input.referenceMonth + 1;
    const nextYear = input.referenceMonth === 12 ? input.referenceYear + 1 : input.referenceYear;

    // Fim do dia `clampedDay` no mês M+1 em America/Sao_Paulo (UTC-03:00)
    const deadlineIso = `${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}T23:59:59.999-03:00`;
    const deadlineMs = Date.parse(deadlineIso);

    if (submittedMs > deadlineMs) {
        return true;
    }

    if (input.isMonthOpen === false && input.monthClosedAtIso) {
        const closedMs = Date.parse(input.monthClosedAtIso);
        if (!Number.isNaN(closedMs) && closedMs < submittedMs) {
            return true;
        }
    }

    return false;
}

export interface PureS4AnnualSummary {
    publisher_id: string;
    service_year: number;
    months_reported: number;
    months_preached: number;
    total_hours: number;
    avg_hours: number;
    total_studies: number;
    avg_studies: number;
    auxiliary_pioneer_months: number;
    regular_pioneer_months: number;
    special_pioneer_months: number;
    late_reports_count: number;
}

/**
 * I-1: Agrega relatórios mensais por publicador para um Ano de Serviço específico (espelho puro de `rm.v_s4_annual`).
 */
export function aggregateS4AnnualByPublisher(
    reports: Array<Pick<
        RmMonthlyReport,
        | 'publisher_id'
        | 'reference_year'
        | 'reference_month'
        | 'service_year'
        | 'has_preached'
        | 'hours'
        | 'bible_studies'
        | 'is_auxiliary_pioneer'
        | 'is_regular_pioneer'
        | 'is_special_pioneer'
        | 'is_late_report'
    >>,
    serviceYear: number
): PureS4AnnualSummary[] {
    const map = new Map<string, {
        months_reported: number;
        months_preached: number;
        total_hours: number;
        hours_entries: number;
        total_studies: number;
        auxiliary_pioneer_months: number;
        regular_pioneer_months: number;
        special_pioneer_months: number;
        late_reports_count: number;
    }>();

    for (const r of reports) {
        const sy = r.service_year ?? computeServiceYear(r.reference_year, r.reference_month);
        if (sy !== serviceYear) continue;

        const acc = map.get(r.publisher_id) ?? {
            months_reported: 0,
            months_preached: 0,
            total_hours: 0,
            hours_entries: 0,
            total_studies: 0,
            auxiliary_pioneer_months: 0,
            regular_pioneer_months: 0,
            special_pioneer_months: 0,
            late_reports_count: 0,
        };

        acc.months_reported += 1;
        if (r.has_preached) acc.months_preached += 1;
        if (r.hours != null && Number.isFinite(Number(r.hours))) {
            acc.total_hours += Number(r.hours);
            acc.hours_entries += 1;
        }
        acc.total_studies += Number(r.bible_studies || 0);
        if (r.is_auxiliary_pioneer) acc.auxiliary_pioneer_months += 1;
        if (r.is_regular_pioneer && !r.is_auxiliary_pioneer) acc.regular_pioneer_months += 1;
        if (r.is_special_pioneer) acc.special_pioneer_months += 1;
        if (r.is_late_report) acc.late_reports_count += 1;

        map.set(r.publisher_id, acc);
    }

    return [...map.entries()].map(([publisher_id, acc]) => ({
        publisher_id,
        service_year: serviceYear,
        months_reported: acc.months_reported,
        months_preached: acc.months_preached,
        total_hours: Number(acc.total_hours.toFixed(2)),
        avg_hours: acc.hours_entries > 0 ? Number((acc.total_hours / acc.hours_entries).toFixed(2)) : 0,
        total_studies: acc.total_studies,
        avg_studies: acc.months_reported > 0 ? Number((acc.total_studies / acc.months_reported).toFixed(2)) : 0,
        auxiliary_pioneer_months: acc.auxiliary_pioneer_months,
        regular_pioneer_months: acc.regular_pioneer_months,
        special_pioneer_months: acc.special_pioneer_months,
        late_reports_count: acc.late_reports_count,
    }));
}
