/**
 * Contratos do Portão Único de Micro-Funções Atômicas (`src/core/actions/types.ts`).
 *
 * Invariante V-7: toda nova operação determinística no backend é declarada aqui
 * com sua capability governante, escopo (`self_only` | `group_only` | `congregation`
 * | `technical_admin`), nível de risco e exposição por UI (`classic_rvm`, `conversa`,
 * `mobile`, `desktop_suite`).
 */

import type { CanonicalCapabilityKey } from '../../contracts/canonicalPublisherContract';
import type { UiShellKey } from '../directory/capabilityResolver';
import type { Ui3MiniAppKey } from '../directory/types';

export type ActionKind = 'query' | 'command' | 'document';

export type ActionScopeRule = 'self_only' | 'group_only' | 'congregation' | 'technical_admin';

export type ActionRisk = 'low' | 'medium' | 'high';

export interface AtomicActionSpec {
    readonly actionId: string;
    readonly title: string;
    readonly domain:
        | 'directory'
        | 'governance'
        | 'midweek'
        | 'weekend'
        | 'support'
        | 'reports'
        | 'territories'
        | 'calendar'
        | 'messaging'
        | 'self';
    readonly kind: ActionKind;
    /** Capability necessária no Nível 2. `'self'` indica operação pessoal autenticada. */
    readonly requiredCapability: CanonicalCapabilityKey | 'self';
    readonly scopeRule: ActionScopeRule;
    readonly risk: ActionRisk;
    readonly requiresConfirmation: boolean;
    /** Nome da RPC transacional no Supabase (quando houver escrita/leitura soberana). */
    readonly rpcName?: string;
    /** Compatibilidade temporária com ações legadas do permission_policies (pré-M2). */
    readonly legacyAgentAction?: string;
    /** Onde esta micro-função pode aparecer quando autorizada. */
    readonly uiExposure: {
        readonly shells: readonly UiShellKey[];
        readonly ui3MiniApp?: Ui3MiniAppKey;
        readonly ui4Module?: string;
    };
}

export interface ActionActorContext {
    readonly isAdmin: boolean;
    readonly actorPublisherId: string | null;
    readonly actorCongregationId?: string | null;
    readonly actorFieldGroupId?: string | null;
    readonly capabilities: ReadonlySet<CanonicalCapabilityKey>;
    /** IDs de familiares que este ator está explicitamente autorizado a representar (family_delegations). */
    readonly delegatedPublisherIds?: ReadonlySet<string>;
    /** Fallback somente para ações legadas com `legacyAgentAction` definido. */
    readonly legacyAllowedAgentActions?: ReadonlySet<string>;
}

export interface ActionTargetScope {
    readonly targetPublisherId?: string | null;
    readonly targetCongregationId?: string | null;
    readonly targetFieldGroupId?: string | null;
}

export interface ActionAuthDecision {
    readonly allowed: boolean;
    readonly actionId: string;
    readonly reason?: string;
    readonly deniedAtLevel?: 'ui_gate' | 'capability' | 'scope' | 'unknown_action';
}

export interface ActionExecutionOptions {
    readonly shell?: UiShellKey;
    readonly confirmed?: boolean;
    readonly target?: ActionTargetScope;
}

export interface ActionExecutionResult<TData = unknown> {
    readonly ok: boolean;
    readonly actionId: string;
    readonly data?: TData;
    readonly error?: string;
    readonly deniedAtLevel?: 'ui_gate' | 'capability' | 'scope' | 'confirmation' | 'unknown_action';
    readonly warnings?: string[];
}
