import test from 'node:test';
import assert from 'node:assert/strict';
import {
    buildCanonical5WCsv,
    formatCanonical5WDiagnosticText,
    normalizeCanonical5WResponse,
    type Canonical5WLogEntry,
} from './canonicalAdminLogService';

test('normalizeCanonical5WResponse normaliza payload RPC completo e aplica fallbacks seguros', () => {
    const res = normalizeCanonical5WResponse({
        daysBack: 30,
        viewMode: 'technical',
        total: 2,
        limit: 100,
        offset: 0,
        returned: 2,
        summaryByCategory: { ERRO_TECNICO: 1, MENSAGERIA: 1 },
        summaryBySeverity: { error: 1, info: 1 },
        items: [
            {
                id: 'zapi:1',
                occurredAt: '2026-12-11T10:00:00Z',
                occurredAtBrt: '11/12/2026 07:00:00',
                whoActor: 'Sistema (Z-API)',
                whoActorRole: 'Automação',
                whoTarget: 'Irmão Exemplo',
                category: 'ERRO_TECNICO',
                actionCode: 'SYSTEM_ERROR',
                whatSummary: 'Erro técnico registrado no fluxo Z-API',
                status: 'ERROR_TIMEOUT',
                severity: 'critical',
                whereChannel: 'WhatsApp',
                whereEntityType: 'workbook_part',
                whereEntityId: 'part-123',
                weekId: '2026-12-14',
                sourceTable: 'zapi_dispatch_log',
                whyReason: 'Timeout no provedor',
                technicalDetails: { status: 'ERROR_TIMEOUT' },
            },
            {
                id: 'raw:2',
                severity: 'unexpected_value',
                technicalDetails: null,
            },
        ],
    });

    assert.equal(res.daysBack, 30);
    assert.equal(res.viewMode, 'technical');
    assert.equal(res.total, 2);
    assert.equal(res.items.length, 2);
    assert.equal(res.items[0].severity, 'critical');
    assert.equal(res.items[0].weekId, '2026-12-14');
    assert.equal(res.items[1].severity, 'info');
    assert.equal(res.items[1].whoActor, 'Sistema');
    assert.deepEqual(res.items[1].technicalDetails, {});
});

test('formatCanonical5WDiagnosticText inclui os 5 Ws estruturados', () => {
    const entry: Canonical5WLogEntry = {
        id: 'portal:99',
        occurredAt: '2026-12-11T12:00:00Z',
        occurredAtBrt: '11/12/2026 09:00:00',
        whoActor: 'Publicador A',
        whoActorRole: 'Publicador',
        whoTarget: 'Publicador A',
        category: 'INTERACAO',
        actionCode: 'PORTAL_REFUSED',
        whatSummary: 'Recusou designação via Portal',
        status: 'REJEITADA',
        severity: 'warn',
        whereChannel: 'Portal Confirmação',
        whereEntityType: 'workbook_part',
        whereEntityId: 'part-99',
        weekId: '2026-12-14',
        sourceTable: 'confirmation_portal_responses',
        whyReason: 'Viagem de trabalho',
        technicalDetails: { trust_level: 'verified' },
    };

    const text = formatCanonical5WDiagnosticText(entry);
    assert.match(text, /Quando \(When\): 11\/12\/2026 09:00:00/);
    assert.match(text, /Quem \(Who\): Publicador A \[Publicador\] -> Publicador A/);
    assert.match(text, /O quê \(What\): \[INTERACAO\/WARN\] Recusou designação via Portal/);
    assert.match(text, /Onde \(Where\): Portal Confirmação \| fonte=confirmation_portal_responses/);
    assert.match(text, /Por quê \(Why\): Viagem de trabalho/);
});

test('buildCanonical5WCsv escapa ponto-e-vírgula, aspas e quebras de linha', () => {
    const csv = buildCanonical5WCsv([
        {
            id: 'bot:1',
            occurredAt: '2026-12-11T12:00:00Z',
            occurredAtBrt: '11/12/2026 09:00:00',
            whoActor: 'Robô; Cron',
            whoActorRole: 'Automação',
            whoTarget: 'Semana "2026-12-14"',
            category: 'AUTOMACAO_BOT',
            actionCode: 'D-21_PUBLICATION',
            whatSummary: 'Linha 1\nLinha 2',
            status: 'SUCCESS',
            severity: 'info',
            whereChannel: 'Cron / Bot',
            whereEntityType: 'week',
            whereEntityId: '2026-12-14',
            weekId: '2026-12-14',
            sourceTable: 'automation_bot_log',
            whyReason: 'Rotina diária',
            technicalDetails: {},
        },
    ]);

    assert.ok(csv.startsWith('\uFEFFQuando (BRT);'));
    assert.ok(csv.includes('"Robô; Cron"'));
    assert.ok(csv.includes('"Semana ""2026-12-14"""'));
    assert.ok(csv.includes('Linha 1 Linha 2'));
});
