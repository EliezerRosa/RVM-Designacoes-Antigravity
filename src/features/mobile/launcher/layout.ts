/**
 * Motor Determinístico de Grade, Pastas e Drag-and-Drop Android (`src/features/mobile/launcher/layout.ts`).
 *
 * Portado e purificado a partir do protótipo homologado `clone-android-ui`:
 * - Ocupação e colisão de células multi-span (`cellsOf`, `occupancy`, `canPlace`, `nearestEmpty`)
 * - Criação automática de pasta ao soltar app sobre app (`merge`)
 * - Inserção e reordenação interna em pasta aberta (`folder-add`, `open-folder`)
 * - Retirada de app da pasta + dissolução automática de pasta com <= 1 app (`collapseTinyFolders`)
 * - Troca inteligente de posição (`swap`), Dock (até 5 slots) e paginação (`new-page`)
 */

import { cloneConfig, itemSize } from './schema';
import type {
  DragPayload,
  DropIntent,
  LauncherConfig,
  LauncherDockEntry,
  LauncherFolderItem,
  LauncherHomeItem,
} from './types';

export function cellsOf(item: LauncherHomeItem): { x: number; y: number }[] {
  const { w, h } = itemSize(item);
  const cells: { x: number; y: number }[] = [];
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      cells.push({ x: item.x + dx, y: item.y + dy });
    }
  }
  return cells;
}

export function occupancy(
  items: readonly LauncherHomeItem[],
  cols: number,
  rows: number,
  ignoreId?: string
): (string | null)[][] {
  const grid: (string | null)[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => null)
  );
  for (const item of items) {
    if (item.id === ignoreId) continue;
    for (const c of cellsOf(item)) {
      if (c.y >= 0 && c.y < rows && c.x >= 0 && c.x < cols) {
        grid[c.y][c.x] = item.id;
      }
    }
  }
  return grid;
}

export function canPlace(
  items: readonly LauncherHomeItem[],
  cols: number,
  rows: number,
  x: number,
  y: number,
  w: number,
  h: number,
  ignoreId?: string
): boolean {
  if (x < 0 || y < 0 || x + w > cols || y + h > rows) return false;
  const occ = occupancy(items, cols, rows, ignoreId);
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      if (occ[y + dy]?.[x + dx]) return false;
    }
  }
  return true;
}

export function itemAt(
  items: readonly LauncherHomeItem[],
  x: number,
  y: number,
  ignoreId?: string
): LauncherHomeItem | undefined {
  return items.find((item) => {
    if (item.id === ignoreId) return false;
    return cellsOf(item).some((c) => c.x === x && c.y === y);
  });
}

export function firstEmpty(
  items: readonly LauncherHomeItem[],
  cols: number,
  rows: number
): { x: number; y: number } | null {
  const occ = occupancy(items, cols, rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (!occ[y][x]) return { x, y };
    }
  }
  return null;
}

export function nearestEmpty(
  items: readonly LauncherHomeItem[],
  cols: number,
  rows: number,
  x: number,
  y: number,
  w = 1,
  h = 1,
  ignoreId?: string
): { x: number; y: number } | null {
  if (canPlace(items, cols, rows, x, y, w, h, ignoreId)) return { x, y };
  let best: { x: number; y: number; d: number } | null = null;
  for (let yy = 0; yy <= rows - h; yy++) {
    for (let xx = 0; xx <= cols - w; xx++) {
      if (!canPlace(items, cols, rows, xx, yy, w, h, ignoreId)) continue;
      const d = Math.abs(xx - x) + Math.abs(yy - y);
      if (!best || d < best.d) best = { x: xx, y: yy, d };
    }
  }
  return best ? { x: best.x, y: best.y } : null;
}

export function pageEmpty(config: LauncherConfig): {
  pageIndex: number;
  x: number;
  y: number;
} | null {
  for (let i = 0; i < config.pages.length; i++) {
    const found = firstEmpty(config.pages[i].items, config.columns, config.rows);
    if (found) return { pageIndex: i, ...found };
  }
  return null;
}

export function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}

export function ensurePage(config: LauncherConfig, index: number): number {
  const maxPages = 6;
  while (config.pages.length <= index && config.pages.length < maxPages) {
    config.pages.push({ id: uid('page'), items: [] });
  }
  return Math.min(Math.max(0, index), config.pages.length - 1);
}

export function findFolder(
  config: LauncherConfig,
  id: string
): { pageIndex: number; folder: LauncherFolderItem } | null {
  for (let i = 0; i < config.pages.length; i++) {
    const folder = config.pages[i].items.find(
      (it): it is LauncherFolderItem => it.type === 'folder' && it.id === id
    );
    if (folder) return { pageIndex: i, folder };
  }
  return null;
}

export function folderApps(config: LauncherConfig, id: string): string[] | null {
  const found = findFolder(config, id);
  if (found) return found.folder.apps;
  const entry = config.dock.find((d) => d.id === id);
  return entry?.folder?.apps ?? null;
}

export function collapseTinyFolders(config: LauncherConfig, keepId?: string | null): void {
  for (const page of config.pages) {
    const nextItems: LauncherHomeItem[] = [];
    for (const item of page.items) {
      if (item.type !== 'folder') {
        nextItems.push(item);
        continue;
      }
      if (keepId && item.id === keepId) {
        nextItems.push(item);
        continue;
      }
      if (item.apps.length === 0) continue;
      if (item.apps.length === 1) {
        nextItems.push({
          type: 'app',
          id: uid('app'),
          x: item.x,
          y: item.y,
          appId: item.apps[0],
        });
        continue;
      }
      nextItems.push(item);
    }
    page.items = nextItems;
  }

  config.dock = config.dock.flatMap((entry) => {
    if (!entry.folder) return [entry];
    if (keepId && entry.id === keepId) return [entry];
    if (entry.folder.apps.length === 0) return [];
    if (entry.folder.apps.length === 1) {
      return [{ id: uid('dock'), appId: entry.folder.apps[0] }];
    }
    return [entry];
  });

  // Limpa páginas vazias sobressalentes no fim (mantendo sempre pelo menos 1 página)
  while (config.pages.length > 1 && config.pages[config.pages.length - 1].items.length === 0) {
    config.pages.pop();
  }
}

function takeFromSource(
  config: LauncherConfig,
  payload: DragPayload
): { next: LauncherConfig; appId: string | null; item: LauncherHomeItem | null } {
  const next = cloneConfig(config);

  if (payload.source === 'drawer' && payload.appId) {
    return {
      next,
      appId: payload.appId,
      item: { type: 'app', id: uid('app'), x: 0, y: 0, appId: payload.appId },
    };
  }

  if (payload.source === 'home' && payload.itemId) {
    const page = next.pages[payload.pageIndex];
    if (!page) return { next, appId: null, item: null };
    const idx = page.items.findIndex((i) => i.id === payload.itemId);
    if (idx < 0) return { next, appId: null, item: null };
    const item = page.items[idx];
    page.items.splice(idx, 1);
    const appId = item.type === 'app' ? item.appId : null;
    return { next, appId, item };
  }

  if (payload.source === 'dock' && payload.dockIndex !== undefined) {
    const entry = next.dock[payload.dockIndex];
    if (!entry) return { next, appId: null, item: null };
    next.dock.splice(payload.dockIndex, 1);
    if (entry.appId) {
      return {
        next,
        appId: entry.appId,
        item: { type: 'app', id: entry.id, x: 0, y: 0, appId: entry.appId },
      };
    }
    if (entry.folder) {
      return {
        next,
        appId: null,
        item: {
          type: 'folder',
          id: entry.id,
          name: entry.folder.name,
          x: 0,
          y: 0,
          apps: entry.folder.apps,
        },
      };
    }
  }

  if (payload.source === 'folder' && payload.folderId && payload.appId) {
    const apps = folderApps(next, payload.folderId);
    if (!apps) return { next, appId: null, item: null };
    const idx = apps.indexOf(payload.appId);
    if (idx >= 0) apps.splice(idx, 1);
    return {
      next,
      appId: payload.appId,
      item: { type: 'app', id: uid('app'), x: 0, y: 0, appId: payload.appId },
    };
  }

  return { next, appId: null, item: null };
}

function toDockEntry(item: LauncherHomeItem): LauncherDockEntry | null {
  if (item.type === 'folder') {
    return { id: uid('dock'), folder: { name: item.name, apps: item.apps } };
  }
  if (item.type === 'app') {
    return { id: uid('dock'), appId: item.appId };
  }
  return null;
}

function placeOnPage(
  next: LauncherConfig,
  item: LauncherHomeItem,
  pageIndex: number,
  x: number,
  y: number
): boolean {
  const page = next.pages[pageIndex];
  if (!page) return false;
  const size = itemSize(item);
  const spot = nearestEmpty(page.items, next.columns, next.rows, x, y, size.w, size.h);
  if (!spot) return false;
  page.items.push({ ...item, x: spot.x, y: spot.y });
  return true;
}

function swapOnPage(
  next: LauncherConfig,
  item: LauncherHomeItem,
  pageIndex: number,
  destId: string,
  originX: number,
  originY: number
): boolean {
  const page = next.pages[pageIndex];
  if (!page) return false;
  const dest = page.items.find((i) => i.id === destId);
  if (!dest) return false;
  const destPos = { x: dest.x, y: dest.y };
  const destSize = itemSize(dest);
  const draggedSize = itemSize(item);

  dest.x = originX;
  dest.y = originY;
  if (!canPlace(page.items, next.columns, next.rows, dest.x, dest.y, destSize.w, destSize.h, dest.id)) {
    const n = nearestEmpty(page.items, next.columns, next.rows, originX, originY, destSize.w, destSize.h, dest.id);
    if (!n) {
      dest.x = destPos.x;
      dest.y = destPos.y;
      return false;
    }
    dest.x = n.x;
    dest.y = n.y;
  }

  const placed: LauncherHomeItem = { ...item, x: destPos.x, y: destPos.y };
  if (!canPlace(page.items, next.columns, next.rows, placed.x, placed.y, draggedSize.w, draggedSize.h)) {
    const n = nearestEmpty(page.items, next.columns, next.rows, destPos.x, destPos.y, draggedSize.w, draggedSize.h);
    if (!n) {
      dest.x = destPos.x;
      dest.y = destPos.y;
      return false;
    }
    placed.x = n.x;
    placed.y = n.y;
  }
  page.items.push(placed);
  return true;
}

export interface DropTransitionResult {
  readonly config: LauncherConfig;
  readonly nextOpenFolderId: string | null;
  readonly nextPageIndex?: number;
  readonly openEditMode?: boolean;
  readonly changed: boolean;
}

/**
 * Função pura que aplica qualquer gesto de soltura (drag-and-drop) estilo Android Launcher.
 */
export function applyLauncherDrop(
  snapshot: LauncherConfig,
  payload: DragPayload,
  target: DropIntent,
  openFolderId: string | null
): DropTransitionResult {
  const { next, appId, item } = takeFromSource(snapshot, payload);
  if (!item) {
    return { config: snapshot, nextOpenFolderId: openFolderId, changed: false };
  }

  const originX = payload.originX ?? 0;
  const originY = payload.originY ?? 0;

  const fail = (): DropTransitionResult => ({
    config: snapshot,
    nextOpenFolderId: openFolderId,
    changed: false,
  });

  const finish = (closeFolder?: boolean, nextPageIndex?: number): DropTransitionResult => {
    collapseTinyFolders(next, closeFolder ? null : openFolderId);
    const stillOpen =
      Boolean(openFolderId) &&
      (Boolean(findFolder(next, openFolderId!)) ||
        next.dock.some((d) => d.id === openFolderId && Boolean(d.folder)));
    return {
      config: next,
      nextOpenFolderId: closeFolder || !stillOpen ? null : openFolderId,
      nextPageIndex,
      changed: true,
    };
  };

  if (target.kind === 'remove') {
    return finish(true);
  }

  if (target.kind === 'dock') {
    const entry = toDockEntry(item);
    if (!entry) return fail();
    let idx = Math.max(0, Math.min(target.index, next.dock.length));
    if (payload.source === 'dock' && payload.dockIndex !== undefined && payload.dockIndex < idx) {
      idx -= 1;
    }
    next.dock.splice(idx, 0, entry);
    if (next.dock.length > 5) next.dock.pop();
    return finish(payload.source === 'folder');
  }

  if (target.kind === 'open-folder') {
    if (!appId || !openFolderId) return fail();
    const apps = folderApps(next, openFolderId);
    if (!apps) return fail();
    if (!apps.includes(appId)) {
      let at = target.index ?? apps.length;
      if (
        payload.source === 'folder' &&
        payload.folderId === openFolderId &&
        payload.folderIndex !== undefined &&
        payload.folderIndex < at
      ) {
        at -= 1;
      }
      at = Math.max(0, Math.min(at, apps.length));
      apps.splice(at, 0, appId);
    }
    return finish(false);
  }

  if (target.kind === 'folder-add' && appId) {
    const found = findFolder(next, target.folderId);
    if (found && !found.folder.apps.includes(appId)) {
      found.folder.apps.push(appId);
      return finish(payload.source === 'folder' && payload.folderId !== target.folderId);
    }
    return fail();
  }

  if (target.kind === 'merge' && appId) {
    const page = next.pages[target.pageIndex];
    if (!page) return fail();
    const dest = page.items.find((i) => i.id === target.itemId);
    if (!dest) return fail();
    if (dest.type === 'folder') {
      if (!dest.apps.includes(appId)) dest.apps.push(appId);
      return finish(true);
    }
    if (dest.type === 'app') {
      const folder: LauncherFolderItem = {
        type: 'folder',
        id: uid('folder'),
        name: 'Nova Pasta',
        x: dest.x,
        y: dest.y,
        apps: dest.appId === appId ? [dest.appId] : [dest.appId, appId],
      };
      page.items = page.items.filter((i) => i.id !== dest.id);
      page.items.push(folder);
      collapseTinyFolders(next, folder.id);
      return {
        config: next,
        nextOpenFolderId: folder.id,
        openEditMode: true,
        changed: true,
      };
    }
    return fail();
  }

  if (target.kind === 'swap') {
    const ok = swapOnPage(next, item, target.pageIndex, target.itemId, originX, originY);
    return ok ? finish(payload.source === 'folder') : fail();
  }

  if (target.kind === 'new-page') {
    const pi = ensurePage(next, next.pages.length);
    const ok = placeOnPage(next, item, pi, 0, 0);
    return ok ? finish(true, pi) : fail();
  }

  if (target.kind === 'cell') {
    const page = next.pages[target.pageIndex];
    if (!page) return fail();
    const occupant = itemAt(page.items, target.x, target.y);
    if (occupant) {
      if (appId && occupant.type === 'folder') {
        if (!occupant.apps.includes(appId)) occupant.apps.push(appId);
        return finish(true);
      }
      if (appId && occupant.type === 'app') {
        const folder: LauncherFolderItem = {
          type: 'folder',
          id: uid('folder'),
          name: 'Nova Pasta',
          x: occupant.x,
          y: occupant.y,
          apps: occupant.appId === appId ? [occupant.appId] : [occupant.appId, appId],
        };
        page.items = page.items.filter((i) => i.id !== occupant.id);
        page.items.push(folder);
        collapseTinyFolders(next, folder.id);
        return {
          config: next,
          nextOpenFolderId: folder.id,
          openEditMode: true,
          changed: true,
        };
      }
      const ok = swapOnPage(next, item, target.pageIndex, occupant.id, originX, originY);
      return ok ? finish(payload.source === 'folder') : fail();
    }
    const ok = placeOnPage(next, item, target.pageIndex, target.x, target.y);
    return ok ? finish(payload.source === 'folder') : fail();
  }

  return fail();
}
