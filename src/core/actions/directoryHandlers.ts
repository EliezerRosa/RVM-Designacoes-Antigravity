/**
 * Handlers Soberanos de Diretório & Governança de UI (`src/core/actions/directoryHandlers.ts`).
 *
 * Conecta as Micro-Funções Atômicas `directory.*` e `governance.{setUiAccess,listUiAccess}`
 * diretamente às RPCs transacionais `SECURITY DEFINER` em produção (M0–M2 + Onda 0).
 */

import { supabase } from '../../lib/supabase';
import type { CanonicalCapabilityKey } from '../../contracts/canonicalPublisherContract';
import {
    createDirectoryPublisher,
    getCongregationSettings,
    listDirectoryFieldGroups,
    listDirectoryTags,
    setDirectoryPublisherCapabilities,
    setDirectoryPublisherFieldGroup,
    setDirectoryPublisherPrivileges,
    setDirectoryPublisherRoles,
    setDirectoryPublisherTags,
    supabaseDirectoryDataSource,
    updateCongregationSettings,
    upsertDirectoryFieldGroup,
    type CongregationRecord,
    type CongregationSettingsUpdateInput,
    type CreateDirectoryPublisherInput,
    type DirectoryDataSource,
    type DirectoryTagRecord,
    type FieldGroupRecord,
    type SetPublisherCapabilitiesInput,
    type SetPublisherPrivilegesInput,
    type SetPublisherRolesInput,
    type SetPublisherTagsInput,
    type UnifiedPublisherRecord,
    type UpsertFieldGroupInput,
} from '../directory';
import { UI_SHELL_CAPABILITY_MAP, type UiShellKey } from '../directory/capabilityResolver';
import { executeAtomicAction } from './actionDispatcher';
import type {
    ActionActorContext,
    ActionExecutionOptions,
    ActionExecutionResult,
} from './types';

export interface GovernanceUiAccessRecord {
    publisherId: string;
    publisherName: string;
    uiCapability: CanonicalCapabilityKey;
    source: string;
    grantedBy: string | null;
    grantedAt: string;
}

export interface SetUiAccessInput {
    publisherId: string;
    shell: UiShellKey;
    grant: boolean;
}

export interface GovernanceUiDataSource {
    setUiAccess(
        publisherId: string,
        uiCapability: CanonicalCapabilityKey,
        grant: boolean
    ): Promise<{ publisherId: string; publisherName: string; uiCapability: string; granted: boolean; updatedAt: string }>;
    listUiAccess(): Promise<GovernanceUiAccessRecord[]>;
}

export const supabaseGovernanceUiDataSource: GovernanceUiDataSource = {
    async setUiAccess(publisherId, uiCapability, grant) {
        const { data, error } = await supabase.rpc('governance_set_ui_access', {
            p_publisher_id: publisherId,
            p_ui_capability: uiCapability,
            p_grant: grant,
        });
        if (error) throw new Error(error.message);
        return data as {
            publisherId: string;
            publisherName: string;
            uiCapability: string;
            granted: boolean;
            updatedAt: string;
        };
    },

    async listUiAccess() {
        const { data, error } = await supabase.rpc('governance_list_ui_access');
        if (error) throw new Error(error.message);
        return Array.isArray(data) ? (data as GovernanceUiAccessRecord[]) : [];
    },
};

export async function runDirectoryListUnified(
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<ActionExecutionResult<UnifiedPublisherRecord[]>> {
    return executeAtomicAction(
        'directory.listUnified',
        undefined,
        actor,
        async () => {
            const list = await deps.listUnifiedPublishers();
            return { ok: true, data: list };
        },
        options
    );
}

export async function runDirectoryUpsertPublisher(
    input: CreateDirectoryPublisherInput,
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: DirectoryDataSource = supabaseDirectoryDataSource
) {
    return executeAtomicAction(
        'directory.upsertPublisher',
        input,
        actor,
        async (payload) => createDirectoryPublisher(payload, deps),
        {
            ...options,
            target: options.target || {
                targetPublisherId: input.id ?? null,
                targetCongregationId: input.congregationId ?? null,
            },
        }
    );
}

export async function runDirectorySetPrivileges(
    input: SetPublisherPrivilegesInput,
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: DirectoryDataSource = supabaseDirectoryDataSource
) {
    return executeAtomicAction(
        'directory.setPrivileges',
        input,
        actor,
        async (payload) => setDirectoryPublisherPrivileges(payload, deps),
        {
            ...options,
            target: options.target || { targetPublisherId: input.publisherId },
        }
    );
}

export async function runDirectorySetRoles(
    input: SetPublisherRolesInput,
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: DirectoryDataSource = supabaseDirectoryDataSource
) {
    return executeAtomicAction(
        'directory.setRoles',
        input,
        actor,
        async (payload) => setDirectoryPublisherRoles(payload, deps),
        {
            ...options,
            target: options.target || { targetPublisherId: input.publisherId },
        }
    );
}

export async function runDirectorySetFieldGroup(
    input: { publisherId: string; fieldGroupName: string | null },
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: DirectoryDataSource = supabaseDirectoryDataSource
) {
    return executeAtomicAction(
        'directory.setFieldGroup',
        input,
        actor,
        async (payload) => setDirectoryPublisherFieldGroup(payload.publisherId, payload.fieldGroupName, deps),
        {
            ...options,
            target: options.target || { targetPublisherId: input.publisherId },
        }
    );
}

export async function runDirectorySetCapabilities(
    input: SetPublisherCapabilitiesInput,
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: DirectoryDataSource = supabaseDirectoryDataSource
) {
    return executeAtomicAction(
        'directory.setCapabilities',
        input,
        actor,
        async (payload) => setDirectoryPublisherCapabilities(payload, deps),
        {
            ...options,
            target: options.target || { targetPublisherId: input.publisherId },
        }
    );
}

export async function runGovernanceSetUiAccess(
    input: SetUiAccessInput,
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    govDeps: GovernanceUiDataSource = supabaseGovernanceUiDataSource
) {
    const uiCapability = UI_SHELL_CAPABILITY_MAP[input.shell];
    return executeAtomicAction(
        'governance.setUiAccess',
        input,
        actor,
        async (payload) => {
            const res = await govDeps.setUiAccess(payload.publisherId, uiCapability, payload.grant);
            return { ok: true, data: res };
        },
        {
            ...options,
            target: options.target || { targetPublisherId: input.publisherId },
        }
    );
}

export async function runGovernanceListUiAccess(
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    govDeps: GovernanceUiDataSource = supabaseGovernanceUiDataSource
): Promise<ActionExecutionResult<GovernanceUiAccessRecord[]>> {
    return executeAtomicAction(
        'governance.listUiAccess',
        undefined,
        actor,
        async () => {
            const rows = await govDeps.listUiAccess();
            return { ok: true, data: rows };
        },
        options
    );
}

export async function runCongregationGetSettings(
    params: { congregationId?: string } = {},
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<ActionExecutionResult<CongregationRecord>> {
    return executeAtomicAction(
        'congregation.getSettings',
        params,
        actor,
        async (payload) => getCongregationSettings(payload.congregationId, deps),
        options
    );
}

export async function runCongregationUpdateSettings(
    input: CongregationSettingsUpdateInput,
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<ActionExecutionResult<CongregationRecord>> {
    return executeAtomicAction(
        'congregation.updateSettings',
        input,
        actor,
        async (payload) => updateCongregationSettings(payload, deps),
        options
    );
}

export async function runDirectoryListFieldGroups(
    params: { congregationId?: string } = {},
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<ActionExecutionResult<FieldGroupRecord[]>> {
    return executeAtomicAction(
        'directory.listFieldGroups',
        params,
        actor,
        async (payload) => listDirectoryFieldGroups(payload.congregationId, deps),
        options
    );
}

export async function runDirectoryUpsertFieldGroup(
    input: UpsertFieldGroupInput,
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<ActionExecutionResult<FieldGroupRecord>> {
    return executeAtomicAction(
        'directory.upsertFieldGroup',
        input,
        actor,
        async (payload) => upsertDirectoryFieldGroup(payload, deps),
        options
    );
}

export async function runDirectoryListTags(
    params: { congregationId?: string } = {},
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<ActionExecutionResult<DirectoryTagRecord[]>> {
    return executeAtomicAction(
        'directory.listTags',
        params,
        actor,
        async (payload) => listDirectoryTags(payload.congregationId, deps),
        options
    );
}

export async function runDirectorySetPublisherTags(
    input: SetPublisherTagsInput,
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<ActionExecutionResult<{ publisherId: string; tags: string[] }>> {
    return executeAtomicAction(
        'directory.setPublisherTags',
        input,
        actor,
        async (payload) => setDirectoryPublisherTags(payload, deps),
        {
            ...options,
            target: options.target || { targetPublisherId: input.publisherId },
        }
    );
}

export async function runDirectoryQueryPublisherProfile(
    params: { publisherId?: string; name?: string },
    actor: ActionActorContext,
    options: ActionExecutionOptions = {},
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<ActionExecutionResult<UnifiedPublisherRecord | null>> {
    return executeAtomicAction(
        'directory.queryPublisherProfile',
        params,
        actor,
        async (payload) => {
            const list = await deps.listUnifiedPublishers();
            const targetId = payload.publisherId?.trim();
            const targetName = payload.name?.trim().toLowerCase();
            const found = list.find(pub => {
                if (targetId && String(pub.publisherId) === targetId) return true;
                if (targetName && pub.name.trim().toLowerCase() === targetName) return true;
                return false;
            }) ?? null;
            return { ok: true, data: found };
        },
        {
            ...options,
            target: options.target || { targetPublisherId: params.publisherId ?? null },
        }
    );
}
