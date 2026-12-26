import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseL0Grammar } from '../core/nlu/l0Grammar';
import { planTurn } from '../core/cardPlanner';
import { checkIntentPermission } from '../core/policyGuard';
import type { PermissionGate } from '../../../services/permissionService';
import {
  ATOMIC_ACTIONS,
  evaluateActionAccess,
  runAiSetBudgetPolicy,
  type ActionActorContext,
} from '../../../core/actions';
import type { CanonicalCapabilityKey } from '../../../contracts/canonicalPublisherContract';
import { createInitialContext } from '../core/conversationState';

function makeActor(caps: CanonicalCapabilityKey[], isAdmin = false): ActionActorContext {
  return {
    isAdmin,
    actorPublisherId: 'pub-23',
    actorCongregationId: 'cong-1',
    capabilities: new Set(caps),
  };
}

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
      selfPublisherId: 'pub-23',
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

describe('Onda 4 — Integração UI 2 (Conversa RVM) & Portão DAV M3/M5', () => {
  it('classifica em L0 ($0 de LLM) as 3 novas intenções de 7 estados, timeline e FinOps IA', () => {
    const r1 = parseL0Grammar('mostrar quadro de 7 estados da semana');
    assert.equal(r1.intentId, 'assignment-week-board');

    const r2 = parseL0Grammar('ver timeline de mensagens recentes');
    assert.equal(r2.intentId, 'messaging-timeline');

    const r3 = parseL0Grammar('consultar resumo finops de ia');
    assert.equal(r3.intentId, 'ai-finops-summary');
  });

  it('catálogo DAV alcança 124 ações e aplica trava V-6 (technical_admin) em ai.getFinOpsSummary, ai.setBudgetPolicy, governance.*SyncConfig, audit.getCanonical5WLog e midweek.dispatchStatusPdf', async () => {
    assert.equal(ATOMIC_ACTIONS.length, 124);
    assert.ok(ATOMIC_ACTIONS.some(a => a.actionId === 'calendar.getSubscriptionLink'));
    assert.ok(ATOMIC_ACTIONS.some(a => a.actionId === 'calendar.rotateSubscriptionLink'));

    const nonTechOverseer = makeActor([
      'governance.ui.conversa',
      'congregation.admin',
      'schedules.view',
      'schedules.midweek.manage',
    ]);
    assert.equal(
      evaluateActionAccess('assignment.getWeekBoard', nonTechOverseer, { shell: 'conversa' }).allowed,
      true
    );
    assert.equal(
      evaluateActionAccess('ai.getFinOpsSummary', nonTechOverseer, { shell: 'conversa' }).allowed,
      false
    );
    assert.equal(
      evaluateActionAccess('ai.setBudgetPolicy', nonTechOverseer, { shell: 'conversa' }).allowed,
      false
    );
    assert.equal(
      evaluateActionAccess('governance.getSyncConfig', nonTechOverseer, { shell: 'conversa' }).allowed,
      false
    );
    assert.equal(
      evaluateActionAccess('governance.setSyncConfig', nonTechOverseer, { shell: 'conversa' }).allowed,
      false
    );
    assert.equal(
      evaluateActionAccess('audit.getCanonical5WLog', nonTechOverseer, { shell: 'classic_rvm' }).allowed,
      false
    );
    assert.equal(
      evaluateActionAccess('midweek.dispatchStatusPdf', nonTechOverseer, { shell: 'classic_rvm' }).allowed,
      false
    );

    const nonTechGate = makeGate({
      isAdmin: false,
      capabilities: ['governance.ui.conversa', 'congregation.admin', 'schedules.view'],
    });
    assert.equal(checkIntentPermission('assignment-week-board', nonTechGate).allowed, true);
    assert.equal(checkIntentPermission('ai-finops-summary', nonTechGate).allowed, false);

    const techAdmin = makeActor(['governance.ui.conversa', 'governance.integrations']);
    assert.equal(
      evaluateActionAccess('ai.getFinOpsSummary', techAdmin, { shell: 'conversa' }).allowed,
      true
    );

    // Sem confirmed=true deve falhar antes do handler
    const unconfirmed = await runAiSetBudgetPolicy(
      { monthlyBudgetUsd: 5 },
      techAdmin,
      { shell: 'conversa', confirmed: false }
    );
    assert.equal(unconfirmed.ok, false);
    assert.equal(unconfirmed.deniedAtLevel, 'confirmation');
  });

  it('executa quadro semanal de 7 estados e FinOps IA no cardPlanner com portas injetadas', async () => {
    const ctx = createInitialContext();
    const adminPerm = makeGate({
      isAdmin: true,
      capabilities: ['governance.ui.conversa', 'governance.integrations', 'schedules.view'],
    });

    const boardTurn = await planTurn(
      parseL0Grammar('quadro de 7 estados da semana'),
      ctx,
      adminPerm,
      [],
      ['2026-12-07'],
      { publisherId: 'pub-23', publisherName: 'Admin', isAdmin: true },
      {
        lifecycleMessaging: {
          getWeekBoard: async () => ({
            ok: true,
            board: {
              weekId: '2026-12-07',
              scope: 'congregation',
              total: 2,
              counts: { ACCEPTED: 1, CONFLICTING_ABSENCE: 1 },
              rows: [
                {
                  id: 'p1',
                  week_id: '2026-12-07',
                  week_display: '7-13 dez',
                  part_date: '2026-12-10',
                  seq: 1,
                  section: 'Tesouros',
                  tipo_parte: 'Tesouros da Palavra de Deus',
                  part_title: 'Discurso',
                  funcao: 'Titular',
                  legacy_status: 'DESIGNADA',
                  publisher_id: '10',
                  publisher_name: 'Irmão A',
                  derived_state: 'ACCEPTED',
                  state_severity: 'ok',
                  state_reason_code: 'explicit_confirmation',
                  state_explanation_pt: 'Confirmado.',
                  has_sent_dispatch: true,
                  has_confirmed: true,
                  had_refusal: false,
                  needs_reassignment: false,
                  reassignment_reason: null,
                  is_substitution: false,
                  substituted_publisher_name: null,
                  has_absence_conflict: false,
                  has_schedule_collision: false,
                  is_tacit_eligible: true,
                  is_chairman_derived: false,
                  is_manual_override: false,
                },
              ],
            },
          }),
        },
      }
    );

    assert.equal(boardTurn.message.cardType, 'micro-panel');
    assert.ok(boardTurn.message.text.includes('2026-12-07'));

    const finopsTurn = await planTurn(
      parseL0Grammar('resumo finops de ia'),
      ctx,
      adminPerm,
      [],
      ['2026-12-07'],
      { publisherId: 'pub-23', publisherName: 'Admin', isAdmin: true },
      {
        lifecycleMessaging: {
          getFinOpsSummary: async () => ({
            ok: true,
            summary: {
              monthYm: '2026-11',
              monthlyBudgetUsd: 3.0,
              spentUsd: 0.12,
              utilizationPct: 4.0,
              warnThresholdPct: 80,
              hardStopPct: 100,
              killSwitchLevel: 'normal',
              l2ShadowMode: true,
              l3Enabled: true,
              totalDecisions: 100,
              deterministicDecisions: 95,
              deterministicRatio: 95.0,
              byLayer: [],
            },
          }),
        },
      }
    );

    assert.equal(finopsTurn.message.cardType, 'micro-panel');
    assert.ok(finopsTurn.message.text.includes('95%'));
    assert.ok(finopsTurn.message.text.includes('normal'));
  });
});
