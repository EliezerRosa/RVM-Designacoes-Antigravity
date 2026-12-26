import React, { useRef, useEffect, useState, useCallback } from 'react';
import type { ChatMessageItem } from '../core/conversationState';
import type { UserBriefingData } from '../ports/briefingPort';
import type { DisambiguationCandidate } from '../core/entityResolver';
import {
  QUICK_SUGGESTIONS_IDLE_MS,
  formatAssistantTechMetaLabel,
  type QuickSuggestionChip,
} from '../core/quickSuggestions';
import { Composer } from './Composer';
import { MicroPanel } from './MicroPanel';
import { CalendarSubscriptionPanel } from '../../../components/CalendarSubscriptionPanel';
import type { ActionActorContext } from '../../../core/actions';
import { ClarifyCard } from './ClarifyCard';
import { ExplainAnswer } from './ExplainAnswer';
import { DocumentCarousel } from './DocumentCarousel';
import { BriefingModal } from './BriefingModal';

interface ConversaShellProps {
  messages: ChatMessageItem[];
  isProcessing: boolean;
  briefingData: UserBriefingData | null;
  isBriefingOpen: boolean;
  voiceActive?: boolean;
  userLabel?: string;
  selfPublisherId?: string | null;
  calendarActor?: ActionActorContext;
  calendarDelegators?: ReadonlyArray<{id:string;name:string}>;
  delegatedConfirmPublisherIds?: ReadonlySet<string>;
  isAdmin?: boolean;
  quickSuggestions?: readonly QuickSuggestionChip[];
  idleSuggestionsMs?: number;
  uiSwitcherNode?: React.ReactNode;
  onCloseBriefing: () => void;
  onOpenBriefing: () => void;
  onSendMessage: (text: string) => void;
  onPreferTextMode?: () => void;
  onVoiceModeChange?: (voiceEnabled: boolean) => void;
  onSelectCandidate: (candidate: DisambiguationCandidate, index: number) => void;
  onActionConfirm?: () => void;
  onActionCancel?: () => void;
  onConfirmAssignment?: (partId: string, targetPublisherId?: string) => void | Promise<void>;
  onRefuseAssignment?: (partId: string, reason: string, targetPublisherId?: string) => void | Promise<void>;
  onRequestRoleInversion?: (partId: string, partnerName?: string) => void | Promise<void>;
  onRespondRoleInversion?: (
    requestId: string,
    decision: 'accept' | 'decline',
    requesterName?: string
  ) => void | Promise<void>;
  onClearHistory?: () => void;
  onSignOut?: () => void;
}

export const ConversaShell: React.FC<ConversaShellProps> = ({
  messages,
  isProcessing,
  briefingData,
  isBriefingOpen,
  voiceActive = true,
  userLabel,
  selfPublisherId,
  calendarActor,
  calendarDelegators=[],
  delegatedConfirmPublisherIds,
  isAdmin = false,
  quickSuggestions = [],
  idleSuggestionsMs = QUICK_SUGGESTIONS_IDLE_MS,
  uiSwitcherNode,
  onCloseBriefing,
  onOpenBriefing,
  onSendMessage,
  onPreferTextMode,
  onVoiceModeChange,
  onSelectCandidate,
  onActionConfirm,
  onActionCancel,
  onConfirmAssignment,
  onRefuseAssignment,
  onRequestRoleInversion,
  onRespondRoleInversion,
  onClearHistory,
  onSignOut,
}) => {
  const [calendarTarget,setCalendarTarget]=useState<string|null>(null);
  useEffect(()=>setCalendarTarget(null),[selfPublisherId]);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showTechMeta, setShowTechMeta] = useState(false);
  const [isComposerListening, setIsComposerListening] = useState(false);
  const [isIdleSuggestionsVisible, setIsIdleSuggestionsVisible] = useState(true);

  const hasUserMessages = messages.some((m) => m.sender === 'user');

  const clearIdleTimer = useCallback(() => {
    if (idleTimerRef.current !== null) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  }, []);

  const scheduleIdleSuggestions = useCallback(() => {
    clearIdleTimer();
    idleTimerRef.current = setTimeout(() => {
      setIsIdleSuggestionsVisible(true);
      idleTimerRef.current = null;
    }, Math.max(0, idleSuggestionsMs));
  }, [clearIdleTimer, idleSuggestionsMs]);

  useEffect(() => {
    if (isProcessing || isComposerListening) {
      clearIdleTimer();
      setIsIdleSuggestionsVisible(false);
      return;
    }
    if (!hasUserMessages) {
      clearIdleTimer();
      setIsIdleSuggestionsVisible(true);
      return;
    }
    scheduleIdleSuggestions();
    return clearIdleTimer;
  }, [isProcessing, isComposerListening, hasUserMessages, messages.length, clearIdleTimer, scheduleIdleSuggestions]);

  useEffect(() => clearIdleTimer, [clearIdleTimer]);

  const handleComposerTypingActivity = useCallback(() => {
    setIsIdleSuggestionsVisible(false);
    if (!isProcessing && !isComposerListening) {
      scheduleIdleSuggestions();
    }
  }, [isProcessing, isComposerListening, scheduleIdleSuggestions]);

  const handleComposerListeningChange = useCallback(
    (listening: boolean) => {
      setIsComposerListening(listening);
      if (listening) {
        clearIdleTimer();
        setIsIdleSuggestionsVisible(false);
      } else if (!isProcessing) {
        scheduleIdleSuggestions();
      }
    },
    [clearIdleTimer, isProcessing, scheduleIdleSuggestions]
  );

  const handleQuickChipClick = useCallback(
    (prompt: string) => {
      clearIdleTimer();
      setIsIdleSuggestionsVisible(false);
      onSendMessage(prompt);
    },
    [clearIdleTimer, onSendMessage]
  );

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [messages.length, isProcessing]);

  return (
    <div className="cv-container">
      {/* Cabeçalho */}
      <header className="cv-header">
        <div className="cv-brand">
          <span>RVM · Conversa</span>
          <span className="cv-brand-badge">IA</span>
        </div>
        <div className="cv-header-actions">
          {uiSwitcherNode}
          {userLabel && (
            <span className="cv-user-chip" title={userLabel}>
              {userLabel}
            </span>
          )}
          {briefingData && (
            <button
              type="button"
              className="cv-icon-btn"
              onClick={onOpenBriefing}
              title="Ver Pendências e Eventos (Briefing)"
            >
              🔔
              {briefingData.hasPendingItems && (
                <span
                  style={{
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    background: 'var(--cv-warning)',
                    marginLeft: '-4px',
                    marginTop: '-8px',
                  }}
                />
              )}
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              className={`cv-tech-toggle-btn${showTechMeta ? ' is-active' : ''}`}
              aria-pressed={showTechMeta}
              onClick={() => setShowTechMeta((prev) => !prev)}
              title="Exibir ou ocultar metadados técnicos (exclusivo Admin Técnico)"
            >
              ⚙️ Técnico
            </button>
          )}
          {onClearHistory && messages.length > 0 && (
            <button
              type="button"
              className="cv-icon-btn"
              onClick={onClearHistory}
              title="Limpar conversa"
            >
              🗑️
            </button>
          )}
          {onSignOut && (
            <button
              type="button"
              className="cv-logout-btn"
              onClick={onSignOut}
              title="Sair da conta"
            >
              Sair
            </button>
          )}
        </div>
      </header>

      {/* Timeline de Mensagens */}
      <div className="cv-timeline">
        {messages.length === 0 ? (
          <div className="cv-empty-greeting">
            <h2>Olá! Em que posso ajudar?</h2>
            <p>
              Você pode perguntar sobre suas próximas designações, pedir para ver o S-140
              da semana, o cartão S-89 ou tirar dúvidas sobre o rodízio teocrático.
            </p>
            {quickSuggestions.length > 0 && isIdleSuggestionsVisible && !isProcessing && !isComposerListening && (
              <div className="cv-quick-chips" role="group" aria-label="Atalhos rápidos" data-testid="quick-suggestions-empty">
                {quickSuggestions.slice(0, 4).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    className="cv-quick-chip"
                    disabled={isProcessing}
                    onClick={() => handleQuickChipClick(chip.prompt)}
                  >
                    <span className="cv-quick-chip-icon" aria-hidden="true">
                      {chip.icon}
                    </span>
                    <span>{chip.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          messages.map((msg, msgIdx) => {
            const isLastMessage = msgIdx === messages.length - 1;
            const hideDuplicateBubble =
              msg.sender === 'assistant' &&
              ((msg.cardType === 'micro-panel' &&
                (msg.cardData?.status === 'success' ||
                  msg.cardData?.status === 'error' ||
                  msg.cardData?.type === 'info-list') &&
                msg.cardData?.description === msg.text) ||
                (msg.cardType === 'explain' && (msg.cardData?.summary || msg.text) === msg.text));

            return (
              <div
                key={msg.id}
                className={`cv-msg ${msg.sender === 'user' ? 'cv-msg-user' : 'cv-msg-assistant'}`}
              >
                {!hideDuplicateBubble && <div className="cv-bubble">{msg.text}</div>}

                {/* Renderização de Cards Especializados */}
                {msg.cardType === 'clarify' && msg.cardData?.candidates && (
                  <ClarifyCard
                    title={msg.cardData.title || 'Escolha uma opção'}
                    candidates={msg.cardData.candidates}
                    onSelectCandidate={onSelectCandidate}
                    onCancel={onActionCancel}
                  />
                )}

                {msg.cardType === 'explain' && msg.cardData && (
                  <ExplainAnswer
                    data={{
                      found: Boolean(msg.cardData.found),
                      title: msg.cardData.title || 'Explicação',
                      summary: msg.cardData.summary || msg.text,
                      details: msg.cardData.details || [],
                      officialSource: msg.cardData.officialSource,
                    }}
                  />
                )}

                {msg.cardType === 'document-carousel' && msg.cardData?.items && (
                  <DocumentCarousel
                    items={msg.cardData.items as import('../ports/documentPort').DocumentCarouselItem[]}
                    initialFocusId={msg.cardData.initialFocusId}
                    selfPublisherId={selfPublisherId}
                    selfPublisherName={userLabel}
                    delegatedConfirmPublisherIds={delegatedConfirmPublisherIds}
                    onConfirmAssignment={onConfirmAssignment}
                    onRefuseAssignment={onRefuseAssignment}
                    onRequestRoleInversion={onRequestRoleInversion}
                    onRespondRoleInversion={onRespondRoleInversion}
                  />
                )}

                {(msg.cardType === 'micro-panel' || msg.cardType === 'action-preview') && (
                  <MicroPanel
                    cardData={msg.cardData}
                    isActionResolved={Boolean(msg.cardData?.requiresConfirmation && !isLastMessage)}
                    onActionConfirm={isLastMessage ? onActionConfirm : undefined}
                    onActionCancel={isLastMessage ? onActionCancel : undefined}
                  />
                )}

                {isLastMessage && msg.intentId === 'calendar-subscribe' && calendarActor?.actorPublisherId && (
                  <div className="cv-card">
                    {calendarDelegators.length > 0 && <select aria-label="Titular da agenda" value={calendarTarget || calendarActor.actorPublisherId} onChange={e=>setCalendarTarget(e.target.value)}>
                      <option value={calendarActor.actorPublisherId}>Minha agenda</option>
                      {calendarDelegators.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>}
                    <CalendarSubscriptionPanel key={calendarTarget && calendarDelegators.some(d=>d.id===calendarTarget) ? calendarTarget : calendarActor.actorPublisherId} actor={calendarActor} publisherId={calendarTarget && calendarDelegators.some(d=>d.id===calendarTarget) ? calendarTarget : calendarActor.actorPublisherId} shell="conversa"/>
                  </div>
                )}
                {isAdmin && showTechMeta && msg.sender === 'assistant' && (() => {
                  const techLabel = formatAssistantTechMetaLabel(
                    msg.techMeta ??
                      (msg.intentId
                        ? { intentId: msg.intentId, actionType: msg.cardData?.actionType }
                        : null)
                  );
                  return techLabel ? (
                    <div className="cv-tech-meta-pill" title="Metadados técnicos (visível apenas para Admin Técnico)">
                      {techLabel}
                    </div>
                  ) : null;
                })()}
              </div>
            );
          })
        )}

        {isProcessing && (
          <div className="cv-msg cv-msg-assistant">
            <div className="cv-bubble" style={{ opacity: 0.7 }}>
              Pensando...
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Micro-Modal Proativo de Briefing */}
      {isBriefingOpen && briefingData && (
        <BriefingModal
          briefing={briefingData}
          onClose={onCloseBriefing}
          onConfirmAssignment={onConfirmAssignment}
          onRefuseAssignment={onRefuseAssignment}
          onRequestRoleInversion={onRequestRoleInversion}
          onRespondRoleInversion={onRespondRoleInversion}
        />
      )}

      {/* Sugestões Rápidas por Inatividade (exibidas após pausa sem digitar/falar; nunca limpa texto digitado) */}
      {messages.length > 0 &&
        quickSuggestions.length > 0 &&
        isIdleSuggestionsVisible &&
        !isProcessing &&
        !isComposerListening && (
          <div
            className="cv-idle-suggestions-tray"
            role="group"
            aria-label="Atalhos rápidos por inatividade"
            data-testid="quick-suggestions-idle-tray"
          >
            <span className="cv-idle-suggestions-label">Sugestões:</span>
            {quickSuggestions.slice(0, 4).map((chip) => (
              <button
                key={chip.id}
                type="button"
                className="cv-idle-chip"
                disabled={isProcessing}
                onClick={() => handleQuickChipClick(chip.prompt)}
              >
                <span aria-hidden="true">{chip.icon}</span>
                <span>{chip.label}</span>
              </button>
            ))}
          </div>
        )}

      {/* Compositor Fixo */}
      <Composer
        onSendMessage={onSendMessage}
        isProcessing={isProcessing}
        voiceActive={voiceActive}
        onPreferTextMode={onPreferTextMode}
        onVoiceModeChange={onVoiceModeChange}
        onUserTypingActivity={handleComposerTypingActivity}
        onListeningStateChange={handleComposerListeningChange}
      />
    </div>
  );
};

