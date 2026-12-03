/**
 * Contratos de domínio da Fase 6 — Transversais (`src/core/messaging/transversalTypes.ts`):
 * - Quadro de Anúncios Congregacional (avisos e anexos PDF)
 * - Log Consolidado de Atividade Congregacional
 * - Acesso Somente-Leitura por Código de Circuito (SC) com expiração
 */

export type AnnouncementCategory =
  | 'general'
  | 'field_service'
  | 'meetings'
  | 'assembly'
  | 'maintenance'
  | 'elders';

export type AnnouncementAudience = 'all' | 'publishers' | 'elders_ms' | 'elders';

export interface AnnouncementRecord {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly category: AnnouncementCategory;
  readonly audience: AnnouncementAudience;
  readonly pinned: boolean;
  readonly publishedAt: string;
  readonly expiresAt: string | null;
  readonly attachmentName: string | null;
  readonly attachmentUrl: string | null;
  readonly attachmentStoragePath: string | null;
  readonly attachmentMime: string | null;
  readonly attachmentSizeBytes: number | null;
  readonly isArchived: boolean;
  readonly isExpired: boolean;
  readonly createdBy: string | null;
  readonly updatedAt: string | null;
}

export interface AnnouncementListResult {
  readonly canManage: boolean;
  readonly rows: readonly AnnouncementRecord[];
}

export interface AnnouncementUpsertInput {
  readonly id?: string | null;
  readonly title: string;
  readonly body?: string;
  readonly category?: AnnouncementCategory;
  readonly audience?: AnnouncementAudience;
  readonly pinned?: boolean;
  readonly expiresAt?: string | null;
  readonly attachmentName?: string | null;
  readonly attachmentUrl?: string | null;
  readonly attachmentStoragePath?: string | null;
  readonly attachmentMime?: string | null;
  readonly attachmentSizeBytes?: number | null;
  readonly isArchived?: boolean;
}

export type ActivityLogCategory =
  | 'midweek'
  | 'publishers'
  | 'messaging'
  | 'secretariat'
  | 'territories'
  | 'announcements'
  | 'co_access'
  | 'system';

export interface ActivityLogItem {
  readonly id: string;
  readonly occurredAt: string;
  readonly category: ActivityLogCategory;
  readonly action: string;
  readonly actorLabel: string;
  readonly summary: string;
  readonly status: string;
  readonly sourceTable: string;
}

export interface ActivityLogResult {
  readonly daysBack: number;
  readonly total: number;
  readonly byCategory: Readonly<Record<string, number>>;
  readonly items: readonly ActivityLogItem[];
}

export type CoAccessCodeStatus = 'active' | 'expired' | 'revoked';

export interface CoAccessCodeRecord {
  readonly id: string;
  readonly label: string;
  readonly codePrefix: string;
  readonly expiresAt: string;
  readonly revokedAt: string | null;
  readonly revokedBy: string | null;
  readonly lastAccessedAt: string | null;
  readonly accessCount: number;
  readonly createdBy: string | null;
  readonly createdAt: string;
  readonly status: CoAccessCodeStatus;
}

export interface CoAccessCreatedCode {
  readonly id: string;
  readonly label: string;
  readonly code: string;
  readonly codePrefix: string;
  readonly expiresAt: string;
  readonly validDays: number;
}

export interface CoAccessSnapshot {
  readonly readOnly: true;
  readonly serviceYear: number;
  readonly generatedAt: string;
  readonly codeMeta: {
    readonly label: string;
    readonly codePrefix: string;
    readonly expiresAt: string;
    readonly accessCount: number;
  };
  readonly congregation: {
    readonly name: string;
    readonly congregationNumber: string | null;
    readonly midweekDow: number;
    readonly midweekTime: string;
    readonly weekendDow: number;
    readonly weekendTime: string;
    readonly schoolSize: number;
  } | null;
  readonly publishersSummary: {
    readonly totalActive: number;
    readonly elders: number;
    readonly ministerialServants: number;
    readonly publishers: number;
    readonly regularPioneers: number;
  };
  readonly fieldGroups: readonly {
    readonly id: string;
    readonly groupNumber: number | null;
    readonly name: string;
    readonly overseerName: string | null;
    readonly assistantName: string | null;
    readonly memberCount: number;
  }[];
  readonly regularPioneers: readonly {
    readonly name: string;
    readonly fieldGroupName: string | null;
  }[];
  readonly pastoralAttention: readonly {
    readonly name: string;
    readonly fieldGroupName: string | null;
    readonly monthsPreachedLast6: number;
    readonly status: 'irregular' | 'inactive';
  }[];
  readonly attendanceRecent: readonly {
    readonly referenceYear: number;
    readonly referenceMonth: number;
    readonly midweekAvg: number | null;
    readonly weekendAvg: number | null;
  }[];
  readonly territoriesSummary: {
    readonly total: number;
    readonly available: number;
    readonly checkedOut: number;
    readonly overdue: number;
  };
  readonly upcomingEvents: readonly {
    readonly title: string;
    readonly eventType: string;
    readonly startDate: string;
    readonly endDate: string;
    readonly notes: string | null;
  }[];
  readonly activeAnnouncements: readonly {
    readonly id: string;
    readonly title: string;
    readonly body: string;
    readonly category: AnnouncementCategory;
    readonly audience: AnnouncementAudience;
    readonly pinned: boolean;
    readonly publishedAt: string;
    readonly expiresAt: string | null;
    readonly attachmentName: string | null;
    readonly attachmentUrl: string | null;
  }[];
}

export interface TransversalDataSource {
  listAnnouncementsRpc(params: {
    includeArchived?: boolean;
    category?: AnnouncementCategory | null;
  }): Promise<AnnouncementListResult>;
  upsertAnnouncementRpc(input: AnnouncementUpsertInput): Promise<{
    id: string;
    title: string;
    category: AnnouncementCategory;
    audience: AnnouncementAudience;
    pinned: boolean;
    isArchived: boolean;
  }>;
  archiveAnnouncementRpc(params: {
    id: string;
    archived?: boolean;
  }): Promise<{
    id: string;
    title: string;
    isArchived: boolean;
  }>;
  getCongregationActivityLogRpc(params: {
    daysBack?: number;
    category?: ActivityLogCategory | null;
    limit?: number;
  }): Promise<ActivityLogResult>;
  listCoAccessCodesRpc(): Promise<CoAccessCodeRecord[]>;
  createCoAccessCodeRpc(params: {
    label: string;
    validDays?: number;
  }): Promise<CoAccessCreatedCode>;
  revokeCoAccessCodeRpc(params: { id: string }): Promise<{
    id: string;
    codePrefix: string;
    revoked: boolean;
  }>;
  validateCoAccessSnapshotRpc(code: string): Promise<CoAccessSnapshot>;
}
