/**
 * ConversationState — Gerenciamento do Contexto Curto da Conversa
 *
 * Mantém os ponteiros contextuais de curto prazo (última pessoa/semana citada,
 * estado de desambiguação em andamento e prévias de ação aguardando confirmação).
 */

import type { ConversaIntentId } from './intentCatalog';
import type { DisambiguationCandidate } from './entityResolver';
import type { ParsedSlots } from './nlu/l0Grammar';
import type { DocumentCarouselItem } from '../ports/documentPort';
import type { UpcomingAssignmentView } from '../ports/queryPort';
import type { WorkbookPart } from '../../../types';
import type { AssistantTechMeta } from './quickSuggestions';

export interface ActionPreviewState {
  intentId: ConversaIntentId;
  title: string;
  description: string;
  params: Record<string, unknown>;
  requiresConfirmation: boolean;
}

export interface DisambiguationState {
  intentId: ConversaIntentId;
  slotName: string;
  candidates: DisambiguationCandidate[];
  pendingSlots: ParsedSlots;
}

export interface InfoValueItem {
  label: string;
  value: string;
  detail?: string;
  badge?: string;
}

export interface InfoListItem {
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  badgeColor?: string;
  badgeTone?: 'primary' | 'success' | 'warning' | 'danger';
}

export interface DownloadLinkSpec {
  fileName: string;
  mimeType: string;
  content?: string;
  dataUrl?: string;
  label?: string;
}

export interface ConversaCardData {
  title?: string;
  subtitle?: string;
  description?: string;
  requiresConfirmation?: boolean;
  actionLabel?: string;
  actionType?: string;
  status?: 'success' | 'error';
  downloadLink?: DownloadLinkSpec;
  type?:
    | 'assignments-list'
    | 'week-parts-list'
    | 'vacant-parts-list'
    | 'pending-weeks-list'
    | 'assignment-week-board'
    | 'messaging-timeline'
    | 'ai-finops-summary'
    | 'info-list';
  items?: Array<
    UpcomingAssignmentView | WorkbookPart | DocumentCarouselItem | { weekId: string } | InfoListItem | InfoValueItem
  >;
  initialFocusId?: string;
  candidates?: DisambiguationCandidate[];
  found?: boolean;
  summary?: string;
  details?: string[];
  officialSource?: string;
}

export interface ChatMessageItem {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: number;
  intentId?: string;
  cardType?: 'micro-panel' | 'document-carousel' | 'explain' | 'action-preview' | 'clarify';
  cardData?: ConversaCardData;
  techMeta?: AssistantTechMeta;
}

export interface ConversaContextState {
  lastPersonId?: string;
  lastPersonName?: string;
  lastWeekId?: string;
  lastMonth?: string;
  lastIntentId?: string;
  lastPartType?: string;
  lastTimeFrame?: 'past' | 'present' | 'future';
  lastDocumentKind?: 's140' | 's89' | 's4' | 's1';
  activeDisambiguation?: DisambiguationState;
  pendingAction?: ActionPreviewState;
  voiceActive: boolean;
  ttsEnabled?: boolean;
  sttEnabled?: boolean;
}

export function createInitialContext(): ConversaContextState {
  return {
    voiceActive: true,
    ttsEnabled: true,
    sttEnabled: true,
  };
}

