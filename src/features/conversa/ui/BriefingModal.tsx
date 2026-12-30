import React, { useLayoutEffect, useRef, useState } from 'react';
import type { UserBriefingData } from '../ports/briefingPort';
import { formatDateBr } from '../core/dateFormat';

interface BriefingModalProps {
  briefing: UserBriefingData;
  onClose: () => void;
  onConfirmAssignment?: (partId: string) => void | Promise<void>;
  onRefuseAssignment?: (partId: string, reason: string) => void | Promise<void>;
  onRequestRoleInversion?: (partId: string, partnerName?: string) => void | Promise<void>;
  onRespondRoleInversion?: (
    requestId: string,
    decision: 'accept' | 'decline',
    requesterName?: string
  ) => void | Promise<void>;
}

export const BriefingModal: React.FC<BriefingModalProps> = ({
  briefing,
  onClose,
  onConfirmAssignment,
  onRefuseAssignment,
  onRequestRoleInversion,
  onRespondRoleInversion,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    closeRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  const trapTab = (event: React.KeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== 'Tab') return;
    const nodes = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]'
    )).filter(node => node.tabIndex >= 0 && node.getClientRects().length > 0);
    if (!nodes.length) { event.preventDefault(); return; }
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if ((event.shiftKey && document.activeElement === first) ||
        (!event.shiftKey && document.activeElement === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  };

  const [busyPartId, setBusyPartId] = useState<string | null>(null);
  const [refusingPartId, setRefusingPartId] = useState<string | null>(null);
  const [invertingPartId, setInvertingPartId] = useState<string | null>(null);
  const [refusalReason, setRefusalReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const pendingRequestedIds = new Set(
    (briefing.pendingInversionsRequested || []).map((inv) => inv.titularPartId)
  );
  const pendingToRespond = briefing.pendingInversionsToRespond || [];

  const handleConfirm = async (partId: string) => {
    if (!onConfirmAssignment) return;
    setBusyPartId(partId);
    setActionError(null);
    try {
      await onConfirmAssignment(partId);
    } catch (e: unknown) {
      setActionError(e instanceof Error ? e.message : 'Não foi possível confirmar a designação.');
    } finally {
      setBusyPartId(null);
    }
  };

  const handleConfirmRefusal = async (partId: string) => {
    if (!onRefuseAssignment) return;
    const cleanReason = refusalReason.trim() || 'Indisponibilidade informada pelo publicador';
    setBusyPartId(partId);
    setActionError(null);
    try {
      await onRefuseAssignment(partId, cleanReason);
      setRefusingPartId(null);
      setRefusalReason('');
    } catch (e: unknown) {
      setActionError(e instanceof Error ? e.message : 'Não foi possível registrar a recusa.');
    } finally {
      setBusyPartId(null);
    }
  };

  const handleRequestInversion = async (partId: string, partnerName?: string) => {
    if (!onRequestRoleInversion) return;
    setBusyPartId(partId);
    setActionError(null);
    try {
      await onRequestRoleInversion(partId, partnerName);
      setInvertingPartId(null);
    } catch (e: unknown) {
      setActionError(e instanceof Error ? e.message : 'Não foi possível solicitar a inversão.');
    } finally {
      setBusyPartId(null);
    }
  };

  const handleRespondInversion = async (
    requestId: string,
    decision: 'accept' | 'decline',
    requesterName?: string
  ) => {
    if (!onRespondRoleInversion) return;
    setBusyPartId(requestId);
    setActionError(null);
    try {
      await onRespondRoleInversion(requestId, decision, requesterName);
    } catch (e: unknown) {
      setActionError(e instanceof Error ? e.message : 'Não foi possível responder ao pedido de inversão.');
    } finally {
      setBusyPartId(null);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="cv-modal-backdrop cv-briefing-dialog"
      aria-labelledby="cv-briefing-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onKeyDown={trapTab}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="cv-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="cv-modal-header">
          <h3 id="cv-briefing-title">🔔 Suas Pendências & Próximos Eventos</h3>
          <button
            type="button"
            className="cv-icon-btn"
            ref={closeRef}
            onClick={onClose}
            aria-label="Fechar"
            style={{ fontSize: '20px' }}
          >
            ×
          </button>
        </div>

        <p style={{ margin: '0 0 16px 0', fontSize: '16px', color: 'var(--cv-text-muted)' }}>
          {briefing.writtenGreeting}
        </p>

        {actionError && <div className="cv-inline-error">{actionError}</div>}

        {/* 0. Pedidos de Inversão FSM aguardando resposta do Parceiro Afetado */}
        {pendingToRespond.length > 0 && (
          <div style={{ marginBottom: '18px' }} data-testid="briefing-partner-inversions">
            <div style={{ fontWeight: 600, fontSize: '15px', color: '#1d4ed8', marginBottom: '8px' }}>
              🔄 PEDIDOS DE INVERSÃO AGUARDANDO SUA RESPOSTA:
            </div>
            <div className="cv-list">
              {pendingToRespond.map((inv) => {
                const isBusy = busyPartId === inv.id;
                return (
                  <div
                    key={inv.id}
                    className="cv-list-item"
                    style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '8px' }}
                  >
                    <div style={{ fontSize: '14px', lineHeight: 1.4 }}>
                      <strong>{inv.requesterPublisherName}</strong> pediu para inverter os papéis em{' '}
                      <strong>{inv.partTitle || 'Demonstração'}</strong> ({formatDateBr(inv.weekId)}): você passaria a{' '}
                      <strong>Titular</strong> e ele(a) a <strong>Ajudante</strong>.
                    </div>
                    {onRespondRoleInversion && (
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', width: '100%' }}>
                        <button
                          type="button"
                          className="cv-send-btn"
                          disabled={isBusy}
                          style={{
                            fontSize: '14px',
                            height: '36px',
                            borderRadius: '6px',
                            padding: '0 14px',
                            width: 'auto',
                            backgroundColor: 'var(--cv-success)',
                          }}
                          onClick={() => void handleRespondInversion(inv.id, 'accept', inv.requesterPublisherName)}
                        >
                          {isBusy ? 'Confirmando...' : '✅ Aceitar inversão'}
                        </button>
                        <button
                          type="button"
                          className="cv-choice-btn"
                          disabled={isBusy}
                          style={{ fontSize: '14px', padding: '6px 12px', borderRadius: '6px' }}
                          onClick={() => void handleRespondInversion(inv.id, 'decline', inv.requesterPublisherName)}
                        >
                          ❌ Manter como está
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 1. Designações a Confirmar */}
        {briefing.assignmentsToConfirm.length > 0 && (
          <div style={{ marginBottom: '18px' }}>
            <div style={{ fontWeight: 600, fontSize: '15px', color: 'var(--cv-warning)', marginBottom: '8px' }}>
              ⏳ AGUARDANDO SUA CONFIRMAÇÃO:
            </div>
            <div className="cv-list">
              {briefing.assignmentsToConfirm.map((item) => {
                const isBusy = busyPartId === item.partId;
                const isRefusingThis = refusingPartId === item.partId;
                const isInvertingThis = invertingPartId === item.partId;
                const hasPendingInv = pendingRequestedIds.has(item.partId);
                const canInvert = Boolean(item.canRequestRoleInversion && !hasPendingInv && onRequestRoleInversion);

                return (
                  <div
                    key={item.partId}
                    className="cv-list-item"
                    style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '8px' }}
                  >
                    <div>
                      <strong>{formatDateBr(item.dateStr)}</strong> — {item.tipoParte}
                      {item.partnerName && (
                        <span style={{ fontSize: '13px', opacity: 0.75 }}> (com {item.partnerName})</span>
                      )}
                    </div>

                    {hasPendingInv && (
                      <div style={{ fontSize: '12.5px', color: '#1d4ed8', fontWeight: 600 }}>
                        🔄 Inversão solicitada — aguardando confirmação de {item.partnerName || 'seu parceiro'}
                      </div>
                    )}

                    {isRefusingThis ? (
                      <div className="cv-refuse-box">
                        <input
                          type="text"
                          className="cv-refuse-input"
                          placeholder="Motivo da recusa (ex: viagem, compromisso)"
                          value={refusalReason}
                          onChange={(e) => setRefusalReason(e.target.value)}
                          disabled={isBusy}
                          autoFocus
                        />
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            type="button"
                            className="cv-send-btn"
                            disabled={isBusy}
                            style={{
                              fontSize: '14px',
                              height: '36px',
                              borderRadius: '6px',
                              padding: '0 14px',
                              width: 'auto',
                              backgroundColor: 'var(--cv-danger)',
                            }}
                            onClick={() => void handleConfirmRefusal(item.partId)}
                          >
                            {isBusy ? 'Enviando...' : 'Enviar recusa'}
                          </button>
                          <button
                            type="button"
                            className="cv-choice-btn"
                            disabled={isBusy}
                            style={{ fontSize: '14px', padding: '6px 12px', borderRadius: '6px' }}
                            onClick={() => {
                              setRefusingPartId(null);
                              setRefusalReason('');
                            }}
                          >
                            Voltar
                          </button>
                        </div>
                      </div>
                    ) : isInvertingThis ? (
                      <div className="cv-carousel-s89-inversion-box" style={{ width: '100%', boxSizing: 'border-box' }}>
                        <div className="cv-carousel-s89-inversion-text">
                          🔄 Pedir a <strong>{item.partnerName || 'seu parceiro'}</strong> para inverterem (você passa a{' '}
                          <strong>Ajudante</strong>)? A troca depende da aceitação dele(a) — caso não aceite, nada muda.
                        </div>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="cv-send-btn"
                            disabled={isBusy}
                            style={{
                              fontSize: '13.5px',
                              height: '34px',
                              borderRadius: '6px',
                              padding: '0 12px',
                              width: 'auto',
                            }}
                            onClick={() => void handleRequestInversion(item.partId, item.partnerName)}
                          >
                            {isBusy ? 'Enviando...' : '🔄 Enviar pedido'}
                          </button>
                          <button
                            type="button"
                            className="cv-choice-btn"
                            disabled={isBusy}
                            style={{ fontSize: '13.5px', padding: '6px 12px', borderRadius: '6px' }}
                            onClick={() => setInvertingPartId(null)}
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', gap: '8px', width: '100%', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="cv-send-btn"
                          disabled={isBusy}
                          style={{
                            fontSize: '14px',
                            height: '36px',
                            borderRadius: '6px',
                            padding: '0 14px',
                            width: 'auto',
                          }}
                          onClick={() => void handleConfirm(item.partId)}
                        >
                          {isBusy ? 'Confirmando...' : 'Confirmar'}
                        </button>
                        <button
                          type="button"
                          className="cv-choice-btn"
                          disabled={isBusy}
                          style={{ fontSize: '14px', padding: '6px 12px', borderRadius: '6px' }}
                          onClick={() => {
                            setRefusingPartId(item.partId);
                            setInvertingPartId(null);
                            setRefusalReason('');
                            setActionError(null);
                          }}
                        >
                          Não poderei
                        </button>
                        {canInvert && (
                          <button
                            type="button"
                            className="cv-choice-btn"
                            disabled={isBusy}
                            style={{
                              fontSize: '14px',
                              padding: '6px 12px',
                              borderRadius: '6px',
                              borderColor: '#2563eb',
                              color: '#1d4ed8',
                            }}
                            onClick={() => {
                              setInvertingPartId(item.partId);
                              setRefusingPartId(null);
                              setActionError(null);
                            }}
                          >
                            🔄 Trocar p/ Ajudante
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 1B. Partes em Proposta (semana ainda não publicada — somente informativo, sem botões Confirmar/Recusar) */}
        {briefing.proposalAssignments && briefing.proposalAssignments.length > 0 && (
          <div style={{ marginBottom: '18px' }} data-testid="briefing-proposals-section">
            <div style={{ fontWeight: 600, fontSize: '15px', color: 'var(--cv-text-muted)', marginBottom: '8px' }}>
              📝 PROPOSTAS (AGUARDANDO PUBLICAÇÃO DA SEMANA):
            </div>
            <div className="cv-list">
              {briefing.proposalAssignments.map((item) => (
                <div
                  key={item.partId}
                  className="cv-list-item"
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}
                >
                  <div>
                    <strong>{formatDateBr(item.dateStr)}</strong> — {item.tipoParte}
                    {item.partnerName && (
                      <span style={{ fontSize: '13px', opacity: 0.75 }}> (com {item.partnerName})</span>
                    )}
                  </div>
                  <span className="cv-badge" style={{ background: 'rgba(245, 158, 11, 0.16)', color: '#b45309' }}>
                    Proposta
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 2. Próximas Designações a Cumprir */}
        {briefing.assignmentsToFulfill.length > 0 && (
          <div style={{ marginBottom: '18px' }}>
            <div style={{ fontWeight: 600, fontSize: '15px', color: 'var(--cv-success)', marginBottom: '8px' }}>
              ✅ PRÓXIMAS DESIGNAÇÕES A CUMPRIR:
            </div>
            <div className="cv-list">
              {briefing.assignmentsToFulfill.map((item) => {
                const isBusy = busyPartId === item.partId;
                const isInvertingThis = invertingPartId === item.partId;
                const hasPendingInv = pendingRequestedIds.has(item.partId);
                const canInvert = Boolean(item.canRequestRoleInversion && !hasPendingInv && onRequestRoleInversion);
                return (
                  <div
                    key={item.partId}
                    className="cv-list-item"
                    style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '8px' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: '8px' }}>
                      <div>
                        <strong>{formatDateBr(item.dateStr)}</strong> — {item.tipoParte}
                        {item.partnerName && (
                          <span style={{ fontSize: '13px', opacity: 0.75 }}> (com {item.partnerName})</span>
                        )}
                      </div>
                      <span className="cv-badge cv-badge-success">Confirmada</span>
                    </div>
                    {hasPendingInv && (
                      <div style={{ fontSize: '12.5px', color: '#1d4ed8', fontWeight: 600 }}>
                        🔄 Inversão solicitada — aguardando confirmação de {item.partnerName || 'seu parceiro'}
                      </div>
                    )}
                    {isInvertingThis ? (
                      <div className="cv-carousel-s89-inversion-box" style={{ width: '100%', boxSizing: 'border-box' }}>
                        <div className="cv-carousel-s89-inversion-text">
                          🔄 Pedir a <strong>{item.partnerName || 'seu parceiro'}</strong> para inverterem (você passa a{' '}
                          <strong>Ajudante</strong>)? A troca depende da aceitação dele(a) — caso não aceite, nada muda.
                        </div>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="cv-send-btn"
                            disabled={isBusy}
                            style={{ fontSize: '13.5px', height: '34px', borderRadius: '6px', padding: '0 12px', width: 'auto' }}
                            onClick={() => void handleRequestInversion(item.partId, item.partnerName)}
                          >
                            {isBusy ? 'Enviando...' : '🔄 Enviar pedido'}
                          </button>
                          <button
                            type="button"
                            className="cv-choice-btn"
                            disabled={isBusy}
                            style={{ fontSize: '13.5px', padding: '6px 12px', borderRadius: '6px' }}
                            onClick={() => setInvertingPartId(null)}
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    ) : canInvert ? (
                      <button
                        type="button"
                        className="cv-choice-btn"
                        disabled={isBusy}
                        style={{
                          fontSize: '13.5px',
                          padding: '5px 11px',
                          borderRadius: '6px',
                          borderColor: '#2563eb',
                          color: '#1d4ed8',
                        }}
                        onClick={() => {
                          setInvertingPartId(item.partId);
                          setRefusingPartId(null);
                          setActionError(null);
                        }}
                      >
                        🔄 Trocar p/ Ajudante
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 3. Eventos Futuros */}
        {briefing.upcomingEvents.length > 0 && (
          <div style={{ marginBottom: '20px' }}>
            <div style={{ fontWeight: 600, fontSize: '15px', color: 'var(--cv-primary)', marginBottom: '8px' }}>
              📅 PRÓXIMOS EVENTOS:
            </div>
            <div className="cv-list">
              {briefing.upcomingEvents.map((ev) => (
                <div key={ev.id} className="cv-list-item">
                  <div>
                    <strong>{ev.name}</strong>
                  </div>
                  <span style={{ fontSize: '13px', opacity: 0.8 }}>
                    {formatDateBr(ev.startDate)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <button
          type="button"
          className="cv-send-btn"
          style={{ width: '100%', borderRadius: '10px', height: '44px', fontSize: '16px' }}
          onClick={onClose}
        >
          Entendido
        </button>
      </div>
    </dialog>
  );
};

