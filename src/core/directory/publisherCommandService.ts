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
    formatOperationalDisplayName,
    isPrivilegeAllowedForPublisher,
    normalizeCanonicalProfile,
    normalizeNamePart,
    normalizePublisherLookupKey,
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
    type CongregationRecord,
    type CongregationSettingsUpdateInput,
    type CreateDirectoryPublisherInput,
    type DirectoryCommandResult,
    type DirectoryTagRecord,
    type FieldGroupRecord,
    type SetPublisherCapabilitiesInput,
    type SetPublisherPrivilegesInput,
    type SetPublisherRolesInput,
    type SetPublisherTagsInput,
    type UpsertFieldGroupInput,
} from './types';

const VALID_ROLE_SET = new Set<string>(CANONICAL_CONGREGATION_ROLES.map((r) => r.key));

function generateId(): string {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
        return globalThis.crypto.randomUUID();
    }
    return `pub-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Cadastra ou atualiza um publicador de forma soberana no RVM (sem depender de nenhum sistema externo).
 * Quando `input.id` corresponde a um publicador existente, realiza merge não-destrutivo sobre `rawData`
 * preservando disponibilidade, vínculos familiares, privilégios, papéis e identidades externas.
 */
export async function createDirectoryPublisher(
    input: CreateDirectoryPublisherInput,
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<DirectoryCommandResult<{ id: string; publisher: Publisher; congregationId: string }>> {
    const existing = input.id?.trim()
        ? await deps.getUnifiedPublisherById(input.id.trim())
        : null;

    const prevCanonical = existing?.rawData?.canonicalProfile;
    const resolvedFirstName =
        input.firstName !== undefined ? normalizeNamePart(input.firstName) : (prevCanonical?.firstName ?? null);
    const resolvedMiddleName =
        input.middleName !== undefined ? normalizeNamePart(input.middleName) : (prevCanonical?.middleName ?? null);
    const resolvedLastName =
        input.lastName !== undefined ? normalizeNamePart(input.lastName) : (prevCanonical?.lastName ?? null);
    const resolvedNameSuffix =
        input.nameSuffix !== undefined ? normalizeNamePart(input.nameSuffix) : (prevCanonical?.nameSuffix ?? null);
    const resolvedPreferredName =
        input.preferredName !== undefined
            ? normalizeNamePart(input.preferredName)
            : (prevCanonical?.preferredName ?? null);

    const hasStructuredUpdate =
        input.firstName !== undefined ||
        input.lastName !== undefined ||
        input.nameSuffix !== undefined;
    const structuredOperationalName =
        resolvedFirstName && resolvedLastName
            ? formatOperationalDisplayName({
                  firstName: resolvedFirstName,
                  lastName: resolvedLastName,
                  nameSuffix: resolvedNameSuffix,
              })
            : '';

    const cleanName =
        normalizeNamePart(input.name) ||
        structuredOperationalName ||
        (hasStructuredUpdate ? formatOperationalDisplayName({
            firstName: resolvedFirstName,
            lastName: resolvedLastName,
            nameSuffix: resolvedNameSuffix,
        }) : '') ||
        '';

    if (!cleanName) {
        return { ok: false, error: 'Nome do publicador é obrigatório.' };
    }

    const serviceStatus =
        input.serviceStatus ||
        existing?.serviceStatus ||
        (input.isBaptized === false ? 'unbaptized_publisher' : 'baptized_publisher');
    const isBaptized =
        input.isBaptized !== undefined ? input.isBaptized : serviceStatus !== 'unbaptized_publisher';
    const isServing = serviceStatus !== 'inactive';

    const requestedPrivs = input.extendedPrivileges ?? existing?.extendedPrivileges ?? [];
    const allowedPrivs: CanonicalPrivilegeKey[] = [];
    const rejectedKeys: string[] = [];
    for (const key of requestedPrivs) {
        if (isPrivilegeAllowedForPublisher(key, { gender: input.gender, condition: input.condition, isBaptized })) {
            allowedPrivs.push(key);
        } else {
            rejectedKeys.push(key);
        }
    }

    const rawRoles = input.congregationRoles ?? existing?.congregationRoles ?? [];
    const validRoles = rawRoles.filter((r): r is CanonicalCongregationRoleKey =>
        VALID_ROLE_SET.has(r)
    );
    const primaryFuncao = resolvePrimaryCanonicalFuncao(validRoles, existing?.funcao ?? null);

    const existingElderStudent = Boolean(existing?.rawData?.privileges?.elderCanDoStudentParts);
    const { privileges, privilegesBySection, isHelperOnly } = projectLegacyPrivilegesFromCanonical(
        allowedPrivs,
        {
            gender: input.gender,
            condition: input.condition,
            isBaptized,
            preserveElderStudentParts: true,
            existingElderCanDoStudentParts: existingElderStudent,
        }
    );

    const nowIso = new Date().toISOString();
    const id = existing?.id || input.id?.trim() || generateId();
    const congregationId = input.congregationId || existing?.congregationId || DEFAULT_CONGREGATION_ID;

    const canonicalProfile = normalizeCanonicalProfile(
        {
            ...(prevCanonical || {}),
            congregationId,
            serviceStatus,
            birthDate: input.birthDate !== undefined ? input.birthDate : (prevCanonical?.birthDate ?? null),
            baptismDate: input.baptismDate !== undefined ? input.baptismDate : (prevCanonical?.baptismDate ?? null),
            fieldGroupName:
                input.fieldGroupName !== undefined
                    ? input.fieldGroupName
                    : (existing?.fieldGroupName ?? prevCanonical?.fieldGroupName ?? null),
            firstName: resolvedFirstName,
            middleName: resolvedMiddleName,
            lastName: resolvedLastName,
            nameSuffix: resolvedNameSuffix,
            preferredName: resolvedPreferredName,
            extendedPrivileges: allowedPrivs,
            congregationRoles: validRoles,
            domainCapabilities: input.domainCapabilities ?? existing?.domainCapabilities ?? [],
            updatedAt: nowIso,
        },
        { allowTechnicalGovernance: false }
    );

    const nextAliases = existing?.rawData?.aliases ? [...existing.rawData.aliases] : [];
    const addAliasIfNovel = (candidate: string | null | undefined) => {
        const clean = normalizeNamePart(candidate);
        if (!clean) return;
        const candidateKey = normalizePublisherLookupKey(clean);
        if (candidateKey === normalizePublisherLookupKey(cleanName)) return;
        const exists = nextAliases.some((a) => normalizePublisherLookupKey(a) === candidateKey);
        if (!exists) nextAliases.push(clean);
    };
    addAliasIfNovel(resolvedPreferredName);
    if (existing?.name) {
        const truncatedWithoutSuffix = [resolvedFirstName, resolvedLastName].filter(Boolean).join(' ');
        const isTruncatedSuffixCollision =
            Boolean(resolvedNameSuffix) &&
            normalizePublisherLookupKey(existing.name) === normalizePublisherLookupKey(truncatedWithoutSuffix);
        if (!isTruncatedSuffixCollision) {
            addAliasIfNovel(existing.name);
        }
    }

    const publisher: Publisher = existing
        ? {
              ...existing.rawData,
              id,
              name: cleanName,
              gender: input.gender,
              condition: input.condition,
              funcao: primaryFuncao,
              phone: input.phone !== undefined ? String(input.phone || '').trim() : existing.rawData.phone,
              email:
                  input.email !== undefined
                      ? String(input.email || '').trim() || undefined
                      : existing.rawData.email,
              isBaptized,
              isServing,
              ageGroup: input.ageGroup || existing.rawData.ageGroup || 'Adulto',
              isHelperOnly,
              privileges,
              privilegesBySection,
              aliases: nextAliases,
              canonicalProfile,
          }
        : {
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
              aliases: nextAliases,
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
            fieldGroupId: input.fieldGroupId !== undefined ? input.fieldGroupId : (existing?.fieldGroupId ?? null),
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

export async function getCongregationSettings(
    congregationId?: string,
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<DirectoryCommandResult<CongregationRecord>> {
    try {
        if (!deps.getCongregationSettingsRpc) {
            const list = await deps.listCongregations();
            if (!list[0]) return { ok: false, error: 'Congregação não localizada.' };
            return { ok: true, data: list[0] };
        }
        const data = await deps.getCongregationSettingsRpc(congregationId);
        return { ok: true, data };
    } catch (err: unknown) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}

export async function updateCongregationSettings(
    input: CongregationSettingsUpdateInput,
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<DirectoryCommandResult<CongregationRecord>> {
    if (!String(input.name || '').trim()) {
        return { ok: false, error: 'Nome da congregação é obrigatório.' };
    }
    if (input.schoolSize < 1 || input.schoolSize > 3) {
        return { ok: false, error: 'Número de salas deve estar entre 1 e 3.' };
    }
    if (!deps.updateCongregationSettingsRpc) {
        return { ok: false, error: 'RPC congregation_update_settings indisponível no provedor.' };
    }
    try {
        const data = await deps.updateCongregationSettingsRpc({
            ...input,
            name: input.name.trim(),
        });
        return { ok: true, data };
    } catch (err: unknown) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}

export async function listDirectoryFieldGroups(
    congregationId?: string,
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<DirectoryCommandResult<FieldGroupRecord[]>> {
    try {
        const data = deps.listFieldGroupsEnrichedRpc
            ? await deps.listFieldGroupsEnrichedRpc(congregationId)
            : await deps.listFieldGroups(congregationId);
        return { ok: true, data };
    } catch (err: unknown) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}

export async function upsertDirectoryFieldGroup(
    input: UpsertFieldGroupInput,
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<DirectoryCommandResult<FieldGroupRecord>> {
    if (!String(input.name || '').trim()) {
        return { ok: false, error: 'Nome do grupo de campo é obrigatório.' };
    }
    if (input.groupNumber < 1) {
        return { ok: false, error: 'Número do grupo deve ser >= 1.' };
    }
    if (
        input.overseerPublisherId &&
        input.assistantPublisherId &&
        input.overseerPublisherId === input.assistantPublisherId
    ) {
        return { ok: false, error: 'Dirigente e Ajudante não podem ser a mesma pessoa.' };
    }
    if (!deps.upsertFieldGroupRpc) {
        return { ok: false, error: 'RPC directory_upsert_field_group indisponível no provedor.' };
    }
    try {
        const data = await deps.upsertFieldGroupRpc({
            ...input,
            name: input.name.trim(),
        });
        return { ok: true, data };
    } catch (err: unknown) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}

export async function listDirectoryTags(
    congregationId?: string,
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<DirectoryCommandResult<DirectoryTagRecord[]>> {
    if (!deps.listTagsRpc) {
        return { ok: true, data: [] };
    }
    try {
        const data = await deps.listTagsRpc(congregationId);
        return { ok: true, data };
    } catch (err: unknown) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}

export async function setDirectoryPublisherTags(
    input: SetPublisherTagsInput,
    deps: DirectoryDataSource = supabaseDirectoryDataSource
): Promise<DirectoryCommandResult<{ publisherId: string; tags: string[] }>> {
    if (!String(input.publisherId || '').trim()) {
        return { ok: false, error: 'Publicador obrigatório para atualizar tags.' };
    }
    if (!deps.setPublisherTagsRpc) {
        return { ok: false, error: 'RPC directory_set_publisher_tags indisponível no provedor.' };
    }
    const cleanLabels = Array.from(
        new Set(input.tagLabels.map((s) => s.trim()).filter(Boolean))
    );
    try {
        const data = await deps.setPublisherTagsRpc({
            ...input,
            tagLabels: cleanLabels,
        });
        return { ok: true, data };
    } catch (err: unknown) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}
