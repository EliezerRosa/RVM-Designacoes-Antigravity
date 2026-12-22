import { supabase } from '../lib/supabase';
import { publisherDirectoryService } from './publisherDirectoryService';
import { createUnifiedActionContextService } from './unifiedActionContextServiceCore';

const _coreService = createUnifiedActionContextService({
    publisherDirectoryReader: publisherDirectoryService,
    partContextReader: {
        async getPartEligibilityRecord(partId: string) {
            const { data, error } = await supabase
                .from('workbook_parts')
                .select('id, week_id, tipo_parte, modalidade, date, section, funcao, part_title, descricao, detalhes_parte, seq')
                .eq('id', partId)
                .single();

            if (error || !data) {
                return null;
            }

            return {
                id: data.id,
                weekId: data.week_id,
                tipoParte: data.tipo_parte,
                modalidade: data.modalidade,
                date: data.date,
                section: data.section,
                funcao: data.funcao,
                partTitle: data.part_title,
                descricaoParte: data.descricao,
                detalhesParte: data.detalhes_parte,
                seq: data.seq,
            };
        },

        async getWeekTitulares(weekId: string) {
            const { data, error } = await supabase
                .from('workbook_parts')
                .select('part_title, resolved_publisher_id, resolved_publisher_name')
                .eq('week_id', weekId)
                .eq('funcao', 'Titular');

            if (error || !data) {
                return [];
            }

            return data.map(row => ({
                partTitle: row.part_title,
                resolvedPublisherId: row.resolved_publisher_id,
                resolvedPublisherName: row.resolved_publisher_name,
            }));
        },

        async getWeekParts(weekId: string) {
            const { data, error } = await supabase
                .from('workbook_parts')
                .select('id, week_id, date, section, tipo_parte, modalidade, part_title, descricao, detalhes_parte, seq, funcao, resolved_publisher_id, resolved_publisher_name, raw_publisher_name, status')
                .eq('week_id', weekId);

            if (error || !data) {
                return [];
            }

            return data.map(row => ({
                id: String(row.id),
                weekId: String(row.week_id || weekId),
                date: row.date,
                section: row.section,
                tipoParte: row.tipo_parte,
                modalidade: row.modalidade,
                partTitle: row.part_title,
                descricaoParte: row.descricao,
                detalhesParte: row.detalhes_parte,
                seq: row.seq,
                funcao: row.funcao,
                resolvedPublisherId: row.resolved_publisher_id,
                resolvedPublisherName: row.resolved_publisher_name,
                rawPublisherName: row.raw_publisher_name,
                status: row.status,
            }));
        },
    },
});

export const unifiedActionContextService = {
    ..._coreService,

    /**
     * Returns all resolved publisher names already assigned in a given week
     * (excluding the part itself, if partId is provided).
     */
    async getWeekAssignedNames(weekId: string, excludePartId?: string): Promise<string[]> {
        const { data, error } = await supabase
            .from('workbook_parts')
            .select('id, resolved_publisher_name')
            .eq('week_id', weekId)
            .not('resolved_publisher_name', 'is', null);

        if (error || !data) return [];

        return data
            .filter(row => row.id !== excludePartId && row.resolved_publisher_name)
            .map(row => row.resolved_publisher_name as string);
    },
};