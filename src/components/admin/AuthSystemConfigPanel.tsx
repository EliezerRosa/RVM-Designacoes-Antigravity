import { useAdminGovernanceCommand } from './useAdminGovernanceCommand';
/**
 * AuthSystemConfigPanel — Painel de Configuração do Modo Global de Autenticação na aba Admin
 *
 * Permite ao Administrador definir a modalidade de login global do aplicativo:
 * - google_oauth: Google OAuth Padrão
 * - google_whatsapp_2fa: Google OAuth + Verificação 2FA via WhatsApp
 * - device_biometric: Login por Desbloqueio Nativo / Biometria / PIN do Aparelho (WebAuthn)
 * - flexible: Flexível (Usuário escolhe na tela de entrada)
 */

import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import type { AuthSystemMode } from '../../services/deviceAuthService';

interface ModeOption {
    id: AuthSystemMode;
    title: string;
    description: string;
    icon: string;
    badge?: string;
}

const MODES: ModeOption[] = [
    {
        id: 'google_whatsapp_2fa',
        title: 'Google OAuth + 2FA WhatsApp',
        description: 'Login Google e confirmação inicial da identidade por código de seis dígitos no WhatsApp, quando ainda não verificada.',
        icon: '🟢',
    },
    {
        id: 'google_oauth',
        title: 'Google OAuth Padrão',
        description: 'Login com a Conta Google autorizada. Pessoas ainda não verificadas precisam concluir a validação inicial antes do acesso protegido.',
        icon: '🔵',
    },
    {
        id: 'device_biometric',
        title: 'Biometria / PIN do Aparelho (WebAuthn)',
        description: 'Desbloqueio nativo do aparelho após a verificação inicial de identidade; biometria ou PIN não substituem essa verificação.',
        icon: '🔑',
        badge: 'Recomendado',
    },
    {
        id: 'flexible',
        title: 'Modo Flexível',
        description: 'Exibe os métodos disponíveis na entrada. A verificação inicial de identidade continua obrigatória para perfis comuns ainda não verificados.',
        icon: '🔀',
    },
];

export function AuthSystemConfigPanel() {
    const { guard } = useAdminGovernanceCommand();
    const [currentMode, setCurrentMode] = useState<AuthSystemMode>('flexible');
    const [saving, setSaving] = useState(false);
    const [loading, setLoading] = useState(true);
    const [msg, setMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

    useEffect(() => {
        loadSetting();
    }, []);

    const loadSetting = async () => {
        setLoading(true);
        try {
            const { data, error } = await supabase
                .from('app_settings')
                .select('value')
                .eq('key', 'auth_system_mode')
                .maybeSingle();

            if (!error && data?.value) {
                const raw = data.value;
                const parsed = typeof raw === 'string' && raw.trim().startsWith('{') ? JSON.parse(raw) : raw;
                const val = typeof parsed === 'object' ? parsed?.mode : parsed;
                if (val && MODES.some(m => m.id === val)) {
                    setCurrentMode(val as AuthSystemMode);
                }
            }
        } catch (e) {
            console.warn('[AuthSystemConfig] Failed to load setting:', e);
        } finally {
            setLoading(false);
        }
    };

    const handleSaveMode = guard('governance.setAuthMode', 'Confirma alterar a modalidade de login de toda a congregação?', async (mode: AuthSystemMode) => {
        setSaving(true);
        setMsg(null);
        try {
            const { error } = await supabase
                .from('app_settings')
                .upsert({
                    key: 'auth_system_mode',
                    value: JSON.stringify({ mode, updated_at: new Date().toISOString() }),
                });

            if (error) throw error;

            setCurrentMode(mode);
            setMsg({ text: 'Modo de autenticação global atualizado com sucesso!', type: 'success' });
        } catch (e) {
            const errStr = e instanceof Error ? e.message : String(e);
            setMsg({ text: `Falha ao salvar configuração: ${errStr}`, type: 'error' });
        } finally {
            setSaving(false);
        }
    });

    if (loading) {
        return <div style={{ color: '#475569', padding: '16px' }}>Carregando configurações de login...</div>;
    }

    return (
        <div style={{ color: '#0f172a' }}>
            <div style={{ marginBottom: '16px' }}>
                <p style={{ color: '#475569', fontSize: '0.9rem', margin: '4px 0 0 0' }}>
                    Escolha a modalidade de login global. A identidade previamente verificada permanece válida; as regras de acesso e a exceção dos administradores técnicos continuam independentes.
                </p>
            </div>

            {msg && (
                <div role={msg.type === 'error' ? 'alert' : 'status'} style={{
                    padding: '10px 16px',
                    borderRadius: '8px',
                    marginBottom: '16px',
                    background: msg.type === 'success' ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
                    color: msg.type === 'success' ? '#166534' : '#991b1b',
                    border: `1px solid ${msg.type === 'success' ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}`,
                    fontSize: '0.85rem',
                }}>
                    {msg.text}
                </div>
            )}

            <div role="radiogroup" aria-label="Modalidade de autenticação global" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', gap: '12px' }}>
                {MODES.map(m => {
                    const isSelected = currentMode === m.id;
                    return (
                        <label
                            key={m.id}
                            className="admin-auth-mode-card"
                            style={{
                                background: isSelected ? '#eef2ff' : '#0f172a',
                                border: `2px solid ${isSelected ? '#4338ca' : '#334155'}`,
                                borderRadius: '12px',
                                padding: '16px',
                                cursor: saving ? 'wait' : 'pointer',
                                transition: 'all 0.2s ease',
                                position: 'relative',
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'space-between',
                            }}
                        >
                            <div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                    <span style={{ fontSize: '1.5rem' }}>{m.icon}</span>
                                    {m.badge && (
                                        <span style={{
                                            fontSize: '0.7rem',
                                            padding: '2px 8px',
                                            borderRadius: '10px',
                                            background: isSelected ? '#4338ca' : '#334155',
                                            color: '#fff',
                                            fontWeight: 600,
                                        }}>
                                            {m.badge}
                                        </span>
                                    )}
                                </div>
                                <h4 style={{ margin: '0 0 6px 0', fontSize: '0.95rem', color: isSelected ? '#1e3a8a' : '#f8fafc' }}>
                                    {m.title}
                                </h4>
                                <p style={{ margin: 0, fontSize: '0.85rem', color: isSelected ? '#334155' : '#cbd5e1', lineHeight: 1.4 }}>
                                    {m.description}
                                </p>
                            </div>

                            <div style={{ marginTop: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <input
                                    type="radio"
                                    name="auth_mode"
                                    checked={isSelected}
                                    disabled={saving}
                                    aria-label={m.title}
                                    onChange={() => { if (!saving && !isSelected) void handleSaveMode(m.id); }}
                                    style={{ cursor: 'pointer' }}
                                />
                                <span style={{ fontSize: '0.8rem', fontWeight: 600, color: isSelected ? '#3730a3' : '#cbd5e1' }}>
                                    {isSelected ? 'Modalidade Ativa' : 'Selecionar'}
                                </span>
                            </div>
                        </label>
                    );
                })}
            </div>
        </div>
    );
}
