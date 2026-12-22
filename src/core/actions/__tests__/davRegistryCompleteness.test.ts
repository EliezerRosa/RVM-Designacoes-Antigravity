import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ATOMIC_ACTIONS,
  runAdminCanonical5WLog,
  runDirectoryQueryPublisherProfile,
  runMidweekDispatchStatusPdf,
  runMidweekEnqueueLocalNeeds,
  runMidweekListFsmRoleInversions,
  runMidweekRequestFsmRoleInversion,
  runSelfConfirmOrRefuseAssignment,
  runSelfQueryMyAssignments,
  runSelfRequestFsmRoleInversion,
  runSelfRespondFsmRoleInversion,
  type ActionActorContext,
} from '../index';
import type { DirectoryDataSource, UnifiedPublisherRecord } from '../../directory';
import type { LifecycleDataSource } from '../../lifecycle';
import type { TransversalDataSource } from '../../messaging';

const ADMIN_ACTOR: ActionActorContext = {
  isAdmin: true,
  actorPublisherId: 'pub-admin',
  capabilities: new Set(['governance.ui.classic_rvm', 'congregation.view_all', 'congregation.admin']),
};

const PUBLISHER_ACTOR: ActionActorContext = {
  isAdmin: false,
  actorPublisherId: 'pub-1',
  capabilities: new Set(['governance.ui.classic_rvm']),
};

test('DAV 100% executável: todo actionId em ATOMIC_ACTIONS possui handler em *Handlers.ts', () => {
  const actionsDir = path.resolve(process.cwd(), 'src', 'core', 'actions');
  const handlerFiles = fs.readdirSync(actionsDir).filter(f => f.endsWith('Handlers.ts'));
  const allHandlerCode = handlerFiles
    .map(f => fs.readFileSync(path.join(actionsDir, f), 'utf8'))
    .join('\n');

  const uncovered = ATOMIC_ACTIONS
    .map(spec => spec.actionId)
    .filter(id => !allHandlerCode.includes(`'${id}'`) && !allHandlerCode.includes(`"${id}"`));

  assert.deepEqual(
    uncovered,
    [],
    `Ações declaradas em ATOMIC_ACTIONS sem runner em *Handlers.ts: ${uncovered.join(', ')}`
  );
  assert.ok(ATOMIC_ACTIONS.length >= 110, `Esperava >= 110 ações DAV, encontrou ${ATOMIC_ACTIONS.length}`);
});

test('runAdminCanonical5WLog bloqueia não-admin (fail-closed) e executa para Admin técnico', async () => {
  let rpcCalled = false;
  const fakeDeps = {
    async getAdminCanonical5WLogRpc(params: Parameters<NonNullable<TransversalDataSource['getAdminCanonical5WLogRpc']>>[0]) {
      rpcCalled = true;
      return {
        daysBack: params.daysBack ?? 14,
        viewMode: params.viewMode ?? 'all',
        total: 1,
        limit: params.limit ?? 100,
        offset: params.offset ?? 0,
        returned: 1,
        summaryByCategory: { ERRO_TECNICO: 1 },
        summaryBySeverity: { error: 1 },
        items: [],
      };
    },
  } as unknown as TransversalDataSource;

  const denied = await runAdminCanonical5WLog({ daysBack: 7 }, PUBLISHER_ACTOR, {}, fakeDeps);
  assert.equal(denied.ok, false);
  assert.equal(rpcCalled, false, 'Não-admin não pode alcançar a RPC do Log Canônico 5W');

  const allowed = await runAdminCanonical5WLog(
    { daysBack: 7, viewMode: 'technical', severity: 'errors_only' },
    ADMIN_ACTOR,
    {},
    fakeDeps
  );
  assert.equal(allowed.ok, true);
  assert.equal(rpcCalled, true);
  assert.equal(allowed.data?.total, 1);
  assert.equal(allowed.data?.viewMode, 'technical');
});

test('runDirectoryQueryPublisherProfile encontra perfil por publisherId ou nome', async () => {
  const sample = [
    { id: 'pub-1', name: 'Carlos Alberto' },
    { id: 'pub-2', name: 'Maria Helena' },
  ] as unknown as UnifiedPublisherRecord[];
  const fakeDir = {
    async listUnifiedPublishers() {
      return sample;
    },
  } as unknown as DirectoryDataSource;

  const byId = await runDirectoryQueryPublisherProfile({ publisherId: 'pub-2' }, ADMIN_ACTOR, {}, fakeDir);
  assert.equal(byId.ok, true);
  assert.equal(byId.data?.name, 'Maria Helena');

  const byName = await runDirectoryQueryPublisherProfile({ name: 'carlos alberto' }, ADMIN_ACTOR, {}, fakeDir);
  assert.equal(byName.ok, true);
  assert.equal(byName.data?.id, 'pub-1');
});

test('runSelfQueryMyAssignments e runSelfConfirmOrRefuseAssignment enforçam escopo self_only', async () => {
  const fakeLifecycle = {
    async getWeekBoard() {
      return {
        weekId: '2026-12-14',
        scope: 'self_only',
        total: 2,
        counts: {},
        rows: [
          { id: 'p1', publisher_id: 'pub-1', week_id: '2026-12-14' },
          { id: 'p2', publisher_id: 'pub-2', week_id: '2026-12-14' },
        ],
      };
    },
  } as unknown as LifecycleDataSource;

  const own = await runSelfQueryMyAssignments({}, PUBLISHER_ACTOR, {}, fakeLifecycle);
  assert.equal(own.ok, true);
  assert.equal(own.data?.length, 1);
  assert.equal(own.data?.[0].publisher_id, 'pub-1');

  const cross = await runSelfQueryMyAssignments({ publisherId: 'pub-2' }, PUBLISHER_ACTOR, {}, fakeLifecycle);
  assert.equal(cross.ok, false);
  assert.equal(cross.deniedAtLevel, 'scope');

  const confirm = await runSelfConfirmOrRefuseAssignment(
    { token: 'tok-ok', response: 'confirmed' },
    PUBLISHER_ACTOR,
    { confirmed: true },
    {
      async submitConfirmationResponse(p) {
        return { accepted: true, response: p.response };
      },
    }
  );
  assert.equal(confirm.ok, true);
  assert.equal(confirm.data?.accepted, true);
});

test('Onda F4: runMidweekDispatchStatusPdf exige technical_admin + confirmação e runMidweekEnqueueLocalNeeds valida campos', async () => {
  let triggered = false;
  const fakeOps = {
    async enqueueLocalNeeds(input: { theme: string; assigneeName: string; targetWeek?: string | null }) {
      return {
        id: 'nl-1',
        theme: input.theme,
        assigneeName: input.assigneeName,
        orderPosition: 1,
        targetWeek: input.targetWeek ?? null,
        createdAt: '2026-12-12T10:00:00Z',
      };
    },
    async dispatchStatusPdf() {
      triggered = true;
      return { triggered: true, workflowId: 'status-pdf-bot.yml' };
    },
  };

  const deniedPdf = await runMidweekDispatchStatusPdf({}, PUBLISHER_ACTOR, { confirmed: true }, fakeOps);
  assert.equal(deniedPdf.ok, false);
  assert.equal(triggered, false);

  const allowedPdf = await runMidweekDispatchStatusPdf({}, ADMIN_ACTOR, { confirmed: true }, fakeOps);
  assert.equal(allowedPdf.ok, true);
  assert.equal(triggered, true);

  const nlOk = await runMidweekEnqueueLocalNeeds(
    { theme: 'Cuidado com a família', assigneeName: 'Ancião Exemplo', targetWeek: '2026-12-21' },
    ADMIN_ACTOR,
    { confirmed: true },
    fakeOps
  );
  assert.equal(nlOk.ok, true);
  assert.equal(nlOk.data?.orderPosition, 1);
});

test('Inversão Bilateral FSM: UI 2/3 restrita a self.requestFsmRoleInversion (Titular) e UI 1/4 restrita a midweek.requestFsmRoleInversion (Admin/SRVM)', async () => {
  const fakeInv = {
    async requestInversion(p: { partId: string; shell: string }) {
      return {
        ok: true,
        requestId: 'inv-1',
        titularName: 'Titular Teste',
        partnerName: 'Parceiro Teste',
        meetingLabel: 'quinta-feira, 17/12/2026',
        partTitle: '4. Iniciando conversas',
        message: `Enviado via ${p.shell}`,
      };
    },
    async respondInversion(p: { requestId: string; decision: 'accept' | 'decline'; shell: 'conversa' | 'mobile' }) {
      return {
        ok: true,
        decision: p.decision,
        requestId: p.requestId,
        newTitularName: p.decision === 'accept' ? 'Parceiro Teste' : 'Titular Teste',
        newAssistantName: p.decision === 'accept' ? 'Titular Teste' : 'Parceiro Teste',
        partTitle: '4. Iniciando conversas',
        meetingLabel: 'quinta-feira, 17/12/2026',
        message: `Respondido (${p.decision}) via ${p.shell}`,
      };
    },
    async listInversions() {
      return [];
    },
  };

  const mobilePub: ActionActorContext = {
    isAdmin: false,
    actorPublisherId: 'pub-1',
    capabilities: new Set(['governance.ui.mobile', 'governance.ui.conversa']),
  };

  // Titular na UI 3 consegue solicitar a própria parte
  const okMobile = await runSelfRequestFsmRoleInversion(
    { partId: 'part-1' },
    mobilePub,
    { shell: 'mobile', confirmed: true, target: { targetPublisherId: 'pub-1' } },
    fakeInv
  );
  assert.equal(okMobile.ok, true);

  // Titular NÃO pode solicitar via UI 4 (desktop_suite) nem na UI 1 (classic_rvm)
  const blockedSelfOnDesktop = await runSelfRequestFsmRoleInversion(
    { partId: 'part-1' },
    ADMIN_ACTOR,
    { shell: 'desktop_suite', confirmed: true },
    fakeInv
  );
  assert.equal(blockedSelfOnDesktop.ok, false);
  assert.equal(blockedSelfOnDesktop.deniedAtLevel, 'ui_gate');

  const blockedMgmtOnMobile = await runMidweekRequestFsmRoleInversion(
    { partId: 'part-1' },
    ADMIN_ACTOR,
    { shell: 'mobile', confirmed: true },
    fakeInv
  );
  assert.equal(blockedMgmtOnMobile.ok, false);
  assert.equal(blockedMgmtOnMobile.deniedAtLevel, 'ui_gate');

  // Admin/SRVM consegue encaminhar na UI 4 e UI 1
  const okDesktop = await runMidweekRequestFsmRoleInversion(
    { partId: 'part-1' },
    ADMIN_ACTOR,
    { shell: 'desktop_suite', confirmed: true },
    fakeInv
  );
  assert.equal(okDesktop.ok, true);

  // Leitura de pendências funciona sob RLS
  const listRes = await runMidweekListFsmRoleInversions({}, mobilePub, { shell: 'mobile' }, fakeInv);
  assert.equal(listRes.ok, true);

  // Parceiro afetado responde na UI 2 (conversa) e UI 3 (mobile)
  const respMobile = await runSelfRespondFsmRoleInversion(
    { requestId: 'inv-1', decision: 'accept' },
    mobilePub,
    { shell: 'mobile', confirmed: true, target: { targetPublisherId: 'pub-1' } },
    fakeInv
  );
  assert.equal(respMobile.ok, true);
  assert.equal(respMobile.data?.decision, 'accept');

  const respConversa = await runSelfRespondFsmRoleInversion(
    { requestId: 'inv-1', decision: 'decline' },
    mobilePub,
    { shell: 'conversa', confirmed: true, target: { targetPublisherId: 'pub-1' } },
    fakeInv
  );
  assert.equal(respConversa.ok, true);
  assert.equal(respConversa.data?.decision, 'decline');

  // UI 1 (classic_rvm) e UI 4 (desktop_suite) continuam BLOQUEADAS para aceitar/recusar inversão
  const blockedRespDesktop = await runSelfRespondFsmRoleInversion(
    { requestId: 'inv-1', decision: 'accept' },
    ADMIN_ACTOR,
    { shell: 'desktop_suite', confirmed: true },
    fakeInv
  );
  assert.equal(blockedRespDesktop.ok, false);
  assert.equal(blockedRespDesktop.deniedAtLevel, 'ui_gate');

  const blockedRespClassic = await runSelfRespondFsmRoleInversion(
    { requestId: 'inv-1', decision: 'accept' },
    ADMIN_ACTOR,
    { shell: 'classic_rvm', confirmed: true },
    fakeInv
  );
  assert.equal(blockedRespClassic.ok, false);
  assert.equal(blockedRespClassic.deniedAtLevel, 'ui_gate');
});
