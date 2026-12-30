/**
 * Tela Inicial Android Interativa — UIX Dirigida por JSON (`src/features/mobile/ui/AndroidLauncherScreen.tsx`).
 *
 * Dinâmica fiel ao Android Launcher (base `clone-android-ui`, sem Tailwind nem eslint-disable):
 * - Long-press (430ms) ativa modo edição (jiggle) e arraste livre;
 * - Soltar app sobre app cria Pasta automaticamente e já abre para renomear inline;
 * - Soltar app sobre pasta insere dentro; arrastar para fora remove e dissolve pasta <= 1 app;
 * - Reordenar dentro da pasta aberta, Dock inferior (até 5 slots), troca/criação de página
 *   nas bordas, redimensionamento do widget de agenda, busca rápida e gaveta de apps.
 */

import { format } from 'date-fns';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ActionActorContext } from '../../../core/actions';
import {
  applyLauncherDrop,
  canPlace,
  cloneConfig,
  collapseTinyFolders,
  findFolder,
  folderApps,
  itemAt,
  itemSize,
  type DragPayload,
  type DropIntent,
  type LauncherAgendaEvent,
  type LauncherAppDef,
  type LauncherConfig,
  type LauncherFolderItem,
} from '../launcher';
import { ActionRunnerSheet } from './ActionRunnerSheet';
import { CalendarWidget } from './CalendarWidget';

const LONG_MS = 430;
const EDIT_PICKUP_MS = 70;
const MOVE_CANCEL = 10;
const EDGE_MS = 520;

interface GhostState {
  readonly payload: DragPayload;
  readonly x: number;
  readonly y: number;
  readonly app?: LauncherAppDef;
  readonly folder?: Pick<LauncherFolderItem, 'apps' | 'name'>;
  readonly widget?: boolean;
}

interface PointerSession {
  readonly x: number;
  readonly y: number;
  readonly payload?: DragPayload;
  readonly ghost?: Omit<GhostState, 'x' | 'y' | 'payload'>;
  readonly onTap?: () => void;
  readonly editAtStart?: boolean;
  consumed?: boolean;
}

interface AndroidLauncherScreenProps {
  readonly config: LauncherConfig;
  readonly actor: ActionActorContext;
  readonly actorName: string;
  readonly canShowJson: boolean;
  readonly localSyncConsole?: { readonly url: string; readonly label: string } | null;
  readonly onOpenJson?: () => void;
  readonly onConfigChange: (next: LauncherConfig) => void;
  readonly onShortcut: (shortcut: NonNullable<LauncherAppDef['shortcut']>) => void;
  readonly onDataMutated?: () => void;
  readonly onLogout?: () => void;
}

function resolveOpenFolder(config: LauncherConfig, id: string): LauncherFolderItem | null {
  const found = findFolder(config, id);
  if (found) return found.folder;
  const dock = config.dock.find((d) => d.id === id && d.folder);
  if (dock?.folder) {
    return {
      type: 'folder',
      id: dock.id,
      name: dock.folder.name,
      x: 0,
      y: 0,
      apps: dock.folder.apps,
    };
  }
  return null;
}

function computeFolderInsertIndex(folderEl: Element, clientX: number, clientY: number): number {
  const nodes = Array.from(folderEl.querySelectorAll<HTMLElement>('[data-folder-index]'));
  if (nodes.length === 0) return 0;
  let best = nodes.length;
  let bestD = Infinity;
  let bestNode: HTMLElement | null = null;
  for (const node of nodes) {
    const r = node.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const d = (clientX - cx) ** 2 + (clientY - cy) ** 2;
    if (d < bestD) {
      bestD = d;
      best = Number(node.dataset.folderIndex ?? nodes.length);
      bestNode = node;
    }
  }
  if (!bestNode || Number.isNaN(best)) return nodes.length;
  const r = bestNode.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const after =
    clientY > cy + r.height * 0.15 || (Math.abs(clientY - cy) <= r.height * 0.45 && clientX > cx);
  return after ? best + 1 : best;
}

function FolderFace({
  appIds,
  appById,
}: {
  readonly appIds: readonly string[];
  readonly appById: ReadonlyMap<string, LauncherAppDef>;
}) {
  const shown = appIds.slice(0, 4);
  return (
    <div className="rvm-folder-face">
      {Array.from({ length: 4 }).map((_, i) => {
        const app = shown[i] ? appById.get(shown[i]) : undefined;
        return app ? (
          <div
            key={i}
            className="rvm-app-glyph is-mini"
            style={{ background: app.icon.bg, color: app.icon.fg ?? '#fff' }}
          >
            {app.icon.symbol}
          </div>
        ) : (
          <div key={i} />
        );
      })}
    </div>
  );
}

export function AndroidLauncherScreen({
  config,
  actor,
  actorName,
  canShowJson,
  localSyncConsole,
  onOpenJson,
  onConfigChange,
  onShortcut,
  onDataMutated,
  onLogout,
}: AndroidLauncherScreenProps) {
  const [pageIndex, setPageIndex] = useState(0);
  const [editMode, setEditMode] = useState(false);
  const [openFolderId, setOpenFolderId] = useState<string | null>(null);
  const [runningApp, setRunningApp] = useState<LauncherAppDef | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [ghost, setGhost] = useState<GhostState | null>(null);
  const [dockHi, setDockHi] = useState<number | null>(null);
  const [cellHi, setCellHi] = useState<{ x: number; y: number } | null>(null);
  const [mergeId, setMergeId] = useState<string | null>(null);
  const [overRemove, setOverRemove] = useState(false);
  const [clock, setClock] = useState(() => format(new Date(), 'HH:mm'));

  const appById = useMemo(
    () => new Map<string, LauncherAppDef>(config.apps.map((a) => [a.id, a])),
    [config.apps]
  );

  const safePageIndex = Math.min(pageIndex, Math.max(0, config.pages.length - 1));
  const currentPage = config.pages[safePageIndex] ?? config.pages[0];
  const openFolder = openFolderId ? resolveOpenFolder(config, openFolderId) : null;

  const phoneRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);
  const edgeTimerRef = useRef<number | null>(null);
  const startRef = useRef<PointerSession | null>(null);
  const ghostRef = useRef<GhostState | null>(null);
  const draggingRef = useRef(false);

  // Refs sincronizadas com estado atual para listeners estáveis sem warnings de deps
  const stateRef = useRef({
    config,
    pageIndex: safePageIndex,
    editMode,
    openFolderId,
    onConfigChange,
  });
  stateRef.current = {
    config,
    pageIndex: safePageIndex,
    editMode,
    openFolderId,
    onConfigChange,
  };
  ghostRef.current = ghost;

  useEffect(() => {
    const id = window.setInterval(() => setClock(format(new Date(), 'HH:mm')), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const clearEdgeTimer = useCallback(() => {
    if (edgeTimerRef.current !== null) {
      window.clearTimeout(edgeTimerRef.current);
      edgeTimerRef.current = null;
    }
  }, []);

  const cellFromPoint = useCallback((clientX: number, clientY: number) => {
    const el = gridRef.current;
    const cfg = stateRef.current.config;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return null;
    const x = Math.min(cfg.columns - 1, Math.max(0, Math.floor(((clientX - r.left) / r.width) * cfg.columns)));
    const y = Math.min(cfg.rows - 1, Math.max(0, Math.floor(((clientY - r.top) / r.height) * cfg.rows)));
    return { x, y };
  }, []);

  const handleLaunchApp = useCallback(
    (app: LauncherAppDef) => {
      setOpenFolderId(null);
      setDrawerOpen(false);
      setSearchQuery('');
      if (app.shortcut) {
        onShortcut(app.shortcut);
        return;
      }
      setRunningApp(app);
    },
    [onShortcut]
  );

  const commitDrop = useCallback((payload: DragPayload, target: DropIntent) => {
    const { config: cfg, openFolderId: folderId, onConfigChange: emit } = stateRef.current;
    const result = applyLauncherDrop(cfg, payload, target, folderId);
    if (!result.changed) return;
    emit(result.config);
    setOpenFolderId(result.nextOpenFolderId);
    if (result.nextPageIndex !== undefined) setPageIndex(result.nextPageIndex);
    if (result.openEditMode) setEditMode(true);
  }, []);

  const beginDrag = useCallback(
    (payload: DragPayload, g: Omit<GhostState, 'x' | 'y' | 'payload'>, x: number, y: number) => {
      draggingRef.current = true;
      setEditMode(true);
      setDrawerOpen(false);
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate(15);
      }
      const next: GhostState = { payload, ...g, x, y };
      ghostRef.current = next;
      setGhost(next);
      if (payload.source !== 'folder') setOpenFolderId(null);
    },
    []
  );

  const resolveDropAtPoint = useCallback(
    (clientX: number, clientY: number, payload: DragPayload) => {
      const { config: cfg, pageIndex: pi, openFolderId: openId } = stateRef.current;
      const page = cfg.pages[pi] ?? cfg.pages[0];
      const phone = phoneRef.current?.getBoundingClientRect();

      if (phone && clientY < phone.top + 52) {
        commitDrop(payload, { kind: 'remove' });
        return;
      }

      const folderEl = phoneRef.current?.querySelector('[data-open-folder]');
      if (folderEl && openId) {
        const r = folderEl.getBoundingClientRect();
        if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
          commitDrop(payload, {
            kind: 'open-folder',
            index: computeFolderInsertIndex(folderEl, clientX, clientY),
          });
          return;
        }
      }

      const dockEl = phoneRef.current?.querySelector('[data-dock]');
      if (dockEl) {
        const r = dockEl.getBoundingClientRect();
        if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
          const idx = Math.min(cfg.dock.length, Math.max(0, Math.floor(((clientX - r.left) / r.width) * 5)));
          commitDrop(payload, { kind: 'dock', index: idx });
          return;
        }
      }

      if (phone && clientX > phone.right - 22 && pi >= cfg.pages.length - 1) {
        commitDrop(payload, { kind: 'new-page' });
        return;
      }

      const cell = cellFromPoint(clientX, clientY);
      if (!cell) {
        commitDrop(payload, {
          kind: 'cell',
          pageIndex: payload.pageIndex,
          x: payload.originX ?? 0,
          y: payload.originY ?? 0,
        });
        return;
      }

      const occupant = itemAt(page.items, cell.x, cell.y, payload.itemId);
      if (occupant?.type === 'folder' && payload.appId) {
        commitDrop(payload, { kind: 'folder-add', pageIndex: pi, folderId: occupant.id });
        return;
      }
      if (occupant?.type === 'app' && payload.appId) {
        commitDrop(payload, { kind: 'merge', pageIndex: pi, itemId: occupant.id });
        return;
      }
      if (occupant && occupant.id !== payload.itemId) {
        commitDrop(payload, { kind: 'swap', pageIndex: pi, itemId: occupant.id });
        return;
      }
      commitDrop(payload, { kind: 'cell', pageIndex: pi, x: cell.x, y: cell.y });
    },
    [cellFromPoint, commitDrop]
  );

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const start = startRef.current;
      if (!start) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      const dist = Math.hypot(dx, dy);

      if (!draggingRef.current) {
        if (stateRef.current.editMode && start.payload && start.ghost && dist > 6) {
          clearTimer();
          beginDrag(start.payload, start.ghost, e.clientX, e.clientY);
        } else if (dist > MOVE_CANCEL) {
          clearTimer();
          if (!stateRef.current.editMode && Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 24 && !start.payload) {
            const { config: cfg, pageIndex: pi } = stateRef.current;
            if (dx < 0 && pi < cfg.pages.length - 1) setPageIndex(pi + 1);
            if (dx > 0 && pi > 0) setPageIndex(pi - 1);
            startRef.current = null;
          }
        }
      }

      if (!draggingRef.current || !ghostRef.current) return;
      const nextGhost = { ...ghostRef.current, x: e.clientX, y: e.clientY };
      ghostRef.current = nextGhost;
      setGhost(nextGhost);

      const phone = phoneRef.current?.getBoundingClientRect();
      setOverRemove(Boolean(phone && e.clientY < phone.top + 52));

      let edge: 'left' | 'right' | null = null;
      if (phone) {
        if (e.clientX > phone.right - 26) edge = 'right';
        else if (e.clientX < phone.left + 26) edge = 'left';
      }
      if (edge) {
        if (edgeTimerRef.current === null) {
          const dir = edge;
          edgeTimerRef.current = window.setTimeout(() => {
            const { config: cfg, pageIndex: pi } = stateRef.current;
            if (dir === 'right' && pi < cfg.pages.length - 1) setPageIndex(pi + 1);
            if (dir === 'left' && pi > 0) setPageIndex(pi - 1);
            edgeTimerRef.current = null;
          }, EDGE_MS);
        }
      } else {
        clearEdgeTimer();
      }

      const dockEl = phoneRef.current?.querySelector('[data-dock]');
      if (dockEl) {
        const r = dockEl.getBoundingClientRect();
        if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
          setDockHi(Math.min(4, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * 5))));
          setCellHi(null);
          setMergeId(null);
          return;
        }
      }
      setDockHi(null);

      const cell = cellFromPoint(e.clientX, e.clientY);
      setCellHi(cell);
      if (cell) {
        const page = stateRef.current.config.pages[stateRef.current.pageIndex];
        const occupant = page ? itemAt(page.items, cell.x, cell.y, ghostRef.current.payload.itemId) : undefined;
        if (occupant && (occupant.type === 'app' || occupant.type === 'folder') && ghostRef.current.payload.appId) {
          setMergeId(occupant.id);
        } else {
          setMergeId(null);
        }
      } else {
        setMergeId(null);
      }
    };

    const onUp = (e: PointerEvent) => {
      clearTimer();
      clearEdgeTimer();
      const start = startRef.current;
      if (draggingRef.current && ghostRef.current) {
        resolveDropAtPoint(e.clientX, e.clientY, ghostRef.current.payload);
      } else if (start?.onTap && !draggingRef.current) {
        start.onTap();
      } else if (
        start &&
        !start.payload &&
        !draggingRef.current &&
        start.editAtStart &&
        !start.consumed &&
        Math.hypot(e.clientX - start.x, e.clientY - start.y) < MOVE_CANCEL
      ) {
        setEditMode(false);
      }
      draggingRef.current = false;
      startRef.current = null;
      ghostRef.current = null;
      setGhost(null);
      setDockHi(null);
      setCellHi(null);
      setMergeId(null);
      setOverRemove(false);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [beginDrag, cellFromPoint, clearEdgeTimer, clearTimer, resolveDropAtPoint]);

  const armPointer = (
    e: React.PointerEvent,
    payload: DragPayload,
    g: Omit<GhostState, 'x' | 'y' | 'payload'>,
    onTap?: () => void
  ) => {
    e.stopPropagation();
    startRef.current = { x: e.clientX, y: e.clientY, payload, ghost: g, onTap };
    clearTimer();
    const delay = stateRef.current.editMode ? EDIT_PICKUP_MS : LONG_MS;
    timerRef.current = window.setTimeout(() => {
      if (startRef.current?.payload && startRef.current.ghost) {
        beginDrag(startRef.current.payload, startRef.current.ghost, e.clientX, e.clientY);
      }
    }, delay);
  };

  const handleRenameFolder = (folderId: string, nextName: string) => {
    const trimmed = nextName.trim();
    if (!trimmed) return;
    const next = cloneConfig(config);
    const found = findFolder(next, folderId);
    if (found) {
      found.folder.name = trimmed;
      onConfigChange(next);
      return;
    }
    const dock = next.dock.find((d) => d.id === folderId && d.folder);
    if (dock?.folder) {
      dock.folder.name = trimmed;
      onConfigChange(next);
    }
  };

  const handleRemoveHomeItem = (itemId: string) => {
    const next = cloneConfig(config);
    const page = next.pages[safePageIndex];
    if (!page) return;
    page.items = page.items.filter((i) => i.id !== itemId);
    if (openFolderId === itemId) setOpenFolderId(null);
    onConfigChange(next);
  };

  const handleRemoveDockAt = (idx: number) => {
    const next = cloneConfig(config);
    const removed = next.dock.splice(idx, 1)[0];
    if (removed && openFolderId === removed.id) setOpenFolderId(null);
    onConfigChange(next);
  };

  const handleRemoveFolderApp = (folderId: string, appId: string) => {
    const next = cloneConfig(config);
    const list = folderApps(next, folderId);
    if (!list) return;
    const idx = list.indexOf(appId);
    if (idx >= 0) list.splice(idx, 1);
    collapseTinyFolders(next);
    if (!findFolder(next, folderId) && !next.dock.some((d) => d.id === folderId && d.folder)) {
      setOpenFolderId(null);
    }
    onConfigChange(next);
  };

  const handleResizeWidget = (itemId: string, w: number, h: number) => {
    const next = cloneConfig(config);
    const page = next.pages[safePageIndex];
    const widget = page?.items.find((i) => i.id === itemId);
    if (!page || !widget || widget.type !== 'widget') return;
    if (!canPlace(page.items, next.columns, next.rows, widget.x, widget.y, w, h, widget.id)) return;
    widget.w = w;
    widget.h = h;
    onConfigChange(next);
  };

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return config.apps.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        (a.description || '').toLowerCase().includes(q) ||
        (a.actionId || '').toLowerCase().includes(q)
    );
  }, [config.apps, searchQuery]);

  const wallClass =
    config.wallpaper === 'gradient:abyss'
      ? 'rvm-wall-abyss'
      : config.wallpaper === 'gradient:dusk'
        ? 'rvm-wall-dusk'
        : 'rvm-wall-ocean';

  const agendaEvents: readonly LauncherAgendaEvent[] = config.events;

  const triggerQuickAddFromWidget = (quickAddActionId?: string) => {
    if (!quickAddActionId) return;
    const matchingApp = config.apps.find((a) => a.actionId === quickAddActionId);
    if (matchingApp) {
      handleLaunchApp(matchingApp);
    }
  };

  return (
    <div ref={phoneRef} className="rvm-phone-frame">
      <div className={`rvm-phone-layer ${wallClass}`} />

      <div className="rvm-phone-content">
        {/* Status Bar Nativa RVM */}
        <div className="rvm-status-bar">
          <div className="rvm-status-group">
            <span>{clock}</span>
            <span style={{ opacity: 0.78 }}>· {actorName}</span>
          </div>
          <div className="rvm-status-group">
            {localSyncConsole ? (
              <a
                href={localSyncConsole.url}
                target="_blank"
                rel="noopener noreferrer"
                className="rvm-status-pill"
                title={`${localSyncConsole.label} (Somente Admin Técnico)`}
                style={{ textDecoration: 'none' }}
              >
                Sync ↗
              </a>
            ) : null}
            {canShowJson && onOpenJson ? (
              <button type="button" className="rvm-status-pill" onClick={onOpenJson}>
                JSON
              </button>
            ) : null}
            {onLogout ? (
              <button type="button" className="rvm-status-pill" onClick={onLogout}>
                Sair
              </button>
            ) : null}
          </div>
        </div>

        <div
          style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button, a, input, [data-item], [data-resize]')) return;
            startRef.current = { x: e.clientX, y: e.clientY, editAtStart: editMode };
            timerRef.current = window.setTimeout(() => {
              if (startRef.current) startRef.current.consumed = true;
              setEditMode(true);
            }, LONG_MS);
          }}
        >
          {/* Barra Superior de Busca de Micro-Funções */}
          {config.search.enabled ? (
            <div className="rvm-search-wrap">
              <div className="rvm-search-pill">
                <span className="rvm-search-badge">R</span>
                <input
                  className="rvm-search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar micro-função RVM…"
                  aria-label="Buscar micro-função"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    className="rvm-search-icon-btn"
                    onClick={() => setSearchQuery('')}
                    aria-label="Limpar busca"
                  >
                    ✕
                  </button>
                ) : (
                  <button
                    type="button"
                    className="rvm-search-icon-btn"
                    onClick={() => setEditMode((v) => !v)}
                    title="Alternar modo reorganizar"
                    aria-label="Reorganizar tela"
                  >
                    ✎
                  </button>
                )}
              </div>
            </div>
          ) : null}

          {editMode ? (
            <div className="rvm-edit-bar">
              <span>Arraste ícones · solte app sobre app p/ criar pasta</span>
              <button type="button" className="rvm-edit-done-btn" onClick={() => setEditMode(false)}>
                Pronto
              </button>
            </div>
          ) : null}

          {/* Grade Principal Multi-Página */}
          <div
            ref={gridRef}
            className="rvm-home-grid"
            style={{
              gridTemplateColumns: `repeat(${config.columns}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${config.rows}, minmax(0, 1fr))`,
            }}
          >
            {cellHi && ghost && !mergeId ? (
              <div
                className="rvm-grid-cell-hi"
                style={{
                  gridColumn: `${cellHi.x + 1} / span 1`,
                  gridRow: `${cellHi.y + 1} / span 1`,
                }}
              />
            ) : null}

            {currentPage.items.map((item) => {
              const size = itemSize(item);
              const isDraggingThis = ghost?.payload.itemId === item.id;
              const isMerging = mergeId === item.id;

              return (
                <div
                  key={item.id}
                  data-item
                  className="rvm-grid-cell-wrap"
                  style={{
                    gridColumn: `${item.x + 1} / span ${size.w}`,
                    gridRow: `${item.y + 1} / span ${size.h}`,
                    opacity: isDraggingThis ? 0 : 1,
                    padding: item.type === 'widget' ? 4 : 0,
                  }}
                >
                  {item.type === 'widget' ? (
                    <div
                      style={{ position: 'relative', width: '100%', height: '100%' }}
                      onPointerDown={(e) =>
                        armPointer(
                          e,
                          {
                            source: 'home',
                            pageIndex: safePageIndex,
                            itemId: item.id,
                            originX: item.x,
                            originY: item.y,
                          },
                          { widget: true }
                        )
                      }
                    >
                      <CalendarWidget
                        events={agendaEvents}
                        onSyncCalendar={config.apps.some(a=>a.actionId==="calendar.exportIcs")?()=>triggerQuickAddFromWidget("calendar.exportIcs"):undefined}
                        onQuickAdd={
                          item.quickAddActionId
                            ? () => triggerQuickAddFromWidget(item.quickAddActionId)
                            : undefined
                        }
                      />
                      {editMode && !isDraggingThis ? (
                        <>
                          <button
                            type="button"
                            className="rvm-remove-badge"
                            style={{ top: 6, left: 6 }}
                            aria-label="Remover widget de agenda"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() => handleRemoveHomeItem(item.id)}
                          >
                            ×
                          </button>
                          <button
                            type="button"
                            data-resize
                            className="rvm-resize-handle"
                            aria-label="Redimensionar widget"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              const grid = gridRef.current;
                              if (!grid) return;
                              const r = grid.getBoundingClientRect();
                              const cellW = r.width / config.columns;
                              const cellH = r.height / config.rows;
                              const startW = item.w;
                              const startH = item.h;
                              const sx = e.clientX;
                              const sy = e.clientY;
                              const onResizeMove = (ev: PointerEvent) => {
                                const w = Math.max(2, Math.min(config.columns - item.x, startW + Math.round((ev.clientX - sx) / cellW)));
                                const h = Math.max(2, Math.min(config.rows - item.y, startH + Math.round((ev.clientY - sy) / cellH)));
                                handleResizeWidget(item.id, w, h);
                              };
                              const onResizeUp = () => {
                                window.removeEventListener('pointermove', onResizeMove);
                                window.removeEventListener('pointerup', onResizeUp);
                              };
                              window.addEventListener('pointermove', onResizeMove);
                              window.addEventListener('pointerup', onResizeUp);
                            }}
                          />
                        </>
                      ) : null}
                    </div>
                  ) : item.type === 'folder' ? (
                    <>
                      <button
                        type="button"
                        className={`rvm-slot-btn${isMerging ? ' is-merging' : ''}`}
                        onPointerDown={(e) =>
                          armPointer(
                            e,
                            {
                              source: 'home',
                              pageIndex: safePageIndex,
                              itemId: item.id,
                              originX: item.x,
                              originY: item.y,
                            },
                            { folder: item },
                            () => {
                              if (!editMode) setOpenFolderId(item.id);
                            }
                          )
                        }
                      >
                        <div className={`rvm-icon-box${editMode && !isDraggingThis ? ' rvm-jiggle' : ''}`}>
                          <FolderFace appIds={item.apps} appById={appById} />
                        </div>
                        <span className="rvm-slot-label">{item.name}</span>
                      </button>
                      {editMode && !isDraggingThis ? (
                        <button
                          type="button"
                          className="rvm-remove-badge"
                          aria-label={`Remover pasta ${item.name}`}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => handleRemoveHomeItem(item.id)}
                        >
                          ×
                        </button>
                      ) : null}
                    </>
                  ) : (() => {
                    const app = appById.get(item.appId);
                    if (!app) return null;
                    return (
                      <>
                        <button
                          type="button"
                          className={`rvm-slot-btn${isMerging ? ' is-merging' : ''}`}
                          onPointerDown={(e) =>
                            armPointer(
                              e,
                              {
                                source: 'home',
                                pageIndex: safePageIndex,
                                itemId: item.id,
                                appId: app.id,
                                originX: item.x,
                                originY: item.y,
                              },
                              { app },
                              () => {
                                if (!editMode) handleLaunchApp(app);
                              }
                            )
                          }
                        >
                          <div className={`rvm-icon-box${editMode && !isDraggingThis ? ' rvm-jiggle' : ''}`}>
                            <div
                              className="rvm-app-glyph"
                              style={{ background: app.icon.bg, color: app.icon.fg ?? '#fff' }}
                            >
                              {app.icon.symbol}
                            </div>
                            {app.badgeCount ? <span className="rvm-app-badge">{app.badgeCount}</span> : null}
                          </div>
                          <span className="rvm-slot-label">{app.name}</span>
                        </button>
                        {editMode && !isDraggingThis ? (
                          <button
                            type="button"
                            className="rvm-remove-badge"
                            aria-label={`Remover ${app.name}`}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() => handleRemoveHomeItem(item.id)}
                          >
                            ×
                          </button>
                        ) : null}
                      </>
                    );
                  })()}
                </div>
              );
            })}
          </div>

          {/* Indicadores de Página */}
          <div className="rvm-page-dots">
            {config.pages.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                aria-label={`Página ${idx + 1}`}
                aria-current={idx === safePageIndex ? 'page' : undefined}
                className={`rvm-page-dot${idx === safePageIndex ? ' is-active' : ''}`}
                onClick={() => setPageIndex(idx)}
              />
            ))}
          </div>

          {/* Dock Inferior Fixo (até 5 slots) */}
          <div data-dock className="rvm-dock">
            {config.dock.map((entry, idx) => {
              const app = entry.appId ? appById.get(entry.appId) : undefined;
              const isDraggingThis = ghost?.payload.source === 'dock' && ghost.payload.itemId === entry.id;
              return (
                <div
                  key={entry.id}
                  className={`rvm-dock-slot${dockHi === idx ? ' is-hi' : ''}`}
                  style={{ opacity: isDraggingThis ? 0.3 : 1 }}
                >
                  <button
                    type="button"
                    className={`rvm-dock-btn${editMode && !isDraggingThis ? ' rvm-jiggle' : ''}`}
                    aria-label={app?.name ?? entry.folder?.name ?? 'Atalho Dock'}
                    onPointerDown={(e) =>
                      armPointer(
                        e,
                        {
                          source: 'dock',
                          pageIndex: safePageIndex,
                          itemId: entry.id,
                          appId: entry.appId,
                          dockIndex: idx,
                        },
                        { app, folder: entry.folder },
                        () => {
                          if (editMode) return;
                          if (entry.folder) setOpenFolderId(entry.id);
                          else if (app) handleLaunchApp(app);
                        }
                      )
                    }
                  >
                    {entry.folder ? (
                      <FolderFace appIds={entry.folder.apps} appById={appById} />
                    ) : app ? (
                      <div
                        className="rvm-app-glyph"
                        style={{ background: app.icon.bg, color: app.icon.fg ?? '#fff' }}
                      >
                        {app.icon.symbol}
                      </div>
                    ) : null}
                  </button>
                  {editMode && !isDraggingThis ? (
                    <button
                      type="button"
                      className="rvm-remove-badge"
                      style={{ top: -2, left: -2 }}
                      aria-label="Remover do dock"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => handleRemoveDockAt(idx)}
                    >
                      ×
                    </button>
                  ) : null}
                </div>
              );
            })}
            {Array.from({ length: Math.max(0, 5 - config.dock.length) }).map((_, i) => (
              <div
                key={`empty-dock-${i}`}
                className={`rvm-dock-slot${dockHi === config.dock.length + i ? ' is-hi' : ''}`}
              />
            ))}
          </div>

          {/* Zona Superior de Remoção durante Arraste */}
          {ghost ? (
            <div className={`rvm-remove-zone${overRemove ? ' is-hot' : ''}`}>
              {overRemove ? 'Solte para remover da tela' : '↑ Arraste aqui para remover'}
            </div>
          ) : null}

          {/* Overlay de Busca Instantânea */}
          {searchMatches.length > 0 ? (
            <div className="rvm-search-results">
              {searchMatches.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  className="rvm-search-row"
                  onClick={() => handleLaunchApp(app)}
                >
                  <div
                    className="rvm-app-glyph is-mini"
                    style={{ width: 32, height: 32, background: app.icon.bg, color: app.icon.fg ?? '#fff', fontSize: 13 }}
                  >
                    {app.icon.symbol}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>{app.name}</div>
                    {app.description ? (
                      <div style={{ fontSize: 11, color: '#64748b' }}>{app.description}</div>
                    ) : null}
                  </div>
                </button>
              ))}
            </div>
          ) : null}

          {/* Overlay de Pasta Aberta (renomeação inline + reordenação + arrastar para fora) */}
          {openFolder ? (
            <div className="rvm-overlay-backdrop" onClick={() => setOpenFolderId(null)}>
              <div
                data-open-folder
                className="rvm-folder-modal"
                onClick={(e) => e.stopPropagation()}
              >
                <input
                  className="rvm-folder-title-input"
                  aria-label="Nome da pasta"
                  defaultValue={openFolder.name}
                  key={openFolder.id}
                  onBlur={(e) => handleRenameFolder(openFolder.id, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleRenameFolder(openFolder.id, e.currentTarget.value);
                      e.currentTarget.blur();
                    }
                  }}
                />
                <div className="rvm-folder-grid">
                  {openFolder.apps.map((appId, idx) => {
                    const app = appById.get(appId);
                    if (!app) return null;
                    return (
                      <div key={`${appId}-${idx}`} data-folder-index={idx} style={{ position: 'relative' }}>
                        <button
                          type="button"
                          className="rvm-folder-app-btn"
                          onPointerDown={(e) =>
                            armPointer(
                              e,
                              {
                                source: 'folder',
                                pageIndex: safePageIndex,
                                folderId: openFolder.id,
                                appId: app.id,
                                folderIndex: idx,
                                originX: openFolder.x,
                                originY: openFolder.y,
                              },
                              { app },
                              () => {
                                if (!editMode) handleLaunchApp(app);
                              }
                            )
                          }
                        >
                          <div className="rvm-icon-box">
                            <div
                              className="rvm-app-glyph"
                              style={{ background: app.icon.bg, color: app.icon.fg ?? '#fff' }}
                            >
                              {app.icon.symbol}
                            </div>
                          </div>
                          <span className="rvm-folder-app-label">{app.name}</span>
                        </button>
                        {editMode ? (
                          <button
                            type="button"
                            className="rvm-remove-badge"
                            aria-label={`Remover ${app.name} da pasta`}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() => handleRemoveFolderApp(openFolder.id, appId)}
                          >
                            ×
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}

          {/* Gaveta de Todas as Micro-Funções Autorizadas */}
          {drawerOpen ? (
            <div className="rvm-drawer">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 14 }}>Micro-Funções Autorizadas ({config.apps.length})</strong>
                <button type="button" className="rvm-btn-secondary" onClick={() => setDrawerOpen(false)}>
                  Fechar
                </button>
              </div>
              <p style={{ margin: '6px 0 0', fontSize: 11, color: 'var(--mob-muted)' }}>
                Toque para executar ou pressione e arraste para fixar na tela inicial.
              </p>
              <div className="rvm-drawer-grid">
                {config.apps.map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    className="rvm-slot-btn"
                    onPointerDown={(e) =>
                      armPointer(
                        e,
                        { source: 'drawer', pageIndex: safePageIndex, appId: app.id },
                        { app },
                        () => handleLaunchApp(app)
                      )
                    }
                  >
                    <div className="rvm-icon-box">
                      <div
                        className="rvm-app-glyph"
                        style={{ background: app.icon.bg, color: app.icon.fg ?? '#fff' }}
                      >
                        {app.icon.symbol}
                      </div>
                    </div>
                    <span className="rvm-slot-label">{app.name}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* Executor de Micro-Função Atômica DAV */}
          {runningApp ? (
            <ActionRunnerSheet
              app={runningApp}
              actor={actor}
              actorName={actorName}
              upcomingEvents={agendaEvents}
              onClose={() => setRunningApp(null)}
              onDataMutated={onDataMutated}
            />
          ) : null}
        </div>

        {/* Barra de Navegação Android (Voltar · Início · Gaveta) */}
        <nav className="rvm-navbar" aria-label="Navegação Android">
          <button
            type="button"
            className="rvm-nav-btn"
            aria-label="Voltar"
            onClick={() => {
              if (runningApp) setRunningApp(null);
              else if (drawerOpen) setDrawerOpen(false);
              else if (openFolderId) setOpenFolderId(null);
              else if (searchQuery) setSearchQuery('');
              else if (editMode) setEditMode(false);
            }}
          >
            ‹
          </button>
          <button
            type="button"
            className="rvm-nav-btn"
            aria-label="Início"
            onClick={() => {
              setRunningApp(null);
              setDrawerOpen(false);
              setOpenFolderId(null);
              setSearchQuery('');
              setEditMode(false);
              setPageIndex(0);
            }}
          >
            ○
          </button>
          <button
            type="button"
            className="rvm-nav-btn"
            aria-label="Gaveta de micro-funções"
            onClick={() => {
              setRunningApp(null);
              setOpenFolderId(null);
              setDrawerOpen((v) => !v);
            }}
          >
            ▢
          </button>
        </nav>
      </div>

      {/* Fantasma Flutuante durante Drag-and-Drop */}
      {ghost ? (
        <div className="rvm-drag-ghost" style={{ left: ghost.x, top: ghost.y }}>
          {ghost.widget ? (
            <div style={{ width: '100%', height: '100%', borderRadius: 14, background: 'var(--mob-widget)' }} />
          ) : ghost.folder ? (
            <FolderFace appIds={ghost.folder.apps} appById={appById} />
          ) : ghost.app ? (
            <div
              className="rvm-app-glyph"
              style={{ background: ghost.app.icon.bg, color: ghost.app.icon.fg ?? '#fff' }}
            >
              {ghost.app.icon.symbol}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
