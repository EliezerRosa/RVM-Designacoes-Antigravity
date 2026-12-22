import { EnumFuncao, EnumModalidade, EnumTipoParte, type HistoryRecord, type Publisher, type WorkbookPart } from '../types';
import { getModalidadeFromTipo, isAutoAssignedToChairman } from '../constants/mappings';
import { collectPublisherKnownNames, normalizePublisherLookupKey } from '../contracts/canonicalPublisherContract';
import { getBlockInfo, type CooldownInfo } from './cooldownService';
import { buildEligibilityContext, checkEligibility, getCompatiblePartTypes, isElderOrMS, isElderCondition, isFsmNextAsHelperOncePending, resolveEffectiveModalidadeForS38 } from './eligibilityService';
import { calculateScore, getMostRecentFSMRole, getRankedCandidates, getRotationConfig, normPartType, type RotationScore, wasRecentlyPairedWith, calculateSectionDebt, isFSMHistoryRecord, isMidweekPresidentPart } from './unifiedRotationService';
import { getHistoryExcludingWeek, getIndexedHistoryForPublisher } from './historyIndexService';
import { findAvAssignmentForPublisher, getMechanicalAbsorptionLevel, type AvAssignment, type MechanicalAbsorptionLevel } from './avScheduleService';
import { formatRefusal5W, type Refusal5WDetails, type RefusalMemoryEntry } from './refusalMemoryService';

export interface RankedEligibleCandidate {
    publisher: Publisher;
    eligible: boolean;
    reason?: string;
    scoreData: RotationScore;
    blocked: boolean;
    cooldownInfo: CooldownInfo | null;
    inOtherPartSameWeek?: string;
    isSisterForDemo: boolean;
    lastAnyDate: string;
    priorityBucket: number;
    /** Gate duro Camada 1: já fez ESTA mesma parte na janela ±radius (simétrico). Bloqueia, com fallback de relaxamento. */
    samePartBlocked: boolean;
    /** Data (ISO) da ocorrência mais próxima da mesma parte na janela (para exibição). */
    samePartConflictDate?: string;
    /** Gate cruzado de Alta Visibilidade (Presidente ↔ Dirigente EBC em ±HIGH_VISIBILITY_ELDER_RADIUS_WEEKS). */
    highVisibilityBlocked: boolean;
    /** Data (ISO) do outro papel de Alta Visibilidade na janela (para exibição). */
    highVisibilityConflictDate?: string;
    /** Tipo da parte de Alta Visibilidade conflitante (ex.: 'Presidente', 'Dirigente EBC'). */
    highVisibilityConflictPart?: string;
    /** Soft Gate: possui outras partes elegíveis na mesma seção que AINDA NÃO realizou desde a última vez em targetPart. */
    sectionBlocked?: boolean;
    /** Quantidade de outras partes elegíveis pendentes na mesma seção. */
    sectionDebt?: number;
    /** Lista das partes elegíveis da seção pendentes de realização. */
    unperformedSectionParts?: string[];
    /** Gate do motor Q2/Q3 (alternância FSM / par recente): relaxável em último caso; motivo para exibição. */
    engineGateReason?: string;
    /** Designação mecânica na mesma reunião (Apoio/Áudio/Indicador/Microfone), se houver. */
    mechanicalAssignment?: AvAssignment;
    /** Nível de absorção/continuidade da função mecânica na mesma reunião (0=livre .. 4=cabine Som/Vídeo). */
    mechanicalConflictLevel: MechanicalAbsorptionLevel;
    /** Registro estruturado de recusa/bloqueio na semana (M-12), quando aplicável. */
    refusalEntry?: RefusalMemoryEntry;
    /** Detalhes formatados nos 5 W's para tooltip/hover/dropdown/modais (M-12). */
    refusalDetails5W?: Refusal5WDetails;
}

export interface RankedEligibleOptions {
    currentPresident?: string;
    excludeAssignedInSameWeek?: boolean;
    applyEngineRules?: boolean;
    /** Nomes inelegíveis para toda a semana-alvo (recusas reais ou bloqueios explícitos indicados na troca). */
    excludedPublisherNames?: string[];
    /** Registros estruturados de `refusal_logs` da semana com metadados completos (5 W's). */
    refusalEntries?: RefusalMemoryEntry[];
    /** Escala de apoio mecânico (Áudio/Vídeo/Indicadores/Microfones) para relaxamento escalonado de baixo peso. */
    mechanicalAssignments?: AvAssignment[];
}

export interface GateRelaxationInfo {
    /** True se o gate cruzado de Alta Visibilidade (Presidente ↔ Dirigente EBC) precisou ser relaxado para o 1º colocado. */
    highVisibilityRelaxed: boolean;
    /** True se o gate de mesma parte (±HEAVY_ROLE_RADIUS) precisou ser relaxado para o 1º colocado. */
    samePartRelaxed: boolean;
    /** True se o soft gate intra-seção foi relaxado ou dispensado para preservar candidato descansado/faixa. */
    sectionRelaxed: boolean;
    /** True se os gates FSM (Q2/Q3) precisaram ser relaxados para o 1º colocado. */
    engineGateRelaxed: boolean;
    /** True se o 1º colocado tem conflito mecânico de posto contínuo (nível >= 2) que precisou ser mantido/relaxado. */
    mechanicalConflictRelaxed?: boolean;
    /** Nível de absorção mecânica (0..4) do 1º colocado na mesma reunião. */
    mechanicalConflictLevelUsed?: MechanicalAbsorptionLevel;
}

export interface RankedEligibleResult {
    allCandidates: RankedEligibleCandidate[];
    eligibleCandidates: RankedEligibleCandidate[];
    currentPresident?: string;
    inWeekMap: Map<string, string>;
    scoringPartType: string;
    historyForScoring: HistoryRecord[];
    referenceDate: Date;
    gateRelaxation: GateRelaxationInfo;
}

function toReferenceDate(part: WorkbookPart): Date {
    if (!part.date) return new Date();
    if (part.date.includes('T')) return new Date(part.date);
    return new Date(part.date + 'T12:00:00');
}

function normalizePartType(value: string): string {
    return String(value || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function resolveScoringPartType(targetPart: WorkbookPart, modalidade: string): string {
    if (modalidade === EnumModalidade.DISCURSO_ESTUDANTE) return 'Discurso de Estudante';
    if (modalidade === EnumModalidade.LEITURA_ESTUDANTE) return 'Leitura da Bíblia';

    const targetNorm = normPartType(targetPart.tipoParte);
    const sectionNorm = normPartType(targetPart.section || '');

    if (modalidade === EnumModalidade.NECESSIDADES_LOCAIS || targetNorm.includes('necessidades locais')) {
        return EnumTipoParte.NECESSIDADES_LOCAIS;
    }

    if (modalidade === EnumModalidade.DISCURSO_ENSINO) {
        if (targetNorm.includes('joias')) return EnumTipoParte.JOIAS_ESPIRITUAIS;
        if (targetNorm.includes('parte vida crista') || sectionNorm.includes('vida crista')) {
            return EnumTipoParte.PARTE_VIDA_CRISTA;
        }
        if (
            sectionNorm.includes('ministerio') ||
            targetNorm.includes('o que voce diria') ||
            targetNorm.includes('consideracao')
        ) {
            return 'Consideração FSM';
        }
        if (targetNorm.includes('discurso tesouros') || sectionNorm.includes('tesouros')) {
            return EnumTipoParte.DISCURSO_TESOUROS;
        }
    }

    const compatible = getCompatiblePartTypes(modalidade as never);
    if (compatible.length === 0) return targetPart.tipoParte;

    const directMatch = compatible.find(partType => {
        const compatibleNorm = normPartType(partType);
        return compatibleNorm === targetNorm
            || compatibleNorm.includes(targetNorm)
            || targetNorm.includes(compatibleNorm);
    });

    return directMatch || compatible[0] || targetPart.tipoParte;
}

interface InWeekOccupancy {
    label: string;
    /** Grau de absorção/continuidade da parte RVM (1=Ajudante/Estudante, 2=Ensino/Discurso, 3=EBC 30min, 4=Presidente). */
    absorptionTier: 1 | 2 | 3 | 4;
}

interface InWeekLookup {
    byId: Map<string, InWeekOccupancy>;
    byNormalizedName: Map<string, InWeekOccupancy>;
    displayMap: Map<string, string>;
}

interface CurrentPresidentRef {
    id?: string;
    name?: string;
    normalizedName?: string;
}

function getRvmPartAbsorptionTier(part: WorkbookPart): 1 | 2 | 3 | 4 {
    const norm = normalizePartType(part.tipoParte);
    if (norm.includes('presidente')) return 4;
    if ((norm.includes('dirigente') || norm.includes('leitor')) && norm.includes('ebc')) return 3;
    if (part.funcao === 'Ajudante') return 1;
    const mod = part.modalidade || getModalidadeFromTipo(part.tipoParte, part.section);
    if (
        mod === EnumModalidade.LEITURA_ESTUDANTE ||
        mod === EnumModalidade.DEMONSTRACAO ||
        mod === EnumModalidade.DISCURSO_ESTUDANTE
    ) {
        return 1;
    }
    return 2;
}

function isHighAbsorptionRvmTarget(targetPart: WorkbookPart, modalidade: string): boolean {
    if (targetPart.funcao === EnumFuncao.AJUDANTE) return false;
    return (
        modalidade === EnumModalidade.PRESIDENCIA ||
        modalidade === EnumModalidade.DIRIGENTE_EBC ||
        modalidade === EnumModalidade.LEITOR_EBC
    );
}

function buildInWeekLookup(targetPart: WorkbookPart, allWeekParts: WorkbookPart[]): InWeekLookup {
    const byId = new Map<string, InWeekOccupancy>();
    const byNormalizedName = new Map<string, InWeekOccupancy>();
    const displayMap = new Map<string, string>();

    for (const weekPart of allWeekParts) {
        if (weekPart.id === targetPart.id) continue;
        if (weekPart.weekId !== targetPart.weekId) continue;
        if (weekPart.status === 'CANCELADA') continue;
        // Derivadas do presidente são espelho da Presidência, não designação própria — senão o presidente atual se auto-exclui da própria parte.
        if (isAutoAssignedToChairman(weekPart.tipoParte)) continue;

        const assignedId = weekPart.resolvedPublisherId ? String(weekPart.resolvedPublisherId).trim() : '';
        const assignedName = (weekPart.resolvedPublisherName || weekPart.rawPublisherName || '').trim();
        if (!assignedId && !assignedName) continue;

        const occupancy: InWeekOccupancy = {
            label: weekPart.tituloParte || weekPart.tipoParte,
            absorptionTier: getRvmPartAbsorptionTier(weekPart),
        };

        if (assignedId) {
            const prev = byId.get(assignedId);
            if (!prev || occupancy.absorptionTier > prev.absorptionTier) {
                byId.set(assignedId, occupancy);
            }
        }
        if (assignedName) {
            if (!displayMap.has(assignedName)) {
                displayMap.set(assignedName, occupancy.label);
            }
            const normKey = normalizePublisherLookupKey(assignedName);
            if (normKey) {
                const prev = byNormalizedName.get(normKey);
                if (!prev || occupancy.absorptionTier > prev.absorptionTier) {
                    byNormalizedName.set(normKey, occupancy);
                }
            }
        }
    }

    return { byId, byNormalizedName, displayMap };
}

function findInWeekOccupancy(publisher: Publisher, lookup: InWeekLookup, knownNames: ReadonlySet<string>): InWeekOccupancy | undefined {
    let best = lookup.byId.get(String(publisher.id));
    for (const key of knownNames) {
        const hit = lookup.byNormalizedName.get(key);
        if (hit && (!best || hit.absorptionTier > best.absorptionTier)) {
            best = hit;
        }
    }
    return best;
}

function resolveCurrentPresidentRef(allWeekParts: WorkbookPart[], fallback?: string): CurrentPresidentRef {
    const presPart = allWeekParts.find(part =>
        part.funcao === 'Titular'
        && normalizePartType(part.tipoParte).includes('presidente')
        && !!(part.resolvedPublisherId || part.resolvedPublisherName || part.rawPublisherName)
    );
    const name = fallback || presPart?.resolvedPublisherName || presPart?.rawPublisherName || undefined;
    const id = presPart?.resolvedPublisherId ? String(presPart.resolvedPublisherId).trim() : undefined;
    return {
        id: id || undefined,
        name,
        normalizedName: name ? normalizePublisherLookupKey(name) : undefined,
    };
}

function matchesPresidentRef(publisher: Publisher, presRef: CurrentPresidentRef, knownNames: ReadonlySet<string>): boolean {
    if (presRef.id && String(publisher.id) === presRef.id) return true;
    if (presRef.name && publisher.name === presRef.name) return true;
    if (presRef.normalizedName && knownNames.has(presRef.normalizedName)) return true;
    return false;
}

function isFinalPrayerPart(targetPart: WorkbookPart, modalidade: string): boolean {
    return modalidade === EnumModalidade.ORACAO && normalizePartType(targetPart.tipoParte).includes('oracao final');
}

function isFSMTitularPart(targetPart: WorkbookPart, modalidade: string): boolean {
    return targetPart.funcao === EnumFuncao.TITULAR
        && [EnumModalidade.LEITURA_ESTUDANTE, EnumModalidade.DEMONSTRACAO, EnumModalidade.DISCURSO_ESTUDANTE].includes(modalidade as never);
}

function resolveTitularName(targetPart: WorkbookPart, allWeekParts: WorkbookPart[], publishers: Publisher[], titularPublisherId?: string): string | undefined {
    if (titularPublisherId) {
        return publishers.find(publisher => publisher.id === titularPublisherId)?.name;
    }

    const sameSlotTitular = allWeekParts.find(part =>
        part.weekId === targetPart.weekId
        && part.id !== targetPart.id
        && part.seq === targetPart.seq
        && part.funcao === 'Titular'
    ) || allWeekParts.find(part =>
        part.weekId === targetPart.weekId
        && part.id !== targetPart.id
        && part.tipoParte === targetPart.tipoParte
        && part.funcao === 'Titular'
    );

    return sameSlotTitular?.resolvedPublisherName || sameSlotTitular?.rawPublisherName;
}

/**
 * Mapeia os tipos de parte elegíveis de uma seção para determinação de sectionDebt.
 * Só partes da MESMA CLASSE (ensino): Leitura da Bíblia e Leitor EBC ficam fora —
 * incluí-las tornava anciãos perpetuamente `sectionBlocked` (caso Israel Vieira, 2026-10-08).
 */
function getEligibleSectionPartTypes(section: string, publisher: Publisher): string[] {
    const secLower = (section || '').toLowerCase();

    if (secLower.includes('tesouros')) {
        const parts = ['Discurso Tesouros', 'Joias Espirituais'];
        return parts.filter(p => checkEligibility(publisher, getModalidadeFromTipo(p, section) as never, EnumFuncao.TITULAR).eligible);
    }

    if (secLower.includes('vida cristã') || secLower.includes('vida crista')) {
        const parts = ['Parte Vida Cristã', 'Dirigente EBC'];
        return parts.filter(p => checkEligibility(publisher, getModalidadeFromTipo(p, section) as never, EnumFuncao.TITULAR).eligible);
    }

    return [];
}

/** Registros do publicador dentro de ±windowWeeks da data de referência (passado e futuro; a semana-alvo já foi removida do histórico). */
function recordsInSymmetricWindow(publisher: Publisher, history: HistoryRecord[], referenceDate: Date, windowWeeks: number): HistoryRecord[] {
    const refMs = referenceDate.getTime();
    const winMs = windowWeeks * 7 * 24 * 60 * 60 * 1000;
    const knownNames = collectPublisherKnownNames(publisher);
    const entries = getIndexedHistoryForPublisher(history, publisher.id, publisher.name, knownNames);
    const result: HistoryRecord[] = [];
    for (const entry of entries) {
        if (!entry.dateStr) continue;
        if (Math.abs(entry.noonMs - refMs) <= winMs) {
            result.push(entry.record);
        }
    }
    return result;
}

/**
 * Fila cíclica de presidência da RVM (decisão Eliezer 2026-10-09; isolada de Presidente FDS em 2026-12-10):
 * nº de presidências RVM na janela ±PRESIDENCY_CYCLE_WINDOW_WEEKS.
 * Usado como bucket → quem presidiu menos vem antes; ninguém recebe a (k+1)-ésima enquanto houver elegível com k.
 */
export function countPresidenciesInCycle(publisher: Publisher, history: HistoryRecord[], referenceDate: Date, windowWeeks: number): number {
    return recordsInSymmetricWindow(publisher, history, referenceDate, windowWeeks)
        .filter(h => isMidweekPresidentPart(h.tipoParte, h.section, h.funcao))
        .length;
}

/**
 * Fila cíclica de Dirigente do EBC (decisão Eliezer 2026-12-04): nº de conduções do EBC na janela ±CBS_CONDUCTOR_CYCLE_WINDOW_WEEKS.
 * Usado como bucket → quem dirigiu menos vem antes; ninguém dirige pela (k+1)-ésima vez enquanto houver elegível com k.
 */
export function countCbsConductsInCycle(publisher: Publisher, history: HistoryRecord[], referenceDate: Date, windowWeeks: number): number {
    return recordsInSymmetricWindow(publisher, history, referenceDate, windowWeeks)
        .filter(h => {
            if (h.funcao === 'Ajudante') return false;
            const norm = normalizePartType(h.tipoParte);
            return norm.includes('dirigente') && norm.includes('ebc');
        })
        .length;
}

/**
 * Garantia de parte de estudante (decisão Eliezer 2026-10-09, atualizada 2026-11-17):
 * Ancião/SM sem NENHUMA parte FSM (titular ou ajudante) em ±STUDENT_PART_GUARANTEE_WEEKS está "em seca" → bucket 0.
 * REGRA ANCIÃO (2026-11-17): Ancião só é promovido à seca (bucket 0) se possuir explicitamente a flag
 * elderCanDoStudentParts: true. Servos Ministeriais mantêm a promoção normal de seca.
 */
export function isElderOrMSInStudentDrought(publisher: Publisher, history: HistoryRecord[], referenceDate: Date, windowWeeks: number): boolean {
    if (!isElderOrMS(publisher) || windowWeeks <= 0) return false;
    if (isElderCondition(publisher.condition)) {
        // S-38-T §6: anciãos com matriz granular seguem seus privilégios de estudante; sem canonicalProfile usa flag legado.
        const ext = publisher.canonicalProfile?.extendedPrivileges;
        const elderAllowedStudent = Array.isArray(ext)
            ? ext.some(k => k.startsWith('midweek.student_') || k === 'midweek.bible_reading')
            : Boolean(publisher.privileges?.elderCanDoStudentParts);
        if (!elderAllowedStudent) {
            return false;
        }
    }
    return !recordsInSymmetricWindow(publisher, history, referenceDate, windowWeeks).some(isFSMHistoryRecord);
}

const STUDENT_MODALITIES: string[] = [EnumModalidade.LEITURA_ESTUDANTE, EnumModalidade.DEMONSTRACAO, EnumModalidade.DISCURSO_ESTUDANTE];

/** Titulares ancião/SM já em partes de estudante nesta semana (para o teto semanal da garantia). */
function countElderMSStudentTitularsInWeek(targetPart: WorkbookPart, allWeekParts: WorkbookPart[], publishers: Publisher[]): number {
    return allWeekParts.filter(p => {
        if (p.id === targetPart.id || p.weekId !== targetPart.weekId || p.status === 'CANCELADA' || p.funcao !== 'Titular') return false;
        const mod = p.modalidade || getModalidadeFromTipo(p.tipoParte, p.section);
        if (!STUDENT_MODALITIES.includes(mod)) return false;
        const pub = publishers.find(x => (p.resolvedPublisherId && x.id === p.resolvedPublisherId) || (!!p.resolvedPublisherName && x.name === p.resolvedPublisherName));
        return !!pub && isElderOrMS(pub);
    }).length;
}

function computePriorityBucket(
    targetPart: WorkbookPart,
    modalidade: string,
    publisher: Publisher,
    inOtherPartOccupancy: InWeekOccupancy | undefined,
    isCurrentPresident: boolean,
    applyEngineRules: boolean,
    history: HistoryRecord[] = [],
    referenceDate: Date = new Date(),
    config: ReturnType<typeof getRotationConfig> = getRotationConfig(),
    droughtPromotionOpen = true,
): number {
    if (!applyEngineRules) return 1;

    if (isFinalPrayerPart(targetPart, modalidade)) {
        // Escalonamento gradual por absorção/continuidade da parte conflitante:
        // 1 = livre na semana | 2 = Ajudante/Estudante | 3 = Discurso/Ensino | 4 = EBC (30 min) | 5 = Presidente
        if (!inOtherPartOccupancy && !isCurrentPresident) return 1;
        if (isCurrentPresident) return 5;
        const tier = inOtherPartOccupancy?.absorptionTier ?? 2;
        if (tier <= 1) return 2;
        if (tier === 2) return 3;
        return 4;
    }

    if (targetPart.funcao === EnumFuncao.TITULAR && modalidade === EnumModalidade.PRESIDENCIA) {
        return countPresidenciesInCycle(publisher, history, referenceDate, config.PRESIDENCY_CYCLE_WINDOW_WEEKS ?? 52);
    }

    if (targetPart.funcao === EnumFuncao.TITULAR && modalidade === EnumModalidade.DIRIGENTE_EBC) {
        const cbsWindow = config.CBS_CONDUCTOR_CYCLE_WINDOW_WEEKS ?? 52;
        if (cbsWindow > 0) {
            return countCbsConductsInCycle(publisher, history, referenceDate, cbsWindow);
        }
    }

    if (targetPart.funcao === EnumFuncao.TITULAR && modalidade === EnumModalidade.LEITOR_EBC) {
        if (!isElderOrMS(publisher)) return 1;
        if (publisher.condition === 'Servo Ministerial') return 2;
        return 3;
    }

    if (targetPart.funcao === EnumFuncao.TITULAR && STUDENT_MODALITIES.includes(modalidade)) {
        if (droughtPromotionOpen && isElderOrMSInStudentDrought(publisher, history, referenceDate, config.STUDENT_PART_GUARANTEE_WEEKS ?? 13)) return 0;
        if (modalidade === EnumModalidade.DEMONSTRACAO && publisher.gender === 'sister') return 1;
        if (!isElderOrMS(publisher)) return modalidade === EnumModalidade.DEMONSTRACAO ? 2 : 1;
        if (publisher.condition === 'Servo Ministerial') return modalidade === EnumModalidade.DEMONSTRACAO ? 3 : 2;
        return modalidade === EnumModalidade.DEMONSTRACAO ? 4 : 3;
    }

    return 1;
}

export function getRankedEligibleForPart(
    targetPart: WorkbookPart,
    allWeekParts: WorkbookPart[],
    publishers: Publisher[],
    history: HistoryRecord[],
    options: RankedEligibleOptions = {},
): RankedEligibleResult {
    const rawModalidade = targetPart.modalidade || getModalidadeFromTipo(targetPart.tipoParte, targetPart.section);
    const funcao = targetPart.funcao === 'Ajudante' ? EnumFuncao.AJUDANTE : EnumFuncao.TITULAR;
    const applyEngineRules = options.applyEngineRules ?? true;
    const eligibilityContext = buildEligibilityContext(targetPart, allWeekParts, publishers);
    eligibilityContext.ignoreTextualConstraints = !applyEngineRules;
    const resolvedS38 = resolveEffectiveModalidadeForS38(rawModalidade as Parameters<typeof checkEligibility>[1], eligibilityContext);
    const modalidade = resolvedS38.modalidade;
    if (resolvedS38.secao && !eligibilityContext.secao) {
        eligibilityContext.secao = resolvedS38.secao;
    }
    const referenceDate = toReferenceDate(targetPart);
    const historyForScoring = getHistoryExcludingWeek(history, targetPart.weekId);
    const presidentRef = resolveCurrentPresidentRef(allWeekParts, options.currentPresident);
    const currentPresident = presidentRef.name;
    const scoringPartType = resolveScoringPartType(targetPart, modalidade);
    const inWeekLookup = buildInWeekLookup(targetPart, allWeekParts);
    const inWeekMap = inWeekLookup.displayMap;
    const mechanicalAssignments = options.mechanicalAssignments || [];
    const excludeAssignedInSameWeek = options.excludeAssignedInSameWeek ?? true;
    // M-12 (refinada): quem RECUSOU na semana (`refusal_logs`) ou teve BLOQUEIO EXPLÍCITO
    // indicado na troca manual não volta em nenhuma parte da semana.
    // Trocas administrativas puras (`substitutedPublisherName` sem recusa/bloqueio explícito)
    // NÃO bloqueiam o publicador para outras partes na semana.
    // Comparação normalizada (sem acento/caixa) contra nome operacional, aliases, nome preferencial e nome civil completo.
    const refusalEntryByKey = new Map<string, RefusalMemoryEntry>();
    for (const entry of (options.refusalEntries || [])) {
        if (entry.weekId && entry.weekId !== targetPart.weekId) continue;
        const key = normalizePublisherLookupKey(entry.publisherName);
        if (key && !refusalEntryByKey.has(key)) {
            refusalEntryByKey.set(key, entry);
        }
    }

    const weekExcludedNames = new Set<string>([
        ...(options.excludedPublisherNames || []),
        ...(options.refusalEntries || [])
            .filter(e => !e.weekId || e.weekId === targetPart.weekId)
            .map(e => e.publisherName),
    ].map(n => normalizePublisherLookupKey(n)).filter(Boolean));

    const config = getRotationConfig();
    const titularNameResolved = resolveTitularName(targetPart, allWeekParts, publishers, eligibilityContext.titularPublisherId);
    const titularPubObj = eligibilityContext.titularPublisherId
        ? publishers.find(p => p.id === eligibilityContext.titularPublisherId)
        : undefined;
    const titularKnownNames = titularPubObj ? collectPublisherKnownNames(titularPubObj) : undefined;
    const droughtPromotionOpen = countElderMSStudentTitularsInWeek(targetPart, allWeekParts, publishers) < (config.STUDENT_GUARANTEE_MAX_PER_WEEK ?? 2);

    const precomputedCandidates = publishers.map((publisher): RankedEligibleCandidate => {
        const knownNames = collectPublisherKnownNames(publisher);
        const isCurrentPresident = matchesPresidentRef(publisher, presidentRef, knownNames);
        const nextAsHelperOncePending = isFsmNextAsHelperOncePending(
            publisher,
            targetPart.weekId,
            historyForScoring,
            knownNames
        );
        const candidateEligibilityContext = nextAsHelperOncePending
            ? { ...eligibilityContext, fsmNextAsHelperOncePending: true }
            : eligibilityContext;
        let eligibility = checkEligibility(
            publisher,
            modalidade as Parameters<typeof checkEligibility>[1],
            funcao,
            candidateEligibilityContext,
        );

        let refusalEntry: RefusalMemoryEntry | undefined;
        let refusalDetails5W: Refusal5WDetails | undefined;

        if (eligibility.eligible && weekExcludedNames.size > 0) {
            let matchedExcluded = false;
            for (const known of knownNames) {
                if (!refusalEntry && refusalEntryByKey.has(known)) {
                    refusalEntry = refusalEntryByKey.get(known);
                }
                if (weekExcludedNames.has(known)) {
                    matchedExcluded = true;
                }
            }
            if (matchedExcluded) {
                if (refusalEntry) {
                    refusalDetails5W = formatRefusal5W(refusalEntry, { weekDisplay: targetPart.weekDisplay });
                    eligibility = { eligible: false, reason: refusalDetails5W.eligibilityReason };
                } else {
                    const fallbackEntry: RefusalMemoryEntry = {
                        kind: 'refusal',
                        weekId: targetPart.weekId,
                        partId: targetPart.id,
                        tipoParte: targetPart.tipoParte,
                        publisherName: publisher.name,
                        reason: 'Recusa ou bloqueio na semana registrado',
                    };
                    refusalDetails5W = formatRefusal5W(fallbackEntry, { weekDisplay: targetPart.weekDisplay });
                    eligibility = { eligible: false, reason: 'Recusou ou foi bloqueado nesta semana (Memória de Recusa)' };
                }
            }
        }

        const inOtherPartOccupancy = findInWeekOccupancy(publisher, inWeekLookup, knownNames);
        const inOtherPartSameWeek = inOtherPartOccupancy?.label;
        const allowsSecondAssignment = isFinalPrayerPart(targetPart, modalidade) || excludeAssignedInSameWeek === false;

        if (eligibility.eligible && inOtherPartSameWeek && !allowsSecondAssignment) {
            eligibility = { eligible: false, reason: 'Já tem designação nesta semana' };
        }

        // M-14 (Guarda anti-beco-sem-saída para Titular menor/restrito a pais):
        // Quando um publicador com canPairWithNonParent === false está sendo avaliado como Titular
        // de uma Demonstração ainda sem Ajudante definido, exige que ao menos 1 responsável em
        // `parentIds` esteja elegível como Ajudante para esta parte, livre na semana e fora da
        // memória de recusa — impedindo eleger o menor quando nenhum pai/mãe pode formar a dupla.
        if (
            eligibility.eligible &&
            funcao === EnumFuncao.TITULAR &&
            modalidade === EnumModalidade.DEMONSTRACAO &&
            !eligibilityContext.assistantPublisherId &&
            publisher.canPairWithNonParent === false
        ) {
            const parentIds = publisher.parentIds || [];
            const parentHelperContext = {
                ...eligibilityContext,
                titularGender: publisher.gender,
                titularPublisherId: publisher.id,
                titularSpouseId: publisher.spouseId,
                titularParentIds: parentIds,
                titularChildIds: [],
                titularCanPairWithNonParent: false,
                assistantGender: undefined,
                assistantPublisherId: undefined,
                assistantSpouseId: undefined,
                assistantParentIds: [],
                assistantChildIds: [],
                assistantCanPairWithNonParent: undefined,
            };

            const hasEligibleParentHelper = parentIds.some(parentId => {
                const parentPub = publishers.find(p => p.id === parentId);
                if (!parentPub) return false;

                const parentCheck = checkEligibility(
                    parentPub,
                    modalidade as Parameters<typeof checkEligibility>[1],
                    EnumFuncao.AJUDANTE,
                    parentHelperContext,
                );
                if (!parentCheck.eligible) return false;

                const parentKnownNames = collectPublisherKnownNames(parentPub);
                if (weekExcludedNames.size > 0) {
                    for (const known of parentKnownNames) {
                        if (weekExcludedNames.has(known)) return false;
                    }
                }

                if (excludeAssignedInSameWeek !== false) {
                    const parentOccupied = findInWeekOccupancy(parentPub, inWeekLookup, parentKnownNames);
                    if (parentOccupied) return false;
                }

                return true;
            });

            if (!hasEligibleParentHelper) {
                eligibility = {
                    eligible: false,
                    reason: 'BLOQUEADO: Nenhum pai/responsável cadastrado disponível e elegível como ajudante nesta semana',
                };
            }
        }

        const mechanicalAssignment = mechanicalAssignments.length > 0
            ? findAvAssignmentForPublisher(mechanicalAssignments, publisher.id, publisher.name, targetPart.weekId, targetPart.date, knownNames)
            : undefined;
        const mechanicalConflictLevel: MechanicalAbsorptionLevel = mechanicalAssignment
            ? (mechanicalAssignment.absorptionLevel ?? getMechanicalAbsorptionLevel(mechanicalAssignment.type, mechanicalAssignment.label))
            : 0;

        // Q2/Q3: gates do motor relaxáveis em último caso (4º estágio) — não tornam o candidato inelegível.
        let engineGateReason: string | undefined;

        if (eligibility.eligible && applyEngineRules && isFSMTitularPart(targetPart, modalidade)) {
            const alternWeeks = config.ROLE_ALTERNATION_WINDOW_WEEKS ?? 0;
            if (alternWeeks > 0) {
                const lastRole = getMostRecentFSMRole(publisher.name, historyForScoring, referenceDate, alternWeeks, publisher.id, knownNames);
                if (lastRole === 'Titular') {
                    engineGateReason = 'Motor: alternância FSM bloqueia novo Titular nesta janela';
                }
            }
        }

        if (eligibility.eligible && applyEngineRules && funcao === EnumFuncao.AJUDANTE) {
            const alternWeeks = config.ROLE_ALTERNATION_WINDOW_WEEKS ?? 0;
            const exemptHelperAlternation =
                publisher.isHelperOnly ||
                (nextAsHelperOncePending && modalidade === EnumModalidade.DEMONSTRACAO);
            if (alternWeeks > 0 && !exemptHelperAlternation) {
                const lastRole = getMostRecentFSMRole(publisher.name, historyForScoring, referenceDate, alternWeeks, publisher.id, knownNames);
                if (lastRole === 'Ajudante') {
                    engineGateReason = 'Motor: alternância FSM bloqueia novo Ajudante nesta janela';
                }
            }

            const pairWeeks = config.PAIR_REPETITION_WINDOW_WEEKS ?? 0;
            if (!engineGateReason && pairWeeks > 0 && titularNameResolved && eligibilityContext.titularPublisherId) {
                const isSpouseBypass = !!eligibilityContext.titularSpouseId && publisher.id === eligibilityContext.titularSpouseId;
                const isParentChildBypass = (eligibilityContext.titularParentIds || []).includes(publisher.id)
                    || (eligibilityContext.titularChildIds || []).includes(publisher.id)
                    || (publisher.parentIds || []).includes(eligibilityContext.titularPublisherId);

                if (!isSpouseBypass && !isParentChildBypass && wasRecentlyPairedWith(
                    publisher.name,
                    titularNameResolved,
                    historyForScoring,
                    referenceDate,
                    pairWeeks,
                    publisher.id,
                    eligibilityContext.titularPublisherId,
                    knownNames,
                    titularKnownNames
                )) {
                    engineGateReason = 'Motor: par recente com o titular nesta janela';
                }
            }
        }

        const scoreData = calculateScore(publisher, scoringPartType, historyForScoring, referenceDate, currentPresident);

        // `calculateScore` já avaliou `isBlocked(publisher.name, historyForScoring, referenceDate, publisher.id)`
        const blocked = scoreData.isInCooldown;
        const cooldownInfo = getBlockInfo(publisher.name, historyForScoring, referenceDate, publisher.id);
        let lastAnyDate = '';
        for (const entry of getIndexedHistoryForPublisher(historyForScoring, publisher.id, publisher.name, knownNames)) {
            if (entry.dateStr && entry.dateStr > lastAnyDate) {
                lastAnyDate = entry.dateStr;
            }
        }

        // Cálculo do Soft Gate Intra-Seção (sectionDebt / sectionBlocked)
        let sectionDebt = 0;
        let unperformedSectionParts: string[] = [];
        let sectionBlocked = false;

        if (applyEngineRules && config.ENABLE_SECTION_ROTATION_GATE && targetPart.section) {
            const eligiblePartsForSection = getEligibleSectionPartTypes(targetPart.section, publisher);
            const debtRes = calculateSectionDebt(publisher, targetPart, historyForScoring, referenceDate, eligiblePartsForSection);

            sectionDebt = debtRes.sectionDebt;
            unperformedSectionParts = debtRes.unperformedParts;
            sectionBlocked = sectionDebt > 0;
        }

        return {
            publisher,
            eligible: eligibility.eligible,
            reason: eligibility.reason,
            scoreData,
            blocked,
            cooldownInfo,
            inOtherPartSameWeek,
            isSisterForDemo: modalidade === EnumModalidade.DEMONSTRACAO && funcao === EnumFuncao.TITULAR && publisher.gender === 'sister',
            lastAnyDate,
            priorityBucket: computePriorityBucket(targetPart, modalidade, publisher, inOtherPartOccupancy, isCurrentPresident, applyEngineRules, historyForScoring, referenceDate, config, droughtPromotionOpen),
            samePartBlocked: !!scoreData.details.samePartConflict,
            samePartConflictDate: scoreData.details.samePartConflictDate || undefined,
            highVisibilityBlocked: !!scoreData.details.highVisibilityConflict,
            highVisibilityConflictDate: scoreData.details.highVisibilityConflictDate || undefined,
            highVisibilityConflictPart: scoreData.details.highVisibilityConflictPart || undefined,
            sectionBlocked,
            sectionDebt,
            unperformedSectionParts,
            engineGateReason,
            mechanicalAssignment,
            mechanicalConflictLevel,
            refusalEntry,
            refusalDetails5W,
        };
    });

    const precomputedById = new Map<string, RankedEligibleCandidate>();
    const precomputedScores = new Map<string, RotationScore>();
    for (const candidate of precomputedCandidates) {
        precomputedById.set(candidate.publisher.id, candidate);
        precomputedScores.set(candidate.publisher.id, candidate.scoreData);
    }

    // Monta o ranking lexicográfico (por priorityBucket) sobre um subconjunto elegível.
    const buildRankedMap = (gate: (candidate: RankedEligibleCandidate) => boolean): Map<string, RankedEligibleCandidate> => {
        const map = new Map<string, RankedEligibleCandidate>();
        const pool = precomputedCandidates.filter(candidate => candidate.eligible && gate(candidate));
        const orderedBuckets = [...new Set(pool.map(candidate => candidate.priorityBucket))].sort((a, b) => a - b);
        for (const bucket of orderedBuckets) {
            const publishersInBucket = pool
                .filter(candidate => candidate.priorityBucket === bucket)
                .map(candidate => candidate.publisher);
            const rankedBucket = getRankedCandidates(
                publishersInBucket,
                scoringPartType,
                historyForScoring,
                currentPresident,
                referenceDate,
                precomputedScores
            );
            for (const rankedCandidate of rankedBucket) {
                const precomputed = precomputedById.get(rankedCandidate.publisher.id);
                if (precomputed) map.set(precomputed.publisher.id, precomputed);
            }
        }
        return map;
    };

    // GATE DURO (Camada 1) — NÃO REPETIR a MESMA parte na janela de proximidade (±HEAVY_ROLE_RADIUS, simétrico).
    // GATE CRUZADO ALTA VISIBILIDADE — NÃO COLAR Presidente ↔ Dirigente EBC em ±HIGH_VISIBILITY_ELDER_RADIUS_WEEKS.
    // SOFT GATE — ROTAÇÃO INTRA-SEÇÃO (`sectionBlocked`): aplicado sem nunca piorar a faixa (priorityBucket)
    // nem trocar candidato descansado (proximityCost === 0) por alguém com parte recente.
    // GATES DO MOTOR Q2/Q3 (`engineGateReason`): alternância FSM e par recente.
    // Relaxamento em cascata para nunca deixar a parte desamparada:
    // 1. Q2/Q3 + mesma-parte + alta-visibilidade → 2. Q2/Q3 + mesma-parte → 3. só Q2/Q3 → 4. nenhum gate.
    const hardSamePartGate = (candidate: RankedEligibleCandidate) => !(applyEngineRules && candidate.samePartBlocked);
    const highVisibilityGate = (candidate: RankedEligibleCandidate) => !(applyEngineRules && candidate.highVisibilityBlocked);
    const sectionGate = (candidate: RankedEligibleCandidate) => !(applyEngineRules && config.ENABLE_SECTION_ROTATION_GATE && candidate.sectionBlocked);
    const engineGate = (candidate: RankedEligibleCandidate) => !candidate.engineGateReason;

    let stageIndex = 0;
    let stagePredicate: (candidate: RankedEligibleCandidate) => boolean =
        c => engineGate(c) && hardSamePartGate(c) && highVisibilityGate(c);
    let baseRanked = buildRankedMap(stagePredicate);

    if (baseRanked.size === 0) {
        stageIndex = 1;
        stagePredicate = c => engineGate(c) && hardSamePartGate(c);
        baseRanked = buildRankedMap(stagePredicate);
    }
    if (baseRanked.size === 0) {
        stageIndex = 2;
        stagePredicate = engineGate;
        baseRanked = buildRankedMap(stagePredicate);
    }
    if (baseRanked.size === 0) {
        stageIndex = 3;
        stagePredicate = () => true;
        baseRanked = buildRankedMap(stagePredicate);
    }

    let rankedById = baseRanked;
    let sectionRelaxedFlag = false;
    if (applyEngineRules && config.ENABLE_SECTION_ROTATION_GATE && baseRanked.size > 0) {
        const sectionRanked = buildRankedMap(c => stagePredicate(c) && sectionGate(c));
        if (sectionRanked.size > 0) {
            const bestBase = baseRanked.values().next().value as RankedEligibleCandidate;
            const bestSec = sectionRanked.values().next().value as RankedEligibleCandidate;
            const baseProx = bestBase.scoreData.details.proximityCost ?? 0;
            const secProx = bestSec.scoreData.details.proximityCost ?? 0;
            const worsensBucket = bestSec.priorityBucket > bestBase.priorityBucket;
            const tradesRestedForRecent = baseProx === 0 && secProx > 0;
            const forcesCloseProximity = secProx > baseProx && secProx >= 0.5;

            if (!worsensBucket && !tradesRestedForRecent && !forcesCloseProximity) {
                rankedById = sectionRanked;
            } else {
                sectionRelaxedFlag = true;
            }
        } else {
            sectionRelaxedFlag = true;
        }
    }

    // SOFT GATE ESCALONADO DE APOIO MECÂNICO (mesma reunião) — BAIXO PESO GARANTIDO:
    // - Designações mecânicas JAMAIS entram em proximityCost / recentCount / cooldown da RVM.
    // - Oração Final é isenta (dura ~1 min no encerramento da reunião).
    // - Quando o #1 atual possui conflito mecânico (nível 1..4), tenta relaxar em escada
    //   do menos absorvente para o mais absorvente (0 -> <=1 -> <=2 -> <=3), SEMPRE preservando
    //   priorityBucket, proximidade RVM (nunca troca descansado por recente) e baixo peso na carga:
    //     Nível 1 (Microfone/Palco): só desempata em igualdade de carga (delta recentCount <= 0).
    //     Nível 2 (Indicador Auditório): tolera no máximo +1 parte em ±12 sem.
    //     Nível 3 (Segurança) / Nível 4 (Cabine Som/Vídeo): protege posto contínuo entre candidatos descansados
    //     (delta recentCount <= 2, ou qualquer descansado da mesma faixa para Presidente/EBC).
    const exemptFromMechanical = isFinalPrayerPart(targetPart, modalidade);
    const highAbsorptionTarget = isHighAbsorptionRvmTarget(targetPart, modalidade);
    if (applyEngineRules && !exemptFromMechanical && mechanicalAssignments.length > 0 && rankedById.size > 1) {
        const currentList = [...rankedById.values()];
        const bestCurrent = currentList[0];
        if (bestCurrent && bestCurrent.mechanicalConflictLevel > 0) {
            const baseProx = bestCurrent.scoreData.details.proximityCost ?? 0;
            const baseCount = bestCurrent.scoreData.details.recentCount ?? 0;
            const maxAllowedCountDelta =
                bestCurrent.mechanicalConflictLevel === 1
                    ? 0
                    : bestCurrent.mechanicalConflictLevel === 2
                        ? 1
                        : highAbsorptionTarget
                            ? Number.POSITIVE_INFINITY
                            : 2;

            for (let maxLevel = 0; maxLevel < bestCurrent.mechanicalConflictLevel; maxLevel++) {
                const preferred = currentList.filter(c => c.mechanicalConflictLevel <= maxLevel);
                if (preferred.length === 0) continue;

                const bestPref = preferred[0];
                const prefProx = bestPref.scoreData.details.proximityCost ?? 0;
                const prefCount = bestPref.scoreData.details.recentCount ?? 0;

                const worsensBucket = bestPref.priorityBucket > bestCurrent.priorityBucket;
                const tradesRestedForRecent = baseProx === 0 && prefProx > 0;
                const forcesCloseProximity = prefProx > baseProx && prefProx >= 0.5;
                const worsensProximity = bestCurrent.mechanicalConflictLevel <= 2 && prefProx > baseProx;
                const exceedsLoadGuard = (prefCount - baseCount) > maxAllowedCountDelta;

                if (!worsensBucket && !tradesRestedForRecent && !forcesCloseProximity && !worsensProximity && !exceedsLoadGuard) {
                    const preferredIds = new Set(preferred.map(c => c.publisher.id));
                    const remaining = currentList.filter(c => !preferredIds.has(c.publisher.id));
                    const reordered = new Map<string, RankedEligibleCandidate>();
                    for (const c of [...preferred, ...remaining]) {
                        reordered.set(c.publisher.id, c);
                    }
                    rankedById = reordered;
                    break;
                }
            }
        }
    }

    const eligibleCandidates = [...rankedById.values()];
    const topSelected = eligibleCandidates[0];
    const topMechLevel: MechanicalAbsorptionLevel = !exemptFromMechanical && topSelected
        ? topSelected.mechanicalConflictLevel
        : 0;
    const gateRelaxation: GateRelaxationInfo = {
        highVisibilityRelaxed: stageIndex >= 1 && !!topSelected?.highVisibilityBlocked,
        samePartRelaxed: stageIndex >= 2 && !!topSelected?.samePartBlocked,
        engineGateRelaxed: stageIndex >= 3 && !!topSelected?.engineGateReason,
        sectionRelaxed: sectionRelaxedFlag && !!topSelected?.sectionBlocked,
        mechanicalConflictRelaxed: topMechLevel >= 2,
        mechanicalConflictLevelUsed: topMechLevel,
    };
    // Elegíveis barrados por gate (samePart/highVisibility/section) ficam visíveis em allCandidates com seus flags;
    // antes sumiam de ambas as listas e a UI não conseguia explicar a ausência.
    const gatedOutCandidates = precomputedCandidates
        .filter(candidate => candidate.eligible && !rankedById.has(candidate.publisher.id))
        .sort((a, b) => a.publisher.name.localeCompare(b.publisher.name));
    const ineligibleCandidates = precomputedCandidates
        .filter(candidate => !candidate.eligible)
        .sort((a, b) => a.publisher.name.localeCompare(b.publisher.name));

    return {
        allCandidates: [...eligibleCandidates, ...gatedOutCandidates, ...ineligibleCandidates],
        eligibleCandidates,
        currentPresident,
        inWeekMap,
        scoringPartType,
        historyForScoring,
        referenceDate,
        gateRelaxation,
    };
}