import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MicroPanel } from '../ui/MicroPanel';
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

it('UI2 lists the conductor and reader separately without inventing a DAS for assemblies', async () => {
  const gate = makeGate({ capabilities: ['governance.ui.conversa', 'schedules.view'] });
  const row = {
    id: 'ficticio-1', meetingDate: '2027-01-03', chairmanPublisherId: 'p1',
    chairmanName: 'Presidente Teste', watchtowerConductorPublisherId: 'p2',
    watchtowerConductorName: 'Dirigente Teste', watchtowerReaderPublisherId: 'p3',
    watchtowerReaderName: 'Leitor Teste', speakerId: 'p4', speakerName: 'Orador Teste',
    speakerCongregationName: null, outlineNumber: null, talkTitle: 'Discurso Teste',
    hospitalityGroupName: null, isCircuitOverseerVisit: false, status: 'scheduled', notes: null,
  };
  const turn = await planTurn(
    parseL0Grammar('programação de fim de semana'), createInitialContext(), gate, [], [],
    { publisherId: 'pub-42', publisherName: 'Publicador Teste', isAdmin: false },
    { schedules: { listWeekendPrograms: async () => ({ ok: true, rows: [
      row,
      { ...row, id: 'ficticio-2', watchtowerConductorPublisherId: null, watchtowerConductorName: null },
      { ...row, id: 'ficticio-3', isAssemblyOrConvention: true },
    ] }) } }
  );
  const card = turn.message.cardData;
  assert.ok(card && 'items' in card && Array.isArray(card.items), turn.message.text);
  const first = card.items[0];
  assert.ok('subtitle' in first);
  assert.match(first.subtitle || '', /Dirigente de A Sentinela: Dirigente Teste/);
  assert.match(first.subtitle || '', /Leitor de A Sentinela: Leitor Teste/);
  const rendered = renderToStaticMarkup(React.createElement(MicroPanel, { cardData: card }));
  assert.match(rendered, /Dirigente de A Sentinela: Dirigente Teste/);
  assert.match(rendered, /Leitor de A Sentinela: Leitor Teste/);
  assert.ok(card.downloadLink?.content);
  assert.match(card.downloadLink.content, /Dirigente de A Sentinela: Dirigente Teste/);
  assert.match(card.downloadLink.content, /Leitor de A Sentinela: Leitor Teste/);
  for (const item of card.items.slice(1)) {
    assert.ok('subtitle' in item);
    assert.doesNotMatch(item.subtitle || '', /Dirigente de A Sentinela/);
  }
});
