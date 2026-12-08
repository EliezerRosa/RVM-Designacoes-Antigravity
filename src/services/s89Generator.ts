import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import type { Publisher, WorkbookPart } from '../types';
import { resolveAppUrl } from '../utils/appUrl';
import { supabase } from '../lib/supabase';

function resolveS89StudentName(part: WorkbookPart, publishers?: Publisher[]): string {
    if (part.resolvedPublisherId && publishers && publishers.length > 0) {
        const pub = publishers.find(p => String(p.id) === String(part.resolvedPublisherId));
        if (pub?.name) return pub.name;
    }
    return part.resolvedPublisherName || part.rawPublisherName || '';
}

// Configurações de layout (baseadas no generate_s89_forms.py original)
const POSITIONS = {
    NAME: { x: 60, y: 270 },
    ASSISTANT: { x: 86, y: 245 },
    DATE: { x: 60, y: 224 },
    PART: { x: 115, y: 200 }, // Corrigido: label "Número da parte:" é longo, x=115 fica logo após o ":"
    ROOM: { x: 70, y: 168 },
};

const FONT_SIZE = {
    NAME: 12,
    DEFAULT: 11,
    SMALL: 10
};

import { resolveEffectiveMidweekDow } from './meetingScheduleService';

const DEFAULT_MEETING_DAY_OF_WEEK = 4;
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DIAS = ['domingo', 'segunda-feira', 'terca-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sabado'];

function normalizeMeetingDayOfWeek(value?: number): number {
    if (typeof value === 'number' && value >= 0 && value <= 6) return value;
    return DEFAULT_MEETING_DAY_OF_WEEK;
}

function capitalizeFirst(text: string): string {
    if (!text) return text;
    return text.charAt(0).toUpperCase() + text.slice(1);
}

function resolveBaseDate(part: WorkbookPart): Date | null {
    const source = part.date || part.weekId;
    if (!source) return null;
    const dateParts = source.split('-');
    if (dateParts.length !== 3) return null;
    const [year, month, day] = dateParts.map(v => parseInt(v, 10));
    if (!year || !month || !day) return null;
    return new Date(year, month - 1, day);
}

function resolveMeetingDate(baseDate: Date, meetingDayOfWeek?: number): Date {
    const targetDow = normalizeMeetingDayOfWeek(meetingDayOfWeek);
    const daysToTarget = (targetDow - baseDate.getDay() + 7) % 7;
    const targetDate = new Date(baseDate);
    targetDate.setDate(targetDate.getDate() + daysToTarget);
    return targetDate;
}

async function getMeetingDayOfWeekFromSettings(weekId?: string): Promise<number> {
    return resolveEffectiveMidweekDow(weekId);
}

/**
 * Gera o PDF do formulário S-89 preenchido.
 *
 * @param forStudent  Quando `false`, o formulário é gerado para uma parte
 *                    que NÃO é de estudante (ex.: presidente, oração,
 *                    discurso de Tesouros, Vida Cristã). Nesse caso, são
 *                    suprimidos visualmente:
 *                      - a linha "Ajudante: ____" (label + pontilhado);
 *                      - o trecho "para o estudante" em "Observação para o
 *                        estudante:" do rodapé.
 *                    O texto "Observação:" é redesenhado por cima da área
 *                    coberta para preservar a legibilidade do parágrafo.
 */
export async function generateS89(
    part: WorkbookPart,
    assistantName?: string,
    meetingDayOfWeek?: number,
    forStudent: boolean = true,
    publishers?: Publisher[]
): Promise<Uint8Array> {
    const path = resolveAppUrl('S-89_T.pdf');

    const templateBytes = await fetch(path).then(res => {
        if (!res.ok) throw new Error(`Não foi possível carregar o template em ${path}. Verifique se S-89_T.pdf está na pasta public.`);
        return res.arrayBuffer();
    });

    const pdfDoc = await PDFDocument.load(templateBytes);
    const page = pdfDoc.getPages()[0];
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    // Para partes que não são de estudante: cobrir trechos do template que
    // não fazem sentido (linha do Ajudante + "para o estudante" na obs).
    if (!forStudent) {
        const { width: pageWidth } = page.getSize();
        // 1) Linha "Ajudante: ___________" (label + pontilhado)
        page.drawRectangle({
            x: 0,
            y: 238,
            width: pageWidth,
            height: 18,
            color: rgb(1, 1, 1),
        });
        // 2) "para o estudante" do rodapé "Observação para o estudante:"
        //    (cobre " para o estudante" e mantém "Observação" + ":")
        page.drawRectangle({
            x: 67,
            y: 79,
            width: 92,
            height: 13,
            color: rgb(1, 1, 1),
        });
        // Redesenha o ":" colado ao "Observação"
        page.drawText(':', {
            x: 67,
            y: 81,
            size: FONT_SIZE.DEFAULT,
            font: fontBold,
            color: rgb(0, 0, 0),
        });
    }

    // Nome do Estudante (ou do publicador, se não-estudante) — ID-first quando `publishers` é fornecido
    const studentName = resolveS89StudentName(part, publishers);

    page.drawText(studentName, {
        x: POSITIONS.NAME.x,
        y: POSITIONS.NAME.y,
        size: FONT_SIZE.NAME,
        font: fontBold,
        color: rgb(0, 0, 0),
    });

    // Ajudante (Opcional) — só desenhado quando a parte é de estudante
    if (forStudent && assistantName) {
        page.drawText(assistantName, {
            x: POSITIONS.ASSISTANT.x,
            y: POSITIONS.ASSISTANT.y,
            size: FONT_SIZE.DEFAULT,
            font: fontRegular,
            color: rgb(0, 0, 0),
        });
    }

    // Data da reunião da semana (default: quinta-feira), formato: "Dia-da-semana, D/mês/AAAA"
    const baseDate = resolveBaseDate(part);
    if (baseDate) {
        const meetingDate = resolveMeetingDate(baseDate, meetingDayOfWeek);
        const day = meetingDate.getDate();
        const month = MESES[meetingDate.getMonth()];
        const year = meetingDate.getFullYear();
        const dayLabel = capitalizeFirst(DIAS[meetingDate.getDay()] || 'quinta-feira');
        const displayDate = `${dayLabel}, ${day}/${month}/${year}`;

        page.drawText(displayDate, {
            x: POSITIONS.DATE.x,
            y: POSITIONS.DATE.y,
            size: FONT_SIZE.SMALL, // Texto mais longo, fonte menor
            font: fontRegular,
        });
    }

    // Número da Parte (User Request: Colocar Tema/Título, mesmo truncado)
    // Coordenada PART: x: 150. Se for muito longo, truncamos para evitar sair da folha.
    // Para partes derivadas (Presidência, Oração Inicial/Final, Comentários,
    // Leitor EBC, etc.) o título da apostila pode estar vazio — nesse caso,
    // usamos `tipoParte` como fallback (é o que descreve a parte ao destinatário).
    let partTitle = part.tituloParte || part.tipoParte || '';
    if (partTitle.length > 60) {
        partTitle = partTitle.substring(0, 57) + '...';
    }

    page.drawText(partTitle, {
        x: POSITIONS.PART.x,
        y: POSITIONS.PART.y,
        size: FONT_SIZE.DEFAULT, // Pode ser necessário diminuir se for muito comum textos longos
        font: fontRegular,
    });

    // Sala
    // Só escrevemos se for Sala B. Se for Principal, deixamos em branco (padrão).
    const room = part.modalidade?.toLowerCase().includes('b') ? 'Sala B' : '';
    if (room) {
        page.drawText(room, {
            x: POSITIONS.ROOM.x,
            y: POSITIONS.ROOM.y,
            size: FONT_SIZE.DEFAULT,
            font: fontRegular,
        });
    }

    return pdfDoc.save();
}

/**
 * Helper para baixar o PDF gerado
 */
export function downloadS89(bytes: Uint8Array, filename: string) {
    // Cast 'as any' para evitar conflito de tipagem entre ArrayBuffer e SharedArrayBuffer no TS
    const blob = new Blob([bytes as any], { type: 'application/pdf' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

/**
 * Gera mensagem para WhatsApp
 * @param part A parte da reunião
 * @param recipientGender Gênero do destinatário ('brother' | 'sister')
 * @param partnerName Nome do parceiro (ajudante se titular, titular se ajudante)
 * @param partnerPhone Telefone do parceiro
 * @param isForAssistant Se true, a mensagem é para o ajudante
 */
export function generateWhatsAppMessage(
    part: WorkbookPart,
    recipientGender: 'brother' | 'sister' = 'brother',
    partnerName?: string,
    partnerPhone?: string,
    isForAssistant: boolean = false,
    srvmName?: string,
    srvmPhone?: string,
    confirmationUrl?: string,
    isSubstitution: boolean = false,
    meetingDayOfWeek?: number,
    availabilityUrl?: string,
    isZApiFlow: boolean = false
): string {
    const studentName = part.resolvedPublisherName || part.rawPublisherName || 'Publicador';
    const salutation = recipientGender === 'sister' ? 'Prezada irmã' : 'Prezado irmão';

    // Calcular dia-alvo da reunião (default = quinta = 4). Override apenas para a mensagem.
    let displayDate = part.date || part.weekId || '';
    const dateParts = displayDate ? displayDate.split('-') : [];
    if (dateParts.length === 3) {
        const baseDate = new Date(parseInt(dateParts[0]), parseInt(dateParts[1]) - 1, parseInt(dateParts[2]));
        const dayOfWeek = baseDate.getDay();
        const targetDow = (typeof meetingDayOfWeek === 'number' && meetingDayOfWeek >= 0 && meetingDayOfWeek <= 6) ? meetingDayOfWeek : 4;
        const daysToTarget = (targetDow - dayOfWeek + 7) % 7;
        const targetDate = new Date(baseDate);
        targetDate.setDate(targetDate.getDate() + daysToTarget);

        const day = targetDate.getDate();
        const month = MESES[targetDate.getMonth()];
        const year = targetDate.getFullYear();
        const DIAS_WHATSAPP = ['domingo', 'segunda-feira', 'terca-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sabado'];
        displayDate = `${DIAS_WHATSAPP[targetDate.getDay()]}, ${day} de ${month} de ${year}`;
    }

    let emoji = '📅';
    const pType = (part.tipoParte || '').toLowerCase();
    if (pType.includes('leitura')) emoji = '📖';
    if (pType.includes('iniciando') || pType.includes('conversa')) emoji = '🗣️';
    if (pType.includes('cultivando') || pType.includes('revisita')) emoji = '🌱';
    if (pType.includes('fazendo') || pType.includes('estudo')) emoji = '📚';
    if (pType.includes('presidente')) emoji = '👔';
    if (pType.includes('oração')) emoji = '🙏';

    // Determinar Sala
    const room = part.modalidade?.toLowerCase().includes('b') ? 'Sala auxiliar B' : 'Salão Principal';
    const time = part.horaInicio ? ` às *${part.horaInicio}*` : '';

    // Determinar nomes dos papéis (parceiro) por tipo de parte
    const isLeitorEBC = !!(part.tipoParte?.toLowerCase().includes('leitor') && part.tipoParte?.toLowerCase().includes('ebc'));
    const isDirigenteEBC = !!(part.tipoParte?.toLowerCase().includes('dirigente') && part.tipoParte?.toLowerCase().includes('ebc'));
    let partnerRoleName: string;
    if (isForAssistant) {
        partnerRoleName = isLeitorEBC ? 'Dirigente' : 'Titular';
    } else {
        partnerRoleName = isDirigenteEBC ? 'Leitor' : 'Ajudante';
    }
    const partnerEmoji = isForAssistant ? '👤' : '👥';

    // Função por extenso com boa semântica teocrática
    let highlightFunction = 'Titular';
    if (isForAssistant) {
        highlightFunction = isLeitorEBC ? 'Leitor do Estudo Bíblico de Congregação' : 'Ajudante';
    } else if (isDirigenteEBC) {
        highlightFunction = 'Dirigente do Estudo Bíblico de Congregação';
    } else if (part.tipoParte?.toLowerCase().includes('presidente')) {
        highlightFunction = 'Presidente da Reunião';
    } else if (part.tipoParte?.toLowerCase().includes('oração')) {
        highlightFunction = 'Oração';
    }

    // Bloco de Ações Rápidas em texto (apenas para envio clássico via WhatsApp Web sem botões nativos)
    const dispLinkText = availabilityUrl ? `[ 📅 Disponibilidade ](${availabilityUrl})` : `[ 📅 Disponibilidade ]`;
    const actionBlock = (posLabel: string) => {
        if (isZApiFlow) return '';
        return `\n🔘 *Ações Rápidas (${posLabel}):*\n[ ✅ Confirmar ]  [ ❌ Não Poderei ]  ${dispLinkText}\n──────────────────────────────────────────\n`;
    };

    let msg = `${salutation} *${studentName}*, saudações! 👋\n\n`;
    msg += `Você recebeu uma designação na *Reunião Nossa Vida e Ministério Cristão*:\n\n`;
    const partLabel = part.tituloParte || part.tipoParte || '';
    if (partLabel) msg += `📖 *Parte:* ${partLabel}\n`;
    msg += `👤 *Sua designação:* ${highlightFunction}\n`;
    if (isSubstitution) {
        msg += `\n🔄 *Pedido de Substituição:*\n_Esta designação foi transferida para você. Por favor, confirme se poderá realizá-la._\n`;
    }

    // 1. Ações Rápidas (Início - apenas clássico)
    if (!isZApiFlow) msg += actionBlock('INÍCIO');

    msg += `📅 *Data da reunião:* ${displayDate}${time}\n`;
    msg += `🏛️ *Local:* ${room}\n`;

    // 2. Ações Rápidas (Meio - apenas clássico)
    if (!isZApiFlow) msg += actionBlock('MEIO');

    if (partnerName) {
        msg += `\n${partnerEmoji} *${partnerRoleName}:* *${partnerName}*\n`;
        if (partnerPhone) msg += `📱 *WhatsApp do ${partnerRoleName}:* ${partnerPhone}\n`;
    }

    msg += `\nBom preparo! Que Jeová abençoe seu esforço. ✨\n`;

    if (srvmName && srvmPhone) {
        msg += `\n👤 *Superintendente da Reunião:* ${srvmName} (${srvmPhone})\n`;
        let cleaned = srvmPhone.replace(/[^0-9]/g, '');
        if (cleaned && cleaned.length <= 11 && !cleaned.startsWith('55')) cleaned = '55' + cleaned;
        msg += `💬 *Contato no WhatsApp:* https://wa.me/${cleaned}\n`;
    }

    // 3. Ações Rápidas (Fim - apenas clássico)
    if (!isZApiFlow) {
        msg += `\n🔘 *Ações Rápidas:*\n[ ✅ Confirmar ]  [ ❌ Não Poderei ]  ${dispLinkText}\n`;
    }

    // Compatibilidade retroativa apenas se confirmationUrl for explicitamente fornecido e NÃO for fluxo Z-API
    if (confirmationUrl && !isZApiFlow) {
        msg += `\n─────────────\n👉 *Portal Web:* ${confirmationUrl}\n`;
    }

    // Suprime warnings de variáveis não utilizadas no corpo simplificado
    void emoji;

    return msg;
}

/**
 * Formata número de telefone para WhatsApp (remove espaços e hífens, adiciona código do país)
 */
function formatPhoneForWhatsApp(phone: string): string {
    // Remove espaços, hífens, parênteses
    let cleaned = phone.replace(/[\s\-\(\)]/g, '');
    // Se não começar com 55 (Brasil), adiciona
    if (!cleaned.startsWith('55') && cleaned.length <= 11) {
        cleaned = '55' + cleaned;
    }
    return cleaned;
}

export function openWhatsApp(
    part: WorkbookPart,
    recipientGender: 'brother' | 'sister' = 'brother',
    partnerName?: string,
    partnerPhone?: string,
    phone?: string,
    isForAssistant: boolean = false
) {
    const message = generateWhatsAppMessage(part, recipientGender, partnerName, partnerPhone, isForAssistant);
    const encoded = encodeURIComponent(message);

    // Se tiver telefone, abre direto para o número
    if (phone && phone.trim()) {
        const formattedPhone = formatPhoneForWhatsApp(phone);
        window.open(`https://wa.me/${formattedPhone}?text=${encoded}`, '_blank');
    } else {
        // Sem telefone: abre WhatsApp para escolher contato
        window.open(`https://wa.me/?text=${encoded}`, '_blank');
    }
}

/**
 * Fluxo Combinado: Baixa o S-89 e abre WhatsApp com mensagem pronta
 * O usuário só precisa arrastar o arquivo baixado para a conversa
 *
 * Quando `isForAssistant=true` e `titularPart` é fornecido, o PDF é gerado a
 * partir da parte do Titular (espelhando o cartão), com o nome do Ajudante no
 * slot "Ajudante". Garante que o cartão recebido pelo Ajudante seja IDÊNTICO
 * ao recebido pelo Titular.
 */
export async function sendS89ViaWhatsApp(
    part: WorkbookPart,
    recipientGender: 'brother' | 'sister' = 'brother',
    partnerName?: string,
    partnerPhone?: string,
    phone?: string,
    isForAssistant: boolean = false,
    titularPart?: WorkbookPart,
    forStudent: boolean = true
): Promise<void> {
    try {
        // 1. Gerar e baixar o S-89
        // Espelhar o cartão do Titular quando o destinatário for o Ajudante.
        // - Titular: part=titular, assistant=ajudanteName (= partnerName)
        // - Ajudante: part=titularPart (se disponível), assistant=ajudanteName (= part.resolvedPublisherName)
        const ajudanteName = isForAssistant
            ? (part.resolvedPublisherName || part.rawPublisherName || undefined)
            : partnerName;
        const partForPdf = isForAssistant && titularPart ? titularPart : part;
        const pdfBytes = await generateS89(partForPdf, ajudanteName, undefined, forStudent);
        const fileName = `S-89_${part.date}_${part.resolvedPublisherName || part.rawPublisherName}.pdf`;
        downloadS89(pdfBytes, fileName);

        // 2. Pequeno delay para garantir que o download iniciou
        await new Promise(resolve => setTimeout(resolve, 500));

        // 3. Abrir WhatsApp com mensagem pronta
        openWhatsApp(part, recipientGender, partnerName, partnerPhone, phone, isForAssistant);
    } catch (error) {
        console.error('Erro ao enviar S-89 via WhatsApp:', error);
        throw error;
    }
}

// Configuração do Worker movida para main.tsx para garantir inicialização precoce

/**
 * Renderiza a primeira página de um PDF (bytes) para um Blob PNG (exato e fiel)
 */
async function renderPdfToPngBlob(pdfBytes: Uint8Array): Promise<Blob | null> {
    try {
        const pdfjsLib = await import('pdfjs-dist');
        // 1. Carregar Documento
        const loadingTask = pdfjsLib.getDocument({ data: pdfBytes });
        const pdf = await loadingTask.promise;

        // 2. Pegar Página 1
        const page = await pdf.getPage(1);

        // 3. Configurar Viewport (Scale 2.0 para alta qualidade / Retina)
        const scale = 2.0;
        const viewport = page.getViewport({ scale });

        // 4. Preparar Canvas
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas context not available');

        canvas.height = viewport.height;
        canvas.width = viewport.width;

        // 5. Renderizar
        const renderContext = {
            canvasContext: context,
            viewport: viewport,
            canvas: canvas, // Fix TS: require canvas property
        };

        await page.render(renderContext).promise;

        // 6. Exportar Blob
        return new Promise((resolve) => {
            canvas.toBlob((blob) => {
                resolve(blob);
            }, 'image/png');
        });

    } catch (error) {
        console.error('Erro ao renderizar PDF para Imagem:', error);
        throw error;
    }
}

/**
 * Copia a imagem FIEL do cartão S-89 (renderizada do PDF) para a área de transferência
 */
export async function copyS89ToClipboard(
    part: WorkbookPart,
    assistantName?: string,
    meetingDayOfWeek?: number,
    forStudent: boolean = true,
    publishers?: Publisher[]
): Promise<boolean> {
    try {
        const resolvedMeetingDayOfWeek = typeof meetingDayOfWeek === 'number'
            ? normalizeMeetingDayOfWeek(meetingDayOfWeek)
            : await getMeetingDayOfWeekFromSettings(part.weekId);

        // 1. Gerar o PDF real (Fiel)
        const pdfBytes = await generateS89(part, assistantName, resolvedMeetingDayOfWeek, forStudent, publishers);

        // 2. Renderizar PDF -> PNG (Fiel)
        const blob = await renderPdfToPngBlob(pdfBytes);

        if (!blob) return false;

        // 3. Copiar para Clipboard
        if (navigator.clipboard && navigator.clipboard.write) {
            await navigator.clipboard.write([
                new ClipboardItem({
                    [blob.type]: blob
                })
            ]);
            return true;
        } else {
            console.error('Clipboard API não suportada ou sem permissão');
            return false;
        }
    } catch (error) {
        console.error('Erro ao copiar S-89 para clipboard:', error);
        return false;
    }
}

/**
 * Gera a imagem FIEL do cartão S-89 (renderizada do PDF) como string base64
 * (sem o prefixo data-URL). Pensado para envio headless/em lote via z-api,
 * reusando exatamente o mesmo pipeline de `copyS89ToClipboard` (generateS89 ->
 * renderPdfToPngBlob), porém retornando o base64 ao invés de copiar para o
 * clipboard. NÃO depende do DOM do modal.
 */
export async function generateS89PngBase64(
    part: WorkbookPart,
    assistantName?: string,
    meetingDayOfWeek?: number,
    forStudent: boolean = true,
    publishers?: Publisher[]
): Promise<string | null> {
    try {
        const resolvedMeetingDayOfWeek = typeof meetingDayOfWeek === 'number'
            ? normalizeMeetingDayOfWeek(meetingDayOfWeek)
            : await getMeetingDayOfWeekFromSettings(part.weekId);

        const pdfBytes = await generateS89(part, assistantName, resolvedMeetingDayOfWeek, forStudent, publishers);
        const blob = await renderPdfToPngBlob(pdfBytes);
        if (!blob) return null;

        const dataUrl: string = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });

        return dataUrl.includes('base64,') ? dataUrl.split('base64,')[1] : dataUrl;
    } catch (error) {
        console.error('Erro ao gerar imagem base64 do S-89:', error);
        return null;
    }
}
