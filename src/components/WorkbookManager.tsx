/**
 * WorkbookManager - Gerenciador de Apostila
 * Componente principal para upload, CRUD e promoção de partes
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import * as XLSX from 'xlsx';
import type { WorkbookPart, Publisher, HistoryRecord } from '../types';

import { workbookService, type WorkbookExcelRow } from '../services/workbookService';
import { workbookManagementService } from '../services/workbookManagementService';
import { workbookQueryService } from '../services/workbookQueryService';
import { workbookImportService } from '../services/workbookImportService';
import { generationService } from '../services/generationService';
import { undoService } from '../services/undoService';
import { specialEventQueryService } from '../services/specialEventQueryService';


import { loadCompletedParticipations } from '../services/historyAdapter';
import { localNeedsService } from '../services/localNeedsService';

import { SpecialEventsManager } from './SpecialEventsManager';
import { LocalNeedsQueue } from './LocalNeedsQueue';

import { TIPO_ORDER, HIDDEN_VIEW_TYPES } from '../constants/mappings';
import { Tooltip } from './Tooltip';
import { S140MultiModal } from './S140MultiModal';
import { WorkbookToolbar } from './WorkbookToolbar';
import { publishWeek, unpublishWeek, isWeekPublished } from '../services/weekPublishService';
import { WorkbookTable } from './WorkbookTable';
import { WorkbookImportModal } from './WorkbookImportModal';
import { PartEditModal } from './PartEditModal';
import { BulkResetModal } from './BulkResetModal';
import { GenerationModal, type GenerationConfig, type GenerationResult } from './GenerationModal';
import { ManualReplacementModal, type ManualReplacementConfirmOptions } from './admin/ManualReplacementModal';
import { WeekConflictQueueBanner } from './admin/WeekConflictQueueBanner';
import { CSClearanceModal } from './admin/CSClearanceModal';
import { useAuth } from '../context/AuthContext';
import { usePermissions } from '../hooks/usePermissions';
import { usePublisherProfileNotifications } from '../hooks/usePublisherProfileNotifications';
import { useAvailabilityNotifications } from '../hooks/useAvailabilityNotifications';
import { useConfirmationNotifications } from '../hooks/useConfirmationNotifications';
import { generateS89PngBase64 } from '../services/s89Generator';

import { ParticipationAnalytics } from './ParticipationAnalytics';
import { isOnOrAfterToday } from '../utils/dateUtils';
import { validatePublisherName, type InvalidNameReason } from '../utils/publisherNameValidation';
import type { FsmRoleInversionRequestRecord } from '../core/lifecycle';

interface ImportWarning {
    rawName: string;
    weekId: string;
    seq: number;
    tituloParte: string;
    reason: InvalidNameReason;
}




interface WorkbookPermissionFlags {
    canImport?: boolean;
    canGenerate?: boolean;
    canEditParts?: boolean;
    canClearWeek?: boolean;
    canManageEvents?: boolean;
    canManageLocalNeeds?: boolean;
}

interface Props {
    publishers: Publisher[];
    isActive?: boolean;
    initialPartId?: string;
    focusPartId?: string;
    canSendZap?: boolean;
    permissionsOverride?: WorkbookPermissionFlags;
}

// Colunas esperadas no Excel da apostila (deve corresponder ao extract_detailed_parts.py)
const EXPECTED_COLUMNS = [
    'id', 'weekId', 'weekDisplay', 'date', 'section', 'tipoParte',
    'modalidade', 'tituloParte', 'descricaoParte', 'detalhesParte',
    'seq', 'funcao', 'duracao', 'horaInicio', 'horaFim', 'rawPublisherName', 'status'
];



// ========================================================================
// Funções de Temporalidade - "Semana Atual" = contém a segunda-feira
// ========================================================================



export function WorkbookManager({ publishers, isActive, initialPartId, focusPartId, canSendZap, permissionsOverride }: Props) {
    // ========================================================================
    // Estado
    // ========================================================================

    const [parts, setParts] = useState<WorkbookPart[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);
    // 2026-05-26: Warnings de poluição do parser detectadas na importação
    const [parserWarnings, setParserWarnings] = useState<ImportWarning[]>([]);
    const [historyRecords, setHistoryRecords] = useState<HistoryRecord[]>([]);
    const [eventNotesMap, setEventNotesMap] = useState<Record<string, string>>({});
    const {
        notifications: profileChangeNotifications,
        dismiss: dismissProfileNotification,
    } = usePublisherProfileNotifications();
    const { notifications: availabilityChangeNotifications } = useAvailabilityNotifications();
    const { notifications: confirmationChangeNotifications } = useConfirmationNotifications();
    // Na tabela da Apostila, só mostra o chip "Perfil Alterado" quando a mudança realmente impacta designações
    const impactfulProfileNotifications = useMemo(
        () => profileChangeNotifications.filter(n => (n.affected_part_count || 0) > 0 || n.severity === 'critical'),
        [profileChangeNotifications]
    );

    // Filtros - carregar do localStorage para persistência
    const [filterWeek, setFilterWeek] = useState<string>(() => localStorage.getItem('wm_filterWeek') || '');
    const [filterSection, setFilterSection] = useState<string>(() => localStorage.getItem('wm_filterSection') || '');
    const [filterTipo, setFilterTipo] = useState<string>(() => localStorage.getItem('wm_filterTipo') || '');
    const [filterStatus, setFilterStatus] = useState<string>(() => localStorage.getItem('wm_filterStatus') || '');
    const [filterFuncao, setFilterFuncao] = useState<string>('all');
    const [searchText, setSearchText] = useState<string>('');

    // Estado do Modal de Edição
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [editingPart, setEditingPart] = useState<WorkbookPart | null>(null);

    // Estado do Modal de Fila de Necessidades Locais
    const [isLocalNeedsQueueOpen, setIsLocalNeedsQueueOpen] = useState(false);

    // Estado do Modal de Eventos Especiais
    const [isEventsModalOpen, setIsEventsModalOpen] = useState(false);

    // Estado do Modal de Importação JW.ORG
    const [isImportModalOpen, setIsImportModalOpen] = useState(false);

    // Estado do Modal de S-140 Multi-Semanas
    const [isS140MultiModalOpen, setIsS140MultiModalOpen] = useState(false);

    // Undo State
    const [canUndo, setCanUndo] = useState(false);
    const [undoDescription, setUndoDescription] = useState<string | undefined>(undefined);

    // Estado do Modal de Substituição Manual (Parte 3)
    const [replacementModalData, setReplacementModalData] = useState<{
        partId: string, newId: string, newName: string, oldName: string, part: WorkbookPart
    } | null>(null);

    useEffect(() => {
        // Subscribe to UndoService
        const unsubscribe = undoService.subscribe((hasUndo, desc) => {
            setCanUndo(hasUndo);
            setUndoDescription(desc);
        });
        return unsubscribe;
    }, []);

    // === PUBLICAR / DESPUBLICAR semana em foco (Z-API, lote desacoplado) ===
    const [isPublishing, setIsPublishing] = useState(false);
    const [weekIsPublished, setWeekIsPublished] = useState(false);

    useEffect(() => {
        let cancelled = false;
        if (!filterWeek) { setWeekIsPublished(false); return; }
        void isWeekPublished(filterWeek).then(v => { if (!cancelled) setWeekIsPublished(v); });
        return () => { cancelled = true; };
    }, [filterWeek]);

    const handlePublishFocusWeek = useCallback(async () => {
        if (!filterWeek) return;
        const weekParts = parts.filter(p => p.weekId === filterWeek);
        if (weekParts.length === 0) {
            setError('Nenhuma designação encontrada para esta semana.');
            return;
        }
        const confirmMsg = weekIsPublished
            ? `A semana ${filterWeek} já foi publicada. Republicar reenviará os cartões pendentes. Continuar?`
            : `Publicar a semana ${filterWeek}? Isso enviará automaticamente, via Z-API:\n• Cartão S-89 (imagem + botões interativos) a cada publicador designável\n• S-140 para Ajudante SRVM + SRVM + Grupo`;
        if (!window.confirm(confirmMsg)) return;
        try {
            setIsPublishing(true);
            const result = await publishWeek(filterWeek, weekParts, publishers);
            const s140 = result.s140 ? ` | S-140: ${result.s140.ok}/${result.s140.attempted}` : '';
            const status = result.status ? ` | Status: ${result.status.ok}/${result.status.attempted}` : '';
            let msg = `${result.success ? '✅ Semana publicada' : '⚠️ Publicação com falhas'} — S-89: ${result.s89Sent} enviados, ${result.s89Skipped} já enviados, ${result.s89Failed} falhas${s140}${status}.`;
            if (result.errors.length > 0) msg += '\nDetalhes: ' + result.errors.slice(0, 5).join(' | ');
            setSuccessMessage(msg);
            setWeekIsPublished(true);
        } catch (err) {
            setError('Erro ao publicar a semana: ' + (err instanceof Error ? err.message : String(err)));
        } finally {
            setIsPublishing(false);
        }
    }, [filterWeek, parts, publishers, weekIsPublished]);

    const handleUnpublishFocusWeek = useCallback(async () => {
        if (!filterWeek) return;
        const weekParts = parts.filter(p => p.weekId === filterWeek);
        if (!window.confirm(`Despublicar a semana ${filterWeek}? Isso limpará o marcador de publicação para permitir reenviar os cartões.`)) return;
        const revokeZap = window.confirm(`Deseja também APAGAR PARA TODOS no WhatsApp as mensagens enviadas para a semana ${filterWeek}?\n\n- OK: Apagar mensagens no WhatsApp (dentro da janela de 48h)\n- Cancelar: Apenas despublicar no sistema sem apagar do WhatsApp`);
        try {
            setIsPublishing(true);
            const result = await unpublishWeek(filterWeek, weekParts, publishers, { revokeWhatsAppMessages: revokeZap });
            if (result.success) {
                const zapInfo = result.revokedMessages ? ` e ${result.revokedMessages} mensagem(ns) apagada(s) no Zap` : '';
                setSuccessMessage(`✅ Semana ${filterWeek} despublicada (${result.clearedLogs} registro(s) limpos${zapInfo}).`);
                setWeekIsPublished(false);
            } else {
                setError('Falha ao despublicar: ' + (result.error || 'erro desconhecido'));
            }
        } catch (err) {
            setError('Erro ao despublicar a semana: ' + (err instanceof Error ? err.message : String(err)));
        } finally {
            setIsPublishing(false);
        }
    }, [filterWeek, parts, publishers]);

    // Sub-aba ativa na Apostila (Planejamento ou Análises)
    const [activeTab, setActiveTab] = useState<'planning' | 'analytics'>('planning');

    // Estado do Modal de Reset em Lote
    const [isBulkResetModalOpen, setIsBulkResetModalOpen] = useState(false);

    // Estado do Modal de Geração
    const [isGenerationModalOpen, setIsGenerationModalOpen] = useState(false);

    const [isCSClearanceModalOpen, setIsCSClearanceModalOpen] = useState(false);

    // Auth & Permissões granulares (Onda E3 / P4)
    const { profile, isAdmin } = useAuth();
    const { permissions } = usePermissions(profile);
    const canGenerateRules = isAdmin;
    const canImport = permissionsOverride?.canImport ?? (isAdmin || permissions.canAgentAction('IMPORT_WORKBOOK'));
    const canGenerate = permissionsOverride?.canGenerate ?? (isAdmin || permissions.canAgentAction('GENERATE_WEEK'));
    const canEditParts = permissionsOverride?.canEditParts ?? (isAdmin || permissions.canAgentAction('MANAGE_WORKBOOK_PART') || permissions.canAgentAction('ASSIGN_PART'));
    const canClearWeek = permissionsOverride?.canClearWeek ?? (isAdmin || permissions.canAgentAction('CLEAR_WEEK') || permissions.canAgentAction('CLEAR_RANGE'));
    const canManageEvents = permissionsOverride?.canManageEvents ?? (isAdmin || permissions.canAgentAction('MANAGE_SPECIAL_EVENT'));
    const canManageLocalNeeds = permissionsOverride?.canManageLocalNeeds ?? (isAdmin || permissions.canAgentAction('MANAGE_LOCAL_NEEDS'));
    const effectiveCanSendZap = Boolean(canSendZap || permissions.canSendZap());

    // Inversão Bilateral FSM na UI 1: somente Admin ou SRVM titular podem encaminhar; aceite é exclusivo do parceiro no WhatsApp
    const actorPublisher = useMemo(
        () => (profile?.publisher_id ? publishers.find(p => String(p.id) === String(profile.publisher_id)) : undefined),
        [profile?.publisher_id, publishers]
    );
    const canRequestRoleInversion = useMemo(() => {
        if (isAdmin) return true;
        if (!actorPublisher) return false;
        const roles = new Set<string>(actorPublisher.canonicalProfile?.congregationRoles || []);
        const funcao = String(actorPublisher.funcao || '').toLowerCase();
        return (
            roles.has('rvm_overseer') ||
            (funcao.includes('superintendente da reunião vida e ministério') && !funcao.includes('ajudante'))
        );
    }, [isAdmin, actorPublisher]);

    const [pendingRoleInversions, setPendingRoleInversions] = useState<FsmRoleInversionRequestRecord[]>([]);

    const loadPendingRoleInversions = useCallback(async () => {
        if (!isAdmin && !profile?.publisher_id) return;
        try {
            const { runMidweekListFsmRoleInversions } = await import('../core/actions');
            const res = await runMidweekListFsmRoleInversions(
                { status: 'pending' },
                {
                    isAdmin,
                    actorPublisherId: profile?.publisher_id ?? null,
                    capabilities: new Set(permissions.getCapabilities()),
                },
                { shell: 'classic_rvm' }
            );
            if (res.ok && res.data) {
                setPendingRoleInversions(res.data);
            }
        } catch (err) {
            console.warn('[WorkbookManager] Falha não-bloqueante ao carregar inversões pendentes:', err);
        }
    }, [isAdmin, profile?.publisher_id, permissions]);

    useEffect(() => {
        void loadPendingRoleInversions();
    }, [loadPendingRoleInversions]);

    // Paginação
    const [currentPage, setCurrentPage] = useState<number>(() => {
        return parseInt(localStorage.getItem('wm_currentPage') || '1', 10);
    });

    // Toggle para exibir partes ocultas (Cânticos, Comentários, Oração Inicial, Elogios)
    const [showHiddenParts, setShowHiddenParts] = useState(false);


    // ========================================================================
    // Persistir filtros no localStorage
    // ========================================================================
    useEffect(() => {
        localStorage.setItem('wm_filterWeek', filterWeek);
        localStorage.setItem('wm_filterSection', filterSection);
        localStorage.setItem('wm_filterTipo', filterTipo);
        localStorage.setItem('wm_filterStatus', filterStatus);
        localStorage.setItem('wm_filterFuncao', filterFuncao);
        localStorage.setItem('wm_searchText', searchText);
        localStorage.setItem('wm_currentPage', currentPage.toString());
        setCurrentPage(1); // Resetar página ao filtrar
    }, [filterWeek, filterSection, filterTipo, filterStatus, filterFuncao, searchText]);

    // ========================================================================
    // Carregar dados - COM FILTROS SERVER-SIDE
    // ========================================================================

    // Função para carregar partes com filtros server-side
    const loadPartsWithFilters = async (filters?: {
        weekId?: string;
        section?: string;
        tipoParte?: string;
        status?: string;
        funcao?: string;
    }) => {
        try {
            setLoading(true);
            setError(null);
            const data = await workbookQueryService.getAllParts(filters);
            setParts(data);

            // Buscar eventos para mapear notas de rodapé nas tooltips (não bloqueante: falha transitória
            // em notas de eventos não deve mascarar a apostila já carregada com banner de erro crítico)
            const affectedIds = data.map(p => p.affectedByEventId).filter(Boolean) as string[];
            if (affectedIds.length > 0) {
                try {
                    const events = await specialEventQueryService.getActiveEvents();
                    const map: Record<string, string> = {};
                    events.forEach(e => {
                        if (e.details?.s140Note) {
                            map[e.id] = e.details.s140Note;
                        }
                    });
                    setEventNotesMap(map);
                } catch (evErr) {
                    console.warn('[WorkbookManager] Falha não-bloqueante ao carregar notas de eventos:', evErr);
                }
            } else {
                setEventNotesMap({});
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erro ao carregar partes');
        } finally {
            setLoading(false);
        }
    };


    // ========================================================================
    // Auto-Refresh when Tab becomes Active (Sync with Agent/Other Tabs)
    // ========================================================================
    useEffect(() => {
        if (isActive) {
            loadPartsWithFilters();
        }
    }, [isActive]);

    useEffect(() => {
        // Carregar histórico completo para cooldown (12 meses) — apenas no mount
        loadCompletedParticipations()
            .then(setHistoryRecords)
            .catch(err => {
                console.warn('[WorkbookManager] Falha ao carregar histórico:', err);
                setHistoryRecords([]);
            });
    }, []);

    // NEW: Handle initialPartId from URL action links
    useEffect(() => {
        if (initialPartId && parts.length > 0) {
            const part = parts.find(p => p.id === initialPartId);
            if (part) {
                console.log(`[WorkbookManager] Auto-opening modal for initialPartId: ${initialPartId}`);
                handleEditPart(part);
            }
        }
    }, [initialPartId, parts]);

    // NEW: Modo Foco - Ajusta a semana e desativa filtros
    useEffect(() => {
        if (focusPartId && parts.length > 0) {
            const part = parts.find(p => p.id === focusPartId);
            if (part && part.weekId !== filterWeek) {
                setFilterWeek(part.weekId);
            }
        }
    }, [focusPartId, parts]);

    // Recarregar dados quando filtros server-side mudarem
    // Debounce para evitar muitas requisições
    const [filterTrigger, setFilterTrigger] = useState(0);

    useEffect(() => {
        const timer = setTimeout(() => {
            // Incrementar trigger para forçar reload mesmo quando valores são vazios
            setFilterTrigger(prev => prev + 1);
        }, 300); // 300ms debounce
        return () => clearTimeout(timer);
    }, [filterSection, filterStatus]);

    useEffect(() => {
        if (filterTrigger === 0) return; // Skip initial render

        loadPartsWithFilters({
            section: filterSection || undefined,
            status: filterStatus || undefined,
        });
    }, [filterTrigger]);

    // ========================================================================
    // Upload de Excel
    // ========================================================================
    const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        try {
            setLoading(true);
            setError(null);

            console.log('[WorkbookManager] 📊 Iniciando upload:', file.name);

            const arrayBuffer = await file.arrayBuffer();
            const workbook = XLSX.read(arrayBuffer, { type: 'array' });
            const sheetName = workbook.SheetNames[0];
            const worksheet = workbook.Sheets[sheetName];
            const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet);

            console.log(`[WorkbookManager] 📋 Planilha lida: ${rows.length} linhas`);

            if (rows.length === 0) {
                throw new Error('Planilha vazia');
            }

            // Validar colunas
            const firstRow = rows[0];
            const missingColumns = EXPECTED_COLUMNS.filter(col => !(col in firstRow));
            if (missingColumns.length > 0) {
                console.warn('[WorkbookManager] ⚠️ Colunas ausentes:', missingColumns);
            }

            // Helper para obter valor case-insensitive
            const getValue = (row: any, key: string) => {
                if (row[key] !== undefined) return row[key];
                const foundKey = Object.keys(row).find(k => k.toLowerCase() === key.toLowerCase());
                return foundKey ? row[foundKey] : undefined;
            };

            // Converter para WorkbookExcelRow
            const excelRows: WorkbookExcelRow[] = rows.map(row => {
                const weekId = (getValue(row, 'weekId') as string) || '';
                const year = weekId ? parseInt(weekId.split('-')[0]) : undefined;

                return {
                    id: (getValue(row, 'id') as string) || crypto.randomUUID(),
                    year,
                    weekId,
                    weekDisplay: (getValue(row, 'weekDisplay') as string) || '',
                    date: (() => {
                        const rawDate = getValue(row, 'date') as string | number;
                        if (!rawDate) return '';

                        // Se for número (Excel Serial)
                        if (typeof rawDate === 'number') {
                            const date = new Date((rawDate - 25569) * 86400 * 1000);
                            return date.toISOString().split('T')[0];
                        }

                        const strDate = String(rawDate).trim();
                        // Se for DD/MM/YYYY
                        const dmy = strDate.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
                        if (dmy) {
                            return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
                        }
                        return strDate;
                    })(),
                    section: (getValue(row, 'section') as string) || '',
                    tipoParte: (getValue(row, 'tipoParte') as string) || (getValue(row, 'tipo de parte') as string) || '',
                    modalidade: (getValue(row, 'modalidade') as string) || '',
                    tituloParte: (getValue(row, 'tituloParte') as string) || (getValue(row, 'titulo') as string) || '',
                    descricaoParte: (getValue(row, 'descricaoParte') as string) || (getValue(row, 'descricao') as string) || '',
                    detalhesParte: (getValue(row, 'detalhesParte') as string) || (getValue(row, 'detalhes') as string) || '',
                    seq: (getValue(row, 'seq') as number) || 0,
                    funcao: (getValue(row, 'funcao') as 'Titular' | 'Ajudante') || 'Titular',
                    duracao: (getValue(row, 'duracao') as string) || '',
                    horaInicio: (getValue(row, 'horaInicio') as string) || '',
                    horaFim: (getValue(row, 'horaFim') as string) || '',
                    rawPublisherName: (getValue(row, 'rawPublisherName') as string) || (getValue(row, 'publicador') as string) || '',
                    status: (getValue(row, 'status') as string) || 'PENDENTE',
                };
            });

            // Log de amostra para debug
            console.log('[WorkbookManager] 📝 Exemplo de registro convertido:', {
                weekId: excelRows[0]?.weekId,
                year: excelRows[0]?.year,
                tipoParte: excelRows[0]?.tipoParte,
                modalidade: excelRows[0]?.modalidade,
                tituloParte: excelRows[0]?.tituloParte,
                descricaoParte: excelRows[0]?.descricaoParte?.substring(0, 50),
            });

            // 2026-05-26: Detectar poluição do parser ANTES do upsert.
            // Não bloqueia (manter atomicidade do batch), apenas alerta o usuário
            // para revisar e limpar com a ferramenta admin.
            const warnings: ImportWarning[] = [];
            for (const r of excelRows) {
                const reason = validatePublisherName(r.rawPublisherName);
                if (reason) {
                    warnings.push({
                        rawName: r.rawPublisherName || '',
                        weekId: r.weekId,
                        seq: r.seq ?? -1,
                        tituloParte: r.tituloParte || '',
                        reason,
                    });
                }
            }
            if (warnings.length > 0) {
                console.warn(`[WorkbookManager] ⚠️ ${warnings.length} nomes suspeitos detectados na importação:`, warnings);
            }
            setParserWarnings(warnings);

            // Criar batch (upsert interno atualiza partes existentes)
            console.log('[WorkbookManager] 💾 Enviando para createBatch...');
            const batch = await workbookImportService.importBatch(file.name, excelRows);
            console.log('[WorkbookManager] ✅ Batch criado:', batch.id);

            const suffix = warnings.length > 0 ? ` (⚠️ ${warnings.length} nomes suspeitos — veja aviso abaixo)` : '';
            setSuccessMessage(`✅ Importadas ${excelRows.length} partes de "${file.name}"${suffix}`);

            // Recarregar partes
            console.log('[WorkbookManager] 🔄 Recarregando partes...');
            await loadPartsWithFilters();

            // Especialização do Curador no Lote Recém-Importado (Segundo Plano)
            import('../services/curatorBatchSpecialistAgent').then(({ curatorBatchSpecialistAgent }) => {
                curatorBatchSpecialistAgent.specializeOnBatch(batch.id, file.name, parts)
                    .then(specRes => {
                        if (specRes.success) {
                            console.log('[WorkbookManager] 🧠 Especialista de Lote enriqueceu a Base de Conhecimento:', specRes);
                        }
                    })
                    .catch(e => console.warn('[WorkbookManager] Aviso não-bloqueante na especialização do lote:', e));
            });

            console.log('[WorkbookManager] ✅ Upload completo!');

        } catch (err) {
            console.error('[WorkbookManager] ❌ Erro no upload:', err);
            setError(err instanceof Error ? err.message : 'Erro ao processar arquivo');
        } finally {
            setLoading(false);
            event.target.value = '';
        }
    };



    // ========================================================================
    // Ações
    // ========================================================================



    // ========================================================================
    // Gerar Designações (Motor Completo)
    // ========================================================================
    const handleGenerateDesignations = async (config?: GenerationConfig): Promise<GenerationResult> => {
        try {
            setLoading(true);
            setError(null);

            // =================================================================
            // UNDO: Capture state BEFORE generation
            // =================================================================
            // Filtrar apenas o que potencialmente vai mudar para o snapshot (simplificado: tudo pendente)
            const partsNeedingAssignment = parts.filter(p => !p.resolvedPublisherName || p.status === 'PENDENTE');
            if (partsNeedingAssignment.length > 0) {
                undoService.captureBatch(partsNeedingAssignment, `Geração Automática Clean`);
            }

            // =================================================================
            // DELEGATE TO UNIFIED BRAIN (generationService)
            // =================================================================
            const result = await generationService.generateDesignations(parts, publishers, config);

            // Refresh UI if needed
            if (result.success && !result.dryRun) {
                // Pequeno delay para garantir propagação no Supabase (opcional)
                // await new Promise(r => setTimeout(r, 500)); 
                await loadPartsWithFilters();
            }

            return result;

        } catch (err) {
            console.error('[WorkbookManager] ❌ Erro na geração:', err);
            const msg = err instanceof Error ? err.message : 'Erro ao processar';
            setError(msg);
            return {
                success: false,
                partsGenerated: 0,
                warnings: [],
                errors: [msg],
                dryRun: config?.isDryRun ?? false
            };
        } finally {
            setLoading(false);
        }
    };

    const handleDispatchStatusPdf = async () => {
        if (!window.confirm('Deseja disparar manualmente o Status PDF (Pacote Gerencial)? Isso acionará o bot que verifica alterações nas últimas 24h e enviará o quadro gerencial aos superintendentes.')) return;
        
        try {
            setLoading(true);
            const { runMidweekDispatchStatusPdf } = await import('../core/actions');
            const res = await runMidweekDispatchStatusPdf(
                {},
                {
                    isAdmin,
                    actorPublisherId: profile?.publisher_id ?? null,
                    capabilities: new Set(permissions.getCapabilities()),
                },
                { shell: 'classic_rvm', confirmed: true }
            );
            if (!res.ok) throw new Error(res.error || 'Falha ao disparar Status PDF.');
            setSuccessMessage('Ação disparada via DAV! O robô do Status PDF começará a rodar em alguns instantes no servidor (via GitHub Actions).');
        } catch (err: unknown) {
            setError('Erro ao acionar Status PDF: ' + (err instanceof Error ? err.message : String(err)));
        } finally {
            setLoading(false);
        }
    };

    const handleRequestFsmRoleInversion = async (part: WorkbookPart, partnerName: string) => {
        if (!canRequestRoleInversion) return;
        const titularName = part.resolvedPublisherName || part.rawPublisherName || 'Titular';
        const partLabel = part.tituloParte || part.tipoParte || 'Demonstração';
        const confirmed = window.confirm(
            `Encaminhar pedido de inversão (Titular → Ajudante) em "${partLabel}"?\n\n` +
            `• Novo Titular proposto: ${partnerName}\n` +
            `• Novo Ajudante proposto: ${titularName}\n\n` +
            `⚠️ Importante:\n` +
            `1. ${partnerName} receberá os botões "✅ Aceitar inversão" e "❌ Manter como está" no WhatsApp (com lembrete diário às 08h enquanto pendente).\n` +
            `2. A troca só será efetivada se ${partnerName} confirmar pelo botão no WhatsApp.\n` +
            `3. ${titularName} ficará reservado(a) como Ajudante na próxima 1 demonstração.`
        );
        if (!confirmed) return;

        try {
            setLoading(true);
            const { runMidweekRequestFsmRoleInversion } = await import('../core/actions');
            const res = await runMidweekRequestFsmRoleInversion(
                { partId: part.id },
                {
                    isAdmin,
                    actorPublisherId: profile?.publisher_id ?? null,
                    capabilities: new Set(permissions.getCapabilities()),
                },
                { shell: 'classic_rvm', confirmed: true }
            );
            if (!res.ok || !res.data) {
                throw new Error(res.error || 'Falha ao encaminhar pedido de inversão.');
            }
            setSuccessMessage(res.data.message);
            await loadPendingRoleInversions();
        } catch (err: unknown) {
            setError('Erro ao solicitar inversão: ' + (err instanceof Error ? err.message : String(err)));
        } finally {
            setLoading(false);
        }
    };


    // Semanas únicas com ano e weekId para dropdown
    const uniqueWeeks = useMemo(() => {
        const weeksMap = new Map<string, { weekId: string; weekDisplay: string; year: number }>();
        parts.forEach(p => {
            if (!weeksMap.has(p.weekId)) {
                const fallbackYear = p.date
                    ? new Date(p.date).getFullYear()
                    : (p.weekId ? parseInt(p.weekId.split('-')[0], 10) : 0);
                weeksMap.set(p.weekId, {
                    weekId: p.weekId,
                    weekDisplay: p.weekDisplay,
                    year: p.year || fallbackYear || 0,
                });
            }
        });
        return Array.from(weeksMap.values()).sort((a, b) => a.weekId.localeCompare(b.weekId));
    }, [parts]);
    const uniqueSections = useMemo(() => [...new Set(parts.map(p => p.section))], [parts]);

    // HIDDEN_VIEW_TYPES - partes gerenciadas automaticamente pelo Presidente + tipos genéricos indesejados
    // Importado de @/constants/mappings

    const uniqueTipos = useMemo(() => {
        const tiposSet = [...new Set(parts.map(p => p.tipoParte))].filter(t => !HIDDEN_VIEW_TYPES.includes(t));
        // Ordenar por sequência lógica da reunião
        return tiposSet.sort((a, b) => {
            const indexA = TIPO_ORDER.indexOf(a);
            const indexB = TIPO_ORDER.indexOf(b);
            // Se não encontrado na ordem, vai pro final (alfabético)
            if (indexA === -1 && indexB === -1) return a.localeCompare(b);
            if (indexA === -1) return 1;
            if (indexB === -1) return -1;
            return indexA - indexB;
        });
    }, [parts]);

    // ========================================================================
    // Filtragem Local
    // ========================================================================

    const publishersById = useMemo(() => {
        const map = new Map<string, Publisher>();
        for (const pub of publishers) map.set(String(pub.id), pub);
        return map;
    }, [publishers]);

    const filteredParts = useMemo(() => {
        if (focusPartId) {
            return parts.filter(p => p.id === focusPartId);
        }

        return parts.filter(p => {
            // OCULTAR partes secundárias (a menos que showHiddenParts esteja ativo)
            if (!showHiddenParts && HIDDEN_VIEW_TYPES.includes(p.tipoParte)) {
                return false;
            }

            // Filtro por semana (compara com weekId)
            if (filterWeek && p.weekId !== filterWeek) return false;
            if (filterSection && p.section !== filterSection) return false;
            if (filterTipo && p.tipoParte !== filterTipo) return false;
            if (filterStatus && p.status !== filterStatus) return false;
            if (filterFuncao !== 'all' && p.funcao !== filterFuncao) return false;
            if (searchText) {
                const search = searchText.toLowerCase();
                const livePub = p.resolvedPublisherId ? publishersById.get(String(p.resolvedPublisherId)) : undefined;
                const liveNames = livePub
                    ? `${livePub.name} ${(livePub.aliases || []).join(' ')} ${livePub.canonicalProfile?.preferredName || ''}`
                    : '';
                // Inclui weekId, date e nome vivo/aliases do publicador (ID-first) no texto pesquisável
                const searchable = `${p.weekId} ${p.date} ${p.weekDisplay} ${p.tituloParte} ${p.descricaoParte} ${p.rawPublisherName} ${p.resolvedPublisherName || ''} ${liveNames}`.toLowerCase();
                if (!searchable.includes(search)) return false;
            }
            return true;
        });
    }, [parts, publishersById, filterWeek, filterSection, filterTipo, filterStatus, filterFuncao, searchText, showHiddenParts, focusPartId]);

    // Fila Contextual de Conflitos de Disponibilidade na Semana (Fase 1)
    const weekConflictParts = useMemo(() => {
        if (!filterWeek) {
            return filteredParts.filter(p => p.needsReassignment || (p as any).needs_reassignment);
        }
        return parts.filter(p => (p.weekId === filterWeek || p.date === filterWeek) && (p.needsReassignment || (p as any).needs_reassignment));
    }, [parts, filteredParts, filterWeek]);

    const handleDismissConflict = useCallback((partId: string) => {
        setParts(prev => prev.map(p => {
            if (p.id !== partId) return p;
            return {
                ...p,
                needsReassignment: false,
                needs_reassignment: false,
            };
        }));
    }, []);

    // ========================================================================
    // Estilos inline
    // ========================================================================




    // Helper para atualizar publisher do dropdown
    const handlePublisherSelect = async (partId: string, newId: string, newName: string) => {
        if (!canEditParts) {
            alert('🔒 Seu perfil não possui permissão para alterar designações.');
            return;
        }
        try {
            // Tentar pegar a part atual para checar status
            const part = parts.find(p => p.id === partId);
            if (!part) return;

            // Interceptação Parte 3: Substituição Manual se a semana já foi publicada
            const oldPublisherName = part.resolvedPublisherName || part.rawPublisherName;
            if (oldPublisherName && newName && oldPublisherName !== newName) {
                const isPublished = await isWeekPublished(part.weekId);
                if (isPublished) {
                    // Pausa a execução e abre o modal
                    setReplacementModalData({ partId, newId, newName, oldName: oldPublisherName, part });
                    return;
                }
            }

            // Executar o update diretamente se não foi interceptado
            await executePublisherUpdate(partId, newId, newName, part);
        } catch (e) {
            console.error('Erro ao atualizar publicador:', e);
            const msg = e instanceof Error ? e.message : 'Erro desconhecido';
            setError(msg);
            alert(`Erro ao salvar: ${msg}`);
        }
    };

    const executePublisherUpdate = async (partId: string, newId: string, newName: string, part: WorkbookPart, requirePersistence = false) => {
        try {

            // Determinar novos valores e se precisa mudar status

            // UNDO: Capture state BEFORE update
            undoService.captureSingle(part, `Alteração Manual: ${part.tituloParte}`);

            // Optimistic Update: Atualizar UI imediatamente
            setParts(prev => prev.map(p => {
                if (p.id !== partId) return p;

                const updated = { ...p };
                updated.resolvedPublisherName = newName;

                // Em substituições manuais, o status sempre volta para PROPOSTA (para confirmar) ou PENDENTE (se limpo)
                updated.status = newName ? 'PROPOSTA' : 'PENDENTE';
                updated.needsReassignment = false;
                updated.needs_reassignment = false;
                return updated;
            }));

            // Limpa flag de conflito/reatribuição no Supabase se estava pendente
            if (part.needsReassignment || (part as any).needs_reassignment) {
                try {
                    const { supabase } = await import('../lib/supabase');
                    await supabase.rpc('clear_part_reassignment_flag', { p_part_id: partId });
                } catch (clearErr) {
                    console.warn('[WorkbookManager] Erro ao limpar flag de reatribuição via RPC:', clearErr);
                }
            }

            // =====================================================================
            // PASSO ESPECIAL: Se for Necessidades Locais, desvincular pré-designação anterior
            // Isso permite re-designar manualmente uma NL que foi atribuída pelo motor
            // =====================================================================
            if (part.tipoParte === 'Necessidades Locais') {
                try {
                    await localNeedsService.unassignByPartId(partId);
                } catch (unlinkErr) {
                    console.warn('[WorkbookManager] Erro ao desvincular pré-designação NL:', unlinkErr);
                }
            }

            // Chamada ao Backend via Unified Action Service (The Hand)
            // Import dinâmico para evitar ciclo (embora WorkbookManager seja componente)
            const { unifiedActionService } = await import('../services/unifiedActionService');

            let result;
            if (newName) {
                // Designar
                result = await unifiedActionService.executeDesignation(
                    partId,
                    newName,
                    'MANUAL',
                    'Seleção via Dropdown',
                    newId || undefined
                );
            } else {
                // Reverter/Limpar
                result = await unifiedActionService.revertDesignation(
                    partId,
                    'MANUAL',
                    'Limpeza via Dropdown'
                );
            }

            if (!result.success) {
                throw new Error(result.error);
            }
        } catch (e) {
            console.error('Erro ao atualizar publicador:', e);
            const msg = e instanceof Error ? e.message : 'Erro desconhecido';

            if (requirePersistence) throw e;

            if (msg.includes('Failed to fetch dynamically imported module')) {
                console.warn('[WorkbookManager] Refreshing page to load new app version...');
                window.location.reload();
                return;
            }

            setError(msg);
            alert(`Erro ao salvar: ${msg}`);
        }
    };

    const handleConfirmReplacement = async (options: ManualReplacementConfirmOptions) => {
        if (!replacementModalData) return;
        const { partId, newId, newName, oldName, part } = replacementModalData;
        setReplacementModalData(null); // Fechar modal

        const actorName = profile?.full_name || profile?.email || undefined;

        try {
            // 1. Otimismo na UI
            const { replacementOrchestratorService } = await import('../services/replacementOrchestratorService');
            await replacementOrchestratorService.assertManualReplacementStillEligible(part, newId || undefined);
            await executePublisherUpdate(partId, newId, newName, part, true);

            console.log('[ManualReplacement] Update otimista concluído. Iniciando Orchestrator com opções:', options);

            // Define o provider local que tira a "foto" da S-89 via PDF.js (já importado neste arquivo)
            const s89LocalProvider = async (
                _part: WorkbookPart,
                _pubs: Publisher[],
                isStudent: boolean,
                titularPartForPdf: WorkbookPart,
                assistantNameForPdf?: string
            ) => {
                return generateS89PngBase64(titularPartForPdf, assistantNameForPdf, undefined, isStudent);
            };

            const replacementOutcome = await replacementOrchestratorService.executeManualReplacement(
                partId,
                newId,
                newName,
                oldName,
                part,
                publishers,
                parts,
                { ...options, actorName },
                s89LocalProvider
            );
            if (!replacementOutcome.deliveryComplete || !replacementOutcome.leadershipComplete) {
                setError('Troca registrada, mas há avisos incompletos. Use Recuperar avisos no S-89; não repita a troca.');
            }
            if (replacementOutcome.pauseSaved === false) {
                setError('Troca registrada, mas a pausa nao foi confirmada. Revise o cadastro sem repetir a troca.');
            }

        } catch (e) {
            console.error('Erro ao processar substituição manual:', e);
            setError(e instanceof Error ? e.message : 'Erro desconhecido na substituição');
        }
    };


    // ========================================================================
    // Render
    // ========================================================================

    const handleEditPart = (part: WorkbookPart) => {
        if (!canEditParts) return;
        setEditingPart(part);
        setIsEditModalOpen(true);
    };

    const handleSaveEditPart = async (id: string, updates: Partial<WorkbookPart>, applyToWeek?: boolean) => {
        try {
            // =====================================================================
            // REGRA: Se status voltar para PENDENTE, limpar o publicador
            // Espelha o comportamento do caminho "aplicar à semana" em
            // workbookManagementServiceCore (limpa name, id e rawName) — caso
            // contrário, WorkbookTable continua exibindo o nome via lookup pelo id.
            // =====================================================================
            if (updates.status === 'PENDENTE') {
                updates.resolvedPublisherName = '';
                updates.resolvedPublisherId = undefined;  // null no DB via workbookService ('' viola FK)
                updates.rawPublisherName = '';
            }

            // 1. Atualizar a parte individual pelo boundary de gerenciamento
            const updatedPart = await workbookManagementService.updatePart(id, updates);

            // 2. Se a flag applyToWeek estiver ativa, atualizar toda a semana
            if (applyToWeek && updates.status && updatedPart.weekId) {
                console.log(`[WorkbookManager] 🔄 Aplicando status '${updates.status}' para toda a semana ${updatedPart.weekId}`);

                // Se PENDENTE, também limpar publicador de toda a semana
                const clearPublisher = updates.status === 'PENDENTE';
                await workbookService.updateWeekStatus(updatedPart.weekId, updates.status, clearPublisher);

                // Atualizar estado local para TODAS as partes da semana
                setParts(prev => prev.map(p =>
                    p.weekId === updatedPart.weekId
                        ? {
                            ...p,
                            status: updates.status!,
                            // Limpar publicador se voltou para PENDENTE
                            ...(clearPublisher ? { resolvedPublisherName: '' } : {})
                        }
                        : p
                ));
            } else {
                // Atualização Individual Apenas
                setParts(prev => prev.map(p => p.id === id ? updatedPart : p));
            }

            // 3. Se campos de tempo foram alterados, o backend já recalculou (síncrono).
            //    Recarregar para pegar os novos horaInicio/horaFim de TODAS as partes da semana.
            const timeFields = ['duracao', 'horaInicio', 'seq', 'tituloParte', 'tipoParte'];
            const changedTimeFields = Object.keys(updates).some(k => timeFields.includes(k));

            if (changedTimeFields && updatedPart.weekId) {
                console.log(`[WorkbookManager] ⏱️ Recarregando UI após recálculo de horários...`);
                await loadPartsWithFilters(); // Reload limpo - React way
                console.log(`[WorkbookManager] ✅ UI atualizada com novos horários`);
            }

            // Fechar modal é feito no componente modal ao chamar onSave com sucesso
        } catch (error) {
            console.error('Erro ao salvar parte:', error);
            alert('Erro ao salvar alterações: ' + (error instanceof Error ? error.message : String(error)));
            throw error; // Repassar erro para o modal lidar (loading state)
        }
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontFamily: 'Inter, sans-serif', minWidth: 0 }}>

            {/* Header Tabs */}
            <div style={{ padding: '10px 20px', background: 'white', borderBottom: '1px solid #E5E7EB', display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'space-between', alignItems: 'center', boxShadow: '0 2px 4px rgba(0,0,0,0.05)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' }}>
                    <h2 className="hide-on-mobile-strict" style={{ margin: 0, fontSize: '1.2em', fontWeight: '600', color: '#1F2937' }}>RVM Designações</h2>
                    <div style={{ display: 'flex', gap: '8px' }}>
                        <button onClick={() => setActiveTab('planning')} style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', background: activeTab === 'planning' ? '#E0E7FF' : 'transparent', color: activeTab === 'planning' ? '#4338CA' : '#6B7280', fontWeight: '600', cursor: 'pointer', transition: 'all 0.2s' }}>Planejamento</button>
                        <button onClick={() => setActiveTab('analytics')} style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', background: activeTab === 'analytics' ? '#E0E7FF' : 'transparent', color: activeTab === 'analytics' ? '#4338CA' : '#6B7280', fontWeight: '600', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span>📈</span> Análises
                        </button>
                    </div>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {activeTab === 'planning' && (
                        <>
                            {/* Administração funcional da área-alvo (Designações): permanece na Apostila (decisão 2026-12-11) */}
                            {isAdmin && (
                                <button onClick={handleDispatchStatusPdf} style={{ padding: '8px 16px', background: '#DC2626', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }} title="Disparo manual e totalmente desacoplado do robô de Status PDF (Gerencial)">
                                    🚀 Disparo Status PDF
                                </button>
                            )}
                            {isAdmin && (
                                <button onClick={() => setIsCSClearanceModalOpen(true)} style={{ padding: '8px 16px', background: '#0EA5E9', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    ✅ Solicitar Liberação CS
                                </button>
                            )}
                        </>
                    )}
                </div>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', position: 'relative', minWidth: 0 }}>
                {activeTab === 'analytics' ? (
                    <ParticipationAnalytics />
                ) : (
                    <div style={{ padding: '0 16px 8px', maxWidth: '1600px', width: '100%', margin: '0 auto', minHeight: '100%' }}>

                        {/* Mensagens */}
                        {error && (
                            <div style={{ padding: '12px', background: '#FEE2E2', color: '#B91C1C', borderRadius: '8px', marginBottom: '16px' }}>
                                ❌ {error}
                                <button onClick={() => setError(null)} style={{ float: 'right', border: 'none', background: 'none', cursor: 'pointer' }}>✕</button>
                            </div>
                        )}
                        {successMessage && (
                            <div style={{ padding: '12px', background: '#D1FAE5', color: '#047857', borderRadius: '8px', marginBottom: '16px' }}>
                                {successMessage}
                                <button onClick={() => setSuccessMessage(null)} style={{ float: 'right', border: 'none', background: 'none', cursor: 'pointer' }}>✕</button>
                            </div>
                        )}
                        {parserWarnings.length > 0 && (
                            <div style={{ padding: '12px', background: '#FFFBEB', border: '1px solid #FCD34D', color: '#92400E', borderRadius: '8px', marginBottom: '16px' }}>
                                <div style={{ fontWeight: 700, marginBottom: '6px', display: 'flex', justifyContent: 'space-between' }}>
                                    <span>⚠️ Poluição do parser detectada — {parserWarnings.length} nome(s) suspeito(s)</span>
                                    <button onClick={() => setParserWarnings([])} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#92400E' }}>✕</button>
                                </div>
                                <div style={{ fontSize: '12px', marginBottom: '8px' }}>
                                    Os campos abaixo provavelmente NÃO são nomes de publicadores reais (título de parte, range de horário, etc.).
                                    A importação foi concluída, mas estas designações ficarão órfãs até serem corrigidas.
                                    Use <strong>Admin → Auditoria de órfãs</strong> para limpar em lote.
                                </div>
                                <div style={{ maxHeight: '200px', overflowY: 'auto', fontSize: '11px', background: '#FFF', borderRadius: '4px', padding: '6px' }}>
                                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                        <thead>
                                            <tr style={{ textAlign: 'left', borderBottom: '1px solid #FCD34D' }}>
                                                <th style={{ padding: '4px' }}>Semana</th>
                                                <th style={{ padding: '4px' }}>Seq</th>
                                                <th style={{ padding: '4px' }}>Parte</th>
                                                <th style={{ padding: '4px' }}>Valor capturado</th>
                                                <th style={{ padding: '4px' }}>Motivo</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {parserWarnings.slice(0, 50).map((w, i) => (
                                                <tr key={i} style={{ borderBottom: '1px solid #FEF3C7' }}>
                                                    <td style={{ padding: '4px' }}>{w.weekId}</td>
                                                    <td style={{ padding: '4px' }}>{w.seq}</td>
                                                    <td style={{ padding: '4px' }}>{w.tituloParte}</td>
                                                    <td style={{ padding: '4px', color: '#B91C1C' }}><code>{w.rawName}</code></td>
                                                    <td style={{ padding: '4px' }}>{w.reason.description}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                    {parserWarnings.length > 50 && (
                                        <div style={{ padding: '6px', fontStyle: 'italic' }}>… e mais {parserWarnings.length - 50} entradas.</div>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Header Unificado: Ações e Filtros */}
                        {canSendZap && filterWeek && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 0', flexWrap: 'wrap' }}>
                                <button
                                    onClick={() => void handlePublishFocusWeek()}
                                    disabled={isPublishing}
                                    title="Envia em lote, via Z-API, o S-89 (com link de confirmação) a cada designado + o S-140 ao Grupo. Não altera o status das partes."
                                    style={{
                                        background: '#128C7E', color: '#fff', border: 'none', borderRadius: '6px',
                                        padding: '8px 14px', fontWeight: 600, cursor: isPublishing ? 'wait' : 'pointer',
                                        opacity: isPublishing ? 0.7 : 1
                                    }}
                                >
                                    {isPublishing ? 'Publicando…' : `📤 Publicar ${filterWeek}${weekIsPublished ? ' (republicar)' : ''}`}
                                </button>
                                {weekIsPublished && (
                                    <button
                                        onClick={() => void handleUnpublishFocusWeek()}
                                        disabled={isPublishing}
                                        title="Limpa o marcador de publicação para permitir reenviar. Não recolhe mensagens já enviadas."
                                        style={{
                                            background: 'transparent', color: '#128C7E', border: '1px solid #128C7E',
                                            borderRadius: '6px', padding: '8px 14px', fontWeight: 600,
                                            cursor: isPublishing ? 'wait' : 'pointer'
                                        }}
                                    >
                                        Despublicar
                                    </button>
                                )}
                                {weekIsPublished && (
                                    <span style={{ fontSize: '12px', color: '#128C7E', fontWeight: 600 }}>✓ Publicada</span>
                                )}
                            </div>
                        )}
                        
                        {focusPartId ? (
                            <div style={{ 
                                padding: '12px 24px', 
                                background: '#FEF3C7', 
                                color: '#92400E', 
                                border: '1px solid #FCD34D',
                                borderRadius: '8px',
                                marginBottom: '16px',
                                fontWeight: 600,
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px'
                            }}>
                                ⚠️ Modo Foco: Visualizando apenas a parte recusada. (As ferramentas de filtro da semana estão ocultas).
                            </div>
                        ) : (
                            <WorkbookToolbar
                                loading={loading}
                                canUndo={canUndo}
                                undoDescription={undoDescription}
                                showHiddenParts={showHiddenParts}
                                searchText={searchText}
                                filterWeek={filterWeek}
                                filterSection={filterSection}
                                filterFuncao={filterFuncao}
                                filterTipo={filterTipo}
                                filterStatus={filterStatus}
                                filteredParts={filteredParts}
                                parts={parts}
                                publishers={publishers}
                                currentPage={currentPage}
                                uniqueWeeks={uniqueWeeks}
                                uniqueSections={uniqueSections}
                                uniqueTipos={uniqueTipos}
                                onSearchTextChange={setSearchText}
                                onFilterWeekChange={setFilterWeek}
                                onFilterSectionChange={setFilterSection}
                                onFilterFuncaoChange={setFilterFuncao}
                                onFilterTipoChange={setFilterTipo}
                                onFilterStatusChange={setFilterStatus}
                                onShowHiddenPartsChange={setShowHiddenParts}
                                onCurrentPageChange={setCurrentPage}
                                onFileUpload={handleFileUpload}
                                onOpenImportModal={() => setIsImportModalOpen(true)}
                                onRefresh={() => loadPartsWithFilters()}
                                onOpenGeneration={() => setIsGenerationModalOpen(true)}
                                onOpenLocalNeeds={() => setIsLocalNeedsQueueOpen(true)}
                                onOpenEvents={() => setIsEventsModalOpen(true)}
                                onOpenBulkReset={() => setIsBulkResetModalOpen(true)}
                                onOpenS140Multi={() => setIsS140MultiModalOpen(true)}
                                setLoading={setLoading}
                                setSuccessMessage={setSuccessMessage}
                                canImport={canImport}
                                canGenerate={canGenerate}
                                canEditParts={canEditParts}
                                canClearWeek={canClearWeek}
                                canManageEvents={canManageEvents}
                                canManageLocalNeeds={canManageLocalNeeds}
                                canSendZap={effectiveCanSendZap}
                            />
                        )}

                        {/* Fila Contextual de Revisão / Reatribuição na Semana */}
                        <WeekConflictQueueBanner
                            weekId={filterWeek}
                            conflictParts={weekConflictParts}
                            publishers={publishers}
                            allParts={parts}
                            profileChangeNotifications={profileChangeNotifications}
                            availabilityChangeNotifications={availabilityChangeNotifications}
                            confirmationChangeNotifications={confirmationChangeNotifications}
                            onPartsRefresh={() => loadPartsWithFilters()}
                            onDismissConflict={handleDismissConflict}
                        />

                        {/* Tabela */}
                        <WorkbookTable
                            filteredParts={filteredParts}
                            publishers={publishers}
                            historyRecords={historyRecords}
                            currentPage={currentPage}
                            onPublisherSelect={handlePublisherSelect}
                            onEditPart={handleEditPart}
                            eventNotesMap={eventNotesMap}
                            canGenerateRules={canGenerateRules}
                            canEditParts={canEditParts}
                            profileChangeNotifications={impactfulProfileNotifications}
                            availabilityChangeNotifications={availabilityChangeNotifications}
                            confirmationChangeNotifications={confirmationChangeNotifications}
                            onDismissProfileNotification={dismissProfileNotification}
                            pendingRoleInversions={pendingRoleInversions}
                            canRequestRoleInversion={canRequestRoleInversion}
                            onRequestRoleInversion={handleRequestFsmRoleInversion}
                        />

                        {/* Modal de Substituição Manual */}
                        {replacementModalData && (
                            <ManualReplacementModal
                                isOpen={!!replacementModalData}
                                part={replacementModalData.part}
                                oldPublisherName={replacementModalData.oldName}
                                newPublisherName={replacementModalData.newName}
                                actorName={profile?.full_name || profile?.email || undefined}
                                onConfirm={handleConfirmReplacement}
                                onCancel={() => setReplacementModalData(null)}
                            />
                        )}

                        <PartEditModal
                            isOpen={isEditModalOpen}
                            part={editingPart}
                            onClose={() => setIsEditModalOpen(false)}
                            onSave={handleSaveEditPart}
                            onNavigate={(direction) => {
                                if (!editingPart) return;
                                const currentIndex = filteredParts.findIndex(p => p.id === editingPart.id);
                                if (currentIndex === -1) return;

                                const newIndex = direction === 'prev' ? currentIndex - 1 : currentIndex + 1;
                                if (newIndex >= 0 && newIndex < filteredParts.length) {
                                    setEditingPart(filteredParts[newIndex]);
                                }
                            }}
                            currentIndex={editingPart ? filteredParts.findIndex(p => p.id === editingPart.id) + 1 : 0}
                            totalCount={filteredParts.length}
                        />

                        <BulkResetModal
                            isOpen={isBulkResetModalOpen}
                            onClose={() => setIsBulkResetModalOpen(false)}
                            parts={parts}
                            onSuccess={() => {
                                // Recarregar partes após reset
                                loadPartsWithFilters();
                            }}
                        />
                        {filteredParts.length === 0 && (
                            <div style={{ textAlign: 'center', padding: '40px', color: '#6B7280' }}>
                                Nenhuma parte encontrada. {parts.length > 0 ? 'Ajuste os filtros.' : 'Faça upload de um arquivo.'}
                            </div>
                        )}
                    </div> // Fecha o container flex-column do modo planning
                )
                } {/* Fecha o condicional do activeTab */}

                {/*Rodapé de contagem (comum ou específico?) - Deixar no planning*/}
                {
                    activeTab === 'planning' && (
                        <div style={{ padding: '10px 20px', borderTop: '1px solid #eee', background: '#fff' }}>
                            <div style={{ marginTop: '0', color: '#6B7280', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                Mostrando {filteredParts.length} de {parts.length} partes
                                <Tooltip content="Partes como Cânticos, Comentários Iniciais/Finais, Oração Inicial e Elogios são ocultadas por serem gerenciadas automaticamente.">
                                    <span
                                        style={{
                                            cursor: 'help',
                                            background: 'rgba(107, 114, 128, 0.2)',
                                            borderRadius: '50%',
                                            width: '18px',
                                            height: '18px',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            fontSize: '12px'
                                        }}
                                    >
                                        ?
                                    </span>
                                </Tooltip>
                            </div>
                            {/* Modal de Fila de Necessidades Locais */}
                            {isLocalNeedsQueueOpen && (
                                <div style={{
                                    position: 'fixed',
                                    top: 0,
                                    left: 0,
                                    right: 0,
                                    bottom: 0,
                                    background: 'rgba(0,0,0,0.5)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    zIndex: 9000
                                }}>
                                    <LocalNeedsQueue
                                        publishers={publishers.map(p => ({ id: p.id, name: p.name, condition: p.condition }))}
                                        availableWeeks={
                                            // Semanas futuras únicas ordenadas
                                            [...new Set(parts
                                                .filter(p => {
                                                    return isOnOrAfterToday(p.date);
                                                })
                                                .map(p => p.weekId)
                                            )]
                                                .sort()
                                                .map(weekId => {
                                                    const part = parts.find(p => p.weekId === weekId);
                                                    const year = part ? new Date(part.date).getFullYear() : '';
                                                    return {
                                                        weekId,
                                                        display: part?.weekDisplay ? `${part.weekDisplay} ${year}` : weekId
                                                    };
                                                })
                                        }
                                        onClose={() => setIsLocalNeedsQueueOpen(false)}
                                        onManualAssignment={async (assignment: any) => {
                                            try {
                                                setLoading(true);
                                                // 1. Encontrar a parte de NL da semana alvo
                                                const targetPart = parts.find(p => p.weekId === assignment.targetWeek && p.tipoParte === 'Necessidades Locais');

                                                if (!targetPart) {
                                                    alert('Parte de Necessidades Locais não encontrada nesta semana!');
                                                    return;
                                                }

                                                if (targetPart.status === 'CANCELADA') {
                                                    alert('A parte de Necessidades Locais desta semana está cancelada (Evento Especial). A pré-designação ficará na fila.');
                                                    return;
                                                }

                                                // 2. Marcar pré-designação como atribuída
                                                await localNeedsService.assignToPart(assignment.id, targetPart.id);

                                                // 3. Atualizar a parte imediatamente
                                                const newTitle = `Necessidades Locais: ${assignment.theme}`;
                                                await workbookManagementService.updatePart(targetPart.id, {
                                                    tituloParte: newTitle,
                                                    resolvedPublisherName: assignment.assigneeName,
                                                    status: 'PROPOSTA'
                                                });

                                                // 4. Atualizar UI
                                                setParts(prev => prev.map(p => {
                                                    if (p.id === targetPart.id) {
                                                        return {
                                                            ...p,
                                                            tituloParte: newTitle,
                                                            resolvedPublisherName: assignment.assigneeName,
                                                            status: 'PROPOSTA'
                                                        };
                                                    }
                                                    return p;
                                                }));

                                                setSuccessMessage(`✅ Atribuído com sucesso: ${newTitle}`);
                                                setIsLocalNeedsQueueOpen(false); // Fechar modal após sucesso

                                            } catch (err) {
                                                alert('Erro ao atribuir: ' + (err instanceof Error ? err.message : 'Erro desconhecido'));
                                            } finally {
                                                setLoading(false);
                                            }
                                        }}
                                    />
                                </div>
                            )}
                            {/* Modal de Eventos Especiais */}
                            {isEventsModalOpen && (
                                <div style={{
                                    position: 'fixed',
                                    top: 0,
                                    left: 0,
                                    right: 0,
                                    bottom: 0,
                                    background: 'rgba(0,0,0,0.5)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    zIndex: 9000
                                }}>
                                    <SpecialEventsManager
                                        availableWeeks={
                                            [...new Set(parts.map(p => p.weekId))]
                                                .sort()
                                                .map(weekId => {
                                                    const part = parts.find(p => p.weekId === weekId);
                                                    const year = part ? new Date(part.date).getFullYear() : '';
                                                    return {
                                                        weekId,
                                                        display: part?.weekDisplay ? `${part.weekDisplay} ${year}` : weekId
                                                    };
                                                })
                                        }
                                        workbookParts={parts}
                                        publishers={publishers}
                                        onClose={() => setIsEventsModalOpen(false)}
                                        onEventApplied={() => loadPartsWithFilters()}
                                    />
                                </div>
                            )}
                            {/* Modal de S-140 Multi-Semanas */}
                            <S140MultiModal
                                isOpen={isS140MultiModalOpen}
                                parts={parts}
                                publishers={publishers}
                                onClose={() => setIsS140MultiModalOpen(false)}
                            />
                        </div>
                    )}
            </div>

            {isCSClearanceModalOpen && (
                <CSClearanceModal 
                    onClose={() => setIsCSClearanceModalOpen(false)} 
                    publishers={publishers}
                    currentWeek={filterWeek}
                    weekParts={parts.filter(p => p.weekId === filterWeek || p.date === filterWeek)}
                />
            )}

            {/* Modal de Geração Inteligente */}
            <GenerationModal
                isOpen={isGenerationModalOpen}
                onClose={() => setIsGenerationModalOpen(false)}
                onGenerate={handleGenerateDesignations}
                parts={parts}
                publishers={publishers}
                onNavigateToPart={(partId) => {
                    // Encontrar a parte e navegar para sua semana
                    const targetPart = parts.find(p => p.id === partId);
                    if (targetPart) {
                        // 1. Navegar para a aba Apostila (planning)
                        setActiveTab('planning');

                        // 2. Limpar filtros e definir filtro de semana
                        setFilterSection('');
                        setFilterFuncao('');
                        setFilterTipo('');
                        setFilterStatus('');
                        setFilterWeek(targetPart.weekId);

                        // 3. Destacar a parte visualmente (usar setTimeout para esperar renderização)
                        setTimeout(() => {
                            const row = document.querySelector(`tr[data-part-id="${partId}"]`);
                            if (row) {
                                row.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                (row as HTMLElement).style.animation = 'highlight-flash 2s ease-out';
                            }
                        }, 300);

                        console.log(`[GenerationModal] Navegando para parte: ${targetPart.tituloParte} (${targetPart.weekDisplay})`);
                    }
                }}
            />

            {/* Modal de Importação JW.ORG */}
            {isImportModalOpen && (
                <div style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    backgroundColor: 'rgba(0, 0, 0, 0.5)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    zIndex: 9999,
                    padding: '20px'
                }}>
                    <div style={{
                        backgroundColor: 'white',
                        borderRadius: '12px',
                        width: '100%',
                        maxWidth: '900px',
                        maxHeight: '90vh',
                        display: 'flex',
                        flexDirection: 'column',
                        boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
                        overflow: 'hidden'
                    }}>
                        <div style={{
                            padding: '16px 20px',
                            borderBottom: '1px solid #E5E7EB',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            backgroundColor: '#F9FAFB'
                        }}>
                            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 600, color: '#111827' }}>
                                📥 Importar Apostila do JW.ORG
                            </h3>
                            <button
                                type="button"
                                onClick={() => setIsImportModalOpen(false)}
                                style={{
                                    border: 'none',
                                    background: 'transparent',
                                    fontSize: '20px',
                                    cursor: 'pointer',
                                    color: '#6B7280',
                                    padding: '4px'
                                }}
                                title="Fechar"
                            >
                                ✕
                            </button>
                        </div>
                        <div style={{ padding: '20px', overflowY: 'auto' }}>
                            <WorkbookImportModal
                                onClose={() => setIsImportModalOpen(false)}
                                onDataChange={() => {
                                    loadPartsWithFilters();
                                    setIsImportModalOpen(false);
                                }}
                            />
                        </div>
                    </div>
                </div>
            )}

            {loading && (
                <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}>
                    <div style={{ background: 'white', padding: '24px', borderRadius: '12px' }}>
                        ⏳ Carregando...
                    </div>
                </div>
            )}
        </div>
    );
}

export default WorkbookManager;
