/**
 * Eligibility Service - RVM Designações
 * Determina elegibilidade de publicadores para diferentes tipos de partes
 * Baseado em: initialRules.ts + Prompt de Especificação
 * 
 * REGRAS IMPLEMENTADAS:
 * 1. isServing = false → BLOQUEADO
 * 2. isAvailable = false para data → BLOQUEADO
 * 3. isHelperOnly + partType ≠ AJUDANTE → BLOQUEADO
 * 4. Presidente requer canPreside
 * 5. Dirigente EBC requer condition = Ancião
 * 6. Oração requer isBaptized + gender = brother
 * 7. Oração inicial requer canPreside
 * 8. Leitor EBC requer gender = brother
 * 9. Irmãs não podem fazer Discursos
 * 10. Irmãs só participam em Ministério ou Ajudante
 * 11. Publicadores em Tesouros só na Leitura da Bíblia
 */

import type { Publisher, HistoryRecord } from '../types';
import { EnumModalidade, EnumTipoParte, EnumFuncao, EnumSecao } from '../types';
import { normalizePublisherLookupKey } from '../contracts/canonicalPublisherContract';

type Modalidade = typeof EnumModalidade[keyof typeof EnumModalidade];
type TipoParte = typeof EnumTipoParte[keyof typeof EnumTipoParte];
type Funcao = typeof EnumFuncao[keyof typeof EnumFuncao];

// Bump obrigatório a cada mudança de regra em eligibility/ranked/unifiedRotation/generation — vai para o audit_log de cada geração.
export const ELIGIBILITY_RULES_VERSION = '2026-12-21.01'; // .01: blindagem bidirecional obrigatória de menores/restritos (canPairWithNonParent === false -> pareamento restrito a parentIds + guarda anti-beco-sem-saída)

export interface EligibilityContext {
    date?: string;           // Data da reunião (para verificar disponibilidade)
    secao?: string;          // Seção da reunião (EnumSecao value)
    partTitle?: string;      // Título da parte (para regras específicas)
    partDescription?: string; // Descrição/orientação da parte
    partDetails?: string;     // Detalhes adicionais da parte
    isOracaoInicial?: boolean; // Se é oração inicial (requer canPreside)
    isOracaoFinal?: boolean;   // Se é oração final (presidente bloqueado)
    isPastWeek?: boolean;    // Se é semana passada (não verifica disponibilidade)
    titularGender?: 'brother' | 'sister'; // Gênero do titular (para validar ajudante)
    titularPublisherId?: string;           // ID do publicador titular (para bypass de cônjuge)
    titularSpouseId?: string;              // spouseId cadastrado no titular (para bypass bidirecional)
    titularParentIds?: string[];           // IDs dos pais do titular (para bypass pai/filho)
    titularChildIds?: string[];            // IDs dos filhos do titular (para bypass pai/filho reverso)
    titularCanPairWithNonParent?: boolean; // Se false, ajudante DEVE estar em titularParentIds
    assistantGender?: 'brother' | 'sister'; // Gênero do ajudante (para validar titular quando ajudante já está definido)
    assistantPublisherId?: string;         // ID do publicador ajudante (para bypass de cônjuge)
    assistantSpouseId?: string;            // spouseId cadastrado no ajudante (para bypass bidirecional)
    assistantParentIds?: string[];         // IDs dos pais do ajudante (para bypass pai/filho)
    assistantChildIds?: string[];          // IDs dos filhos do ajudante (para bypass pai/filho reverso)
    assistantCanPairWithNonParent?: boolean; // Se false, titular DEVE estar em assistantParentIds
    presidentName?: string;  // Nome do presidente da semana (para bloquear na oração final)
    ignoreTextualConstraints?: boolean; // Se verdadeiro, ignora filtros baseados em texto da apostila
    fsmNextAsHelperOncePending?: boolean; // True se o publicador pediu inversão Titular→Ajudante e ainda não cumpriu a 1 próxima demonstração como Ajudante
}

// Imports necessários para o helper (se ainda não importados)
import type { WorkbookPart } from '../types';

/**
 * Helper v8.4: Constrói o contexto de elegibilidade automaticamente a partir da parte.
 * Centraliza a lógica que antes ficava repetida no frontend (PublisherSelect).
 */
export function buildEligibilityContext(
    part: WorkbookPart,
    weekParts: WorkbookPart[] = [],
    publishers: import('../types').Publisher[] // Usar namespace importado ou tipo direto
): EligibilityContext {
    const tipoLower = part.tipoParte.toLowerCase();
    const isOracaoInicial = tipoLower.includes('inicial');
    const isOracaoFinal = tipoLower.includes('final');
    const funcao = part.funcao === 'Ajudante' ? EnumFuncao.AJUDANTE : EnumFuncao.TITULAR;
    const isPast = isPastWeekDate(part.date);

    // Identificar presidente da semana
    const presidentPart = weekParts.find(wp =>
        wp.weekId === part.weekId &&
        wp.tipoParte.toLowerCase().includes('presidente') &&
        wp.resolvedPublisherName
    );
    const presidentName = presidentPart?.resolvedPublisherName;

    // Lógica de Gênero do Titular (se for ajudante)
    let titularGender: 'brother' | 'sister' | undefined = undefined;
    let titularPublisherId: string | undefined = undefined;
    let titularSpouseId: string | undefined = undefined;
    let titularParentIds: string[] = [];
    let titularChildIds: string[] = [];
    let titularCanPairWithNonParent: boolean | undefined = undefined;
    if (funcao === EnumFuncao.AJUDANTE && weekParts.length > 0) {
        // Tentar encontrar titular por SEQ (caso padrão)
        let titularPart = weekParts.find(wp =>
            wp.weekId === part.weekId &&
            wp.seq === part.seq &&
            wp.funcao === 'Titular'
        );

        // Se não achou por SEQ, tentar por número do título (ex: "4. Iniciando conversas")
        if (!titularPart) {
            const partNumMatch = (part.tituloParte || part.tipoParte || '').match(/^(\d+)/);
            const partNum = partNumMatch ? partNumMatch[1] : null;
            if (partNum) {
                titularPart = weekParts.find(wp => {
                    if (wp.weekId !== part.weekId || wp.funcao !== 'Titular') return false;
                    const otherNum = (wp.tituloParte || wp.tipoParte || '').match(/^(\d+)/)?.[1];
                    return otherNum === partNum;
                });
            }
        }

        // Se não achou por número, tentar por Título Similar (Heurística para linhas separadas)
        if (!titularPart) {
            // Remove sufixos comuns de ajudante para pegar o "núcleo" do título
            // Ex: "4. Iniciando conversas - Ajudante (Ajudante)" -> "4. Iniciando conversas"
            const currentTitle = part.tituloParte;
            const baseTitle = currentTitle
                .replace(/\s*-\s*Ajudante.*/i, '')
                .replace(/\(Ajudante\)/i, '')
                .trim()
                .toLowerCase(); // Case insensitive

            // console.log(`[Eligibility] Buscando titular para "${currentTitle}" (Base: "${baseTitle}")`);

            titularPart = weekParts.find(wp => {
                const isSem = wp.weekId === part.weekId;
                const isTit = wp.funcao === 'Titular';
                // Checa se o título do candidato contém o título base (case insensitive)
                const candidateTitle = wp.tituloParte.toLowerCase();
                const match = candidateTitle.includes(baseTitle);

                // Debug específico
                if (isSem && isTit && match) {
                    // console.log(`[Eligibility] Match encontrado! "${wp.tituloParte}" contém "${baseTitle}"`);
                }

                return isSem && isTit && match;
            });

            if (!titularPart) {
                console.warn(`[Eligibility] Titular NÃO encontrado para "${currentTitle}" na semana ${part.weekId}`);
            }
        }

        if (titularPart) {
            const resolvedName = (titularPart.resolvedPublisherName || titularPart.rawPublisherName)?.trim();
            const resolvedId = titularPart.resolvedPublisherId;
            const titularPub = publishers.find(p =>
                (resolvedId && p.id === resolvedId) ||
                (resolvedName && p.name.trim() === resolvedName)
            );

            // Log detalhado para diagnóstico de falha no vínculo
            // console.log(`[Eligibility] Titular na parte pai: "${resolvedName}". Busca Pub: ${titularPub ? 'SUCESSO' : 'FALHA'}. Gênero: ${titularPub?.gender}`);

            if (titularPub) {
                titularGender = titularPub.gender;
                titularPublisherId = titularPub.id;
                titularSpouseId = titularPub.spouseId;
                titularParentIds = titularPub.parentIds || [];
                titularChildIds = publishers
                    .filter(p => (p.parentIds || []).includes(titularPub.id))
                    .map(p => p.id);
                titularCanPairWithNonParent = titularPub.canPairWithNonParent;
            }
        }
    }

    // Lógica de Gênero do Ajudante (se for titular avaliando compatibilidade com ajudante já definido)
    let assistantGender: 'brother' | 'sister' | undefined = undefined;
    let assistantPublisherId: string | undefined = undefined;
    let assistantSpouseId: string | undefined = undefined;
    let assistantParentIds: string[] = [];
    let assistantChildIds: string[] = [];
    let assistantCanPairWithNonParent: boolean | undefined = undefined;
    if (funcao === EnumFuncao.TITULAR && weekParts.length > 0) {
        // Tentar encontrar ajudante da mesma parte
        // 1) Por SEQ compartilhado
        let assistantPart = weekParts.find(wp =>
            wp.weekId === part.weekId &&
            wp.id !== part.id &&
            wp.funcao === 'Ajudante' &&
            wp.seq === part.seq &&
            (wp.resolvedPublisherName || wp.resolvedPublisherId || wp.rawPublisherName)
        );

        // 2) Por número inicial do título (ex: "4. Iniciando conversas" vs "4. Iniciando conversas - Ajudante")
        if (!assistantPart) {
            const partNumMatch = (part.tituloParte || part.tipoParte || '').match(/^(\d+)/);
            const partNum = partNumMatch ? partNumMatch[1] : null;
            if (partNum) {
                assistantPart = weekParts.find(wp => {
                    if (wp.weekId !== part.weekId || wp.id === part.id || wp.funcao !== 'Ajudante') return false;
                    if (!wp.resolvedPublisherName && !wp.resolvedPublisherId && !wp.rawPublisherName) return false;
                    const otherNum = (wp.tituloParte || wp.tipoParte || '').match(/^(\d+)/)?.[1];
                    return otherNum === partNum;
                });
            }
        }

        // 3) Por título base similar
        if (!assistantPart) {
            const currentTitle = part.tituloParte;
            const baseTitle = currentTitle
                .replace(/\s*-\s*Titular.*/i, '')
                .replace(/\(Titular\)/i, '')
                .trim()
                .toLowerCase();

            assistantPart = weekParts.find(wp => {
                if (wp.weekId !== part.weekId || wp.id === part.id || wp.funcao !== 'Ajudante') return false;
                if (!wp.resolvedPublisherName && !wp.resolvedPublisherId && !wp.rawPublisherName) return false;
                const candidateTitle = wp.tituloParte.toLowerCase();
                return candidateTitle.includes(baseTitle);
            });
        }

        // 4) Por seq imediatamente posterior (seq + 1)
        if (!assistantPart && part.seq !== undefined) {
            assistantPart = weekParts.find(wp =>
                wp.weekId === part.weekId &&
                wp.id !== part.id &&
                wp.funcao === 'Ajudante' &&
                wp.seq === part.seq + 1 &&
                (wp.resolvedPublisherName || wp.resolvedPublisherId || wp.rawPublisherName)
            );
        }

        if (assistantPart) {
            const resolvedName = (assistantPart.resolvedPublisherName || assistantPart.rawPublisherName)?.trim();
            const resolvedId = assistantPart.resolvedPublisherId;
            const assistantPub = publishers.find(p =>
                (resolvedId && p.id === resolvedId) ||
                (resolvedName && p.name.trim() === resolvedName)
            );

            if (assistantPub) {
                assistantGender = assistantPub.gender;
                assistantPublisherId = assistantPub.id;
                assistantSpouseId = assistantPub.spouseId;
                assistantParentIds = assistantPub.parentIds || [];
                assistantChildIds = publishers
                    .filter(p => (p.parentIds || []).includes(assistantPub.id))
                    .map(p => p.id);
                assistantCanPairWithNonParent = assistantPub.canPairWithNonParent;
            }
        }
    }

    return {
        date: part.date,
        partTitle: part.tituloParte || part.tipoParte,
        partDescription: part.descricaoParte,
        partDetails: part.detalhesParte,
        isOracaoInicial,
        isOracaoFinal,
        secao: part.section,
        isPastWeek: isPast,
        titularGender,
        titularPublisherId,
        titularSpouseId,
        titularParentIds,
        titularChildIds,
        titularCanPairWithNonParent,
        assistantGender,
        assistantPublisherId,
        assistantSpouseId,
        assistantParentIds,
        assistantChildIds,
        assistantCanPairWithNonParent,
        presidentName
    };
}

export interface EligibilityResult {
    eligible: boolean;
    reason?: string;
}

interface ParsedTextualConstraints {
    requiredGender?: 'brother' | 'sister';
    allowedConditions?: Array<'elder' | 'ministerial'>;
    requiredFuncao?: string;
    mustBeBaptized?: boolean;
}

export interface TextualConstraintSummary {
    active: boolean;
    labels: string[];
}

function normalizeText(input: string): string {
    return input
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
}

function normalizeFuncao(funcao: string | null | undefined): string {
    return normalizeText(funcao || '').replace(/\s+/g, ' ').trim();
}

function parseTextualConstraints(context: EligibilityContext): ParsedTextualConstraints {
    const source = [context.partTitle, context.partDescription, context.partDetails]
        .filter(Boolean)
        .join(' ')
        .trim();

    if (!source) return {};

    const text = normalizeText(source).replace(/\s+/g, ' ');
    const constraints: ParsedTextualConstraints = {};

    // Gênero explícito no enunciado da parte
    const asksSister = /\b(irma|irmas)\b/.test(text);
    const asksBrother = /\b(irmao|irmaos)\b/.test(text);
    if (asksSister && !asksBrother) constraints.requiredGender = 'sister';
    if (asksBrother && !asksSister) constraints.requiredGender = 'brother';

    // Condição explícita
    const hasElder = /\b(anciao|anciao|anciaos|anciaos)\b/.test(text);
    const hasMinisterial = /\bservo ministerial\b|\bservos ministeriais\b|\bsm\b/.test(text);
    if (hasElder || hasMinisterial) {
        constraints.allowedConditions = [];
        if (hasElder) constraints.allowedConditions.push('elder');
        if (hasMinisterial) constraints.allowedConditions.push('ministerial');
    }

    // Função específica (quando o texto exige "pelo ...")
    const funcaoPatterns: Array<{ pattern: RegExp; normalized: string }> = [
        { pattern: /coordenador do corpo de anciaos/, normalized: normalizeFuncao('Coordenador do Corpo de Anciãos') },
        { pattern: /secretario/, normalized: normalizeFuncao('Secretário') },
        { pattern: /superintendente de servico/, normalized: normalizeFuncao('Superintendente de Serviço') },
        { pattern: /superintendente da reuniao vida e ministerio/, normalized: normalizeFuncao('Superintendente da Reunião Vida e Ministério') },
        { pattern: /ajudante do superintendente da reuniao vida e ministerio/, normalized: normalizeFuncao('Ajudante do Superintendente da Reunião Vida e Ministério') },
    ];
    for (const item of funcaoPatterns) {
        if (item.pattern.test(text)) {
            constraints.requiredFuncao = item.normalized;
            break;
        }
    }

    // Batismo explícito no texto
    if (/\bbatizad[oa]s?\b/.test(text)) {
        constraints.mustBeBaptized = true;
    }

    return constraints;
}

export function getTextualConstraintSummary(context: EligibilityContext): TextualConstraintSummary {
    const parsed = parseTextualConstraints(context);
    const labels: string[] = [];

    if (parsed.requiredGender === 'brother') labels.push('exige irmão');
    if (parsed.requiredGender === 'sister') labels.push('exige irmã');

    if (parsed.allowedConditions && parsed.allowedConditions.length > 0) {
        if (parsed.allowedConditions.length === 2) {
            labels.push('exige ancião/SM');
        } else if (parsed.allowedConditions[0] === 'elder') {
            labels.push('exige ancião');
        } else {
            labels.push('exige servo ministerial');
        }
    }

    if (parsed.requiredFuncao) labels.push('exige função específica');
    if (parsed.mustBeBaptized) labels.push('exige batizado');

    return {
        active: labels.length > 0,
        labels,
    };
}

function mapPublisherCondition(condition: string): 'elder' | 'ministerial' | 'other' {
    const normalized = normalizeText(condition || '');
    if (normalized === 'anciao' || normalized === 'anciao') return 'elder';
    if (normalized === 'servo ministerial') return 'ministerial';
    return 'other';
}

/**
 * Verifica se um publicador é elegível para uma modalidade específica
 * COM contexto adicional (data, seção, etc.)
 */
export function isEligibleForModality(
    publisher: Publisher,
    modalidade: Modalidade,
    funcao: Funcao = EnumFuncao.TITULAR,
    context: EligibilityContext = {}
): boolean {
    const result = checkEligibility(publisher, modalidade, funcao, context);
    return result.eligible;
}

/**
 * S-38-T (8/26) §7, §8, §10 e §11:
 * Determina se uma parte de demonstração permite ajudante de sexo oposto quando for membro da família
 * (cônjuge ou pai/mãe/filho).
 * - §7 ("Iniciando conversas") e §11 ("Explicando suas crenças" — demonstração): PERMITE família.
 * - §8 ("Cultivando o interesse", km 5/97 p. 3) e §10 ("Fazendo discípulos", km 5/97 p. 3): EXIGE MESMO SEXO ESTRITO.
 */
export function getOppositeSexFamilyHelperRule(context: EligibilityContext): {
    allowsOppositeSexFamily: boolean;
    strictSameSexReason?: string;
} {
    const titleNorm = normalizeText(context.partTitle || '');
    if (titleNorm.includes('cultivando') || titleNorm.includes('revisita')) {
        return {
            allowsOppositeSexFamily: false,
            strictSameSexReason: 'Cultivando o interesse exige ajudante do mesmo sexo (S-38 §8)',
        };
    }
    if (titleNorm.includes('fazendo disc') || titleNorm.includes('estudo biblico')) {
        return {
            allowsOppositeSexFamily: false,
            strictSameSexReason: 'Fazendo discípulos exige ajudante do mesmo sexo (S-38 §10)',
        };
    }
    return { allowsOppositeSexFamily: true };
}

/**
 * S-38-T (8/26) §9 e §11:
 * Resolve a modalidade efetiva de partes especiais mesmo quando registros legados foram importados
 * com classificação genérica (ex.: "O que você diria?" como "Parte Ministério / Demonstração" ou
 * "Explicando suas crenças" em formato Discurso vs Demonstração).
 */
export function resolveEffectiveModalidadeForS38(
    modalidade: Modalidade,
    context: EligibilityContext
): { modalidade: Modalidade; secao?: string } {
    const titleNorm = normalizeText(context.partTitle || '').trim();
    const descNorm = normalizeText(context.partDescription || '').trim();

    // S-38-T §9: "O que você diria?" é sempre Consideração (Discurso de Ensino na seção Ministério)
    if (titleNorm.includes('o que voce diria')) {
        return {
            modalidade: EnumModalidade.DISCURSO_ENSINO,
            secao: context.secao || EnumSecao.MINISTERIO,
        };
    }

    // S-38-T §11: "Explicando suas crenças" é híbrida — Discurso (só irmão) vs Demonstração (irmão/irmã)
    if (titleNorm.includes('explicando suas crencas') || titleNorm.includes('explicando')) {
        const descStartsDemo = /^demonstrac/.test(descNorm);
        const isDiscurso =
            modalidade === EnumModalidade.DISCURSO_ESTUDANTE ||
            (!descStartsDemo && (titleNorm.includes('discurso') || /^discurso\b/.test(descNorm)));
        return {
            modalidade: isDiscurso ? EnumModalidade.DISCURSO_ESTUDANTE : EnumModalidade.DEMONSTRACAO,
            secao: context.secao || EnumSecao.MINISTERIO,
        };
    }

    return { modalidade, secao: context.secao };
}

/**
 * Verifica elegibilidade com retorno detalhado (motivo da rejeição)
 */
export function checkEligibility(
    publisher: Publisher,
    modalidade: Modalidade,
    funcao: Funcao = EnumFuncao.TITULAR,
    context: EligibilityContext = {}
): EligibilityResult {
    const resolvedS38 = resolveEffectiveModalidadeForS38(modalidade, context);
    const effectiveModalidade = resolvedS38.modalidade;
    const effectiveContext: EligibilityContext =
        resolvedS38.secao && resolvedS38.secao !== context.secao
            ? { ...context, secao: resolvedS38.secao }
            : context;

    const textualConstraints = effectiveContext.ignoreTextualConstraints ? {} : parseTextualConstraints(effectiveContext);

    // Regra de exceção (acordada 2026-05-11): para Discurso de Ensino na seção
    // Tesouros (ex.: "Discurso Tesouros", "Joias Espirituais"), Servo Ministerial
    // também é elegível além de Ancião — mesmo quando o texto da apostila menciona
    // apenas "ancião". Amplia allowedConditions de ['elder'] para ['elder','ministerial'].
    if (
        effectiveModalidade === EnumModalidade.DISCURSO_ENSINO &&
        effectiveContext.secao === EnumSecao.TESOUROS &&
        textualConstraints.allowedConditions &&
        textualConstraints.allowedConditions.length === 1 &&
        textualConstraints.allowedConditions[0] === 'elder'
    ) {
        textualConstraints.allowedConditions = ['elder', 'ministerial'];
    }

    // Gênero extraído do texto só faz sentido em modalidades mistas (demonstração/ajudante).
    // Em modalidades já exclusivas de irmãos, "irmã" no enunciado é conteúdo, não restrição
    // (falso positivo observado: Discurso Tesouros 2026-09-28 bloqueou todos os irmãos).
    const BROTHER_ONLY_MODALITIES: Modalidade[] = [
        EnumModalidade.PRESIDENCIA, EnumModalidade.ORACAO, EnumModalidade.ACONSELHAMENTO,
        EnumModalidade.DISCURSO_ENSINO, EnumModalidade.LEITURA_ESTUDANTE, EnumModalidade.DISCURSO_ESTUDANTE,
        EnumModalidade.DIRIGENTE_EBC, EnumModalidade.LEITOR_EBC, EnumModalidade.NECESSIDADES_LOCAIS,
    ];
    if (funcao !== EnumFuncao.AJUDANTE && BROTHER_ONLY_MODALITIES.includes(effectiveModalidade)) {
        delete textualConstraints.requiredGender;
    }

    // ===== FILTROS GLOBAIS (Regras 1-3) =====

    // Regra 1: Não designar publicadores não atuantes
    if (!publisher.isServing) {
        return { eligible: false, reason: 'Publicador não está atuante' };
    }

    // Regra de desqualificação
    if (publisher.isNotQualified) {
        return { eligible: false, reason: 'Publicador desqualificado' };
    }

    // Regra de não participação
    if (publisher.requestedNoParticipation) {
        return { eligible: false, reason: 'Publicador pediu para não participar' };
    }

    // Regra de pausa por tempo indeterminado
    if (publisher.isIndefinitelyPaused) {
        return { eligible: false, reason: 'Pausado por tempo indeterminado (Admin)' };
    }

    // Regra 2: Não designar em datas indisponíveis
    // IMPORTANTE: Só verifica disponibilidade para semanas FUTURAS.
    // Para semanas passadas, o histórico factual é preservado.
    if (effectiveContext.date && !effectiveContext.isPastWeek && !isAvailableOnDate(publisher, effectiveContext.date)) {
        return { eligible: false, reason: 'Publicador indisponível nesta data' };
    }

    // Regra 3: "Só Ajudante" não pode partes principais
    if (publisher.isHelperOnly && funcao !== EnumFuncao.AJUDANTE) {
        return { eligible: false, reason: 'Publicador marcado como "Só Ajudante"' };
    }

    // Regra 3b: Pedido recente de inversão Titular → Ajudante (temporário, 1 próxima demonstração)
    if (
        effectiveContext.fsmNextAsHelperOncePending === true &&
        effectiveModalidade === EnumModalidade.DEMONSTRACAO &&
        funcao !== EnumFuncao.AJUDANTE
    ) {
        return {
            eligible: false,
            reason: 'Pediu inversão Titular→Ajudante: próxima 1 demonstração reservada como Ajudante (temporário)',
        };
    }

    // Regra: Privilégios granulares (canonicalProfile.extendedPrivileges) são a fonte de verdade quando presentes;
    // cadastros antigos sem canonicalProfile mantêm o fallback pelos flags de seção legados.
    if (Array.isArray(publisher.canonicalProfile?.extendedPrivileges)) {
        const canonicalCheck = checkCanonicalPrivilege(publisher, effectiveModalidade, funcao, effectiveContext);
        if (!canonicalCheck.eligible) {
            return canonicalCheck;
        }
    } else if (effectiveContext.secao && publisher.privilegesBySection) {
        const secao = effectiveContext.secao;
        if (secao === EnumSecao.TESOUROS && !publisher.privilegesBySection.canParticipateInTreasures) {
            return { eligible: false, reason: 'Publicador não pode participar em Tesouros' };
        }
        if (secao === EnumSecao.MINISTERIO && !publisher.privilegesBySection.canParticipateInMinistry) {
            return { eligible: false, reason: 'Publicador não pode participar no Ministério' };
        }
        if (secao === EnumSecao.VIDA_CRISTA && !publisher.privilegesBySection.canParticipateInLife) {
            return { eligible: false, reason: 'Publicador não pode participar em Vida Cristã' };
        }
    }

    // Regras extraídas do texto da parte (descrição/orientação da apostila)
    if (textualConstraints.requiredGender && publisher.gender !== textualConstraints.requiredGender) {
        return {
            eligible: false,
            reason: textualConstraints.requiredGender === 'sister'
                ? 'Descrição da parte exige irmã'
                : 'Descrição da parte exige irmão'
        };
    }

    if (textualConstraints.allowedConditions && textualConstraints.allowedConditions.length > 0) {
        const pubCond = mapPublisherCondition(publisher.condition || '');
        if (!textualConstraints.allowedConditions.includes(pubCond as 'elder' | 'ministerial')) {
            const label = textualConstraints.allowedConditions.length > 1
                ? 'Ancião/Servo Ministerial'
                : (textualConstraints.allowedConditions[0] === 'elder' ? 'Ancião' : 'Servo Ministerial');
            return { eligible: false, reason: `Descrição da parte exige ${label}` };
        }
    }

    if (textualConstraints.requiredFuncao) {
        const pubFuncao = normalizeFuncao(publisher.funcao);
        if (!pubFuncao || pubFuncao !== textualConstraints.requiredFuncao) {
            return { eligible: false, reason: 'Descrição da parte exige função específica' };
        }
    }

    if (textualConstraints.mustBeBaptized && !publisher.isBaptized) {
        return { eligible: false, reason: 'Descrição da parte exige batizado' };
    }

    // ===== REGRAS DE AJUDANTE =====
    if (funcao === EnumFuncao.AJUDANTE) {
        return canBeHelper(publisher, effectiveContext);
    }

    // ===== REGRAS POR MODALIDADE =====
    switch (effectiveModalidade) {
        case EnumModalidade.PRESIDENCIA:
            // Regra 4: Somente quem pode presidir (restrito a Ancião ou Servo Ministerial com canPreside)
            if (!canDisplayPresidePrivilege(publisher.condition)) {
                return { eligible: false, reason: 'Presidência restrita a Anciãos e Servos Ministeriais' };
            }
            if (!publisher.privileges.canPreside) {
                return { eligible: false, reason: 'Não tem privilégio de presidir' };
            }
            return { eligible: true };

        case EnumModalidade.CANTICO:
            return { eligible: false, reason: 'Cânticos não são designados' };

        case EnumModalidade.ORACAO:
            // Regra 6: Somente irmãos batizados podem orar
            if (!publisher.isBaptized) {
                return { eligible: false, reason: 'Não é batizado' };
            }
            if (publisher.gender !== 'brother') {
                return { eligible: false, reason: 'Irmãs não fazem oração' };
            }
            if (!publisher.privileges.canPray) {
                return { eligible: false, reason: 'Não tem privilégio de orar' };
            }
            // Regra 7: Oração inicial requer canPreside
            if (context.isOracaoInicial && !publisher.privileges.canPreside) {
                return { eligible: false, reason: 'Oração inicial requer privilégio de presidir' };
            }
            // Regra 8: Presidente não faz oração final (já faz a inicial)
            if (context.isOracaoFinal && context.presidentName && publisher.name === context.presidentName) {
                return { eligible: false, reason: 'Presidente da semana já faz a oração inicial' };
            }
            return { eligible: true };

        case EnumModalidade.ACONSELHAMENTO:
            if (!isElderOrMS(publisher)) {
                return { eligible: false, reason: 'Somente Anciãos/SMs podem aconselhar' };
            }
            return { eligible: true };

        case EnumModalidade.DISCURSO_ENSINO:
            // Regra 9: Irmãs não podem fazer Discursos
            if (publisher.gender === 'sister') {
                return { eligible: false, reason: 'Irmãs não fazem discursos de ensino' };
            }
            if (!publisher.privileges.canGiveTalks) {
                return { eligible: false, reason: 'Não tem privilégio de dar discursos' };
            }
            // Ancião sempre pode
            if (publisher.condition === 'Ancião' || publisher.condition === 'Anciao') {
                return { eligible: true };
            }
            // SM: Precisa ter privilégio de ensino e não estar bloqueado na seção (já verificado acima)
            if (publisher.condition === 'Servo Ministerial') {
                return { eligible: true };
            }
            // Publicador comum não pode
            return { eligible: false, reason: 'Discurso de ensino requer Ancião/SM' };


        case EnumModalidade.LEITURA_ESTUDANTE:
            // Regra: Leitura da Bíblia é feita apenas por irmãos
            if (publisher.gender === 'sister') {
                return { eligible: false, reason: 'Irmãs não fazem leitura da Bíblia' };
            }
            return checkStudentPartEligibility(publisher);

        case EnumModalidade.DEMONSTRACAO:
            // Regra 10: Irmãs só em Ministério (demonstração é Ministério)
            // Demonstrações são permitidas para irmãs

            // M-14 (BLINDAGEM DE MENORES / RESTRITOS A PAIS — canPairWithNonParent === false):
            // 1) Se o próprio titular é menor/restrito e não tem pais vinculados, não pode fazer demonstração.
            if (publisher.canPairWithNonParent === false && (!publisher.parentIds || publisher.parentIds.length === 0)) {
                return {
                    eligible: false,
                    reason: 'BLOQUEADO: Publicador menor/restrito sem pais/responsáveis vinculados no cadastro',
                };
            }

            // 2) Se já existe ajudante definido, valida a restrição familiar nos dois sentidos.
            if (effectiveContext.assistantGender || effectiveContext.assistantPublisherId) {
                if (
                    publisher.canPairWithNonParent === false &&
                    !(effectiveContext.assistantPublisherId && (publisher.parentIds || []).includes(effectiveContext.assistantPublisherId))
                ) {
                    return {
                        eligible: false,
                        reason: 'BLOQUEADO: Publicador menor/restrito só pode atuar com pais/responsáveis cadastrados',
                    };
                }

                if (
                    effectiveContext.assistantCanPairWithNonParent === false &&
                    !(effectiveContext.assistantParentIds || []).includes(publisher.id)
                ) {
                    return {
                        eligible: false,
                        reason: 'BLOQUEADO: Ajudante menor/restrito só pode parear com pais/responsáveis cadastrados',
                    };
                }
            }

            // BLINDAGEM BIDIRECIONAL (S-38-T §7, §8, §10 e §11):
            // - Iniciando conversas (§7) e Explicando suas crenças demo (§11): mesmo sexo OU família (cônjuge/pai-filho).
            // - Cultivando o interesse (§8) e Fazendo discípulos (§10): ESTRITAMENTE mesmo sexo (km 5/97 p. 3).
            if (effectiveContext.assistantGender) {
                const familyRule = getOppositeSexFamilyHelperRule(effectiveContext);
                const isSpouse = familyRule.allowsOppositeSexFamily && !!(effectiveContext.assistantPublisherId && (
                    publisher.spouseId === effectiveContext.assistantPublisherId ||
                    publisher.id === effectiveContext.assistantSpouseId
                ));

                const isParentOrChild = familyRule.allowsOppositeSexFamily && !!(
                    effectiveContext.assistantParentIds?.includes(publisher.id) ||
                    effectiveContext.assistantChildIds?.includes(publisher.id) ||
                    (effectiveContext.assistantPublisherId && (publisher.parentIds || []).includes(effectiveContext.assistantPublisherId))
                );

                if (!isSpouse && !isParentOrChild && publisher.gender !== effectiveContext.assistantGender) {
                    if (!familyRule.allowsOppositeSexFamily && familyRule.strictSameSexReason) {
                        return {
                            eligible: false,
                            reason: `BLOQUEADO: ${familyRule.strictSameSexReason}`,
                        };
                    }
                    const publisherGenderLabel = publisher.gender === 'brother' ? 'Irmão' : 'Irmã';
                    const assistantGenderLabel = effectiveContext.assistantGender === 'brother' ? 'irmão' : 'irmã';
                    return {
                        eligible: false,
                        reason: `BLOQUEADO: ${publisherGenderLabel} não pode ser titular com ajudante ${assistantGenderLabel}`
                    };
                }
            }

            return checkStudentPartEligibility(publisher);

        case EnumModalidade.DISCURSO_ESTUDANTE:
            // Regra: Irmãs não podem fazer Discursos de Estudante
            if (publisher.gender === 'sister') {
                return { eligible: false, reason: 'Irmãs não fazem discursos de estudante' };
            }
            // Regra: Verificar privilégio específico de discurso de estudante
            // Se campo não definido, assume true (padrão permissivo para dados legados)
            if (publisher.privileges.canGiveStudentTalks === false) {
                return { eligible: false, reason: 'Não tem privilégio de dar discurso de estudante' };
            }
            return checkStudentPartEligibility(publisher);

        case EnumModalidade.DIRIGENTE_EBC:
            // Regra 5: Somente Anciãos podem dirigir EBC
            if (publisher.condition !== 'Ancião' && publisher.condition !== 'Anciao') {
                return { eligible: false, reason: 'Dirigir EBC requer ser Ancião' };
            }
            if (!publisher.privileges.canConductCBS) {
                return { eligible: false, reason: 'Não tem privilégio de dirigir EBC' };
            }
            return { eligible: true };

        case EnumModalidade.LEITOR_EBC:
            // Regra 8: Somente irmãos batizados podem ler no EBC
            if (publisher.gender !== 'brother') {
                return { eligible: false, reason: 'Irmãs não fazem leitura de EBC' };
            }
            if (!publisher.isBaptized) {
                return { eligible: false, reason: 'Não é batizado' };
            }
            if (!publisher.privileges.canReadCBS) {
                return { eligible: false, reason: 'Não tem privilégio de ler EBC' };
            }
            return { eligible: true };

        case EnumModalidade.NECESSIDADES_LOCAIS:
            // Regra RESTRITA: Somente Anciãos podem fazer Necessidades Locais
            if (publisher.condition !== 'Ancião' && publisher.condition !== 'Anciao') {
                return { eligible: false, reason: 'Necessidades Locais requer ser Ancião' };
            }
            // Verifica também se tem privilégio de ensino (redundante para ancião, mas boa prática)
            if (!publisher.privileges.canGiveTalks) {
                return { eligible: false, reason: 'Não tem privilégio de ensino' };
            }
            return { eligible: true };

        default:
            console.warn(`[Eligibility] Modalidade desconhecida: ${modalidade}`);
            return { eligible: false, reason: 'Modalidade desconhecida' };
    }
}

/**
 * Verifica se um publicador é elegível para um tipo de parte específico
 */
export function isEligibleForPartType(
    publisher: Publisher,
    tipoParte: TipoParte,
    funcao: Funcao = EnumFuncao.TITULAR,
    context: EligibilityContext = {}
): boolean {
    // Mapear TipoParte para Modalidade e usar checkEligibility
    const modalidade = mapTipoParteToModalidade(tipoParte);

    // Contexto adicional para oração inicial
    if (tipoParte === EnumTipoParte.ORACAO_INICIAL) {
        context.isOracaoInicial = true;
    }

    // Contexto de seção para Tesouros
    if (tipoParte === EnumTipoParte.DISCURSO_TESOUROS ||
        tipoParte === EnumTipoParte.JOIAS_ESPIRITUAIS) {
        context.secao = EnumSecao.TESOUROS;
    }

    // Contexto de seção para Ministério (Partes de Estudante)
    if (tipoParte === EnumTipoParte.PARTE_ESTUDANTE) {
        context.secao = EnumSecao.MINISTERIO;
    }

    return isEligibleForModality(publisher, modalidade, funcao, context);
}

/**
 * Retorna lista de publicadores elegíveis para uma modalidade
 */
export function getEligiblePublishers(
    publishers: Publisher[],
    modalidade: Modalidade,
    funcao: Funcao = EnumFuncao.TITULAR,
    context: EligibilityContext = {}
): Publisher[] {
    return publishers.filter(p => isEligibleForModality(p, modalidade, funcao, context));
}

/**
 * Retorna lista de publicadores elegíveis para um tipo de parte
 */
export function getEligiblePublishersForPart(
    publishers: Publisher[],
    tipoParte: TipoParte,
    funcao: Funcao = EnumFuncao.TITULAR,
    context: EligibilityContext = {}
): Publisher[] {
    return publishers.filter(p => isEligibleForPartType(p, tipoParte, funcao, context));
}

/**
 * Retorna detalhes de elegibilidade para todos os publicadores
 */
export function getEligibilityDetails(
    publishers: Publisher[],
    modalidade: Modalidade,
    funcao: Funcao = EnumFuncao.TITULAR,
    context: EligibilityContext = {}
): Array<{ publisher: Publisher; result: EligibilityResult }> {
    return publishers.map(p => ({
        publisher: p,
        result: checkEligibility(p, modalidade, funcao, context)
    }));
}

// ===== Funções Auxiliares =====

/**
 * Calcula a quinta-feira da semana a partir de uma data qualquer.
 * @param dateStr Data no formato YYYY-MM-DD
 * @returns Data da quinta-feira no formato YYYY-MM-DD
 */
export function getThursdayFromDate(dateStr: string): string {
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;

    const baseDate = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
    const dayOfWeek = baseDate.getDay(); // 0=Dom, 1=Seg, ..., 4=Qui
    const daysToThursday = (4 - dayOfWeek + 7) % 7;
    const thursdayDate = new Date(baseDate);
    thursdayDate.setDate(thursdayDate.getDate() + daysToThursday);

    const year = thursdayDate.getFullYear();
    const month = String(thursdayDate.getMonth() + 1).padStart(2, '0');
    const day = String(thursdayDate.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
}

/**
 * Retorna o identificador canônico de semana: data da SEGUNDA-FEIRA da semana.
 * Usado em exceptionDates / availableDates para que a disponibilidade seja
 * independente do dia exato da reunião (que pode mudar por circunstâncias diversas).
 * @param dateStr Qualquer data YYYY-MM-DD dentro da semana
 * @returns Data da segunda-feira no formato YYYY-MM-DD
 */
export function getWeekMondayId(dateStr: string): string {
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;

    const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
    const day = d.getDay(); // 0=Dom, 1=Seg, …, 6=Sáb
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const monday = new Date(d);
    monday.setDate(d.getDate() + diffToMonday);

    const year = monday.getFullYear();
    const month = String(monday.getMonth() + 1).padStart(2, '0');
    const mday = String(monday.getDate()).padStart(2, '0');

    return `${year}-${month}-${mday}`;
}

/**
 * Verifica se o publicador está disponível para a semana de uma data específica.
 * Compara usando o identificador de semana (segunda-feira), garantindo que a
 * disponibilidade não dependa do dia exato da reunião.
 * Mantém compatibilidade retroativa com registros antigos baseados em quinta-feira.
 */
function isAvailableOnDate(publisher: Publisher, date: string): boolean {
    const avail = publisher.availability || {};
    const availability = {
        mode: avail.mode || 'always',
        exceptionDates: avail.exceptionDates || [],
        availableDates: avail.availableDates || []
    };

    const weekId = getWeekMondayId(date);
    // Compatibilidade retroativa: dados antigos podem ter sido salvos como quinta-feira
    const thursdayId = getThursdayFromDate(date);

    if (availability.mode === 'always') {
        // Indisponível se a semana (ou o antigo ID quinta ou a data específica) estiver em exceptionDates
        return !availability.exceptionDates.includes(weekId) &&
               !availability.exceptionDates.includes(thursdayId) &&
               !availability.exceptionDates.includes(date);
    } else {
        // Disponível se a semana (ou o antigo ID quinta ou a data específica) estiver em availableDates
        return availability.availableDates.includes(weekId) ||
               availability.availableDates.includes(thursdayId) ||
               availability.availableDates.includes(date);
    }
}

/**
 * Determina se uma data está em uma semana passada (antes da segunda-feira atual).
 * Útil para saber se deve verificar disponibilidade ou não.
 */
export function isPastWeekDate(dateStr: string): boolean {
    if (!dateStr) return false;

    // Calcular segunda-feira da semana atual
    const now = new Date();
    const dayOfWeek = now.getDay(); // 0=Dom, 1=Seg, ..., 6=Sab
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(now);
    monday.setDate(now.getDate() + diffToMonday);
    monday.setHours(0, 0, 0, 0);

    // Parse da data fornecida
    let partDate: Date;

    // Suporta YYYY-MM-DD
    if (dateStr.match(/^\d{4}-\d{2}-\d{2}/)) {
        partDate = new Date(dateStr + 'T12:00:00');
    }
    // Suporta DD/MM/YYYY
    else if (dateStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)) {
        const parts = dateStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
        if (parts) {
            partDate = new Date(`${parts[3]}-${parts[2].padStart(2, '0')}-${parts[1].padStart(2, '0')}T12:00:00`);
        } else {
            return false;
        }
    }
    // Suporta Excel serial
    else if (dateStr.match(/^\d+$/)) {
        const serial = parseInt(dateStr, 10);
        partDate = new Date((serial - 25569) * 86400 * 1000);
    }
    else {
        partDate = new Date(dateStr);
    }

    return partDate < monday;
}

function checkCanonicalPrivilege(
    publisher: Publisher,
    modalidade: Modalidade,
    funcao: Funcao,
    context: EligibilityContext
): EligibilityResult {
    const extList = publisher.canonicalProfile?.extendedPrivileges;
    if (!Array.isArray(extList)) return { eligible: true };

    const ext = new Set<string>(extList);
    const titleNorm = normalizeText([context.partTitle, context.partDescription].filter(Boolean).join(' '));
    const onlyTitleNorm = normalizeText(context.partTitle || '');

    if (funcao === EnumFuncao.AJUDANTE) {
        if (ext.has('midweek.student_helper')) {
            return { eligible: true };
        }
        return { eligible: false, reason: 'Sem privilégio de Ajudante no Ministério' };
    }

    switch (modalidade) {
        case EnumModalidade.PRESIDENCIA:
            return ext.has('midweek.chairman') || ext.has('midweek.chairman_aux')
                ? { eligible: true }
                : { eligible: false, reason: 'Não tem privilégio de presidir' };

        case EnumModalidade.ORACAO:
            // Regra canônica (2026-12-09): o privilégio "Oração" (`midweek.prayer`) é o status mestre
            // inibidor/aprovador para qualquer tipo de oração (inicial ou final). Sem `midweek.prayer`,
            // bloqueia mesmo se houver chaves residuais `open_prayer`/`close_prayer`.
            if (!ext.has('midweek.prayer')) {
                return { eligible: false, reason: 'Não tem privilégio de orar' };
            }
            if (context.isOracaoInicial && !ext.has('midweek.chairman') && !ext.has('midweek.chairman_aux')) {
                return { eligible: false, reason: 'Oração inicial requer privilégio de presidir' };
            }
            return { eligible: true };

        case EnumModalidade.DISCURSO_ENSINO: {
            if (context.secao === EnumSecao.VIDA_CRISTA) {
                return ext.has('midweek.life_talk')
                    ? { eligible: true }
                    : { eligible: false, reason: 'Sem privilégio para Nossa Vida Cristã' };
            }
            if (context.secao === EnumSecao.TESOUROS) {
                if (titleNorm.includes('joia')) {
                    return ext.has('midweek.gems')
                        ? { eligible: true }
                        : { eligible: false, reason: 'Sem privilégio para Joias Espirituais' };
                }
                return ext.has('midweek.treasures_talk')
                    ? { eligible: true }
                    : { eligible: false, reason: 'Sem privilégio para Discurso Tesouros' };
            }
            if (context.secao === EnumSecao.MINISTERIO) {
                return ext.has('midweek.ministry_discussion')
                    ? { eligible: true }
                    : { eligible: false, reason: 'Sem privilégio para Consideração no Ministério' };
            }
            return ext.has('midweek.treasures_talk') ||
                ext.has('midweek.gems') ||
                ext.has('midweek.life_talk') ||
                ext.has('midweek.ministry_discussion') ||
                ext.has('midweek.local_needs')
                ? { eligible: true }
                : { eligible: false, reason: 'Não tem privilégio de dar discursos' };
        }

        case EnumModalidade.NECESSIDADES_LOCAIS:
            return ext.has('midweek.local_needs') || ext.has('midweek.life_talk')
                ? { eligible: true }
                : { eligible: false, reason: 'Sem privilégio para Necessidades Locais' };

        case EnumModalidade.DIRIGENTE_EBC:
            return ext.has('midweek.cbs_conductor')
                ? { eligible: true }
                : { eligible: false, reason: 'Não tem privilégio de dirigir EBC' };

        case EnumModalidade.LEITOR_EBC:
            return ext.has('midweek.cbs_reader')
                ? { eligible: true }
                : { eligible: false, reason: 'Não tem privilégio de ler EBC' };

        case EnumModalidade.LEITURA_ESTUDANTE:
            return ext.has('midweek.bible_reading')
                ? { eligible: true }
                : { eligible: false, reason: 'Sem privilégio de Leitura da Bíblia' };

        case EnumModalidade.DEMONSTRACAO: {
            if (onlyTitleNorm.includes('iniciando')) {
                return ext.has('midweek.student_init_call')
                    ? { eligible: true }
                    : { eligible: false, reason: 'Sem privilégio para Iniciando Conversas' };
            }
            if (onlyTitleNorm.includes('cultivando') || onlyTitleNorm.includes('revisita')) {
                return ext.has('midweek.student_return_visit')
                    ? { eligible: true }
                    : { eligible: false, reason: 'Sem privilégio para Cultivando o Interesse' };
            }
            if (onlyTitleNorm.includes('fazendo') || onlyTitleNorm.includes('estudo')) {
                return ext.has('midweek.student_bible_study')
                    ? { eligible: true }
                    : { eligible: false, reason: 'Sem privilégio para Fazendo Discípulos' };
            }
            // S-38-T §11: Explicando suas crenças (demonstração) espelha Fazendo Discípulos / demonstração
            if (onlyTitleNorm.includes('explicando')) {
                return ext.has('midweek.student_bible_study')
                    ? { eligible: true }
                    : { eligible: false, reason: 'Sem privilégio para Explicando Suas Crenças (Fazendo Discípulos)' };
            }
            return ext.has('midweek.student_init_call') ||
                ext.has('midweek.student_return_visit') ||
                ext.has('midweek.student_bible_study')
                ? { eligible: true }
                : { eligible: false, reason: 'Sem privilégio de Demonstração no Ministério' };
        }

        case EnumModalidade.DISCURSO_ESTUDANTE:
            return ext.has('midweek.student_talk')
                ? { eligible: true }
                : { eligible: false, reason: 'Não tem privilégio de dar discurso de estudante' };

        default:
            return { eligible: true };
    }
}

/**
 * Verifica se o publicador é Ancião ou Servo Ministerial
 */
export function isElderOrMS(publisher: Publisher): boolean {
    return publisher.condition === 'Ancião' ||
        publisher.condition === 'Anciao' ||
        publisher.condition === 'Servo Ministerial';
}

/**
 * Normaliza e verifica se uma condição é de Ancião
 */
export function isElderCondition(condition?: string | null): boolean {
    const c = (condition || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    return c === 'anciao';
}

/**
 * Normaliza e verifica se uma condição é de Servo Ministerial
 */
export function isMSCondition(condition?: string | null): boolean {
    const c = (condition || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    return c === 'servo ministerial';
}

/**
 * Verifica se a condição permite visualização/atribuição do privilégio de Presidir
 * (Restrito estritamente a Anciãos e Servos Ministeriais)
 */
export function canDisplayPresidePrivilege(condition?: string | null): boolean {
    return isElderCondition(condition) || isMSCondition(condition);
}

/**
 * Verifica se a condição permite visualização/atribuição da flag "Fazer partes de estudante"
 * (Restrito estritamente a Anciãos, para controle da garantia de seca de 13 semanas / Faixa 0)
 */
export function canDisplayElderStudentPartsPrivilege(condition?: string | null): boolean {
    return isElderCondition(condition);
}

/**
 * Solicita confirmação governada para alteração da flag "Presidir".
 * - Ancião: confirmação padrão.
 * - Servo Ministerial: confirmação com DUPLA ATENÇÃO (2 etapas obrigatórias ao habilitar).
 *
 * @param publisherName Nome do publicador
 * @param currentValue Valor atual de canPreside
 * @param condition Condição teocrática ('Ancião', 'Servo Ministerial', etc.)
 * @param confirmFn Injeção opcional de função de confirmação (padrão: window.confirm no browser)
 */
export function confirmPresidePrivilegeChange(
    publisherName: string,
    currentValue: boolean,
    condition?: string | null,
    confirmFn: (message: string) => boolean = (msg) => typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(msg) : true
): boolean {
    const nextValue = !currentValue;
    const actionText = nextValue ? 'habilitar' : 'desabilitar';
    const isSM = isMSCondition(condition);

    // Se for Servo Ministerial e estiver ATIVANDO o privilégio -> DUPLA ATENÇÃO (2 etapas)
    if (isSM && nextValue) {
        // Etapa 1: Alerta Teocrático de Excepcionalidade
        const step1 = confirmFn(
            `⚠️ ATENÇÃO TEOCRÁTICA RIGOROSA (Etapa 1 de 2):\n\n` +
            `O irmão "${publisherName}" é SERVO MINISTERIAL e não Ancião.\n\n` +
            `A designação de um Servo Ministerial para presidir a Reunião Vida e Ministério é uma circunstância EXCEPCIONAL que requer aprovação prévia do Corpo de Anciãos.\n\n` +
            `Confirma que este Servo Ministerial possui aprovação formal do Corpo de Anciãos para presidir a reunião?`
        );
        if (!step1) return false;

        // Etapa 2: Confirmação Operacional do Motor
        const step2 = confirmFn(
            `⚠️ CONFIRMAÇÃO FINAL DO MOTOR (Etapa 2 de 2):\n\n` +
            `Ao habilitar "Presidir", o motor automático incluirá "${publisherName}" na rotação de Presidência e poderá designá-lo como Presidente, bem como atribuir-lhe Oração Inicial e Elogios/Conselhos.\n\n` +
            `Tem certeza absoluta de que deseja conceder o privilégio de Presidência a este Servo Ministerial?`
        );
        return step2;
    }

    // Se for Servo Ministerial desativando ou Ancião (ativando ou desativando) -> Confirmação padrão
    const roleLabel = isSM ? 'Servo Ministerial' : 'Ancião';
    return confirmFn(
        `Deseja ${actionText} o privilégio de Presidir para o irmão "${publisherName}" (${roleLabel})?\n\n` +
        `Isso impactará a escala de Presidência da Reunião Meio de Semana no motor de designações.`
    );
}

/**
 * Verifica elegibilidade para partes de estudante
 * (Leitura, Demonstração, Discurso de Estudante)
 * Nota: Não-batizados PODEM participar se elegíveis
 */
function checkStudentPartEligibility(publisher: Publisher): EligibilityResult {
    // REMOVIDO: Restrição de batismo - não-batizados podem participar
    if (publisher.isHelperOnly) {
        return { eligible: false, reason: 'Marcado como "Só Ajudante"' };
    }
    if (publisher.ageGroup === 'Crianca') {
        return { eligible: false, reason: 'Criança não faz partes de estudante' };
    }
    // Precisa estar atuante (publicador ou estudante da Bíblia ativo)
    if (!publisher.isServing) {
        return { eligible: false, reason: 'Não está atuante' };
    }
    return { eligible: true };
}

/**
 * Verifica se pode ser ajudante em demonstrações
 * REGRA INEXORÁVEL (v4.0): Ajudante DEVE ser do mesmo sexo que o titular
 * - Irmã + Irmã = OK
 * - Irmão + Irmão = OK
 * - Irmão + Irmã = BLOQUEADO
 * - Irmã + Irmão = BLOQUEADO
 * - Titular não definido = BLOQUEADO (requer seleção manual)
 */
function canBeHelper(publisher: Publisher, context: EligibilityContext = {}): EligibilityResult {
    if (publisher.isNotQualified) {
        return { eligible: false, reason: 'Publicador desqualificado' };
    }
    if (publisher.requestedNoParticipation) {
        return { eligible: false, reason: 'Publicador pediu para não participar' };
    }

    // REGRA INEXORÁVEL: Se não sabemos o gênero do titular, NÃO PERMITIR seleção automática
    if (!context.titularGender) {
        return { eligible: false, reason: 'BLOQUEADO: Titular não definido - selecione o ajudante manualmente' };
    }

    // M-14 (BLINDAGEM DE MENORES / RESTRITOS A PAIS — canPairWithNonParent === false):
    // Aplicada ANTES dos bypasses de gênero para impedir qualquer pareamento fora de parentIds.
    if (context.titularCanPairWithNonParent === false) {
        if (!(context.titularParentIds || []).includes(publisher.id)) {
            return {
                eligible: false,
                reason: 'BLOQUEADO: Titular menor/restrito só pode parear com pais/responsáveis cadastrados',
            };
        }
    }

    if (publisher.canPairWithNonParent === false) {
        if (!context.titularPublisherId || !(publisher.parentIds || []).includes(context.titularPublisherId)) {
            return {
                eligible: false,
                reason: 'BLOQUEADO: Publicador menor/restrito só pode atuar com pais/responsáveis cadastrados',
            };
        }
    }

    // S-38-T (8/26) §7, §8, §10 e §11:
    // - Iniciando conversas (§7) e Explicando suas crenças demo (§11): permite cônjuge ou pai/filho de sexo oposto.
    // - Cultivando o interesse (§8) e Fazendo discípulos (§10): exige ajudante ESTRITAMENTE do mesmo sexo (km 5/97 p. 3).
    const familyRule = getOppositeSexFamilyHelperRule(context);

    if (familyRule.allowsOppositeSexFamily) {
        // BYPASS DE CÔNJUGE: Casais podem ser ajudantes um do outro independente de gênero (§7 e §11)
        if (context.titularPublisherId &&
            (publisher.spouseId === context.titularPublisherId || publisher.id === context.titularSpouseId)) {
            return { eligible: true };
        }

        // BYPASS PAI/FILHO: Pais podem ser ajudantes de seus filhos (e vice-versa) independente de gênero (§7 e §11)
        if (
            context.titularParentIds?.includes(publisher.id) ||
            context.titularChildIds?.includes(publisher.id) ||
            (context.titularPublisherId && (publisher.parentIds || []).includes(context.titularPublisherId))
        ) {
            return { eligible: true };
        }
    }

    // REGRA INEXORÁVEL: Ajudante DEVE ser do mesmo sexo que o titular
    if (publisher.gender !== context.titularGender) {
        if (!familyRule.allowsOppositeSexFamily && familyRule.strictSameSexReason) {
            return {
                eligible: false,
                reason: `BLOQUEADO: ${familyRule.strictSameSexReason}`,
            };
        }
        const publisherGenderLabel = publisher.gender === 'brother' ? 'Irmão' : 'Irmã';
        const titularGenderLabel = context.titularGender === 'brother' ? 'irmão' : 'irmã';
        return {
            eligible: false,
            reason: `BLOQUEADO: ${publisherGenderLabel} não pode ser ajudante de ${titularGenderLabel}`
        };
    }

    // Ajudantes podem ser qualquer pessoa qualificada do mesmo sexo
    return { eligible: true };
}

/**
 * Mapeia TipoParte para Modalidade
 */
function mapTipoParteToModalidade(tipoParte: TipoParte): Modalidade {
    switch (tipoParte) {
        case EnumTipoParte.PRESIDENTE:
        case EnumTipoParte.COMENTARIOS_INICIAIS:
        case EnumTipoParte.COMENTARIOS_FINAIS:
            return EnumModalidade.PRESIDENCIA;

        case EnumTipoParte.CANTICO_INICIAL:
        case EnumTipoParte.CANTICO_MEIO:
        case EnumTipoParte.CANTICO_FINAL:
            return EnumModalidade.CANTICO;

        case EnumTipoParte.ORACAO_INICIAL:
        case EnumTipoParte.ORACAO_FINAL:
            return EnumModalidade.ORACAO;

        case EnumTipoParte.DISCURSO_TESOUROS:
        case EnumTipoParte.JOIAS_ESPIRITUAIS:
        case EnumTipoParte.PARTE_VIDA_CRISTA:
            return EnumModalidade.DISCURSO_ENSINO;

        case EnumTipoParte.PARTE_ESTUDANTE:
            return EnumModalidade.DEMONSTRACAO; // Default, pode variar

        case EnumTipoParte.ELOGIOS_CONSELHOS:
            return EnumModalidade.ACONSELHAMENTO;

        case EnumTipoParte.DIRIGENTE_EBC:
            return EnumModalidade.DIRIGENTE_EBC;

        case EnumTipoParte.LEITOR_EBC:
            return EnumModalidade.LEITOR_EBC;

        case EnumTipoParte.NECESSIDADES_LOCAIS:
            return EnumModalidade.NECESSIDADES_LOCAIS;

        default:
            return EnumModalidade.PRESIDENCIA;
    }
}

/**
 * Mapeamento de Modalidade para TipoParte compatíveis
 */
export function getCompatiblePartTypes(modalidade: Modalidade): TipoParte[] {
    switch (modalidade) {
        case EnumModalidade.PRESIDENCIA:
            return [EnumTipoParte.PRESIDENTE, EnumTipoParte.COMENTARIOS_INICIAIS, EnumTipoParte.COMENTARIOS_FINAIS];
        case EnumModalidade.ORACAO:
            return [EnumTipoParte.ORACAO_INICIAL, EnumTipoParte.ORACAO_FINAL];
        case EnumModalidade.DISCURSO_ENSINO:
            return [EnumTipoParte.DISCURSO_TESOUROS, EnumTipoParte.JOIAS_ESPIRITUAIS, EnumTipoParte.PARTE_VIDA_CRISTA];
        case EnumModalidade.LEITURA_ESTUDANTE:
        case EnumModalidade.DEMONSTRACAO:
        case EnumModalidade.DISCURSO_ESTUDANTE:
            return [EnumTipoParte.PARTE_ESTUDANTE];
        case EnumModalidade.ACONSELHAMENTO:
            return [EnumTipoParte.ELOGIOS_CONSELHOS];
        case EnumModalidade.DIRIGENTE_EBC:
            return [EnumTipoParte.DIRIGENTE_EBC];
        case EnumModalidade.LEITOR_EBC:
            return [EnumTipoParte.LEITOR_EBC];
        case EnumModalidade.NECESSIDADES_LOCAIS:
            return [EnumTipoParte.NECESSIDADES_LOCAIS];
        default:
            return [];
    }
}

/**
 * Estatísticas de elegibilidade para um grupo de publicadores
 */
export function getEligibilityStats(publishers: Publisher[]): Record<string, number> {
    const serving = publishers.filter(p => p.isServing);
    const eligible = serving.filter(p => !p.isNotQualified && !p.requestedNoParticipation);

    return {
        total: publishers.length,
        serving: serving.length,
        eligible: eligible.length,
        canPreside: eligible.filter(p => p.privileges.canPreside).length,
        canPray: eligible.filter(p => p.privileges.canPray).length,
        canGiveTalks: eligible.filter(p => p.privileges.canGiveTalks).length,
        canConductCBS: eligible.filter(p => p.privileges.canConductCBS).length,
        canReadCBS: eligible.filter(p => p.privileges.canReadCBS).length,
        canDoStudentParts: eligible.filter(p => checkStudentPartEligibility(p).eligible).length,
        canBeHelper: eligible.filter(p => canBeHelper(p).eligible).length,
        eldersAndMS: eligible.filter(p => isElderOrMS(p)).length,
        brothers: eligible.filter(p => p.gender === 'brother').length,
        sisters: eligible.filter(p => p.gender === 'sister').length,
    };
}

// ===== FUNÇÕES v8.0 =====

/**
 * Ordena publicadores elegíveis priorizando irmãs para demonstrações.
 * v8.0: Demonstrações devem priorizar irmãs (sexo feminino).
 * 
 * @param publishers Lista de publicadores elegíveis
 * @param modalidade Modalidade da parte
 * @returns Lista ordenada (irmãs primeiro para demonstrações)
 */
export function prioritizeForDemonstration(
    publishers: Publisher[],
    modalidade: string
): Publisher[] {
    // Se não é demonstração, retorna sem alteração
    if (modalidade !== EnumModalidade.DEMONSTRACAO) {
        return publishers;
    }

    // Priorizar irmãs: colocá-las no início da lista
    const sisters = publishers.filter(p => p.gender === 'sister');
    const brothers = publishers.filter(p => p.gender === 'brother');

    return [...sisters, ...brothers];
}

/**
 * Obtém publicadores elegíveis ordenados por prioridade v8.0.
 * Combina elegibilidade + priorização de irmãs para demonstrações.
 */
export function getEligiblePublishersSorted(
    publishers: Publisher[],
    modalidade: Modalidade,
    funcao: Funcao = EnumFuncao.TITULAR,
    context: EligibilityContext = {}
): Publisher[] {
    const eligible = publishers.filter(p =>
        isEligibleForModality(p, modalidade, funcao, context)
    );

    return prioritizeForDemonstration(eligible, modalidade);
}

/**
 * Regra temporária (1-shot) pós-pedido de inversão Titular → Ajudante em demonstração FSM:
 * - Dispara imediatamente ao pedido do Titular (independentemente de aceite ou recusa do parceiro).
 * - Aplica-se exclusivamente a Demonstrações (que exigem parceiro) em semanas posteriores a `sourceWeekId`.
 * - Retorna `true` enquanto o publicador ainda NÃO tiver 1 participação viva (não REJECTED) como
 *   Ajudante de Demonstração em semana posterior a `sourceWeekId` (excluindo a própria `targetWeekId`).
 * - Assim que essa 1 demonstração como Ajudante existir no histórico, retorna `false` (volta ao normal).
 */
export function isFsmNextAsHelperOncePending(
    publisher: Publisher,
    targetWeekId: string | undefined,
    history: HistoryRecord[],
    knownNames?: ReadonlySet<string>
): boolean {
    const marker = publisher.fsmNextAsHelperOnce;
    if (!marker || !marker.active || !marker.sourceWeekId) return false;
    if (!targetWeekId || targetWeekId <= marker.sourceWeekId) return false;

    const pubId = String(publisher.id || '').trim();
    const fallbackKey = normalizePublisherLookupKey(publisher.name);

    for (const rec of history) {
        if (!rec) continue;
        if (rec.status === 'REJECTED') continue;
        if (rec.funcao !== 'Ajudante') continue;

        const recWeekId = rec.weekId || (rec.date ? rec.date.slice(0, 10) : '');
        if (!recWeekId || recWeekId <= marker.sourceWeekId) continue;
        if (recWeekId === targetWeekId) continue;

        const recPubId = String(rec.resolvedPublisherId || '').trim();
        let belongs = false;
        if (pubId && recPubId) {
            belongs = recPubId === pubId;
        } else {
            const recNameKey = normalizePublisherLookupKey(rec.resolvedPublisherName || rec.rawPublisherName);
            if (recNameKey) {
                belongs = knownNames && knownNames.size > 0
                    ? knownNames.has(recNameKey)
                    : (Boolean(fallbackKey) && recNameKey === fallbackKey);
            }
        }
        if (!belongs) continue;

        const rawMod = (rec.modalidade || '').trim();
        let effectiveRecMod: Modalidade;
        if (rawMod) {
            effectiveRecMod = resolveEffectiveModalidadeForS38(rawMod as Modalidade, {
                secao: rec.section,
                partTitle: rec.tituloParte || rec.tipoParte,
                partDescription: rec.descricaoParte,
                partDetails: rec.detalhesParte,
            }).modalidade;
        } else {
            const hint = normalizeText(`${rec.tipoParte || ''} ${rec.tituloParte || ''} ${rec.section || ''}`);
            const isDemoHint =
                hint.includes('iniciando') ||
                hint.includes('cultivando') ||
                hint.includes('revisita') ||
                hint.includes('fazendo disc') ||
                hint.includes('estudo biblico') ||
                hint.includes('explicando') ||
                hint.includes('demonstrac');
            effectiveRecMod = isDemoHint
                ? resolveEffectiveModalidadeForS38(EnumModalidade.DEMONSTRACAO, {
                    secao: rec.section,
                    partTitle: rec.tituloParte || rec.tipoParte,
                    partDescription: rec.descricaoParte,
                    partDetails: rec.detalhesParte,
                }).modalidade
                : EnumModalidade.DISCURSO_ENSINO;
        }

        if (effectiveRecMod === EnumModalidade.DEMONSTRACAO) {
            return false;
        }
    }

    return true;
}
