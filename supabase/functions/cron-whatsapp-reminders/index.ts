// @ts-ignore
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
// @ts-ignore
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.42.0";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const supabase = createClient(supabaseUrl, supabaseKey);
const APP_BASE_URL = Deno.env.get("APP_BASE_URL") || "https://rvm-designacoes-antigravity.vercel.app";

// ============================================================================
// CONSTANTES E TIPOS
// ============================================================================

/** Partes automáticas que NÃO recebem lembretes individuais */
const NOISE_PARTS = [
    'cântico', 'cantico', 'oração inicial', 'oracao inicial',
    'comentários iniciais', 'comentarios iniciais',
    'comentários finais', 'comentarios finais',
    'elogios e conselhos', 'elogios',
];

/** Conditions que gozam de aquiescência tácita (não precisam confirmar para receber lembretes) */
const ACQUIESCENCE_CONDITIONS = ['Ancião', 'Anciao', 'Servo Ministerial'];

/**
 * Classifica se a parte é elegível a lembretes automáticos e cobranças (Regra Emergencial 2026-12-18).
 * Apenas Estudantes com Ajudante na FSM e Leitura da Bíblia recebem lembretes e cobranças.
 * Discurso de estudante e demais partes individuais NÃO recebem lembretes nem cobrança.
 */
function isPartEligibleForReminders(part: { tipo_parte?: string; part_title?: string; funcao?: string }): boolean {
    const tipo = (part.tipo_parte || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const titulo = (part.part_title || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const funcao = (part.funcao || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    // 1. Leitura da Bíblia SEMPRE recebe lembretes
    if (tipo.includes('leitura da biblia') || titulo.includes('leitura da biblia')) {
        return true;
    }

    // 2. Se for Ajudante de uma demonstração, recebe lembretes
    if (funcao === 'ajudante') {
        return true;
    }

    // 3. Se for Discurso: é parte individual -> NÃO recebe lembretes
    if (tipo.includes('discurso') || titulo.includes('discurso')) {
        return false;
    }

    // 4. Modalidades de estudante da FSM com diálogo (exigem ajudante) -> recebem lembretes
    const isDialogue = 
        tipo.includes('conversa') ||
        tipo.includes('iniciando') ||
        tipo.includes('cultivando') ||
        tipo.includes('explicando') ||
        tipo.includes('fazendo discipulo') ||
        tipo.includes('demonstracao');

    if (isDialogue) {
        return true;
    }

    // 5. Demais partes individuais (Tesouros, Joias, NVC, EBC, Orações, Presidente) -> NÃO recebem lembretes
    return false;
}

const DIAS_PT = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MESES_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

interface PublisherData {
    id: string;
    name: string;
    phone: string;
    gender: string;      // 'brother' | 'sister'
    condition: string;   // 'Ancião' | 'Servo Ministerial' | 'Publicador'
    funcao: string | null;
    requestedNoParticipation: boolean;
    isHelperOnly: boolean;
    isNotQualified: boolean;
    notQualifiedReason: string;
    noParticipationReason: string;
    isIndefinitelyPaused: boolean;
    indefinitePauseReason: string;
    role: string;
    email?: string;
    isServing?: boolean;
    congregationRoles?: string[];
}

interface PartData {
    id: string;
    tipo_parte: string;
    part_title: string;
    week_id: string;
    status: string;
    funcao: string;               // 'Titular' | 'Ajudante'
    raw_publisher_name: string;
    resolved_publisher_id: string | null;
    resolved_publisher_name: string | null;
    section: string;
    seq: number;
    needs_reassignment: boolean;
    reassignment_reason?: string | null;
    reassignment_marked_at?: string | null;
    reassignment_incident_id?: string | null;
    reassignment_kind?: string | null;
    reassignment_resolution?: string | null;
    is_chairman_derived?: boolean | null;
}

// ============================================================================
// FUNÇÕES UTILITÁRIAS (preservadas do original + novas)
// ============================================================================

async function checkDispatched(partId: string, dispatchType: string) {
    const { data } = await supabase
        .from('zapi_dispatch_log')
        .select('id')
        .or(`part_id.eq.${partId},part_id.eq.${partId}-titular,part_id.eq.${partId}-ajudante`)
        .eq('dispatch_type', dispatchType)
        .eq('status', 'SUCCESS')
        .limit(1)
        .maybeSingle();
    return !!data;
}


let globalQueue: any[] = [];

function enqueueWhatsApp(
    type: string,
    phone: string,
    message: string,
    options?: any,
    partId?: string,
    extraPayload?: { publisherId?: string; isLackOfConfirmation?: boolean }
) {
    globalQueue.push({
        type,
        payload: {
            phone,
            message,
            options,
            partId,
            publisherId: extraPayload?.publisherId,
            isLackOfConfirmation: extraPayload?.isLackOfConfirmation ?? (type === 'COBRANCA_72H')
        }
    });
}

async function triggerHeadlessQueueConsumer() {
    const GITHUB_PAT = Deno.env.get('GITHUB_PAT');
    const REPO_OWNER = Deno.env.get('GITHUB_REPO_OWNER') ?? 'EliezerRosa';
    const REPO_NAME = Deno.env.get('GITHUB_REPO_NAME') ?? 'RVM-Designacoes-Antigravity';

    if (!GITHUB_PAT) {
        console.error("GITHUB_PAT não encontrado. Não posso acordar o GitHub Actions.");
        return;
    }

    const res = await fetch(`https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/dispatches`, {
        method: 'POST',
        headers: {
            'Accept': 'application/vnd.github+json',
            'Authorization': `Bearer ${GITHUB_PAT}`,
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': 'Supabase-Edge-Function'
        },
        body: JSON.stringify({
            event_type: "consume-whatsapp-queue"
        })
    });
    if (!res.ok) {
        console.error("Falha ao disparar consumer:", await res.text());
    } else {
        console.log("Consumer disparado no GitHub Actions.");
    }
}


async function getOrCreateConfirmationToken(partId: string, publisherId: string): Promise<string | null> {
    const nowIso = new Date().toISOString();
    const { data: existing, error: existingError } = await supabase
        .from('confirmation_portal_tokens')
        .select('token')
        .eq('part_id', partId)
        .eq('publisher_id', publisherId)
        .is('used_at', null)
        .gt('expires_at', nowIso)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

    if (existingError) {
        console.error(`[cron] Falha ao buscar token de confirmação para a parte ${partId}:`, existingError);
        return null;
    }
    if (existing?.token) return String(existing.token);

    const { data: created, error: createError } = await supabase
        .from('confirmation_portal_tokens')
        .insert({ part_id: partId, publisher_id: publisherId })
        .select('token')
        .single();

    if (createError || !created?.token) {
        console.error(`[cron] Falha ao criar token de confirmação para a parte ${partId}:`, createError);
        return null;
    }

    return String(created.token);
}

/** Verifica se um tipo de parte é "ruído" (não recebe lembretes individuais) */
function isNoisePart(tipoParte: string): boolean {
    const lower = tipoParte.toLowerCase().trim();
    return NOISE_PARTS.some(noise => lower.includes(noise));
}

/** Saudação dinâmica pelo fuso horário de Brasília (UTC-3) */
function getGreeting(): string {
    const now = new Date();
    // Converter para hora de Brasília (UTC-3)
    const brasiliaHour = (now.getUTCHours() - 3 + 24) % 24;
    if (brasiliaHour >= 5 && brasiliaHour < 12) return 'Bom dia';
    if (brasiliaHour >= 12 && brasiliaHour < 18) return 'Boa tarde';
    return 'Boa noite';
}

/** Pronome pelo gênero do publisher */
function getHonorific(gender: string): string {
    return gender === 'sister' ? 'Irmã' : 'Irmão';
}

/** Formata a data da reunião para exibição */
function formatMeetingDate(date: Date): string {
    return `${DIAS_PT[date.getDay()]}, ${date.getDate()} de ${MESES_PT[date.getMonth()]}`;
}

interface MeetingScheduleRotationCfg {
    effectiveFrom: string;
    midweekDow: number;
    midweekTime?: string;
}
interface MeetingScheduleCfg {
    current?: { midweekDow?: number; midweekTime?: string };
    rotations?: MeetingScheduleRotationCfg[];
}
let activeMeetingScheduleCfg: MeetingScheduleCfg | null = null;

function resolveEffectiveMidweekDowForCron(weekId: string, meetingDays: Record<string, number>): number {
    const override = meetingDays[weekId];
    if (typeof override === 'number' && override >= 0 && override <= 6) return override;

    const dp = weekId.split('-');
    if (dp.length === 3 && activeMeetingScheduleCfg) {
        const baseUtc = new Date(Date.UTC(parseInt(dp[0]), parseInt(dp[1]) - 1, parseInt(dp[2])));
        const rotations = Array.isArray(activeMeetingScheduleCfg.rotations) ? [...activeMeetingScheduleCfg.rotations] : [];
        rotations.sort((a, b) => String(b.effectiveFrom || '').localeCompare(String(a.effectiveFrom || '')));
        for (const rot of rotations) {
            if (!rot?.effectiveFrom || typeof rot.midweekDow !== 'number') continue;
            const d = new Date(baseUtc.getTime());
            d.setUTCDate(d.getUTCDate() + ((rot.midweekDow - d.getUTCDay() + 7) % 7));
            if (d.toISOString().slice(0, 10) >= rot.effectiveFrom) {
                return rot.midweekDow;
            }
        }
        const curDow = activeMeetingScheduleCfg.current?.midweekDow;
        if (typeof curDow === 'number' && curDow >= 0 && curDow <= 6) return curDow;
    }
    return 4; // fallback quinta-feira
}

/** Calcula a data da reunião a partir do week_id, exceções pontuais e rodízio anual */
function calculateMeetingDate(weekId: string, meetingDays: Record<string, number>): Date | null {
    const dp = weekId.split('-');
    if (dp.length !== 3) return null;
    const baseDate = new Date(parseInt(dp[0]), parseInt(dp[1]) - 1, parseInt(dp[2]));
    const dow = resolveEffectiveMidweekDowForCron(weekId, meetingDays);
    const daysToMeeting = (dow - baseDate.getDay() + 7) % 7;
    const meetingDate = new Date(baseDate);
    meetingDate.setDate(meetingDate.getDate() + daysToMeeting);
    return meetingDate;
}

// ============================================================================
// BUILDERS DE MENSAGEM (Templates por tipo de parte)
// ============================================================================

function buildReminderMessage(
    part: PartData,
    pub: PublisherData,
    meetingDateLabel: string,
    reminderLabel: string,
    partnerInfo?: string
): string {
    const greeting = getGreeting();
    const honorific = getHonorific(pub.gender);
    const tipoParte = part.tipo_parte || '';
    const titulo = part.part_title || '';

    let body = `${greeting}, ${honorific} ${pub.name}! Saudações.\n\n`;
    body += `Lembrando que ${reminderLabel} para sua designação na reunião de *${meetingDateLabel}*:\n\n`;
    body += `📖 *Parte:* ${tipoParte}\n`;
    if (titulo) body += `🎯 *Tema:* ${titulo}\n`;

    // Templates por tipo de parte
    const lower = tipoParte.toLowerCase();
    if (lower.includes('leitura da bíblia') || lower.includes('leitura da biblia')) {
        body += `\n📗 Pratique a leitura em voz alta para aprimorar a fluência e a pronúncia clara.`;
    } else if (lower.includes('iniciando') || lower.includes('cultivando') || lower.includes('fazendo disc') || lower.includes('explicando')) {
        body += `\n🎭 Lembre-se de ensaiar a demonstração com antecedência.`;
        if (partnerInfo) {
            body += `\n👥 Companheiro(a) de designação: ${partnerInfo}`;
        }
    } else if (lower.includes('discurso tesouros') || lower.includes('joias espirituais')) {
        body += `\n🎤 Revise bem o conteúdo e o tempo disponível para o seu discurso.`;
    } else if (lower.includes('dirigente ebc') || lower.includes('leitor ebc')) {
        body += `\n📚 Prepare-se bem para conduzir/ler o estudo com clareza e edificação.`;
    } else if (lower.includes('presidente')) {
        body += `\n🎙️ Revise a programação da reunião para conduzir com fluidez.`;
    } else if (lower.includes('oração final') || lower.includes('oracao final')) {
        body += `\n🙏 Prepare uma oração que reflita os pontos principais abordados na reunião.`;
    }

    body += `\n\nQue Jeová abençoe a sua preparação! ✨`;
    return body;
}

function buildChargeD9Message(
    part: PartData,
    pub: PublisherData,
    meetingDateLabel: string,
    confirmLink: string
): string {
    const greeting = getGreeting();
    const honorific = getHonorific(pub.gender);

    let msg = `${greeting}, ${honorific} ${pub.name}! Saudações.\n\n`;
    msg += `Você tem uma designação programada para a reunião de *${meetingDateLabel}*:\n\n`;
    msg += `📖 *Parte:* ${part.tipo_parte}\n`;
    if (part.part_title) msg += `🎯 *Tema:* ${part.part_title}\n`;
    msg += `\nAinda não recebemos sua confirmação. Por favor, confirme se poderá realizar esta parte clicando no link abaixo:\n`;
    msg += `👉 ${confirmLink}\n\n`;
    msg += `Se não puder, use o mesmo link para nos avisar com antecedência. Contamos com sua cooperação! Que Jeová o(a) abençoe. 🙏`;
    return msg;
}

// ============================================================================
// CICLO DE PENDÊNCIAS (72H) E INTERAÇÕES
// ============================================================================

async function runContinuousReminderCycle(
    parts: PartData[],
    publishers: PublisherData[],
    meetingDays: Record<string, number>
): Promise<number> {
    let sentCount = 0;

    for (const part of parts) {
        if (isNoisePart(part.tipo_parte)) continue;
        if (part.status !== 'PROPOSTA') continue; // only pending confirmation

        // Regra Emergencial 2026-12-18: apenas Estudantes com Ajudante e Leitura da Bíblia recebem cobrança
        if (!isPartEligibleForReminders(part)) continue;

        const s89Sent = await checkDispatched(part.id, 'PUBLICACAO_S89');
        if (!s89Sent) continue;

        let pub: PublisherData | undefined;
        if (part.resolved_publisher_id) {
            pub = publishers.find(p => p.id === part.resolved_publisher_id);
        }
        if (!pub && part.raw_publisher_name) {
            pub = publishers.find(p => p.name.trim() === part.raw_publisher_name.trim());
        }
        if (!pub || !pub.phone) continue;

        // Aquiescência tácita doesn't need to be chased
        if (ACQUIESCENCE_CONDITIONS.includes(pub.condition)) continue;

        const { data: latestDispatch } = await supabase
            .from('zapi_dispatch_log')
            .select('dispatched_at, message_id')
            .or(`part_id.eq.${part.id},part_id.eq.${part.id}-titular,part_id.eq.${part.id}-ajudante`)
            .eq('recipient_phone', pub.phone)
            .eq('status', 'SUCCESS')
            .order('dispatched_at', { ascending: false })
            .limit(1)
            .maybeSingle();

        if (latestDispatch) {
            const dispatchTime = new Date(latestDispatch.dispatched_at);
            // B4 Fix: Calcular diferença em DIAS de calendário (BRT)
            const nowBRT = new Date(Date.now() - 3 * 60 * 60 * 1000);
            const utcToday = Date.UTC(nowBRT.getUTCFullYear(), nowBRT.getUTCMonth(), nowBRT.getUTCDate());

            const dispatchBRT = new Date(dispatchTime.getTime() - 3 * 60 * 60 * 1000);
            const utcDispatch = Date.UTC(dispatchBRT.getUTCFullYear(), dispatchBRT.getUTCMonth(), dispatchBRT.getUTCDate());

            const diffDays = Math.round((utcToday - utcDispatch) / (1000 * 60 * 60 * 24));

            if (diffDays >= 3) {
                let msg = '';
                const options: any = {};
                let isRepublish = false;

                const meetingDate = calculateMeetingDate(part.week_id, meetingDays);
                const meetingDateLabel = meetingDate ? formatMeetingDate(meetingDate) : 'próxima reunião';
                const honorific = getHonorific(pub.gender);
                const partLabel = part.part_title || part.tipo_parte || 'designação';

                if (latestDispatch.message_id) {
                    // Tem message_id: Faz a cobrança por Reply
                    msg = `Olá, ${honorific} ${pub.name}! Saudações.\n\n` +
                        `Gostaríamos de lembrar sobre a sua designação de *${partLabel}*, programada para a reunião de *${meetingDateLabel}*.\n\n` +
                        `Ainda não recebemos sua confirmação. Por favor, nos avise se poderá realizar esta parte respondendo a esta mensagem ou selecionando as opções. Contamos com você! 🙏`;
                    options.referenceMessageId = latestDispatch.message_id;
                } else {
                    // NÃO tem message_id (legado): Republica o S-89 original!
                    if (!meetingDate) continue;
                    const confirmationToken = await getOrCreateConfirmationToken(part.id, pub.id);
                    if (!confirmationToken) continue;

                    const confirmParams = new URLSearchParams({
                        portal: 'confirm',
                        partId: part.id,
                        publisherId: pub.id,
                        token: confirmationToken,
                    });
                    const confirmLink = `${APP_BASE_URL}/?${confirmParams.toString()}`;
                    msg = buildChargeD9Message(part, pub, meetingDateLabel, confirmLink);
                    isRepublish = true;
                }

                enqueueWhatsApp('COBRANCA_72H', pub.phone, msg, options, part.id, {
                    publisherId: pub.id,
                    isLackOfConfirmation: true,
                });
                sentCount++;
            }
        }
    }
    return sentCount;
}

// ============================================================================
// CICLO DE REPETIÇÃO 72H — DECISÕES PENDENTES DA LIDERANÇA (C.1 / C.2)
// Mesmo temporizador de 3 dias de calendário (BRT) do COBRANCA_72H.
// Envia os 3 botões SOMENTE para SEC + SRVM titular + Admin.
// ============================================================================

async function sendButtonActionsViaEdge(
    phone: string,
    message: string,
    buttonActions: Array<{ id: string; type: 'REPLY'; label: string }>,
    referenceMessageId?: string | null
): Promise<{ ok: boolean; messageId?: string; detail: string }> {
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    if (cleanPhone.length < 10) return { ok: false, detail: 'invalid_phone' };
    try {
        const payload: Record<string, unknown> = {
            action: 'send-button-actions',
            phone: cleanPhone,
            message,
            buttonActions,
        };
        if (referenceMessageId) {
            payload.referenceMessageId = referenceMessageId;
        }
        const res = await fetch(`${supabaseUrl}/functions/v1/send-whatsapp`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': supabaseKey,
                'Authorization': `Bearer ${supabaseKey}`,
                'x-bot-token': supabaseKey,
            },
            body: JSON.stringify(payload),
        });
        const text = await res.text();
        let ok = res.ok;
        let messageId: string | undefined;
        try {
            const parsed = JSON.parse(text);
            ok = ok && parsed.success !== false;
            if (parsed.messageId) messageId = String(parsed.messageId);
        } catch { /* ignore */ }
        return { ok, messageId, detail: `HTTP ${res.status}` };
    } catch (err: any) {
        return { ok: false, detail: err?.message || 'fetch_error' };
    }
}

async function sendTextViaEdge(
    phone: string,
    message: string
): Promise<{ ok: boolean; messageId?: string; detail: string }> {
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    if (cleanPhone.length < 10) return { ok: false, detail: 'invalid_phone' };
    try {
        const res = await fetch(`${supabaseUrl}/functions/v1/send-whatsapp`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': supabaseKey,
                'Authorization': `Bearer ${supabaseKey}`,
                'x-bot-token': supabaseKey,
            },
            body: JSON.stringify({
                action: 'send-text',
                phone: cleanPhone,
                message,
            }),
        });
        const text = await res.text();
        let ok = res.ok;
        let messageId: string | undefined;
        try {
            const parsed = JSON.parse(text);
            ok = ok && parsed.success !== false;
            if (parsed.messageId) messageId = String(parsed.messageId);
        } catch { /* ignore */ }
        return { ok, messageId, detail: `HTTP ${res.status}` };
    } catch (err: any) {
        return { ok: false, detail: err?.message || 'fetch_error' };
    }
}

async function logDispatchDirect(
    partId: string | null,
    dispatchType: string,
    phone: string,
    status: 'SUCCESS' | 'ERROR',
    messageId?: string | null,
    publisherId?: string | null
): Promise<void> {
    try {
        const cleanPhone = String(phone || '').replace(/\D/g, '');
        await supabase.from('zapi_dispatch_log').insert({
            part_id: partId,
            dispatch_type: dispatchType,
            recipient_phone: cleanPhone || phone || '',
            status,
            message_id: messageId || null,
            publisher_id: publisherId || null,
        });
    } catch (err) {
        console.warn('[cron] Falha não-bloqueante ao registrar zapi_dispatch_log:', err);
    }
}

// ============================================================================
// CICLO DIÁRIO 08h BRT — LEMBRETE DE INVERSÃO BILATERAL FSM PENDENTE
// Envia lembrete diário às 08h BRT SOMENTE ao parceiro afetado com os 2 botões
// nativos (✅ Aceitar inversão / ❌ Manter como está) enquanto `status = pending`.
// Auto-expira/cancela pedidos obsoletos e reporta pendências no relatório das 08h.
// ============================================================================

function getBrtDateKey(d: Date): string {
    const brt = new Date(d.getTime() - 3 * 60 * 60 * 1000);
    const yyyy = brt.getUTCFullYear();
    const mm = String(brt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(brt.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

async function runFsmRoleInversionDailyReminderCycle(
    parts: PartData[],
    publishers: PublisherData[],
    meetingDays: Record<string, number>,
    today: Date
): Promise<{ sentCount: number; reportLines: string[] }> {
    let sentCount = 0;
    const reportLines: string[] = [];

    const { data: pendingReqs, error } = await supabase
        .from('fsm_role_inversion_requests')
        .select('*')
        .eq('status', 'pending')
        .order('requested_at', { ascending: true });

    if (error || !pendingReqs || pendingReqs.length === 0) {
        return { sentCount, reportLines };
    }

    const todayBrtKey = getBrtDateKey(new Date());
    const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const nowIso = new Date().toISOString();

    for (const req of pendingReqs) {
        const meetingDate = calculateMeetingDate(String(req.week_id || ''), meetingDays);
        if (meetingDate && meetingDate < startOfToday) {
            await supabase
                .from('fsm_role_inversion_requests')
                .update({
                    status: 'expired',
                    responded_at: nowIso,
                    updated_at: nowIso,
                    response_note: 'Expirado automaticamente após a data da reunião sem resposta do parceiro.',
                })
                .eq('id', req.id);
            continue;
        }

        const titularPart = parts.find((p) => String(p.id) === String(req.titular_part_id));
        const assistantPart = parts.find((p) => String(p.id) === String(req.assistant_part_id));
        const partsValid =
            Boolean(titularPart && assistantPart) &&
            String(titularPart!.resolved_publisher_id || '') === String(req.requester_publisher_id || '') &&
            String(assistantPart!.resolved_publisher_id || '') === String(req.partner_publisher_id || '');

        if (!partsValid) {
            await supabase
                .from('fsm_role_inversion_requests')
                .update({
                    status: 'cancelled',
                    responded_at: nowIso,
                    updated_at: nowIso,
                    response_note: 'Cancelado automaticamente por alteração prévia da designação.',
                })
                .eq('id', req.id);
            continue;
        }

        const partner = publishers.find((p) => String(p.id) === String(req.partner_publisher_id));
        const partnerPhone = String(partner?.phone || '').replace(/\D/g, '');
        const meetingLabel = meetingDate ? formatMeetingDate(meetingDate) : String(req.week_id || '');
        const partTitle = String(req.part_title || titularPart?.part_title || titularPart?.tipo_parte || 'Demonstração');

        reportLines.push(
            `🔄 Inversão pendente (${meetingLabel} · ${partTitle}): *${req.requester_publisher_name}* → aguarda confirmação de *${req.partner_publisher_name}* no WhatsApp.`
        );

        if (partnerPhone.length < 10) continue;

        // Idempotência diária BRT: se já houve pedido inicial ou lembrete hoje, não duplicar
        const { data: latestInvLog } = await supabase
            .from('zapi_dispatch_log')
            .select('dispatched_at')
            .eq('part_id', String(req.assistant_part_id))
            .in('dispatch_type', ['PEDIDO_INVERSAO_FSM', 'LEMBRETE_INVERSAO_FSM'])
            .eq('status', 'SUCCESS')
            .order('dispatched_at', { ascending: false })
            .limit(1)
            .maybeSingle();

        if (latestInvLog?.dispatched_at) {
            const lastKey = getBrtDateKey(new Date(latestInvLog.dispatched_at));
            if (lastKey === todayBrtKey) {
                continue;
            }
        }

        const greeting = getGreeting();
        const honorific = getHonorific(partner?.gender || 'brother');
        const msg =
            `🔔 *Lembrete — Pedido de Inversão de Papéis Aguardando Confirmação*\n\n` +
            `${greeting}, ${honorific} *${req.partner_publisher_name}*! 🙏\n\n` +
            `Passando apenas para lembrar que *${req.requester_publisher_name}* solicitou inverter os papéis com você na demonstração *${partTitle}* da reunião de *${meetingLabel}*:\n\n` +
            `• *Novo Titular:* ${req.partner_publisher_name}\n` +
            `• *Novo Ajudante:* ${req.requester_publisher_name}\n\n` +
            `⚠️ *Precisa da sua confirmação:* enquanto você não tocar em um dos botões abaixo, os papéis permanecem como foram originalmente designados.\n\n` +
            `O que prefere fazer?`;

        const sendRes = await sendButtonActionsViaEdge(
            partnerPhone,
            msg,
            [
                { id: `ACEITAR_INVERSAO:${req.id}`, type: 'REPLY', label: '✅ Aceitar inversão' },
                { id: `RECUSAR_INVERSAO:${req.id}`, type: 'REPLY', label: '❌ Manter como está' },
            ],
            req.partner_dispatch_message_id || null
        );

        await logDispatchDirect(
            String(req.assistant_part_id),
            'LEMBRETE_INVERSAO_FSM',
            partnerPhone,
            sendRes.ok ? 'SUCCESS' : 'ERROR',
            sendRes.messageId || null,
            String(req.partner_publisher_id)
        );

        if (sendRes.ok) {
            sentCount++;
        }
    }

    return { sentCount, reportLines };
}

async function runLeadershipDecisionReminderCycle(
    parts: PartData[],
    publishers: PublisherData[],
    meetingDays: Record<string, number>,
    today: Date
): Promise<number> {
    let sentCount = 0;

    // 1. Resolve decisores com botões: SOMENTE SEC + SRVM titular + Admin
    const adminTails = new Map<string, string>(); // tail10 -> clean phone
    const adminPublisherIds = new Set<string>();
    const adminEmails = new Set<string>();
    const decisionTargets = new Map<string, { phone: string; name: string; isAdmin: boolean }>();

    try {
        const { data: admCfg } = await supabase
            .from('app_settings')
            .select('value')
            .eq('key', 'zapi_admin_phones')
            .maybeSingle();
        if (Array.isArray(admCfg?.value)) {
            for (const raw of admCfg.value) {
                const d = String(raw || '').replace(/\D/g, '');
                if (d.length >= 10) {
                    const tail = d.slice(-10);
                    adminTails.set(tail, d);
                    decisionTargets.set(tail, { phone: d, name: 'Admin', isAdmin: true });
                }
            }
        }
    } catch { /* ignore */ }

    try {
        const { data: adminProfiles } = await supabase
            .from('profiles')
            .select('publisher_id, email')
            .eq('role', 'admin');
        for (const ap of adminProfiles || []) {
            if (ap.publisher_id) adminPublisherIds.add(String(ap.publisher_id));
            if (ap.email) adminEmails.add(String(ap.email).trim().toLowerCase());
        }
    } catch { /* ignore */ }

    for (const pub of publishers) {
        if (pub.isServing === false || !pub.phone) continue;
        const d = String(pub.phone).replace(/\D/g, '');
        if (d.length < 10) continue;
        const tail = d.slice(-10);
        const roles = new Set<string>(pub.congregationRoles || []);
        const funcao = String(pub.funcao || '');
        const funcaoLower = funcao.toLowerCase();
        const pubEmail = String((pub as any).email || '').trim().toLowerCase();
        const isSec = roles.has('secretary') || funcaoLower.includes('secretário') || funcaoLower.includes('secretario');
        const isSrvmTitular =
            roles.has('rvm_overseer') ||
            (funcao.includes('Superintendente da Reunião Vida e Ministério') && !funcaoLower.includes('ajudante'));
        const isAdmin =
            pub.role === 'admin' ||
            adminPublisherIds.has(String(pub.id)) ||
            (pubEmail.length > 0 && adminEmails.has(pubEmail)) ||
            adminTails.has(tail);

        if (isSec || isSrvmTitular || isAdmin) {
            decisionTargets.set(tail, { phone: d, name: pub.name || 'Líder', isAdmin });
        }
    }

    if (decisionTargets.size === 0) return 0;

    const nowBRT = new Date(Date.now() - 3 * 60 * 60 * 1000);
    const utcToday = Date.UTC(nowBRT.getUTCFullYear(), nowBRT.getUTCMonth(), nowBRT.getUTCDate());

    for (const part of parts) {
        if (part.is_chairman_derived || isNoisePart(part.tipo_parte)) continue;
        if (!part.needs_reassignment) continue;

        const reasonRaw = String(part.reassignment_reason || '').trim();
        const reasonLower = reasonRaw.toLowerCase();
        const explicitResolution = part.reassignment_resolution ? String(part.reassignment_resolution).trim() : null;
        const explicitKind = part.reassignment_kind ? String(part.reassignment_kind).trim() : null;

        // Já houve decisão registrada → encerra repetição 72h (Modelo 1 determinístico + fallback legado)
        if (explicitResolution !== null) {
            if (explicitResolution !== 'open') continue;
        } else if (
            reasonLower.includes('substituição autorizada') ||
            reasonLower.includes('substituicao autorizada') ||
            reasonLower.includes('decisão manual escolhida') ||
            reasonLower.includes('decisao manual escolhida') ||
            reasonLower.includes('mantido esta vez')
        ) {
            continue;
        }

        // Apenas casos C.1 (exclusão/inativação) ou C.2 (privilégio/condição)
        let isRemoved = false;
        let isPrivilege = false;
        if (explicitKind !== null) {
            isRemoved = explicitKind === 'removed';
            isPrivilege = explicitKind === 'privilege';
        } else {
            isRemoved =
                reasonLower.includes('excluído do cadastro') ||
                reasonLower.includes('excluido do cadastro') ||
                reasonLower.includes('inativado') ||
                reasonLower.includes('removido do');
            isPrivilege =
                reasonLower.includes('privilégio') ||
                reasonLower.includes('privilegio') ||
                reasonLower.includes('ajuste de privilégio') ||
                reasonLower.includes('ajuste de privilegio');
        }

        if (!isRemoved && !isPrivilege) continue;

        const meetingDate = calculateMeetingDate(part.week_id, meetingDays);
        if (!meetingDate || meetingDate < today) continue;

        const prefix = isRemoved ? 'TROCAR_EXCLUIDO' : 'TROCAR_PRIVILEGIO';
        const kindLabel = isRemoved ? 'Exclusão/Inativação no Cadastro' : 'Alteração de Privilégio';
        const meetingDateLabel = formatMeetingDate(meetingDate);
        const partLabel = part.part_title || part.tipo_parte || 'Designação';
        const assigneeName = part.resolved_publisher_name || part.raw_publisher_name || 'Publicador';
        const incidentId = part.reassignment_incident_id ? String(part.reassignment_incident_id).trim() : null;
        const idSuffix = incidentId ? `${part.id}:${incidentId}` : part.id;

        const buttons: Array<{ id: string; type: 'REPLY'; label: string }> = [
            { id: `${prefix}_SIM:${idSuffix}`, type: 'REPLY', label: '✅ Sim, trocar agora' },
            { id: `${prefix}_NAO:${idSuffix}`, type: 'REPLY', label: '✏️ Decidir manual' },
            { id: `${prefix}_MANTER:${idSuffix}`, type: 'REPLY', label: '❌ Manter esta vez' },
        ];

        for (const target of decisionTargets.values()) {
            const tail8 = target.phone.slice(-8);
            let logsQuery = supabase
                .from('zapi_dispatch_log')
                .select('dispatched_at, message_id, recipient_phone')
                .in('dispatch_type', ['ALERTA_EXCLUSAO_DECISAO', 'ALERTA_PRIVILEGIO_DECISAO', 'COBRANCA_DECISAO_72H'])
                .eq('status', 'SUCCESS')
                .order('dispatched_at', { ascending: false })
                .limit(20);
            logsQuery = incidentId ? logsQuery.eq('incident_id', incidentId) : logsQuery.eq('part_id', part.id);
            const { data: logs } = await logsQuery;

            const matchingLog = (logs || []).find((l: any) =>
                String(l.recipient_phone || '').replace(/\D/g, '').endsWith(tail8)
            );

            const referenceIso = matchingLog?.dispatched_at || part.reassignment_marked_at;
            if (!referenceIso) continue;

            const refDate = new Date(referenceIso);
            if (Number.isNaN(refDate.getTime())) continue;
            const refBRT = new Date(refDate.getTime() - 3 * 60 * 60 * 1000);
            const utcRef = Date.UTC(refBRT.getUTCFullYear(), refBRT.getUTCMonth(), refBRT.getUTCDate());
            const diffDays = Math.round((utcToday - utcRef) / (1000 * 60 * 60 * 24));

            if (diffDays < 3) continue;

            let msg =
                `⏰ *Lembrete de Decisão Pendente — ${kindLabel}*\n\n` +
                `👤 *Designado atual:* ${assigneeName}\n` +
                `📖 *Parte:* ${partLabel}\n` +
                `📅 *Reunião:* ${meetingDateLabel}\n` +
                `📝 *Detalhe:* ${reasonRaw}\n\n` +
                `Ainda aguardamos a decisão para esta parte. Selecione uma das opções abaixo:`;

            if (target.isAdmin) {
                msg += `\n\n🛡️ *Visão Admin:* parte \`${part.id.slice(0, 8)}\`${incidentId ? ` · incidente \`${incidentId.slice(0, 8)}\`` : ''} · pendência há ${diffDays} dia(s).`;
            }

            const sendRes = await sendButtonActionsViaEdge(target.phone, msg, buttons, matchingLog?.message_id || null);
            try {
                await supabase.from('zapi_dispatch_log').insert({
                    part_id: part.id,
                    incident_id: incidentId,
                    dispatch_type: 'COBRANCA_DECISAO_72H',
                    recipient_phone: target.phone,
                    status: sendRes.ok ? 'SUCCESS' : `ERROR: ${sendRes.detail}`,
                    message_id: sendRes.messageId || null,
                });
            } catch { /* non-blocking */ }

            if (sendRes.ok) {
                sentCount++;
            }
        }
    }

    return sentCount;
}

async function fetchDailyInteractionsReport(): Promise<string[]> {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const { data: interactions } = await supabase
        .from('zapi_smart_interactions')
        .select('*')
        .gte('created_at', yesterday);

    if (!interactions || interactions.length === 0) return [];

    const total = interactions.length;
    const ignored = interactions.filter((i: any) => i.action_taken === 'IGNORED_DUE_TO_INVARIANT');
    const valid = total - ignored.length;

    let text = `🤖 *Inteligência Z-API (Últimas 24h)*\n`;
    text += `• ${valid} interações processadas com sucesso.\n`;

    if (ignored.length > 0) {
        text += `• ${ignored.length} mensagens ignoradas (sem disparo recente ou não publicador).\n`;
        const names = Array.from(new Set(ignored.map((i: any) => i.publisher_name).filter(Boolean)));
        if (names.length > 0) {
            text += `⚠️ Veja as mensagens recebidas e a reação do app no log do Monitor, relativas aos publicadores: ${names.join(', ')}.\n`;
        } else {
            text += `⚠️ Veja as mensagens recebidas e a reação do app no log do Monitor.\n`;
        }
    }
    return [text];
}

// ============================================================================
// AUTO-REPARO DE DESIGNAÇÕES VIA Z-API SMART (GHOSTING INVERTIDO)
// ============================================================================

async function autoRepairConfirmedParts(parts: PartData[]): Promise<string[]> {
    const reports: string[] = [];
    const pendingParts = parts.filter(p => p.status === 'PROPOSTA');

    if (pendingParts.length === 0) return reports;

    const partIds = pendingParts.map(p => p.id);

    // Busca interações smart que detectaram intenção de CONFIRMAR para essas partes
    const { data: interactions, error } = await supabase
        .from('zapi_smart_interactions')
        .select('workbook_part_id, detected_intent, publisher_id')
        .in('workbook_part_id', partIds)
        .eq('detected_intent', 'CONFIRMAR');

    if (error || !interactions || interactions.length === 0) return reports;

    const partsToRepair = new Set<string>();

    for (const interaction of interactions) {
        const part = parts.find(p => p.id === interaction.workbook_part_id);
        if (!part) continue;

        // BINDING SEGURO: Usar o ID oficial do publicador
        // Evita qualquer ambiguidade textual e regex
        if (interaction.publisher_id && part.resolved_publisher_id) {
            if (String(interaction.publisher_id) === String(part.resolved_publisher_id)) {
                partsToRepair.add(part.id);
            }
        }
    }

    for (const partId of partsToRepair) {
        const part = parts.find(p => p.id === partId);
        if (!part) continue;

        // Auto-reparo
        const nowIso = new Date().toISOString();
        const { error: updateError } = await supabase
            .from('workbook_parts')
            .update({
                status: 'DESIGNADA',
                status_changed_at: nowIso,
                updated_at: nowIso
            })
            .eq('id', partId);

        if (!updateError) {
            part.status = 'DESIGNADA'; // Atualiza em memória para o cron pegar nos lembretes D-9/D-7
            const pubName = part.resolved_publisher_name || part.raw_publisher_name || 'Desconhecido';
            reports.push(`🔧 *Auto-reparo:* A parte "${part.part_title || part.tipo_parte}" de ${pubName} foi confirmada pela IA, mas não constava no sistema. Status corrigido para DESIGNADA.`);
        }
    }

    return reports;
}

// ============================================================================
// ALERTA DE GHOSTING (LIMBO)
// ============================================================================

async function checkGhostingParts(parts: PartData[]): Promise<string[]> {
    const reports: string[] = [];
    const pendingParts = parts.filter(p => p.status === 'PROPOSTA');

    if (pendingParts.length === 0) return reports;

    const partIds = pendingParts.map(p => p.id);

    // Busca envios de COBRANCA_72H com sucesso para essas partes
    const { data: dispatches, error } = await supabase
        .from('zapi_dispatch_log')
        .select('part_id')
        .in('part_id', partIds)
        .eq('dispatch_type', 'COBRANCA_72H')
        .eq('status', 'SUCCESS');

    if (error || !dispatches || dispatches.length === 0) return reports;

    // Agrupa contagem por part_id
    const countMap: Record<string, number> = {};
    for (const d of dispatches) {
        if (!d.part_id) continue;
        countMap[d.part_id] = (countMap[d.part_id] || 0) + 1;
    }

    for (const partId of Object.keys(countMap)) {
        const count = countMap[partId];
        if (count >= 3) {
            const part = parts.find(p => p.id === partId);
            if (!part) continue;

            const pubName = part.resolved_publisher_name || part.raw_publisher_name || 'Desconhecido';
            reports.push(`👻 *Ghosting Detectado:* O publicador *${pubName}* já recebeu ${count} lembretes automáticos para a parte de "${part.tipo_parte || part.part_title}" e continua sem responder (status PROPOSTA). Sugerimos contatá-lo ligando ou realizar a substituição no sistema.`);
        }
    }

    return reports;
}

// ============================================================================
// ALERTA DE RECUSAS ESQUECIDAS (REFUSALS LAPSING)
// ============================================================================

async function checkRefusalsLapsing(meetingDays: Record<string, number>, today: Date): Promise<string[]> {
    const reports: string[] = [];

    const { data: rejectedParts, error } = await supabase
        .from('workbook_parts')
        .select('id, week_id, tipo_parte, part_title, status, resolved_publisher_name, resolved_publisher_id, raw_publisher_name, substituted_publisher_name, rejected_reason, reassignment_reason, reassignment_marked_at, status_changed_at, is_chairman_derived, had_refusal')
        .eq('needs_reassignment', true);

    if (error || !rejectedParts || rejectedParts.length === 0) return reports;

    const pendingParts: any[] = [];
    for (const part of rejectedParts) {
        // Ignora partes derivadas do Presidente (a parte raiz já representa o conflito da semana)
        if ((part as any).is_chairman_derived) continue;

        // Blindagem causal: status terminal já está encerrado; em DESIGNADA, só considera
        // resolvida se a confirmação (status_changed_at) ocorreu DEPOIS da marcação do conflito.
        const isTerminal = part.status === 'PRONTO' || part.status === 'CONCLUIDA' || part.status === 'CANCELADA';
        let confirmedAfterConflict = false;
        if (part.status === 'DESIGNADA' && Boolean(part.resolved_publisher_name || part.resolved_publisher_id)) {
            const changedMs = part.status_changed_at ? new Date(part.status_changed_at).getTime() : NaN;
            const markedMs = part.reassignment_marked_at ? new Date(part.reassignment_marked_at).getTime() : NaN;
            if (!Number.isNaN(changedMs) && !Number.isNaN(markedMs) && changedMs > markedMs) {
                confirmedAfterConflict = true;
            }
        }
        if (isTerminal || confirmedAfterConflict) continue;

        const meetingDate = calculateMeetingDate(part.week_id, meetingDays);
        if (!meetingDate) continue;

        const diffTime = meetingDate.getTime() - today.getTime();
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

        if (diffDays > 0 && diffDays <= 14) {
            pendingParts.push({ ...part, meetingDate, diffDays });
        }
    }

    if (pendingParts.length === 0) return reports;

    // Busca detalhes em refusal_logs para obter o publicador que recusou com precisão
    const partIds = pendingParts.map(p => p.id);
    const { data: refusalLogs } = await supabase
        .from('refusal_logs')
        .select('part_id, publisher_name')
        .in('part_id', partIds)
        .order('created_at', { ascending: false });

    const refusalMap = new Map<string, string>();
    if (refusalLogs) {
        for (const log of refusalLogs) {
            if (log.part_id && log.publisher_name && !refusalMap.has(log.part_id)) {
                refusalMap.set(log.part_id, log.publisher_name);
            }
        }
    }

    // Ordenar por data da reunião cronologicamente
    pendingParts.sort((a, b) => a.meetingDate.getTime() - b.meetingDate.getTime());

    let alertText = `🚨 *Substituições Pendentes (${pendingParts.length} nos próximos 14 dias):*\n`;
    for (const p of pendingParts) {
        const dp = (p.week_id || '').split('-');
        const weekLabel = dp.length === 3 ? `${dp[2]}/${dp[1]}` : p.week_id;
        const meetingDateLabel = formatMeetingDate(p.meetingDate);
        const parteLabel = p.tipo_parte || p.part_title || 'Designação';

        const isRefusal = p.status === 'REJEITADA' || Boolean(p.had_refusal) || Boolean(refusalMap.get(p.id));
        if (isRefusal) {
            let pubRecusou = refusalMap.get(p.id);
            if (!pubRecusou && p.rejected_reason) {
                const match = p.rejected_reason.match(/Recusado por ([^:]+):/i);
                if (match) pubRecusou = match[1].trim();
            }
            if (!pubRecusou) {
                pubRecusou = p.substituted_publisher_name || p.resolved_publisher_name || p.raw_publisher_name || 'Não informado';
            }
            alertText += `   ▫️ Semana ${weekLabel} (${meetingDateLabel}): *${parteLabel}* — Recusado por: *${pubRecusou}*\n`;
        } else {
            const pubAtual = p.resolved_publisher_name || p.substituted_publisher_name || p.raw_publisher_name || 'Não informado';
            const rawReason = String(p.reassignment_reason || '').trim();
            const cleanReason = rawReason === 'availability_conflict'
                ? 'Indisponibilidade registrada'
                : (rawReason || 'Conflito de agenda ou elegibilidade');
            alertText += `   ▫️ Semana ${weekLabel} (${meetingDateLabel}): *${parteLabel}* — *${pubAtual}* (${cleanReason})\n`;
        }
    }
    alertText += `   👉 Acesse o RVM com urgência para repassá-las!`;

    reports.push(alertText);
    return reports;
}

// ============================================================================
// ALERTA DE RASCUNHO COM BURACOS (PRÉ D-21)
// ============================================================================

async function checkDraftHoles(meetingDays: Record<string, number>, today: Date): Promise<string[]> {
    const reports: string[] = [];

    const { data: emptyParts, error } = await supabase
        .from('workbook_parts')
        .select('id, week_id, tipo_parte, part_title')
        .is('resolved_publisher_id', null);

    if (error || !emptyParts || emptyParts.length === 0) return reports;

    // Agrupa por semana
    const emptyByWeek: Record<string, number> = {};
    for (const part of emptyParts) {
        // Ignora partes de ruído
        if (isNoisePart(part.tipo_parte || part.part_title || '')) continue;
        emptyByWeek[part.week_id] = (emptyByWeek[part.week_id] || 0) + 1;
    }

    let reportSent = false;
    for (const weekId of Object.keys(emptyByWeek)) {
        const count = emptyByWeek[weekId];
        const meetingDate = calculateMeetingDate(weekId, meetingDays);
        if (!meetingDate) continue;

        // Fix Bug B3: UTC-3 Canonical Midnight diff
        const nowBRT = new Date(Date.now() - 3 * 60 * 60 * 1000);
        const utcToday = Date.UTC(nowBRT.getUTCFullYear(), nowBRT.getUTCMonth(), nowBRT.getUTCDate());
        const utcMeeting = Date.UTC(meetingDate.getFullYear(), meetingDate.getMonth(), meetingDate.getDate());
        const diffDays = Math.round((utcMeeting - utcToday) / (1000 * 60 * 60 * 24));

        // D-23 (Elástico): Faltando ~2 dias para o robô tentar publicar no D-21
        if (diffDays >= 22 && diffDays <= 24) {
            const label = formatMeetingDate(meetingDate);
            reports.push(`⏳ *Atenção (Semana de ${label}):* Faltam 2 DIAS para o sistema despachar esta semana, mas ela ainda possui ${count} parte(s) vazia(s) (sem publicador designado). Por favor, preencha as lacunas no sistema antes do disparo!`);
            reportSent = true;
        }
    }

    return reports;
}

// ============================================================================
// CICLO DIÁRIO
// ============================================================================

async function runDailyCycle(
    parts: PartData[],
    publishers: PublisherData[],
    meetingDays: Record<string, number>,
    today: Date
): Promise<{ sentCount: number; noPhoneList: string[] }> {
    let sentCount = 0;
    const noPhoneList: string[] = [];

    for (const part of parts) {
        // --- FILTRO DE RUÍDO ---
        if (isNoisePart(part.tipo_parte)) continue;

        // --- CALCULAR DATA DA REUNIÃO ---
        const meetingDate = calculateMeetingDate(part.week_id, meetingDays);
        if (!meetingDate) continue;

        // Fix Bug B3: UTC-3 Canonical Midnight diff
        const nowBRT = new Date(Date.now() - 3 * 60 * 60 * 1000);
        const utcToday = Date.UTC(nowBRT.getUTCFullYear(), nowBRT.getUTCMonth(), nowBRT.getUTCDate());
        const utcMeeting = Date.UTC(meetingDate.getFullYear(), meetingDate.getMonth(), meetingDate.getDate());
        const diffDays = Math.round((utcMeeting - utcToday) / (1000 * 60 * 60 * 24));

        // --- RESOLVER PUBLICADOR ---
        let pub: PublisherData | undefined;
        if (part.resolved_publisher_id) {
            pub = publishers.find(p => p.id === part.resolved_publisher_id);
        }
        if (!pub && part.raw_publisher_name) {
            pub = publishers.find(p => p.name.trim() === part.raw_publisher_name.trim());
        }
        if (!pub) continue;

        // --- BLOQUEIO MESTRE: S-89 foi enviado? ---
        const s89Sent = await checkDispatched(part.id, 'PUBLICACAO_S89');

        const meetingDateLabel = formatMeetingDate(meetingDate);

        // ===================== D-15: AUTO-PUBLICAÇÃO =====================
        // TODO: Implementar quando week_publication_status existir.
        // Por hora, a publicação manual (botão no modal S-89) continua sendo
        // o fluxo padrão. O Cron apenas processa lembretes para partes já publicadas.

        // ===================== D-9, D-7 e D-2: LEMBRETES =====================
        // Envia lembretes para partes ativas (mesmo se continuam PROPOSTA confirmadas por outro fluxo)
        if (!['DESIGNADA', 'PROPOSTA'].includes(part.status)) continue;

        // Regra Emergencial 2026-12-18: apenas Estudantes com Ajudante e Leitura da Bíblia recebem lembretes
        if (!isPartEligibleForReminders(part)) continue;

        // Bloqueio Defensivo: Não enviar lembretes para partes que estão aguardando substituição
        // Isso evita cobrar um publicador que já recusou a parte, mas cujo status foi
        // acidentalmente revertido para PROPOSTA.
        if ((part as any).needs_reassignment) continue;

        let dispatchType = '';
        let reminderLabel = '';

        // --- IDEMPOTÊNCIA PARA FAIXAS ELÁSTICAS ---
        const sentD9 = await checkDispatched(part.id, 'LEMBRETE_D9');
        const sentD7 = await checkDispatched(part.id, 'LEMBRETE_D7');
        const sentD2 = await checkDispatched(part.id, 'LEMBRETE_D2');

        if (diffDays >= 9 && diffDays <= 10 && !sentD9) {
            dispatchType = 'LEMBRETE_D9';
            reminderLabel = 'faltam cerca de 9 dias';
        } else if (diffDays >= 6 && diffDays <= 8 && !sentD7) {
            dispatchType = 'LEMBRETE_D7';
            reminderLabel = 'falta 1 semana';
        } else if (diffDays >= 1 && diffDays <= 3 && !sentD2) {
            dispatchType = 'LEMBRETE_D2';
            reminderLabel = 'faltam apenas alguns dias';
        }

        if (!dispatchType) continue;

        // --- BLOQUEIO MESTRE: Sem S-89 enviado → sem lembrete ---
        if (!s89Sent) {
            console.log(`[cron] Parte ${part.id} (${part.tipo_parte}) não teve S-89 enviado. Pulando lembrete.`);
            continue;
        }

        // Já sabemos pela condicional da faixa elástica acima que não foi enviado.

        // --- TELEFONE ---
        if (!pub.phone) {
            noPhoneList.push(`${pub.name} — ${part.tipo_parte} (${dispatchType})`);
            continue;
        }

        // --- PARCEIRO DE ENSAIO (D-7 apenas) ---
        let partnerInfo: string | undefined;
        if (dispatchType === 'LEMBRETE_D7' && part.funcao === 'Titular') {
            // Buscar ajudante da mesma parte (mesmo week_id, mesmo seq, funcao=Ajudante)
            const ajudantePart = parts.find(p =>
                p.week_id === part.week_id &&
                p.funcao === 'Ajudante' &&
                p.seq === part.seq &&
                p.resolved_publisher_id
            );
            if (ajudantePart) {
                const ajudante = publishers.find(p => p.id === ajudantePart.resolved_publisher_id);
                if (ajudante) {
                    partnerInfo = `*${ajudante.name}*${ajudante.phone ? ` (${ajudante.phone})` : ''}`;
                }
            }
        } else if (dispatchType === 'LEMBRETE_D7' && part.funcao === 'Ajudante') {
            // Se é ajudante, buscar o titular
            const titularPart = parts.find(p =>
                p.week_id === part.week_id &&
                p.funcao === 'Titular' &&
                p.seq === part.seq &&
                p.resolved_publisher_id
            );
            if (titularPart) {
                const titular = publishers.find(p => p.id === titularPart.resolved_publisher_id);
                if (titular) {
                    partnerInfo = `*${titular.name}*${titular.phone ? ` (${titular.phone})` : ''}`;
                }
            }
        }

        // --- CONSTRUIR E ENVIAR ---
        const msg = buildReminderMessage(part, pub, meetingDateLabel, reminderLabel, partnerInfo);

        // Incluir botões para recusa ou ajuste de disponibilidade
        const confirmToken = await getOrCreateConfirmationToken(part.id, pub.id);

        let buttonActions: any[] = [];
        if (confirmToken) {
            buttonActions = [
                { id: `RECUSAR:${part.id}`, type: "REPLY", label: "❌ Não poderei" },
                { id: `DISPONIBILIDADE:${part.id}`, type: "URL", label: "📅 Ajustar Disponibilidade", url: `${APP_BASE_URL}/?portal=confirm&partId=${part.id}&publisherId=${pub.id}&token=${confirmToken}` }
            ];
        }

        // 4º Botão: Onboarding de Web Push
        const { data: pushSubs } = await supabase
            .from('push_subscriptions')
            .select('id')
            .eq('publisher_id', pub.id)
            .limit(1);

        if (!pushSubs || pushSubs.length === 0) {
            buttonActions.push({
                id: `PUSH_ONBOARDING:${pub.id}`,
                type: 'URL',
                url: `${APP_BASE_URL}/?portal=push-onboarding&pubId=${pub.id}`,
                label: '🔔 Ativar Notificações',
            });
        }

        const options = buttonActions.length > 0 ? {
            action: 'send-button-actions',
            buttonActions
        } : {};

        const isLackOfConfirmation = part.status === 'PROPOSTA' && dispatchType === 'LEMBRETE_D9';
        enqueueWhatsApp(dispatchType, pub.phone, msg, options, part.id, {
            publisherId: pub.id,
            isLackOfConfirmation,
        });
        sentCount++;
    }

    return { sentCount, noPhoneList };
}

async function completePastAssignments(
    meetingDays: Record<string, number>,
    today: Date
): Promise<number> {
    const { data: candidates, error: fetchError } = await supabase
        .from('workbook_parts')
        .select('id, week_id, status, resolved_publisher_id, resolved_publisher_name, raw_publisher_name')
        .in('status', ['PROPOSTA', 'DESIGNADA', 'APROVADA']);

    if (fetchError || !candidates) {
        console.error('[cron] Falha ao buscar designações para conclusão automática:', fetchError);
        return 0;
    }

    const idsToComplete = candidates
        .filter((part: any) => Boolean(
            part.resolved_publisher_id ||
            part.resolved_publisher_name ||
            part.raw_publisher_name
        ))
        .filter((part: any) => {
            const meetingDate = calculateMeetingDate(part.week_id, meetingDays);
            return Boolean(meetingDate && meetingDate.getTime() < today.getTime());
        })
        .map((part: any) => part.id);

    if (idsToComplete.length === 0) return 0;

    const nowIso = new Date().toISOString();
    const { data: completed, error: updateError } = await supabase
        .from('workbook_parts')
        .update({
            status: 'CONCLUIDA',
            completed_at: nowIso,
            status_changed_at: nowIso,
            updated_at: nowIso,
        })
        .in('id', idsToComplete)
        .in('status', ['PROPOSTA', 'DESIGNADA', 'APROVADA'])
        .select('id');

    if (updateError) {
        console.error('[cron] Falha na conclusão automática:', updateError);
        return 0;
    }

    return completed?.length || 0;
}

// ============================================================================
// CICLO MENSAL (só roda no dia 1º do mês)
// ============================================================================

async function runMonthlyCycle(publishers: PublisherData[], todayRef?: Date): Promise<string[]> {
    const reports: string[] = [];
    const today = todayRef ? new Date(todayRef) : new Date();
    const currentMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`; // YYYY-MM (BRT)

    // --- M1: FLAG DE IMPORT AUTOMÁTICO ---
    const weekIds: string[] = [];
    // Gerar week_ids dos próximos 60 dias (segundas-feiras)
    for (let i = 0; i < 60; i++) {
        const d = new Date(today);
        d.setDate(d.getDate() + i);
        // Se for segunda-feira
        if (d.getDay() === 1) {
            const wid = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            weekIds.push(wid);
        }
    }

    if (weekIds.length > 0) {
        // Verificar quais já existem no banco
        const { data: existingWeeks } = await supabase
            .from('workbook_parts')
            .select('week_id')
            .in('week_id', weekIds);

        const existingSet = new Set((existingWeeks || []).map((w: any) => w.week_id));
        const missingWeeks = weekIds.filter(w => !existingSet.has(w));

        if (missingWeeks.length > 0) {
            // Gravar flag para o frontend consumir
            await supabase.from('app_settings').upsert({
                key: 'pending_auto_import',
                value: { weeks: missingWeeks, requested_at: new Date().toISOString() }
            }, { onConflict: 'key' });

            reports.push(`📥 ${missingWeeks.length} semanas novas disponíveis para importação.`);
        }
    }

    // --- M2: RECONVITE DELICADO MENSAL — requestedNoParticipation (1 botão nativo) ---
    // NÃO enviar para quem está inativo ou com flag NÃO APTO (isNotQualified)
    const noParticipationPubs = publishers.filter(
        p => p.isServing && p.requestedNoParticipation && p.phone && !p.isNotQualified
    );
    for (const pub of noParticipationPubs) {
        const dispatchKey = `RECONVITE_MENSAL_${currentMonth}_${pub.id}`;
        if (await checkDispatched(pub.id, dispatchKey)) continue;

        const dearLabel = pub.gender === 'sister' ? 'Querida irmã' : 'Querido irmão';
        const greeting = getGreeting();
        const portalUrl = `${APP_BASE_URL}/?portal=preferences&action=rejoin&pubId=${pub.id}`;
        const msg =
            `${greeting}, ${dearLabel} *${pub.name}*! 🌸\n\n` +
            `Notamos com todo carinho que você pediu para não participar nas designações da Reunião Nossa Vida e Ministério Cristão. ` +
            `Apenas como um lembrete delicado: caso já se sinta à vontade para voltar a participar, basta tocar no botão abaixo.\n\n` +
            `Se preferir continuar como está no momento, fique totalmente tranquilo(a) — não precisa responder nada. ` +
            `Fique certo(a) do nosso apoio! (Salmo 134:3) 🙏\n\n` +
            `_Caso esteja no computador e o botão não apareça, também pode atualizar por aqui:_\n${portalUrl}`;

        let sendRes = await sendButtonActionsViaEdge(pub.phone, msg, [
            { id: `REVERTER_NAO_PARTICIPAR:${pub.id}`, type: 'REPLY', label: '✅ Voltar a participar' },
        ]);
        if (!sendRes.ok) {
            sendRes = await sendTextViaEdge(pub.phone, msg);
        }
        await logDispatchDirect(pub.id, dispatchKey, pub.phone, sendRes.ok ? 'SUCCESS' : 'ERROR', sendRes.messageId, pub.id);
        if (sendRes.ok) reports.push(`🔁 Reconvite mensal enviado para ${pub.name} (não participa).`);
    }

    // --- M3: RECONVITE DELICADO MENSAL — isHelperOnly (1 botão nativo) ---
    // NÃO enviar para quem está inativo ou com flag NÃO APTO (isNotQualified)
    const helperOnlyPubs = publishers.filter(
        p => p.isServing && p.isHelperOnly && p.phone && !p.isNotQualified
    );
    for (const pub of helperOnlyPubs) {
        const dispatchKey = `RECONVITE_HELPER_${currentMonth}_${pub.id}`;
        if (await checkDispatched(pub.id, dispatchKey)) continue;

        const dearLabel = pub.gender === 'sister' ? 'Querida irmã' : 'Querido irmão';
        const greeting = getGreeting();
        const portalUrl = `${APP_BASE_URL}/?portal=preferences&action=full-participation&pubId=${pub.id}`;
        const msg =
            `${greeting}, ${dearLabel} *${pub.name}*! 🌸\n\n` +
            `Notamos com todo carinho que consta no seu cadastro a opção de participar *apenas como Ajudante* nas partes de estudantes da Reunião Nossa Vida e Ministério Cristão. ` +
            `Apenas como um lembrete delicado: caso já se sinta à vontade para participar também como Titular, basta tocar no botão abaixo.\n\n` +
            `Se preferir continuar participando só como ajudante no momento, fique totalmente tranquilo(a) — não precisa responder nada. ` +
            `Agradecemos muito pelo seu apoio! (Salmo 134:3) 🙏\n\n` +
            `_Caso esteja no computador e o botão não apareça, também pode atualizar por aqui:_\n${portalUrl}`;

        let sendRes = await sendButtonActionsViaEdge(pub.phone, msg, [
            { id: `REVERTER_SO_AJUDANTE:${pub.id}`, type: 'REPLY', label: '✅ Aceitar ser Titular também' },
        ]);
        if (!sendRes.ok) {
            sendRes = await sendTextViaEdge(pub.phone, msg);
        }
        await logDispatchDirect(pub.id, dispatchKey, pub.phone, sendRes.ok ? 'SUCCESS' : 'ERROR', sendRes.messageId, pub.id);
        if (sendRes.ok) reports.push(`🔁 Reconvite mensal enviado para ${pub.name} (só ajudante).`);
    }

    // --- M4: RELATÓRIO À COMISSÃO DE SERVIÇO ---
    const impedidos = publishers.filter(p => p.isNotQualified);
    const optOuts = publishers.filter(p => p.requestedNoParticipation);
    const onlyHelpers = publishers.filter(p => p.isHelperOnly);

    if (impedidos.length > 0 || optOuts.length > 0 || onlyHelpers.length > 0) {
        let baseMonthlyReport = `📋 *Relatório Mensal — Revisão de Status*\n\n`;

        if (impedidos.length > 0) {
            baseMonthlyReport += `⛔ *Impedidos (${impedidos.length}):*\n`;
            impedidos.forEach(p => { baseMonthlyReport += `• ${p.name}${p.notQualifiedReason ? ` — ${p.notQualifiedReason}` : ''}\n`; });
            baseMonthlyReport += `\n`;
        }

        if (optOuts.length > 0) {
            baseMonthlyReport += `🚫 *Pediram para não participar (${optOuts.length}):*\n`;
            optOuts.forEach(p => { baseMonthlyReport += `• ${p.name}${p.noParticipationReason ? ` — ${p.noParticipationReason}` : ''}\n`; });
            baseMonthlyReport += `\n`;
        }

        if (onlyHelpers.length > 0) {
            baseMonthlyReport += `🤝 *Apenas ajudante (${onlyHelpers.length}):*\n`;
            onlyHelpers.forEach(p => { baseMonthlyReport += `• ${p.name}\n`; });
            baseMonthlyReport += `\n`;
        }

        baseMonthlyReport += `Por favor, considerem rever estes status periodicamente no formulário da Comissão de Serviço:\n`;

        // Buscar perfis de Admin de sistema
        const { data: adminProfiles } = await supabase
            .from('profiles')
            .select('publisher_id')
            .eq('role', 'admin');
        const adminPublisherIds = new Set((adminProfiles || []).map((ap: any) => ap.publisher_id).filter(Boolean));

        // Enviar para Comissão de Serviço (CS) + SRVM + Admin de Sistema
        const comissao = publishers.filter(p =>
            p.funcao === 'Coordenador do Corpo de Anciãos' ||
            p.funcao === 'Secretário' ||
            p.funcao === 'Superintendente de Serviço' ||
            p.funcao === 'Superintendente da Reunião Vida e Ministério' ||
            adminPublisherIds.has(p.id) ||
            p.role === 'admin'
        );

        // Ajudante SRVM só recebe se for Ancião
        const ajdSrvm = publishers.find(p => p.funcao === 'Ajudante do Superintendente da Reunião Vida e Ministério');
        if (ajdSrvm && ACQUIESCENCE_CONDITIONS.includes(ajdSrvm.condition)) {
            comissao.push(ajdSrvm);
        }

        const uniqueRecipients = Array.from(new Map(comissao.map(p => [p.id, p])).values());

        for (const member of uniqueRecipients) {
            if (!member.phone) continue;
            const dispatchKey = `RELATORIO_COMISSAO_${currentMonth}_${member.id}`;
            if (await checkDispatched(member.id, dispatchKey)) continue;

            const { data: tokenRow } = await supabase
                .from('publisher_form_tokens')
                .select('token')
                .eq('publisher_id', member.id)
                .eq('active', true)
                .maybeSingle();

            const formUrl = tokenRow?.token
                ? `${APP_BASE_URL}/?portal=publisher-form&token=${tokenRow.token}`
                : `${APP_BASE_URL}/?portal=publisher-form`;

            const memberReport = `${baseMonthlyReport}🔗 ${formUrl}`;

            const sendRes = await sendTextViaEdge(member.phone, memberReport);
            await logDispatchDirect(member.id, dispatchKey, member.phone, sendRes.ok ? 'SUCCESS' : 'ERROR', sendRes.messageId, member.id);

            const roleDescription = member.funcao
                ? member.funcao
                : (adminPublisherIds.has(member.id) || member.role === 'admin' ? 'Admin de Sistema' : 'Publicador');

            if (sendRes.ok) reports.push(`📋 Relatório mensal enviado para ${roleDescription}: ${member.name}.`);
        }
    }

    return reports;
}

// ============================================================================
// CICLO SEMANAL (só roda aos sábados)
// ============================================================================

async function runWeeklyCycle(publishers: PublisherData[]): Promise<string[]> {
    const reports: string[] = [];

    // Buscar todos os pausados por tempo indeterminado
    const pausados = publishers.filter(p => p.isIndefinitelyPaused);
    if (pausados.length === 0) return reports;

    let baseReport = `⏸️ *Lembrete Semanal — Publicadores Pausados*\n\n`;
    baseReport += `Os seguintes publicadores estão atualmente pausados por tempo indeterminado e não receberão designações:\n\n`;

    pausados.forEach(p => {
        baseReport += `• ${p.name}${p.indefinitePauseReason ? ` — ${p.indefinitePauseReason}` : ''}\n`;
    });

    baseReport += `\nPara reativá-los ou revisar os status, acesse o formulário de publicadores:\n`;

    // Buscar perfis de Admin de sistema
    const { data: adminProfiles } = await supabase
        .from('profiles')
        .select('publisher_id')
        .eq('role', 'admin');
    const adminPublisherIds = new Set((adminProfiles || []).map((ap: any) => ap.publisher_id).filter(Boolean));

    // Enviar para:
    // 1. Comissão de Serviço (CS): Coordenador do Corpo de Anciãos, Secretário e Superintendente de Serviço
    // 2. SRVM: Superintendente da Reunião Vida e Ministério
    // 3. Admin de sistema (Eliezer Rosa)
    // NOTA CANÔNICA: O CCA e demais membros NÃO têm status de Admin de sistema;
    // todos são descritos e tratados fielmente por sua função cadastrada.
    const recipients = publishers.filter(p =>
        p.funcao === 'Coordenador do Corpo de Anciãos' ||
        p.funcao === 'Secretário' ||
        p.funcao === 'Superintendente de Serviço' ||
        p.funcao === 'Superintendente da Reunião Vida e Ministério' ||
        adminPublisherIds.has(p.id) ||
        p.role === 'admin'
    );

    const uniqueRecipients = Array.from(new Map(recipients.map(p => [p.id, p])).values());
    const currentWeek = new Date().toISOString().slice(0, 10);

    for (const member of uniqueRecipients) {
        if (!member.phone) continue;
        const dispatchKey = `LEMBRETE_PAUSADOS_${currentWeek}_${member.id}`;
        if (await checkDispatched(member.id, dispatchKey)) continue;

        // Busca token ativo individualizado na tabela publisher_form_tokens
        const { data: tokenRow } = await supabase
            .from('publisher_form_tokens')
            .select('token')
            .eq('publisher_id', member.id)
            .eq('active', true)
            .maybeSingle();

        const formUrl = tokenRow?.token
            ? `${APP_BASE_URL}/?portal=publisher-form&token=${tokenRow.token}`
            : `${APP_BASE_URL}/?portal=publisher-form`;

        const personalizedReport = `${baseReport}🔗 ${formUrl}`;

        const sendRes = await sendTextViaEdge(member.phone, personalizedReport);
        await logDispatchDirect(member.id, dispatchKey, member.phone, sendRes.ok ? 'SUCCESS' : 'ERROR', sendRes.messageId, member.id);

        const roleDescription = member.funcao
            ? member.funcao
            : (adminPublisherIds.has(member.id) || member.role === 'admin' ? 'Admin de Sistema' : 'Publicador');

        if (sendRes.ok) reports.push(`⏸️ Lembrete de pausados enviado para ${roleDescription}: ${member.name}.`);
    }

    return reports;
}

// ============================================================================
// RELATÓRIO DIÁRIO CONSOLIDADO
// ============================================================================

async function sendDailyReport(
    publishers: PublisherData[],
    sentCount: number,
    noPhoneList: string[],
    monthlyReports: string[]
) {
    // Destinatários: SRVM + Ajudante SRVM
    const srvmPubs = publishers.filter(p =>
        p.funcao === 'Superintendente da Reunião Vida e Ministério' ||
        p.funcao === 'Ajudante do Superintendente da Reunião Vida e Ministério'
    ).filter(p => !!p.phone);

    if (srvmPubs.length === 0 || (sentCount === 0 && noPhoneList.length === 0 && monthlyReports.length === 0)) {
        return; // Nada a reportar
    }

    let report = `📊 *Relatório Diário — RVM Automação*\n\n`;
    report += `📤 Mensagens enviadas hoje: *${sentCount}*\n`;

    if (noPhoneList.length > 0) {
        report += `\n📵 *Sem telefone cadastrado (${noPhoneList.length}):*\n`;
        noPhoneList.forEach(item => { report += `• ${item}\n`; });
    }

    if (monthlyReports.length > 0) {
        const isFirstDay = new Date().getDate() === 1;
        const sectionTitle = isFirstDay ? '📅 *Ações mensais executadas:*' : '📋 *Acompanhamento Operacional:*';
        report += `\n${sectionTitle}\n`;
        monthlyReports.forEach(item => { report += `• ${item}\n`; });
    }

    for (const pub of srvmPubs) {
        enqueueWhatsApp('RELATORIO_LIDERANCA', pub.phone, report);
    }
}

// ============================================================================
// SERVE — PONTO DE ENTRADA
// ============================================================================

serve(async (req: Request) => {
    // Autenticação Híbrida: Permite cron-job.org (via x-cron-secret) OU disparo manual via Admin UI (via JWT)
    let isAuthorized = false;

    const expectedSecret = Deno.env.get("CRON_SECRET");
    const providedSecret = req.headers.get("x-cron-secret");
    if (expectedSecret && providedSecret === expectedSecret) {
        isAuthorized = true;
    } else {
        const authHeader = req.headers.get('Authorization');
        if (authHeader) {
            const token = authHeader.replace('Bearer ', '');
            const { data: { user } } = await supabase.auth.getUser(token);
            if (user) isAuthorized = true;
        }
    }

    if (!isAuthorized) {
        console.log('[cron-whatsapp-reminders] Acesso negado: Secret inválido e usuário não autenticado.');
        return new Response("Forbidden", { status: 403 });
    }

    console.log('[cron-whatsapp-reminders] Iniciando rotina...');

    // O ciclo de vida não depende do canal de mensagens. Mesmo com a Z-API
    // desligada, propostas e designações de reuniões passadas devem ser fechadas.
    const { data: meetingSettings } = await supabase
        .from('app_settings')
        .select('key, value')
        .in('key', ['s89_meeting_day_by_week', 'congregation_meeting_schedule']);
    const meetingDays: Record<string, number> = (meetingSettings || []).find((r: any) => r.key === 's89_meeting_day_by_week')?.value || {};
    activeMeetingScheduleCfg = (meetingSettings || []).find((r: any) => r.key === 'congregation_meeting_schedule')?.value || null;

    const { data: tzData } = await supabase.from('app_settings').select('value').eq('key', 'congregation_timezone').maybeSingle();
    const timeZoneStr = tzData?.value || 'America/Sao_Paulo';

    const nowStr = new Date().toLocaleString("en-US", { timeZone: timeZoneStr });
    const today = new Date(nowStr);
    today.setHours(0, 0, 0, 0);

    const completedCount = await completePastAssignments(meetingDays, today);
    if (completedCount > 0) {
        console.log(`[cron] ${completedCount} proposta(s)/designação(ões) marcada(s) como CONCLUIDA.`);
    }

    // Kill-switch global
    const { data: activeData } = await supabase.from('settings').select('value').eq('key', 'zapi_automation_active').single();
    const isActive = activeData?.value === 'true' || activeData?.value === true;

    if (!isActive) {
        console.log('Automação Z-API está desativada.');
        return new Response(JSON.stringify({
            success: true,
            automationDisabled: true,
            completedCount,
        }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
        });
    }

    // Buscar partes — agora inclui PROPOSTA além de DESIGNADA
    const { data: rawParts, error } = await supabase
        .from('workbook_parts')
        .select(`id, tipo_parte, part_title, week_id, status, funcao, raw_publisher_name, resolved_publisher_id, resolved_publisher_name, section, seq, needs_reassignment, reassignment_reason, reassignment_marked_at, reassignment_incident_id, reassignment_kind, reassignment_resolution, is_chairman_derived`)
        .in('status', ['DESIGNADA', 'PROPOSTA']);

    if (error || !rawParts) {
        console.error('[cron] Falha ao buscar partes:', error);
        return new Response("Failed to fetch parts", { status: 500 });
    }

    const parts: PartData[] = rawParts as PartData[];

    // Buscar publishers com dados expandidos
    const { data: publishersRaw } = await supabase.from('publishers').select('id, data');
    if (!publishersRaw) return new Response("Failed to fetch publishers", { status: 500 });

    const publishers: PublisherData[] = publishersRaw.map((p: any) => ({
        id: p.id,
        name: p.data?.name ?? '',
        phone: p.data?.phone ?? '',
        gender: p.data?.gender ?? 'brother',
        condition: p.data?.condition ?? 'Publicador',
        funcao: p.data?.funcao ?? null,
        requestedNoParticipation: p.data?.requestedNoParticipation === true,
        isHelperOnly: p.data?.isHelperOnly === true,
        isNotQualified: p.data?.isNotQualified === true,
        notQualifiedReason: p.data?.notQualifiedReason ?? '',
        noParticipationReason: p.data?.noParticipationReason ?? '',
        isIndefinitelyPaused: p.data?.isIndefinitelyPaused === true,
        indefinitePauseReason: p.data?.indefinitePauseReason ?? '',
        role: p.data?.role ?? '',
        email: p.data?.email ?? '',
        isServing: p.data?.isServing !== false,
        congregationRoles: Array.isArray(p.data?.canonicalProfile?.congregationRoles)
            ? p.data.canonicalProfile.congregationRoles.map(String)
            : [],
    }));

    // ============================
    // CICLO DE PENDÊNCIAS (72H)
    // ============================
    const pingsSent = await runContinuousReminderCycle(parts, publishers, meetingDays);
    if (pingsSent > 0) {
        console.log(`[cron] ${pingsSent} lembretes contínuos (72h) enviados.`);
    }
    const decisionPingsSent = await runLeadershipDecisionReminderCycle(parts, publishers, meetingDays, today);
    if (decisionPingsSent > 0) {
        console.log(`[cron] ${decisionPingsSent} lembretes de decisão da liderança (72h) enviados.`);
    }
    let sentCount = pingsSent + decisionPingsSent;

    // ============================
    // CICLO DIÁRIO (Lembretes D-9, D-7, D-2)
    // Roda em todas as varreduras de 2h (Idempotente)
    // ============================
    let noPhoneList: string[] = [];
    const { sentCount: dSentCount, noPhoneList: dNoPhoneList } = await runDailyCycle(parts, publishers, meetingDays, today);
    sentCount += dSentCount;
    noPhoneList = dNoPhoneList;

    // ============================
    // SEÇÃO DE RELATÓRIOS DA LIDERANÇA (Apenas às 08h da Manhã)
    // Evita spam no celular do SRVM a cada 2 horas
    // ============================
    const currentHour = new Date(nowStr).getHours();
    const isMorningRun = currentHour >= 8 && currentHour <= 9; // Margem de segurança

    let monthlyReports: string[] = [];
    if (isMorningRun) {
        console.log('[cron] Rodada da Manhã: Processando relatórios gerenciais...');

        // AUTO-REPARO Z-API SMART
        const repairReports = await autoRepairConfirmedParts(parts);

        // VERIFICAÇÃO DE GHOSTING
        const ghostingReports = await checkGhostingParts(parts);

        // ALERTAS DE BURACOS (REFUSALS & DRAFT)
        const refusalsReports = await checkRefusalsLapsing(meetingDays, today);
        const holesReports = await checkDraftHoles(meetingDays, today);

        // CICLO MENSAL (só dia 1º — isolado em try/catch para nunca derrubar relatórios/fila)
        if (today.getDate() === 1) {
            try {
                console.log('[cron] Dia 1º do mês — executando ciclo mensal...');
                monthlyReports = await runMonthlyCycle(publishers, today);
            } catch (mErr) {
                console.error('[cron] Erro não-bloqueante no ciclo mensal:', mErr);
            }
        }

        // CICLO SEMANAL (só aos sábados — isolado em try/catch)
        let weeklyReports: string[] = [];
        if (today.getDay() === 6) {
            try {
                console.log('[cron] Sábado — executando ciclo semanal...');
                weeklyReports = await runWeeklyCycle(publishers);
            } catch (wErr) {
                console.error('[cron] Erro não-bloqueante no ciclo semanal:', wErr);
            }
        }

        // LEMBRETE DIÁRIO 08h BRT — INVERSÕES FSM PENDENTES DE CONFIRMAÇÃO DO PARCEIRO
        let inversionReports: string[] = [];
        try {
            const invRes = await runFsmRoleInversionDailyReminderCycle(parts, publishers, meetingDays, today);
            sentCount += invRes.sentCount;
            inversionReports = invRes.reportLines;
            if (invRes.sentCount > 0) {
                console.log(`[cron] ${invRes.sentCount} lembrete(s) diário(s) de inversão FSM enviados ao parceiro.`);
            }
        } catch (invErr) {
            console.error('[cron] Erro não-bloqueante no lembrete diário de inversão FSM:', invErr);
        }

        // RELATÓRIO DIÁRIO DE INTERAÇÕES
        const interactionReports = await fetchDailyInteractionsReport();

        // Envia o compilado
        await sendDailyReport(publishers, sentCount, noPhoneList, [...monthlyReports, ...weeklyReports, ...inversionReports, ...interactionReports, ...repairReports, ...ghostingReports, ...refusalsReports, ...holesReports]);
    } else {
        console.log(`[cron] Rodada de Varredura (${currentHour}h): Ignorando relatórios gerenciais para não gerar spam.`);
    }


    // Flush the queue to DB
    if (globalQueue.length > 0) {
        const { error: insertErr } = await supabase.from('whatsapp_queue').insert(globalQueue);
        if (insertErr) {
            console.error('[cron] Falha catastrófica ao inserir na whatsapp_queue:', insertErr);
        } else {
            console.log(`[cron] ${globalQueue.length} itens enfileirados na whatsapp_queue com sucesso.`);
            await triggerHeadlessQueueConsumer();
        }
    }

    // Reset queue in memory in case the runtime reuses the lambda environment
    globalQueue = [];

    console.log(`[cron-whatsapp-reminders] Finalizado. ${sentCount} mensagens enviadas; ${completedCount} designações concluídas.`);

    return new Response(JSON.stringify({ success: true, sentCount, completedCount, monthlyReports }), {
        headers: { 'Content-Type': 'application/json' }
    });
});
