/**
 * DirectoryPort — Adaptador da UI 2 (Conversa RVM) para o Portão Único DAV (`src/core/actions/`).
 *
 * Toda leitura/escrita de Diretório e Governança de UI passa estritamente pelas
 * Micro-Funções Atômicas de `src/core/actions/` (Nível 1 + Nível 2 + confirmação + RPCs soberanas).
 */

import {
  runDirectorySetFieldGroup,
  runGovernanceListUiAccess,
  runGovernanceSetUiAccess,
  type ActionActorContext,
  type GovernanceUiAccessRecord,
} from '../../../core/actions';
import type { UiShellKey } from '../../../core/directory/capabilityResolver';
import type { ActionExecutionResult } from './actionPort';

const SHELL_LABEL: Record<UiShellKey, string> = {
  classic_rvm: 'UI 1 (Console Original RVM)',
  conversa: 'UI 2 (Conversa RVM)',
  mobile: 'UI 3 (Celular Android)',
  desktop_suite: 'UI 4 (Console Desktop Modular)',
};

export interface DirectoryPortInterface {
  setFieldGroup(
    publisherId: string,
    publisherName: string,
    fieldGroupName: string | null,
    actor: ActionActorContext
  ): Promise<ActionExecutionResult>;
  setUiAccess(
    publisherId: string,
    publisherName: string,
    shell: UiShellKey,
    grant: boolean,
    actor: ActionActorContext
  ): Promise<ActionExecutionResult>;
  listUiAccess(
    actor: ActionActorContext
  ): Promise<{ ok: boolean; rows: GovernanceUiAccessRecord[]; error?: string }>;
}

export const directoryPort: DirectoryPortInterface = {
  async setFieldGroup(publisherId, publisherName, fieldGroupName, actor) {
    const res = await runDirectorySetFieldGroup(
      { publisherId, fieldGroupName },
      actor,
      { shell: 'conversa', confirmed: true, target: { targetPublisherId: publisherId } }
    );
    if (!res.ok) {
      return {
        success: false,
        actionType: 'UPDATE_PUBLISHER',
        message: res.error || 'Não foi possível atualizar o grupo de campo.',
      };
    }
    const targetLabel = fieldGroupName ? `Grupo "${fieldGroupName}"` : 'Sem grupo de campo';
    return {
      success: true,
      actionType: 'UPDATE_PUBLISHER',
      message: `Grupo de campo de ${publisherName} atualizado para ${targetLabel} via diretório soberano.`,
      details: { publisherId, fieldGroupName },
    };
  },

  async setUiAccess(publisherId, publisherName, shell, grant, actor) {
    const res = await runGovernanceSetUiAccess(
      { publisherId, shell, grant },
      actor,
      { shell: 'conversa', confirmed: true, target: { targetPublisherId: publisherId } }
    );
    if (!res.ok) {
      return {
        success: false,
        actionType: 'MANAGE_PERMISSIONS',
        message: res.error || 'Não foi possível alterar o acesso à interface.',
      };
    }
    const verb = grant ? 'concedido' : 'revogado';
    return {
      success: true,
      actionType: 'MANAGE_PERMISSIONS',
      message: `Acesso de entrada à ${SHELL_LABEL[shell]} ${verb} para ${publisherName}.`,
      details: { publisherId, shell, grant },
    };
  },

  async listUiAccess(actor) {
    const res = await runGovernanceListUiAccess(actor, { shell: 'conversa' });
    if (!res.ok) {
      return { ok: false, rows: [], error: res.error || 'Sem permissão para listar acessos de UI.' };
    }
    return { ok: true, rows: res.data || [] };
  },
};
