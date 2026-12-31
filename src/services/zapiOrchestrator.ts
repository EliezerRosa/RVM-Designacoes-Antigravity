import { supabase } from '../lib/supabase';
import { createWhatsAppAutoServiceFromEnv } from './whatsappAutoService';
import { communicationService } from './communicationService';
import { congregationRoleService } from './congregationRoleService';
import { publisherDirectoryService } from './publisherDirectoryService';
import { buildUpcomingAssignmentsSummary } from './publisherUpcomingAssignmentsService';
import { summaryPhoneMatches } from '../../supabase/functions/_shared/operationalMessaging';
import {
    appendNotificationOrigin,
    resolveNotificationOriginLabels,
    type NotificationOriginLabels,
} from '../utils/notificationOrigin';
import type { WorkbookPart, Publisher } from '../types';

export type DispatchType = 'RECIBO_S89' | 'LEMBRETE_D7' | 'LEMBRETE_D2' | 'LEMBRETE_D1' | 'RECUSA_ALERTA' | 'PUBLICACAO_S89' | 'COBRANCA_D9' | 'RESUMO_DESIGNAGOES_FUTURAS';

export type DirectDeliveryResult = { success: boolean; messageId?: string; error?: string; definitelyNotSent?: boolean };

export async function isPreProviderAuthorizationRejection(error: unknown): Promise<boolean> {
    const response = (error as { context?: Response } | null)?.context;
    if (!response || ![401, 403].includes(response.status)) return false;
    try {
        const body = await response.clone().json();
        return body?.success === false && body?.error === 'Unauthorized';
    } catch { return false; }
}

class ZApiOrchestrator {
    private waService = createWhatsAppAutoServiceFromEnv();
    private originLabelsCache: { value: NotificationOriginLabels; expiresAt: number } | null = null;

    async getNotificationOriginLabels(): Promise<NotificationOriginLabels> {
        const now = Date.now();
        if (this.originLabelsCache && now < this.originLabelsCache.expiresAt) {
            return this.originLabelsCache.value;
        }
        try {
            const { data } = await supabase
                .from('app_settings')
                .select('value')
                .eq('key', 'external_app_link_config')
                .maybeSingle();
            const resolved = resolveNotificationOriginLabels(
                (data?.value as Record<string, unknown> | null) || null
            );
            this.originLabelsCache = { value: resolved, expiresAt: now + 60_000 };
            return resolved;
        } catch {
            return resolveNotificationOriginLabels(null);
        }
    }

    async isAutomationActive(): Promise<boolean> {
        try {
            const { data, error } = await supabase
                .from('settings')
                .select('value')
                .eq('key', 'zapi_automation_active')
                .single();
            if (error) return false;
            return data?.value === true || data?.value === 'true';
        } catch {
            return false;
        }
    }

    async getAdminGroupId(): Promise<string | null> {
        try {
            const { data, error } = await supabase
                .from('settings')
                .select('value')
                .eq('key', 'zapi_group_id')
                .single();
            if (error) return null;
            return data?.value || null;
        } catch {
            return null;
        }
    }

    async logDispatch(partId: string | null, dispatchType: DispatchType | string, phone: string, status: string, messageId?: string, publisherId?: string, incidentId?: string | null): Promise<void> {
        try {
            const row: Record<string, unknown> = {
                part_id: partId,
                dispatch_type: dispatchType,
                recipient_phone: phone,
                status: status,
                message_id: messageId || null,
                publisher_id: publisherId || null,
            };
            if (incidentId) {
                row.incident_id = incidentId;
            }
            await supabase.from('zapi_dispatch_log').insert(row);
        } catch (err) {
            console.error('[zapiOrchestrator] Falha ao logar dispatch:', err);
        }
    }

    async hasBeenDispatched(partId: string, dispatchType: DispatchType): Promise<boolean> {
        try {
            const { data, error } = await supabase
                .from('zapi_dispatch_log')
                .select('id')
                .eq('part_id', partId)
                .eq('dispatch_type', dispatchType)
                .eq('status', 'SUCCESS')
                .maybeSingle();
            
            if (error || !data) return false;
            return true;
        } catch {
            return false;
        }
    }

    async dispatchS89Receipt(partId: string, phone: string, caption: string, imageBase64?: string): Promise<boolean> {
        if (!(await this.isAutomationActive())) {
            console.log('[zapiOrchestrator] Automação desativada, skip dispatchS89Receipt');
            return false;
        }

        if (await this.hasBeenDispatched(partId, 'RECIBO_S89')) {
            console.log('[zapiOrchestrator] Recibo já enviado anteriormente para esta parte.');
            return true;
        }

        console.log(`[zapiOrchestrator] Enviando recibo para ${phone}`);
        let result;
        if (imageBase64) {
            result = await this.waService.sendImage(phone, imageBase64, caption);
        } else {
            result = await this.waService.sendText(phone, caption);
        }
        
        await this.logDispatch(partId, 'RECIBO_S89', phone, result.success ? 'SUCCESS' : 'ERROR: ' + result.error);
        return result.success;
    }

    async getAdminPhones(): Promise<string[]> {
        try {
            const { data, error } = await supabase
                .from('profiles')
                .select('email')
                .eq('role', 'admin');
            if (error || !data) return [];
            const adminEmails = data.map(d => d.email).filter(Boolean);
            if (adminEmails.length === 0) return [];
            
            const { data: pubData, error: pubError } = await supabase
                .from('publishers')
                .select('data');
            
            if (pubError || !pubData) return [];
            
            const phones: string[] = [];
            for (const p of pubData) {
                const pubEmail = p.data?.email;
                if (pubEmail && adminEmails.includes(pubEmail)) {
                    const phone = p.data?.phone || p.data?.contact_phone;
                    if (phone) phones.push(phone);
                }
            }
            return phones;
        } catch {
            return [];
        }
    }

    async dispatchRefusalAlert(part: WorkbookPart, reason: string): Promise<boolean> {
        if (!(await this.isAutomationActive())) {
            return false;
        }

        if (await this.hasBeenDispatched(part.id, 'RECUSA_ALERTA')) {
            console.log('[zapiOrchestrator] Alerta de recusa já disparado para esta parte.');
            return true;
        }

        const alertData = await communicationService.buildRefusalAlertMessage(part, reason);

        // Recusa: alertar SRVM, Ajudante SRVM, e todos os Admins do sistema.
        const [srvmPhone, ajdPhone, adminPhones] = await Promise.all([
            this.getSrvmPhone(),
            this.getAjdSrvmPhone(),
            this.getAdminPhones()
        ]);
        
        const recipients = Array.from(new Set(
            [srvmPhone, ajdPhone, alertData.srvmPhone, ...adminPhones].filter((x): x is string => !!x && x.trim().length > 0)
        ));

        if (recipients.length === 0) {
            console.error('[zapiOrchestrator] Nenhum destinatário para o alerta de recusa.');
            return false;
        }

        let anySuccess = false;
        for (const recipient of recipients) {
            console.log(`[zapiOrchestrator] Enviando alerta de recusa para ${recipient}`);
            const result = await this.sendTextDirect(recipient, alertData.alertMsg);
            await this.logDispatch(part.id, 'RECUSA_ALERTA', recipient, result.success ? 'SUCCESS' : 'ERROR: ' + result.error);
            if (result.success) anySuccess = true;
        }
        return anySuccess;
    }
    
    /**
     * Envia um alerta ao parceiro (Titular ou Ajudante) de que a sua dupla foi trocada
     * (geralmente usado na Substituição Rápida ou troca manual confirmada).
     */
    async dispatchPartnerReplacementAlert(
        partnerPhone: string,
        partnerName: string,
        partType: string,
        partDate: string,
        newSubstituteName: string,
        newSubstitutePhone: string,
        isNewSubstituteAjudante: boolean
    ): Promise<boolean> {
        if (!partnerPhone) return false;

        const roleText = isNewSubstituteAjudante ? 'Ajudante' : 'Titular';
        const phoneText = newSubstitutePhone ? `\n📞 Contato: ${newSubstitutePhone}` : '';
        const originLabels = await this.getNotificationOriginLabels();

        const msg = appendNotificationOrigin(
            `🔄 *Ajuste na Programação — Reunião Vida e Ministério*\n\n` +
            `Olá, ${partnerName}! Saudações.\n\n` +
            `Informamos que houve uma alteração na sua parte de *${partType}* para a reunião de *${partDate}*.\n\n` +
            `Seu novo companheiro de designação (${roleText}) será: *${newSubstituteName}*${phoneText}\n\n` +
            `Pedimos a gentileza de entrarem em contato com antecedência para alinharem os ensaios. Que Jeová abençoe o preparo de vocês! 🙏`,
            `${originLabels.internal} (Painel)`
        );

        const result = await this.sendTextDirect(partnerPhone, msg);
        await this.logDispatch(null, 'ALERTA_PARCEIRO', partnerPhone, result.success ? 'SUCCESS' : 'ERROR: ' + result.error, result.messageId);
        return result.success;
    }
    async dispatchManualReplacementAlert(
        oldPhone: string,
        oldName: string,
        partType: string,
        partDate: string,
        partId?: string,
        publisherId?: string
    ): Promise<boolean> {
        if (!oldPhone) return false;

        const originLabels = await this.getNotificationOriginLabels();
        const msg = appendNotificationOrigin(
            `🔄 *Ajuste na Programação — Reunião Vida e Ministério*\n\n` +
            `Prezado(a) ${oldName}, saudações.\n\n` +
            `Informamos que, devido a uma necessidade de ajuste na programação da reunião de *${partDate}*, a parte de *${partType}* foi redesignada para outro publicador.\n\n` +
            `Portanto, você não precisará mais realizar esta designação. Agradecemos imensamente a sua disposição e cooperação! Que Jeová abençoe seu serviço. 🙏`,
            `${originLabels.internal} (Painel)`
        );

        const result = await this.sendTextDirect(oldPhone, msg);
        await this.logDispatch(partId || null, 'ALERTA_REMOCAO', oldPhone, result.success ? 'SUCCESS' : 'ERROR: ' + result.error, result.messageId, publisherId);
        return result.success;
    }

    async sendText(phone: string, text: string) {
        return this.waService.sendText(phone, text);
    }

    /**
     * Envia uma imagem (base64 ou data-URL) para o grupo configurado em
     * `settings.zapi_group_id`, usando a Edge Function `send-whatsapp`
     * (action `send-image`). Caminho 100% desacoplado do fluxo manual:
     * não passa pela validação de telefone BR dos providers client-side
     * (group ids não são telefones), nem usa `createWhatsAppAutoServiceFromEnv`.
     */
    async dispatchGroupImage(imageBase64: string, caption?: string): Promise<{ success: boolean; messageId?: string; error?: string }> {
        const groupId = await this.getAdminGroupId();
        if (!groupId) {
            return { success: false, error: 'Grupo não configurado (settings.zapi_group_id).' };
        }
        return this.sendImageDirect(groupId, imageBase64, caption);
    }

    // ========================================================================
    // FASE 1 — Núcleo z-api desacoplado (Publicar + manuais-z-api)
    // Todos os envios abaixo usam EXCLUSIVAMENTE a Edge Function `send-whatsapp`
    // (caminho desacoplado), nunca o waService client-side. Não passam pela
    // validação de telefone BR (que rejeita group ids).
    // ========================================================================

    /**
     * Envia uma imagem (base64 ou data-URL) para um destino arbitrário (telefone
     * ou group id) via Edge Function `send-whatsapp` (action `send-image`).
     * Base de `dispatchGroupImage` e dos envios em lote.
     */
    async sendImageDirect(phone: string, imageBase64: string, caption?: string): Promise<DirectDeliveryResult> {
        if (!phone) {
            return { success: false, error: 'Destinatário vazio.' };
        }

        const base64Data = imageBase64.includes('base64,')
            ? imageBase64.split('base64,')[1]
            : imageBase64;

        try {
            const { data, error } = await supabase.functions.invoke('send-whatsapp', {
                body: {
                    action: 'send-image',
                    phone,
                    image: base64Data,
                    caption: caption || '',
                },
            });

            if (error) {
                return { success: false, error: error.message, definitelyNotSent: await isPreProviderAuthorizationRejection(error) };
            }
            return { success: data?.success ?? true, messageId: data?.messageId, error: data?.error };
        } catch (err) {
            return { success: false, error: err instanceof Error ? err.message : String(err) };
        }
    }

    /**
     * Envia um documento (PDF) para um destino arbitrário via Edge Function.
     */
    async sendDocumentDirect(phone: string, documentBase64: string, extension: string, fileName: string, caption?: string): Promise<{ success: boolean; messageId?: string; error?: string }> {
        if (!phone) {
            return { success: false, error: 'Destinatário vazio.' };
        }

        const base64Data = documentBase64.includes('base64,')
            ? documentBase64.split('base64,')[1]
            : documentBase64;

        try {
            const { data, error } = await supabase.functions.invoke('send-whatsapp', {
                body: {
                    action: 'send-document',
                    phone,
                    document: base64Data,
                    extension,
                    fileName,
                    caption: caption || '',
                },
            });

            if (error) {
                return { success: false, error: error.message };
            }
            return { success: data?.success ?? true, messageId: data?.messageId, error: data?.error };
        } catch (err) {
            return { success: false, error: err instanceof Error ? err.message : String(err) };
        }
    }

    /**
     * Envia texto para um destino arbitrário via Edge Function `send-whatsapp`
     * (action `send-text`). Desacoplado (aceita group ids).
     */
    async sendTextDirect(phone: string, text: string): Promise<DirectDeliveryResult> {
        if (!phone) {
            return { success: false, error: 'Destinatário vazio.' };
        }
        try {
            const { data, error } = await supabase.functions.invoke('send-whatsapp', {
                body: { action: 'send-text', phone, message: text },
            });
            if (error) {
                return { success: false, error: error.message, definitelyNotSent: await isPreProviderAuthorizationRejection(error) };
            }
            return { success: data?.success ?? true, messageId: data?.messageId, error: data?.error };
        } catch (err) {
            return { success: false, error: err instanceof Error ? err.message : String(err) };
        }
    }

    /**
     * Localiza o telefone do publicador com a função informada.
     * Robusto: busca por `funcao` (não por nome hardcoded).
     */
    private async getPhoneByFuncao(funcao: string): Promise<string | null> {
        try {
            const publishers = await publisherDirectoryService.loadAllPublishers();
            const match = publishers.find(p => p.isServing !== false && p.funcao === funcao);
            return match?.phone?.trim() || null;
        } catch (err) {
            console.error('[zapiOrchestrator] Falha ao localizar telefone por função:', funcao, err);
            return null;
        }
    }

    /** Telefone do Superintendente da Reunião Vida e Ministério (SRVM). */
    async getSrvmPhone(): Promise<string | null> {
        return this.getPhoneByFuncao('Superintendente da Reunião Vida e Ministério');
    }

    /** Telefone do Ajudante do Superintendente da Reunião Vida e Ministério. */
    async getAjdSrvmPhone(): Promise<string | null> {
        return this.getPhoneByFuncao('Ajudante do Superintendente da Reunião Vida e Ministério');
    }

    /**
     * Destinos padrão para envio legado com grupo:
     * Ajudante SRVM + SRVM + Grupo (sem duplicatas, sem vazios).
     */
    async getBroadcastRecipients(): Promise<string[]> {
        const [srvm, ajd, group] = await Promise.all([
            this.getSrvmPhone(),
            this.getAjdSrvmPhone(),
            this.getAdminGroupId(),
        ]);
        const list = [ajd, srvm, group].filter((x): x is string => !!x && x.trim().length > 0);
        return Array.from(new Set(list));
    }

    private isNonGroupPhone(phone: string | null | undefined): phone is string {
        return Boolean(phone && phone.trim().length > 0 && !phone.includes('@g.us') && !phone.includes('-group'));
    }

    /**
     * Destinos exclusivos para o Pacote Status (PDF Interativo / Quadro de Status):
     * SRVM, Ajudante SRVM, Ajudante SRVM Lembretes e Admin.
     * Exclui explicitamente Responsável pelo Quadro de Anúncios (recebe apenas S-140) e Grupos.
     */
    async getStatusPdfRecipients(): Promise<string[]> {
        const [srvm, ajd, ajdLembretes] = await Promise.all([
            this.getSrvmPhone(),
            this.getAjdSrvmPhone(),
            this.getPhoneByFuncao('Ajudante SRVM Lembretes'),
        ]);
        const list = [ajd, srvm, ajdLembretes].filter((x): x is string => this.isNonGroupPhone(x)).map(x => x.trim());
        return Array.from(new Set(list));
    }

    /**
     * Destinos estritos autorizados para o Pacote S-140:
     * EXCLUSIVAMENTE: SRVM + Ajudante SRVM + Admin + Responsável pelo Quadro de Anúncios.
     * BLOQUEIA EXPLICITAMENTE: Ajudante SRVM Lembretes (recebe apenas Pacote Status),
     * Grupos de WhatsApp (@g.us / -group), demais anciãos e servos ministeriais.
     */
    async getS140AuthorizedRecipients(): Promise<string[]> {
        const recipients = new Set<string>();

        // 1. SRVM e Ajudante SRVM (exclui Ajudante SRVM Lembretes)
        const [srvm, ajd, allPublishers] = await Promise.all([
            this.getSrvmPhone(),
            this.getAjdSrvmPhone(),
            publisherDirectoryService.loadAllPublishers().catch(() => [] as Publisher[]),
        ]);
        if (this.isNonGroupPhone(srvm)) recipients.add(srvm.trim());
        if (this.isNonGroupPhone(ajd)) recipients.add(ajd.trim());

        // 2. Responsável pelo Quadro de Anúncios (match canônico/normalizado — ex.: "Responsável pelo Quadro de Anúncios")
        const quadroPhones = congregationRoleService.getQuadroAnunciosPhones(allPublishers);
        for (const qp of quadroPhones) {
            if (this.isNonGroupPhone(qp)) recipients.add(qp.trim());
        }

        // 3. Administradores Técnicos (de perfis ou app_settings)
        try {
            const { data: adminProfiles } = await supabase
                .from('profiles')
                .select('publisher_id')
                .eq('role', 'admin');
            
            if (adminProfiles && adminProfiles.length > 0) {
                const adminPubIds = (adminProfiles as Array<{ publisher_id?: string | null }>)
                    .map(p => p.publisher_id)
                    .filter((id): id is string => Boolean(id));
                if (adminPubIds.length > 0) {
                    const { data: adminPubs } = await supabase
                        .from('publishers')
                        .select('data')
                        .in('id', adminPubIds);
                    
                    ((adminPubs || []) as Array<{ data?: { phone?: string; contact_phone?: string } }>).forEach(p => {
                        const phone = p.data?.phone || p.data?.contact_phone;
                        if (this.isNonGroupPhone(phone)) {
                            recipients.add(phone.replace(/\D/g, ''));
                        }
                    });
                }
            }
        } catch { /* não-crítico */ }

        try {
            const { data: adminPhonesCfg } = await supabase
                .from('app_settings')
                .select('value')
                .eq('key', 'admin_phones')
                .maybeSingle();

            if (Array.isArray(adminPhonesCfg?.value)) {
                for (const raw of adminPhonesCfg.value) {
                    const clean = String(raw || '').replace(/\D/g, '');
                    if (clean.length >= 10 && this.isNonGroupPhone(clean)) {
                        recipients.add(clean);
                    }
                }
            }
        } catch { /* não-crítico */ }

        return Array.from(recipients).filter(phone => this.isNonGroupPhone(phone));
    }

    /**
     * Envia uma imagem (com caption) para uma lista de destinatários, via Edge
     * Function. Retorna o resultado por destinatário.
     */
    async dispatchImageToRecipients(
        imageBase64: string,
        caption: string,
        recipients: string[],
        explicitLogType?: 'STATUS_BOARD' | 'PUBLICACAO_S140'
    ): Promise<{ phone: string; success: boolean; error?: string }[]> {
        const results: { phone: string; success: boolean; error?: string }[] = [];
        const logType = explicitLogType || (caption.toLowerCase().includes('status') ? 'STATUS_BOARD' : 'PUBLICACAO_S140');
        for (const phone of recipients) {
            const r = await this.sendImageDirect(phone, imageBase64, caption);
            await this.logDispatch(null, logType, phone, r.success ? 'SUCCESS' : 'ERROR: ' + r.error, r.messageId);
            results.push({ phone, success: r.success, error: r.error });
        }
        return results;
    }

    /**
     * Envia um PDF de Status Interativo para uma lista de destinatários.
     */
    async dispatchStatusPdfToRecipients(pdfBase64: string, fileName: string, caption: string, recipients: string[]): Promise<{ phone: string; success: boolean; error?: string }[]> {
        const results: { phone: string; success: boolean; error?: string }[] = [];
        const logType = 'STATUS_BOARD';
        for (const phone of recipients) {
            const r = await this.sendDocumentDirect(phone, pdfBase64, 'pdf', fileName, caption);
            await this.logDispatch(null, logType, phone, r.success ? 'SUCCESS' : 'ERROR: ' + r.error, r.messageId);
            results.push({ phone, success: r.success, error: r.error });
        }
        return results;
    }

    /**
     * Envia mensagem com lista de botões de resposta rápida via Edge Function `send-whatsapp` (action `send-button-list`).
     */
    async sendButtonListDirect(
        phone: string,
        message: string,
        buttons: { id: string; label: string }[]
    ): Promise<DirectDeliveryResult> {
        if (!phone) {
            return { success: false, error: 'Destinatário vazio.' };
        }
        try {
            const { data, error } = await supabase.functions.invoke('send-whatsapp', {
                body: {
                    action: 'send-button-list',
                    phone,
                    message,
                    buttons,
                },
            });

            if (error) {
                return { success: false, error: error.message, definitelyNotSent: await isPreProviderAuthorizationRejection(error) };
            }
            return { success: data?.success ?? true, messageId: data?.messageId, error: data?.error };
        } catch (err) {
            return { success: false, error: err instanceof Error ? err.message : String(err) };
        }
    }

    /**
     * Envia mensagem com botões de ação (REPLY, URL, CALL) via Edge Function `send-whatsapp` (action `send-button-actions`).
     */
    async sendButtonActionsDirect(
        phone: string,
        message: string,
        buttonActions: Array<{ id: string; type: 'REPLY' | 'URL' | 'CALL'; label: string; url?: string; phone?: string }>
    ): Promise<DirectDeliveryResult> {
        if (!phone) {
            return { success: false, error: 'Destinatário vazio.' };
        }
        try {
            const { data, error } = await supabase.functions.invoke('send-whatsapp', {
                body: {
                    action: 'send-button-actions',
                    phone,
                    message,
                    buttonActions,
                },
            });

            if (error) {
                return { success: false, error: error.message, definitelyNotSent: await isPreProviderAuthorizationRejection(error) };
            }
            return { success: data?.success ?? true, messageId: data?.messageId, error: data?.error };
        } catch (err) {
            return { success: false, error: err instanceof Error ? err.message : String(err) };
        }
    }

    /**
     * Envia mensagem com lista de opções interativa via Edge Function `send-whatsapp` (action `send-option-list`).
     */
    async sendOptionListDirect(
        phone: string,
        message: string,
        title: string,
        buttonLabel: string,
        options: Array<{ id: string; title: string; description?: string }>
    ): Promise<{ success: boolean; messageId?: string; error?: string }> {
        if (!phone) {
            return { success: false, error: 'Destinatário vazio.' };
        }
        try {
            const { data, error } = await supabase.functions.invoke('send-whatsapp', {
                body: {
                    action: 'send-option-list',
                    phone,
                    message,
                    title,
                    buttonLabel,
                    options,
                },
            });

            if (error) {
                return { success: false, error: error.message };
            }
            return { success: data?.success ?? true, messageId: data?.messageId, error: data?.error };
        } catch (err) {
            return { success: false, error: err instanceof Error ? err.message : String(err) };
        }
    }

    /**
     * Dispara o resumo de designações futuras já publicadas para o publicador,
     * caso ele possua >= 2 designações futuras no horizonte.
     * Desacoplado: enviado como mensagem Z-API extra com botões de confirmação/desistência.
     */
    async dispatchUpcomingAssignmentsSummary(
        publisherId: string,
        phone: string,
        options: { publishers?: Publisher[]; force?: boolean; expectedPartId?: string } = {}
    ): Promise<{ success: boolean; skipped?: boolean; messageId?: string; error?: string }> {
        if (!(await this.isAutomationActive())) {
            return { success: true, skipped: true, error: 'Automação Z-API inativa' };
        }

        if (!phone || !String(phone).trim()) {
            return { success: false, error: 'Telefone ausente' };
        }

        const verifyRecipient = async (): Promise<boolean> => {
            const {data: current, error} = await supabase.from('publishers').select('data').eq('id',publisherId).maybeSingle();
            if (error || !current || !summaryPhoneMatches(phone, current.data?.phone || current.data?.contact_phone)) return false;
            if (options.expectedPartId) {
                const {data: part, error: partError} = await supabase.from('workbook_parts').select('resolved_publisher_id').eq('id',options.expectedPartId).maybeSingle();
                if (partError || String(part?.resolved_publisher_id || '') !== String(publisherId)) return false;
            }
            return true;
        };
        const blocked = async () => {
            await this.logDispatch(null, 'RESUMO_DESIGNAGOES_FUTURAS', phone, 'BLOCKED_IDENTITY', undefined, publisherId);
            return { success: false, error: 'Destinatário do resumo não conferido; envio bloqueado.' };
        };
        if (!await verifyRecipient()) return blocked();

        // 1. Debounce de 10 minutos para não disparar resumos repetidos
        if (!options.force) {
            const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
            const { data: recentLog } = await supabase
                .from('zapi_dispatch_log')
                .select('id')
                .eq('dispatch_type', 'RESUMO_DESIGNAGOES_FUTURAS')
                .eq('publisher_id', publisherId)
                .eq('status', 'SUCCESS')
                .gte('dispatched_at', tenMinutesAgo)
                .limit(1)
                .maybeSingle();

            if (recentLog) {
                console.log(`[zapiOrchestrator] Debounce ativo: resumo já enviado para o publicador ${publisherId} nos últimos 10 min.`);
                return { success: true, skipped: true };
            }
        }

        // 2. Resolve link do portal de disponibilidade e monta o resumo
        let availabilityUrl: string | null = null;
        try {
            const pubName = options.publishers?.find(p => p.id === publisherId)?.name;
            availabilityUrl = await communicationService.getOrCreateAvailabilityLink(publisherId, pubName || '');
        } catch (err) {
            console.warn('[zapiOrchestrator] Falha ao obter availabilityUrl para resumo:', err);
        }
        const summary = await buildUpcomingAssignmentsSummary(publisherId, options.publishers, availabilityUrl);
        const totalUpcoming = summary ? (summary.timeline?.length ?? summary.assignments.length) : 0;
        if (!summary || totalUpcoming < 2) {
            return { success: true, skipped: true }; // Menos de 2 designações futuras (RVM + apoio meio de semana)
        }

        const mechCount = summary.mechanicalAssignments?.length ?? 0;
        const conflictCount = summary.conflictDates?.length ?? 0;
        console.log(`[zapiOrchestrator] Disparando resumo de ${summary.assignments.length} partes RVM + ${mechCount} apoio(s) (conflitos: ${conflictCount}) para o publicador conferido...`);

        if (!await verifyRecipient()) return blocked();

        // 3. Envia os botões nativos de resposta rápida da Z-API (máx 3)
        let sendResult: { success: boolean; messageId?: string; error?: string };

        if (summary.buttonActions.length > 0) {
            const buttonsToSend = summary.buttonActions.slice(0, 3);
            sendResult = await this.sendButtonActionsDirect(
                phone,
                summary.messageText,
                buttonsToSend
            );
            if (!sendResult.success) {
                console.warn('[zapiOrchestrator] Falha em sendButtonActionsDirect no resumo, tentando texto puro:', sendResult.error);
                if (!await verifyRecipient()) return blocked();
                sendResult = await this.sendTextDirect(phone, summary.messageText);
            }
        } else {
            sendResult = await this.sendTextDirect(phone, summary.messageText);
        }

        // 4. Registra log de envio
        if (sendResult.success && sendResult.messageId) {
            await this.logDispatch(
                null,
                'RESUMO_DESIGNAGOES_FUTURAS',
                phone,
                'SUCCESS',
                sendResult.messageId,
                publisherId
            );

            const titleSuffix = mechCount > 0
                ? `${summary.assignments.length} RVM + ${mechCount} apoio${conflictCount > 0 ? ` · ${conflictCount} conflito(s)` : ''}`
                : `${summary.assignments.length} partes`;

            await communicationService.logNotification({
                type: 'SYSTEM',
                recipient_name: summary.publisher.name,
                recipient_phone: phone,
                title: `Resumo de Próximas Designações (${titleSuffix})`,
                content: summary.messageText,
                status: 'SENT',
                metadata: {
                    channel: 'z-api',
                    publisherId,
                    totalParts: summary.assignments.length,
                    mechanicalCount: mechCount,
                    conflictDates: summary.conflictDates || [],
                    messageId: sendResult.messageId,
                },
            });
        } else {
            await this.logDispatch(
                null,
                'RESUMO_DESIGNAGOES_FUTURAS',
                phone,
                sendResult.success ? 'INCERTO' : 'ERROR: ' + (sendResult.error || 'falha no envio'),
                undefined,
                publisherId
            );
        }

        return sendResult.success && !sendResult.messageId ? {success:false,error:'Aceite sem identificação da mensagem; resultado inconclusivo.'} : sendResult;
    }

    /**
     * Envio individual do cartão S-89 no formato interativo Opção B com Botões de Ação Direta:
     * 1. Imagem PNG do cartão S-89 (sem texto longo na legenda).
     * 2. Mensagem detalhada com 3 botões nativos Z-API via send-button-actions:
     *    - [ ✅ Confirmar ] (tipo REPLY)
     *    - [ ❌ Não Poderei ] (tipo REPLY)
     *    - [ 📅 Disponibilidade ] (tipo URL que abre diretamente o portal no navegador)
     * Idempotente por (partId, PUBLICACAO_S89) quando `idempotencyType` é informado.
     */
    async sendS89Direct(
        partId: string,
        phone: string,
        content: string,
        imageBase64: string,
        idempotencyType?: DispatchType,
        availabilityUrl?: string,
        publisherId?: string,
        options?: { canInvertTitularToHelper?: boolean; strictRecovery?: boolean; alreadyConfirmed?: boolean }
    ): Promise<{ success: boolean; skipped?: boolean; messageId?: string; error?: string; completeDelivery?: boolean; definitelyNotSent?: boolean }> {
        if (idempotencyType && await this.hasBeenDispatched(partId, idempotencyType)) {
            return { success: true, skipped: true };
        }

        // 1. Envia a imagem do Cartão S-89 primeiro (sem texto longo na legenda)
        const imgRes = await this.sendImageDirect(phone, imageBase64, '');
        console.log('[zapiOrchestrator.sendS89Direct] Resultado do envio da imagem S-89:', imgRes);
        if (options?.strictRecovery && (!imgRes.success || !imgRes.messageId)) {
            return { success: false, completeDelivery: false, definitelyNotSent: !imgRes.success && imgRes.definitelyNotSent === true, error: imgRes.error };
        }

        // Registra o ID da imagem separadamente para que o "Despublicar" consiga apagar a imagem também
        if (imgRes.success && imgRes.messageId) {
            await this.logDispatch(
                partId,
                idempotencyType || 'PUBLICACAO_S89',
                phone,
                'SUCCESS',
                imgRes.messageId,
                publisherId
            );
        }

        // 2. Monta os botões de ação rápida nativos do WhatsApp
        const cleanPartId = partId.replace(/-(titular|ajudante)$/i, '');
        const canInvert = options?.canInvertTitularToHelper === true;
        const buttonActions: Array<{ id: string; type: 'REPLY' | 'URL'; label: string; url?: string }> = [
            { id: `CONFIRMAR:${partId}`, type: 'REPLY', label: '✅ Confirmar' },
            { id: `RECUSAR:${partId}`, type: 'REPLY', label: '❌ Não Poderei' },
        ];

        if (options?.alreadyConfirmed) buttonActions.shift();
        if (canInvert) {
            buttonActions.push({
                id: `INVERTER_TITULAR_AJUDANTE:${cleanPartId}`,
                type: 'REPLY',
                label: '🔄 Trocar p/ Ajudante',
            });
        }

        if (availabilityUrl) {
            buttonActions.push({
                id: `DISPONIBILIDADE:${partId}`,
                type: 'URL',
                url: availabilityUrl,
                label: '📅 Disponibilidade',
            });
        } else if (!canInvert) {
            // Fallback caso availabilityUrl não seja fornecida (respeita limite de 3 REPLY na Z-API)
            buttonActions.push({
                id: `DISPONIBILIDADE:${partId}`,
                type: 'REPLY',
                label: '📅 Disponibilidade',
            });
        }

        // 4º Botão: Onboarding de Web Push (se aplicável e se tivermos o publisherId)
        if (publisherId) {
            try {
                // Checa se o usuário já ativou as notificações push
                const { data: pushSubs } = await supabase
                    .from('push_subscriptions')
                    .select('id')
                    .eq('publisher_id', publisherId)
                    .limit(1);

                if (!pushSubs || pushSubs.length === 0) {
                    const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://rvm-designacoes-antigravity.vercel.app';
                    const pushUrl = `${baseUrl}/?portal=push-onboarding&pubId=${publisherId}`;

                    // Quando o botão de inversão está presente, mantemos no máximo 4 botões nativos (3 REPLY + 1 URL)
                    // e preservamos o link de onboarding de notificações no corpo do texto.
                    if (!canInvert) {
                        buttonActions.push({
                            id: `PUSH_ONBOARDING:${publisherId}`,
                            type: 'URL',
                            url: pushUrl,
                            label: '🔔 Ativar Notificações',
                        });
                    }

                    // Falback para PC (WhatsApp Web frequentemente não renderiza botões Z-API)
                    content += `\n\n🔔 *Ativar Notificações:*\nSe os botões abaixo não aparecerem (ex: PC), clique aqui para ativar os lembretes automáticos na tela:\n${pushUrl}`;
                }
            } catch (err) {
                console.warn('[zapiOrchestrator] Falha ao checar push_subscriptions:', err);
            }
        }

        // 3. Envia o texto da designação acompanhado dos botões nativos via send-button-actions
        let msgRes = await this.sendButtonActionsDirect(phone, content, buttonActions);

        // Fallback: se botões falharem por qualquer motivo, tenta send-button-list ou texto padrão
        let messageDefinitelyNotSent = msgRes.definitelyNotSent === true;
        if (!msgRes.success && !messageDefinitelyNotSent && !options?.strictRecovery) {
            console.warn('[zapiOrchestrator] Falha em send-button-actions, tentando send-button-list:', msgRes.error);
            const fallbackButtons = canInvert
                ? [
                    { id: `CONFIRMAR:${partId}`, label: '✅ Confirmar' },
                    { id: `RECUSAR:${partId}`, label: '❌ Não Poderei' },
                    { id: `INVERTER_TITULAR_AJUDANTE:${cleanPartId}`, label: '🔄 Trocar p/ Ajudante' },
                ]
                : [
                    { id: `CONFIRMAR:${partId}`, label: '✅ Confirmar' },
                    { id: `RECUSAR:${partId}`, label: '❌ Não Poderei' },
                    { id: `DISPONIBILIDADE:${partId}`, label: '📅 Disponibilidade' },
                ];
            msgRes = await this.sendButtonListDirect(phone, content, options?.alreadyConfirmed ? fallbackButtons.filter(b => !b.id.startsWith("CONFIRMAR:")) : fallbackButtons);
            messageDefinitelyNotSent = messageDefinitelyNotSent && msgRes.definitelyNotSent === true;
            if (!msgRes.success) {
                console.warn('[zapiOrchestrator] Falha em send-button-list, enviando texto puro:', msgRes.error);
                msgRes = await this.sendTextDirect(phone, content);
            }
        }

        const effectiveSuccess = imgRes.success || msgRes.success;
        const mainMessageId = msgRes.messageId || imgRes.messageId;

        // Registra o despacho para viabilizar causalidade e resolução de respostas no webhook
        const logType = idempotencyType || 'PUBLICACAO_S89';
        await this.logDispatch(
            partId,
            logType,
            phone,
            effectiveSuccess ? 'SUCCESS' : 'ERROR: ' + (msgRes.error || imgRes.error || 'unknown'),
            mainMessageId,
            publisherId
        );
        return { success: effectiveSuccess, completeDelivery: imgRes.success && msgRes.success && (!options?.strictRecovery || (!!imgRes.messageId && !!msgRes.messageId)), definitelyNotSent: imgRes.definitelyNotSent === true && messageDefinitelyNotSent, messageId: mainMessageId, error: msgRes.error || imgRes.error };
    }

    /**
     * Exclui uma mensagem enviada via Z-API ("Apagar para todos").
     * Deve ser chamada dentro da janela de até ~48h permitida pelo WhatsApp.
     */
    async deleteMessage(phone: string, messageId: string, deleteForMe: boolean = false): Promise<{ success: boolean; error?: string }> {
        if (!phone || !messageId) {
            return { success: false, error: 'Parâmetros phone e messageId são obrigatórios.' };
        }
        try {
            const { data, error } = await supabase.functions.invoke('send-whatsapp', {
                body: {
                    action: 'delete-message',
                    phone,
                    messageId,
                    deleteForMe,
                },
            });
            if (error) {
                return { success: false, error: error.message };
            }
            return { success: data?.success ?? true, error: data?.error };
        } catch (err) {
            return { success: false, error: err instanceof Error ? err.message : String(err) };
        }
    }

    /**
     * Revoga/apaga mensagens de envio de uma parte específica que tenham message_id gravado.
     */
    async revokeDispatchesForPart(partId: string): Promise<{ revokedCount: number; errors: string[] }> {
        const errors: string[] = [];
        let revokedCount = 0;
        try {
            const { data: logs, error } = await supabase
                .from('zapi_dispatch_log')
                .select('id, recipient_phone, message_id')
                .eq('part_id', partId)
                .eq('status', 'SUCCESS')
                .not('message_id', 'is', null);

            if (error || !logs || logs.length === 0) {
                return { revokedCount: 0, errors: error ? [error.message] : [] };
            }

            for (const log of logs) {
                if (!log.message_id || !log.recipient_phone) continue;
                const delRes = await this.deleteMessage(log.recipient_phone, log.message_id);
                if (delRes.success) {
                    revokedCount++;
                    await supabase
                        .from('zapi_dispatch_log')
                        .update({ status: 'REVOKED' })
                        .eq('id', log.id);
                } else {
                    errors.push(`Falha ao apagar msg ${log.message_id}: ${delRes.error || 'erro desconhecido'}`);
                }
            }
        } catch (err: any) {
            errors.push(err.message || String(err));
        }
        return { revokedCount, errors };
    }

    /**
     * Revoga/apaga todas as mensagens de publicação enviadas para uma semana.
     */
    async revokeWeekPublicationDispatches(weekParts: WorkbookPart[]): Promise<{ totalFound: number; revokedCount: number; errors: string[] }> {
        const partIds = weekParts.map(p => p.id);
        const allIds = Array.from(new Set([
            ...partIds,
            ...partIds.map(id => `${id}-titular`),
            ...partIds.map(id => `${id}-ajudante`),
        ]));

        const errors: string[] = [];
        let revokedCount = 0;

        try {
            const { data: logs, error } = await supabase
                .from('zapi_dispatch_log')
                .select('id, part_id, recipient_phone, message_id')
                .in('part_id', allIds)
                .eq('status', 'SUCCESS')
                .not('message_id', 'is', null);

            if (error || !logs) {
                return { totalFound: 0, revokedCount: 0, errors: error ? [error.message] : [] };
            }

            for (const log of logs) {
                if (!log.message_id || !log.recipient_phone) continue;
                const delRes = await this.deleteMessage(log.recipient_phone, log.message_id);
                if (delRes.success) {
                    revokedCount++;
                    await supabase
                        .from('zapi_dispatch_log')
                        .update({ status: 'REVOKED' })
                        .eq('id', log.id);
                } else {
                    errors.push(`Parte ${log.part_id}: ${delRes.error || 'falha ao excluir'}`);
                }
            }

            return { totalFound: logs.length, revokedCount, errors };
        } catch (err: any) {
            errors.push(err.message || String(err));
            return { totalFound: 0, revokedCount, errors };
        }
    }
}

export const zapiOrchestrator = new ZApiOrchestrator();
