/**
 * BriefingPort — Adaptador de Pendências e Eventos Futuros
 *
 * Coleta:
 * 1. Designações reais do usuário a confirmar e a cumprir (usando status RVM + respostas do portal).
 * 2. Eventos especiais futuros via `specialEventService.getFutureEvents()` (`week` canônico).
 * 3. Prepara síntese falada em áudio (Speech) e texto para o micro-modal proativo.
 */

import type { UpcomingAssignmentView } from './queryPort';
import { queryPort } from './queryPort';
import { specialEventService } from '../../../services/specialEventService';
import { supabase } from '../../../lib/supabase';
import type { FsmRoleInversionRequestRecord, FsmRoleInversionStatus } from '../../../core/lifecycle';
import { formatDateBr } from '../core/dateFormat';

export interface ConversaSpecialEvent {
  id: string;
  name: string;
  startDate: string;
  endDate?: string;
  type?: string;
  description?: string;
}

export interface UserBriefingData {
  userName: string;
  hasPendingItems: boolean;
  assignmentsToConfirm: UpcomingAssignmentView[];
  assignmentsToFulfill: UpcomingAssignmentView[];
  upcomingEvents: ConversaSpecialEvent[];
  pendingInversionsToRespond?: FsmRoleInversionRequestRecord[];
  pendingInversionsRequested?: FsmRoleInversionRequestRecord[];
  writtenGreeting: string;
  spokenSummary: string;
}

export function buildBriefingData(
  userName: string,
  assignmentsToConfirm: UpcomingAssignmentView[] = [],
  assignmentsToFulfill: UpcomingAssignmentView[] = [],
  upcomingEvents: ConversaSpecialEvent[] = [],
  pendingInversionsToRespond: FsmRoleInversionRequestRecord[] = [],
  pendingInversionsRequested: FsmRoleInversionRequestRecord[] = []
): UserBriefingData {
  const hasPendingItems =
    pendingInversionsToRespond.length > 0 ||
    assignmentsToConfirm.length > 0 ||
    assignmentsToFulfill.length > 0 ||
    upcomingEvents.length > 0;

  let writtenGreeting = `Olá, ${userName}! `;
  let spokenSummary = `Olá, ${userName}. `;

  if (pendingInversionsToRespond.length > 0) {
    const plural = pendingInversionsToRespond.length > 1;
    writtenGreeting += `Você tem ${pendingInversionsToRespond.length} pedido${plural ? 's' : ''} de inversão de papéis aguardando sua resposta. `;
    spokenSummary += `Você tem ${pendingInversionsToRespond.length} pedido${plural ? 's' : ''} de inversão aguardando sua resposta. `;
  }

  if (assignmentsToConfirm.length > 0) {
    const plural = assignmentsToConfirm.length > 1;
    const noun = plural ? 'designações' : 'designação';
    writtenGreeting += `Você tem ${assignmentsToConfirm.length} ${noun} aguardando confirmação. `;
    spokenSummary += `Você tem ${assignmentsToConfirm.length} ${noun} para confirmar. `;
  } else if (assignmentsToFulfill.length > 0) {
    const plural = assignmentsToFulfill.length > 1;
    const noun = plural ? 'designações' : 'designação';
    const next = assignmentsToFulfill[0];
    const nextLabel = `${next.tipoParte} em ${formatDateBr(next.dateStr)}`;
    writtenGreeting += `Você tem ${assignmentsToFulfill.length} ${noun} a cumprir nas próximas reuniões (próxima: ${nextLabel}). `;
    spokenSummary += `Suas próximas designações estão em dia. `;
  } else if (pendingInversionsToRespond.length === 0) {
    writtenGreeting += `Tudo em dia com suas designações! Em que posso ajudar? `;
    spokenSummary += `Tudo em dia com suas designações. Como posso ajudar? `;
  }

  if (upcomingEvents.length > 0) {
    const nextEvent = upcomingEvents[0];
    const dateFormatted = nextEvent.startDate
      ? new Date(nextEvent.startDate + 'T00:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
      : '';
    writtenGreeting += `Lembre-se: ${nextEvent.name}${dateFormatted ? ` em ${dateFormatted}` : ''}.`;
    spokenSummary += `Próximo evento: ${nextEvent.name}.`;
  }

  return {
    userName,
    hasPendingItems,
    assignmentsToConfirm,
    assignmentsToFulfill,
    upcomingEvents,
    pendingInversionsToRespond,
    pendingInversionsRequested,
    writtenGreeting: writtenGreeting.trim(),
    spokenSummary: spokenSummary.trim(),
  };
}

export const briefingPort = {
  /**
   * Constrói o briefing do usuário ativo para acolhimento inicial ou retorno de foco
   */
  async getUserBriefing(
    _userId: string,
    publisherId?: string | null,
    userName: string = 'Irmão'
  ): Promise<UserBriefingData> {
    let assignmentsToConfirm: UpcomingAssignmentView[] = [];
    let assignmentsToFulfill: UpcomingAssignmentView[] = [];
    let pendingInversionsToRespond: FsmRoleInversionRequestRecord[] = [];
    let pendingInversionsRequested: FsmRoleInversionRequestRecord[] = [];

    if (publisherId) {
      const [allUpcoming, pendingInvRows] = await Promise.all([
        queryPort.getPublisherAssignments(publisherId, userName, true),
        typeof supabase.from === 'function'
          ? Promise.resolve(
              supabase
                .from('fsm_role_inversion_requests')
                .select(
                  'id, week_id, titular_part_id, assistant_part_id, requester_publisher_id, requester_publisher_name, partner_publisher_id, partner_publisher_name, part_title, status, requested_at, responded_at, response_note'
                )
                .eq('status', 'pending')
                .order('requested_at', { ascending: false })
            ).then((res) => (Array.isArray(res?.data) ? res.data : []), () => [])
          : Promise.resolve([]),
      ]);

      assignmentsToConfirm = allUpcoming.filter((a) => {
        if (a.portalResponse === 'confirmed' || a.portalResponse === 'refused') return false;
        const st = (a.status || '').toLowerCase();
        return ['proposta', 'pendente', 'aguardando'].includes(st);
      });

      assignmentsToFulfill = allUpcoming.filter((a) => {
        if (a.portalResponse === 'refused') return false;
        if (a.portalResponse === 'confirmed') return true;
        const st = (a.status || '').toLowerCase();
        return ['designada', 'confirmada', 'aprovada'].includes(st);
      });

      const mappedInversions: FsmRoleInversionRequestRecord[] = (pendingInvRows as Array<Record<string, unknown>>).map(
        (row) => ({
          id: String(row.id),
          weekId: String(row.week_id),
          titularPartId: String(row.titular_part_id),
          assistantPartId: String(row.assistant_part_id),
          requesterPublisherId: String(row.requester_publisher_id),
          requesterPublisherName: String(row.requester_publisher_name),
          partnerPublisherId: String(row.partner_publisher_id),
          partnerPublisherName: String(row.partner_publisher_name),
          partTitle: row.part_title ? String(row.part_title) : null,
          status: String(row.status) as FsmRoleInversionStatus,
          requestedAt: String(row.requested_at),
          respondedAt: row.responded_at ? String(row.responded_at) : null,
          responseNote: row.response_note ? String(row.response_note) : null,
        })
      );

      pendingInversionsToRespond = mappedInversions.filter(
        (inv) => String(inv.partnerPublisherId) === String(publisherId)
      );
      pendingInversionsRequested = mappedInversions.filter(
        (inv) => String(inv.requesterPublisherId) === String(publisherId)
      );
    }

    let upcomingEvents: ConversaSpecialEvent[] = [];
    try {
      const futureEvents = await specialEventService.getFutureEvents();
      upcomingEvents = futureEvents
        .filter((ev) => ev.approvalStatus !== 'REJECTED' && ev.approvalStatus !== 'REVOKED')
        .slice(0, 4)
        .map((ev) => {
          const template = specialEventService.getTemplateById(ev.templateId);
          return {
            id: ev.id,
            name: ev.theme || template?.name || 'Evento Especial',
            startDate: ev.week || '',
            type: ev.templateId,
            description: ev.observations || ev.observation,
          };
        });
    } catch (e) {
      console.warn('[BriefingPort] Falha ao carregar eventos futuros:', e);
    }

    return buildBriefingData(
      userName,
      assignmentsToConfirm,
      assignmentsToFulfill,
      upcomingEvents,
      pendingInversionsToRespond,
      pendingInversionsRequested
    );
  },
};
