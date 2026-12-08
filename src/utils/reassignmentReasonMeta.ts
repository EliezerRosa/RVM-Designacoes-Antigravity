import type { Publisher, WorkbookPart } from '../types';
import type { PublisherProfileChangeNotification } from '../hooks/usePublisherProfileNotifications';
import type { AvailabilityChangeNotification } from '../hooks/useAvailabilityNotifications';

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
    }
): ReassignmentReasonMeta {
    const rawReason = String(part.reassignmentReason || part.reassignment_reason || '').trim();
    const category = classifyReassignmentCategory(rawReason);
    const styleCfg = CATEGORY_STYLES[category];
    const reasonText = rawReason || 'Parte sinalizada para revisão ou reatribuição';

    const inline = extractInlineAuditFromReason(rawReason);
    let authorLabel: string | undefined = inline.author;
    let changedAtIso: string | undefined = inline.at;

    const pubId = part.resolvedPublisherId ? String(part.resolvedPublisherId) : '';
    const pubNameNorm = norm(options?.publisher?.name || part.resolvedPublisherName || part.rawPublisherName);

    const findNotif = <T extends { affected_part_ids?: string[]; publisher_id?: string; publisher_name?: string | null; author_label?: string; created_at?: string }>(
        list?: readonly T[]
    ): T | undefined => {
        if (!list || list.length === 0) return undefined;
        const byPart = list.find(n => Array.isArray(n.affected_part_ids) && n.affected_part_ids.includes(part.id));
        if (byPart) return byPart;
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

    if (!authorLabel || !changedAtIso) {
        if (category === 'availability') {
            const avNotif = findNotif(options?.availabilityNotifications);
            if (avNotif) {
                authorLabel = authorLabel || avNotif.author_label || undefined;
                changedAtIso = changedAtIso || avNotif.created_at || undefined;
            }
        } else {
            const profNotif = findNotif(options?.profileNotifications);
            if (profNotif) {
                authorLabel = authorLabel || profNotif.author_label || undefined;
                changedAtIso = changedAtIso || profNotif.created_at || undefined;
            }
            if ((!authorLabel || !changedAtIso) && category === 'generic') {
                const avNotif = findNotif(options?.availabilityNotifications);
                if (avNotif) {
                    authorLabel = authorLabel || avNotif.author_label || undefined;
                    changedAtIso = changedAtIso || avNotif.created_at || undefined;
                }
            }
        }
    }

    const pubWithMeta = options?.publisher as (Publisher & PublisherMetaLike) | undefined;
    if (!authorLabel || !changedAtIso) {
        const meta = category === 'availability'
            ? pubWithMeta?.availabilityMeta
            : pubWithMeta?.profileMeta;
        if (meta) {
            if (!authorLabel && meta.updatedBy && String(meta.updatedBy).trim() && String(meta.updatedBy).trim().toLowerCase() !== 'legado') {
                authorLabel = String(meta.updatedBy).trim();
            }
            if (!changedAtIso && meta.updatedAt) {
                changedAtIso = String(meta.updatedAt);
            }
        }
    }

    if (!changedAtIso) {
        changedAtIso = part.reassignmentMarkedAt || part.reassignment_marked_at || undefined;
    }

    const changedAtLabel = formatAuditTimestampPtBr(changedAtIso);

    let auditLine: string | undefined;
    if (authorLabel && changedAtLabel) {
        auditLine = `Alterado por ${authorLabel} · ${changedAtLabel}`;
    } else if (authorLabel) {
        auditLine = `Alterado por ${authorLabel}`;
    } else if (changedAtLabel) {
        auditLine = `Sinalizado em ${changedAtLabel}`;
    }

    const tooltipParts = [reasonText];
    if (auditLine) {
        tooltipParts.push(auditLine);
    }

    return {
        category,
        chipLabel: styleCfg.chipLabel,
        chipStyle: {
            background: styleCfg.background,
            color: styleCfg.color,
            border: styleCfg.border,
        },
        reasonText,
        authorLabel,
        changedAtIso,
        changedAtLabel,
        auditLine,
        tooltipText: tooltipParts.join('\n'),
    };
}
