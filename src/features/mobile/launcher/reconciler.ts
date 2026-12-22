/**
 * Reconciliador Fail-Closed de Permissões DAV (Nível 1 + Nível 2) para o Launcher Android.
 *
 * Garante que:
 * 1. Sem `governance.ui.mobile` (Nível 1), nenhum app fica autorizado.
 * 2. Qualquer `app` cuja micro-função DAV foi revogada é removido automaticamente do grid,
 *    das pastas e do dock (sem jamais ficar clicável).
 * 3. Pastas vazias ou reduzidas a 1 item se dissolvem de forma limpa (`collapseTinyFolders`).
 * 4. Novas micro-funções autorizadas ausentes no JSON salvo do usuário são encaixadas
 *    sem destruir a organização pessoal existente.
 */

import {
  canEnterUiShell,
  getVisibleActionsForShell,
  getVisibleUiShells,
  type ActionActorContext,
} from '../../../core/actions';
import { cloneConfig } from './schema';
import { collapseTinyFolders, ensurePage, firstEmpty, uid } from './layout';
import { RVM_DEFAULT_APPS } from './defaultRvmManifest';
import type { LauncherAppDef, LauncherConfig, LauncherHomeItem } from './types';

export function isLauncherAppAllowed(
  app: LauncherAppDef,
  actor: ActionActorContext,
  allowedActionIds: ReadonlySet<string>,
  allowedShells: ReadonlySet<string>
): boolean {
  if (app.shortcut === 'json-editor') {
    return actor.isAdmin || actor.capabilities.has('governance.console');
  }
  if (app.requiredShell) {
    return allowedShells.has(app.requiredShell);
  }
  if (app.actionId) {
    return allowedActionIds.has(app.actionId);
  }
  // Fail-closed: apps sem actionId nem shortcut autorizado não aparecem para não-admins
  return actor.isAdmin;
}

export interface ReconciledLauncherResult {
  readonly uiAllowed: boolean;
  readonly denialReason?: string;
  readonly config: LauncherConfig;
  readonly removedAppIds: readonly string[];
  readonly addedAppIds: readonly string[];
}

export function reconcileLauncherWithCapabilities(
  inputConfig: LauncherConfig,
  actor: ActionActorContext,
  options: { readonly injectNewlyGrantedApps?: boolean } = {}
): ReconciledLauncherResult {
  const uiGate = canEnterUiShell(actor, 'mobile');
  if (!uiGate.allowed) {
    const empty = cloneConfig(inputConfig);
    empty.apps = [];
    empty.pages = [{ id: 'locked', items: [] }];
    empty.dock = [];
    return {
      uiAllowed: false,
      denialReason: uiGate.reason,
      config: empty,
      removedAppIds: inputConfig.apps.map((a) => a.id),
      addedAppIds: [],
    };
  }

  const next = cloneConfig(inputConfig);
  const visibleSpecs = getVisibleActionsForShell(actor, 'mobile');
  const allowedActionIds = new Set(visibleSpecs.map((s) => s.actionId));
  const allowedShells = new Set<string>(getVisibleUiShells(actor));

  const removedAppIds: string[] = [];
  const allowedAppIds = new Set<string>();
  const keptApps: LauncherAppDef[] = [];

  for (const app of next.apps) {
    if (isLauncherAppAllowed(app, actor, allowedActionIds, allowedShells)) {
      allowedAppIds.add(app.id);
      keptApps.push(app);
    } else {
      removedAppIds.push(app.id);
    }
  }

  // Opcionalmente injeta novas micro-funções do catálogo padrão que o usuário passou a ter acesso
  const addedAppIds: string[] = [];
  if (options.injectNewlyGrantedApps !== false) {
    const existingActionIds = new Set(keptApps.map((a) => a.actionId).filter(Boolean));
    for (const defaultApp of RVM_DEFAULT_APPS) {
      if (allowedAppIds.has(defaultApp.id)) continue;
      if (defaultApp.actionId && existingActionIds.has(defaultApp.actionId)) continue;
      if (isLauncherAppAllowed(defaultApp, actor, allowedActionIds, allowedShells)) {
        keptApps.push({ ...defaultApp, icon: { ...defaultApp.icon } });
        allowedAppIds.add(defaultApp.id);
        addedAppIds.push(defaultApp.id);
      }
    }
  }

  next.apps = keptApps;

  // Filtra referências revogadas nas páginas
  for (const page of next.pages) {
    page.items = page.items.flatMap<LauncherHomeItem>((item) => {
      if (item.type === 'app') {
        return allowedAppIds.has(item.appId) ? [item] : [];
      }
      if (item.type === 'folder') {
        const filtered = item.apps.filter((id) => allowedAppIds.has(id));
        if (filtered.length === 0) return [];
        return [{ ...item, apps: filtered }];
      }
      if (item.type === 'widget') {
        const quickAddAllowed =
          item.quickAddActionId && allowedActionIds.has(item.quickAddActionId)
            ? item.quickAddActionId
            : undefined;
        return [{ ...item, quickAddActionId: quickAddAllowed }];
      }
      return [item];
    });
  }

  // Filtra referências revogadas no Dock
  next.dock = next.dock.flatMap((entry) => {
    if (entry.appId) {
      return allowedAppIds.has(entry.appId) ? [entry] : [];
    }
    if (entry.folder) {
      const filtered = entry.folder.apps.filter((id) => allowedAppIds.has(id));
      if (filtered.length === 0) return [];
      return [{ ...entry, folder: { ...entry.folder, apps: filtered } }];
    }
    return [];
  });

  collapseTinyFolders(next);

  // Aloca visualmente novos apps recém-concedidos na primeira vaga livre sem bagunçar o resto
  if (addedAppIds.length > 0) {
    for (const appId of addedAppIds) {
      let placed = false;
      for (const page of next.pages) {
        const spot = firstEmpty(page.items, next.columns, next.rows);
        if (spot) {
          page.items.push({ type: 'app', id: uid('app'), x: spot.x, y: spot.y, appId });
          placed = true;
          break;
        }
      }
      if (!placed) {
        const newIdx = ensurePage(next, next.pages.length);
        next.pages[newIdx].items.push({ type: 'app', id: uid('app'), x: 0, y: 0, appId });
      }
    }
  }

  return {
    uiAllowed: true,
    config: next,
    removedAppIds,
    addedAppIds,
  };
}
