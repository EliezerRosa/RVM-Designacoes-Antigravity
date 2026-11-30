/**
 * Shell Principal da UI 3 — Celular Android (`src/features/mobile/ui/MobileApp.tsx`).
 *
 * Responsabilidades:
 * 1. Resolver o `ActionActorContext` real a partir do `AuthContext` + `permissionService`.
 * 2. Aplicar o Portão Nível 1 (`governance.ui.mobile`, trava dura SQL V-6) antes de renderizar.
 * 3. Carregar compromissos reais (próximas designações + ausências) para o Widget Central.
 * 4. Persistir o manifesto JSON personalizado por `publisherId` em `localStorage`,
 *    sempre reconciliado de forma fail-closed contra as capabilities DAV do ator.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../lib/supabase';
import { createPermissionGate, loadPermissions, type PermissionGate } from '../../../services/permissionService';
import type { ActionActorContext } from '../../../core/actions';
import type { CanonicalCapabilityKey } from '../../../contracts/canonicalPublisherContract';
import { resolveAppUrl } from '../../../utils/appUrl';
import {
  createDefaultRvmLauncherConfig,
  formatConfigError,
  parseLauncherConfig,
  prettyConfig,
  reconcileLauncherWithCapabilities,
  type LauncherAgendaEvent,
  type LauncherAppDef,
  type LauncherConfig,
} from '../launcher';
import { AndroidLauncherScreen } from './AndroidLauncherScreen';
import { JsonEditorPanel } from './JsonEditorPanel';

function storageKeyFor(publisherId: string | null): string {
  return `rvm-mobile-launcher-v1:${publisherId || 'admin'}`;
}

export function MobileApp() {
  const { user, profile, signOut } = useAuth();
  const [gate, setGate] = useState<PermissionGate | null>(null);
  const [loadingGate, setLoadingGate] = useState(true);
  const [rawConfig, setRawConfig] = useState<LauncherConfig>(() => createDefaultRvmLauncherConfig());
  const [jsonText, setJsonText] = useState<string>(() => prettyConfig(createDefaultRvmLauncherConfig()));
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [jsonOpen, setJsonOpen] = useState(false);
  const [liveEvents, setLiveEvents] = useState<LauncherAgendaEvent[]>([]);
  const [refreshTick, setRefreshTick] = useState(0);

  const actorPublisherId = profile?.publisher_id ?? null;
  const actorName = profile?.full_name || user?.email?.split('@')[0] || 'Publicador';

  // 1. Carregar permissões e capabilities efetivas
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoadingGate(true);
      try {
        const resolved = await loadPermissions(profile?.role ?? null, actorPublisherId);
        if (!cancelled) {
          setGate(createPermissionGate(resolved));
        }
      } catch (err) {
        console.error('[UI 3 Mobile] Falha ao carregar permissões:', err);
      } finally {
        if (!cancelled) setLoadingGate(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [actorPublisherId, profile?.role]);

  // 2. Hidratar layout JSON salvo do usuário
  useEffect(() => {
    try {
      const stored = localStorage.getItem(storageKeyFor(actorPublisherId));
      if (stored) {
        const parsed = parseLauncherConfig(JSON.parse(stored));
        setRawConfig(parsed);
        setJsonText(prettyConfig(parsed));
      }
    } catch {
      // fallback seguro para o manifesto padrão
    }
  }, [actorPublisherId]);

  // 3. Carregar próximas designações e ausências reais para o Widget Central
  useEffect(() => {
    if (!actorPublisherId) return;
    let cancelled = false;

    const loadAgenda = async () => {
      const todayIso = new Date().toISOString().slice(0, 10);
      const events: LauncherAgendaEvent[] = [];

      const { data: parts } = await supabase
        .from('workbook_parts')
        .select('id, date, titulo_parte, tipo_parte, status')
        .eq('resolved_publisher_id', actorPublisherId)
        .gte('date', todayIso)
        .not('status', 'in', '(CANCELADA,REJEITADA)')
        .order('date', { ascending: true })
        .limit(12);

      if (Array.isArray(parts)) {
        for (const p of parts) {
          events.push({
            id: `part-${String(p.id)}`,
            title: String(p.titulo_parte || p.tipo_parte || 'Designação RVM'),
            date: String(p.date || todayIso),
            subtitle: String(p.status || 'DESIGNADA'),
            color: p.status === 'CONFIRMADA' ? 'blue' : 'purple',
          });
        }
      }

      const { data: absences } = await supabase
        .from('publisher_absences')
        .select('id, start_date, end_date, reason')
        .eq('publisher_id', actorPublisherId)
        .eq('is_active', true)
        .gte('end_date', todayIso)
        .order('start_date', { ascending: true })
        .limit(8);

      if (Array.isArray(absences)) {
        for (const a of absences) {
          events.push({
            id: `abs-${String(a.id)}`,
            title: a.reason ? `Ausência: ${String(a.reason)}` : 'Período de ausência',
            date: String(a.start_date),
            subtitle: `até ${String(a.end_date)}`,
            color: 'gold',
          });
        }
      }

      if (!cancelled) setLiveEvents(events);
    };

    void loadAgenda();
    return () => {
      cancelled = true;
    };
  }, [actorPublisherId, refreshTick]);

  const actor: ActionActorContext = useMemo(() => {
    if (!gate) {
      return {
        isAdmin: false,
        actorPublisherId,
        capabilities: new Set<CanonicalCapabilityKey>(),
      };
    }
    return {
      isAdmin: gate.isFullAdmin(),
      actorPublisherId,
      capabilities: new Set<CanonicalCapabilityKey>(gate.getCapabilities()),
      legacyAllowedAgentActions: new Set<string>(gate.getAllowedAgentActions()),
    };
  }, [actorPublisherId, gate]);

  const reconciled = useMemo(() => {
    const withLiveEvents: LauncherConfig = {
      ...rawConfig,
      events: liveEvents.length > 0 ? liveEvents : rawConfig.events,
    };
    return reconcileLauncherWithCapabilities(withLiveEvents, actor);
  }, [actor, liveEvents, rawConfig]);

  const canShowJson = actor.isAdmin || actor.capabilities.has('governance.console');

  const persistConfig = useCallback(
    (next: LauncherConfig) => {
      setRawConfig(next);
      setJsonText(prettyConfig(next));
      setJsonError(null);
      try {
        localStorage.setItem(storageKeyFor(actorPublisherId), JSON.stringify(next));
      } catch {
        // quota local opcional
      }
    },
    [actorPublisherId]
  );

  const handleApplyJson = useCallback(
    (text: string): boolean => {
      try {
        const parsed = parseLauncherConfig(JSON.parse(text));
        persistConfig(parsed);
        return true;
      } catch (err) {
        setJsonError(formatConfigError(err));
        setJsonText(text);
        return false;
      }
    },
    [persistConfig]
  );

  const handleReset = useCallback(() => {
    const def = createDefaultRvmLauncherConfig();
    persistConfig(def);
    try {
      localStorage.removeItem(storageKeyFor(actorPublisherId));
    } catch {
      // ignore
    }
  }, [actorPublisherId, persistConfig]);

  const handleShortcut = useCallback((shortcut: NonNullable<LauncherAppDef['shortcut']>) => {
    if (shortcut === 'json-editor') {
      setJsonOpen(true);
      return;
    }
    if (shortcut === 'conversa') {
      window.location.href = resolveAppUrl('conversa.html');
      return;
    }
    if (shortcut === 'classic_rvm') {
      window.location.href = resolveAppUrl('index.html');
    }
  }, []);

  if (loadingGate) {
    return (
      <div className="rvm-lock-screen">
        <div className="rvm-lock-card">
          <strong style={{ fontSize: 16 }}>Carregando RVM Mobile…</strong>
          <p style={{ fontSize: 13, color: 'var(--mob-muted)' }}>
            Verificando permissões no Portão DAV (Nível 1 & Nível 2).
          </p>
        </div>
      </div>
    );
  }

  // Portão Nível 1 (`governance.ui.mobile` — trava dura SQL V-6)
  if (!reconciled.uiAllowed) {
    return (
      <div className="rvm-lock-screen">
        <div className="rvm-lock-card">
          <div style={{ fontSize: 32, marginBottom: 8 }}>🔒</div>
          <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>Acesso à UI 3 (Celular Android)</h2>
          <p style={{ fontSize: 13, color: 'var(--mob-muted)', lineHeight: 1.5 }}>
            {reconciled.denialReason ||
              'A entrada nesta interface exige concessão explícita do Administrador Técnico (governance.ui.mobile).'}
          </p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 16 }}>
            <button
              type="button"
              className="rvm-btn-secondary"
              onClick={() => {
                window.location.href = resolveAppUrl('conversa.html');
              }}
            >
              Ir para Conversa RVM
            </button>
            <button type="button" className="rvm-btn-secondary" onClick={() => void signOut()}>
              Sair
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rvm-mobile-shell">
      <div className="rvm-mobile-stage">
        <AndroidLauncherScreen
          config={reconciled.config}
          actor={actor}
          actorName={actorName}
          canShowJson={canShowJson}
          onOpenJson={() => setJsonOpen((v) => !v)}
          onConfigChange={persistConfig}
          onShortcut={handleShortcut}
          onDataMutated={() => setRefreshTick((t) => t + 1)}
          onLogout={() => void signOut()}
        />
      </div>

      {canShowJson && jsonOpen ? (
        <JsonEditorPanel
          config={reconciled.config}
          jsonText={jsonText}
          jsonError={jsonError}
          isModal={window.innerWidth < 960}
          onChangeText={(t) => {
            setJsonText(t);
            setJsonError(null);
          }}
          onApply={handleApplyJson}
          onReset={handleReset}
          onClose={() => setJsonOpen(false)}
        />
      ) : null}
    </div>
  );
}
