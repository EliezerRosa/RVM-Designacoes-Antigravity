/**
 * WorkbookTable — Tabela de partes com paginação por semana
 * Extraído de WorkbookManager.tsx (Fase 5C da Auditoria)
 */

import React, { useEffect, useMemo, useState } from 'react';
import type { WorkbookPart, Publisher, HistoryRecord } from '../types';
import { PublisherSelect } from './PublisherSelect';
import { SemanticDraggableGenerator } from './ui/SemanticDraggableGenerator';
import { getStatusConfig } from '../constants/status';
import { Tooltip } from './Tooltip';
import type { PublisherProfileChangeNotification } from '../hooks/usePublisherProfileNotifications';
import type { AvailabilityChangeNotification } from '../hooks/useAvailabilityNotifications';
import type { ConfirmationChangeNotification } from '../hooks/useConfirmationNotifications';
import { resolveReassignmentMeta } from '../utils/reassignmentReasonMeta';
import { loadRefusalEntriesForWeek, type RefusalMemoryEntry } from '../services/refusalMemoryService';
import { loadAvSchedule, type AvAssignment } from '../services/avScheduleService';
import type { FsmRoleInversionRequestRecord } from '../core/lifecycle';
void React;

function isDemoPartForInversion(part: WorkbookPart): boolean {
    const norm = (s?: string) =>
        String(s || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .trim();
    const titleNorm = norm(part.tituloParte || part.tipoParte);
    const descNorm = norm(part.descricaoParte);
    const modNorm = norm(part.modalidade);
    if (titleNorm.includes('o que voce diria')) return false;
    if (titleNorm.includes('explicando')) {
        const descStartsDemo = /^demonstrac/.test(descNorm);
        const isSpeech =
            modNorm.includes('discurso') ||
            (!descStartsDemo && (titleNorm.includes('discurso') || /^discurso\b/.test(descNorm)));
        return !isSpeech;
    }
    return modNorm.includes('demonstrac');
}

function findEligibleInversionPartner(
    titularPart: WorkbookPart,
    weekParts: WorkbookPart[],
    publishers: Publisher[]
): Publisher | null {
    if (titularPart.funcao !== 'Titular') return null;
    if (titularPart.status !== 'PROPOSTA' && titularPart.status !== 'DESIGNADA') return null;
    if (!isDemoPartForInversion(titularPart)) return null;
    const titularId = String(titularPart.resolvedPublisherId || '');
    if (!titularId && !titularPart.resolvedPublisherName && !titularPart.rawPublisherName) return null;

    const isSalaB = (p: WorkbookPart) => String(p.modalidade || '').toLowerCase().includes('b');
    const titSalaB = isSalaB(titularPart);
    const titNum = String(titularPart.tituloParte || titularPart.tipoParte || '').match(/^(\d+)/)?.[1] || null;

    const helpers = weekParts.filter(
        (p) =>
            p.id !== titularPart.id &&
            p.funcao === 'Ajudante' &&
            p.status !== 'CANCELADA' &&
            p.status !== 'CONCLUIDA' &&
            isSalaB(p) === titSalaB &&
            (p.resolvedPublisherId || p.resolvedPublisherName || p.rawPublisherName)
    );
    const helperPart =
        (titNum
            ? helpers.find((p) => String(p.tituloParte || p.tipoParte || '').match(/^(\d+)/)?.[1] === titNum)
            : undefined) ||
        helpers.find((p) => p.seq === titularPart.seq || p.seq === titularPart.seq + 1) ||
        helpers[0];
    if (!helperPart) return null;

    const partner =
        (helperPart.resolvedPublisherId
            ? publishers.find((pub) => String(pub.id) === String(helperPart.resolvedPublisherId))
            : undefined) ||
        publishers.find(
            (pub) =>
                pub.name.trim().toLowerCase() ===
                String(helperPart.resolvedPublisherName || helperPart.rawPublisherName || '').trim().toLowerCase()
        );
    if (!partner) return null;
    if (titularId && String(partner.id) === titularId) return null;
    const digits = String(partner.phone || '').replace(/\D/g, '');
    if (
        digits.length < 10 ||
        partner.isServing === false ||
        partner.isHelperOnly ||
        partner.isNotQualified ||
        partner.requestedNoParticipation
    ) {
        return null;
    }
    return partner;
}

const EMPTY_REFUSAL_ENTRIES: RefusalMemoryEntry[] = [];
const EMPTY_AV_ASSIGNMENTS: AvAssignment[] = [];

function refusalEntriesSignature(entries: RefusalMemoryEntry[]): string {
    if (entries.length === 0) return '';
    return entries
        .map(e => `${e.kind}|${e.partId || ''}|${e.publisherName}|${e.reason || ''}|${e.createdAt || ''}`)
        .join(';;');
}

/** Cores por seção da reunião */
const SECTION_COLORS: Record<string, string> = {
    'Início da Reunião': '#E0E7FF',
    'Tesouros da Palavra de Deus': '#D1FAE5',
    'Faça Seu Melhor no Ministério': '#FEF3C7',
    'Nossa Vida Cristã': '#FEE2E2',
    'Final da Reunião': '#E0E7FF',
};

/** Verifica se a data da parte é de uma semana passada */
const isPartInPastWeek = (partDate: string): boolean => {
    if (!partDate) return false;
    let dateObj: Date;
    if (partDate.match(/^\d{4}-\d{2}-\d{2}/)) {
        dateObj = new Date(partDate + 'T12:00:00');
    } else {
        const dmy = partDate.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
        if (dmy) {
            dateObj = new Date(`${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}T12:00:00`);
        } else {
            dateObj = new Date(partDate);
        }
    }
    if (isNaN(dateObj.getTime())) return false;
    const now = new Date();
    const startOfThisWeek = new Date(now);
    const dayOfWeek = startOfThisWeek.getDay();
    const diff = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    startOfThisWeek.setDate(startOfThisWeek.getDate() - diff);
    startOfThisWeek.setHours(0, 0, 0, 0);
    return dateObj < startOfThisWeek;
};

interface WorkbookTableProps {
    filteredParts: WorkbookPart[];
    publishers: Publisher[];
    historyRecords: HistoryRecord[];
    currentPage: number;
    onPublisherSelect: (partId: string, newId: string, newName: string) => void;
    onEditPart: (part: WorkbookPart) => void;
    eventNotesMap?: Record<string, string>;
    canGenerateRules?: boolean;
    canEditParts?: boolean;
    profileChangeNotifications?: PublisherProfileChangeNotification[];
    availabilityChangeNotifications?: AvailabilityChangeNotification[];
    confirmationChangeNotifications?: ConfirmationChangeNotification[];
    onDismissProfileNotification?: (id: number) => Promise<void> | void;
    pendingRoleInversions?: FsmRoleInversionRequestRecord[];
    canRequestRoleInversion?: boolean;
    onRequestRoleInversion?: (part: WorkbookPart, partnerName: string) => void | Promise<void>;
}

export function WorkbookTable({
    filteredParts,
    publishers,
    historyRecords,
    currentPage,
    onPublisherSelect,
    onEditPart,
    eventNotesMap = {},
    canGenerateRules = false,
    canEditParts = true,
    profileChangeNotifications = [],
    availabilityChangeNotifications = [],
    confirmationChangeNotifications = [],
    onDismissProfileNotification,
    pendingRoleInversions = [],
    canRequestRoleInversion = false,
    onRequestRoleInversion,
}: WorkbookTableProps) {
    // Paginação por semana
    const [unlockedParts, setUnlockedParts] = useState<Set<string>>(new Set());
    // Focused part for SemanticSidecar auto-expand
    const [focusedPartId, setFocusedPartId] = useState<string | null>(null);

    const togglePartLock = (partId: string) => {
        setUnlockedParts(prev => {
            const next = new Set(prev);
            if (next.has(partId)) next.delete(partId);
            else next.add(partId);
            return next;
        });
    };
    
    const { targetWeekId, partsToRender } = useMemo(() => {
        const weeks = [...new Set(filteredParts.map(p => p.weekId))].sort().reverse();
        const total = weeks.length || 1;
        const safe = Math.min(Math.max(currentPage, 1), total);
        const weekId = weeks[safe - 1];
        return {
            targetWeekId: weekId,
            partsToRender: weekId ? filteredParts.filter(p => p.weekId === weekId) : [],
        };
    }, [filteredParts, currentPage]);

    // Hoisting: carrega escala de apoio mecânico UMA vez no mount e memória de recusa UMA vez por semana,
    // compartilhando referências estáveis entre todas as linhas de PublisherSelect (evita 14 fetches + 2º/3º pass de render).
    const [avAssignments, setAvAssignments] = useState<AvAssignment[]>(EMPTY_AV_ASSIGNMENTS);
    useEffect(() => {
        let active = true;
        loadAvSchedule()
            .then(items => {
                if (!active) return;
                setAvAssignments(prev => {
                    if (items.length === 0) return prev.length === 0 ? prev : EMPTY_AV_ASSIGNMENTS;
                    return items;
                });
            })
            .catch(() => {
                if (active) setAvAssignments(prev => (prev.length === 0 ? prev : EMPTY_AV_ASSIGNMENTS));
            });
        return () => { active = false; };
    }, []);

    const [refusalEntriesByWeek, setRefusalEntriesByWeek] = useState<Record<string, RefusalMemoryEntry[]>>({});
    useEffect(() => {
        if (!targetWeekId) return;
        let active = true;
        loadRefusalEntriesForWeek(targetWeekId)
            .then(entries => {
                if (!active) return;
                const normalized = entries.length > 0 ? entries : EMPTY_REFUSAL_ENTRIES;
                setRefusalEntriesByWeek(prev => {
                    const existing = prev[targetWeekId] ?? EMPTY_REFUSAL_ENTRIES;
                    if (refusalEntriesSignature(existing) === refusalEntriesSignature(normalized)) {
                        return prev;
                    }
                    return { ...prev, [targetWeekId]: normalized };
                });
            })
            .catch(() => {
                if (!active) return;
                setRefusalEntriesByWeek(prev => {
                    const existing = prev[targetWeekId];
                    if (!existing || existing.length === 0) return prev;
                    return { ...prev, [targetWeekId]: EMPTY_REFUSAL_ENTRIES };
                });
            });
        return () => { active = false; };
    }, [targetWeekId, confirmationChangeNotifications]);

    const weekRefusalEntries = targetWeekId
        ? (refusalEntriesByWeek[targetWeekId] ?? EMPTY_REFUSAL_ENTRIES)
        : EMPTY_REFUSAL_ENTRIES;

    const { publishersById, publishersByLowerName } = useMemo(() => {
        const byId = new Map<string, Publisher>();
        const byName = new Map<string, Publisher>();
        for (const pub of publishers) {
            byId.set(pub.id, pub);
            byName.set(pub.name.trim().toLowerCase(), pub);
        }
        return { publishersById: byId, publishersByLowerName: byName };
    }, [publishers]);

    return (
        <div style={{ position: 'relative' }}>
            {canGenerateRules && targetWeekId && (
                <SemanticDraggableGenerator 
                    weekId={targetWeekId} 
                    parts={partsToRender}
                    publishers={publishers}
                    history={historyRecords}
                    onPublisherSelect={(partId, pubId, pubName) => {
                        // O Curador desbloqueia a parte na tabela para aceitar a designação recomendada
                        if (!unlockedParts.has(partId)) {
                            setUnlockedParts(prev => new Set(prev).add(partId));
                        }
                        onPublisherSelect(partId, pubId, pubName);
                    }}
                    focusedPartId={focusedPartId}
                />
            )}
            
            <div style={{ overflowX: 'auto', maxHeight: '80vh', overflowY: 'auto', border: '1px solid #E5E7EB', borderRadius: '6px' }}>
            <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, fontSize: '12px' }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                    <tr style={{ background: '#4F46E5', color: 'white' }}>
                        <th style={{ padding: '6px', minWidth: '80px', borderBottom: '1px solid #E5E7EB', position: 'sticky', top: 0, background: '#4F46E5', zIndex: 10 }}>Semana</th>
                        <th style={{ padding: '6px', minWidth: '60px', borderBottom: '1px solid #E5E7EB', position: 'sticky', top: 0, background: '#4F46E5', zIndex: 10 }}>Seção</th>
                        <th style={{ padding: '6px', minWidth: '80px', borderBottom: '1px solid #E5E7EB', position: 'sticky', top: 0, background: '#4F46E5', zIndex: 10 }}>TipoParte</th>
                        <th style={{ padding: '6px', width: '80px', borderBottom: '1px solid #E5E7EB', position: 'sticky', top: 0, background: '#4F46E5', zIndex: 10 }}>Modalidade</th>
                        <th style={{ padding: '6px', minWidth: '150px', borderBottom: '1px solid #E5E7EB', position: 'sticky', top: 0, background: '#4F46E5', zIndex: 10 }}>TituloParte</th>
                        <th style={{ padding: '6px', width: '40px', textAlign: 'center', borderBottom: '1px solid #E5E7EB', position: 'sticky', top: 0, background: '#4F46E5', zIndex: 10 }} title="Descrição da Parte">📝</th>
                        <th style={{ padding: '6px', width: '40px', textAlign: 'center', borderBottom: '1px solid #E5E7EB', position: 'sticky', top: 0, background: '#4F46E5', zIndex: 10 }} title="Detalhes da Parte">ℹ️</th>
                        <th style={{ padding: '6px', minWidth: '100px', borderBottom: '1px solid #E5E7EB', position: 'sticky', top: 0, background: '#4F46E5', zIndex: 10 }}>Horário</th>
                        <th style={{ padding: '6px', width: '60px', borderBottom: '1px solid #E5E7EB', position: 'sticky', top: 0, background: '#4F46E5', zIndex: 10 }}>Função</th>
                        <th style={{ padding: '6px', width: '15%', minWidth: '140px', borderBottom: '1px solid #E5E7EB', position: 'sticky', top: 0, background: '#4F46E5', zIndex: 10 }}>Publicador</th>
                        <th style={{ padding: '6px', width: '80px', borderBottom: '1px solid #E5E7EB', position: 'sticky', top: 0, background: '#4F46E5', zIndex: 10 }}>Status</th>
                    </tr>
                </thead>
                <tbody>
                    {partsToRender.map(part => {
                        let displayRaw = part.resolvedPublisherName || part.rawPublisherName || '';
                        let currentPubId = part.resolvedPublisherId || '';

                        // Prioridade 1: Se temos ID, buscamos o nome atualizado na lista oficial
                        if (currentPubId) {
                            const found = publishersById.get(currentPubId);
                            if (found) {
                                displayRaw = found.name;
                            }
                        }
                        // Prioridade 2: Se não temos ID mas temos nome, tentamos o ID via nome (retrocompatibilidade)
                        else if (displayRaw) {
                            const found = publishersByLowerName.get(displayRaw.trim().toLowerCase());
                            if (found) {
                                currentPubId = found.id;
                            }
                        }
                        const isPast = isPartInPastWeek(part.date);

                        return (
                            <tr
                                key={part.id}
                                data-part-id={part.id}
                                style={{
                                    background: SECTION_COLORS[part.section] || 'white',
                                    color: '#1f2937',
                                    borderLeft: isPast ? '3px solid #9CA3AF' : 'none',
                                    boxShadow: focusedPartId === part.id ? 'inset 2px 0 0 0 #4F46E5' : 'none',
                                    transition: 'background-color 0.2s'
                                }}
                                onMouseEnter={() => setFocusedPartId(part.id)}
                                title={isPast ? '📅 Semana passada' : ''}
                            >
                                <td style={{ padding: '4px', color: '#1f2937', fontWeight: '500' }}>
                                    <div style={{ fontSize: '10px', color: '#6B7280', marginBottom: '2px' }}>
                                        {part.year
                                            || (part.date ? new Date(part.date).getFullYear() : '')
                                            || (part.weekId ? part.weekId.split('-')[0] : '')}
                                    </div>
                                    <div>{part.weekDisplay}</div>
                                </td>
                                <td style={{ padding: '4px', fontSize: '11px', color: '#374151', fontWeight: '500' }}>{part.section}</td>
                                <td style={{ padding: '4px', color: '#1f2937', fontWeight: '500' }}>{part.tipoParte}</td>
                                <td style={{ padding: '4px', fontSize: '11px', color: '#6B7280' }}>
                                    {part.modalidade}
                                </td>
                                <td style={{ padding: '4px' }}>
                                    <div style={{ fontWeight: '500', color: '#1f2937', maxWidth: '250px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={part.tituloParte}>{part.tituloParte}</div>
                                </td>
                                <td style={{ padding: '4px', textAlign: 'center' }}>
                                    {part.descricaoParte && (
                                        <Tooltip content={part.descricaoParte}>
                                            <span style={{ cursor: 'help', fontSize: '14px' }}>📝</span>
                                        </Tooltip>
                                    )}
                                </td>
                                <td style={{ padding: '4px', textAlign: 'center' }}>
                                    {part.detalhesParte && (
                                        <Tooltip content={part.detalhesParte}>
                                            <span style={{ cursor: 'help', fontSize: '14px' }}>ℹ️</span>
                                        </Tooltip>
                                    )}
                                </td>
                                <td style={{ padding: '4px', textAlign: 'center', fontSize: '11px', color: '#6B7280' }}>
                                    <div>{part.horaInicio} - {part.horaFim}</div>
                                    <div style={{ fontSize: '10px', color: '#9CA3AF', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '2px' }}>
                                        ({part.duracao || '?'})
                                        {(!part.duracao || parseInt(String(part.duracao)) <= 0) && part.funcao === 'Titular' && (
                                            <Tooltip content="⚠️ Duração não definida para esta parte de Titular">
                                                <span style={{ cursor: 'help', color: '#F59E0B', fontSize: '12px' }}>⚠️</span>
                                            </Tooltip>
                                        )}
                                    </div>
                                </td>
                                <td style={{ padding: '4px', color: '#1f2937', fontWeight: '500' }}>{part.funcao}</td>
                                <td style={{ padding: '8px' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        {canEditParts ? (
                                            <PublisherSelect
                                                part={part}
                                                publishers={publishers}
                                                value={currentPubId}
                                                displayName={displayRaw}
                                                onChange={(newId, newName) => onPublisherSelect(part.id, newId, newName)}
                                                weekParts={partsToRender}
                                                allParts={filteredParts}
                                                history={historyRecords}
                                                profileChangeNotifications={profileChangeNotifications}
                                                onDismissProfileNotification={onDismissProfileNotification}
                                                refusalEntries={weekRefusalEntries}
                                                avAssignments={avAssignments}
                                                ignoreEngineRules={unlockedParts.has(part.id)}
                                                style={{ flex: 1, border: (part.needsReassignment || part.needs_reassignment) ? '1px solid #F59E0B' : '1px solid #E5E7EB', borderRadius: '4px', padding: '4px', fontSize: '13px' }}
                                            />
                                        ) : (
                                            <span style={{ flex: 1, padding: '4px 6px', fontSize: '13px', color: displayRaw ? '#111827' : '#9CA3AF' }}>
                                                {displayRaw || '—'}
                                            </span>
                                        )}
                                        {(part.needsReassignment || part.needs_reassignment) && (() => {
                                            const matchedPub = currentPubId ? publishersById.get(currentPubId) : undefined;
                                            const reassignMeta = resolveReassignmentMeta(part, {
                                                publisher: matchedPub,
                                                profileNotifications: profileChangeNotifications,
                                                availabilityNotifications: availabilityChangeNotifications,
                                                confirmationNotifications: confirmationChangeNotifications,
                                            });
                                            return (
                                                <Tooltip content={reassignMeta.tooltipText} openOnHover>
                                                    <span
                                                        style={{
                                                            background: reassignMeta.chipStyle.background,
                                                            color: reassignMeta.chipStyle.color,
                                                            border: `1px solid ${reassignMeta.chipStyle.border}`,
                                                            borderRadius: '4px',
                                                            padding: '2px 6px',
                                                            fontSize: '11px',
                                                            fontWeight: 600,
                                                            whiteSpace: 'nowrap',
                                                            cursor: 'help',
                                                            display: 'inline-flex',
                                                            alignItems: 'center',
                                                            gap: '3px'
                                                        }}
                                                    >
                                                        {reassignMeta.chipLabel}
                                                    </span>
                                                </Tooltip>
                                            );
                                        })()}
                                            {canEditParts && (
                                                <Tooltip content={unlockedParts.has(part.id) ? "Restaurar regras estritas" : "Ignorar regras do motor e exibir todos"}>
                                                    <button
                                                        onClick={() => togglePartLock(part.id)}
                                                        style={{
                                                            background: 'transparent',
                                                            border: 'none',
                                                            cursor: 'pointer',
                                                            fontSize: '14px',
                                                            opacity: unlockedParts.has(part.id) ? 1 : 0.4,
                                                            transition: 'opacity 0.2s',
                                                            padding: '4px'
                                                        }}
                                                    >
                                                        🔓
                                                    </button>
                                                </Tooltip>
                                            )}
                                        </div>
                                    </td>

                                <td style={{ padding: '4px', textAlign: 'center' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center', flexWrap: 'wrap' }}>
                                        <StatusBadge part={part} eventNotesMap={eventNotesMap} />
                                        {(() => {
                                            const pendingInv = pendingRoleInversions.find(
                                                (inv) => inv.status === 'pending' && (inv.titularPartId === part.id || inv.assistantPartId === part.id)
                                            );
                                            if (pendingInv) {
                                                return (
                                                    <Tooltip
                                                        openOnHover
                                                        content={`Pedido de inversão pendente (${pendingInv.requesterPublisherName} → Ajudante / ${pendingInv.partnerPublisherName} → Titular). A troca só é efetivada após confirmação de ${pendingInv.partnerPublisherName} pelo botão no WhatsApp (lembrete diário às 08h).`}
                                                    >
                                                        <span
                                                            style={{
                                                                background: '#EFF6FF',
                                                                color: '#1D4ED8',
                                                                border: '1px solid #93C5FD',
                                                                borderRadius: '4px',
                                                                padding: '2px 6px',
                                                                fontSize: '10px',
                                                                fontWeight: 600,
                                                                whiteSpace: 'nowrap',
                                                                cursor: 'help',
                                                            }}
                                                        >
                                                            🔄 Aguarda {pendingInv.partnerPublisherName.split(' ')[0]} (Zap)
                                                        </span>
                                                    </Tooltip>
                                                );
                                            }
                                            if (canRequestRoleInversion && onRequestRoleInversion) {
                                                const eligiblePartner = findEligibleInversionPartner(part, partsToRender, publishers);
                                                if (eligiblePartner) {
                                                    return (
                                                        <Tooltip
                                                            openOnHover
                                                            content={`Solicitar inversão Titular → Ajudante com ${eligiblePartner.name} (envia botões de confirmação ao parceiro no WhatsApp)`}
                                                        >
                                                            <button
                                                                type="button"
                                                                onClick={() => void onRequestRoleInversion(part, eligiblePartner.name)}
                                                                title={`Solicitar inversão Titular → Ajudante (${eligiblePartner.name})`}
                                                                style={{
                                                                    border: '1px solid #BFDBFE',
                                                                    background: '#EFF6FF',
                                                                    color: '#1D4ED8',
                                                                    borderRadius: '4px',
                                                                    cursor: 'pointer',
                                                                    padding: '1px 5px',
                                                                    fontSize: '11px',
                                                                }}
                                                            >
                                                                🔄
                                                            </button>
                                                        </Tooltip>
                                                    );
                                                }
                                            }
                                            return null;
                                        })()}
                                        {canEditParts && (
                                            <button
                                                onClick={() => onEditPart(part)}
                                                className="text-gray-400 hover:text-blue-600 transition-colors"
                                                title="Editar Parte"
                                                style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}
                                            >
                                                ✏️
                                            </button>
                                        )}
                                    </div>
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
        </div>
    );
}

/** Badge de status com animação de eventos */
function StatusBadge({ part, eventNotesMap = {} }: { part: WorkbookPart, eventNotesMap?: Record<string, string> }) {
    const config = getStatusConfig(part.status);
    const isCancelled = part.status === 'CANCELADA';
    const hasEventImpact = !!part.affectedByEventId;
    const hasPendingEvent = !!part.pendingEventId;
    const isCreatedByEvent = !!part.createdByEventId;

    let animationStyle = {};
    let eventIcon = '';
    let eventTitle = '';

    if (hasEventImpact || isCancelled) {
        animationStyle = { animation: 'blink-red 1.5s ease-in-out infinite' };
        eventIcon = '⚡';
        eventTitle = 'Afetado por Evento Especial (Aplicado)';
    } else if (hasPendingEvent) {
        animationStyle = { animation: 'blink-yellow 1.2s ease-in-out infinite' };
        eventIcon = '⏳';
        eventTitle = 'Evento Pendente - Será afetado quando aplicado';
    } else if (isCreatedByEvent) {
        animationStyle = { animation: 'blink-blue 1.5s ease-in-out infinite' };
        eventIcon = '✨';
        eventTitle = 'Parte criada por Evento Especial';
    }

    const eventNote = part.affectedByEventId ? eventNotesMap[part.affectedByEventId] : undefined;
    const hasCustomNote = !!eventNote;

    const badge = (
        <span style={{
            padding: '2px 8px',
            borderRadius: '12px',
            fontSize: '11px',
            background: config.bg,
            color: config.text,
            border: `1px solid ${config.border}`,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            fontWeight: '600',
            cursor: (isCancelled && part.cancelReason) || hasCustomNote ? 'help' : 'default',
            ...animationStyle,
        }}>
            {eventIcon && !hasCustomNote && <span title={eventTitle}>{eventIcon}</span>}
            {hasCustomNote && <span>📌</span>}
            {config.icon} {config.label}
        </span>
    );

    if (isCancelled && part.cancelReason) {
        return (
            <Tooltip content={
                <div style={{ padding: '4px' }}>
                    <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>🚫 Parte Cancelada</div>
                    <div style={{ fontSize: '12px' }}>Motivo: {part.cancelReason}</div>
                    {hasCustomNote && (
                        <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px solid rgba(255,255,255,0.2)', fontSize: '11px', fontStyle: 'italic' }}>
                            Nota S-140: {eventNote}
                        </div>
                    )}
                </div>
            }>
                {badge}
            </Tooltip>
        );
    }
    
    if (hasCustomNote && !isCancelled) {
        return (
            <Tooltip content={
                <div style={{ padding: '4px' }}>
                    <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>📌 Nota Híbrida do S-140</div>
                    <div style={{ fontSize: '12px', fontStyle: 'italic' }}>"{eventNote}"</div>
                </div>
            }>
                {badge}
            </Tooltip>
        );
    }
    
    if (hasPendingEvent) {
        return (
            <Tooltip content={
                <div style={{ padding: '4px' }}>
                    <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>⏳ Evento Pendente</div>
                    <div style={{ fontSize: '12px' }}>Esta parte será afetada quando o evento for aplicado</div>
                </div>
            }>
                {badge}
            </Tooltip>
        );
    }
    return badge;
}
