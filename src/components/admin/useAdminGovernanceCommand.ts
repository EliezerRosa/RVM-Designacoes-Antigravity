import { useAuth } from '../../context/AuthContext';
import { runGovernanceAdminCommand, type AdminCommandId } from '../../core/actions/identityGovernanceHandlers';
import type { ActionActorContext } from '../../core/actions/types';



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
        const result = await runGovernanceAdminCommand(actionId, actor, confirmed, task);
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
