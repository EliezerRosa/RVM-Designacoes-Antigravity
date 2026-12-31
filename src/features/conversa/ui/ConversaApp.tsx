import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { usePermissions } from '../../../hooks/usePermissions';
import type { Publisher } from '../../../types';
import type { ChatMessageItem, ConversaContextState } from '../core/conversationState';
import { createInitialContext } from '../core/conversationState';
import { resolveIntent } from '../core/nlu/l2Classifier';
import { clearL1Cache } from '../core/nlu/l1Cache';
import { planTurn } from '../core/cardPlanner';
import { checkConversaUiAccess } from '../core/policyGuard';
import { queryPort } from '../ports/queryPort';
import { briefingPort, type UserBriefingData } from '../ports/briefingPort';
import { actionPort } from '../ports/actionPort';
import { voicePort } from '../ports/voicePort';
import {
  runSelfConfirmOrRefuseAssignment,
  runSelfGetFamilyContext,
  runSelfRequestFsmRoleInversion,
  runSelfRespondFsmRoleInversion,
  type ActionActorContext,
} from '../../../core/actions';
import type { FamilyDelegatorItem } from '../../../core/secretariat';
import type { CanonicalCapabilityKey } from '../../../contracts/canonicalPublisherContract';
import type { DisambiguationCandidate } from '../core/entityResolver';
import { ConversaShell } from './ConversaShell';
import { CrossUiSwitcher } from '../../../components/ui/CrossUiSwitcher';
import { buildContextualQuickSuggestions } from '../core/quickSuggestions';

const BRIEFING_DEBOUNCE_MS = 15 * 60 * 1000; // 15 minutos

export const ConversaApp: React.FC = () => {
  const { user, profile, isAdmin, signOut } = useAuth();
  useEffect(() => { clearL1Cache(); }, [user?.id]);
  const { permissions: gate, isLoading: isPermsLoading } = usePermissions(profile);

  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [contextState, setContextState] = useState<ConversaContextState>(createInitialContext);
  const voiceOutputEnabledRef = useRef<boolean>(true);
  voiceOutputEnabledRef.current =
    contextState.voiceActive !== false && contextState.ttsEnabled !== false;
  const [isProcessing, setIsProcessing] = useState(false);
  const [allPublishers, setAllPublishers] = useState<Publisher[]>([]);
  const [availableWeeks, setAvailableWeeks] = useState<string[]>([]);
  const [familyDelegators, setFamilyDelegators] = useState<FamilyDelegatorItem[]>([]);

  // Estado do Briefing Proativo (Requisito 10)
  const [briefingData, setBriefingData] = useState<UserBriefingData | null>(null);
  const [isBriefingOpen, setIsBriefingOpen] = useState(false);
  const lastBriefingTimeRef = useRef<number>(0);
  const lastBriefedPublisherIdRef = useRef<string | null | undefined>(undefined);

  const selfPublisherId = useMemo(() => {
    if (profile?.publisher_id) return profile.publisher_id;
    const email = user?.email?.toLowerCase();
    if (email) {
      const byEmail = allPublishers.find((p) => p.email?.toLowerCase() === email);
      if (byEmail) return byEmail.id;
    }
    const norm = (s?: string | null) =>
      (s || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
    const fullName = norm(profile?.full_name);
    if (fullName) {
      const byName = allPublishers.find(
        (p) =>
          norm(p.name) === fullName ||
          (Array.isArray(p.aliases) && p.aliases.some((a) => norm(a) === fullName))
      );
      if (byName) return byName.id;
    }
    const cleanPhone = (s?: string | null) => String(s || '').replace(/\D/g, '').slice(-8);
    const profPhone8 = cleanPhone(profile?.phone);
    if (profPhone8.length === 8) {
      const byPhone = allPublishers.find((p) => cleanPhone(p.phone) === profPhone8);
      if (byPhone) return byPhone.id;
    }
    return null;
  }, [
    profile?.publisher_id,
    profile?.full_name,
    profile?.phone,
    user?.email,
    allPublishers,
  ]);

  const userDisplayName = useMemo(() => {
    if (selfPublisherId) {
      const matchedPub = allPublishers.find((p) => p.id === selfPublisherId);
      if (matchedPub?.name) return matchedPub.name.trim();
    }
    return profile?.full_name?.trim() || user?.email?.split('@')[0] || 'Irmão';
  }, [selfPublisherId, allPublishers, profile?.full_name, user?.email]);

  const delegatedConfirmPublisherIds = useMemo(
    () =>
      new Set(
        familyDelegators
          .filter((d) => d.isActive && d.canConfirmAssignments)
          .map((d) => d.delegatorPublisherId)
      ),
    [familyDelegators]
  );

  // 1. Carga inicial de publicadores e semanas respeitando escopo do usuário
  useEffect(() => {
    if (isPermsLoading || !user) return;
    let active = true;
    Promise.all([
      queryPort.getPublishers(gate, profile?.publisher_id),
      queryPort.getAvailableWeeks(),
    ]).then(([pubs, weeks]) => {
      if (!active) return;
      setAllPublishers(pubs);
      setAvailableWeeks(weeks);
    });
    return () => {
      active = false;
    };
  }, [isPermsLoading, user, gate, profile?.publisher_id]);

  // 1b. Carrega contexto de delegação familiar ativa (silencioso; vazio quando 0 delegações)
  useEffect(() => {
    if (isPermsLoading || !user || !selfPublisherId) {
      setFamilyDelegators([]);
      return;
    }
    let active = true;
    const actor: ActionActorContext = {
      isAdmin: gate.isFullAdmin(),
      actorPublisherId: selfPublisherId,
      capabilities: new Set<CanonicalCapabilityKey>(gate.getCapabilities()),
      legacyAllowedAgentActions: new Set<string>(gate.getAllowedAgentActions()),
    };
    runSelfGetFamilyContext({}, actor, { shell: 'conversa' })
      .then((res) => {
        if (!active) return;
        if (res.ok && res.data) {
          setFamilyDelegators(res.data.delegators.filter((d) => d.isActive));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [isPermsLoading, user, selfPublisherId, gate]);

  // 2. Disparo do Briefing Proativo (Boot, Login, Retorno de Foco)
  const triggerBriefing = useCallback(
    async (force: boolean = false) => {
      if (!user) return;
      const now = Date.now();
      const publisherChanged = selfPublisherId !== lastBriefedPublisherIdRef.current;
      if (!force && !publisherChanged && now - lastBriefingTimeRef.current < BRIEFING_DEBOUNCE_MS) {
        return;
      }
      lastBriefingTimeRef.current = now;
      lastBriefedPublisherIdRef.current = selfPublisherId;

      try {
        const briefing = await briefingPort.getUserBriefing(
          user.id,
          selfPublisherId,
          userDisplayName
        );
        setBriefingData(briefing);

        if (briefing.hasPendingItems && !force) {
          setIsBriefingOpen(true);
        }

        // Escreve saudação se timeline estiver vazia ou atualiza saudação inicial após resolver publicador
        setMessages((prev) => {
          if (prev.length === 0) {
            return [
              {
                id: `greeting_${now}`,
                sender: 'assistant',
                text: briefing.writtenGreeting,
                timestamp: now,
              },
            ];
          }
          if (prev.length === 1 && prev[0].id.startsWith('greeting_')) {
            return [
              {
                ...prev[0],
                text: briefing.writtenGreeting,
              },
            ];
          }
          return prev;
        });

        // Fala o resumo se áudio estiver habilitado
        if (briefing.hasPendingItems && !force && voiceOutputEnabledRef.current) {
          voicePort.speak(briefing.spokenSummary);
        }
      } catch (e) {
        console.warn('[ConversaApp] Erro ao carregar briefing:', e);
      }
    },
    [user, selfPublisherId, userDisplayName]
  );

  // Executa no boot / quando usuário carrega
  useEffect(() => {
    if (!isPermsLoading && user) {
      void triggerBriefing(false);
    }
  }, [user, isPermsLoading, triggerBriefing]);

  // Listener para retorno de foco da janela (visibilitychange / window.onfocus)
  useEffect(() => {
    const handleFocus = () => {
      if (document.visibilityState === 'visible' && user) {
        void triggerBriefing(false);
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, [user, triggerBriefing]);

  // 3. Envio e Processamento de Mensagens
  const handleSendMessage = async (text: string) => {
    if (!text.trim() || isProcessing) return;

    voicePort.stopSpeaking();

    const userMsgId = `user_${Date.now()}`;
    const userMsg: ChatMessageItem = {
      id: userMsgId,
      sender: 'user',
      text,
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setIsProcessing(true);

    try {
      // 1. Resolução NLU (L1 Cache -> L0 Gramática -> L2 Classificador)
      const nlu = await resolveIntent(text, user?.id ? 'actor:' + user.id : 'anonymous');

      // 2. Planejamento do Turno e Construção de Card
      const planned = await planTurn(
        nlu,
        contextState,
        gate,
        allPublishers,
        availableWeeks,
        {
          publisherId: selfPublisherId,
          publisherName: userDisplayName,
          isAdmin,
          familyDelegators,
        }
      );

      // 3. Fala a resposta sintetizada (respeitando modo voz/fala)
      const shouldSpeakAfterTurn =
        planned.updatedContext.voiceActive !== false &&
        planned.updatedContext.ttsEnabled !== false;
      if (planned.spokenText && shouldSpeakAfterTurn) {
        voicePort.speak(planned.spokenText);
      } else if (!shouldSpeakAfterTurn) {
        voicePort.stopSpeaking();
      }

      const enrichedMessage: ChatMessageItem = {
        ...planned.message,
        techMeta: {
          layer: nlu.layer,
          intentId: nlu.intentId ?? planned.message.intentId ?? null,
          confidence: nlu.confidence,
          actionType: planned.message.cardData?.actionType,
        },
      };
      setMessages((prev) => [...prev, enrichedMessage]);
      setContextState(planned.updatedContext);
    } catch (e: unknown) {
      console.error('[ConversaApp] Erro no processamento:', e);
      const errMsg: ChatMessageItem = {
        id: `err_${Date.now()}`,
        sender: 'assistant',
        text: 'Ocorreu uma falha momentânea ao processar sua solicitação. Por favor, tente novamente.',
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setIsProcessing(false);
    }
  };

  // 4. Confirmação / Recusa direta pelo Micro-Modal de Briefing ou Carrossel S-89
  const syncS89StatusInMessages = useCallback(
    (partId: string, newStatus: 'confirmed' | 'refused') => {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.cardType !== 'document-carousel' || !Array.isArray(m.cardData?.items)) {
            return m;
          }
          const updatedItems = m.cardData.items.map((rawItem) => {
            const item = rawItem as import('../ports/documentPort').DocumentCarouselItem;
            if (item.docType === 's89' && (item.partId === partId || item.id === `s89-${partId}`)) {
              return {
                ...item,
                portalResponse: newStatus,
                isConfirmed: newStatus === 'confirmed',
                isRefused: newStatus === 'refused',
              };
            }
            return rawItem;
          });
          return {
            ...m,
            cardData: {
              ...m.cardData,
              items: updatedItems,
            },
          };
        })
      );
    },
    []
  );

  const buildConversaActor = (): ActionActorContext => ({
    isAdmin: gate.isFullAdmin(),
    actorPublisherId: selfPublisherId,
    capabilities: new Set<CanonicalCapabilityKey>(gate.getCapabilities()),
    legacyAllowedAgentActions: new Set<string>(gate.getAllowedAgentActions()),
    delegatedPublisherIds: delegatedConfirmPublisherIds,
  });

  const handleConfirmAssignment = async (partId: string, targetPublisherId?: string) => {
    if (!selfPublisherId) {
      throw new Error('Seu login ainda não está vinculado a um registro de publicador.');
    }
    const isDelegatedAction = Boolean(targetPublisherId && targetPublisherId !== selfPublisherId);
    let successMsg = 'Designação confirmada com sucesso!';

    if (isDelegatedAction && targetPublisherId) {
      const davRes = await runSelfConfirmOrRefuseAssignment(
        { partId, publisherId: targetPublisherId, response: 'confirmed' },
        buildConversaActor(),
        {
          shell: 'conversa',
          confirmed: true,
          target: { targetPublisherId },
        }
      );
      if (!davRes.ok || !davRes.data) {
        throw new Error(davRes.error || 'Não foi possível confirmar a designação do familiar.');
      }
      if (typeof davRes.data.message === 'string' && davRes.data.message) {
        successMsg = davRes.data.message;
      }
    } else {
      const result = await actionPort.confirmAssignment(partId, selfPublisherId);
      if (!result.success) {
        throw new Error(result.message);
      }
      successMsg = result.message;
    }

    syncS89StatusInMessages(partId, 'confirmed');
    if (voiceOutputEnabledRef.current) {
      voicePort.speak(successMsg);
    }
    setMessages((prev) => [
      ...prev,
      {
        id: `confirm_${Date.now()}`,
        sender: 'assistant',
        text: successMsg,
        timestamp: Date.now(),
        cardType: 'micro-panel',
        cardData: {
          status: 'success',
          title: 'Confirmação de Designação',
          description: successMsg,
        },
      },
    ]);
    await triggerBriefing(true);
  };

  const handleRefuseAssignment = async (
    partId: string,
    reason: string = 'Não poderei realizar a designação.',
    targetPublisherId?: string
  ) => {
    if (!selfPublisherId) {
      throw new Error('Seu login ainda não está vinculado a um registro de publicador.');
    }
    const isDelegatedAction = Boolean(targetPublisherId && targetPublisherId !== selfPublisherId);
    let successMsg = 'Recusa registrada com sucesso.';

    if (isDelegatedAction && targetPublisherId) {
      const davRes = await runSelfConfirmOrRefuseAssignment(
        { partId, publisherId: targetPublisherId, response: 'refused', reason },
        buildConversaActor(),
        {
          shell: 'conversa',
          confirmed: true,
          target: { targetPublisherId },
        }
      );
      if (!davRes.ok || !davRes.data) {
        throw new Error(davRes.error || 'Não foi possível registrar a recusa do familiar.');
      }
      if (typeof davRes.data.message === 'string' && davRes.data.message) {
        successMsg = davRes.data.message;
      }
    } else {
      const result = await actionPort.refuseAssignment(partId, selfPublisherId, reason);
      if (!result.success) {
        throw new Error(result.message);
      }
      successMsg = result.message;
    }

    syncS89StatusInMessages(partId, 'refused');
    if (voiceOutputEnabledRef.current) {
      voicePort.speak(successMsg);
    }
    setMessages((prev) => [
      ...prev,
      {
        id: `refuse_${Date.now()}`,
        sender: 'assistant',
        text: successMsg,
        timestamp: Date.now(),
        cardType: 'micro-panel',
        cardData: {
          status: 'success',
          title: 'Recusa Registrada',
          description: successMsg,
        },
      },
    ]);
    await triggerBriefing(true);
  };

  const handleRequestRoleInversion = async (partId: string, partnerName?: string) => {
    if (!selfPublisherId) {
      throw new Error('Seu login ainda não está vinculado a um registro de publicador.');
    }
    const res = await runSelfRequestFsmRoleInversion(
      { partId },
      buildConversaActor(),
      {
        shell: 'conversa',
        confirmed: true,
        target: { targetPublisherId: selfPublisherId },
      }
    );
    if (!res.ok || !res.data) {
      throw new Error(res.error || 'Não foi possível enviar o pedido de inversão.');
    }

    const invData = res.data;
    setMessages((prev) =>
      prev.map((m) => {
        if (m.cardType !== 'document-carousel' || !Array.isArray(m.cardData?.items)) return m;
        const updatedItems = m.cardData.items.map((rawItem) => {
          const item = rawItem as import('../ports/documentPort').DocumentCarouselItem;
          if (item.docType === 's89' && (item.partId === partId || item.id === `s89-${partId}`)) {
            return {
              ...item,
              canRequestRoleInversion: false,
              pendingInversion: {
                id: invData.requestId,
                requesterPublisherId: selfPublisherId,
                requesterName: invData.titularName || userDisplayName,
                partnerPublisherId: '',
                partnerName: invData.partnerName || partnerName || 'seu parceiro',
                isCallerPartner: false,
              },
            };
          }
          return rawItem;
        });
        return { ...m, cardData: { ...m.cardData, items: updatedItems } };
      })
    );

    if (voiceOutputEnabledRef.current) {
      voicePort.speak(invData.message);
    }
    setMessages((prev) => [
      ...prev,
      {
        id: `inv_req_${Date.now()}`,
        sender: 'assistant',
        text: invData.message,
        timestamp: Date.now(),
        cardType: 'micro-panel',
        cardData: {
          status: 'success',
          title: 'Pedido de Inversão Enviado',
          description: invData.message,
        },
      },
    ]);
    await triggerBriefing(true);
  };

  const handleRespondRoleInversion = async (
    requestId: string,
    decision: 'accept' | 'decline',
    _requesterName?: string
  ) => {
    if (!selfPublisherId) {
      throw new Error('Seu login ainda não está vinculado a um registro de publicador.');
    }
    const res = await runSelfRespondFsmRoleInversion(
      { requestId, decision },
      buildConversaActor(),
      {
        shell: 'conversa',
        confirmed: true,
        target: { targetPublisherId: selfPublisherId },
      }
    );
    if (!res.ok || !res.data) {
      throw new Error(res.error || 'Não foi possível registrar sua resposta ao pedido de inversão.');
    }

    const respData = res.data;
    setMessages((prev) =>
      prev.map((m) => {
        if (m.cardType !== 'document-carousel' || !Array.isArray(m.cardData?.items)) return m;
        const updatedItems = m.cardData.items.map((rawItem) => {
          const item = rawItem as import('../ports/documentPort').DocumentCarouselItem;
          if (item.docType === 's89' && item.pendingInversion?.id === requestId) {
            return {
              ...item,
              pendingInversion: undefined,
              isConfirmed: decision === 'accept' ? true : item.isConfirmed,
              portalResponse: decision === 'accept' ? ('confirmed' as const) : item.portalResponse,
            };
          }
          return rawItem;
        });
        return { ...m, cardData: { ...m.cardData, items: updatedItems } };
      })
    );

    if (voiceOutputEnabledRef.current) {
      voicePort.speak(respData.message);
    }
    setMessages((prev) => [
      ...prev,
      {
        id: `inv_resp_${Date.now()}`,
        sender: 'assistant',
        text: respData.message,
        timestamp: Date.now(),
        cardType: 'micro-panel',
        cardData: {
          status: 'success',
          title: decision === 'accept' ? 'Inversão Confirmada' : 'Papéis Originais Mantidos',
          description: respData.message,
        },
      },
    ]);
    await triggerBriefing(true);
  };

  // 5. Seleção de Candidato em Desambiguação
  const handleSelectCandidate = (_candidate: DisambiguationCandidate, index: number) => {
    void handleSendMessage(`${index + 1}`);
  };

  const handleActionConfirm = () => {
    void handleSendMessage('sim');
  };

  const handleActionCancel = () => {
    void handleSendMessage('não');
  };

  const handlePreferTextMode = () => {
    voicePort.stopSpeaking();
    setContextState((prev) => ({
      ...prev,
      voiceActive: false,
      ttsEnabled: false,
      sttEnabled: false,
    }));
  };

  const handleVoiceModeChange = (voiceEnabled: boolean) => {
    if (!voiceEnabled) {
      voicePort.stopSpeaking();
    }
    setContextState((prev) => ({
      ...prev,
      voiceActive: voiceEnabled,
      ttsEnabled: voiceEnabled,
      sttEnabled: voiceEnabled,
    }));
  };

  const handleClearHistory = () => {
    clearL1Cache();
    voicePort.stopSpeaking();
    setMessages([]);
    setContextState(createInitialContext());
  };

  // Concessão Nível 1 (Invariante V-7): exige concessão explícita `governance.ui.conversa`
  // pelo Administrador Técnico (Admin Técnico sempre possui acesso integral).
  const uiAccessDecision = useMemo(
    () => checkConversaUiAccess(gate, selfPublisherId),
    [gate, selfPublisherId]
  );

  const isTechnicalAdmin = gate.isFullAdmin();
  const quickSuggestions = useMemo(
    () =>
      buildContextualQuickSuggestions({
        isAdmin: isTechnicalAdmin,
        capabilities: gate.getCapabilities(),
      }),
    [isTechnicalAdmin, gate]
  );

  if (!isPermsLoading && user && !isAdmin && !uiAccessDecision.allowed) {
    return (
      <div
        className="cv-auth-wrapper"
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1.5rem',
        }}
      >
        <div
          className="cv-auth-card"
          style={{
            maxWidth: '420px',
            width: '100%',
            padding: '1.75rem',
            borderRadius: '16px',
            border: '1px solid #e2e8f0',
            background: '#ffffff',
            textAlign: 'center',
            boxShadow: '0 8px 24px rgba(15, 23, 42, 0.06)',
          }}
        >
          <h2 style={{ margin: '0 0 0.75rem', fontSize: '1.15rem', color: '#0f172a' }}>
            Acesso à Conversa RVM Restrito
          </h2>
          <p style={{ margin: '0 0 1.25rem', fontSize: '0.92rem', color: '#475569', lineHeight: 1.5 }}>
            O acesso a esta interface exige liberação prévia pelo Administrador Técnico.
            Caso precise utilizá-la, solicite a ativação do seu perfil.
          </p>
          <button
            type="button"
            onClick={() => {
              try {
                sessionStorage.setItem('cv_manual_logout', 'true');
              } catch {
                // ignore
              }
              clearL1Cache();
              void signOut();
            }}
            style={{
              padding: '0.6rem 1.2rem',
              borderRadius: '10px',
              border: 'none',
              background: '#1e293b',
              color: '#ffffff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Sair
          </button>
        </div>
      </div>
    );
  }

  return (
    <ConversaShell
      messages={messages}
      isProcessing={isProcessing}
      briefingData={briefingData}
      isBriefingOpen={isBriefingOpen}
      voiceActive={contextState.voiceActive}
      userLabel={userDisplayName}
      selfPublisherId={selfPublisherId}
      calendarActor={buildConversaActor()}
      calendarDelegators={familyDelegators.filter(d=>d.isActive&&d.canConfirmAssignments).map(d=>({id:d.delegatorPublisherId,name:d.delegatorName}))}
      delegatedConfirmPublisherIds={delegatedConfirmPublisherIds}
      isAdmin={isTechnicalAdmin}
      quickSuggestions={quickSuggestions}
      uiSwitcherNode={
        <CrossUiSwitcher
          capabilities={gate.getCapabilities()}
          isAdmin={gate.isFullAdmin()}
          currentShell="conversa"
          variant="light"
        />
      }
      onCloseBriefing={() => setIsBriefingOpen(false)}
      onOpenBriefing={() => setIsBriefingOpen(true)}
      onSendMessage={handleSendMessage}
      onPreferTextMode={handlePreferTextMode}
      onVoiceModeChange={handleVoiceModeChange}
      onSelectCandidate={handleSelectCandidate}
      onActionConfirm={handleActionConfirm}
      onActionCancel={handleActionCancel}
      onConfirmAssignment={handleConfirmAssignment}
      onRefuseAssignment={handleRefuseAssignment}
      onRequestRoleInversion={handleRequestRoleInversion}
      onRespondRoleInversion={handleRespondRoleInversion}
      onClearHistory={handleClearHistory}
      onSignOut={() => {
        try {
          sessionStorage.setItem('cv_manual_logout', 'true');
        } catch {
          // ignore
        }
        clearL1Cache();
        void signOut();
      }}
    />
  );
};
