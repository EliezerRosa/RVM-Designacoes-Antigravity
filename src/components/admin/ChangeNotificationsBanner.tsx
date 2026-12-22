import { useState } from 'react';
import type { BaseChangeNotification } from '../../hooks/useChangeNotifications';
import { Tooltip } from '../Tooltip';
import { humanizeRefusalChannel } from '../../services/refusalMemoryService';
import { resolveBellNotificationOriginLabel } from '../../utils/notificationOrigin';

function buildNotification5WTooltip(n: BaseChangeNotification): string {
    const ext = n as BaseChangeNotification & {
        publisher_name?: string | null;
        reason?: string | null;
        response?: string | null;
        changed_fields?: string[] | null;
    };
    const who = ext.publisher_name && ext.author_label && ext.publisher_name.toLowerCase() !== ext.author_label.toLowerCase()
        ? `${ext.publisher_name} (registrado por ${ext.author_label})`
        : (ext.author_label || ext.publisher_name || 'Não informado');
    const when = formatDate(n.created_at);
    const why = ext.reason
        || (Array.isArray(ext.changed_fields) && ext.changed_fields.length > 0 ? ext.changed_fields.join(', ') : '')
        || n.summary;
    const whereHow = n.source === 'sync' || n.source === 'external_sync'
        ? resolveBellNotificationOriginLabel(n.source)
        : humanizeRefusalChannel(n.source, ext.reason || n.summary);
    const impact = n.affected_part_count > 0
        ? `\n• Impacto: ${n.affected_part_count} designação(ões) aguardando revisão/reatribuição`
        : '';

    return [
        `• O quê: ${n.summary}`,
        `• Quem: ${who}`,
        `• Quando: ${when}`,
        `• Por quê: ${why}`,
        `• Onde/Como: ${whereHow}${impact}`,
    ].join('\n');
}

const SEVERITY_STYLES: Record<string, { bg: string; border: string; icon: string }> = {
    critical: { bg: 'rgba(239, 68, 68, 0.12)', border: '#ef4444', icon: '🚨' },
    warning: { bg: 'rgba(245, 158, 11, 0.12)', border: '#f59e0b', icon: '⚠️' },
    info: { bg: 'rgba(59, 130, 246, 0.12)', border: '#3b82f6', icon: 'ℹ️' },
};

function formatDate(iso: string): string {
    try {
        return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    } catch {
        return iso;
    }
}

export interface ChangeNotificationsBannerProps<T extends BaseChangeNotification> {
    notifications: T[];
    pendingCount: number;
    criticalCount: number;
    dismiss: (id: number) => Promise<void>;
    /** Quando definido, exibe botão "Reatribuir agora" para notificações com partes afetadas. */
    onReassign?: (n: T) => Promise<void>;
    /** Indica qual notificação está em processo de reatribuição (UI loading). */
    reassigningId?: number | null;
    /** Título do header (modo expandido / modal). */
    title?: string;
    /** Modo compacto: pílula com contador, expande modal flutuante ao clicar. */
    compact?: boolean;
    /** Esconde se não há nenhuma notificação (default true). */
    hideWhenEmpty?: boolean;
    /** Tom visual do banner para contraste em fundo escuro/claro. */
    tone?: 'dark' | 'light';
}

/**
 * Banner genérico que exibe notificações *_change_notifications com:
 * - severidade (info/warning/critical) com ícone+cor.
 * - origem + autor + timestamp.
 * - opcional: botão "Reatribuir agora" (delegado via onReassign).
 * - botão "Dispensar" sempre presente.
 *
 * Usado por AvailabilityChangesBanner e ConfirmationRefusalsBanner.
 */
export function ChangeNotificationsBanner<T extends BaseChangeNotification>({
    notifications,
    pendingCount,
    criticalCount,
    dismiss,
    onReassign,
    reassigningId = null,
    title = 'Mudanças pendentes',
    compact = false,
    hideWhenEmpty = true,
    tone = 'dark',
}: ChangeNotificationsBannerProps<T>) {
    const [expanded, setExpanded] = useState(!compact);

    if (hideWhenEmpty && pendingCount === 0) return null;

    if (compact) {
        return (
            <button
                type="button"
                onClick={() => setExpanded(true)}
                title={`${pendingCount} pendência(s) (${criticalCount} crítica(s))`}
                style={{
                    background: criticalCount > 0 ? '#ef4444' : '#3b82f6',
                    color: 'white',
                    border: 'none',
                    borderRadius: '999px',
                    padding: '4px 10px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    gap: '6px',
                    alignItems: 'center',
                }}
            >
                {criticalCount > 0 ? '🚨' : 'ℹ️'} {pendingCount}
                {expanded && (
                    <ExpandedModal
                        title={title}
                        notifications={notifications}
                        onClose={() => setExpanded(false)}
                        onReassign={onReassign}
                        onDismiss={dismiss}
                        reassigningId={reassigningId}
                    />
                )}
            </button>
        );
    }

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
            {notifications.map(n => {
                const style = SEVERITY_STYLES[n.severity] || SEVERITY_STYLES.info;
                const tooltip5W = buildNotification5WTooltip(n);
                const originChannel = resolveBellNotificationOriginLabel(n.source);
                const authorLabel = String(n.author_label || '').trim();
                const showAuthor = Boolean(authorLabel && authorLabel.toLowerCase() !== originChannel.toLowerCase());
                return (
                    <div
                        key={n.id}
                        style={{
                            background: style.bg,
                            borderLeft: `4px solid ${style.border}`,
                            borderRadius: '8px',
                            padding: tone === 'light' ? '10px 12px' : '12px 16px',
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '12px',
                        }}
                    >
                        <span style={{ fontSize: tone === 'light' ? '16px' : '20px' }}>{style.icon}</span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                            <Tooltip content={tooltip5W} openOnHover>
                                <div style={{ fontWeight: 600, color: tone === 'light' ? '#111827' : '#e2e8f0', marginBottom: '4px', cursor: 'help' }}>
                                    {n.summary}
                                </div>
                            </Tooltip>
                            <div style={{ fontSize: '12px', color: tone === 'light' ? '#475569' : '#94a3b8' }}>
                                Origem: <strong>{originChannel}</strong>
                                {showAuthor && <> · Registrado por: <strong>{authorLabel}</strong></>}
                                {' '}· {formatDate(n.created_at)}
                                {n.affected_part_count > 0 && ` · ${n.affected_part_count} designação(ões) aguardando revisão/reatribuição`}
                            </div>
                        </div>
                        <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                            {onReassign && n.affected_part_count > 0 && (
                                <button
                                    type="button"
                                    onClick={() => { void onReassign(n); }}
                                    disabled={reassigningId === n.id}
                                    style={{
                                        background: '#10b981',
                                        color: 'white',
                                        border: 'none',
                                        borderRadius: '6px',
                                        padding: '6px 12px',
                                        fontSize: '12px',
                                        fontWeight: 600,
                                        cursor: reassigningId === n.id ? 'wait' : 'pointer',
                                        opacity: reassigningId === n.id ? 0.6 : 1,
                                    }}
                                >
                                    {reassigningId === n.id ? 'Reatribuindo...' : '🔄 Reatribuir agora'}
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => { void dismiss(n.id); }}
                                style={{
                                    background: tone === 'light' ? '#F8FAFC' : 'rgba(255,255,255,0.08)',
                                    color: tone === 'light' ? '#334155' : '#cbd5e1',
                                    border: tone === 'light' ? '1px solid #CBD5E1' : '1px solid rgba(255,255,255,0.12)',
                                    borderRadius: '6px',
                                    padding: '6px 12px',
                                    fontSize: '12px',
                                    cursor: 'pointer',
                                }}
                            >
                                ✕ Dispensar
                            </button>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

function ExpandedModal<T extends BaseChangeNotification>({
    title,
    notifications,
    onClose,
    onReassign,
    onDismiss,
    reassigningId,
}: {
    title: string;
    notifications: T[];
    onClose: () => void;
    onReassign?: (n: T) => Promise<void>;
    onDismiss: (id: number) => Promise<void>;
    reassigningId: number | null;
}) {
    return (
        <div
            onClick={(e) => { e.stopPropagation(); }}
            style={{
                position: 'fixed', top: '60px', right: '20px', width: '420px',
                maxHeight: '70vh', overflowY: 'auto', background: '#1e293b',
                border: '1px solid rgba(255,255,255,0.12)', borderRadius: '12px',
                padding: '16px', boxShadow: '0 12px 32px rgba(0,0,0,0.5)', zIndex: 9999,
            }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                <strong style={{ color: '#e2e8f0' }}>{title}</strong>
                <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '16px' }}>✕</button>
            </div>
            {notifications.length === 0 && <div style={{ color: '#94a3b8', fontSize: '13px' }}>Nenhuma pendente.</div>}
            {notifications.map(n => {
                const style = SEVERITY_STYLES[n.severity] || SEVERITY_STYLES.info;
                const tooltip5W = buildNotification5WTooltip(n);
                const originChannel = resolveBellNotificationOriginLabel(n.source);
                const authorLabel = String(n.author_label || '').trim();
                const showAuthor = Boolean(authorLabel && authorLabel.toLowerCase() !== originChannel.toLowerCase());
                return (
                    <div key={n.id} style={{ background: style.bg, borderLeft: `3px solid ${style.border}`, padding: '10px', borderRadius: '6px', marginBottom: '8px' }}>
                        <Tooltip content={tooltip5W} openOnHover>
                            <div style={{ color: '#e2e8f0', fontSize: '13px', marginBottom: '4px', cursor: 'help' }}>{n.summary}</div>
                        </Tooltip>
                        <div style={{ color: '#94a3b8', fontSize: '11px' }}>
                            Origem: {originChannel}{showAuthor ? ` · Registrado por: ${authorLabel}` : ''} · {formatDate(n.created_at)}
                        </div>
                        <div style={{ display: 'flex', gap: '6px', marginTop: '8px' }}>
                            {onReassign && n.affected_part_count > 0 && (
                                <button onClick={() => { void onReassign(n); }} disabled={reassigningId === n.id}
                                    style={{ background: '#10b981', color: 'white', border: 'none', borderRadius: '4px', padding: '4px 10px', fontSize: '11px', cursor: 'pointer' }}>
                                    {reassigningId === n.id ? '...' : 'Reatribuir'}
                                </button>
                            )}
                            <button onClick={() => { void onDismiss(n.id); }}
                                style={{ background: 'rgba(255,255,255,0.08)', color: '#cbd5e1', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '4px', padding: '4px 10px', fontSize: '11px', cursor: 'pointer' }}>
                                Dispensar
                            </button>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
