import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CanonicalCapabilityKey } from '../../../contracts/canonicalPublisherContract';
import type { PermissionGate } from '../../../services/permissionService';
import { createInitialContext } from '../core/conversationState';
import { parseL0Grammar } from '../core/nlu/l0Grammar';
import { checkIntentPermission } from '../core/policyGuard';
import { planTurn } from '../core/cardPlanner';

function makeGate(opts: { isAdmin?: boolean; capabilities?: CanonicalCapabilityKey[] }): PermissionGate {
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

const USER = { publisherId: 'pub-42', publisherName: 'Publicador Teste', isAdmin: false };

describe('Onda 3 · M7 — Territórios S-13 integrados na UI 2 Conversa', () => {
  it('L0 reconhece consultas e ações de territórios sem LLM', () => {
    assert.equal(parseL0Grammar('territórios disponíveis').intentId, 'territory-list-available');
    assert.equal(parseL0Grammar('meus territórios').intentId, 'territory-list-my');
    assert.equal(parseL0Grammar('quero pedir o território 12').intentId, 'territory-request');
    assert.equal(parseL0Grammar('devolver o território 12').intentId, 'territory-return');
    assert.equal(parseL0Grammar('pedidos de território pendentes').intentId, 'territory-list-requests');
    assert.equal(parseL0Grammar('resumo do S-13').intentId, 'territory-s13-summary');
  });

  it('PolicyGuard: publicador pode consultar/pedir; fila de pedidos e S-13 exigem territories.manage/view', () => {
    const pubGate = makeGate({ capabilities: ['governance.ui.conversa'] });
    assert.equal(checkIntentPermission('territory-list-available', pubGate).allowed, true);
    assert.equal(checkIntentPermission('territory-request', pubGate).allowed, false);
    assert.equal(checkIntentPermission('territory-list-requests', pubGate).allowed, false);
    assert.equal(checkIntentPermission('territory-s13-summary', pubGate).allowed, false);

    const fieldLeaderGate = makeGate({
      capabilities: ['governance.ui.conversa', 'territories.request'],
    });
    assert.equal(checkIntentPermission('territory-request', fieldLeaderGate).allowed, true);
    assert.equal(checkIntentPermission('territory-s13-summary', fieldLeaderGate).allowed, false);

    const servantGate = makeGate({
      capabilities: ['governance.ui.conversa', 'territories.manage', 'territories.view'],
    });
    assert.equal(checkIntentPermission('territory-list-requests', servantGate).allowed, true);
    assert.equal(checkIntentPermission('territory-s13-summary', servantGate).allowed, true);
  });

  it('planTurn lista territórios disponíveis via territoriesPort', async () => {
    const turn = await planTurn(
      parseL0Grammar('territórios disponíveis'),
      createInitialContext(),
      makeGate({ capabilities: ['governance.ui.conversa'] }),
      [],
      ['2026-12-07'],
      USER,
      {
        territories: {
          listAvailable: async () => ({
            ok: true,
            rows: [
              {
                id: 't-1',
                number: '7',
                neighborhoodName: 'Centro',
                kind: 'residential',
                hasMap: true,
                status: 'available',
                checkedOutAt: null,
                dueAt: null,
                lastCompletedAt: null,
                assigneeName: null,
                doNotCallCount: 0,
              },
            ],
          }),
        },
      }
    );
    assert.equal(turn.message.cardType, 'micro-panel');
    assert.match(turn.message.text, /1 território\(s\) disponível/);
  });

  it('planTurn monta prévia de pedido de território com confirmação humana pendente (para dirigente/SM/Ancião)', async () => {
    const turn = await planTurn(
      parseL0Grammar('quero pedir o território 7'),
      createInitialContext(),
      makeGate({ capabilities: ['governance.ui.conversa', 'territories.request'] }),
      [],
      ['2026-12-07'],
      USER,
      {
        territories: {
          listAvailable: async () => ({
            ok: true,
            rows: [
              {
                id: 't-1',
                number: '7',
                neighborhoodName: null,
                kind: 'residential',
                hasMap: true,
                status: 'available',
                checkedOutAt: null,
                dueAt: null,
                lastCompletedAt: null,
                assigneeName: null,
                doNotCallCount: 0,
              },
            ],
          }),
        },
      }
    );
    assert.equal(turn.message.cardType, 'action-preview');
    assert.equal(turn.updatedContext.pendingAction?.intentId, 'territory-request');
    assert.equal(turn.updatedContext.pendingAction?.params.territoryId, 't-1');
  });
});
