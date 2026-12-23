/**
 * L1.5 Semantic Matcher — Classificador Semântico Local Ubíquo (Live-Safe Free · $0)
 *
 * Opera 100% no cliente/Edge sem rede, sem download de pesos pesados e a custo $0.
 * Indexa automaticamente TODAS as intenções do catálogo fechado (`CONVERSA_INTENTS`),
 * combinando:
 * - Normalização pt-BR, stopwords, stemming leve e expansão de sinônimos teocráticos;
 * - Ponderação TF-IDF / sobreposição de tokens com tolerância a erros de digitação (Levenshtein <= 1);
 * - Bônus de bigramas e âncoras de formulários/códigos (S-140, S-89, S-88, S-13, S-10, S-4, S-1, .ics, 5W);
 * - Guardas Live-Safe: nunca inventa `intentId` fora do catálogo, nunca dispara ações de alto risco
 *   sem gramática L0 ou L2 estrito, e exige confiança + margem clara sobre o 2º candidato.
 */

import {
  CONVERSA_INTENTS,
  type ConversaIntentId,
  type IntentContract,
} from '../intentCatalog';
import type { ParsedSlots } from './l0Grammar';

export interface L15SemanticMatchResult {
  intentId: ConversaIntentId | null;
  confidence: number;
  margin: number;
  runnerUpIntentId: ConversaIntentId | null;
  slots: ParsedSlots;
  rawText: string;
}

const PT_STOPWORDS = new Set([
  'o', 'a', 'os', 'as', 'um', 'uma', 'uns', 'umas',
  'de', 'do', 'da', 'dos', 'das', 'em', 'no', 'na', 'nos', 'nas',
  'por', 'para', 'pra', 'pro', 'com', 'sem', 'sob', 'sobre',
  'e', 'ou', 'que', 'qual', 'quais', 'como', 'quando', 'onde', 'quem',
  'eu', 'me', 'meu', 'minha', 'meus', 'minhas', 'te', 'se', 'nosso', 'nossa',
  'voce', 'ele', 'ela', 'eles', 'elas', 'isso', 'isto', 'esse', 'essa', 'este', 'esta',
  'esta', 'estao', 'estou', 'sou', 'sao', 'foi', 'ser', 'ter', 'tem', 'tenho', 'tiver',
  'pode', 'poderia', 'posso', 'quero', 'queria', 'gostaria', 'preciso', 'precisa',
  'favor', 'porfavor', 'oi', 'ola', 'bom', 'boa', 'dia', 'tarde', 'noite',
  'aqui', 'ali', 'la', 'ja', 'ainda', 'muito', 'mais', 'menos', 'todo', 'toda', 'todos', 'todas',
  'algum', 'alguma', 'alguns', 'algumas', 'novo', 'nova', 'novos', 'novas', 'agora', 'vai', 'vao',
  'neste', 'nesta', 'nesse', 'nessa', 'este', 'esta', 'proximo', 'proxima', 'proximos', 'proximas',
  'ver', 'veja', 'mostra', 'mostre', 'mostrar', 'abrir', 'abre', 'diga', 'fala', 'fale', 'diz',
  'saber', 'consultar', 'consulta', 'checar', 'conferir', 'olhar', 'exibir',
]);

/**
 * Sinônimos naturais em pt-BR mapeados para conceitos canônicos do catálogo.
 */
const SYNONYM_MAP: Readonly<Record<string, readonly string[]>> = {
  carrinho: ['testemunho', 'publico', 'ponto'],
  carrinhos: ['testemunho', 'publico', 'ponto'],
  folhinha: ['s89', 'cartao', 'designacao'],
  folha: ['s89', 's140'],
  pauta: ['s140', 'programacao'],
  mural: ['anuncio', 'quadro'],
  aviso: ['anuncio', 'quadro'],
  avisos: ['anuncio', 'quadro'],
  recado: ['anuncio', 'quadro'],
  recados: ['anuncio', 'quadro'],
  som: ['audio', 'apoio'],
  microfone: ['indicador', 'apoio'],
  microfones: ['indicador', 'apoio'],
  zoom: ['online', 'assistencia', 's88'],
  presencial: ['assistencia', 's88'],
  presenciais: ['assistencia', 's88'],
  presentes: ['assistencia', 's88'],
  assembleia: ['evento', 'especial'],
  congresso: ['evento', 'especial'],
  visita: ['evento', 'especial'],
  viajar: ['ausencia', 'viagem'],
  viagem: ['ausencia'],
  ferias: ['ausencia'],
  ausentar: ['ausencia'],
  indisponivel: ['ausencia', 'recusar'],
  mapa: ['territorio'],
  mapas: ['territorio'],
  quadra: ['territorio'],
  quadras: ['territorio'],
  calendario: ['agenda', 'ics'],
  baixar: ['exportar', 'ics'],
  download: ['exportar', 'ics'],
  google: ['agenda', 'ics'],
  esposa: ['familia', 'delegacao'],
  marido: ['familia', 'delegacao'],
  conjuge: ['familia', 'delegacao'],
  filho: ['familia', 'delegacao'],
  filha: ['familia', 'delegacao'],
  familiares: ['familia', 'delegacao'],
  representar: ['familia', 'delegacao'],
  delegar: ['familia', 'delegacao'],
  delegacao: ['familia', 'delegacao'],
  delegacoes: ['familia', 'delegacao'],
  gasto: ['finops', 'custo', 'ia'],
  gastos: ['finops', 'custo', 'ia'],
  orcamento: ['finops', 'custo', 'ia'],
  palestrante: ['orador', 'discurso', 'publico'],
  palestrantes: ['orador', 'discurso', 'publico'],
  horario: ['horarios', 'reuniao', 'congregacao'],
  horarios: ['horario', 'reuniao', 'congregacao'],
  endereco: ['dados', 'congregacao'],
  historico: ['timeline', 'log', 'ultima'],
  mensagens: ['mensagem', 'timeline'],
  whatsapp: ['mensagem', 'timeline'],
  pendente: ['pendencia', 'vaga', 'falta'],
  pendentes: ['pendencia', 'vaga', 'falta'],
  atrasado: ['falta', 'relatorio', 's4'],
  atrasados: ['falta', 'relatorio', 's4'],
  entregou: ['falta', 'relatorio', 's4'],
  preguei: ['relatorio', 's4', 'campo'],
  horas: ['relatorio', 's4', 'campo'],
  estudos: ['relatorio', 's4', 'campo'],
  pioneiro: ['relatorio', 's4', 'campo'],
};

const FORM_CODE_ANCHORS = ['s140', 's89', 's88', 's13', 's10', 's4', 's1', 's38', 'ics', '5w', 'finops'] as const;

/**
 * Normaliza frase pt-BR preservando códigos oficiais (ex.: "S-140" -> "s140", ".ics" -> "ics").
 */
export function normalizeForSemanticMatch(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\bs[-\s]?(140|89|88|38|13|10|4|1)\b/g, 's$1')
    .replace(/\ba\s*\/\s*v\b/g, 'audio video')
    .replace(/\.ics\b/g, ' ics ')
    .replace(/\b5\s*w'?s?\b/g, '5w')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function lightStemPt(token: string): string {
  if (token.length <= 3 || /^s\d+$/.test(token) || token === '5w' || token === 'ics') {
    return token;
  }
  if (token.endsWith('coes') && token.length > 6) return `${token.slice(0, -4)}c`;
  if (token.endsWith('cao') && token.length > 5) return `${token.slice(0, -3)}c`;
  if (token.endsWith('oes') && token.length > 5) return `${token.slice(0, -3)}o`;
  if (token.endsWith('amentos') && token.length > 8) return token.slice(0, -5);
  if (token.endsWith('amento') && token.length > 7) return token.slice(0, -4);
  if (token.endsWith('ando') || token.endsWith('endo') || token.endsWith('indo')) {
    return token.length > 6 ? token.slice(0, -4) : token;
  }
  if (token.endsWith('eis') && token.length > 5) return `${token.slice(0, -3)}el`;
  if (token.endsWith('es') && token.length > 5 && !token.endsWith('mes')) {
    return token.slice(0, -2);
  }
  if (token.endsWith('s') && token.length > 4 && !token.endsWith('ss')) {
    return token.slice(0, -1);
  }
  return token;
}

function tokenizeSemantic(raw: string, expandSynonyms: boolean): string[] {
  const norm = normalizeForSemanticMatch(raw);
  if (!norm) return [];
  const rawTokens = norm.split(' ').filter(Boolean);
  const out: string[] = [];

  for (const tok of rawTokens) {
    if (PT_STOPWORDS.has(tok)) continue;
    if (/^\d+$/.test(tok) && tok.length <= 2) continue; // ignora números soltos de dia/opção
    const stemmed = lightStemPt(tok);
    out.push(stemmed);

    if (expandSynonyms) {
      const syns = SYNONYM_MAP[tok] || SYNONYM_MAP[stemmed];
      if (syns) {
        for (const syn of syns) {
          out.push(lightStemPt(syn));
        }
      }
    }
  }
  return Array.from(new Set(out));
}

function buildBigrams(tokens: readonly string[]): Set<string> {
  const set = new Set<string>();
  for (let i = 0; i + 1 < tokens.length; i++) {
    set.add(`${tokens[i]}_${tokens[i + 1]}`);
  }
  return set;
}

function isWithinEditDistanceOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 5 || b.length < 5) return false;
  if (Math.abs(a.length - b.length) > 1) return false;

  let i = 0;
  let j = 0;
  let diffs = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else {
      diffs++;
      if (diffs > 1) return false;
      if (a.length > b.length) i++;
      else if (b.length > a.length) j++;
      else {
        i++;
        j++;
      }
    }
  }
  if (i < a.length || j < b.length) diffs++;
  return diffs <= 1;
}

interface IndexedIntent {
  contract: IntentContract;
  phraseTokenSets: ReadonlyArray<{ tokens: string[]; bigrams: Set<string> }>;
  allTokens: Set<string>;
  anchors: Set<string>;
}

let cachedIndex: {
  intents: IndexedIntent[];
  idf: Map<string, number>;
} | null = null;

function getSemanticIndex() {
  if (cachedIndex) return cachedIndex;

  const docFreq = new Map<string, number>();
  const indexed: IndexedIntent[] = [];

  for (const contract of CONVERSA_INTENTS) {
    // Nunca classificar resposta de desambiguação ("sim"/"não"/"1") por similaridade fuzzy
    if (contract.intentId === 'clarify-ambiguity') continue;

    const corpusPhrases = [contract.title, ...contract.examplePhrases];
    const phraseTokenSets = corpusPhrases.map((phrase) => {
      const tokens = tokenizeSemantic(phrase, false);
      return { tokens, bigrams: buildBigrams(tokens) };
    });

    const allTokens = new Set<string>();
    const anchors = new Set<string>();

    for (const p of phraseTokenSets) {
      for (const tok of p.tokens) {
        allTokens.add(tok);
        if ((FORM_CODE_ANCHORS as readonly string[]).includes(tok)) {
          anchors.add(tok);
        }
      }
    }

    for (const tok of allTokens) {
      docFreq.set(tok, (docFreq.get(tok) || 0) + 1);
    }

    indexed.push({ contract, phraseTokenSets, allTokens, anchors });
  }

  const totalDocs = Math.max(1, indexed.length);
  const idf = new Map<string, number>();
  for (const [tok, df] of docFreq.entries()) {
    idf.set(tok, Math.log((totalDocs + 1) / (df + 1)) + 1);
  }

  cachedIndex = { intents: indexed, idf };
  return cachedIndex;
}

function tokenWeight(tok: string, idf: Map<string, number>): number {
  return idf.get(tok) ?? 1.5;
}

function expandSingleToken(tok: string): string[] {
  const stemmed = lightStemPt(tok);
  const syns = SYNONYM_MAP[tok] || SYNONYM_MAP[stemmed];
  if (!syns) return [stemmed];
  return Array.from(new Set([stemmed, ...syns.map((s) => lightStemPt(s))]));
}

function tokenMatchesTarget(candidateForms: readonly string[], targetTokens: readonly string[]): number {
  if (candidateForms.length === 0) return 0;
  // Match exato no radical original do usuário vale 1.0; via sinônimo vale 0.88 (evita falso empate com sinônimos)
  const [originalStem, ...synonymStems] = candidateForms;
  if (targetTokens.includes(originalStem)) return 1.0;
  if (targetTokens.some((tt) => isWithinEditDistanceOne(originalStem, tt))) return 0.9;
  for (const sf of synonymStems) {
    if (targetTokens.includes(sf)) return 0.86;
  }
  return 0;
}

function scorePhraseSimilarity(
  queryBaseTokens: readonly string[],
  queryTokenGroups: readonly string[][],
  queryExpandedFlat: readonly string[],
  queryBigrams: Set<string>,
  phraseTokens: readonly string[],
  phraseBigrams: Set<string>,
  idf: Map<string, number>
): number {
  if (queryBaseTokens.length === 0 || phraseTokens.length === 0) return 0;

  // Precisão avaliada sobre os tokens ORIGINAIS do usuário (sinônimos ajudam a casar sem diluir precisão)
  let matchedQueryWeight = 0;
  let totalQueryWeight = 0;
  for (let i = 0; i < queryBaseTokens.length; i++) {
    const forms = queryTokenGroups[i];
    const w = Math.max(...forms.map((f) => tokenWeight(f, idf)));
    totalQueryWeight += w;
    const hitScore = tokenMatchesTarget(forms, phraseTokens);
    if (hitScore > 0) {
      matchedQueryWeight += w * hitScore;
    }
  }

  // Recall avaliado sobre a frase canônica do catálogo usando o conjunto expandido do usuário
  let matchedPhraseWeight = 0;
  let totalPhraseWeight = 0;
  for (const pt of phraseTokens) {
    const w = tokenWeight(pt, idf);
    totalPhraseWeight += w;
    if (queryExpandedFlat.includes(pt)) {
      matchedPhraseWeight += w;
    } else if (queryExpandedFlat.some((qt) => isWithinEditDistanceOne(qt, pt))) {
      matchedPhraseWeight += w * 0.85;
    }
  }

  const precision = totalQueryWeight > 0 ? matchedQueryWeight / totalQueryWeight : 0;
  const recall = totalPhraseWeight > 0 ? matchedPhraseWeight / totalPhraseWeight : 0;
  if (precision === 0 || recall === 0) return 0;

  // F1 ponderado
  let f1 = (2 * precision * recall) / (precision + recall);

  // Bônus por bigrama coincidente
  if (queryBigrams.size > 0 && phraseBigrams.size > 0) {
    let bigramHits = 0;
    for (const bg of queryBigrams) {
      if (phraseBigrams.has(bg)) bigramHits++;
    }
    if (bigramHits > 0) {
      f1 = Math.min(0.95, f1 + Math.min(0.14, bigramHits * 0.08));
    }
  }

  return f1;
}

/**
 * Classifica uma frase natural contra todas as intenções de `CONVERSA_INTENTS`
 * com guardas Live-Safe (custo $0, sem rede).
 */
export function matchSemanticL15(
  rawText: string,
  extractedSlots: ParsedSlots = {}
): L15SemanticMatchResult {
  const norm = normalizeForSemanticMatch(rawText);
  const rawTokens = norm
    ? norm
        .split(' ')
        .filter((tok) => Boolean(tok) && !PT_STOPWORDS.has(tok) && !(/^\d+$/.test(tok) && tok.length <= 2))
    : [];
  const queryBaseTokens = Array.from(new Set(rawTokens.map((t) => lightStemPt(t))));
  const queryTokenGroups = queryBaseTokens.map((t) => expandSingleToken(t));
  const queryExpandedTokens = Array.from(new Set(queryTokenGroups.flat()));

  if (queryBaseTokens.length < 2) {
    // Exceção: códigos oficiais explícitos únicos (ex.: "s140", "s88", "s13", "finops")
    const hasAnchor = queryBaseTokens.some((t) => (FORM_CODE_ANCHORS as readonly string[]).includes(t));
    if (!hasAnchor) {
      return {
        intentId: null,
        confidence: 0,
        margin: 0,
        runnerUpIntentId: null,
        slots: extractedSlots,
        rawText,
      };
    }
  }

  const { intents, idf } = getSemanticIndex();
  const queryBaseBigrams = buildBigrams(queryBaseTokens);
  const queryAnchors = new Set(
    queryExpandedTokens.filter((t) => (FORM_CODE_ANCHORS as readonly string[]).includes(t))
  );

  const scored: Array<{ contract: IntentContract; score: number }> = [];

  for (const item of intents) {
    // Guarda Live-Safe: ações de alto risco (limpar semana, governança de UI) nunca por fuzzy L1.5
    if (item.contract.risk === 'high') continue;

    let bestPhraseScore = 0;
    for (const phrase of item.phraseTokenSets) {
      const s = scorePhraseSimilarity(
        queryBaseTokens,
        queryTokenGroups,
        queryExpandedTokens,
        queryBaseBigrams,
        phrase.tokens,
        phrase.bigrams,
        idf
      );
      if (s > bestPhraseScore) bestPhraseScore = s;
    }

    // Cobertura combinada no vocabulário completo da intenção (quando usuário mescla termos de 2 exemplos)
    const allIntentTokens = Array.from(item.allTokens);
    const unionPrecision = (() => {
      let matched = 0;
      let total = 0;
      for (let i = 0; i < queryBaseTokens.length; i++) {
        const forms = queryTokenGroups[i];
        const w = Math.max(...forms.map((f) => tokenWeight(f, idf)));
        total += w;
        matched += w * tokenMatchesTarget(forms, allIntentTokens);
      }
      return total > 0 ? matched / total : 0;
    })();
    if (unionPrecision >= 0.78 && bestPhraseScore >= 0.45) {
      bestPhraseScore = Math.max(bestPhraseScore, Math.min(0.88, unionPrecision * 0.92));
    }

    // Penaliza se o usuário citou explicitamente um código oficial que pertence a outro documento
    if (queryAnchors.size > 0) {
      let anchorMatch = false;
      for (const qa of queryAnchors) {
        if (item.anchors.has(qa)) anchorMatch = true;
      }
      if (anchorMatch) {
        bestPhraseScore = Math.min(0.95, bestPhraseScore + 0.1);
      } else if (item.anchors.size > 0) {
        bestPhraseScore *= 0.45;
      }
    }

    // Desempate leve (+0.03) em favor de intenções específicas plugadas ao Portão DAV
    if (bestPhraseScore > 0 && item.contract.atomicActionId) {
      bestPhraseScore = Math.min(0.95, bestPhraseScore + 0.03);
    }

    if (bestPhraseScore > 0) {
      scored.push({ contract: item.contract, score: bestPhraseScore });
    }
  }

  if (scored.length === 0) {
    return {
      intentId: null,
      confidence: 0,
      margin: 0,
      runnerUpIntentId: null,
      slots: extractedSlots,
      rawText,
    };
  }

  scored.sort((a, b) => {
    const diff = b.score - a.score;
    if (Math.abs(diff) > 0.005) return diff;
    const aDav = a.contract.atomicActionId ? 1 : 0;
    const bDav = b.contract.atomicActionId ? 1 : 0;
    return bDav - aDav;
  });
  const top = scored[0];
  const second = scored[1];
  const margin = top.score - (second?.score ?? 0);

  const isWriteAction = top.contract.category === 'action';
  const minConfidence = isWriteAction ? 0.84 : 0.72;
  const minMargin = isWriteAction ? 0.12 : 0.07;

  const passesConfidence = top.score >= minConfidence;
  const passesMargin = margin >= minMargin || (!isWriteAction && top.score >= 0.86);

  if (passesConfidence && passesMargin) {
    return {
      intentId: top.contract.intentId as ConversaIntentId,
      confidence: Number(top.score.toFixed(3)),
      margin: Number(margin.toFixed(3)),
      runnerUpIntentId: (second?.contract.intentId as ConversaIntentId) || null,
      slots: extractedSlots,
      rawText,
    };
  }

  return {
    intentId: null,
    confidence: Number(top.score.toFixed(3)),
    margin: Number(margin.toFixed(3)),
    runnerUpIntentId: (second?.contract.intentId as ConversaIntentId) || null,
    slots: extractedSlots,
    rawText,
  };
}
