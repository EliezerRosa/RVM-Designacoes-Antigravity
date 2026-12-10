import type { Publisher, WorkbookPart } from '../types';
import type { PublisherProfileChangeNotification } from '../hooks/usePublisherProfileNotifications';
import type { AvailabilityChangeNotification } from '../hooks/useAvailabilityNotifications';
import type { ConfirmationChangeNotification } from '../hooks/useConfirmationNotifications';
import { humanizeRefusalChannel } from '../services/refusalMemoryService';
import { formatWeekFromDate } from './dateUtils';

export type ReassignmentCategory = 'privilege' | 'removed' | 'refusal' | 'availability' | 'generic';

export interface ReassignmentReasonMeta {
    category: ReassignmentCategory;
    chipLabel: string;
    chipStyle: {
        background: string;
        color: string;
        border: string;
    };
    reasonText: string;
    /** Publicador realmente afetado/recusante (nunca mistura com substitutedPublisherName de troca antiga). */
    affectedPublisherName?: string;
    authorLabel?: string;
    changedAtIso?: string;
    changedAtLabel?: string;
    auditLine?: string;
    tooltipText: string;
}

const CATEGORY_STYLES: Record<ReassignmentCategory, { chipLabel: string; background: string; color: string; border: string }> = {
    privilege: {
        chipLabel: '⚠️ Privilégio',
        background: '#FEF3C7',
        color: '#92400E',
        border: '#F59E0B',
    },
    removed: {
        chipLabel: '⚠️ Cadastro',
        background: '#FEE2E2',
        color: '#991B1B',
        border: '#F87171',
    },
    refusal: {
        chipLabel: '⚠️ Recusada',
        background: '#FCE7F3',
        color: '#9D174D',
        border: '#F472B6',
    },
    availability: {
        chipLabel: '⚠️ Ausência',
        background: '#FFEDD5',
        color: '#9A3412',
        border: '#FB923C',
    },
    generic: {
        chipLabel: '⚠️ Reatribuir',
        background: '#FEF3C7',
        color: '#92400E',
        border: '#FCD34D',
    },
};

function norm(raw?: string | null): string {
    return String(raw || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

export function formatAuditTimestampPtBr(isoOrDate?: string | null): string | undefined {
    const raw = String(isoOrDate || '').trim();
    if (!raw) return undefined;
    // Se já estiver em formato DD/MM/AAAA HH:MM, preserva
    if (/^\d{2}\/\d{2}\/\d{4}(\s+(?:às\s+)?\d{2}:\d{2})?$/i.test(raw)) {
        return raw;
    }
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return undefined;
    try {
        return parsed.toLocaleString('pt-BR', {
            timeZone: 'America/Sao_Paulo',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
    } catch {
        return parsed.toISOString().slice(0, 16).replace('T', ' ');
    }
}

export function classifyReassignmentCategory(reason?: string | null): ReassignmentCategory {
    const r = norm(reason);
    if (!r) return 'generic';

    if (
        r.includes('excluido') ||
        r.includes('removido do') ||
        r.includes('inativo') ||
        r.includes('revogado') ||
        r.includes('desativad') ||
        r.includes('cadastro excluido')
    ) {
        return 'removed';
    }
    if (
        r.includes('privilegio') ||
        r.includes('ajuste de privilegio') ||
        r.includes('sem privilegio') ||
        r.includes('apenas como ajudante') ||
        r.includes('condicao') ||
        r.includes('exige irmao') ||
        r.includes('exige anciao')
    ) {
        return 'privilege';
    }
    if (r.includes('recus') || r.includes('nao pode') || r.includes('declin')) {
        return 'refusal';
    }
    if (
        r.includes('ausenc') ||
        r.includes('indispon') ||
        r.includes('ferias') ||
        r.includes('viagem') ||
        r.includes('disponibilidade')
    ) {
        return 'availability';
    }
    return 'generic';
}

function extractInlineAuditFromReason(reason: string): { author?: string; at?: string } {
    // Suporta padrões como "(por Fulano em 09/11/2026 22:04)" ou "Alterado por Fulano em 09/11/2026 às 22:04"
    const mFull = reason.match(/(?:alterado|registrado|autorizada|escolhida|mantido)?\s*por\s+([^()·—\n]+?)\s+em\s+(\d{2}\/\d{2}\/\d{4}(?:\s+(?:às\s+)?\d{2}:\d{2})?)/i);
    if (mFull) {
        return { author: mFull[1].trim(), at: mFull[2].trim() };
    }
    const mAuthor = reason.match(/(?:alterado|registrado|autorizada|escolhida|mantido)\s+por\s+([^()·—\n]+?)(?:\s+após|\s+em|\)|$)/i);
    if (mAuthor) {
        return { author: mAuthor[1].trim() };
    }
    return {};
}

interface PublisherMetaLike {
    profileMeta?: { updatedBy?: string | null; updatedAt?: string | null } | null;
    availabilityMeta?: { updatedBy?: string | null; updatedAt?: string | null } | null;
}

export function resolveReassignmentMeta(
    part: WorkbookPart,
    options?: {
        publisher?: Publisher;
        profileNotifications?: readonly PublisherProfileChangeNotification[];
        availabilityNotifications?: readonly AvailabilityChangeNotification[];
        confirmationNotifications?: readonly ConfirmationChangeNotification[];
    }
): ReassignmentReasonMeta {
    const rawReason = String(part.reassignmentReason || part.reassignment_reason || '').trim();
    const pubId = part.resolvedPublisherId ? String(part.resolvedPublisherId) : '';
    const pubNameNorm = norm(options?.publisher?.name || part.resolvedPublisherName || part.rawPublisherName);

    const findNotif = <T extends { affected_part_ids?: string[]; part_id?: string | null; publisher_id?: string | null; publisher_name?: string | null; author_label?: string; source?: string; reason?: string | null; response?: string | null; created_at?: string }>(
        list?: readonly T[],
        requirePartLink = false
    ): T | undefined => {
        if (!list || list.length === 0) return undefined;
        const byPart = list.find(n =>
            (Array.isArray(n.affected_part_ids) && n.affected_part_ids.includes(part.id)) ||
            (n.part_id && n.part_id === part.id)
        );
        if (byPart) return byPart;
        if (requirePartLink) return undefined;
        if (pubId) {
            const byId = list.find(n => n.publisher_id && String(n.publisher_id) === pubId);
            if (byId) return byId;
        }
        if (pubNameNorm) {
            const byName = list.find(n => n.publisher_name && norm(n.publisher_name) === pubNameNorm);
            if (byName) return byName;
        }
        return undefined;
    };

    const linkedConfirmation = findNotif(options?.confirmationNotifications, true);
    const isLinkedRefusal = Boolean(linkedConfirmation && String(linkedConfirmation.response || '').toLowerCase() === 'refused');

    const explicitKind = part.reassignmentKind || part.reassignment_kind || null;
    let category: ReassignmentCategory;
    if (explicitKind === 'privilege' || explicitKind === 'removed' || explicitKind === 'refusal' || explicitKind === 'availability') {
        category = explicitKind;
    } else if (explicitKind === 'manual_review') {
        category = 'generic';
    } else {
        // Fallback legado para linhas históricas sem `reassignment_kind`
        category = classifyReassignmentCategory(rawReason);
        if (category === 'generic' && (part.hadRefusal || isLinkedRefusal)) {
            category = 'refusal';
        }
    }
    const styleCfg = CATEGORY_STYLES[category];
    let reasonText = rawReason
        || (isLinkedRefusal && linkedConfirmation?.reason ? String(linkedConfirmation.reason).trim() : '')
        || (category === 'refusal' ? 'Recusa registrada pelo publicador' : 'Parte sinalizada para revisão ou reatribuição');

    const inline = extractInlineAuditFromReason(rawReason);
    let authorLabel: string | undefined = inline.author;
    let changedAtIso: string | undefined = inline.at;
    let sourceRaw: string | undefined;

    const markedAtIso = part.reassignmentMarkedAt || part.reassignment_marked_at || undefined;
    const isRealAuthor = (val?: string | null): boolean => {
        const s = String(val || '').trim();
        return Boolean(s && s.toLowerCase() !== 'legado');
    };

    // 1. Prioriza notificação explicitamente vinculada a esta parte (affected_part_ids / part_id)
    if (linkedConfirmation && (category === 'refusal' || category === 'generic')) {
        if (!authorLabel && isRealAuthor(linkedConfirmation.author_label)) authorLabel = linkedConfirmation.author_label;
        if (!authorLabel && isRealAuthor(linkedConfirmation.publisher_name)) authorLabel = String(linkedConfirmation.publisher_name).trim();
        if (!changedAtIso && linkedConfirmation.created_at) changedAtIso = linkedConfirmation.created_at;
        if (!sourceRaw && linkedConfirmation.source) sourceRaw = linkedConfirmation.source;
        if (!rawReason && linkedConfirmation.reason) reasonText = linkedConfirmation.reason;
    }

    if (!authorLabel || !changedAtIso || !sourceRaw) {
        const linkedNotif = category === 'availability'
            ? findNotif(options?.availabilityNotifications, true)
            : findNotif(options?.profileNotifications, true);
        if (linkedNotif) {
            if (!authorLabel && isRealAuthor(linkedNotif.author_label)) authorLabel = linkedNotif.author_label;
            if (!changedAtIso && linkedNotif.created_at) changedAtIso = linkedNotif.created_at;
            if (!sourceRaw && linkedNotif.source) sourceRaw = linkedNotif.source;
        }
    }

    // 2. Fallback para notificação do publicador (somente com autor real e sem sobrescrever data se mais antiga que a marcação)
    if (!authorLabel || !sourceRaw) {
        const pubNotif = category === 'availability'
            ? findNotif(options?.availabilityNotifications, false)
            : category === 'refusal'
                ? findNotif(options?.confirmationNotifications, false)
                : (findNotif(options?.profileNotifications, false) || (category === 'generic' ? findNotif(options?.availabilityNotifications, false) : undefined));
        if (pubNotif) {
            if (!authorLabel && isRealAuthor(pubNotif.author_label)) authorLabel = pubNotif.author_label;
            if (!changedAtIso && pubNotif.created_at) changedAtIso = pubNotif.created_at;
            if (!sourceRaw && pubNotif.source) sourceRaw = pubNotif.source;
        }
    }

    // 3. Fallback para profileMeta/availabilityMeta SOMENTE quando houver autor real (nunca 'legado' antigo!)
    const pubWithMeta = options?.publisher as (Publisher & PublisherMetaLike) | undefined;
    if (!authorLabel) {
        const meta = category === 'availability'
            ? pubWithMeta?.availabilityMeta
            : pubWithMeta?.profileMeta;
        if (meta && isRealAuthor(meta.updatedBy)) {
            const metaTs = meta.updatedAt ? Date.parse(String(meta.updatedAt)) : NaN;
            const markedTs = markedAtIso ? Date.parse(markedAtIso) : NaN;
            const isStaleMeta = Number.isFinite(metaTs) && Number.isFinite(markedTs) && (markedTs - metaTs) > 30 * 24 * 60 * 60 * 1000;
            if (!isStaleMeta) {
                authorLabel = String(meta.updatedBy).trim();
                if (!changedAtIso && meta.updatedAt) {
                    changedAtIso = String(meta.updatedAt);
                }
            }
        }
    }

    // 4. Data confiável de fallback: sempre a data real em que a parte foi sinalizada (reassignmentMarkedAt)
    if (!changedAtIso) {
        changedAtIso = markedAtIso;
    }

    const changedAtLabel = formatAuditTimestampPtBr(changedAtIso);

    // Resolve o publicador realmente afetado/recusante (em recusa, prioriza a notificação de recusa
    // e NUNCA usa substitutedPublisherName de troca administrativa anterior).
    const affectedPublisherName = category === 'refusal'
        ? (
            (isRealAuthor(linkedConfirmation?.publisher_name) ? String(linkedConfirmation!.publisher_name).trim() : undefined) ||
            (isRealAuthor(linkedConfirmation?.author_label) ? String(linkedConfirmation!.author_label).trim() : undefined) ||
            options?.publisher?.name ||
            part.resolvedPublisherName ||
            part.rawPublisherName ||
            authorLabel ||
            undefined
        )
        : (
            options?.publisher?.name ||
            part.resolvedPublisherName ||
            part.rawPublisherName ||
            undefined
        );

    let auditLine: string | undefined;
    const auditVerb = category === 'refusal' ? 'Recusado por' : 'Alterado por';
    if (authorLabel && changedAtLabel) {
        auditLine = `${auditVerb} ${authorLabel} · ${changedAtLabel}`;
    } else if (authorLabel) {
        auditLine = `${auditVerb} ${authorLabel}`;
    } else if (changedAtLabel) {
        auditLine = `Sinalizado em ${changedAtLabel}`;
    }

    const weekLabel = part.weekDisplay || (part.weekId ? formatWeekFromDate(part.weekId) : '');
    const whoAffected = affectedPublisherName || 'Não definido';
    const whoLine = authorLabel && norm(authorLabel) !== norm(whoAffected)
        ? `${whoAffected} (alterado por ${authorLabel})`
        : (authorLabel || whoAffected);
    const whereHow = sourceRaw
        ? (sourceRaw === 'sync' ? 'Sincronização de cadastro' : humanizeRefusalChannel(sourceRaw, reasonText))
        : (category === 'refusal'
            ? humanizeRefusalChannel(undefined, reasonText)
            : category === 'privilege' || category === 'removed'
                ? 'Alteração de cadastro / privilégios'
                : category === 'availability'
                    ? 'Registro de indisponibilidade'
                    : 'Sinalização no Painel RVM');

    const tooltipLines = [
        `${styleCfg.chipLabel} — ${part.tipoParte} (${part.funcao})`,
        `• O quê: ${part.tituloParte || part.tipoParte}${weekLabel ? ` (${weekLabel})` : ''}`,
        `• Quem: ${whoLine}`,
        `• Quando: ${changedAtLabel || 'data não registrada'}`,
        `• Por quê: ${reasonText}`,
        `• Onde/Como: ${whereHow}`,
    ];

    return {
        category,
        chipLabel: styleCfg.chipLabel,
        chipStyle: {
            background: styleCfg.background,
            color: styleCfg.color,
            border: styleCfg.border,
        },
        reasonText,
        affectedPublisherName,
        authorLabel,
        changedAtIso,
        changedAtLabel,
        auditLine,
        tooltipText: tooltipLines.join('\n'),
    };
}
