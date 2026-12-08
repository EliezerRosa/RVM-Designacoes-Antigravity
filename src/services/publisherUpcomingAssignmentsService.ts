/**
 * publisherUpcomingAssignmentsService.ts
 *
 * Consulta e formata as designações futuras JÁ PUBLICADAS de um publicador.
 * Usado para enviar uma mensagem Z-API extra, desacoplada e consolidada quando
 * o publicador possui 2 ou mais designações no horizonte futuro.
 */

import { supabase } from '../lib/supabase';
import { api } from './api';
import { isManuallyAssignable } from '../constants/s140Template';
import { communicationService } from './communicationService';
import { loadAvSchedule, type AvAssignment } from './avScheduleService';
import { resolveEffectiveMidweekDow } from './meetingScheduleService';
import type { Publisher } from '../types';

export interface UpcomingAssignmentItem {
    partId: string;
    realPartId: string; // ID limpo sem -titular / -ajudante
    weekId: string;
    weekDisplay: string;
    date: string; // YYYY-MM-DD (segunda-feira da semana no banco)
    actualDate: string; // YYYY-MM-DD (data real da reunião de meio de semana)
    meetingDisplayDate: string; // e.g. "quinta-feira, 10 de dezembro de 2026"
    shortDate: string; // e.g. "10/12"
    tipoParte: string;
    tituloParte?: string;
    funcao: 'Titular' | 'Ajudante';
    modalidade?: string;
    sala: 'Salão Principal' | 'Sala auxiliar B';
    partnerName?: string;
    status: 'DESIGNADA' | 'PROPOSTA' | 'APROVADA';
    isConfirmed: boolean;
}

export type MechanicalRoleCategory =
    | 'av_sound'
    | 'attendant'
    | 'security_attendant'
    | 'mics'
    | 'cleaning'
    | 'maintenance'
    | 'memorial'
    | 'other';

export interface UpcomingMechanicalItem {
    id: string;
    source: 'schedule_slots' | 'av_schedule';
    scheduleTypeCode: string;
    category: MechanicalRoleCategory;
    roleLabel: string; // e.g. "Operador de Áudio", "Microfone Volante 1", "Indicador Segurança"
    categoryLabel: string; // e.g. "Áudio, Vídeo & Transmissão", "Indicadores & Microfones"
    icon: string;
    rawDate: string; // YYYY-MM-DD original do registro
    actualDate: string; // YYYY-MM-DD data real da reunião/atividade de meio de semana
    meetingDisplayDate: string;
    shortDate: string;
    notes?: string;
}

export type UpcomingTimelineEntry =
    | { kind: 'rvm'; actualDate: string; shortDate: string; hasSameDayConflict: boolean; item: UpcomingAssignmentItem }
    | { kind: 'mechanical'; actualDate: string; shortDate: string; hasSameDayConflict: boolean; item: UpcomingMechanicalItem };

export interface UpcomingSummaryResult {
    publisher: Publisher;
    assignments: UpcomingAssignmentItem[];
    mechanicalAssignments: UpcomingMechanicalItem[];
    timeline: UpcomingTimelineEntry[];
    conflictDates: string[]; // Datas curtas (DD/MM) com choque no mesmo dia de reunião
    messageText: string;
    buttonActions: Array<{ id: string; type: 'REPLY'; label: string }>;
    listOptions: Array<{ id: string; title: string; description?: string }>;
}

const MESES = [
    'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'
];
const DIAS_PT = [
    'domingo', 'segunda-feira', 'terça-feira', 'quarta-feira',
    'quinta-feira', 'sexta-feira', 'sábado'
];

const DEFAULT_MEETING_DOW = 4; // Quinta-feira

const REMINDER_TYPES_WITH_UPCOMING_SUMMARY = new Set([
    'COBRANCA_72H',
    'COBRANCA_D9',
    'LEMBRETE_D9',
    'LEMBRETE_D7',
    'LEMBRETE_D2',
    'LEMBRETE_D1',
]);

/**
 * Define se um item da fila WhatsApp deve disparar o resumo desacoplado de
 * "Próximas Designações" logo após o envio bem-sucedido.
 * Ativo para todos os lembretes de contagem regressiva (D-9, D-7, D-2, D-1) e cobranças de confirmação.
 */
export function shouldTriggerUpcomingSummaryAfterReminder(
    queueItemType?: string | null,
    isLackOfConfirmation?: boolean
): boolean {
    if (isLackOfConfirmation) return true;
    const normalized = String(queueItemType || '').trim().toUpperCase();
    return REMINDER_TYPES_WITH_UPCOMING_SUMMARY.has(normalized);
}

/**
 * Determina se a parte é uma designação litúrgica real e independente para o publicador,
 * descartando partes secundárias/automáticas implícitas de quando designado presidente:
 * - Oração Inicial
 * - Comentários Iniciais
 * - Elogios e Conselhos
 * - Comentários Finais
 * E também Cânticos (que não são designáveis a publicadores).
 * Mantém Presidente, Discursos, Leituras, Demonstrações, Dirigente/Leitor EBC, Necessidades Locais, Oração Final.
 */
export function isRealUpcomingAssignment(tipoParte?: string | null): boolean {
    if (!tipoParte) return false;
    const norm = tipoParte
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();

    // 1. Partes secundárias/automáticas implícitas da presidência
    if (
        norm.includes('oracao inicial') ||
        norm.includes('comentarios iniciais') ||
        norm.includes('comentarios finais') ||
        norm.includes('elogios e conselhos') ||
        norm.includes('elogios')
    ) {
        return false;
    }

    // 2. Cânticos
    if (norm.startsWith('cantico') || norm.includes('cantico')) {
        return false;
    }

    // 3. Validação canônica S-140 (apenas partes MANUAL ou MANUAL_PAIR)
    return isManuallyAssignable(tipoParte);
}

/** Resolve o dia da semana configurado para a reunião daquela semana (exceção → rodízio anual → vigente → fallback). */
async function getMeetingDayOfWeek(weekId: string): Promise<number> {
    return resolveEffectiveMidweekDow(weekId);
}

/** Formata data YYYY-MM-DD para o dia real da reunião de meio de semana */
async function formatMeetingDate(
    dateStr: string,
    weekId: string
): Promise<{ full: string; short: string; actualDate: string }> {
    const dp = (dateStr || '').split('-');
    if (dp.length !== 3) {
        return { full: dateStr || 'Data a confirmar', short: 'Data', actualDate: dateStr || '' };
    }

    const meetingDow = await getMeetingDayOfWeek(weekId);
    const baseDate = new Date(parseInt(dp[0], 10), parseInt(dp[1], 10) - 1, parseInt(dp[2], 10));
    const daysToMeeting = (meetingDow - baseDate.getDay() + 7) % 7;
    const meetingDate = new Date(baseDate);
    meetingDate.setDate(baseDate.getDate() + daysToMeeting);

    return formatExactCalendarDate(meetingDate);
}

/** Formata uma data de calendário exata (sem deslocamento de dia da semana) */
function formatExactCalendarDate(d: Date): { full: string; short: string; actualDate: string } {
    const diaNum = d.getDate();
    const mesNum = d.getMonth();
    const anoNum = d.getFullYear();
    const diaSemana = DIAS_PT[d.getDay()] || 'quinta-feira';

    const full = `${diaSemana}, ${diaNum} de ${MESES[mesNum]} de ${anoNum}`;
    const short = `${String(diaNum).padStart(2, '0')}/${String(mesNum + 1).padStart(2, '0')}`;
    const actualDate = `${anoNum}-${String(mesNum + 1).padStart(2, '0')}-${String(diaNum).padStart(2, '0')}`;
    return { full, short, actualDate };
}

function parseIsoDateLocal(dateStr: string): Date | null {
    const dp = (dateStr || '').split('-');
    if (dp.length !== 3) return null;
    const y = parseInt(dp[0], 10);
    const m = parseInt(dp[1], 10);
    const day = parseInt(dp[2], 10);
    if (Number.isNaN(y) || Number.isNaN(m) || Number.isNaN(day)) return null;
    return new Date(y, m - 1, day, 12, 0, 0);
}

/** Classifica categoria canônica, rótulo de grupo e ícone de uma função mecânica/apoio */
export function classifyMechanicalRole(
    scheduleTypeCode: string,
    rawLabel: string
): { category: MechanicalRoleCategory; categoryLabel: string; icon: string; fallbackLabel: string } {
    const code = (scheduleTypeCode || '').toLowerCase().trim();
    const norm = (rawLabel || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();

    if (code === 'av_sound' || code === 'console' || norm.includes('audio') || norm.includes('som') || norm.includes('video') || norm.includes('transmiss')) {
        return { category: 'av_sound', categoryLabel: 'Áudio, Vídeo & Transmissão', icon: '🎧', fallbackLabel: 'Áudio / Som' };
    }
    if (code === 'security_attendant' || (norm.includes('seguranca') && norm.includes('indicador')) || norm.includes('seguranca')) {
        return { category: 'security_attendant', categoryLabel: 'Indicadores & Segurança', icon: '🛡️', fallbackLabel: 'Indicador de Segurança' };
    }
    if (code === 'mics' || norm.includes('microfone')) {
        return { category: 'mics', categoryLabel: 'Indicadores & Microfones', icon: '🎤', fallbackLabel: 'Microfones' };
    }
    if (code === 'attendants' || code === 'attendant' || norm.includes('indicador')) {
        return { category: 'attendant', categoryLabel: 'Indicadores & Microfones', icon: '🚪', fallbackLabel: 'Indicador' };
    }
    if (code === 'cleaning' || norm.includes('limpeza')) {
        return { category: 'cleaning', categoryLabel: 'Limpeza do Salão', icon: '🧹', fallbackLabel: 'Limpeza do Salão' };
    }
    if (code === 'maintenance' || norm.includes('manutencao')) {
        return { category: 'maintenance', categoryLabel: 'Manutenção', icon: '🛠️', fallbackLabel: 'Manutenção' };
    }
    if (code === 'memorial' || norm.includes('celebracao')) {
        return { category: 'memorial', categoryLabel: 'Celebração', icon: '🕯️', fallbackLabel: 'Apoio — Celebração' };
    }
    return { category: 'other', categoryLabel: 'Apoio / Outras Escalas', icon: '🔧', fallbackLabel: rawLabel || 'Escala de Apoio' };
}

/** Escalas de apoio/mecânicas de reunião de meio de semana elegíveis (exclui saída de campo recorrente) */
const MIDWEEK_SUPPORT_SCHEDULE_CODES = new Set([
    'av_sound',
    'attendants',
    'cleaning',
    'maintenance',
    'memorial',
    'custom',
]);

/**
 * Busca designações mecânicas e outras escalas de apoio de MEIO DE SEMANA do publicador.
 * Combina e deduplica:
 *  1) `public.schedule_slots` (+ `slot_templates`) — fonte canônica com rótulos detalhados
 *  2) `app_settings.hg_av_schedule` (`loadAvSchedule`) — cobertura complementar (funciona inclusive em modo headless)
 * Descarta estritamente sábados e domingos (reunião de fim de semana) e datas já passadas.
 */
export async function getFutureMidweekMechanicalAssignments(
    publisher: Publisher,
    currentMondayStr: string,
    todayBrtStr: string,
    maxDateStr: string
): Promise<UpcomingMechanicalItem[]> {
    const items: UpcomingMechanicalItem[] = [];
    const seenKeys = new Set<string>();

    const registerItem = (item: UpcomingMechanicalItem) => {
        if (!item.actualDate || item.actualDate < todayBrtStr || item.actualDate > maxDateStr) return;
        const dedupKey = item.category === 'other'
            ? `${item.actualDate}|other:${item.roleLabel.toLowerCase().trim()}`
            : `${item.actualDate}|${item.category}`;
        if (seenKeys.has(dedupKey)) return;
        seenKeys.add(dedupKey);
        items.push(item);
    };

    // 1. Fonte canônica: public.schedule_slots (+ slot_templates)
    try {
        const { data: slotRows, error: slotsErr } = await supabase
            .from('schedule_slots')
            .select('id, slot_date, schedule_type_code, status, notes, template_id, slot_templates(label)')
            .eq('assignee_publisher_id', publisher.id)
            .gte('slot_date', currentMondayStr)
            .lte('slot_date', maxDateStr)
            .neq('status', 'cancelled')
            .order('slot_date', { ascending: true });

        if (!slotsErr && Array.isArray(slotRows)) {
            for (const row of slotRows) {
                const typeCode = String(row.schedule_type_code || '');
                if (!MIDWEEK_SUPPORT_SCHEDULE_CODES.has(typeCode)) continue;

                const rawDate = String(row.slot_date || '');
                const parsedDate = parseIsoDateLocal(rawDate);
                if (!parsedDate) continue;
                const dow = parsedDate.getDay();
                // Descarta fim de semana (domingo=0, sábado=6)
                if (dow === 0 || dow === 6) continue;

                const tplJoin = row.slot_templates as { label?: string } | Array<{ label?: string }> | null | undefined;
                const tplLabel = Array.isArray(tplJoin) ? (tplJoin[0]?.label || '') : (tplJoin?.label || '');
                const classified = classifyMechanicalRole(typeCode, tplLabel);

                // Em av_sound/attendants, slot_date na segunda-feira (dow=1) indexa a reunião de meio de semana daquela semana
                const isMondayIndexedMeeting = dow === 1 && (typeCode === 'av_sound' || typeCode === 'attendants');
                const dates = isMondayIndexedMeeting
                    ? await formatMeetingDate(rawDate, rawDate)
                    : formatExactCalendarDate(parsedDate);

                registerItem({
                    id: String(row.id),
                    source: 'schedule_slots',
                    scheduleTypeCode: typeCode,
                    category: classified.category,
                    roleLabel: tplLabel || classified.fallbackLabel,
                    categoryLabel: classified.categoryLabel,
                    icon: classified.icon,
                    rawDate,
                    actualDate: dates.actualDate,
                    meetingDisplayDate: dates.full,
                    shortDate: dates.short,
                    notes: row.notes ? String(row.notes) : undefined,
                });
            }
        }
    } catch {
        // RLS em modo headless pode restringir schedule_slots; segue para fallback abaixo
    }

    // 2. Fonte complementar: loadAvSchedule() (disponível também em modo headless)
    try {
        const avRows: AvAssignment[] = await loadAvSchedule();
        const pubNameNorm = publisher.name.trim().toLowerCase();

        for (const av of avRows) {
            const matchesPub =
                (av.publisher_id && av.publisher_id === publisher.id) ||
                (av.publisher_name && av.publisher_name.trim().toLowerCase() === pubNameNorm);
            if (!matchesPub) continue;

            const rawDate = String(av.date || '');
            if (!rawDate || rawDate < currentMondayStr || rawDate > maxDateStr) continue;
            const parsedDate = parseIsoDateLocal(rawDate);
            if (!parsedDate) continue;
            const dow = parsedDate.getDay();
            // Apenas meio de semana (segunda a sexta); descarta domingo=0 e sábado=6
            if (dow === 0 || dow === 6) continue;

            const classified = classifyMechanicalRole(av.type || '', av.label || '');
            const dates = dow === 1
                ? await formatMeetingDate(rawDate, rawDate)
                : formatExactCalendarDate(parsedDate);

            registerItem({
                id: `av-${av.id || `${rawDate}-${av.type}-${av.slot}`}`,
                source: 'av_schedule',
                scheduleTypeCode: av.type || 'av_sound',
                category: classified.category,
                roleLabel: av.label || classified.fallbackLabel,
                categoryLabel: classified.categoryLabel,
                icon: classified.icon,
                rawDate,
                actualDate: dates.actualDate,
                meetingDisplayDate: dates.full,
                shortDate: dates.short,
            });
        }
    } catch {
        // Fallback silencioso
    }

    return items.sort((a, b) => a.actualDate.localeCompare(b.actualDate) || a.roleLabel.localeCompare(b.roleLabel));
}

/**
 * Unifica partes da RVM e designações mecânicas/apoio em ordem cronológica estrita,
 * detectando conflitos no mesmo dia de reunião (RVM + Mecânica, ou 2+ Mecânicas no mesmo dia).
 */
export function buildChronologicalUpcomingTimeline(
    rvmAssignments: UpcomingAssignmentItem[],
    mechanicalAssignments: UpcomingMechanicalItem[]
): { timeline: UpcomingTimelineEntry[]; conflictDates: string[] } {
    const rvmCountByDate = new Map<string, number>();
    const mechCountByDate = new Map<string, number>();
    const shortDateByActual = new Map<string, string>();

    for (const a of rvmAssignments) {
        const key = a.actualDate || a.date;
        rvmCountByDate.set(key, (rvmCountByDate.get(key) || 0) + 1);
        shortDateByActual.set(key, a.shortDate);
    }
    for (const m of mechanicalAssignments) {
        const key = m.actualDate || m.rawDate;
        mechCountByDate.set(key, (mechCountByDate.get(key) || 0) + 1);
        if (!shortDateByActual.has(key)) shortDateByActual.set(key, m.shortDate);
    }

    const conflictActualDates = new Set<string>();
    const allDates = new Set<string>([...rvmCountByDate.keys(), ...mechCountByDate.keys()]);
    for (const d of allDates) {
        const rCount = rvmCountByDate.get(d) || 0;
        const mCount = mechCountByDate.get(d) || 0;
        // Conflito visível quando há choque entre RVM e Mecânica no mesmo dia, ou múltiplas mecânicas na mesma reunião
        if ((rCount >= 1 && mCount >= 1) || mCount >= 2) {
            conflictActualDates.add(d);
        }
    }

    const timeline: UpcomingTimelineEntry[] = [
        ...rvmAssignments.map(item => ({
            kind: 'rvm' as const,
            actualDate: item.actualDate || item.date,
            shortDate: item.shortDate,
            hasSameDayConflict: conflictActualDates.has(item.actualDate || item.date),
            item,
        })),
        ...mechanicalAssignments.map(item => ({
            kind: 'mechanical' as const,
            actualDate: item.actualDate || item.rawDate,
            shortDate: item.shortDate,
            hasSameDayConflict: conflictActualDates.has(item.actualDate || item.rawDate),
            item,
        })),
    ];

    timeline.sort((a, b) => {
        const byDate = a.actualDate.localeCompare(b.actualDate);
        if (byDate !== 0) return byDate;
        // No mesmo dia: RVM primeiro, depois Mecânica/Apoio logo abaixo para evidenciar o choque
        if (a.kind !== b.kind) return a.kind === 'rvm' ? -1 : 1;
        if (a.kind === 'mechanical' && b.kind === 'mechanical') {
            return a.item.roleLabel.localeCompare(b.item.roleLabel);
        }
        return 0;
    });

    const conflictDates = [...conflictActualDates]
        .sort()
        .map(d => shortDateByActual.get(d) || d);

    return { timeline, conflictDates };
}

/**
 * Formata a mensagem WhatsApp (Z-API) de Próximas Designações de meio de semana:
 * - Ordem cronológica unificada;
 * - Partes da RVM numeradas (1️⃣, 2️⃣...) e destacadas com 📖 *[RVM]*;
 * - Designações mecânicas/apoio em bloco recuado de citação (`> `) com selo monoespaçado `ESCALA MECÂNICA / APOIO` (nitidamente distinto);
 * - Banner de alerta no topo + destaque inline 🚨/⚠️ sempre que houver conflito no mesmo dia de reunião.
 */
export function formatUpcomingSummaryMessage(params: {
    publisher: Publisher;
    rvmAssignments: UpcomingAssignmentItem[];
    mechanicalAssignments: UpcomingMechanicalItem[];
    timeline: UpcomingTimelineEntry[];
    conflictDates: string[];
    greeting?: string;
    availabilityUrl?: string | null;
}): string {
    const { publisher, rvmAssignments, mechanicalAssignments, timeline, conflictDates, availabilityUrl } = params;
    const honorific = publisher.gender === 'sister' ? 'Irmã' : 'Irmão';
    const nowHour = (new Date().getUTCHours() - 3 + 24) % 24;
    const greeting = params.greeting || (nowHour < 12 ? 'Bom dia' : nowHour < 18 ? 'Boa tarde' : 'Boa noite');
    const hasMechanical = mechanicalAssignments.length > 0;
    const hasConflicts = conflictDates.length > 0;

    let text = hasMechanical
        ? `📋 *Próximas Designações — Meio de Semana*\n\n`
        : `📋 *Próximas Designações — Reunião Vida e Ministério*\n\n`;
    text += `${greeting}, ${honorific} *${publisher.name}*! Saudações. 👋\n\n`;

    if (hasConflicts) {
        const datesFormatted = conflictDates.map(d => `*${d}*`).join(', ');
        text += `🚨 *ATENÇÃO — CONFLITO NO MESMO DIA DE REUNIÃO!*\n`;
        text += `Você aparece escalado(a) simultaneamente na mesma reunião (${datesFormatted}). Confira o destaque abaixo e avise com antecedência caso precise de ajuste.\n\n`;
    }

    if (hasMechanical) {
        text += `Para seu bom planejamento, seguem em ordem cronológica suas *partes da Reunião Vida e Ministério* e, no bloco destacado, suas *escalas mecânicas/de apoio*:\n\n`;
    } else {
        text += `Para seu bom planejamento, segue o resumo das suas próximas designações na Reunião Nossa Vida e Ministério Cristão:\n\n`;
    }

    const numberEmojis = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];
    const DAY_DIVIDER = '────────────────────';
    let rvmIndex = 0;

    for (let i = 0; i < timeline.length; i++) {
        const entry = timeline[i];
        const prevEntry = timeline[i - 1];
        const nextEntry = timeline[i + 1];
        const isNewDayBlock = i === 0 || prevEntry?.actualDate !== entry.actualDate;
        const nextIsSameDayMechanical = Boolean(
            entry.kind === 'rvm' &&
            nextEntry &&
            nextEntry.kind === 'mechanical' &&
            nextEntry.actualDate === entry.actualDate
        );

        if (isNewDayBlock) {
            text += `${DAY_DIVIDER}\n`;
        }

        if (entry.kind === 'rvm') {
            const item = entry.item;
            const emoji = numberEmojis[rvmIndex] || `*${rvmIndex + 1}.*`;
            rvmIndex += 1;

            const conflictBadge = entry.hasSameDayConflict ? ` ⚠️ *CONFLITO NESTA REUNIÃO*` : '';
            text += `${emoji} *${item.meetingDisplayDate}*${conflictBadge}\n`;
            text += hasMechanical
                ? `📖 *[RVM]* *${item.tipoParte}*`
                : `📖 *${item.tipoParte}*`;
            if (item.funcao === 'Ajudante') {
                text += ` _(Ajudante)_`;
            }
            text += `\n`;

            if (item.tituloParte && item.tituloParte !== item.tipoParte) {
                text += `🎯 Tema: _${item.tituloParte}_\n`;
            }

            if (item.partnerName) {
                const partnerRole = item.funcao === 'Ajudante' ? 'Titular' : 'Ajudante';
                text += `👥 ${partnerRole}: ${item.partnerName}\n`;
            }

            text += `🏛️ Local: ${item.sala}\n`;

            if (item.isConfirmed) {
                text += `🏷️ Situação: ✅ *Confirmada*\n`;
            } else {
                text += `🏷️ Situação: ⏳ *Aguardando confirmação*\n`;
            }

            // Se o próximo item for uma escala mecânica NO MESMO DIA, gruda logo abaixo sem linha em branco extra
            text += nextIsSameDayMechanical ? `` : `\n`;
        } else {
            const mech = entry.item;
            const prevEntry = timeline[i - 1];
            const attachedToSameDayRvm = Boolean(
                prevEntry && prevEntry.kind === 'rvm' && prevEntry.actualDate === entry.actualDate
            );

            if (entry.hasSameDayConflict) {
                const heading = attachedToSameDayRvm
                    ? `> 🚨 *CONFLITO NA MESMA REUNIÃO (${mech.shortDate}) —* \`ESCALA MECÂNICA / APOIO\``
                    : `> 🚨 \`ESCALA MECÂNICA / APOIO\` · *${mech.meetingDisplayDate}* ⚠️ *CONFLITO NO DIA*`;
                text += `${heading}\n`;
                text += `> ${mech.icon} *${mech.roleLabel}* _(${mech.categoryLabel})_\n`;
                if (mech.notes) {
                    text += `> 📝 _${mech.notes}_\n`;
                }
                text += `> _⚠️ Há choque de designação nesta mesma reunião._\n`;
            } else {
                text += `> 🔧 \`ESCALA MECÂNICA / APOIO\` · _${mech.meetingDisplayDate}_\n`;
                text += `> ${mech.icon} *${mech.roleLabel}* _(${mech.categoryLabel})_\n`;
                if (mech.notes) {
                    text += `> 📝 _${mech.notes}_\n`;
                }
            }

            const nextIsAnotherSameDayMech = Boolean(
                nextEntry && nextEntry.kind === 'mechanical' && nextEntry.actualDate === entry.actualDate
            );
            text += nextIsAnotherSameDayMech ? `` : `\n`;
        }
    }

    const hasPending = rvmAssignments.some(a => !a.isConfirmed);

    text += `━━━━━━━━━━━━━━━━━━━━\n`;
    text += `💡 *Ações Rápidas:*\n`;
    if (hasPending) {
        text += `Por favor, confirme se poderá realizar as partes pendentes da RVM ou avise com antecedência caso não possa tocando nos botões abaixo:`;
    } else {
        text += `Todas as suas designações da RVM acima já estão confirmadas. Caso surja algum imprevisto e não possa realizar alguma delas, avise com antecedência tocando no botão abaixo:`;
    }

    if (hasMechanical) {
        text += `\n\n_ℹ️ Os botões abaixo referem-se às partes da Reunião Vida e Ministério. Caso precise ajustar uma escala mecânica/de apoio, avise o responsável pelo Áudio/Vídeo ou Indicadores._`;
    }

    if (availabilityUrl) {
        text += `\n\n📅 _Para informar datas em que estará ausente ou atualizar sua disponibilidade, acesse seu calendário:_\n${availabilityUrl}`;
    }

    return text;
}

/**
 * Busca todas as designações futuras que já foram publicadas para o publicador.
 * Considera publicadas:
 *  - Semanas registradas em `app_settings.week_published`
 *  - OU partes com registro 'PUBLICACAO_S89' com 'SUCCESS' em `zapi_dispatch_log`
 */
export async function getFuturePublishedAssignments(
    publisherId: string,
    publishersList?: Publisher[]
): Promise<{ publisher: Publisher | null; assignments: UpcomingAssignmentItem[] }> {
    const allPublishers = publishersList && publishersList.length > 0
        ? publishersList
        : await api.loadPublishers();

    const publisher = allPublishers.find(p => p.id === publisherId) || null;
    if (!publisher) {
        return { publisher: null, assignments: [] };
    }

    // Data de corte: Segunda-feira da semana corrente em UTC-3 (Brasília),
    // pois a coluna `workbook_parts.date` armazena a SEGUNDA-FEIRA de cada semana.
    const nowBrt = new Date(Date.now() - 3 * 3600 * 1000);
    const dayOfWeek = nowBrt.getDay(); // 0=dom, 1=seg, 2=ter...
    const daysSinceMonday = (dayOfWeek + 6) % 7;
    const currentMonday = new Date(nowBrt);
    currentMonday.setDate(nowBrt.getDate() - daysSinceMonday);
    const currentMondayStr = currentMonday.toISOString().slice(0, 10);

    // 1. Buscar semanas publicadas
    let publishedWeeksMap: Record<string, string> = {};
    try {
        publishedWeeksMap = await api.getSetting<Record<string, string>>('week_published', {});
    } catch {
        // fallback
    }

    // 2. Buscar partes futuras ativas do publicador (titular ou ajudante)
    // Filtramos partes com status ativos a partir da segunda-feira da semana corrente
    const { data: rawParts, error: partsErr } = await supabase
        .from('workbook_parts')
        .select('*')
        .gte('date', currentMondayStr)
        .in('status', ['PROPOSTA', 'DESIGNADA', 'APROVADA'])
        .or(`resolved_publisher_id.eq.${publisherId},raw_publisher_name.ilike.%${publisher.name.trim()}%`)
        .order('date', { ascending: true })
        .order('seq', { ascending: true });

    if (partsErr || !rawParts || rawParts.length === 0) {
        return { publisher, assignments: [] };
    }

    // 3. Buscar logs de publicação S-89 para confirmar publicação individual de partes
    const partIds = rawParts.map(p => p.id);
    const virtualPartIds = [
        ...partIds,
        ...partIds.map(id => `${id}-titular`),
        ...partIds.map(id => `${id}-ajudante`)
    ];

    const { data: dispatchLogs } = await supabase
        .from('zapi_dispatch_log')
        .select('part_id')
        .eq('dispatch_type', 'PUBLICACAO_S89')
        .eq('status', 'SUCCESS')
        .in('part_id', virtualPartIds);

    const publishedPartIdsSet = new Set<string>();
    (dispatchLogs || []).forEach(row => {
        if (row.part_id) {
            publishedPartIdsSet.add(row.part_id.replace(/-(titular|ajudante)$/i, ''));
        }
    });

    // 4. Filtrar partes que foram de fato publicadas e cuja reunião ainda não ocorreu
    // IMPORTANTE: descarta partes secundárias/automáticas implícitas da presidência (oração inicial,
    // comentários iniciais/finais, conselhos) e cânticos.
    const candidateParts: typeof rawParts = [];
    for (const p of rawParts) {
        if (!isRealUpcomingAssignment(p.tipo_parte)) continue;

        const isWeekPub = Boolean(publishedWeeksMap[p.week_id]);
        const isPartPub = publishedPartIdsSet.has(p.id);
        if (!isWeekPub && !isPartPub) continue;

        // Se a semana for a corrente, verificar se a reunião já ocorreu
        if (p.date === currentMondayStr) {
            const meetingDow = await getMeetingDayOfWeek(p.week_id);
            // Se hoje já passou do dia da reunião da semana corrente, descartar
            if (dayOfWeek > meetingDow) continue;
        }

        candidateParts.push(p);
    }

    if (candidateParts.length === 0) {
        return { publisher, assignments: [] };
    }

    // 5. Buscar todas as partes das semanas afetadas para encontrar duplas (parceiros)
    const affectedWeekIds = Array.from(new Set(candidateParts.map(p => p.week_id)));
    const { data: allWeekParts } = await supabase
        .from('workbook_parts')
        .select('*')
        .in('week_id', affectedWeekIds);

    const weekPartsByWeek = new Map<string, any[]>();
    (allWeekParts || []).forEach(wp => {
        const list = weekPartsByWeek.get(wp.week_id) || [];
        list.push(wp);
        weekPartsByWeek.set(wp.week_id, list);
    });

    // 6. Montar a lista formatada de UpcomingAssignmentItem
    const assignments: UpcomingAssignmentItem[] = [];

    for (const p of candidateParts) {
        const dates = await formatMeetingDate(p.date, p.week_id);
        const isSalaB = String(p.modalidade || '').toLowerCase().includes('b');
        const sala: 'Salão Principal' | 'Sala auxiliar B' = isSalaB ? 'Sala auxiliar B' : 'Salão Principal';
        const isConfirmed = p.status === 'DESIGNADA';

        // Localizar parceiro(a) se for parte em dupla
        let partnerName: string | undefined;
        const weekParts = weekPartsByWeek.get(p.week_id) || [];
        const partNumMatch = (p.part_title || p.tipo_parte || '').match(/^(\d+)/);
        const partNum = partNumMatch ? partNumMatch[1] : null;

        const partnerPart = weekParts.find(other => {
            if (other.id === p.id) return false;
            const otherNumMatch = (other.part_title || other.tipo_parte || '').match(/^(\d+)/);
            const otherNum = otherNumMatch ? otherNumMatch[1] : null;
            if (partNum && otherNum && partNum === otherNum) {
                return other.funcao !== p.funcao;
            }
            if (other.tipo_parte === p.tipo_parte && other.funcao !== p.funcao) {
                return true;
            }
            return false;
        });

        if (partnerPart) {
            const partnerPub = partnerPart.resolved_publisher_id
                ? allPublishers.find(pub => String(pub.id) === String(partnerPart.resolved_publisher_id))
                : undefined;
            partnerName = partnerPub?.name || partnerPart.resolved_publisher_name || partnerPart.raw_publisher_name || undefined;
        }

        assignments.push({
            partId: p.id,
            realPartId: p.id.replace(/-(titular|ajudante)$/i, ''),
            weekId: p.week_id,
            weekDisplay: p.week_display || '',
            date: p.date,
            actualDate: dates.actualDate,
            meetingDisplayDate: dates.full,
            shortDate: dates.short,
            tipoParte: p.tipo_parte || 'Parte',
            tituloParte: p.part_title || undefined,
            funcao: p.funcao === 'Ajudante' ? 'Ajudante' : 'Titular',
            modalidade: p.modalidade,
            sala,
            partnerName,
            status: p.status,
            isConfirmed,
        });
    }

    return { publisher, assignments };
}

/**
 * Constrói o resumo completo: texto cordial (partes RVM + escalas mecânicas/apoio de meio de semana
 * em ordem cronológica, visualmente distintas e com destaque de conflitos no mesmo dia) e botões Z-API.
 */
export async function buildUpcomingAssignmentsSummary(
    publisherId: string,
    publishersList?: Publisher[],
    availabilityUrl?: string | null
): Promise<UpcomingSummaryResult | null> {
    const { publisher, assignments } = await getFuturePublishedAssignments(publisherId, publishersList);

    if (!publisher || assignments.length === 0) {
        return null; // Resumo desacoplado é disparado apenas para publicadores com ao menos 1 parte RVM futura publicada
    }

    // Buscar escalas mecânicas/outras de meio de semana dentro do horizonte futuro
    const nowBrt = new Date(Date.now() - 3 * 3600 * 1000);
    const todayBrtStr = nowBrt.toISOString().slice(0, 10);
    const dayOfWeek = nowBrt.getDay();
    const daysSinceMonday = (dayOfWeek + 6) % 7;
    const currentMonday = new Date(nowBrt);
    currentMonday.setDate(nowBrt.getDate() - daysSinceMonday);
    const currentMondayStr = currentMonday.toISOString().slice(0, 10);

    const horizonDefault = new Date(nowBrt);
    horizonDefault.setDate(horizonDefault.getDate() + 60);
    const latestRvmDate = assignments[assignments.length - 1]?.actualDate || todayBrtStr;
    const latestRvmPlus14 = parseIsoDateLocal(latestRvmDate) || horizonDefault;
    latestRvmPlus14.setDate(latestRvmPlus14.getDate() + 14);
    const maxHorizonDate = latestRvmPlus14 > horizonDefault ? latestRvmPlus14 : horizonDefault;
    const maxDateStr = formatExactCalendarDate(maxHorizonDate).actualDate;

    const mechanicalAssignments = await getFutureMidweekMechanicalAssignments(
        publisher,
        currentMondayStr,
        todayBrtStr,
        maxDateStr
    );

    const { timeline, conflictDates } = buildChronologicalUpcomingTimeline(assignments, mechanicalAssignments);

    // Envia se houver >= 2 itens no resumo (ex.: 2+ partes RVM, ou 1 parte RVM + 1+ mecânica de meio de semana)
    if (timeline.length < 2) {
        return null;
    }

    // Se disponibilidade fornecida ou puder ser resolvida, adiciona link útil para web/PC
    let effectivePortalUrl = availabilityUrl;
    if (!effectivePortalUrl) {
        try {
            effectivePortalUrl = await communicationService.getOrCreateAvailabilityLink(publisher.id, publisher.name);
        } catch {
            // fallback
        }
    }

    const text = formatUpcomingSummaryMessage({
        publisher,
        rvmAssignments: assignments,
        mechanicalAssignments,
        timeline,
        conflictDates,
        availabilityUrl: effectivePortalUrl,
    });

    // Montar as opções e botões rápidos
    // Limite rígido da Meta para botões de ação rápida no WhatsApp: máximo 3 botões.
    const pendingItems = assignments.filter(a => !a.isConfirmed);
    const confirmedItems = assignments.filter(a => a.isConfirmed);

    const buttonActions: Array<{ id: string; type: 'REPLY'; label: string }> = [];
    const listOptions: Array<{ id: string; title: string; description?: string }> = [];

    // Preenche a lista completa para histórico e fallback
    for (const item of assignments) {
        if (!item.isConfirmed) {
            listOptions.push({
                id: `CONFIRMAR:${item.realPartId}`,
                title: `✅ Confirmar (${item.shortDate})`,
                description: `${item.tipoParte} (${item.funcao})`,
            });
            listOptions.push({
                id: `RECUSAR:${item.realPartId}`,
                title: `❌ Não Poderei (${item.shortDate})`,
                description: `${item.tipoParte} (${item.funcao})`,
            });
        } else {
            listOptions.push({
                id: `RECUSAR:${item.realPartId}`,
                title: `❌ Não Poderei (${item.shortDate})`,
                description: `${item.tipoParte} (Já confirmada)`,
            });
        }
    }

    // Prioriza até 3 botões nativos para garantir renderização direta
    if (pendingItems.length > 0) {
        const firstPending = pendingItems[0];
        buttonActions.push({
            id: `CONFIRMAR:${firstPending.realPartId}`,
            type: 'REPLY',
            label: `✅ Sim (${firstPending.shortDate})`,
        });
        buttonActions.push({
            id: `RECUSAR:${firstPending.realPartId}`,
            type: 'REPLY',
            label: `❌ Não posso (${firstPending.shortDate})`,
        });

        if (pendingItems.length > 1) {
            const secondPending = pendingItems[1];
            buttonActions.push({
                id: `CONFIRMAR:${secondPending.realPartId}`,
                type: 'REPLY',
                label: `✅ Sim (${secondPending.shortDate})`,
            });
        } else if (confirmedItems.length > 0) {
            const firstConfirmed = confirmedItems[0];
            buttonActions.push({
                id: `RECUSAR:${firstConfirmed.realPartId}`,
                type: 'REPLY',
                label: `❌ Não posso (${firstConfirmed.shortDate})`,
            });
        }
    } else {
        for (const item of confirmedItems.slice(0, 3)) {
            buttonActions.push({
                id: `RECUSAR:${item.realPartId}`,
                type: 'REPLY',
                label: `❌ Não posso (${item.shortDate})`,
            });
        }
    }

    return {
        publisher,
        assignments,
        mechanicalAssignments,
        timeline,
        conflictDates,
        messageText: text,
        buttonActions,
        listOptions,
    };
}
