
import { supabase } from '../../lib/supabase';
import { executeAtomicAction } from './actionDispatcher';
import type { ActionActorContext, ActionExecutionOptions } from './types';

export type IdentityReconciliationInput = { publisherId: string; profileId: string | null; phone: string };
export type IdentityReconciliationResult = { status: 'verified' | 'already_verified' | 'preapproved'; publisherId: string; profileId: string | null };
type Reconcile = (input: IdentityReconciliationInput) => Promise<IdentityReconciliationResult>;

async function reconcileInDatabase(input: IdentityReconciliationInput): Promise<IdentityReconciliationResult> {
    const { data, error } = await supabase.rpc('admin_reconcile_whatsapp_identity', {
        p_publisher_id: input.publisherId, p_profile_id: input.profileId, p_phone: input.phone,
    });
    if (error) throw new Error(error.message);
    if (!data?.success || data.publisher_id !== input.publisherId || (data.profile_id ?? null) !== input.profileId)
        throw new Error(data?.error || 'Resultado divergente da identidade autorizada.');
    if (!['verified', 'already_verified', 'preapproved'].includes(data.status))
        throw new Error('Estado de reconciliação inválido.');
    return { status: data.status, publisherId: data.publisher_id, profileId: data.profile_id ?? null };
}

export function runGovernanceApproveWhatsAppIdentity(input: IdentityReconciliationInput, actor: ActionActorContext,
    options: ActionExecutionOptions = {}, reconcile: Reconcile = reconcileInDatabase) {
    return executeAtomicAction('governance.approveWhatsAppIdentity', input, actor, async (payload, caller) => {
        if (!caller.isAdmin) return { ok: false, error: 'Aprovação reservada ao administrador técnico.' };
        return { ok: true, data: await reconcile(payload) };
    }, { ...options, shell: options.shell ?? 'classic_rvm', target: { targetPublisherId: input.publisherId } });
}
