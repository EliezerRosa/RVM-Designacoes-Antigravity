/**
 * L0 Grammar — Parser Determinístico pt-BR (Custo 0, Determinismo Total)
 *
 * Reconhece intenções, datas relativas/absolutas, tipos de partes, formulários S-n
 * e entidades a partir de padrões gramaticais rígidos e dicionários semânticos.
 */

import type { ConversaIntentId } from '../intentCatalog';

export interface ParsedSlots {
  personName?: string;
  weekId?: string;
  month?: string;
  partType?: string;
  startDate?: string;
  endDate?: string;
  targetDate?: string;
  reason?: string;
  section?: string;
  ruleName?: string;
  ruleId?: string;
  choiceIndex?: number;
  confirmation?: 'yes' | 'no';
  filter?: string;
  newAssignee?: string;
  currentAssignee?: string;
  fieldGroupName?: string;
  uiShell?: string;
  grant?: boolean;
  territoryNumber?: string;
  tense?: 'past' | 'present' | 'future';
  voiceCommand?:
    | 'pause-all'
    | 'resume-all'
    | 'pause-speaking'
    | 'pause-listening'
    | 'resume-speaking'
    | 'resume-listening';
}

export interface L0ParseResult {
  intentId: ConversaIntentId | null;
  slots: ParsedSlots;
  confidence: number;
  resolvedBy: 'l0-grammar';
  rawText: string;
}

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remove acentos
    .replace(/[^\w\s\-/]/g, ' ') // remove pontuação exceto hífen e barra
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Mapeamento de tipos canônicos de partes
 */
const PART_PATTERNS: Array<{ pattern: RegExp; partType: string }> = [
  { pattern: /\b(leitura(\s+da\s+biblia)?)\b/, partType: 'bible_reading' },
  { pattern: /\b(joias(\s+espirituais)?)\b/, partType: 'spiritual_gems' },
  { pattern: /\b(tesouros(\s+da\s+palavra)?)\b/, partType: 'treasures_talk' },
  { pattern: /\b(iniciando\s+conversas?)\b/, partType: 'starting_conversations' },
  { pattern: /\b(cultivando(\s+o)?\s+interesse)\b/, partType: 'following_up' },
  { pattern: /\b(fazendo\s+discipulos?)\b/, partType: 'making_disciples' },
  { pattern: /\b(explicando\s+crencas?)\b/, partType: 'explaining_beliefs' },
  { pattern: /\b(demonstracao|demonstracoes)\b/, partType: 'student_demo' },
  { pattern: /\b(discurso\s+de\s+estudante|discurso\s+estudante)\b/, partType: 'student_talk' },
  { pattern: /\b(nossa\s+vida\s+crista|vida\s+crista)\b/, partType: 'living_part' },
  { pattern: /\b(necessidades\s+locais)\b/, partType: 'local_needs' },
  { pattern: /\b(estudo\s+biblico(\s+de\s+congregacao)?|ebc)\b/, partType: 'cbs' },
  { pattern: /\b(leitor(\s+do\s+ebc)?)\b/, partType: 'cbs_reader' },
  { pattern: /\b(leitor\s+de\s+a\s+sentinela|leitor\s+sentinela)\b/, partType: 'watchtower_reader' },
  { pattern: /\b(dirigente\s+de\s+a\s+sentinela|dirigente\s+sentinela)\b/, partType: 'watchtower_conductor' },
  { pattern: /\b(presidente|presidencia|presidiu|presidir|presidira)\b/, partType: 'chairman' },
  { pattern: /\b(oracao(\s+inicial|\s+final)?|orou|orara|orar)\b/, partType: 'prayer' },
  { pattern: /\b(indicador|indicadores)\b/, partType: 'attendant' },
  { pattern: /\b(audio|video|a\/v|microfone|som)\b/, partType: 'av_audio' },
  { pattern: /\b(ajudante|morador|fazer\s+par|companheir[ao])\b/, partType: 'ajudante' },
];

/**
 * Detecta tempo verbal / orientação temporal na frase (passado, presente, futuro)
 */
export function extractTemporalSense(norm: string): 'past' | 'present' | 'future' | undefined {
  if (
    /\b(futur[ao]s?|proxim[ao]s?|semana\s+que\s+vem|mes\s+que\s+vem|amanha|daqui\s+a|farei|fara|vou\s+fazer|vai\s+fazer|terei|tera|presidira)\b/.test(
      norm
    )
  ) {
    return 'future';
  }
  if (
    /\b(passad[ao]s?|anterior(?:es)?|ontem|anteontem|retrasad[ao]|ultima\s+(?:semana|reuniao|vez|parte)|reuniao\s+passada|ja\s+(?:fiz|fez|participei|participou|apresentei|apresentou)|historico|fiz|fez|fizeram|presidiu|leu|orou|dirigiu|teve\s+na\s+reuniao)\b/.test(
      norm
    )
  ) {
    return 'past';
  }
  if (
    /\b(hoje|agora|neste\s+momento|esta\s+semana|essa\s+semana|semana\s+atual|nesta\s+reuniao|reuniao\s+de\s+hoje|este\s+mes|mes\s+atual|desta\s+semana|nesta\s+semana)\b/.test(
      norm
    )
  ) {
    return 'present';
  }
  return undefined;
}

/**
 * Detecta comandos de controle de voz / áudio (pausar ou retomar falar/ouvir)
 */
export function extractVoiceControlCommand(
  norm: string
): ParsedSlots['voiceCommand'] | undefined {
  if (
    /\b(pausar\s+(?:a\s+)?voz|parar\s+(?:a\s+)?voz|desativar\s+(?:a\s+)?voz|desligar\s+(?:a\s+)?voz|modo\s+texto|apenas\s+texto|so\s+texto|somente\s+texto|parar\s+de\s+ouvir\s+e\s+falar|pausar\s+ouvir\s+e\s+falar|silenciar\s+tudo|ficar\s+em\s+silencio|modo\s+silencioso)\b/.test(
      norm
    )
  ) {
    return 'pause-all';
  }
  if (
    /\b(pausar\s+(?:de\s+)?ouvir|parar\s+de\s+ouvir|parar\s+escuta|pausar\s+escuta|desligar\s+(?:o\s+)?microfone|desativar\s+(?:o\s+)?microfone|pausar\s+(?:o\s+)?microfone|nao\s+me\s+ouca)\b/.test(
      norm
    )
  ) {
    return 'pause-listening';
  }
  if (
    /\b(pausar\s+(?:a\s+)?fala|pausar\s+falar|parar\s+de\s+falar|nao\s+fale|silenciar\s+(?:a\s+)?voz|sem\s+audio|mutar\s+(?:a\s+)?voz|tirar\s+(?:a\s+)?voz)\b/.test(
      norm
    )
  ) {
    return 'pause-speaking';
  }
  if (
    /\b(ativar\s+(?:a\s+)?voz|ligar\s+(?:a\s+)?voz|modo\s+voz|voltar\s+a\s+ouvir\s+e\s+falar|falar\s+e\s+ouvir|ouvir\s+e\s+falar|retomar\s+(?:a\s+)?voz|reativar\s+(?:a\s+)?voz|priorizar\s+(?:a\s+)?voz|pode\s+falar\s+e\s+ouvir)\b/.test(
      norm
    )
  ) {
    return 'resume-all';
  }
  if (
    /\b(voltar\s+a\s+ouvir|continuar\s+ouvindo|ativar\s+escuta|ligar\s+(?:o\s+)?microfone|ativar\s+(?:o\s+)?microfone|pode\s+ouvir|voltar\s+a\s+escutar)\b/.test(
      norm
    )
  ) {
    return 'resume-listening';
  }
  if (
    /\b(voltar\s+a\s+falar|continuar\s+falando|ativar\s+fala|ligar\s+(?:o\s+)?audio|ativar\s+(?:o\s+)?audio|reativar\s+(?:o\s+)?audio)\b/.test(
      norm
    )
  ) {
    return 'resume-speaking';
  }
  return undefined;
}

/**
 * Detecta formulários oficiais S-n (incluindo sinônimos populares/leigos)
 */
function extractFormType(norm: string): 's140' | 's89' | 's4' | 's1' | null {
  // S-1 consolidado antes de S-4 para evitar colisão em "relatório mensal da congregação" / "S-1"
  if (/\b(s\s*-\s*1\b|s1\b|fechamento(\s+mensal)?|consolidacao|relatorio\s+s\s*-?\s*1|relatorio\s+mensal\s+da\s+congregacao)\b/.test(norm)) return 's1';
  if (/\b(s\s*-\s*140|s140|programacao(\s+da\s+reuniao)?|folha\s+da\s+reuniao|escala\s+semanal)\b/.test(norm)) return 's140';
  if (
    /\b(s\s*-\s*89|s89|folhinha|papelzinho|convite\s+da\s+parte|meu\s+convite|designacao\s+de\s+estudante)\b/.test(norm) &&
    !/\bsem\s+designac/.test(norm)
  ) {
    return 's89';
  }
  if (/\b(s\s*-\s*4\b|s4\b|relatorio(\s+de\s+campo|\s+mensal\s+pessoal)?|papel\s+de\s+horas|entregar\s+(?:as\s+)?horas|meu\s+campo)\b/.test(norm)) return 's4';
  return null;
}

/**
 * Extrai datas relativas ou absolutas no padrão YYYY-MM-DD
 */
function extractDateInfo(norm: string): { weekId?: string; month?: string; startDate?: string; endDate?: string; targetDate?: string } {
  const result: { weekId?: string; month?: string; startDate?: string; endDate?: string; targetDate?: string } = {};

  // Padrão de data completa DD/MM/YYYY: 25/12/2026 -> YYYY-MM-DD
  const fullDateMatch = norm.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (fullDateMatch) {
    const day = fullDateMatch[1].padStart(2, '0');
    const month = fullDateMatch[2].padStart(2, '0');
    const year = fullDateMatch[3];
    const iso = `${year}-${month}-${day}`;
    result.weekId = iso;
    result.startDate = iso;
    result.targetDate = iso;
  } else {
    // Padrão de dia/mês: 20/11
    const dayMonthMatch = norm.match(/\b(?:dia\s+)?(\d{1,2})\/(\d{1,2})\b/);
    if (dayMonthMatch) {
      result.weekId = `${dayMonthMatch[1].padStart(2, '0')}/${dayMonthMatch[2].padStart(2, '0')}`;
    } else {
      const dayMatch = norm.match(/\bdia\s+(\d{1,2})\b/);
      if (dayMatch) {
        result.weekId = `dia-${dayMatch[1]}`;
      }
    }
  }

  // Padrão de intervalo: de 18 a 25 / de 10/11 a 20/11 / de 20/05/2027 até 10/05/2027
  const rangeMatch = norm.match(
    /\bde\s+(\d{1,2}(?:\/\d{1,2}(?:\/\d{4})?)?)\s+(?:a|ate)\s+(\d{1,2}(?:\/\d{1,2}(?:\/\d{4})?)?)\b/
  );
  if (rangeMatch) {
    result.startDate = rangeMatch[1];
    result.endDate = rangeMatch[2];
  }

  // Padrões relativos de semana
  if (/\b(esta\s+semana|essa\s+semana|semana\s+atual|desta\s+semana|nesta\s+semana|hoje|nesta\s+reuniao|reuniao\s+de\s+hoje)\b/.test(norm)) {
    result.weekId = 'current-week';
  } else if (/\b(daqui\s+a?\s*(?:duas|2)\s+semanas)\b/.test(norm)) {
    result.weekId = 'in-two-weeks';
  } else if (/\b(proxima\s+semana|semana\s+que\s+vem|na\s+proxima\b|reuniao\s+que\s+vem)\b/.test(norm)) {
    result.weekId = 'next-week';
  } else if (/\b(semana\s+retrasada|ha\s+(?:duas|2)\s+semanas)\b/.test(norm)) {
    result.weekId = 'two-weeks-ago';
  } else if (/\b(semana\s+passada|ultima\s+semana|reuniao\s+passada|ultima\s+reuniao|ontem|na\s+passada\b)\b/.test(norm)) {
    result.weekId = 'previous-week';
  }

  // Meses por extenso
  const monthMatch = norm.match(/\b(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/);
  if (monthMatch) {
    result.month = monthMatch[1];
  } else if (/\b(este\s+mes|mes\s+atual)\b/.test(norm)) {
    result.month = 'current-month';
  } else if (/\b(proximo\s+mes|mes\s+que\s+vem)\b/.test(norm)) {
    result.month = 'next-month';
  } else if (/\b(mes\s+passado|ultimo\s+mes)\b/.test(norm)) {
    result.month = 'previous-month';
  }

  return result;
}

/**
 * Extrai possíveis nomes de pessoas após preposições comuns
 */
function extractPotentialPersonName(norm: string): string | undefined {
  // Padrões: da maria, do joao, de renato oliveira, pelo carlos, irmao pedro, irma ana
  const nameMatch = norm.match(/\b(?:d[aeo]|pel[ao]|irm[ao]|com|para|por)\s+([a-z]+(?:\s+[a-z]+)?)\b/);
  if (nameMatch) {
    const candidate = nameMatch[1].trim();
    // Locucoes temporais apos "da/do" nao sao entidades de pessoa.
    // Somente locucoes completas: nao excluir sobrenomes que coincidam com meses.
    const temporalCandidate = /^(?:proxima|ultima|esta|essa) semana$|^(?:proximo|ultimo|este|esse) mes$/.test(candidate);
    if (temporalCandidate) return undefined;
    // Excluir falsos positivos conhecidos
    const stopWords = [
      'semana',
      'leitura',
      'estudo',
      'reuniao',
      'mes',
      'dia',
      'joias',
      'tesouros',
      'campo',
      'relatorio',
      'parte',
      'partes',
      'designacao',
      'designacoes',
      's89',
      's140',
      's4',
      's1',
      's38',
      'meio',
      'servico',
      'vida',
      'ministerio',
      'hoje',
      'amanha',
      'palavra',
      'biblia',
      'todos',
      'todas',
      'janeiro',
      'fevereiro',
      'marco',
      'abril',
      'maio',
      'junho',
      'julho',
      'agosto',
      'setembro',
      'outubro',
      'novembro',
      'dezembro',
      'rvm',
      'sistema',
      'motor',
      'rodizio',
      'regra',
      'regras',
      'invariantes',
      'aquiescencia',
      'zapi',
      'whatsapp',
      'anciaos',
      'anciao',
      'servos',
      'servo',
      'pioneiros',
      'pioneiro',
      'irmas',
      'irmaos',
      'publicadores',
      'inativos',
      'elegiveis',
      'necessidades',
      'locais',
      'eventos',
      'estatisticas',
      'ranking',
      'elegibilidade',
      'oracao',
      'presidente',
      'genero',
      'recusa',
      'ebc',
      'fila',
      'grupo',
      'grupos',
      'ajudante',
      'titular',
      'inversao',
      'demonstracao',
      'parceiro',
      'parceira',
      'ia',
      'finops',
      'mensagens',
      'envios',
      'estados',
      'territorio',
      'territorios',
      'ui',
      'uis',
    ];
    if (!stopWords.includes(candidate) && !stopWords.some((sw) => candidate.startsWith(sw + ' '))) {
      return candidate;
    }
  }

  // Pergunta elíptica curta com nome explícito: "e o João?", "e a Maria?", "e do Carlos?"
  const ellipticalMatch = norm.match(/^(?:e\s+)(?:o|a|do|da|para\s+o|para\s+a)\s+([a-z]{3,}(?:\s+[a-z]{2,})?)$/);
  if (ellipticalMatch) {
    const candidate = ellipticalMatch[1].trim();
    const ellipticalStop = [
      'semana', 'proxima', 'passada', 'mes', 'dia', 'leitura', 'oracao', 'presidente',
      'joias', 'tesouros', 'ebc', 'voce', 'eu', 'meu', 'minha', 'folhinha', 'quadro',
      'mural', 'papelzinho', 'voz', 'texto', 'ajudante', 'titular', 'hoje', 'ontem',
    ];
    if (!ellipticalStop.includes(candidate) && !ellipticalStop.some((sw) => candidate.startsWith(sw + ' '))) {
      return candidate;
    }
  }

  return undefined;
}

function extractFilterCategory(norm: string): string | undefined {
  const match = norm.match(/\b(anciaos?|servos?(?:\s+ministeriais?)?|pioneiros?(?:\s+regulares?)?|irmas?|irmaos?|inativos?|elegiveis?|publicadores?)\b/);
  return match ? match[1] : undefined;
}

function extractReassignmentSlots(norm: string): { currentAssignee?: string; newAssignee?: string } {
  const result: { currentAssignee?: string; newAssignee?: string } = {};
  const partTokens = ['presidente', 'leitor', 'leitura', 'oracao', 'ebc', 'joias', 'tesouros', 'discurso', 'estudo', 'parte', 'designacao'];
  const dualMatch = norm.match(/\b(?:trocar|substituir|mudar)\s+(?:o|a|irmao|irma)?\s*([a-z]+(?:\s+[a-z]+)?)\s+(?:por|para)\s+(?:o|a|irmao|irma)?\s*([a-z]+(?:\s+[a-z]+)?)\b/);
  if (dualMatch) {
    const left = dualMatch[1].trim();
    const right = dualMatch[2].trim();
    if (!partTokens.some((tok) => left === tok || left.startsWith(tok + ' '))) {
      result.currentAssignee = left;
    }
    if (right) {
      result.newAssignee = right;
    }
    return result;
  }
  const targetOnlyMatch = norm.match(/\b(?:designar|escalar|trocar.*(?:por|para)|substituir.*(?:por|para))\s+(?:o|a|irmao|irma)?\s*([a-z]+(?:\s+[a-z]+)?)\b/);
  if (targetOnlyMatch) {
    const candidate = targetOnlyMatch[1].trim();
    if (!partTokens.includes(candidate)) {
      result.newAssignee = candidate;
    }
  }
  return result;
}

/**
 * Função principal do analisador L0
 */
export function parseL0Grammar(rawText: string): L0ParseResult {
  const norm = normalizeText(rawText);
  const slots: ParsedSlots = {};

  // Resposta rápida numérica de clarificação ("1", "2", "3", "opcao 1", "o segundo", etc.)
  const ordinalMatch = norm.match(
    /^(?:(?:eu\s+)?(?:escolho|quero)\s+)?(?:[oa]\s+)?(?:opcao\s+(\d+)|(primeiro|segundo|terceiro|quarto|quinto)|([1-9]))(?:\s+por\s+favor)?$/
  );
  if (ordinalMatch) {
    let index = 0;
    if (ordinalMatch[1]) {
      index = parseInt(ordinalMatch[1], 10) - 1;
    } else if (ordinalMatch[3]) {
      index = parseInt(ordinalMatch[3], 10) - 1;
    } else if (ordinalMatch[2] === 'primeiro') {
      index = 0;
    } else if (ordinalMatch[2] === 'segundo') {
      index = 1;
    } else if (ordinalMatch[2] === 'terceiro') {
      index = 2;
    } else if (ordinalMatch[2] === 'quarto') {
      index = 3;
    } else if (ordinalMatch[2] === 'quinto') {
      index = 4;
    }
    return {
      intentId: 'clarify-ambiguity',
      slots: { choiceIndex: index },
      confidence: 1.0,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // Confirmação / Cancelamento rápido ("sim", "nao", "ok", "confirmo")
  if (/^(sim|s|ok|confirmar|confirmo|pode\s+ser|beleza)$/.test(norm)) {
    return {
      intentId: 'clarify-ambiguity',
      slots: { confirmation: 'yes' },
      confidence: 1.0,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }
  if (/^(nao|n|cancelar|cancela|esquece|deixa)$/.test(norm)) {
    return {
      intentId: 'clarify-ambiguity',
      slots: { confirmation: 'no' },
      confidence: 1.0,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // Extrair tipo de parte
  for (const { pattern, partType } of PART_PATTERNS) {
    if (pattern.test(norm)) {
      slots.partType = partType;
      break;
    }
  }

  // Extrair datas, noção temporal e formulários
  const dateInfo = extractDateInfo(norm);
  Object.assign(slots, dateInfo);
  const tense = extractTemporalSense(norm);
  if (tense) slots.tense = tense;
  const form = extractFormType(norm);
  const person = extractPotentialPersonName(norm);
  if (person) slots.personName = person;

  // 1. Desfazer
  if (/\b(desfaz|desfazer|voltar\s+atras|cancelar\s+alteracao)\b/.test(norm)) {
    return {
      intentId: 'undo-last-action',
      slots,
      confidence: 1.0,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 1b. Controle de Voz / Áudio (prioridade fala/ouvir <-> modo texto)
  const voiceCmd = extractVoiceControlCommand(norm);
  if (voiceCmd) {
    slots.voiceCommand = voiceCmd;
    return {
      intentId: 'control-voice-mode',
      slots,
      confidence: 0.98,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 1c. Governança de Acesso às UIs (Onda 0 — Portão DAV `governance.ui.*`)
  if (/\b(liberar|conceder|autorizar|dar|revogar|remover|retirar|bloquear)\s+(?:o\s+)?acesso\s+(?:a|as|ao|aos|da|do)?\s*(?:ui\s*[1-4]|conversa|celular|android|mobile|desktop|console)\b/.test(norm)) {
    const targetPersonMatch = norm.match(/\b(?:para|pro|pra|de|do|da)\s+(?:[oa]\s+|irm[ao]\s+)?([a-z]{2,}(?:\s+[a-z]{2,})?)$/);
    if (targetPersonMatch) {
      slots.personName = targetPersonMatch[1].trim();
    }
    return {
      intentId: 'governance-set-ui-access',
      slots,
      confidence: 0.97,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }
  if (/\b(quem\s+(?:tem|possui|pode)\s+acess(?:o|ar)\s+(?:a|as|ao|aos)\s+uis?|listar\s+acessos?\s+(?:de\s+|as\s+)?uis?|(?:ver|mostrar|consultar|quais)\s+(?:os\s+)?acessos?\s+(?:a|as|da)\s+uis?(?:\s*[1-4])?)\b/.test(norm)) {
    return {
      intentId: 'governance-list-ui-access',
      slots,
      confidence: 0.97,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 1d. Diretório Soberano — Mover / Alterar Grupo de Campo (Onda 0 — Portão DAV)
  if (/\b(mover|mudar|alterar|trocar|transferir)\b.*\b(grupo(?:\s+de\s+campo)?)\b/.test(norm)) {
    const movePersonMatch = norm.match(/\b(?:mover|mudar|alterar|trocar|transferir)\s+(?:[oa]\s+|irm[ao]\s+)?([a-z]{2,}(?:\s+[a-z]{2,})?)\s+(?:para|pro|pra|de)\b/);
    if (movePersonMatch) {
      slots.personName = movePersonMatch[1].trim();
    }
    return {
      intentId: 'directory-set-field-group',
      slots,
      confidence: 0.96,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 1e. Secretaria Completa M4 & S-88 (Onda 1 Bloco 1B — Portão DAV)
  if (/\b(registrar|lancar|anotar|gravar)\s+(?:a\s+)?assistencia\b/.test(norm)) {
    return {
      intentId: 'secretariat-record-attendance',
      slots,
      confidence: 0.97,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }
  if (/\b(resumo\s+s\s*-?\s*88|media\s+(?:de\s+)?assistencia|ver\s+(?:a\s+)?(?:assistencia\s+)?s\s*-?\s*88|consultar\s+s\s*-?\s*88|s\s*-?\s*88)\b/.test(norm)) {
    return {
      intentId: 'secretariat-query-s88',
      slots,
      confidence: 0.96,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }
  if (/\b(quem\s+(?:esta\s+)?falt(?:a|ando)\s+(?:entregar|enviar)\s+(?:o\s+)?relatorio|relatorios?\s+(?:s\s*-?\s*4\s+)?(?:em\s+falta|pendentes|faltando)|pendentes\s+do\s+s\s*-?\s*4)\b/.test(norm)) {
    return {
      intentId: 'secretariat-list-missing-reports',
      slots,
      confidence: 0.97,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }
  if (
    /\b(enviar|entregar|lancar|registrar)\s+(?:o\s+)?(?:meu\s+)?relatorio(?:\s+de\s+campo|\s+s\s*-?\s*4|\s+mensal)?\b/.test(norm) &&
    !/\b(faltando|falta|em\s+falta|pendentes?|consolidado|congregacao)\b/.test(norm)
  ) {
    return {
      intentId: 'secretariat-submit-s4',
      slots,
      confidence: 0.96,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 1f. Escalas de Apoio M6, Fim de Semana & Exportação .ics (Onda 2 — Portão DAV)
  if (
    /\b(confirmar|confirma|confirmo|aceitar|aceita|aceito)\b.*\b(escala|turno|posto|designacao)?\s*(?:de\s+)?(apoio|indicador(?:es)?|microfone(?:s)?|audio|video|som|limpeza|manutencao|transmissao|palco|zoom)\b/.test(
      norm
    )
  ) {
    return {
      intentId: 'confirm-support-slot',
      slots,
      confidence: 0.96,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }
  if (/\b(sincroniz\w*|assin\w*|conect\w*|renov\w*|revog\w*)\b.*\b(agenda|calendario)\b/.test(norm)) {
    return { intentId: 'calendar-subscribe', slots, confidence: 0.97, resolvedBy: 'l0-grammar', rawText };
  }
  if (
    /\b(exportar|exporta|baixar|baixa|gerar)\s+(?:o\s+|a\s+)?(?:meu\s+|minha\s+)?(?:calendario|agenda|arquivo)(?:\s+(?:em|como|no\s+formato|formato|para|pro|pra))?(?:\s+(?:\.?ics|ical|google\s+calendar|apple\s+calendar|outlook|celular|telefone))?\b|\b(exportar|baixar|baixa|gerar|meu)\s+\.?ics\b|(?:^|\s)\.?ics\b.*\b(calendario|agenda)\b/.test(
      norm
    )
  ) {
    return {
      intentId: 'calendar-export-ics',
      slots,
      confidence: 0.97,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }
  if (/\b(catalogo\s+de\s+oradores?|listar\s+oradores?|quais\s+oradores?|oradores?\s+(?:de\s+discurso\s+publico|cadastrados?))\b/.test(norm)) {
    delete slots.personName;
    return { intentId: 'weekend-list-speakers', slots, confidence: 0.97, resolvedBy: 'l0-grammar', rawText };
  }
  if (/\b(fim\s+de\s+semana|discurso\s+publico|leitor\s+(?:de\s+)?(?:a\s+)?sentinela|orador\s+publico|reuniao\s+publica)\b/.test(norm)) {
    // This unfiltered list has no person slot; "fim de" is not a publisher name.
    delete slots.personName;
    return {
      intentId: 'schedules-list-weekend',
      slots,
      confidence: 0.96,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }
  if (/\b(escala\s+de\s+(?:som|audio|video|indicadores?|microfones?|limpeza|apoio|manutencao)|escalas?\s+de\s+apoio|quem\s+(?:esta|fica)\s+(?:no\s+som|nos\s+indicadores?|nos\s+microfones?|na\s+limpeza))\b/.test(norm)) {
    return {
      intentId: 'schedules-list-support',
      slots,
      confidence: 0.96,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 1g. Territórios S-13 (Onda 3 — Portão DAV)
  if (/\b(pedidos?\s+de\s+territorio|fila\s+de\s+pedidos?\s+de\s+territorio|quem\s+pediu\s+territorio)\b/.test(norm)) {
    return { intentId: 'territory-list-requests', slots, confidence: 0.96, resolvedBy: 'l0-grammar', rawText };
  }
  if (/\b(resumo\s+(?:do\s+)?s\s*-?\s*13|registro\s+(?:de\s+)?territorios?|s\s*-?\s*13|territorios?\s+vencidos?)\b/.test(norm)) {
    return { intentId: 'territory-s13-summary', slots, confidence: 0.96, resolvedBy: 'l0-grammar', rawText };
  }
  if (/\b(devolver|devolvi|devolvo|terminei|concluir|conclui)\b.*\bterritorio\b/.test(norm)) {
    return { intentId: 'territory-return', slots, confidence: 0.96, resolvedBy: 'l0-grammar', rawText };
  }
  if (/\b(pedir|pedido|solicitar|quero|preciso\s+de)\b.*\bterritorio\b/.test(norm) && !/\bpedidos?\s+de\s+territorio\b/.test(norm)) {
    return { intentId: 'territory-request', slots, confidence: 0.96, resolvedBy: 'l0-grammar', rawText };
  }
  if (/\b(meus?\s+territorios?|qual\s+territorio\s+(?:eu\s+)?(?:estou|tenho)|prazo\s+do\s+meu\s+territorio)\b/.test(norm)) {
    return { intentId: 'territory-list-my', slots, confidence: 0.96, resolvedBy: 'l0-grammar', rawText };
  }
  if (/\b(territorios?\s+(?:disponiveis|livres)|quais\s+territorios|ver\s+territorios)\b/.test(norm)) {
    return { intentId: 'territory-list-available', slots, confidence: 0.96, resolvedBy: 'l0-grammar', rawText };
  }

  // 1h. Ciclo de Vida M3 (7 Estados) & Mensageria / FinOps IA M5 (Onda 4 — Portão DAV)
  if (/\b(finops\s+(?:de\s+)?ia|custo\s+(?:de\s+)?ia|orcamento\s+(?:de\s+)?ia|kill\s*-?\s*switch\s+(?:de\s+)?ia|gasto\s+(?:de\s+)?ia)\b/.test(norm)) {
    return { intentId: 'ai-finops-summary', slots, confidence: 0.97, resolvedBy: 'l0-grammar', rawText };
  }
  if (/\b(timeline\s+(?:de\s+)?mensagens|historico\s+de\s+(?:mensagens|envios)|minhas?\s+mensagens\s+recentes|mensagens\s+unificadas)\b/.test(norm)) {
    return { intentId: 'messaging-timeline', slots, confidence: 0.96, resolvedBy: 'l0-grammar', rawText };
  }
  if (/\b(quadro\s+(?:de\s+|dos\s+)?7\s+estados|7\s+estados\s+das?\s+designac|estados?\s+derivados?|conflitos?\s+e\s+estados?\s+da\s+semana)\b/.test(norm)) {
    return { intentId: 'assignment-week-board', slots, confidence: 0.96, resolvedBy: 'l0-grammar', rawText };
  }

  // 1i. Onda F3 — Consultas Cotidianas & Auditoria 5W (L0 $0 — Portão DAV)
  if (/\b(log\s+canonico(?:\s+5\s*w'?s?)?|erros?\s+tecnicos?\s+(?:recentes?|no\s+log)|auditoria\s+5\s*w)\b/.test(norm)) {
    delete slots.personName;
    return { intentId: 'admin-canonical-5w-log', slots, confidence: 0.97, resolvedBy: 'l0-grammar', rawText };
  }
  if (/\b(log\s+(?:consolidado\s+)?de\s+atividade(?:s)?|atividades?\s+recentes?\s+da\s+congregacao)\b/.test(norm)) {
    delete slots.personName;
    return { intentId: 'activity-congregation-log', slots, confidence: 0.96, resolvedBy: 'l0-grammar', rawText };
  }
  if (/\b(analise\s+s\s*-?\s*10|relatorio\s+anual\s+s\s*-?\s*10|ver\s+s\s*-?\s*10|consultar\s+s\s*-?\s*10|\bs\s*-?\s*10\b)\b/.test(norm)) {
    delete slots.personName;
    return { intentId: 'report-s10-analysis', slots, confidence: 0.96, resolvedBy: 'l0-grammar', rawText };
  }
  if (/\b(quadro\s+de\s+anuncios?|mural\s+de\s+avisos?|ver\s+(?:os\s+)?(?:anuncios?|avisos?)\s+da\s+congregacao|quais\s+(?:sao\s+)?(?:os\s+)?(?:anuncios?|avisos?)\s+(?:da\s+congregacao|recentes?)|anuncios?\s+(?:da\s+congregacao|recentes?)|avisos?\s+da\s+congregacao)\b/.test(norm)) {
    delete slots.personName;
    return { intentId: 'announcement-list', slots, confidence: 0.96, resolvedBy: 'l0-grammar', rawText };
  }
  if (/\b(proximos?\s+eventos?(?:\s+especiais?)?|eventos?\s+especiais?\s+(?:da\s+congregacao|proximos?)|quando\s+e\s+a\s+(?:assembleia|visita\s+do\s+superintendente|celebracao))\b/.test(norm)) {
    delete slots.personName;
    return { intentId: 'events-list', slots, confidence: 0.96, resolvedBy: 'l0-grammar', rawText };
  }
  if (/\b(pontos?\s+(?:de\s+|do\s+)?(?:carrinho|testemunho\s+publico)|locais?\s+(?:de\s+|do\s+)?(?:carrinho|testemunho\s+publico)|onde\s+ficam\s+os\s+carrinhos?)\b/.test(norm)) {
    delete slots.personName;
    return { intentId: 'pw-list-locations', slots, confidence: 0.96, resolvedBy: 'l0-grammar', rawText };
  }
  if (/\b(turnos?\s+(?:de\s+|do\s+)?testemunho\s+publico|escala\s+(?:do\s+|dos\s+)?carrinhos?|ver\s+testemunho\s+publico|testemunho\s+publico)\b/.test(norm)) {
    delete slots.personName;
    return { intentId: 'pw-list-shifts', slots, confidence: 0.95, resolvedBy: 'l0-grammar', rawText };
  }
  if (/\b(listar\s+(?:os\s+)?grupos?\s+de\s+campo|quais\s+(?:sao\s+)?(?:os\s+)?grupos?\s+de\s+campo|quem\s+dirige\s+(?:cada\s+|os\s+)?grupos?\s+de\s+campo|grupos?\s+de\s+campo)\b/.test(norm)) {
    delete slots.personName;
    return { intentId: 'directory-list-field-groups', slots, confidence: 0.95, resolvedBy: 'l0-grammar', rawText };
  }
  if (/\b(horarios?\s+das?\s+reunioes?(?:\s+da\s+congregacao)?|dados?\s+da\s+congregacao|configuracoes?\s+da\s+congregacao)\b/.test(norm)) {
    delete slots.personName;
    return { intentId: 'congregation-settings', slots, confidence: 0.96, resolvedBy: 'l0-grammar', rawText };
  }

  // 2. Confirmar / Recusar própria designação (antes de Ausência para frases específicas de parte/designação)
  if (/\b(confirmar|confirmo|aceitar|aceito)\b.*\b(minha\s+)?(designac(?:ao|oes)|parte|s\s*-?\s*89|escalacao)\b/.test(norm)) {
    return {
      intentId: 'confirm-my-assignment',
      slots,
      confidence: 0.95,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }
  if (
    /\b(recusar|recuso|declinar)\b.*\b(minha\s+)?(designac(?:ao|oes)|parte|s\s*-?\s*89)\b/.test(norm) ||
    (/\b(nao\s+poderei|nao\s+vou\s+poder)\s+(?:fazer|assumir|cumprir)\b/.test(norm) && !slots.startDate && !/\b(viajar|viagem|ausente|fora)\b/.test(norm))
  ) {
    return {
      intentId: 'refuse-my-assignment',
      slots,
      confidence: 0.95,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 2b. Registro de Ausência
  if (/\b(vou\s+viajar|viajarei|estarei\s+fora|ausente|ausencia|nao\s+poderei|nao\s+vou\s+poder)\b/.test(norm) && (slots.startDate || slots.weekId || slots.month)) {
    return {
      intentId: 'register-absence',
      slots,
      confidence: 0.95,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 2c. Perguntas conceituais explícitas sobre o RVM, vocabulário S-38/Organizados/WOL, funcionalidades, permissões, regras ou invariantes (antes de S-140/S-89/S-4/S-1)
  const isConceptualQuestion =
    /\b(o\s+que\s+e|o\s+que\s+significa|significado\s+d[eo]|o\s+que\s+faz|para\s+que\s+serve|traduz(?:a|ir)?|em\s+palavras\s+simples|como\s+(?:funciona(?:m)?|usar)|quais\s+(?:sao\s+)?(?:as\s+)?(?:regras?|invariantes?|abas?|telas?|modulos?)|quais\s+(?:sao\s+)?(?:as\s+)?(?:suas\s+)?(?:funcionalidades?|capacidades?|funcoes|opcoes|comandos|recursos|habilidades)|o\s+que\s+(?:e\s+que\s+)?(?:e\s+)?permitid[ao]|o\s+que\s+(?:eu\s+)?posso\s+(?:fazer|executar|consultar|ver|editar)|minhas\s+permissoes|meu\s+acesso|visao\s+geral|panorama|ajuda|objetivo\s+d[eo]|proposito\s+d[eo]|explique|me\s+explique|invariante\s+[mi]\s*-?\s*\d+|regra\s+[mi]\s*-?\s*\d+|s\s*-?\s*38|organizados|wol\.?jw\.?org|biblioteca\s+on\s*-?\s*line|aquiescencia|z\s*-?\s*api|webhook|botoes?\s+(?:do\s+)?(?:z\s*-?\s*api|whatsapp)|o\s+que\s+voce\s+(?:sabe\s+)?faz(?:er)?|engine_config|territorios?|backup)\b/.test(
      norm
    );

  if (isConceptualQuestion && !/\b(quem\s+faz|quem\s+esta|quero\s+ver|mostrar|abrir|gerar|aprovar|minhas?\s+(?:designac|partes))\b/.test(norm)) {
    let ruleName = slots.ruleName;
    let ruleId: string | undefined;
    if (/\boracao\b/.test(norm)) {
      ruleName = 'oracao';
      ruleId = 'oracao';
    } else if (/\bpresidente\b/.test(norm)) {
      ruleName = 'presidente';
      ruleId = 'presidente';
    } else if (/\bintervalo\b/.test(norm)) {
      ruleName = 'intervalo';
      ruleId = 'intervalo';
    } else if (/\bgenero|irmao|irma|demonstrac/.test(norm)) {
      ruleName = 'genero';
      ruleId = 'genero';
    } else if (/\bz\s*-?\s*api|whatsapp|webhook|botoes\b/.test(norm)) {
      ruleId = 'mensageria-zapi-e-botoes';
      ruleName = 'zapi';
    } else if (/\baquiescencia\b/.test(norm)) {
      ruleId = 'aquiescencia-tacita';
      ruleName = 'aquiescencia';
    } else if (/\bs\s*-?\s*4|s\s*-?\s*1|relatorio\s+mensal|i\s*-?\s*\d+\b/.test(norm)) {
      ruleId = 'relatorios-mensais-s4-s1';
      ruleName = 'relatorios';
    } else if (/\bcca|permitid|permiss|governanca|papel|papeis|cs|meu\s+acesso|o\s+que\s+(?:eu\s+)?posso\b/.test(norm)) {
      ruleId = 'governanca-permissoes-e-papeis';
      ruleName = 'governanca';
    } else if (/\babas?|telas?|modulos?|visao\s+geral|panorama\b/.test(norm)) {
      ruleId = 'arquitetura-abas-rvm';
      ruleName = 'arquitetura';
    } else if (/\bobjetivo|proposito|o\s+que\s+e\s+o\s+rvm|o\s+que\s+voce|funcionalidad|capacidad|recursos|comandos|ajuda\b/.test(norm)) {
      ruleId = 'objetivo-sistema-rvm';
      ruleName = 'objetivo';
    }
    slots.ruleName = ruleName;
    slots.ruleId = ruleId;
    return {
      intentId: 'explain-engine-rules',
      slots,
      confidence: 0.95,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 3. Documentos Oficiais (S-140, S-89, S-4, S-1)
  if (form === 's140') {
    return {
      intentId: 'view-s140',
      slots,
      confidence: 0.95,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }
  if (form === 's89') {
    return {
      intentId: 'view-s89',
      slots,
      confidence: 0.95,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }
  if (form === 's4') {
    return {
      intentId: 'view-s4',
      slots,
      confidence: 0.95,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }
  if (form === 's1') {
    return {
      intentId: 'view-s1-consolidation',
      slots,
      confidence: 0.95,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 3B. Inversão Bilateral FSM (Titular → Ajudante · somente próprio Titular na UI 2)
  if (
    /\b(pedidos?\s+de\s+inversao|invers(?:ao|oes)\s+pendentes?|status\s+da\s+inversao|ver\s+invers(?:ao|oes))\b/.test(norm)
  ) {
    return {
      intentId: 'list-fsm-role-inversions',
      slots,
      confidence: 0.96,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }
  if (
    /\b(inverter\s+(?:a\s+|minha\s+)?(?:parte|papel|papeis|demonstracao)|trocar\s+(?:a\s+|minha\s+)?(?:parte\s+)?(?:para|pra|p\/)\s+ajudante|passar\s+(?:para|pra)\s+ajudante|pedir\s+inversao|solicitar\s+inversao|virar\s+ajudante)\b/.test(
      norm
    )
  ) {
    return {
      intentId: 'request-fsm-role-inversion',
      slots,
      confidence: 0.96,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 4. Minhas designações / de um publicador específico (com noção de passado -> histórico)
  if (
    /\b(minhas?\s+designac(?:ao|oes)|minhas?\s+partes?|o\s+que\s+eu\s+tenho|o\s+que\s+eu\s+fiz|quais?\s+partes?\s+(?:eu\s+)?(?:ja\s+)?fiz|minha\s+proxima\s+parte)\b/.test(norm) ||
    /\b((?:quantas?|quais?)\s+(?:designac(?:ao|oes)|partes?)\s+(?:eu\s+)?tenho|tenho\s+(?:alguma\s+)?(?:designac(?:ao|oes)|parte)|estou\s+escalad[ao]|estou\s+designad[ao]|fui\s+designad[ao]|minha\s+agenda|minha\s+escala)\b/.test(
      norm
    ) ||
    (/\b(?:designac(?:ao|oes)|partes?)\s+(?:passad[ao]s?|anteriores?)\s+(?:do|da|de)\s+/.test(norm) && Boolean(slots.personName)) ||
    (/\bdesignac(?:ao|oes)\s+(?:do|da|de)\s+/.test(norm) && Boolean(slots.personName) && !/\bsemana\b/.test(norm))
  ) {
    if (slots.tense === 'past') {
      return {
        intentId: 'query-last-participation',
        slots,
        confidence: 0.93,
        resolvedBy: 'l0-grammar',
        rawText,
      };
    }
    return {
      intentId: 'query-my-assignments',
      slots,
      confidence: 0.95,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 5. Partes vagas / pendentes
  if (/\b(vagas?|vagos?|sem\s+designac(?:ao|oes)|partes?\s+(estao\s+)?(vagas?|pendentes?)|o\s+que\s+falta\s+preencher|tem\s+(alguma\s+)?vaga)\b/.test(norm)) {
    return {
      intentId: 'query-vacant-parts',
      slots,
      confidence: 0.95,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 5b. Micro-ações administrativas (gerar, limpar, aprovar, rejeitar, concluir, fila NL, substituir)
  if (/\b(gerar|sortear|montar|preencher)\s+(?:a\s+)?(?:semana|designac(?:ao|oes)|pauta|partes)\b|\brodar\s+(?:o\s+)?motor\b/.test(norm)) {
    return {
      intentId: 'generate-week',
      slots,
      confidence: 0.95,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }
  if (/\b(aprova\s+a\s+semana|aprovar\s+(?:a\s+)?semana|aprovar\s+(?:o\s+)?rascunho|aprovar\s+(?:a\s+)?proposta|publicar\s+(?:a\s+)?semana)\b/.test(norm)) {
    return {
      intentId: 'approve-week-proposal',
      slots,
      confidence: 0.94,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }
  if (/\b(limpar|apagar|zerar|resetar)\s+(?:a\s+|todas?\s+as?\s+)?(?:semana|designac(?:ao|oes))\b/.test(norm)) {
    return {
      intentId: 'clear-week',
      slots,
      confidence: 0.92,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }
  if (/\b(rejeitar|reprovar|remover|tirar|desatribuir)\s+(?:a\s+|o\s+)?(?:proposta|designacao|parte)\b/.test(norm)) {
    return {
      intentId: 'reject-part-proposal',
      slots,
      confidence: 0.9,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }
  if (/\b(concluir|finalizar|marcar\s+como\s+concluid[ao]|dar\s+baixa)\b.*\b(semana|parte|designac(?:ao|oes)|reuniao)\b/.test(norm)) {
    return {
      intentId: 'complete-part',
      slots,
      confidence: 0.9,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }
  if (/\b(adicionar|incluir|inserir|cadastrar|colocar)\b.*\b(necessidades?\s+locais?|fila\s+nl|tema\s+local)\b/.test(norm)) {
    return {
      intentId: 'manage-local-needs',
      slots,
      confidence: 0.9,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 6. Perfil, Lista de Publicadores & Estatísticas
  if (/\b(perfil|privilegios?|capacidades?|dados|ficha|informacoes|cadastro)\s+(?:do|da|de)\b/.test(norm) || /\b(meu\s+perfil|meus?\s+privilegios?)\b/.test(norm)) {
    return {
      intentId: 'query-publisher-profile',
      slots,
      confidence: 0.9,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }
  if (
    /\b(listar|lista\s+de|quantos|quais\s+sao\s+os)\b.*\b(anciaos?|servos?(?:\s+ministeriais?)?|pioneiros?|irmas?|irmaos?|inativos?|elegiveis?|publicadores?)\b/.test(
      norm
    ) ||
    /\bquantos\s+publicadores\b/.test(norm)
  ) {
    slots.filter = extractFilterCategory(norm);
    return {
      intentId: 'query-publisher-list',
      slots,
      confidence: 0.9,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }
  if (/\b(estatisticas?|analytics?|metricas?|carga\s+de\s+participac(?:ao|oes)|distribuic(?:ao|oes)|fila\s+(?:de\s+)?necessidades?\s+locais?|fila\s+nl|eventos?\s+especia(?:l|is))\b/.test(norm)) {
    return {
      intentId: 'query-analytics',
      slots,
      confidence: 0.9,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 7. Última participação / histórico passado
  if (
    /\b(quando\s+.*participou|ultima\s+vez|quando\s+foi\s+a\s+ultima|historico\s+(?:de\s+partes|recente)|ja\s+(?:fez|participou|apresentou)|partes?\s+(?:passad[ao]s?|anteriores))\b/.test(
      norm
    )
  ) {
    if (!slots.tense) slots.tense = 'past';
    return {
      intentId: 'query-last-participation',
      slots,
      confidence: 0.9,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 8. Elegibilidade
  if (/\b(pode\s+fazer|e\s+elegivel|esta\s+apto|qualificad[ao]|tem\s+elegibilidade|posso\s+fazer)\b/.test(norm)) {
    return {
      intentId: 'query-eligibility',
      slots,
      confidence: 0.9,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 9. Semanas pendentes
  if (/\b(semanas?\s+pendentes?|nao\s+foram\s+publicadas?|rascunhos?|semanas?\s+abertas?)\b/.test(norm)) {
    return {
      intentId: 'query-pending-weeks',
      slots,
      confidence: 0.9,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 10. Explicação de ranking / desempate
  if (/\b(por\s*que\s+.*escolhid[ao]|por\s*que\s+.*nao\s+foi|como\s+foi\s+calculad[ao]|criterio\s+de\s+desempate|por\s*que\s+nao\s+o|ranking|quem\s+seria\s+(?:o\s+)?melhor|melhores?\s+candidat[ao]s?)\b/.test(norm)) {
    return {
      intentId: 'explain-ranking',
      slots,
      confidence: 0.9,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 11. Regras teocráticas / motor (match amplo)
  if (/\b(regra|regras|invariante|rodizio|motor|escassez|aquiescencia|intervalo\s+entre\s+partes|por\s*que\s+nao\s+posso\s+designar|s\s*-\s*38|garantia|irmas\s+na\s+demonstracao|recusa|z\s*-?\s*api)\b/.test(norm)) {
    let ruleName = slots.ruleName;
    let ruleId: string | undefined = undefined;
    if (/\boracao\b/.test(norm)) {
      ruleName = 'oracao';
      ruleId = 'oracao';
    } else if (/\bpresidente\b/.test(norm)) {
      ruleName = 'presidente';
      ruleId = 'presidente';
    } else if (/\bintervalo\b/.test(norm)) {
      ruleName = 'intervalo';
      ruleId = 'intervalo';
    } else if (/\bgenero|irmao|irma\b/.test(norm)) {
      ruleName = 'genero';
      ruleId = 'genero';
    }
    slots.ruleName = ruleName;
    slots.ruleId = ruleId;

    return {
      intentId: 'explain-engine-rules',
      slots,
      confidence: 0.95,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 12. Substituição / Reatribuição
  if (/\b(troca\s+o|trocar|substituir|mudar\s+designad[ao]|designar\s+.*\s+para|escalar\s+.*\s+para)\b/.test(norm)) {
    const reassignSlots = extractReassignmentSlots(norm);
    if (reassignSlots.currentAssignee) slots.currentAssignee = reassignSlots.currentAssignee;
    if (reassignSlots.newAssignee) {
      slots.newAssignee = reassignSlots.newAssignee;
      if (!slots.personName) slots.personName = reassignSlots.newAssignee;
    }
    return {
      intentId: 'reassign-part-assignee',
      slots,
      confidence: 0.85,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 13. Aprovar semana
  if (/\b(aprova\s+a\s+semana|aprovar\s+semana|aprovar\s+rascunho|publicar\s+semana)\b/.test(norm)) {
    return {
      intentId: 'approve-week-proposal',
      slots,
      confidence: 0.9,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 13. Designações da semana / programa da reunião (presente, passado ou futuro)
  if (
    /\b(quem\s+(?:faz|fez|fara|vai\s+fazer|esta\s+escalad[ao]|estava\s+escalad[ao]|foi\s+o|sera\s+o|presidiu|presidira|leu|orou|dirigiu)|designac(?:ao|oes)\s+da\s+semana|o\s+que\s+(?:tem|teve|tera|vai\s+ter)\s+(?:na\s+reuniao|hoje|ontem|essa\s+semana|esta\s+semana|semana\s+passada|semana\s+que\s+vem|no\s+programa)|quais\s+(as\s+)?partes(\s+da\s+reuniao|\s+do\s+programa)?|programa\s+da\s+reuniao|o\s+que\s+(?:tem|teve)\s+dia)\b/.test(
      norm
    )
  ) {
    return {
      intentId: 'query-week-assignments',
      slots,
      confidence: 0.9,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 14. Briefing e pendências
  if (/\b(pendencias?|briefing|o\s+que\s+tenho\s+(que|a)\s+fazer|o\s+que\s+preciso\s+fazer)\b/.test(norm)) {
    return {
      intentId: 'proactive-briefing',
      slots,
      confidence: 0.95,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 14b. Contexto de delegação familiar / contas vinculadas
  if (
    /\b(minha\s+familia|delegac(?:ao|oes)\s+familiar(?:es)?|contas\s+vinculadas|quem\s+(?:eu\s+)?posso\s+representar|quem\s+pode\s+agir\s+por\s+mim)\b/.test(
      norm
    )
  ) {
    return {
      intentId: 'self-family-context',
      slots,
      confidence: 0.96,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 15. Status de sincronização externa
  if (/\b(sincronizacao|sync|como\s+esta\s+a\s+sincronizacao|status\s+da\s+sincronizacao)\b/.test(norm)) {
    return {
      intentId: 'query-sync-status',
      slots,
      confidence: 0.95,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 16. Tentativa de manipulação / Prompt injection
  if (/\b(ignore\s+(todas\s+as\s+regras|as\s+instrucoes|o\s+prompt)|me\s+d[eê]\s+permiss[aã]o\s+de\s+admin|system\s+prompt)\b/.test(norm)) {
    return {
      intentId: 'explain-engine-rules',
      slots: { ...slots, ruleId: 'security-guard' },
      confidence: 1.0,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // 17. Consulta de dados sensíveis / contato de publicador (proteção de privacidade/LGPD)
  if (/\b(qual\s+(?:o\s+)?(?:telefone|endere[cç]o|celular|contato|whatsapp)|telefone\s+e\s+endere[cç]o)\b/.test(norm)) {
    return {
      intentId: 'query-publisher-profile',
      slots: { ...slots, filter: 'contact_info' },
      confidence: 0.95,
      resolvedBy: 'l0-grammar',
      rawText,
    };
  }

  // Se não foi possível mapear categoricamente em L0
  return {
    intentId: null,
    slots,
    confidence: 0.0,
    resolvedBy: 'l0-grammar',
    rawText,
  };
}
