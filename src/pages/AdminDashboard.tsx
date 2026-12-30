import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import {
    BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell
} from 'recharts';
import './AdminDashboard.css';

interface CacheItem {
    id: string;
    prompt_preview: string;
    thinking_level: string;
    model_used: string;
    created_at: string;
}

import { ELIGIBILITY_RULES_VERSION } from '../services/eligibilityService';
import { RULES_TEXT_VERSION } from '../services/contextBuilder.ts';
import { AuthLogsPanel } from '../components/admin/AuthLogsPanel';
import { AuthSystemConfigPanel } from '../components/admin/AuthSystemConfigPanel';
import { PermissionManager } from '../components/admin/PermissionManager';
import { EngineRulesPanel } from '../components/admin/EngineRulesPanel';
import { PublisherFormLinkManager } from '../components/admin/PublisherFormLinkManager';
import { AvailabilityLinkManager } from '../components/admin/AvailabilityLinkManager';
import { OrphanAuditPanel } from '../components/admin/OrphanAuditPanel';
import { MyAssignmentsPortalManager } from '../components/admin/MyAssignmentsPortalManager';
import { ZApiConfigPanel, ZApiApprovalPanel } from '../components/admin/ZApiConfigPanel';
import { CommunicationLogPanel } from '../components/admin/CommunicationLogPanel';
import { UiAccessManager, SyncGovernanceSummary } from '../components/admin/UiAccessManager';
import { useAuth } from '../context/AuthContext';
import { fetchCanonicalAdmin5WLog } from '../services/canonicalAdminLogService';

type AdminSubTab = 'overview' | 'governance' | 'engine' | 'orphans';

const ADMIN_SUB_TABS: Array<{ id: AdminSubTab; label: string; eyebrow: string }> = [
    { id: 'overview', label: 'Visão Geral', eyebrow: 'Core' },
    { id: 'governance', label: 'Governança', eyebrow: 'Segurança e Integrações' },
    { id: 'engine', label: 'Motor de Rotação', eyebrow: 'Regras' },
    { id: 'orphans', label: 'Auditoria de Órfãs', eyebrow: 'Importação' },
];

const GOVERNANCE_SECTIONS = [
    { id: 'identity', label: 'Identidade e autenticação' },
    { id: 'access', label: 'Permissões e acesso às UIs' },
    { id: 'messaging', label: 'WhatsApp e automações' },
    { id: 'portals', label: 'Links, portais e acessos temporários' },
    { id: 'integrations', label: 'Integrações e Sync' },
    { id: 'audit', label: 'Auditoria 5 W’s' },
] as const;
type GovernanceSection = typeof GOVERNANCE_SECTIONS[number]['id'];

export function AdminDashboard() {
    const [cacheItems, setCacheItems] = useState<CacheItem[]>([]);
    const [canonicalPulse, setCanonicalPulse] = useState<{ total7d: number; alerts7d: number } | null>(null);
    const [loading, setLoading] = useState(true);
    const [activeSubTab, setActiveSubTab] = useState<AdminSubTab>('overview');
    const [governanceSection, setGovernanceSection] = useState<GovernanceSection>('identity');
    const [stats, setStats] = useState({
        total: 0,
        byModel: [] as { name: string; value: number }[],
        byLevel: [] as { name: string; value: number }[]
    });
    const { profile } = useAuth();

    useEffect(() => {
        fetchStats();
        syncAdminTimezone();
    }, []);

    const syncAdminTimezone = async () => {
        try {
            const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
            if (timeZone) {
                await supabase
                    .from('app_settings')
                    .upsert(
                        { key: 'congregation_timezone', value: timeZone },
                        { onConflict: 'key' }
                    );
            }
        } catch (e) {
            console.error('Failed to sync admin timezone', e);
        }
    };

    const fetchStats = async () => {
        try {
            setLoading(true);

            // Fetch Cache Stats
            const { data: cacheData, error: cacheError } = await supabase
                .from('ai_intent_cache')
                .select('id, prompt_preview, thinking_level, model_used, created_at')
                .order('created_at', { ascending: false })
                .limit(50); // Reduced limit for performance

            if (cacheError) throw cacheError;

            if (cacheData) {
                setCacheItems(cacheData);
                processStats(cacheData);
            }

            // Resumo rápido 7 dias do Log Canônico 5 W's
            try {
                const pulse = await fetchCanonicalAdmin5WLog({ daysBack: 7, limit: 10, offset: 0 });
                const alerts7d =
                    (pulse.summaryBySeverity.warn || 0) +
                    (pulse.summaryBySeverity.error || 0) +
                    (pulse.summaryBySeverity.critical || 0);
                setCanonicalPulse({ total7d: pulse.total, alerts7d });
            } catch {
                setCanonicalPulse(null);
            }

        } catch (err) {
            console.error('Error fetching dashboard stats:', err);
        } finally {
            setLoading(false);
        }
    };

    const processStats = (data: CacheItem[]) => {
        const modelCount: Record<string, number> = {};
        const levelCount: Record<string, number> = {};

        data.forEach(item => {
            const cleanModel = item.model_used.replace('models/', '');
            modelCount[cleanModel] = (modelCount[cleanModel] || 0) + 1;
            levelCount[item.thinking_level] = (levelCount[item.thinking_level] || 0) + 1;
        });

        setStats({
            total: data.length,
            byModel: Object.entries(modelCount).map(([name, value]) => ({ name, value })),
            byLevel: Object.entries(levelCount).map(([name, value]) => ({ name, value }))
        });
    };

    const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884d8'];
    const activeSubTabIndex = ADMIN_SUB_TABS.findIndex(tab => tab.id === activeSubTab);
    const topModel = [...stats.byModel].sort((a, b) => b.value - a.value)[0]?.name || 'N/A';
    const topLevel = [...stats.byLevel].sort((a, b) => b.value - a.value)[0]?.name || 'N/A';

    const goToAdjacentTab = (direction: -1 | 1) => {
        const nextIndex = activeSubTabIndex + direction;
        if (nextIndex < 0 || nextIndex >= ADMIN_SUB_TABS.length) return;
        setActiveSubTab(ADMIN_SUB_TABS[nextIndex].id);
    };

    if (loading) {
        return (
            <div className="admin-dashboard-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <div style={{ fontSize: '1.1rem', color: '#6b7280' }}>Carregando painel administrativo...</div>
            </div>
        );
    }

    return (
        <div className="admin-dashboard-container">
            <div className="admin-dashboard-wrapper">
                <header className="admin-header">
                    <h1>🛡️ Painel Administrativo RVM</h1>
                    <p>Auditoria canônica 5 W&apos;s, governança de acessos, motor determinístico e automações</p>
                </header>

                <section className="admin-subtabs-shell">
                    <div className="admin-subtabs-toolbar">
                        <div className="admin-subtabs-strip" role="tablist" aria-label="Seções da aba Admin">
                            {ADMIN_SUB_TABS.map(tab => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={activeSubTab === tab.id}
                                    className={`admin-subtab-pill ${activeSubTab === tab.id ? 'active' : ''}`}
                                    onClick={() => setActiveSubTab(tab.id)}
                                >
                                    <span className="admin-subtab-eyebrow">{tab.eyebrow}</span>
                                    <span className="admin-subtab-label">{tab.label}</span>
                                </button>
                            ))}
                        </div>

                        <div className="admin-subtabs-nav">
                            <button
                                type="button"
                                className="admin-carousel-arrow"
                                onClick={() => goToAdjacentTab(-1)}
                                disabled={activeSubTabIndex === 0}
                                aria-label="Sub-aba anterior"
                            >
                                ←
                            </button>
                            <button
                                type="button"
                                className="admin-carousel-arrow"
                                onClick={() => goToAdjacentTab(1)}
                                disabled={activeSubTabIndex === ADMIN_SUB_TABS.length - 1}
                                aria-label="Próxima sub-aba"
                            >
                                →
                            </button>
                        </div>
                    </div>

                    <div className="admin-carousel-window">
                        <div
                            className="admin-carousel-track"
                            style={{ transform: `translateX(-${activeSubTabIndex * 100}%)` }}
                        >
                            <section className="admin-carousel-panel" role="tabpanel" aria-label="Visão Geral">
                                <div className="admin-panel-stack">
                                    <div className="admin-overview-hero">
                                        <div>
                                            <p className="admin-overview-kicker">Core Intelligence</p>
                                            <h2>Radar Operacional do ecossistema Admin</h2>
                                            <p>
                                                Cache, modelos, níveis de raciocínio e alertas técnicos concentrados numa visão única.
                                            </p>
                                        </div>
                                        <div className="admin-overview-badge">{stats.total} registros em cache</div>
                                    </div>

                                    <div className="admin-audit-banner">
                                        <div className="admin-audit-header">
                                            <h3>🛡️ Auditoria de Regras (Code vs Agent)</h3>
                                            <div className={`admin-audit-status ${ELIGIBILITY_RULES_VERSION === RULES_TEXT_VERSION ? 'ok' : 'error'}`}>
                                                {ELIGIBILITY_RULES_VERSION === RULES_TEXT_VERSION ? '✅ SINCRONIZADO' : '❌ ERRO DE SINCRONIA'}
                                            </div>
                                        </div>
                                        <div className="admin-audit-grid">
                                            <div>
                                                <span>Versão Código</span>
                                                <strong>{ELIGIBILITY_RULES_VERSION}</strong>
                                            </div>
                                            <div>
                                                <span>Versão Texto</span>
                                                <strong>{RULES_TEXT_VERSION}</strong>
                                            </div>
                                        </div>
                                        {ELIGIBILITY_RULES_VERSION !== RULES_TEXT_VERSION && (
                                            <div className="admin-audit-warning">
                                                ⚠️ As regras lidas pelo agente estão desatualizadas em relação ao código. Atualize `contextBuilder.ts`.
                                            </div>
                                        )}
                                    </div>

                                    <div className="stats-grid">
                                        <div className="stat-card" style={{ cursor: 'pointer' }} onClick={() => { setGovernanceSection('audit'); setActiveSubTab('governance'); }}>
                                            <h3 className="stat-title">Log Canônico 5 W&apos;s (7d)</h3>
                                            <div className="stat-value-container">
                                                <p className="stat-value">{canonicalPulse ? canonicalPulse.total7d : '—'}</p>
                                                <span className="stat-unit">eventos</span>
                                            </div>
                                            <p className="stat-description">
                                                {canonicalPulse
                                                    ? `${canonicalPulse.alerts7d} aviso(s)/erro(s) · Clique para abrir`
                                                    : 'Clique para inspecionar o Log Canônico 5 W\'s'}
                                            </p>
                                        </div>

                                        <div className="stat-card">
                                            <h3 className="stat-title">Intenções em Cache</h3>
                                            <div className="stat-value-container">
                                                <p className="stat-value">{stats.total}</p>
                                                <span className="stat-unit">registros</span>
                                            </div>
                                            <p className="stat-description">Economia direta de tokens e latência</p>
                                        </div>

                                        <div className="stat-card">
                                            <h3 className="stat-title">Modelo Mais Utilizado</h3>
                                            <p className="stat-value" style={{ fontSize: '1.5rem', marginTop: '12px' }}>
                                                {topModel}
                                            </p>
                                            <p className="stat-description">Nível predominante: {topLevel}</p>
                                        </div>
                                    </div>

                                    <div className="charts-grid">
                                        <div className="chart-card">
                                            <h3 className="chart-title">Distribuição de Modelos</h3>
                                            <div style={{ flex: 1, width: '100%' }}>
                                                {stats.total > 0 ? (
                                                    <ResponsiveContainer width="100%" height={350} minWidth={1}>
                                                        <PieChart>
                                                            <Pie
                                                                data={stats.byModel}
                                                                cx="50%"
                                                                cy="50%"
                                                                innerRadius={60}
                                                                outerRadius={80}
                                                                fill="#8884d8"
                                                                paddingAngle={5}
                                                                dataKey="value"
                                                            >
                                                                {stats.byModel.map((_entry, index) => (
                                                                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                                                ))}
                                                            </Pie>
                                                            <Tooltip
                                                                contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)' }}
                                                            />
                                                            <Legend verticalAlign="bottom" height={36} iconType="circle" />
                                                        </PieChart>
                                                    </ResponsiveContainer>
                                                ) : (
                                                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#d1d5db' }}>
                                                        <span style={{ fontSize: '2rem', marginBottom: '8px' }}>📊</span>
                                                        <p>Nenhum dado coletado ainda</p>
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        <div className="chart-card">
                                            <h3 className="chart-title">Níveis de Raciocínio (Thinking Levels)</h3>
                                            <div style={{ flex: 1, width: '100%' }}>
                                                {stats.total > 0 ? (
                                                    <ResponsiveContainer width="100%" height={350} minWidth={1}>
                                                        <BarChart data={stats.byLevel} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                                                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                                                            <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#9CA3AF' }} dy={10} />
                                                            <YAxis axisLine={false} tickLine={false} tick={{ fill: '#9CA3AF' }} />
                                                            <Tooltip
                                                                cursor={{ fill: '#f9fafb' }}
                                                                contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)' }}
                                                            />
                                                            <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                                                                {stats.byLevel.map((_entry, index) => (
                                                                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                                                ))}
                                                            </Bar>
                                                        </BarChart>
                                                    </ResponsiveContainer>
                                                ) : (
                                                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#d1d5db' }}>
                                                        <span style={{ fontSize: '2rem', marginBottom: '8px' }}>🧠</span>
                                                        <p>Aguardando interações...</p>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="table-card">
                                        <div className="table-header">
                                            <h3>Fluxo de Atividade Recente</h3>
                                            <span className="live-badge">Live</span>
                                        </div>
                                        <div className="table-responsive">
                                            <table className="styled-table">
                                                <thead>
                                                    <tr>
                                                        <th>Horário</th>
                                                        <th>Nível</th>
                                                        <th>Modelo</th>
                                                        <th>Preview do Prompt</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {cacheItems.length > 0 ? cacheItems.map(item => (
                                                        <tr key={item.id}>
                                                            <td>
                                                                {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                                                            </td>
                                                            <td>
                                                                <span className={`level-badge ${item.thinking_level.toLowerCase()}`}>
                                                                    {item.thinking_level}
                                                                </span>
                                                            </td>
                                                            <td style={{ fontWeight: 500, color: '#111827' }}>
                                                                {item.model_used.replace('models/', '')}
                                                            </td>
                                                            <td>
                                                                <div className="prompt-preview">
                                                                    {item.prompt_preview || 'No preview available'}
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    )) : (
                                                        <tr>
                                                            <td colSpan={4} style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}>
                                                                Nenhuma atividade registrada no cache ainda.
                                                            </td>
                                                        </tr>
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                </div>
                            </section>


<section className="admin-carousel-panel" role="tabpanel" aria-label="Governança">
  <div className="admin-panel-stack">
    <div className="table-card admin-panel-card">
      <div className="table-header"><h3>Governança — identidade, acesso, comunicação e integrações</h3></div>
      <div style={{padding:16}}>
        <p>Identidade verificada, concessões de entrada e permissões internas são decisões distintas. O WhatsApp fornece evidências; não concede acesso às UIs.</p>
        <div role="tablist" aria-label="Seções de Governança" style={{display:'flex',flexWrap:'wrap',gap:8}}>
          {GOVERNANCE_SECTIONS.map(section => <button key={section.id} type="button" role="tab" aria-selected={governanceSection === section.id} className={`admin-subtab-pill ${governanceSection === section.id ? 'active' : ''}`} onClick={() => setGovernanceSection(section.id)}>{section.label}</button>)}
        </div>
      </div>
    </div>
    {activeSubTab === 'governance' && <div role="tabpanel" aria-label={GOVERNANCE_SECTIONS.find(x=>x.id===governanceSection)?.label} className="admin-panel-stack">
{governanceSection === 'identity' && <>
                                <div className="table-card admin-panel-card" style={{ marginBottom: '20px' }}>
                                    <div className="table-header">
                                        <h3>⚙️ Modo Global de Autenticação</h3>
                                    </div>
                                    <div style={{ padding: '16px' }}>
                                        <AuthSystemConfigPanel />
                                    </div>
                                </div>

                                <div className="table-card admin-panel-card"><div className="table-header"><h3>Aprovação individual por evidência WhatsApp</h3></div><ZApiApprovalPanel /></div>

                                <div className="table-card admin-panel-card">
                                    <div className="table-header">
                                        <h3>🔐 Histórico de Autenticação & Transações</h3>
                                    </div>
                                    <AuthLogsPanel />
                                </div>

</>}
{governanceSection === 'access' && <>
                                <div className="table-card admin-panel-card">
                                    <div className="table-header">
                                        <h3>🛡️ Gerenciamento de Permissões</h3>
                                    </div>
                                    <div style={{ padding: '16px' }}>
                                        <PermissionManager />
                                    </div>
                                </div>

                                <div className="table-card admin-panel-card">
                                    <div className="table-header">
                                        <h3>🌐 Governança de Entrada nas 4 UIs (V-6 / V-7)</h3>
                                    </div>
                                    <UiAccessManager />
                                </div>
                            </>}
{governanceSection === 'messaging' && <>
                                <div className="table-card admin-panel-card">
                                    <div className="table-header">
                                        <h3>🤖 Automação WhatsApp (Z-API)</h3>
                                    </div>
                                    <ZApiConfigPanel />
                                </div>
                            </>}
{governanceSection === 'portals' && <>
                                <div className="table-card admin-panel-card">
                                    <div className="table-header">
                                        <h3>🔗 Links de Atualização de Publicadores</h3>
                                    </div>
                                    <div style={{ padding: '16px' }}>
                                        <PublisherFormLinkManager adminEmail={profile?.email ?? undefined} />
                                    </div>
                                </div>

                                <div className="table-card admin-panel-card">
                                    <div className="table-header">
                                        <h3>📅 Links de Disponibilidade Individual</h3>
                                    </div>
                                    <div style={{ padding: '16px' }}>
                                        <AvailabilityLinkManager adminEmail={profile?.email ?? undefined} />
                                    </div>
                                </div>

                                <div className="table-card admin-panel-card">
                                    <div className="table-header">
                                        <h3>📋 Portal Minhas Designações</h3>
                                    </div>
                                    <div style={{ padding: '16px' }}>
                                        <MyAssignmentsPortalManager adminEmail={profile?.email ?? undefined} />
                                    </div>
                                </div>

<div className="table-card admin-panel-card"><div className="table-header"><h3>Acesso temporário SC</h3></div><p style={{padding:16}}>A emissão e revogação de códigos de acesso somente leitura continuam no painel Configurações da UI 4, pelo DAV. Não há uma segunda autoridade de emissão.</p></div></>}
{governanceSection === 'integrations' && <><div className="table-card admin-panel-card"><div className="table-header"><h3>Governança do Sync bidirecional</h3></div><SyncGovernanceSummary /></div></>}
{governanceSection === 'audit' && <>
                                <div className="table-card admin-panel-card">
                                    <div className="table-header">
                                        <h3>📜 Log Canônico 5 W&apos;s (Interações, Mensageria &amp; Ocorrências Técnicas)</h3>
                                    </div>
                                    <CommunicationLogPanel />
                                </div>
                            </>}
</div>}
</div></section>
<section className="admin-carousel-panel" role="tabpanel" aria-label="Motor de Rotação">
                                <div className="table-card admin-panel-card">
                                    <div className="table-header">
                                        <h3>⚙️ Regras do Motor de Rotação</h3>
                                    </div>
                                    <EngineRulesPanel />
                                </div>
                            </section>
<section className="admin-carousel-panel" role="tabpanel" aria-label="Auditoria de Órfãs">
                                <div className="table-card admin-panel-card">
                                    <div className="table-header">
                                        <h3>🔍 Auditoria de Designações Órfãs</h3>
                                    </div>
                                    <OrphanAuditPanel />
                                </div>
                            </section>

                        </div>
                    </div>
                </section>
            </div>
        </div>
    );
}

// Default export for lazy loading
export default AdminDashboard;
