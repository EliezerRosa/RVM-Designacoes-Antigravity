import { useMemo, useState } from 'react';
import { Tooltip } from '../Tooltip';
import type { PublisherProfileChangeNotification } from '../../hooks/usePublisherProfileNotifications';
import { resolveBellNotificationOriginLabel } from '../../utils/notificationOrigin';

interface Props {
    notifications: PublisherProfileChangeNotification[];
    publisherName?: string | null;
    tone?: 'dark' | 'light';
    /** Quando fornecido, exibe botão "✕ Dispensar" dentro do tooltip para o operador limpar o chip. */
    onDismiss?: (id: number) => Promise<void> | void;
}

const FIELD_LABELS: Record<string, string> = {
    active: 'Ativo / Inativo',
    isServing: 'Situação de serviço (Ativo/Inativo)',
    serviceStatus: 'Situação de serviço',
    isDisqualified: 'Não apto',
    isNotQualified: 'Não apto',
    wontParticipate: 'Pediu para não participar',
    requestedNoParticipation: 'Pediu para não participar',
    noParticipationReason: 'Motivo de não participar',
    isIndefinitelyPaused: 'Pausado por tempo indeterminado',
    gender: 'Gênero',
    isBaptized: 'Batismo',
    isHelperOnly: 'Somente ajudante',
    condition: 'Condição (Ancião / SM / Publicador)',
    funcao: 'Designação / Responsabilidade',
    congregationRoles: 'Responsabilidades na congregação',
    privileges: 'Privilégios gerais',
    privilegesBySection: 'Privilégios por seção',
    extendedPrivileges: 'Privilégios de designação (matriz granular)',
    writablePrivileges: 'Privilégios de designação (matriz granular)',
    'canonicalProfile.extendedPrivileges': 'Privilégios de designação (matriz granular)',
    'canonicalProfile.congregationRoles': 'Responsabilidades na congregação',
    'canonicalProfile.serviceStatus': 'Situação de serviço',
    canPreside: 'Privilégio: Presidente',
    canConductCBS: 'Privilégio: Dirigente do EBC',
    canReadCBS: 'Privilégio: Leitor do EBC',
    canPray: 'Privilégio: Oração',
    canGiveTalks: 'Privilégio: Discursos de Ensino',
    canGiveStudentTalks: 'Privilégio: Discursos de Estudante',
    elderCanDoStudentParts: 'Ancião em partes de estudante',
    canParticipateInTreasures: 'Participação em Tesouros',
    canParticipateInMinistry: 'Participação no Ministério',
    canParticipateInLife: 'Participação em Vida Cristã',
    name: 'Nome completo',
    firstName: 'Primeiro nome',
    middleName: 'Nome do meio',
    lastName: 'Sobrenome',
    nameSuffix: 'Sufixo do nome',
    preferredName: 'Nome preferencial',
    phone: 'Telefone',
    email: 'E-mail',
    fieldGroupName: 'Grupo de campo',
    birthDate: 'Data de nascimento',
    baptismDate: 'Data de batismo',
};

function normalize(value?: string | null): string {
    return (value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase();
}

function formatDate(iso?: string | null): string {
    if (!iso) return '';
    try {
        return new Date(iso).toLocaleString('pt-BR', {
            timeZone: 'America/Sao_Paulo',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
    } catch {
        return iso;
    }
}

export function prettifyChangedField(field: string): string {
    const trimmed = String(field || '').trim();
    if (!trimmed) return '';
    // Se já vier formatado em português humano (ex.: "+ Joias Espirituais" ou "- Leitor do EBC"), preserva
    if (/^[+-]\s+/.test(trimmed)) return trimmed;
    if (FIELD_LABELS[trimmed]) return FIELD_LABELS[trimmed];
    if (trimmed.includes('.')) {
        const parts = trimmed.split('.');
        const leaf = parts[parts.length - 1];
        if (FIELD_LABELS[leaf]) return FIELD_LABELS[leaf];
    }
    return trimmed;
}

export function ProfileChangeTooltipChip({ notifications, publisherName, tone = 'dark', onDismiss }: Props) {
    const [dismissing, setDismissing] = useState(false);

    const relevant = useMemo(() => {
        if (!notifications || notifications.length === 0) return [];
        const target = normalize(publisherName);
        // Sem publicador atribuído à parte/linha, nunca exibir notificação de outro publicador
        if (!target) return [];
        return notifications.filter(n => normalize(n.publisher_name) === target);
    }, [notifications, publisherName]);

    if (relevant.length === 0) return null;

    const latest = relevant[0];
    const changedFields = [...new Set((latest.changed_fields || []).map(prettifyChangedField).filter(Boolean))];

    const triggerStyle: React.CSSProperties = tone === 'light'
        ? {
            background: '#FEF3C7',
            color: '#92400E',
            border: '1px solid #FDE68A',
        }
        : {
            background: 'rgba(245, 158, 11, 0.18)',
            color: '#F59E0B',
            border: '1px solid rgba(245, 158, 11, 0.35)',
        };

    const handleDismiss = async (e: React.MouseEvent) => {
        e.stopPropagation();
        if (!onDismiss || dismissing) return;
        setDismissing(true);
        try {
            // Dispensa todas as notificações abertas deste publicador exibidas no chip
            for (const item of relevant) {
                await onDismiss(item.id);
            }
        } finally {
            setDismissing(false);
        }
    };

    return (
        <Tooltip
            content={() => (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                        <div style={{ fontWeight: 700 }}>Perfil Alterado</div>
                        {onDismiss && (
                            <button
                                type="button"
                                onClick={handleDismiss}
                                disabled={dismissing}
                                style={{
                                    background: 'rgba(255, 255, 255, 0.12)',
                                    color: '#F8FAFC',
                                    border: '1px solid rgba(255, 255, 255, 0.25)',
                                    borderRadius: '4px',
                                    padding: '2px 7px',
                                    fontSize: '11px',
                                    fontWeight: 600,
                                    cursor: dismissing ? 'wait' : 'pointer',
                                    whiteSpace: 'nowrap',
                                }}
                                title="Dispensar este aviso de alteração de perfil"
                            >
                                {dismissing ? 'Dispensando…' : '✕ Dispensar'}
                            </button>
                        )}
                    </div>
                    {latest.publisher_name && (
                        <div>
                            <strong>Publicador:</strong> {latest.publisher_name}
                        </div>
                    )}
                    <div>
                        <strong>Resumo:</strong> {latest.summary}
                    </div>
                    <div>
                        <strong>O que mudou:</strong>
                    </div>
                    {changedFields.length > 0 ? (
                        <div style={{ marginTop: '-2px' }}>
                            {changedFields.slice(0, 8).map((label, idx) => (
                                <div key={`${label}-${idx}`} style={{ fontSize: '12px' }}>
                                    • {label}
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div style={{ fontSize: '12px' }}>• Alterações de perfil registradas.</div>
                    )}
                    <div style={{ fontSize: '12px', color: '#CBD5E1' }}>
                        Origem: {resolveBellNotificationOriginLabel(latest.source)}
                        {latest.author_label ? ` · Registrado por: ${latest.author_label}` : ''} · {formatDate(latest.created_at)}
                    </div>
                </div>
            )}
        >
            <span
                title="Perfil alterado: clique para detalhes"
                style={{
                    ...triggerStyle,
                    borderRadius: '999px',
                    height: '20px',
                    padding: '0 8px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '10px',
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                }}
            >
                Perfil Alterado
            </span>
        </Tooltip>
    );
}
