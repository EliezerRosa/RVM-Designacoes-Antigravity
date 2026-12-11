import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import {
    buildCanonical5WCsv,
    CANONICAL_CATEGORY_META,
    CANONICAL_SEVERITY_META,
    fetchCanonicalAdmin5WLog,
    formatCanonical5WDiagnosticText,
    type Canonical5WLogEntry,
    type Canonical5WLogResponse,
    type CanonicalLogCategory,
    type CanonicalLogSeverityFilter,
    type CanonicalLogViewMode,
} from '../../services/canonicalAdminLogService';

const PAGE_SIZE = 100;

const PERIOD_OPTIONS = [
    { days: 1, label: 'Últimas 24h' },
    { days: 7, label: '7 dias' },
    { days: 14, label: '14 dias' },
    { days: 30, label: '30 dias' },
    { days: 90, label: '90 dias' },
];

const VIEW_MODE_OPTIONS: Array<{ id: CanonicalLogViewMode; label: string; title: string }> = [
    { id: 'all', label: '🌐 Tudo (5 W\'s)', title: 'Todas as interações, mensageria e ocorrências técnicas' },
    { id: 'human', label: '🤝 Interações Humanas', title: 'Confirmações, recusas, disponibilidade, perfil e gestão' },
    { id: 'messaging', label: '💬 Mensageria', title: 'WhatsApp Z-API, Web Push, Portal e Filas' },
    { id: 'technical', label: '🛠️ Ocorrências Técnicas', title: 'Erros, alertas sentinelas, bots/crons, auth, IA e auditoria BD' },
];

const ALL_CATEGORIES = Object.keys(CANONICAL_CATEGORY_META) as CanonicalLogCategory[];

export const CommunicationLogPanel: React.FC = () => {
    const [daysBack, setDaysBack] = useState<number>(14);
    const [viewMode, setViewMode] = useState<CanonicalLogViewMode>('all');
    const [category, setCategory] = useState<CanonicalLogCategory | ''>('');
    const [severity, setSeverity] = useState<CanonicalLogSeverityFilter | ''>('');
    const [searchInput, setSearchInput] = useState<string>('');
    const [appliedSearch, setAppliedSearch] = useState<string>('');
    const [offset, setOffset] = useState<number>(0);
    const [liveMode, setLiveMode] = useState<boolean>(false);

    const [response, setResponse] = useState<Canonical5WLogResponse | null>(null);
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [copiedId, setCopiedId] = useState<string | null>(null);

    const loadLogs = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const data = await fetchCanonicalAdmin5WLog({
                daysBack,
                viewMode,
                category,
                severity,
                search: appliedSearch,
                limit: PAGE_SIZE,
                offset,
            });
            setResponse(data);
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Erro ao carregar o Log Canônico 5 W\'s.';
            console.error('[CanonicalLogPanel] Erro ao buscar log canônico:', err);
            setError(message);
        } finally {
            setLoading(false);
        }
    }, [daysBack, viewMode, category, severity, appliedSearch, offset]);

    useEffect(() => {
        void loadLogs();
    }, [loadLogs]);

    // Realtime opt-in para evitar sobrecarga de refetches enquanto o Admin analisa filtros
    useEffect(() => {
        if (!liveMode) return;
        const channel = supabase
            .channel('admin-canonical-5w-live')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'zapi_dispatch_log' }, () => { void loadLogs(); })
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'zapi_smart_interactions' }, () => { void loadLogs(); })
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'confirmation_portal_responses' }, () => { void loadLogs(); })
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'alert_notification_log' }, () => { void loadLogs(); })
            .subscribe();

        return () => {
            void supabase.removeChannel(channel);
        };
    }, [liveMode, loadLogs]);

    const items = response?.items ?? [];
    const total = response?.total ?? 0;
    const summaryByCat = response?.summaryByCategory ?? {};
    const summaryBySev = response?.summaryBySeverity ?? {};

    const alertCount = useMemo(
        () => (summaryBySev.warn || 0) + (summaryBySev.error || 0) + (summaryBySev.critical || 0),
        [summaryBySev]
    );

    const handleApplySearch = (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        setOffset(0);
        setAppliedSearch(searchInput.trim());
    };

    const handleResetFilters = () => {
        setDaysBack(14);
        setViewMode('all');
        setCategory('');
        setSeverity('');
        setSearchInput('');
        setAppliedSearch('');
        setOffset(0);
    };

    const handleCopyDiagnostic = async (entry: Canonical5WLogEntry) => {
        try {
            await navigator.clipboard.writeText(formatCanonical5WDiagnosticText(entry));
            setCopiedId(entry.id);
            setTimeout(() => setCopiedId(curr => (curr === entry.id ? null : curr)), 2000);
        } catch {
            // fallback silencioso
        }
    };

    const handleExportCsv = () => {
        if (items.length === 0) return;
        const csv = buildCanonical5WCsv(items);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `rvm-log-canonico-5w-${daysBack}d.csv`;
        link.click();
        URL.revokeObjectURL(url);
    };

    const currentPage = Math.floor(offset / PAGE_SIZE) + 1;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

    return (
        <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {/* Cabeçalho explicativo + ações */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                    <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.92rem' }}>
                        Linha do tempo unificada exclusiva do Admin Técnico com os <strong>5 W&apos;s</strong> (<em>Quando · Quem → Alvo · O quê · Onde · Por quê</em>) cobrindo mensageria, interações, erros técnicos, bots, segurança e auditoria.
                    </p>
                </div>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', cursor: 'pointer', padding: '5px 10px', borderRadius: '6px', border: '1px solid #CBD5E1', background: liveMode ? '#ECFDF5' : '#FFFFFF', color: liveMode ? '#065F46' : '#334155', fontWeight: 600 }}>
                        <input
                            type="checkbox"
                            checked={liveMode}
                            onChange={e => setLiveMode(e.target.checked)}
                        />
                        {liveMode ? '🟢 Ao vivo' : '⚪ Ao vivo'}
                    </label>
                    <button
                        type="button"
                        className="btn-secondary"
                        onClick={handleExportCsv}
                        disabled={loading || items.length === 0}
                        title="Exportar página atual em CSV (UTF-8 com BOM)"
                    >
                        📥 Exportar CSV
                    </button>
                    <button type="button" className="btn-secondary" onClick={() => void loadLogs()} disabled={loading}>
                        {loading ? 'Atualizando...' : '🔄 Atualizar'}
                    </button>
                </div>
            </div>

            {/* KPIs rápidos (clicáveis para filtrar) */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
                <button
                    type="button"
                    onClick={() => { setCategory(''); setSeverity(''); setOffset(0); }}
                    style={{ textAlign: 'left', padding: '10px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', background: '#F8FAFC', cursor: 'pointer' }}
                >
                    <div style={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 600 }}>TOTAL NO RECORTE</div>
                    <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#0F172A' }}>{total}</div>
                </button>
                <button
                    type="button"
                    onClick={() => { setSeverity(severity === 'errors_only' ? '' : 'errors_only'); setOffset(0); }}
                    style={{
                        textAlign: 'left', padding: '10px 12px', borderRadius: '8px', cursor: 'pointer',
                        border: severity === 'errors_only' ? '2px solid #DC2626' : '1px solid #FECACA',
                        background: alertCount > 0 ? '#FEF2F2' : '#F8FAFC',
                    }}
                >
                    <div style={{ fontSize: '0.72rem', color: '#991B1B', fontWeight: 700 }}>🚨 AVISOS / ERROS</div>
                    <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#B91C1C' }}>{alertCount}</div>
                </button>
                <button
                    type="button"
                    onClick={() => { setCategory(category === 'MENSAGERIA' ? '' : 'MENSAGERIA'); setOffset(0); }}
                    style={{ textAlign: 'left', padding: '10px 12px', borderRadius: '8px', border: category === 'MENSAGERIA' ? '2px solid #2563EB' : '1px solid #BFDBFE', background: '#EFF6FF', cursor: 'pointer' }}
                >
                    <div style={{ fontSize: '0.72rem', color: '#1E40AF', fontWeight: 700 }}>💬 MENSAGERIA</div>
                    <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#1D4ED8' }}>{summaryByCat.MENSAGERIA || 0}</div>
                </button>
                <button
                    type="button"
                    onClick={() => { setCategory(category === 'INTERACAO' ? '' : 'INTERACAO'); setOffset(0); }}
                    style={{ textAlign: 'left', padding: '10px 12px', borderRadius: '8px', border: category === 'INTERACAO' ? '2px solid #16A34A' : '1px solid #BBF7D0', background: '#F0FDF4', cursor: 'pointer' }}
                >
                    <div style={{ fontSize: '0.72rem', color: '#166534', fontWeight: 700 }}>🤝 INTERAÇÕES</div>
                    <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#15803D' }}>{summaryByCat.INTERACAO || 0}</div>
                </button>
                <button
                    type="button"
                    onClick={() => { setCategory(category === 'AUTOMACAO_BOT' ? '' : 'AUTOMACAO_BOT'); setOffset(0); }}
                    style={{ textAlign: 'left', padding: '10px 12px', borderRadius: '8px', border: category === 'AUTOMACAO_BOT' ? '2px solid #475569' : '1px solid #CBD5E1', background: '#F1F5F9', cursor: 'pointer' }}
                >
                    <div style={{ fontSize: '0.72rem', color: '#334155', fontWeight: 700 }}>🤖 BOTS / CRONS</div>
                    <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#1E293B' }}>{summaryByCat.AUTOMACAO_BOT || 0}</div>
                </button>
                <button
                    type="button"
                    onClick={() => { setCategory(category === 'AUTENTICACAO' ? '' : 'AUTENTICACAO'); setOffset(0); }}
                    style={{ textAlign: 'left', padding: '10px 12px', borderRadius: '8px', border: category === 'AUTENTICACAO' ? '2px solid #7C3AED' : '1px solid #DDD6FE', background: '#F5F3FF', cursor: 'pointer' }}
                >
                    <div style={{ fontSize: '0.72rem', color: '#5B21B6', fontWeight: 700 }}>🔐 AUTH / SEGURANÇA</div>
                    <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#6D28D9' }}>{(summaryByCat.AUTENTICACAO || 0) + (summaryByCat.GOVERNANCA || 0)}</div>
                </button>
            </div>

            {/* Modos rápidos */}
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {VIEW_MODE_OPTIONS.map(opt => (
                    <button
                        key={opt.id}
                        type="button"
                        title={opt.title}
                        onClick={() => { setViewMode(opt.id); setOffset(0); }}
                        style={{
                            padding: '6px 12px',
                            borderRadius: '999px',
                            fontSize: '0.82rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            border: viewMode === opt.id ? '1px solid #4F46E5' : '1px solid #CBD5E1',
                            background: viewMode === opt.id ? '#4F46E5' : '#FFFFFF',
                            color: viewMode === opt.id ? '#FFFFFF' : '#334155',
                        }}
                    >
                        {opt.label}
                    </button>
                ))}
            </div>

            {/* Barra de filtros combináveis */}
            <form
                onSubmit={handleApplySearch}
                style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', background: '#F8FAFC', padding: '10px', borderRadius: '8px', border: '1px solid #E2E8F0' }}
            >
                <select
                    aria-label="Período"
                    value={daysBack}
                    onChange={e => { setDaysBack(Number(e.target.value)); setOffset(0); }}
                    style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.84rem' }}
                >
                    {PERIOD_OPTIONS.map(p => (
                        <option key={p.days} value={p.days}>{p.label}</option>
                    ))}
                </select>

                <select
                    aria-label="Categoria"
                    value={category}
                    onChange={e => { setCategory(e.target.value as CanonicalLogCategory | ''); setOffset(0); }}
                    style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.84rem' }}
                >
                    <option value="">Todas as categorias</option>
                    {ALL_CATEGORIES.map(cat => (
                        <option key={cat} value={cat}>
                            {CANONICAL_CATEGORY_META[cat].icon} {CANONICAL_CATEGORY_META[cat].label}
                        </option>
                    ))}
                </select>

                <select
                    aria-label="Severidade"
                    value={severity}
                    onChange={e => { setSeverity(e.target.value as CanonicalLogSeverityFilter | ''); setOffset(0); }}
                    style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.84rem' }}
                >
                    <option value="">Todas as severidades</option>
                    <option value="errors_only">🚨 Só Avisos, Erros e Críticos</option>
                    <option value="critical">🔴 Crítico</option>
                    <option value="error">❌ Erro</option>
                    <option value="warn">⚠️ Aviso</option>
                    <option value="info">ℹ️ Info</option>
                </select>

                <input
                    type="text"
                    value={searchInput}
                    onChange={e => setSearchInput(e.target.value)}
                    placeholder="Buscar por pessoa, parte, semana, erro, tabela..."
                    style={{ flex: '1 1 220px', padding: '6px 10px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.84rem' }}
                />

                <button type="submit" className="btn-primary" style={{ padding: '6px 14px', fontSize: '0.84rem' }} disabled={loading}>
                    🔍 Filtrar
                </button>
                <button type="button" className="btn-secondary" style={{ padding: '6px 10px', fontSize: '0.82rem' }} onClick={handleResetFilters}>
                    Limpar
                </button>
            </form>

            {error && (
                <div style={{ padding: '12px', background: '#FEE2E2', color: '#991B1B', borderRadius: '8px', border: '1px solid #FCA5A5' }}>
                    ❌ {error}
                </div>
            )}

            {/* Tabela 5 W's */}
            <div className="table-responsive" style={{ maxHeight: '640px', overflowY: 'auto', border: '1px solid #E2E8F0', borderRadius: '8px' }}>
                <table className="styled-table" style={{ width: '100%' }}>
                    <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                        <tr>
                            <th>Quando (When)</th>
                            <th>Quem → Alvo (Who)</th>
                            <th>O quê (What)</th>
                            <th>Onde (Where)</th>
                            <th>Por quê (Why)</th>
                            <th style={{ width: '74px' }}>Detalhe</th>
                        </tr>
                    </thead>
                    <tbody>
                        {items.length === 0 && !loading ? (
                            <tr>
                                <td colSpan={6} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                                    Nenhum evento encontrado para os filtros selecionados.
                                </td>
                            </tr>
                        ) : (
                            items.map(entry => {
                                const catMeta = CANONICAL_CATEGORY_META[entry.category as CanonicalLogCategory] || {
                                    label: entry.category,
                                    icon: '📌',
                                    bg: '#F1F5F9',
                                    color: '#334155',
                                };
                                const sevMeta = CANONICAL_SEVERITY_META[entry.severity];
                                const isExpanded = expandedId === entry.id;
                                return (
                                    <React.Fragment key={entry.id}>
                                        <tr style={{ backgroundColor: entry.severity === 'critical' || entry.severity === 'error' ? '#FFF5F5' : undefined }}>
                                            <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem' }}>
                                                <div style={{ fontWeight: 600 }}>{entry.occurredAtBrt || entry.occurredAt}</div>
                                                {entry.weekId && (
                                                    <div style={{ fontSize: '0.72rem', color: '#64748B' }}>Sem. {entry.weekId}</div>
                                                )}
                                            </td>
                                            <td style={{ fontSize: '0.82rem', maxWidth: '210px' }}>
                                                <div style={{ fontWeight: 700, color: '#0F172A' }}>{entry.whoActor}</div>
                                                <div style={{ fontSize: '0.75rem', color: '#475569' }}>
                                                    → {entry.whoTarget}
                                                    {entry.whoActorRole ? ` (${entry.whoActorRole})` : ''}
                                                </div>
                                            </td>
                                            <td style={{ fontSize: '0.82rem', maxWidth: '300px' }}>
                                                <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginBottom: '4px' }}>
                                                    <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '1px 6px', borderRadius: '999px', background: catMeta.bg, color: catMeta.color }}>
                                                        {catMeta.icon} {catMeta.label}
                                                    </span>
                                                    <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '1px 6px', borderRadius: '999px', background: sevMeta.bg, color: sevMeta.color, border: `1px solid ${sevMeta.border}` }}>
                                                        {sevMeta.label}
                                                    </span>
                                                    {entry.status && (
                                                        <span style={{ fontSize: '0.68rem', padding: '1px 6px', borderRadius: '999px', background: '#F1F5F9', color: '#475569' }}>
                                                            {entry.status}
                                                        </span>
                                                    )}
                                                </div>
                                                <div style={{ color: '#1E293B', lineHeight: 1.35 }}>{entry.whatSummary}</div>
                                            </td>
                                            <td style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                                                <div style={{ fontWeight: 600, color: '#1E293B' }}>{entry.whereChannel}</div>
                                                <div style={{ fontSize: '0.7rem', color: '#64748B' }}>{entry.sourceTable}</div>
                                            </td>
                                            <td style={{ fontSize: '0.8rem', maxWidth: '260px', color: '#334155', lineHeight: 1.35 }}>
                                                {entry.whyReason || <span style={{ color: '#94A3B8' }}>—</span>}
                                            </td>
                                            <td style={{ textAlign: 'center' }}>
                                                <button
                                                    type="button"
                                                    onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                                                    style={{ padding: '4px 8px', fontSize: '0.75rem', borderRadius: '6px', border: '1px solid #CBD5E1', background: isExpanded ? '#EEF2FF' : '#FFFFFF', cursor: 'pointer' }}
                                                    title="Expandir detalhes técnicos"
                                                >
                                                    {isExpanded ? '▲' : '▼'}
                                                </button>
                                            </td>
                                        </tr>
                                        {isExpanded && (
                                            <tr>
                                                <td colSpan={6} style={{ background: '#0F172A', color: '#E2E8F0', padding: '12px 16px' }}>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
                                                        <div style={{ fontSize: '0.78rem', color: '#94A3B8' }}>
                                                            <strong>ID:</strong> {entry.id} · <strong>Ação:</strong> {entry.actionCode} · <strong>Entidade:</strong> {entry.whereEntityType}:{entry.whereEntityId || '—'}
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => void handleCopyDiagnostic(entry)}
                                                            style={{ padding: '4px 10px', fontSize: '0.76rem', borderRadius: '6px', border: '1px solid #475569', background: '#1E293B', color: '#F8FAFC', cursor: 'pointer' }}
                                                        >
                                                            {copiedId === entry.id ? '✅ Copiado' : '📋 Copiar 5 W\'s'}
                                                        </button>
                                                    </div>
                                                    <pre style={{ margin: 0, fontSize: '0.75rem', whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: '#CBD5E1' }}>
                                                        {JSON.stringify(entry.technicalDetails, null, 2)}
                                                    </pre>
                                                </td>
                                            </tr>
                                        )}
                                    </React.Fragment>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>

            {/* Paginação real */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem', color: '#475569', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                    Exibindo <strong>{items.length}</strong> de <strong>{total}</strong> eventos · Página <strong>{currentPage}</strong> de <strong>{totalPages}</strong>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                        type="button"
                        className="btn-secondary"
                        disabled={loading || offset === 0}
                        onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                    >
                        ← Anterior
                    </button>
                    <button
                        type="button"
                        className="btn-secondary"
                        disabled={loading || offset + PAGE_SIZE >= total}
                        onClick={() => setOffset(offset + PAGE_SIZE)}
                    >
                        Próxima →
                    </button>
                </div>
            </div>
        </div>
    );
};

