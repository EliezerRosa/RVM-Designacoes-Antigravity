import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseL0Grammar } from '../core/nlu/l0Grammar';
import { createInitialContext } from '../core/conversationState';
import { planTurn } from '../core/cardPlanner';
import { createPermissionGate, type ResolvedPermissions } from '../../../services/permissionService';
import type { CanonicalCapabilityKey } from '../../../contracts/canonicalPublisherContract';
import type { FamilyDelegatorItem } from '../../../core/secretariat';

function makePublisherGate(capabilities: CanonicalCapabilityKey[] = ['governance.ui.conversa']) {
  const perms: ResolvedPermissions = {
    tabs: new Set(),
    agentActions: new Set(['FETCH_DATA']),
    blockedActions: new Set(),
    dataAccessLevel: 'self',
    canSeeSensitiveData: false,
    canSeeAgentControlPanel: false,
    canSendZap: false,
    publisherFilters: { accessLevel: 'self' },
    isAdmin: false,
    selfPublisherId: 'pub-actor',
    capabilities: new Set(capabilities),
    resolvedAt: Date.now(),
  };
  return createPermissionGate(perms);
}

const DELEGATORS: FamilyDelegatorItem[] = [
  {
    id: 'fd-1',
    delegatorPublisherId: 'pub-spouse',
    delegatorName: 'Clara Ficticia',
    canConfirmAssignments: true,
    canSubmitReport: true,
    canRegisterAbsence: true,
    isActive: true,
    notes: null,
    updatedAt: '2026-12-22T12:00:00Z',
  },
];

describe('Onda D2 — Delegação Familiar na UI 2 (Conversa RVM)', () => {
  it('L0 reconhece "minha família" / "quem posso representar" e renderiza painel de delegações', async () => {
    const nlu = parseL0Grammar('quem posso representar na minha família?');
    assert.equal(nlu.intentId, 'self-family-context');

    const turn = await planTurn(
      nlu,
      createInitialContext(),
      makePublisherGate(),
      [],
      [],
      { publisherId: 'pub-actor', publisherName: 'Lucas Ficticio', isAdmin: false, familyDelegators: DELEGATORS },
      {
        waveF3: {
          getFamilyContext: async () => ({
            ok: true,
            actionId: 'self.getFamilyContext',
            data: {
              actorPublisherId: 'pub-actor',
              targetPublisherId: 'pub-actor',
              delegators: DELEGATORS,
              delegates: [],
              suggestions: [],
            },
          }),
        },
      }
    );

    assert.equal(turn.message.cardType, 'micro-panel');
    assert.match(turn.message.text, /1 familiar/i);
  });

  it('S-4 em nome de familiar delegado exibe selo "Em nome de" e cita nome na confirmação', async () => {
    const nlu = parseL0Grammar('enviar meu relatório S-4 da minha esposa: preguei 2 estudos');
    assert.equal(nlu.intentId, 'secretariat-submit-s4');

    const turn = await planTurn(
      nlu,
      createInitialContext(),
      makePublisherGate(),
      [],
      [],
      { publisherId: 'pub-actor', publisherName: 'Lucas Ficticio', isAdmin: false, familyDelegators: DELEGATORS }
    );

    assert.equal(turn.message.cardType, 'action-preview');
    assert.equal(turn.message.cardData?.subtitle, '👤 Em nome de Clara Ficticia');
    assert.match(turn.message.text, /Clara Ficticia/);
  });

  it('Decisão A2: bloqueia inversão FSM solicitada em nome de familiar delegado', async () => {
    const nlu = parseL0Grammar('quero inverter a parte da minha esposa para ajudante');
    assert.equal(nlu.intentId, 'request-fsm-role-inversion');

    const turn = await planTurn(
      nlu,
      createInitialContext(),
      makePublisherGate(),
      [],
      [],
      { publisherId: 'pub-actor', publisherName: 'Lucas Ficticio', isAdmin: false, familyDelegators: DELEGATORS }
    );

    assert.notEqual(turn.message.cardType, 'action-preview');
    assert.match(turn.message.text, /exclusiva do próprio designado/i);
    assert.match(turn.message.text, /Clara Ficticia/);
  });
});
