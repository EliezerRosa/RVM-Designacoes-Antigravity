import { useAuth } from '../../context/AuthContext';
import { executeAtomicAction } from '../../core/actions/actionDispatcher';
import type { ActionActorContext } from '../../core/actions/types';

export type AdminCommandId = 'governance.setAuthMode' | 'governance.linkProfile' | 'governance.unlinkProfile' | 'governance.deleteProfile' | 'governance.resetUserSecurity' | 'governance.resendAuthChallenge' | 'governance.changePermissionPolicy' | 'governance.changePermissionOverride' | 'governance.configureZApi' | 'governance.runZApiRobot' | 'governance.correctPublisherPhone' | 'governance.triggerReminders' | 'governance.dispatchOnboarding' | 'governance.managePublisherFormLink' | 'governance.manageAvailabilityLink' | 'governance.manageAssignmentsPortal';

// Existing backend RPCs and RLS remain authoritative. The DAV checks the UI,
// explicit technical admin status and a human confirmation before invoking them.
export function useAdminGovernanceCommand() {
    const { profile, isAdmin } = useAuth();
    async function run<T>(actionId: AdminCommandId, task: () => PromiseLike<T>, confirmed: boolean): Promise<T> {
        const technicalAdmin = isAdmin && profile?.role === 'admin';
        const actor: ActionActorContext = {
            isAdmin: technicalAdmin,
            actorPublisherId: profile?.publisher_id ?? null,
            capabilities: new Set(technicalAdmin ? ['governance.permissions','governance.integrations','governance.ui.classic_rvm'] : []),
        };
        const result = await executeAtomicAction(actionId, undefined, actor, async (_input, caller) => {
            if (!caller.isAdmin) return { ok: false, error: 'Operação reservada ao administrador técnico.' };
            return { ok: true, data: await task() };
        }, {shell:'classic_rvm', confirmed});
        if (!result.ok) throw new Error(result.error || 'Operação não autorizada.');
        return result.data as T;
    }
    function guard<A extends unknown[]>(actionId: AdminCommandId, prompt: string, task: (...args:A)=>Promise<void>) {
        return async (...args:A): Promise<void> => {
            if (!window.confirm(prompt)) return;
            try { await run(actionId, ()=>task(...args), true); }
            catch (error) { window.alert(error instanceof Error ? error.message : String(error)); }
        };
    }
    return {run,guard};
}
