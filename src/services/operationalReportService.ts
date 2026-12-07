/**
 * Operational Report Service — Acesso ao Log Canônico Humano (`vw_operational_interaction_report`)
 *
 * Fornece a linha do tempo em linguagem 100% humana (sem jargão técnico, nomes de funções,
 * tabelas ou erros de infraestrutura) para a UI de gestão, relatórios semanais e assistente Conversa.
 */
import { supabase } from '../lib/supabase';

export interface OperationalInteractionEntry {
    eventAt: string;
    eventAtBrt: string;
    weekId: string | null;
    meetingDate: string | null;
    meetingDateBr: string | null;
    partLabel: string;
    participantName: string;
    eventCategory: string;
    summary: string;
    actorName: string;
    channelLabel: string;
}

export interface OperationalReportFilter {
    weekId?: string;
    participantQuery?: string;
    sinceIso?: string;
    limit?: number;
}

export async function fetchOperationalInteractionReport(
    filter: OperationalReportFilter = {}
): Promise<OperationalInteractionEntry[]> {
    let query = supabase
        .from('vw_operational_interaction_report')
        .select('event_at, event_at_brt, week_id, meeting_date, meeting_date_br, part_label, participant_name, event_category, summary, actor_name, channel_label')
        .order('event_at', { ascending: false })
        .limit(filter.limit ?? 100);

    if (filter.weekId) {
        query = query.eq('week_id', filter.weekId);
    }
    if (filter.sinceIso) {
        query = query.gte('event_at', filter.sinceIso);
    }
    if (filter.participantQuery && filter.participantQuery.trim()) {
        const term = filter.participantQuery.trim();
        query = query.or(`participant_name.ilike.%${term}%,actor_name.ilike.%${term}%`);
    }

    const { data, error } = await query;
    if (error || !Array.isArray(data)) {
        return [];
    }

    return data.map(row => ({
        eventAt: String(row.event_at || ''),
        eventAtBrt: String(row.event_at_brt || ''),
        weekId: row.week_id ? String(row.week_id) : null,
        meetingDate: row.meeting_date ? String(row.meeting_date) : null,
        meetingDateBr: row.meeting_date_br ? String(row.meeting_date_br) : null,
        partLabel: String(row.part_label || ''),
        participantName: String(row.participant_name || ''),
        eventCategory: String(row.event_category || ''),
        summary: String(row.summary || ''),
        actorName: String(row.actor_name || ''),
        channelLabel: String(row.channel_label || ''),
    }));
}
