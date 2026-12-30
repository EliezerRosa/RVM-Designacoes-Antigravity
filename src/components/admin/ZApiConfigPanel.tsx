import { useAdminGovernanceCommand } from './useAdminGovernanceCommand';
import { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { supabase } from '../../lib/supabase';
import { OnboardingBatchModal } from './OnboardingBatchModal';
import { ZApiGroupSyncModal } from './ZApiGroupSyncModal';
import { ZApiMemberSearchPanel } from './ZApiMemberSearchPanel';
import { AutomationScheduleModal } from './AutomationScheduleModal';
import { PushSubscribeButton } from '../PushSubscribeButton';

export function ZApiConfigPanel() {
    const { guard } = useAdminGovernanceCommand();
    const [isActive, setIsActive] = useState(false);
    const [groupId, setGroupId] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [triggeringCron, setTriggeringCron] = useState(false);
    const [message, setMessage] = useState('');
    
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);

    useEffect(() => {
        loadSettings();
    }, []);

    const loadSettings = async () => {
        try {
            setLoading(true);
            const active = await api.getSetting<string | boolean>('zapi_automation_active', false);
            const group = await api.getSetting<string>('zapi_group_id', '');
            setIsActive(active === 'true' || active === true);
            setGroupId(group || '');
        } catch (err) {
            console.error('Erro ao carregar configs Z-API', err);
        } finally {
            setLoading(false);
        }
    };

    const handleSave = guard('governance.configureZApi', 'Confirma salvar a configuração da Z-API?', async () => {
        try {
            setSaving(true);
            setMessage('');
            await api.setSetting('zapi_automation_active', isActive ? 'true' : 'false');
            await api.setSetting('zapi_group_id', groupId.trim());
            setMessage('Configurações salvas com sucesso!');
            setTimeout(() => setMessage(''), 3000);
        } catch (err) {
            setMessage('Erro ao salvar configurações.');
            console.error(err);
        } finally {
            setSaving(false);
        }
    });

    const handleTriggerCron = guard('governance.triggerReminders', 'Confirma acionar a fila de lembretes reais agora?', async () => {
        try {
            setTriggeringCron(true);
            const { error } = await supabase.functions.invoke('cron-whatsapp-reminders');
            if (error) throw error;
            alert('✅ Motor de lembretes Z-API acionado com sucesso! Acompanhe os resultados no Log Canônico 5 W\'s.');
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            console.error('Erro ao acionar cron:', err);
            alert(`Erro ao acionar cron: ${msg}`);
        } finally {
            setTriggeringCron(false);
        }
    });

    if (loading) return <div>Carregando configurações...</div>;

    return (
        <div className="zapi-config-panel" style={{ padding: '20px' }}>
            <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '1.1rem', cursor: 'pointer' }}>
                    <input 
                        type="checkbox" 
                        checked={isActive} 
                        onChange={e => setIsActive(e.target.checked)}
                        style={{ width: '20px', height: '20px' }}
                    />
                    <strong>Ativar Automação Z-API Background</strong>
                </label>
                <p style={{ margin: '8px 0 0 30px', color: '#94a3b8' }}>
                    Quando ativado, o sistema enviará recibos de confirmação de designação e alertas de recusa automaticamente via WhatsApp.
                </p>
            </div>

            <div style={{ marginBottom: '20px', marginLeft: '30px' }}>
                <label style={{ display: 'block', marginBottom: '8px', fontWeight: 'bold' }}>
                    ID do Grupo de Alertas (Opcional):
                </label>
                <input 
                    type="text" 
                    value={groupId}
                    onChange={e => setGroupId(e.target.value)}
                    placeholder="Ex: 120363045612345678@g.us"
                    style={{ width: '100%', maxWidth: '400px', padding: '10px', borderRadius: '6px', border: '1px solid #334155', background: '#1e293b', color: '#fff' }}
                />
                <p style={{ margin: '8px 0 0', color: '#94a3b8', fontSize: '0.9rem' }}>
                    Se preenchido, os alertas de recusa serão enviados para este grupo. Caso contrário, serão enviados diretamente para o Superintendente da RVM.
                </p>
            </div>

            <div style={{ marginLeft: '30px', marginTop: '20px' }}>
                <button 
                    onClick={handleSave} 
                    disabled={saving}
                    style={{ padding: '10px 20px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}
                >
                    {saving ? 'Salvando...' : 'Salvar Configurações'}
                </button>
                {message && <span style={{ marginLeft: '15px', color: message.includes('Erro') ? '#ef4444' : '#10b981' }}>{message}</span>}
            </div>
            
            <hr style={{ borderColor: '#334155', margin: '40px 0' }} />
            
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '20px' }}>
                {/* Carga Inicial Convite VIP */}
                <div style={{ padding: '20px', background: '#1e293b', borderRadius: '8px', border: '1px solid #334155' }}>
                    <h3 style={{ margin: '0 0 10px 0', color: '#f59e0b', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        🚀 Carga Inicial (Magic Link Onboarding)
                    </h3>
                    <p style={{ color: '#94a3b8', marginBottom: '20px', lineHeight: 1.5, fontSize: '0.9rem' }}>
                        Esta ferramenta varre todos os publicadores sem 2FA, gera um <strong>Token de Uso Único</strong> e dispara um WhatsApp com convite automático.
                    </p>
                    
                    <button 
                        onClick={() => setIsModalOpen(true)}
                        style={{ padding: '12px 20px', background: '#f59e0b', color: '#000', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.9rem' }}
                    >
                        🪄 Iniciar Disparo em Lote
                    </button>
                </div>
                
                {/* Agenda de Automação */}
                <div style={{ padding: '20px', background: '#1e293b', borderRadius: '8px', border: '1px solid #334155' }}>
                    <h3 style={{ margin: '0 0 10px 0', color: '#3b82f6', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        🕒 Agenda de Automação
                    </h3>
                    <p style={{ color: '#94a3b8', marginBottom: '20px', lineHeight: 1.5, fontSize: '0.9rem' }}>
                        Visualize os dias e horários em que o <strong>Robô RVM</strong> e os alertas via Cron executam tarefas de auto-designação e envio em background.
                    </p>
                    
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                        <button
                            onClick={() => setIsScheduleModalOpen(true)}
                            style={{ padding: '12px 20px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.9rem' }}
                        >
                            Ver Horários Automáticos
                        </button>
                        <button
                            onClick={() => void handleTriggerCron()}
                            disabled={triggeringCron}
                            style={{ padding: '12px 16px', background: '#0f172a', color: '#38bdf8', border: '1px solid #38bdf8', borderRadius: '6px', cursor: triggeringCron ? 'wait' : 'pointer', fontWeight: 'bold', fontSize: '0.88rem' }}
                        >
                            {triggeringCron ? 'Acionando...' : '🤖 Forçar Motor Z-API (Agora)'}
                        </button>
                    </div>
                </div>
            </div>

            <div style={{ marginTop: '20px', background: '#0f172a', padding: '4px 16px 16px', borderRadius: '8px', border: '1px solid #334155' }}>
                <PushSubscribeButton />
            </div>

            <ZApiMemberSearchPanel />

            <OnboardingBatchModal 
                isOpen={isModalOpen} 
                onClose={() => setIsModalOpen(false)} 
            />
            
            {isScheduleModalOpen && (
                <AutomationScheduleModal onClose={() => setIsScheduleModalOpen(false)} />
            )}
        </div>
    );
}

export function ZApiApprovalPanel() {
 const [isSyncGroupModalOpen, setIsSyncGroupModalOpen] = useState(false);
 return <div style={{padding:16}}>                {/* Sincronização por Grupo WhatsApp */}
                <div style={{ padding: '20px', background: '#1e293b', borderRadius: '8px', border: '1px solid #334155' }}>
                    <h3 style={{ margin: '0 0 10px 0', color: '#25d366', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        💬 Sincronização via Grupo do WhatsApp
                    </h3>
                    <p style={{ color: '#94a3b8', marginBottom: '20px', lineHeight: 1.5, fontSize: '0.9rem' }}>
                        Conecta ao grupo <strong>"Congregação Parque Jacaraípe"</strong> via Z-API, lê os telefones de todos os membros e confere o vínculo com os publicadores no RVM. A aprovação é individual e exige evidência de interação e identidade inequívoca.
                    </p>

                    <button
                        onClick={() => setIsSyncGroupModalOpen(true)}
                        style={{ padding: '12px 20px', background: '#25d366', color: '#000', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.9rem' }}
                    >
                        👥 Abrir Sincronizador de Grupo Z-API
                    </button>
                </div>

<ZApiGroupSyncModal isOpen={isSyncGroupModalOpen} onClose={()=>setIsSyncGroupModalOpen(false)} /></div>;
}
