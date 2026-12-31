import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { validatePublisherName } from '../../utils/publisherNameValidation';

/**
 * OrphanAuditPanel — auditoria de designações órfãs (2026-05-26)
 *
 * Lista todas as workbook_parts com raw_publisher_name preenchido mas SEM
 * resolved_publisher_id (FK nula). Agrupa por raw_name para facilitar correção
 * em lote. Marca em vermelho os que disparam heurística de "poluição do parser".
 *
 * Ações:
 * - Limpar em lote: exclusivamente pendências futuras/atuais com nome inválido
 *   e sem derivação do presidente; histórico permanece para inspeção.
 * - 👁️ Inspecionar: mostra semanas/seq afetadas para investigação manual.
 */

interface OrphanRow {
    id: string;
    raw_publisher_name: string;
    week_id: string;
    seq: number;
    part_title: string | null;
    date: string | null;
    status: string | null;
    is_chairman_derived: boolean | null;
    year: number;
}

interface OrphanGroup {
    rawName: string;
    parts: OrphanRow[];
    looksInvalid: boolean;
    invalidReason?: string;
}

// Query only the persisted schema, with strict pagination and deterministic order.
// Any failed or inconsistent page invalidates the entire result.
const ORPHAN_PAGE_SIZE = 500;
export async function fetchOrphanRows(): Promise<OrphanRow[]> {
    const rows: OrphanRow[] = [];
    const ids = new Set<string>();
    let total: number | null = null;
    while (total === null || rows.length < total) {
        const { data, error, count } = await supabase
            .from('workbook_parts')
            .select('id, raw_publisher_name, week_id, seq, part_title, year, date, status, is_chairman_derived', { count: 'exact' })
            .is('resolved_publisher_id', null)
            .not('raw_publisher_name', 'is', null)
            .neq('raw_publisher_name', '')
            .order('week_id', { ascending: false })
            .order('id', { ascending: true })
            .range(rows.length, rows.length + ORPHAN_PAGE_SIZE - 1);
        if (error || !Array.isArray(data) || count === null || !Number.isSafeInteger(count) || count < 0 || (total !== null && count !== total)) {
            throw new Error('Auditoria incompleta');
        }
        total = count;
        if ((!data.length && rows.length < total) || rows.length + data.length > total) {
            throw new Error('Paginação inconsistente');
        }
        for (const row of data as OrphanRow[]) {
            if (ids.has(row.id)) throw new Error('Registro repetido durante a auditoria');
            ids.add(row.id);
            rows.push(row);
        }
    }
    return rows;
}

function saoPauloDay(): string {
    const parts = new Intl.DateTimeFormat('en', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts();
    const get = (type: string) => parts.find(p => p.type === type)?.value;
    return `${get('year')}-${get('month')}-${get('day')}`;
}

export function canClearOrphanGroup(group: OrphanGroup, today: string): boolean {
    return group.looksInvalid && group.parts.length > 0 && group.parts.every(p =>
        p.status === 'PENDENTE' && (p.is_chairman_derived === false || p.is_chairman_derived === null) &&
        typeof p.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.date) && p.date >= today
    );
}

export function OrphanAuditPanel() {
    const [loading, setLoading] = useState(true);
    const [hasResult, setHasResult] = useState(false);
    const [groups, setGroups] = useState<OrphanGroup[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [expanded, setExpanded] = useState<Set<string>>(new Set());
    const [busyKey, setBusyKey] = useState<string | null>(null);
    const requestSequence = React.useRef(0);

    const load = async () => {
        const request = ++requestSequence.current;
        setLoading(true);
        setError(null);
        setHasResult(false);
        setGroups([]);
        setExpanded(new Set());
        try {
            const rows = await fetchOrphanRows();

            const byName = new Map<string, OrphanRow[]>();
            for (const row of rows) {
                const key = (row.raw_publisher_name || '').trim();
                if (!key) continue;
                if (!byName.has(key)) byName.set(key, []);
                byName.get(key)!.push(row);
            }

            const result: OrphanGroup[] = [];
            byName.forEach((parts, rawName) => {
                const reason = validatePublisherName(rawName);
                result.push({
                    rawName,
                    parts,
                    looksInvalid: reason !== null,
                    invalidReason: reason?.description,
                });
            });
            // Inválidos primeiro, depois por qtd de partes desc
            result.sort((a, b) => {
                if (a.looksInvalid !== b.looksInvalid) return a.looksInvalid ? -1 : 1;
                return b.parts.length - a.parts.length;
            });
            if (request !== requestSequence.current) return;
            setGroups(result);
            setHasResult(true);
        } catch {
            if (request !== requestSequence.current) return;
            setGroups([]);
            setHasResult(false);
            setError('Não foi possível concluir a auditoria. Recarregue para tentar novamente. Nenhum resultado foi confirmado.');
        } finally {
            if (request === requestSequence.current) setLoading(false);
        }
    };

    useEffect(() => { void load(); return () => { requestSequence.current += 1; }; }, []);

    const today = saoPauloDay();
    const handleClearGroup = async (group: OrphanGroup) => {
        if (!hasResult || loading || busyKey || !canClearOrphanGroup(group, today)) return;
        const ok = window.confirm(
            `Limpar ${group.parts.length} designação(ões) órfã(s) com raw_publisher_name="${group.rawName}"?\n\n` +
            `Cada parte será resetada (raw_publisher_name vazio, status=PENDENTE). Esta operação NÃO afeta o cadastro de publicadores.`
        );
        if (!ok) return;
        setBusyKey(group.rawName);
        try {
            const ids = group.parts.map(p => p.id);
            const { data: updated, error: uErr } = await supabase
                .from('workbook_parts')
                .update({
                    raw_publisher_name: '',
                    resolved_publisher_id: null,
                    resolved_publisher_name: null,
                    status: 'PENDENTE',
                })
                .in('id', ids)
                .is('resolved_publisher_id', null)
                .in('raw_publisher_name', group.parts.map(p => p.raw_publisher_name))
                .eq('status', 'PENDENTE')
                .gte('date', today)
                .or('is_chairman_derived.is.null,is_chairman_derived.eq.false')
                .select('id');
            if (uErr) throw uErr;
            if (!Array.isArray(updated) || updated.length !== ids.length) {
                window.alert('O contexto mudou. Somente registros ainda elegíveis foram limpos; confira a auditoria atualizada.');
            }
            await load();
        } catch {
            window.alert('Não foi possível confirmar a limpeza. Recarregue e confira o resultado antes de repetir.');
            await load();
        } finally {
            setBusyKey(null);
        }
    };

    const toggleExpanded = (name: string) => {
        const next = new Set(expanded);
        if (next.has(name)) next.delete(name); else next.add(name);
        setExpanded(next);
    };

    const totalParts = groups.reduce((acc, g) => acc + g.parts.length, 0);
    const invalidGroups = groups.filter(g => g.looksInvalid);
    const invalidParts = invalidGroups.reduce((acc, g) => acc + g.parts.length, 0);
    const derivedParts = groups.reduce((acc, g) => acc + g.parts.filter(p => p.is_chairman_derived).length, 0);
    const concludedParts = groups.reduce((acc, g) => acc + g.parts.filter(p => p.status === 'CONCLUIDA').length, 0);

    return (
        <div style={{ padding: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <div>
                    <strong>📊 Resumo:</strong> {hasResult ? <>{groups.length} grupo(s) de referência nominal sem ID · {totalParts} parte(s)
                    {derivedParts > 0 && <> · {derivedParts} derivada(s) do presidente</>}
                    {concludedParts > 0 && <> · {concludedParts} concluída(s)</>}</> : 'resultado ainda não confirmado'}
                    {hasResult && invalidGroups.length > 0 && (
                        <span style={{ marginLeft: '12px', color: '#B91C1C', fontWeight: 600 }}>
                            🐛 {invalidGroups.length} grupo(s) com poluição do parser ({invalidParts} parte(s))
                        </span>
                    )}
                </div>
                <button
                    onClick={() => void load()}
                    disabled={loading || busyKey !== null}
                    style={{
                        background: '#3B82F6', color: '#FFF', border: 'none',
                        borderRadius: '6px', padding: '6px 12px', fontSize: '12px',
                        fontWeight: 600, cursor: loading ? 'wait' : 'pointer',
                    }}
                >
                    {loading ? 'Carregando…' : '🔄 Recarregar'}
                </button>
            </div>

            {error && (
                <div role="alert" style={{ padding: '10px', background: '#FEE2E2', color: '#991B1B', borderRadius: '6px', marginBottom: '12px' }}>
                    ❌ {error}
                </div>
            )}

            {hasResult && !loading && !error && groups.length === 0 && (
                <div style={{ padding: '20px', textAlign: 'center', color: '#059669', background: '#D1FAE5', borderRadius: '8px' }}>
                    ✅ Nenhuma referência nominal sem ID foi encontrada nessa consulta.
                </div>
            )}

            {hasResult && groups.length > 0 && <p style={{ fontSize: '12px', color: '#64748B' }}>Limpeza disponível somente para nomes claramente inválidos, em partes pendentes de hoje ou futuras, não derivadas. Registros concluídos ficam apenas para inspeção.</p>}

            <div style={{ maxHeight: '500px', overflowY: 'auto' }}>
                {hasResult && groups.map(group => {
                    const isOpen = expanded.has(group.rawName);
                    const isBusy = busyKey === group.rawName;
                    const canClear = canClearOrphanGroup(group, today);
                    return (
                        <div
                            key={group.rawName}
                            style={{
                                border: group.looksInvalid ? '1px solid #FCA5A5' : '1px solid #E5E7EB',
                                background: group.looksInvalid ? '#FEF2F2' : '#FFF',
                                borderRadius: '6px',
                                padding: '10px',
                                marginBottom: '8px',
                            }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ fontWeight: 600, fontSize: '13px', color: group.looksInvalid ? '#991B1B' : '#111827' }}>
                                        {group.looksInvalid ? '🐛' : '👤'} <code style={{ background: group.looksInvalid ? '#FECACA' : '#F3F4F6', padding: '0 4px', borderRadius: '3px' }}>{group.rawName}</code>
                                        <span style={{ marginLeft: '8px', fontSize: '11px', color: '#6B7280', fontWeight: 400 }}>
                                            {group.parts.length} parte(s)
                                        </span>
                                    </div>
                                    {group.invalidReason && (
                                        <div style={{ fontSize: '11px', color: '#7F1D1D', marginTop: '2px' }}>
                                            Motivo: {group.invalidReason}
                                        </div>
                                    )}
                                </div>
                                <div style={{ display: 'flex', gap: '6px' }}>
                                    <button
                                        onClick={() => toggleExpanded(group.rawName)}
                                        style={{
                                            background: '#F3F4F6', color: '#374151', border: '1px solid #D1D5DB',
                                            borderRadius: '4px', padding: '4px 8px', fontSize: '11px', cursor: 'pointer',
                                        }}
                                    >
                                        {isOpen ? '▲ Ocultar' : '▼ Inspecionar'}
                                    </button>
                                    <button
                                        onClick={() => void handleClearGroup(group)}
                                        disabled={!canClear || loading || busyKey !== null}
                                        title={canClear ? 'Limpar somente pendências de importação ainda elegíveis' : 'Somente inspeção: há registros históricos, derivados, não pendentes ou nomes não comprovadamente inválidos.'}
                                        style={{
                                            background: isBusy || !canClear || loading || busyKey !== null ? '#9CA3AF' : '#DC2626', color: '#FFF',
                                            border: 'none', borderRadius: '4px', padding: '4px 8px',
                                            fontSize: '11px', fontWeight: 600,
                                            cursor: isBusy ? 'wait' : 'pointer',
                                        }}
                                    >
                                        {isBusy ? 'Limpando…' : '🧹 Limpar lote'}
                                    </button>
                                </div>
                            </div>
                            {isOpen && (
                                <div style={{ marginTop: '8px', fontSize: '11px', maxHeight: '160px', overflowY: 'auto', background: '#FFF', border: '1px solid #E5E7EB', borderRadius: '4px' }}>
                                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                        <thead>
                                            <tr style={{ background: '#F9FAFB', textAlign: 'left' }}>
                                                <th style={{ padding: '4px 6px' }}>Semana</th>
                                                <th style={{ padding: '4px 6px' }}>Seq</th>
                                                <th style={{ padding: '4px 6px' }}>Parte</th>
                                                <th style={{ padding: '4px 6px' }}>Situação</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {group.parts.map(p => (
                                                <tr key={p.id} style={{ borderTop: '1px solid #F3F4F6' }}>
                                                    <td style={{ padding: '4px 6px' }}>{p.week_id}</td>
                                                    <td style={{ padding: '4px 6px' }}>{p.seq}</td>
                                                    <td style={{ padding: '4px 6px' }}>{p.part_title || '—'}</td>
                                                    <td style={{ padding: '4px 6px' }}>{p.status || 'Desconhecida'}{p.is_chairman_derived ? ' · Derivada do presidente' : ''}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
