import { useCallback, useEffect, useRef, useState } from 'react';
import type { HistoryRecord, Publisher, WorkbookPart } from '../types';
import { api } from '../services/api';
import { loadCompletedParticipations } from '../services/historyAdapter';
import { supabase } from '../lib/supabase';
import { updateRotationConfig } from '../services/unifiedRotationService';
import { publisherDirectoryService } from '../services/publisherDirectoryService';
import { workbookQueryService } from '../services/workbookQueryService';

export type AppActiveTab = 'workbook' | 'publishers' | 'territories' | 'backup' | 'agent' | 'admin' | 'communication' | 'monthly-reports' | 's38-profiles';

const VALID_TABS: AppActiveTab[] = ['workbook', 'publishers', 'territories', 'backup', 'agent', 'admin', 'communication', 'monthly-reports', 's38-profiles'];

interface UseAuthenticatedAppDataOptions {
  onInitialTabResolved?: (tab: AppActiveTab) => void;
  onCriticalError?: (message: string) => void;
}

const computePublisherHash = (publishers: Publisher[]) =>
  publishers.map(p =>
    `${p.id}:${p.name}:${p.gender}:${p.condition}:${p.isServing}` +
    `:${p.spouseId ?? ''}:${(p.parentIds ?? []).join(',')}` +
    `:${p.isNotQualified ?? false}:${p.requestedNoParticipation ?? false}` +
    `:${p.privileges?.canGiveTalks ?? false}:${p.isHelperOnly ?? false}`
  ).join('|');

const computePartsHash = (parts: WorkbookPart[]) =>
  `${parts.length}:${parts.map(p => `${p.id}:${p.resolvedPublisherName || ''}:${p.status}`).join('|')}`;

export function useAuthenticatedAppData({ onInitialTabResolved, onCriticalError }: UseAuthenticatedAppDataOptions = {}) {
  const [publishers, setPublishers] = useState<Publisher[]>([]);
  const [workbookParts, setWorkbookParts] = useState<WorkbookPart[]>([]);
  const [historyRecords, setHistoryRecords] = useState<HistoryRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isWorkbookLoading, setIsWorkbookLoading] = useState(false);
  const [, setLastPartsRefresh] = useState(0);
  const isWorkbookLoadingRef = useRef(false);
  const publisherHashRef = useRef('');
  const partsHashRef = useRef('INIT');

  const refreshWorkbookParts = useCallback(async (options?: { forceRefresh?: boolean }) => {
    if (isWorkbookLoadingRef.current) {
      return;
    }

    isWorkbookLoadingRef.current = true;
    setIsWorkbookLoading(true);

    try {
      const data = await workbookQueryService.getAllParts(undefined, options);
      setWorkbookParts(data);
      setLastPartsRefresh(Date.now());
    } catch (err) {
      console.error('[App] Error refreshing workbook parts:', err);
    } finally {
      isWorkbookLoadingRef.current = false;
      setIsWorkbookLoading(false);
    }
  }, []);

  const refreshAllData = useCallback(async () => {
    try {
      const [parts, pubs] = await Promise.all([
        workbookQueryService.getAllParts(),
        publisherDirectoryService.loadAllPublishers(),
      ]);
      setWorkbookParts(parts);
      setPublishers(pubs);
    } catch (err) {
      console.warn('[App] Error refreshing all data:', err);
    }
  }, []);

  useEffect(() => {
    async function loadData() {
      setIsLoading(true);
      try {
        console.log('Loading data from Supabase...');

        const [pubs, savedTab, history, engineConfig] = await Promise.all([
          publisherDirectoryService.loadAllPublishers().catch(err => {
            console.warn('Failed to load publishers', err);
            return [] as Publisher[];
          }),
          api.getSetting<AppActiveTab>('activeTab', 'workbook').catch(() => 'workbook' as AppActiveTab),
          loadCompletedParticipations().catch(() => [] as HistoryRecord[]),
          api.getSetting<any>('engine_config', null).catch(() => null),
        ]);

        if (engineConfig) {
          console.log('[App] Applying custom engine config from DB:', engineConfig);
          updateRotationConfig(engineConfig);
        }

        setHistoryRecords(history);
        setPublishers(pubs);
        publisherHashRef.current = computePublisherHash(pubs);
        console.log(`[App] Loaded ${pubs.length} publishers from DB`);

        onInitialTabResolved?.(VALID_TABS.includes(savedTab) ? savedTab : 'workbook');
      } catch (error) {
        console.error('Critical error loading data', error);
        onCriticalError?.('Erro crítico ao carregar dados.');
      } finally {
        setIsLoading(false);
      }
    }

    loadData();
  }, [onCriticalError, onInitialTabResolved]);

  useEffect(() => {
    console.log('[REALTIME] Setting up subscriptions...');
    let pollingInterval: ReturnType<typeof setInterval> | null = null;

    const unsubPublishers = api.subscribeToPublishers((newPubs) => {
      console.log(`[REALTIME] Publishers updated: ${newPubs.length}`);
      publisherHashRef.current = computePublisherHash(newPubs);
      setPublishers(newPubs);
    });

    pollingInterval = setInterval(async () => {
      try {
        const freshPubs = await publisherDirectoryService.loadAllPublishers();
        const newHash = computePublisherHash(freshPubs);

        if (newHash !== publisherHashRef.current) {
          console.log('[POLLING] Change detected, refreshing publishers...');
          publisherHashRef.current = newHash;
          setPublishers(freshPubs);
        }
      } catch (e) {
        console.warn('[POLLING] Error checking publishers:', e);
      }
    }, 30000);

    return () => {
      console.log('[REALTIME] Cleaning up subscriptions...');
      unsubPublishers();
      if (pollingInterval) clearInterval(pollingInterval);
    };
  }, []);

  useEffect(() => {
    console.log('[REALTIME] Setting up workbook_parts sync...');
    let partsPollingInterval: ReturnType<typeof setInterval> | null = null;
    let partsDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    let isPartsProcessing = false;

    const partsChannel = supabase
      .channel('parts-changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'workbook_parts' },
        async () => {
          if (isPartsProcessing) return;
          if (partsDebounceTimer) clearTimeout(partsDebounceTimer);
          partsDebounceTimer = setTimeout(async () => {
            try {
              isPartsProcessing = true;
              const freshParts = await workbookQueryService.getAllParts(undefined, { forceRefresh: true });
              partsHashRef.current = computePartsHash(freshParts);
              setWorkbookParts(freshParts);
              // Staleness fix: a projeção historyRecords é derivada de workbook_parts;
              // refrescar junto evita o "diff ao vivo" (score/agente liam snapshot do mount).
              try {
                const freshHistory = await loadCompletedParticipations(true);
                setHistoryRecords(freshHistory);
              } catch (e) {
                console.warn('[REALTIME] Failed to refresh history projection:', e);
              }
            } catch (err) {
              console.warn('[REALTIME] Failed to reload parts:', err);
            } finally {
              isPartsProcessing = false;
            }
          }, 350);
        },
      )
      .subscribe();

    workbookQueryService.getAllParts().then(parts => {
      partsHashRef.current = computePartsHash(parts);
    }).catch(() => {});

    partsPollingInterval = setInterval(async () => {
      try {
        const freshParts = await workbookQueryService.getAllParts(undefined, { forceRefresh: true });
        const newHash = computePartsHash(freshParts);
        if (newHash !== partsHashRef.current) {
          console.log('[POLLING] Parts change detected, refreshing...');
          partsHashRef.current = newHash;
          setWorkbookParts(freshParts);
          // Staleness fix: refrescar a projeção historyRecords junto com as parts.
          try {
            const freshHistory = await loadCompletedParticipations(true);
            setHistoryRecords(freshHistory);
          } catch (e) {
            console.warn('[POLLING] Failed to refresh history projection:', e);
          }
        }
      } catch (e) {
        console.warn('[POLLING] Error checking parts:', e);
      }
    }, 60000);

    return () => {
      console.log('[REALTIME] Cleaning up parts sync...');
      if (partsDebounceTimer) clearTimeout(partsDebounceTimer);
      if (partsPollingInterval) clearInterval(partsPollingInterval);
      supabase.removeChannel(partsChannel);
    };
  }, []);

  // Realtime: engine_config (app_settings) — propaga ajustes do Motor para todos
  // os usuários sem reload. Ao mudar a config, reaplica updateRotationConfig e
  // re-hidrata as listas para recomputar pontuações imediatamente.
  useEffect(() => {
    const ch = supabase
      .channel('app-settings-changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'app_settings' },
        async (payload: { new?: Record<string, unknown> | null; old?: Record<string, unknown> | null }) => {
          const key = (payload.new?.key as string | undefined) ?? (payload.old?.key as string | undefined);
          if (key && key !== 'engine_config') return;
          try {
            const cfg = await api.getSetting<any>('engine_config', null);
            if (cfg) {
              console.log('[REALTIME] engine_config changed, applying...');
              updateRotationConfig(cfg);
              void refreshAllData();
            }
          } catch (err) {
            console.warn('[REALTIME] Failed to apply engine_config:', err);
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [refreshAllData]);

  // Re-hidratação ao retomar (acordar de hibernação / voltar a aba / reconectar).
  // Deduplicada (sem chamar getAllParts 2× em paralelo) e com cooldown curto para evitar rajada ao alternar foco.
  useEffect(() => {
    let resumeDebounce: ReturnType<typeof setTimeout> | null = null;
    let lastRehydrateAt = 0;

    const rehydrate = (reason: string) => {
      const now = Date.now();
      if (reason === 'focus' && now - lastRehydrateAt < 15_000) return;
      if (resumeDebounce) clearTimeout(resumeDebounce);
      resumeDebounce = setTimeout(() => {
        lastRehydrateAt = Date.now();
        console.log(`[RESUME] Re-hydrating data after ${reason}...`);
        void (async () => {
          await refreshWorkbookParts({ forceRefresh: true });
          try {
            const pubs = await publisherDirectoryService.loadAllPublishers();
            const newHash = computePublisherHash(pubs);
            if (newHash !== publisherHashRef.current) {
              publisherHashRef.current = newHash;
              setPublishers(pubs);
            }
          } catch (err) {
            console.warn('[RESUME] Error refreshing publishers:', err);
          }
        })();
      }, 400);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') rehydrate('visibilitychange');
    };
    const onOnline = () => rehydrate('online');
    const onFocus = () => rehydrate('focus');

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener('focus', onFocus);

    return () => {
      if (resumeDebounce) clearTimeout(resumeDebounce);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('focus', onFocus);
    };
  }, [refreshWorkbookParts]);

  return {
    publishers,
    setPublishers,
    workbookParts,
    setWorkbookParts,
    historyRecords,
    isLoading,
    isWorkbookLoading,
    refreshWorkbookParts,
    refreshAllData,
  };
}