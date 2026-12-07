import React from 'react';
import type { WeekHorizonCell, WeekHorizonCellKind } from '../services/weekHorizonService';

interface WeekHorizonStripProps {
    cells: WeekHorizonCell[];
    tone?: 'dark' | 'light';
}

const CELL_STYLES: Record<'dark' | 'light', Record<WeekHorizonCellKind, { bg: string; border: string; text: string }>> = {
    dark: {
        free: { bg: 'rgba(16, 185, 129, 0.16)', border: 'rgba(52, 211, 153, 0.5)', text: '#6ee7b7' },
        mechanical: { bg: 'rgba(245, 158, 11, 0.24)', border: '#f59e0b', text: '#fde68a' },
        rvm_other: { bg: 'rgba(59, 130, 246, 0.30)', border: '#60a5fa', text: '#dbeafe' },
        same_part: { bg: 'rgba(239, 68, 68, 0.36)', border: '#f87171', text: '#fee2e2' },
    },
    light: {
        free: { bg: '#ecfdf5', border: '#6ee7b7', text: '#047857' },
        mechanical: { bg: '#fffbeb', border: '#f59e0b', text: '#b45309' },
        rvm_other: { bg: '#eff6ff', border: '#3b82f6', text: '#1d4ed8' },
        same_part: { bg: '#fef2f2', border: '#ef4444', text: '#b91c1c' },
    },
};

/**
 * Régua visual de ±3 semanas em blocos coloridos de alto contraste (mobile-friendly).
 * Substitui bolinhas pequenas por 7 pílulas/blocos com código de cor, data curta e destaque da semana-alvo.
 */
export const WeekHorizonStrip: React.FC<WeekHorizonStripProps> = ({ cells, tone = 'dark' }) => {
    if (!cells || cells.length === 0) return null;
    const palette = CELL_STYLES[tone];
    const mutedColor = tone === 'dark' ? '#9ca3af' : '#6b7280';
    const targetRing = tone === 'dark' ? '#ffffff' : '#111827';

    return (
        <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: tone === 'dark' ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e5e7eb' }}>
            <div style={{ fontSize: '0.8em', fontWeight: 700, color: tone === 'dark' ? '#e5e7eb' : '#1f2937', marginBottom: '6px' }}>
                📆 Horizonte ±3 semanas
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(36px, 1fr))', gap: '4px' }}>
                {cells.map(cell => {
                    const style = palette[cell.kind];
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
                                border: cell.isTargetWeek ? `2px solid ${targetRing}` : `1px solid ${style.border}`,
                                boxShadow: cell.isTargetWeek ? '0 0 0 1px rgba(255,255,255,0.25)' : undefined,
                                minHeight: '38px',
                                textAlign: 'center',
                            }}
                        >
                            <span style={{ fontSize: '9px', color: mutedColor, lineHeight: 1.1, fontWeight: cell.isTargetWeek ? 700 : 500 }}>
                                {cell.shortLabel}
                            </span>
                            <span style={{ fontSize: '10px', fontWeight: 800, color: style.text, lineHeight: 1.25, marginTop: '2px', letterSpacing: '0.2px' }}>
                                {cell.badgeText}
                            </span>
                        </div>
                    );
                })}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '6px', fontSize: '10px', color: mutedColor }}>
                <span>🟩 Livre</span>
                <span>🟦 Outra RVM</span>
                <span>🟥 Mesma parte</span>
                <span>🟨 Apoio (nível 1–4)</span>
            </div>
        </div>
    );
};
