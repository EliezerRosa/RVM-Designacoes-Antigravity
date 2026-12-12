/**
 * Repositório Supabase das RPCs da Fase 6 — Transversais (`src/core/messaging/transversalRepository.ts`).
 */

import { supabase } from '../../lib/supabase';
import type {
  ActivityLogCategory,
  ActivityLogResult,
  AnnouncementAudience,
  AnnouncementCategory,
  AnnouncementListResult,
  AnnouncementUpsertInput,
  Canonical5WLogItem,
  Canonical5WLogParams,
  Canonical5WLogResult,
  Canonical5WLogViewMode,
  CoAccessCodeRecord,
  CoAccessSnapshot,
  TransversalDataSource,
} from './transversalTypes';

export const ANNOUNCEMENTS_STORAGE_BUCKET = 'congregation-announcements';
export const MAX_ANNOUNCEMENT_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB

export const supabaseTransversalDataSource: TransversalDataSource = {
  async listAnnouncementsRpc(params) {
    const { data, error } = await supabase.rpc('announcements_list', {
      p_include_archived: params.includeArchived ?? false,
      p_category: params.category ?? null,
    });
    if (error) throw new Error(error.message);
    const rec = (data ?? {}) as Record<string, unknown>;
    return {
      canManage: Boolean(rec.canManage),
      rows: Array.isArray(rec.rows) ? (rec.rows as AnnouncementListResult['rows']) : [],
    };
  },

  async upsertAnnouncementRpc(input: AnnouncementUpsertInput) {
    const { data, error } = await supabase.rpc('announcements_upsert', {
      p_title: input.title,
      p_body: input.body ?? '',
      p_category: input.category ?? 'general',
      p_audience: input.audience ?? 'all',
      p_pinned: input.pinned ?? false,
      p_expires_at: input.expiresAt ?? null,
      p_attachment_name: input.attachmentName ?? null,
      p_attachment_url: input.attachmentUrl ?? null,
      p_attachment_storage_path: input.attachmentStoragePath ?? null,
      p_attachment_mime: input.attachmentMime ?? null,
      p_attachment_size_bytes: input.attachmentSizeBytes ?? null,
      p_is_archived: input.isArchived ?? false,
      p_id: input.id ?? null,
    });
    if (error) throw new Error(error.message);
    const rec = (data ?? {}) as Record<string, unknown>;
    return {
      id: String(rec.id ?? ''),
      title: String(rec.title ?? input.title),
      category: String(rec.category ?? 'general') as AnnouncementCategory,
      audience: String(rec.audience ?? 'all') as AnnouncementAudience,
      pinned: Boolean(rec.pinned),
      isArchived: Boolean(rec.isArchived),
    };
  },

  async archiveAnnouncementRpc(params) {
    const { data, error } = await supabase.rpc('announcements_archive', {
      p_id: params.id,
      p_archived: params.archived ?? true,
    });
    if (error) throw new Error(error.message);
    const rec = (data ?? {}) as Record<string, unknown>;
    return {
      id: String(rec.id ?? params.id),
      title: String(rec.title ?? ''),
      isArchived: Boolean(rec.isArchived),
    };
  },

  async getCongregationActivityLogRpc(params: {
    daysBack?: number;
    category?: ActivityLogCategory | null;
    limit?: number;
  }) {
    const { data, error } = await supabase.rpc('congregation_get_activity_log', {
      p_days_back: params.daysBack ?? 30,
      p_category: params.category ?? null,
      p_limit: params.limit ?? 150,
    });
    if (error) throw new Error(error.message);
    const rec = (data ?? {}) as Record<string, unknown>;
    return {
      daysBack: Number(rec.daysBack ?? params.daysBack ?? 30),
      total: Number(rec.total ?? 0),
      byCategory: (rec.byCategory ?? {}) as Record<string, number>,
      items: Array.isArray(rec.items) ? (rec.items as ActivityLogResult['items']) : [],
    };
  },

  async getAdminCanonical5WLogRpc(params: Canonical5WLogParams): Promise<Canonical5WLogResult> {
    const { data, error } = await supabase.rpc('admin_get_canonical_5w_log', {
      p_days_back: params.daysBack ?? 14,
      p_view_mode: params.viewMode ?? 'all',
      p_category: params.category || null,
      p_severity: params.severity || null,
      p_channel: params.channel || null,
      p_search: params.search?.trim() || null,
      p_limit: params.limit ?? 100,
      p_offset: params.offset ?? 0,
    });
    if (error) throw new Error(error.message);
    const rec = (data ?? {}) as Record<string, unknown>;
    const rawViewMode = String(rec.viewMode ?? params.viewMode ?? 'all');
    const viewMode: Canonical5WLogViewMode =
      rawViewMode === 'human' || rawViewMode === 'messaging' || rawViewMode === 'technical'
        ? rawViewMode
        : 'all';
    const items = Array.isArray(rec.items) ? (rec.items as Canonical5WLogItem[]) : [];
    return {
      daysBack: Number(rec.daysBack ?? params.daysBack ?? 14),
      viewMode,
      total: Number(rec.total ?? 0),
      limit: Number(rec.limit ?? params.limit ?? 100),
      offset: Number(rec.offset ?? params.offset ?? 0),
      returned: Number(rec.returned ?? items.length),
      summaryByCategory: (rec.summaryByCategory ?? {}) as Record<string, number>,
      summaryBySeverity: (rec.summaryBySeverity ?? {}) as Record<string, number>,
      items,
    };
  },

  async listCoAccessCodesRpc() {
    const { data, error } = await supabase.rpc('co_access_list_codes');
    if (error) throw new Error(error.message);
    const rec = (data ?? {}) as Record<string, unknown>;
    return Array.isArray(rec.rows) ? (rec.rows as CoAccessCodeRecord[]) : [];
  },

  async createCoAccessCodeRpc(params) {
    const { data, error } = await supabase.rpc('co_access_create_code', {
      p_label: params.label,
      p_valid_days: params.validDays ?? 14,
    });
    if (error) throw new Error(error.message);
    const rec = (data ?? {}) as Record<string, unknown>;
    return {
      id: String(rec.id ?? ''),
      label: String(rec.label ?? params.label),
      code: String(rec.code ?? ''),
      codePrefix: String(rec.codePrefix ?? ''),
      expiresAt: String(rec.expiresAt ?? ''),
      validDays: Number(rec.validDays ?? params.validDays ?? 14),
    };
  },

  async revokeCoAccessCodeRpc(params) {
    const { data, error } = await supabase.rpc('co_access_revoke_code', {
      p_id: params.id,
    });
    if (error) throw new Error(error.message);
    const rec = (data ?? {}) as Record<string, unknown>;
    return {
      id: String(rec.id ?? params.id),
      codePrefix: String(rec.codePrefix ?? ''),
      revoked: Boolean(rec.revoked),
    };
  },

  async validateCoAccessSnapshotRpc(code: string) {
    const { data, error } = await supabase.rpc('co_access_validate_snapshot', {
      p_code: code,
    });
    if (error) throw new Error(error.message);
    return data as CoAccessSnapshot;
  },
};

const ALLOWED_ATTACHMENT_MIME = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

/**
 * Faz upload de PDF/imagem (até 5 MB) para o bucket privado `congregation-announcements`.
 */
export async function uploadAnnouncementAttachment(file: File): Promise<{
  storagePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}> {
  if (!ALLOWED_ATTACHMENT_MIME.has(file.type)) {
    throw new Error('Tipo de arquivo não suportado. Envie PDF, PNG, JPG ou WEBP.');
  }
  if (file.size > MAX_ANNOUNCEMENT_ATTACHMENT_BYTES) {
    throw new Error('Arquivo excede o limite máximo de 5 MB.');
  }
  const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const storagePath = `board/${stamp}-${safeName}`;
  const { error } = await supabase.storage
    .from(ANNOUNCEMENTS_STORAGE_BUCKET)
    .upload(storagePath, file, { contentType: file.type, upsert: false });
  if (error) {
    throw new Error(`Falha ao enviar anexo: ${error.message}`);
  }
  return {
    storagePath,
    fileName: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
  };
}

/**
 * Gera URL assinada temporária (5 min) para abrir/baixar anexo privado do Quadro de Anúncios.
 */
export async function getAnnouncementAttachmentSignedUrl(storagePath: string): Promise<string> {
  const clean = storagePath.trim();
  if (!clean) throw new Error('Caminho do anexo vazio.');
  const { data, error } = await supabase.storage
    .from(ANNOUNCEMENTS_STORAGE_BUCKET)
    .createSignedUrl(clean, 300);
  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Não foi possível gerar link temporário do anexo.');
  }
  return data.signedUrl;
}
