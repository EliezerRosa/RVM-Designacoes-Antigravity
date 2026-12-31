import { useAdminGovernanceCommand } from './useAdminGovernanceCommand';
/**
 * ZApiGroupSyncModal.tsx — Modal de Sincronização de Telefones & Liberação 2FA por Grupo WhatsApp (Z-API).
 */

import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../context/AuthContext';
import type { ActionActorContext } from '../../core/actions/types';
import { zapiGroupSyncService, type ReconciliationItem } from '../../services/zapiGroupSyncService';
import { canSelectHgIdentity, normalizeIdentityPhone } from '../../services/hgIdentityMembership';

interface ZApiGroupSyncModalProps {
    isOpen: boolean;
    onClose: () => void;
}

export function ZApiGroupSyncModal({ isOpen, onClose }: ZApiGroupSyncModalProps) {
    const { guard } = useAdminGovernanceCommand();
    const { profile, isAdmin } = useAuth();
    const [groupInput, setGroupInput] = useState('');
    const [loading, setLoading] = useState(false);
    const [syncing, setSyncing] = useState(false);
    const [items, setItems] = useState<ReconciliationItem[]>([]);
    const [groupObservation, setGroupObservation] = useState('');
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [resultMsg, setResultMsg] = useState<string | null>(null);

    // Z-API Credentials state
    const [showCredsForm, setShowCredsForm] = useState(false);
    const [instanceId, setInstanceId] = useState('');
    const [instanceToken, setInstanceToken] = useState('');
    const [clientToken, setClientToken] = useState('');
    const [savingCreds, setSavingCreds] = useState(false);

    useEffect(() => {
        if (!isOpen) {
            setInstanceId('');
            setInstanceToken('');
            setClientToken('');
            setItems([]);
            setErrorMsg(null);
            setResultMsg(null);
        } else {
            setShowCredsForm(false);
            void handleFetchMembers();
        }
    }, [isOpen]);

    const [searchFilter, setSearchFilter] = useState('');
    const [allPublishers, setAllPublishers] = useState<Array<{ id: string; name: string; phone?: string }>>([]);

    const handleSaveCreds = guard('governance.configureZApi', 'Confirma atualizar as credenciais da integração Z-API?', async () => {
        if (!instanceId.trim() || !instanceToken.trim() || !clientToken.trim()) {
            setErrorMsg('Preencha todos os campos do Z-API: Instance ID, Instance Token e Client Token.');
            return;
        }
        setSavingCreds(true);
        setErrorMsg(null);
        try {
            await zapiGroupSyncService.saveZApiCredentials({
                instanceId: instanceId.trim(),
                instanceToken: instanceToken.trim(),
                clientToken: clientToken.trim(),
            });
            setShowCredsForm(false);
            setResultMsg('Credenciais do Z-API salvas com sucesso!');
            handleFetchMembers();
        } catch (e: any) {
            setErrorMsg('Erro ao salvar credenciais: ' + (e.message || String(e)));
        } finally {
            setSavingCreds(false);
        }
    });

    const handleFetchMembers = async () => {
        setLoading(true);
        setErrorMsg(null);
        setResultMsg(null);

        try {
            let participants: import('../../services/zapiGroupSyncService').WaGroupParticipant[] = [];
            let groupChecked = false;
            let observedGroup: {query:string;name:string}|undefined;
            try {
                const observation = await zapiGroupSyncService.fetchIdentityGroup(groupInput.trim());
                observedGroup={query:groupInput.trim(),name:observation.groupName};
                participants = observation.participants;
                // A resposta vazia não é prova de ausência.
                groupChecked = participants.length > 0 && participants.every(p=>!!normalizeIdentityPhone(p.phone));
                setGroupObservation(groupChecked ? 'Grupo WhatsApp conferido: ' + observation.groupName :
                    'Grupo WhatsApp consultado: ' + observation.groupName + '. Ausência inconclusiva se houver números não identificáveis.');
            } catch {
                setGroupObservation('Grupo WhatsApp de membros não pôde ser conferido. Informe o nome exato ou ID; HG é prioritário somente se Sync HG estiver ativo.');
            }

            const [reconciled, pubList] = await Promise.all([
                zapiGroupSyncService.reconcileWithRvm(participants, groupChecked, observedGroup),
                zapiGroupSyncService.getAllPublishers()
            ]);
            setItems(reconciled);
            setAllPublishers(pubList);
        } catch (err: any) {
            console.error('Erro ao buscar membros do grupo:', err);
            const msg = err.message || '';
            if (msg.includes('não configurad') || msg.includes('chaves ausentes') || msg.includes('não encontrado')) {
                setShowCredsForm(true);
            }
            setErrorMsg(msg || 'Falha ao buscar grupo no Z-API. Verifique se o Z-API está ativo e conectado.');
        } finally {
            setLoading(false);
        }
    };

    const handleManualBind = (itemId: string, pubId: string) => {
        const pub = allPublishers.find(p => p.id === pubId);
        if (!pub) return;

        setItems(prev => prev.map(item => {
            if (item.id !== itemId) return item;
            return {
                ...item,
                publisherId: pub.id,
                publisherName: pub.name,
                rvmPhone: pub.phone || null,
                rvmDispPhone: pub.phone ? pub.phone : '(Sem telefone)',
                hasPhoneMismatch: true,
                status: 'PHONE_UPDATE_NEEDED',
                profileId: null, profileEmail: null, isVerified2FA: false,
                hgVerified: false, inboundVerified: false, hgIdentityVerified: false, eligible: false, membershipAuthority: 'unknown',
                selected: false,
                matchType: 'NAME_MATCH'
            };
        }));
    };

    const toggleSelectItem = (id: string) => {
        if (syncing) return;
        setItems(prev => prev.map(item => ({ ...item, selected: item.id === id && !item.selected && canSelectHgIdentity(item) })));
    };

    const toggleSelectAll = (select: boolean) => {
        if (syncing) return;
        setItems(prev => prev.map(item => ({ ...item, selected: select })));
    };

    const handleExecuteSync = async () => {
        const selectedItems = items.filter(i => i.selected);
        if (selectedItems.length !== 1 || !isAdmin || profile?.role !== 'admin') return;

        const target = selectedItems[0];
        if (!canSelectHgIdentity(target)) return;
        const groupConfirmation=target.observedGroup ? ' Confirme que "'+target.observedGroup.name+'" é o grupo de membros da congregação.' : ' Grupo de membros ainda não conferido; não será afirmada ausência.';
        const warning = target.groupMembership === 'present' ? '' : ' A divergência do grupo será alertada por Z-API ao Admin, SRVM, Ajudante e CS após aprovação; se ausente, o publicador receberá orientação para procurar SEC/CCA.';
        if (!confirm('Confirma a aprovação individual de '+ target.publisherName+'? Confira identidade e telefone. O DAV e o banco validarão a autoridade configurada e a evidência. Se o atestado HG recente for utilizado, trata-se de liberação administrativa, não de prova de posse do WhatsApp por código.' + groupConfirmation + warning)) {
            return;
        }

        setSyncing(true);
        setErrorMsg(null);
        setResultMsg(null);

        try {
            console.log(`[ZApiGroupSyncModal] Iniciando sincronização de ${selectedItems.length} contato(s) selecionado(s)...`);
            const actor: ActionActorContext = {isAdmin:true,actorPublisherId:profile.publisher_id ?? null,capabilities:new Set(['governance.permissions','governance.ui.classic_rvm'])};
            const { updatedPublishers, updatedProfiles, preapproved, errors, alertWarnings, alertsSent } = await zapiGroupSyncService.executeSync(selectedItems, actor, true);
            if (errors.length) { setErrorMsg(errors.join('; ')); return; }

            let msg = `✅ Aprovação conferida pelo banco! ${updatedPublishers} telefones de publicadores atualizados, ${updatedProfiles} acessos 2FA liberados agora`;
            if (preapproved > 0) {
                msg += ` e ${preapproved} pré-aprovados (liberação somente após vínculo Google inequívoco)`;
            }
            msg += '.';
            if (alertsSent) msg += ' Alertas Z-API confirmados: ' + alertsSent + '.';
            if (alertWarnings.length) msg += ' Atenção: ' + alertWarnings.join('; ');
            if (errors.length > 0) {
                msg += ` (${errors.length} avisos. Veja o console)`;
                console.warn('[ZApiGroupSyncModal] Avisos na sincronização:', errors);
            }
            console.log(`[ZApiGroupSyncModal] Resultado: publicadores=${updatedPublishers}, perfis2FA=${updatedProfiles}, preAprovados=${preapproved}, erros=${errors.length}`);
            await handleFetchMembers();
            setResultMsg(msg);
        } catch (err: any) {
            console.error('[ZApiGroupSyncModal] Falha ao sincronizar contatos:', err);
            setErrorMsg(err.message || 'Erro ao sincronizar contatos.');
        } finally {
            setSyncing(false);
        }
    };

    if (!isOpen) return null;

    const selectedCount = items.filter(i => i.selected).length;
    const pending2FaCount = items.filter(i => i.status === 'PENDING_2FA').length;
    const phoneUpdateCount = items.filter(i => i.status === 'PHONE_UPDATE_NEEDED').length;
    const respondedLinkCount = items.filter(i => i.hasRespondedLink).length;

    const autoResolveAllUnmatched = () => {
        let count = 0;
        setItems(prev => prev.map(item => {
            if (item.publisherName) return item;
            
            // Tenta encontrar publicador por digitos do telefone ou nome de perfil
            const waDigits = item.waPhone.replace(/\D/g, '');
            const match = allPublishers.find(p => {
                const pDigits = (p.phone || '').replace(/\D/g, '');
                return pDigits && (pDigits.includes(waDigits.slice(-4)) || waDigits.includes(pDigits.slice(-4)));
            });

            if (match) {
                count++;
                return {
                    ...item,
                    publisherId: match.id,
                    publisherName: match.name,
                    rvmPhone: match.phone || null,
                    rvmDispPhone: match.phone || '(Sem telefone)',
                    hasPhoneMismatch: true,
                    status: 'PHONE_UPDATE_NEEDED',
                    profileId: null, profileEmail: null, isVerified2FA: false,
                    hgVerified: false, inboundVerified: false, hgIdentityVerified: false, eligible: false, membershipAuthority: 'unknown',
                    selected: false,
                    matchType: 'NAME_MATCH'
                };
            }
            return item;
        }));

        setResultMsg('Sugestões apenas para revisão de cadastro; não aprovam 2FA.');
    };


    return createPortal(
        <div style={modalOverlayStyle}>
            <div style={modalContentStyle}>
                {/* Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: '#25d366', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.4rem' }}>
                            💬
                        </div>
                        <div>
                            <h2 style={{ margin: 0, fontSize: '1.25rem', color: '#f8fafc' }}>
                                Sincronizar Contatos via Grupo WhatsApp
                            </h2>
                            <p style={{ margin: 0, fontSize: '0.8rem', color: '#94a3b8' }}>
                                HG prioritário quando Sync HG ativo • Grupo WhatsApp complementar • DAV individual
                            </p>
                        </div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        <button
                            onClick={() => setShowCredsForm(!showCredsForm)}
                            style={{ ...btnSmallStyle, background: '#334155', color: '#cbd5e1' }}
                            title="Configurar Chaves Z-API"
                        >
                            ⚙️ Chaves Z-API
                        </button>
                        <button onClick={onClose} disabled={syncing} style={btnCloseStyle}>&times;</button>
                    </div>
                </div>

                {/* Form de Configuração de Credenciais Z-API (Se não configurado) */}
                {showCredsForm && (
                    <div style={{ background: '#0f172a', padding: '16px', borderRadius: '8px', border: '1px solid #f59e0b', marginBottom: '16px' }}>
                        <h4 style={{ margin: '0 0 6px 0', color: '#f59e0b', fontSize: '0.95rem' }}>⚙️ Configurar Chaves Z-API</h4>
                        <p style={{ margin: '0 0 12px 0', fontSize: '0.8rem', color: '#cbd5e1' }}>
                            Informe os dados da sua conta Z-API (painel <strong>z-api.io</strong>) para permitir a leitura do grupo:
                        </p>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', marginBottom: '12px' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.75rem', color: '#94a3b8', marginBottom: '4px' }}>Instance ID:</label>
                                <input type="text" value={instanceId} onChange={e => setInstanceId(e.target.value)} placeholder="Ex: 3A91B..." style={inputStyle} />
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.75rem', color: '#94a3b8', marginBottom: '4px' }}>Instance Token:</label>
                                <input type="text" value={instanceToken} onChange={e => setInstanceToken(e.target.value)} placeholder="Ex: F8A72..." style={inputStyle} />
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.75rem', color: '#94a3b8', marginBottom: '4px' }}>Client Token (Segurança):</label>
                                <input type="text" value={clientToken} onChange={e => setClientToken(e.target.value)} placeholder="Ex: Sa981..." style={inputStyle} />
                            </div>
                        </div>
                        <button onClick={handleSaveCreds} disabled={savingCreds} style={{ ...btnPrimaryStyle, background: '#f59e0b', color: '#000' }}>
                            {savingCreds ? 'Salvando...' : '💾 Salvar Chaves e Conectar'}
                        </button>
                    </div>
                )}

                {/* Input de Busca do Grupo */}
                <div style={{ background: '#0f172a', padding: '14px', borderRadius: '8px', border: '1px solid #334155', marginBottom: '16px' }}>
                    <label style={{ display: 'block', fontSize: '0.85rem', color: '#cbd5e1', fontWeight: 600, marginBottom: '6px' }}>
                        Nome exato ou ID do grupo de membros da congregação (não grupo de alertas):
                    </label>
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                        <input
                            type="text"
                            value={groupInput}
                            onChange={e => {setGroupInput(e.target.value);setItems([]);setGroupObservation('');}}
                            aria-label="Grupo WhatsApp de membros"
                            disabled={loading || syncing}
                            placeholder="Informe o nome ou ID do grupo de membros"
                            style={{ ...inputStyle, flex: 1, minWidth: '220px' }}
                        />
                        <button
                            onClick={handleFetchMembers}
                            disabled={loading || syncing}
                            style={btnPrimaryStyle}
                        >
                            {loading ? '🔍 Buscando...' : '🔍 Buscar Membros'}
                        </button>
                    </div>
                </div>

                {groupObservation && <p role="status" style={{color:'#a5b4fc',fontSize:'0.82rem'}}>{groupObservation}</p>}
                {errorMsg && <div style={errorBannerStyle}>{errorMsg}</div>}
                {resultMsg && <div style={successBannerStyle}>{resultMsg}</div>}

                {/* Tabela de Resultados Reconciliados */}
                {items.length > 0 && (
                    <>
                        {/* Banner do Passo 4: Auto-Resolução de Remanescentes Sem Nome */}
                        {items.some(i => !i.publisherName) && (
                            <div style={{ background: 'rgba(245, 158, 11, 0.15)', border: '1px solid #f59e0b', padding: '10px 14px', borderRadius: '8px', marginBottom: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                                <div>
                                    <strong style={{ color: '#fbbf24', fontSize: '0.88rem' }}>
                                        ⚠️ Passo 4 (Varredura Visual): {items.filter(i => !i.publisherName).length} membro(s) "Sem Nome" remanescente(s).
                                    </strong>
                                    <div style={{ color: '#cbd5e1', fontSize: '0.78rem', marginTop: '2px' }}>
                                        Use a busca <strong>8889</strong> ou clique ao lado para auto-vincular publicadores por padrões de dígitos.
                                    </div>
                                </div>
                                <button
                                    onClick={autoResolveAllUnmatched}
                                    style={{ padding: '6px 14px', background: '#f59e0b', color: '#000', border: 'none', borderRadius: '6px', fontWeight: 'bold', fontSize: '0.82rem', cursor: 'pointer' }}
                                >
                                    ⚡ Auto-Resolver Todos "Sem Nome"
                                </button>
                            </div>
                        )}

                        <p style={{color:'#a5b4fc',fontSize:'0.82rem'}}>Quando Sync HG está ativo, o vínculo HG é prioritário. Sem HG ativo, vale o fluxo RVM/grupo atual. Telefone, e-mail e interação recebida continuam obrigatórios.</p>
                        {/* Campo de Pesquisa Interativa / Filtro por Nome ou Número (ex: 8889, Gerson) */}
                        <div style={{ marginBottom: '10px' }}>
                            <input
                                type="text"
                                value={searchFilter}
                                onChange={e => setSearchFilter(e.target.value)}
                                placeholder="Pesquisar por nome ou número no HG / grupo WhatsApp..."
                                style={{
                                    width: '100%',
                                    padding: '8px 12px',
                                    background: '#0f172a',
                                    border: '1px solid #6366f1',
                                    borderRadius: '6px',
                                    color: '#f8fafc',
                                    fontSize: '0.85rem',
                                    boxSizing: 'border-box',
                                }}
                            />
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', fontSize: '0.85rem' }}>
                            <div style={{ display: 'flex', gap: '8px' }}>

                                <button onClick={() => toggleSelectAll(false)} style={btnSmallStyle}>Desmarcar Todos</button>
                            </div>
                            <div style={{ display: 'flex', gap: '12px', color: '#94a3b8' }}>
                                <span>Total: <strong>{items.length}</strong></span>
                                <span style={{ color: '#c084fc' }}>✨ Respondeu Link: <strong>{respondedLinkCount}</strong></span>
                                <span style={{ color: '#fbbf24' }}>🔓 2FA Pendentes: <strong>{pending2FaCount}</strong></span>
                                <span style={{ color: '#38bdf8' }}>🟡 Atualizações: <strong>{phoneUpdateCount}</strong></span>
                            </div>
                        </div>

                        <div style={{ flex: 1, overflowY: 'auto', background: '#0f172a', border: '1px solid #334155', borderRadius: '8px', maxHeight: '360px' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', color: '#cbd5e1' }}>
                                <thead>
                                    <tr style={{ background: '#1e293b', borderBottom: '1px solid #334155', textAlign: 'left' }}>
                                        <th style={{ padding: '10px 12px', width: '36px' }}>✓</th>
                                        <th style={{ padding: '10px 12px' }}>Membro WhatsApp</th>
                                        <th style={{ padding: '10px 12px' }}>Publicador RVM</th>
                                        <th style={{ padding: '10px 12px' }}>Perfil Google / E-mail</th>
                                        <th style={{ padding: '10px 12px' }}>Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {items
                                        .filter(item => {
                                            if (!searchFilter.trim()) return true;
                                            const q = searchFilter.toLowerCase().trim();
                                            return (
                                                (item.waName || '').toLowerCase().includes(q) ||
                                                (item.waPhone || '').toLowerCase().includes(q) || (item.rvmDispPhone || '').toLowerCase().includes(q) ||
                                                (item.publisherName || '').toLowerCase().includes(q) ||
                                                (item.profileEmail || '').toLowerCase().includes(q)
                                            );
                                        })
                                        .map(item => (
                                        <tr key={item.id} style={{ borderBottom: '1px solid #1e293b', background: item.selected ? 'rgba(99, 102, 241, 0.08)' : 'transparent' }}>
                                            <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                                                <input
                                                    type="checkbox"
                                                    checked={item.selected}
                                                    onChange={() => toggleSelectItem(item.id)}
                                                    disabled={syncing || !canSelectHgIdentity(item)}
                                                    style={{ cursor: 'pointer', width: '16px', height: '16px' }}
                                                />
                                            </td>
                                            <td style={{ padding: '10px 12px' }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                                    <span style={{ fontWeight: 600, color: '#f8fafc' }}>{item.waName}</span>
                                                    {item.isPushName && (
                                                        <span
                                                            style={{
                                                                fontSize: '0.7rem',
                                                                padding: '1px 6px',
                                                                borderRadius: '4px',
                                                                background: 'rgba(245, 158, 11, 0.15)',
                                                                color: '#fbbf24',
                                                                border: '1px solid rgba(245, 158, 11, 0.35)',
                                                            }}
                                                            title="Contato não salvo na agenda. Nome obtido do perfil público do WhatsApp (~Nome)"
                                                        >
                                                            ~ Perfil WA
                                                        </span>
                                                    )}
                                                </div>
                                                <div style={{ fontSize: '0.78rem', color: '#38bdf8', marginTop: '2px' }}>
                                                    {item.groupMembership === 'present' ? '📱 Grupo: ' + item.waPhone : 'Sem número confirmado no grupo'}
                                                </div>
                                                {item.hasRespondedLink && (
                                                    <div
                                                        style={{
                                                            display: 'inline-flex',
                                                            alignItems: 'center',
                                                            gap: '4px',
                                                            marginTop: '4px',
                                                            padding: '2px 7px',
                                                            borderRadius: '12px',
                                                            fontSize: '0.72rem',
                                                            fontWeight: 600,
                                                            background: 'rgba(168, 85, 247, 0.18)',
                                                            color: '#d8b4fe',
                                                            border: '1px solid rgba(168, 85, 247, 0.4)',
                                                        }}
                                                        title="Este membro/publicador já respondeu a um link de confirmação do S-89 pelo menos uma vez no portal"
                                                    >
                                                        ✨ Respondeu Link S-89
                                                    </div>
                                                )}
                                            </td>
                                            <td style={{ padding: '10px 12px' }}>
                                                {item.publisherName ? (
                                                    <div>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                                            <span style={{ color: '#e2e8f0', fontWeight: 500 }}>{item.publisherName}</span>
                                                            {item.matchType === 'NAME_MATCH' && (
                                                                <span
                                                                    style={{
                                                                        fontSize: '0.68rem',
                                                                        padding: '1px 5px',
                                                                        borderRadius: '4px',
                                                                        background: 'rgba(16, 185, 129, 0.15)',
                                                                        color: '#6ee7b7',
                                                                        border: '1px solid rgba(16, 185, 129, 0.35)',
                                                                    }}
                                                                    title="Publicador encontrado por proximidade do nome de perfil"
                                                                >
                                                                    🔍 Match por Nome
                                                                </span>
                                                            )}
                                                        </div>

                                                        {/* Exibição de Números Divergentes (Grupo vs RVM Privado) */}
                                                        {item.hasPhoneMismatch ? (
                                                            <div style={{ fontSize: '0.74rem', marginTop: '4px', background: 'rgba(239, 68, 68, 0.1)', padding: '4px 8px', borderRadius: '4px', border: '1px solid rgba(239, 68, 68, 0.3)' }}>
                                                                <div style={{ color: '#f87171', fontWeight: 600, marginBottom: '2px' }}>
                                                                    ⚠️ Números Divergentes:
                                                                </div>
                                                                <div style={{ color: '#cbd5e1' }}>
                                                                    • Zap no Grupo: <strong style={{ color: '#38bdf8' }}>{item.waPhone}</strong>
                                                                </div>
                                                                <div style={{ color: '#cbd5e1' }}>
                                                                    • RVM (Privado): <strong style={{ color: '#fca5a5' }}>{item.rvmDispPhone || '(Sem telefone)'}</strong>
                                                                </div>
                                                            </div>
                                                        ) : (
                                                            <div style={{ fontSize: '0.76rem', color: '#94a3b8', marginTop: '2px' }}>
                                                                Tel RVM: {item.rvmDispPhone || item.rvmPhone || '(Sem telefone)'}
                                                            </div>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <div>
                                                        <div style={{ color: '#f59e0b', fontSize: '0.78rem', fontStyle: 'italic', marginBottom: '4px' }}>
                                                            Não identificado no RVM
                                                        </div>
                                                        <select
                                                            onChange={e => handleManualBind(item.id, e.target.value)}
                                                            defaultValue=""
                                                            style={{
                                                                width: '100%',
                                                                padding: '5px 8px',
                                                                background: '#1e293b',
                                                                border: '1px solid #6366f1',
                                                                borderRadius: '6px',
                                                                color: '#a5b4fc',
                                                                fontSize: '0.78rem',
                                                                cursor: 'pointer',
                                                            }}
                                                        >
                                                            <option value="" disabled>🔍 Vincular a Publicador RVM...</option>
                                                            {allPublishers.map(pub => (
                                                                <option key={pub.id} value={pub.id}>
                                                                    {pub.name} {pub.phone ? `(${pub.phone})` : '(Sem tel)'}
                                                                </option>
                                                            ))}
                                                        </select>
                                                    </div>
                                                )}
                                            </td>
                                            <td style={{ padding: '10px 12px' }}>
                                                {item.profileEmail ? (
                                                    <div>
                                                        <div style={{ color: '#a7f3d0' }}>{item.profileEmail}</div>
                                                        <div style={{ fontSize: '0.76rem', color: item.isVerified2FA ? '#34d399' : '#f87171' }}>
                                                            {item.isVerified2FA ? '✓ Acesso liberado' : '⚠ Acesso pendente'}
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <span style={{ color: '#64748b' }}>-</span>
                                                )}
                                            </td>
                                            <td style={{ padding: '10px 12px' }}>
                                                {renderStatusBadge(item.status)}
                                                <div style={{fontSize:'0.75rem',marginTop:4,color:item.hgVerified?'#86efac':'#fbbf24'}}>
                                                    {item.membershipAuthority==='hg' ? (item.hgVerified?'HG ativo: confirmado':'HG ativo: não confirmado / retido') : item.membershipAuthority==='rvm' ? 'RVM: HG não exigido' : 'Autoridade inconclusiva / retido'}
                                                </div>
                                                <div style={{fontSize:'0.75rem',color:'#cbd5e1'}}>WhatsApp: {item.groupMembership==='present'?'grupo atual':item.groupMembership==='absent'?'fora do grupo':'não conferido'}</div>
                                                {item.hgIdentityVerified && <div style={{fontSize:'0.75rem',color:'#86efac'}}>Atestado HG recente: identidade e telefone confirmados (liberação administrativa).</div>}
                                                {!item.isVerified2FA && !item.eligible && <div style={{fontSize:'0.75rem',color:'#fbbf24'}}>Sem evidência inequívoca para aprovar</div>}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}

                {/* Footer Action Bar */}
                <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.85rem', color: '#94a3b8' }}>
                        {selectedCount} contato selecionado para aprovação individual.
                    </span>

                    <div style={{ display: 'flex', gap: '10px' }}>
                        <button onClick={onClose} disabled={syncing} style={btnSecondaryStyle}>
                            Cancelar
                        </button>
                        <button
                            onClick={handleExecuteSync}
                            disabled={syncing || selectedCount !== 1}
                            style={{
                                ...btnPrimaryStyle,
                                opacity: selectedCount === 0 || syncing ? 0.5 : 1,
                                cursor: selectedCount === 0 || syncing ? 'not-allowed' : 'pointer',
                            }}
                        >
                            {syncing ? 'Sincronizando...' : `⚡ Aprovar 2FA individual (${selectedCount})`}
                        </button>
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
}

function renderStatusBadge(status: ReconciliationItem['status']) {
    switch (status) {
        case 'PENDING_2FA':
            return <span style={{ ...badgeStyle, background: 'rgba(245, 158, 11, 0.2)', color: '#fbbf24', border: '1px solid rgba(245, 158, 11, 0.4)' }}>🔓 2FA Pendente</span>;
        case 'PHONE_UPDATE_NEEDED':
            return <span style={{ ...badgeStyle, background: 'rgba(56, 189, 248, 0.2)', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.4)' }}>🟡 Tel. Desatualizado</span>;
        case 'SYNCED':
            return <span style={{ ...badgeStyle, background: 'rgba(16, 185, 129, 0.2)', color: '#34d399', border: '1px solid rgba(16, 185, 129, 0.4)' }}>🟢 Sincronizado</span>;
        case 'UNMATCHED_WA':
            return <span style={{ ...badgeStyle, background: 'rgba(148, 163, 184, 0.2)', color: '#94a3b8', border: '1px solid rgba(148, 163, 184, 0.4)' }}>⚪ Fora do RVM</span>;
    }
}

const modalOverlayStyle: React.CSSProperties = {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: 'rgba(0, 0, 0, 0.75)',
    backdropFilter: 'blur(4px)',
    zIndex: 99999,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '16px',
};

const modalContentStyle: React.CSSProperties = {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '16px',
    padding: '24px',
    maxWidth: '850px',
    width: '100%',
    maxHeight: '90vh',
    display: 'flex',
    flexDirection: 'column',
    boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)',
};

const btnCloseStyle: React.CSSProperties = {
    background: 'transparent',
    border: 'none',
    color: '#94a3b8',
    fontSize: '1.5rem',
    cursor: 'pointer',
};

const inputStyle: React.CSSProperties = {
    flex: 1,
    padding: '10px 14px',
    borderRadius: '6px',
    border: '1px solid #334155',
    background: '#1e293b',
    color: '#fff',
    fontSize: '0.9rem',
};

const btnPrimaryStyle: React.CSSProperties = {
    background: '#2563eb',
    color: '#fff',
    border: 'none',
    borderRadius: '6px',
    padding: '10px 18px',
    fontWeight: 700,
    cursor: 'pointer',
    fontSize: '0.88rem',
};

const btnSecondaryStyle: React.CSSProperties = {
    background: 'transparent',
    color: '#cbd5e1',
    border: '1px solid #475569',
    borderRadius: '6px',
    padding: '10px 18px',
    cursor: 'pointer',
    fontSize: '0.88rem',
};

const btnSmallStyle: React.CSSProperties = {
    background: '#334155',
    color: '#f8fafc',
    border: 'none',
    borderRadius: '4px',
    padding: '5px 10px',
    fontSize: '0.78rem',
    cursor: 'pointer',
};

const badgeStyle: React.CSSProperties = {
    padding: '3px 8px',
    borderRadius: '12px',
    fontSize: '0.74rem',
    fontWeight: 700,
    display: 'inline-block',
};

const errorBannerStyle: React.CSSProperties = {
    background: 'rgba(239, 68, 68, 0.15)',
    border: '1px solid #ef4444',
    color: '#fca5a5',
    padding: '10px 14px',
    borderRadius: '6px',
    marginBottom: '14px',
    fontSize: '0.88rem',
};

const successBannerStyle: React.CSSProperties = {
    background: 'rgba(16, 185, 129, 0.15)',
    border: '1px solid #10b981',
    color: '#6ee7b7',
    padding: '10px 14px',
    borderRadius: '6px',
    marginBottom: '14px',
    fontSize: '0.88rem',
};
