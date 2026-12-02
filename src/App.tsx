import { useState, useEffect, useMemo, useRef, lazy, Suspense, useCallback } from 'react'
import './App.css'
import type { HistoryRecord, Publisher, WorkbookPart } from './types'
import PublisherList from './components/PublisherList'
import PublisherForm from './components/PublisherForm'

import { api } from './services/api'
import { setAvailabilityAuthor } from './services/availabilityAuthor'
import { AvailabilityChangesBanner } from './components/admin/AvailabilityChangesBanner'
import { ConfirmationRefusalsBanner } from './components/admin/ConfirmationRefusalsBanner'
import { PublisherProfileChangesBanner } from './components/admin/PublisherProfileChangesBanner'
import PublisherDuplicateChecker from './components/PublisherDuplicateChecker'
import { ChatAgent } from './components/ChatAgent'
import { DesignationConfirmationPortal } from './components/DesignationConfirmationPortal'
import { MyAssignmentsPortal } from './components/MyAssignmentsPortal'
import { InvitePortal } from './components/InvitePortal'

import { PreferencesPortal } from './components/PreferencesPortal'
import { PublisherHomeView } from './components/PublisherHomeView'
import { LoginPage } from './components/LoginPage'
import { PwaInstallBanner } from './components/ui/PwaInstallBanner'
import { S89PrintRoute } from './components/S89PrintRoute'
import { S140UnifiedPrintRoute } from './components/S140UnifiedPrintRoute'
import { StatusPdfPrintRoute } from './components/StatusPdfPrintRoute'
import { useAuth } from './context/AuthContext'
import { useAuthenticatedAppData, type AppActiveTab } from './hooks/useAuthenticatedAppData'
import { usePermissions } from './hooks/usePermissions'
import { ForceBiometricModal } from './components/ForceBiometricModal'
import { AppLockScreen } from './components/AppLockScreen'
import { AutomationWorker } from './components/AutomationWorker'
import { PushOnboardingPortal } from './components/PushOnboardingPortal'

// Lazy-loaded tabs (code splitting)
const WorkbookManager = lazy(() => import('./components/WorkbookManager'))
// ApprovalPanel removido em 2026-05-22 (ciclo simplificado fase E) — aba 'approvals' aposentada.
const BackupRestore = lazy(() => import('./components/BackupRestore'))
const PowerfulAgentTab = lazy(() => import('./components/PowerfulAgentTab'))
const TerritoryManager = lazy(() => import('./components/TerritoryManager'))
const CommunicationTab = lazy(() => import('./components/CommunicationTab').then(m => ({ default: m.CommunicationTab })))
const AdminDashboard = lazy(() => import('./pages/AdminDashboard').then(m => ({ default: m.AdminDashboard })))
const MonthlyReportTab = lazy(() => import('./components/rm/MonthlyReportTab'))
const S38ProfilesTab = lazy(() => import('./components/S38ProfilesTab').then(m => ({ default: m.S38ProfilesTab })))

import { publisherMutationService } from './services/publisherMutationService'
import { workbookService } from './services/workbookService'
import { PublisherStatusForm } from './components/PublisherStatusForm'
import { CrossUiSwitcher } from './components/ui/CrossUiSwitcher'
import { PublisherAvailabilityPortal } from './components/PublisherAvailabilityPortal'
import { findPublisherImpediments, type ImpedimentEntry } from './services/publisherImpedimentService'
import { reflectPublisherImpediments } from './services/publisherPrivilegeReflectionService'
import { PublisherImpedimentModal } from './components/PublisherImpedimentModal'
import { getTodayWeekIdLocal } from './utils/dateUtils'
import { useAutoFlags } from './hooks/useAutoFlags'

type ActiveTab = AppActiveTab

function getPortalParams(): { portal: string | null; partId: string | null; publisherId: string | null; token: string | null; mode: string | null; action: string | null; pubId: string | null } {
  const searchParams = new URLSearchParams(window.location.search)
  const hashValue = window.location.hash || ''
  const hashQueryIndex = hashValue.indexOf('?')
  const hashParams = hashQueryIndex >= 0
    ? new URLSearchParams(hashValue.slice(hashQueryIndex + 1))
    : new URLSearchParams()

  const getFirst = (...keys: string[]) => {
    for (const key of keys) {
      const fromSearch = searchParams.get(key)
      if (fromSearch) return fromSearch

      const fromHash = hashParams.get(key)
      if (fromHash) return fromHash
    }

    return null
  }

  let portalParam = getFirst('portal');
  if (!portalParam) {
    const path = window.location.pathname.toLowerCase();
    if (path.includes('update-publishers')) {
      portalParam = 'publisher-form';
    } else if (path.includes('automation-worker')) {
      portalParam = 'automation-worker';
    }
  }

  return {
    portal: portalParam,
    partId: getFirst('id', 'partId'),
    publisherId: getFirst('publisherId', 'publisher_id'),
    token: getFirst('token'),
    mode: getFirst('mode'),
    action: getFirst('action'),
    pubId: getFirst('pubId'),
    weekId: getFirst('weekId'),
  }
}

// Ciclo simplificado (fase C): guard single-flight de markPastWeeksAsCompleted (1x por carga).
let markPastWeeksRan = false;

function App() {
  const { isAuthenticated, isLoading: authLoading, needs2FA, signOut, profile } = useAuth();

  // PORTAL ROUTING: links públicos de confirmação de designação
  // DEVE ser verificado ANTES do auth guard — publicadores não autenticados precisam acessar
  const { portal, partId: portalPartId, publisherId: portalPublisherId, token: portalToken, mode: portalMode, action: portalAction, pubId: portalPubId, weekId: portalWeekId } = getPortalParams();

  // PORTAL: worker invisível para automação D-30 / D-21
  if (portal === 'automation-worker') {
    return <AutomationWorker token={portalToken} />;
  }

  // PORTAL: designações individuais do publicador (acesso por token + Google OAuth)
  if (portal === 'my-assignments') {
    return (
      <div className="app portal-mode">
        <MyAssignmentsPortal publisherId={portalPublisherId ?? ''} token={portalToken ?? ''} />
      </div>
    );
  }

  if (portal === 'confirm') {
    if (portalPartId && portalPublisherId && portalToken) {
      return (
        <div className="app portal-mode">
          <DesignationConfirmationPortal partId={portalPartId} publisherId={portalPublisherId} token={portalToken} />
        </div>
      );
    }

    return (
      <div className="app portal-mode" style={{ minHeight: '100vh', background: '#0f172a', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }}>
        <div style={{ width: '100%', maxWidth: '560px', background: '#111827', border: '1px solid #334155', borderRadius: '16px', padding: '28px', color: '#e2e8f0', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.45)' }}>
          <h2 style={{ margin: '0 0 12px 0', fontSize: '1.35rem' }}>Link de confirmação inválido</h2>
          <p style={{ margin: '0 0 12px 0', color: '#cbd5e1', lineHeight: 1.6 }}>
            Este link está incompleto ou é de um formato antigo que não é mais aceito.
          </p>
          <p style={{ margin: 0, color: '#94a3b8', lineHeight: 1.6 }}>
            Solicite um novo link de confirmação gerado pela mensagem S-89 atualizada.
          </p>
        </div>
      </div>
    );
  }

  // PORTAL: Convite VIP para onboarding
  if (portal === 'invite' && portalToken) {
    return (
      <div className="app portal-mode">
        <InvitePortal token={portalToken} />
      </div>
    );
  }

  // PORTAL: Renderização headless limpa para o Puppeteer (GitHub Actions)
  if (portal === 's89-print') {
    return (
      <S89PrintRoute partId={portalPartId} secret={portalToken} />
    );
  }

  // PORTAL: Renderização do S-140 (Headless Puppeteer)
  if (portal === 's140-print') {
    return (
      <S140UnifiedPrintRoute weekId={portalWeekId} secret={portalToken} />
    );
  }

  // PORTAL: Renderização do PDF de Status (Headless Puppeteer)
  if (portal === 'status-pdf-print') {
    return (
      <StatusPdfPrintRoute weekId={portalWeekId} secret={portalToken} />
    );
  }


  // PORTAL: Preferências do publicador (reversão de opt-out)
  if (portal === 'preferences' && portalAction) {
    return (
      <div className="app portal-mode">
        <PreferencesPortal action={portalAction} pubId={portalPubId ?? undefined} />
      </div>
    );
  }

  // PORTAL: formulário de atualização de publicadores (acesso por token, sem login)
  if (portal === 'publisher-form') {
    return (
      <div className="app portal-mode" style={{ padding: 0, display: 'block', background: '#F8FAFC' }}>
        <PublisherStatusForm token={portalToken ?? undefined} announcementsOnly={portalMode === 'cs'} />
      </div>
    );
  }

  // PORTAL: disponibilidade individual do publicador (acesso por token, sem login)
  if (portal === 'availability') {
    return (
      <div className="app portal-mode">
        <PublisherAvailabilityPortal token={portalToken ?? undefined} />
      </div>
    );
  }

  // PORTAL: onboarding de notificações web push
  if (portal === 'push-onboarding' && portalPubId) {
    return (
      <div className="app portal-mode">
        <PushOnboardingPortal publisherId={portalPubId} />
      </div>
    );
  }

  // Auth guard: show login if not authenticated
  if (authLoading) {
    return (
      <div style={{ minHeight: '100vh', background: '#0f172a', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ textAlign: 'center', color: '#94a3b8' }}>
          <div style={{ fontSize: '2.5rem', marginBottom: '1rem' }}>⏳</div>
          <p>Carregando...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || needs2FA) {
    return <LoginPage />;
  }

  const isFocusMode = portalAction === 'focus_part' && !!portalPartId;

  return <AuthenticatedApp onSignOut={signOut} userEmail={profile?.email || ''} isFocusMode={isFocusMode} focusPartId={isFocusMode ? portalPartId! : undefined} />;
}

function AuthenticatedApp({ onSignOut, userEmail, isFocusMode, focusPartId }: { onSignOut: () => void; userEmail: string, isFocusMode?: boolean, focusPartId?: string }) {
  const { profile, registerDeviceAuth, isAppUnlocked } = useAuth()
  const { permissions, isLoading: permissionsLoading } = usePermissions(profile)

  // Hook de consumo de flags de automação (import/geração mensal via Cron)
  useAutoFlags();

  // Sincroniza singleton de autoria de availability quando o perfil muda.
  // Garante que toda mudança de availability a partir do app admin grave o autor correto.
  useEffect(() => {
    if (profile) {
      const label = profile.full_name?.trim() || profile.email || 'Admin';
      setAvailabilityAuthor({
        source: 'admin_app',
        authorLabel: `Admin: ${label}`,
        authorId: profile.id,
      });
    }
  }, [profile]);

  // Ciclo simplificado (fase C): auto-conclusão de partes de semanas passadas no app load.
  // Single-flight (módulo-level guard) — roda 1x por carga da aba/janela, idempotente.
  useEffect(() => {
    if (!profile) return;
    if (markPastWeeksRan) return;
    markPastWeeksRan = true;
    workbookService.markPastWeeksAsCompleted()
      .then(count => {
        if (count > 0) console.log(`[App] auto-CONCLUIDA: ${count} parte(s) de semanas passadas`);
      })
      .catch(err => {
        console.warn('[App] markPastWeeksAsCompleted falhou (não-crítico):', err);
        markPastWeeksRan = false; // permite retry em próximo load
      });
  }, [profile]);

  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    // Non-admins default to 'agent' tab if they can't see 'workbook'
    return 'workbook' // will be corrected after permissions load
  })

  // UI State
  const [showPublisherForm, setShowPublisherForm] = useState(false)
  const [showDuplicateChecker, setShowDuplicateChecker] = useState(false)
  const [editingPublisher, setEditingPublisher] = useState<Publisher | null>(null)
  const [pendingImpediments, setPendingImpediments] = useState<{
    publisher: Publisher;
    impediments: ImpedimentEntry[];
    proceedSave: () => Promise<void>;
  } | null>(null)

  const [isSaving, setIsSaving] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [isChatAgentOpen, setIsChatAgentOpen] = useState(false)

  const handleInitialTabResolved = useCallback((savedTab: AppActiveTab) => {
    // Evita sobrescrever se uma ação de URL já definiu uma aba específica
    setActiveTab((current) => {
      if (isFocusMode) return 'workbook';
      if (current === 'agent') return current; // admin=true já forçou agent
      return savedTab;
    });
  }, [isFocusMode]);

  useEffect(() => {
    if (isFocusMode) setActiveTab('workbook');
  }, [isFocusMode]);

  const {
    publishers,
    setPublishers,
    workbookParts,
    historyRecords,
    isLoading,
    isWorkbookLoading,
    refreshWorkbookParts,
    refreshAllData,
  } = useAuthenticatedAppData({
    onInitialTabResolved: handleInitialTabResolved,
    onCriticalError: setStatusMessage,
  })

  // Redirect to first allowed tab if current tab is not permitted
  useEffect(() => {
    if (!permissionsLoading && !permissions.hasNoTabs() && !permissions.canViewTab(activeTab)) {
      // Find the first tab the user CAN view (fallback order)
      const FALLBACK_ORDER: ActiveTab[] = ['workbook', 'publishers', 'territories', 'communication', 'monthly-reports', 'backup', 'agent', 'admin'];
      const firstAllowed = FALLBACK_ORDER.find(t => permissions.canViewTab(t));
      if (firstAllowed) setActiveTab(firstAllowed);
    }
  }, [permissionsLoading])

  // Handle Admin Action Links (e.g., from WhatsApp notifications)
  const [initialAgentCommand, setInitialAgentCommand] = useState<string | null>(null);
  const [initialAgentWeekId, setInitialAgentWeekId] = useState<string | null>(null);

  // Persist active tab to Supabase
  const handleTabChange = async (tab: ActiveTab) => {
    if (isFocusMode) {
      alert("Você está no Modo Foco (através de um link de recusa). Remova o link da URL para navegar normalmente.");
      return;
    }
    setActiveTab(tab)
    try {
      await api.setSetting('activeTab', tab)
    } catch (e) {
      console.warn('Failed to save active tab preference', e)
    }
  }

  // Monitorar necessidade de WorkbookParts (S-140 / Agente)
  // Carrega apenas quando necessário para economizar recursos iniciais
  useEffect(() => {
    const needsParts = isChatAgentOpen || activeTab === 'agent' || activeTab === 'workbook';
    if (needsParts && workbookParts.length === 0 && !isWorkbookLoading) {
      refreshWorkbookParts();
    }
  }, [isChatAgentOpen, activeTab, workbookParts.length, isWorkbookLoading]);

  // Load workbook parts when ChatAgent opens OR Agent tab is active
  // (handled by the needsParts useEffect above — only when parts are empty)

  const savePublisher = async (publisher: Publisher) => {
    setIsSaving(true)
    setStatusMessage("Salvando publicador...")

    // Verificar se alterações causam impedimento em designações futuras
    if (editingPublisher) {
      try {
        const todayWeekId = getTodayWeekIdLocal();
        const impediments = findPublisherImpediments(
          editingPublisher,
          publisher,
          workbookParts,
          publishers,
          todayWeekId
        );
        if (impediments.length > 0) {
          setIsSaving(false)
          setStatusMessage(null)
          setPendingImpediments({
            publisher,
            impediments,
            proceedSave: async () => {
              setPendingImpediments(null)
              await doSavePublisher(publisher)
            },
          })
          return
        }
      } catch (err) {
        // Não bloquear o save por falha na verificação de impedimentos (dados legados etc.)
        console.warn('[savePublisher] findPublisherImpediments falhou, prosseguindo com save:', err)
      }
    }

    await doSavePublisher(publisher)
  }

  const doSavePublisher = async (publisher: Publisher) => {
    setIsSaving(true)
    setStatusMessage("Salvando publicador...")
    try {
      if (editingPublisher) {
        const result = await publisherMutationService.savePublisherWithPropagation(publisher, editingPublisher)
        setPublishers(prev => {
          let updated = prev.map(p => p.id === publisher.id ? result.publisher : p)
          // Optimistic: refletir back-link do novo cônjuge localmente
          if (publisher.spouseId) {
            updated = updated.map(p => p.id === publisher.spouseId ? { ...p, spouseId: publisher.id } : p)
          }
          // Optimistic: limpar back-link do cônjuge anterior
          if (editingPublisher.spouseId && editingPublisher.spouseId !== publisher.spouseId) {
            updated = updated.map(p => p.id === editingPublisher.spouseId ? { ...p, spouseId: undefined } : p)
          }
          return updated
        })
        setStatusMessage(result.renamed
          ? `✅ Publicador atualizado (${result.propagatedParts} designações sincronizadas)`
          : "✅ Publicador atualizado")
      } else {
        // Create new
        publisher.id = crypto.randomUUID()
        const result = await publisherMutationService.savePublisherWithPropagation(publisher)
        setPublishers(prev => [...prev, result.publisher])
        setStatusMessage("✅ Publicador criado")
      }
      setShowPublisherForm(false)
      setEditingPublisher(null)
    } catch (error) {
      console.error("Error saving publisher:", error)
      setStatusMessage("❌ Erro ao salvar publicador")
    } finally {
      setIsSaving(false)
      setTimeout(() => setStatusMessage(null), 3000)
    }
  }

  const deletePublisher = async (publisher: Publisher) => {
    if (!confirm(`Remover ${publisher.name}?`)) return

    setIsSaving(true)
    setStatusMessage("Removendo publicador...")
    try {
      await api.deletePublisher(publisher.id)
      setPublishers(prev => prev.filter(p => p.id !== publisher.id))
      setStatusMessage("✅ Publicador removido")
    } catch (error) {
      console.error("Error deleting publisher:", error)
      setStatusMessage("❌ Erro ao remover publicador")
    } finally {
      setIsSaving(false)
      setTimeout(() => setStatusMessage(null), 3000)
    }
  }

  const editPublisher = (publisher: Publisher) => {
    setEditingPublisher(publisher)
    setShowPublisherForm(true)
  }

  // Handle Admin Action Links effect — TWO STAGES:
  // Stage 1: On mount — capture URL params, switch tab, set command (no data dependency)
  // Stage 2: Once data loads — resolve weekId from partId for correct week focus
  const pendingReplacePartIdRef = useRef<string | null>(null);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const admin = urlParams.get('admin');
    const action = urlParams.get('action');
    const partId = urlParams.get('id') || urlParams.get('partId');

    if (admin === 'true' && action === 'replace' && partId) {
      console.log(`[App] Admin action detected: replace part ${partId}`);

      // Force switch to agent tab IMMEDIATELY (before data loads)
      setActiveTab('agent');

      // Set command with [ID: UUID] format — agent resolves on its own
      setInitialAgentCommand(`Sugerir substitutos recomendados para a parte [ID: ${partId}]`);

      // Store partId for Stage 2 (weekId resolution after data loads)
      pendingReplacePartIdRef.current = partId;

      // Force data load to ensure workbookParts are available for the agent
      refreshWorkbookParts();

      // Clean URL to prevent re-trigger on refresh
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []); // Stage 1: Runs once on mount

  // Stage 2: Resolve weekId once workbookParts loads
  useEffect(() => {
    const pendingPartId = pendingReplacePartIdRef.current;
    if (!pendingPartId || workbookParts.length === 0) return;

    const part = workbookParts.find(p => p.id === pendingPartId);
    if (part) {
      console.log(`[App] Stage 2: Resolved weekId=${part.weekId} for partId=${pendingPartId}`);
      setInitialAgentWeekId(part.weekId);
    } else {
      console.warn(`[App] Stage 2: Part ${pendingPartId} not found in loaded data`);
    }

    // Clear pending to avoid re-resolution
    pendingReplacePartIdRef.current = null;
  }, [workbookParts]); // Stage 2: Runs when data becomes available

  // Guard: Bloqueio Biométrico (deve vir ANTES das views, mas DEPOIS de todos os hooks para evitar React Error 310)
  if (!isAppUnlocked) {
    return <AppLockScreen />;
  }

  // Guard: publicador comum sem nenhuma aba admin → view simplificada
  if (!permissionsLoading && permissions.hasNoTabs()) {
    return (
      <>
        <ForceBiometricModal />
        <PublisherHomeView onSignOut={onSignOut} userEmail={userEmail} />
      </>
    );
  }

  if (isLoading) {
    return (
      <div className="loading-screen">
        <div className="spinner"></div>
        <p>Carregando dados do servidor...</p>
      </div>
    )
  }

  return (
    <div className="app">
      <PwaInstallBanner />
      <header className="app-header">
        <div className="logo">
          <h1>RVM Designações</h1>
          <span className="subtitle">Sistema Unificado</span>
        </div>

        {/* Status Indicator */}
        {statusMessage && (
          <div style={{ marginLeft: '20px', fontSize: '0.9em', color: isSaving ? '#fff' : '#4caf50', display: 'flex', alignItems: 'center', gap: '8px' }}>
            {isSaving && <div className="spinner" style={{ width: '12px', height: '12px', borderWidth: '2px' }}></div>}
            {statusMessage}
          </div>
        )}

        <nav className="main-nav">
          {permissions.canViewTab('workbook') && <button
            className={`nav-btn ${activeTab === 'workbook' ? 'active' : ''}`}
            onClick={() => handleTabChange('workbook')}
            title="Gerenciador de Apostila"
          >
            📖 Apostila
          </button>}
          {/* Aba 'Aprovações' removida em 2026-05-22 (ciclo simplificado fase E). */}
          {permissions.canViewTab('publishers') && <button
            className={`nav-btn ${activeTab === 'publishers' ? 'active' : ''}`}
            onClick={() => handleTabChange('publishers')}
          >
            👥 Publicadores
          </button>}
          {permissions.canViewTab('territories') && <button
            className={`nav-btn ${activeTab === 'territories' ? 'active' : ''}`}
            onClick={() => handleTabChange('territories')}
            title="Gerenciar de Territórios"
          >
            🌍 Territórios
          </button>}
          {permissions.canViewTab('backup') && <button
            className={`nav-btn ${activeTab === 'backup' ? 'active' : ''}`}
            onClick={() => handleTabChange('backup')}
            title="Backup e Restauração"
          >
            💾 Backup
          </button>}

          {permissions.canViewTab('communication') && <button
            className={`nav-btn ${activeTab === 'communication' ? 'active' : ''}`}
            onClick={() => handleTabChange('communication')}
            title="Hub de Comunicação"
            style={{ position: 'relative' }}
          >
            💬 Comunicação
          </button>}

          {permissions.canViewTab('monthly-reports') && <button
            className={`nav-btn ${activeTab === 'monthly-reports' ? 'active' : ''}`}
            onClick={() => handleTabChange('monthly-reports')}
            title="Relatório Mensal (RM)"
          >
            🗓️ Relatório Mensal
          </button>}

          {permissions.canViewTab('admin') && <button
            className={`nav-btn ${activeTab === 'admin' ? 'active' : ''}`}
            onClick={() => handleTabChange('admin')}
            title="Admin Dashboard (Resilience)"
            style={{ 
              background: activeTab === 'admin' ? '#10B981' : 'transparent', 
              border: activeTab === 'admin' ? 'none' : '1px solid #10B981', 
              color: activeTab === 'admin' ? 'white' : '#10B981',
            }}
          >
            📊 Admin
          </button>}
          {permissions.canViewTab('s38-profiles') && <button
            className={`nav-btn ${activeTab === 's38-profiles' ? 'active' : ''}`}
            onClick={() => handleTabChange('s38-profiles')}
            title="Diretrizes S-38 Oficiais"
            style={{ 
              background: activeTab === 's38-profiles' ? '#10B981' : 'transparent', 
              border: activeTab === 's38-profiles' ? 'none' : '1px solid #10B981', 
              color: activeTab === 's38-profiles' ? 'white' : '#10B981',
            }}
          >
            📖 S-38
          </button>}
          {permissions.canViewTab('agent') ? (
            <button
              className={`nav-btn ${activeTab === 'agent' ? 'active' : ''}`}
              onClick={() => handleTabChange('agent')}
              title="Agente Poderoso"
              style={{ background: activeTab === 'agent' ? '#4F46E5' : 'transparent', border: activeTab === 'agent' ? 'none' : '1px solid #4F46E5' }}
            >
              🤖 Agente
            </button>
          ) : null}
        </nav>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginLeft: 'auto', flexShrink: 0 }}>
          <CrossUiSwitcher
            capabilities={permissions.getCapabilities()}
            isAdmin={permissions.isFullAdmin()}
            currentShell="classic_rvm"
            variant="dark"
          />
          <span style={{ color: '#94a3b8', fontSize: '0.75rem' }} title={userEmail}>
            👤 {userEmail.split('@')[0]}
          </span>
          {/* O botão "Ativar Biometria" foi removido pois o cadastro agora é obrigatório e gerenciado pelo ForceBiometricModal ANTES do usuário acessar a interface. */}
          <button
            onClick={onSignOut}
            style={{
              background: 'transparent',
              border: '1px solid #ef4444',
              color: '#ef4444',
              borderRadius: '0.5rem',
              padding: '0.35rem 0.75rem',
              fontSize: '0.75rem',
              cursor: 'pointer',
              fontWeight: 600,
            }}
            title="Sair"
          >
            Sair
          </button>
        </div>
      </header>

      <main className="main-content">
        <Suspense fallback={<div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '2rem' }}>
          <div style={{ textAlign: 'center', color: '#9ca3af' }}>
            <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>⏳</div>
            Carregando...
          </div>
        </div>}>
          {/* Workbook */}
          {activeTab === 'workbook' && (
            <WorkbookManager
              publishers={publishers}
              isActive={true}
              canSendZap={permissions.canSendZap()}
              focusPartId={focusPartId}
            />
          )}

          {/* Approvals: aba removida em 2026-05-22 (ciclo simplificado fase E). */}

          {/* Publishers */}
          {activeTab === 'publishers' && (
            <>
              <div className="publishers-page">
                <div className="page-header">
                  <h2>Publicadores</h2>
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <button
                      className="btn-secondary"
                      onClick={() => setShowDuplicateChecker(true)}
                      style={{ background: '#f59e0b', color: '#000' }}
                    >
                      🔍 Verificar Duplicatas
                    </button>
                    <button
                      className="btn-primary"
                      onClick={() => setShowPublisherForm(true)}
                    >
                      + Novo Publicador
                    </button>
                  </div>
                </div>
                <PublisherList
                  publishers={publishers}
                  onEdit={editPublisher}
                  onDelete={deletePublisher}
                />
              </div>
              {showDuplicateChecker && (
                <PublisherDuplicateChecker
                  publishers={publishers}
                  onDelete={(id) => {
                    const pub = publishers.find(p => p.id === id);
                    if (pub) deletePublisher(pub);
                  }}
                  onClose={() => setShowDuplicateChecker(false)}
                />
              )}
            </>
          )}

          {/* Territories */}
          {activeTab === 'territories' && (
            <TerritoryManager />
          )}

          {/* Communication */}
          {activeTab === 'communication' && (
            <CommunicationTab />
          )}

          {/* Monthly Reports (RM) */}
          {activeTab === 'monthly-reports' && (
            <MonthlyReportTab />
          )}

          {/* Agent Tab */}
          {activeTab === 'agent' && (
            <AgentTabContent
              publishers={publishers}
              workbookParts={workbookParts}
              historyRecords={historyRecords}
              refreshWorkbookParts={refreshAllData}
              isWorkbookLoading={isWorkbookLoading}
              initialCommand={initialAgentCommand || undefined}
              initialWeekId={initialAgentWeekId || undefined}
              accessLevel={permissions.getAccessLevel()}
              showControlPanel={permissions.canSeeAgentControlPanel()}
              canSendZap={permissions.canSendZap()}
            />
          )}

          {/* Backup */}
          {activeTab === 'backup' && (
            <BackupRestore />
          )}

          {/* Admin Dashboard */}
          {activeTab === 'admin' && (
            <div className="admin-container">
              <AvailabilityChangesBanner
                publishers={publishers}
                workbookParts={workbookParts}
                onPartsRefresh={refreshWorkbookParts}
              />
              <ConfirmationRefusalsBanner
                publishers={publishers}
                workbookParts={workbookParts}
                onPartsRefresh={refreshWorkbookParts}
              />
              <PublisherProfileChangesBanner />
              <AdminDashboard />
            </div>
          )}

          {/* S-38 Profiles Tab */}
          {activeTab === 's38-profiles' && (
            <S38ProfilesTab 
              publishers={publishers}
              onPublishersChange={refreshAllData}
            />
          )}
        </Suspense>
      </main>

      {showPublisherForm && (
        <PublisherForm
          publisher={editingPublisher}
          publishers={publishers}
          onSave={savePublisher}
          onCancel={() => {
            setShowPublisherForm(false)
            setEditingPublisher(null)
          }}
        />
      )}

      {/* Impediment confirmation modal */}
      {pendingImpediments && (
        <PublisherImpedimentModal
          publisherName={pendingImpediments.publisher.name}
          impediments={pendingImpediments.impediments}
          onConfirmAndCancel={async () => {
            await reflectPublisherImpediments(
              pendingImpediments.publisher.name,
              pendingImpediments.impediments
            )
            await pendingImpediments.proceedSave();
          }}
          onSaveOnly={() => { pendingImpediments.proceedSave(); }}
          onCancel={() => { setPendingImpediments(null); setIsSaving(false); }}
        />
      )}

      {/* Chat Agent Modal */}
      <ChatAgent
        isOpen={isChatAgentOpen}
        onClose={() => setIsChatAgentOpen(false)}
        publishers={publishers}
        parts={workbookParts}
        history={historyRecords} // Passando histórico completo
        initialCommand={initialAgentCommand}
        initialWeekId={initialAgentWeekId}
      />

      <ForceBiometricModal />

      {/* Floating Chat Button (Hidden in Agent Tab) */}
      {activeTab !== 'agent' && (
        <button
          onClick={() => setIsChatAgentOpen(true)}
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            width: '60px',
            height: '60px',
            borderRadius: '50%',
            background: 'linear-gradient(135deg, #8B5CF6 0%, #6366F1 100%)',
            color: 'white',
            border: 'none',
            boxShadow: '0 8px 24px rgba(139, 92, 246, 0.4)',
            cursor: 'pointer',
            fontSize: '28px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'transform 0.2s, box-shadow 0.2s',
            zIndex: 9000,
          }}
          onMouseOver={e => {
            e.currentTarget.style.transform = 'scale(1.1)';
            e.currentTarget.style.boxShadow = '0 12px 32px rgba(139, 92, 246, 0.5)';
          }}
          onMouseOut={e => {
            e.currentTarget.style.transform = 'scale(1)';
            e.currentTarget.style.boxShadow = '0 8px 24px rgba(139, 92, 246, 0.4)';
          }}
          title="Assistente RVM"
        >
          🤖
        </button>
      )}
    </div>
  )
}

function AgentTabContent({ publishers, workbookParts, isWorkbookLoading, historyRecords, refreshWorkbookParts, initialCommand, initialWeekId, accessLevel = 'publisher', showControlPanel = false, canSendZap = false }: {
  publishers: Publisher[];
  workbookParts: WorkbookPart[];
  isWorkbookLoading: boolean;
  historyRecords: HistoryRecord[];
  refreshWorkbookParts: () => void;
  initialCommand?: string;
  initialWeekId?: string;
  accessLevel?: 'elder' | 'publisher';
  showControlPanel?: boolean;
  canSendZap?: boolean;
}) {
  const weekParts = useMemo(() => {
    return workbookParts.reduce((acc, part) => {
      if (!acc[part.weekId]) acc[part.weekId] = [];
      acc[part.weekId].push(part);
      return acc;
    }, {} as Record<string, WorkbookPart[]>);
  }, [workbookParts]);

  const weekOrder = useMemo(() => Object.keys(weekParts).sort(), [weekParts]);

  return <PowerfulAgentTab
    publishers={publishers}
    parts={workbookParts}
    isWorkbookLoading={isWorkbookLoading}
    weekParts={weekParts}
    weekOrder={weekOrder}
    historyRecords={historyRecords}
    onDataChange={refreshWorkbookParts}
    initialCommand={initialCommand}
    initialWeekId={initialWeekId}
    accessLevel={accessLevel}
    showControlPanel={showControlPanel}
    canSendZap={canSendZap}
  />;
}

export default App
