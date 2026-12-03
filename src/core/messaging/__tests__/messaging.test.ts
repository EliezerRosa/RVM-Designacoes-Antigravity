import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { CanonicalCapabilityKey } from '../../../contracts/canonicalPublisherContract';
import {
  buildMessageDedupeKey,
  computeDeterministicRatio,
  evaluateKillSwitch,
  isLayerAllowedUnderKillSwitch,
  isValidCoAccessCodeFormat,
  normalizeCoAccessCode,
  renderActivityLogCsv,
  validateCoAccessCodeSnapshot,
  validateTemplateButtons,
  type TransversalDataSource,
} from '../index';
import {
  runActivityListCongregationLog,
  runAnnouncementArchive,
  runAnnouncementList,
  runAnnouncementUpsert,
  runCoAccessCreateCode,
  runCoAccessListCodes,
  runCoAccessRevokeCode,
  type ActionActorContext,
} from '../../actions';

describe('Onda 4 (M5) — Mensageria Unificada & FinOps IA', () => {
  it('aplica kill-switch progressivo (80% desliga L3/L4; 100% mantém L0/L1/L5 — RVM nunca para)', () => {
    const normal = evaluateKillSwitch(1.2, { monthlyBudgetUsd: 3.0 });
    assert.equal(normal.killSwitchLevel, 'normal');
    assert.equal(normal.utilizationPct, 40);
    assert.equal(isLayerAllowedUnderKillSwitch('L3_small_llm', normal.killSwitchLevel), true);

    const warn = evaluateKillSwitch(2.4, { monthlyBudgetUsd: 3.0 });
    assert.equal(warn.killSwitchLevel, 'degraded_l3_off');
    assert.equal(warn.utilizationPct, 80);
    assert.equal(isLayerAllowedUnderKillSwitch('L3_small_llm', warn.killSwitchLevel), false);
    assert.equal(isLayerAllowedUnderKillSwitch('L2_verifier', warn.killSwitchLevel), true);
    assert.equal(isLayerAllowedUnderKillSwitch('L0_rules', warn.killSwitchLevel), true);

    const hard = evaluateKillSwitch(3.0, { monthlyBudgetUsd: 3.0 });
    assert.equal(hard.killSwitchLevel, 'strict_l0_l1_only');
    assert.equal(isLayerAllowedUnderKillSwitch('L2_verifier', hard.killSwitchLevel), false);
    assert.equal(isLayerAllowedUnderKillSwitch('L0_rules', hard.killSwitchLevel), true);
    assert.equal(isLayerAllowedUnderKillSwitch('L1_cache', hard.killSwitchLevel), true);
    assert.equal(isLayerAllowedUnderKillSwitch('L5_human', hard.killSwitchLevel), true);
  });

  it('invariante I-M1: dedupe_key agrupa envios na mesma janela de 10 minutos e separa janelas distintas', () => {
    const t0 = Date.parse('2026-11-30T10:01:00Z');
    const tSameWindow = Date.parse('2026-11-30T10:09:50Z');
    const tNextWindow = Date.parse('2026-11-30T10:11:00Z');

    const k1 = buildMessageDedupeKey('RESUMO_PROXIMAS', 'pub-1', t0, 10);
    const k2 = buildMessageDedupeKey('RESUMO_PROXIMAS', 'pub-1', tSameWindow, 10);
    const k3 = buildMessageDedupeKey('RESUMO_PROXIMAS', 'pub-1', tNextWindow, 10);

    assert.equal(k1, k2);
    assert.notEqual(k1, k3);
  });

  it('valida limite de no máximo 3 botões nativos e calcula taxa determinística L0+L1', () => {
    assert.equal(
      validateTemplateButtons([
        { id: 'A', label: 'Confirmar' },
        { id: 'B', label: 'Recusar' },
        { id: 'C', label: 'Ajuda' },
      ]).valid,
      true
    );
    assert.equal(
      validateTemplateButtons([
        { id: 'A', label: '1' },
        { id: 'B', label: '2' },
        { id: 'C', label: '3' },
        { id: 'D', label: '4' },
      ]).valid,
      false
    );

    assert.equal(computeDeterministicRatio(0, 0), 100.0);
    assert.equal(computeDeterministicRatio(100, 92), 92.0);
  });

  it('mantém fronteira arquitetural isolada e vocabulário 100% neutro', () => {
    const dir = path.resolve(process.cwd(), 'src', 'core', 'messaging');
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.ts'))
      .map((f) => path.join(dir, f));

    const forbiddenImports = [/components\//, /features\//, /eligibilityService/, /zapiOrchestrator/];
    const forbiddenTerms = [new RegExp('hour' + 'glass', 'i'), new RegExp('hg' + '-sync', 'i')];
    const p6Mig = path.resolve(
      process.cwd(),
      'supabase',
      'migrations',
      '20261203063000_p6_announcements_activity_log_co_access.sql'
    );

    for (const file of [...files, ...(fs.existsSync(p6Mig) ? [p6Mig] : [])]) {
      const content = fs.readFileSync(file, 'utf-8');
      if (file.endsWith('.ts')) {
        for (const re of forbiddenImports) {
          assert.equal(re.test(content), false, `Import proibido em ${path.basename(file)}: ${re}`);
        }
      }
      for (const re of forbiddenTerms) {
        assert.equal(re.test(content), false, `Termo externo proibido em ${path.basename(file)}`);
      }
    }
  });
});

function makeActor(caps: CanonicalCapabilityKey[]): ActionActorContext {
  return {
    isAdmin: false,
    actorPublisherId: 'pub-10',
    actorCongregationId: 'cong-1',
    capabilities: new Set(caps),
  };
}

function makeTransversalDeps(calls: string[]): TransversalDataSource {
  return {
    async listAnnouncementsRpc() {
      calls.push('listAnnouncements');
      return { canManage: true, rows: [] };
    },
    async upsertAnnouncementRpc(input) {
      calls.push(`upsertAnnouncement:${input.title}`);
      return {
        id: input.id ?? 'ann-1',
        title: input.title,
        category: input.category ?? 'general',
        audience: input.audience ?? 'all',
        pinned: Boolean(input.pinned),
        isArchived: Boolean(input.isArchived),
      };
    },
    async archiveAnnouncementRpc(params) {
      calls.push(`archiveAnnouncement:${params.id}`);
      return { id: params.id, title: 'Aviso Teste', isArchived: params.archived ?? true };
    },
    async getCongregationActivityLogRpc(params) {
      calls.push(`activityLog:${params.daysBack ?? 30}`);
      return { daysBack: params.daysBack ?? 30, total: 1, byCategory: { midweek: 1 }, items: [] };
    },
    async listCoAccessCodesRpc() {
      calls.push('listCoCodes');
      return [];
    },
    async createCoAccessCodeRpc(params) {
      calls.push(`createCoCode:${params.label}`);
      return {
        id: 'co-1',
        label: params.label,
        code: 'SC-AB12-CD34',
        codePrefix: 'SC-AB12-****',
        expiresAt: '2026-12-17T00:00:00Z',
        validDays: params.validDays ?? 14,
      };
    },
    async revokeCoAccessCodeRpc(params) {
      calls.push(`revokeCoCode:${params.id}`);
      return { id: params.id, codePrefix: 'SC-AB12-****', revoked: true };
    },
    async validateCoAccessSnapshotRpc(code) {
      calls.push(`validateCo:${code}`);
      return {
        readOnly: true,
        serviceYear: 2027,
        generatedAt: '2026-12-03T00:00:00Z',
        codeMeta: {
          label: 'Visita SC',
          codePrefix: 'SC-AB12-****',
          expiresAt: '2026-12-17T00:00:00Z',
          accessCount: 1,
        },
        congregation: null,
        publishersSummary: {
          totalActive: 100,
          elders: 8,
          ministerialServants: 10,
          publishers: 82,
          regularPioneers: 20,
        },
        fieldGroups: [],
        regularPioneers: [],
        pastoralAttention: [],
        attendanceRecent: [],
        territoriesSummary: { total: 48, available: 48, checkedOut: 0, overdue: 0 },
        upcomingEvents: [],
        activeAnnouncements: [],
      };
    },
  };
}

describe('Fase 6 — Transversais (Quadro de Anúncios, Log Consolidado & Código SC)', () => {
  it('normaliza código SC, valida formato e exporta log consolidado em CSV determinístico', async () => {
    assert.equal(normalizeCoAccessCode('scab12cd34'), 'SC-AB12-CD34');
    assert.equal(normalizeCoAccessCode('  sc-ab12-cd34 '), 'SC-AB12-CD34');
    assert.equal(isValidCoAccessCodeFormat('SC-AB12-CD34'), true);
    assert.equal(isValidCoAccessCodeFormat('123'), false);

    const csv = renderActivityLogCsv([
      {
        id: 'act:1',
        occurredAt: '2026-12-03T06:00:00Z',
        category: 'announcements',
        action: 'announcement_published',
        actorLabel: 'Responsável "Quadro"',
        summary: 'Aviso; Assembleia de Circuito',
        status: 'PUBLISHED',
        sourceTable: 'congregation_announcements',
      },
    ]);
    const lines = csv.trimEnd().split('\r\n');
    assert.equal(lines.length, 2);
    assert.match(lines[1], /"Responsável ""Quadro""";"Aviso; Assembleia de Circuito"/);

    const calls: string[] = [];
    const snap = await validateCoAccessCodeSnapshot('scab12cd34', makeTransversalDeps(calls));
    assert.equal(snap.readOnly, true);
    assert.deepEqual(calls, ['validateCo:SC-AB12-CD34']);
  });

  it('aplica portão DAV fail-closed e confirmação humana em Anúncios, Log e Código SC', async () => {
    const calls: string[] = [];
    const deps = makeTransversalDeps(calls);

    const pub = makeActor(['governance.ui.desktop_suite']);
    const listOk = await runAnnouncementList({}, pub, { shell: 'desktop_suite' }, deps);
    assert.equal(listOk.ok, true);

    const pubDeniedUpsert = await runAnnouncementUpsert(
      { title: 'Teste' },
      pub,
      { shell: 'desktop_suite', confirmed: true },
      deps
    );
    assert.equal(pubDeniedUpsert.ok, false);
    assert.equal(pubDeniedUpsert.deniedAtLevel, 'capability');

    const pubDeniedLog = await runActivityListCongregationLog({}, pub, { shell: 'desktop_suite' }, deps);
    assert.equal(pubDeniedLog.ok, false);
    assert.equal(pubDeniedLog.deniedAtLevel, 'capability');

    const pubDeniedCo = await runCoAccessListCodes({}, pub, { shell: 'desktop_suite' }, deps);
    assert.equal(pubDeniedCo.ok, false);
    assert.equal(pubDeniedCo.deniedAtLevel, 'capability');

    const boardMgr = makeActor(['governance.ui.desktop_suite', 'congregation.information_board']);
    const unconfirmedAnn = await runAnnouncementUpsert(
      { title: 'Assembleia' },
      boardMgr,
      { shell: 'desktop_suite', confirmed: false },
      deps
    );
    assert.equal(unconfirmedAnn.ok, false);
    assert.equal(unconfirmedAnn.deniedAtLevel, 'confirmation');

    const okAnn = await runAnnouncementUpsert(
      { title: 'Assembleia', category: 'assembly', pinned: true },
      boardMgr,
      { shell: 'desktop_suite', confirmed: true },
      deps
    );
    assert.equal(okAnn.ok, true);

    const okArch = await runAnnouncementArchive(
      { id: 'ann-1', archived: true },
      boardMgr,
      { shell: 'desktop_suite', confirmed: true },
      deps
    );
    assert.equal(okArch.ok, true);

    const congAdmin = makeActor(['governance.ui.desktop_suite', 'congregation.view_all', 'congregation.admin']);
    const logOk = await runActivityListCongregationLog({ daysBack: 30 }, congAdmin, { shell: 'desktop_suite' }, deps);
    assert.equal(logOk.ok, true);

    const codesOk = await runCoAccessListCodes({}, congAdmin, { shell: 'desktop_suite' }, deps);
    assert.equal(codesOk.ok, true);

    const noConfCo = await runCoAccessCreateCode({ label: 'Visita' }, congAdmin, { shell: 'desktop_suite' }, deps);
    assert.equal(noConfCo.ok, false);
    assert.equal(noConfCo.deniedAtLevel, 'confirmation');

    const createCo = await runCoAccessCreateCode(
      { label: 'Visita Dez', validDays: 14 },
      congAdmin,
      { shell: 'desktop_suite', confirmed: true },
      deps
    );
    assert.equal(createCo.ok, true);
    assert.equal(createCo.data?.code, 'SC-AB12-CD34');

    const revokeCo = await runCoAccessRevokeCode(
      { id: 'co-1' },
      congAdmin,
      { shell: 'desktop_suite', confirmed: true },
      deps
    );
    assert.equal(revokeCo.ok, true);

    assert.deepEqual(calls, [
      'listAnnouncements',
      'upsertAnnouncement:Assembleia',
      'archiveAnnouncement:ann-1',
      'activityLog:30',
      'listCoCodes',
      'createCoCode:Visita Dez',
      'revokeCoCode:co-1',
    ]);
  });
});
