/**
 * Serviço Soberano de Comandos do Diretório (`src/core/directory/publisherCommandService.ts`).
 *
 * Fornece ações determinísticas de domínio (prontas para UI 2 Conversa e UI 3 Celular Android)
 * para criar/inativar publicadores e gerenciar privilégios, papéis congregacionais, capabilities
 * e grupos de campo — validando regras estruturais (I-P3 e V-6) e mantendo 100% de compatibilidade
 * com o motor legado `M-0…M-12`.
 */

import {
    CANONICAL_CONGREGATION_ROLES,
    isPrivilegeAllowedForPublisher,
    normalizeCanonicalProfile,
    projectLegacyPrivilegesFromCanonical,
    resolvePrimaryCanonicalFuncao,
    type CanonicalCongregationRoleKey,
    type CanonicalPrivilegeKey,
} from '../../contracts/canonicalPublisherContract';
import type { Publisher } from '../../types';
import { findGovernanceViolations } from './capabilityResolver';
import { supabaseDirectoryDataSource, type DirectoryDataSource } from './directoryRepository';
import {
    DEFAULT_CONGREGATION_ID,
    type CreateDirectoryPublisherInput,
    type DirectoryCommandResult,
    type SetPublisherCapabilitiesInput,
    type SetPublisherPrivilegesInput,
    type SetPublisherRolesInput,
} from './types';

const VALID_ROLE_SET = new Set<string>(CANONICAL_CONGREGATION_ROLES.map((r) => r.key));

function generateId(): string {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
        return globalThis.crypto.randomUUID();
    }
    return `pub-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Cadastra um novo publicador de forma soberana no RVM (sem depender de nenhum sistema externo).
 */
export async function createDirectoryPublisher(
    input: CreateDirectoryPublisherInput,
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<DirectoryCommandResult<{ id: string; publisher: Publisher; congregationId: string }>> {
    const cleanName = String(input.name || '').trim();
    if (!cleanName) {
        return { ok: false, error: 'Nome do publicador é obrigatório.' };
    }

    const serviceStatus =
        input.serviceStatus ||
        (input.isBaptized === false ? 'unbaptized_publisher' : 'baptized_publisher');
    const isBaptized =
        input.isBaptized !== undefined ? input.isBaptized : serviceStatus !== 'unbaptized_publisher';
    const isServing = serviceStatus !== 'inactive';

    const requestedPrivs = input.extendedPrivileges || [];
    const allowedPrivs: CanonicalPrivilegeKey[] = [];
    const rejectedKeys: string[] = [];
    for (const key of requestedPrivs) {
        if (isPrivilegeAllowedForPublisher(key, { gender: input.gender, condition: input.condition, isBaptized })) {
            allowedPrivs.push(key);
        } else {
            rejectedKeys.push(key);
        }
    }

    const validRoles = (input.congregationRoles || []).filter((r): r is CanonicalCongregationRoleKey =>
        VALID_ROLE_SET.has(r)
    );
    const primaryFuncao = resolvePrimaryCanonicalFuncao(validRoles, null);

    // A2: elderCanDoStudentParts inicia false em CREATE (controle manual)
    const { privileges, privilegesBySection, isHelperOnly } = projectLegacyPrivilegesFromCanonical(
        allowedPrivs,
        {
            gender: input.gender,
            condition: input.condition,
            isBaptized,
            preserveElderStudentParts: true,
            existingElderCanDoStudentParts: false,
        }
    );

    const nowIso = new Date().toISOString();
    const id = input.id?.trim() || generateId();
    const congregationId = input.congregationId || DEFAULT_CONGREGATION_ID;

    const canonicalProfile = normalizeCanonicalProfile(
        {
            congregationId,
            serviceStatus,
            birthDate: input.birthDate ?? null,
            baptismDate: input.baptismDate ?? null,
            fieldGroupName: input.fieldGroupName ?? null,
            preferredName: input.preferredName ?? null,
            extendedPrivileges: allowedPrivs,
            congregationRoles: validRoles,
            domainCapabilities: input.domainCapabilities || [],
            updatedAt: nowIso,
        },
        { allowTechnicalGovernance: false }
    );

    const publisher: Publisher = {
        id,
        name: cleanName,
        gender: input.gender,
        condition: input.condition,
        funcao: primaryFuncao,
        phone: String(input.phone || '').trim(),
        email: String(input.email || '').trim() || undefined,
        isBaptized,
        isServing,
        ageGroup: input.ageGroup || 'Adulto',
        parentIds: [],
        isHelperOnly,
        canPairWithNonParent: true,
        privileges,
        privilegesBySection,
        availability: { mode: 'always', exceptionDates: [], availableDates: [] },
        aliases:
            input.preferredName && input.preferredName.trim() !== cleanName
                ? [input.preferredName.trim()]
                : [],
        isNotQualified: false,
        requestedNoParticipation: false,
        isIndefinitelyPaused: false,
        indefinitePauseReason: '',
        syntheticProfiles: [],
        source: 'manual',
        createdAt: nowIso,
        canonicalProfile,
    };

    try {
        const saved = await deps.upsertPublisherRpc({
            id,
            data: publisher,
            congregationId,
            fieldGroupId: input.fieldGroupId ?? null,
        });
        return {
            ok: true,
            data: { id: saved.id, publisher, congregationId: saved.congregationId },
            ...(rejectedKeys.length > 0 ? { rejectedKeys } : {}),
        };
    } catch (err: unknown) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}

/**
 * Atualiza privilégios de um publicador validando invariante estrutural I-P3 e projetando
 * automaticamente para `privileges` / `privilegesBySection` / `isHelperOnly` do motor M-0…M-12.
 */
export async function setDirectoryPublisherPrivileges(
    input: SetPublisherPrivilegesInput,
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<DirectoryCommandResult<{ publisherId: string; extendedPrivileges: CanonicalPrivilegeKey[] }>> {
    const current = await deps.getUnifiedPublisherById(input.publisherId);
    if (!current) {
        return { ok: false, error: `Publicador "${input.publisherId}" não encontrado.` };
    }

    const allowed: CanonicalPrivilegeKey[] = [];
    const rejectedKeys: string[] = [];
    for (const key of input.extendedPrivileges) {
        if (
            isPrivilegeAllowedForPublisher(key, {
                gender: current.gender,
                condition: current.condition,
                isBaptized: current.isBaptized,
            })
        ) {
            allowed.push(key);
        } else {
            rejectedKeys.push(key);
        }
    }

    const preserveElder = input.preserveElderStudentParts !== false;
    const existingElderFlag =
        input.explicitElderCanDoStudentParts !== undefined
            ? input.explicitElderCanDoStudentParts
            : Boolean(current.rawData?.privileges?.elderCanDoStudentParts);

    const projected = projectLegacyPrivilegesFromCanonical(allowed, {
        gender: current.gender,
        condition: current.condition,
        isBaptized: current.isBaptized,
        preserveElderStudentParts: preserveElder,
        existingElderCanDoStudentParts: existingElderFlag,
    });

    try {
        const res = await deps.setPublisherPrivilegesRpc({
            publisherId: current.id,
            privilegeKeys: allowed,
            projectedPrivileges: projected.privileges,
            projectedSections: projected.privilegesBySection,
            isHelperOnly: projected.isHelperOnly,
        });
        return {
            ok: true,
            data: { publisherId: res.publisherId, extendedPrivileges: res.extendedPrivileges },
            ...(rejectedKeys.length > 0 ? { rejectedKeys } : {}),
        };
    } catch (err: unknown) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}

/**
 * Atualiza responsabilidades congregacionais e recalcula a `funcao` canônica primária.
 */
export async function setDirectoryPublisherRoles(
    input: SetPublisherRolesInput,
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<DirectoryCommandResult<{ publisherId: string; congregationRoles: CanonicalCongregationRoleKey[]; funcao: string | null }>> {
    const current = await deps.getUnifiedPublisherById(input.publisherId);
    if (!current) {
        return { ok: false, error: `Publicador "${input.publisherId}" não encontrado.` };
    }

    const validRoles = Array.from(
        new Set(input.congregationRoles.filter((r): r is CanonicalCongregationRoleKey => VALID_ROLE_SET.has(r)))
    ).sort();
    const primaryFuncao = resolvePrimaryCanonicalFuncao(validRoles, current.funcao);

    try {
        const res = await deps.setPublisherRolesRpc({
            publisherId: current.id,
            roleKeys: validRoles,
            primaryFuncao,
        });
        return {
            ok: true,
            data: {
                publisherId: res.publisherId,
                congregationRoles: res.congregationRoles,
                funcao: res.funcao ? String(res.funcao) : null,
            },
        };
    } catch (err: unknown) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}

/**
 * Atualiza capabilities de domínio de um publicador com trava dura V-6 no domínio (e no SQL).
 */
export async function setDirectoryPublisherCapabilities(
    input: SetPublisherCapabilitiesInput,
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<DirectoryCommandResult<{ publisherId: string; capabilities: string[] }>> {
    const violations = findGovernanceViolations(input.capabilities, input.source);
    if (violations.length > 0) {
        return {
            ok: false,
            rejectedKeys: violations,
            error: `Invariante V-6: capabilities de governança técnica (${violations.join(', ')}) exigem source = 'manual_technical_admin'.`,
        };
    }

    try {
        const res = await deps.setPublisherCapabilitiesRpc({
            publisherId: input.publisherId,
            capabilityKeys: input.capabilities,
            source: input.source,
        });
        return {
            ok: true,
            data: { publisherId: res.publisherId, capabilities: res.capabilities },
        };
    } catch (err: unknown) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}

/**
 * Move publicador para outro grupo de campo (ou remove do grupo com `null`).
 */
export async function setDirectoryPublisherFieldGroup(
    publisherId: string,
    fieldGroupId: string | null,
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<DirectoryCommandResult<{ publisherId: string; fieldGroupId: string | null; fieldGroupName: string | null }>> {
    try {
        const res = await deps.setPublisherFieldGroupRpc({ publisherId, fieldGroupId });
        return {
            ok: true,
            data: {
                publisherId: res.publisherId,
                fieldGroupId: res.fieldGroupId,
                fieldGroupName: res.fieldGroupName,
            },
        };
    } catch (err: unknown) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}

/**
 * Soft-delete seguro de um publicador (preserva histórico, família e auditoria).
 */
export async function deactivateDirectoryPublisher(
    publisherId: string,
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<DirectoryCommandResult<{ publisherId: string }>> {
    const current = await deps.getUnifiedPublisherById(publisherId);
    if (!current) {
        return { ok: false, error: `Publicador "${publisherId}" não encontrado.` };
    }

    const nowIso = new Date().toISOString();
    const updatedPublisher: Publisher = {
        ...current.rawData,
        isServing: false,
        canonicalProfile: normalizeCanonicalProfile(
            {
                ...(current.rawData.canonicalProfile || {}),
                congregationId: current.congregationId,
                serviceStatus: 'inactive',
                extendedPrivileges: current.extendedPrivileges,
                congregationRoles: current.congregationRoles,
                domainCapabilities: current.domainCapabilities,
                updatedAt: nowIso,
            },
            { allowTechnicalGovernance: false }
        ),
    };

    try {
        await deps.upsertPublisherRpc({
            id: current.id,
            data: updatedPublisher,
            congregationId: current.congregationId,
            fieldGroupId: current.fieldGroupId,
        });
        return { ok: true, data: { publisherId: current.id } };
    } catch (err: unknown) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}
