import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { ChatMessageBubble } from './ui/ChatMessageBubble';
import type { ChatActionChipItem, PostResponseActionItem, FloatingMicroUiItem } from './ui/agentDrawerTypes';
import { IntentContextBar } from './ui/IntentContextBar';
import { SlashCommandMenu } from './ui/SlashCommandMenu';
import { ProposalApprovalMicroUi } from './ui/ProposalApprovalMicroUi';
import { AvailabilityUpdateMicroUi } from './ui/AvailabilityUpdateMicroUi';
import { PublisherQuickEditMicroUi } from './ui/PublisherQuickEditMicroUi';
import { FloatingPanelShell } from './ui/FloatingPanelShell';
import { chatHistoryService } from '../services/chatHistoryService';
import { askAgent, isAgentConfigured, getSuggestedQuestions } from '../services/agentService';
import type { ChatMessage } from '../services/agentService';
import type { Publisher, WorkbookPart, HistoryRecord } from '../types';
import { agentActionService, type AgentAction, type AgentActionType } from '../services/agentActionService';
import { partsToHistoryRecords } from '../services/historyAdapter';
import type { ActionResult } from '../services/agentActionService';
import html2canvas from 'html2canvas';
import { prepareS140UnifiedData, renderS140ToElement } from '../services/s140GeneratorUnified';
import { publishWeek, unpublishWeek, isWeekPublished } from '../services/weekPublishService';

import { specialEventService } from '../services/specialEventService';
import { localNeedsService } from '../services/localNeedsService';
import type { SpecialEventInput, LocalNeedsInput } from '../services/contextBuilder';
import { supabase } from '../lib/supabase';
import { createPermissionGate, getPermissions, canOpenAgentModal, filterAndRedactPublishers, type AgentModalName } from '../services/permissionService';
import { resolveLiteralSubject, type SubjectTarget, type StaticSubject } from '../lib/agent/literalSubject';
import { useAuth } from '../context/AuthContext';
import { publisherMutationService } from '../services/publisherMutationService';
import { useTemporalChatSemanticContext } from '../hooks/useTemporalChatSemanticContext';
import { useTemporalChatSemanticControls } from '../hooks/useTemporalChatSemanticControls';
import { AvailabilityChangesBanner } from './admin/AvailabilityChangesBanner';
import { toLocalISODate } from '../utils/dateUtils';
import { parseS89ModalCommand } from '../utils/s89ModalCommand';
import { agentFailureMessage } from '../utils/agentFailureMessage';

interface TemporalChatProps {
    publishers: Publisher[];
    parts: WorkbookPart[];
    onAction?: (result: ActionResult) => void;
    onNavigateToWeek?: (weekId: string) => void;
    onModelChange?: (model: string) => void;
    currentWeekId?: string;
    focusWeekId?: string;
    historyRecords?: HistoryRecord[];
    initialCommand?: string;
    isWorkbookLoading?: boolean;
    onRateLimitChange?: (remaining: number, max: number, refillInSeconds: number) => void;
    accessLevel?: 'elder' | 'publisher';
    actorLabel?: string;
    canSendZap?: boolean;
    focusedPartId?: string | null;
    onPartFocus?: (partId: string) => void;
    onOpenMyAssignments?: () => void;
    /**
     * Emitido sempre que os controles semânticos derivados (chips contextuais,
     * slash commands visíveis e ações pós-resposta da última mensagem do
     * agente) mudam. Permite ao pai (PowerfulAgentTab) renderizar
     * `LeftPanelActions` no drawer ESQ sem duplicar o hook semântico aqui.
     */
    onSemanticControlsChange?: (controls: {
        chips: ChatActionChipItem[];
        suggestedActions: PostResponseActionItem[];
    }) => void;
    /**
     * Emitido sempre que o conjunto de micro-UIs ativas (aprovação,
     * disponibilidade, ficha rápida, conclusão) muda OU quando o usuário
     * solicita abrir uma específica via slash/chip. Permite ao pai
     * (PowerfulAgentTab) hospedar essas UIs no drawer DIR e auto-abrir o
     * painel quando uma nova chega.
     */
    onActiveMicroUiChange?: (
        items: FloatingMicroUiItem[],
        request: { id: string; nonce: number } | null
    ) => void;
}

export default function TemporalChat({
    publishers,
    parts,
    onAction,
    onNavigateToWeek,
    onModelChange,
    currentWeekId,
    historyRecords = [],
    initialCommand,
    isWorkbookLoading = false,
    onRateLimitChange,
    accessLevel = 'publisher',
    actorLabel,
    canSendZap = false,
    focusedPartId = null,
    onPartFocus,
    onOpenMyAssignments,
    onSemanticControlsChange,
    onActiveMicroUiChange
}: TemporalChatProps) {
    const { profile } = useAuth();
    // ... existing hooks ...
    const [sessionId, setSessionId] = useState<string | null>(null);
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [input, setInputRaw] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const chatRootRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const lastCommandRef = useRef<string | null>(null);
    const sendInFlight = useRef(false);

    // Wrapper: syncs both React state AND DOM input element
    const setInput = useCallback((val: string) => {
        setInputRaw(val);
        if (inputRef.current) inputRef.current.value = val;
    }, []);

    // Sync input ref → state only for slash commands (avoids full re-render on every keystroke)
    const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value;
        // Only update state when typing slash commands (for the menu) or clearing
        if (val.startsWith('/') || val === '' || input.startsWith('/')) {
            setInputRaw(val);
        }
    }, [input]);

    // Share S-140 State
    const [shareModalOpen, setShareModalOpen] = useState(false);
    const [shareImageData, setShareImageData] = useState<string | null>(null);
    const [isGeneratingImage, setIsGeneratingImage] = useState(false);
    const [shareWeekId, setShareWeekId] = useState<string>('');
    const [isViewMode, setIsViewMode] = useState(false); // NEW: Distinguish View vs Share

    // Rate Limit Countdown State (from API error)
    const [rateLimitCountdown, setRateLimitCountdown] = useState<number>(0);

    // Voice Chat State
    const [isListening, setIsListening] = useState(false);
    const [speechError, setSpeechError] = useState<string | null>(null);
    const [activeTopic, setActiveTopic] = useState('Exploração geral');
    const [interactionStage, setInteractionStage] = useState<string | null>('Consulta');
    const [lastUserPrompt, setLastUserPrompt] = useState<string>('');
    const [pendingSubject, setPendingSubject] = useState<{text: string; weekId?: string; targets: SubjectTarget[]} | null>(null);
    const [explicitPublisherId, setExplicitPublisherId] = useState<string | null | undefined>(undefined);
    const [proposalBusyPartId, setProposalBusyPartId] = useState<string | null>(null);
    const [proposalRejectFocusId, setProposalRejectFocusId] = useState<string | null>(null);
    const [availabilityBusy, setAvailabilityBusy] = useState(false);
    const [publisherEditBusy, setPublisherEditBusy] = useState(false);
    const [microUiOpenRequest, setMicroUiOpenRequest] = useState<{ id: string; nonce: number } | null>(null);

    const permissionGate = useMemo(() => createPermissionGate(getPermissions()), [accessLevel, canSendZap]);
    const allowedAgentActions = useMemo(() => permissionGate.getAllowedAgentActions(), [permissionGate]);

    // Initializer for Speech Recognition
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const audioChunksRef = useRef<BlobPart[]>([]);

    // Silence Detection (VAD) Refs
    const audioContextRef = useRef<AudioContext | null>(null);
    const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const animationFrameRef = useRef<number | null>(null);

    useEffect(() => {
        // Cleanup function for media stream & Web Audio
        return () => {
            if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
                mediaRecorderRef.current.stop();
            }
            if (audioContextRef.current) {
                audioContextRef.current.close().catch(console.error);
            }
            if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
            if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
        };
    }, []);

    const stopListening = () => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
            mediaRecorderRef.current.stop();
        }
        if (audioContextRef.current) {
            audioContextRef.current.close().catch(console.error);
            audioContextRef.current = null;
        }
        if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
        if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
        setIsListening(false);
    };

    const toggleListening = async () => {
        if (isListening) {
            stopListening();
            return;
        }

        // Start recording
        try {
            setSpeechError(null);

            // Requisita acesso ao microfone
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

            const mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
            audioChunksRef.current = [];

            // --- VAD (Voice Activity Detection) Setup ---
            const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
            audioContextRef.current = audioContext;
            const source = audioContext.createMediaStreamSource(stream);
            const analyser = audioContext.createAnalyser();
            analyser.fftSize = 512;
            analyser.minDecibels = -55; // Threshold considered "silence"
            source.connect(analyser);

            const bufferLength = analyser.frequencyBinCount;
            const dataArray = new Uint8Array(bufferLength);
            let isCurrentlySilent = true;

            const checkSilence = () => {
                if (!isListening && mediaRecorder.state === 'inactive') return;

                analyser.getByteFrequencyData(dataArray);
                // Calcula volume médio bruto
                let sum = 0;
                for (let i = 0; i < bufferLength; i++) {
                    sum += dataArray[i];
                }
                const average = sum / bufferLength;

                if (average < 5) { // Threshold de volume (ajustável entre 2 e 10)
                    if (!isCurrentlySilent) {
                        isCurrentlySilent = true;
                        // Inicia o timer de silêncio de 2 segundos
                        silenceTimerRef.current = setTimeout(() => {
                            if (mediaRecorder.state !== 'inactive') {
                                console.log('[VAD] Auto-stopping due to 2s of silence');
                                stopListening();
                            }
                        }, 2000); // 2 segundos de silêncio para auto-stop
                    }
                } else {
                    if (isCurrentlySilent) {
                        isCurrentlySilent = false;
                        if (silenceTimerRef.current) {
                            clearTimeout(silenceTimerRef.current);
                            silenceTimerRef.current = null;
                        }
                    }
                }

                animationFrameRef.current = requestAnimationFrame(checkSilence);
            };
            checkSilence(); // Start monitoring loop
            // --- End VAD Setup ---

            mediaRecorder.ondataavailable = (event) => {
                if (event.data.size > 0) {
                    audioChunksRef.current.push(event.data);
                }
            };

            mediaRecorder.onstart = () => {
                setIsListening(true);
            };

            mediaRecorder.onstop = async () => {
                setIsListening(false);

                // Cleanup audio routes
                stream.getTracks().forEach(track => track.stop());
                if (audioContextRef.current) {
                    audioContextRef.current.close().catch(console.error);
                    audioContextRef.current = null;
                }
                if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
                if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);

                const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });

                // Converter para Base64 para a Gemini API
                const reader = new FileReader();
                reader.readAsDataURL(audioBlob);
                reader.onloadend = () => {
                    const base64data = reader.result as string;
                    // Extrair apenas o base64 descartando "data:audio/webm;base64,"
                    const base64Clean = base64data.split(',')[1];

                    if (base64Clean) {
                        // Enviar comando para IA
                        sendMessage(undefined, { mimeType: 'audio/webm', data: base64Clean });
                    }
                };
            };

            mediaRecorder.onerror = (event: any) => {
                console.error("MediaRecorder error", event.error);
                setSpeechError("Erro ao gravar áudio: " + event.error?.message);
                setIsListening(false);
                stream.getTracks().forEach(track => track.stop());
            };

            mediaRecorderRef.current = mediaRecorder;
            mediaRecorder.start();

        } catch (err: any) {
            console.error("Failed to start listening", err);

            if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
                setSpeechError('Permissão do microfone negada pelo navegador.');
            } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
                setSpeechError('Nenhum microfone encontrado no dispositivo.');
            } else {
                setSpeechError(`Erro no microfone: ${err.message || 'Desconhecido'}`);
            }
            setIsListening(false);
        }
    };

    // Local Rate Limit Tracking (15 req/min)
    const [requestTimestamps, setRequestTimestamps] = useState<number[]>([]);
    const MAX_REQUESTS_PER_MINUTE = 15;

    // Context Data State
    const [specialEventsCtx, setSpecialEventsCtx] = useState<SpecialEventInput[]>([]);
    const [localNeedsCtx, setLocalNeedsCtx] = useState<LocalNeedsInput[]>([]);

    const canExecute = (actionType: AgentActionType) => allowedAgentActions.includes(actionType);
    const canSeeApprovalMicroUi = permissionGate.getAccessLevel() === 'elder';
    const {
        focusedPublisherId,
        focusedPart,
        shouldShowAvailabilityMicroUi,
        shouldShowPublisherEditMicroUi,
        currentWeekParts,
        currentWeekProposals,
        currentWeekCompletedParts,
    } = useTemporalChatSemanticContext({
        publishers,
        parts,
        currentWeekId,
        focusedPartId,
        explicitPublisherId: explicitPublisherId && !filterAndRedactPublishers(publishers, permissionGate.getPublisherScope()).some(p => p.id === explicitPublisherId) ? null : explicitPublisherId,
        lastUserPrompt,
        activeTopic,
        canUpdateAvailability: canExecute('UPDATE_AVAILABILITY'),
        canUpdatePublisher: canExecute('UPDATE_PUBLISHER'),
        canSeeSensitiveData: permissionGate.canSeeSensitiveData(),
        accessLevel: permissionGate.getAccessLevel(),
    });

    const appendAssistantMessage = async (content: string) => {
        if (!sessionId) return;
        const message: ChatMessage = {
            role: 'assistant',
            content,
            timestamp: new Date()
        };
        await chatHistoryService.addMessage(sessionId, message);
        setMessages(prev => [...prev, message]);
    };

    const requestMicroUiOpen = (id: string, topic: string) => {
        setActiveTopic(topic);
        setMicroUiOpenRequest(current => ({
            id,
            nonce: (current?.nonce ?? 0) + 1,
        }));
    };

    const openApprovalMicroUi = () => requestMicroUiOpen('approval', 'Aprovação de designações');
    const openAvailabilityMicroUi = () => requestMicroUiOpen('availability', 'Publicadores e elegibilidade');
    const openPublisherEditMicroUi = () => requestMicroUiOpen('publisher-edit', 'Publicadores e elegibilidade');

    const executeDirectAction = async (action: AgentAction, nextTopic?: string) => {
        if (isLoading) return;

        setIsLoading(true);
        setInteractionStage('Execução');
        if (nextTopic) setActiveTopic(nextTopic);

        try {
            const fallbackHistory = partsToHistoryRecords(parts);
            const result = await agentActionService.executeAction(
                action,
                parts,
                publishers,
                historyRecords.length > 0 ? historyRecords : fallbackHistory,
                currentWeekId
            );

            if (result.success && onAction) onAction(result);

            if (result.success && result.actionType === 'NAVIGATE_WEEK' && result.data?.weekId && onNavigateToWeek) {
                onNavigateToWeek(result.data.weekId);
            }

            // Sync painel direito
            if (result.success && (result.actionType === 'ASSIGN_PART' || result.actionType === 'CHECK_SCORE') && result.data?.partId && onPartFocus) {
                onPartFocus(result.data.partId);
            }

            if (result.success && result.actionType === 'VIEW_S140' && currentWeekId) {
                await handleShareS140(currentWeekId, true);
            }

            await appendAssistantMessage(result.success ? `✅ ${result.message}` : `⚠️ ${result.message}`);
        } catch (error) {
            await appendAssistantMessage(`❌ Erro ao executar ação direta: ${error instanceof Error ? error.message : 'Desconhecido'}`);
            setInteractionStage('Erro');
        } finally {
            setIsLoading(false);
        }
    };

    const handleApproveProposal = async (partId: string) => {
        if (!profile?.id) {
            await appendAssistantMessage('⚠️ Não foi possível identificar o perfil autenticado para aprovar esta proposta.');
            return;
        }

        setProposalBusyPartId(partId);
        await executeDirectAction({
            type: 'APPROVE_PROPOSAL',
            params: { partId, elderId: profile.id },
            description: 'Aprovando proposta de designação'
        }, 'Aprovação de designações');
        setProposalBusyPartId(null);
    };

    const handleRejectProposal = async (partId: string, reason: string) => {
        setProposalBusyPartId(partId);
        await executeDirectAction({
            type: 'REJECT_PROPOSAL',
            params: { partId, reason },
            description: 'Rejeitando proposta de designação'
        }, 'Aprovação de designações');
        setProposalBusyPartId(null);
        setProposalRejectFocusId(null);
    };

    const handleUpdateAvailability = async (publisherId: string, date: string) => {
        const publisher = publishers.find(item => item.id === publisherId);
        if (!publisher) {
            await appendAssistantMessage('⚠️ Não foi possível localizar o publicador selecionado para atualizar a agenda.');
            return;
        }

        setAvailabilityBusy(true);
        await executeDirectAction({
            type: 'UPDATE_AVAILABILITY',
            params: {
                publisherName: publisher.name,
                unavailableDates: [date]
            },
            description: 'Atualizando indisponibilidade do publicador'
        }, 'Publicadores e elegibilidade');
        setAvailabilityBusy(false);
    };

    const handleQuickEditPublisher = async (publisherId: string, updates: Partial<Publisher>) => {
        // Revalidação local: este caminho grava direto no serviço (não passa por executeAction)
        if (!permissionGate.canAgentAction('UPDATE_PUBLISHER') || !permissionGate.canSeeSensitiveData()) {
            await appendAssistantMessage('🔒 Seu perfil de permissão não autoriza editar a ficha de publicadores.');
            return;
        }

        const publisher = publishers.find(item => item.id === publisherId);
        if (!publisher) {
            await appendAssistantMessage('⚠️ Não foi possível localizar o publicador selecionado para edição rápida.');
            return;
        }

        setPublisherEditBusy(true);
        setInteractionStage('Execução');
        setActiveTopic('Publicadores e elegibilidade');
        try {
            const updatedPublisher = { ...publisher, ...updates };
            const result = await publisherMutationService.savePublisherWithPropagation(updatedPublisher, publisher);
            const summary = result.renamed
                ? ` e o rename foi propagado para ${result.propagatedParts} parte(s)`
                : '';

            if (onAction) {
                onAction({
                    success: true,
                    message: `Ficha principal de ${result.publisher.name} atualizada${summary}.`,
                    data: {
                        publisher: result.publisher,
                        propagatedParts: result.propagatedParts,
                        renamed: result.renamed,
                    },
                    actionType: 'UPDATE_PUBLISHER'
                });
            }

            await appendAssistantMessage(`✅ Ficha principal de ${result.publisher.name} atualizada${summary}.`);
        } catch (error) {
            await appendAssistantMessage(`❌ Erro ao atualizar ficha principal: ${error instanceof Error ? error.message : 'Desconhecido'}`);
        } finally {
            setPublisherEditBusy(false);
        }
    };

    const handlePreviewPublisherEdit = async (publisherId: string, updates: Partial<Publisher>) => {
        if (!permissionGate.canAgentAction('UPDATE_PUBLISHER') || !permissionGate.canSeeSensitiveData()) {
            throw new Error('Seu perfil de permissão não autoriza editar a ficha de publicadores.');
        }

        const publisher = publishers.find(item => item.id === publisherId);
        if (!publisher) {
            throw new Error('Publicador não encontrado para preview.');
        }

        return publisherMutationService.previewSavePublisher({ ...publisher, ...updates }, publisher);
    };

    const handleUndoCompletePart = async (partId: string) => {
        await executeDirectAction({
            type: 'UNDO_COMPLETE_PART',
            params: { partId },
            description: 'Desfazendo conclusão da parte'
        }, 'Designações da semana');
    };

    const inferTopicFromText = (text: string): string => {
        const normalized = text.toLowerCase();

        if (normalized.includes('s-140')) return 'S-140 e visualização';
        if (normalized.includes('s-89') || normalized.includes('whatsapp') || normalized.includes('zap')) return 'Comunicação';
        if (normalized.includes('design') || normalized.includes('parte') || normalized.includes('semana')) return 'Designações da semana';
        if (normalized.includes('publicador') || normalized.includes('irmão') || normalized.includes('irmã')) return 'Publicadores e elegibilidade';
        if (normalized.includes('evento') || normalized.includes('necessidade local')) return 'Eventos e necessidades locais';
        if (normalized.includes('histórico') || normalized.includes('anal')) return 'Histórico e analytics';

        return 'Exploração geral';
    };

    const inferStageFromActions = (actionTypes: string[]): string => {
        if (actionTypes.length === 0) return 'Consulta';
        if (actionTypes.some(type => type === 'GENERATE_WEEK' || type === 'ASSIGN_PART' || type === 'CLEAR_WEEK' || type === 'UPDATE_PUBLISHER' || type === 'UPDATE_AVAILABILITY')) {
            return 'Execução';
        }
        if (actionTypes.some(type => type === 'SIMULATE_ASSIGNMENT' || type === 'CHECK_SCORE' || type === 'GET_ANALYTICS' || type === 'FETCH_DATA')) {
            return 'Análise';
        }
        return 'Preparação';
    };

    // === REGISTRO DE PUBLICADORES (nome normalizado ↔ UUID) ===
    const normalizeStr = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

    const publisherRegistry = useMemo(() => {
        const map = new Map<string, string>(); // nome normalizado → UUID
        publishers.forEach(p => {
            map.set(normalizeStr(p.name), p.id);
            // Alias: primeiro nome (ex: "Eliezer" → mesmo UUID)
            const firstName = normalizeStr(p.name).split(' ')[0];
            if (!map.has(firstName)) map.set(firstName, p.id);
        });
        return map;
    }, [publishers]);

    /** Resolve publisherName → UUID usando o registro em memória */
    const resolvePublisherId = (name: string): string | null => {
        if (!name) return null;
        const norm = normalizeStr(name);
        // Exato
        if (publisherRegistry.has(norm)) return publisherRegistry.get(norm)!;
        // startsWith
        for (const [key, id] of publisherRegistry.entries()) {
            if (key.startsWith(norm) || norm.startsWith(key)) return id;
        }
        // contains
        for (const [key, id] of publisherRegistry.entries()) {
            if (key.includes(norm)) return id;
        }
        return null;
    };

    const now = Date.now();
    const recentRequests = requestTimestamps.filter(t => now - t < 60000);
    const creditsRemaining = Math.max(0, MAX_REQUESTS_PER_MINUTE - recentRequests.length);
    const oldestRequest = recentRequests.length > 0 ? recentRequests[0] : null;
    const refillInSeconds = oldestRequest ? Math.ceil((oldestRequest + 60000 - now) / 1000) : 0;

    // Report rate limit to parent
    useEffect(() => {
        if (onRateLimitChange) {
            onRateLimitChange(creditsRemaining, MAX_REQUESTS_PER_MINUTE, refillInSeconds);
        }
    }, [creditsRemaining, MAX_REQUESTS_PER_MINUTE, refillInSeconds, onRateLimitChange]);

    // Action Handling State
    // Action Handling State (No longer used for pendingResult, actions are immediate)


    // v9.3: Batch removed - Agent uses existing Workbook UI



    // v9.3: Batch handlers removed - Agent delegates to generationService

    // Handle Share S-140 Action
    const handleShareS140 = async (weekId: string, viewOnly: boolean = false) => {
        try {
            setIsGeneratingImage(true);
            setShareWeekId(weekId);
            setIsViewMode(viewOnly);
            setShareModalOpen(true);
            setShareImageData(null);

            // Filter parts for the week
            console.log(`[TemporalChat] Gerando preview para ${weekId}. Total partes no contexto: ${parts.length}`);
            const weekParts = parts.filter(p => p.weekId === weekId);

            if (weekParts.length === 0) {
                console.warn(`[TemporalChat] Nenhuma parte encontrada para a semana ${weekId}`);
                alert('Nenhuma designação encontrada para esta semana no contexto atual. Use "atualizar dados" se as designações forem recentes.');
                setShareModalOpen(false);
                return;
            }

            // Prepare Data and HTML
            const weekData = await prepareS140UnifiedData(weekParts, publishers);
            const element = renderS140ToElement(weekData);

            // Append to body effectively invisible but rendered
            element.style.position = 'absolute';
            element.style.left = '-9999px';
            element.style.top = '0';
            document.body.appendChild(element);

            // Capture
            const canvas = await html2canvas(element.querySelector('.container') as HTMLElement, {
                scale: 2, // High resolution
                useCORS: true,
                backgroundColor: '#ffffff'
            });

            // Cleanup
            document.body.removeChild(element);

            // Set Data
            setShareImageData(canvas.toDataURL('image/png'));

        } catch (err) {
            console.error('Error generating S-140 image:', err);
            alert('Erro ao gerar imagem para compartilhamento.');
            setShareModalOpen(false);
        } finally {
            setIsGeneratingImage(false);
        }
    };

    // === PUBLICAR / DESPUBLICAR SEMANA (Z-API, lote desacoplado) ===
    // Envia em lote os cartões S-89 (imagem + texto-com-link) a cada publicador
    // designável (1x, idempotente) + o S-140 para Ajd SRVM + SRVM + Grupo.
    // NÃO altera status das partes. Reversível via "Despublicar".
    const handlePublishWeek = useCallback(async (weekId: string) => {
        const weekParts = parts.filter(p => p.weekId === weekId);
        if (weekParts.length === 0) {
            alert('Nenhuma designação encontrada para esta semana no contexto atual.');
            return;
        }
        const already = await isWeekPublished(weekId);
        const confirmMsg = already
            ? `A semana ${weekId} já foi publicada. Republicar reenviará os cartões pendentes. Continuar?`
            : `Publicar a semana ${weekId}? Isso enviará automaticamente, via Z-API:\n• Cartão S-89 (imagem + botões interativos) a cada publicador designável\n• S-140 para Ajudante SRVM + SRVM + Grupo`;
        if (!window.confirm(confirmMsg)) return;

        try {
            setIsGeneratingImage(true);
            const result = await publishWeek(weekId, weekParts, publishers);
            const s140 = result.s140 ? ` | S-140: ${result.s140.ok}/${result.s140.attempted}` : '';
            const status = result.status ? ` | Status: ${result.status.ok}/${result.status.attempted}` : '';
            const head = result.success ? '✅ Semana publicada' : '⚠️ Publicação concluída com falhas';
            let msg = `${head} — S-89: ${result.s89Sent} enviados, ${result.s89Skipped} já enviados, ${result.s89Failed} falhas${s140}${status}.`;
            if (result.errors.length > 0) {
                msg += '\n\nDetalhes:\n' + result.errors.slice(0, 10).map(e => `• ${e}`).join('\n');
            }
            alert(msg);
        } catch (err) {
            console.error('Erro ao publicar semana:', err);
            alert('Erro ao publicar a semana: ' + (err instanceof Error ? err.message : String(err)));
        } finally {
            setIsGeneratingImage(false);
        }
    }, [parts, publishers]);

    const handleUnpublishWeek = useCallback(async (weekId: string) => {
        const weekParts = parts.filter(p => p.weekId === weekId);
        if (!window.confirm(`Despublicar a semana ${weekId}? Isso limpará o marcador de publicação para permitir reenviar os cartões.`)) return;
        const revokeZap = window.confirm(`Deseja também APAGAR PARA TODOS no WhatsApp as mensagens enviadas para a semana ${weekId}?\n\n- OK: Apagar mensagens no WhatsApp (dentro da janela de 48h)\n- Cancelar: Apenas despublicar no sistema sem apagar do WhatsApp`);
        try {
            setIsGeneratingImage(true);
            const result = await unpublishWeek(weekId, weekParts, publishers, { revokeWhatsAppMessages: revokeZap });
            if (result.success) {
                const zapInfo = result.revokedMessages ? ` e ${result.revokedMessages} mensagem(ns) apagada(s) no WhatsApp` : '';
                alert(`✅ Semana ${weekId} despublicada (${result.clearedLogs} registro(s) de envio limpos${zapInfo}). Você já pode republicar.`);
            } else {
                alert('❌ Falha ao despublicar: ' + (result.error || 'erro desconhecido'));
            }
        } catch (err) {
            console.error('Erro ao despublicar semana:', err);
            alert('Erro ao despublicar a semana: ' + (err instanceof Error ? err.message : String(err)));
        } finally {
            setIsGeneratingImage(false);
        }
    }, [parts, publishers]);

    // ... existing useEffects ...
    // Load or create a session on mount
    useEffect(() => {
        async function init() {
            const recent = await chatHistoryService.getRecentSessions(5);
            const existing = recent.find(s => s.title === 'Temporal Chat');
            if (existing) {
                setSessionId(existing.id);
                setMessages(existing.messages);
            } else {
                const newSession = await chatHistoryService.createSession('Temporal Chat');
                setSessionId(newSession.id);
                setMessages([]);
            }
        }
        init();
    }, []);

    // Load Context Data on Mount
    useEffect(() => {
        async function loadContextData() {
            try {
                // 1. Special Events
                const events = await specialEventService.getAllEvents();
                const processedEvents: SpecialEventInput[] = events.map(e => ({
                    week: e.week,
                    templateId: e.templateId,
                    templateName: e.templateId, // Template name might need lookup, using ID for now
                    theme: e.theme,
                    responsible: e.responsible,
                    isApplied: e.isApplied,
                    observations: e.observations,
                    guidelines: e.guidelines,
                    configuration: e.configuration
                }));
                setSpecialEventsCtx(processedEvents);

                // 2. Local Needs
                const pendingNeeds = await localNeedsService.getPendingQueue();
                setLocalNeedsCtx(pendingNeeds.map(ln => ({
                    theme: ln.theme,
                    assigneeName: ln.assigneeName,
                    orderPosition: ln.orderPosition,
                    targetWeek: ln.targetWeek,
                    assignedToPartId: ln.assignedToPartId,
                })));

            } catch (err) {
                console.error('Error loading chat context data:', err);
            }
        }
        loadContextData();
    }, []);

    // Scroll to bottom when messages change
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    // Scroll to bottom when the chat column becomes visible (mobile snap-scroll
    // entre colunas, ou retorno ao tab "agent" no desktop).
    useEffect(() => {
        const root = chatRootRef.current;
        if (!root || typeof IntersectionObserver === 'undefined') return;
        const observer = new IntersectionObserver((entries) => {
            for (const entry of entries) {
                if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
                    requestAnimationFrame(() => {
                        messagesEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
                    });
                }
            }
        }, { threshold: [0.5] });
        observer.observe(root);
        return () => observer.disconnect();
    }, []);

    // Timer to update UI for local rate limit (every second)
    useEffect(() => {
        if (requestTimestamps.length === 0) return;

        const timer = setInterval(() => {
            // Force re-render to update 'refillInSeconds'
            setRequestTimestamps(prev => prev.filter(t => Date.now() - t < 60000));
        }, 1000);
        return () => clearInterval(timer);
    }, [requestTimestamps]);

    // Countdown timer for API rate limiting error
    useEffect(() => {
        if (rateLimitCountdown <= 0) return;

        const timer = setInterval(() => {
            setRateLimitCountdown(prev => {
                if (prev <= 1) {
                    clearInterval(timer);
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);

        return () => clearInterval(timer);
    }, [rateLimitCountdown]);

    // === TTS (Text-to-Speech) ===
    const speakText = (text: string) => {
        if (!window.speechSynthesis) return;

        // Cancelar qualquer fala em andamento
        window.speechSynthesis.cancel();

        // Limpar markdown, emojis e caracteres especiais para leitura mais natural
        const cleanText = text
            .replace(/[#*_~`>|]/g, '')             // Remove markdown
            .replace(/\[.*?\]\(.*?\)/g, '')         // Remove links markdown
            .replace(/[\u{1F600}-\u{1F64F}]/gu, '') // Remove emojis faces
            .replace(/[\u{1F300}-\u{1F5FF}]/gu, '') // Remove emojis symbols
            .replace(/[\u{1F680}-\u{1F6FF}]/gu, '') // Remove emojis transport
            .replace(/[\u{1F900}-\u{1F9FF}]/gu, '') // Remove emojis supplemental
            .replace(/[\u{2600}-\u{26FF}]/gu, '')   // Remove misc symbols
            .replace(/[\u{2700}-\u{27BF}]/gu, '')   // Remove dingbats
            .replace(/\n+/g, '. ')                  // Newlines → pausas
            .replace(/\s+/g, ' ')                   // Normalizar espaços
            .trim();

        if (!cleanText) return;

        // Limitar para evitar leituras muito longas (máx ~500 chars)
        // Cortar no último ponto/sentença antes do limite
        let truncated = cleanText;
        if (cleanText.length > 500) {
            const cut = cleanText.substring(0, 500);
            const lastSentence = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('!'), cut.lastIndexOf('?'));
            truncated = lastSentence > 100 ? cut.substring(0, lastSentence + 1) : cut + '.';
        }

        const utterance = new SpeechSynthesisUtterance(truncated);
        utterance.lang = 'pt-BR';
        utterance.rate = 1.1;      // Ligeiramente mais rápido
        utterance.pitch = 1.0;
        utterance.volume = 1.0;

        // Tentar encontrar uma voz pt-BR
        const voices = window.speechSynthesis.getVoices();
        const ptBrVoice = voices.find(v => v.lang === 'pt-BR') || voices.find(v => v.lang.startsWith('pt'));
        if (ptBrVoice) utterance.voice = ptBrVoice;

        window.speechSynthesis.speak(utterance);
    };

    // ─────────────────────────────────────────────────────────────────────────
    // DETECÇÃO DE INTENÇÃO DETERMINÍSTICA (CLIENT-SIDE, PRE-LLM)
    // 2026-05-24 anti-hallucination defense in-depth:
    // Quando o usuário digita padrões inequívocos de consulta, executa a
    // action determinística DIRETAMENTE, sem chamar LLM. Isso garante zero
    // alucinação mesmo se o provider AI falhar / cair em modelo fraco.
    // ─────────────────────────────────────────────────────────────────────────
    const detectDeterministicQueryIntent = (text: string): AgentAction | null => {
        const t = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
        if (!t || t.length < 4) return null;

        // GUARD ANALÍTICO: se a pergunta tem sinais de agregação/ranking/participação,
        // delega ao L0 Router em askAgent (que monta QUERY_ANALYTICS). Senão, esse
        // fast-path captura "liste irmãs" → QUERY_PUBLISHER_LIST e perde a análise.
        const analyticsMarkers = [
            'ranking', 'rankear', 'ranquear',
            'ordene', 'ordenar', 'ordena', 'ordenadas', 'ordenados',
            'crescente', 'decrescente',
            'participacao', 'participacoes', 'participaram', 'participou',
            'compare', 'comparar', 'comparacao',
            'menos que', 'mais que', 'acima da media', 'abaixo da media',
            'zeraram', 'nunca participaram', 'posicao de', 'posicao da', 'posicao do',
            'menor participacao', 'maior participacao',
            'menos participacao', 'mais participacao',
            'top '
        ];
        // EXCEÇÃO (2026-06-01): "participações de/da/do <publicador>" é uma LISTAGEM
        // por-pessoa (QUERY_PUBLISHER_ASSIGNMENTS determinística), NÃO uma análise
        // agregada. Sem esta exceção a palavra "participações" derrubava a consulta
        // no LLM, que alucinava datas/scores (ex.: Ajudante em 08/06 e Score 2.400).
        const hasResolvablePublisher = publishers.some(p => {
            const pNorm = p.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            if (t.includes(pNorm)) return true;
            const first = pNorm.split(' ')[0];
            return first.length >= 4 && new RegExp(`\\b${first}\\b`).test(t);
        });
        const isPerPublisherParticipation =
            /participac\w*/.test(t) &&
            /\b(de|da|do)\s+/.test(t) &&
            !/(ranking|rankear|ranquear|orden|crescente|decrescente|compar|\bmedia\b|menos que|mais que|menor|maior|quantas vezes|quantos|quantas|top |todas as|todos os|liste as irmas|liste os irmaos|posicao)/.test(t) &&
            hasResolvablePublisher;
        if (!isPerPublisherParticipation && analyticsMarkers.some(m => t.includes(m))) {
            console.log('[TemporalChat] Fast-path SKIP (sinal analítico) →', t);
            return null;
        }

        const normName = (s: string) => s.trim().replace(/\s+/g, ' ');

        // Tenta resolver um nome de publicador no texto (substring match)
        const findPublisherInText = (txt: string): string | null => {
            const txtNorm = txt.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            // Match publishers cujo nome (ou primeiro+sobrenome) aparecem no texto
            let best: { name: string; score: number } | null = null;
            for (const p of publishers) {
                const pNorm = p.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                if (txtNorm.includes(pNorm)) {
                    if (!best || pNorm.length > best.score) best = { name: p.name, score: pNorm.length };
                    continue;
                }
                // Try first name
                const first = pNorm.split(' ')[0];
                if (first.length >= 4 && new RegExp(`\\b${first}\\b`).test(txtNorm)) {
                    if (!best || first.length > best.score) best = { name: p.name, score: first.length };
                }
            }
            return best ? normName(best.name) : null;
        };

        // QUERY_PUBLISHER_ASSIGNMENTS — "designações de X", "partes de X", "onde X está"
        if (/(designac\w*|partes|atribuic\w*|participac\w*)\s+(de|da|do)\s+\w+/.test(t) ||
            /onde\s+\w+\s+(esta|estao)/.test(t) ||
            /em\s+que\s+partes?\s+\w+/.test(t)) {
            const publisherName = findPublisherInText(text);
            if (publisherName) {
                return {
                    type: 'QUERY_PUBLISHER_ASSIGNMENTS',
                    params: { publisherName },
                    description: `Listando designações de ${publisherName}...`
                };
            }
        }

        // QUERY_PUBLISHER_PROFILE — "perfil de X", "dados de X", "me fale sobre X"
        if (/(perfil|dados|informacoes|me\s+fale|me\s+conta)\s+(de|da|do|sobre|a respeito de)\s+\w+/.test(t)) {
            const publisherName = findPublisherInText(text);
            if (publisherName) {
                return {
                    type: 'QUERY_PUBLISHER_PROFILE',
                    params: { publisherName },
                    description: `Consultando perfil de ${publisherName}...`
                };
            }
        }

        // QUERY_COOLDOWN_STATUS — "X em cooldown", "X bloqueado"
        if (/(cooldown|bloqueado|intervalo|esta\s+livre)/.test(t)) {
            const publisherName = findPublisherInText(text);
            if (publisherName) {
                return {
                    type: 'QUERY_COOLDOWN_STATUS',
                    params: { publisherName, weekId: currentWeekId },
                    description: `Verificando cooldown de ${publisherName}...`
                };
            }
        }

        // QUERY_LAST_PARTICIPATION — "última participação de X", "quando X participou"
        if (/(ultima\s+(participacao|vez)|quando\s+\w+\s+participou|h[aá]\s+quanto\s+tempo)/.test(t)) {
            const publisherName = findPublisherInText(text);
            if (publisherName) {
                return {
                    type: 'QUERY_LAST_PARTICIPATION',
                    params: { publisherName },
                    description: `Consultando última participação de ${publisherName}...`
                };
            }
        }

        // QUERY_VACANT_PARTS — "partes vagas/pendentes", "o que falta designar"
        if (/(partes?\s+(vag\w+|pendent\w+|sem\s+designad\w+))|(o\s+que\s+falta\s+designar)/.test(t)) {
            return {
                type: 'QUERY_VACANT_PARTS',
                params: currentWeekId ? { weekId: currentWeekId } : {},
                description: 'Listando partes pendentes...'
            };
        }

        // QUERY_PENDING_WEEKS — "semanas pendentes", "ciclo pendente"
        if (/(semanas?\s+(pendent\w+|com\s+vagas))|(falta\s+designar\s+no\s+ciclo)/.test(t)) {
            return {
                type: 'QUERY_PENDING_WEEKS',
                params: {},
                description: 'Verificando semanas pendentes...'
            };
        }

        // QUERY_PUBLISHER_LIST — "liste anciãos", "lista de servos", "publicadores inativos"
        const listMatchers: Array<{ rx: RegExp; filter: string; label: string }> = [
            { rx: /(liste|lista|mostre|quem\s+sao)\s+(os\s+)?ancia?o?s?\b/, filter: 'elder', label: 'anciãos' },
            { rx: /(liste|lista|mostre|quem\s+sao)\s+(os\s+)?servos?(\s+ministeria\w+)?/, filter: 'ministerial_servant', label: 'servos ministeriais' },
            { rx: /(publicador\w*|irma\w*)\s+inativ\w+/, filter: 'inactive', label: 'inativos' },
            { rx: /(publicador\w*|irma\w*)\s+(sem\s+telefone|sem\s+contato)/, filter: 'no_phone', label: 'sem telefone' },
            { rx: /(liste|lista|mostre)\s+(as\s+)?irmas?\b/, filter: 'female', label: 'irmãs' },
            { rx: /(liste|lista|mostre)\s+(os\s+)?irmaos\b/, filter: 'male', label: 'irmãos' },
            { rx: /(publicador\w*|irma\w*)\s+(nao|n[aã]o)\s+batiz\w+/, filter: 'unbaptized', label: 'não batizados' },
            { rx: /(publicador\w*|irma\w*)\s+inapt\w+/, filter: 'unqualified', label: 'inaptos' },
        ];
        for (const { rx, filter, label } of listMatchers) {
            if (rx.test(t)) {
                return {
                    type: 'QUERY_PUBLISHER_LIST',
                    params: { filter },
                    description: `Listando publicadores (${label})...`
                };
            }
        }

        return null;
    };

    // Closed adapter: only the already implemented UI1 operations below can
    // be selected from a literal entity. No write or external inference.
    const subjectModals: Partial<Record<StaticSubject, AgentModalName>> = {
        workbook: 'workbook', events: 'events', 'local-needs': 'local_needs',
        territories: 'territories', 'profile-links': 'profile_links',
        'workbook-import': 'workbook_import',
    };

    const resolveSubjectForUi = (text: string) => {
        const gate = createPermissionGate(getPermissions());
        const scope = gate.getPublisherScope();
        const visible = new Set(filterAndRedactPublishers(publishers, scope).map(p => p.id));
        const result = resolveLiteralSubject({ text, currentWeekId, publishers, parts,
            visiblePublisherIds: visible, includeAliases: scope.canSeeSensitiveData });
        const hasWeek = !!currentWeekId && parts.some(p => p.weekId === currentWeekId);
        const targets = result.targets.filter(target => {
            if (target.kind === 'publisher') return gate.canAgentAction('QUERY_PUBLISHER_PROFILE');
            if (target.kind === 'part') return !!onPartFocus && gate.canAgentAction('QUERY_WEEK_ASSIGNMENTS');
            const modal = subjectModals[target.key];
            if (modal) return !!onAction && gate.canAgentAction('SHOW_MODAL') && canOpenAgentModal(gate, modal).allowed;
            switch (target.key) {
                case 'publisher-list': return gate.canAgentAction('QUERY_PUBLISHER_LIST');
                case 's140': return hasWeek && gate.canAgentAction('VIEW_S140');
                case 'week-assignments': return hasWeek && gate.canAgentAction('QUERY_WEEK_ASSIGNMENTS');
                case 'vacant-parts': return hasWeek && gate.canAgentAction('QUERY_VACANT_PARTS');
                case 'my-assignments': return !!onOpenMyAssignments;
                case 'monthly-reports': return gate.canViewTab('monthly-reports');
                default: return false;
            }
        });
        return {...result, targets};
    };

    const appendLocalSubjectMessage = async (content: string) => {
        if (!sessionId) return;
        const msg: ChatMessage = { role: 'assistant', content, timestamp: new Date(),
            weekId: currentWeekId, modelUsed: 'deterministic/local' };
        try { await chatHistoryService.addMessage(sessionId, msg); }
        catch { console.warn('[TemporalChat] Histórico local indisponível.'); }
        setMessages(prev => [...prev, msg]);
        onModelChange?.('deterministic/local');
    };

    const executeSubject = async (target: SubjectTarget) => {
        if (target.kind === 'part') {
            onPartFocus?.(target.key);
            await appendLocalSubjectMessage(target.label + ' em foco. Nenhuma alteração realizada.');
            return;
        }
        if (target.kind === 'static' && target.key === 'my-assignments') {
            onOpenMyAssignments?.();
            await appendLocalSubjectMessage('Abrindo minhas designações. Nenhuma mensagem enviada.');
            return;
        }
        if (target.kind === 'static' && target.key === 'monthly-reports') {
            await appendLocalSubjectMessage('O relatório S-4 está na aba Relatório Mensal, opção Novo (S-4). Nenhum relatório enviado.');
            return;
        }
        let action: AgentAction | undefined;
        if (target.kind === 'publisher') {
            setExplicitPublisherId(target.key);
            action = { type: 'QUERY_PUBLISHER_PROFILE', params: { publisherId: target.key }, description: target.label };
        } else {
            const modal = subjectModals[target.key];
            if (modal) action = { type: 'SHOW_MODAL', params: { modal }, description: target.label };
            else if (target.key === 'publisher-list') action = { type: 'QUERY_PUBLISHER_LIST', params: {}, description: target.label };
            else if (target.key === 'week-assignments') action = { type: 'QUERY_WEEK_ASSIGNMENTS', params: {weekId: currentWeekId}, description: target.label };
            else if (target.key === 'vacant-parts') action = { type: 'QUERY_VACANT_PARTS', params: {weekId: currentWeekId}, description: target.label };
            else if (target.key === 's140') action = { type: 'VIEW_S140', params: {weekId: currentWeekId}, description: target.label };
        }
        if (!action) { await appendLocalSubjectMessage('Não há uma operação disponível para este assunto nesta aba.'); return; }
        try {
            const result = await agentActionService.executeAction(action, parts, publishers, historyRecords, currentWeekId);
            if (result.success && action.type === 'SHOW_MODAL') onAction?.(result);
            if (result.success && action.type === 'VIEW_S140' && currentWeekId) await handleShareS140(currentWeekId, true);
            // These actions are read/open only; do not force parent reload.
            await appendLocalSubjectMessage(result.success ? result.message : 'Não foi possível consultar ou abrir este assunto. Confira os dados e permissões.');
        } catch {
            await appendLocalSubjectMessage('Não foi possível consultar ou abrir este assunto. Nenhuma ação de escrita foi iniciada.');
        }
    };

    const chooseSubject = async (target: SubjectTarget) => {
        if (!pendingSubject || sendInFlight.current || isLoading) return;
        sendInFlight.current = true;
        setIsLoading(true);
        try {
            const current = resolveSubjectForUi(pendingSubject.text);
            const valid = pendingSubject.weekId === currentWeekId && !current.needsMoreDetail && current.targets.find(t => t.kind === target.kind && t.key === target.key && t.label === target.label);
            setPendingSubject(null);
            if (!valid) {
                await appendLocalSubjectMessage('O contexto ou as permissões mudaram. Digite o assunto novamente.');
                return;
            }
            await executeSubject(valid);
        } finally {
            sendInFlight.current = false;
            setIsLoading(false);
        }
    };

    const sendMessage = async (overrideInput?: string, audioData?: { mimeType: string, data: string }) => {
        // Safety check: Ensure overrideInput is a string and not a PointerEvent or other object
        const finalOverride = typeof overrideInput === 'string' ? overrideInput : undefined;
        const textToSend = finalOverride || inputRef.current?.value?.trim() || input.trim();

        // Return only if no text AND no audio is present
        if ((!textToSend && !audioData) || !sessionId || isLoading || sendInFlight.current) return;
        if (pendingSubject && !audioData) {
            const option = /^(?:op(?:ção|cao)\s+)?(\d+)$/i.exec(textToSend.trim());
            if (option) {
                const target = pendingSubject.targets[Number(option[1])-1];
                if (target) await chooseSubject(target);
                else await appendLocalSubjectMessage('Selecione uma das opções disponíveis.');
                if (!overrideInput) setInput('');
                return;
            }
            setPendingSubject(null);
            if (/^(cancelar|nenhuma)$/i.test(textToSend.trim())) {
                await appendLocalSubjectMessage('Escolha cancelada. Nenhuma ação realizada.');
                if (!overrideInput) setInput('');
                return;
            }
        }
        setExplicitPublisherId(undefined);
        // React state alone does not protect the gap before a render/await.
        sendInFlight.current = true;
        setIsLoading(true);
        try {

            if (textToSend) {
                setLastUserPrompt(textToSend);
                setActiveTopic(inferTopicFromText(textToSend));
            }
            setInteractionStage('Processando');

            const isPureAudio = audioData && !textToSend;

            // Para texto normal, mostrar mensagem do usuário imediatamente
            if (!isPureAudio) {
                const userMsg: ChatMessage = {
                    role: 'user',
                    content: textToSend,
                    timestamp: new Date(),
                    weekId: currentWeekId,
                };
                await chatHistoryService.addMessage(sessionId, userMsg);
                setMessages(prev => [...prev, userMsg]);

                // ─────────────────────────────────────────────────────────────────
                // FAST-PATH: detecção determinística pré-LLM (anti-alucinação)
                // Se o texto bate em padrão inequívoco de consulta, executa a
                // action direto sem chamar IA. Resposta instantânea + zero alucinação.
                // ─────────────────────────────────────────────────────────────────
                const s89Command = parseS89ModalCommand(textToSend, currentWeekId);
                if (s89Command) {
                    const weekId = s89Command.weekId;
                    const allowed = canSendZap && !!weekId && !s89Command.error && parts.some(p => p.weekId === weekId) && !!onAction;
                    const content = !canSendZap ? 'Acesso à ferramenta S-89 não autorizado.'
                        : s89Command.error || (!allowed ? 'Os dados da semana ainda não estão disponíveis. Atualize e tente novamente. Nenhuma mensagem foi enviada.' : 'Abrindo o modal S-89. Nenhuma mensagem foi enviada.');
                    const assistantMsg: ChatMessage = { role: 'assistant', content, timestamp: new Date(), weekId, modelUsed: 'deterministic/local' };
                    await chatHistoryService.addMessage(sessionId, assistantMsg);
                    setMessages(prev => [...prev, assistantMsg]);
                    if (allowed) onAction?.({ success: true, message: content, data: { weekId, openModal: true }, actionType: 'SEND_S89' });
                    onModelChange?.('deterministic/local');
                    if (!overrideInput) { setInputRaw(''); if (inputRef.current) inputRef.current.value = ''; }
                    setIsLoading(false);
                    setInteractionStage(null);
                    return;
                }
                const subject = !audioData ? resolveSubjectForUi(textToSend) : null;
                if (subject?.recognized) {
                    // Clear implicit fuzzy focus while the user is choosing.
                    setExplicitPublisherId(null);
                    if (subject.needsMoreDetail) {
                        await appendLocalSubjectMessage('Há correspondências indistinguíveis. Informe um nome ou parte mais específico, pela ficha ou apostila.');
                    } else if (!subject.targets.length) {
                        await appendLocalSubjectMessage('Não há correspondência disponível no contexto e nas permissões atuais. Confira a semana ou o cadastro.');
                    } else if (subject.targets.length === 1) {
                        await executeSubject(subject.targets[0]);
                    } else {
                        setPendingSubject({text:textToSend, weekId: currentWeekId, targets:subject.targets});
                        await appendLocalSubjectMessage('Qual dessas opções corresponde ao que você deseja consultar?');
                    }
                    if (!overrideInput) setInput('');
                    setInteractionStage(null);
                    return;
                }
                const deterministicAction = detectDeterministicQueryIntent(textToSend);
                if (deterministicAction) {
                    console.log('[TemporalChat] Fast-path determinístico:', deterministicAction.type);
                    try {
                        const history = partsToHistoryRecords(parts);
                        const result = await agentActionService.executeAction(
                            deterministicAction, parts, publishers, history, currentWeekId
                        );
                        const isQueryAction = result.actionType?.startsWith('QUERY_');
                        const feedbackContent = result.success
                            ? (isQueryAction ? result.message : `✅ ${result.message}`)
                            : `⚠️ ${result.message}`;
                        const assistantMsg: ChatMessage = {
                            role: 'assistant',
                            content: feedbackContent,
                            timestamp: new Date(),
                            weekId: currentWeekId,
                            modelUsed: 'deterministic/local',
                        };
                        await chatHistoryService.addMessage(sessionId, assistantMsg);
                        setMessages(prev => [...prev, assistantMsg]);
                        if (result.success && onAction) onAction(result);
                        if (result.success && onModelChange) onModelChange('deterministic/local');
                        setIsLoading(false);
                        setInteractionStage(null);
                        return;
                    } catch (e) {
                        console.warn('[TemporalChat] Fast-path falhou, caindo para LLM:', e);
                        // continua para fluxo LLM normal
                    }
                }
            } else {
                // Para áudio puro: mostrar indicador temporário e logar no audit_log
                const tempMsg: ChatMessage = {
                    role: 'user',
                    content: '🎤 Processando comando de voz...',
                    timestamp: new Date(),
                };
                setMessages(prev => [...prev, tempMsg]);

                // Logar silenciosamente no audit_log
                try {
                    await supabase.from('audit_log').insert([{
                        operation: 'AGENT_VOICE_INPUT',
                        table_name: 'temporal_chat',
                        user_id: null,
                        old_data: null,
                        new_data: {
                            mimeType: audioData.mimeType,
                            dataLength: audioData.data.length,
                            timestamp: new Date().toISOString()
                        }
                    }]);
                } catch (err) {
                    console.warn('[TemporalChat] Failed to log audio input to audit_log:', err);
                }
            }

            if (!overrideInput) {
                setInputRaw('');
                if (inputRef.current) inputRef.current.value = '';
            }
            // Check if agent is configured
            if (!isAgentConfigured()) {
                const errorMsg: ChatMessage = {
                    role: 'assistant',
                    content: '⚠️ Serviço de IA indisponível no momento. Tente novamente em instantes.',
                    timestamp: new Date(),
                };
                await chatHistoryService.addMessage(sessionId, errorMsg);
                setMessages(prev => [...prev, errorMsg]);
                return;
            }

            // Track request Locally
            setRequestTimestamps(prev => [...prev, Date.now()]);

            // Call the agent
            const response = await askAgent(
                isPureAudio ? '' : textToSend,
                publishers,
                parts,
                historyRecords, // Passar histórico completo injetado
                messages, // chatHistory (mensagens já carregam weekId no momento da criação)
                accessLevel, // accessLevel
                specialEventsCtx, // specialEvents
                localNeedsCtx, // localNeeds
                currentWeekId, // FOCUS WEEK ID provided by Parent (WorkbookManager)
                audioData, // 👈 Injecting Multimodal Audio Base64
                focusedPartId || undefined
            );

            // Strip JSON action blocks for clean LN display, and remove any leaked UUIDs.
            // 2026-05-26: Defesa em profundidade — o servidor (api/chat.ts) já canoniza
            // JSON bare → fenced via sanitizeGeminiPayload. Aqui ainda fazemos varredura
            // bare como backstop (cache pré-fix, futuros endpoints sem sanitizer).
            const stripJsonBlocks = (text: string) => {
                // 1) Remove fenced ```json ... ``` blocks
                let noJson = text.replace(/```json[\s\S]*?```/gi, '');

                // 2) Backstop: remove qualquer objeto JSON bare com "type" (assinatura de action)
                const removeBareActionObjects = (input: string): string => {
                    let out = input;
                    let i = 0;
                    while (i < out.length) {
                        if (out[i] !== '{') { i++; continue; }
                        let braceCount = 0;
                        let inString = false;
                        let escape = false;
                        let endIdx = -1;
                        for (let j = i; j < out.length; j++) {
                            const ch = out[j];
                            if (escape) { escape = false; continue; }
                            if (ch === '\\') { escape = true; continue; }
                            if (ch === '"') inString = !inString;
                            if (!inString) {
                                if (ch === '{') braceCount++;
                                else if (ch === '}') {
                                    braceCount--;
                                    if (braceCount === 0) { endIdx = j; break; }
                                }
                            }
                        }
                        if (endIdx === -1) { i++; continue; }
                        const candidate = out.substring(i, endIdx + 1);
                        try {
                            const parsed = JSON.parse(candidate);
                            if (parsed && typeof parsed === 'object' && typeof (parsed as { type?: unknown }).type === 'string') {
                                out = out.substring(0, i) + out.substring(endIdx + 1);
                                continue; // não incrementa i; vê se há mais
                            }
                        } catch { /* não é JSON, segue */ }
                        i++;
                    }
                    return out;
                };
                noJson = removeBareActionObjects(noJson);

                // 3) Remove UUIDs leaked
                const uuidRegex = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
                const noUuid = noJson.replace(/\[?ID:\s*[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\]?/gi, '').replace(uuidRegex, '');
                return noUuid.replace(/\n{3,}/g, '\n\n').trim();
            };

            // Never render a transport stack. A failed request has no
            // executable actions and is never automatically retried.
            let rawContent = response.success ? response.message
                : agentFailureMessage(response.error) + ' Nenhuma ação do agente foi executada nesta solicitação.';

            // === TRANSCRIÇÃO: Extrair texto falado pelo usuário ===
            let transcribedText: string | null = null;
            if (isPureAudio && response.success) {
                const transcriptionMatch = rawContent.match(/\[TRANSCRIÇÃO:\s*(.*?)\]/i);
                if (transcriptionMatch) {
                    transcribedText = transcriptionMatch[1].trim();
                    // Remover a tag de transcrição da resposta do agente
                    rawContent = rawContent.replace(/\[TRANSCRIÇÃO:\s*.*?\]\s*/i, '').trim();
                }
            }

            // Se temos transcrição, substituir a mensagem temporária do usuário
            if (isPureAudio && transcribedText) {
                const realUserMsg: ChatMessage = {
                    role: 'user',
                    content: `🎤 ${transcribedText}`,
                    timestamp: new Date(),
                    weekId: currentWeekId,
                };
                // Substituir a msg temporária "Processando..." pela transcrição real
                setMessages(prev => {
                    const updated = [...prev];
                    // Encontrar a última mensagem do user com "Processando..."
                    for (let i = updated.length - 1; i >= 0; i--) {
                        if (updated[i].role === 'user' && updated[i].content.includes('Processando comando de voz')) {
                            updated[i] = realUserMsg;
                            break;
                        }
                    }
                    return updated;
                });
                await chatHistoryService.addMessage(sessionId, realUserMsg);
            } else if (isPureAudio) {
                // Sem transcrição — manter o indicador com texto genérico
                const fallbackMsg: ChatMessage = {
                    role: 'user',
                    content: '🎤 (comando de voz)',
                    timestamp: new Date(),
                    weekId: currentWeekId,
                };
                setMessages(prev => {
                    const updated = [...prev];
                    for (let i = updated.length - 1; i >= 0; i--) {
                        if (updated[i].role === 'user' && updated[i].content.includes('Processando comando de voz')) {
                            updated[i] = fallbackMsg;
                            break;
                        }
                    }
                    return updated;
                });
                await chatHistoryService.addMessage(sessionId, fallbackMsg);
            }

            const cleanedContent = stripJsonBlocks(rawContent);
            const actionTypes = response.success ? (response.actions?.length ? response.actions : response.action ? [response.action] : []).map(action => action.type) : [];
            setInteractionStage(inferStageFromActions(actionTypes));

            if (cleanedContent.trim() !== '') {
                const agentMsg: ChatMessage = {
                    role: 'assistant',
                    content: cleanedContent,
                    timestamp: new Date(),
                    weekId: currentWeekId,
                };

                await chatHistoryService.addMessage(sessionId, agentMsg);
                setMessages(prev => [...prev, agentMsg]);

                // === TTS: Falar a resposta se o input foi de voz ===
                if (isPureAudio && response.success) {
                    speakText(cleanedContent);
                }
            }

            if (!response.success) {
                setInteractionStage('Erro');
                // Restore only the text supplied by the user, and never replay
                // the command or an action automatically.
                if (!overrideInput && !isPureAudio) setInput(textToSend);
                return;
            }

            if (response.isFallback) {
                console.warn('[TemporalChat] Smart Fallback activated (System alert suppressed in UI)');
            }

            // Fallback: if LLM explicitly says "navegando para semana YYYY-MM-DD" but
            // returned no NAVIGATE_WEEK action (e.g. pure text response), still navigate.
            // NOTE: narrow regex to avoid false-triggers on any date mentioned in query
            // results (e.g. "última participação: 2026-04-07" would wrongly navigate).
            if (response.success && onNavigateToWeek) {
                const navMatch = response.message.match(/[Nn]aveg\w+\s+para\s+semana\s+(\d{4}-\d{2}-\d{2})/);
                if (navMatch) {
                    console.log('[TemporalChat] Nav-fallback: navigating to week:', navMatch[1]);
                    onNavigateToWeek(navMatch[1]);
                }
            }

            // Notify parent about model used
            if (response.success && response.modelUsed && onModelChange) {
                onModelChange(response.modelUsed);
            }

            // Handle Actions if present (MULTI-ACTION SUPPORT)
            const actionsToRun = response.actions?.length > 0 ? response.actions : (response.action ? [response.action] : []);

            // === PRE-RESOLUÇÃO DE PUBLISHER UUID ===
            // Para cada ASSIGN_PART sem publisherId, injeta o UUID via registry
            const resolvedActions = actionsToRun.map(action => {
                if ((action.type === 'ASSIGN_PART' || action.type === 'SIMULATE_ASSIGNMENT') &&
                    action.params.publisherName && !action.params.publisherId) {
                    const resolvedId = resolvePublisherId(action.params.publisherName);
                    if (resolvedId) {
                        console.log(`[TemporalChat] Resolveu '${action.params.publisherName}' → UUID ${resolvedId}`);
                        return { ...action, params: { ...action.params, publisherId: resolvedId } };
                    }
                }
                return action;
            });

            if (response.success && resolvedActions.length > 0) {
                console.log(`[TemporalChat] Executing ${resolvedActions.length} action(s):`, resolvedActions.map(a => a.type));

                // SPECIAL HANDLER FOR S-140 (VIEW or SHARE) — only first S-140 action runs
                const s140Action = resolvedActions.find(a => a.type === 'SHARE_S140_WHATSAPP' || a.type === 'VIEW_S140');
                if (s140Action) {
                    const weekId = s140Action.params.weekId;
                    const isViewOnly = s140Action.type === 'VIEW_S140';
                    if (weekId) handleShareS140(weekId, isViewOnly);
                    const actionLabel = isViewOnly ? 'Visualizando' : 'Abrindo painel de compartilhamento';
                    const systemMsg: ChatMessage = {
                        role: 'assistant',
                        content: `[S-140] ${actionLabel} para semana ${weekId}...`,
                        timestamp: new Date(),
                    };
                    await chatHistoryService.addMessage(sessionId, systemMsg);
                    setMessages(prev => [...prev, systemMsg]);
                    return;
                }

                // ATOMICIDADE: Colapsar remove + assign no mesmo partId em assign único
                // Evita que a parte fique sem designação se a 2ª ação falhar
                const collapsedActions = resolvedActions.reduce<AgentAction[]>((acc, action, idx) => {
                    if (
                        action.type === 'ASSIGN_PART' &&
                        (action.params?.publisherName === null || action.params?.publisherName === undefined || action.params?.publisherName === '')
                    ) {
                        const next = resolvedActions[idx + 1];
                        if (next?.type === 'ASSIGN_PART' && next.params?.partId === action.params?.partId && next.params?.publisherName) {
                            // Próxima ação designa o mesmo part → pular o remove
                            return acc;
                        }
                    }
                    acc.push(action);
                    return acc;
                }, []);

                // EXECUTE ALL ACTIONS SEQUENTIALLY
                const history = partsToHistoryRecords(parts);
                const results: ActionResult[] = [];

                for (const action of collapsedActions) {
                    const result = await agentActionService.executeAction(action, parts, publishers, history, currentWeekId);
                    results.push(result);

                    // Notify parent on success (e.g. to refresh workbook data)
                    if (result.success && onAction) onAction(result);

                    // Auto-navigate on GENERATE_WEEK / NAVIGATE_WEEK
                    if (result.success && result.actionType === 'GENERATE_WEEK' && result.data?.generatedWeeks?.[0] && onNavigateToWeek) {
                        onNavigateToWeek(result.data.generatedWeeks[0]);
                    }
                    if (result.success && result.actionType === 'NAVIGATE_WEEK' && result.data?.weekId && onNavigateToWeek) {
                        onNavigateToWeek(result.data.weekId);
                    }
                    // Sync painel direito: foca a parte trabalhada pelo agente
                    if (result.success && (result.actionType === 'ASSIGN_PART' || result.actionType === 'CHECK_SCORE' || result.actionType === 'EXPLAIN_PART') && result.data?.partId && onPartFocus) {
                        onPartFocus(result.data.partId);
                    }
                }

                // Build consolidated feedback message
                const successCount = results.filter(r => r.success).length;
                const failCount = results.length - successCount;

                let feedbackContent: string;
                if (results.length === 1) {
                    // Single action: show result directly
                    const r = results[0];
                    const isQueryAction = r.actionType?.startsWith('QUERY_');
                    feedbackContent = r.success
                        ? (r.actionType === 'CHECK_SCORE' || r.actionType === 'EXPLAIN_PART' || isQueryAction ? r.message : `✅ ${r.message}`)
                        : `⚠️ Não foi possível realizar a ação: ${r.message}`;
                } else {
                    // Multiple actions: show summary + details
                    const lines = [`✅ ${successCount} de ${results.length} ações executadas${failCount > 0 ? ` (${failCount} falharam)` : ''}:`];
                    results.forEach((r, i) => {
                        const icon = r.success ? '✅' : '❌';
                        lines.push(`${icon} ${actionsToRun[i].description || actionsToRun[i].type}: ${r.message}`);
                    });
                    feedbackContent = lines.join('\n');
                }

                // === FEEDBACK PROATIVO: partes pendentes na semana em foco ===
                const hasAssignActions = resolvedActions.some(a =>
                    a.type === 'ASSIGN_PART' || a.type === 'GENERATE_WEEK' || a.type === 'CLEAR_WEEK'
                );
                if (hasAssignActions && currentWeekId) {
                    const weekParts = parts.filter(p => p.weekId === currentWeekId);

                    // Verificamos o resultado (actionType real retornado)
                    const gotCleared = results.some(r => r.success && r.actionType === 'CLEAR_WEEK');
                    const gotGenerated = results.some(r => r.success && r.actionType === 'GENERATE_WEEK');

                    let pendingCount = 0;

                    if (gotCleared) {
                        // Se limpou a semana inteira, TUDO está pendente
                        pendingCount = weekParts.length;
                    } else if (gotGenerated) {
                        // Se mandou AUTO-GERAR, dependemos do banco (o optimistic state pode falhar), 
                        // então contamos o que sobrou no optimistic state ou evitamos afirmar que tudo está vazio
                        // O ideal: gerar semana retorna dados atualizados, mas como é complexo, 
                        // verificamos se sobrou algo "não designado" no estado atual ignorando a ação. 
                        // (Na verdade, GENERATE preenche quase tudo, CLEAR esvazia).
                        // Para simplificar, não cravamos "faltam X" logo após um auto-generate, pois a API já avisa "32 designações geradas".
                        pendingCount = -1; // Flag para pular a contagem exata no feedback do chat

                        // Busca no history de results se o backend avisou quantas sobraram (ex: result message "Restam X")
                        const genResult = results.find(r => r.actionType === 'GENERATE_WEEK');
                        if (genResult && genResult.message.includes('Restam')) {
                            // Não precisamos injetar, a mensagem original já tem.
                        }
                    } else {
                        // Math padrão para ASSIGN_PART individual
                        const assignedInThisBatch = results.filter(r => r.success && r.actionType === 'ASSIGN_PART' && r.data?.assignedTo).length;
                        const removedInThisBatch = results.filter(r => r.success && r.actionType === 'ASSIGN_PART' && !r.data?.assignedTo).length;
                        const currentPending = weekParts.filter(p => !p.resolvedPublisherName).length - assignedInThisBatch + removedInThisBatch;
                        pendingCount = Math.max(0, currentPending);
                    }

                    if (pendingCount > 0) {
                        feedbackContent += `\n📋 Restam ${pendingCount} parte${pendingCount > 1 ? 's' : ''} sem designação nesta semana.`;
                    } else if (pendingCount === 0 && weekParts.length > 0 && !gotCleared) {
                        feedbackContent += `\n🎉 Todas as partes desta semana estão designadas!`;
                    }
                }

                const feedbackMsg: ChatMessage = {
                    role: 'assistant',
                    content: feedbackContent,
                    timestamp: new Date(),
                };
                await chatHistoryService.addMessage(sessionId, feedbackMsg);
                setMessages(prev => [...prev, feedbackMsg]);
                setInteractionStage(inferStageFromActions(results.map(result => result.actionType || '')));
            }

        } catch (error) {
            console.error('[TemporalChat] Error calling agent:', error);
            const errorMessage = error instanceof Error ? error.message : 'Erro desconhecido';

            // Detect rate limit error and extract wait time
            // Detect rate limit error and extract wait time (Find MAX wait time if multiple)
            const rateLimitMatches = [...errorMessage.matchAll(/Please retry in ([\d.]+)s/g)];
            if (rateLimitMatches.length > 0) {
                setInteractionStage('Aguardando limite');
                // Encontrar o maior tempo de espera sugerido entre todos os erros
                const waitTimes = rateLimitMatches.map(m => parseFloat(m[1]));
                const maxWait = Math.max(...waitTimes);
                const waitSeconds = Math.ceil(maxWait);
                setRateLimitCountdown(waitSeconds);

                // SYNC: If API says we are limited, consume all local credits immediately
                const now = Date.now();
                const fakeTimestamps = Array(MAX_REQUESTS_PER_MINUTE).fill(now);
                setRequestTimestamps(fakeTimestamps);

                const rateLimitMsg: ChatMessage = {
                    role: 'assistant',
                    content: `⏳ Limite de requisições atingido. Aguarde ${waitSeconds} segundos...`,
                    timestamp: new Date(),
                };
                await chatHistoryService.addMessage(sessionId, rateLimitMsg);
                setMessages(prev => [...prev, rateLimitMsg]);
            } else {
                setInteractionStage('Erro');
                // An exception here may occur after an action started. Do not
                // restore the command or invite a blind re-send.
                const friendlyMessage = agentFailureMessage(errorMessage)
                    + ' Se uma operação já foi iniciada, confira seu resultado antes de repetir.';
                const errorMsg: ChatMessage = {
                    role: 'assistant',
                    content: friendlyMessage,
                    timestamp: new Date(),
                };
                await chatHistoryService.addMessage(sessionId, errorMsg);
                setMessages(prev => [...prev, errorMsg]);
                console.debug('[TemporalChat] Detalhe técnico do erro:', errorMessage);
            }
        } finally {
            sendInFlight.current = false;
            setIsLoading(false);
            // Auto-focus input after response
            setTimeout(() => inputRef.current?.focus(), 50);
        }
    };

    const { contextualChips, visibleSlashCommands, buildPostResponseActions } = useTemporalChatSemanticControls({
        input,
        setInput,
        inputRef,
        currentWeekId,
        canSendZap,
        canSeeApprovalMicroUi,
        focusedPublisherId,
        focusedPart,
        currentWeekParts,
        currentWeekProposals,
        currentWeekCompletedParts,
        shouldShowAvailabilityMicroUi,
        shouldShowPublisherEditMicroUi,
        messages,
        canExecute,
        sendMessage,
        handleShareS140,
        handlePublishWeek,
        handleUnpublishWeek,
        executeDirectAction,
        handleApproveProposal,
        handleUndoCompletePart,
        setProposalRejectFocusId,
        setActiveTopic,
        openApprovalMicroUi,
        openAvailabilityMicroUi,
        openPublisherEditMicroUi,
    });

    // === IDD: emite controles sem\u00e2nticos para o pai (PowerfulAgentTab) renderizar
    // o `LeftPanelActions` no drawer ESQ. Suggested actions = post-response actions
    // da \u00faltima mensagem do agente (se houver).
    const suggestedActionsForPanel = useMemo(() => {
        for (let i = messages.length - 1; i >= 0; i--) {
            if (messages[i].role === 'assistant') {
                return buildPostResponseActions(messages[i], i);
            }
        }
        return [];
    }, [messages, buildPostResponseActions]);

    useEffect(() => {
        if (!onSemanticControlsChange) return;
        onSemanticControlsChange({
            chips: contextualChips,
            suggestedActions: suggestedActionsForPanel,
        });
    }, [contextualChips, visibleSlashCommands, suggestedActionsForPanel, onSemanticControlsChange]);

    const floatingMicroUiItems = useMemo(() => {
        const items = [];

        if (canSeeApprovalMicroUi && currentWeekProposals.length > 0 && (canExecute('APPROVE_PROPOSAL') || canExecute('REJECT_PROPOSAL'))) {
            items.push({
                id: 'approval',
                title: 'Aprovação de propostas',
                subtitle: 'Preview e decisão da semana em foco',
                badge: `${currentWeekProposals.length} pendente(s)`,
                accent: '#F97316',
                content: (
                    <ProposalApprovalMicroUi
                        proposals={currentWeekProposals}
                        canApprove={canExecute('APPROVE_PROPOSAL')}
                        canReject={canExecute('REJECT_PROPOSAL')}
                        onApprove={handleApproveProposal}
                        onReject={handleRejectProposal}
                        busyPartId={proposalBusyPartId}
                        focusedRejectPartId={proposalRejectFocusId}
                    />
                )
            });
        }

        if (shouldShowAvailabilityMicroUi && focusedPublisherId) {
            items.push({
                id: 'availability',
                title: 'Bloquear data',
                subtitle: 'Indisponibilidade do publicador em foco',
                accent: '#0891B2',
                content: (
                    <AvailabilityUpdateMicroUi
                        publishers={publishers}
                        defaultPublisherId={focusedPublisherId}
                        defaultDate={currentWeekId || toLocalISODate()}
                        busy={availabilityBusy}
                        onConfirm={handleUpdateAvailability}
                    />
                )
            });
        }

        if (shouldShowPublisherEditMicroUi && focusedPublisherId) {
            items.push({
                id: 'publisher-edit',
                title: 'Editar ficha',
                subtitle: 'Ajuste rápido com preview curto',
                accent: '#16A34A',
                content: (
                    <PublisherQuickEditMicroUi
                        publishers={publishers}
                        defaultPublisherId={focusedPublisherId}
                        busy={publisherEditBusy}
                        onPreview={handlePreviewPublisherEdit}
                        onConfirm={handleQuickEditPublisher}
                    />
                )
            });
        }

        return items;
    }, [
        availabilityBusy,
        canExecute,
        canSeeApprovalMicroUi,
        currentWeekCompletedParts,
        currentWeekId,
        currentWeekProposals,
        focusedPublisherId,
        handleApproveProposal,
        handlePreviewPublisherEdit,
        handleQuickEditPublisher,
        handleRejectProposal,
        handleUndoCompletePart,
        handleUpdateAvailability,
        proposalBusyPartId,
        proposalRejectFocusId,
        publisherEditBusy,
        publishers,
        shouldShowAvailabilityMicroUi,
        shouldShowPublisherEditMicroUi
    ]);

    // === IDD: emite micro-UIs ativas e a request atual de abertura para o pai
    // hospedar no drawer DIR (RightPanelDetails) e auto-abri-lo quando uma
    // nova chega.
    useEffect(() => {
        if (!onActiveMicroUiChange) return;
        onActiveMicroUiChange(floatingMicroUiItems, microUiOpenRequest);
    }, [floatingMicroUiItems, microUiOpenRequest, onActiveMicroUiChange]);

    const handleKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            sendMessage();
        }
    };

    // Unified Auto-trigger for initial command (Replacement Flow)
    useEffect(() => {
        const canSend = !isLoading && !isWorkbookLoading && parts.length > 0 && sessionId && currentWeekId;

        if (initialCommand && canSend) {
            // Check if we already processed this specific command string
            if (lastCommandRef.current === initialCommand) return;

            // Check if there are messages. If so, check if the last user message matches the command
            const alreadySent = messages.some(m => m.role === 'user' && m.content === initialCommand);
            if (alreadySent) {
                lastCommandRef.current = initialCommand;
                return;
            }

            console.log('[TemporalChat] Auto-triggering initial command:', initialCommand, 'weekId:', currentWeekId);
            lastCommandRef.current = initialCommand;

            // Delay ensures weekId has propagated to context before agent fires
            const timer = setTimeout(() => {
                sendMessage(initialCommand);
            }, 1500);

            return () => clearTimeout(timer);
        }
    }, [sessionId, initialCommand, isLoading, isWorkbookLoading, parts.length, messages.length === 0, currentWeekId]);

    return (
        <div ref={chatRootRef} style={{ height: '100%', display: 'flex', flexDirection: 'column', position: 'relative' }}>

            <IntentContextBar
                currentWeekId={currentWeekId}
                accessLevel={accessLevel}
                actorLabel={actorLabel}
                activeTopic={activeTopic}
                stage={interactionStage}
                focusedPart={focusedPart}
            />

            <div style={{ position: 'absolute', top: 8, right: 12, zIndex: 50 }}>
                <AvailabilityChangesBanner
                    publishers={publishers}
                    workbookParts={parts}
                    compact
                />
            </div>

            {/* IDD: FloatingMicroUiHost (cards flutuantes sobre a conversa) substituído pelo
                drawer DIR (RightPanelDetails) hospedado em PowerfulAgentTab via
                onActiveMicroUiChange. Evita oclusão da conversa e unifica o ponto
                de hospedagem. Mobile fallback (snap-scroll) será revisitado em PR posterior. */}


            <div style={{ flex: 1, overflowY: 'auto', padding: '10px' }}>
                {messages.length === 0 && (
                    <div style={{ textAlign: 'center', color: '#9CA3AF', padding: '20px' }}>
                        <p>👋 Olá! Sou o Assistente RVM.</p>
                        <p style={{ fontSize: '12px', marginBottom: '16px' }}>Pergunte sobre publicadores, designações ou regras de elegibilidade.</p>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'center' }}>
                            {getSuggestedQuestions().map((q, i) => (
                                <button
                                    key={i}
                                    onClick={() => { if (inputRef.current) inputRef.current.value = q; setTimeout(() => sendMessage(q), 100); }}
                                    style={{
                                        background: '#F3F4F6',
                                        border: '1px solid #E5E7EB',
                                        borderRadius: '16px',
                                        padding: '6px 14px',
                                        fontSize: '12px',
                                        color: '#4B5563',
                                        cursor: 'pointer',
                                        transition: 'all 0.15s'
                                    }}
                                    onMouseOver={e => { (e.target as HTMLElement).style.background = '#E5E7EB'; }}
                                    onMouseOut={e => { (e.target as HTMLElement).style.background = '#F3F4F6'; }}
                                >
                                    {q}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
                {messages.map((msg, idx) => (
                    <div key={idx} style={{ display: 'flex', flexDirection: 'column', alignItems: msg.role === 'assistant' ? 'flex-start' : 'flex-end' }}>
                        <ChatMessageBubble
                            role={msg.role === 'assistant' ? 'assistant' : 'user'}
                            content={msg.content || '(sem conteúdo)'}
                            timestamp={msg.timestamp ? new Date(msg.timestamp) : undefined}
                            onShowMore={() => {
                                if (inputRef.current) inputRef.current.value = 'continue';
                                setTimeout(() => sendMessage('continue'), 100);
                            }}
                        />
                    </div>
                ))}
                {pendingSubject && (
                    <fieldset aria-label="Escolha a correspondência" style={{border:'1px solid #CBD5E1', borderRadius:8, margin:'8px 0', padding:8, maxHeight:260, overflowY:'auto'}}>
                        <legend>Escolha uma opção</legend>
                        {pendingSubject.targets.map((target, i) => (
                            <button type="button" key={target.kind + ':' + target.key} disabled={isLoading}
                                style={{display:'block', width:'100%', margin:'5px 0', padding:'8px 12px', textAlign:'left'}}
                                onClick={() => void chooseSubject(target)}>
                                {i+1}. {target.label}
                            </button>
                        ))}
                        <button type="button" disabled={isLoading} onClick={() => {
                            setPendingSubject(null);
                            void appendLocalSubjectMessage('Escolha cancelada. Nenhuma ação realizada.');
                        }}>Cancelar</button>
                    </fieldset>
                )}
                {isLoading && (
                    <div style={{ marginBottom: '8px', color: '#9CA3AF' }}>
                        <span>🤖 Pensando...</span>
                    </div>
                )}
                <div ref={messagesEndRef} />
            </div>
            {/* Pending actions panel removed - Actions are now direct or conversational */}

            {/* IDD: ChatActionChips inline removidos. Chips contextuais agora vivem
                no drawer ESQ (LeftPanelActions) através de onSemanticControlsChange. */}

            {/* v9.3: BatchSimulationPanel removed - Agent uses existing Workbook UI */}

            <FloatingPanelShell
                id="share-s140-panel"
                isOpen={shareModalOpen}
                onClose={() => setShareModalOpen(false)}
                resetKey={`${shareWeekId}-${isViewMode ? 'view' : 'share'}`}
                title={isViewMode ? 'S-140' : 'Compartilhar S-140'}
                subtitle={shareWeekId ? `Semana ${shareWeekId}` : 'Visualização e envio'}
                accent={isViewMode ? '#065F46' : '#25D366'}
                width="min(520px, calc(100vw - 48px))"
                maxWidth="calc(100vw - 48px)"
                maxHeight="min(82vh, 820px)"
            >
                <div style={{ padding: '20px', overflowY: 'auto' }}>
                    {isGeneratingImage ? (
                        <div style={{ padding: '40px 20px', textAlign: 'center' }}>
                            <div style={{ fontSize: '32px', marginBottom: '10px' }}>🔄</div>
                            <div style={{ color: '#6B7280' }}>Gerando imagem...</div>
                        </div>
                    ) : shareImageData ? (
                        <div>
                            <img src={shareImageData} alt="S-140 Preview" style={{ width: '100%', borderRadius: '8px', border: '1px solid #eee', marginBottom: '15px' }} />
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                <button
                                    onClick={async () => {
                                        try {
                                            const blob = await (await fetch(shareImageData)).blob();
                                            await navigator.clipboard.write([
                                                new ClipboardItem({ 'image/png': blob })
                                            ]);
                                            alert('Imagem copiada! Agora cole no WhatsApp.');
                                        } catch (e) {
                                            alert('Erro ao copiar imagem. Tente baixar ou tirar print.');
                                        }
                                    }}
                                    style={{ padding: '14px', background: '#F3F4F6', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', fontSize: '15px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                                >
                                    📋 Copiar Imagem
                                </button>
                                <a
                                    href={`https://wa.me/?text=Segue%20designações%20da%20semana%20${shareWeekId}%20(Cole%20a%20imagem)`}
                                    target="_blank"
                                    rel="noreferrer"
                                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '14px', background: '#25D366', color: 'white', textDecoration: 'none', borderRadius: '8px', fontWeight: 'bold', fontSize: '15px' }}
                                >
                                    💬 Abrir WhatsApp
                                </a>
                            </div>
                        </div>
                    ) : (
                        <div style={{ color: '#DC2626', textAlign: 'center', padding: '40px 20px', background: '#FEF2F2', borderRadius: '8px' }}>
                            <div style={{ fontSize: '32px', marginBottom: '10px' }}>⚠️</div>
                            <div>Erro ao criar imagem. Tente novamente.</div>
                        </div>
                    )}
                </div>
            </FloatingPanelShell>

            {rateLimitCountdown > 0 && (
                <div style={{
                    padding: '10px 12px',
                    background: 'linear-gradient(135deg, #FEF3C7 0%, #FDE68A 100%)',
                    borderTop: '2px solid #F59E0B',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px'
                }}>
                    <div style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '50%',
                        background: '#F59E0B',
                        color: 'white',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 'bold',
                        fontSize: '14px'
                    }}>
                        {rateLimitCountdown}
                    </div>
                    <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: '600', color: '#92400E', fontSize: '13px' }}>
                            ⏳ Limite de requisições atingido
                        </div>
                        <div style={{ fontSize: '11px', color: '#B45309' }}>
                            Aguarde {rateLimitCountdown} segundos para enviar nova mensagem
                        </div>
                    </div>
                </div>
            )}
            <div style={{ borderTop: '1px solid #E5E7EB', padding: '8px', display: 'flex', gap: '8px', position: 'relative' }}>
                <SlashCommandMenu commands={visibleSlashCommands} />
                <input
                    ref={inputRef}
                    type="text"
                    placeholder={rateLimitCountdown > 0 ? `Aguarde ${rateLimitCountdown}s...` : (speechError ? speechError : (isListening ? "Ouvindo..." : "Peça uma ação ou digite / para atalhos"))}
                    defaultValue=""
                    onChange={handleInputChange}
                    onKeyDown={handleKey}
                    disabled={isLoading || rateLimitCountdown > 0}
                    style={{
                        flex: 1,
                        padding: '6px 10px',
                        borderRadius: '4px',
                        border: '1px solid',
                        borderColor: speechError ? '#EF4444' : '#D1D5DB',
                        opacity: rateLimitCountdown > 0 ? 0.6 : 1
                    }}
                />
                <button
                    onClick={toggleListening}
                    disabled={isLoading || rateLimitCountdown > 0}
                    title={speechError || "Falar"}
                    style={{
                        background: isListening ? '#EF4444' : '#F3F4F6',
                        color: isListening ? '#FFFFFF' : '#374151',
                        border: '1px solid',
                        borderColor: isListening ? '#EF4444' : '#D1D5DB',
                        borderRadius: '4px',
                        padding: '6px 12px',
                        cursor: (isLoading || rateLimitCountdown > 0) ? 'not-allowed' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        animation: isListening ? 'pulse 1.5s infinite' : 'none'
                    }}
                >
                    {isListening ? '🛑' : '🎤'}
                </button>
                <button
                    onClick={() => sendMessage()}
                    disabled={isLoading || rateLimitCountdown > 0 || creditsRemaining === 0}
                    style={{
                        background: (isLoading || rateLimitCountdown > 0 || creditsRemaining === 0) ? '#9CA3AF' : '#4F46E5',
                        color: '#fff',
                        border: 'none',
                        borderRadius: '4px',
                        padding: '6px 12px',
                        cursor: (isLoading || rateLimitCountdown > 0 || creditsRemaining === 0) ? 'not-allowed' : 'pointer'
                    }}
                >
                    {isLoading ? '...' : rateLimitCountdown > 0 ? `${rateLimitCountdown}s` : creditsRemaining === 0 ? 'Aguarde recarga...' : 'Enviar'}
                </button>
            </div>
        </div>
    );
}
