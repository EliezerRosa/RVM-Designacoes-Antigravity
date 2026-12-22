import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseL0Grammar } from '../core/nlu/l0Grammar';
import { CONVERSA_INTENTS } from '../core/intentCatalog';
import { checkIntentPermission } from '../core/policyGuard';
import { createInitialContext } from '../core/conversationState';
import { planTurn } from '../core/cardPlanner';
import { ATOMIC_ACTIONS } from '../../../core/actions';
import type { AssignmentBoardRow } from '../../../core/lifecycle';
import { createPermissionGate, type ResolvedPermissions } from '../../../services/permissionService';
import type { CanonicalCapabilityKey } from '../../../contracts/canonicalPublisherContract';

function makeGate(opts: { isAdmin?: boolean; capabilities?: CanonicalCapabilityKey[] }) {
  const perms: ResolvedPermissions = {
    tabs: new Set(),
    agentActions: new Set(['FETCH_DATA', 'QUERY_WEEK_ASSIGNMENTS', 'QUERY_PUBLISHER_LIST', 'GET_ANALYTICS']),
    blockedActions: new Set(),
    dataAccessLevel: opts.isAdmin ? 'all' : 'self',
    canSeeSensitiveData: Boolean(opts.isAdmin),
    canSeeAgentControlPanel: Boolean(opts.isAdmin),
    canSendZap: false,
    publisherFilters: { accessLevel: opts.isAdmin ? 'all' : 'self' },
    isAdmin: Boolean(opts.isAdmin),
    selfPublisherId: 'pub-1',
    capabilities: new Set(opts.capabilities || []),
    resolvedAt: Date.now(),
  };
  return createPermissionGate(perms);
}

describe('Onda F3 — Expansão Conversacional UI 2 (L0 $0 + Portão DAV)', () => {
  it('classifica em L0 ($0) todas as 10 novas intenções cotidianas e de auditoria 5W', () => {
    const cases: Array<[string, string]> = [
      ['ver anúncios da congregação', 'announcement-list'],
      ['próximos eventos especiais da congregação', 'events-list'],
      ['turnos do testemunho público', 'pw-list-shifts'],
      ['onde ficam os carrinhos do testemunho público', 'pw-list-locations'],
      ['listar oradores de discurso público', 'weekend-list-speakers'],
      ['quais são os grupos de campo', 'directory-list-field-groups'],
      ['horários das reuniões da congregação', 'congregation-settings'],
      ['consultar análise s-10', 'report-s10-analysis'],
      ['log consolidado de atividade', 'activity-congregation-log'],
      ['ver log canônico 5w', 'admin-canonical-5w-log'],
    ];

    for (const [phrase, expectedIntent] of cases) {
      const parsed = parseL0Grammar(phrase);
      assert.equal(parsed.intentId, expectedIntent, `Frase "${phrase}" esperava "${expectedIntent}", veio "${parsed.intentId}"`);
      assert.equal(parsed.resolvedBy, 'l0-grammar');
    }
  });

  it('todas as intenções DAV em CONVERSA_INTENTS apontam para atomicActionId válido e chegam a >= 29', () => {
    const validDav = new Set(ATOMIC_ACTIONS.map((a) => a.actionId));
    const davIntents = CONVERSA_INTENTS.filter((i) => Boolean(i.atomicActionId));
    for (const intent of davIntents) {
      assert.ok(validDav.has(intent.atomicActionId!), `atomicActionId inválido: ${intent.atomicActionId}`);
    }
    assert.ok(davIntents.length >= 29, `Esperava >= 29 intenções DAV na UI 2, encontrou ${davIntents.length}`);
  });

  it('bloqueia admin-canonical-5w-log para não-admin (fail-closed) e libera para Admin Técnico', () => {
    const pubGate = makeGate({ isAdmin: false, capabilities: ['governance.ui.conversa'] });
    assert.equal(checkIntentPermission('announcement-list', pubGate).allowed, true);
    assert.equal(checkIntentPermission('admin-canonical-5w-log', pubGate).allowed, false);

    const adminGate = makeGate({ isAdmin: true, capabilities: ['governance.ui.conversa', 'governance.integrations'] });
    assert.equal(checkIntentPermission('admin-canonical-5w-log', adminGate).allowed, true);
  });

  it('executa announcement-list e admin-canonical-5w-log no cardPlanner com portas injetadas', async () => {
    const ctx = createInitialContext();
    const adminGate = makeGate({ isAdmin: true, capabilities: ['governance.ui.conversa', 'governance.integrations'] });

    const annPlan = await planTurn(
      parseL0Grammar('ver anúncios da congregação'),
      ctx,
      adminGate,
      [],
      [],
      { publisherId: 'pub-1', isAdmin: true },
      {
        waveF3: {
          listAnnouncements: async () => ({
            ok: true,
            actionId: 'announcement.list',
            data: {
              canManage: true,
              rows: [
                {
                  id: 'a1',
                  title: 'Assembleia de Circuito',
                  body: 'Dia 20/12 no Salão de Assembleias.',
                  category: 'assembly',
                  audience: 'all',
                  pinned: true,
                  publishedAt: '2026-12-10T10:00:00Z',
                  expiresAt: null,
                  attachmentName: null,
                  attachmentUrl: null,
                  attachmentStoragePath: null,
                  attachmentMime: null,
                  attachmentSizeBytes: null,
                  isArchived: false,
                  isExpired: false,
                  createdBy: 'Admin',
                  updatedAt: null,
                },
              ],
            },
          }),
        },
      }
    );
    assert.equal(annPlan.message.intentId, 'announcement-list');
    assert.match(annPlan.message.text, /1 anúncio\(s\) ativo\(s\)/);

    const logPlan = await planTurn(
      parseL0Grammar('ver log canônico 5w'),
      ctx,
      adminGate,
      [],
      [],
      { publisherId: 'pub-1', isAdmin: true },
      {
        waveF3: {
          getCanonical5WLog: async () => ({
            ok: true,
            actionId: 'audit.getCanonical5WLog',
            data: {
              daysBack: 7,
              viewMode: 'all',
              total: 42,
              limit: 25,
              offset: 0,
              returned: 1,
              summaryByCategory: { MENSAGERIA: 42 },
              summaryBySeverity: { info: 41, error: 1 },
              items: [
                {
                  id: 'zapi:1',
                  occurredAt: '2026-12-11T10:00:00Z',
                  occurredAtBrt: '11/12/2026 07:00:00',
                  whoActor: 'Sistema (Z-API)',
                  whoActorRole: 'Automação',
                  whoTarget: 'Irmão Exemplo',
                  category: 'MENSAGERIA',
                  actionCode: 'PUBLICACAO_S89',
                  whatSummary: 'Convite S-89 enviado',
                  status: 'SUCCESS',
                  severity: 'info',
                  whereChannel: 'WhatsApp',
                  whereEntityType: 'workbook_part',
                  whereEntityId: 'p1',
                  weekId: '2026-12-14',
                  sourceTable: 'zapi_dispatch_log',
                  whyReason: 'Publicação semanal',
                  technicalDetails: {},
                },
              ],
            },
          }),
        },
      }
    );
    assert.equal(logPlan.message.intentId, 'admin-canonical-5w-log');
    assert.match(logPlan.message.text, /42 evento\(s\) · 1 erro\(s\)\/crítico\(s\)/);
  });

  it('Inversão Bilateral FSM na UI 2: L0 reconhece pedido do Titular, exibe prévia com aviso do WhatsApp e executa somente após "sim"', async () => {
    assert.equal(parseL0Grammar('quero inverter minha parte para ajudante').intentId, 'request-fsm-role-inversion');
    assert.equal(parseL0Grammar('ver pedidos de inversão').intentId, 'list-fsm-role-inversions');

    const ctx = createInitialContext();
    const pubGate = makeGate({ isAdmin: false, capabilities: ['governance.ui.conversa'] });
    let calledPartId = '';

    const ports = {
      waveF3: {
        queryMyAssignments: async () => ({
          ok: true,
          actionId: 'self.queryMyAssignments',
          data: [
            {
              id: 'part-demo-1',
              week_id: '2026-12-21',
              part_date: '2026-12-24',
              tipo_parte: 'Iniciando Conversas',
              part_title: '4. Iniciando conversas',
              funcao: 'Titular',
              publisher_id: 'pub-1',
              publisher_name: 'Publicador Teste',
              derived_state: 'PENDING' as const,
              state_explanation_pt: 'Aguardando confirmação',
              is_chairman_derived: false,
              is_substitution: false,
              substituted_publisher_name: null,
              needs_reassignment: false,
              reassignment_reason: null,
            } as unknown as AssignmentBoardRow,
          ],
        }),
        requestFsmRoleInversion: async (input: { partId: string }) => {
          calledPartId = input.partId;
          return {
            ok: true,
            actionId: 'self.requestFsmRoleInversion',
            data: {
              ok: true,
              requestId: 'req-1',
              titularName: 'Publicador Teste',
              partnerName: 'Parceiro Teste',
              meetingLabel: 'quinta-feira, 24/12/2026',
              partTitle: '4. Iniciando conversas',
              message: 'Pedido enviado para Parceiro Teste no WhatsApp.',
            },
          };
        },
        listFsmRoleInversions: async () => ({
          ok: true,
          actionId: 'midweek.listFsmRoleInversions',
          data: [],
        }),
      },
    };

    const preview = await planTurn(
      parseL0Grammar('quero inverter minha parte para ajudante'),
      ctx,
      pubGate,
      [],
      [],
      { publisherId: 'pub-1', isAdmin: false },
      ports
    );
    assert.equal(preview.message.cardType, 'action-preview');
    assert.match(preview.message.text, /botão no WhatsApp/i);
    assert.equal(calledPartId, '', 'Não pode disparar antes da confirmação humana');

    const confirmed = await planTurn(
      parseL0Grammar('sim'),
      preview.updatedContext,
      pubGate,
      [],
      [],
      { publisherId: 'pub-1', isAdmin: false },
      ports
    );
    assert.equal(calledPartId, 'part-demo-1');
    assert.match(confirmed.message.text, /Parceiro Teste no WhatsApp/);
  });
});
