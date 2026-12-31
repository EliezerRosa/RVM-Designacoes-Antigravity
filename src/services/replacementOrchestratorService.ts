import type { WorkbookPart, Publisher } from '../types';
import { reassignParts, consultReassignmentSuggestion, type HighVisibilityRelaxationAlert, type SamePartProximityAlert } from './reassignmentService';
import { zapiOrchestrator } from './zapiOrchestrator';
import { zapiSimplifiedDispatchService } from './zapiSimplifiedDispatchService';
import { communicationService } from './communicationService';
import { supabase } from '../lib/supabase';
import { replacementNoticeContent, recordKnownUnsentReplacement, verifyRecoverySelection, normalizeRecoveryPhone, claimReplacementNotice, finishReplacementNotice, type ReplacementNoticeRecovery } from './replacementRecoveryService';
import { workbookQueryService } from './workbookQueryService';
import { findCanonicalS89Partner } from './s89NoticeProtocol';
import {
    loadLastRefusedNameForPart,
    loadLastRefusalEntryForPart,
    formatRefusal5W,
    recordManualSwapWeekBlock,
    formatRefusalTimestampPtBr,
    humanizeRefusalChannel,
} from './refusalMemoryService';
import { loadMeetingScheduleBundle, resolveMidweekMeetingInfo } from './meetingScheduleService';
import { formatAuditTimestampPtBr } from '../utils/reassignmentReasonMeta';
import {
    DEFAULT_INTERNAL_APP_ORIGIN_LABEL,
    appendNotificationOrigin,
} from '../utils/notificationOrigin';

async function resolveInternalOriginAppName(): Promise<string> {
    try {
        const labels = await zapiOrchestrator.getNotificationOriginLabels();
        return labels?.internal || DEFAULT_INTERNAL_APP_ORIGIN_LABEL;
    } catch {
        return DEFAULT_INTERNAL_APP_ORIGIN_LABEL;
    }
}

/**
 * Converte motivos internos/legados em texto humano limpo (zero jargão de código/técnico no WhatsApp).
 */
export function sanitizeHumanReason(reason?: string | null): string {
    const raw = String(reason || '').trim();
    if (!raw) return '';
    const lower = raw.toLowerCase();
    if (lower.includes('soft-delete') || lower.includes('removido do') || lower.includes('excluído do cadastro') || lower.includes('excluido do cadastro')) {
        return 'Publicador excluído ou inativado no cadastro';
    }
    if (lower === 'refused_via_portal') return 'Impossibilidade informada pelo link de confirmação';
    if (lower === 'refused_via_external' || lower.startsWith('refused_via_')) return 'Impossibilidade informada pelo aplicativo externo';
    return raw
        .replace(/\(soft-delete[^)]*\)/gi, '')
        .replace(/\b([a-z0-9-]+-sync|Auto-Healing|fallback|webhook)\b/gi, '')
        .replace(/\bPROPOSTA\b/g, 'aguardando confirmação')
        .replace(/\bDESIGNADA\b/g, 'confirmada')
        .replace(/\bREJEITADA\b/g, 'recusada')
        .replace(/\s{2,}/g, ' ')
        .trim();
}

export function isLeadershipAuthorizedReassignment(
    reason?: string | null,
    resolution?: string | null
): boolean {
    const res = resolution ? String(resolution).trim() : null;
    if (res) {
        return res === 'auto_swap_approved';
    }
    const raw = String(reason || '').toLowerCase();
    return (
        raw.includes('substituição autorizada por') ||
        raw.includes('substituicao autorizada por')
    );
}

/**
 * Identifica se a marcação de substituição decorreu de exclusão/remoção do publicador no cadastro
 * (regra pastoral: nunca trocar automaticamente sem decisão manual assistida de CS + SRVM + Admin).
 */
export function isExcludedPublisherReassignment(
    reason?: string | null,
    oldPub?: Pick<Publisher, 'isServing'> | null,
    hadRefusal?: boolean | null,
    kind?: string | null,
    resolution?: string | null
): boolean {
    // Se um líder já clicou "Sim, trocar agora", libera a substituição
    if (isLeadershipAuthorizedReassignment(reason, resolution)) {
        return false;
    }
    const k = kind ? String(kind).trim() : null;
    if (k) {
        return k === 'removed';
    }
    const raw = String(reason || '').toLowerCase();
    if (
        raw.includes('excluído do cadastro') ||
        raw.includes('excluido do cadastro') ||
        raw.includes('removido do') ||
        raw.includes('soft-delete')
    ) {
        return true;
    }
    if (!hadRefusal && oldPub && oldPub.isServing === false && !raw.includes('ausência') && !raw.includes('ausencia')) {
        return true;
    }
    return false;
}

/**
 * Identifica se a parte está explicitamente aguardando decisão manual da liderança
 * (ex.: recusa registrada por terceiro no aplicativo externo ou líder clicou "Não").
 */
export function shouldNotifyOldPublisherOnAutoReassign(
    hadRefusal: boolean | null | undefined,
    oldPublisher?: Pick<Publisher, 'isServing'> | null
): boolean {
    if (hadRefusal) return false;
    if (oldPublisher && oldPublisher.isServing === false) return false;
    return true;
}

export function isHeldForManualLeadershipDecision(
    reason?: string | null,
    resolution?: string | null
): boolean {
    const res = resolution ? String(resolution).trim() : null;
    if (res) {
        return res === 'manual_decision' || res === 'kept_this_time';
    }
    const raw = String(reason || '').toLowerCase();
    return (
        raw.includes('aguardando confirmação da liderança') ||
        raw.includes('aguardando confirmacao da lideranca') ||
        raw.includes('decisão manual escolhida') ||
        raw.includes('decisao manual escolhida') ||
        raw.includes('mantido esta vez')
    );
}

/**
 * Decisores com botões interativos no WhatsApp: SOMENTE SEC (Secretário) e SRVM (Titular).
 * (Admin sempre recebe tudo com botões via `zapi_admin_phones`.)
 */
function isDecisionButtonLeader(pub: Publisher): boolean {
    const funcao = pub.funcao || '';
    const funcaoLower = funcao.toLowerCase();
    const roles = new Set<string>(pub.canonicalProfile?.congregationRoles || []);
    const isSec =
        roles.has('secretary') ||
        funcaoLower.includes('secretário') ||
        funcaoLower.includes('secretario');
    const isSrvmTitular =
        roles.has('rvm_overseer') ||
        (funcao.includes('Superintendente da Reunião Vida e Ministério') && !funcaoLower.includes('ajudante'));
    return isSec || isSrvmTitular;
}

/**
 * Demais membros da liderança que recebem apenas ciência informativa (SEM botões):
 * CCA, Superintendente de Serviço (SS) e Ajudante do SRVM.
 */
function isAwarenessOnlyLeader(pub: Publisher): boolean {
    const funcaoLower = (pub.funcao || '').toLowerCase();
    const roles = new Set<string>(pub.canonicalProfile?.congregationRoles || []);
    const isCca = roles.has('cca') || funcaoLower.includes('coordenador do corpo');
    const isSs =
        roles.has('service_overseer') ||
        funcaoLower.includes('superintendente de serviço') ||
        funcaoLower.includes('superintendente de servico');
    const isRvmAssistant =
        roles.has('rvm_assistant') ||
        (funcaoLower.includes('ajudante') && funcaoLower.includes('vida e minist'));
    return isCca || isSs || isRvmAssistant;
}

function normalizePhoneTail(raw?: string | null): string {
    const digits = String(raw || '').replace(/\D/g, '');
    return digits.length >= 10 ? digits.slice(-10) : digits;
}

async function resolveHumanMeetingDateLabel(weekId?: string, fallbackDate?: string): Promise<string> {
    const targetWeek = weekId || fallbackDate || '';
    if (!targetWeek) return '';
    try {
        const { overrides, schedule } = await loadMeetingScheduleBundle();
        const info = resolveMidweekMeetingInfo(targetWeek, overrides, schedule);
        if (info) return info.fullLabel;
    } catch {
        // fallback abaixo
    }
    return fallbackDate || weekId || '';
}

const normalizePublisherName = (name?: string | null): string =>
    (name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Localiza o publicador pelo nome gravado na parte e, se o nome não casar, pelo id.
 * O cadastro pode ser renomeado depois da designação: a parte guarda o nome antigo e só o id identifica a pessoa.
 * O nome vem antes porque o estado otimista da tela pode trazer nome novo com id ainda defasado.
 */
function findPublisherByNameOrId(
    publishers: Publisher[],
    names: Array<string | null | undefined>,
    id?: string | null
): Publisher | undefined {
    const wanted = names.filter((n): n is string => Boolean(n && n.trim()));
    for (const name of wanted) {
        const exact = publishers.find(p => p.name === name);
        if (exact) return exact;
    }
    if (id) {
        const byId = publishers.find(p => String(p.id) === String(id));
        if (byId) return byId;
    }
    for (const name of wanted) {
        const target = normalizePublisherName(name);
        const loose = publishers.find(p => normalizePublisherName(p.name) === target);
        if (loose) return loose;
    }
    return undefined;
}

export interface ReplacementOptions {
    notifyOld: boolean;
    notifyNew: boolean;
    notifyPartner: boolean;
    pauseOldPublisher?: boolean;
    pauseReason?: string;
    /** Regra M-12: se true, registra bloqueio explícito na semana em refusal_logs. */
    blockOldPublisherInWeek?: boolean;
    /** Motivo informado na troca (alimenta os 5 W's no histórico e notificações). */
    replacementReason?: string;
    /** Nome/e-mail do operador que realizou a troca manual. */
    actorName?: string;
}

export type S89Provider = (
    part: WorkbookPart,
    publishers: Publisher[],
    isStudent: boolean,
    titularPartForPdf: WorkbookPart,
    assistantNameForPdf?: string
) => Promise<string | null>;

export interface NotificationDeliveryReport {
    oldAttempted: boolean;
    oldNotified: boolean;
    newAttempted: boolean;
    newNotified: boolean;
    partnerAttempted: boolean;
    partnerNotified: boolean;
    errors: string[];
    summaryFailed?: boolean;
    newDefinitelyNotSent?: boolean;
    partnerDefinitelyNotSent?: boolean;
}

export function replacementDeliveryComplete(report: NotificationDeliveryReport): boolean {
    return !report.errors.length && (!report.oldAttempted || report.oldNotified)
        && (!report.newAttempted || report.newNotified) && (!report.partnerAttempted || report.partnerNotified);
}

async function logReplacementCard(part: WorkbookPart, publisher: Publisher, content: string, stage: 'new'|'partner', messageId: string, isStudent: boolean): Promise<void> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(part.id)) return;
    try {
        await communicationService.logNotification({
            type: 'S89', recipient_name: publisher.name, recipient_phone: publisher.phone, title: 'S-89: ' + part.tipoParte,
            content, status: 'SENT', metadata: { weekId: part.weekId, partId: part.id, publisherId: publisher.id, isStudent, channel: 'z-api', isSubstitution: stage==='new', replacementStage: stage, messageId }
        });
    } catch { console.warn('[ReplacementOrchestrator] Entrega concluída; histórico visual não confirmado.'); }
}

async function readReplacementSnapshot(part: WorkbookPart): Promise<WorkbookPart | undefined> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(part.id)) return;
    try {
        const fresh = await workbookQueryService.getPart(part.id);
        if (!fresh || String(fresh.resolvedPublisherId) !== String(part.resolvedPublisherId) || !fresh.updatedAt) return;
        return fresh;
    } catch { return undefined; }
}

export const replacementOrchestratorService = {
    async executeAutoReassignment(
        partId: string,
        publishers: Publisher[],
        parts: WorkbookPart[],
        s89Provider: S89Provider,
        s140Provider?: (weekId: string) => Promise<string | null>
    ) {
        console.log(`[ReplacementOrchestrator] Iniciando troca automática para partId: ${partId}`);

        // DB Fetch para evitar Race Conditions (ex.: confirmação chegou antes do bot iniciar)
        const { data: freshPart } = await supabase
            .from('workbook_parts')
            .select('needs_reassignment, status, status_changed_at, reassignment_marked_at, reassignment_reason, reassignment_incident_id, reassignment_kind, reassignment_resolution, is_chairman_derived, had_refusal')
            .eq('id', partId)
            .single();

        if (!freshPart || !freshPart.needs_reassignment) {
            console.log(`[ReplacementOrchestrator] Abortando: A parte ${partId} não precisa mais de reatribuição (possível ajuste manual ou confirmação realizada).`);
            return { success: false, reason: 'A parte não precisa mais de reatribuição.' };
        }

        if (freshPart.is_chairman_derived) {
            console.log(`[ReplacementOrchestrator] Abortando: A parte ${partId} é derivada do Presidente (a substituição ocorre pela parte raiz).`);
            return { success: false, reason: 'Parte derivada do Presidente — substituir apenas a parte raiz.' };
        }

        if (freshPart.status === 'CONCLUIDA' || freshPart.status === 'CANCELADA') {
            console.log(`[ReplacementOrchestrator] Abortando: A parte ${partId} está em status terminal (${freshPart.status}).`);
            return { success: false, reason: `Parte em status ${freshPart.status}.` };
        }

        if (
            freshPart.status === 'DESIGNADA' &&
            freshPart.status_changed_at &&
            freshPart.reassignment_marked_at &&
            !isLeadershipAuthorizedReassignment(freshPart.reassignment_reason, freshPart.reassignment_resolution)
        ) {
            const changedMs = new Date(freshPart.status_changed_at).getTime();
            const markedMs = new Date(freshPart.reassignment_marked_at).getTime();
            if (!Number.isNaN(changedMs) && !Number.isNaN(markedMs) && changedMs > markedMs) {
                console.log(`[ReplacementOrchestrator] Abortando: A parte ${partId} foi confirmada (DESIGNADA) após a marcação de substituição.`);
                await supabase.from('workbook_parts').update({
                    needs_reassignment: false,
                    reassignment_resolution: 'dismissed',
                }).eq('id', partId);
                return { success: false, reason: 'Parte confirmada após a marcação de substituição.' };
            }
        }

        const partPreCheck = parts.find(p => p.id === partId);
        const preOldName = partPreCheck?.resolvedPublisherName || partPreCheck?.rawPublisherName || '';
        const preOldPub = partPreCheck
            ? findPublisherByNameOrId(publishers, [preOldName], partPreCheck.resolvedPublisherId)
            : undefined;

        if (isHeldForManualLeadershipDecision(freshPart.reassignment_reason, freshPart.reassignment_resolution)) {
            console.log(`[ReplacementOrchestrator] Abortando auto-troca: parte ${partId} reservada para decisão manual da liderança.`);
            return { success: false, reason: 'Aguardando decisão manual da liderança.' };
        }

        // Regra pastoral: publicador excluído/removido NUNCA sofre troca automática;
        // solicita decisão manual com botões Sim/Não para CS + SRVM + Admin.
        if (isExcludedPublisherReassignment(freshPart.reassignment_reason, preOldPub, freshPart.had_refusal, freshPart.reassignment_kind, freshPart.reassignment_resolution)) {
            console.log(`[ReplacementOrchestrator] Publicador excluído em ${partId}: abortando troca automática e enviando decisão Sim/Não para CS + SRVM + Admin.`);
            if (partPreCheck) {
                await this.requestDecisionForExcludedPublisher(
                    {
                        ...partPreCheck,
                        reassignmentIncidentId: freshPart.reassignment_incident_id || partPreCheck.reassignmentIncidentId || null,
                    },
                    preOldName || 'Publicador',
                    publishers
                );
            }
            return { success: false, reason: 'Exclusão de publicador exige decisão manual (CS + SRVM + Admin notificados).' };
        }

        // Sempre usa applyEngineRules: true (Conservadorismo absoluto - cadeado fechado)
        const result = await reassignParts([partId], publishers, parts, { applyEngineRules: true });

        if (!result.success || result.partsGenerated === 0) {
            console.log(`[ReplacementOrchestrator] Falha no motor estrito para a parte ${partId}. Escalando para fallback humano.`);
            await this.executeHumanFallbackAlert(partId, parts, publishers);
            return { success: false, reason: 'Nenhum candidato elegível encontrado pelo motor estrito.' };
        }

        const part = parts.find(p => p.id === partId);
        if (!part) return { success: false, reason: 'Parte não encontrada' };

        // reassignParts já salvou a parte com o novo publicador.
        // Vamos recarregar a parte do DB ou apenas usar a que temos alterada.
        const { data: updatedPartRaw } = await supabase.from('workbook_parts').select('*').eq('id', partId).single();
        if (!updatedPartRaw) return { success: false, reason: 'Parte atualizada não encontrada no DB' };

        const newPubId = updatedPartRaw.resolved_publisher_id;
        if (!newPubId) return { success: false, reason: 'Novo publicador não resolvido após reassignParts' };

        // Recusa via portal já limpou o nome da parte → recuperar de refusal_logs para a Memória de Recusa (M-12).
        const oldPublisherName = part.resolvedPublisherName || part.rawPublisherName || part.substitutedPublisherName
            || (await loadLastRefusedNameForPart(partId)) || '';
        await supabase.from('workbook_parts').update({
            is_substitution: true,
            substituted_publisher_name: oldPublisherName || null,
            needs_reassignment: false,
            reassignment_reason: null,
            reassignment_marked_at: null,
            reassignment_resolution: 'replaced',
        }).eq('id', partId);

        const updatedPart: WorkbookPart = { ...part, resolvedPublisherId: newPubId, resolvedPublisherName: publishers.find(p => p.id === newPubId)?.name || '', isSubstitution: true, substitutedPublisherName: oldPublisherName || undefined };

        // Proteção pastoral:
        // 1) Nunca enviar WhatsApp automático para publicador inativo/removido (isServing === false).
        // 2) Se a troca nasceu de recusa do próprio publicador (had_refusal === true), o webhook já
        //    enviou o recibo cordial de confirmação da recusa — não enviar 2ª mensagem redundante.
        const oldPubRecord = findPublisherByNameOrId(publishers, [oldPublisherName], part.resolvedPublisherId);
        const shouldNotifyOld = shouldNotifyOldPublisherOnAutoReassign(freshPart.had_refusal, oldPubRecord);

        // Agora executa o pipeline universal e captura o relatório real de entregas
        const deliveryReport = await this.executeNotificationPipeline(
            updatedPart,
            oldPublisherName,
            publishers,
            parts,
            { notifyOld: shouldNotifyOld, notifyNew: true, notifyPartner: true },
            s89Provider,
            part.resolvedPublisherId
        );

        const triggerReason = !freshPart.had_refusal && freshPart.reassignment_reason
            ? String(freshPart.reassignment_reason)
            : undefined;

        // Alertar liderança (apenas SRVM, seus Ajds e Admin) sobre o resultado real da automação
        // (incluindo eventuais falhas de envio e relaxamento emergencial de Alta Visibilidade)
        const highVisibilityAlert = result.highVisibilityRelaxations?.find(a => a.partId === partId);
        const leadershipComplete = await this.alertLeadershipAboutReplacement(
            updatedPart,
            oldPublisherName,
            updatedPart.resolvedPublisherName || '',
            publishers,
            false,
            deliveryReport,
            triggerReason,
            highVisibilityAlert,
            result.samePartProximityAlerts?.find(a => a.partId === partId)
        );

        // Gancho Aditivo S-140: se o ajuste for na semana em curso, aciona o Modo 2 (agora igual à troca manual)
        try {
            const weekParts = parts.filter(p => p.weekId === part.weekId);
            const { s140PackageService } = await import('./s140PackageService');
            // AGORA COM AWAIT PARA NÃO MATAR O ROBO ANTES DA HORA
            await s140PackageService.handlePartAdjustment({
                part: updatedPart,
                oldPublisherName,
                newPublisherName: updatedPart.resolvedPublisherName || '',
                weekParts,
                publishers,
                s140Provider
            });
        } catch (s140Err) {
            console.warn('[ReplacementOrchestrator] Falha ao despachar S-140 Modo 2 (Robô):', s140Err);
        }

        return { success: true, deliveryComplete: replacementDeliveryComplete(deliveryReport), leadershipComplete };
    },

    async executeManualReplacement(
        partId: string,
        newPublisherId: string | undefined,
        newPublisherName: string,
        oldPublisherName: string,
        part: WorkbookPart,
        publishers: Publisher[],
        parts: WorkbookPart[],
        options: ReplacementOptions,
        s89Provider: S89Provider
    ) {
        console.log(`[ReplacementOrchestrator] Iniciando troca manual para partId: ${partId}, novo pub: ${newPublisherName}`);

        // 1. Gravar atualização e metadados de substituição em um único UPDATE atômico no banco
        await this.directExecutePublisherUpdate(partId, newPublisherId, newPublisherName, part, oldPublisherName);

        // `part` é a parte antes da troca: o id dela identifica o designado anterior mesmo com o cadastro renomeado
        const oldPublisherId = part.resolvedPublisherId && part.resolvedPublisherId !== newPublisherId
            ? part.resolvedPublisherId
            : undefined;

        let pauseSaved: boolean | null = null;
        if (options.pauseOldPublisher) {
            pauseSaved = false;
            const oldPub = findPublisherByNameOrId(publishers, [oldPublisherName, part.substitutedPublisherName], oldPublisherId);
            if (oldPub) {
                console.log(`[ReplacementOrchestrator] Pausando publicador antigo ${oldPub.name}...`);
                const pauseReasonToSave = options.pauseReason || options.replacementReason || 'Substituição Manual RVM (Ausência reportada)';

                const { data: dbPub } = await supabase.from('publishers').select('data').eq('id', oldPub.id).single();
                if (dbPub && dbPub.data) {
                    const newData = { ...dbPub.data, isIndefinitelyPaused: true, indefinitePauseReason: pauseReasonToSave };
                    const pause = await supabase.from('publishers').update({ data: newData }).eq('id', oldPub.id).select('id').maybeSingle();
                    pauseSaved = !pause.error && Boolean(pause.data);
                }
            }
        }

        // Regra M-12 refinada: troca administrativa NÃO bloqueia na semana, EXCETO se indicado explicitamente (ou se pausado)
        if ((options.blockOldPublisherInWeek || options.pauseOldPublisher) && oldPublisherName) {
            await recordManualSwapWeekBlock({
                weekId: part.weekId,
                partId: part.id,
                tipoParte: part.tipoParte,
                oldPublisherName,
                newPublisherName,
                reason: options.replacementReason || options.pauseReason || undefined,
                actorName: options.actorName,
            });
        }

        const updatedPart = { ...part, resolvedPublisherId: newPublisherId, resolvedPublisherName: newPublisherName, isSubstitution: true, substitutedPublisherName: oldPublisherName };

        // Executar o pipeline universal e capturar o relatório real de entregas
        const deliveryReport = await this.executeNotificationPipeline(
            updatedPart,
            oldPublisherName,
            publishers,
            parts,
            options,
            s89Provider,
            oldPublisherId,
            { isManual: true }
        );

        const manualWhyParts: string[] = [];
        if (options.replacementReason?.trim()) manualWhyParts.push(options.replacementReason.trim());
        else if (options.pauseReason?.trim()) manualWhyParts.push(options.pauseReason.trim());
        if (options.blockOldPublisherInWeek || options.pauseOldPublisher) {
            manualWhyParts.push('bloqueio na semana ativado (M-12)');
        }
        const manualTriggerReason = [
            manualWhyParts.join(' · '),
            options.actorName ? `por ${options.actorName}` : '',
        ].filter(Boolean).join(' ') || undefined;

        // Alertar liderança sobre o resultado real da substituição manual
        const leadershipComplete = await this.alertLeadershipAboutReplacement(
            updatedPart,
            oldPublisherName,
            newPublisherName,
            publishers,
            true,
            deliveryReport,
            manualTriggerReason
        );

        // Gancho Aditivo S-140: se o ajuste for na semana em curso, aciona o Modo 2
        try {
            const weekParts = parts.filter(p => p.weekId === part.weekId);
            const { s140PackageService } = await import('./s140PackageService');
            s140PackageService.handlePartAdjustment({
                part: updatedPart,
                oldPublisherName,
                newPublisherName,
                weekParts,
                publishers
            }).catch(err => {
                console.error('[ReplacementOrchestrator] Falha não bloqueante ao despachar S-140 Modo 2:', err);
            });
        } catch (s140Err) {
            console.warn('[ReplacementOrchestrator] Falha ao importar s140PackageService:', s140Err);
        }

        return { success: true, pauseSaved, deliveryComplete: replacementDeliveryComplete(deliveryReport), leadershipComplete };
    },

    async assertManualReplacementStillEligible(part: WorkbookPart, candidateId: string | undefined) {
        if (!candidateId) return;
        const [freshPart, candidate] = await Promise.all([
            supabase.from('workbook_parts').select('resolved_publisher_id,status').eq('id', part.id).single(),
            supabase.from('publishers').select('data').eq('id', candidateId).single(),
        ]);
        if (freshPart.error || !freshPart.data || candidate.error || !candidate.data?.data) {
            throw new Error('Nao foi possivel revalidar a troca. Recarregue a Apostila.');
        }
        if ((freshPart.data.resolved_publisher_id || null) !== (part.resolvedPublisherId || null) ||
            (part.status && freshPart.data.status !== part.status)) {
            throw new Error('A designacao mudou enquanto o modal estava aberto. Recarregue e selecione novamente.');
        }
        const status = candidate.data.data;
        if (status.isServing === false || status.isNotQualified === true ||
            status.isIndefinitelyPaused === true || status.requestedNoParticipation === true) {
            throw new Error('O substituto nao esta mais elegivel para esta troca.');
        }
    },

    async directExecutePublisherUpdate(
        partId: string,
        newId: string | undefined,
        newName: string,
        part: WorkbookPart,
        oldPublisherName?: string
    ) {
        const payload: any = {
            resolved_publisher_name: newName,
            status: 'PROPOSTA',
            is_substitution: true,
            substituted_publisher_name: oldPublisherName || null,
            needs_reassignment: false,
            reassignment_resolution: 'replaced',
        };
        if (newId) payload.resolved_publisher_id = newId;
        else payload.resolved_publisher_id = null;

        if (!part.resolvedPublisherName && !part.rawPublisherName) {
            payload.raw_publisher_name = newName;
        }

        const { error } = await supabase.from('workbook_parts').update(payload).eq('id', partId);
        if (error) throw error;
    },

    /**
     * Protocolo unificado Bloco C (C.1 Exclusão/Inativação + C.2 Perda de Privilégio/Condição):
     * - Botões (3 opções: Sim trocar / Decidir manual / Manter esta vez) enviados SOMENTE a SEC + SRVM + Admin.
     * - Demais líderes (CCA, SS, Aj. SRVM) recebem aviso informativo em texto puro (SEM botões).
     * - Sempre informa QUEM fez a alteração e QUANDO; Admin recebe tudo (botões + detalhes completos).
     */
    async requestLeadershipDecision(
        part: WorkbookPart,
        affectedPublisherName: string,
        publishers: Publisher[],
        options: {
            kind: 'removed' | 'privilege';
            reasonDetail?: string;
            changedBy?: string;
            changedAtIso?: string;
            skipIdempotencyCheck?: boolean;
            incidentId?: string | null;
            originLabel?: string;
        }
    ): Promise<{ sentCount: number; buttonRecipients: string[]; awarenessRecipients: string[]; recipients: string[] }> {
        const buttonRecipients: string[] = [];
        const awarenessRecipients: string[] = [];
        const isRemoved = options.kind === 'removed';
        const decisionDispatchType = isRemoved ? 'ALERTA_EXCLUSAO_DECISAO' : 'ALERTA_PRIVILEGIO_DECISAO';
        const awarenessDispatchType = isRemoved ? 'ALERTA_EXCLUSAO_CIENCIA' : 'ALERTA_PRIVILEGIO_CIENCIA';
        const prefix = isRemoved ? 'TROCAR_EXCLUIDO' : 'TROCAR_PRIVILEGIO';
        const incidentId = options.incidentId || part.reassignmentIncidentId || part.reassignment_incident_id || null;

        try {
            // Idempotência determinística por `incident_id` (evita bloquear novo incidente futuro na mesma parte)
            if (!options.skipIdempotencyCheck) {
                let query = supabase
                    .from('zapi_dispatch_log')
                    .select('id')
                    .eq('dispatch_type', decisionDispatchType)
                    .eq('status', 'SUCCESS');
                query = incidentId ? query.eq('incident_id', incidentId) : query.eq('part_id', part.id);
                const { data: existing } = await query.limit(1);
                if (existing && existing.length > 0) {
                    return { sentCount: 0, buttonRecipients: [], awarenessRecipients: [], recipients: [] };
                }
            }

            const adminPhoneMap = new Map<string, string>(); // tail10 -> raw
            for (const p of await zapiOrchestrator.getAdminPhones()) {
                const tail = normalizePhoneTail(p);
                if (tail.length >= 10) adminPhoneMap.set(tail, p);
            }

            const decisionLeaderMap = new Map<string, { phone: string; name: string }>(); // SEC + SRVM
            const awarenessLeaderMap = new Map<string, { phone: string; name: string }>(); // CCA + SS + Aj. SRVM

            for (const pub of publishers) {
                if (!pub.phone || pub.isServing === false) continue;
                const tail = normalizePhoneTail(pub.phone);
                if (tail.length < 10) continue;
                if (isDecisionButtonLeader(pub)) {
                    decisionLeaderMap.set(tail, { phone: pub.phone, name: pub.name });
                } else if (isAwarenessOnlyLeader(pub)) {
                    awarenessLeaderMap.set(tail, { phone: pub.phone, name: pub.name });
                }
            }

            // Remove das mensagens sem botões qualquer telefone que já receberá botões (SEC, SRVM ou Admin)
            for (const tail of [...decisionLeaderMap.keys(), ...adminPhoneMap.keys()]) {
                awarenessLeaderMap.delete(tail);
            }

            const dateLabel = await resolveHumanMeetingDateLabel(part.weekId, part.date);
            const partLabel = part.tituloParte || part.tipoParte || 'Designação';
            const cleanReason = sanitizeHumanReason(options.reasonDetail || part.reassignmentReason || '');
            const whenLabel = formatAuditTimestampPtBr(options.changedAtIso || part.reassignmentMarkedAt || new Date().toISOString());
            const whoLabel = String(options.changedBy || '').trim();
            const auditDetail = whoLabel && whenLabel
                ? `📝 *Alterado por:* ${whoLabel} (${whenLabel})`
                : whoLabel
                    ? `📝 *Alterado por:* ${whoLabel}`
                    : whenLabel
                        ? `📝 *Registrado em:* ${whenLabel}`
                        : '';

            const header = isRemoved
                ? `⚠️ *Atenção — Publicador Excluído/Inativado com Designação Futura*`
                : `⚠️ *Atenção — Alteração de Privilégio com Designação Futura*`;
            const explanation = isRemoved
                ? `Por se tratar de exclusão ou inativação no cadastro, a substituição automática não foi acionada.`
                : `O publicador deixou de atender aos requisitos desta parte${cleanReason ? ` (${cleanReason})` : ''}. A substituição automática não foi acionada.`;

            const originAppName = await resolveInternalOriginAppName();
            const effectiveOrigin = String(options.originLabel || '').trim() || `${originAppName} (Painel)`;

            const baseBody =
                `${header}\n\n` +
                `👤 *Designado atual:* ${affectedPublisherName}\n` +
                `📖 *Parte:* ${partLabel}\n` +
                `📅 *Reunião:* ${dateLabel}\n` +
                (auditDetail ? `${auditDetail}\n` : '') +
                `📍 *Origem:* ${effectiveOrigin}\n` +
                `\n${explanation}`;

            const decisionMessage =
                `${baseBody}\n\n` +
                `Como deseja proceder? *(Caso não haja resposta, este lembrete será reenviado a cada 3 dias até a decisão.)*`;

            const awarenessMessage =
                `${baseBody}\n\n` +
                `ℹ️ *Informativo:* os botões de decisão foram enviados ao Secretário e ao Superintendente da RVM. Assim que decidirem, você receberá a confirmação.`;

            const idSuffix = incidentId ? `${part.id}:${incidentId}` : part.id;
            const buttonActions: Array<{ id: string; type: 'REPLY'; label: string }> = [
                { id: `${prefix}_SIM:${idSuffix}`, type: 'REPLY', label: '✅ Sim, trocar agora' },
                { id: `${prefix}_NAO:${idSuffix}`, type: 'REPLY', label: '✏️ Decidir manual' },
                { id: `${prefix}_MANTER:${idSuffix}`, type: 'REPLY', label: '❌ Manter esta vez' },
            ];

            let sentCount = 0;

            // 1. Enviar COM os 3 botões para SEC + SRVM (não-admin)
            for (const [tail, info] of decisionLeaderMap.entries()) {
                if (adminPhoneMap.has(tail)) continue; // Admin recebe abaixo com resumo completo + botões
                let res = await zapiOrchestrator.sendButtonActionsDirect(info.phone, decisionMessage, buttonActions);
                if (!res.success) {
                    res = await zapiOrchestrator.sendButtonListDirect(
                        info.phone,
                        decisionMessage,
                        buttonActions.map(b => ({ id: b.id, label: b.label }))
                    );
                }
                if (!res.success) {
                    res = await zapiOrchestrator.sendTextDirect(info.phone, decisionMessage);
                }
                await zapiOrchestrator.logDispatch(
                    part.id,
                    decisionDispatchType,
                    info.phone,
                    res.success ? 'SUCCESS' : `ERROR: ${res.error || 'send_failed'}`,
                    res.messageId,
                    undefined,
                    incidentId
                );
                if (res.success) {
                    sentCount++;
                    buttonRecipients.push(info.phone);
                }
            }

            // 2. Enviar SOMENTE TEXTO (sem botões) para CCA + SS + Aj. SRVM
            for (const info of awarenessLeaderMap.values()) {
                const res = await zapiOrchestrator.sendTextDirect(info.phone, awarenessMessage);
                await zapiOrchestrator.logDispatch(
                    part.id,
                    awarenessDispatchType,
                    info.phone,
                    res.success ? 'SUCCESS' : `ERROR: ${res.error || 'send_failed'}`,
                    res.messageId,
                    undefined,
                    incidentId
                );
                if (res.success) {
                    sentCount++;
                    awarenessRecipients.push(info.phone);
                }
            }

            // 3. Para o Admin TUDO: recebe COM os 3 botões + rastreio completo dos envios
            const decisionNames = [...decisionLeaderMap.values()].map(v => v.name);
            const awarenessNames = [...awarenessLeaderMap.values()].map(v => v.name);
            const adminSuffix =
                `\n\n🛡️ *Visão Admin*\n` +
                `• ID da parte: \`${part.id.slice(0, 8)}\`${incidentId ? ` · incidente \`${incidentId.slice(0, 8)}\`` : ''}\n` +
                `• Com botões (SEC/SRVM): ${decisionNames.length > 0 ? decisionNames.join(', ') : 'somente Admin'}\n` +
                `• Somente ciência (sem botões): ${awarenessNames.length > 0 ? awarenessNames.join(', ') : 'nenhum'}`;
            const adminMessage = `${decisionMessage}${adminSuffix}`;

            for (const adminPhone of adminPhoneMap.values()) {
                let res = await zapiOrchestrator.sendButtonActionsDirect(adminPhone, adminMessage, buttonActions);
                if (!res.success) {
                    res = await zapiOrchestrator.sendButtonListDirect(
                        adminPhone,
                        adminMessage,
                        buttonActions.map(b => ({ id: b.id, label: b.label }))
                    );
                }
                if (!res.success) {
                    res = await zapiOrchestrator.sendTextDirect(adminPhone, adminMessage);
                }
                await zapiOrchestrator.logDispatch(
                    part.id,
                    decisionDispatchType,
                    adminPhone,
                    res.success ? 'SUCCESS' : `ERROR: ${res.error || 'send_failed'}`,
                    res.messageId,
                    undefined,
                    incidentId
                );
                if (res.success) {
                    sentCount++;
                    buttonRecipients.push(adminPhone);
                }
            }

            return {
                sentCount,
                buttonRecipients,
                awarenessRecipients,
                recipients: [...buttonRecipients, ...awarenessRecipients],
            };
        } catch (err) {
            console.error('[ReplacementOrchestrator] Erro ao enviar pedido de decisão à liderança:', err);
            return { sentCount: 0, buttonRecipients: [], awarenessRecipients: [], recipients: [] };
        }
    },

    /**
     * Quando uma parte com alerta C.1/C.2 volta a ser elegível (privilégio/status restaurado no RVM),
     * notifica exatamente os destinatários daquele incidente (`incident_id`, com fallback legado `part_id`)
     * que a pendência foi encerrada automaticamente e os botões anteriores podem ser desconsiderados.
     */
    async notifyLeadershipAutoRecovery(
        recoveredParts: Array<{ part: WorkbookPart; publisherName: string; incidentId?: string | null }>,
        options?: { changedBy?: string; changedAtIso?: string; originLabel?: string }
    ): Promise<number> {
        let sentCount = 0;
        const actorName = String(options?.changedBy || '').trim();
        const whenLabel = formatAuditTimestampPtBr(options?.changedAtIso || new Date().toISOString());
        const originAppName = await resolveInternalOriginAppName();
        const effectiveOrigin = String(options?.originLabel || '').trim() || `${originAppName} (Painel)`;

        for (const item of recoveredParts) {
            const incidentId = item.incidentId || item.part.reassignmentIncidentId || item.part.reassignment_incident_id || null;
            try {
                let query = supabase
                    .from('zapi_dispatch_log')
                    .select('recipient_phone')
                    .in('dispatch_type', [
                        'ALERTA_PRIVILEGIO_DECISAO',
                        'ALERTA_PRIVILEGIO_CIENCIA',
                        'ALERTA_EXCLUSAO_DECISAO',
                        'ALERTA_EXCLUSAO_CIENCIA',
                        'COBRANCA_DECISAO_72H',
                    ])
                    .eq('status', 'SUCCESS');
                query = incidentId ? query.eq('incident_id', incidentId) : query.eq('part_id', item.part.id);
                const { data: priorAlerts } = await query;

                const uniquePhones = new Map<string, string>();
                for (const row of priorAlerts || []) {
                    const phone = String((row as Record<string, unknown>).recipient_phone || '').trim();
                    const tail = normalizePhoneTail(phone);
                    if (tail.length >= 10 && !uniquePhones.has(tail)) {
                        uniquePhones.set(tail, phone);
                    }
                }
                if (uniquePhones.size === 0) continue;

                const dateLabel = await resolveHumanMeetingDateLabel(item.part.weekId, item.part.date);
                const partLabel = item.part.tituloParte || item.part.tipoParte || 'Designação';
                const byLine = actorName
                    ? `📝 *Privilégio/status restaurado por:* ${actorName}${whenLabel ? ` (${whenLabel})` : ''}\n`
                    : whenLabel
                        ? `📝 *Atualizado em:* ${whenLabel}\n`
                        : '';

                const msg =
                    `✅ *Pendência Encerrada Automaticamente*\n\n` +
                    `👤 *Designado:* ${item.publisherName}\n` +
                    `📖 *Parte:* ${partLabel}\n` +
                    `📅 *Reunião:* ${dateLabel}\n` +
                    byLine +
                    `📍 *Origem:* ${effectiveOrigin}\n` +
                    `\nO publicador voltou a atender aos requisitos desta parte. A designação foi mantida automaticamente, o alerta na Apostila foi encerrado e os botões anteriores podem ser desconsiderados. 🙏`;

                for (const phone of uniquePhones.values()) {
                    const res = await zapiOrchestrator.sendTextDirect(phone, msg);
                    await zapiOrchestrator.logDispatch(
                        item.part.id,
                        'ALERTA_PRIVILEGIO_ENCERRADO',
                        phone,
                        res.success ? 'SUCCESS' : `ERROR: ${res.error || 'send_failed'}`,
                        res.messageId,
                        undefined,
                        incidentId
                    );
                    if (res.success) sentCount++;
                }
            } catch (err) {
                console.warn('[ReplacementOrchestrator] Falha não-bloqueante ao notificar encerramento:', err);
            }
        }
        return sentCount;
    },

    /**
     * Compatibilidade legada: delega C.1 (exclusão/inativação) para `requestLeadershipDecision`.
     */
    async requestDecisionForExcludedPublisher(
        part: WorkbookPart,
        excludedPublisherName: string,
        publishers: Publisher[],
        options?: { skipIdempotencyCheck?: boolean; changedBy?: string; changedAtIso?: string }
    ): Promise<{ sentCount: number; recipients: string[]; buttonRecipients: string[]; awarenessRecipients: string[] }> {
        return this.requestLeadershipDecision(part, excludedPublisherName, publishers, {
            kind: 'removed',
            changedBy: options?.changedBy,
            changedAtIso: options?.changedAtIso,
            skipIdempotencyCheck: options?.skipIdempotencyCheck,
        });
    },

    async executeHumanFallbackAlert(partId: string, parts: WorkbookPart[], publishers: Publisher[]) {
        const part = parts.find(p => p.id === partId);
        if (!part) return;

        const dateLabel = await resolveHumanMeetingDateLabel(part.weekId, part.date);
        const partLabel = part.tituloParte || part.tipoParte || 'Designação';

        // Carrega o contexto completo (5 W's) da recusa/sinalização que originou a necessidade de troca
        const lastRefusal = await loadLastRefusalEntryForPart(partId).catch(() => null);
        const refusal5W = lastRefusal
            ? formatRefusal5W(lastRefusal, { weekDisplay: part.weekDisplay })
            : null;

        const whoExited =
            refusal5W?.who ||
            part.resolvedPublisherName ||
            part.rawPublisherName ||
            part.substitutedPublisherName ||
            'Publicador não identificado';
        const whenOccurred =
            refusal5W?.when ||
            formatAuditTimestampPtBr(part.reassignmentMarkedAt || part.reassignment_marked_at || part.statusChangedAt) ||
            formatRefusalTimestampPtBr(new Date().toISOString());
        const whyOccurred =
            refusal5W?.why ||
            sanitizeHumanReason(part.reassignmentReason || part.reassignment_reason) ||
            'Motivo não informado';
        const whereHow =
            refusal5W?.whereHow ||
            (part.hadRefusal
                ? humanizeRefusalChannel(undefined, part.reassignmentReason || part.reassignment_reason)
                : 'Sinalização automática do painel');

        // Resumo objetivo do porquê o motor não encontrou substituto elegível
        let motorSummaryLine = '';
        try {
            const diag = await consultReassignmentSuggestion(part, parts, publishers, [], part);
            const allCands = diag.allCandidates || [];
            let countRefused = 0;
            let countInWeek = 0;
            let countUnavailable = 0;
            let countPaused = 0;
            for (const c of allCands) {
                if (c.eligible) continue;
                const r = String(c.reason || '').toLowerCase();
                if (r.includes('memória de recusa') || r.includes('recusou')) countRefused++;
                else if (r.includes('já tem designação')) countInWeek++;
                else if (r.includes('indisponível') || r.includes('indisponivel')) countUnavailable++;
                else if (r.includes('pausado')) countPaused++;
            }
            const summaryParts = [
                countRefused > 0 ? `${countRefused} recusaram/bloqueados na semana` : '',
                countInWeek > 0 ? `${countInWeek} já designado(s) na semana` : '',
                countUnavailable > 0 ? `${countUnavailable} indisponível(is) na data` : '',
                countPaused > 0 ? `${countPaused} pausado(s)` : '',
            ].filter(Boolean);
            if (summaryParts.length > 0) {
                motorSummaryLine = `\n• *Impedimentos no quadro*: ${summaryParts.join(', ')}`;
            }
        } catch {
            // Não bloqueante: o alerta humano segue mesmo se o diagnóstico falhar
        }

        // Notificar Admin (linguagem 100% humana com os 5 W's completos)
        const adminPhones = await zapiOrchestrator.getAdminPhones();
        const originAppName = await resolveInternalOriginAppName();
        const fallbackMsg = appendNotificationOrigin(
            `⚠️ *Substituição Manual Necessária*\n\n` +
            `• *O quê*: ${partLabel} — ${dateLabel}\n` +
            `• *Quem saiu*: ${whoExited}\n` +
            `• *Quando*: ${whenOccurred}\n` +
            `• *Por quê*: ${whyOccurred}\n` +
            `• *Onde/Como*: ${whereHow}${motorSummaryLine}\n\n` +
            `O motor automático não encontrou candidato livre dentro das regras normais de rotação.\n` +
            `Por favor, acesse o painel de designações para escolher um substituto manualmente.`,
            `${originAppName} (Motor Automático)`
        );

        for (const phone of adminPhones) {
            if (phone) {
                const res = await zapiOrchestrator.sendTextDirect(phone, fallbackMsg);
                await zapiOrchestrator.logDispatch(
                    part.id,
                    'FALLBACK_ADMIN',
                    phone,
                    res.success ? 'SUCCESS' : `ERROR: ${res.error || 'send_failed'}`,
                    res.messageId
                );
            }
        }

        // Avisar o parceiro também
        const partnerPub = this.findPartner(part, parts, publishers);
        if (partnerPub && partnerPub.phone) {
            const partnerMsg = appendNotificationOrigin(
                `⚠️ *Aviso sobre sua Designação*\n\n` +
                `Olá, ${partnerPub.name}. Quem faria a parte *${partLabel}* com você na reunião de *${dateLabel}* teve um imprevisto e precisou ser substituído(a).\n\n` +
                `Os irmãos responsáveis já foram avisados para definir um novo parceiro(a). Assim que for definido, enviaremos a atualização. 🙏`,
                `${originAppName} (Motor Automático)`
            );
            const res = await zapiOrchestrator.sendTextDirect(partnerPub.phone, partnerMsg);
            await zapiOrchestrator.logDispatch(
                part.id,
                'FALLBACK_PARCEIRO',
                partnerPub.phone,
                res.success ? 'SUCCESS' : `ERROR: ${res.error || 'send_failed'}`,
                res.messageId
            );
        }
    },

    async alertLeadershipAboutReplacement(
        part: WorkbookPart,
        oldPublisherName: string,
        newPublisherName: string,
        publishers: Publisher[],
        isManual: boolean,
        delivery?: NotificationDeliveryReport,
        triggerReason?: string,
        highVisibilityAlert?: HighVisibilityRelaxationAlert,
        samePartProximityAlert?: SamePartProximityAlert,
        recovery?: { phone: string; failedAt: string }
    ): Promise<boolean> {
        try {
            const targetPhones = new Set<string>(await zapiOrchestrator.getAdminPhones());

            for (const pub of publishers) {
                const funcao = pub.funcao || '';
                const funcaoLower = funcao.toLowerCase();
                const phone = pub.phone;
                if (!phone) continue;

                // Invariante Estrito de Notificação (apenas SRVM, seus Ajudantes e Admin):
                const isSrvm = funcao.includes("Superintendente da Reunião Vida e Ministério") && !funcaoLower.includes("ajudante");
                const isAjdSrvm = funcaoLower.includes("ajudante") && funcao.includes("Superintendente da Reunião Vida e Ministério");

                if (isSrvm || isAjdSrvm) {
                    targetPhones.add(phone);
                }
            }

            if (recovery) {
                for (const phone of [...targetPhones]) if (normalizeRecoveryPhone(phone) !== normalizeRecoveryPhone(recovery.phone)) targetPhones.delete(phone);
                if (targetPhones.size !== 1) return false;
            }
            const hasFailures = Boolean(delivery && !replacementDeliveryComplete(delivery));

            const header = hasFailures
                ? (isManual ? `⚠️ *RVM — Substituição Manual com Falha de Notificação*` : `⚠️ *RVM — Substituição Automática com Falha de Notificação*`)
                : highVisibilityAlert
                    ? `⚠️ *RVM — Substituição de Alta Visibilidade com Intervalo Relaxado*`
                    : (isManual ? `👤 *RVM — Substituição Manual Realizada*` : `🔄 *RVM — Substituição Automática Realizada*`);
            const adv = isManual ? 'manualmente' : 'automaticamente';

            let notificationSummary = 'Os envolvidos já foram avisados pelo WhatsApp.';
            if (delivery) {
                if (hasFailures) {
                    const lines: string[] = ['⚠️ *ATENÇÃO — Não foi possível confirmar todos os avisos pelo WhatsApp (avise manualmente quem estiver com ❌):*'];
                    if (delivery.oldAttempted) lines.push(`${delivery.oldNotified ? '✅' : '❌'} Anterior (${oldPublisherName})`);
                    if (delivery.newAttempted) lines.push(`${delivery.newNotified ? '✅' : '❌'} Novo designado (${newPublisherName})`);
                    if (delivery.partnerAttempted) lines.push(`${delivery.partnerNotified ? '✅' : '❌'} Parceiro(a) da dupla`);
                    if (delivery.summaryFailed) lines.push('Resumo de proximas designacoes: envio nao confirmado.');
                    notificationSummary = lines.join('\n');
                } else if (!delivery.oldAttempted && !delivery.newAttempted && !delivery.partnerAttempted) {
                    notificationSummary = 'Nenhum aviso de WhatsApp foi enviado (não solicitado ou telefone ausente).';
                } else if (delivery.partnerAttempted && delivery.partnerNotified) {
                    notificationSummary = 'Todos os envolvidos (anterior, novo e parceiro) já foram avisados pelo WhatsApp.';
                }
            }

            const cleanReason = sanitizeHumanReason(triggerReason);
            const whenLabel = formatRefusalTimestampPtBr(recovery?.failedAt || new Date().toISOString());
            const originLabel = isManual ? 'Troca manual no Painel' : 'Substituição automática (motor RVM)';
            const reasonLine = cleanReason ? `\n• Motivo: ${cleanReason}` : '';
            const contextBlock = `\n• Quando: ${whenLabel}\n• Onde/Como: ${originLabel}${reasonLine}`;
            let hvBlock = '';
            if (highVisibilityAlert) {
                const hvLines: string[] = [
                    `⚠️ *Atenção — Alta Visibilidade (Presidente / Dirigente EBC):*`,
                    `Não havia outro ancião livre dentro do intervalo ideal; a substituição foi mantida para não deixar a parte descoberta (${highVisibilityAlert.reason}).`,
                ];
                if (highVisibilityAlert.upcomingProposedParts.length > 0) {
                    const list = highVisibilityAlert.upcomingProposedParts
                        .map(p => `${p.tipoParte} (${p.date || p.weekId})`)
                        .join(', ');
                    hvLines.push(`• Partes ainda aguardando confirmação próximas de *${newPublisherName}* que podem ser reequilibradas: ${list}.`);
                }
                hvLines.push(`• Se preferir evitar a proximidade, avalie uma troca manual na semana.`);
                hvBlock = `\n\n${hvLines.join('\n')}`;
            }

            let proximityBlock = '';
            if (!isManual && samePartProximityAlert?.partId === part.id && samePartProximityAlert.occurrences.length) {
                const occurrences = samePartProximityAlert.occurrences.map(({ date, tipoParte, status }) => {
                    const dateLabel = date.split('-').reverse().join('/');
                    const statusLabel = status === 'PROPOSTA' ? ' (proposta)'
                        : status === 'DESIGNADA' || status === 'APROVADA' ? ' (confirmada)'
                        : status === 'CONCLUIDA' ? ' (concluída)' : '';
                    return `• ${tipoParte} — ${dateLabel}${statusLabel}`;
                });
                proximityBlock = `\n\n⚠️ *Proximidade no rodízio* — o novo designado tem parte(s) semelhante(s) dentro da janela do motor:\n${occurrences.join('\n')}`;
            }

            if (recovery) notificationSummary = "Recuperação seletiva do alerta que não chegou à liderança. A designação permanece vigente; este aviso não confirma a entrega dos demais avisos.";
            const dateLabel = await resolveHumanMeetingDateLabel(part.weekId, part.date);
            const originAppName = await resolveInternalOriginAppName();
            const successMsg = appendNotificationOrigin(
                `${recovery ? "🔄 *RVM — Recuperação de aviso de substituição*" : header}\n\nA parte *${part.tituloParte || part.tipoParte}* (${dateLabel}) foi ${adv} transferida de *${oldPublisherName}* para *${newPublisherName}*.${contextBlock}${hvBlock}${proximityBlock}\n\n${notificationSummary}`,
                `${originAppName} (${isManual ? 'Painel' : 'Motor Automático'})`
            );

            const recoverySource = !recovery ? await readReplacementSnapshot(part) : undefined;
            let allDelivered = targetPhones.size > 0;
            for (const phone of targetPhones) {
                const sendRes = await zapiOrchestrator.sendTextDirect(phone, successMsg);
                // Registra no Log Técnico (incluindo eventual erro bruto de entrega — nunca enviado no WhatsApp)
                const techError = delivery?.errors?.length ? ` | delivery_err=${delivery.errors[0].slice(0, 140)}` : '';
                if (!sendRes.success) allDelivered = false;
                if (!sendRes.success && recoverySource) await recordKnownUnsentReplacement(recoverySource, recoverySource, "leadership", phone, isManual, sendRes.definitelyNotSent === true);
                const statusLog = sendRes.success
                    ? (hasFailures ? `SUCCESS_WITH_DELIVERY_WARNINGS${techError}` : 'SUCCESS')
                    : `ERROR: ${sendRes.error || 'send_failed'}${techError}`;
                try {
                    await zapiOrchestrator.logDispatch(
                        part.id || null,
                        'ALERTA_LIDERANCA_SUBSTITUICAO',
                        phone,
                        statusLog,
                        sendRes.messageId
                    );
                } catch {
                    // não-bloqueante em testes unitários sem DB
                }
            }
            return allDelivered;
        } catch (alertErr) {
            console.error('[ReplacementOrchestrator] Erro ao alertar liderança sobre sucesso de substituição:', alertErr);
            return false;
        }
    },

    findPartnerPart(part: WorkbookPart, parts: WorkbookPart[]): WorkbookPart | undefined {
        return findCanonicalS89Partner(part, parts);
    },

    findPartner(part: WorkbookPart, parts: WorkbookPart[], publishers: Publisher[]) {
        const partnerPart = this.findPartnerPart(part, parts);
        if (!partnerPart) return null;
        return findPublisherByNameOrId(
            publishers,
            [partnerPart.resolvedPublisherName || partnerPart.rawPublisherName],
            partnerPart.resolvedPublisherId
        );
    },

    async recoverNotice(
        notice: ReplacementNoticeRecovery,
        weekId: string,
        publishers: Publisher[],
        s89Provider: S89Provider
    ): Promise<{ success: boolean; message: string }> {
        const fresh = await workbookQueryService.getWeekParts(weekId);
        const selected = verifyRecoverySelection(notice, fresh);
        if (!selected) return { success: false, message: 'Designação ou vínculo mudou; recuperação bloqueada.' };
        const { target } = selected;
        if (notice.stage !== 'leadership') {
            const pub = publishers.find(p => String(p.id) === notice.target_publisher_id);
            if (!pub || normalizeRecoveryPhone(pub.phone) !== notice.recipient_phone) return { success: false, message: 'Telefone atual não corresponde ao registro; revisão necessária.' };
        }
        if (!await claimReplacementNotice(notice.id)) return { success: false, message: 'Aviso já reservado, entregue, alterado ou inconclusivo; não houve reenvio.' };
        let state: 'sent' | 'review' | 'ready' = 'review';
        try {
            const now = await workbookQueryService.getWeekParts(weekId);
            const current = verifyRecoverySelection(notice, now);
            if (!current) return { success: false, message: 'Designação mudou; recuperação bloqueada.' };
            if (notice.stage === 'leadership') {
                const ok = await this.alertLeadershipAboutReplacement(
                    current.source, current.source.substitutedPublisherName || 'publicador anterior',
                    current.source.resolvedPublisherName || '', publishers, notice.is_manual,
                    undefined, undefined, undefined, undefined, { phone: notice.recipient_phone, failedAt: notice.failed_at }
                );
                state = ok ? 'sent' : 'review';
            } else {
                const report = await this.executeNotificationPipeline(
                    current.source, current.source.substitutedPublisherName || '', publishers, now,
                    { notifyOld: false, notifyNew: notice.stage === 'new', notifyPartner: notice.stage === 'partner' },
                    s89Provider, undefined, { isManual: notice.is_manual, recovery: true, expectedPartnerId: target.id, expectedPhone: notice.recipient_phone, expectedPublisherId: notice.target_publisher_id, revalidate: async () => Boolean(verifyRecoverySelection(notice, await workbookQueryService.getWeekParts(weekId))) }
                );
                const delivered = notice.stage === 'new' ? report.newNotified : report.partnerNotified;
                const notSent = notice.stage === 'new' ? report.newDefinitelyNotSent : report.partnerDefinitelyNotSent;
                state = delivered ? 'sent' : notSent ? 'ready' : 'review';
            }
        } catch {
            state = 'review';
        } finally {
            if (!await finishReplacementNotice(notice.id, state)) state = 'review';
        }
        return { success: state === 'sent', message: state === 'sent' ? 'Aviso recuperado; nenhuma designação modificada.' : state === 'ready' ? 'Envio recusado antes do provedor; nova tentativa pode ser autorizada.' : 'Resultado inconclusivo; não repetir automaticamente.' };
    },

    async executeNotificationPipeline(
        part: WorkbookPart,
        oldPublisherName: string,
        publishers: Publisher[],
        parts: WorkbookPart[],
        options: ReplacementOptions,
        s89Provider: S89Provider,
        oldPublisherId?: string | null,
        deliveryMode: { isManual?: boolean; recovery?: boolean; expectedPartnerId?: string; expectedPhone?: string; expectedPublisherId?: string; revalidate?: () => Promise<boolean> } = {}
    ): Promise<NotificationDeliveryReport> {
        const report: NotificationDeliveryReport = {
            oldAttempted: false,
            oldNotified: false,
            newAttempted: false,
            newNotified: false,
            partnerAttempted: false,
            partnerNotified: false,
            errors: []
        };

        if (!options.notifyOld && !options.notifyNew && !options.notifyPartner) {
            console.log('[ReplacementOrchestrator] Todas as opções de notificação são falsas. Abortando.');
            return report;
        }

        // Em `part` (já atualizada) o id é o do novo designado; um id anterior igual a ele não identifica quem saiu
        const oldIdHint = oldPublisherId && String(oldPublisherId) !== String(part.resolvedPublisherId || '')
            ? oldPublisherId
            : undefined;
        const oldPub = findPublisherByNameOrId(publishers, [oldPublisherName, part.substitutedPublisherName], oldIdHint);
        const newPub = publishers.find(p => (part.resolvedPublisherId && p.id === part.resolvedPublisherId) || p.name === part.resolvedPublisherName);

        const isAjudante = part.funcao === 'Ajudante';
        const partnerPart = this.findPartnerPart(part, parts);
        const partnerPub = this.findPartner(part, parts, publishers);
        const recoverySource = !deliveryMode.recovery ? await readReplacementSnapshot(part) : undefined;
        const recoveryPartner = !deliveryMode.recovery && partnerPart ? await readReplacementSnapshot(partnerPart) : undefined;
        if (deliveryMode.recovery && options.notifyPartner && partnerPart?.id !== deliveryMode.expectedPartnerId) {
            report.errors.push("Parceiro alterado; recuperação bloqueada.");
            return report;
        }
        if (deliveryMode.recovery) {
            const selectedPub = options.notifyPartner ? partnerPub : newPub;
            if (!selectedPub || String(selectedPub.id) !== deliveryMode.expectedPublisherId || normalizeRecoveryPhone(selectedPub.phone) !== deliveryMode.expectedPhone) {
                report.errors.push("Destinatário alterado; recuperação bloqueada.");
                return report;
            }
        }

        console.log(`[ReplacementOrchestrator] oldPub: ${oldPub?.name}, newPub: ${newPub?.name}, partner: ${partnerPub?.name}`);

        const weekParts = parts.filter(p => p.weekId === part.weekId);

        // A. Notificar o Antigo
        if (options.notifyOld && oldPub?.phone) {
            report.oldAttempted = true;
            try {
                console.log(`[ReplacementOrchestrator] Avisando antigo publicador: ${oldPub.phone}`);
                const humanMeetingDate = await resolveHumanMeetingDateLabel(part.weekId, part.date);
                const okOld = await zapiOrchestrator.dispatchManualReplacementAlert(
                    oldPub.phone,
                    oldPub.name,
                    part.tituloParte || part.tipoParte,
                    humanMeetingDate,
                    part.id,
                    oldPub.id
                );
                report.oldNotified = Boolean(okOld);
                if (!okOld) report.errors.push(`Falha ao avisar anterior (${oldPub.name})`);
            } catch (errOld: any) {
                console.error('[ReplacementOrchestrator] Erro antigo pub:', errOld);
                report.errors.push(`Erro anterior (${oldPub.name}): ${errOld?.message || String(errOld)}`);
            }
        }

        // B & C. Preparar renderização do PDF
        const partnerPubName = partnerPub?.name;
        let titularPartForPdf: WorkbookPart;
        let assistantNameForPdf: string | undefined;

        if (isAjudante) {
            titularPartForPdf = partnerPart
                ? { ...partnerPart, resolvedPublisherName: partnerPubName }
                : { ...part, resolvedPublisherName: partnerPubName };
            assistantNameForPdf = newPub?.name;
        } else {
            titularPartForPdf = { ...part, resolvedPublisherName: newPub?.name };
            assistantNameForPdf = partnerPubName;
        }

        const pType = (part.tipoParte || '').toLowerCase();
        const pSection = (part.section || '').toLowerCase();
        const isStudent = pSection.includes('ministério') || pSection.includes('ministerio') ||
            pType.includes('leitura') || pType.includes('conversa') ||
            pType.includes('revisita') || pType.includes('estudo');

        // B. Notificar o Novo (S-89 de Substituição)
        if (options.notifyNew && !newPub?.phone) {
            report.newAttempted = true;
            report.errors.push("Novo designado sem telefone confirmado.");
        }
        if (options.notifyNew && newPub?.phone) {
            report.newAttempted = true;
            let transportStarted = false;
            try {
                console.log(`[ReplacementOrchestrator] Avisando novo publicador ${newPub.name}`);
                const pdfBase64 = await s89Provider(part, publishers, isStudent, titularPartForPdf, assistantNameForPdf);
                if (pdfBase64) {
                    const { content: baseMsg, availabilityUrl, canInvertTitularToHelper } = await communicationService.prepareS89Message(
                        { ...part, resolvedPublisherName: newPub.name },
                        publishers,
                        weekParts,
                        { isSubstitution: true }
                    );

                    const finalMsg = replacementNoticeContent("new", isAjudante, baseMsg);

                    if (deliveryMode.revalidate && !await deliveryMode.revalidate()) { report.errors.push("Evento mudou antes do transporte."); return report; }
                    transportStarted = true;
                    const sendRes = await zapiSimplifiedDispatchService.dispatchS89({
                        partId: part.id,
                        phone: newPub.phone,
                        content: finalMsg,
                        imageBase64: pdfBase64,
                        partInfo: {
                            tipo_parte: part.tipoParte,
                            titulo_parte: part.tituloParte,
                            descricao_parte: part.descricaoParte,
                            funcao: part.funcao,
                            has_assistant: Boolean(partnerPub || partnerPart),
                            assistant_name: partnerPubName,
                            secao: part.section,
                        },
                        availabilityUrl,
                        publisherId: newPub.id,
                        options: { canInvertTitularToHelper, strictRecovery: deliveryMode.recovery },
                    });
                    report.newDefinitelyNotSent = sendRes?.definitelyNotSent === true;

                    report.newNotified = Boolean(sendRes?.success && (deliveryMode.recovery ? sendRes.completeDelivery === true : sendRes.completeDelivery !== false));
                    if (!report.newNotified && recoverySource) await recordKnownUnsentReplacement(recoverySource, recoverySource, "new", newPub.phone, Boolean(deliveryMode.isManual), report.newDefinitelyNotSent);
                    if (report.newNotified && sendRes?.messageId) await logReplacementCard(part, newPub, finalMsg, "new", sendRes.messageId, isStudent);
                    if (!report.newNotified) {
                        report.errors.push(`Falha Z-API novo (${newPub.name}): ${sendRes?.error || 'erro desconhecido'}`);
                    }

                    // Disparo desacoplado do resumo de próximas designações apenas no fluxo CLASSIC_FULL
                    if (sendRes?.flow === 'CLASSIC_FULL' && report.newNotified && !deliveryMode.recovery) {
                        try {
                            const summaryResult = await zapiOrchestrator.dispatchUpcomingAssignmentsSummary(newPub.id, newPub.phone, { publishers });
                            if (!summaryResult.success) {
                                report.summaryFailed = true;
                                report.errors.push('Resumo de proximas designacoes: envio nao confirmado.');
                            }
                        } catch (sumErr) {
                            report.summaryFailed = true;
                            report.errors.push('Resumo de proximas designacoes: envio nao confirmado.');
                            console.warn('[ReplacementOrchestrator] Falha ao enviar resumo para novo pub:', sumErr);
                        }
                    }
                } else {
                    report.newDefinitelyNotSent = true;
                    if (recoverySource) await recordKnownUnsentReplacement(recoverySource, recoverySource, "new", newPub.phone, Boolean(deliveryMode.isManual));
                    report.errors.push(`Cartão S-89 vazio/não gerado para novo (${newPub.name})`);
                }
            } catch (errNew: any) {
                if (!transportStarted) {
                    report.newDefinitelyNotSent = true;
                    if (recoverySource) await recordKnownUnsentReplacement(recoverySource, recoverySource, 'new', newPub.phone, Boolean(deliveryMode.isManual));
                }
                if (transportStarted && recoverySource) await recordKnownUnsentReplacement(recoverySource, recoverySource, 'new', newPub.phone, Boolean(deliveryMode.isManual), false);
                console.error('[ReplacementOrchestrator] Erro novo pub:', errNew);
                report.errors.push(`Erro S-89 novo (${newPub.name}): ${errNew?.message || String(errNew)}`);
            }
        }

        // C. Notificar o Parceiro
        if (options.notifyPartner && partnerPart && !partnerPub?.phone) {
            report.partnerAttempted = true;
            report.errors.push("Parceiro sem telefone confirmado.");
        }
        if (options.notifyPartner && partnerPub?.phone && newPub) {
            report.partnerAttempted = true;
            let transportStarted = false;
            try {
                console.log(`[ReplacementOrchestrator] Avisando parceiro ${partnerPub.name}`);
                const partnerPartObjForPdf = partnerPart || part;
                const pdfBase64Partner = await s89Provider(partnerPartObjForPdf, publishers, isStudent, titularPartForPdf, assistantNameForPdf);
                if (pdfBase64Partner) {
                    const partnerPartObjForMsg = partnerPart || part;
                    const { content: baseMsgPartner, availabilityUrl: partnerAvailabilityUrl, canInvertTitularToHelper: partnerCanInvert } = await communicationService.prepareS89Message(
                        { ...partnerPartObjForMsg, resolvedPublisherName: partnerPub.name },
                        publishers,
                        [], // Força a buscar no DB sem engatilhar o texto de substituição
                        { isSubstitution: false }
                    );

                    const finalMsgPartner = replacementNoticeContent("partner", isAjudante, baseMsgPartner, partnerPartObjForMsg.status === "DESIGNADA");

                    if (deliveryMode.revalidate && !await deliveryMode.revalidate()) { report.errors.push("Evento mudou antes do transporte."); return report; }
                    transportStarted = true;
                    const partnerRes = await zapiSimplifiedDispatchService.dispatchS89({
                        partId: partnerPart?.id || part.id,
                        phone: partnerPub.phone,
                        content: finalMsgPartner,
                        imageBase64: pdfBase64Partner,
                        partInfo: {
                            tipo_parte: partnerPartObjForMsg.tipoParte,
                            titulo_parte: partnerPartObjForMsg.tituloParte,
                            descricao_parte: partnerPartObjForMsg.descricaoParte,
                            funcao: partnerPartObjForMsg.funcao,
                            has_assistant: true,
                            assistant_name: newPub.name,
                            secao: partnerPartObjForMsg.section,
                        },
                        availabilityUrl: partnerAvailabilityUrl,
                        publisherId: partnerPub.id,
                        options: { canInvertTitularToHelper: partnerCanInvert, strictRecovery: deliveryMode.recovery, alreadyConfirmed: partnerPartObjForMsg.status === "DESIGNADA" },
                    });
                    report.partnerDefinitelyNotSent = partnerRes?.definitelyNotSent === true;

                    report.partnerNotified = Boolean(partnerRes?.success && (deliveryMode.recovery ? partnerRes.completeDelivery === true : partnerRes.completeDelivery !== false));
                    if (!report.partnerNotified && recoverySource && recoveryPartner) await recordKnownUnsentReplacement(recoverySource, recoveryPartner, "partner", partnerPub.phone, Boolean(deliveryMode.isManual), report.partnerDefinitelyNotSent);
                    if (report.partnerNotified && partnerRes?.messageId && partnerPart) await logReplacementCard(partnerPart, partnerPub, finalMsgPartner, "partner", partnerRes.messageId, isStudent);
                    if (!report.partnerNotified) {
                        report.errors.push(`Falha Z-API parceiro (${partnerPub.name}): ${partnerRes?.error || 'erro desconhecido'}`);
                    }
                } else {
                    report.partnerDefinitelyNotSent = true;
                    if (recoverySource && recoveryPartner) await recordKnownUnsentReplacement(recoverySource, recoveryPartner, "partner", partnerPub.phone, Boolean(deliveryMode.isManual));
                    report.errors.push(`Cartão S-89 vazio/não gerado para parceiro (${partnerPub.name})`);
                }
            } catch (errPart: any) {
                if (!transportStarted) {
                    report.partnerDefinitelyNotSent = true;
                    if (recoverySource && recoveryPartner) await recordKnownUnsentReplacement(recoverySource, recoveryPartner, 'partner', partnerPub.phone, Boolean(deliveryMode.isManual));
                }
                if (transportStarted && recoverySource && recoveryPartner) await recordKnownUnsentReplacement(recoverySource, recoveryPartner, 'partner', partnerPub.phone, Boolean(deliveryMode.isManual), false);
                console.error('[ReplacementOrchestrator] Erro parceiro:', errPart);
                report.errors.push(`Erro S-89 parceiro (${partnerPub.name}): ${errPart?.message || String(errPart)}`);
            }
        }

        return report;
    }
};
