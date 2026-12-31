/**
 * AgentModalHost - Orquestrador de modais CRUD acionados pelo Agente
 * 
 * Renderiza componentes existentes (PublisherList, SpecialEventsManager, etc.)
 * dentro de um overlay modal, sem modificar nenhum deles.
 * 
 * Princípios:
 * - Zero dependências novas
 * - Desacoplado dos componentes que renderiza
 * - Extensível: adicionar novo modal = adicionar 1 case no switch
 */

import { useState } from 'react';
import type { Publisher, WorkbookPart } from '../types';
import PublisherList from './PublisherList';
import PublisherForm from './PublisherForm';
import { SpecialEventsManager } from './SpecialEventsManager';
import { LocalNeedsQueue } from './LocalNeedsQueue';
import { WorkbookTable } from './WorkbookTable';
import { PartEditModal } from './PartEditModal';
import { api } from '../services/api';
import { workbookService } from '../services/workbookService';
import { workbookManagementService } from '../services/workbookManagementService';
import { unifiedActionService } from '../services/unifiedActionService';
import { publisherMutationService } from '../services/publisherMutationService';
import { findPublisherImpediments, type ImpedimentEntry } from '../services/publisherImpedimentService';
import { reflectPublisherImpediments } from '../services/publisherPrivilegeReflectionService';
import { PublisherImpedimentModal } from './PublisherImpedimentModal';
import TerritoryManager from './TerritoryManager';
import { WorkbookImportModal } from './WorkbookImportModal';
import { FloatingPanelShell } from './ui/FloatingPanelShell';
import { getTodayWeekIdLocal } from '../utils/dateUtils';
import { ProfileLinksPanel } from './admin/ProfileLinksPanel';
import { ManualReplacementModal, type ManualReplacementConfirmOptions } from './admin/ManualReplacementModal';
import { useAuth } from '../context/AuthContext';
import { usePermissions } from '../hooks/usePermissions';
import { canOpenAgentModal } from '../services/permissionService';

export type AgentModalType = 'publishers' | 'workbook' | 'events' | 'local_needs' | 'territories' | 'workbook_import' | 'profile_links' | 'manual_replacement' | null;

interface Props {
    modal: AgentModalType;
    onClose: () => void;
    publishers: Publisher[];
    weekParts: Record<string, WorkbookPart[]>;
    weekOrder: string[];
    focusWeekId?: string;
    onDataChange?: () => void;
    modalParams?: any;
}

export default function AgentModalHost({ modal, onClose, publishers, weekParts, weekOrder, focusWeekId, onDataChange, modalParams }: Props) {
    const { profile } = useAuth();
    const { permissions } = usePermissions(profile);

    // Publisher CRUD state
    const [editingPublisher, setEditingPublisher] = useState<Publisher | null>(null);
    const [showPublisherForm, setShowPublisherForm] = useState(false);
    const [pendingImpediments, setPendingImpediments] = useState<{
        publisher: Publisher;
        impediments: ImpedimentEntry[];
        proceedSave: () => Promise<void>;
    } | null>(null);

    // Workbook CRUD state
    const [editingPart, setEditingPart] = useState<WorkbookPart | null>(null);
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);

    if (!modal) return null;

    const modalAccess = canOpenAgentModal(permissions, modal);
    const canEditPublishers = permissions.canAgentAction('UPDATE_PUBLISHER');
    const canEditParts = permissions.canAgentAction('MANAGE_WORKBOOK_PART') || permissions.canAgentAction('ASSIGN_PART');

    const handleClose = () => {
        setEditingPublisher(null);
        setShowPublisherForm(false);
        setEditingPart(null);
        setIsEditModalOpen(false);
        onClose();
    };

    // ===== Publisher Handlers =====
    const handleEditPublisher = (publisher: Publisher) => {
        setEditingPublisher(publisher);
        setShowPublisherForm(true);
    };

    const handleDeletePublisher = async (publisher: Publisher) => {
        if (confirm(`Remover ${publisher.name}?`)) {
            try {
                await api.deletePublisher(publisher.id);
                if (onDataChange) onDataChange();
            } catch (err) {
                console.error('Erro ao remover publicador:', err);
            }
        }
    };

    const handleSavePublisher = async (publisher: Publisher) => {
        if (editingPublisher) {
            const allParts = Object.values(weekParts).flat();
            const todayWeekId = getTodayWeekIdLocal();
            const impediments = findPublisherImpediments(editingPublisher, publisher, allParts, publishers, todayWeekId);
            if (impediments.length > 0) {
                setPendingImpediments({
                    publisher,
                    impediments,
                    proceedSave: async () => {
                        setPendingImpediments(null);
                        await doSavePublisher(publisher);
                    },
                });
                return;
            }
        }
        await doSavePublisher(publisher);
    };

    const doSavePublisher = async (publisher: Publisher) => {
        try {
            if (editingPublisher) {
                await publisherMutationService.savePublisherWithPropagation(publisher, editingPublisher);
            } else {
                await publisherMutationService.savePublisherWithPropagation(publisher);
            }
            setShowPublisherForm(false);
            setEditingPublisher(null);
            if (onDataChange) onDataChange();
        } catch (err) {
            console.error('Erro ao salvar publicador:', err);
        }
    };

    const handleCancelPublisherForm = () => {
        setShowPublisherForm(false);
        setEditingPublisher(null);
    };

    // ===== Workbook Handlers =====
    const handleEditPart = (part: WorkbookPart) => {
        setEditingPart(part);
        setIsEditModalOpen(true);
    };

    const handleSaveEditPart = async (id: string, updates: Partial<WorkbookPart>, applyToWeek?: boolean) => {
        try {
            if (updates.status === 'PENDENTE') {
                updates.resolvedPublisherName = '';
            }

            const updatedPart = await workbookManagementService.updatePart(id, updates);

            if (applyToWeek && updates.status && updatedPart.weekId) {
                const clearPublisher = updates.status === 'PENDENTE';
                await workbookService.updateWeekStatus(updatedPart.weekId, updates.status, clearPublisher);
            }

            if (onDataChange) onDataChange();
            setIsEditModalOpen(false);
            setEditingPart(null);
        } catch (error) {
            console.error('Erro ao salvar parte:', error);
            alert('Erro ao salvar alterações: ' + (error instanceof Error ? error.message : String(error)));
            throw error;
        }
    };

    const handlePublisherSelect = async (partId: string, _newId: string, newName: string) => {
        try {
            const result = await unifiedActionService.executeDesignation(partId, newName, 'MANUAL');
            if (!result.success) {
                alert(`Erro ao designar: ${result.error}`);
                return;
            }
            if (result.warnings?.length) {
                console.warn('[AgentModalHost] Avisos:', result.warnings);
                alert(`Designação realizada com avisos:\n${result.warnings.join('\n')}`);
            }
            if (onDataChange) onDataChange();
        } catch (error) {
            console.error('Erro ao designar publicador:', error);
            alert('Não foi possível designar o publicador.');
        }
    };

    // ===== Available weeks for SpecialEvents / LocalNeeds =====
    const availableWeeks = weekOrder.map(wId => ({
        weekId: wId,
        display: wId
    }));

    // ===== Modal title =====
    const getTitle = () => {
        switch (modal) {
            case 'publishers': return '👥 Publicadores';
            case 'workbook': return '📖 Apostila — Semana em Foco';
            case 'events': return '🎉 Eventos Especiais';
            case 'local_needs': return '📋 Necessidades Locais';
            case 'territories': return '🗺️ Territórios';
            case 'workbook_import': return '📥 Importar Apostila do JW.org';
            case 'profile_links': return '🔗 Vínculos Pendentes';
            case 'manual_replacement': return '🔄 Substituição Manual';
            default: return '';
        }
    };

    // ===== Modal content =====
    const renderContent = () => {
        if (!modalAccess.allowed) {
            return (
                <div style={{ padding: '24px', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '10px', color: '#991B1B' }}>
                    <h3 style={{ margin: '0 0 8px 0', fontSize: '1rem' }}>🔒 Acesso não autorizado</h3>
                    <p style={{ margin: 0, fontSize: '0.9rem' }}>
                        {modalAccess.reason || 'Seu perfil não possui permissão para abrir este painel.'}
                    </p>
                </div>
            );
        }

        switch (modal) {
            case 'publishers':
                if (showPublisherForm && canEditPublishers) {
                    return (
                        <PublisherForm
                            publisher={editingPublisher}
                            publishers={publishers}
                            onSave={handleSavePublisher}
                            onCancel={handleCancelPublisherForm}
                        />
                    );
                }
                return (
                    <div>
                        <div style={{ marginBottom: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                                {publishers.length} publicadores cadastrados
                            </span>
                            {canEditPublishers && (
                                <button
                                    onClick={() => { setEditingPublisher(null); setShowPublisherForm(true); }}
                                    style={{
                                        padding: '8px 16px',
                                        borderRadius: '8px',
                                        border: 'none',
                                        background: 'var(--primary-500)',
                                        color: '#fff',
                                        cursor: 'pointer',
                                        fontWeight: '600',
                                        fontSize: '0.9rem'
                                    }}
                                >
                                    ➕ Novo Publicador
                                </button>
                            )}
                        </div>
                        <PublisherList
                            publishers={publishers}
                            onEdit={handleEditPublisher}
                            onDelete={handleDeletePublisher}
                            canEdit={canEditPublishers}
                        />
                    </div>
                );

            case 'workbook': {
                const currentParts = weekParts[focusWeekId || ''] || [];
                if (currentParts.length === 0) {
                    return (
                        <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                            <p style={{ fontSize: '1.1rem' }}>Nenhuma parte encontrada para a semana {focusWeekId || 'selecionada'}.</p>
                            <p style={{ fontSize: '0.9rem' }}>Faça upload da apostila na aba Apostila primeiro.</p>
                        </div>
                    );
                }
                return (
                    <>
                        <WorkbookTable
                            filteredParts={currentParts}
                            publishers={publishers}
                            historyRecords={[]}
                            currentPage={0}
                            onPublisherSelect={handlePublisherSelect}
                            onEditPart={handleEditPart}
                            canEditParts={canEditParts}
                        />
                        {canEditParts && isEditModalOpen && editingPart && (
                            <PartEditModal
                                isOpen={isEditModalOpen}
                                onClose={() => {
                                    setIsEditModalOpen(false);
                                    setEditingPart(null);
                                }}
                                part={editingPart}
                                onSave={handleSaveEditPart}
                            />
                        )}
                    </>
                );
            }

            case 'events':
                return (
                    <SpecialEventsManager
                        availableWeeks={availableWeeks}
                        workbookParts={Object.values(weekParts).flat()}
                        publishers={publishers}
                        onClose={handleClose}
                        onEventApplied={() => { if (onDataChange) onDataChange(); }}
                    />
                );

            case 'local_needs':
                return (
                    <LocalNeedsQueue
                        publishers={publishers.map(p => ({ id: p.id, name: p.name, condition: p.condition }))}
                        availableWeeks={availableWeeks}
                        onClose={handleClose}
                    />
                );

            case 'territories':
                return <TerritoryManager />;

            case 'workbook_import':
                return (
                    <WorkbookImportModal
                        onClose={handleClose}
                        onDataChange={onDataChange}
                    />
                );

            case 'profile_links':
                return (
                    <ProfileLinksPanel />
                );

            case 'manual_replacement': {
                if (!modalParams) return null;
                const { partId, newId, newName, oldName, part } = modalParams;
                const actorName = profile?.full_name || profile?.email || undefined;

                const handleConfirmReplacement = async (options: ManualReplacementConfirmOptions) => {
                    try {
                        // 1. Executar no banco via Hand unificada
                        const { replacementOrchestratorService } = await import('../services/replacementOrchestratorService');
                        await replacementOrchestratorService.assertManualReplacementStillEligible(part, newId || undefined);
                        const designationRes = await unifiedActionService.executeDesignation(partId, newName, 'MANUAL', 'Substituição Manual via Agente', newId || undefined);
                        if (!designationRes.success) {
                            throw new Error(designationRes.error || 'Falha ao gravar nova designação.');
                        }

                        // 2. Delegar bloqueio M-12 + notificações Z-API + S-89 + resumo ao mesmo orchestrator do WorkbookManager (R3)
                        const { generateS89PngBase64 } = await import('../services/s89Generator');
                        const allParts = Object.values(weekParts).flat();

                        const replacementOutcome = await replacementOrchestratorService.executeManualReplacement(
                            partId,
                            newId,
                            newName,
                            oldName,
                            part,
                            publishers,
                            allParts,
                            { ...options, actorName },
                            async (_part, _pubs, isStudent, titularPartForPdf, assistantNameForPdf) =>
                                generateS89PngBase64(titularPartForPdf, assistantNameForPdf, undefined, isStudent)
                        );

                        if (onDataChange) onDataChange();
                        handleClose();
                        if (!replacementOutcome.deliveryComplete || !replacementOutcome.leadershipComplete) {
                alert('Troca registrada, mas há avisos incompletos. Use Recuperar avisos no S-89; não repita a troca.');
            }
            if (replacementOutcome.pauseSaved === false) {
                            alert('Troca registrada, mas a pausa nao foi confirmada. Revise o cadastro sem repetir a troca.');
                        }
                    } catch (e) {
                        alert('Erro ao processar substituição: ' + (e instanceof Error ? e.message : String(e)));
                    }
                };

                return (
                    <ManualReplacementModal
                        isOpen={true}
                        part={part}
                        oldPublisherName={oldName}
                        newPublisherName={newName}
                        actorName={actorName}
                        onConfirm={handleConfirmReplacement}
                        onCancel={handleClose}
                    />
                );
            }

            default:
                return null;
        }
    };

    return (
        <>
        {pendingImpediments && (
            <PublisherImpedimentModal
                publisherName={pendingImpediments.publisher.name}
                impediments={pendingImpediments.impediments}
                onConfirmAndCancel={async () => {
                    await reflectPublisherImpediments(
                        pendingImpediments.publisher.name,
                        pendingImpediments.impediments
                    );
                    await pendingImpediments.proceedSave();
                }}
                onSaveOnly={() => { pendingImpediments.proceedSave(); }}
                onCancel={() => { setPendingImpediments(null); }}
            />
        )}
        <FloatingPanelShell
            id={`agent-modal-${modal}`}
            isOpen={Boolean(modal)}
            onClose={handleClose}
            resetKey={`${modal}-${focusWeekId || ''}`}
            title={getTitle()}
            subtitle="Painel operacional do agente"
            accent="#7C3AED"
            width="min(900px, calc(100vw - 48px))"
            maxWidth="calc(100vw - 48px)"
            maxHeight="min(82vh, 860px)"
        >
            <div style={{ padding: '24px' }}>
                {renderContent()}
            </div>
        </FloatingPanelShell>
        </>
    );
}
