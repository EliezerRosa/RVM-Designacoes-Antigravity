/**
 * S-140 Generator Unificado - RVM Designações
 * 
 * Combina o melhor de todas as versões:
 * - Layout/Aparência: s140GeneratorRoomBA4 (A4 Retrato, fontes maiores)
 * - Eventos Especiais: s140GeneratorRoomBEvents (filtra canceladas, mostra eventos)
 * - Multi-semanas: s140Generator (gerar PDF com múltiplas semanas)
 * 
 * VERSÃO TEMPORÁRIA - Mantém versões anteriores intactas
 */

import html2pdf from 'html2pdf.js';
import type { WorkbookPart, SpecialEvent, Publisher } from '../types';
import { EVENT_TEMPLATES } from './specialEventService';
import { specialEventQueryService } from './specialEventQueryService';

// Helper para resolver nome do publicador (ID -> Nome Atualizado -> Nome Cache -> Nome Bruto)
function resolveName(part: WorkbookPart | undefined, publishers?: Publisher[]): string {
    if (!part) return '';
    if (part.resolvedPublisherId && publishers) {
        const pub = publishers.find(p => p.id === part.resolvedPublisherId);
        if (pub) return pub.name;
        // Fallback: o ID pode ser numérico legado, tentar buscar pelo nome cacheado
        // ou pelo campo .data.name do publisher (já aplanado como .name no frontend)
    }
    // Fallback: nome resolvido em cache > nome bruto do import
    return part.resolvedPublisherName || part.rawPublisherName || '';
}

// ============================================================================
// CONSTANTES DO TEMPLATE (copiadas do BA4)
// ============================================================================

const CONGREGATION_NAME = 'PARQUE JACARAÍPE';

const COLORS = {
    TESOUROS_BG: '#575A5D',
    MINISTERIO_BG: '#BE8900',
    VIDA_CRISTA_BG: '#7E0024',
    HEADER_TEXT: '#000000',
    LABEL_TEXT: '#575A5D',
    WHITE: '#FFFFFF',
    SEPARATOR: '#575A5D',
    EVENT_BG: '#E8F5E9',      // Verde claro para eventos
    CANCELLED_BG: '#FFEBEE',  // Vermelho claro para canceladas
};

const EXCLUDED_PARTS = ['Elogios e Conselhos', 'Elogios', 'Conselhos', 'Presidente', 'Presidente da Reunião'];

// Partes que NÃO devem ter nome do designado impresso no S-140:
// - Cânticos: não têm designado (toda a congregação canta)
// - Oração Inicial: automática do Presidente
// - Comentários Iniciais/Finais: automáticos do Presidente
const HIDDEN_ASSIGNEE_PARTS = [
    'Comentários Iniciais', 'Comentários Finais',
    'Comentários iniciais', 'Comentários finais',
    'Oração Inicial', 'Oracao Inicial',
    'Cântico', 'Cantico'  // Qualquer cântico (inicial, do meio, final)
];
const STUDENT_PARTS = [
    'Leitura da Bíblia', 'Leitura da Biblia', 'Leitura',
    'Iniciando Conversas', 'Cultivando o Interesse',
    'Fazendo Discípulos', 'Explicando Suas Crenças',
    'Discurso de Estudante'
];

// ============================================================================
// FUNÇÕES AUXILIARES
// ============================================================================

function getSectionColor(section: string): string {
    if (section?.includes('Tesouros')) return COLORS.TESOUROS_BG;
    if (section?.includes('Ministério')) return COLORS.MINISTERIO_BG;
    if (section?.includes('Vida Cristã')) return COLORS.VIDA_CRISTA_BG;
    return COLORS.TESOUROS_BG;
}

function getSectionName(section: string): string {
    if (section?.includes('Tesouros')) return 'TESOUROS DA PALAVRA DE DEUS';
    if (section?.includes('Ministério')) return 'FAÇA SEU MELHOR NO MINISTÉRIO';
    if (section?.includes('Vida Cristã')) return 'NOSSA VIDA CRISTÃ';
    return section?.toUpperCase() || '';
}

function isCantico(tipoParte: string): boolean {
    return tipoParte?.toLowerCase().includes('cântico') || tipoParte?.toLowerCase().includes('cantico');
}

function isOracao(tipoParte: string): boolean {
    return tipoParte?.toLowerCase().includes('oração') || tipoParte?.toLowerCase().includes('oracao');
}

function formatDurationLabel(duration: number): string {
    return duration > 0 ? ` (${duration} min)` : '';
}

function shouldShowEstimatedDuration(part: S140Part): boolean {
    return part.duration > 0 && !part.isCantico && !part.isOracao;
}



// ============================================================================
// TIPOS
// ============================================================================

interface S140Part {
    id?: string;
    seq: number;
    section: string;
    time: string;
    title: string;
    duration: number;
    mainHallAssignee: string;
    mainHallAssistant?: string;
    roomBAssignee?: string;
    roomBAssistant?: string;
    isStudentPart: boolean;
    tipoParte: string;
    isInMinisterio: boolean;
    isCantico: boolean;
    isOracao: boolean;
    // Campos de eventos
    isCancelled?: boolean;
    cancelReason?: string;
}

interface S140WeekDataUnified {
    weekId: string;
    year: number;
    weekDisplay: string;
    bibleReading: string;
    president: string;
    counselorRoomB: string;
    parts: S140Part[];
    openingPrayer: string;
    closingPrayer: string;
    // Eventos especiais
    events: SpecialEvent[];
    hasEvents: boolean;
    isWeekCancelled: boolean;
    cancelReason?: string;
    /**
     * Phase B: quando true, anúncios/notificações não-aprovados aparecem no S-140
     * com sufixo de status (útil para preview do CCA antes de aprovar).
     * Default false: apenas APPROVED são renderizados.
     */
    includeUnapproved?: boolean;
}

// ============================================================================
// PREPARAÇÃO DE DADOS (com suporte a eventos)
// ============================================================================

export async function prepareS140UnifiedData(parts: WorkbookPart[], publishers?: Publisher[], suppliedEvents?: SpecialEvent[]): Promise<S140WeekDataUnified> {
    if (parts.length === 0) {
        throw new Error('Nenhuma parte fornecida para o S-140');
    }

    const sortedParts = [...parts].sort((a, b) => (a.seq || 0) - (b.seq || 0));
    const firstPart = sortedParts[0];
    const weekId = firstPart.weekId;

    // Extrair ano de forma robusta
    let year = firstPart.year;
    if (!year) {
        const yearMatch = (weekId || '').match(/^(\d{4})/);
        year = yearMatch ? parseInt(yearMatch[1]) : new Date().getFullYear();
    }

    // Buscar eventos especiais da semana
    let events: SpecialEvent[] = [];
    try {
        events = suppliedEvents ?? await specialEventQueryService.getWeekEvents(weekId);
    } catch (err) {
        console.warn('[S140-Unified] Erro ao buscar eventos:', err);
    }

    // Verificar se a semana foi cancelada
    const cancelWeekEvent = events.find(e => {
        const template = EVENT_TEMPLATES.find(t => t.id === e.templateId);
        return template?.impact.action === 'CANCEL_WEEK';
    });

    const isWeekCancelled = !!cancelWeekEvent;
    const cancelReason = cancelWeekEvent?.theme || cancelWeekEvent?.observations;

    // Filtrar partes canceladas
    const activeParts = sortedParts.filter(p => p.status !== 'CANCELADA');

    // Encontrar partes especiais
    const presidentPart = activeParts.find(p =>
        p.tipoParte === 'Presidente' || p.tipoParte === 'Presidente da Reunião'
    );
    const presidentName = resolveName(presidentPart, publishers);

    const counselorPart = activeParts.find(p =>
        p.tipoParte?.includes('Conselheiro') || p.tipoParte?.includes('Dirigente Sala B')
    );
    const openingPrayerPart = activeParts.find(p =>
        p.tipoParte === 'Oração Inicial' || p.tipoParte === 'Oracao Inicial'
    );
    const closingPrayerPart = activeParts.find(p =>
        p.tipoParte === 'Oração Final' || p.tipoParte === 'Oracao Final'
    );

    // Separar titulares de ajudantes
    const titularParts = activeParts.filter(p => p.funcao === 'Titular');
    const ajudanteParts = activeParts.filter(p => p.funcao === 'Ajudante');

    const extractSeqNumber = (titulo?: string): string => {
        if (!titulo) return '';
        const match = titulo.match(/^(\d+)\./);
        return match ? match[1] : titulo;
    };

    // Modalidades que NÃO precisam de ajudante (discurso solo, leitura)
    const NO_HELPER_MODALIDADES = ['Discurso de Estudante', 'Discurso', 'Leitura'];

    // Mapa de ajudantes por número de sequência
    // IMPORTANTE: sempre adicionar ao mapa, mesmo sem nome (pendente), para que
    // o S-89 modal e S-140 saibam que há slot de ajudante
    // EXCEÇÃO: se o titular correspondente é modalidade "Discurso de Estudante",
    // não há ajudante (é um discurso solo)
    const ajudanteBySeq = new Map<string, string>();
    ajudanteParts.forEach(a => {
        const titulo = a.tituloParte || a.tipoParte;
        const seqNum = extractSeqNumber(titulo);
        if (!seqNum) return;

        // Verificar se o titular correspondente é um discurso (sem ajudante)
        const titularPart = titularParts.find(t => {
            const tSeq = extractSeqNumber(t.tituloParte || t.tipoParte);
            return tSeq === seqNum;
        });
        const titularModalidade = titularPart?.modalidade || a.modalidade || '';
        const isDiscursoSolo = NO_HELPER_MODALIDADES.some(m =>
            titularModalidade.toLowerCase().includes(m.toLowerCase())
        );
        if (isDiscursoSolo) return; // Não adicionar — parte não tem ajudante

        const name = resolveName(a, publishers);
        ajudanteBySeq.set(seqNum, name || '');
    });

    // Preparar partes
    const preparedParts: S140Part[] = titularParts
        .filter(p => !EXCLUDED_PARTS.some(ex => p.tipoParte?.includes(ex)))
        .map(p => {
            const time = p.horaInicio || '';
            const isStudentPart = STUDENT_PARTS.some(sp =>
                p.tipoParte?.toLowerCase().includes(sp.toLowerCase())
            );
            const isInMinisterio = p.section?.includes('Ministério') || false;

            let mainHallAssignee = '';
            // Verificar se deve mostrar nome - usa HIDDEN_ASSIGNEE_PARTS
            const shouldHideName = HIDDEN_ASSIGNEE_PARTS.some(h => p.tipoParte?.includes(h));
            if (!shouldHideName) {
                mainHallAssignee = resolveName(p, publishers);
            }

            const titulo = p.tituloParte || p.tipoParte;
            const seqNum = extractSeqNumber(titulo);
            const mainHallAssistant = ajudanteBySeq.get(seqNum);

            let title = p.tituloParte || p.tipoParte;
            const duration = typeof p.duracao === 'string' ? parseInt(p.duracao, 10) || 0 : (p.duracao || 0);

            return {
                id: p.id,
                seq: p.seq || 0,
                section: p.section || '',
                time,
                title,
                duration,
                mainHallAssignee,
                mainHallAssistant,
                roomBAssignee: '',
                roomBAssistant: '',
                isStudentPart,
                tipoParte: p.tipoParte,
                isInMinisterio,
                isCantico: isCantico(p.tipoParte),
                isOracao: isOracao(p.tipoParte),
                isCancelled: p.status === 'CANCELADA',
                cancelReason: p.cancelReason,
            };
        });

    const leituraPart = activeParts.find(p =>
        p.tipoParte === 'Leitura da Bíblia' || p.tipoParte === 'Leitura da Biblia'
    );

    return {
        weekId,
        year,
        weekDisplay: sortedParts[0].weekDisplay,
        bibleReading: leituraPart?.descricaoParte || '',
        president: presidentName,
        counselorRoomB: resolveName(counselorPart, publishers),
        parts: preparedParts,
        openingPrayer: resolveName(openingPrayerPart, publishers),
        closingPrayer: resolveName(closingPrayerPart, publishers),
        events,
        hasEvents: events.length > 0,
        isWeekCancelled,
        cancelReason,
    };
}

// ============================================================================
// GERAÇÃO DE HTML (baseado no BA4 com ajustes para eventos)
// ============================================================================

// ============================================================================
// GERAÇÃO DE HTML (baseado no BA4 com ajustes para eventos)
// ============================================================================

/**
 * Gera apenas o CONTEÚDO interno do S-140 (tabelas, header, eventos)
 * Sem as tags <html>, <head>, <body> envolvendo
 */
export function generateS140BodyContent(weekData: S140WeekDataUnified, scaleRatio: number = 1.0): string {
    const pt = (size: number) => (size * scaleRatio).toFixed(1) + 'pt';
    const year = weekData.year;

    // Se semana cancelada, mostrar aviso simplificado
    if (weekData.isWeekCancelled) {
        return `
            <div style="text-align: center; padding: 40px; background: ${COLORS.CANCELLED_BG}; border-radius: 8px;">
                <h1 style="color: ${COLORS.VIDA_CRISTA_BG};">SEMANA CANCELADA</h1>
                <p style="font-size: 16pt;">${weekData.weekDisplay}</p>
                <p style="font-size: 14pt; color: #666;">${weekData.cancelReason || 'Sem motivo especificado'}</p>
            </div>
        `;
    }

    // Agrupar partes por seção
    const sectionOrder = ['Tesouros', 'Ministério', 'Vida Cristã'];
    const partsBySection: Map<string, S140Part[]> = new Map();
    const initialParts: S140Part[] = [];
    const finalParts: S140Part[] = [];

    weekData.parts.forEach(p => {
        const section = p.section || '';
        const matchedSection = sectionOrder.find(s => section.includes(s));

        if (section.includes('Início da Reunião')) {
            initialParts.push(p);
        } else if (section.includes('Final da Reunião')) {
            finalParts.push(p);
        } else if (matchedSection) {
            if (!partsBySection.has(matchedSection)) {
                partsBySection.set(matchedSection, []);
            }
            partsBySection.get(matchedSection)!.push(p);
        } else {
            finalParts.push(p);
        }
    });

    // Mapeamento de notas de rodapé
    const partToFootnotes = new Map<string, number[]>();

    // Notas de rodapé para eventos especiais (NUNCA no topo ou corpo)
    let footerNotes = '';
    // Apenas eventos aplicados geram notas no S-140
    const ANNOUNCEMENT_TPL_IDS = new Set(['anuncio', 'notificacao']);
    const includeUnapproved = !!weekData.includeUnapproved;

    // Phase B: filtrar anúncios/notificações não-aprovados (a menos que includeUnapproved)
    const visibleAppliedEvents = (weekData.events || []).filter(e => {
        if (!e.isApplied) return false;
        if (!ANNOUNCEMENT_TPL_IDS.has(e.templateId)) return true;
        const status = (e as any).approvalStatus || 'DRAFT';
        if (status === 'APPROVED') return true;
        return includeUnapproved;
    });

    // Phase B: ordenar para que vinculados (linkedEventId) apareçam logo após o pai
    const orderById = new Map<string, number>();
    visibleAppliedEvents.forEach((e, i) => orderById.set(e.id, i));
    const appliedEvents = [...visibleAppliedEvents].sort((a, b) => {
        const aParent = (a as any).linkedEventId as string | undefined;
        const bParent = (b as any).linkedEventId as string | undefined;
        const aKey = aParent && orderById.has(aParent) ? orderById.get(aParent)! * 10 + 1 : orderById.get(a.id)! * 10;
        const bKey = bParent && orderById.has(bParent) ? orderById.get(bParent)! * 10 + 1 : orderById.get(b.id)! * 10;
        return aKey - bKey;
    });
    if (appliedEvents.length > 0) {
        let noteIndex = 1;
        const noteItems = appliedEvents.map(e => {
            const template = EVENT_TEMPLATES.find(t => t.id === e.templateId);
            const name = template?.name || e.theme || 'Evento Especial';
            const action = (e as any).overrideAction || template?.impact.action || 'NO_IMPACT';

            // Mapear partes afetadas
            const affectedIds = new Set<string>();

            // Top-level affectedPartIds (Vínculo Visual)
            if ((e as any).affectedPartIds && Array.isArray((e as any).affectedPartIds)) {
                (e as any).affectedPartIds.forEach((id: string) => affectedIds.add(id));
            }
            if ((e as any).targetPartId) affectedIds.add((e as any).targetPartId);

            // IDs dentro de impacts[]
            const impacts = (e as any).impacts;
            if (impacts && Array.isArray(impacts)) {
                impacts.forEach(imp => {
                    if (imp.targetPartId) affectedIds.add(imp.targetPartId);
                    if (imp.targetPartIds && Array.isArray(imp.targetPartIds)) {
                        imp.targetPartIds.forEach((id: string) => affectedIds.add(id));
                    }
                    if (imp.affectedPartIds && Array.isArray(imp.affectedPartIds)) {
                        imp.affectedPartIds.forEach((id: string) => affectedIds.add(id));
                    }
                });
            }

            const currentIndex = noteIndex++;
            affectedIds.forEach(partId => {
                if (!partToFootnotes.has(partId)) partToFootnotes.set(partId, []);
                partToFootnotes.get(partId)!.push(currentIndex);
            });

            let impactDesc = '';
            switch (action) {
                case 'CANCEL_WEEK': impactDesc = 'Semana cancelada'; break;
                case 'SC_VISIT_LOGIC': impactDesc = 'EBC, NL e Coment. Finais cancelados'; break;
                case 'TIME_ADJUSTMENT': impactDesc = 'Tempo do EBC ajustado'; break;
                case 'REDUCE_VIDA_CRISTA_TIME': impactDesc = 'Tempo reduzido em parte da Vida Cristã'; break;
                case 'ADD_PART': impactDesc = 'Parte adicionada'; break;
                case 'REPLACE_PART': impactDesc = 'Parte(s) substituída(s)/cancelada(s)'; break;
                case 'REPLACE_SECTION': impactDesc = 'Seção substituída'; break;
                case 'NO_IMPACT': impactDesc = 'Informativo'; break;
                default: impactDesc = ''; break;
            }

            // Anúncio/Notificação: mostrar conteúdo e referência
            const content = (e as any).content;
            const reference = (e as any).reference;
            let extra = '';

            // Nova lógica Híbrida de Nota S-140
            const customS140Note = (e as any).details?.s140Note;
            if (customS140Note) {
                // Se existe uma nota customizada pelo usuário no manager, usamos apenas ela no rodapé.
                impactDesc = '';
                extra = ` — ${customS140Note}`;
            } else {
                if (content) extra += ` — ${content}`;
                if (reference) extra += ` (Ref: ${reference})`;
            }

            const icon = (e.templateId === 'anuncio') ? '📢' : (e.templateId === 'notificacao') ? '🔔' : '📌';

            // Phase B: indentação e sufixo de status para vinculados/não-aprovados
            const isAnnouncement = ANNOUNCEMENT_TPL_IDS.has(e.templateId);
            const status: string = (e as any).approvalStatus || 'DRAFT';
            const isLinked = !!((e as any).linkedEventId) && orderById.has((e as any).linkedEventId);
            const indent = isLinked ? 'margin-left: 18px; ' : '';
            const linkedMarker = isLinked ? '↳ ' : '';
            let statusSuffix = '';
            if (isAnnouncement && status !== 'APPROVED') {
                const statusLabels: Record<string, string> = {
                    DRAFT: 'Rascunho',
                    PENDING: 'Aguardando aprovação',
                    REJECTED: 'Rejeitado',
                    REVOKED: 'Revogado',
                };
                const label = statusLabels[status] || status;
                statusSuffix = ` <span style="color:#B91C1C; font-weight:600; font-size:9pt;">[${label}]</span>`;
            }
            return `<div style="${indent}margin-bottom: 4px;"><span style="font-size: 10pt; vertical-align: super; font-weight: bold; color: #4B5563;">*${currentIndex}</span> ${linkedMarker}${icon} <strong>${name}</strong>${statusSuffix}${impactDesc ? ': ' + impactDesc : ''}${extra}</div>`;
        }).join('');

        footerNotes = `
            <div style="
                margin-top: 16px;
                margin-bottom: 4mm;
                padding: 12px 14px 10px;
                border-top: 2px solid #D1D5DB;
                font-family: Calibri, sans-serif;
                font-size: 10pt;
                color: #6B7280;
                break-inside: avoid;
                page-break-inside: avoid;
            ">
                <div style="font-weight: 600; margin-bottom: 4px; color: #374151; font-size: 10pt;">Notas:</div>
                ${noteItems}
            </div>
        `;
    }

    const renderTitle = (part: S140Part, bulletColor: string) => {
        const bullet = part.isCantico ? `<span style="color: ${bulletColor}; font-size: 18px;">●</span> ` : '';
        let footnoteSup = '';
        if (part.id && partToFootnotes.has(part.id)) {
            const markers = partToFootnotes.get(part.id)!.map(i => 
                `<span style="color: #E53E3E; font-size: ${pt(10)}; font-weight: bold; vertical-align: super; margin-left: 2px;">*${i}</span>`
            ).join(', ');
            footnoteSup = `<span style="display: inline-block;">${markers}</span>`;
        }
        const durationLabel = shouldShowEstimatedDuration(part) ? formatDurationLabel(part.duration) : '';
        return `${bullet}${part.title}${durationLabel}${footnoteSup}`;
    };

    // === PARTES INICIAIS ===
    let initialHTML = '';
    initialParts.forEach(part => {
        initialHTML += `
            <tr>
                <td style="padding: 6px 10px; font-family: Calibri, sans-serif; font-size: ${pt(12)}; color: #666; width: 55px; text-align: center;">
                    ${part.time}
                </td>
                <td colspan="2" style="padding: 6px 10px; font-family: Calibri, sans-serif; font-size: ${pt(13)}; color: #333;">
                    ${renderTitle(part, COLORS.TESOUROS_BG)}
                </td>
                <td style="padding: 6px 10px;"></td>
                <td style="padding: 6px 10px; font-family: Calibri, sans-serif; font-size: ${pt(13)}; font-weight: 500; color: #333333; text-align: right;">
                    ${part.mainHallAssignee}
                </td>
            </tr>
        `;
    });

    // === SEÇÕES PRINCIPAIS ===
    let sectionsHTML = '';
    sectionOrder.forEach(sectionKey => {
        const parts = partsBySection.get(sectionKey);
        if (!parts || parts.length === 0) return;

        const bgColor = getSectionColor(sectionKey);
        const sectionName = getSectionName(sectionKey);
        const isVidaCrista = sectionKey === 'Vida Cristã';

        if (isVidaCrista) {
            sectionsHTML += `
                <tr>
                    <td colspan="5" style="
                        background: ${bgColor}; 
                        color: ${COLORS.WHITE}; 
                        font-family: Calibri, sans-serif;
                        font-size: ${pt(13)};
                        font-weight: bold;
                        padding: 8px 12px;
                    ">
                        ${sectionName}
                    </td>
                </tr>
            `;
        } else {
            sectionsHTML += `
                <tr>
                    <td colspan="3" style="
                        background: ${bgColor}; 
                        color: ${COLORS.WHITE}; 
                        font-family: Calibri, sans-serif;
                        font-size: ${pt(13)};
                        font-weight: bold;
                        padding: 8px 12px;
                    ">
                        ${sectionName}
                    </td>
                    <td style="
                        background: #E3F2FD; 
                        color: ${COLORS.LABEL_TEXT};
                        font-family: Calibri, sans-serif;
                        font-size: ${pt(11)};
                        font-weight: bold;
                        text-align: center;
                        padding: 6px;
                    ">
                        Sala B
                    </td>
                    <td style="
                        background: #F5F5F5; 
                        color: ${COLORS.LABEL_TEXT};
                        font-family: Calibri, sans-serif;
                        font-size: ${pt(11)};
                        font-weight: bold;
                        text-align: center;
                        padding: 6px;
                    ">
                        Salão principal
                    </td>
                </tr>
            `;
        }

        parts.forEach(part => {
            const textColor = part.isCantico ? '#333333' : bgColor;
            const mainDisplay = part.mainHallAssistant
                ? `${part.mainHallAssignee} / ${part.mainHallAssistant}`
                : part.mainHallAssignee;

            const roomBDisplay = part.roomBAssistant
                ? `${part.roomBAssignee} / ${part.roomBAssistant}`
                : part.roomBAssignee || '';

            if (isVidaCrista) {
                sectionsHTML += `
                    <tr>
                        <td style="padding: 6px 10px; font-family: Calibri, sans-serif; font-size: ${pt(12)}; color: #666; width: 55px; text-align: center;">
                            ${part.duration > 0 ? part.time : ''}
                        </td>
                        <td colspan="3" style="padding: 6px 10px; font-family: Calibri, sans-serif; font-size: ${pt(13)}; color: ${textColor};">
                            ${renderTitle(part, bgColor)}
                        </td>
                        <td style="padding: 6px 10px; font-family: Calibri, sans-serif; font-size: ${pt(13)}; font-weight: 500; color: #333333; text-align: right;">
                            ${mainDisplay}
                        </td>
                    </tr>
                `;
            } else {
                sectionsHTML += `
                    <tr>
                        <td style="padding: 6px 10px; font-family: Calibri, sans-serif; font-size: ${pt(12)}; color: #666; width: 55px; text-align: center;">
                            ${part.duration > 0 ? part.time : ''}
                        </td>
                        <td colspan="2" style="padding: 6px 10px; font-family: Calibri, sans-serif; font-size: ${pt(13)}; color: ${textColor};">
                            ${renderTitle(part, bgColor)}
                        </td>
                        <td style="padding: 6px 10px; font-family: Calibri, sans-serif; font-size: ${pt(13)}; color: #333333; text-align: center; background: ${part.isStudentPart ? '#FAFEFF' : 'transparent'};">
                            ${part.isStudentPart ? roomBDisplay : ''}
                        </td>
                        <td style="padding: 6px 10px; font-family: Calibri, sans-serif; font-size: ${pt(13)}; font-weight: 500; color: #333333; text-align: right; background: ${part.isStudentPart ? '#FAFAFA' : 'transparent'};">
                            ${mainDisplay}
                        </td>
                    </tr>
                `;
            }
        });
    });

    // === PARTES FINAIS ===
    let finalHTML = '';
    finalParts.forEach(part => {
        finalHTML += `
            <tr>
                <td style="padding: 6px 10px; font-family: Calibri, sans-serif; font-size: ${pt(12)}; color: #666; width: 55px; text-align: center;">
                    ${part.time}
                </td>
                <td colspan="2" style="padding: 6px 10px; font-family: Calibri, sans-serif; font-size: ${pt(13)}; color: #333;">
                    ${renderTitle(part, COLORS.VIDA_CRISTA_BG)}
                </td>
                <td style="padding: 6px 10px;"></td>
                <td style="padding: 6px 10px; font-family: Calibri, sans-serif; font-size: ${pt(13)}; font-weight: 500; color: #333333; text-align: right;">
                    ${part.mainHallAssignee}
                </td>
            </tr>
        `;
    });

    return `
        <div class="header-row">
            <span class="congregation" style="font-size: ${pt(14)}">${CONGREGATION_NAME}</span>
            <span class="title-year" style="font-size: ${pt(13)}">Programação da reunião do meio de semana — <strong>${year}</strong></span>
        </div>

        <div class="week-info">
            <span class="week-date" style="font-size: ${pt(13)}">${(weekData.weekDisplay || weekData.weekId || '').toUpperCase()}</span>
            <span class="president-info" style="font-size: ${pt(10)}">Presidente: ${weekData.president}</span>
            ${weekData.counselorRoomB ? `<span class="counselor-info" style="font-size: ${pt(10)}">Conselheiro da sala B: ${weekData.counselorRoomB}</span>` : ''}
        </div>

        <table>
            <colgroup>
                <col style="width: 15%;"> <!-- Hora -->
                <col style="width: 38%;"> <!-- Parte/Tema -->
                <col style="width: 2%;">  <!-- Espaçador -->
                <col style="width: 20%;"> <!-- Sala B -->
                <col style="width: 25%;"> <!-- Salão Principal -->
            </colgroup>
            <tbody>
                ${initialHTML}
                ${sectionsHTML}
                ${finalHTML}
            </tbody>
        </table>

        ${footerNotes}
    `;
}

const S140_CSS = `
    .s140-wrapper * { margin: 0; padding: 0; box-sizing: border-box; }
    .s140-wrapper { 
        font-family: Calibri, 'Segoe UI', sans-serif; 
        font-size: 13pt;
        line-height: 1.4;
        padding: 0;
        margin: 0;
        background: white;
    }
    .s140-wrapper .container {
        width: 100%;
        max-width: 188mm;
        margin: 0 auto;
        padding: 6mm 6mm 10mm;
        background: white; 
    }
    .s140-wrapper .header-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        border-bottom: 2px solid ${COLORS.SEPARATOR};
        padding-bottom: 8px;
        margin-bottom: 10px;
    }
    .s140-wrapper .congregation {
        font-family: Calibri, sans-serif;
        font-size: 14pt;
        font-weight: bold;
        color: ${COLORS.HEADER_TEXT};
    }
    .s140-wrapper .title-year {
        font-family: Calibri, sans-serif;
        font-size: 13pt;
        color: ${COLORS.HEADER_TEXT};
    }
    .s140-wrapper .week-info {
        display: flex;
        justify-content: space-between;
        margin-bottom: 8px;
        padding: 6px 0;
    }
    .s140-wrapper .week-date {
        font-family: Calibri, sans-serif;
        font-size: 13pt;
        font-weight: bold;
        color: #333;
    }
    .s140-wrapper .president-info, 
    .s140-wrapper .counselor-info {
        font-family: Calibri, sans-serif;
        font-size: 10pt;
        font-weight: bold;
        color: ${COLORS.LABEL_TEXT};
    }
    .s140-wrapper table {
        width: 100%;
        border-collapse: collapse;
        table-layout: fixed;
    }
    .s140-wrapper tr {
        border-bottom: 1px solid #E0E0E0;
    }
    .s140-wrapper .page-break {
        page-break-after: always;
        display: block; 
        min-height: 1px;
    }
`;

export function generateS140UnifiedHTML(weekData: S140WeekDataUnified): string {
    const bodyContent = generateS140BodyContent(weekData);

    return `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <style>
                ${S140_CSS}
            </style>
        </head>
        <body>
            <div class="container">
                ${bodyContent}
            </div>
        </body>
        </html>
    `;
}

// ============================================================================
// GERAÇÃO DE PDF - SEMANA ÚNICA
// ============================================================================

export async function generateS140UnifiedPDF(weekData: S140WeekDataUnified): Promise<void> {
    console.log('[S140] Gerando PDF Único (Container Pattern)...', weekData.weekId);

    // Construção Segura do DOM
    const wrapper = document.createElement('div');
    wrapper.className = 's140-wrapper';

    // 1. Injetar Estilos
    const style = document.createElement('style');
    // Forçar cor preta no cabeçalho para garantir visibilidade
    const cssWithForcedColor = S140_CSS + `
        .s140-wrapper .congregation, 
        .s140-wrapper .title-year,
        .s140-wrapper .week-date {
            color: #000000 !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
        }
    `;
    style.innerHTML = cssWithForcedColor;
    wrapper.appendChild(style);

    // 2. Construir Página
    let currentScale = 1.0;
    let bodyContent = generateS140BodyContent(weekData, currentScale);
    if (!bodyContent) console.error('[S140] Body Content vazio!');

    const pageDiv = document.createElement('div');
    pageDiv.className = 'container';
    pageDiv.innerHTML = bodyContent;
    wrapper.appendChild(pageDiv);

    // 3. Configurar Wrapper para Renderização "Visível"
    wrapper.style.position = 'fixed';
    wrapper.style.left = '0';
    wrapper.style.top = '0';
    wrapper.style.zIndex = '99999';
    wrapper.style.width = '100vw';
    wrapper.style.height = '100vh';
    wrapper.style.overflow = 'auto';
    wrapper.style.background = 'white';

    // Centralizar conteúdo
    wrapper.style.display = 'flex';
    wrapper.style.justifyContent = 'center';
    wrapper.style.alignItems = 'flex-start'; // Top alignment

    // Container interno para o PDF (A4)
    const contentContainer = document.createElement('div');
    contentContainer.className = 's140-wrapper'; // CRÍTICO: Restaurar a classe para o CSS funcionar
    contentContainer.style.width = '210mm';
    // contentContainer.style.minHeight = '297mm'; // Removido para evitar página extra em branco
    contentContainer.style.background = 'white';
    contentContainer.style.padding = '0';
    contentContainer.style.boxSizing = 'border-box';

    // Configurar .container interno para ocupar altura total se necessário, sem forçar overflow
    // Pega o estilo e o pageDiv filhos do wrapper antigo
    while (wrapper.firstChild) {
        contentContainer.appendChild(wrapper.firstChild);
    }

    // Limpar o wrapper original (agora é só um holder pro posicionamento)
    wrapper.innerHTML = '';
    wrapper.appendChild(contentContainer);

    document.body.appendChild(wrapper);

    // Delay de estabilização
    await new Promise(resolve => setTimeout(resolve, 500));

    // AUTO-SCALE FONT ALGORITHM: Reduzir fonte até caber em 1 página
    // A4 (297mm) com as margens tem cerca de 1040px visíveis úteis no html2pdf (dependendo do zoom)
    // Medimos o scrollHeight do container. Se exceder, reduzimos.
    const MAX_HEIGHT_PX = 1050; // Limite testado
    while (contentContainer.scrollHeight > MAX_HEIGHT_PX && currentScale > 0.6) {
        currentScale -= 0.05;
        console.log(`[S140] Ajustando fonte para caber (escala: ${currentScale.toFixed(2)})`);
        pageDiv.innerHTML = generateS140BodyContent(weekData, currentScale);
        await new Promise(resolve => setTimeout(resolve, 50)); // dar tempo pro reflow
    }

    try {
        const opt = {
            margin: [6, 6, 8, 6],
            filename: `S-140-Unified_${weekData.weekId}.pdf`,
            image: { type: 'jpeg', quality: 0.98 },
            html2canvas: {
                scale: 2,
                useCORS: true,
                scrollY: 0,
                scrollX: 0,
                windowWidth: 800 // Reintroduzir windowWidth para sanidade
            },
            jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' as const }
        };

        await html2pdf().set(opt).from(contentContainer).save();
    } finally {
        if (document.body.contains(wrapper)) {
            document.body.removeChild(wrapper);
        }
    }
}

// ============================================================================
// GERAÇÃO MULTI-SEMANAS (do s140Generator base)
// ============================================================================

export async function generateS140UnifiedMultiWeekPdfBase64(parts: WorkbookPart[], weekIds: string[], publishers?: Publisher[]): Promise<{ base64: string; weekRange: string }> {
    if (weekIds.length === 0) return { base64: '', weekRange: '' };

    const weeksData: S140WeekDataUnified[] = [];

    for (const weekId of weekIds) {
        const weekParts = parts.filter(p => (p.weekId || (p as any).week_id) === weekId);
        if (weekParts.length > 0) {
            const weekData = await prepareS140UnifiedData(weekParts, publishers);
            weeksData.push(weekData);
        }
    }

    if (weeksData.length === 0) {
        return { base64: '', weekRange: '' };
    }

    console.log('[S140] Gerando PDF Multi-Semanas Base64...', weeksData.length);

    // Construção Segura do DOM
    const wrapper = document.createElement('div');
    wrapper.className = 's140-wrapper';

    // 1. Injetar Estilos
    const style = document.createElement('style');
    // Forçar cor preta no cabeçalho e adicionar page-break explícito
    const cssWithForcedColor = S140_CSS + `
        .s140-wrapper .congregation, 
        .s140-wrapper .title-year,
        .s140-wrapper .week-date {
            color: #000000 !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
        }
        .page-break {
            page-break-after: always !important;
            break-after: page !important;
        }
    `;
    style.innerHTML = cssWithForcedColor;
    wrapper.appendChild(style);

    // 2. Construir Páginas e Container Interno (A4)
    const contentContainer = document.createElement('div');
    contentContainer.className = 's140-wrapper'; // CRÍTICO: Restaurar a classe
    contentContainer.style.width = '210mm';
    contentContainer.style.background = 'white';
    
    // Configurar Wrapper para Renderização (Visível mas por cima)
    wrapper.style.position = 'fixed'; 
    wrapper.style.left = '0';
    wrapper.style.top = '0';
    wrapper.style.zIndex = '99999'; 
    wrapper.style.width = '100vw'; 
    wrapper.style.height = '100vh';
    wrapper.style.overflow = 'auto'; 
    wrapper.style.background = 'white';
    wrapper.style.display = 'flex';
    wrapper.style.justifyContent = 'center';
    wrapper.style.alignItems = 'flex-start';
    
    // Anexar o `contentContainer` no `wrapper` imediatamente, e o `wrapper` no corpo do documento
    // Isso é necessário para que o DOM consiga medir os pixels (scrollHeight).
    wrapper.appendChild(contentContainer);
    document.body.appendChild(wrapper);

    // 3. Iterar e Auto-Scale por Semana
    const MAX_HEIGHT_PX = 1050; // Altura limite por página

    for (let index = 0; index < weeksData.length; index++) {
        const weekData = weeksData[index];
        const pageDiv = document.createElement('div');
        pageDiv.className = 'container';

        if (index < weeksData.length - 1) {
            pageDiv.classList.add('page-break');
        }

        let currentScale = 1.0;
        pageDiv.innerHTML = generateS140BodyContent(weekData, currentScale);
        contentContainer.appendChild(pageDiv);

        // Dar um pequeno tempo para reflow e permitir leitura precisa de layout
        await new Promise(resolve => setTimeout(resolve, 50));

        // Auto-Scale Font isolado para a semana atual
        // Note: pageDiv.scrollHeight mede a altura real preenchida
        while (pageDiv.scrollHeight > MAX_HEIGHT_PX && currentScale > 0.6) {
            currentScale -= 0.05;
            console.log(`[S140 Multi] Ajustando fonte na semana ${weekData.weekId} para caber (escala: ${currentScale.toFixed(2)})`);
            pageDiv.innerHTML = generateS140BodyContent(weekData, currentScale);
            await new Promise(resolve => setTimeout(resolve, 50));
        }
    }

    try {
        const weekRange = weeksData.length > 1
            ? `${weeksData[0].weekId}_a_${weeksData[weeksData.length - 1].weekId}`
            : weeksData[0]?.weekId || 'unknown';

        const opt = {
            margin: [6, 6, 8, 6],
            filename: `S-140-Unified_${weekRange}.pdf`,
            image: { type: 'jpeg', quality: 0.98 },
            html2canvas: {
                scale: 2,
                useCORS: true,
                scrollY: 0,
                scrollX: 0
            },
            jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' as const },
            pagebreak: { mode: 'css', after: '.page-break' }
        };

        const pdfBase64Url = await html2pdf().set(opt).from(contentContainer).output('datauristring');
        if (typeof pdfBase64Url !== 'string' || !pdfBase64Url.includes('base64,')) {
            throw new Error('A geração do PDF S-140 não retornou um documento em base64.');
        }
        const base64 = pdfBase64Url.split('base64,')[1];
        
        return { base64, weekRange };
    } finally {
        if (document.body.contains(wrapper)) {
            document.body.removeChild(wrapper);
        }
    }
}

// ============================================================================
// FUNÇÕES DE CONVENIÊNCIA
// ============================================================================

/**
 * Download S-140 Unificado para uma semana
 */
export async function downloadS140Unified(parts: WorkbookPart[], publishers?: Publisher[]): Promise<void> {
    const weekData = await prepareS140UnifiedData(parts, publishers);
    await generateS140UnifiedPDF(weekData);
}

/**
 * Download S-140 Unificado para múltiplas semanas
 * @param allParts Todas as partes (serão agrupadas por weekId)
 * @param weekIds IDs das semanas a incluir (em ordem)
 */
export async function downloadS140UnifiedMultiWeek(
    allParts: WorkbookPart[],
    weekIds: string[],
    publishers?: Publisher[]
): Promise<void> {
    const { base64, weekRange } = await generateS140UnifiedMultiWeekPdfBase64(allParts, weekIds, publishers);
    if (!base64) {
        throw new Error('Nenhuma semana encontrada para gerar o S-140');
    }

    const link = document.createElement('a');
    link.href = `data:application/pdf;base64,${base64}`;
    link.download = `S-140-Unified_${weekRange}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

export function renderS140ToElement(weekData: S140WeekDataUnified): HTMLElement {
    // Construção Segura do DOM (Padronizada)
    const wrapper = document.createElement('div');
    wrapper.className = 's140-wrapper';

    // 1. Injetar Estilos
    const style = document.createElement('style');
    style.innerHTML = S140_CSS;
    wrapper.appendChild(style);

    // 2. Construir Conteúdo
    const bodyContent = generateS140BodyContent(weekData);
    const container = document.createElement('div');
    container.className = 'container';
    container.innerHTML = bodyContent;

    // Ajustes específicos para o Preview/Agent
    container.style.backgroundColor = '#ffffff';
    container.style.width = '800px';
    container.style.padding = '20px';

    wrapper.appendChild(container);

    return wrapper;
}

/**
 * Gera a imagem PNG (data-URL base64) do S-140 de forma HEADLESS, sem depender
 * do DOM do modal. Renderiza o elemento off-screen, captura com html2canvas e
 * remove. Usado pelo fluxo "Publicar" (lote/agente).
 */
export async function generateS140ImageBase64(parts: WorkbookPart[], publishers?: Publisher[]): Promise<string | null> {
    const html2canvas = (await import('html2canvas')).default;
    const weekData = await prepareS140UnifiedData(parts, publishers);
    const element = renderS140ToElement(weekData);
    element.style.position = 'fixed';
    element.style.left = '-10000px';
    element.style.top = '0';
    element.style.zIndex = '-1';
    document.body.appendChild(element);
    try {
        // Pequena espera para o navegador aplicar estilos antes da captura.
        await new Promise(r => setTimeout(r, 60));
        const canvas = await html2canvas(element, {
            scale: 2,
            backgroundColor: '#ffffff',
            useCORS: true,
            logging: false,
        });
        return canvas.toDataURL('image/png');
    } catch (err) {
        console.error('[s140] Falha ao gerar imagem headless do S-140:', err);
        return null;
    } finally {
        document.body.removeChild(element);
    }
}
