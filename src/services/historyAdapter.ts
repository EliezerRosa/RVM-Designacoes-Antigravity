/**
 * History Adapter - Camada de Adaptação para Histórico
 * 
 * Converte WorkbookPart (tabela Apostila) para HistoryRecord
 * Permite derivar histórico de participações diretamente da tabela workbook_parts
 * sem quebrar dependências existentes no cooldownService.
 */

import { supabase } from '../lib/supabase';
import type { WorkbookPart, HistoryRecord } from '../types';
import { WorkbookStatus, HistoryStatus } from '../types';

/**
 * Status em que a parte NÃO representa participação: a pessoa não fez (CANCELADA) ou disse que não fará (REJEITADA).
 * O nome pode continuar na linha para avisos/S-140, mas não pode pesar em proximidade/carga/frescor (M-12).
 */
export const DEAD_PARTICIPATION_STATUSES: readonly string[] = ['CANCELADA', 'REJEITADA'];

export function isLiveParticipationStatus(status: string | undefined | null): boolean {
    return !DEAD_PARTICIPATION_STATUSES.includes(String(status || '').toUpperCase());
}

/** Converte partes em histórico do motor, descartando status mortos. Use SEMPRE em vez de `parts.map(workbookPartToHistoryRecord)`. */
export function partsToHistoryRecords(parts: WorkbookPart[]): HistoryRecord[] {
    return parts.filter(part => isLiveParticipationStatus(part.status)).map(workbookPartToHistoryRecord);
}

/**
 * Converte WorkbookPart para HistoryRecord
 * Formato esperado pelo cooldownService e motor de elegibilidade
 */
export function workbookPartToHistoryRecord(part: WorkbookPart): HistoryRecord {
    return {
        id: part.id,
        weekId: part.weekId,
        weekDisplay: part.weekDisplay,
        date: part.date,
        section: part.section,
        tipoParte: part.tipoParte,
        modalidade: part.modalidade,
        tituloParte: part.tituloParte,
        descricaoParte: part.descricaoParte,
        detalhesParte: part.detalhesParte,
        seq: part.seq,
        funcao: part.funcao as 'Titular' | 'Ajudante',
        duracao: parseInt(part.duracao) || 0,
        horaInicio: part.horaInicio,
        horaFim: part.horaFim,
        rawPublisherName: part.rawPublisherName,
        // SIMPLIFICADO: apenas nome
        resolvedPublisherName: part.resolvedPublisherName,
        resolvedPublisherId: part.resolvedPublisherId,
        status: HistoryStatus.APPROVED, // COMPLETED/PROMOTED = participação válida
        importSource: 'Excel',
        importBatchId: part.batch_id || '',
        createdAt: part.createdAt || new Date().toISOString(),
        updatedAt: part.updatedAt || new Date().toISOString(),
    };
}

/**
 * Carrega histórico de participações da tabela workbook_parts
 * Carrega todas as partes com publicador em status VIVO (exclui CANCELADA/REJEITADA).
 * Isso garante que o motor considere designações recentes (PROPOSTA, DESIGNADA, etc.)
 * para calcular prioridade corretamente.
 */
import { fetchAllRows } from './supabasePagination';
import { HISTORY_LOOKBACK_MONTHS } from '../constants/config';

// ... (imports anteriores mantidos)

// Cache para evitar chamadas duplicadas
let _historyCache: { data: HistoryRecord[]; ts: number } | null = null;
let _historyPending: Promise<HistoryRecord[]> | null = null;
const HISTORY_CACHE_TTL = 60000; // 60 segundos

/**
 * Carrega histórico de participações da tabela workbook_parts
 * ATUALIZADO: Respeita janela de histórico definida em config.ts (12 meses)
 * v9.3: Usa Paginação para garantir carga total (>1000 rows)
 */
export async function loadCompletedParticipations(forceRefresh = false): Promise<HistoryRecord[]> {
    // Retorna cache se válido (ignorado quando forceRefresh = true, ex.: realtime de parts)
    if (!forceRefresh && _historyCache && Date.now() - _historyCache.ts < HISTORY_CACHE_TTL) {
        return _historyCache.data;
    }
    // Deduplicar chamadas concorrentes
    if (_historyPending) return _historyPending;

    _historyPending = (async () => {

    // Calcular data limite
    const limitDate = new Date();
    limitDate.setMonth(limitDate.getMonth() - HISTORY_LOOKBACK_MONTHS);
    const dateStr = limitDate.toISOString().split('T')[0];

    const data = await fetchAllRows<Record<string, unknown>>(
        'workbook_parts',
        (query) => query
            // Qualquer status VIVO conta (PROPOSTA/DESIGNADA/CONCLUIDA...). CANCELADA/REJEITADA não são participação.
            // Inclui partes atribuídas por ID mesmo quando resolved_publisher_name está NULL
            // (ex.: ajudantes resolvidos só por id) para não subcontar a frequência.
            .or('resolved_publisher_name.not.is.null,resolved_publisher_id.not.is.null')
            .not('status', 'in', `(${DEAD_PARTICIPATION_STATUSES.join(',')})`)
            .gte('date', dateStr)
            .order('date', { ascending: false })
    );

    const records = data.map(row => workbookPartToHistoryRecord(mapDbToWorkbookPart(row)));

    // Incorpora participações de fim de semana (Leitor de A Sentinela, Presidente FDS, Discurso Público)
    // sincronizadas do Hourglass via app_settings.weekend_history
    try {
        const { data: weekendData } = await supabase
            .from('app_settings')
            .select('value')
            .eq('key', 'weekend_history')
            .maybeSingle();

        if (weekendData?.value?.records && Array.isArray(weekendData.value.records)) {
            for (const r of weekendData.value.records) {
                if (!r.date || r.date < dateStr) continue;
                records.push({
                    id: r.id || `hg-wm-${r.date}-${r.tipoParte}`,
                    weekId: r.weekId || r.date,
                    weekDisplay: r.weekDisplay || '',
                    date: r.date,
                    section: 'Fim de Semana',
                    tipoParte: r.tipoParte || 'Leitor de A Sentinela',
                    modalidade: r.modalidade || 'Discurso de Ensino',
                    tituloParte: r.tituloParte || r.tipoParte || '',
                    descricaoParte: '',
                    detalhesParte: '',
                    seq: 99,
                    funcao: (r.funcao as 'Titular' | 'Ajudante') || 'Titular',
                    duracao: 30,
                    horaInicio: '',
                    horaFim: '',
                    rawPublisherName: r.publisherName || '',
                    resolvedPublisherName: r.publisherName || '',
                    resolvedPublisherId: r.publisherId || '',
                    status: HistoryStatus.APPROVED,
                    importSource: 'Hourglass',
                    importBatchId: 'weekend-sync',
                    createdAt: r.date,
                    updatedAt: r.date
                });
            }
        }
    } catch (e) {
        console.warn('[historyAdapter] Aviso ao carregar weekend_history (não crítico):', e);
    }

    _historyCache = { data: records, ts: Date.now() };
    _historyPending = null;
    return records;
    })();

    try {
        return await _historyPending;
    } catch (err) {
        _historyPending = null;
        throw err;
    }
}

/**
 * Carrega histórico de participações para um publicador específico
 * ATUALIZADO: Não filtra por status (consistente com loadCompletedParticipations)
 */
export async function loadPublisherParticipations(publisherName: string, publisherId?: string): Promise<HistoryRecord[]> {
    let query = supabase
        .from('workbook_parts')
        .select('*')
        .not('status', 'in', `(${DEAD_PARTICIPATION_STATUSES.join(',')})`)
        .order('date', { ascending: false })
        .range(0, 9999);

    query = publisherId
        ? query.eq('resolved_publisher_id', publisherId)
        : query.eq('resolved_publisher_name', publisherName);

    const { data, error } = await query;

    if (error) {
        console.error('[historyAdapter] Erro ao carregar participações do publicador:', error);
        return [];
    }

    return (data || []).map(row => workbookPartToHistoryRecord(mapDbToWorkbookPart(row)));
}

/**
 * Mapa interno para converter row do banco para WorkbookPart
 * Mantido local ao adapter para evitar acoplamento ao runtime da apostila
 */
function mapDbToWorkbookPart(row: Record<string, unknown>): WorkbookPart {
    return {
        id: (row.id as string) || '',
        year: (row.year as number) || new Date().getFullYear(),
        weekId: (row.week_id as string) || '',
        weekDisplay: (row.week_display as string) || '',
        date: (row.date as string) || '',
        section: (row.section as string) || '',
        tipoParte: (row.tipo_parte as string) || '',
        modalidade: (row.modalidade as string) || 'Demonstração',
        tituloParte: (row.part_title as string) || '',
        descricaoParte: (row.descricao as string) || '',
        detalhesParte: (row.detalhes_parte as string) || (row.detalhes as string) || '',
        seq: (row.seq as number) || 0,
        funcao: ((row.funcao as string) || 'Titular') as 'Titular' | 'Ajudante',
        duracao: (row.duracao as string) || '',
        horaInicio: (row.hora_inicio as string) || '',
        horaFim: (row.hora_fim as string) || '',
        rawPublisherName: (row.raw_publisher_name as string) || '',
        // SIMPLIFICADO: apenas nome
        resolvedPublisherName: (row.resolved_publisher_name as string) || undefined,
        resolvedPublisherId: (row.resolved_publisher_id as string) || undefined,
        isChairmanDerived: (row.is_chairman_derived as boolean) ?? false,
        status: (row.status as WorkbookStatus) || WorkbookStatus.PENDENTE,
        batch_id: (row.batch_id as string) || undefined,
        createdAt: (row.created_at as string) || '',
        updatedAt: (row.updated_at as string) || '',
    };
}

/**
 * Estatísticas de participações por status
 */
export async function getParticipationStats(): Promise<{
    total: number;
    completed: number;
    promoted: number;
    draft: number;
    refined: number;
}> {
    const { data, error } = await supabase
        .from('workbook_parts')
        .select('status')
        .range(0, 9999);

    if (error) {
        console.error('[historyAdapter] Erro ao carregar estatísticas:', error);
        return { total: 0, completed: 0, promoted: 0, draft: 0, refined: 0 };
    }

    const stats = {
        total: data?.length || 0,
        completed: data?.filter(r => r.status === WorkbookStatus.CONCLUIDA).length || 0,
        promoted: data?.filter(r => r.status === WorkbookStatus.DESIGNADA).length || 0,
        draft: data?.filter(r => r.status === WorkbookStatus.PENDENTE).length || 0,
        refined: data?.filter(r => r.status === WorkbookStatus.PROPOSTA).length || 0,
    };

    return stats;
}
