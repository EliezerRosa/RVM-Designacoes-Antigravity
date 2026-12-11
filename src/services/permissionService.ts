/**
 * permissionService.ts — Camada desacoplada de permissões
 * 
 * Single-fetch no login → cache em memória → consultas O(1)
 * Fallback seguro: se falhar, assume mínimo (agent only, READ only)
 */

import { supabase } from '../lib/supabase';
import type { AgentActionType } from './agentActionService';
import type { PublisherAccessScope } from './permissionFilterCore';
import {
    CANONICAL_CAPABILITY_CATALOG,
    type CanonicalCapabilityKey,
} from '../contracts/canonicalPublisherContract';

export {
    filterPublishersByScope,
    filterAndRedactPublishers,
    filterPublisherRowsByScope,
    redactSensitivePublisherFields,
    isPublisherVisibleInScope,
} from './permissionFilterCore';
export type { PublisherAccessScope } from './permissionFilterCore';

// ===== Types =====

export type DataAccessLevel = 'all' | 'filtered' | 'self';
export type ActiveTab = 'workbook' | 'publishers' | 'territories' | 'backup' | 'agent' | 'admin' | 'monthly-reports' | 's38-profiles';

export interface PublisherFilterCriteria {
    conditions?: string[];
    statuses?: string[];
    excludeNames?: string[];
    accessLevel: DataAccessLevel;
}

export interface ResolvedPermissions {
    tabs: Set<ActiveTab>;
    agentActions: Set<string>;
    blockedActions: Set<string>;
    dataAccessLevel: DataAccessLevel;
    canSeeSensitiveData: boolean;
    canSeeAgentControlPanel: boolean;
    canSendZap: boolean;
    publisherFilters: PublisherFilterCriteria;
    isAdmin: boolean;
    /** publisher_id do profile logado — necessário para `dataAccessLevel = 'self'`. */
    selfPublisherId: string | null;
    /** Capabilities unificadas de domínio (M2 / V-6 — opcional para retrocompatibilidade). */
    capabilities?: Set<CanonicalCapabilityKey>;
    resolvedAt: number;
}

export interface PermissionGate {
    canViewTab(tab: ActiveTab): boolean;
    canAgentAction(action: AgentActionType): boolean;
    canSeeSensitiveData(): boolean;
    canSeeAgentControlPanel(): boolean;
    canSendZap(): boolean;
    getAccessLevel(): 'elder' | 'publisher';
    getPublisherFilters(): PublisherFilterCriteria;
    /** Escopo completo para filtrar publicadores (ver permissionFilterCore). */
    getPublisherScope(): PublisherAccessScope;
    getAllowedAgentActions(): AgentActionType[];
    /** Consulta O(1) de capability canônica de domínio (M2 — compartilhada por UI 1, UI 2 e UI 3). */
    hasCapability(capability: CanonicalCapabilityKey): boolean;
    getCapabilities(): CanonicalCapabilityKey[];
    isFullAdmin(): boolean;
    isLoaded(): boolean;
    /** True when the user has NO visible tabs (publicador comum). */
    hasNoTabs(): boolean;
}

interface PermissionPolicy {
    id: string;
    target_condition: string | null;
    target_funcao: string | null;
    allowed_tabs: string[];
    allowed_agent_actions: string[];
    blocked_agent_actions: string[];
    data_access_level: DataAccessLevel;
    can_see_sensitive_data: boolean;
    publisher_filter_conditions: string[] | null;
    publisher_filter_statuses: string[] | null;
    publisher_filter_exclude_names: string[] | null;
    priority: number;
    is_active: boolean;
}

interface PermissionOverride {
    allowed_tabs: string[] | null;
    allowed_agent_actions: string[] | null;
    blocked_agent_actions: string[] | null;
    data_access_level: DataAccessLevel | null;
    can_see_sensitive_data: boolean | null;
    publisher_filter_conditions: string[] | null;
    publisher_filter_statuses: string[] | null;
    publisher_filter_exclude_names: string[] | null;
    is_active: boolean;
}

// ===== Constants =====

const ALL_TABS: ActiveTab[] = ['workbook', 'publishers', 'territories', 'backup', 'agent', 'admin', 'monthly-reports', 's38-profiles'];
const VALID_TAB_SET: ReadonlySet<string> = new Set<string>(ALL_TABS);

/**
 * Catálogo canônico completo das 45 micro-ações do Agente (fonte única para
 * permissionService, PermissionManager e auditoria de políticas).
 */
export const ALL_AGENT_ACTIONS: readonly AgentActionType[] = [
    'GENERATE_WEEK', 'ASSIGN_PART', 'APPROVE_PROPOSAL', 'REJECT_PROPOSAL', 'COMPLETE_PART', 'UNDO_COMPLETE_PART', 'UNDO_LAST',
    'NAVIGATE_WEEK', 'VIEW_S140', 'SHARE_S140_WHATSAPP',
    'CHECK_SCORE', 'EXPLAIN_SCORE', 'EXPLAIN_PART', 'EXPLAIN_RANKING', 'GET_ENGINE_RULES', 'GET_ELIGIBILITY_VERSION',
    'CLEAR_WEEK', 'CLEAR_RANGE', 'UPDATE_PUBLISHER', 'UPDATE_AVAILABILITY', 'UPDATE_ENGINE_RULES',
    'MANAGE_SPECIAL_EVENT', 'SEND_S140', 'SEND_S89', 'FETCH_DATA', 'SIMULATE_ASSIGNMENT',
    'NOTIFY_REFUSAL', 'SHOW_MODAL', 'MANAGE_LOCAL_NEEDS', 'GET_ANALYTICS',
    'IMPORT_WORKBOOK', 'MANAGE_WORKBOOK_PART', 'MANAGE_WORKBOOK_WEEK',
    'MANAGE_PERMISSIONS', 'RESOLVE_PENDING_LINKS',
    'QUERY_PUBLISHER_ASSIGNMENTS', 'QUERY_WEEK_ASSIGNMENTS', 'QUERY_VACANT_PARTS',
    'QUERY_ELIGIBILITY', 'QUERY_PUBLISHER_PROFILE', 'QUERY_PUBLISHER_LIST',
    'QUERY_COOLDOWN_STATUS', 'QUERY_LAST_PARTICIPATION', 'QUERY_PENDING_WEEKS', 'QUERY_ANALYTICS',
] as const;

/**
 * Ações do agent-chat que correspondem a funcionalidades exclusivas da aba Admin.
 * Mesmo que apareçam em allowed_agent_actions de uma policy/override (por engano),
 * não-admins jamais conseguem executá-las (`canAgentAction` retorna false).
 * Mantenha sincronizado com a aba Admin (`AdminDashboard`) e seus sub-painéis.
 */
export const ADMIN_ONLY_ACTIONS: ReadonlySet<AgentActionType> = new Set<AgentActionType>([
    'MANAGE_PERMISSIONS',
    'RESOLVE_PENDING_LINKS',
]);

export type AgentModalName =
    | 'publishers'
    | 'workbook'
    | 'events'
    | 'local_needs'
    | 'territories'
    | 'workbook_import'
    | 'profile_links'
    | 'manual_replacement';

/**
 * Guarda fail-closed centralizado para abertura de modais operacionais (dupla barreira:
 * `agentActionService` SHOW_MODAL + `AgentModalHost`). Qualquer modal desconhecido é negado.
 */
export function canOpenAgentModal(
    gate: PermissionGate,
    modal: string | null | undefined
): { allowed: boolean; reason?: string } {
    if (!modal || typeof modal !== 'string') {
        return { allowed: false, reason: 'Modal não especificado.' };
    }
    if (gate.isFullAdmin()) {
        const known: ReadonlySet<string> = new Set<AgentModalName>([
            'publishers', 'workbook', 'events', 'local_needs',
            'territories', 'workbook_import', 'profile_links', 'manual_replacement',
        ]);
        if (!known.has(modal)) {
            return { allowed: false, reason: `Modal desconhecido: "${modal}".` };
        }
        return { allowed: true };
    }

    switch (modal as AgentModalName) {
        case 'profile_links':
            return { allowed: false, reason: 'Acesso negado: vínculos pendentes são exclusivos do Administrador.' };
        case 'publishers':
            return (gate.canViewTab('publishers') || gate.canAgentAction('QUERY_PUBLISHER_LIST') || gate.canAgentAction('UPDATE_PUBLISHER'))
                ? { allowed: true }
                : { allowed: false, reason: 'Sem permissão para abrir o painel de Publicadores.' };
        case 'workbook':
            return (gate.canViewTab('workbook') || gate.canAgentAction('MANAGE_WORKBOOK_PART') || gate.canAgentAction('ASSIGN_PART'))
                ? { allowed: true }
                : { allowed: false, reason: 'Sem permissão para abrir o painel da Apostila.' };
        case 'workbook_import':
            return gate.canAgentAction('IMPORT_WORKBOOK')
                ? { allowed: true }
                : { allowed: false, reason: 'Sem permissão para importar apostilas.' };
        case 'events':
            return gate.canAgentAction('MANAGE_SPECIAL_EVENT')
                ? { allowed: true }
                : { allowed: false, reason: 'Sem permissão para gerenciar Eventos Especiais.' };
        case 'local_needs':
            return gate.canAgentAction('MANAGE_LOCAL_NEEDS')
                ? { allowed: true }
                : { allowed: false, reason: 'Sem permissão para gerenciar Necessidades Locais.' };
        case 'territories':
            return gate.canViewTab('territories')
                ? { allowed: true }
                : { allowed: false, reason: 'Sem permissão para acessar Territórios.' };
        case 'manual_replacement':
            return gate.canAgentAction('ASSIGN_PART')
                ? { allowed: true }
                : { allowed: false, reason: 'Sem permissão para realizar substituição manual de partes.' };
        default:
            return { allowed: false, reason: `Modal desconhecido ou não autorizado: "${modal}".` };
    }
}

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

const ALL_CAPABILITIES: CanonicalCapabilityKey[] = CANONICAL_CAPABILITY_CATALOG.map(c => c.key);

const FALLBACK_PERMISSIONS: ResolvedPermissions = {
    tabs: new Set<ActiveTab>([]),
    agentActions: new Set([
        'CHECK_SCORE', 'EXPLAIN_SCORE', 'EXPLAIN_PART', 'EXPLAIN_RANKING',
        'GET_ENGINE_RULES', 'GET_ELIGIBILITY_VERSION', 'FETCH_DATA', 'GET_ANALYTICS',
        'NAVIGATE_WEEK', 'VIEW_S140', 'SHOW_MODAL',
        'QUERY_PUBLISHER_ASSIGNMENTS', 'QUERY_WEEK_ASSIGNMENTS', 'QUERY_VACANT_PARTS',
        'QUERY_ELIGIBILITY', 'QUERY_PUBLISHER_PROFILE', 'QUERY_PUBLISHER_LIST',
        'QUERY_COOLDOWN_STATUS', 'QUERY_LAST_PARTICIPATION', 'QUERY_PENDING_WEEKS', 'QUERY_ANALYTICS',
    ]),
    blockedActions: new Set(),
    dataAccessLevel: 'self',
    canSeeSensitiveData: false,
    canSeeAgentControlPanel: false,
    canSendZap: false,
    publisherFilters: { accessLevel: 'self' },
    isAdmin: false,
    selfPublisherId: null,
    capabilities: new Set<CanonicalCapabilityKey>(),
    resolvedAt: 0,
};

const FULL_ADMIN_PERMISSIONS: ResolvedPermissions = {
    tabs: new Set<ActiveTab>(ALL_TABS),
    agentActions: new Set<string>(ALL_AGENT_ACTIONS),
    blockedActions: new Set(),
    dataAccessLevel: 'all',
    canSeeSensitiveData: true,
    canSeeAgentControlPanel: true,
    canSendZap: true,
    publisherFilters: { accessLevel: 'all' },
    isAdmin: true,
    selfPublisherId: null,
    capabilities: new Set<CanonicalCapabilityKey>(ALL_CAPABILITIES),
    resolvedAt: 0,
};

// ===== State =====

let _cachedPermissions: ResolvedPermissions | null = null;
let _refreshTimer: ReturnType<typeof setTimeout> | null = null;

// ===== Core Functions =====

/**
 * Match a policy against publisher condition + funcao.
 * NULL in policy means "any" (wildcard).
 */
function policyMatches(policy: PermissionPolicy, condition: string | null, funcao: string | null): boolean {
    const conditionMatch = policy.target_condition === null || policy.target_condition === condition;
    const funcaoMatch = policy.target_funcao === null || policy.target_funcao === funcao;
    return conditionMatch && funcaoMatch;
}

/**
 * Find the best matching policy for a given condition + funcao.
 * Returns the highest-priority match.
 */
function findBestPolicy(policies: PermissionPolicy[], condition: string | null, funcao: string | null): PermissionPolicy | null {
    const matching = policies
        .filter(p => p.is_active && policyMatches(p, condition, funcao))
        .sort((a, b) => b.priority - a.priority);
    return matching[0] || null;
}

/**
 * Merge a policy with an optional override.
 * Override fields that are non-null replace the policy values.
 */
function mergeWithOverride(policy: PermissionPolicy, override: PermissionOverride | null): ResolvedPermissions {
    // Filtra abas legadas/aposentadas (ex.: 'communication') que ainda possam existir em policies antigas do banco.
    const tabs = new Set<ActiveTab>(
        (override?.allowed_tabs ?? policy.allowed_tabs).filter((t): t is ActiveTab => VALID_TAB_SET.has(t))
    );

    const agentActions = new Set<string>(
        override?.allowed_agent_actions ?? policy.allowed_agent_actions
    );

    const blockedActions = new Set<string>([
        ...policy.blocked_agent_actions,
        ...(override?.blocked_agent_actions ?? []),
    ]);

    const dataAccessLevel: DataAccessLevel = override?.data_access_level ?? policy.data_access_level;
    const canSeeSensitive = override?.can_see_sensitive_data ?? policy.can_see_sensitive_data;

    const publisherFilters: PublisherFilterCriteria = {
        conditions: override?.publisher_filter_conditions ?? policy.publisher_filter_conditions ?? undefined,
        statuses: override?.publisher_filter_statuses ?? policy.publisher_filter_statuses ?? undefined,
        excludeNames: override?.publisher_filter_exclude_names ?? policy.publisher_filter_exclude_names ?? undefined,
        accessLevel: dataAccessLevel,
    };

    return {
        tabs,
        agentActions,
        blockedActions,
        dataAccessLevel,
        canSeeSensitiveData: canSeeSensitive,
        canSeeAgentControlPanel: false, // Set by loadPermissions based on condition+funcao
        canSendZap: false, // Set by loadPermissions based on condition+funcao
        publisherFilters,
        isAdmin: false,
        selfPublisherId: null, // Set by loadPermissions
        resolvedAt: Date.now(),
    };
}

// ===== Public API =====

/**
 * Load permissions for a user. Call once after login.
 * - Admin → returns full access (no DB query)
 * - Non-admin → fetches publisher condition+funcao, matches policy, applies override
 */
export async function loadPermissions(
    profileId: string,
    profileRole: 'admin' | 'publicador',
    publisherId: string | null
): Promise<ResolvedPermissions> {
    // Admin = full access, no query needed
    if (profileRole === 'admin') {
        const perms = { ...FULL_ADMIN_PERMISSIONS, selfPublisherId: publisherId, resolvedAt: Date.now() };
        _cachedPermissions = perms;
        _scheduleRefresh(profileId, profileRole, publisherId);
        return perms;
    }

    try {
        // 1. Get publisher condition + funcao
        //    Fase 4b RLS hardening (2026-08-05): usar RPC SECURITY DEFINER
        //    curada em vez de select direto na tabela `publishers`. Isso permite
        //    que a Fase 4c restrinja SELECT direto a editor-only sem quebrar o
        //    publicador comum. A RPC entrega apenas os campos computados
        //    necessários (não expõe pastoral bruto).
        let condition: string | null = null;
        let funcao: string | null = null;

        if (publisherId) {
            const { data: me, error: meErr } = await supabase.rpc('get_my_permissions');
            if (meErr) {
                console.warn('[Permissions] get_my_permissions RPC failed, falling back to direct select:', meErr);
                // Fallback (pré-Fase 4c ou usuário sem publisher_id linkado)
                const { data: pub } = await supabase
                    .from('publishers')
                    .select('data')
                    .eq('id', publisherId)
                    .maybeSingle();
                if (pub?.data) {
                    const pubData = pub.data as Record<string, unknown>;
                    condition = (pubData.condition as string) || null;
                    funcao = (pubData.funcao as string) || null;
                }
            } else if (me) {
                const meRec = me as Record<string, unknown>;
                condition = (meRec.condition as string) || null;
                funcao = (meRec.funcao as string) || null;
            }
        }

        // 2. Fetch all active policies
        const { data: policies } = await supabase
            .from('permission_policies')
            .select('*')
            .eq('is_active', true);

        // 3. Find best matching policy
        const bestPolicy = findBestPolicy(policies || [], condition, funcao);

        if (!bestPolicy) {
            console.warn('[Permissions] No matching policy for:', { condition, funcao });
            _cachedPermissions = { ...FALLBACK_PERMISSIONS, selfPublisherId: publisherId, resolvedAt: Date.now() };
            _scheduleRefresh(profileId, profileRole, publisherId);
            return _cachedPermissions;
        }

        // 4. Fetch user-specific override
        const { data: overrides } = await supabase
            .from('user_permission_overrides')
            .select('*')
            .eq('profile_id', profileId)
            .eq('is_active', true)
            .maybeSingle();

        // 5. Merge and cache
        const resolved = mergeWithOverride(bestPolicy, overrides || null);
        resolved.selfPublisherId = publisherId;

        // 6. Compute column-level visibility for Agent control panel (Column 3)
        resolved.canSeeAgentControlPanel =
            condition === 'Ancião' ||
            (condition === 'Servo Ministerial' &&
             funcao === 'Ajudante do Superintendente da Reunião Vida e Ministério');

        // 7. Compute Zap button visibility (only SRVM-related roles)
        resolved.canSendZap =
            (condition === 'Ancião' &&
             funcao === 'Superintendente da Reunião Vida e Ministério') ||
            (condition === 'Servo Ministerial' &&
             funcao === 'Ajudante do Superintendente da Reunião Vida e Ministério');

        // 8. Carrega capabilities canônicas de domínio (M2 — fallback silencioso se indisponível)
        try {
            const { data: capPayload } = await supabase.rpc('get_my_effective_capabilities');
            const capList = Array.isArray((capPayload as Record<string, unknown> | null)?.capabilities)
                ? ((capPayload as Record<string, unknown>).capabilities as CanonicalCapabilityKey[])
                : [];
            resolved.capabilities = new Set<CanonicalCapabilityKey>(capList);
        } catch {
            resolved.capabilities = new Set<CanonicalCapabilityKey>();
        }

        _cachedPermissions = resolved;
        _scheduleRefresh(profileId, profileRole, publisherId);
        
        console.log('[Permissions] Loaded:', {
            condition, funcao,
            tabs: [...resolved.tabs],
            actions: resolved.agentActions.size,
            dataAccess: resolved.dataAccessLevel,
            sensitive: resolved.canSeeSensitiveData,
        });

        return resolved;
    } catch (err) {
        console.error('[Permissions] Failed to load, using fallback:', err);
        _cachedPermissions = { ...FALLBACK_PERMISSIONS, selfPublisherId: publisherId, resolvedAt: Date.now() };
        _scheduleRefresh(profileId, profileRole, publisherId);
        return _cachedPermissions;
    }
}

/**
 * Get cached permissions. Returns fallback if not loaded.
 */
export function getPermissions(): ResolvedPermissions {
    return _cachedPermissions || { ...FALLBACK_PERMISSIONS, resolvedAt: 0 };
}

/**
 * Clear cached permissions (call on logout).
 */
export function clearPermissions(): void {
    _cachedPermissions = null;
    if (_refreshTimer) {
        clearTimeout(_refreshTimer);
        _refreshTimer = null;
    }
}

/**
 * Create a PermissionGate from resolved permissions.
 * All methods are O(1) — Set.has().
 */
export function createPermissionGate(perms: ResolvedPermissions): PermissionGate {
    return {
        canViewTab(tab: ActiveTab): boolean {
            if (perms.isAdmin) return true;
            return perms.tabs.has(tab);
        },

        canAgentAction(action: AgentActionType): boolean {
            if (perms.isAdmin) return true;
            // Hard-gate: ações da aba Admin nunca são concedidas a não-admins,
            // mesmo que listadas em policy/override.
            if (ADMIN_ONLY_ACTIONS.has(action)) return false;
            if (perms.blockedActions.has(action)) return false;
            return perms.agentActions.has(action);
        },

        canSeeSensitiveData(): boolean {
            return perms.canSeeSensitiveData;
        },

        getAccessLevel(): 'elder' | 'publisher' {
            if (perms.isAdmin || perms.canSeeSensitiveData) return 'elder';
            return 'publisher';
        },

        getPublisherFilters(): PublisherFilterCriteria {
            return perms.publisherFilters;
        },

        getPublisherScope(): PublisherAccessScope {
            return {
                isAdmin: perms.isAdmin,
                accessLevel: perms.dataAccessLevel,
                selfPublisherId: perms.selfPublisherId,
                canSeeSensitiveData: perms.isAdmin || perms.canSeeSensitiveData,
                filters: perms.publisherFilters,
            };
        },

        getAllowedAgentActions(): AgentActionType[] {
            const actions = perms.agentActions || new Set<AgentActionType>();
            if (perms.isAdmin) {
                return [...actions] as AgentActionType[];
            }
            return [...actions]
                .filter(a => !perms.blockedActions?.has(a))
                .filter(a => !ADMIN_ONLY_ACTIONS.has(a as AgentActionType)) as AgentActionType[];
        },

        hasCapability(capability: CanonicalCapabilityKey): boolean {
            if (perms.isAdmin) return true;
            return Boolean(perms.capabilities?.has(capability));
        },

        getCapabilities(): CanonicalCapabilityKey[] {
            if (perms.isAdmin) return [...ALL_CAPABILITIES];
            return [...(perms.capabilities || [])].sort();
        },

        isFullAdmin(): boolean {
            return perms.isAdmin;
        },

        canSeeAgentControlPanel(): boolean {
            if (perms.isAdmin) return true;
            return perms.canSeeAgentControlPanel;
        },

        canSendZap(): boolean {
            if (perms.isAdmin) return true;
            return perms.canSendZap;
        },

        isLoaded(): boolean {
            return perms.resolvedAt > 0;
        },

        hasNoTabs(): boolean {
            if (perms.isAdmin) return false;
            return perms.tabs.size === 0;
        },
    };
}

// ===== Internal =====

function _scheduleRefresh(
    profileId: string,
    profileRole: 'admin' | 'publicador',
    publisherId: string | null
): void {
    if (_refreshTimer) clearTimeout(_refreshTimer);
    _refreshTimer = setTimeout(async () => {
        try {
            await loadPermissions(profileId, profileRole, publisherId);
        } catch {
            // Silent — keep existing cache
        }
    }, CACHE_TTL_MS);
}
