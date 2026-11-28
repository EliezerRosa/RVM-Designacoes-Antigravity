/**
 * Tipos do Bounded Context `src/core/directory/` — Fatia de Ouro MER (M0–M2).
 *
 * 100% desacoplado de UI 1, UI 2, UI 3 e de pontes externas opcionais.
 */

import type {
    CanonicalCapabilityKey,
    CanonicalCongregationRoleKey,
    CanonicalPrivilegeKey,
    CanonicalServiceStatus,
    ExternalIdentityLink,
} from '../../contracts/canonicalPublisherContract';
import type { AgeGroup, Condition, Funcao, Gender, Publisher } from '../../types';

export const DEFAULT_CONGREGATION_ID = '40a1feb0-25eb-4290-9083-31c771248c5f';

export type CapabilityGrantSource =
    | 'manual_technical_admin'
    | 'manual_congregation'
    | 'projection'
    | 'migration';

export interface CongregationRecord {
    id: string;
    congregationNumber: string | null;
    name: string;
    timezone: string;
    locale: string;
    midweekDow: number;
    midweekTime: string;
    weekendDow: number;
    weekendTime: string;
    isActive: boolean;
}

export interface FieldGroupRecord {
    id: string;
    congregationId: string;
    groupNumber: number;
    name: string;
    overseerPublisherId: string | null;
    assistantPublisherId: string | null;
    isActive: boolean;
}

export interface UnifiedPublisherRecord {
    id: string;
    congregationId: string;
    congregationName: string;
    fieldGroupId: string | null;
    fieldGroupName: string | null;
    name: string;
    gender: Gender;
    condition: Condition;
    funcao: Funcao;
    isBaptized: boolean;
    isServing: boolean;
    isHelperOnly: boolean;
    serviceStatus: CanonicalServiceStatus;
    extendedPrivileges: CanonicalPrivilegeKey[];
    congregationRoles: CanonicalCongregationRoleKey[];
    domainCapabilities: CanonicalCapabilityKey[];
    externalIdentities: ExternalIdentityLink[];
    rawData: Publisher;
    createdAt?: string;
}

export interface EffectiveUserCapabilities {
    profileId: string | null;
    publisherId: string | null;
    isAdmin: boolean;
    congregationId: string;
    capabilities: CanonicalCapabilityKey[];
    congregationRoles: CanonicalCongregationRoleKey[];
}

export type Ui3MiniAppKey =
    | 'midweek'
    | 'weekend'
    | 'support_av'
    | 'cleaning'
    | 'field_ministry'
    | 'public_witnessing'
    | 'reports'
    | 'territories'
    | 'directory'
    | 'announcements'
    | 'calendar'
    | 'governance_console';

export interface CreateDirectoryPublisherInput {
    id?: string;
    congregationId?: string;
    fieldGroupId?: string | null;
    fieldGroupName?: string | null;
    name: string;
    gender: Gender;
    condition: Condition;
    serviceStatus?: CanonicalServiceStatus;
    isBaptized?: boolean;
    phone?: string;
    email?: string;
    ageGroup?: AgeGroup;
    preferredName?: string | null;
    birthDate?: string | null;
    baptismDate?: string | null;
    extendedPrivileges?: CanonicalPrivilegeKey[];
    congregationRoles?: CanonicalCongregationRoleKey[];
    domainCapabilities?: CanonicalCapabilityKey[];
}

export interface SetPublisherPrivilegesInput {
    publisherId: string;
    extendedPrivileges: CanonicalPrivilegeKey[];
    /** Mantém controle manual de `elderCanDoStudentParts` (default: true). */
    preserveElderStudentParts?: boolean;
    explicitElderCanDoStudentParts?: boolean;
}

export interface SetPublisherRolesInput {
    publisherId: string;
    congregationRoles: CanonicalCongregationRoleKey[];
}

export interface SetPublisherCapabilitiesInput {
    publisherId: string;
    capabilities: CanonicalCapabilityKey[];
    source: CapabilityGrantSource;
}

export interface DirectoryCommandResult<T = Record<string, unknown>> {
    ok: boolean;
    data?: T;
    rejectedKeys?: string[];
    error?: string;
}
