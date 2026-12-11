/**
 * Canonical Admin 5W Log Service — Acesso ao Log Canônico 5 W's (`admin_get_canonical_5w_log`)
 *
 * Exclusivo para Administrador Técnico (RPC SECURITY DEFINER fail-closed `42501`).
 * Unifica mensageria, interações humanas, erros técnicos, bots/crons, cadastro/perfil,
 * disponibilidade, autenticação, IA/FinOps e auditoria estrutural sob o contrato 5 W's:
 * Quando (When) · Quem → Alvo (Who) · O quê (What) · Onde (Where) · Por quê (Why).
 */
import { supabase } from '../lib/supabase';

export type CanonicalLogViewMode = 'all' | 'human' | 'messaging' | 'technical';
export type CanonicalLogSeverity = 'info' | 'warn' | 'error' | 'critical';
export type CanonicalLogSeverityFilter = CanonicalLogSeverity | 'errors_only';

export type CanonicalLogCategory =
    | 'MENSAGERIA'
    | 'INTERACAO'
    | 'DESIGNACAO'
    | 'CADASTRO_PERFIL'
    | 'DISPONIBILIDADE'
    | 'AUTENTICACAO'
    | 'AUTOMACAO_BOT'
    | 'ERRO_TECNICO'
    | 'IA_FINOPS'
    | 'GOVERNANCA'
    | 'CONGREGACAO';

export interface Canonical5WLogEntry {
    id: string;
    occurredAt: string;
    occurredAtBrt: string;
    whoActor: string;
    whoActorRole: string;
    whoTarget: string;
    category: CanonicalLogCategory | string;
    actionCode: string;
    whatSummary: string;
    status: string;
    severity: CanonicalLogSeverity;
    whereChannel: string;
    whereEntityType: string;
    whereEntityId: string | null;
    weekId: string | null;
    sourceTable: string;
    whyReason: string;
    technicalDetails: Record<string, unknown>;
}

export interface Canonical5WLogFilter {
    daysBack?: number;
    viewMode?: CanonicalLogViewMode;
    category?: CanonicalLogCategory | '';
    severity?: CanonicalLogSeverityFilter | '';
    channel?: string;
    search?: string;
    limit?: number;
    offset?: number;
}

export interface Canonical5WLogResponse {
    daysBack: number;
    viewMode: CanonicalLogViewMode;
    total: number;
    limit: number;
    offset: number;
    returned: number;
    summaryByCategory: Record<string, number>;
    summaryBySeverity: Record<string, number>;
    items: Canonical5WLogEntry[];
}

export const CANONICAL_CATEGORY_META: Record<CanonicalLogCategory, { label: string; icon: string; bg: string; color: string }> = {
    ERRO_TECNICO: { label: 'Erro Técnico', icon: '🚨', bg: '#FEE2E2', color: '#991B1B' },
    MENSAGERIA: { label: 'Mensageria', icon: '💬', bg: '#DBEAFE', color: '#1E40AF' },
    INTERACAO: { label: 'Interação', icon: '🤝', bg: '#DCFCE7', color: '#166534' },
    DESIGNACAO: { label: 'Designação', icon: '📖', bg: '#E0E7FF', color: '#3730A3' },
    CADASTRO_PERFIL: { label: 'Cadastro/Perfil', icon: '👤', bg: '#FEF3C7', color: '#92400E' },
    DISPONIBILIDADE: { label: 'Disponibilidade', icon: '📅', bg: '#CFFAFE', color: '#155E75' },
    AUTENTICACAO: { label: 'Autenticação', icon: '🔐', bg: '#F3E8FF', color: '#6B21A8' },
    AUTOMACAO_BOT: { label: 'Automação/Bot', icon: '🤖', bg: '#E2E8F0', color: '#334155' },
    IA_FINOPS: { label: 'IA & FinOps', icon: '🧠', bg: '#FCE7F3', color: '#9D174D' },
    GOVERNANCA: { label: 'Governança', icon: '🛡️', bg: '#EDE9FE', color: '#5B21B6' },
    CONGREGACAO: { label: 'Congregação', icon: '🏛️', bg: '#ECFDF5', color: '#065F46' },
};

export const CANONICAL_SEVERITY_META: Record<CanonicalLogSeverity, { label: string; bg: string; color: string; border: string }> = {
    critical: { label: 'Crítico', bg: '#FEE2E2', color: '#991B1B', border: '#F87171' },
    error: { label: 'Erro', bg: '#FEE2E2', color: '#B91C1C', border: '#FCA5A5' },
    warn: { label: 'Aviso', bg: '#FEF3C7', color: '#92400E', border: '#FCD34D' },
    info: { label: 'Info', bg: '#F1F5F9', color: '#334155', border: '#CBD5E1' },
};

function normalizeSeverity(raw: unknown): CanonicalLogSeverity {
    const val = String(raw || '').toLowerCase();
    if (val === 'critical' || val === 'error' || val === 'warn' || val === 'info') {
        return val;
    }
    return 'info';
}

function asRecord(raw: unknown): Record<string, unknown> {
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

function asNumberMap(raw: unknown): Record<string, number> {
    const rec = asRecord(raw);
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(rec)) {
        const n = Number(value);
        if (Number.isFinite(n)) out[key] = n;
    }
    return out;
}

export function normalizeCanonical5WResponse(raw: unknown): Canonical5WLogResponse {
    const rec = asRecord(raw);
    const rawItems = Array.isArray(rec.items) ? rec.items : [];
    const items: Canonical5WLogEntry[] = rawItems.map((entry, idx) => {
        const row = asRecord(entry);
        return {
            id: String(row.id || `row-${idx}`),
            occurredAt: String(row.occurredAt || ''),
            occurredAtBrt: String(row.occurredAtBrt || ''),
            whoActor: String(row.whoActor || 'Sistema'),
            whoActorRole: String(row.whoActorRole || ''),
            whoTarget: String(row.whoTarget || '—'),
            category: String(row.category || 'GOVERNANCA'),
            actionCode: String(row.actionCode || ''),
            whatSummary: String(row.whatSummary || ''),
            status: String(row.status || ''),
            severity: normalizeSeverity(row.severity),
            whereChannel: String(row.whereChannel || 'Sistema'),
            whereEntityType: String(row.whereEntityType || ''),
            whereEntityId: row.whereEntityId ? String(row.whereEntityId) : null,
            weekId: row.weekId ? String(row.weekId) : null,
            sourceTable: String(row.sourceTable || ''),
            whyReason: String(row.whyReason || ''),
            technicalDetails: asRecord(row.technicalDetails),
        };
    });

    const viewModeRaw = String(rec.viewMode || 'all');
    const viewMode: CanonicalLogViewMode =
        viewModeRaw === 'human' || viewModeRaw === 'messaging' || viewModeRaw === 'technical'
            ? viewModeRaw
            : 'all';

    return {
        daysBack: Number(rec.daysBack) || 14,
        viewMode,
        total: Number(rec.total) || 0,
        limit: Number(rec.limit) || 100,
        offset: Number(rec.offset) || 0,
        returned: Number(rec.returned) || items.length,
        summaryByCategory: asNumberMap(rec.summaryByCategory),
        summaryBySeverity: asNumberMap(rec.summaryBySeverity),
        items,
    };
}

export function formatCanonical5WDiagnosticText(entry: Canonical5WLogEntry): string {
    return [
        `[Log Canônico 5 W's] ${entry.id}`,
        `Quando (When): ${entry.occurredAtBrt} (${entry.occurredAt})`,
        `Quem (Who): ${entry.whoActor}${entry.whoActorRole ? ` [${entry.whoActorRole}]` : ''} -> ${entry.whoTarget}`,
        `O quê (What): [${entry.category}/${entry.severity.toUpperCase()}] ${entry.whatSummary} (status: ${entry.status}, ação: ${entry.actionCode})`,
        `Onde (Where): ${entry.whereChannel} | fonte=${entry.sourceTable} | entidade=${entry.whereEntityType}:${entry.whereEntityId || '-'}${entry.weekId ? ` | semana=${entry.weekId}` : ''}`,
        `Por quê (Why): ${entry.whyReason}`,
        `Detalhes técnicos: ${JSON.stringify(entry.technicalDetails)}`,
    ].join('\n');
}

function escapeCsvCell(value: string): string {
    const clean = value.replace(/\r?\n/g, ' ');
    if (/[",;]/.test(clean)) {
        return `"${clean.replace(/"/g, '""')}"`;
    }
    return clean;
}

export function buildCanonical5WCsv(items: Canonical5WLogEntry[]): string {
    const headers = [
        'Quando (BRT)',
        'Quem (Ator)',
        'Papel',
        'Alvo',
        'Categoria',
        'Severidade',
        'Ação',
        'O quê (Resumo)',
        'Status',
        'Onde (Canal)',
        'Semana',
        'Fonte',
        'Entidade ID',
        'Por quê (Motivo/Contexto)',
    ];
    const rows = items.map(item => [
        item.occurredAtBrt,
        item.whoActor,
        item.whoActorRole,
        item.whoTarget,
        item.category,
        item.severity,
        item.actionCode,
        item.whatSummary,
        item.status,
        item.whereChannel,
        item.weekId || '',
        item.sourceTable,
        item.whereEntityId || '',
        item.whyReason,
    ].map(escapeCsvCell).join(';'));

    return ['\uFEFF' + headers.join(';'), ...rows].join('\n');
}

export async function fetchCanonicalAdmin5WLog(
    filter: Canonical5WLogFilter = {}
): Promise<Canonical5WLogResponse> {
    const { data, error } = await supabase.rpc('admin_get_canonical_5w_log', {
        p_days_back: filter.daysBack ?? 14,
        p_view_mode: filter.viewMode ?? 'all',
        p_category: filter.category || null,
        p_severity: filter.severity || null,
        p_channel: filter.channel || null,
        p_search: filter.search?.trim() || null,
        p_limit: filter.limit ?? 100,
        p_offset: filter.offset ?? 0,
    });

    if (error) {
        throw new Error(error.message || 'Erro ao carregar Log Canônico 5 W\'s.');
    }

    return normalizeCanonical5WResponse(data);
}
