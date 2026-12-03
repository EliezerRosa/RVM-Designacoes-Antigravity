import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CanonicalCapabilityKey } from '../../../contracts/canonicalPublisherContract';
import { canShowLocalSyncConsoleLink, resolveCrossUiLinks } from '../CrossUiSwitcher';

describe('CrossUiSwitcher — Navegação entre UIs sob V-7 Nível 1', () => {
  it('Admin Técnico visualiza todas as 4 UIs com a UI atual destacada', () => {
    const links = resolveCrossUiLinks({
      capabilities: new Set<CanonicalCapabilityKey>(),
      isAdmin: true,
      currentShell: 'classic_rvm',
      desktopUrl: 'https://rvm-desktop-ui.vercel.app',
      resolveLocalPath: (p) => `/${p}`,
    });

    assert.deepEqual(
      links.map((l) => l.shell),
      ['classic_rvm', 'conversa', 'mobile', 'desktop_suite']
    );
    assert.equal(links.find((l) => l.shell === 'classic_rvm')?.isCurrent, true);
    assert.equal(links.find((l) => l.shell === 'desktop_suite')?.href, 'https://rvm-desktop-ui.vercel.app/');
  });

  it('Não-admin enxerga estritamente as UIs com concessão explícita governance.ui.* (fail-closed)', () => {
    const links = resolveCrossUiLinks({
      capabilities: new Set<CanonicalCapabilityKey>([
        'governance.ui.conversa',
        'governance.ui.mobile',
        'congregation.view_all',
      ]),
      isAdmin: false,
      currentShell: 'conversa',
      resolveLocalPath: (p) => `/${p}`,
    });

    assert.deepEqual(
      links.map((l) => l.shell),
      ['conversa', 'mobile']
    );
    assert.equal(links.find((l) => l.shell === 'conversa')?.isCurrent, true);
    assert.equal(links.find((l) => l.shell === 'desktop_suite'), undefined);
  });

  it('Link do Console Sync Local aparece exclusivamente para Admin Técnico (Trava V-6)', () => {
    assert.equal(canShowLocalSyncConsoleLink(true, new Set()), true);
    assert.equal(
      canShowLocalSyncConsoleLink(false, new Set<CanonicalCapabilityKey>(['governance.integrations'])),
      true
    );
    assert.equal(
      canShowLocalSyncConsoleLink(
        false,
        new Set<CanonicalCapabilityKey>(['congregation.admin', 'governance.ui.desktop_suite'])
      ),
      false
    );
  });
});
