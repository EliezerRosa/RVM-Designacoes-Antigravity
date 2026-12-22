import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { usePermissions } from '../../hooks/usePermissions';
import type { Publisher } from '../../types';
import {
    runDirectoryListFamilyDelegations,
    runDirectorySetFamilyDelegation,
    type ActionActorContext,
} from '../../core/actions';
import type { FamilyContextData, FamilyDelegateItem, FamilyRelationshipKind } from '../../core/secretariat';
import type { CanonicalCapabilityKey } from '../../contracts/canonicalPublisherContract';

interface PublisherDelegationsPanelProps {
    publisherId?: string;
    publisherName?: string;
    publishers: readonly Publisher[];
}

const RELATIONSHIP_LABELS: Record<FamilyRelationshipKind, string> = {
    spouse: 'Cônjuge',
    parent: 'Pai / Mãe',
    child: 'Filho(a)',
};

export const PublisherDelegationsPanel: React.FC<PublisherDelegationsPanelProps> = ({
    publisherId,
    publisherName,
    publishers,
}) => {
    const { profile } = useAuth();
    const { permissions: gate } = usePermissions(profile);
    const [ctx, setCtx] = useState<FamilyContextData | null>(null);
    const [loading, setLoading] = useState(false);
    const [savingId, setSavingId] = useState<string | null>(null);
    const [manualDelegateId, setManualDelegateId] = useState('');
    const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

    const actor = useMemo<ActionActorContext>(() => ({
        isAdmin: gate.isFullAdmin(),
        actorPublisherId: profile?.publisher_id ?? null,
        capabilities: new Set<CanonicalCapabilityKey>(gate.getCapabilities()),
        legacyAllowedAgentActions: new Set<string>(gate.getAllowedAgentActions()),
    }), [gate, profile?.publisher_id]);

    const canManage = actor.isAdmin || actor.capabilities.has('congregation.admin');

    const loadContext = useCallback(async () => {
        if (!publisherId || !canManage) return;
        setLoading(true);
        try {
            const res = await runDirectoryListFamilyDelegations(
                { targetPublisherId: publisherId },
                actor,
                { shell: 'classic_rvm' }
            );
            if (res.ok && res.data) {
                setCtx(res.data);
            }
        } finally {
            setLoading(false);
        }
    }, [actor, canManage, publisherId]);

    useEffect(() => {
        void loadContext();
    }, [loadContext]);

    if (!publisherId || !canManage) return null;

    const saveDelegation = async (params: {
        delegatePublisherId: string;
        delegateName: string;
        canConfirmAssignments: boolean;
        canSubmitReport: boolean;
        canRegisterAbsence: boolean;
        isActive: boolean;
    }) => {
        const actionLabel = params.isActive ? 'autorizar/atualizar' : 'revogar';
        if (!window.confirm(`Confirmar ${actionLabel} delegação familiar de ${params.delegateName} para agir em nome de ${publisherName || 'este publicador'}?`)) {
            return;
        }
        setSavingId(params.delegatePublisherId);
        setFeedback(null);
        try {
            const res = await runDirectorySetFamilyDelegation(
                {
                    delegatorPublisherId: publisherId,
                    delegatePublisherId: params.delegatePublisherId,
                    canConfirmAssignments: params.canConfirmAssignments,
                    canSubmitReport: params.canSubmitReport,
                    canRegisterAbsence: params.canRegisterAbsence,
                    isActive: params.isActive,
                },
                actor,
                { shell: 'classic_rvm', confirmed: true }
            );
            setFeedback({
                ok: res.ok,
                text: res.ok
                    ? params.isActive
                        ? `Delegação de ${params.delegateName} salva.`
                        : `Delegação de ${params.delegateName} revogada.`
                    : res.error || 'Falha ao salvar delegação familiar.',
            });
            if (res.ok) {
                setManualDelegateId('');
                await loadContext();
            }
        } finally {
            setSavingId(null);
        }
    };

    const existingDelegateIds = new Set((ctx?.delegates || []).map(d => d.delegatePublisherId));
    const pendingSuggestions = (ctx?.suggestions || []).filter(s => !existingDelegateIds.has(s.publisherId));

    const togglePerm = (item: FamilyDelegateItem, field: 'canConfirmAssignments' | 'canSubmitReport' | 'canRegisterAbsence') => {
        const next = {
            canConfirmAssignments: item.canConfirmAssignments,
            canSubmitReport: item.canSubmitReport,
            canRegisterAbsence: item.canRegisterAbsence,
            [field]: !item[field],
        };
        const anyEnabled = next.canConfirmAssignments || next.canSubmitReport || next.canRegisterAbsence;
        void saveDelegation({
            delegatePublisherId: item.delegatePublisherId,
            delegateName: item.delegateName,
            ...next,
            isActive: anyEnabled,
        });
    };

    return (
        <div
            style={{
                marginTop: '14px',
                padding: '12px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-secondary)',
            }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <strong style={{ fontSize: '0.88rem', color: 'var(--primary-500)' }}>
                    👨‍👩‍👧 Delegações Familiares (Contas Vinculadas)
                </strong>
                {loading && <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Carregando...</span>}
            </div>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: '0 0 8px 0' }}>
                Autorize cônjuges ou pais/responsáveis a confirmar partes, enviar S-4 ou registrar ausências em nome deste publicador (inversão FSM permanece exclusiva do titular).
            </p>

            {feedback && (
                <div
                    style={{
                        marginBottom: '8px',
                        padding: '6px 10px',
                        borderRadius: '6px',
                        fontSize: '0.78rem',
                        background: feedback.ok ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                        color: feedback.ok ? '#059669' : '#dc2626',
                    }}
                >
                    {feedback.text}
                </div>
            )}

            {pendingSuggestions.length > 0 && (
                <div style={{ marginBottom: '10px' }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 600, marginBottom: '4px', color: 'var(--text-secondary)' }}>
                        Sugestões pelo cadastro familiar:
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        {pendingSuggestions.map((s) => (
                            <button
                                key={s.publisherId}
                                type="button"
                                disabled={savingId === s.publisherId}
                                onClick={() =>
                                    void saveDelegation({
                                        delegatePublisherId: s.publisherId,
                                        delegateName: s.publisherName,
                                        canConfirmAssignments: true,
                                        canSubmitReport: true,
                                        canRegisterAbsence: true,
                                        isActive: true,
                                    })
                                }
                                style={{
                                    padding: '4px 10px',
                                    borderRadius: '14px',
                                    border: '1px solid var(--primary-500)',
                                    background: 'transparent',
                                    color: 'var(--primary-500)',
                                    fontSize: '0.78rem',
                                    cursor: 'pointer',
                                }}
                            >
                                + Autorizar {s.publisherName} ({RELATIONSHIP_LABELS[s.relationship]})
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {(ctx?.delegates || []).length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '10px' }}>
                    {(ctx?.delegates || []).map((item) => (
                        <div
                            key={item.id || item.delegatePublisherId}
                            style={{
                                padding: '8px 10px',
                                borderRadius: '6px',
                                border: '1px solid var(--border-color)',
                                background: item.isActive ? 'rgba(16, 185, 129, 0.06)' : 'rgba(148, 163, 184, 0.08)',
                            }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                                <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                                    {item.delegateName}{' '}
                                    <span style={{ fontSize: '0.72rem', color: item.isActive ? '#059669' : 'var(--text-muted)' }}>
                                        ({item.isActive ? 'Ativa' : 'Revogada'})
                                    </span>
                                </span>
                                <button
                                    type="button"
                                    disabled={savingId === item.delegatePublisherId}
                                    onClick={() =>
                                        void saveDelegation({
                                            delegatePublisherId: item.delegatePublisherId,
                                            delegateName: item.delegateName,
                                            canConfirmAssignments: item.isActive ? item.canConfirmAssignments : true,
                                            canSubmitReport: item.isActive ? item.canSubmitReport : true,
                                            canRegisterAbsence: item.isActive ? item.canRegisterAbsence : true,
                                            isActive: !item.isActive,
                                        })
                                    }
                                    style={{
                                        padding: '2px 8px',
                                        borderRadius: '6px',
                                        border: '1px solid var(--border-color)',
                                        background: 'transparent',
                                        fontSize: '0.74rem',
                                        cursor: 'pointer',
                                        color: item.isActive ? '#dc2626' : '#059669',
                                    }}
                                >
                                    {item.isActive ? 'Revogar' : 'Reativar'}
                                </button>
                            </div>
                            {item.isActive && (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', fontSize: '0.76rem' }}>
                                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
                                        <input
                                            type="checkbox"
                                            checked={item.canConfirmAssignments}
                                            disabled={savingId === item.delegatePublisherId}
                                            onChange={() => togglePerm(item, 'canConfirmAssignments')}
                                        />
                                        Confirmar partes
                                    </label>
                                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
                                        <input
                                            type="checkbox"
                                            checked={item.canSubmitReport}
                                            disabled={savingId === item.delegatePublisherId}
                                            onChange={() => togglePerm(item, 'canSubmitReport')}
                                        />
                                        Relatório S-4
                                    </label>
                                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
                                        <input
                                            type="checkbox"
                                            checked={item.canRegisterAbsence}
                                            disabled={savingId === item.delegatePublisherId}
                                            onChange={() => togglePerm(item, 'canRegisterAbsence')}
                                        />
                                        Ausências
                                    </label>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}

            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                <select
                    value={manualDelegateId}
                    onChange={(e) => setManualDelegateId(e.target.value)}
                    style={{
                        flex: 1,
                        padding: '6px 8px',
                        borderRadius: '6px',
                        border: '1px solid var(--border-color)',
                        background: 'var(--bg-primary)',
                        color: 'var(--text-primary)',
                        fontSize: '0.78rem',
                    }}
                >
                    <option value="">+ Adicionar familiar delegado...</option>
                    {publishers
                        .filter((p) => p.id !== publisherId && p.isServing !== false && !existingDelegateIds.has(p.id))
                        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
                        .map((p) => (
                            <option key={p.id} value={p.id}>
                                {p.name}
                            </option>
                        ))}
                </select>
                <button
                    type="button"
                    disabled={!manualDelegateId || savingId === manualDelegateId}
                    onClick={() => {
                        const target = publishers.find((p) => p.id === manualDelegateId);
                        if (!target) return;
                        void saveDelegation({
                            delegatePublisherId: target.id,
                            delegateName: target.name,
                            canConfirmAssignments: true,
                            canSubmitReport: true,
                            canRegisterAbsence: true,
                            isActive: true,
                        });
                    }}
                    style={{
                        padding: '6px 10px',
                        borderRadius: '6px',
                        border: 'none',
                        background: 'var(--primary-500)',
                        color: '#fff',
                        fontSize: '0.78rem',
                        cursor: manualDelegateId ? 'pointer' : 'not-allowed',
                        opacity: manualDelegateId ? 1 : 0.5,
                    }}
                >
                    Autorizar
                </button>
            </div>
        </div>
    );
};
