import { supabase } from '../lib/supabase';
import type { WorkbookPart, Publisher } from '../types';
import { generateWhatsAppMessage } from './s89Generator';
import { getModalidadeFromTipo } from '../constants/mappings';
import { EnumFuncao, EnumModalidade } from '../types';
import { checkEligibility, resolveEffectiveModalidadeForS38, type EligibilityContext } from './eligibilityService';
import { loadCompletedParticipations } from './historyAdapter';
import { EVENT_TEMPLATES } from './specialEventService';
import { getRankedEligibleForPart } from './rankedEligibleService';
import { loadRefusedNamesForWeek } from './refusalMemoryService';
import { getAppBaseUrl } from '../utils/appUrl';
import { workbookQueryService } from './workbookQueryService';
import { publisherDirectoryService } from './publisherDirectoryService';
import { specialEventQueryService } from './specialEventQueryService';
import { api } from './api';

export type NotificationType = 'S140' | 'S89' | 'ANNOUNCEMENT' | 'INDIVIDUAL';
export type NotificationStatus = 'PREPARED' | 'SENT' | 'FAILED';

export interface NotificationRecord {
    id?: string;
    created_at?: string;
    type: NotificationType;
    recipient_name: string;
    recipient_phone?: string;
    title?: string;
    content: string;
    status: NotificationStatus;
    metadata: any;
    action_url?: string;
}

export interface ActivityLogEntry {
    id: string;
    created_at: string;
    type: 'CONFIRMATION' | 'REFUSAL' | 'NOTIFICATION_SENT';
    part_id?: string;
    publisher_name?: string;
    details?: string;
    status?: string;
}

interface ConfirmationTokenResult {
    success?: boolean;
    token?: string;
    expires_at?: string;
    error?: string;
}

function getPortalBaseUrl(): string {
    return getAppBaseUrl();
}

function getRealPartId(partId: string): string {
    return partId.replace(/-(titular|ajudante)$/, '');
}

import { resolveEffectiveMidweekDow } from './meetingScheduleService';

function normalizeMeetingDayOfWeek(value?: number): number {
    if (typeof value === 'number' && value >= 0 && value <= 6) return value;
    return 4;
}

async function resolveMeetingDayOfWeek(weekId?: string, providedValue?: number): Promise<number> {
    return resolveEffectiveMidweekDow(weekId, providedValue);
}

/**
 * Resolve o nome do publicador de uma parte.
 * Fonte de verdade: resolvedPublisherId → lookup em publishers.
 * Fallback: resolvedPublisherName → rawPublisherName.
 */
function resolvePartPublisherName(part: WorkbookPart, publishers: Publisher[]): string {
    if (part.resolvedPublisherId) {
        const pub = publishers.find(p => String(p.id) === String(part.resolvedPublisherId));
        if (pub?.name) return pub.name;
    }
    if (part.resolvedPublisherName) return part.resolvedPublisherName;
    return part.rawPublisherName || '';
}

function findSrvmPublisher(publishers: Publisher[]): Publisher | undefined {
    return (
        publishers.find(p => (p.canonicalProfile?.roles || []).includes('rvm_overseer')) ||
        publishers.find(p => p.funcao === 'Superintendente da Reunião Vida e Ministério') ||
        publishers.find(p => p.name === 'Edmardo Queiroz' || p.name.includes('Edmardo'))
    );
}

function uniqueNonEmptyLines(values: Array<string | undefined>): string[] {
    const seen = new Set<string>();
    const result: string[] = [];

    for (const value of values) {
        const normalized = value?.trim();
        if (!normalized) continue;
        if (seen.has(normalized)) continue;
        seen.add(normalized);
        result.push(normalized);
    }

    return result;
}

async function ensureSupabaseSessionReady(): Promise<boolean> {
    const { data, error } = await supabase.auth.getSession();

    if (error) {
        console.error('[communicationService] Erro ao obter sessão atual:', error);
        return false;
    }

    const session = data.session;
    if (!session) {
        return false;
    }

    const expiresAtMs = session.expires_at ? session.expires_at * 1000 : 0;
    const needsRefresh = expiresAtMs > 0 && expiresAtMs <= Date.now() + 60_000;

    if (!needsRefresh) {
        return true;
    }

    const { data: refreshedData, error: refreshError } = await supabase.auth.refreshSession();

    if (refreshError) {
        console.error('[communicationService] Erro ao atualizar sessão antes de gerar link:', refreshError);
        return false;
    }

    return Boolean(refreshedData.session);
}

export const communicationService = {
    /**
     * Espelha envios efetivados (S-89 ou S-140) no Log Canônico (zapi_dispatch_log).
     */
    async mirrorSentNotificationToCanonicalLog(record: NotificationRecord): Promise<void> {
        if (record.status !== 'SENT' || (record.type !== 'S89' && record.type !== 'S140')) {
            return;
        }

        const dispatchType = record.type === 'S89' ? 'PUBLICACAO_S89' : 'PUBLICACAO_S140';
        const messageIdRaw = record.metadata?.messageId ? String(record.metadata.messageId) : '';
        const isManual = !messageIdRaw || messageIdRaw.startsWith('MANUAL');

        try {
            await supabase.from('zapi_dispatch_log').insert({
                part_id: record.metadata?.partId || null,
                dispatch_type: dispatchType,
                recipient_phone: record.recipient_phone || '',
                status: isManual ? 'SUCCESS_MANUAL' : 'SUCCESS',
                message_id: messageIdRaw || 'MANUAL_WHATSAPP',
                publisher_id: record.metadata?.publisherId || null,
            });
        } catch (syncErr) {
            console.warn('[communicationService] Falha não impeditiva ao espelhar no log canônico:', syncErr);
        }
    },

    /**
     * Registra uma nova mensagem no banco
     */
    async logNotification(record: NotificationRecord): Promise<NotificationRecord> {
        const { data, error } = await supabase
            .from('notifications')
            .insert(record)
            .select()
            .single();

        if (error) {
            console.error('[communicationService] Erro ao logar notificação:', error);
            throw error;
        }

        // Sincronização Automática com o Log Canônico (zapi_dispatch_log)
        // Apenas para envios efetivados (status === 'SENT') de S-89 ou S-140.
        await this.mirrorSentNotificationToCanonicalLog(record);

        // Logar também no feed de atividades
        await this.logActivity({
            type: 'NOTIFICATION_SENT',
            publisher_name: record.recipient_name,
            details: record.title || record.type,
            status: record.status
        });

        return data;
    },

    /**
     * Atualiza um registro existente.
     * Quando transita para SENT (ex.: botão Enviar na CommunicationTab), espelha no
     * log canônico (zapi_dispatch_log) de forma idempotente (evitando duplicidade em reenvio).
     */
    async updateNotification(id: string, updates: Partial<NotificationRecord>): Promise<NotificationRecord> {
        let previousStatus: NotificationStatus | undefined;
        if (updates.status === 'SENT') {
            try {
                const { data: existing } = await supabase
                    .from('notifications')
                    .select('status')
                    .eq('id', id)
                    .maybeSingle();
                previousStatus = existing?.status as NotificationStatus | undefined;
            } catch (readErr) {
                console.warn('[communicationService] Não foi possível ler status prévio da notificação:', readErr);
            }
        }

        const { data, error } = await supabase
            .from('notifications')
            .update(updates)
            .eq('id', id)
            .select()
            .single();

        if (error) {
            console.error('[communicationService] Erro ao atualizar notificação:', error);
            throw error;
        }

        if (updates.status === 'SENT' && previousStatus !== 'SENT' && data) {
            await this.mirrorSentNotificationToCanonicalLog(data as NotificationRecord);
        }

        return data;
    },

    /**
     * Lista o histórico de notificações
     */
    async getHistory(limit = 50): Promise<NotificationRecord[]> {
        const { data, error } = await supabase
            .from('notifications')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(limit);

        if (error) {
            console.error('[communicationService] Erro ao carregar histórico:', error);
            return [];
        }

        return data || [];
    },

    /**
     * Registra um evento no log de atividades
     */
    async logActivity(entry: Omit<ActivityLogEntry, 'id' | 'created_at'>): Promise<void> {
        const { error } = await supabase
            .from('activity_logs')
            .insert(entry);

        if (error) {
            console.error('[communicationService] Erro ao logar atividade:', error);
        }
    },

    /**
     * Busca o log de atividades recente
     */
    async getActivityLog(limit = 40): Promise<ActivityLogEntry[]> {
        const { data, error } = await supabase
            .from('activity_logs')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(limit);

        if (error) {
            console.error('[communicationService] Erro ao carregar log de atividades:', error);
            return [];
        }

        return data || [];
    },

    async createConfirmationPortalLink(partId: string, publisherId: string): Promise<string | null> {
        await ensureSupabaseSessionReady();

        let { data, error } = await supabase.rpc('create_confirmation_portal_token', {
            p_part_id: partId,
            p_publisher_id: publisherId,
        });

        const rpcResult = (data && typeof data === 'object' && !Array.isArray(data)
            ? data
            : {}) as ConfirmationTokenResult;

        if (!error && rpcResult.error === 'not_authenticated') {
            const sessionReady = await ensureSupabaseSessionReady();

            if (sessionReady) {
                const retryResult = await supabase.rpc('create_confirmation_portal_token', {
                    p_part_id: partId,
                    p_publisher_id: publisherId,
                });

                data = retryResult.data;
                error = retryResult.error;
            }
        }

        if (error) {
            console.error('[communicationService] Erro ao criar token do portal:', error);
            return null;
        }

        const result = (data && typeof data === 'object' && !Array.isArray(data)
            ? data
            : {}) as ConfirmationTokenResult;

        if (result.error) {
            console.warn('[communicationService] Token do portal não gerado:', result.error, { partId, publisherId });
        }

        if (!result.success || !result.token) {
            return null;
        }

        const baseUrl = getPortalBaseUrl();
        const params = new URLSearchParams({
            portal: 'confirm',
            partId,
            publisherId,
            token: result.token,
        });
        return `${baseUrl}/?${params.toString()}`;
    },

    /**
     * Gera ou recupera o link seguro do portal de disponibilidade com token pessoal
     * para inclusão nos botões do WhatsApp sem expor URL feia.
     */
    async getOrCreateAvailabilityLink(publisherId: string, publisherName: string): Promise<string | null> {
        try {
            // Carrega de app_settings ou settings
            let tokens: any[] = [];
            const { data: appSetData } = await supabase
                .from('app_settings')
                .select('value')
                .eq('key', 'availability_tokens')
                .maybeSingle();

            if (Array.isArray(appSetData?.value)) {
                tokens = appSetData.value;
            } else {
                const { data: setData } = await supabase
                    .from('settings')
                    .select('value')
                    .eq('key', 'availability_tokens')
                    .maybeSingle();
                if (Array.isArray(setData?.value)) {
                    tokens = setData.value;
                }
            }

            let token = tokens.find((t: any) => t.publisherId === publisherId && t.active);
            if (!token) {
                const arr = new Uint8Array(16);
                crypto.getRandomValues(arr);
                const newToken = Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
                const newEntry = {
                    token: newToken,
                    publisherId,
                    publisherName,
                    createdAt: new Date().toISOString(),
                    active: true,
                };
                tokens.push(newEntry);
                await Promise.all([
                    supabase.from('app_settings').upsert({ key: 'availability_tokens', value: tokens }),
                    supabase.from('settings').upsert({ key: 'availability_tokens', value: tokens }),
                ]);
                token = newEntry;
            }

            const baseUrl = getAppBaseUrl();
            return `${baseUrl}/?portal=availability&token=${token.token}`;
        } catch (err) {
            console.warn('[communicationService] Falha ao gerar link de disponibilidade:', err);
            return null;
        }
    },

    /**
     * Alias canônico para getOrCreateAvailabilityLink
     */
    async getAvailabilityUrl(publisherId: string, publisherName?: string): Promise<string | null> {
        return this.getOrCreateAvailabilityLink(publisherId, publisherName || '');
    },

    /**
     * Prepara a mensagem de S-140 para o Agente
     */
    async prepareS140Message(weekId: string, _parts: WorkbookPart[]): Promise<string> {
        // Encontrar a data da reunião usando o dia configurado para a semana
        const dateParts = weekId.split('-');
        let displayDate = weekId;
        if (dateParts.length === 3) {
            const baseDate = new Date(parseInt(dateParts[0]), parseInt(dateParts[1]) - 1, parseInt(dateParts[2]));
            const meetingDow = await resolveMeetingDayOfWeek(weekId);
            const daysToMeeting = (meetingDow - baseDate.getDay() + 7) % 7;
            const meetingDate = new Date(baseDate);
            meetingDate.setDate(baseDate.getDate() + daysToMeeting);
            displayDate = meetingDate.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
        }

        const hour = new Date().getHours();
        // PT-BR: "dia" é masculino (bom dia), "tarde" e "noite" são femininos (boa tarde/noite)
        const greeting = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';

        let text = `Queridos irmãos, saudações! 👋\n\n`;
        text += `Compartilhamos com alegria a programação da *Reunião Nossa Vida e Ministério Cristão* para a reunião de *${displayDate}*:\n\n`;

        // Add special events notes
        try {
            const events = await specialEventQueryService.getAppliedWeekEvents(weekId);

            if (events && events.length > 0) {
                const eventNotes: string[] = [];

                let noteIndex = 1;
                const superscriptMap: Record<number, string> = {
                    1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹'
                };

                for (const evt of events) {
                    const template = EVENT_TEMPLATES.find((t: any) => t.id === evt.templateId);
                    let eventName = template?.name || evt.theme || 'Evento Especial';
                    if (evt.observation) {
                        eventName += ` (Obs: ${evt.observation})`;
                    }

                    const currentIndex = noteIndex++;
                    const noteChar = superscriptMap[currentIndex] || currentIndex.toString();
                    const notePrefix = `*[Nota *${noteChar}]*`;

                    if (evt.templateId === 'anuncio') {
                        eventNotes.push(`📢 ${notePrefix} *${eventName}*${evt.content ? `: ${evt.content}` : ''}`);
                    } else if (evt.templateId === 'notificacao') {
                        eventNotes.push(`🔔 ${notePrefix} *${eventName}*${evt.content ? `: ${evt.content}` : ''}`);
                    } else {
                        eventNotes.push(`🔸 ${notePrefix} *${eventName}*`);
                    }
                }

                if (eventNotes.length > 0) {
                    text += `⚠️ *Atenção — Alterações nesta semana:*\n`;
                    eventNotes.forEach(note => {
                        text += `${note}\n`;
                    });
                    text += `\n`;
                }
            }
        } catch (err) {
            console.error('[communicationService] Erro ao buscar eventos para S-140:', err);
        }

        // Adicionar bloco de Substituições
        const substParts = _parts.filter(p => p.isSubstitution);
        if (substParts.length > 0) {
            text += `⚠️ *Avisos de Substituição:*\n`;
            substParts.forEach(p => {
                const newPub = p.resolvedPublisherName || p.rawPublisherName || 'N/D';
                const oldPub = p.substitutedPublisherName || 'N/D';
                const partName = p.tituloParte || p.tipoParte || 'N/D';
                const role = p.funcao || 'Titular';
                text += `🔄 Na parte *${partName}*: O irmão *${newPub}* (${role}) assumiu no lugar do irmão *${oldPub}*. O(s) substituto(s) e seus pares foram devidamente notificados.\n`;
            });
            text += `\n`;
        }

        text += `📜 *O programa completo (S-140) segue anexo em imagem.* ⬆️\n\n`;
        text += `_"Que a bondade de Jeová, nosso Deus, esteja sobre nós; faze prosperar o trabalho das nossas mãos. Sim, faze prosperar o trabalho das nossas mãos."_ (Salmo 90:17 — TNM) ✨`;

        return text;
    },

    /**
     * Monta o texto completo de alerta de recusa com sugestões de substituto
     * (Puro, sem side-effects como window.open)
     */
    async buildRefusalAlertMessage(part: WorkbookPart, reason: string): Promise<{ alertMsg: string, srvmPhone: string, bestCandidate: string, srvmName: string }> {
        const publishers = await publisherDirectoryService.loadAllPublishers();
        const history = await loadCompletedParticipations();

        const publisherName = resolvePartPublisherName(part, publishers);

        // 2. Encontrar o Superintendente da Reunião Vida e Ministério (papel canônico primeiro)
        const srvm = findSrvmPublisher(publishers);
        const srvmPhone = srvm?.phone || '';
        const srvmName = srvm?.name || 'Edmardo Queiroz';

        // 3. Buscar todas as partes da semana (contexto do motor: quem já está designado nela)
        const weekParts = await workbookQueryService.getWeekParts(part.weekId);

        // 4. Sugestão de substituto pela FONTE ÚNICA do motor (faixas + gates + ordem lexicográfica),
        //    avaliando a parte como vaga e excluindo quem recusou.
        const partAsVacant: WorkbookPart = { ...part, resolvedPublisherId: undefined, resolvedPublisherName: '', rawPublisherName: '' };
        const weekPartsAsVacant = weekParts.map(wp => wp.id === part.id ? partAsVacant : wp);
        const refusedThisWeek = await loadRefusedNamesForWeek(part.weekId);
        const rankedResult = getRankedEligibleForPart(partAsVacant, weekPartsAsVacant, publishers, history, {
            applyEngineRules: true,
            excludeAssignedInSameWeek: true,
            excludedPublisherNames: [...refusedThisWeek, ...(publisherName ? [publisherName] : [])],
        });
        const bestRanked = rankedResult.eligibleCandidates[0];
        const bestCandidate = bestRanked?.publisher?.name || 'Não encontrado';

        // 5. Buscar parceiro (Titular/Ajudante) da mesma semana
        const partNumMatch = (part.tituloParte || part.tipoParte || '').match(/^(\d+)/);
        const partNum = partNumMatch ? partNumMatch[1] : null;

        const realSelfIdForRefusal = part.id.replace(/-(titular|ajudante)$/i, '');
        const partnerPart = weekParts.find(p => {
            if (p.id === part.id || p.id === realSelfIdForRefusal) return false;
            if (!p.resolvedPublisherName && !p.rawPublisherName && !p.resolvedPublisherId) return false;
            const otherNum = (p.tituloParte || p.tipoParte || '').match(/^(\d+)/)?.[1];
            if (partNum && otherNum && partNum === otherNum) return p.funcao !== part.funcao;
            return p.tipoParte === part.tipoParte && p.funcao !== part.funcao;
        });
        const partnerName = partnerPart ? resolvePartPublisherName(partnerPart, publishers) || null : null;
        const partnerPub = partnerName ? publishers.find(p => p.name.trim() === partnerName.trim()) : null;

        // 5. Calcular data/dia da reunião usando o dia configurado para a semana
        const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
            'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
        const DIAS_PT = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
        let thursdayStr = part.weekDisplay || part.date;
        const dp = part.date?.split('-');
        if (dp && dp.length === 3) {
            const meetingDow = await resolveMeetingDayOfWeek(part.weekId);
            const baseDate = new Date(parseInt(dp[0]), parseInt(dp[1]) - 1, parseInt(dp[2]));
            const daysToMeeting = (meetingDow - baseDate.getDay() + 7) % 7;
            const meetingDate = new Date(baseDate);
            meetingDate.setDate(baseDate.getDate() + daysToMeeting);
            thursdayStr = `${DIAS_PT[meetingDow]}, ${meetingDate.getDate()} de ${MESES[meetingDate.getMonth()]} de ${meetingDate.getFullYear()}`;
        }

        // 6. Montar mensagem de alerta com clareza contextual
        const pubGender = publishers.find(p => p.name.trim() === publisherName.trim())?.gender;
        const pubLabel = pubGender === 'sister' ? `A irmã *${publisherName}*` : `O irmão *${publisherName}*`;
        const localStr = part.modalidade?.toLowerCase().includes('b') ? 'Sala auxiliar B' : 'Salão Principal';

        let alertMsg = `📢 *Aviso de Recusa de Designação — Reunião Vida e Ministério*\n\n`;
        alertMsg += `${pubLabel} informou que *não poderá* realizar a designação abaixo:\n\n`;
        alertMsg += `📖 *Parte:* ${part.tipoParte}\n`;
        if (part.tituloParte) alertMsg += `🎯 *Tema:* ${part.tituloParte}\n`;
        alertMsg += `📅 *Data da reunião:* ${thursdayStr}\n`;
        alertMsg += `🏛️ *Local:* ${localStr}\n`;
        alertMsg += `❌ *Motivo informado:* ${reason || 'Não informado'}\n\n`;

        if (partnerName) {
            const partnerRole = partnerPart?.funcao === 'Ajudante' ? 'Ajudante' : 'Titular';
            alertMsg += `👥 *${partnerRole} da mesma parte:* ${partnerName}`;
            if (partnerPub?.phone) alertMsg += ` (${partnerPub.phone})`;
            alertMsg += `\n\n`;
        }

        alertMsg += `──────────────────\n`;
        let candidateStr = bestCandidate;
        if (bestRanked?.publisher?.phone) {
            candidateStr += ` (${bestRanked.publisher.phone})`;
        }
        alertMsg += `💡 *Sugestão de substituto:* ${candidateStr}\n`;
        alertMsg += `──────────────────\n\n`;

        const baseUrl = getAppBaseUrl();

        alertMsg += `👉 *Designar substituto:* ${baseUrl}/?action=focus_part&partId=${part.id}\n\n`;
        alertMsg += `👤 *Superintendente da Reunião:* ${srvmName} (${srvmPhone})`;

        return { alertMsg, srvmPhone, bestCandidate, srvmName };
    },

    /**
     * Notifica o superintendente da RVM sobre uma recusa e sugere substitutos (legado - modo UI)
     */
    async notifyOverseerOfRefusal(part: WorkbookPart, reason: string): Promise<void> {
        console.log('[communicationService] Notificando superintendente da recusa...');
        const result = await this.buildRefusalAlertMessage(part, reason);

        // Abrir WhatsApp para o Ancião (somente ambiente Web/Navegador)
        if (typeof window !== 'undefined') {
            const url = this.generateWhatsAppUrl(result.srvmPhone, result.alertMsg);
            window.open(url, '_blank');
        }
    },

    /**
     * Prepara a mensagem S-89 individual
     * Inclui contexto de excepcionalidades (eventos especiais) quando aplicável
     */
    async prepareS89Message(part: WorkbookPart, publishers: Publisher[], allWeekParts: WorkbookPart[] = [], options: { isSubstitution?: boolean, meetingDayOfWeek?: number, isZApiFlow?: boolean, includeConfirmationLink?: boolean } = {}): Promise<{ content: string, phone?: string, availabilityUrl?: string, confirmationUrl?: string, canInvertTitularToHelper?: boolean, invertPartnerName?: string }> {
        const publisherName = resolvePartPublisherName(part, publishers).trim();
        const pub =
            (part.resolvedPublisherId ? publishers.find(p => String(p.id) === String(part.resolvedPublisherId)) : undefined) ||
            publishers.find(p => p.name.trim() === publisherName);
        const recipientGender = pub?.gender || 'brother';
        const publisherId = part.resolvedPublisherId || pub?.id;
        const meetingDayOfWeek = await resolveMeetingDayOfWeek(part.weekId, options.meetingDayOfWeek);

        // Verificar se a parte foi CANCELADA por evento
        if (part.status === 'CANCELADA' && (part as any).affectedByEventId) {
            const greeting = recipientGender === 'sister' ? 'Prezada irmã' : 'Prezado irmão';
            const dateParts = (part.date || part.weekId || '').split('-');
            let meetingDateDisplay = part.date || part.weekId || '';
            if (dateParts.length === 3) {
                const baseDate = new Date(parseInt(dateParts[0], 10), parseInt(dateParts[1], 10) - 1, parseInt(dateParts[2], 10));
                const dayOfWeek = baseDate.getDay();
                const daysToTarget = (meetingDayOfWeek - dayOfWeek + 7) % 7;
                const targetDate = new Date(baseDate);
                targetDate.setDate(baseDate.getDate() + daysToTarget);
                const MESES_LOCAL = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
                const DIAS_LOCAL = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
                meetingDateDisplay = `${DIAS_LOCAL[meetingDayOfWeek]}, ${targetDate.getDate()} de ${MESES_LOCAL[targetDate.getMonth()]} de ${targetDate.getFullYear()}`;
            }

            let cancelMsg = `${greeting} *${publisherName}*, saudações! 🙏\n\n`;
            cancelMsg += `Informamos que a sua designação para a parte *"${part.tituloParte || part.tipoParte}"* na reunião de *${meetingDateDisplay}* `;
            cancelMsg += `precisou ser cancelada devido a um ajuste na programação da semana.\n\n`;
            if ((part as any).cancelReason) {
                cancelMsg += `📌 *Motivo:* ${(part as any).cancelReason}\n\n`;
            }
            cancelMsg += `Agradecemos muito sua compreensão e disposição em servir! Que Jeová abençoe seu esforço. ✨`;
            return { content: cancelMsg, phone: pub?.phone };
        }

        // Lógica de Parceiro (Titular/Ajudante) e (Dirigente/Leitor de EBC)
        const isLeitorEBC = part.tipoParte?.toLowerCase().includes('leitor') && part.tipoParte?.toLowerCase().includes('ebc');
        const isDirigenteEBC = part.tipoParte?.toLowerCase().includes('dirigente') && part.tipoParte?.toLowerCase().includes('ebc');
        
        const isAjudante = part.funcao === 'Ajudante' || isLeitorEBC;

        // Se é substituição OU se caller não passou weekParts, buscar do DB para garantir resolução do parceiro
        let resolvedWeekParts = allWeekParts;
        if ((options.isSubstitution || resolvedWeekParts.length === 0) && part.weekId) {
            try {
                resolvedWeekParts = await workbookQueryService.getWeekParts(part.weekId);
            } catch {
                // não crítico — segue sem parceiro
            }
        }

        let partner: WorkbookPart | undefined;
        if (resolvedWeekParts.length > 0) {
            const partNumMatch = (part.tituloParte || part.tipoParte || '').match(/^(\d+)/);
            const partNum = partNumMatch ? partNumMatch[1] : null;

            // ID real da parte (remove sufixo virtual como -titular / -ajudante)
            const realSelfId = part.id.replace(/-(titular|ajudante)$/i, '');

            partner = resolvedWeekParts.find(p => {
                if (p.id === part.id || p.id === realSelfId) return false;
                if (!p.resolvedPublisherName && !p.rawPublisherName && !p.resolvedPublisherId) return false;
                
                // Mesmo partNum (e.g. "5. Iniciando")
                const otherNumMatch = (p.tituloParte || p.tipoParte || '').match(/^(\d+)/);
                const otherNum = otherNumMatch ? otherNumMatch[1] : null;

                // Mesma sala (Principal vs Sala B)
                const pIsSalaB = p.modalidade?.toLowerCase().includes('b') || false;
                const partIsSalaB = part.modalidade?.toLowerCase().includes('b') || false;

                // Se houver partNum nos dois e baterem, OK. Se apenas não combinarem e tiverem, descarta.
                if (partNum && otherNum) {
                    if (partNum === otherNum) {
                        return p.funcao !== part.funcao && pIsSalaB === partIsSalaB;
                    }
                    return false;
                }
                
                // Caso de Dirigente e Leitor EBC
                const otherIsLeitorEBC = p.tipoParte?.toLowerCase().includes('leitor') && p.tipoParte?.toLowerCase().includes('ebc');
                const otherIsDirigenteEBC = p.tipoParte?.toLowerCase().includes('dirigente') && p.tipoParte?.toLowerCase().includes('ebc');
                
                if (isDirigenteEBC && otherIsLeitorEBC) return true;
                if (isLeitorEBC && otherIsDirigenteEBC) return true;

                // Fallback (caso não tenha número e não seja EBC)
                return p.tipoParte === part.tipoParte && 
                       p.funcao !== part.funcao && 
                       pIsSalaB === partIsSalaB;
            });

            // Verificar se é parte solo
            const titularPart = isAjudante ? partner : part;
            if (titularPart) {
                const titularMod = titularPart.modalidade || getModalidadeFromTipo(titularPart.tipoParte, titularPart.section);
                const soloModalidades = [EnumModalidade.DISCURSO_ESTUDANTE, EnumModalidade.LEITURA_ESTUDANTE];
                if (soloModalidades.includes(titularMod as any)) {
                    partner = undefined; // Forçar undefined se for solo, ignora ajudantes no banco
                }
            }
        }

        const partnerName = partner ? resolvePartPublisherName(partner, publishers) || undefined : undefined;
        let partnerPhone: string | undefined;
        let partnerPub: Publisher | undefined;
        if (partner) {
            partnerPub =
                (partner.resolvedPublisherId ? publishers.find(p => String(p.id) === String(partner.resolvedPublisherId)) : undefined) ||
                (partnerName ? publishers.find(p => p.name.trim() === partnerName.trim()) : undefined);
            partnerPhone = partnerPub?.phone;
        }

        // Inversão bilateral sentido único (Titular → Ajudante) exclusiva para Demonstrações com parceiro elegível como Titular
        let canInvertTitularToHelper = false;
        if (
            !isAjudante &&
            part.funcao === 'Titular' &&
            partner &&
            partnerPub &&
            partnerName &&
            partnerPub.id !== publisherId &&
            partnerPhone &&
            String(partnerPhone).replace(/\D/g, '').length >= 10
        ) {
            const rawMod = (part.modalidade || getModalidadeFromTipo(part.tipoParte, part.section)) as Parameters<typeof resolveEffectiveModalidadeForS38>[0];
            const effectiveMod = resolveEffectiveModalidadeForS38(rawMod, {
                secao: part.section,
                partTitle: part.tituloParte || part.tipoParte,
                partDescription: part.descricaoParte,
                partDetails: part.detalhesParte,
            }).modalidade;

            if (effectiveMod === EnumModalidade.DEMONSTRACAO) {
                const partnerAsTitularCtx: EligibilityContext = {
                    date: part.date,
                    secao: part.section,
                    partTitle: part.tituloParte || part.tipoParte,
                    partDescription: part.descricaoParte,
                    partDetails: part.detalhesParte,
                    assistantGender: pub?.gender,
                    assistantPublisherId: pub?.id,
                    assistantSpouseId: pub?.spouseId,
                    assistantParentIds: pub?.parentIds || [],
                    assistantChildIds: pub ? publishers.filter(p => (p.parentIds || []).includes(pub.id)).map(p => p.id) : [],
                };
                const selfAsHelperCtx: EligibilityContext = {
                    date: part.date,
                    secao: part.section,
                    partTitle: part.tituloParte || part.tipoParte,
                    partDescription: part.descricaoParte,
                    partDetails: part.detalhesParte,
                    titularGender: partnerPub.gender,
                    titularPublisherId: partnerPub.id,
                    titularSpouseId: partnerPub.spouseId,
                    titularParentIds: partnerPub.parentIds || [],
                    titularChildIds: publishers.filter(p => (p.parentIds || []).includes(partnerPub.id)).map(p => p.id),
                };
                const partnerEligibleAsTitular = checkEligibility(
                    partnerPub,
                    EnumModalidade.DEMONSTRACAO,
                    EnumFuncao.TITULAR,
                    partnerAsTitularCtx
                ).eligible;
                const selfEligibleAsHelper = pub
                    ? checkEligibility(pub, EnumModalidade.DEMONSTRACAO, EnumFuncao.AJUDANTE, selfAsHelperCtx).eligible
                    : true;
                canInvertTitularToHelper = partnerEligibleAsTitular && selfEligibleAsHelper;
            }
        }

        const srvm = findSrvmPublisher(publishers);
        const srvmName = srvm?.name || 'Edmardo Queiroz';
        const srvmPhone = srvm?.phone || '';

        // Obter link pessoal de disponibilidade (chamada invisível integrada aos botões)
        let availabilityUrl: string | null = null;
        if (publisherId) {
            availabilityUrl = await this.getOrCreateAvailabilityLink(publisherId, publisherName);
        }

        const isZApiFlow = options.isZApiFlow !== false;

        // Suporte retroativo e fallback explícito para método clássico (WhatsApp Web / Zap manual):
        // Gera o link do portal de confirmação quando não for fluxo Z-API ou quando solicitado explicitamente
        let confirmationUrl: string | undefined;
        if (!isZApiFlow || options.includeConfirmationLink) {
            confirmationUrl = (await this.createConfirmationPortalLink(part.id, publisherId)) || undefined;
        }

        const partWithLiveName: WorkbookPart = publisherName
            ? { ...part, resolvedPublisherName: publisherName }
            : part;
        let content = generateWhatsAppMessage(
            partWithLiveName,
            recipientGender,
            partnerName,
            partnerPhone,
            isAjudante,
            srvmName,
            srvmPhone,
            confirmationUrl,
            options.isSubstitution,
            meetingDayOfWeek,
            availabilityUrl || undefined,
            isZApiFlow
        );

        // Buscar eventos especiais da semana para adicionar contexto
        try {
            const events = await specialEventQueryService.getAppliedWeekEvents(part.weekId);

            if (events && events.length > 0) {
                const relevantNotes: string[] = [];
                let noteIndex = 1;
                for (const evt of events) {
                    const template = EVENT_TEMPLATES.find((t: any) => t.id === evt.templateId);
                    let eventName = template?.name || evt.theme || 'Evento Especial';
                    if (evt.observation) {
                        eventName += ` (Obs: ${evt.observation})`;
                    }

                    const resolvedImpacts = (evt.impacts && evt.impacts.length > 0)
                        ? evt.impacts
                        : [{ action: evt.overrideAction || template?.impact?.action || 'NO_IMPACT' }];

                    // Verificar se ESTA parte é afetada diretamente
                    const affectedIds = new Set<string>();
                    // Top-level affectedPartIds (Vínculo Visual)
                    if (evt.affectedPartIds) evt.affectedPartIds.forEach((id: string) => affectedIds.add(id));
                    // IDs dentro de impacts[]
                    resolvedImpacts.forEach((imp: any) => {
                        if (imp.targetPartId) affectedIds.add(imp.targetPartId);
                        if (imp.targetPartIds) imp.targetPartIds.forEach((id: string) => affectedIds.add(id));
                        if (imp.affectedPartIds) imp.affectedPartIds.forEach((id: string) => affectedIds.add(id));
                    });

                    const isDirectlyAffected = (part as any).affectedByEventId === evt.id || (part as any).createdByEventId === evt.id || affectedIds.has(part.id);

                    const superscriptMap: Record<number, string> = {
                        1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹'
                    };
                    const currentIndex = noteIndex++;
                    const sup = superscriptMap[currentIndex] || currentIndex.toString();

                    if (isDirectlyAffected) {
                        // Detectar impactos específicos para esta parte no array de impactos
                        const partSpecificImpacts = resolvedImpacts.filter((imp: any) => 
                            imp.affectedPartIds?.includes(part.id) || 
                            imp.targetPartIds?.includes(part.id) || 
                            imp.targetPartId === part.id
                        );

                        if (partSpecificImpacts.length > 0) {
                            partSpecificImpacts.forEach((imp: any) => {
                                if (imp.action === 'TIME_ADJUSTMENT' || imp.action === 'REDUCE_VIDA_CRISTA_TIME') {
                                    relevantNotes.push(`⏱️ *[Nota *${sup}]* O tempo desta parte foi reduzido em *${imp.timeReductionDetails?.minutes || 5} min* devido a: *${eventName}*`);
                                } else if (imp.action === 'REPLACE_PART' || imp.action === 'REPLACE_SECTION' || imp.action === 'SC_VISIT_LOGIC') {
                                    relevantNotes.push(`🔄 *[Nota *${sup}]* Esta parte sofreu adaptações na programação devido a: *${eventName}*`);
                                }
                            });
                        } else if ((part as any).createdByEventId === evt.id) {
                            relevantNotes.push(`✨ *[Nota *${sup}]* Esta é uma parte especial da programação de: *${eventName}*`);
                        } else if (evt.templateId === 'anuncio' || evt.templateId === 'notificacao') {
                            const icon = evt.templateId === 'anuncio' ? '📢' : '🔔';
                            const evtContent = evt.content ? `: ${evt.content}` : '';
                            relevantNotes.push(`${icon} *[Nota *${sup}] ${eventName}*${evtContent}`);
                        } else {
                            // Vínculo visual genérico
                            relevantNotes.push(`📌 *[Nota *${sup}]* Esta parte tem uma observação importante relacionada a: *${eventName}*`);
                        }
                    }
                }

                if (relevantNotes.length > 0) {
                    const createdByEvent = events.find(evt => (part as any).createdByEventId === evt.id);
                    if (createdByEvent) {
                        const specialPartDescription = uniqueNonEmptyLines([
                            part.descricaoParte,
                            part.tituloParte,
                            createdByEvent.theme,
                        ])[0];

                        const complementaryObservations = uniqueNonEmptyLines([
                            part.detalhesParte,
                            createdByEvent.observation,
                            createdByEvent.observations,
                            createdByEvent.guidelines,
                        ]);

                        if (specialPartDescription || complementaryObservations.length > 0) {
                            content += `\n\n──────────────────\n`;
                            content += `📋 *DETALHES DA PARTE-EVENTO*\n`;
                            if (specialPartDescription) {
                                content += `• *Descrição:* ${specialPartDescription}\n`;
                            }
                            if (complementaryObservations.length > 0) {
                                content += `• *Observações complementares:* ${complementaryObservations.join(' | ')}\n`;
                            }
                        }
                    }

                    // Remover duplicatas
                    const uniqueNotes = Array.from(new Set(relevantNotes));

                    content += `\n\n──────────────────\n`;
                    content += `⚠️ *ATENÇÃO — Alterações nesta semana:*\n`;
                    uniqueNotes.forEach(note => {
                        content += `• ${note}\n`;
                    });
                }
            }
        } catch (err) {
            console.error('[communicationService] Erro ao buscar eventos para contexto:', err);
            // Não bloquear o envio da mensagem
        }

        if (canInvertTitularToHelper && isZApiFlow && partnerName) {
            content += `\n\n🔄 _Se precisar inverter os papéis e atuar como *Ajudante* nesta demonstração, toque em *"🔄 Trocar p/ Ajudante"* abaixo. A troca depende da aceitação de *${partnerName}* (caso não aceite, a designação permanece como está)._`;
        }

        return {
            content,
            phone: pub?.phone,
            availabilityUrl: availabilityUrl || undefined,
            confirmationUrl: confirmationUrl || undefined,
            canInvertTitularToHelper,
            invertPartnerName: canInvertTitularToHelper ? partnerName : undefined,
        };
    },

    /**
     * Limpa URLs cruas de confirmação e pseudo-botões de texto caso o usuário
     * tenha editado a mensagem manualmente na textarea do modal e resolva enviar via Z-API.
     */
    sanitizeMessageForZApi(text: string): string {
        if (!text) return text;
        return text
            .replace(/\n*👉 \*Portal Web:\* https?:\/\/\S+/gi, '')
            .replace(/\n*🔘 \*AÇÕES RÁPIDAS \([^)]+\):\*\n\[.+?\]\n─+/gi, '')
            .replace(/\n*🔘 \*AÇÕES RÁPIDAS \([^)]+\):\*\n\[.+?\]/gi, '')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
    },

    /**
     * Prepara uma mensagem curta de reconfirmação (2ª chamada)
     * Conteúdo mínimo: data, parte e link de reconfirmação
     */
    async prepareS89ReconfirmationMessage(part: WorkbookPart, publishers: Publisher[]): Promise<{ content: string, phone?: string }> {
        const publisherName = resolvePartPublisherName(part, publishers).trim();
        const pub =
            (part.resolvedPublisherId ? publishers.find(p => String(p.id) === String(part.resolvedPublisherId)) : undefined) ||
            publishers.find(p => p.name.trim() === publisherName);
        const realPartId = getRealPartId(part.id);
        const publisherId = part.resolvedPublisherId || pub?.id;

        let displayDate = part.date || part.weekId || '';
        const dateParts = displayDate ? displayDate.split('-') : [];
        if (dateParts.length === 3) {
            const baseDate = new Date(parseInt(dateParts[0]), parseInt(dateParts[1]) - 1, parseInt(dateParts[2]));
            const dayOfWeek = baseDate.getDay();
            const meetingDow = await resolveMeetingDayOfWeek(part.weekId);
            const DIAS_PT = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
            const daysToMeeting = (meetingDow - dayOfWeek + 7) % 7;
            const meetingDate = new Date(baseDate);
            meetingDate.setDate(meetingDate.getDate() + daysToMeeting);

            const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
                'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
            const day = meetingDate.getDate();
            const month = MESES[meetingDate.getMonth()];
            const year = meetingDate.getFullYear();
            displayDate = `${DIAS_PT[meetingDow]}, ${day} de ${month} de ${year}`;
        }

        const partLabel = part.tituloParte || part.tipoParte || '-';
        let reconfirmationUrl = '';
        if (publisherId) {
            reconfirmationUrl = (await this.createConfirmationPortalLink(realPartId, publisherId)) || '';
        }

        const content = `Data: ${displayDate}\nParte: ${partLabel}\nLink de re-confirmação: ${reconfirmationUrl}`;

        return {
            content,
            phone: pub?.phone
        };
    },

    /**
     * Gera URL do WhatsApp
     */
    generateWhatsAppUrl(phone: string, message: string): string {
        const encoded = encodeURIComponent(message);
        let cleanedPhone = phone ? phone.replace(/[^0-9]/g, '') : '';
        if (cleanedPhone && cleanedPhone.length <= 11 && !cleanedPhone.startsWith('55')) {
            cleanedPhone = '55' + cleanedPhone;
        }
        return `https://api.whatsapp.com/send?${cleanedPhone ? 'phone=' + cleanedPhone + '&' : ''}text=${encoded}`;
    }
};
