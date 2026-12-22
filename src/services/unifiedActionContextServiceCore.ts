import { getModalidadeFromTipo } from '../constants/mappings';
import { EnumFuncao, type Publisher, type WorkbookPart } from '../types';
import { buildEligibilityContext as buildCanonicalEligibilityContext, isPastWeekDate } from './eligibilityService';

interface PartEligibilityRecord {
    id?: string;
    weekId: string;
    tipoParte: string;
    modalidade?: string | null;
    date: string;
    section: string;
    funcao?: string | null;
    partTitle?: string | null;
    descricaoParte?: string | null;
    detalhesParte?: string | null;
    seq?: number | null;
}

interface WeekTitularRecord {
    partTitle?: string | null;
    resolvedPublisherName?: string | null;
    resolvedPublisherId?: string | null;
}

export interface WeekPartSummaryRecord {
    id: string;
    weekId: string;
    date?: string | null;
    section?: string | null;
    tipoParte?: string | null;
    modalidade?: string | null;
    partTitle?: string | null;
    descricaoParte?: string | null;
    detalhesParte?: string | null;
    seq?: number | null;
    funcao?: string | null;
    resolvedPublisherId?: string | null;
    resolvedPublisherName?: string | null;
    rawPublisherName?: string | null;
    status?: string | null;
}

interface UnifiedActionContextDependencies {
    publisherDirectoryReader: {
        loadAllPublishers: () => Promise<Publisher[]>;
    };
    partContextReader: {
        getPartEligibilityRecord: (partId: string) => Promise<PartEligibilityRecord | null>;
        getWeekTitulares: (weekId: string) => Promise<WeekTitularRecord[]>;
        getWeekParts?: (weekId: string) => Promise<WeekPartSummaryRecord[]>;
    };
}

function toWorkbookPartSummary(record: WeekPartSummaryRecord): WorkbookPart {
    return {
        id: record.id,
        weekId: record.weekId,
        weekDisplay: record.weekId,
        date: record.date || record.weekId,
        section: record.section || '',
        tipoParte: record.tipoParte || '',
        modalidade: record.modalidade || getModalidadeFromTipo(record.tipoParte || '', record.section || ''),
        tituloParte: record.partTitle || record.tipoParte || '',
        descricaoParte: record.descricaoParte || '',
        detalhesParte: record.detalhesParte || '',
        seq: Number(record.seq ?? 0),
        funcao: record.funcao === 'Ajudante' ? 'Ajudante' : 'Titular',
        duracao: '',
        horaInicio: '',
        horaFim: '',
        rawPublisherName: record.rawPublisherName || '',
        resolvedPublisherId: record.resolvedPublisherId || undefined,
        resolvedPublisherName: record.resolvedPublisherName || undefined,
        status: (record.status || 'PROPOSTA') as WorkbookPart['status'],
        createdAt: '',
    };
}

export function createUnifiedActionContextService(dependencies: UnifiedActionContextDependencies) {
    async function loadPublishers() {
        return dependencies.publisherDirectoryReader.loadAllPublishers();
    }

    function matchPublisherByName(publishers: Publisher[], publisherName: string) {
        const normalized = publisherName.trim().toLowerCase();
        return publishers.find(publisher => publisher.name.trim().toLowerCase() === normalized) || null;
    }

    return {
        async resolvePublisherByName(publisherName: string) {
            const publishers = await loadPublishers();
            return matchPublisherByName(publishers, publisherName);
        },

        async buildEligibilityContext(partId: string, publisherName: string, publisherOverride?: Publisher) {
            const cleanPartId = partId.trim();
            const partData = await dependencies.partContextReader.getPartEligibilityRecord(cleanPartId);

            if (!partData) {
                throw new Error(`Parte não encontrada: "${cleanPartId}". Detalhe: Registro inexistente`);
            }

            const publishers = await loadPublishers();
            const publisher = publisherOverride || matchPublisherByName(publishers, publisherName);

            if (!publisher) {
                throw new Error(`Publicador não encontrado: "${publisherName}"`);
            }

            const tipoParte = partData.tipoParte || '';
            const modalidade = partData.modalidade || getModalidadeFromTipo(tipoParte, partData.section || '');
            const funcao = partData.funcao === 'Ajudante' ? EnumFuncao.AJUDANTE : EnumFuncao.TITULAR;

            // Caminho canônico completo (produção): usa todas as partes da semana para resolver
            // Titular ↔ Ajudante (gênero, cônjuge, parentIds, canPairWithNonParent e presidente).
            if (typeof dependencies.partContextReader.getWeekParts === 'function') {
                const weekPartRows = await dependencies.partContextReader.getWeekParts(partData.weekId);
                const weekParts = weekPartRows.map(toWorkbookPartSummary);
                const targetPart: WorkbookPart =
                    weekParts.find(wp => wp.id === (partData.id || cleanPartId)) ||
                    toWorkbookPartSummary({
                        id: partData.id || cleanPartId,
                        weekId: partData.weekId,
                        date: partData.date,
                        section: partData.section,
                        tipoParte,
                        modalidade,
                        partTitle: partData.partTitle,
                        descricaoParte: partData.descricaoParte,
                        detalhesParte: partData.detalhesParte,
                        seq: partData.seq,
                        funcao: partData.funcao,
                    });

                const canonicalCtx = buildCanonicalEligibilityContext(targetPart, weekParts, publishers);
                return {
                    publisher,
                    weekId: partData.weekId,
                    context: {
                        ...canonicalCtx,
                        modalidade,
                        funcao,
                    },
                };
            }

            // Fallback retrocompatível (somente titulares disponíveis)
            const isOracaoInicial = tipoParte.toLowerCase().includes('inicial');
            const isOracaoFinal = tipoParte.toLowerCase().includes('final');
            const isPastWeek = isPastWeekDate(partData.date);

            const weekTitulares = await dependencies.partContextReader.getWeekTitulares(partData.weekId);

            const presidentRecord = weekTitulares.find(t =>
                (t.partTitle || '').toLowerCase().includes('presidente')
            );
            const presidentName = presidentRecord?.resolvedPublisherName || undefined;

            let titularGender: 'brother' | 'sister' | undefined;
            let titularPublisherId: string | undefined;
            let titularSpouseId: string | undefined;
            let titularParentIds: string[] = [];
            let titularChildIds: string[] = [];
            let titularCanPairWithNonParent: boolean | undefined;

            if (funcao === EnumFuncao.AJUDANTE) {
                const currentTitle = partData.partTitle || '';
                const baseTitle = currentTitle
                    .replace(/\s*-\s*Ajudante.*/i, '')
                    .replace(/\(Ajudante\)/i, '')
                    .trim()
                    .toLowerCase();

                const titularMatch = weekTitulares.find(titular =>
                    (titular.partTitle || '').toLowerCase().includes(baseTitle)
                );

                if (titularMatch?.resolvedPublisherId || titularMatch?.resolvedPublisherName) {
                    const titular = publishers.find(candidate =>
                        (titularMatch.resolvedPublisherId && candidate.id === titularMatch.resolvedPublisherId) ||
                        (titularMatch.resolvedPublisherName && candidate.name.trim() === titularMatch.resolvedPublisherName.trim())
                    );
                    if (titular) {
                        titularGender = titular.gender;
                        titularPublisherId = titular.id;
                        titularSpouseId = titular.spouseId;
                        titularParentIds = titular.parentIds || [];
                        titularChildIds = publishers
                            .filter(p => (p.parentIds || []).includes(titular.id))
                            .map(p => p.id);
                        titularCanPairWithNonParent = titular.canPairWithNonParent;
                    }
                }
            }

            return {
                publisher,
                weekId: partData.weekId,
                context: {
                    modalidade,
                    funcao,
                    date: partData.date,
                    secao: partData.section,
                    partTitle: partData.partTitle || tipoParte,
                    partDescription: partData.descricaoParte || undefined,
                    partDetails: partData.detalhesParte || undefined,
                    isOracaoInicial,
                    isOracaoFinal,
                    isPastWeek,
                    titularGender,
                    titularPublisherId,
                    titularSpouseId,
                    titularParentIds,
                    titularChildIds,
                    titularCanPairWithNonParent,
                    presidentName,
                },
            };
        },
    };
}