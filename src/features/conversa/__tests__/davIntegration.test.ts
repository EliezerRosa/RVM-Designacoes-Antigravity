import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CanonicalCapabilityKey } from '../../../contracts/canonicalPublisherContract';
import type { PermissionGate } from '../../../services/permissionService';
import type { Publisher } from '../../../types';
import { createInitialContext } from '../core/conversationState';
import { parseL0Grammar } from '../core/nlu/l0Grammar';
import { checkConversaUiAccess, checkIntentPermission } from '../core/policyGuard';
import { planTurn } from '../core/cardPlanner';

function makeGate(opts: {
  isAdmin?: boolean;
  capabilities?: CanonicalCapabilityKey[];
}): PermissionGate {
  const capSet = new Set<CanonicalCapabilityKey>(opts.capabilities || []);
  return {
    canViewTab: () => Boolean(opts.isAdmin),
    canAgentAction: () => Boolean(opts.isAdmin),
    canSeeSensitiveData: () => Boolean(opts.isAdmin),
    canSeeAgentControlPanel: () => Boolean(opts.isAdmin),
    canSendZap: () => Boolean(opts.isAdmin),
    getAccessLevel: () => (opts.isAdmin ? 'elder' : 'publisher'),
    getPublisherFilters: () => ({ accessLevel: opts.isAdmin ? 'all' : 'self' }),
    getPublisherScope: () => ({
      isAdmin: Boolean(opts.isAdmin),
      accessLevel: opts.isAdmin ? 'all' : 'self',
      selfPublisherId: 'pub-actor',
      canSeeSensitiveData: Boolean(opts.isAdmin),
      filters: { accessLevel: opts.isAdmin ? 'all' : 'self' },
    }),
    getAllowedAgentActions: () => [],
    hasCapability: (c) => Boolean(opts.isAdmin) || capSet.has(c),
    getCapabilities: () => Array.from(capSet),
    isFullAdmin: () => Boolean(opts.isAdmin),
    isLoaded: () => true,
    hasNoTabs: () => !opts.isAdmin,
  };
}

const samplePublishers: Publisher[] = [
  {
    id: 'pub-23',
    name: 'Edmardo Queiroz',
    gender: 'brother',
    condition: 'Ancião',
    funcao: 'Superintendente da Reunião Vida e Ministério',
    phone: '',
    isBaptized: true,
    isServing: true,
    ageGroup: 'Adulto',
    parentIds: [],
    isHelperOnly: false,
    canPairWithNonParent: true,
    privileges: {
      canGiveTalks: true,
      canGiveStudentTalks: false,
      canConductCBS: true,
      canReadCBS: true,
      canPray: true,
      canPreside: true,
    },
    privilegesBySection: {
      canParticipateInTreasures: true,
      canParticipateInMinistry: true,
      canParticipateInLife: true,
    },
    availability: { mode: 'always', exceptionDates: [], availableDates: [] },
    aliases: [],
  },
];

describe('Onda 0 — Integração Portão DAV na UI 2 (Conversa RVM)', () => {
  it('Nível 1: bloqueia entrada na UI 2 sem governance.ui.conversa e libera com concessão técnica ou Admin', () => {
    const pubWithoutGate = makeGate({ capabilities: ['schedules.view', 'congregation.admin'] });
    const pubWithGate = makeGate({ capabilities: ['governance.ui.conversa', 'schedules.view'] });
    const adminGate = makeGate({ isAdmin: true });

    assert.equal(checkConversaUiAccess(pubWithoutGate).allowed, false);
    assert.equal(checkConversaUiAccess(pubWithGate).allowed, true);
    assert.equal(checkConversaUiAccess(adminGate).allowed, true);
  });

  it('L0 reconhece novas intenções DAV de Diretório e Governança de UI sem custo de LLM', () => {
    const r1 = parseL0Grammar('liberar acesso à UI 4 para o Edmardo');
    assert.equal(r1.intentId, 'governance-set-ui-access');

    const r2 = parseL0Grammar('quem tem acesso às UIs?');
    assert.equal(r2.intentId, 'governance-list-ui-access');

    const r3 = parseL0Grammar('mover o Edmardo para o grupo 3');
    assert.equal(r3.intentId, 'directory-set-field-group');
  });

  it('PolicyGuard bloqueia governance-set-ui-access para não-admin mesmo com congregation.admin (V-6)', () => {
    const cca = makeGate({
      capabilities: ['governance.ui.conversa', 'congregation.admin'],
    });
    assert.equal(checkIntentPermission('governance-set-ui-access', cca).allowed, false);
    assert.equal(checkIntentPermission('directory-set-field-group', cca).allowed, true);
  });

  it('Fluxo completo na UI 2: preview + confirmação chama directoryPort.setUiAccess para UI 4', async () => {
    const adminGate = makeGate({ isAdmin: true });
    let capturedCall: { id: string; shell: string; grant: boolean } | null = null;

    const nluStep1 = parseL0Grammar('liberar acesso à UI 4 para o Edmardo');
    const turn1 = await planTurn(
      nluStep1,
      createInitialContext(),
      adminGate,
      samplePublishers,
      ['2026-12-07'],
      { publisherId: '3', publisherName: 'Eliezer Rosa', isAdmin: true },
      {
        directory: {
          setUiAccess: async (id, name, shell, grant) => {
            capturedCall = { id, shell, grant };
            return {
              success: true,
              actionType: 'MANAGE_PERMISSIONS',
              message: `Acesso de entrada à UI 4 concedido para ${name}.`,
            };
          },
        },
      }
    );

    assert.equal(turn1.message.cardType, 'action-preview');
    assert.ok(turn1.updatedContext.pendingAction);
    assert.equal(capturedCall, null); // Não executou antes da confirmação!

    const nluStep2 = parseL0Grammar('sim');
    const turn2 = await planTurn(
      nluStep2,
      turn1.updatedContext,
      adminGate,
      samplePublishers,
      ['2026-12-07'],
      { publisherId: '3', publisherName: 'Eliezer Rosa', isAdmin: true },
      {
        directory: {
          setUiAccess: async (id, name, shell, grant) => {
            capturedCall = { id, shell, grant };
            return {
              success: true,
              actionType: 'MANAGE_PERMISSIONS',
              message: `Acesso de entrada à UI 4 concedido para ${name}.`,
            };
          },
        },
      }
    );

    assert.deepEqual(capturedCall, { id: 'pub-23', shell: 'desktop_suite', grant: true });
    assert.match(turn2.message.text, /UI 4 concedido para Edmardo Queiroz/);
  });
});
