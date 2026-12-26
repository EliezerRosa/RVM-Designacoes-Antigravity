import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CanonicalCapabilityKey } from '../../../contracts/canonicalPublisherContract';
import type { PermissionGate } from '../../../services/permissionService';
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

describe('Onda 2 · M6 — Escalas de Apoio, Fim de Semana e .ics integrados na UI 2 Conversa', () => {
  it('L0 reconhece consultas de Apoio, Fim de Semana e Exportação .ics sem LLM', () => {
    assert.equal(parseL0Grammar('exportar meu calendário .ics').intentId, 'calendar-export-ics');
    assert.equal(parseL0Grammar('programação de fim de semana').intentId, 'schedules-list-weekend');
    assert.equal(parseL0Grammar('ver escala de áudio e vídeo').intentId, 'schedules-list-support');
    assert.equal(parseL0Grammar('quem está na limpeza').intentId, 'schedules-list-support');
  });

  it('PolicyGuard libera .ics próprio para publicador na UI 2 e exige schedules.view para escalas gerais', () => {
    const pubGate = makeGate({ capabilities: ['governance.ui.conversa'] });
    assert.equal(checkIntentPermission('calendar-export-ics', pubGate).allowed, true);
    assert.equal(checkIntentPermission('schedules-list-weekend', pubGate).allowed, false);

    const viewerGate = makeGate({ capabilities: ['governance.ui.conversa', 'schedules.view'] });
    assert.equal(checkIntentPermission('schedules-list-weekend', viewerGate).allowed, true);
    assert.equal(checkIntentPermission('schedules-list-support', viewerGate).allowed, true);
  });

  it('planTurn executa exportMyCalendarIcs via schedulesPort', async () => {
    const pubGate = makeGate({ capabilities: ['governance.ui.conversa'] });
    const turn = await planTurn(
      parseL0Grammar('baixar minha agenda em .ics'),
      createInitialContext(),
      pubGate,
      [],
      ['2026-12-07'],
      { publisherId: 'pub-42', publisherName: 'Publicador Teste', isAdmin: false },
      {
        schedules: {
          exportMyCalendarIcs: async () => ({
            ok: true,
            count: 4,
            filename: 'rvm-agenda-pub-42.ics',
            icsContent: 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n',
          }),
        },
      }
    );

    assert.equal(turn.message.cardType, 'micro-panel');
    assert.match(turn.message.text, /4 evento\(s\)/);
    assert.match(turn.message.text, /rvm-agenda-pub-42\.ics/);
  });
});

it('Conversa: assinatura viva distinta da exportação estática',()=>{
 assert.equal(parseL0Grammar('sincronizar minha agenda').intentId,'calendar-subscribe');
 assert.equal(parseL0Grammar('baixar minha agenda em .ics').intentId,'calendar-export-ics');
});
