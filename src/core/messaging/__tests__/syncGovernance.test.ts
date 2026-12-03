import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SYNC_DOMAINS,
  isValidLocalConsoleUrl,
  setSyncGovernanceConfig,
  type SyncGovernanceConfig,
  type SyncGovernanceDataSource,
} from '../syncGovernance';
import {
  runGovernanceGetSyncConfig,
  runGovernanceSetSyncConfig,
  type ActionActorContext,
} from '../../actions';

function makeConfig(overrides: Partial<SyncGovernanceConfig> = {}): SyncGovernanceConfig {
  return {
    enabled: false,
    mode: 'dry_run',
    domains: { ...DEFAULT_SYNC_DOMAINS },
    firstSyncCompleted: { reports: false, territories: false },
    localConsoleUrl: 'http://localhost:4610',
    localConsoleLabel: 'Console Sync Local',
    updatedAt: '2026-12-03T15:00:00Z',
    updatedBy: 'admin',
    ...overrides,
  };
}

function makeFakeDeps(initial = makeConfig()): SyncGovernanceDataSource {
  let state = initial;
  return {
    async getSyncConfigRpc() {
      return state;
    },
    async setSyncConfigRpc(input) {
      state = {
        ...state,
        enabled: input.enabled ?? state.enabled,
        mode: input.mode ?? state.mode,
        domains: { ...state.domains, ...(input.domains ?? {}) },
        firstSyncCompleted: {
          ...state.firstSyncCompleted,
          ...(input.firstSyncCompleted ?? {}),
        },
        localConsoleUrl: input.localConsoleUrl ?? state.localConsoleUrl,
        localConsoleLabel: input.localConsoleLabel ?? state.localConsoleLabel,
      };
      return state;
    },
  };
}

const techAdmin: ActionActorContext = {
  actorPublisherId: 'admin-1',
  isAdmin: true,
  capabilities: new Set(['governance.ui.desktop_suite', 'governance.integrations']),
};

const regularElder: ActionActorContext = {
  actorPublisherId: 'elder-1',
  isAdmin: false,
  capabilities: new Set(['governance.ui.desktop_suite', 'congregation.admin']),
};

describe('Onda B0 — Governança de Sincronismo Bidirecional & Console Local (V-6)', () => {
  it('valida URLs seguras http/https para o Console Sync Local', () => {
    assert.equal(isValidLocalConsoleUrl('http://localhost:4610'), true);
    assert.equal(isValidLocalConsoleUrl('https://sync.local:4610/status'), true);
    assert.equal(isValidLocalConsoleUrl('javascript:alert(1)'), false);
    assert.equal(isValidLocalConsoleUrl(''), false);
  });

  it('bloqueia acesso de não-Admin Técnico em leitura e escrita (Trava V-6)', async () => {
    const deps = makeFakeDeps();
    const readDenied = await runGovernanceGetSyncConfig({}, regularElder, { shell: 'desktop_suite' }, deps);
    assert.equal(readDenied.ok, false);
    assert.equal(readDenied.deniedAtLevel, 'capability');

    const writeDenied = await runGovernanceSetSyncConfig(
      { enabled: true },
      regularElder,
      { shell: 'desktop_suite', confirmed: true },
      deps
    );
    assert.equal(writeDenied.ok, false);
    assert.equal(writeDenied.deniedAtLevel, 'capability');
  });

  it('exige confirmação humana explícita e permite ativação/domínios pelo Admin Técnico', async () => {
    const deps = makeFakeDeps();

    const unconfirmed = await runGovernanceSetSyncConfig(
      { enabled: true },
      techAdmin,
      { shell: 'desktop_suite', confirmed: false },
      deps
    );
    assert.equal(unconfirmed.ok, false);
    assert.equal(unconfirmed.deniedAtLevel, 'confirmation');

    const updated = await runGovernanceSetSyncConfig(
      { enabled: true, mode: 'apply', domains: { reports: true, territories: true } },
      techAdmin,
      { shell: 'desktop_suite', confirmed: true },
      deps
    );
    assert.equal(updated.ok, true);
    assert.equal(updated.data?.enabled, true);
    assert.equal(updated.data?.mode, 'apply');
    assert.equal(updated.data?.domains.reports, true);
    assert.equal(updated.data?.domains.territories, true);
    assert.equal(updated.data?.domains.midweek, true);

    const readBack = await runGovernanceGetSyncConfig({}, techAdmin, { shell: 'desktop_suite' }, deps);
    assert.equal(readBack.ok, true);
    assert.equal(readBack.data?.localConsoleUrl, 'http://localhost:4610');
  });

  it('rejeita URL inválida no serviço antes de chamar RPC', async () => {
    const deps = makeFakeDeps();
    await assert.rejects(
      () => setSyncGovernanceConfig({ localConsoleUrl: 'ftp://invalido' }, deps),
      /http:\/\/ ou https:\/\//
    );
  });
});
