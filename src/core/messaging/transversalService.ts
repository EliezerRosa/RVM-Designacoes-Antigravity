/**
 * Serviços puros e regras de validação da Fase 6 — Transversais
 * (`src/core/messaging/transversalService.ts`).
 */

import { supabaseTransversalDataSource } from './transversalRepository';
import type {
  ActivityLogCategory,
  ActivityLogItem,
  ActivityLogResult,
  AnnouncementAudience,
  AnnouncementCategory,
  AnnouncementListResult,
  AnnouncementUpsertInput,
  Canonical5WLogParams,
  Canonical5WLogResult,
  CoAccessCodeRecord,
  CoAccessCreatedCode,
  CoAccessSnapshot,
  TransversalDataSource,
} from './transversalTypes';

const VALID_CATEGORIES = new Set<AnnouncementCategory>([
  'general',
  'field_service',
  'meetings',
  'assembly',
  'maintenance',
  'elders',
]);

const VALID_AUDIENCES = new Set<AnnouncementAudience>(['all', 'publishers', 'elders_ms', 'elders']);

export function normalizeCoAccessCode(raw: string): string {
  const alnum = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (alnum.length === 10 && alnum.startsWith('SC')) {
    return `SC-${alnum.slice(2, 6)}-${alnum.slice(6, 10)}`;
  }
  return raw.trim().toUpperCase();
}

export function isValidCoAccessCodeFormat(raw: string): boolean {
  const alnum = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return alnum.length >= 8 && alnum.length <= 16;
}

function escapeCsvCell(value: string): string {
  if (/[;"\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function renderActivityLogCsv(items: readonly ActivityLogItem[]): string {
  const header = ['Data/Hora', 'Categoria', 'Ação', 'Responsável', 'Resumo', 'Status', 'Origem'].join(';');
  const lines = items.map((it) =>
    [
      it.occurredAt,
      it.category,
      it.action,
      it.actorLabel,
      it.summary,
      it.status,
      it.sourceTable,
    ]
      .map((cell) => escapeCsvCell(String(cell ?? '')))
      .join(';')
  );
  return [header, ...lines].join('\r\n') + '\r\n';
}

export async function listAnnouncements(
  params: { includeArchived?: boolean; category?: AnnouncementCategory | null } = {},
  deps: TransversalDataSource = supabaseTransversalDataSource
): Promise<AnnouncementListResult> {
  return deps.listAnnouncementsRpc(params);
}

export async function upsertAnnouncement(
  input: AnnouncementUpsertInput,
  deps: TransversalDataSource = supabaseTransversalDataSource
) {
  if (!input.title.trim()) {
    throw new Error('Título do anúncio é obrigatório.');
  }
  const cat = input.category ?? 'general';
  if (!VALID_CATEGORIES.has(cat)) {
    throw new Error(`Categoria de anúncio inválida: ${cat}`);
  }
  const aud = input.audience ?? 'all';
  if (!VALID_AUDIENCES.has(aud)) {
    throw new Error(`Público-alvo inválido: ${aud}`);
  }
  if (input.attachmentUrl && input.attachmentUrl.trim() && !/^https?:\/\//i.test(input.attachmentUrl.trim())) {
    throw new Error('URL do anexo deve iniciar com http:// ou https://.');
  }
  return deps.upsertAnnouncementRpc({
    ...input,
    title: input.title.trim(),
    category: cat,
    audience: aud,
  });
}

export async function archiveAnnouncement(
  params: { id: string; archived?: boolean },
  deps: TransversalDataSource = supabaseTransversalDataSource
) {
  if (!params.id.trim()) {
    throw new Error('ID do anúncio é obrigatório.');
  }
  return deps.archiveAnnouncementRpc(params);
}

export async function getCongregationActivityLog(
  params: { daysBack?: number; category?: ActivityLogCategory | null; limit?: number } = {},
  deps: TransversalDataSource = supabaseTransversalDataSource
): Promise<ActivityLogResult> {
  const daysBack = Math.min(365, Math.max(1, Number(params.daysBack ?? 30)));
  const limit = Math.min(500, Math.max(10, Number(params.limit ?? 150)));
  return deps.getCongregationActivityLogRpc({
    daysBack,
    category: params.category ?? null,
    limit,
  });
}

export async function getAdminCanonical5WLog(
  params: Canonical5WLogParams = {},
  deps: TransversalDataSource = supabaseTransversalDataSource
): Promise<Canonical5WLogResult> {
  if (!deps.getAdminCanonical5WLogRpc) {
    throw new Error('Fonte de dados não suporta getAdminCanonical5WLogRpc.');
  }
  const daysBack = Math.min(365, Math.max(1, Number(params.daysBack ?? 14)));
  const limit = Math.min(500, Math.max(10, Number(params.limit ?? 100)));
  const offset = Math.max(0, Number(params.offset ?? 0));
  return deps.getAdminCanonical5WLogRpc({
    ...params,
    daysBack,
    limit,
    offset,
  });
}

export async function listCoAccessCodes(
  deps: TransversalDataSource = supabaseTransversalDataSource
): Promise<CoAccessCodeRecord[]> {
  return deps.listCoAccessCodesRpc();
}

export async function createCoAccessCode(
  params: { label: string; validDays?: number },
  deps: TransversalDataSource = supabaseTransversalDataSource
): Promise<CoAccessCreatedCode> {
  const validDays = Math.min(60, Math.max(1, Number(params.validDays ?? 14)));
  const label = params.label.trim() || `Visita SC (${new Date().toISOString().slice(0, 7)})`;
  return deps.createCoAccessCodeRpc({ label, validDays });
}

export async function revokeCoAccessCode(
  params: { id: string },
  deps: TransversalDataSource = supabaseTransversalDataSource
) {
  if (!params.id.trim()) {
    throw new Error('ID do código SC é obrigatório.');
  }
  return deps.revokeCoAccessCodeRpc(params);
}

export async function validateCoAccessCodeSnapshot(
  rawCode: string,
  deps: TransversalDataSource = supabaseTransversalDataSource
): Promise<CoAccessSnapshot> {
  if (!isValidCoAccessCodeFormat(rawCode)) {
    throw new Error('Informe um Código de Circuito válido (ex.: SC-XXXX-XXXX).');
  }
  return deps.validateCoAccessSnapshotRpc(normalizeCoAccessCode(rawCode));
}
