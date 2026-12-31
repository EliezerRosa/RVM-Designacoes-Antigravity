import { useAdminGovernanceCommand } from './useAdminGovernanceCommand';
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { api } from '../../services/api';
import type { Publisher } from '../../types';

interface ProfileLink {
    profile_id: string;
    email: string;
    full_name: string | null;
    role: string;
    publisher_id: string | null;
    publisher_name: string | null;
    publisher_email: string | null;
    whatsapp_verified: boolean;
}

// Extrai mensagem legível de qualquer forma de erro (Error, PostgrestError, string, objeto).
// PostgrestError do supabase-js NÃO estende Error — `e instanceof Error` é false e
// `String(e)` vira "[object Object]". Este helper cobre { message, details, hint, code }.
function formatError(e: unknown): string {
    if (!e) return 'erro desconhecido';
    if (typeof e === 'string') return e;
    if (e instanceof Error) return e.message;
    if (typeof e === 'object') {
        const o = e as Record<string, unknown>;
        const parts: string[] = [];
        if (typeof o.message === 'string' && o.message) parts.push(o.message);
        if (typeof o.details === 'string' && o.details) parts.push(o.details);
        if (typeof o.hint === 'string' && o.hint) parts.push(`(dica: ${o.hint})`);
        if (typeof o.code === 'string' && o.code) parts.push(`[${o.code}]`);
        if (parts.length) return parts.join(' ');
        try { return JSON.stringify(e); } catch { return '[erro não serializável]'; }
    }
    return String(e);
}

export function ProfileLinksPanel() {
    const { run } = useAdminGovernanceCommand();
    const [links, setLinks] = useState<ProfileLink[]>([]);
    const [publishers, setPublishers] = useState<Publisher[]>([]);
    const [loading, setLoading] = useState(false);
    const [filter, setFilter] = useState<'all' | 'unlinked'>('all');
    const [busyProfile, setBusyProfile] = useState<string | null>(null);
    const [isCollapsed, setIsCollapsed] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [{ data: linksData, error: linksErr }, pubs] = await Promise.all([
                supabase.rpc('admin_list_profile_links'),
                api.loadPublishers(),
            ]);
            if (linksErr) {
                console.error('admin_list_profile_links:', linksErr);
                alert('Falha ao carregar vínculos: ' + linksErr.message);
            } else {
                setLinks((linksData || []) as ProfileLink[]);
            }
            setPublishers(pubs);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const handleLink = async (profileId: string, profileEmail: string, profileName: string | null) => {
        let target: Publisher | null = null;
        
        // 1. Tentativa de match exato
        if (profileEmail) {
            const byEmail = publishers.find(p => p.email?.toLowerCase() === profileEmail.toLowerCase());
            if (byEmail) target = byEmail;
        }
        if (!target && profileName) {
            const byName = publishers.find(p => p.name.toLowerCase() === profileName.toLowerCase().trim());
            if (byName) target = byName;
        }

        // 2. Confirmação do match exato
        if (target) {
            if (!confirm(`Vínculo Sugerido Automaticamente!\n\nDeseja vincular ${profileEmail}\nAo publicador: ${target.name}?\n\n(Se cancelar, você poderá buscar manualmente)`)) {
                target = null;
            }
        }

        // 3. Busca manual (se falhou auto ou se recusou a sugestão)
        if (!target) {
            const namePrompt = window.prompt(
                `Vincular "${profileEmail}" a qual publicador?\n\n` +
                `Digite o nome (parcial) do publicador:`
            );
            if (!namePrompt) return;
            const needle = namePrompt.toLowerCase().trim();
            const matches = publishers.filter(p => p.name.toLowerCase().includes(needle));
            if (matches.length === 0) {
                alert('Nenhum publicador encontrado com "' + namePrompt + '".');
                return;
            }
            target = matches[0];
            if (matches.length > 1) {
                const list = matches.slice(0, 10).map((p, i) => `${i + 1}. ${p.name} (id ${p.id})`).join('\n');
                const choice = window.prompt(`Vários encontrados — escolha o número:\n\n${list}`);
                const idx = choice ? parseInt(choice, 10) - 1 : -1;
                if (isNaN(idx) || idx < 0 || idx >= matches.length) {
                    alert('Cancelado.');
                    return;
                }
                target = matches[idx];
            }
            if (!confirm(`Vincular ${profileEmail} → ${target.name}?`)) return;
        }

        setBusyProfile(profileId);
        try {
            const { data, error } = await run('governance.linkProfile', () => supabase.rpc('admin_link_profile_to_publisher', {
                p_profile_id: profileId,
                p_publisher_id: target.id,
            }), true);
            if (error) throw error;
            const result = (data || {}) as { success?: boolean; error?: string };
            if (!result.success) {
                const errMsg: Record<string, string> = {
                    publisher_already_linked: '⚠️ Erro de Segurança:\nEste publicador já está vinculado a outro e-mail! Desvincule o e-mail antigo primeiro.',
                    profile_not_found: 'Perfil não encontrado no banco.',
                    publisher_not_found: 'Publicador não encontrado no banco.',
                    not_admin: 'Você precisa de permissão de admin para vincular.',
                };
                alert(errMsg[result.error || ''] || ('Erro: ' + (result.error || 'falha desconhecida')));
            } else {
                await load();
            }
        } catch (e) {
            console.error('admin_link_profile_to_publisher:', e);
            alert('Erro ao vincular: ' + formatError(e));
        } finally {
            setBusyProfile(null);
        }
    };

    const handleUnlink = async (profileId: string, profileEmail: string) => {
        if (!confirm(`Desvincular ${profileEmail} do publicador?`)) return;
        setBusyProfile(profileId);
        try {
            const { data, error } = await run('governance.unlinkProfile', () => supabase.rpc('admin_unlink_profile', {
                p_profile_id: profileId,
            }), true);
            if (error) throw error;
            const result = (data || {}) as { success?: boolean; error?: string };
            if (!result.success) {
                alert('Erro ao desvincular: ' + (result.error || 'falha desconhecida'));
            } else {
                await load();
            }
        } catch (e) {
            console.error('admin_unlink_profile:', e);
            alert('Erro ao desvincular: ' + formatError(e));
        } finally {
            setBusyProfile(null);
        }
    };

    const handleDeleteProfile = async (profileId: string, profileEmail: string) => {
        if (!confirm(`Excluir permanentemente a conta de acesso de ${profileEmail}?\n\nIsso apagará o login da conta Google do sistema. Ele precisará fazer login novamente para criar um novo registro do zero.`)) return;
        setBusyProfile(profileId);
        try {
            const { data, error } = await run('governance.deleteProfile', () => supabase.rpc('admin_delete_user_completely', {
                p_profile_id: profileId,
            }), true);
            if (error) throw error;
            const result = (data || {}) as { success?: boolean; error?: string };
            if (!result.success) {
                const msg: Record<string, string> = {
                    cannot_delete_self: 'Você não pode excluir o seu próprio registro de acesso.',
                    cannot_delete_admin: 'Registros de administrador não podem ser excluídos por esta tela.',
                    profile_not_found: 'Registro não encontrado (já foi removido?).',
                };
                alert('Erro: ' + (msg[result.error || ''] || result.error || 'falha desconhecida'));
            } else {
                await load();
            }
        } catch (e) {
            console.error('admin_delete_user_completely:', e);
            alert('Erro ao excluir: ' + formatError(e));
        } finally {
            setBusyProfile(null);
        }
    };

    const handleResetSecurity = async (profileId: string, profileEmail: string) => {
        if (!confirm(`⚠️ ATENÇÃO: Resetar Segurança de ${profileEmail}?\n\nIsso irá:\n• Desvincular o WhatsApp verificado\n• Apagar TODAS as chaves Passkeys/Biometria\n• Forçar re-verificação no próximo login\n\nDeseja continuar?`)) return;
        if (!confirm(`🔴 CONFIRMAÇÃO FINAL\n\nVocê está prestes a resetar TODA a segurança de:\n${profileEmail}\n\nEsta ação NÃO pode ser desfeita. Prosseguir?`)) return;

        setBusyProfile(profileId);
        try {
            const { data, error } = await run('governance.resetUserSecurity', () => supabase.rpc('admin_reset_user_security', {
                target_user_id: profileId,
            }), true);
            if (error) throw error;
            const result = (data || {}) as { success?: boolean; error?: string; target_email?: string; webauthn_keys_removed?: number; auth_requests_removed?: number };
            if (!result.success) {
                const msg: Record<string, string> = {
                    not_admin: 'Você precisa de permissão de admin.',
                    cannot_reset_self: 'Você não pode resetar sua própria segurança.',
                    profile_not_found: 'Perfil não encontrado.',
                };
                alert('Erro: ' + (msg[result.error || ''] || result.error || 'falha desconhecida'));
            } else {
                alert(`✅ Segurança resetada com sucesso!\n\n${result.target_email}:\n• ${result.webauthn_keys_removed || 0} chave(s) Passkey removida(s)\n• ${result.auth_requests_removed || 0} solicitação(ões) 2FA removida(s)\n\nO usuário precisará re-verificar o WhatsApp no próximo acesso.`);
                await load();
            }
        } catch (e) {
            console.error('admin_reset_user_security:', e);
            alert('Erro ao resetar segurança: ' + formatError(e));
        } finally {
            setBusyProfile(null);
        }
    };

    const visible = filter === 'unlinked'
        ? links.filter(l => !l.publisher_id && l.role === 'publicador')
        : links;

    return (
        <div style={{ padding: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem', flexWrap: 'wrap' }}>
                <button
                    onClick={() => setFilter('all')}
                    style={{ ...btnStyle, background: filter === 'all' ? '#3b82f6' : 'transparent', color: filter === 'all' ? '#fff' : '#475569' }}
                >
                    Todos ({links.length})
                </button>
                <button
                    onClick={() => setFilter('unlinked')}
                    style={{ ...btnStyle, background: filter === 'unlinked' ? '#f59e0b' : 'transparent', color: filter === 'unlinked' ? '#fff' : '#475569' }}
                >
                    ⚠️ Sem vínculo ({links.filter(l => !l.publisher_id && l.role === 'publicador').length})
                </button>
                <button
                    onClick={() => setIsCollapsed(!isCollapsed)}
                    style={{ ...btnStyle, marginLeft: '0.5rem' }}
                >
                    {isCollapsed ? '🔽 Expandir Lista' : '🔼 Recolher Lista'}
                </button>
                <button onClick={load} style={{ ...btnStyle, marginLeft: 'auto' }}>🔄 Atualizar</button>
            </div>

            {loading ? (
                <div style={{ textAlign: 'center', color: '#475569', padding: '2rem' }}>Carregando…</div>
            ) : isCollapsed ? null : (
                <table style={tableStyle}>
                    <thead>
                        <tr>
                            <th style={thStyle}>E-mail Google</th>
                            <th style={thStyle}>Nome (Google)</th>
                            <th style={thStyle}>Role</th>
                            <th style={thStyle}>2FA</th>
                            <th style={thStyle}>Publicador vinculado</th>
                            <th style={thStyle}>Ações</th>
                        </tr>
                    </thead>
                    <tbody>
                        {visible.length === 0 ? (
                            <tr><td colSpan={6} style={{ ...tdStyle, textAlign: 'center', color: '#94a3b8' }}>Nenhum registro.</td></tr>
                        ) : visible.map(l => (
                            <tr key={l.profile_id}>
                                <td style={tdStyle}>{l.email}</td>
                                <td style={tdStyle}>{l.full_name || '—'}</td>
                                <td style={tdStyle}>
                                    <span style={{
                                        background: l.role === 'admin' ? '#7c3aed' : '#0ea5e9',
                                        color: '#fff', padding: '0.15rem 0.5rem', borderRadius: '0.5rem',
                                        fontSize: '0.7rem', fontWeight: 700,
                                    }}>{l.role}</span>
                                </td>
                                <td style={tdStyle}>{l.whatsapp_verified ? '✅' : '—'}</td>
                                <td style={tdStyle}>
                                    {l.publisher_id ? (
                                        <span>
                                            <strong>{l.publisher_name || '?'}</strong>
                                            <span style={{ color: '#64748b', fontSize: '0.75rem' }}> (id {l.publisher_id})</span>
                                            {l.publisher_email && l.publisher_email !== l.email && (
                                                <span title="E-mail de contato difere do login Google; podem ser distintos. Confira o vínculo sem substituir o contato." style={{ marginLeft: 4, color: '#d97706' }}>⚠️</span>
                                            )}
                                        </span>
                                    ) : (
                                        <span style={{ color: '#d97706', fontWeight: 600 }}>(sem vínculo)</span>
                                    )}
                                </td>
                                <td style={tdStyle}>
                                    {l.role !== 'admin' && (
                                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                                            {l.publisher_id ? (
                                                <button
                                                    disabled={busyProfile === l.profile_id}
                                                    onClick={() => handleUnlink(l.profile_id, l.email)}
                                                    style={{ ...actionBtnStyle, background: '#dc2626' }}
                                                >Desvincular</button>
                                            ) : (
                                                <>
                                                    <button
                                                        disabled={busyProfile === l.profile_id}
                                                        onClick={() => handleLink(l.profile_id, l.email, l.full_name)}
                                                        style={{ ...actionBtnStyle, background: '#059669' }}
                                                    >Vincular…</button>
                                                    <button
                                                        disabled={busyProfile === l.profile_id}
                                                        onClick={() => handleDeleteProfile(l.profile_id, l.email)}
                                                        style={{ ...actionBtnStyle, background: '#ef4444' }}
                                                    >Excluir</button>
                                                </>
                                            )}
                                            <button
                                                disabled={busyProfile === l.profile_id}
                                                onClick={() => handleResetSecurity(l.profile_id, l.email)}
                                                title="Resetar WhatsApp 2FA e Passkeys deste usuário"
                                                style={{ ...actionBtnStyle, background: '#7c3aed' }}
                                            >🛡️ Reset</button>
                                        </div>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            <p style={{ color: '#64748b', fontSize: '0.75rem', marginTop: '0.75rem' }}>
                Vínculo automático exige identidade confirmada e correspondência inequívoca. O e-mail Google de login pode ser diferente do e-mail de contato; não crie outra conta nem substitua o contato só por essa diferença. Use revisão administrativa quando necessário.
            </p>
        </div>
    );
}

const tableStyle: React.CSSProperties = { width: '100%', borderCollapse: 'collapse', fontSize: '0.825rem' };
const thStyle: React.CSSProperties = {
    textAlign: 'left', padding: '0.6rem 0.75rem', color: '#475569',
    borderBottom: '1px solid #cbd5e1', fontWeight: 700, fontSize: '0.75rem',
    textTransform: 'uppercase', letterSpacing: '0.05em',
};
const tdStyle: React.CSSProperties = { padding: '0.6rem 0.75rem', color: '#1e293b', borderBottom: '1px solid #e2e8f0' };
const btnStyle: React.CSSProperties = {
    padding: '0.4rem 0.85rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1',
    background: 'transparent', color: '#475569', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600,
};
const actionBtnStyle: React.CSSProperties = {
    padding: '0.3rem 0.7rem', borderRadius: '0.4rem', border: 'none',
    color: '#fff', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 700,
};
