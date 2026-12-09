import React, { useMemo, useState } from 'react';
import type { WorkbookPart } from '../../types';
import { formatWeekFromDate } from '../../utils/dateUtils';
import { formatRefusalTimestampPtBr } from '../../services/refusalMemoryService';
import { Tooltip } from '../Tooltip';

export interface ManualReplacementConfirmOptions {
    notifyOld: boolean;
    notifyNew: boolean;
    notifyPartner: boolean;
    pauseOldPublisher: boolean;
    pauseReason: string;
    /** Regra M-12: se true, bloqueia o publicador retirado para outras partes nesta semana; se false (padrão), troca administrativa sem bloqueio. */
    blockOldPublisherInWeek: boolean;
    /** Motivo humano registrado para a troca (alimenta os 5 W's). */
    replacementReason: string;
}

interface ManualReplacementModalProps {
    isOpen: boolean;
    part: WorkbookPart | null;
    oldPublisherName: string;
    newPublisherName: string;
    actorName?: string;
    onConfirm: (options: ManualReplacementConfirmOptions) => void;
    onCancel: () => void;
}

export function ManualReplacementModal({
    isOpen,
    part,
    oldPublisherName,
    newPublisherName,
    actorName,
    onConfirm,
    onCancel
}: ManualReplacementModalProps) {
    const [notifyOld, setNotifyOld] = useState(true);
    const [notifyNew, setNotifyNew] = useState(true);
    const [notifyPartner, setNotifyPartner] = useState(true);
    const [blockOldPublisherInWeek, setBlockOldPublisherInWeek] = useState(false);
    const [replacementReason, setReplacementReason] = useState('');
    const [pauseOldPublisher, setPauseOldPublisher] = useState(false);
    const [pauseReason, setPauseReason] = useState('');

    const nowLabel = useMemo(() => formatRefusalTimestampPtBr(new Date().toISOString()), [isOpen, part?.id]);

    if (!isOpen || !part) return null;

    const partLabel = part.tituloParte || part.tipoParte || 'Designação';
    const weekLabel = part.weekDisplay || (part.weekId ? formatWeekFromDate(part.weekId) : part.date || '');
    const effectiveWhy = (replacementReason.trim() || pauseReason.trim() || (
        blockOldPublisherInWeek
            ? 'Indisponibilidade informada na troca (com bloqueio na semana)'
            : 'Troca administrativa na escala (sem bloqueio na semana)'
    ));
    const effectiveWho = `${oldPublisherName} → ${newPublisherName}${actorName ? ` (operador: ${actorName})` : ''}`;
    const whereHow = blockOldPublisherInWeek || pauseOldPublisher
        ? 'Troca manual no Painel (com bloqueio M-12 na semana)'
        : 'Troca manual no Painel (ajuste administrativo)';

    const tooltip5W = [
        '🔄 Detalhes da Substituição Manual (5 W\'s)',
        `• O quê: ${partLabel} (${part.funcao || 'Titular'}) — semana ${weekLabel}`,
        `• Quem: ${effectiveWho}`,
        `• Quando: ${nowLabel}`,
        `• Por quê: ${effectiveWhy}`,
        `• Onde/Como: ${whereHow}`,
    ].join('\n');

    return (
        <div style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 99999
        }}>
            <div style={{
                background: '#1E293B',
                width: '92%', maxWidth: '500px',
                maxHeight: '92vh',
                overflowY: 'auto',
                borderRadius: '16px',
                boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
                border: '1px solid #334155',
                animation: 'modalSlideUp 0.3s ease-out'
            }}>
                <div style={{ padding: '20px 24px', borderBottom: '1px solid #334155' }}>
                    <h2
                        title={tooltip5W}
                        style={{ margin: 0, color: '#F8FAFC', fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: '8px', cursor: 'help' }}
                    >
                        <span>🔄</span> Confirmação de Substituição
                    </h2>
                </div>

                <div style={{ padding: '20px 24px', color: '#CBD5E1', fontSize: '0.92rem' }}>
                    <Tooltip content={tooltip5W} openOnHover triggerStyle={{ display: 'block', marginBottom: '14px' }}>
                        <p
                            title={tooltip5W}
                            style={{ margin: 0, lineHeight: 1.5, cursor: 'help', borderBottom: '1px dotted rgba(148,163,184,0.45)', display: 'inline' }}
                        >
                            Você está substituindo manualmente o publicador de uma parte já preenchida.
                        </p>
                    </Tooltip>

                    <div
                        title={tooltip5W}
                        style={{
                            background: '#0F172A',
                            padding: '14px 16px',
                            borderRadius: '8px',
                            marginBottom: '18px',
                            border: '1px solid #334155',
                            fontSize: '0.88rem',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '6px',
                        }}
                    >
                        <div>
                            <strong style={{ color: '#94A3B8' }}>O quê:</strong>{' '}
                            <span style={{ color: '#E2E8F0' }}>{partLabel}</span>
                            {weekLabel && <span style={{ color: '#94A3B8' }}> · {weekLabel}</span>}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <strong style={{ color: '#94A3B8' }}>Quem:</strong>
                            <span style={{ color: '#EF4444', textDecoration: 'line-through' }}>{oldPublisherName}</span>
                            <span style={{ color: '#64748B' }}>→</span>
                            <span style={{ color: '#10B981', fontWeight: 'bold' }}>{newPublisherName}</span>
                            {actorName && <span style={{ color: '#94A3B8', fontSize: '0.82rem' }}>(por {actorName})</span>}
                        </div>
                        <div>
                            <strong style={{ color: '#94A3B8' }}>Quando:</strong>{' '}
                            <span style={{ color: '#CBD5E1' }}>{nowLabel}</span>
                        </div>
                        <div>
                            <strong style={{ color: '#94A3B8' }}>Onde/Como:</strong>{' '}
                            <span style={{ color: '#CBD5E1' }}>{whereHow}</span>
                        </div>
                    </div>

                    <div style={{ marginBottom: '16px' }}>
                        <label style={{ display: 'block', marginBottom: '6px', fontSize: '0.85rem', fontWeight: 600, color: '#E2E8F0' }}>
                            Por quê (motivo da troca — opcional):
                        </label>
                        <input
                            type="text"
                            placeholder="Ex.: Ajuste de escala, viagem, imprevisto informado..."
                            value={replacementReason}
                            onChange={e => setReplacementReason(e.target.value)}
                            style={{
                                width: '100%',
                                padding: '8px 12px',
                                background: '#0F172A',
                                border: '1px solid #475569',
                                borderRadius: '6px',
                                color: '#F8FAFC',
                                fontSize: '0.88rem',
                                boxSizing: 'border-box',
                            }}
                        />
                    </div>

                    <div style={{
                        padding: '12px',
                        borderRadius: '8px',
                        background: blockOldPublisherInWeek ? 'rgba(245, 158, 11, 0.12)' : 'rgba(15, 23, 42, 0.6)',
                        border: blockOldPublisherInWeek ? '1px solid rgba(245, 158, 11, 0.45)' : '1px solid #334155',
                        marginBottom: '16px',
                    }}>
                        <label
                            title="Regra M-12: por padrão, trocas administrativas não bloqueiam o irmão retirado para outras partes nesta semana. Marque esta opção apenas se ele realmente não puder participar nesta semana."
                            style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', cursor: 'pointer' }}
                        >
                            <input
                                type="checkbox"
                                checked={blockOldPublisherInWeek}
                                onChange={e => setBlockOldPublisherInWeek(e.target.checked)}
                                style={{ marginTop: '3px', width: '16px', height: '16px', accentColor: '#F59E0B' }}
                            />
                            <div>
                                <div style={{ color: '#F8FAFC', fontWeight: 600, fontSize: '0.88rem' }}>
                                    Bloquear {oldPublisherName} nesta semana (Memória de Recusa)?
                                </div>
                                <div style={{ fontSize: '0.78rem', color: '#94A3B8', marginTop: '2px' }}>
                                    Desmarcado = troca administrativa (continua elegível para outras partes da semana). Marque se o irmão não puder participar nesta semana.
                                </div>
                            </div>
                        </label>
                    </div>

                    <p style={{ margin: '0 0 10px 0', fontWeight: '600', color: '#F8FAFC', fontSize: '0.9rem' }}>Opções de Notificação (Z-API):</p>

                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', marginBottom: '10px', cursor: 'pointer' }}>
                        <input
                            type="checkbox"
                            checked={notifyOld}
                            onChange={e => setNotifyOld(e.target.checked)}
                            style={{ marginTop: '3px', width: '16px', height: '16px', accentColor: '#3B82F6' }}
                        />
                        <div>
                            <div style={{ color: '#F8FAFC', fontWeight: '500' }}>Avisar Irmão Substituído</div>
                            <div style={{ fontSize: '0.78rem', color: '#94A3B8' }}>Envia mensagem avisando que a parte foi repassada.</div>
                        </div>
                    </label>

                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', marginBottom: '10px', cursor: 'pointer' }}>
                        <input
                            type="checkbox"
                            checked={notifyNew}
                            onChange={e => setNotifyNew(e.target.checked)}
                            style={{ marginTop: '3px', width: '16px', height: '16px', accentColor: '#3B82F6' }}
                        />
                        <div>
                            <div style={{ color: '#F8FAFC', fontWeight: '500' }}>Enviar S-89 (Substituto)</div>
                            <div style={{ fontSize: '0.78rem', color: '#94A3B8' }}>Envia a papeleta S-89 para o novo irmão com aviso de substituição.</div>
                        </div>
                    </label>

                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', cursor: 'pointer', marginBottom: pauseOldPublisher ? '10px' : '0' }}>
                        <input
                            type="checkbox"
                            checked={pauseOldPublisher}
                            onChange={e => {
                                const checked = e.target.checked;
                                setPauseOldPublisher(checked);
                                if (checked) setBlockOldPublisherInWeek(true);
                            }}
                            style={{ marginTop: '3px', width: '16px', height: '16px', accentColor: '#EF4444' }}
                        />
                        <div>
                            <div style={{ color: '#F8FAFC', fontWeight: '500' }}>Pausar publicador retirado (tempo indeterminado)?</div>
                            <div style={{ fontSize: '0.78rem', color: '#94A3B8' }}>Atualiza o cadastro definindo como Indisponível/Ausente (e bloqueia nesta semana).</div>
                        </div>
                    </label>

                    {pauseOldPublisher && (
                        <div style={{ marginLeft: '28px', marginBottom: '8px' }}>
                            <input
                                type="text"
                                placeholder="Motivo da pausa (ex.: Viagem prolongada, Doença...)"
                                value={pauseReason}
                                onChange={e => setPauseReason(e.target.value)}
                                style={{
                                    width: '100%',
                                    padding: '8px 12px',
                                    background: '#0F172A',
                                    border: '1px solid #475569',
                                    borderRadius: '6px',
                                    color: '#F8FAFC',
                                    fontSize: '0.88rem',
                                    boxSizing: 'border-box',
                                }}
                            />
                        </div>
                    )}
                </div>

                <div style={{ padding: '16px 24px', background: '#0F172A', display: 'flex', justifyContent: 'flex-end', gap: '12px', borderTop: '1px solid #334155' }}>
                    <button
                        onClick={onCancel}
                        style={{
                            padding: '10px 16px',
                            background: 'transparent',
                            color: '#94A3B8',
                            border: '1px solid #475569',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            fontWeight: '600'
                        }}
                    >
                        Cancelar
                    </button>
                    <button
                        onClick={() => onConfirm({
                            notifyOld,
                            notifyNew,
                            notifyPartner,
                            pauseOldPublisher,
                            pauseReason,
                            blockOldPublisherInWeek,
                            replacementReason: replacementReason.trim() || pauseReason.trim(),
                        })}
                        style={{
                            padding: '10px 16px',
                            background: '#3B82F6',
                            color: '#FFFFFF',
                            border: 'none',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            fontWeight: '600',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px'
                        }}
                    >
                        ✓ Confirmar Troca
                    </button>
                </div>
            </div>
            <style>{`
                @keyframes modalSlideUp {
                    from { opacity: 0; transform: translateY(20px) scale(0.95); }
                    to { opacity: 1; transform: translateY(0) scale(1); }
                }
            `}</style>
        </div>
    );
}
