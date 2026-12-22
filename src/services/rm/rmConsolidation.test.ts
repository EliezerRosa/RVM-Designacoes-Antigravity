import test from 'node:test';
import assert from 'node:assert/strict';
import {
    computeServiceYear,
    resolveEffectiveConsolidationPeriod,
    evaluateIsLateReport,
    aggregateS4AnnualByPublisher,
} from './rmConsolidation';

test('RM I-1 - computeServiceYear vira o ano de serviço em setembro', () => {
    assert.equal(computeServiceYear(2025, 9), 2026);
    assert.equal(computeServiceYear(2025, 12), 2026);
    assert.equal(computeServiceYear(2026, 1), 2026);
    assert.equal(computeServiceYear(2026, 8), 2026);
    assert.equal(computeServiceYear(2026, 9), 2027);
});

test('RM I-5 - resolveEffectiveConsolidationPeriod aplica late_consolidation_period valido e ignora malformado', () => {
    // Atrasado de junho consolidado em julho
    assert.deepEqual(
        resolveEffectiveConsolidationPeriod({
            reference_year: 2026,
            reference_month: 6,
            late_consolidation_period: '2026-07',
        }),
        { year: 2026, month: 7, period: '2026-07', isReallocated: true }
    );

    // Mesmo período
    assert.deepEqual(
        resolveEffectiveConsolidationPeriod({
            reference_year: 2026,
            reference_month: 11,
            late_consolidation_period: '2026-11',
        }),
        { year: 2026, month: 11, period: '2026-11', isReallocated: false }
    );

    // Sem período de atraso ou valor inválido cai no período civil original
    assert.deepEqual(
        resolveEffectiveConsolidationPeriod({
            reference_year: 2026,
            reference_month: 3,
            late_consolidation_period: null,
        }),
        { year: 2026, month: 3, period: '2026-03', isReallocated: false }
    );
    assert.deepEqual(
        resolveEffectiveConsolidationPeriod({
            reference_year: 2026,
            reference_month: 3,
            late_consolidation_period: '2026-13',
        }),
        { year: 2026, month: 3, period: '2026-03', isReallocated: false }
    );
});

test('RM I-3 - evaluateIsLateReport respeita dia limite em M+1 e fechamento antecipado', () => {
    // Junho entregue em 20/jul às 22h BRT -> no prazo
    assert.equal(
        evaluateIsLateReport({
            referenceYear: 2026,
            referenceMonth: 6,
            submittedAtIso: '2026-07-20T22:00:00-03:00',
            windowEndDay: 20,
            isMonthOpen: true,
        }),
        false
    );

    // Junho entregue em 21/jul às 00h01 BRT -> atrasado
    assert.equal(
        evaluateIsLateReport({
            referenceYear: 2026,
            referenceMonth: 6,
            submittedAtIso: '2026-07-21T00:01:00-03:00',
            windowEndDay: 20,
            isMonthOpen: true,
        }),
        true
    );

    // Junho entregue em 10/jul, mas SEC fechou em 08/jul -> atrasado
    assert.equal(
        evaluateIsLateReport({
            referenceYear: 2026,
            referenceMonth: 6,
            submittedAtIso: '2026-07-10T10:00:00-03:00',
            windowEndDay: 20,
            isMonthOpen: false,
            monthClosedAtIso: '2026-07-08T18:00:00-03:00',
        }),
        true
    );

    // Dezembro vira para janeiro do ano seguinte
    assert.equal(
        evaluateIsLateReport({
            referenceYear: 2026,
            referenceMonth: 12,
            submittedAtIso: '2027-01-19T12:00:00-03:00',
            windowEndDay: 20,
            isMonthOpen: true,
        }),
        false
    );
});

test('RM I-1 - aggregateS4AnnualByPublisher agrupa por service_year e calcula totais e medias', () => {
    const rows = aggregateS4AnnualByPublisher(
        [
            {
                publisher_id: 'pub-1',
                reference_year: 2026,
                reference_month: 9,
                service_year: null, // deriva 2027
                has_preached: true,
                hours: 50,
                bible_studies: 4,
                is_auxiliary_pioneer: false,
                is_regular_pioneer: true,
                is_special_pioneer: false,
                is_late_report: false,
            },
            {
                publisher_id: 'pub-1',
                reference_year: 2026,
                reference_month: 10,
                service_year: 2027,
                has_preached: true,
                hours: 55,
                bible_studies: 6,
                is_auxiliary_pioneer: false,
                is_regular_pioneer: true,
                is_special_pioneer: false,
                is_late_report: true,
            },
            {
                // Ano de serviço 2026 — deve ficar de fora do filtro 2027
                publisher_id: 'pub-1',
                reference_year: 2026,
                reference_month: 8,
                service_year: 2026,
                has_preached: true,
                hours: 60,
                bible_studies: 5,
                is_auxiliary_pioneer: false,
                is_regular_pioneer: true,
                is_special_pioneer: false,
                is_late_report: false,
            },
        ],
        2027
    );

    assert.equal(rows.length, 1);
    assert.equal(rows[0].publisher_id, 'pub-1');
    assert.equal(rows[0].service_year, 2027);
    assert.equal(rows[0].months_reported, 2);
    assert.equal(rows[0].months_preached, 2);
    assert.equal(rows[0].total_hours, 105);
    assert.equal(rows[0].avg_hours, 52.5);
    assert.equal(rows[0].total_studies, 10);
    assert.equal(rows[0].avg_studies, 5);
    assert.equal(rows[0].regular_pioneer_months, 2);
    assert.equal(rows[0].late_reports_count, 1);
});
