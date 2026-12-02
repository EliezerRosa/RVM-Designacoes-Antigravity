/**
 * Validação estrita e serialização do Input JSON do Launcher Android (`src/features/mobile/launcher/schema.ts`).
 * Zero dependências externas (sem Zod) — compatível com browser e Node.
 */

import type {
  AgendaEventColor,
  LauncherAgendaEvent,
  LauncherAppDef,
  LauncherConfig,
  LauncherDockEntry,
  LauncherHomeItem,
  LauncherPage,
  LauncherShortcutTarget,
} from './types';
import type { UiShellKey } from '../../../core/directory/capabilityResolver';

const VALID_COLORS = new Set<AgendaEventColor>(['purple', 'indigo', 'lilac', 'blue', 'gold']);
const VALID_WALLPAPERS = new Set<LauncherConfig['wallpaper']>([
  'gradient:abyss',
  'gradient:dusk',
  'gradient:ocean',
]);
const VALID_SHORTCUTS = new Set<LauncherShortcutTarget>(['conversa', 'classic_rvm', 'desktop_suite', 'json-editor']);
const VALID_SHELLS = new Set<UiShellKey>(['classic_rvm', 'conversa', 'mobile', 'desktop_suite']);

function isObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function assertNonEmptyString(v: unknown, path: string): string {
  if (typeof v !== 'string' || !v.trim()) {
    throw new Error(`${path}: deve ser uma string não vazia`);
  }
  return v.trim();
}

function assertIntInRange(v: unknown, min: number, max: number, path: string): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
    throw new Error(`${path}: deve ser inteiro entre ${min} e ${max}`);
  }
  return v;
}

function parseAppDef(raw: unknown, idx: number): LauncherAppDef {
  const path = `apps[${idx}]`;
  if (!isObject(raw)) throw new Error(`${path}: deve ser um objeto`);
  const id = assertNonEmptyString(raw.id, `${path}.id`);
  const name = assertNonEmptyString(raw.name, `${path}.name`);
  const iconRaw = isObject(raw.icon) ? raw.icon : {};
  const symbol = typeof iconRaw.symbol === 'string' && iconRaw.symbol.trim() ? iconRaw.symbol.trim() : name.slice(0, 2).toUpperCase();
  const bg = typeof iconRaw.bg === 'string' && iconRaw.bg.trim() ? iconRaw.bg.trim() : '#2563eb';
  const fg = typeof iconRaw.fg === 'string' && iconRaw.fg.trim() ? iconRaw.fg.trim() : '#ffffff';

  const actionId = typeof raw.actionId === 'string' && raw.actionId.trim() ? raw.actionId.trim() : undefined;
  const shortcut =
    typeof raw.shortcut === 'string' && VALID_SHORTCUTS.has(raw.shortcut as LauncherShortcutTarget)
      ? (raw.shortcut as LauncherShortcutTarget)
      : undefined;
  const requiredShell =
    typeof raw.requiredShell === 'string' && VALID_SHELLS.has(raw.requiredShell as UiShellKey)
      ? (raw.requiredShell as UiShellKey)
      : undefined;

  return {
    id,
    name,
    actionId,
    shortcut,
    requiredShell,
    description: typeof raw.description === 'string' ? raw.description : undefined,
    icon: { symbol, bg, fg },
    badgeCount: typeof raw.badgeCount === 'number' && raw.badgeCount > 0 ? Math.trunc(raw.badgeCount) : undefined,
  };
}

function parseHomeItem(raw: unknown, pageIdx: number, itemIdx: number): LauncherHomeItem {
  const path = `pages[${pageIdx}].items[${itemIdx}]`;
  if (!isObject(raw)) throw new Error(`${path}: deve ser um objeto`);
  const id = assertNonEmptyString(raw.id, `${path}.id`);
  const x = assertIntInRange(raw.x, 0, 12, `${path}.x`);
  const y = assertIntInRange(raw.y, 0, 12, `${path}.y`);

  if (raw.type === 'app') {
    return {
      type: 'app',
      id,
      x,
      y,
      appId: assertNonEmptyString(raw.appId, `${path}.appId`),
    };
  }
  if (raw.type === 'folder') {
    const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Pasta';
    if (!Array.isArray(raw.apps)) throw new Error(`${path}.apps: deve ser um array de strings`);
    const apps = raw.apps.filter((a): a is string => typeof a === 'string' && a.trim().length > 0);
    return { type: 'folder', id, name, x, y, apps };
  }
  if (raw.type === 'widget') {
    const w = assertIntInRange(raw.w, 1, 8, `${path}.w`);
    const h = assertIntInRange(raw.h, 1, 10, `${path}.h`);
    return {
      type: 'widget',
      id,
      x,
      y,
      w,
      h,
      widget: 'calendar',
      quickAddActionId:
        typeof raw.quickAddActionId === 'string' && raw.quickAddActionId.trim()
          ? raw.quickAddActionId.trim()
          : undefined,
    };
  }
  throw new Error(`${path}.type: tipo inválido (use "app", "folder" ou "widget")`);
}

function parseDockEntry(raw: unknown, idx: number): LauncherDockEntry {
  const path = `dock[${idx}]`;
  if (!isObject(raw)) throw new Error(`${path}: deve ser um objeto`);
  const id = assertNonEmptyString(raw.id, `${path}.id`);
  const appId = typeof raw.appId === 'string' && raw.appId.trim() ? raw.appId.trim() : undefined;
  let folder: { name: string; apps: string[] } | undefined;
  if (isObject(raw.folder) && Array.isArray(raw.folder.apps)) {
    folder = {
      name: typeof raw.folder.name === 'string' && raw.folder.name.trim() ? raw.folder.name.trim() : 'Pasta',
      apps: raw.folder.apps.filter((a): a is string => typeof a === 'string' && a.trim().length > 0),
    };
  }
  if (!appId && !folder) {
    throw new Error(`${path}: requer "appId" ou "folder"`);
  }
  return { id, appId, folder };
}

function parseAgendaEvent(raw: unknown, idx: number): LauncherAgendaEvent {
  const path = `events[${idx}]`;
  if (!isObject(raw)) throw new Error(`${path}: deve ser um objeto`);
  const color =
    typeof raw.color === 'string' && VALID_COLORS.has(raw.color as AgendaEventColor)
      ? (raw.color as AgendaEventColor)
      : 'purple';
  return {
    id: assertNonEmptyString(raw.id, `${path}.id`),
    title: assertNonEmptyString(raw.title, `${path}.title`),
    date: assertNonEmptyString(raw.date, `${path}.date`),
    start: typeof raw.start === 'string' ? raw.start : undefined,
    end: typeof raw.end === 'string' ? raw.end : undefined,
    subtitle: typeof raw.subtitle === 'string' ? raw.subtitle : undefined,
    color,
  };
}

export function parseLauncherConfig(raw: unknown): LauncherConfig {
  if (!isObject(raw)) throw new Error('JSON raiz deve ser um objeto de configuração do launcher');

  const columns = raw.columns !== undefined ? assertIntInRange(raw.columns, 3, 8, 'columns') : 5;
  const rows = raw.rows !== undefined ? assertIntInRange(raw.rows, 3, 10, 'rows') : 5;
  const locale = typeof raw.locale === 'string' && raw.locale.trim() ? raw.locale.trim() : 'pt-BR';
  const wallpaper =
    typeof raw.wallpaper === 'string' && VALID_WALLPAPERS.has(raw.wallpaper as LauncherConfig['wallpaper'])
      ? (raw.wallpaper as LauncherConfig['wallpaper'])
      : 'gradient:ocean';

  const searchEnabled = isObject(raw.search) && typeof raw.search.enabled === 'boolean' ? raw.search.enabled : true;

  if (!Array.isArray(raw.apps) || raw.apps.length === 0) {
    throw new Error('apps: informe ao menos 1 aplicativo/micro-função');
  }
  const apps = raw.apps.map((a, i) => parseAppDef(a, i));

  if (!Array.isArray(raw.pages) || raw.pages.length === 0) {
    throw new Error('pages: informe ao menos 1 página');
  }
  const pages: LauncherPage[] = raw.pages.map((p, pi) => {
    if (!isObject(p)) throw new Error(`pages[${pi}]: deve ser um objeto`);
    const id = assertNonEmptyString(p.id, `pages[${pi}].id`);
    if (!Array.isArray(p.items)) throw new Error(`pages[${pi}].items: deve ser um array`);
    return {
      id,
      items: p.items.map((it, ii) => parseHomeItem(it, pi, ii)),
    };
  });

  const rawDock = Array.isArray(raw.dock) ? raw.dock : [];
  if (rawDock.length > 5) throw new Error('dock: máximo de 5 atalhos permitidos');
  const dock = rawDock.map((d, i) => parseDockEntry(d, i));

  const rawEvents = Array.isArray(raw.events) ? raw.events : [];
  const events = rawEvents.map((e, i) => parseAgendaEvent(e, i));

  return {
    schemaVersion: '1.0',
    columns,
    rows,
    locale,
    wallpaper,
    search: { enabled: searchEnabled },
    apps,
    pages,
    dock,
    events,
  };
}

export function formatConfigError(err: unknown): string {
  if (err instanceof SyntaxError) return `JSON malformado: ${err.message}`;
  if (err instanceof Error) return err.message;
  return 'JSON inválido';
}

export function cloneConfig(config: LauncherConfig): LauncherConfig {
  return JSON.parse(JSON.stringify(config)) as LauncherConfig;
}

export function prettyConfig(config: LauncherConfig): string {
  return JSON.stringify(config, null, 2);
}

export function itemSize(item: LauncherHomeItem): { w: number; h: number } {
  if (item.type === 'widget') return { w: item.w, h: item.h };
  return { w: 1, h: 1 };
}
