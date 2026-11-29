/**
 * PolicyGuard — Adaptador Somente-Leitura de Permissões da UI 2 (Conversa RVM)
 *
 * Conecta o PermissionGate canônico ao Portão Único de Micro-Funções Atômicas DAV
 * (`src/core/actions/`):
 * - Nível 1 (`checkConversaUiAccess`): valida `governance.ui.conversa` (Admin Técnico sempre passa).
 * - Nível 2 (`checkIntentPermission`): quando a intenção declara `atomicActionId`,
 *   valida diretamente via `evaluateActionAccess` (capabilities + escopo + trava dura V-6);
 *   demais intenções preservam retrocompatibilidade com `canAgentAction`.
 * Fail-closed.
 */

import type { PermissionGate } from '../../../services/permissionService';
import type { CanonicalCapabilityKey } from '../../../contracts/canonicalPublisherContract';
import {
  canEnterUiShell,
  evaluateActionAccess,
  type ActionActorContext,
} from '../../../core/actions';
import { getIntentContract } from './intentCatalog';

export interface PolicyCheckResult {
  allowed: boolean;
  actionType: string;
  reason?: string;
}

export function buildActorContextFromGate(
  gate: PermissionGate,
  actorPublisherId?: string | null
): ActionActorContext {
  const caps = typeof gate.getCapabilities === 'function' ? gate.getCapabilities() : [];
  const legacyActions =
    typeof gate.getAllowedAgentActions === 'function' ? gate.getAllowedAgentActions() : [];

  return {
    isAdmin: gate.isFullAdmin(),
    actorPublisherId: actorPublisherId ?? gate.getPublisherScope?.()?.selfPublisherId ?? null,
    capabilities: new Set<CanonicalCapabilityKey>(caps),
    legacyAllowedAgentActions: new Set<string>(legacyActions),
  };
}

/**
 * Concessão Nível 1 (Invariante V-7): verifica se o usuário possui autorização do
 * Administrador Técnico (`governance.ui.conversa`) para utilizar a UI 2 (Conversa RVM).
 */
export function checkConversaUiAccess(
  gate: PermissionGate,
  actorPublisherId?: string | null
): PolicyCheckResult {
  const actor = buildActorContextFromGate(gate, actorPublisherId);
  const decision = canEnterUiShell(actor, 'conversa');
  return {
    allowed: decision.allowed,
    actionType: 'UI_ACCESS_CONVERSA',
    reason: decision.reason,
  };
}

export function checkIntentPermission(
  intentId: string,
  gate: PermissionGate,
  actorPublisherId?: string | null
): PolicyCheckResult {
  const contract = getIntentContract(intentId);
  if (!contract) {
    return {
      allowed: false,
      actionType: 'UNKNOWN',
      reason: 'Intenção não catalogada no sistema.',
    };
  }

  // Intenções plugadas ao Portão Único de Micro-Funções Atômicas (DAV / V-7)
  if (contract.atomicActionId) {
    const actor = buildActorContextFromGate(gate, actorPublisherId);
    const decision = evaluateActionAccess(contract.atomicActionId, actor);
    return {
      allowed: decision.allowed,
      actionType: contract.actionType,
      reason: decision.reason,
    };
  }

  if (intentId === 'view-s1-consolidation' && !gate.canViewTab('monthly-reports') && !gate.isFullAdmin()) {
    return {
      allowed: false,
      actionType: contract.actionType,
      reason: 'A consolidação mensal S-1 é restrita aos responsáveis pelos Relatórios Mensais.',
    };
  }

  // Consultas sobre regras teocráticas, funcionalidades do sistema, controle de voz
  // e permissões próprias são sempre permitidas para qualquer usuário autenticado.
  if (intentId === 'explain-engine-rules' || intentId === 'control-voice-mode') {
    return {
      allowed: true,
      actionType: contract.actionType,
    };
  }

  const allowed = gate.canAgentAction(contract.actionType);
  if (!allowed) {
    return {
      allowed: false,
      actionType: contract.actionType,
      reason: 'Seu perfil de permissões não possui autorização para esta operação.',
    };
  }

  return {
    allowed: true,
    actionType: contract.actionType,
  };
}
