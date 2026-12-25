/**
 * Unified Rotation Service - RVM Designações
 * 
 * "A Solução Elegante" restaurada + Upgrade Científico.
 * Fonte única de verdade para lógica de rotação e prioridade.
 * Usado por: Agente IA, Motor de Geração e Dropdown UI.
 */

import type { Publisher, HistoryRecord, EngineConfig } from '../types';
import { DEFAULT_ENGINE_CONFIG, EnumModalidade } from '../types';
import { isBlocked } from './cooldownService';
import { toLocalISODate } from '../utils/dateUtils';
import { isCleanablePart, isAutoAssignedToChairman, getModalidadeFromTipo } from '../constants/mappings';
import { isManuallyAssignable } from '../constants/s140Template';
import { collectPublisherKnownNames, normalizePublisherLookupKey } from '../contracts/canonicalPublisherContract';
import { getGlobalHistoryStats, getIndexedHistoryForPublisher, getTitularsForWeek, isInformativeOnlyPartType } from './historyIndexService';

// ===== CONFIGURAÇÃO DE PESOS (DINÂMICA) =====
// Fonte canônica do shape: `EngineConfig` em `types.ts`.
// Defaults canônicos: `DEFAULT_ENGINE_CONFIG`.
// Persistência (setting `engine_config`) e UI (`EngineRulesPanel`) operam
// sobre este MESMO objeto plano via `engineConfigService`.
let CURRENT_SCORING_CONFIG: EngineConfig = { ...DEFAULT_ENGINE_CONFIG };

/**
 * Atualiza a configuração do motor em tempo real
 */
export function updateRotationConfig(newConfig: Partial<EngineConfig>) {
    console.log('[Rotation] Updating config:', newConfig);
    CURRENT_SCORING_CONFIG = { ...CURRENT_SCORING_CONFIG, ...newConfig };
}

export function getRotationConfig(): EngineConfig {
    return { ...CURRENT_SCORING_CONFIG };
}

// Partes que não contam para estatísticas ou histórico do publicador.
// Critério: apenas partes auto-atribuídas ao Presidente (cascata de quem já foi
// escolhido para presidir) e cânticos (não são designação pessoal).
// NOTAS:
// - "Presidente" NÃO está aqui: o scoring rastreia histórico de presidência
//   para rotação adequada entre anciãos elegíveis.
// - "Necessidades Locais" NÃO está aqui: embora seja designada à parte (fora do
//   algoritmo de rotação, na criação de eventos), DEVE pesar no histórico/score
//   geral do publicador para influenciar designações de outras partes.
export const EXCLUDED_STATS_PARTS = [
    "Cântico",
    "Cantico",
    "Oração Inicial",
    "Oracao Inicial",
    "Comentários iniciais",
    "Comentarios iniciais",
    "Elogios e conselhos",
    "Observações finais",
    "Observacoes finais",
    "Comentários finais",
    "Comentarios finais",
    "Dirigente de A Sentinela",
    "Dirigente A Sentinela"
];

// ===== CONCEITO "MAIN" — Proximidade part-agnóstica (2026-06-05) =====
// Modelo de 3 camadas ratificado por Eliezer:
//   CAMADA 1 (RESTRIÇÃO): elegibilidade/privilégio/mesma-semana/alternância — portão HARD (eligibilityService/rankedEligibleService).
//   CAMADA 2 (QUEM): ordenação LEXICOGRÁFICA proximidade ▸ frequência ▸ esquecimento ▸ nome (getRankedCandidates).
//   CAMADA 3 (QUAL PARTE): timeBonus por tipo roteia o selecionado (desempate na contenção + ordem de escassez no Motor).
//
// "MAIN" = TODA parte designável (qualquer seção), EXCETO:
//   - Oração Final (designável, mas isenta de proximidade por decisão de Eliezer);
//   - Partes auto-atribuídas ao Presidente (Oração Inicial, Comentários, Elogios);
//   - Cânticos e demais não-designáveis (não pesam em nada).
// Substitui a antiga whitelist HEAVY_WEIGHT_PARTS (5 papéis) — que gerava a "chave fantasma"
// 'discurso vida cristã' nunca casando com o dado real "Parte Vida Cristã".
export function isOracaoFinalPart(tipoParte: string): boolean {
    if (!tipoParte) return false;
    const n = tipoParte.toLowerCase();
    return n.includes('oração final') || n.includes('oracao final');
}

/**
 * Identifica partes da Reunião de Fim de Semana (sincronizadas via weekend_history).
 * Elas entram no cálculo geral de proximidade/carga (com peso próprio) para evitar
 * sobrecarga entre FDS e meio de semana, mas JAMAIS devem ser confundidas com
 * papéis da RVM (ex.: Presidente FDS ≠ Presidente RVM na fila M-1 e no gate M-13).
 */
export function isWeekendPartType(tipoParte?: string, section?: string): boolean {
    const secNorm = normPartType(section || '');
    if (secNorm.includes('fim semana')) return true;
    const norm = normPartType(tipoParte || '');
    if (!norm) return false;
    return (
        norm.includes('fds') ||
        norm.includes('fim semana') ||
        norm.includes('sentinela') ||
        norm.includes('discurso publico') ||
        norm.includes('reuniao publica')
    );
}

/**
 * Identifica estritamente a Presidência da Reunião de Meio de Semana (RVM).
 * Exclui Presidente FDS, partes derivadas do presidente e Ajudante.
 */
export function isMidweekPresidentPart(tipoParte?: string, section?: string, funcao: string = 'Titular'): boolean {
    if (!tipoParte) return false;
    if ((funcao || '').toLowerCase() === 'ajudante') return false;
    if (isAutoAssignedToChairman(tipoParte)) return false;
    if (isWeekendPartType(tipoParte, section)) return false;
    return normPartType(tipoParte).includes('presidente');
}

/**
 * Papéis públicos de Alta Visibilidade exclusivos de Anciãos na RVM:
 * Presidente da RVM e Dirigente do Estudo Bíblico de Congregação (EBC).
 * Partes derivadas do Presidente (Oração Inicial, Comentários, Elogios),
 * Presidente FDS e Ajudante são excluídos.
 */
export function isHighVisibilityElderPart(tipoParte: string, funcao: string = 'Titular', section?: string): boolean {
    if (!tipoParte) return false;
    if ((funcao || '').toLowerCase() === 'ajudante') return false;
    if (isAutoAssignedToChairman(tipoParte)) return false;
    if (isWeekendPartType(tipoParte, section)) return false;
    const norm = normPartType(tipoParte);
    return norm.includes('presidente') || (norm.includes('dirigente') && norm.includes('ebc'));
}

/** Multiplicador de proximidade quando a parte próxima na janela é a MESMA parte (protege repetição colada quando o gate relaxa). */
export const SAME_PART_PROXIMITY_MULTIPLIER = 1.5;

/**
 * Peso determinístico por classe de parte dentro de `proximityCost` (mantém M-0 lexicográfico puro):
 *   1.50 — Âncora / Alta Visibilidade: Presidente RVM, Dirigente EBC, Discurso Público
 *   1.00 — Ensino com Preparo: Discurso Tesouros, Parte Vida Cristã, Necessidades Locais (e default MAIN)
 *   0.65 — Ensino Leve / Leitura / FDS: Joias Espirituais, Consideração FSM ("O que você diria?"),
 *          Leitor EBC, Presidente FDS, Leitor de A Sentinela
 *   0.50 — Estudante / Ajudante / Vídeo: Demonstração, Discurso de Estudante, Leitura da Bíblia,
 *          Ajudante, Evento Especial (Boletim CG)
 *   0.00 — Isentas (Oração Final, derivadas do Presidente, Cânticos)
 */
export function getProximityPartWeight(
    tipoParte: string,
    funcao: string = 'Titular',
    section?: string,
    modalidade?: string
): number {
    if (!isMainPart(tipoParte)) return 0;

    const norm = normPartType(tipoParte);
    const funcLower = (funcao || 'Titular').toLowerCase();

    // 1) Âncora / Alta Visibilidade (1.50)
    if (
        isMidweekPresidentPart(tipoParte, section, funcao) ||
        (funcLower !== 'ajudante' && norm.includes('dirigente') && norm.includes('ebc')) ||
        norm.includes('discurso publico')
    ) {
        return 1.5;
    }

    // 2) Estudante / Ajudante / Evento Especial (Boletim CG) (0.50)
    if (
        funcLower === 'ajudante' ||
        norm.includes('evento especial') ||
        norm.includes('boletim')
    ) {
        return 0.5;
    }

    // 3) Ensino Leve / Leitura / FDS (0.65)
    if (
        norm.includes('joias') ||
        norm.includes('consideracao') ||
        norm.includes('o que voce diria') ||
        (norm.includes('leitor') && norm.includes('ebc')) ||
        isWeekendPartType(tipoParte, section)
    ) {
        return 0.65;
    }

    // 4) Partes de estudante (titular) por nome ou modalidade (0.50)
    const mod = modalidade || getModalidadeFromTipo(tipoParte, section);
    if (
        norm.includes('leitura biblia') ||
        norm.includes('discurso estudante') ||
        norm.includes('demonstracao') ||
        mod === EnumModalidade.DEMONSTRACAO ||
        mod === EnumModalidade.LEITURA_ESTUDANTE ||
        mod === EnumModalidade.DISCURSO_ESTUDANTE
    ) {
        return 0.5;
    }

    // 5) Ensino com Preparo (Discurso Tesouros, Parte Vida Cristã, Necessidades Locais e demais MAIN) (1.00)
    return 1.0;
}

/**
 * Curva convexa de decaimento pela distância em semanas (escalonada para qualquer HEAVY_ROLE_RADIUS):
 *   1 sem → 1.00 | 2 sem → 0.45 | 3 sem → 0.20 | ≥4 sem → 0.00
 */
export function getProximityDistanceFactor(weeksAway: number, heavyRadius: number): number {
    if (heavyRadius <= 0 || weeksAway >= heavyRadius) return 0;
    const scaled = (Math.max(0, weeksAway) / heavyRadius) * 4;
    let raw: number;
    if (scaled <= 1) raw = 1.0;
    else if (scaled <= 2) raw = 1.0 - (scaled - 1) * 0.55;
    else if (scaled <= 3) raw = 0.45 - (scaled - 2) * 0.25;
    else raw = Math.max(0, 0.20 * (4 - scaled));
    return Math.round(raw * 10000) / 10000;
}

/**
 * Determina se uma parte é "MAIN" — conta para a Penalidade de Proximidade (Camada 2).
 * Verdadeiro para qualquer parte designável, exceto Oração Final, auto-presidente e cânticos.
 */
export function isMainPart(tipoParte: string): boolean {
    if (!tipoParte) return false;
    if (isInformativeOnlyPartType(tipoParte)) return false;  // Dirigente de A Sentinela (Opção C: apenas informativo, peso 0.00)
    if (isCleanablePart(tipoParte)) return false;            // cânticos
    if (isAutoAssignedToChairman(tipoParte)) return false;   // oração inicial, comentários, elogios
    if (isOracaoFinalPart(tipoParte)) return false;          // oração final (isenta por decisão)
    return isManuallyAssignable(tipoParte);                  // MANUAL/MANUAL_PAIR; desconhecido legado → true (conta como MAIN)
}

// Helper to check exclusion
export const isStatPart = (title: string) => {
    if (!title) return false;
    if (isInformativeOnlyPartType(title)) return false;
    const lower = title.toLowerCase();
    return !EXCLUDED_STATS_PARTS.some(k => lower.includes(k.toLowerCase()));
};

/**
 * Medidas de rotação de um candidato para uma parte. NÃO há score aditivo (removido 2026-10-09, decisão 3.7):
 * a ordenação é lexicográfica sobre proximityCost ▸ recentCount ▸ weeksSinceLast (ver getRankedCandidates).
 */
export interface RotationScore {
    details: {
        /** Nº de partes contabilizadas na janela ±12 semanas (2ª chave: carga). */
        recentCount: number;
        /** Datas (ISO) das partes contabilizadas na janela ±12 semanas, ordenadas. */
        recentDates: string[];
        /** Soma do gradiente de proximidade de partes MAIN em ±HEAVY_ROLE_RADIUS (1ª chave). */
        proximityCost: number;
        /** True se o candidato já fez ESTA mesma parte dentro da janela ±HEAVY_ROLE_RADIUS (gate relaxável de não-repetição). */
        samePartConflict: boolean;
        /** Data (ISO) da ocorrência mais próxima da mesma parte na janela, para exibição/explicação. */
        samePartConflictDate: string | null;
        /** Evidência informativa do mesmo gate; não participa do ranking. */
        samePartConflicts?: Array<{ partId: string; date: string; tipoParte: string }>;
        /** True se o candidato assumiu o OUTRO papel de Alta Visibilidade (Presidente ↔ Dirigente EBC) em ±HIGH_VISIBILITY_ELDER_RADIUS_WEEKS. */
        highVisibilityConflict: boolean;
        /** Data (ISO) da ocorrência mais próxima de outro papel de Alta Visibilidade na janela. */
        highVisibilityConflictDate: string | null;
        /** Tipo da parte de Alta Visibilidade conflitante (ex.: 'Presidente' ou 'Dirigente EBC'). */
        highVisibilityConflictPart: string | null;
        specificAdjustments: string[];
    };
    explanation: string;
    lastDate?: string;
    /** Semanas desde a última vez NESTA parte (3ª chave: frescor), cap MAX_LOOKBACK_WEEKS. */
    weeksSinceLast: number;
    isInCooldown: boolean;
    /** Nº de discursos de estudante no ano civil (para Bônus de Ineditismo em Discurso de Estudante). */
    studentTalksInYear?: number;
}

export interface RankedCandidate {
    publisher: Publisher;
    scoreData: RotationScore;
}

/**
 * Calcula a dívida de rotação intra-seção (`sectionDebt`) de um candidato para uma parte específica.
 * Mensura quantas outras partes elegíveis na mesma seção o candidato AINDA NÃO realizou
 * desde a última vez que realizou a parte-alvo.
 */
export function calculateSectionDebt(
    publisher: Publisher,
    targetPart: import('../types').WorkbookPart,
    history: HistoryRecord[],
    referenceDate: Date = new Date(),
    eligiblePartTypesForSection: string[] = []
): { sectionDebt: number; unperformedParts: string[] } {
    if (!targetPart || !targetPart.section || eligiblePartTypesForSection.length <= 1) {
        return { sectionDebt: 0, unperformedParts: [] };
    }

    const refDateStr = referenceDate.toISOString().split('T')[0];

    // 1. Histórico do candidato na mesma seção, estritamente anterior a referenceDate
    const knownNames = collectPublisherKnownNames(publisher);
    const candidateSectionHistory = getIndexedHistoryForPublisher(history, publisher.id, publisher.name, knownNames)
        .filter(e => e.dateStr < refDateStr && isStatPart(e.record.tipoParte || e.record.funcao))
        .map(e => e.record)
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    // 2. Encontrar a última ocorrência da parte-alvo nesta seção
    const targetNorm = targetPart.tipoParte.toLowerCase().trim();
    const lastTargetRecord = candidateSectionHistory.find(h => {
        const hType = (h.tipoParte || '').toLowerCase().trim();
        return hType === targetNorm || normPartType(hType) === normPartType(targetNorm);
    });

    // Se nunca fez a parte-alvo, não há "repetição precoce" → dívida zero
    if (!lastTargetRecord || !lastTargetRecord.date) {
        return { sectionDebt: 0, unperformedParts: [] };
    }

    const lastTargetDate = lastTargetRecord.date;

    // 3. Quais OUTRAS partes elegíveis da seção foram realizadas DESDE a última ocorrência da parte-alvo?
    const performedSinceTarget = new Set<string>();
    candidateSectionHistory.forEach(h => {
        if ((h.date || '') > lastTargetDate) {
            const hTypeNorm = normPartType(h.tipoParte || '');
            performedSinceTarget.add(hTypeNorm);
        }
    });

    // 4. Calcular quais partes elegíveis da seção FALTAM realizar (unperformedParts)
    const unperformedParts: string[] = [];
    eligiblePartTypesForSection.forEach(partType => {
        const partTypeNorm = normPartType(partType);
        if (partTypeNorm !== normPartType(targetNorm) && !performedSinceTarget.has(partTypeNorm)) {
            unperformedParts.push(partType);
        }
    });

    return {
        sectionDebt: unperformedParts.length,
        unperformedParts
    };
}

/**
 * Identidade canônica ID-first para casar um HistoryRecord com um publicador.
 * - Quando o registro tem `resolvedPublisherId` e o `publisherId` foi fornecido, casa ESTRITAMENTE por ID
 *   (imune a renomeações, aliases ou espaços sobrando no nome gravado).
 * - Quando falta ID (registros históricos legados ou fixtures de teste sem ID), recorre ao nome normalizado + aliases.
 */
export function matchesHistoryPublisher(
    h: HistoryRecord,
    publisherId?: string,
    publisherName?: string,
    knownNames?: ReadonlySet<string>
): boolean {
    if (h.resolvedPublisherId && publisherId) {
        return String(h.resolvedPublisherId) === String(publisherId);
    }
    const candidates = [h.resolvedPublisherName, h.rawPublisherName]
        .map(v => normalizePublisherLookupKey(v || ''))
        .filter(Boolean);
    if (candidates.length === 0) return false;
    if (knownNames && knownNames.size > 0) {
        return candidates.some(c => knownNames.has(c));
    }
    const targetNorm = normalizePublisherLookupKey(publisherName || '');
    return !!targetNorm && candidates.includes(targetNorm);
}

/**
 * Normaliza tipoParte para comparação: remove acentos e artigos/preposições comuns (do, da, na, no...)
 * que causam divergência entre o workbook atual ("Dirigente EBC", "Parte Vida Cristã", "Discurso Tesouros")
 * e registros/enums canônicos ("Dirigente do EBC", "Parte na Vida Cristã", "Discurso na Tesouros" etc.).
 */
const NORM_PART_TYPE_CACHE = new Map<string, string>();
const MAX_NORM_PART_TYPE_CACHE = 2048;

export function normPartType(s: string): string {
    const raw = String(s || '');
    if (!raw) return '';
    const cached = NORM_PART_TYPE_CACHE.get(raw);
    if (cached !== undefined) return cached;

    const normalized = raw
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\b(do|da|de|na|no|dos|das)\b/g, '')
        .replace(/\s+/g, ' ')
        .trim();

    if (NORM_PART_TYPE_CACHE.size >= MAX_NORM_PART_TYPE_CACHE) {
        NORM_PART_TYPE_CACHE.clear();
    }
    NORM_PART_TYPE_CACHE.set(raw, normalized);
    return normalized;
}

// ===== HELPERS — janelas FSM (alternância e par) =====
// FSM = partes do "Faça Seu Melhor no Ministério": leitura/demonstração/discurso estudante.
// Alinhado ao critério já usado pelo FSM_TITULAR_PROMOTION_BONUS.
export function isFSMHistoryRecord(h: HistoryRecord): boolean {
    const t = (h.tipoParte || '').toLowerCase();
    const m = (h.modalidade || '').toLowerCase();
    return t.includes('ministerio') || t.includes('demonstra') || t.includes('estudante') ||
           m.includes('demonstra') || m.includes('estudante') || m.includes('leitura');
}

/**
 * Determina se a parte é Discurso de Estudante (solo, seção FSM).
 */
export function isStudentTalkPart(partType: string): boolean {
    if (!partType) return false;
    const norm = partType.toLowerCase();
    if (norm.includes('tesouros') || norm.includes('vida cristã') || norm.includes('vida crista') || norm.includes('ebc')) return false;
    if (norm.includes('discurso de estudante') || norm === 'discurso') return true;
    const mod = getModalidadeFromTipo(partType);
    return mod === EnumModalidade.DISCURSO_ESTUDANTE;
}

/**
 * Determina se um registro histórico corresponde a um Discurso de Estudante (titular).
 */
export function isStudentTalkHistoryRecord(h: HistoryRecord): boolean {
    if (h.funcao === 'Ajudante') return false;
    const mod = h.modalidade || getModalidadeFromTipo(h.tipoParte || '', h.section);
    if (mod === EnumModalidade.DISCURSO_ESTUDANTE) return true;
    const t = (h.tipoParte || '').toLowerCase();
    return (t.includes('discurso de estudante') || t === 'discurso') && !t.includes('tesouros') && !t.includes('vida');
}

/**
 * Conta quantos discursos de estudante o publicador realizou no ano civil da data de referência.
 */
export function countStudentTalksInYear(
    publisher: Publisher,
    history: HistoryRecord[],
    referenceDate: Date
): number {
    const targetYear = referenceDate.getFullYear();
    const refMs = referenceDate.getTime();
    const knownNames = collectPublisherKnownNames(publisher);
    const entries = getIndexedHistoryForPublisher(history, publisher.id, publisher.name, knownNames);
    let count = 0;
    for (const entry of entries) {
        if (!entry.dateStr) continue;
        if (entry.noonYear !== targetYear) continue;
        if (entry.noonMs >= refMs) continue;
        if (isStudentTalkHistoryRecord(entry.record)) count++;
    }
    return count;
}

/**
 * Retorna o papel mais recente do publicador em parte FSM dentro da janela.
 * `null` se não tem nada na janela.
 * Identidade ID-first: quando `publisherId` é informado, casa estritamente por `resolvedPublisherId`
 * (recorrendo a nome normalizado/aliases apenas em registros legados sem ID).
 */
export function getMostRecentFSMRole(
    publisherName: string,
    history: HistoryRecord[],
    referenceDate: Date,
    windowWeeks: number,
    publisherId?: string,
    knownNames?: ReadonlySet<string>
): 'Titular' | 'Ajudante' | null {
    if ((!publisherName && !publisherId) || windowWeeks <= 0) return null;
    const cutoff = new Date(referenceDate);
    cutoff.setDate(cutoff.getDate() - windowWeeks * 7);
    const refMs = referenceDate.getTime();
    const cutoffMs = cutoff.getTime();

    const entries = getIndexedHistoryForPublisher(history, publisherId, publisherName, knownNames);
    let best: HistoryRecord | null = null;
    let bestMs = -Infinity;
    for (const entry of entries) {
        const h = entry.record;
        if (!isFSMHistoryRecord(h)) continue;
        const hMs = entry.noonMs;
        if (Number.isNaN(hMs)) continue;
        if (hMs >= refMs) continue;     // só passado
        if (hMs < cutoffMs) continue;   // dentro da janela
        if (!best || bestMs < hMs) {
            best = h;
            bestMs = hMs;
        }
    }
    return best ? (best.funcao as 'Titular' | 'Ajudante') : null;
}

/**
 * Verifica se o candidato já foi Ajudante deste titular dentro da janela.
 * Identidade ID-first para candidato e titular, e pareamento resiliente entre
 * linha de Titular e Ajudante (`seq` igual, `seq - 1` consecutivo ou mesmo nº de parte).
 */
export function wasRecentlyPairedWith(
    candidateName: string,
    titularName: string,
    history: HistoryRecord[],
    referenceDate: Date,
    windowWeeks: number,
    candidateId?: string,
    titularId?: string,
    candidateKnownNames?: ReadonlySet<string>,
    titularKnownNames?: ReadonlySet<string>
): boolean {
    if ((!candidateName && !candidateId) || (!titularName && !titularId) || windowWeeks <= 0) return false;
    const cutoff = new Date(referenceDate);
    cutoff.setDate(cutoff.getDate() - windowWeeks * 7);
    const refMs = referenceDate.getTime();
    const cutoffMs = cutoff.getTime();

    // 1) Coletar registros do candidato como Ajudante na janela (O(1) via índice)
    const candidateEntries = getIndexedHistoryForPublisher(history, candidateId, candidateName, candidateKnownNames);
    const candidateAjudantes: HistoryRecord[] = [];
    for (const entry of candidateEntries) {
        if (entry.record.funcao !== 'Ajudante') continue;
        if (entry.noonMs < refMs && entry.noonMs >= cutoffMs) {
            candidateAjudantes.push(entry.record);
        }
    }
    if (candidateAjudantes.length === 0) return false;

    // 2) Para cada um, procurar o titular correspondente na mesma semana (O(1) via byWeekTitulars):
    //    (a) mesmo seq, (b) seq imediatamente anterior (padrão real do workbook: Titular seq N, Ajudante seq N+1),
    //    ou (c) mesmo número inicial da parte (ex.: "4. Iniciando conversas").
    for (const aj of candidateAjudantes) {
        const weekTitulars = getTitularsForWeek(history, aj.weekId);
        if (weekTitulars.length === 0) continue;
        const ajPartNum = (aj.tituloParte || aj.tipoParte || '').match(/^(\d+)/)?.[1];
        const tit = weekTitulars.find(h2 => h2.seq === aj.seq)
            || (aj.seq !== undefined ? weekTitulars.find(h2 => h2.seq === aj.seq - 1) : undefined)
            || (ajPartNum ? weekTitulars.find(h2 =>
                (h2.tituloParte || h2.tipoParte || '').match(/^(\d+)/)?.[1] === ajPartNum
            ) : undefined);

        if (tit && matchesHistoryPublisher(tit, titularId, titularName, titularKnownNames)) {
            return true;
        }
    }
    return false;
}

/**
 * Calcula as medidas de rotação (proximidade, carga, frescor, conflito de mesma-parte) de um candidato.
 */
export function calculateScore(
    publisher: Publisher,
    partType: string,
    history: HistoryRecord[],
    referenceDate: Date = new Date(),
    _currentPresident?: string
): RotationScore {
    const details: RotationScore['details'] = {
        recentCount: 0,
        recentDates: [] as string[],
        proximityCost: 0,
        samePartConflict: false,
        samePartConflictDate: null as string | null,
        samePartConflicts: [],
        highVisibilityConflict: false,
        highVisibilityConflictDate: null as string | null,
        highVisibilityConflictPart: null as string | null,
        specificAdjustments: [] as string[],
    };

    // 1. Separar Histórico em duas visões temporais distintas:
    //
    //    a) PASSADO ESTRITO  → para Time Bonus ("há quanto tempo NÃO participa").
    //       Só faz sentido olhar pra trás; futuro nunca "reseta" ausência.
    //
    //    b) JANELA SIMÉTRICA → para Frequency Penalty.
    //       Carga real do publicador no contexto da rotação inclui designações
    //       JÁ MARCADAS para o futuro. Quem tem 3 partes pré-designadas nas
    //       próximas semanas NÃO é candidato neutro para uma substituição.
    //
    //    Em ambos os casos, excluir SOMENTE a própria data sendo avaliada
    //    (caso a designação atual já esteja no histórico passado).
    const refDateStrForFilter = referenceDate.toISOString().split('T')[0];
    // Hoist pType para uso em specificHistory e bônus FSM
    const pType = partType.toLowerCase();

    // IDENTIDADE = id único. Linha com id resolvido casa SÓ por id (elimina
    // crédito-fantasma e enxerga partes sem nome, ex. ajudante). Sem id resolvido,
    // fallback por nome cobre apenas registros legados/placeholders — que nunca
    // correspondem a publicador registrado.
    // Oração Final é isenta de carga/frescor ao avaliar OUTRAS partes (decisão Eliezer),
    // mas conta ao avaliar a própria Oração Final — senão a rotação dela perde o frescor.
    const knownNames = collectPublisherKnownNames(publisher);
    const myEntries = getIndexedHistoryForPublisher(history, publisher.id, publisher.name, knownNames);
    const targetIsOracaoFinal = isOracaoFinalPart(partType);
    const isCountedForStats = (h: HistoryRecord) => {
        if (isOracaoFinalPart(h.tipoParte || '')) return targetIsOracaoFinal;
        return isStatPart(h.tipoParte || h.funcao);
    };

    // JANELA SIMÉTRICA ±12 semanas (Frequency Penalty): exclui só a própria data
    const windowStart = new Date(referenceDate);
    windowStart.setDate(windowStart.getDate() - (12 * 7));
    const windowEnd = new Date(referenceDate);
    windowEnd.setDate(windowEnd.getDate() + (12 * 7));
    const windowStartStr = windowStart.toISOString().split('T')[0];
    const windowEndStr = windowEnd.toISOString().split('T')[0];

    const pastHistory: HistoryRecord[] = [];
    const windowHistory: HistoryRecord[] = [];
    for (const entry of myEntries) {
        const h = entry.record;
        if (!isCountedForStats(h)) continue;
        const d = entry.dateStr;
        if (d < refDateStrForFilter) {
            pastHistory.push(h);
        }
        if (d && d !== refDateStrForFilter && d >= windowStartStr && d <= windowEndStr) {
            windowHistory.push(h);
        }
    }
    pastHistory.sort((a, b) => b.date.localeCompare(a.date));

    // Histórico Específico: Apenas desta modalidade/tipo, SÓ PASSADO (Time Bonus)
    // Normalização via normPartType(): elimina divergências entre nomes do workbook atual
    // ("Dirigente EBC", "Leitor EBC", "Discurso Tesouros", "Parte Vida Cristã") e registros
    // históricos legados ("Dirigente do EBC", "Leitor do EBC", "Discurso na Tesouros",
    // "Parte na Vida Cristã") — os artigos/preposições "do", "da", "na", etc. são removidos
    // antes de comparar, garantindo match correto e Time Bonus preciso.
    const pTypeNorm = normPartType(pType);
    const isMinistryPart = pType.includes('ministerio') || pType.includes('demonstra') || pType.includes('estudante');
    // Predicado "mesma parte" — fonte única usada tanto pelo Time Bonus (specificHistory)
    // quanto pelo gate duro de NÃO-REPETIÇÃO na janela de proximidade (samePartConflict).
    const isSamePartType = (h: HistoryRecord): boolean => {
        if (!partType) return true;
        const hType = (h.tipoParte || '').toLowerCase();
        const hFuncao = (h.funcao || '').toLowerCase();

        if (pType === 'ajudante' && hFuncao === 'ajudante') return true;

        // Item 1: Ajudante tem mesmo efeito e peso que Titular na mesma categoria.
        // Para partes de ministério/demonstração (FSM), inclui histórico de ajudante
        // no cálculo de weeksSinceLast — quem foi ajudante recentemente não deve
        // aparecer como "nunca participou" nessa categoria de parte.
        if (isMinistryPart && hFuncao === 'ajudante') return true;

        // FSM: o tipo canônico ('Parte de Estudante') nunca casa com os nomes reais
        // ('Iniciando Conversas', 'Leitura da Bíblia'...). Compara por modalidade do registro.
        if (isMinistryPart) {
            const hMod = (h.modalidade || getModalidadeFromTipo(h.tipoParte || '', h.section)).toLowerCase();
            if (hMod.includes('demonstra') || hMod.includes('estudante')) return true;
        }

        // Consideração FSM (Discurso de Ensino na seção Ministério, ex.: "O que você diria?")
        if (pTypeNorm === 'consideracao fsm') {
            const hMod = h.modalidade || getModalidadeFromTipo(h.tipoParte || '', h.section);
            const hSecNorm = normPartType(h.section || '');
            const hTypeNormLocal = normPartType(hType);
            return (hMod === EnumModalidade.DISCURSO_ENSINO && hSecNorm.includes('ministerio'))
                || hTypeNormLocal.includes('consideracao')
                || hTypeNormLocal.includes('o que voce diria');
        }

        // Presidência RVM nunca casa com Presidente FDS (nem demais partes de Fim de Semana)
        if (isMidweekPresidentPart(partType)) {
            return isMidweekPresidentPart(h.tipoParte, h.section, h.funcao);
        }

        // Comparação direta (sem normalização) — cobre casos onde os nomes já coincidem
        if (hType === pType || hType.includes(pType)) return true;
        // Comparação normalizada — cobre divergências de acentos e artigos/preposições
        const hTypeNorm = normPartType(hType);
        return hTypeNorm === pTypeNorm || hTypeNorm.includes(pTypeNorm);
    };
    const specificHistory = pastHistory.filter(isSamePartType);

    const lastParticipation = specificHistory[0];
    let weeksSinceLast = CURRENT_SCORING_CONFIG.MAX_LOOKBACK_WEEKS;

    if (lastParticipation) {
        const lastDate = new Date(lastParticipation.date + 'T12:00:00');
        // Garantido > 0 porque pastHistory já é estritamente anterior a refDate.
        const diffTime = referenceDate.getTime() - lastDate.getTime();
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        weeksSinceLast = Math.floor(diffDays / 7);
    }

    if (weeksSinceLast > CURRENT_SCORING_CONFIG.MAX_LOOKBACK_WEEKS) {
        weeksSinceLast = CURRENT_SCORING_CONFIG.MAX_LOOKBACK_WEEKS;
    }

    // 2. Carga: nº de partes na janela ±12 semanas (passado E futuro)
    details.recentCount = windowHistory.length;
    details.recentDates = windowHistory
        .map(h => h.date || '')
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b));

    // 3. Proximidade de parte MAIN — 1ª chave da ordenação (M-0, ajuste fino 2026-12-10.01).
    // Curva convexa por distância (1s=1.00, 2s=0.45, 3s=0.20, ≥4s=0) × peso da classe de parte
    // (1.50 âncora/alta visibilidade · 1.00 ensino preparo · 0.65 ensino leve/leitura/FDS · 0.50 estudante/ajudante/evento especial)
    // × 1.5 quando repete a MESMA parte. Deduplicado por semana (`max` por weekId) para não cobrar em dobro
    // partes na mesma noite (ex.: Presidente + Boletim CG). Exclui a própria data.
    {
        const heavyRadius = CURRENT_SCORING_CONFIG.HEAVY_ROLE_RADIUS;
        const hvRadius = CURRENT_SCORING_CONFIG.HIGH_VISIBILITY_ELDER_RADIUS_WEEKS ?? 3;
        const targetIsHighVis = hvRadius > 0 && isHighVisibilityElderPart(partType);
        const refMs = referenceDate.getTime();
        const hwWinMs = heavyRadius * 7 * 24 * 60 * 60 * 1000;
        const hwStartStr = new Date(refMs - hwWinMs).toISOString().split('T')[0];
        const hwEndStr = new Date(refMs + hwWinMs).toISOString().split('T')[0];
        const hvWinMs = hvRadius * 7 * 24 * 60 * 60 * 1000;
        const hvStartStr = new Date(refMs - hvWinMs).toISOString().split('T')[0];
        const hvEndStr = new Date(refMs + hvWinMs).toISOString().split('T')[0];
        const maxCostByWeek = new Map<string, number>();
        let samePartClosestWeeks = Infinity;
        let highVisClosestWeeks = Infinity;
        for (const entry of myEntries) {
            const h = entry.record;
            const d = entry.dateStr;
            if (!d || d === refDateStrForFilter) continue;
            const inHeavyWindow = d >= hwStartStr && d <= hwEndStr;
            const inHvWindow = targetIsHighVis && d >= hvStartStr && d <= hvEndStr;
            if (!inHeavyWindow && !inHvWindow) continue;
            const weeksAway = Math.abs(entry.noonMs - refMs) / (7 * 24 * 60 * 60 * 1000);
            const samePart = isSamePartType(h);
            // Gate cruzado de Alta Visibilidade (Presidente RVM ↔ Dirigente EBC) em ±hvRadius (simétrico).
            // Só dispara para o OUTRO papel de alta visibilidade RVM (!samePart) — nunca Presidente FDS.
            if (inHvWindow && !samePart && isHighVisibilityElderPart(h.tipoParte || '', h.funcao || 'Titular', h.section)) {
                details.highVisibilityConflict = true;
                if (weeksAway < highVisClosestWeeks) {
                    highVisClosestWeeks = weeksAway;
                    details.highVisibilityConflictDate = d;
                    details.highVisibilityConflictPart = h.tipoParte || null;
                }
            }
            if (!inHeavyWindow) continue;
            // Gate relaxável de NÃO-REPETIÇÃO da MESMA parte na janela (±radius, simétrico).
            if (samePart) {
                details.samePartConflict = true;
                details.samePartConflicts?.push({ partId: h.id, date: d, tipoParte: h.tipoParte });
                if (weeksAway < samePartClosestWeeks) {
                    samePartClosestWeeks = weeksAway;
                    details.samePartConflictDate = d;
                }
            }
            // Peso determinístico por classe de parte × curva convexa × multiplicador mesma parte, deduplicado por semana.
            const partWeight = getProximityPartWeight(h.tipoParte || '', h.funcao || 'Titular', h.section, h.modalidade);
            if (partWeight <= 0) continue;
            const distFactor = getProximityDistanceFactor(weeksAway, heavyRadius);
            const itemCost = distFactor * partWeight * (samePart ? SAME_PART_PROXIMITY_MULTIPLIER : 1);
            if (itemCost > 0) {
                const weekKey = h.weekId || d;
                const prev = maxCostByWeek.get(weekKey) ?? 0;
                if (itemCost > prev) {
                    maxCostByWeek.set(weekKey, itemCost);
                }
            }
        }
        let proximityCost = 0;
        for (const weekCost of maxCostByWeek.values()) {
            proximityCost += weekCost;
        }
        details.proximityCost = Math.round(proximityCost * 10000) / 10000;
    }

    // 4. Cooldown — mantido APENAS para indicador visual (isInCooldown)
    const blocked = isBlocked(publisher.name, history, referenceDate, publisher.id);
    if (blocked) {
        details.specificAdjustments.push('Intervalo ativo (visual)');
    }

    // 5. Bônus de Ineditismo em Discurso de Estudante
    let studentTalksInYear: number | undefined;
    if (isStudentTalkPart(partType)) {
        studentTalksInYear = countStudentTalksInYear(publisher, history, referenceDate);
        if (studentTalksInYear === 0) {
            details.specificAdjustments.push('Bônus de Ineditismo: 0 discursos no ano civil');
        }
    }

    // Explicação pelas chaves que DECIDEM (ordem lexicográfica).
    const explanationParts = [
        `Proximidade MAIN ±${CURRENT_SCORING_CONFIG.HEAVY_ROLE_RADIUS}s: ${details.proximityCost.toFixed(2)}`,
        `Carga ±12s: ${details.recentCount}`,
        `Frescor nesta parte: ${weeksSinceLast >= CURRENT_SCORING_CONFIG.MAX_LOOKBACK_WEEKS ? `≥${CURRENT_SCORING_CONFIG.MAX_LOOKBACK_WEEKS}` : weeksSinceLast} sem`,
    ];
    if (studentTalksInYear !== undefined) {
        if (studentTalksInYear === 0) {
            explanationParts.unshift('Bônus Ineditismo (0 discursos no ano)');
        } else {
            explanationParts.push(`${studentTalksInYear} discurso(s) no ano`);
        }
    }
    if (details.samePartConflict) explanationParts.push(`Mesma parte em ${details.samePartConflictDate}`);
    if (details.highVisibilityConflict) explanationParts.push(`Alta visibilidade (${details.highVisibilityConflictPart || 'Presidente/EBC'} em ${details.highVisibilityConflictDate})`);
    if (blocked) explanationParts.push('Intervalo ativo');

    const explanation = explanationParts.join(' · ');

    return {
        details,
        explanation,
        lastDate: lastParticipation?.date,
        weeksSinceLast,
        isInCooldown: blocked,
        studentTalksInYear,
    };
}

/**
 * Retorna lista de candidatos classificada por pontuação (Score).
 *
 * RANQUEAMENTO LEXICOGRÁFICO (Camada 2 — "QUEM", modelo 2026-06-05).
 * NÃO é mais soma de score. A ordem é, estritamente nesta prioridade:
 *   1) MENOR proximidade de parte MAIN (proximityCost ascendente) — chave PRIMÁRIA.
 *   2) MENOR frequência na janela ±12 sem (recentCount ascendente) — DESEMPATE.
 *   3) MAIOR timeBonus do tipo de parte (descendente) — Camada 3 (roteamento): entre
 *      candidatos igualmente "devidos", esta parte fica com quem está mais fresco PARA ELA.
 *   4) MAIS esquecido globalmente (lastAnyDate ascendente).
 *   5) MENOR total de participações na janela (justiça acumulada).
 *   6) ordem alfabética (estabilidade determinística final).
 *
 * Proximidade > frequência é literal (lexicográfico puro). timeBonus NÃO decide "quem é o mais
 * devido" (isso é proximidade▸frequência); só arbitra a contenção de roteamento em empates.
 * Ver /memories/session/maim-cooldown-proximidade-retomada.md.
 */
export function getRankedCandidates(
    candidates: Publisher[],
    partType: string,
    history: HistoryRecord[],
    currentPresident?: string,
    referenceDate?: Date,
    precomputedScores?: ReadonlyMap<string, RotationScore>
): RankedCandidate[] {
    const refDate = referenceDate ?? new Date();
    const refStr = toLocalISODate(refDate);

    // Pré-computação memoizada (O(1) em chamadas subsequentes para a mesma semana/histórico)
    const lookbackMs = CURRENT_SCORING_CONFIG.MAX_LOOKBACK_WEEKS * 7 * 24 * 60 * 60 * 1000;
    const lookbackCutoffMs = refDate.getTime() - lookbackMs;
    const {
        lastAnyDateById,
        totalCountById,
        lastAnyDateByNormName,
        totalCountByNormName,
    } = getGlobalHistoryStats(history, refStr, lookbackCutoffMs);

    const lastAnyDateForCandidate = new Map<string, string>();
    const totalCountForCandidate = new Map<string, number>();
    for (const pub of candidates) {
        const pubIdKey = String(pub.id);
        let lastDate = lastAnyDateById.get(pubIdKey) ?? '';
        let totalCount = totalCountById.get(pubIdKey) ?? 0;
        if (lastAnyDateByNormName.size > 0 || totalCountByNormName.size > 0) {
            for (const aliasKey of collectPublisherKnownNames(pub)) {
                const legacyDate = lastAnyDateByNormName.get(aliasKey);
                if (legacyDate && (!lastDate || legacyDate > lastDate)) {
                    lastDate = legacyDate;
                }
                totalCount += totalCountByNormName.get(aliasKey) ?? 0;
            }
        }
        lastAnyDateForCandidate.set(pubIdKey, lastDate);
        totalCountForCandidate.set(pubIdKey, totalCount);
    }

    const ranked = candidates.map(pub => {
        const scoreData = precomputedScores?.get(pub.id)
            ?? calculateScore(pub, partType, history, referenceDate, currentPresident);
        return { publisher: pub, scoreData };
    });

    return ranked.sort((a, b) => {
        // Discurso de Estudante: Bônus de Ineditismo Anual (0 discursos no ano civil tem prioridade máxima)
        if (isStudentTalkPart(partType)) {
            const ya = a.scoreData.studentTalksInYear ?? 0;
            const yb = b.scoreData.studentTalksInYear ?? 0;
            if (ya !== yb) return ya - yb;
        }

        // CAMADA 2 (QUEM) — lexicográfico puro:
        // 1) proximidade MAIN (ascending) — chave PRIMÁRIA: menos proximidade vem primeiro.
        const pa = a.scoreData.details.proximityCost ?? 0;
        const pb = b.scoreData.details.proximityCost ?? 0;
        if (pa !== pb) return pa - pb;
        // 2) frequência na janela ±12 sem (ascending) — DESEMPATE: menos carga vem primeiro.
        const fa = a.scoreData.details.recentCount ?? 0;
        const fb = b.scoreData.details.recentCount ?? 0;
        if (fa !== fb) return fa - fb;
        // CAMADA 3 (QUAL PARTE) — roteamento por contenção:
        // 3) frescor nesta parte (weeksSinceLast, descending) — entre igualmente devidos, esta parte
        //    fica com quem está há mais tempo sem fazê-la; o outro permanece livre p/ parte mais fresca.
        const ta = a.scoreData.weeksSinceLast ?? 0;
        const tb = b.scoreData.weeksSinceLast ?? 0;
        if (tb !== ta) return tb - ta;
        // 4) última participação em QUALQUER parte (ascending — data mais antiga primeiro = mais esquecido)
        const da = lastAnyDateForCandidate.get(String(a.publisher.id)) ?? '';
        const db = lastAnyDateForCandidate.get(String(b.publisher.id)) ?? '';
        if (da !== db) return da.localeCompare(db);
        // 5) menor número total de participações na janela (ascending)
        const ca = totalCountForCandidate.get(String(a.publisher.id)) ?? 0;
        const cb = totalCountForCandidate.get(String(b.publisher.id)) ?? 0;
        if (ca !== cb) return ca - cb;
        // 6) fallback alfabético (estável)
        return a.publisher.name.localeCompare(b.publisher.name);
    });
}

export function explainScoreForAgent(candidate: RankedCandidate): string {
    const { publisher, scoreData } = candidate;
    return `${publisher.name}: ${scoreData.explanation}.`;
}

export function generateNaturalLanguageExplanation(
    candidate: RankedCandidate,
    history: HistoryRecord[],
    referenceDate?: Date
): string;
export function generateNaturalLanguageExplanation(
    candidate: RankedCandidate,
    history: HistoryRecord[],
    referenceDate: Date,
    partType: string
): string;
export function generateNaturalLanguageExplanation(
    candidate: RankedCandidate,
    history: HistoryRecord[],
    referenceDate: Date = new Date(),
    partType?: string
): string {
    const { publisher, scoreData } = candidate;
    const { details, weeksSinceLast } = scoreData;

    const firstName = publisher.name.split(' ')[0];
    const refDateStr = referenceDate.toISOString().split('T')[0];

    const knownNames = collectPublisherKnownNames(publisher);
    const allHistory = getIndexedHistoryForPublisher(history, publisher.id, publisher.name, knownNames)
        .filter(e => e.dateStr < refDateStr && isStatPart(e.record.tipoParte || e.record.funcao))
        .map(e => e.record)
        .sort((a, b) => b.date.localeCompare(a.date));

    const recentDates = allHistory.slice(0, 3).map(h => {
        const safeDate = new Date(h.date + 'T12:00:00');
        const dateStr = safeDate.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });
        return `${dateStr} (${h.funcao})`;
    });

    const datesText = recentDates.length > 0
        ? `Últimas participações: ${recentDates.join(', ')}.`
        : `${firstName} não tem participações anteriores registradas.`;

    // Narrativa na ordem das chaves que decidem: proximidade › carga › frescor nesta parte.
    const radius = CURRENT_SCORING_CONFIG.HEAVY_ROLE_RADIUS;
    let narrative = "";
    if (details.proximityCost > 0) {
        const n = details.recentDates.filter(d => Math.abs(new Date(d + 'T12:00:00').getTime() - referenceDate.getTime()) < radius * 7 * 86400000).length || 1;
        narrative = `${firstName} tem ${n === 1 ? 'uma parte' : `${n} partes`} a menos de ${radius} semanas desta data — é o critério que mais pesa: quem está mais distante de qualquer parte vem primeiro.`;
    } else {
        narrative = `${firstName} não tem nenhuma parte a menos de ${radius} semanas desta data — está no grupo prioritário por espaçamento.`;
    }

    if (details.recentCount >= 3) {
        narrative += ` Em ±12 semanas soma ${details.recentCount} participações (passadas e já marcadas), o que o coloca atrás de quem está menos carregado nesse mesmo grupo.`;
    } else if (details.recentCount > 0) {
        narrative += ` Em ±12 semanas soma ${details.recentCount} participa${details.recentCount === 1 ? 'ção' : 'ções'}.`;
    } else {
        narrative += ` Nenhuma participação em ±12 semanas — carga mínima.`;
    }

    // Tempo específico nesta parte (3ª chave — roteia a parte para quem está mais "devido" dela)
    const partLabel = partType ? `"${partType}"` : 'esta parte específica';
    if (weeksSinceLast >= CURRENT_SCORING_CONFIG.MAX_LOOKBACK_WEEKS) {
        narrative += ` Não há registro de ${partLabel} no último ano.`;
    } else if (weeksSinceLast > 20) {
        narrative += ` Há ${weeksSinceLast} semanas não realiza ${partLabel}, o que o favorece em empates para ela.`;
    } else if (weeksSinceLast > 10) {
        narrative += ` Já faz ${weeksSinceLast} semanas desde a última vez em ${partLabel}.`;
    } else {
        narrative += ` Realizou ${partLabel} há ${weeksSinceLast} semana${weeksSinceLast === 1 ? '' : 's'}.`;
    }
    if (details.samePartConflict && details.samePartConflictDate) {
        narrative += ` Atenção: mesma parte em ${details.samePartConflictDate} — bloqueado pelo gate de não-repetição salvo se não houver alternativa.`;
    }
    if (details.highVisibilityConflict && details.highVisibilityConflictDate) {
        narrative += ` Atenção: assumiu outro papel de alta visibilidade (${details.highVisibilityConflictPart || 'Presidente/Dirigente EBC'}) em ${details.highVisibilityConflictDate} — motor evita colar Presidência e Dirigente EBC salvo se não houver alternativa.`;
    }

    return `${narrative}\n\n📅 ${datesText}`;
}

// Leitura viva da config (antes era snapshot dos defaults e ficava obsoleto após updateRotationConfig).
export const ROTATION_CONFIG: Readonly<EngineConfig> = new Proxy({} as EngineConfig, {
    get: (_t, key) => CURRENT_SCORING_CONFIG[key as keyof EngineConfig],
    ownKeys: () => Object.keys(CURRENT_SCORING_CONFIG),
    getOwnPropertyDescriptor: (_t, key) => ({ enumerable: true, configurable: true, value: CURRENT_SCORING_CONFIG[key as keyof EngineConfig] }),
});
