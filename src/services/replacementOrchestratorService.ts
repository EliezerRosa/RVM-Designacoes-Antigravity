import type { WorkbookPart, Publisher } from '../types';
import { reassignParts, type HighVisibilityRelaxationAlert } from './reassignmentService';
import { zapiOrchestrator } from './zapiOrchestrator';
import { communicationService } from './communicationService';
import { supabase } from '../lib/supabase';
import { loadLastRefusedNameForPart } from './refusalMemoryService';
import { loadMeetingScheduleBundle, resolveMidweekMeetingInfo } from './meetingScheduleService';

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

export function isLeadershipAuthorizedReassignment(reason?: string | null): boolean {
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
    hadRefusal?: boolean | null
): boolean {
    const raw = String(reason || '').toLowerCase();
    // Se um líder já clicou "Sim, trocar agora", libera a substituição
    if (isLeadershipAuthorizedReassignment(raw)) {
        return false;
    }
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
export function isHeldForManualLeadershipDecision(reason?: string | null): boolean {
    const raw = String(reason || '').toLowerCase();
    return (
        raw.includes('aguardando confirmação da liderança') ||
        raw.includes('aguardando confirmacao da lideranca') ||
        raw.includes('decisão manual escolhida') ||
        raw.includes('decisao manual escolhida')
    );
}

function isServiceCommitteeOrRvmLeader(pub: Publisher): boolean {
    const funcao = pub.funcao || '';
    const funcaoLower = funcao.toLowerCase();
    const roles = new Set<string>(pub.canonicalProfile?.congregationRoles || []);
    const isSrvm = funcao.includes('Superintendente da Reunião Vida e Ministério') || roles.has('rvm_overseer') || roles.has('rvm_assistant');
    const isCca = funcaoLower.includes('coordenador do corpo') || roles.has('cca');
    const isSec = funcaoLower.includes('secretário') || funcaoLower.includes('secretario') || roles.has('secretary');
    const isSs = funcaoLower.includes('superintendente de serviço') || funcaoLower.includes('superintendente de servico') || roles.has('service_overseer');
    return isSrvm || isCca || isSec || isSs;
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
            .select('needs_reassignment, status, status_changed_at, reassignment_marked_at, reassignment_reason, is_chairman_derived, had_refusal')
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
            !isLeadershipAuthorizedReassignment(freshPart.reassignment_reason)
        ) {
            const changedMs = new Date(freshPart.status_changed_at).getTime();
            const markedMs = new Date(freshPart.reassignment_marked_at).getTime();
            if (!Number.isNaN(changedMs) && !Number.isNaN(markedMs) && changedMs > markedMs) {
                console.log(`[ReplacementOrchestrator] Abortando: A parte ${partId} foi confirmada (DESIGNADA) após a marcação de substituição.`);
                await supabase.from('workbook_parts').update({ needs_reassignment: false }).eq('id', partId);
                return { success: false, reason: 'Parte confirmada após a marcação de substituição.' };
            }
        }

        const partPreCheck = parts.find(p => p.id === partId);
        const preOldName = partPreCheck?.resolvedPublisherName || partPreCheck?.rawPublisherName || '';
        const preOldPub = partPreCheck
            ? findPublisherByNameOrId(publishers, [preOldName], partPreCheck.resolvedPublisherId)
            : undefined;

        if (isHeldForManualLeadershipDecision(freshPart.reassignment_reason)) {
            console.log(`[ReplacementOrchestrator] Abortando auto-troca: parte ${partId} reservada para decisão manual da liderança.`);
            return { success: false, reason: 'Aguardando decisão manual da liderança.' };
        }

        // Regra pastoral: publicador excluído/removido NUNCA sofre troca automática;
        // solicita decisão manual com botões Sim/Não para CS + SRVM + Admin.
        if (isExcludedPublisherReassignment(freshPart.reassignment_reason, preOldPub, freshPart.had_refusal)) {
            console.log(`[ReplacementOrchestrator] Publicador excluído em ${partId}: abortando troca automática e enviando decisão Sim/Não para CS + SRVM + Admin.`);
            if (partPreCheck) {
                await this.requestDecisionForExcludedPublisher(partPreCheck, preOldName || 'Publicador', publishers);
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
            reassignment_marked_at: null
        }).eq('id', partId);

        const updatedPart: WorkbookPart = { ...part, resolvedPublisherId: newPubId, resolvedPublisherName: publishers.find(p => p.id === newPubId)?.name || '', isSubstitution: true, substitutedPublisherName: oldPublisherName || undefined };

        // Proteção pastoral: nunca enviar WhatsApp automático para publicador inativo/removido (isServing === false)
        const oldPubRecord = findPublisherByNameOrId(publishers, [oldPublisherName], part.resolvedPublisherId);
        const shouldNotifyOld = !oldPubRecord || oldPubRecord.isServing !== false;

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
        await this.alertLeadershipAboutReplacement(
            updatedPart,
            oldPublisherName,
            updatedPart.resolvedPublisherName || '',
            publishers,
            false,
            deliveryReport,
            triggerReason,
            highVisibilityAlert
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

        return { success: true };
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

        if (options.pauseOldPublisher) {
            const oldPub = findPublisherByNameOrId(publishers, [oldPublisherName, part.substitutedPublisherName], oldPublisherId);
            if (oldPub) {
                console.log(`[ReplacementOrchestrator] Pausando publicador antigo ${oldPub.name}...`);
                const pauseReasonToSave = options.pauseReason || 'Substituição Manual RVM (Ausência reportada)';
                
                const { data: dbPub } = await supabase.from('publishers').select('data').eq('id', oldPub.id).single();
                if (dbPub && dbPub.data) {
                    const newData = { ...dbPub.data, isIndefinitelyPaused: true, indefinitePauseReason: pauseReasonToSave };
                    await supabase.from('publishers').update({ data: newData }).eq('id', oldPub.id);
                }
            }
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
            oldPublisherId
        );

        // Alertar liderança sobre o resultado real da substituição manual
        await this.alertLeadershipAboutReplacement(
            updatedPart,
            oldPublisherName,
            newPublisherName,
            publishers,
            true,
            deliveryReport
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

        return { success: true };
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
            needs_reassignment: false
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
     * Fluxo exclusivo para quando um publicador com parte futura é excluído do cadastro:
     * envia mensagem limpa com botões Sim/Não via WhatsApp para CS (CCA + Secretário + SS) + SRVM (+ Ajd) + Admin.
     */
    async requestDecisionForExcludedPublisher(
        part: WorkbookPart,
        excludedPublisherName: string,
        publishers: Publisher[],
        options?: { skipIdempotencyCheck?: boolean }
    ): Promise<{ sentCount: number; recipients: string[] }> {
        const recipients: string[] = [];
        try {
            // Idempotência: evita reenviar o mesmo pedido para a mesma parte
            if (!options?.skipIdempotencyCheck) {
                const { data: existing } = await supabase
                    .from('zapi_dispatch_log')
                    .select('id')
                    .eq('part_id', part.id)
                    .eq('dispatch_type', 'ALERTA_EXCLUSAO_DECISAO')
                    .eq('status', 'SUCCESS')
                    .limit(1);
                if (existing && existing.length > 0) {
                    return { sentCount: 0, recipients: [] };
                }
            }

            const targetPhones = new Set<string>(await zapiOrchestrator.getAdminPhones());
            for (const pub of publishers) {
                if (!pub.phone) continue;
                if (isServiceCommitteeOrRvmLeader(pub)) {
                    targetPhones.add(pub.phone);
                }
            }

            const dateLabel = await resolveHumanMeetingDateLabel(part.weekId, part.date);
            const partLabel = part.tituloParte || part.tipoParte || 'Designação';
            const message =
                `⚠️ *Atenção — Publicador Excluído com Designação Futura*\n\n` +
                `👤 *Designado anterior:* ${excludedPublisherName}\n` +
                `📖 *Parte:* ${partLabel}\n` +
                `📅 *Reunião:* ${dateLabel}\n\n` +
                `Por se tratar de exclusão do cadastro, a substituição automática não foi acionada.\n\n` +
                `Deseja acionar a substituição agora ou prefere decidir manualmente?`;

            const buttonActions: Array<{ id: string; type: 'REPLY'; label: string }> = [
                { id: `TROCAR_EXCLUIDO_SIM:${part.id}`, type: 'REPLY', label: '✅ Sim, trocar agora' },
                { id: `TROCAR_EXCLUIDO_NAO:${part.id}`, type: 'REPLY', label: '❌ Não (decidir manual)' },
            ];

            let sentCount = 0;
            for (const phone of targetPhones) {
                if (!phone) continue;
                let res = await zapiOrchestrator.sendButtonActionsDirect(phone, message, buttonActions);
                if (!res.success) {
                    res = await zapiOrchestrator.sendButtonListDirect(
                        phone,
                        message,
                        buttonActions.map(b => ({ id: b.id, label: b.label }))
                    );
                }
                if (!res.success) {
                    res = await zapiOrchestrator.sendTextDirect(phone, message);
                }
                await zapiOrchestrator.logDispatch(
                    part.id,
                    'ALERTA_EXCLUSAO_DECISAO',
                    phone,
                    res.success ? 'SUCCESS' : `ERROR: ${res.error || 'send_failed'}`,
                    res.messageId || null
                );
                if (res.success) {
                    sentCount++;
                    recipients.push(phone);
                }
            }

            return { sentCount, recipients };
        } catch (err) {
            console.error('[ReplacementOrchestrator] Erro ao enviar pedido de decisão para publicador excluído:', err);
            return { sentCount: 0, recipients };
        }
    },

    async executeHumanFallbackAlert(partId: string, parts: WorkbookPart[], publishers: Publisher[]) {
        const part = parts.find(p => p.id === partId);
        if (!part) return;

        const dateLabel = await resolveHumanMeetingDateLabel(part.weekId, part.date);
        const partLabel = part.tituloParte || part.tipoParte || 'Designação';

        // Notificar Admin e liderança RVM (linguagem 100% humana, sem jargão técnico)
        const adminPhones = await zapiOrchestrator.getAdminPhones();
        const fallbackMsg =
            `⚠️ *Substituição Manual Necessária*\n\n` +
            `A parte *${partLabel}* da reunião de *${dateLabel}* precisa de um substituto, mas não foi encontrado um candidato disponível dentro das regras normais de rotação.\n\n` +
            `Por favor, acesse o painel de designações para escolher um substituto manualmente.`;

        for (const phone of adminPhones) {
            if (phone) {
                const res = await zapiOrchestrator.sendTextDirect(phone, fallbackMsg);
                await zapiOrchestrator.logDispatch(
                    part.id,
                    'FALLBACK_ADMIN',
                    phone,
                    res.success ? 'SUCCESS' : `ERROR: ${res.error || 'send_failed'}`,
                    res.messageId || null
                );
            }
        }

        // Avisar o parceiro também
        const partnerPub = this.findPartner(part, parts, publishers);
        if (partnerPub && partnerPub.phone) {
            const partnerMsg =
                `⚠️ *Aviso sobre sua Designação*\n\n` +
                `Olá, ${partnerPub.name}. Quem faria a parte *${partLabel}* com você na reunião de *${dateLabel}* teve um imprevisto e precisou ser substituído(a).\n\n` +
                `Os irmãos responsáveis já foram avisados para definir um novo parceiro(a). Assim que for definido, enviaremos a atualização. 🙏`;
            const res = await zapiOrchestrator.sendTextDirect(partnerPub.phone, partnerMsg);
            await zapiOrchestrator.logDispatch(
                part.id,
                'FALLBACK_PARCEIRO',
                partnerPub.phone,
                res.success ? 'SUCCESS' : `ERROR: ${res.error || 'send_failed'}`,
                res.messageId || null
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
        highVisibilityAlert?: HighVisibilityRelaxationAlert
    ) {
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

            const hasFailures = Boolean(
                delivery && (
                    (delivery.oldAttempted && !delivery.oldNotified) ||
                    (delivery.newAttempted && !delivery.newNotified) ||
                    (delivery.partnerAttempted && !delivery.partnerNotified)
                )
            );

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
                    notificationSummary = lines.join('\n');
                } else if (!delivery.oldAttempted && !delivery.newAttempted && !delivery.partnerAttempted) {
                    notificationSummary = 'Nenhum aviso de WhatsApp foi enviado (não solicitado ou telefone ausente).';
                } else if (delivery.partnerAttempted && delivery.partnerNotified) {
                    notificationSummary = 'Todos os envolvidos (anterior, novo e parceiro) já foram avisados pelo WhatsApp.';
                }
            }
            
            const cleanReason = sanitizeHumanReason(triggerReason);
            const reasonLine = cleanReason ? `\nMotivo: ${cleanReason}` : '';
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

            const dateLabel = await resolveHumanMeetingDateLabel(part.weekId, part.date);
            const successMsg = `${header}\n\nA parte *${part.tituloParte || part.tipoParte}* (${dateLabel}) foi ${adv} transferida de *${oldPublisherName}* para *${newPublisherName}*.${reasonLine}${hvBlock}\n\n${notificationSummary}`;
            
            for (const phone of targetPhones) {
                const sendRes = await zapiOrchestrator.sendTextDirect(phone, successMsg);
                // Registra no Log Técnico (incluindo eventual erro bruto de entrega — nunca enviado no WhatsApp)
                const techError = delivery?.errors?.length ? ` | delivery_err=${delivery.errors[0].slice(0, 140)}` : '';
                const statusLog = sendRes.success
                    ? (hasFailures ? `SUCCESS_WITH_DELIVERY_WARNINGS${techError}` : 'SUCCESS')
                    : `ERROR: ${sendRes.error || 'send_failed'}${techError}`;
                try {
                    await zapiOrchestrator.logDispatch(
                        part.id || null,
                        'ALERTA_LIDERANCA_SUBSTITUICAO',
                        phone,
                        statusLog,
                        sendRes.messageId || null
                    );
                } catch {
                    // não-bloqueante em testes unitários sem DB
                }
            }
        } catch (alertErr) {
            console.error('[ReplacementOrchestrator] Erro ao alertar liderança sobre sucesso de substituição:', alertErr);
        }
    },

    findPartnerPart(part: WorkbookPart, parts: WorkbookPart[]): WorkbookPart | undefined {
        const partNumMatch = (part.tituloParte || part.tipoParte || '').match(/^(\d+)/);
        const partNum = partNumMatch ? partNumMatch[1] : null;
        const partIsSalaB = part.modalidade?.toLowerCase().includes('b') || false;

        const isLeitorEBC = part.tipoParte?.toLowerCase().includes('leitor') && part.tipoParte?.toLowerCase().includes('ebc');
        const isDirigenteEBC = part.tipoParte?.toLowerCase().includes('dirigente') && part.tipoParte?.toLowerCase().includes('ebc');

        return parts.find(p => {
            if (p.weekId !== part.weekId || p.id === part.id) return false;
            if (!p.resolvedPublisherName && !p.rawPublisherName && !p.resolvedPublisherId) return false;

            const otherNumMatch = (p.tituloParte || p.tipoParte || '').match(/^(\d+)/);
            const otherNum = otherNumMatch ? otherNumMatch[1] : null;
            const pIsSalaB = p.modalidade?.toLowerCase().includes('b') || false;

            if (partNum && otherNum) {
                if (partNum === otherNum) {
                    return p.funcao !== part.funcao && pIsSalaB === partIsSalaB;
                }
                return false;
            }

            const pIsLeitorEBC = p.tipoParte?.toLowerCase().includes('leitor') && p.tipoParte?.toLowerCase().includes('ebc');
            const pIsDirigenteEBC = p.tipoParte?.toLowerCase().includes('dirigente') && p.tipoParte?.toLowerCase().includes('ebc');
            if (isLeitorEBC && pIsDirigenteEBC) return true;
            if (isDirigenteEBC && pIsLeitorEBC) return true;

            return p.tipoParte === part.tipoParte && p.funcao !== part.funcao && pIsSalaB === partIsSalaB;
        });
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

    async executeNotificationPipeline(
        part: WorkbookPart,
        oldPublisherName: string,
        publishers: Publisher[],
        parts: WorkbookPart[],
        options: ReplacementOptions,
        s89Provider: S89Provider,
        oldPublisherId?: string | null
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
        if (options.notifyNew && newPub?.phone) {
            report.newAttempted = true;
            try {
                console.log(`[ReplacementOrchestrator] Avisando novo publicador ${newPub.name}`);
                const pdfBase64 = await s89Provider(part, publishers, isStudent, titularPartForPdf, assistantNameForPdf);
                if (pdfBase64) {
                    const { content: baseMsg, availabilityUrl } = await communicationService.prepareS89Message(
                        { ...part, resolvedPublisherName: newPub.name },
                        publishers,
                        weekParts,
                        { isSubstitution: true }
                    );

                    const finalMsg = `⚠️ *AVISO IMPORTANTE: SUBSTITUIÇÃO DE DESIGNAÇÃO!*\n_Você foi designado(a) para cobrir a parte de outro publicador._\n\n` + baseMsg;

                    const sendRes = await zapiOrchestrator.sendS89Direct(
                        part.id,
                        newPub.phone,
                        finalMsg,
                        pdfBase64,
                        undefined,
                        availabilityUrl,
                        newPub.id
                    );
                    report.newNotified = Boolean(sendRes?.success);
                    if (!sendRes?.success) {
                        report.errors.push(`Falha Z-API novo (${newPub.name}): ${sendRes?.error || 'erro desconhecido'}`);
                    }

                    // Disparo desacoplado do resumo de próximas designações para o novo publicador
                    try {
                        await zapiOrchestrator.dispatchUpcomingAssignmentsSummary(newPub.id, newPub.phone, { publishers });
                    } catch (sumErr) {
                        console.warn('[ReplacementOrchestrator] Falha ao enviar resumo para novo pub:', sumErr);
                    }
                } else {
                    report.errors.push(`Cartão S-89 vazio/não gerado para novo (${newPub.name})`);
                }
            } catch (errNew: any) {
                console.error('[ReplacementOrchestrator] Erro novo pub:', errNew);
                report.errors.push(`Erro S-89 novo (${newPub.name}): ${errNew?.message || String(errNew)}`);
            }
        }

        // C. Notificar o Parceiro
        if (options.notifyPartner && partnerPub?.phone && newPub) {
            report.partnerAttempted = true;
            try {
                console.log(`[ReplacementOrchestrator] Avisando parceiro ${partnerPub.name}`);
                const partnerPartObjForPdf = partnerPart || part;
                const pdfBase64Partner = await s89Provider(partnerPartObjForPdf, publishers, isStudent, titularPartForPdf, assistantNameForPdf);
                if (pdfBase64Partner) {
                    const partnerPartObjForMsg = partnerPart || part;
                    const { content: baseMsgPartner, availabilityUrl: partnerAvailabilityUrl } = await communicationService.prepareS89Message(
                        { ...partnerPartObjForMsg, resolvedPublisherName: partnerPub.name },
                        publishers,
                        [], // Força a buscar no DB sem engatilhar o texto de substituição
                        { isSubstitution: false }
                    );

                    const rolePartnerChanged = isAjudante ? 'Ajudante' : 'Titular';
                    const finalMsgPartner = `⚠️ *AVISO IMPORTANTE: MUDANÇA DE PARCEIRO(A)!*\n_Houve uma substituição e o seu ${rolePartnerChanged} para esta parte mudou._\n\n` + baseMsgPartner;

                    const partnerRes = await zapiOrchestrator.sendS89Direct(
                        partnerPart?.id || part.id,
                        partnerPub.phone,
                        finalMsgPartner,
                        pdfBase64Partner,
                        undefined,
                        partnerAvailabilityUrl,
                        partnerPub.id
                    );
                    report.partnerNotified = Boolean(partnerRes?.success);
                    if (!partnerRes?.success) {
                        report.errors.push(`Falha Z-API parceiro (${partnerPub.name}): ${partnerRes?.error || 'erro desconhecido'}`);
                    }
                } else {
                    report.errors.push(`Cartão S-89 vazio/não gerado para parceiro (${partnerPub.name})`);
                }
            } catch (errPart: any) {
                console.error('[ReplacementOrchestrator] Erro parceiro:', errPart);
                report.errors.push(`Erro S-89 parceiro (${partnerPub.name}): ${errPart?.message || String(errPart)}`);
            }
        }

        return report;
    }
};
