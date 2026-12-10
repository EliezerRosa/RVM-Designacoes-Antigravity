import React from 'react';
import type { WeekHorizonCell, WeekHorizonCellKind } from '../services/weekHorizonService';

interface WeekHorizonStripProps {
    cells: WeekHorizonCell[];
    tone?: 'dark' | 'light';
}

interface CellPalette {
    bg: string;
    border: string;
    text: string;
    dateText?: string;
}

const CELL_STYLES: Record<'dark' | 'light', Record<WeekHorizonCellKind, CellPalette>> = {
    dark: {
        current_slot: { bg: 'rgba(139, 92, 246, 0.42)', border: '#c4b5fd', text: '#f5f3ff', dateText: '#ede9fe' },
        same_week_conflict: { bg: 'rgba(239, 68, 68, 0.38)', border: '#f87171', text: '#fee2e2', dateText: '#fecaca' },
        same_part: { bg: 'rgba(245, 158, 11, 0.28)', border: '#fbbf24', text: '#fef3c7', dateText: '#fde68a' },
        rvm_other: { bg: 'rgba(59, 130, 246, 0.30)', border: '#60a5fa', text: '#dbeafe', dateText: '#bfdbfe' },
        mechanical: { bg: 'rgba(226, 232, 240, 0.90)', border: '#f8fafc', text: '#0f172a', dateText: '#334155' },
        info_das: { bg: 'rgba(20, 184, 166, 0.24)', border: '#2dd4bf', text: '#ccfbf1', dateText: '#99f6e4' },
        free: { bg: 'rgba(16, 185, 129, 0.16)', border: 'rgba(52, 211, 153, 0.5)', text: '#6ee7b7' },
    },
    light: {
        current_slot: { bg: '#ede9fe', border: '#7c3aed', text: '#5b21b6', dateText: '#6d28d9' },
        same_week_conflict: { bg: '#fef2f2', border: '#ef4444', text: '#b91c1c', dateText: '#dc2626' },
        same_part: { bg: '#fffbeb', border: '#f59e0b', text: '#b45309', dateText: '#92400e' },
        rvm_other: { bg: '#eff6ff', border: '#3b82f6', text: '#1d4ed8', dateText: '#1e40af' },
        mechanical: { bg: '#f1f5f9', border: '#64748b', text: '#0f172a', dateText: '#475569' },
        info_das: { bg: '#f0fdfa', border: '#14b8a6', text: '#0f766e', dateText: '#115e59' },
        free: { bg: '#ecfdf5', border: '#6ee7b7', text: '#047857' },
    },
};

/**
 * Régua visual de ±3 semanas em blocos coloridos de alto contraste (mobile-friendly — Opção B).
 * Destaca visualmente o elo candidato ↔ slot atual (`🟪 AQUI`), conflito na mesma semana (`🟥 +1 Outra`),
 * repetição do mesmo tipo (`🟨 Repetição`), outra semana RVM (`🟦 Outra sem.`) e apoio mecânico (`⬜ Apoio`).
 */
export const WeekHorizonStrip: React.FC<WeekHorizonStripProps> = ({ cells, tone = 'dark' }) => {
    if (!cells || cells.length === 0) return null;
    const palette = CELL_STYLES[tone];
    const mutedColor = tone === 'dark' ? '#9ca3af' : '#6b7280';
    const targetRing = tone === 'dark' ? '#ffffff' : '#111827';
    const currentSlotRing = tone === 'dark' ? '#c4b5fd' : '#7c3aed';

    return (
        <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: tone === 'dark' ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e5e7eb' }}>
            <div style={{ fontSize: '0.8em', fontWeight: 700, color: tone === 'dark' ? '#e5e7eb' : '#1f2937', marginBottom: '6px' }}>
                📆 Horizonte ±3 semanas
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(36px, 1fr))', gap: '4px' }}>
                {cells.map(cell => {
                    const style = palette[cell.kind];
                    const dateColor = style.dateText || mutedColor;
                    const borderStyle = cell.isTargetWeek
                        ? cell.isCurrentSlotAssignee
                            ? `2px solid ${currentSlotRing}`
                            : `2px dashed ${targetRing}`
                        : `1px solid ${style.border}`;
                    const boxShadow = cell.isTargetWeek
                        ? cell.isCurrentSlotAssignee
                            ? '0 0 0 1px rgba(167, 139, 250, 0.55), 0 0 8px rgba(139, 92, 246, 0.35)'
                            : '0 0 0 1px rgba(255,255,255,0.18)'
                        : undefined;

                    return (
                        <div
                            key={cell.weekId}
                            title={`Semana ${cell.shortLabel}: ${cell.details.join(' | ')}`}
                            style={{
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                padding: '4px 2px',
                                borderRadius: '6px',
                                background: style.bg,
                                border: borderStyle,
                                boxShadow,
                                minHeight: '42px',
                                textAlign: 'center',
                            }}
                        >
                            <span style={{ fontSize: '9px', color: dateColor, lineHeight: 1.1, fontWeight: cell.isTargetWeek ? 700 : 500 }}>
                                {cell.isTargetWeek ? `▼${cell.shortLabel}` : cell.shortLabel}
                            </span>
                            <span style={{ fontSize: '10px', fontWeight: 800, color: style.text, lineHeight: 1.2, marginTop: '2px', letterSpacing: '0.2px' }}>
                                {cell.badgeText}
                            </span>
                            {cell.secondaryBadgeText && (
                                <span
                                    style={{
                                        fontSize: '8px',
                                        fontWeight: 800,
                                        lineHeight: 1.1,
                                        marginTop: '2px',
                                        padding: '1px 3px',
                                        borderRadius: '3px',
                                        background:
                                            cell.secondaryBadgeText === 'AQUI'
                                                ? 'rgba(139, 92, 246, 0.85)'
                                                : cell.secondaryBadgeText === '+DAS'
                                                    ? 'rgba(20, 184, 166, 0.88)'
                                                    : 'rgba(226, 232, 240, 0.92)',
                                        color:
                                            cell.secondaryBadgeText === 'AQUI' || cell.secondaryBadgeText === '+DAS'
                                                ? '#ffffff'
                                                : '#0f172a',
                                    }}
                                >
                                    {cell.secondaryBadgeText}
                                </span>
                            )}
                        </div>
                    );
                })}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px', marginTop: '6px', fontSize: '10px', color: mutedColor }}>
                <span>🟪 Aqui</span>
                <span>🟩 Livre</span>
                <span>🟥 +1 Outra</span>
                <span>🟨 Repetição</span>
                <span>🟦 Outra sem.</span>
                <span>⬜ Apoio (1–4)</span>
                <span>🔹 DAS (Sentinela)</span>
            </div>
        </div>
    );
};
