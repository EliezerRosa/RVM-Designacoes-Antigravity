/**
 * Governança Neutra de Sincronismo Bidirecional & Console Local (`src/core/messaging/syncGovernance.ts`).
 *
 * 100% neutro (Invariante V-1) e protegido pela Trava V-6 (`governance.integrations` /
 * `technical_admin`). Nunca exposto a usuários sem permissão técnica.
 */

import { supabase } from '../../lib/supabase';

export type SyncDomainKey =
  | 'midweek'
  | 'absences'
  | 'reports'
  | 'attendance'
  | 'territories'
  | 'events'
  | 'weekend'
  | 'support_av'
  | 'cleaning'
  | 'publishers'
  | 'rsc'
  | 'public_witnessing'
  | 'speakers'
  | 'tags'
  | 'announcements';

export type SyncExecutionMode = 'dry_run' | 'apply';

export interface SyncDomainMeta {
  readonly key: SyncDomainKey;
  readonly label: string;
  readonly wave: 'B0' | 'B1' | 'B2' | 'B3';
  readonly description: string;
}

export const SYNC_DOMAIN_CATALOG: readonly SyncDomainMeta[] = [
  { key: 'midweek', label: 'Meio de Semana', wave: 'B0', description: 'Pauta soberana do motor de designações' },
  { key: 'absences', label: 'Ausências', wave: 'B0', description: 'Indisponibilidades de publicadores (3-vias)' },
  { key: 'reports', label: 'Relatórios S-4', wave: 'B1', description: 'Relatórios mensais de serviço de campo' },
  { key: 'attendance', label: 'Assistência S-88', wave: 'B1', description: 'Assistência às reuniões' },
  { key: 'territories', label: 'Territórios & S-13', wave: 'B2', description: 'Territórios, polígonos, S-13, pedidos e endereços' },
  { key: 'events', label: 'Eventos (Simbiose)', wave: 'B3', description: 'Calendário congregacional e vínculo com apostila' },
  { key: 'weekend', label: 'Fim de Semana', wave: 'B3', description: 'Discurso público, presidente, leitor e hospitalidade' },
  { key: 'support_av', label: 'A/V & Indicadores', wave: 'B3', description: 'Som, vídeo, microfones e indicadores' },
  { key: 'cleaning', label: 'Limpeza', wave: 'B3', description: 'Escala multi-grupo de limpeza do Salão' },
  { key: 'publishers', label: 'Publicadores & Grupos', wave: 'B3', description: 'Cadastro, grupos de campo e contatos de emergência' },
  { key: 'rsc', label: 'Saídas de Campo (RSC)', wave: 'B3', description: 'Dirigentes e locais de reunião de serviço de campo' },
  { key: 'public_witnessing', label: 'Testemunho Público', wave: 'B3', description: 'Locais, turnos e escala de carrinho' },
  { key: 'speakers', label: 'Oradores & Vizinhas', wave: 'B3', description: 'Oradores locais/visitantes, vizinhas e discursos fora' },
  { key: 'tags', label: 'Tags & Privilégios', wave: 'B3', description: 'Etiquetas e atribuições granulares' },
  { key: 'announcements', label: 'Quadro de Anúncios', wave: 'B3', description: 'Avisos congregacionais e anexos PDF' },
] as const;

export const DEFAULT_SYNC_DOMAINS: Readonly<Record<SyncDomainKey, boolean>> = {
  midweek: true,
  absences: true,
  reports: false,
  attendance: false,
  territories: false,
  events: false,
  weekend: false,
  support_av: false,
  cleaning: false,
  publishers: false,
  rsc: false,
  public_witnessing: false,
  speakers: false,
  tags: false,
  announcements: false,
};

export interface SyncGovernanceConfig {
  readonly enabled: boolean;
  readonly mode: SyncExecutionMode;
  readonly domains: Readonly<Record<SyncDomainKey, boolean>>;
  readonly firstSyncCompleted: {
    readonly reports: boolean;
    readonly territories: boolean;
  };
  readonly localConsoleUrl: string;
  readonly localConsoleLabel: string;
  readonly updatedAt: string | null;
  readonly updatedBy: string | null;
}

export interface SetSyncGovernanceConfigInput {
  readonly enabled?: boolean;
  readonly mode?: SyncExecutionMode;
  readonly domains?: Partial<Record<SyncDomainKey, boolean>>;
  readonly firstSyncCompleted?: Partial<{
    readonly reports: boolean;
    readonly territories: boolean;
  }>;
  readonly localConsoleUrl?: string;
  readonly localConsoleLabel?: string;
}

export interface SyncGovernanceDataSource {
  getSyncConfigRpc(): Promise<SyncGovernanceConfig>;
  setSyncConfigRpc(input: SetSyncGovernanceConfigInput): Promise<SyncGovernanceConfig>;
}

function normalizeSyncConfig(raw: unknown): SyncGovernanceConfig {
  const rec = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawDomains = (rec.domains && typeof rec.domains === 'object' ? rec.domains : {}) as Record<string, unknown>;
  const domains: Record<SyncDomainKey, boolean> = { ...DEFAULT_SYNC_DOMAINS };
  for (const meta of SYNC_DOMAIN_CATALOG) {
    if (typeof rawDomains[meta.key] === 'boolean') {
      domains[meta.key] = rawDomains[meta.key] as boolean;
    }
  }
  const rawFirst = (
    rec.firstSyncCompleted && typeof rec.firstSyncCompleted === 'object' ? rec.firstSyncCompleted : {}
  ) as Record<string, unknown>;
  const mode: SyncExecutionMode = rec.mode === 'apply' ? 'apply' : 'dry_run';
  const rawUrl = typeof rec.localConsoleUrl === 'string' && rec.localConsoleUrl.trim()
    ? rec.localConsoleUrl.trim()
    : 'http://localhost:4610';
  const rawLabel = typeof rec.localConsoleLabel === 'string' && rec.localConsoleLabel.trim()
    ? rec.localConsoleLabel.trim()
    : 'Console Sync Local';

  return {
    enabled: Boolean(rec.enabled),
    mode,
    domains,
    firstSyncCompleted: {
      reports: Boolean(rawFirst.reports),
      territories: Boolean(rawFirst.territories),
    },
    localConsoleUrl: rawUrl,
    localConsoleLabel: rawLabel,
    updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : null,
    updatedBy: typeof rec.updatedBy === 'string' ? rec.updatedBy : null,
  };
}

export function isValidLocalConsoleUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  return /^https?:\/\/[^\s]+$/i.test(trimmed);
}

export const supabaseSyncGovernanceDataSource: SyncGovernanceDataSource = {
  async getSyncConfigRpc(): Promise<SyncGovernanceConfig> {
    const { data, error } = await supabase.rpc('governance_get_sync_config');
    if (error) throw new Error(error.message);
    return normalizeSyncConfig(data);
  },

  async setSyncConfigRpc(input: SetSyncGovernanceConfigInput): Promise<SyncGovernanceConfig> {
    const { data, error } = await supabase.rpc('governance_set_sync_config', {
      p_enabled: typeof input.enabled === 'boolean' ? input.enabled : null,
      p_mode: input.mode ?? null,
      p_domains: input.domains ?? null,
      p_first_sync_completed: input.firstSyncCompleted ?? null,
      p_local_console_url: typeof input.localConsoleUrl === 'string' ? input.localConsoleUrl : null,
      p_local_console_label: typeof input.localConsoleLabel === 'string' ? input.localConsoleLabel : null,
    });
    if (error) throw new Error(error.message);
    return normalizeSyncConfig(data);
  },
};

export async function getSyncGovernanceConfig(
  deps: SyncGovernanceDataSource = supabaseSyncGovernanceDataSource
): Promise<SyncGovernanceConfig> {
  return deps.getSyncConfigRpc();
}

export async function setSyncGovernanceConfig(
  input: SetSyncGovernanceConfigInput,
  deps: SyncGovernanceDataSource = supabaseSyncGovernanceDataSource
): Promise<SyncGovernanceConfig> {
  if (input.mode !== undefined && input.mode !== 'dry_run' && input.mode !== 'apply') {
    throw new Error('Modo de sincronismo inválido. Utilize dry_run ou apply.');
  }
  if (input.localConsoleUrl !== undefined && !isValidLocalConsoleUrl(input.localConsoleUrl)) {
    throw new Error('URL do Console Sync Local deve iniciar com http:// ou https://.');
  }
  return deps.setSyncConfigRpc({
    ...input,
    localConsoleUrl: input.localConsoleUrl?.trim(),
    localConsoleLabel: input.localConsoleLabel?.trim(),
  });
}
