import { supabase } from '../lib/supabase';
import type { WorkbookPart } from '../types';

export type RecoveryStage = 'new' | 'partner' | 'leadership';
export interface ReplacementNoticeRecovery {
    id: string;
    source_part_id: string;
    target_part_id: string;
    source_publisher_id: string;
    target_publisher_id: string;
    source_updated_at: string;
    target_updated_at: string;
    stage: RecoveryStage;
    recipient_phone: string;
    is_manual: boolean;
    failed_at: string;
    state: 'ready' | 'claimed' | 'sent' | 'review';
}

export const canonicalPartId = (id: string) => id.replace(/-(titular|ajudante)$/i, '');
export const normalizeRecoveryPhone = (phone?: string) => String(phone || '').replace(/\D/g, '');

export function replacementNoticeContent(role: 'new' | 'partner', replacementIsAssistant: boolean, base: string, targetConfirmed = false): string {
    if (role === 'new') {
        return '⚠️ *AVISO IMPORTANTE: SUBSTITUIÇÃO DE DESIGNAÇÃO!*\n_Você foi designado(a) para cobrir a parte de outro publicador._\n\n' + base;
    }
    const roleChanged = replacementIsAssistant ? 'Ajudante' : 'Titular';
    return '⚠️ *AVISO IMPORTANTE: MUDANÇA DE PARCEIRO(A)!*\n_Houve uma substituição e o seu ' + roleChanged + ' para esta parte mudou._\n' + (targetConfirmed ? '_Sua designação já confirmada permanece válida._\n' : '') + '\n' + base;
}

/** Ready only for proven non-send; all ambiguous/partial failures are review-only. */
export async function recordKnownUnsentReplacement(
    source: WorkbookPart, target: WorkbookPart, stage: RecoveryStage, phone: string, isManual: boolean, definitelyNotSent = true
): Promise<void> {
    if (!source.resolvedPublisherId || !target.resolvedPublisherId || !phone || !source.isSubstitution || !source.updatedAt || !target.updatedAt) return;
    if (![source.id,target.id].every(id => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) return;
    try {
        const { error } = await supabase.rpc('rvm_record_replacement_notice_failure', {
            p_source: canonicalPartId(source.id), p_target: canonicalPartId(target.id),
            p_source_pub: source.resolvedPublisherId, p_target_pub: target.resolvedPublisherId,
            p_stage: stage, p_phone: normalizeRecoveryPhone(phone), p_manual: isManual,
            p_source_updated_at: source.updatedAt, p_target_updated_at: target.updatedAt, p_disposition: definitelyNotSent ? "ready" : "review"
        });
        if (error) console.warn('[S89Recovery] Registro de recuperação não confirmado.');
    } catch {
        console.warn('[S89Recovery] Registro de recuperação não confirmado.');
    }
}

export async function listReplacementNotices(parts: WorkbookPart[]): Promise<ReplacementNoticeRecovery[]> {
    const ids = [...new Set(parts.map(p => canonicalPartId(p.id)))];
    if (!ids.length) return [];
    const { data, error } = await supabase.from('replacement_notice_recovery')
        .select('id,source_part_id,target_part_id,source_publisher_id,target_publisher_id,source_updated_at,target_updated_at,stage,recipient_phone,is_manual,failed_at,state')
        .in('source_part_id', ids).order('failed_at', { ascending: false });
    if (error) throw new Error('Não foi possível consultar avisos recuperáveis.');
    return (data || []) as ReplacementNoticeRecovery[];
}

export async function claimReplacementNotice(id: string): Promise<boolean> {
    const { data, error } = await supabase.rpc('rvm_claim_replacement_notice', { p_id: id });
    if (error) throw new Error('Não foi possível reservar o aviso com segurança.');
    return data === true;
}

export async function finishReplacementNotice(id: string, state: 'sent' | 'review' | 'ready'): Promise<boolean> {
    const { data, error } = await supabase.rpc('rvm_finish_replacement_notice', { p_id: id, p_result: state });
    return !error && data === true;
}

export function verifyRecoverySelection(
    notice: ReplacementNoticeRecovery, parts: WorkbookPart[]
): { source: WorkbookPart; target: WorkbookPart } | undefined {
    const source = parts.find(p => p.id === notice.source_part_id);
    const target = parts.find(p => p.id === notice.target_part_id);
    if (!source || !target || !source.updatedAt || new Date(source.updatedAt).getTime() !== new Date(notice.source_updated_at).getTime() || !source.isSubstitution || source.needsReassignment || target.needsReassignment
        || !target.updatedAt || new Date(target.updatedAt).getTime() !== new Date(notice.target_updated_at).getTime()
        || String(source.resolvedPublisherId) !== notice.source_publisher_id
        || String(target.resolvedPublisherId) !== notice.target_publisher_id
        || source.weekId !== target.weekId
        || !['PROPOSTA','DESIGNADA'].includes(source.status) || !['PROPOSTA','DESIGNADA'].includes(target.status)) return;
    return { source, target };
}
