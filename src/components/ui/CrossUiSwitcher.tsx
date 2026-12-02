/**
 * Seletor Cross-UI filtrado por V-7 Nível 1 (`src/components/ui/CrossUiSwitcher.tsx`).
 *
 * Exibe exclusivamente as interfaces para as quais o usuário possui concessão explícita
 * (`governance.ui.*`) ou perfil de Administrador Técnico, sem acoplar UI 1, UI 2 ou UI 3.
 */

import React, { useMemo } from 'react';
import type { CanonicalCapabilityKey } from '../../contracts/canonicalPublisherContract';
import {
  getAccessibleUiShells,
  type UiShellKey,
} from '../../core/directory/capabilityResolver';
import { resolveAppUrl } from '../../utils/appUrl';

export interface CrossUiLinkItem {
  readonly shell: UiShellKey;
  readonly shortLabel: string;
  readonly title: string;
  readonly href: string;
  readonly isCurrent: boolean;
}

const DEFAULT_DESKTOP_URL = 'https://rvm-desktop-ui.vercel.app';

export function resolveCrossUiLinks(params: {
  capabilities: ReadonlySet<CanonicalCapabilityKey> | ReadonlyArray<CanonicalCapabilityKey>;
  isAdmin: boolean;
  currentShell: UiShellKey;
  desktopUrl?: string;
  resolveLocalPath?: (relativePath: string) => string;
}): CrossUiLinkItem[] {
  const capSet =
    params.capabilities instanceof Set
      ? params.capabilities
      : new Set<CanonicalCapabilityKey>(params.capabilities);

  const shells: UiShellKey[] = params.isAdmin
    ? ['classic_rvm', 'conversa', 'mobile', 'desktop_suite']
    : getAccessibleUiShells(capSet);

  const localResolver = params.resolveLocalPath ?? resolveAppUrl;
  const desktopBase = (params.desktopUrl || DEFAULT_DESKTOP_URL).replace(/\/+$/, '');

  const meta: Record<UiShellKey, { shortLabel: string; title: string; href: string }> = {
    classic_rvm: {
      shortLabel: 'UI 1',
      title: 'UI 1 — Console Clássico RVM (Apostila, Motor M-0…M-12, Admin)',
      href: localResolver('index.html'),
    },
    conversa: {
      shortLabel: 'UI 2',
      title: 'UI 2 — Conversa RVM (Texto/Voz + DAV)',
      href: localResolver('conversa.html'),
    },
    mobile: {
      shortLabel: 'UI 3',
      title: 'UI 3 — Celular Android (Launcher JSON + DAV)',
      href: localResolver('mobile.html'),
    },
    desktop_suite: {
      shortLabel: 'UI 4',
      title: 'UI 4 — Console Desktop Modular (9 módulos DAV)',
      href: `${desktopBase}/`,
    },
  };

  return shells.map((shell) => ({
    shell,
    shortLabel: meta[shell].shortLabel,
    title: meta[shell].title,
    href: meta[shell].href,
    isCurrent: shell === params.currentShell,
  }));
}

interface CrossUiSwitcherProps {
  capabilities: ReadonlySet<CanonicalCapabilityKey> | ReadonlyArray<CanonicalCapabilityKey>;
  isAdmin: boolean;
  currentShell: UiShellKey;
  variant?: 'dark' | 'light';
}

export const CrossUiSwitcher: React.FC<CrossUiSwitcherProps> = ({
  capabilities,
  isAdmin,
  currentShell,
  variant = 'dark',
}) => {
  const desktopUrl =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_DESKTOP_UI_URL) ||
    DEFAULT_DESKTOP_URL;

  const links = useMemo(
    () =>
      resolveCrossUiLinks({
        capabilities,
        isAdmin,
        currentShell,
        desktopUrl,
      }),
    [capabilities, isAdmin, currentShell, desktopUrl]
  );

  // Se o usuário só tem acesso à UI atual, não polui o cabeçalho
  if (links.length <= 1) return null;

  const isDark = variant === 'dark';

  return (
    <nav
      aria-label="Alternar entre interfaces RVM"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: '2px 4px',
        borderRadius: '999px',
        border: isDark ? '1px solid rgba(148,163,184,0.28)' : '1px solid #cbd5e1',
        background: isDark ? 'rgba(15,23,42,0.55)' : '#f8fafc',
      }}
    >
      {links.map((item) =>
        item.isCurrent ? (
          <span
            key={item.shell}
            title={item.title}
            style={{
              fontSize: '0.7rem',
              fontWeight: 700,
              padding: '3px 8px',
              borderRadius: '999px',
              background: '#2563eb',
              color: '#ffffff',
              whiteSpace: 'nowrap',
            }}
          >
            {item.shortLabel}
          </span>
        ) : (
          <a
            key={item.shell}
            href={item.href}
            title={item.title}
            style={{
              fontSize: '0.7rem',
              fontWeight: 600,
              padding: '3px 8px',
              borderRadius: '999px',
              color: isDark ? '#cbd5e1' : '#334155',
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            {item.shortLabel}
          </a>
        )
      )}
    </nav>
  );
};
