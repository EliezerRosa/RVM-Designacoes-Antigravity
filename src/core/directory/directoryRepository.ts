/**
 * Repositório encapsulado do Bounded Context `src/core/directory/` (M0–M2).
 *
 * Isola todas as leituras/RPCs das tabelas tipadas do MER, permitindo injeção
 * de dependência em testes unitários sem acoplar UIs diretamente ao Supabase.
 */

import { supabase } from '../../lib/supabase';
import type {
    CanonicalCapabilityKey,
    CanonicalCongregationRoleKey,
    CanonicalPrivilegeKey,
    CanonicalServiceStatus,
    ExternalIdentityLink,
} from '../../contracts/canonicalPublisherContract';
import type {
    Condition,
    Funcao,
    Gender,
    Publisher,
    PublisherPrivileges,
    PublisherPrivilegesBySection,
} from '../../types';
import {
    DEFAULT_CONGREGATION_ID,
    type CapabilityGrantSource,
    type CongregationRecord,
    type CongregationSettingsUpdateInput,
    type DirectoryTagRecord,
    type EffectiveUserCapabilities,
    type FieldGroupRecord,
    type SetPublisherTagsInput,
    type UnifiedPublisherRecord,
    type UpsertFieldGroupInput,
} from './types';

export interface DirectoryDataSource {
    listCongregations(): Promise<CongregationRecord[]>;
    listFieldGroups(congregationId?: string): Promise<FieldGroupRecord[]>;
    listUnifiedPublishers(congregationId?: string): Promise<UnifiedPublisherRecord[]>;
    getUnifiedPublisherById(publisherId: string): Promise<UnifiedPublisherRecord | null>;
    findPublisherIdsWithPrivilege(
        privilegeKey: CanonicalPrivilegeKey,
        congregationId?: string
    ): Promise<string[]>;
    findPublisherIdsWithRole(
        roleKey: CanonicalCongregationRoleKey,
        congregationId?: string
    ): Promise<string[]>;
    getMyEffectiveCapabilities(): Promise<EffectiveUserCapabilities>;
    upsertPublisherRpc(params: {
        id: string;
        data: Publisher;
        congregationId?: string;
        fieldGroupId?: string | null;
    }): Promise<{ id: string; congregationId: string; fieldGroupId: string | null }>;
    setPublisherPrivilegesRpc(params: {
        publisherId: string;
        privilegeKeys: CanonicalPrivilegeKey[];
        projectedPrivileges: PublisherPrivileges;
        projectedSections: PublisherPrivilegesBySection;
        isHelperOnly: boolean;
    }): Promise<{ publisherId: string; extendedPrivileges: CanonicalPrivilegeKey[]; updatedAt: string }>;
    setPublisherRolesRpc(params: {
        publisherId: string;
        roleKeys: CanonicalCongregationRoleKey[];
        primaryFuncao: Funcao;
    }): Promise<{ publisherId: string; congregationRoles: CanonicalCongregationRoleKey[]; funcao: Funcao; updatedAt: string }>;
    setPublisherCapabilitiesRpc(params: {
        publisherId: string;
        capabilityKeys: CanonicalCapabilityKey[];
        source: CapabilityGrantSource;
    }): Promise<{ publisherId: string; capabilities: CanonicalCapabilityKey[]; updatedAt: string }>;
    setPublisherFieldGroupRpc(params: {
        publisherId: string;
        fieldGroupId: string | null;
    }): Promise<{ publisherId: string; fieldGroupId: string | null; fieldGroupName: string | null; updatedAt: string }>;
    getCongregationSettingsRpc?(congregationId?: string): Promise<CongregationRecord>;
    updateCongregationSettingsRpc?(input: CongregationSettingsUpdateInput): Promise<CongregationRecord>;
    listFieldGroupsEnrichedRpc?(congregationId?: string): Promise<FieldGroupRecord[]>;
    upsertFieldGroupRpc?(input: UpsertFieldGroupInput): Promise<FieldGroupRecord>;
    listTagsRpc?(congregationId?: string): Promise<DirectoryTagRecord[]>;
    setPublisherTagsRpc?(input: SetPublisherTagsInput): Promise<{ publisherId: string; tags: string[] }>;
}

function mapUnifiedRow(row: Record<string, unknown>): UnifiedPublisherRecord {
    const raw = (row.raw_data || {}) as Publisher;
    return {
        id: String(row.id),
        congregationId: String(row.congregation_id || DEFAULT_CONGREGATION_ID),
        congregationName: String(row.congregation_name || ''),
        fieldGroupId: row.field_group_id ? String(row.field_group_id) : null,
        fieldGroupName: row.field_group_name ? String(row.field_group_name) : null,
        name: String(row.name || raw.name || ''),
        gender: (row.gender === 'sister' ? 'sister' : 'brother') as Gender,
        condition: (row.condition || raw.condition || 'Publicador') as Condition,
        funcao: (row.funcao ? String(row.funcao) : null) as Funcao,
        isBaptized: Boolean(row.is_baptized),
        isServing: row.is_serving !== false,
        isHelperOnly: Boolean(row.is_helper_only),
        serviceStatus: (row.service_status || 'baptized_publisher') as CanonicalServiceStatus,
        extendedPrivileges: Array.isArray(row.extended_privileges)
            ? (row.extended_privileges as CanonicalPrivilegeKey[])
            : [],
        congregationRoles: Array.isArray(row.congregation_roles)
            ? (row.congregation_roles as CanonicalCongregationRoleKey[])
            : [],
        domainCapabilities: Array.isArray(row.domain_capabilities)
            ? (row.domain_capabilities as CanonicalCapabilityKey[])
            : [],
        externalIdentities: Array.isArray(row.external_identities)
            ? (row.external_identities as ExternalIdentityLink[])
            : [],
        rawData: raw,
        createdAt: row.created_at ? String(row.created_at) : undefined,
    };
}

export const supabaseDirectoryDataSource: DirectoryDataSource = {
    async listCongregations(): Promise<CongregationRecord[]> {
        const { data, error } = await supabase
            .from('congregations')
            .select('*')
            .order('name');
        if (error) throw error;
        return (data || []).map((r: Record<string, unknown>) => ({
            id: String(r.id),
            congregationNumber: r.congregation_number ? String(r.congregation_number) : null,
            name: String(r.name),
            timezone: String(r.timezone || 'America/Sao_Paulo'),
            locale: String(r.locale || 'pt-BR'),
            midweekDow: Number(r.midweek_dow ?? 4),
            midweekTime: String(r.midweek_time || '19:30'),
            weekendDow: Number(r.weekend_dow ?? 7),
            weekendTime: String(r.weekend_time || '18:00'),
            isActive: Boolean(r.is_active),
        }));
    },

    async listFieldGroups(congregationId = DEFAULT_CONGREGATION_ID): Promise<FieldGroupRecord[]> {
        const { data, error } = await supabase
            .from('field_groups')
            .select('*')
            .eq('congregation_id', congregationId)
            .order('group_number');
        if (error) throw error;
        return (data || []).map((r: Record<string, unknown>) => ({
            id: String(r.id),
            congregationId: String(r.congregation_id),
            groupNumber: Number(r.group_number),
            name: String(r.name),
            overseerPublisherId: r.overseer_publisher_id ? String(r.overseer_publisher_id) : null,
            assistantPublisherId: r.assistant_publisher_id ? String(r.assistant_publisher_id) : null,
            isActive: Boolean(r.is_active),
        }));
    },

    async listUnifiedPublishers(congregationId = DEFAULT_CONGREGATION_ID): Promise<UnifiedPublisherRecord[]> {
        const { data, error } = await supabase
            .from('v_unified_publishers')
            .select('*')
            .eq('congregation_id', congregationId)
            .order('name');
        if (error) throw error;
        return (data || []).map((r) => mapUnifiedRow(r as Record<string, unknown>));
    },

    async getUnifiedPublisherById(publisherId: string): Promise<UnifiedPublisherRecord | null> {
        const { data, error } = await supabase
            .from('v_unified_publishers')
            .select('*')
            .eq('id', publisherId)
            .maybeSingle();
        if (error) throw error;
        return data ? mapUnifiedRow(data as Record<string, unknown>) : null;
    },

    async findPublisherIdsWithPrivilege(
        privilegeKey: CanonicalPrivilegeKey,
        congregationId = DEFAULT_CONGREGATION_ID
    ): Promise<string[]> {
        const { data, error } = await supabase
            .from('publisher_privileges')
            .select('publisher_id')
            .eq('congregation_id', congregationId)
            .eq('privilege_key', privilegeKey);
        if (error) throw error;
        return (data || []).map((r: Record<string, unknown>) => String(r.publisher_id));
    },

    async findPublisherIdsWithRole(
        roleKey: CanonicalCongregationRoleKey,
        congregationId = DEFAULT_CONGREGATION_ID
    ): Promise<string[]> {
        const { data, error } = await supabase
            .from('publisher_congregation_roles')
            .select('publisher_id')
            .eq('congregation_id', congregationId)
            .eq('role_key', roleKey);
        if (error) throw error;
        return (data || []).map((r: Record<string, unknown>) => String(r.publisher_id));
    },

    async getMyEffectiveCapabilities(): Promise<EffectiveUserCapabilities> {
        const { data, error } = await supabase.rpc('get_my_effective_capabilities');
        if (error || !data) {
            return {
                profileId: null,
                publisherId: null,
                isAdmin: false,
                congregationId: DEFAULT_CONGREGATION_ID,
                capabilities: [],
                congregationRoles: [],
            };
        }
        const rec = data as Record<string, unknown>;
        return {
            profileId: rec.profileId ? String(rec.profileId) : null,
            publisherId: rec.publisherId ? String(rec.publisherId) : null,
            isAdmin: Boolean(rec.isAdmin),
            congregationId: String(rec.congregationId || DEFAULT_CONGREGATION_ID),
            capabilities: Array.isArray(rec.capabilities)
                ? (rec.capabilities as CanonicalCapabilityKey[])
                : [],
            congregationRoles: Array.isArray(rec.congregationRoles)
                ? (rec.congregationRoles as CanonicalCongregationRoleKey[])
                : [],
        };
    },

    async upsertPublisherRpc(params) {
        const { data, error } = await supabase.rpc('directory_upsert_publisher', {
            p_id: params.id,
            p_data: params.data,
            p_congregation_id: params.congregationId || DEFAULT_CONGREGATION_ID,
            p_field_group_id: params.fieldGroupId ?? null,
        });
        if (error) throw error;
        const rec = (data || {}) as Record<string, unknown>;
        return {
            id: String(rec.id || params.id),
            congregationId: String(rec.congregationId || params.congregationId || DEFAULT_CONGREGATION_ID),
            fieldGroupId: rec.fieldGroupId ? String(rec.fieldGroupId) : null,
        };
    },

    async setPublisherPrivilegesRpc(params) {
        const { data, error } = await supabase.rpc('directory_set_publisher_privileges', {
            p_publisher_id: params.publisherId,
            p_privilege_keys: params.privilegeKeys,
            p_projected_privileges: params.projectedPrivileges,
            p_projected_sections: params.projectedSections,
            p_is_helper_only: params.isHelperOnly,
        });
        if (error) throw error;
        const rec = (data || {}) as Record<string, unknown>;
        return {
            publisherId: String(rec.publisherId || params.publisherId),
            extendedPrivileges: Array.isArray(rec.extendedPrivileges)
                ? (rec.extendedPrivileges as CanonicalPrivilegeKey[])
                : params.privilegeKeys,
            updatedAt: String(rec.updatedAt || new Date().toISOString()),
        };
    },

    async setPublisherRolesRpc(params) {
        const { data, error } = await supabase.rpc('directory_set_publisher_roles', {
            p_publisher_id: params.publisherId,
            p_role_keys: params.roleKeys,
            p_primary_funcao: params.primaryFuncao,
        });
        if (error) throw error;
        const rec = (data || {}) as Record<string, unknown>;
        return {
            publisherId: String(rec.publisherId || params.publisherId),
            congregationRoles: Array.isArray(rec.congregationRoles)
                ? (rec.congregationRoles as CanonicalCongregationRoleKey[])
                : params.roleKeys,
            funcao: (rec.funcao ? String(rec.funcao) : null) as Funcao,
            updatedAt: String(rec.updatedAt || new Date().toISOString()),
        };
    },

    async setPublisherCapabilitiesRpc(params) {
        const { data, error } = await supabase.rpc('directory_set_publisher_capabilities', {
            p_publisher_id: params.publisherId,
            p_capability_keys: params.capabilityKeys,
            p_source: params.source,
        });
        if (error) throw error;
        const rec = (data || {}) as Record<string, unknown>;
        return {
            publisherId: String(rec.publisherId || params.publisherId),
            capabilities: Array.isArray(rec.capabilities)
                ? (rec.capabilities as CanonicalCapabilityKey[])
                : params.capabilityKeys,
            updatedAt: String(rec.updatedAt || new Date().toISOString()),
        };
    },

    async setPublisherFieldGroupRpc(params) {
        const { data, error } = await supabase.rpc('directory_set_publisher_field_group', {
            p_publisher_id: params.publisherId,
            p_field_group_id: params.fieldGroupId,
        });
        if (error) throw error;
        const rec = (data || {}) as Record<string, unknown>;
        return {
            publisherId: String(rec.publisherId || params.publisherId),
            fieldGroupId: rec.fieldGroupId ? String(rec.fieldGroupId) : null,
            fieldGroupName: rec.fieldGroupName ? String(rec.fieldGroupName) : null,
            updatedAt: String(rec.updatedAt || new Date().toISOString()),
        };
    },

    async getCongregationSettingsRpc(congregationId = DEFAULT_CONGREGATION_ID): Promise<CongregationRecord> {
        const { data, error } = await supabase.rpc('congregation_get_settings', {
            p_congregation_id: congregationId,
        });
        if (error) throw error;
        return data as CongregationRecord;
    },

    async updateCongregationSettingsRpc(input: CongregationSettingsUpdateInput): Promise<CongregationRecord> {
        const { data, error } = await supabase.rpc('congregation_update_settings', {
            p_name: input.name,
            p_congregation_number: input.congregationNumber ?? null,
            p_timezone: input.timezone ?? 'America/Sao_Paulo',
            p_midweek_dow: input.midweekDow,
            p_midweek_time: input.midweekTime,
            p_weekend_dow: input.weekendDow,
            p_weekend_time: input.weekendTime,
            p_school_size: input.schoolSize,
            p_future_midweek_dow: input.futureMidweekDow ?? null,
            p_future_midweek_time: input.futureMidweekTime ?? null,
            p_future_weekend_dow: input.futureWeekendDow ?? null,
            p_future_weekend_time: input.futureWeekendTime ?? null,
            p_future_effective_date: input.futureEffectiveDate ?? null,
            p_congregation_id: input.congregationId ?? DEFAULT_CONGREGATION_ID,
        });
        if (error) throw error;
        return data as CongregationRecord;
    },

    async listFieldGroupsEnrichedRpc(congregationId = DEFAULT_CONGREGATION_ID): Promise<FieldGroupRecord[]> {
        const { data, error } = await supabase.rpc('directory_list_field_groups', {
            p_congregation_id: congregationId,
        });
        if (error) throw error;
        return Array.isArray(data) ? (data as FieldGroupRecord[]) : [];
    },

    async upsertFieldGroupRpc(input: UpsertFieldGroupInput): Promise<FieldGroupRecord> {
        const { data, error } = await supabase.rpc('directory_upsert_field_group', {
            p_group_number: input.groupNumber,
            p_name: input.name,
            p_overseer_publisher_id: input.overseerPublisherId ?? null,
            p_assistant_publisher_id: input.assistantPublisherId ?? null,
            p_is_active: input.isActive ?? true,
            p_id: input.id ?? null,
            p_congregation_id: input.congregationId ?? DEFAULT_CONGREGATION_ID,
        });
        if (error) throw error;
        return data as FieldGroupRecord;
    },

    async listTagsRpc(congregationId = DEFAULT_CONGREGATION_ID): Promise<DirectoryTagRecord[]> {
        const { data, error } = await supabase.rpc('directory_list_tags', {
            p_congregation_id: congregationId,
        });
        if (error) throw error;
        return Array.isArray(data) ? (data as DirectoryTagRecord[]) : [];
    },

    async setPublisherTagsRpc(input: SetPublisherTagsInput): Promise<{ publisherId: string; tags: string[] }> {
        const { data, error } = await supabase.rpc('directory_set_publisher_tags', {
            p_publisher_id: input.publisherId,
            p_tag_labels: input.tagLabels,
            p_congregation_id: input.congregationId ?? DEFAULT_CONGREGATION_ID,
        });
        if (error) throw error;
        return data as { publisherId: string; tags: string[] };
    },
};
