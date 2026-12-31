/**
 * PowerfulAgentTab - Aba dedicada para o Agente Poderoso
 * 
 * Layout de 3 colunas:
 * 1. S-140 Híbrido (Preview)
 * 2. Chat Temporal (Conversa)
 * 3. Painel de Controle (Ações/Explicações)
 */

import { useState, useEffect, useMemo, useRef } from 'react';
import type { Publisher, WorkbookPart, HistoryRecord } from '../types';
import S140PreviewCarousel from './S140PreviewCarousel';
import TemporalChat from './TemporalChat';
import ActionControlPanel from './ActionControlPanel';
import { specialEventService } from '../services/specialEventService';
import type { SpecialEvent } from '../types';
import { S89SelectionModal } from './S89SelectionModal';
import { MyAssignmentsModal } from './MyAssignmentsModal';
import { useAuth } from '../context/AuthContext';
import { usePermissions } from '../hooks/usePermissions';
import { supabase } from '../lib/supabase';
import type { ActionResult } from '../services/agentActionService';
import { CostMonitor } from './admin/CostMonitor';
import AgentModalHost from './AgentModalHost';
import { isManuallyAssignable } from '../constants/s140Template';
import type { AgentModalType } from './AgentModalHost';
import { ChatDrawerShell } from './ui/ChatDrawerShell';
import './ui/ChatDrawerShell.css';
import { LeftPanelActions } from './ui/LeftPanelActions';
import { RightPanelDetails } from './ui/RightPanelDetails';
import type { ChatActionChipItem, PostResponseActionItem, FloatingMicroUiItem } from './ui/agentDrawerTypes';
import { getTodayWeekIdLocal } from '../utils/dateUtils';
import { resolveInitialAgentWeekId } from '../utils/agentFocus';
import { ConversationOrchestrator } from '../features/voice-agent/application/conversationOrchestrator';
import { deterministicVoiceModel } from '../features/voice-agent/application/deterministicVoiceModel';
import { ResilientVoiceModel } from '../features/voice-agent/application/resilientVoiceModel';
import { LocalOllamaModel } from '../features/voice-agent/infra/localOllamaModel';
import { VoiceChatShell } from '../features/voice-agent/ui/VoiceChatShell';
import { RvmVoiceToolAdapter } from '../adapters/rvm-voice-agent/rvmVoiceToolAdapter';

interface Props {
    publishers: Publisher[];
    parts: WorkbookPart[];
    weekParts: Record<string, WorkbookPart[]>;
    weekOrder: string[];
    historyRecords: HistoryRecord[]; // NEW: Histórico completo para o Agente
    onDataChange?: () => void; // Trigger reload of parts
    initialCommand?: string;
    initialWeekId?: string;
    isWorkbookLoading?: boolean;
    accessLevel?: 'elder' | 'publisher';
    showControlPanel?: boolean;
    canSendZap?: boolean;
}

export default function PowerfulAgentTab({ publishers, parts, weekParts, weekOrder, historyRecords, onDataChange, initialCommand,
    initialWeekId,
    isWorkbookLoading,
    accessLevel = 'publisher',
    showControlPanel = false,
    canSendZap = false
}: Props) {
    const [selectedWeekId, setCurrentWeekId] = useState<string | null>(initialWeekId || null);
    const defaultWeekId = useMemo(
        () => resolveInitialAgentWeekId({
            weekOrder,
            weekParts,
            todayWeekId: getTodayWeekIdLocal(),
            initialWeekId,
            storedWeekId: localStorage.getItem('rvm_agent_last_week_id'),
        }),
        [initialWeekId, weekOrder, weekParts]
    );
    const currentWeekId = selectedWeekId && weekOrder.includes(selectedWeekId)
        ? selectedWeekId
        : defaultWeekId;

    const [showS89Modal, setShowS89Modal] = useState(false);
    const [showMyAssignmentsModal, setShowMyAssignmentsModal] = useState(false);
    const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
    const focusedPartId = selectedPartId && currentWeekId && weekParts[currentWeekId]?.some(part => part.id === selectedPartId)
        ? selectedPartId
        : null;
    const { profile, isAdmin } = useAuth();
    const { permissions } = usePermissions(profile);
    const canEditPart = permissions.canAgentAction('MANAGE_WORKBOOK_PART') || permissions.canAgentAction('ASSIGN_PART');
    const actorPublisher = profile?.publisher_id
        ? publishers.find(publisher => publisher.id === profile.publisher_id)
        : null;
    const actorLabel = isAdmin
        ? 'Administrador'
        : actorPublisher?.funcao || actorPublisher?.condition || 'Publicador';
    const voiceAgentEnabled = import.meta.env.VITE_VOICE_AGENT_ENABLED === 'true';
    const [voicePreviewActive, setVoicePreviewActive] = useState(false);
    const voiceActionResultRef = useRef<(result: ActionResult) => void>(() => undefined);
    const voiceOrchestrator = useMemo(() => new ConversationOrchestrator(
        new ResilientVoiceModel(new LocalOllamaModel(), deterministicVoiceModel),
        new RvmVoiceToolAdapter(() => ({
            parts,
            publishers,
            history: historyRecords,
            currentWeekId: currentWeekId || undefined,
            actorPublisherName: actorPublisher?.name,
            publisherScope: permissions.getPublisherScope(),
            onActionResult: result => voiceActionResultRef.current(result),
        })),
        {
            userId: profile?.id || null,
            displayName: actorLabel,
            capabilities: permissions.getAllowedAgentActions(),
        },
    ), [actorLabel, currentWeekId, historyRecords, parts, permissions, profile?.id, publishers]);
    const [activeModal, setActiveModal] = useState<AgentModalType>(null);
    const [activeModalParams, setActiveModalParams] = useState<unknown>(null);
    const [weeklyEvents, setWeeklyEvents] = useState<SpecialEvent[]>([]);
    const [pendingLinksCount, setPendingLinksCount] = useState<number>(0);

    // Fetch pending links count para exibir no cabeçalho
    useEffect(() => {
        if (!isAdmin) return;
        const fetchPendingLinks = async () => {
            try {
                const { data, error } = await supabase.rpc('admin_list_unlinked_profiles');
                if (!error && data) {
                    setPendingLinksCount(data.length);
                }
            } catch { /* ignore */ }
        };
        fetchPendingLinks();
        
        // Refresh a cada 30 segundos
        const interval = setInterval(fetchPendingLinks, 30000);
        return () => clearInterval(interval);
    }, [isAdmin]);

    // Persist changes
    useEffect(() => {
        if (currentWeekId) {
            localStorage.setItem('rvm_agent_last_week_id', currentWeekId);
        }
    }, [currentWeekId]);

    const [showSubscriptionModal, setShowSubscriptionModal] = useState(false);
    const [rateLimitInfo, setRateLimitInfo] = useState<{ remaining: number, max: number, refillInSeconds: number } | null>(null);
    const [, setActiveModel] = useState<string>('gemini-1.5-flash'); // Default model active

    // === IDD drawer ESQ: controles semânticos vindos do TemporalChat.
    const [semanticControls, setSemanticControls] = useState<{
        chips: ChatActionChipItem[];
        suggestedActions: PostResponseActionItem[];
    }>({ chips: [], suggestedActions: [] });

    // === IDD drawer DIR: micro-UIs ativas + request de auto-open vindas do TemporalChat.
    const [activeMicroUis, setActiveMicroUis] = useState<FloatingMicroUiItem[]>([]);
    const [microUiRequest, setMicroUiRequest] = useState<{ id: string; nonce: number } | null>(null);
    const drawerForceOpen = microUiRequest
        ? { side: 'right' as const, nonce: microUiRequest.nonce }
        : null;

    // Sync week navigation with TemporalChat
    useEffect(() => {
        if (!currentWeekId) return;
        
        async function fetchEvents() {
            try {
                const events = await specialEventService.getEventsByWeek(currentWeekId!);
                setWeeklyEvents(events.filter(e => e.isApplied));
            } catch (err) {
                console.error('[AgentTab] Error fetching events:', err);
                setWeeklyEvents([]);
            }
        }
        fetchEvents();

    }, [currentWeekId]);

    // Handle actions from Chat
    const handleAgentAction = (result: ActionResult) => {
        // Intercept SHOW_MODAL — it's a UI action, not a data action
        if (result.actionType === 'SHOW_MODAL' && result.data?.modal) {
            console.log('[PowerfulAgent] Opening modal:', result.data.modal);
            setActiveModalParams(result.data.params || null);
            setActiveModal(result.data.modal as AgentModalType);
            return;
        }

        if (result.success && result.actionType === 'SEND_S89' && result.data?.openModal) {
            if (!canSendZap) return;
            if (result.data.weekId) handleCarouselNavigation(result.data.weekId);
            setShowS89Modal(true);
            return;
        }
        if (result.success) {
            console.log('[PowerfulAgent] Action successful, requesting reload...');

            // Trigger data reload
            if (onDataChange) onDataChange();

            // Auto-navigate to the week if hints are present
            if (result.actionType === 'GENERATE_WEEK' && result.data?.generatedWeeks?.[0]) {
                handleCarouselNavigation(result.data.generatedWeeks[0]);
            } else if (result.actionType === 'ASSIGN_PART' && result.data?.partId) {
                // Check if we need to navigate
                const part = parts.find(p => p.id === result.data.partId);
                if (part && part.weekId !== currentWeekId) {
                    handleCarouselNavigation(part.weekId);
                }
            } else if (result.actionType === 'CLEAR_WEEK') {
                // CLEAR_WEEK: navegar para a semana limpada (weekId extraído do params)
                // Não precisa de navegação extra, a semana já está visível
            } else if (result.actionType === 'NAVIGATE_WEEK' && result.data?.weekId) {
                handleCarouselNavigation(result.data.weekId);
            }
        }
    };
    voiceActionResultRef.current = handleAgentAction;

    // Callback de navegação do carrossel (Manual)
    // 2026-05-26: valida weekId contra weekOrder antes de aplicar — defesa em
    // profundidade. Sem isso, qualquer caminho que chame onNavigateToWeek com
    // weekId inválido contamina o state do tab (pill mostra semana fantasma).
    const handleCarouselNavigation = (weekId: string) => {
        if (!weekId) return;
        if (weekOrder.length > 0 && !weekOrder.includes(weekId)) {
            console.warn(`[AgentTab] Ignorando navegação para semana inexistente: ${weekId} (range: ${weekOrder[0]} → ${weekOrder[weekOrder.length - 1]})`);
            return;
        }
        setCurrentWeekId(weekId);
    };

    // Estilos — usando classes CSS para responsividade (ver App.css .agent-tab-*)
    // Snap-scroll mobile: cada coluna ocupa 100vw, dedo rola uma por vez
    return (
        <div className={`agent-tab-container${showControlPanel ? '' : ' two-columns'}`}>


            {/* Coluna 1: S-140 Híbrido */}
            <div className="agent-tab-column agent-tab-column--week">
                <div className="agent-tab-col-header">
                    <span>📄</span> Visualização Contextual (S-140)
                </div>
                <div className="agent-tab-col-content" style={{ padding: '0' }}>
                    <S140PreviewCarousel
                        weekParts={weekParts}
                        weekOrder={weekOrder}
                        publishers={publishers}
                        currentWeekId={currentWeekId}
                        onWeekChange={handleCarouselNavigation}
                        onRequestS89={canSendZap ? () => setShowS89Modal(true) : undefined}
                    />
                </div>
            </div>

            {/* Coluna 2: Chat Temporal */}
            <div className="agent-tab-column agent-tab-column--chat">
                <div className="agent-tab-col-header" style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                    <span>🤖</span> Agente RVM
                    
                    {isAdmin && pendingLinksCount > 0 && (
                        <button
                            type="button"
                            onClick={() => setActiveModal('profile_links')}
                            title={`${pendingLinksCount} vínculos pendentes!`}
                            className="blink-bg"
                            style={{
                                marginLeft: '8px',
                                fontSize: '11px',
                                background: '#F59E0B',
                                color: '#FFF',
                                padding: '2px 8px',
                                borderRadius: '12px',
                                border: 'none',
                                cursor: 'pointer',
                                fontWeight: 'bold',
                                animation: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite'
                            }}
                        >
                            ⚠️ {pendingLinksCount} Vínculo{pendingLinksCount !== 1 ? 's' : ''} Pendente{pendingLinksCount !== 1 ? 's' : ''}
                        </button>
                    )}

                    {/* IDD: chip "Semana: X" removido — já visível no header da Coluna 1 (S-140)
                        e na IntentContextBar do próprio chat. Reduz ruído. */}
                    {(isAdmin || profile?.publisher_id) && (
                        <button
                            type="button"
                            onClick={() => setShowMyAssignmentsModal(true)}
                            title="Minhas Designações"
                            aria-label="Abrir minhas designações"
                            style={{
                                marginLeft: accessLevel === 'elder' ? undefined : 'auto',
                                fontSize: '14px',
                                background: 'transparent',
                                color: '#93C5FD',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                border: '1px solid #3B82F6',
                                cursor: 'pointer',
                                lineHeight: 1,
                            }}
                        >
                            📋
                        </button>
                    )}
                    {voiceAgentEnabled && (
                        <button
                            type="button"
                            onClick={() => setVoicePreviewActive(active => !active)}
                            title={voicePreviewActive ? 'Voltar à conversa por texto' : 'Experimentar conversa por voz local'}
                            aria-label={voicePreviewActive ? 'Voltar à conversa por texto' : 'Experimentar conversa por voz local'}
                            aria-pressed={voicePreviewActive}
                            style={{
                                marginLeft: '6px',
                                fontSize: '14px',
                                background: voicePreviewActive ? '#0f766e' : 'transparent',
                                color: '#ccfbf1',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                border: '1px solid #14b8a6',
                                cursor: 'pointer',
                                lineHeight: 1,
                            }}
                        >
                            🎙️
                        </button>
                    )}
                    {accessLevel === 'elder' && (<button
                        type="button"
                        onClick={() => setShowSubscriptionModal(true)}
                        title="Monitoramento de custos IA"
                        aria-label="Abrir monitor de custos IA"
                        style={{
                            marginLeft: profile?.publisher_id ? undefined : 'auto',
                            fontSize: '14px',
                            background: 'transparent',
                            color: '#E0E7FF',
                            padding: '2px 6px',
                            borderRadius: '4px',
                            border: '1px solid #6366F1',
                            cursor: 'pointer',
                            lineHeight: 1,
                        }}>
                        ⚡
                    </button>)}
                </div>
                <div className="agent-tab-col-content" style={{ padding: 0 }}>
                    <ChatDrawerShell
                        leftRailLabel="Próximos"
                        leftRailIcon="💡"
                        leftSlots={[
                            {
                                id: 'suggested-actions',
                                title: 'Ações',
                                icon: '💡',
                                badgeCount: 0,
                                content: (
                                    <LeftPanelActions
                                        chips={semanticControls.chips}
                                        suggestedActions={semanticControls.suggestedActions}
                                    />
                                ),
                            },
                        ]}
                        rightRailLabel="Detalhes"
                        rightRailIcon="📋"
                        forceOpen={drawerForceOpen}
                        rightSlots={activeMicroUis.length > 0 ? [
                            {
                                id: 'micro-ui',
                                title: 'Detalhes e decisões',
                                icon: '🧩',
                                badgeCount: activeMicroUis.length,
                                content: (
                                    <RightPanelDetails
                                        items={activeMicroUis}
                                        activeId={microUiRequest?.id ?? null}
                                    />
                                ),
                            },
                        ] : null}
                    >
                        {voiceAgentEnabled && voicePreviewActive ? <VoiceChatShell orchestrator={voiceOrchestrator} /> : <TemporalChat
                            publishers={publishers}
                            parts={parts}
                            historyRecords={historyRecords} // Passar histórico completo
                            onAction={handleAgentAction}
                            onNavigateToWeek={handleCarouselNavigation}
                            onModelChange={setActiveModel}
                            currentWeekId={currentWeekId || undefined}
                            initialCommand={initialCommand}
                            isWorkbookLoading={isWorkbookLoading}
                            onRateLimitChange={(remaining, max, refillInSeconds) => setRateLimitInfo({ remaining, max, refillInSeconds })}
                            accessLevel={accessLevel}
                            actorLabel={actorLabel}
                            canSendZap={canSendZap}
                            focusedPartId={focusedPartId}
                            onPartFocus={setSelectedPartId}
                            onOpenMyAssignments={(isAdmin || profile?.publisher_id) ? () => setShowMyAssignmentsModal(true) : undefined}
                            onSemanticControlsChange={setSemanticControls}
                            onActiveMicroUiChange={(items, request) => {
                                setActiveMicroUis(items);
                                setMicroUiRequest(request);
                            }}
                        />}
                    </ChatDrawerShell>
                </div>

                {/* Modal de Custos IA */}
                {showSubscriptionModal && (
                    <div style={{
                        position: 'fixed',
                        top: 0, left: 0, right: 0, bottom: 0,
                        background: 'rgba(0,0,0,0.6)',
                        backdropFilter: 'blur(2px)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        zIndex: 9999
                    }} onClick={() => setShowSubscriptionModal(false)}>
                        <div style={{
                            background: '#1E293B', // Slate-800 dark theme to match CostMonitor
                            padding: '24px',
                            borderRadius: '12px',
                            maxWidth: '420px',
                            width: '90%',
                            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)',
                            border: '1px solid #334155'
                        }} onClick={e => e.stopPropagation()}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                <h3 style={{ margin: 0, color: '#F8FAFC' }}>📊 Monitoramento de Custos</h3>
                                <button onClick={() => setShowSubscriptionModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '24px', color: '#94A3B8' }}>&times;</button>
                            </div>

                            <div style={{ marginBottom: '16px', fontSize: '13px', color: '#CBD5E1' }}>
                                Acompanhe o consumo da API Gemini em tempo real.
                            </div>

                            <CostMonitor />

                            {rateLimitInfo && (
                                <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid #334155' }}>
                                    <h4 style={{ margin: '0 0 8px 0', color: '#F8FAFC', fontSize: '14px' }}>Limites da Janela Atual</h4>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#CBD5E1', fontSize: '13px' }}>
                                        <span>Créditos Totais (por Minuto):</span>
                                        <span style={{ fontWeight: '500' }}>{rateLimitInfo.max}</span>
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: rateLimitInfo.remaining > 0 ? '#10B981' : '#EF4444', fontSize: '13px', marginTop: '4px' }}>
                                        <span>Restantes:</span>
                                        <span style={{ fontWeight: '600' }}>{rateLimitInfo.remaining}</span>
                                    </div>
                                    {rateLimitInfo.refillInSeconds > 0 && (
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#F59E0B', fontSize: '13px', marginTop: '4px' }}>
                                            <span>Recarga de 1 crédito em:</span>
                                            <span>{rateLimitInfo.refillInSeconds}s</span>
                                        </div>
                                    )}
                                </div>
                            )}

                            <div style={{ fontSize: '11px', color: '#64748B', marginTop: '16px', textAlign: 'center' }}>
                                * Valores estimados com base na tabela vigente do provedor IA
                            </div>
                        </div>
                    </div>
                )}

            </div>

            {/* Coluna 3: Painel de Controle — só visível para Anciãos, SM Ajudante SRVM e Admin */}
            {showControlPanel && (<div className="agent-tab-column agent-tab-column--details">
                <div className="agent-tab-col-header">
                    <span>⚙️</span> Controle & Explicações
                </div>
                <div className="agent-tab-col-content" style={{ padding: '0', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                    {/* Lista de Partes — 40% */}
                    {(() => {
                        const currentPartsForList = weekParts[currentWeekId || ''] || [];
                        const isDesignatable = (tp: string) => isManuallyAssignable(tp);
                        const sections = ['Início da Reunião', 'Tesouros da Palavra de Deus', 'Faça Seu Melhor no Ministério', 'Nossa Vida Cristã', 'Final da Reunião'];
                        return (
                            <div style={{
                                flex: '0 0 40%',
                                overflowY: 'auto',
                                borderBottom: '2px solid #E5E7EB',
                                background: '#FAFAFA'
                            }}>
                                <div style={{ padding: '6px 10px', fontSize: '10px', fontWeight: '600', color: '#6B7280', borderBottom: '1px solid #E5E7EB', position: 'sticky', top: 0, background: '#FAFAFA', zIndex: 1, boxShadow: '0 2px 4px rgba(0,0,0,0.05)' }}>
                                    📋 Partes da semana {currentWeekId || ''} (clique para ver detalhes)
                                </div>
                                {weeklyEvents.length > 0 && (
                                    <div style={{ padding: '6px 10px', background: '#F0F9FF', borderBottom: '1px solid #BAE6FD' }}>
                                        <div style={{ fontSize: '9px', fontWeight: 'bold', color: '#0369A1', textTransform: 'uppercase', marginBottom: '2px' }}>✨ Eventos Especiais Ativos</div>
                                        {weeklyEvents.map(ev => (
                                            <div key={ev.id} style={{ fontSize: '10px', color: '#0C4A6E', fontWeight: '500' }}>
                                                • {ev.theme || 'Evento'}
                                            </div>
                                        ))}
                                    </div>
                                )}
                                {currentPartsForList.length === 0 ? (
                                    <div style={{ padding: '12px', fontSize: '11px', color: '#9CA3AF', textAlign: 'center' }}>Selecione uma semana no S-140</div>
                                ) : (
                                    sections.map((sectionTitle, idx) => {
                                        const partsInSection = currentPartsForList.filter(part => {
                                            const s = part.section?.trim() || '';
                                            const tp = part.tipoParte || '';
                                            if (!isDesignatable(tp)) return false;
                                            return s === sectionTitle;
                                        });
                                        if (partsInSection.length === 0) return null;
                                        return (
                                            <div key={idx}>
                                                <div style={{ padding: '3px 10px', fontSize: '10px', fontWeight: '700', color: '#4F46E5', background: '#EEF2FF', borderBottom: '1px solid #E0E7FF' }}>
                                                    {idx + 1}. {sectionTitle}
                                                </div>
                                                {partsInSection.map(part => (
                                                    <div
                                                        key={part.id}
                                                        onClick={() => setSelectedPartId(part.id)}
                                                        style={{
                                                            padding: '5px 10px',
                                                            cursor: 'pointer',
                                                            fontSize: '11px',
                                                            borderBottom: '1px solid #F3F4F6',
                                                            background: focusedPartId === part.id ? '#EEF2FF' : 'transparent',
                                                            borderLeft: focusedPartId === part.id ? '3px solid #4F46E5' : '3px solid transparent',
                                                            display: 'flex',
                                                            justifyContent: 'space-between',
                                                            alignItems: 'center',
                                                        }}
                                                    >
                                                        <span style={{ color: '#374151', paddingLeft: '6px', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                            {part.tituloParte || part.tipoParte}
                                                        </span>
                                                        <span style={{ color: '#6B7280', fontSize: '10px', marginLeft: '4px', flexShrink: 0 }}>
                                                            {part.resolvedPublisherName || part.rawPublisherName
                                                                || (part.resolvedPublisherId ? publishers.find(p => p.id === part.resolvedPublisherId)?.name : undefined)
                                                                || '—'}
                                                        </span>
                                                    </div>
                                                ))}
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        );
                    })()}
                    {/* Painel de Ações/Explicações — 60% */}
                    <div style={{ flex: '0 0 60%', overflow: 'hidden' }}>
                        <ActionControlPanel
                            selectedPartId={focusedPartId}
                            parts={parts}
                            publishers={publishers}
                            historyRecords={historyRecords}
                            weeklyEvents={weeklyEvents}
                            onDataChange={onDataChange}
                            canEditPart={canEditPart}
                        />
                    </div>
                </div>
            </div>)}

            <S89SelectionModal
                isOpen={showS89Modal}
                onClose={() => setShowS89Modal(false)}
                weekParts={weekParts[currentWeekId || ''] || []}
                weekId={currentWeekId || ''}
                publishers={publishers}
            />

            <MyAssignmentsModal
                isOpen={showMyAssignmentsModal}
                onClose={() => setShowMyAssignmentsModal(false)}
                parts={parts}
                publishers={publishers}
                weekOrder={weekOrder}
            />

            <AgentModalHost
                modal={activeModal}
                modalParams={activeModalParams}
                onClose={() => { setActiveModal(null); setActiveModalParams(null); }}
                publishers={publishers}
                weekParts={weekParts}
                weekOrder={weekOrder}
                focusWeekId={currentWeekId || undefined}
                onDataChange={onDataChange}
            />
        </div >
    );
}
