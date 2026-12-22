/**
 * Contratos puros do Motor UIX Launcher Android Dirigido por JSON (`src/features/mobile/launcher/types.ts`).
 *
 * Especificação canônica: `memories/repo/especificacao-ui3-android-launcher-json.md` (V-5 / Onda 1 Bloco 1C).
 * Base de dinâmica de grid/pastas: protótipo homologado `clone-android-ui` (sanitizado e adaptado ao DAV).
 */

import type { UiShellKey } from '../../../core/directory/capabilityResolver';

export interface LauncherIconSpec {
  readonly symbol: string;
  readonly bg: string;
  readonly fg?: string;
}

export type LauncherShortcutTarget = 'conversa' | 'classic_rvm' | 'desktop_suite' | 'json-editor';

export interface LauncherAppDef {
  readonly id: string;
  readonly name: string;
  /** Micro-Função Atômica DAV em `src/core/actions/actionRegistry.ts`. */
  readonly actionId?: string;
  /** Atalho de navegação/ferramenta (respeita Nível 1 `governance.ui.*` ou Admin Técnico). */
  readonly shortcut?: LauncherShortcutTarget;
  /** Shell exigido para atalhos de troca de interface. */
  readonly requiredShell?: UiShellKey;
  readonly description?: string;
  readonly icon: LauncherIconSpec;
  readonly badgeCount?: number;
}

export interface LauncherFolderItem {
  readonly type: 'folder';
  readonly id: string;
  name: string;
  x: number;
  y: number;
  apps: string[];
}

export interface LauncherAppItem {
  readonly type: 'app';
  readonly id: string;
  x: number;
  y: number;
  readonly appId: string;
}

export interface LauncherWidgetItem {
  readonly type: 'widget';
  readonly id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  readonly widget: 'calendar';
  readonly quickAddActionId?: string;
}

export type LauncherHomeItem = LauncherFolderItem | LauncherAppItem | LauncherWidgetItem;

export interface LauncherDockEntry {
  readonly id: string;
  readonly appId?: string;
  readonly folder?: {
    name: string;
    apps: string[];
  };
}

export interface LauncherPage {
  readonly id: string;
  items: LauncherHomeItem[];
}

export type AgendaEventColor = 'purple' | 'indigo' | 'lilac' | 'blue' | 'gold';

export interface LauncherAgendaEvent {
  readonly category?: import('../../../core/schedules').CalendarEventCategory;
  readonly id: string;
  readonly title: string;
  readonly date: string;
  readonly start?: string;
  readonly end?: string;
  readonly subtitle?: string;
  readonly color: AgendaEventColor;
}

export interface LauncherConfig {
  readonly schemaVersion: '1.0';
  columns: number;
  rows: number;
  locale: string;
  wallpaper: 'gradient:abyss' | 'gradient:dusk' | 'gradient:ocean';
  search: { enabled: boolean };
  apps: LauncherAppDef[];
  pages: LauncherPage[];
  dock: LauncherDockEntry[];
  events: LauncherAgendaEvent[];
}

export type DragSource = 'home' | 'dock' | 'folder' | 'drawer';

export interface DragPayload {
  readonly source: DragSource;
  readonly pageIndex: number;
  readonly itemId?: string;
  readonly appId?: string;
  readonly folderId?: string;
  readonly folderIndex?: number;
  readonly dockIndex?: number;
  readonly originX?: number;
  readonly originY?: number;
}

export type DropIntent =
  | { readonly kind: 'cell'; readonly pageIndex: number; readonly x: number; readonly y: number }
  | { readonly kind: 'merge'; readonly pageIndex: number; readonly itemId: string }
  | { readonly kind: 'folder-add'; readonly pageIndex: number; readonly folderId: string }
  | { readonly kind: 'swap'; readonly pageIndex: number; readonly itemId: string }
  | { readonly kind: 'open-folder'; readonly index?: number }
  | { readonly kind: 'dock'; readonly index: number }
  | { readonly kind: 'remove' }
  | { readonly kind: 'new-page' };
