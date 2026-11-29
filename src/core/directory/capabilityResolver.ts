/**
 * Resolvedor puro de Capabilities de Domínio (M2 / V-3, V-4, V-5, V-6).
 *
 * Uma única fonte determinística governa:
 * - UI 1 (Console Técnico de Governança e Crises — `governance.*`)
 * - UI 2 (Conversa RVM — ações DAV autorizadas)
 * - UI 3 (Experiência Celular Android — mini-apps exibidos na tela inicial)
 */

import {
    CANONICAL_CAPABILITY_CATALOG,
    filterNonGovernanceCapabilities,
    isTechnicalGovernanceCapability,
    type CanonicalCapabilityKey,
} from '../../contracts/canonicalPublisherContract';
import type { CapabilityGrantSource, Ui3MiniAppKey } from './types';

const ALL_ACTIVE_CAPABILITIES: CanonicalCapabilityKey[] = CANONICAL_CAPABILITY_CATALOG.map(
    (item) => item.key
);

const VALID_CAPABILITY_SET = new Set<string>(ALL_ACTIVE_CAPABILITIES);

export interface CapabilityGrantRecord {
    key: string;
    source: CapabilityGrantSource;
}

/**
 * Resolve o conjunto efetivo de capabilities respeitando estritamente a Invariante V-6:
 * - Admin Técnico (`isAdmin = true`) possui todas as capabilities (incluindo `governance.*`).
 * - Não-admin recebe apenas capabilities não-técnicas, EXCETO se concedidas via
 *   `source = 'manual_technical_admin'` explícito.
 */
export function resolveEffectiveCapabilities(params: {
    isAdmin: boolean;
    grants?: ReadonlyArray<CapabilityGrantRecord>;
    rawCapabilities?: ReadonlyArray<string>;
}): Set<CanonicalCapabilityKey> {
    if (params.isAdmin) {
        return new Set<CanonicalCapabilityKey>(ALL_ACTIVE_CAPABILITIES);
    }

    const out = new Set<CanonicalCapabilityKey>();

    if (params.grants && params.grants.length > 0) {
        for (const grant of params.grants) {
            if (!VALID_CAPABILITY_SET.has(grant.key)) continue;
            if (isTechnicalGovernanceCapability(grant.key) && grant.source !== 'manual_technical_admin') {
                continue;
            }
            out.add(grant.key as CanonicalCapabilityKey);
        }
    }

    if (params.rawCapabilities && params.rawCapabilities.length > 0) {
        for (const safeKey of filterNonGovernanceCapabilities(params.rawCapabilities)) {
            out.add(safeKey);
        }
    }

    return out;
}

export function canUseCapability(
    capabilities: ReadonlySet<CanonicalCapabilityKey>,
    key: CanonicalCapabilityKey
): boolean {
    return capabilities.has(key);
}

export type UiShellKey = 'classic_rvm' | 'conversa' | 'mobile' | 'desktop_suite';

export const UI_SHELL_CAPABILITY_MAP: Readonly<Record<UiShellKey, CanonicalCapabilityKey>> = {
    classic_rvm: 'governance.ui.classic_rvm',
    conversa: 'governance.ui.conversa',
    mobile: 'governance.ui.mobile',
    desktop_suite: 'governance.ui.desktop_suite',
};

export function canAccessGovernanceConsole(
    capabilities: ReadonlySet<CanonicalCapabilityKey>
): boolean {
    return capabilities.has('governance.console') || capabilities.has('governance.ui.classic_rvm');
}

/**
 * Concessão Nível 1 (Invariante V-7): valida se o usuário possui concessão explícita
 * do Administrador Técnico (`governance.ui.*`) para entrar em uma UI específica.
 */
export function canAccessUiShell(
    capabilities: ReadonlySet<CanonicalCapabilityKey>,
    shell: UiShellKey
): boolean {
    const required = UI_SHELL_CAPABILITY_MAP[shell];
    if (capabilities.has(required)) return true;
    if (shell === 'classic_rvm' && capabilities.has('governance.console')) return true;
    return false;
}

export function getAccessibleUiShells(
    capabilities: ReadonlySet<CanonicalCapabilityKey>
): UiShellKey[] {
    const all: UiShellKey[] = ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'];
    return all.filter((shell) => canAccessUiShell(capabilities, shell));
}

/**
 * Valida se uma solicitação de concessão de capabilities viola a trava dura V-6.
 * Retorna as chaves proibidas para o `source` informado.
 */
export function findGovernanceViolations(
    keys: ReadonlyArray<string>,
    source: CapabilityGrantSource
): string[] {
    if (source === 'manual_technical_admin') return [];
    return keys.filter((k) => isTechnicalGovernanceCapability(k));
}

/**
 * Deriva os mini-apps visíveis na tela inicial da futura UI 3 ("Celular Android" — V-5)
 * estritamente a partir das capabilities de domínio do usuário.
 */
export function getVisibleUi3MiniApps(
    capabilities: ReadonlySet<CanonicalCapabilityKey>
): Ui3MiniAppKey[] {
    const apps = new Set<Ui3MiniAppKey>();

    // Todo publicador autenticado tem acesso básico ao próprio calendário/designações quando habilitado
    if (capabilities.has('schedules.view') || capabilities.has('schedules.midweek.manage')) {
        apps.add('midweek');
    }
    if (
        capabilities.has('schedules.weekend.manage') ||
        capabilities.has('schedules.weekend.view_speakers')
    ) {
        apps.add('weekend');
    }
    if (
        capabilities.has('schedules.av.manage') ||
        capabilities.has('schedules.attendants.manage')
    ) {
        apps.add('support_av');
    }
    if (
        capabilities.has('schedules.cleaning.manage') ||
        capabilities.has('schedules.maintenance.manage')
    ) {
        apps.add('cleaning');
    }
    if (capabilities.has('schedules.field_ministry.manage')) {
        apps.add('field_ministry');
    }
    if (capabilities.has('schedules.public_witnessing.manage')) {
        apps.add('public_witnessing');
    }
    if (
        capabilities.has('reports.group.view') ||
        capabilities.has('reports.group.enter') ||
        capabilities.has('reports.field_service.enter') ||
        capabilities.has('attendance.enter')
    ) {
        apps.add('reports');
    }
    if (capabilities.has('territories.view') || capabilities.has('territories.manage')) {
        apps.add('territories');
    }
    if (
        capabilities.has('congregation.admin') ||
        capabilities.has('congregation.view_all') ||
        capabilities.has('congregation.update_privileges')
    ) {
        apps.add('directory');
    }
    if (capabilities.has('congregation.information_board')) {
        apps.add('announcements');
    }
    if (capabilities.has('calendar.sync')) {
        apps.add('calendar');
    }
    if (capabilities.has('governance.console')) {
        apps.add('governance_console');
    }

    return Array.from(apps);
}
