import type { Publisher, WorkbookPart } from '../types';
import { EnumFuncao } from '../types';
import { getModalidadeFromTipo, isAutoAssignedToChairman, isCleanablePart } from '../constants/mappings';
import { buildEligibilityContext, checkEligibility } from './eligibilityService';
import { supabase } from '../lib/supabase';
import { formatAuditTimestampPtBr } from '../utils/reassignmentReasonMeta';

const ELIGIBILITY_PREFIX = 'Ajuste de privilégio/status:';

/**
 * Identifica se um `reassignment_reason` foi gerado por conflito de privilégio,
 * status cadastral ou remoção/inativação — elegível para limpeza automática caso
 * o publicador volte a atender aos requisitos da parte.
 * Nunca limpa motivos de recusa real, indisponibilidade na data ou substituição já autorizada.
 */
/**
 * Predicado determinístico (Modelo 1) para decidir se um conflito aberto pode ser
 * limpo automaticamente quando o publicador recupera elegibilidade:
 * - Fonte primária: identidade estruturada (`reassignment_kind` ∈ {'privilege','removed'} e
 *   `reassignment_resolution` ∈ {'open', null}).
 * - Fallback legado (somente linhas antigas com `reassignment_kind == null`):
 *   `isRecoverablePrivilegeOrRemovalReason(reassignment_reason)`.
 */
export function canAutoRecoverConflict(row: {
    needs_reassignment?: boolean | null;
    reassignment_kind?: string | null;
    reassignment_resolution?: string | null;
    reassignment_reason?: string | null;
}): boolean {
    if (!row.needs_reassignment) return false;

    const resolution = row.reassignment_resolution ? String(row.reassignment_resolution).trim() : null;
    if (resolution && resolution !== 'open') return false;

    const kind = row.reassignment_kind ? String(row.reassignment_kind).trim() : null;
    if (kind) {
        return kind === 'privilege' || kind === 'removed';
    }

    return isRecoverablePrivilegeOrRemovalReason(row.reassignment_reason);
}

function generateIncidentId(): string {
    if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
        return globalThis.crypto.randomUUID();
    }
    // Fallback RFC-4122 v4 determinístico para ambientes sem crypto.randomUUID
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
        const r = Math.floor(Math.random() * 16);
        const v = ch === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
    });
}

/**
 * Fallback legado (somente linhas antigas com `reassignment_kind == null`):
 * identifica se um `reassignment_reason` foi gerado por conflito de privilégio,
 * status cadastral ou remoção/inativação.
 * Nunca limpa motivos de recusa real, indisponibilidade na data ou substituição já autorizada.
 */
export function isRecoverablePrivilegeOrRemovalReason(reason: string | null | undefined): boolean {
    const raw = String(reason || '').trim();
    if (!raw) return false;
    const norm = raw
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();

    if (
        norm.includes('recus') ||
        norm.includes('refused') ||
        norm.includes('indisponiv') ||
        norm.includes('ausenc') ||
        norm.includes('substituicao autorizada') ||
        norm.includes('mantido esta vez')
    ) {
        return false;
    }

    return (
        raw.startsWith(ELIGIBILITY_PREFIX) ||
        norm.startsWith('ajuste de privilegio') ||
        norm.startsWith('privilegio') ||
        norm.includes('privilegio de ') ||
        norm.includes('sem privilegio') ||
        norm.startsWith('publicador excluido') ||
        norm.startsWith('publicador inativado') ||
        norm.startsWith('publicador removido')
    );
}

function getMondayIso(refDate: Date = new Date()): string {
    const d = new Date(refDate);
    const dow = d.getDay();
    const diff = dow === 0 ? -6 : 1 - dow;
    d.setDate(d.getDate() + diff);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function isTerminalStatus(status?: string | null): boolean {
    const s = String(status || '').toUpperCase().trim();
    return s === 'CONCLUIDA' || s === 'CANCELADA' || s === 'COMPLETED' || s === 'CANCELLED';
}

export function hasEligibilityAffectingPublisherDiff(prev: Publisher | null | undefined, next: Publisher): boolean {
    if (!prev) return false;
    if (Boolean(prev.isServing) !== Boolean(next.isServing)) return true;
    if (Boolean(prev.isBaptized) !== Boolean(next.isBaptized)) return true;
    if (prev.gender !== next.gender) return true;
    if (prev.condition !== next.condition) return true;
    if (Boolean(prev.isHelperOnly) !== Boolean(next.isHelperOnly)) return true;
    if (Boolean(prev.isNotQualified) !== Boolean(next.isNotQualified)) return true;
    if (Boolean(prev.requestedNoParticipation) !== Boolean(next.requestedNoParticipation)) return true;
    if (Boolean(prev.isIndefinitelyPaused) !== Boolean(next.isIndefinitelyPaused)) return true;
    if (Boolean(prev.canPairWithNonParent ?? true) !== Boolean(next.canPairWithNonParent ?? true)) return true;
    if (prev.ageGroup !== next.ageGroup) return true;

    const prevParents = [...(prev.parentIds || [])].sort().join(',');
    const nextParents = [...(next.parentIds || [])].sort().join(',');
    if (prevParents !== nextParents) return true;

    const prevPriv = JSON.stringify(prev.privileges || {});
    const nextPriv = JSON.stringify(next.privileges || {});
    if (prevPriv !== nextPriv) return true;

    const prevSec = JSON.stringify(prev.privilegesBySection || {});
    const nextSec = JSON.stringify(next.privilegesBySection || {});
    if (prevSec !== nextSec) return true;

    const prevExt = [...(prev.canonicalProfile?.extendedPrivileges || [])].sort().join(',');
    const nextExt = [...(next.canonicalProfile?.extendedPrivileges || [])].sort().join(',');
    if (prevExt !== nextExt) return true;

    return false;
}

export interface PublisherEligibilityAuditResult {
    marked: number;
    recovered: number;
    partIds: string[];
}

/**
 * Simetria RVM (UI 1 / UI 4) ↔ Motor:
 * Quando um publicador tem privilégio, condição ou status alterado diretamente no RVM,
 * audita suas partes futuras ativas usando o próprio motor canônico (`checkEligibility`),
 * sinaliza `needs_reassignment = true` com autoria (quem + quando), vincula os IDs na
 * notificação de perfil e dispara o protocolo de decisão C.1/C.2 via WhatsApp.
 */
export async function auditAndFlagIneligiblePartsForPublisher(
    publisher: Publisher,
    options?: {
        authorLabel?: string;
        changedAtIso?: string;
        allPublishers?: Publisher[];
        dispatchLeadershipDecision?: boolean;
    }
): Promise<PublisherEligibilityAuditResult> {
    const out: PublisherEligibilityAuditResult = { marked: 0, recovered: 0, partIds: [] };
    if (!publisher?.id) return out;

    const nowIso = options?.changedAtIso || new Date().toISOString();
    const authorLabel = String(options?.authorLabel || '').trim() || 'Operador RVM';
    const whenBr = formatAuditTimestampPtBr(nowIso) || nowIso.slice(0, 16);
    const todayMonday = getMondayIso(new Date(nowIso));

    const { data: rows, error } = await supabase
        .from('workbook_parts')
        .select('id, week_id, week_display, date, section, tipo_parte, modalidade, part_title, descricao, detalhes_parte, seq, funcao, duracao, hora_inicio, hora_fim, raw_publisher_name, resolved_publisher_id, resolved_publisher_name, status, needs_reassignment, reassignment_reason, reassignment_marked_at, reassignment_incident_id, reassignment_kind, reassignment_resolution, is_chairman_derived')
        .eq('resolved_publisher_id', publisher.id)
        .gte('week_id', todayMonday);

    if (error) {
        console.error('[PublisherEligibilityAudit] Erro ao consultar workbook_parts:', error);
        return out;
    }
    if (!rows || rows.length === 0) return out;

    // Carrega todas as partes das semanas afetadas e o diretório completo para que
    // `buildEligibilityContext` enxergue o parceiro da dupla (regras de gênero S-38 e M-14).
    const affectedWeekIds = [...new Set(
        (rows as Array<Record<string, unknown>>)
            .map(r => String(r.week_id || ''))
            .filter(Boolean)
    )];
    let weekPartsByWeek = new Map<string, WorkbookPart[]>();
    if (affectedWeekIds.length > 0) {
        const { data: weekRows } = await supabase
            .from('workbook_parts')
            .select('id, week_id, week_display, date, section, tipo_parte, modalidade, part_title, descricao, detalhes_parte, seq, funcao, raw_publisher_name, resolved_publisher_id, resolved_publisher_name, status')
            .in('week_id', affectedWeekIds);
        if (Array.isArray(weekRows)) {
            for (const wr of weekRows as Array<Record<string, unknown>>) {
                const wId = String(wr.week_id || '');
                const tp = String(wr.tipo_parte || '');
                const mapped: WorkbookPart = {
                    id: String(wr.id),
                    weekId: wId,
                    weekDisplay: String(wr.week_display || wId),
                    date: String(wr.date || wId),
                    section: String(wr.section || ''),
                    tipoParte: tp,
                    modalidade: String(wr.modalidade || '') || getModalidadeFromTipo(tp, String(wr.section || '')),
                    tituloParte: String(wr.part_title || ''),
                    descricaoParte: String(wr.descricao || ''),
                    detalhesParte: String(wr.detalhes_parte || ''),
                    seq: Number(wr.seq || 0),
                    funcao: String(wr.funcao || '') === 'Ajudante' ? 'Ajudante' : 'Titular',
                    duracao: '',
                    horaInicio: '',
                    horaFim: '',
                    rawPublisherName: String(wr.raw_publisher_name || ''),
                    resolvedPublisherId: wr.resolved_publisher_id ? String(wr.resolved_publisher_id) : undefined,
                    resolvedPublisherName: wr.resolved_publisher_name ? String(wr.resolved_publisher_name) : undefined,
                    status: String(wr.status || 'PROPOSTA') as WorkbookPart['status'],
                    createdAt: nowIso,
                };
                const list = weekPartsByWeek.get(wId) || [];
                list.push(mapped);
                weekPartsByWeek.set(wId, list);
            }
        }
    }

    let publishersForContext: Publisher[] = options?.allPublishers
        ? options.allPublishers.map(p => (p.id === publisher.id ? publisher : p))
        : [publisher];
    if (!options?.allPublishers) {
        try {
            const { data: pubRows } = await supabase.from('publishers').select('id, data');
            if (Array.isArray(pubRows) && pubRows.length > 0) {
                publishersForContext = pubRows.map(pr => {
                    const id = String((pr as { id: unknown }).id);
                    if (id === publisher.id) return publisher;
                    return { id, ...((pr as { data?: Record<string, unknown> }).data || {}) } as Publisher;
                });
            }
        } catch {
            // fallback seguro: mantém [publisher]
        }
    }

    const newlyFlaggedParts: Array<{ part: WorkbookPart; reason: string; kind: 'removed' | 'privilege'; incidentId: string }> = [];
    const recoveredParts: Array<{ part: WorkbookPart; incidentId: string | null }> = [];

    for (const raw of rows) {
        const row = raw as Record<string, unknown>;
        if (row.is_chairman_derived) continue;
        if (isTerminalStatus(row.status as string | null)) continue;

        const tipoParte = String(row.tipo_parte || '');
        if (!tipoParte || isCleanablePart(tipoParte) || isAutoAssignedToChairman(tipoParte)) continue;

        const part: WorkbookPart = {
            id: String(row.id),
            weekId: String(row.week_id || ''),
            weekDisplay: String(row.week_display || row.week_id || ''),
            date: String(row.date || row.week_id || ''),
            section: String(row.section || ''),
            tipoParte,
            modalidade: String(row.modalidade || '') || getModalidadeFromTipo(tipoParte, String(row.section || '')),
            tituloParte: String(row.part_title || ''),
            descricaoParte: String(row.descricao || ''),
            detalhesParte: String(row.detalhes_parte || ''),
            seq: Number(row.seq || 0),
            funcao: String(row.funcao || '') === 'Ajudante' ? 'Ajudante' : 'Titular',
            duracao: String(row.duracao || ''),
            horaInicio: String(row.hora_inicio || ''),
            horaFim: String(row.hora_fim || ''),
            rawPublisherName: String(row.raw_publisher_name || ''),
            resolvedPublisherId: row.resolved_publisher_id ? String(row.resolved_publisher_id) : undefined,
            resolvedPublisherName: row.resolved_publisher_name ? String(row.resolved_publisher_name) : undefined,
            status: String(row.status || 'PROPOSTA') as WorkbookPart['status'],
            createdAt: nowIso,
            needsReassignment: Boolean(row.needs_reassignment),
            reassignmentReason: row.reassignment_reason ? String(row.reassignment_reason) : undefined,
            reassignmentMarkedAt: row.reassignment_marked_at ? String(row.reassignment_marked_at) : undefined,
            reassignmentIncidentId: row.reassignment_incident_id ? String(row.reassignment_incident_id) : null,
            reassignmentKind: (row.reassignment_kind as WorkbookPart['reassignmentKind']) || null,
            reassignmentResolution: (row.reassignment_resolution as WorkbookPart['reassignmentResolution']) || null,
        };

        const funcaoEnum = part.funcao === 'Ajudante' ? EnumFuncao.AJUDANTE : EnumFuncao.TITULAR;
        const weekPartsForPart = weekPartsByWeek.get(part.weekId) || [part];
        const ctx = buildEligibilityContext(part, weekPartsForPart, publishersForContext);
        const check = checkEligibility(
            publisher,
            part.modalidade as Parameters<typeof checkEligibility>[1],
            funcaoEnum,
            ctx
        );

        const isRemoved = !publisher.isServing;
        if (!check.eligible || isRemoved) {
            const alreadyFlagged = Boolean(row.needs_reassignment);
            if (alreadyFlagged) continue;

            const incidentId = generateIncidentId();
            const kind: 'removed' | 'privilege' = isRemoved ? 'removed' : 'privilege';
            const baseReason = isRemoved
                ? 'Publicador inativado/excluído do cadastro'
                : `${ELIGIBILITY_PREFIX} ${check.reason || 'Não atende aos requisitos da parte'}`;
            const fullReason = `${baseReason} (Alterado por ${authorLabel} em ${whenBr})`;

            const { error: upErr } = await supabase
                .from('workbook_parts')
                .update({
                    needs_reassignment: true,
                    reassignment_reason: fullReason,
                    reassignment_marked_at: nowIso,
                    reassignment_incident_id: incidentId,
                    reassignment_kind: kind,
                    reassignment_resolution: 'open',
                })
                .eq('id', part.id);

            if (!upErr) {
                out.marked++;
                out.partIds.push(part.id);
                newlyFlaggedParts.push({
                    part: {
                        ...part,
                        needsReassignment: true,
                        reassignmentReason: fullReason,
                        reassignmentMarkedAt: nowIso,
                        reassignmentIncidentId: incidentId,
                        reassignmentKind: kind,
                        reassignmentResolution: 'open',
                    },
                    reason: baseReason,
                    kind,
                    incidentId,
                });
            }
        } else if (
            canAutoRecoverConflict({
                needs_reassignment: Boolean(row.needs_reassignment),
                reassignment_kind: row.reassignment_kind as string | null,
                reassignment_resolution: row.reassignment_resolution as string | null,
                reassignment_reason: row.reassignment_reason as string | null,
            })
        ) {
            const { error: clrErr } = await supabase
                .from('workbook_parts')
                .update({
                    needs_reassignment: false,
                    reassignment_reason: null,
                    reassignment_marked_at: null,
                    reassignment_resolution: 'auto_recovered',
                })
                .eq('id', part.id);
            if (!clrErr) {
                out.recovered++;
                recoveredParts.push({
                    part,
                    incidentId: part.reassignmentIncidentId || null,
                });
            }
        }
    }

    // Vincula affected_part_ids à notificação de perfil mais recente (best-effort)
    if (out.partIds.length > 0) {
        try {
            const { data: latestNotif } = await supabase
                .from('publisher_profile_change_notifications')
                .select('id')
                .eq('publisher_id', publisher.id)
                .is('dismissed_at', null)
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle();
            if (latestNotif?.id) {
                await supabase
                    .from('publisher_profile_change_notifications')
                    .update({
                        affected_part_ids: out.partIds,
                        affected_part_count: out.partIds.length,
                        severity: 'critical',
                    })
                    .eq('id', latestNotif.id);
            }
        } catch {
            // não-bloqueante
        }
    }

    // Dispara protocolo WhatsApp Bloco C (C.1 / C.2: botões só SEC + SRVM + Admin; ciência sem botões p/ demais)
    if (options?.dispatchLeadershipDecision !== false && newlyFlaggedParts.length > 0) {
        let allPubs = options?.allPublishers;
        if (!allPubs || allPubs.length === 0) {
            try {
                const { data: pubRows } = await supabase.from('publishers').select('id, data');
                allPubs = (pubRows || []).map(r => ({ ...(r.data as Publisher), id: String(r.id) }));
            } catch {
                allPubs = [publisher];
            }
        }
        const { replacementOrchestratorService } = await import('./replacementOrchestratorService');
        for (const item of newlyFlaggedParts) {
            try {
                await replacementOrchestratorService.requestLeadershipDecision(
                    item.part,
                    publisher.name,
                    allPubs,
                    {
                        kind: item.kind,
                        reasonDetail: item.reason,
                        changedBy: authorLabel,
                        changedAtIso: nowIso,
                        incidentId: item.incidentId,
                    }
                );
            } catch (err) {
                console.warn('[PublisherEligibilityAudit] Falha não-bloqueante no alerta WhatsApp:', err);
            }
        }
    }

    // Avisa os líderes que receberam alerta anterior do incidente quando o privilégio/status é restaurado
    if (options?.dispatchLeadershipDecision !== false && recoveredParts.length > 0) {
        try {
            const { replacementOrchestratorService } = await import('./replacementOrchestratorService');
            await replacementOrchestratorService.notifyLeadershipAutoRecovery(
                recoveredParts.map(rp => ({
                    part: rp.part,
                    publisherName: publisher.name,
                    incidentId: rp.incidentId,
                })),
                {
                    changedBy: authorLabel,
                    changedAtIso: nowIso,
                }
            );
        } catch (err) {
            console.warn('[PublisherEligibilityAudit] Falha não-bloqueante no aviso de encerramento:', err);
        }
    }

    return out;
}
