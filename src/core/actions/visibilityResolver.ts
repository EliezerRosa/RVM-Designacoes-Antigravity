/**
 * Resolvedor Universal de Visibilidade e Autorização (`src/core/actions/visibilityResolver.ts`).
 *
 * Implementa a Concessão em 2 Níveis (Invariante V-7):
 * - Nível 1 (Portão de Entrada da UI): exige `governance.ui.*` concedido pelo Admin Técnico
 *   (ou `isAdmin = true`).
 * - Nível 2 (Micro-Função Atômica + Escopo): valida capability de domínio e escopo
 *   (`self_only` | `group_only` | `congregation` | `technical_admin`), filtrando abas,
 *   mini-apps, intenções e botões em QUALQUER UI.
 */

import { isTechnicalGovernanceCapability } from '../../contracts/canonicalPublisherContract';
import { humanizeCapabilityLabelPt, humanizeUiShellLabelPt } from '../humanizePt';
import {
    canAccessUiShell,
    getAccessibleUiShells,
    type UiShellKey,
} from '../directory/capabilityResolver';
import { getAtomicActionSpec, listAllAtomicActions } from './actionRegistry';
import type {
    ActionActorContext,
    ActionAuthDecision,
    ActionTargetScope,
    AtomicActionSpec,
} from './types';

/**
 * Micro-funções pessoais que admitem execução por familiar delegado ativo
 * (`public.family_delegations`, revalidado no banco via `is_active_family_delegate`).
 * Inversão bilateral FSM (`self.requestFsmRoleInversion` / `self.respondFsmRoleInversion`)
 * e gestão de delegações alheias ficam EXPLICITAMENTE fora desta lista (Decisão A2).
 */
export const DELEGABLE_SELF_ACTION_IDS: ReadonlySet<string> = new Set([
    'self.queryMyAssignments',
    'self.confirmOrRefuseAssignment',
    'self.registerAbsence',
    'absence.upsert',
    'absence.delete',
    'report.submitS4',
    'support.confirmSlot',
    'calendar.exportIcs',
    'calendar.getSubscriptionLink',
    'calendar.rotateSubscriptionLink',
]);

/**
 * Nível 1: valida se o ator pode entrar em uma UI específica (`classic_rvm`, `conversa`,
 * `mobile`, `desktop_suite`). Fail-closed.
 */
export function canEnterUiShell(actor: ActionActorContext, shell: UiShellKey): ActionAuthDecision {
    if (actor.isAdmin) {
        return { allowed: true, actionId: `ui.enter.${shell}` };
    }
    if (canAccessUiShell(actor.capabilities, shell)) {
        return { allowed: true, actionId: `ui.enter.${shell}` };
    }
    return {
        allowed: false,
        actionId: `ui.enter.${shell}`,
        deniedAtLevel: 'ui_gate',
        reason: `O acesso a ${humanizeUiShellLabelPt(shell)} exige liberação prévia do Administrador.`,
    };
}

export function getVisibleUiShells(actor: ActionActorContext): UiShellKey[] {
    if (actor.isAdmin) {
        return ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'];
    }
    return getAccessibleUiShells(actor.capabilities);
}

/**
 * Nível 2 (+ Nível 1 opcional quando `shell` é informado): decide se o ator pode ver/executar
 * uma Micro-Função Atômica específica sobre um alvo opcional.
 */
export function evaluateActionAccess(
    actionId: string,
    actor: ActionActorContext,
    options: { shell?: UiShellKey; target?: ActionTargetScope } = {}
): ActionAuthDecision {
    const spec = getAtomicActionSpec(actionId);
    if (!spec) {
        return {
            allowed: false,
            actionId,
            deniedAtLevel: 'unknown_action',
            reason: `Micro-função atômica "${actionId}" não catalogada.`,
        };
    }

    // Nível 1: Portão de Entrada da UI (quando avaliado no contexto de uma UI)
    if (options.shell) {
        if (!spec.uiExposure.shells.includes(options.shell)) {
            return {
                allowed: false,
                actionId,
                deniedAtLevel: 'ui_gate',
                reason: `Esta operação não está disponível em ${humanizeUiShellLabelPt(options.shell)}.`,
            };
        }
        const uiGate = canEnterUiShell(actor, options.shell);
        if (!uiGate.allowed) {
            return {
                allowed: false,
                actionId,
                deniedAtLevel: 'ui_gate',
                reason: uiGate.reason,
            };
        }
    }

    // Admin Técnico tem acesso integral (inclusive `governance.*`)
    if (actor.isAdmin) {
        return { allowed: true, actionId };
    }

    // Nível 2a: Validação de Capability (e trava V-6 para governança técnica)
    if (spec.requiredCapability === 'self') {
        if (!actor.actorPublisherId) {
            return {
                allowed: false,
                actionId,
                deniedAtLevel: 'scope',
                reason: 'Perfil sem publicador vinculado para operação pessoal.',
            };
        }
    } else {
        const hasCap = actor.capabilities.has(spec.requiredCapability);
        const isTech =
            spec.scopeRule === 'technical_admin' ||
            isTechnicalGovernanceCapability(spec.requiredCapability);

        if (isTech) {
            // Trava dura V-6: governança técnica JAMAIS cai em fallback legado
            if (!hasCap) {
                return {
                    allowed: false,
                    actionId,
                    deniedAtLevel: 'capability',
                    reason: `Ação restrita ao Administrador Técnico (${humanizeCapabilityLabelPt(spec.requiredCapability)}).`,
                };
            }
        } else {
            const hasLegacyFallback =
                Boolean(spec.legacyAgentAction) &&
                Boolean(actor.legacyAllowedAgentActions?.has(spec.legacyAgentAction!));

            if (!hasCap && !hasLegacyFallback) {
                const friendlyReason =
                    spec.requiredCapability === 'territories.request'
                        ? 'Apenas dirigentes de saída de campo, Servos Ministeriais, Anciãos ou o Servo de Territórios podem solicitar territórios.'
                        : `Seu perfil não possui permissão para esta operação (requer: ${humanizeCapabilityLabelPt(spec.requiredCapability)}).`;
                return {
                    allowed: false,
                    actionId,
                    deniedAtLevel: 'capability',
                    reason: friendlyReason,
                };
            }
        }
    }

    // Nível 2b: Validação de Escopo sobre o alvo (quando informado)
    const target = options.target;
    if (target) {
        if (
            target.targetCongregationId &&
            actor.actorCongregationId &&
            target.targetCongregationId !== actor.actorCongregationId
        ) {
            return {
                allowed: false,
                actionId,
                deniedAtLevel: 'scope',
                reason: 'Operação bloqueada: alvo pertence a outra congregação.',
            };
        }

        if (spec.scopeRule === 'self_only' && target.targetPublisherId) {
            const isSelfTarget = Boolean(
                actor.actorPublisherId && target.targetPublisherId === actor.actorPublisherId
            );
            const isDelegatedTarget = Boolean(
                DELEGABLE_SELF_ACTION_IDS.has(actionId) &&
                actor.delegatedPublisherIds?.has(target.targetPublisherId)
            );
            if (!isSelfTarget && !isDelegatedTarget) {
                return {
                    allowed: false,
                    actionId,
                    deniedAtLevel: 'scope',
                    reason: 'Esta operação permite atuar apenas sobre os seus próprios dados ou familiares delegados autorizados.',
                };
            }
        }

        if (spec.scopeRule === 'group_only' && target.targetFieldGroupId) {
            if (!actor.actorFieldGroupId || target.targetFieldGroupId !== actor.actorFieldGroupId) {
                return {
                    allowed: false,
                    actionId,
                    deniedAtLevel: 'scope',
                    reason: 'Esta operação é restrita aos publicadores do seu próprio grupo de campo.',
                };
            }
        }
    }

    return { allowed: true, actionId };
}

/**
 * Filtra todas as Micro-Funções Atômicas visíveis e autorizadas para uma UI específica.
 * Usado para montar menus, abas (UI 4), intenções (UI 2) e mini-apps (UI 3).
 */
export function getVisibleActionsForShell(
    actor: ActionActorContext,
    shell: UiShellKey
): AtomicActionSpec[] {
    if (!canEnterUiShell(actor, shell).allowed) {
        return [];
    }
    return listAllAtomicActions().filter(
        (spec) => evaluateActionAccess(spec.actionId, actor, { shell }).allowed
    );
}

/**
 * Deriva as abas/módulos visíveis internamente na futura UI 4 (Desktop Modular)
 * somente se o usuário possuir o gate de entrada `governance.ui.desktop_suite` (Nível 1)
 * + pelo menos 1 micro-função autorizada no respectivo módulo (Nível 2).
 */
export function getVisibleDesktopSuiteModules(actor: ActionActorContext): string[] {
    const actions = getVisibleActionsForShell(actor, 'desktop_suite');
    const modules = new Set<string>();
    for (const action of actions) {
        if (action.uiExposure.ui4Module) {
            modules.add(action.uiExposure.ui4Module);
        }
    }
    return Array.from(modules);
}
