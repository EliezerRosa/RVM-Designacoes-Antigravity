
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

export type AdminCommandId = 'governance.setAuthMode' | 'governance.linkProfile' | 'governance.unlinkProfile' | 'governance.deleteProfile' | 'governance.resetUserSecurity' | 'governance.resendAuthChallenge' | 'governance.changePermissionPolicy' | 'governance.changePermissionOverride' | 'governance.configureZApi' | 'governance.runZApiRobot' | 'governance.correctPublisherPhone' | 'governance.triggerReminders' | 'governance.dispatchOnboarding' | 'governance.managePublisherFormLink' | 'governance.manageAvailabilityLink' | 'governance.manageAssignmentsPortal';
// Reuse the authoritative existing RPCs/RLS. Each declared operation has an
// explicit dispatcher invocation (no arbitrary action ID or fallback).
export function runGovernanceAdminCommand<T>(actionId: AdminCommandId, actor: ActionActorContext,
    confirmed: boolean, task: () => PromiseLike<T>) {
    const handler = async (_input: undefined, caller: ActionActorContext) => {
        if (!caller.isAdmin) return { ok: false, error: 'Operação reservada ao administrador técnico.' };
        return { ok: true, data: await task() };
    };
    const options: ActionExecutionOptions = { shell: 'classic_rvm', confirmed };
    switch (actionId) {
        case 'governance.setAuthMode': return executeAtomicAction('governance.setAuthMode', undefined, actor, handler, options);
        case 'governance.linkProfile': return executeAtomicAction('governance.linkProfile', undefined, actor, handler, options);
        case 'governance.unlinkProfile': return executeAtomicAction('governance.unlinkProfile', undefined, actor, handler, options);
        case 'governance.deleteProfile': return executeAtomicAction('governance.deleteProfile', undefined, actor, handler, options);
        case 'governance.resetUserSecurity': return executeAtomicAction('governance.resetUserSecurity', undefined, actor, handler, options);
        case 'governance.resendAuthChallenge': return executeAtomicAction('governance.resendAuthChallenge', undefined, actor, handler, options);
        case 'governance.changePermissionPolicy': return executeAtomicAction('governance.changePermissionPolicy', undefined, actor, handler, options);
        case 'governance.changePermissionOverride': return executeAtomicAction('governance.changePermissionOverride', undefined, actor, handler, options);
        case 'governance.configureZApi': return executeAtomicAction('governance.configureZApi', undefined, actor, handler, options);
        case 'governance.runZApiRobot': return executeAtomicAction('governance.runZApiRobot', undefined, actor, handler, options);
        case 'governance.correctPublisherPhone': return executeAtomicAction('governance.correctPublisherPhone', undefined, actor, handler, options);
        case 'governance.triggerReminders': return executeAtomicAction('governance.triggerReminders', undefined, actor, handler, options);
        case 'governance.dispatchOnboarding': return executeAtomicAction('governance.dispatchOnboarding', undefined, actor, handler, options);
        case 'governance.managePublisherFormLink': return executeAtomicAction('governance.managePublisherFormLink', undefined, actor, handler, options);
        case 'governance.manageAvailabilityLink': return executeAtomicAction('governance.manageAvailabilityLink', undefined, actor, handler, options);
        case 'governance.manageAssignmentsPortal': return executeAtomicAction('governance.manageAssignmentsPortal', undefined, actor, handler, options);

    }
}
