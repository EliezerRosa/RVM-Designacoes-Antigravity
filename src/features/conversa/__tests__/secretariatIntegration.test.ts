import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CanonicalCapabilityKey } from '../../../contracts/canonicalPublisherContract';
import type { PermissionGate } from '../../../services/permissionService';
import type { Publisher } from '../../../types';
import { createInitialContext } from '../core/conversationState';
import { parseL0Grammar } from '../core/nlu/l0Grammar';
import { checkIntentPermission } from '../core/policyGuard';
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
      selfPublisherId: 'pub-42',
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

const samplePublishers: Publisher[] = [];

describe('Onda 1 · Bloco 1B — Secretaria (S-88 & S-4) integrada na UI 2 Conversa via DAV', () => {
  it('L0 reconhece intenções de Assistência S-88 e Relatórios S-4 sem custo de LLM', () => {
    assert.equal(
      parseL0Grammar('registrar assistência de hoje: 82 presenciais e 14 online').intentId,
      'secretariat-record-attendance'
    );
    assert.equal(parseL0Grammar('resumo s-88').intentId, 'secretariat-query-s88');
    assert.equal(
      parseL0Grammar('quem falta entregar relatório?').intentId,
      'secretariat-list-missing-reports'
    );
    assert.equal(
      parseL0Grammar('enviar meu relatório s-4: preguei, 2 estudos').intentId,
      'secretariat-submit-s4'
    );
  });

  it('PolicyGuard exige attendance.enter para lançar assistência e libera S-4 próprio para publicador com UI 2', () => {
    const pubGate = makeGate({ capabilities: ['governance.ui.conversa'] });
    assert.equal(checkIntentPermission('secretariat-record-attendance', pubGate).allowed, false);
    assert.equal(checkIntentPermission('secretariat-submit-s4', pubGate).allowed, true);

    const secGate = makeGate({
      capabilities: ['governance.ui.conversa', 'attendance.enter', 'reports.group.view'],
    });
    assert.equal(checkIntentPermission('secretariat-record-attendance', secGate).allowed, true);
    assert.equal(checkIntentPermission('secretariat-list-missing-reports', secGate).allowed, true);
  });

  it('Fluxo completo na UI 2: preview + confirmação chama secretariatPort.recordAttendance', async () => {
    const secGate = makeGate({
      capabilities: ['governance.ui.conversa', 'attendance.enter'],
    });
    let captured: { meetingDate?: string; inPersonCount: number; onlineCount?: number; meetingType: string } | null = null;

    const nlu1 = parseL0Grammar('registrar assistência fim de semana: 105 presenciais e 15 online');
    const turn1 = await planTurn(
      nlu1,
      createInitialContext(),
      secGate,
      samplePublishers,
      ['2026-11-30'],
      { publisherId: 'pub-42', publisherName: 'Secretário Teste', isAdmin: false },
      {
        secretariat: {
          recordAttendance: async (input) => {
            captured = input;
            return {
              success: true,
              actionType: 'UPDATE_PUBLISHER',
              message: `Assistência registrada: ${input.inPersonCount + (input.onlineCount ?? 0)} total.`,
            };
          },
        },
      }
    );

    assert.equal(turn1.message.cardType, 'action-preview');
    assert.ok(turn1.updatedContext.pendingAction);
    assert.equal(captured, null);

    const nlu2 = parseL0Grammar('sim');
    const turn2 = await planTurn(
      nlu2,
      turn1.updatedContext,
      secGate,
      samplePublishers,
      ['2026-11-30'],
      { publisherId: 'pub-42', publisherName: 'Secretário Teste', isAdmin: false },
      {
        secretariat: {
          recordAttendance: async (input) => {
            captured = input;
            return {
              success: true,
              actionType: 'UPDATE_PUBLISHER',
              message: `Assistência registrada: ${input.inPersonCount + (input.onlineCount ?? 0)} total.`,
            };
          },
        },
      }
    );

    assert.deepEqual(captured, {
      meetingDate: captured!.meetingDate,
      meetingType: 'weekend',
      inPersonCount: 105,
      onlineCount: 15,
    });
    assert.match(turn2.message.text, /120 total/);
  });
});
