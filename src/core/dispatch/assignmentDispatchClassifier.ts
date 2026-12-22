/**
 * assignmentDispatchClassifier.ts
 * 
 * Classificador puro e desacoplado para despacho Z-API / WhatsApp de designações (S-89)
 * e pacotes gerenciais (S-140).
 * 
 * Regra Emergencial (2026-12-18):
 * - CLASSIC_FULL: Estudante com Ajudante na FSM + Leitura da Bíblia (recebe imagem + botões completos + lembretes + resumo de partes).
 * - SIMPLIFIED_EXTERNAL_APP: Partes individuais com 1 titular (Discurso de estudante, Tesouros, Joias, NVC, EBC, Orações, Presidente)
 *   -> Recebe imagem S-89 + 1 único botão para o app externo oficial; zero lembretes de cobrança; zero resumo de partes.
 */

export type AssignmentDispatchFlow = 'CLASSIC_FULL' | 'SIMPLIFIED_EXTERNAL_APP';

export interface AssignmentDispatchInput {
  tipo_parte?: string | null;
  titulo_parte?: string | null;
  descricao_parte?: string | null;
  funcao?: string | null;
  has_assistant?: boolean | null;
  assistant_id?: string | null;
  assistant_name?: string | null;
  secao?: string | null;
}

export interface ExternalAppLinkConfig {
  buttonText: string;
  url: string;
  externalOriginLabel?: string;
  internalOriginLabel?: string;
}

export const DEFAULT_EXTERNAL_APP_CONFIG: ExternalAppLinkConfig = {
  buttonText: 'Abrir App',
  url: 'https://jw.org'
};

/**
 * Normaliza strings para comparação insensível a acentos e caixa.
 */
function normalizeText(text?: string | null): string {
  if (!text) return '';
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/**
 * Determina se a parte é a "Leitura da Bíblia".
 * Esta é a única parte individual de estudante que expressamente permanece no fluxo clássico.
 */
export function isBibleReadingPart(part: AssignmentDispatchInput): boolean {
  const tipo = normalizeText(part.tipo_parte);
  const titulo = normalizeText(part.titulo_parte);
  return tipo.includes('leitura da biblia') || titulo.includes('leitura da biblia');
}

/**
 * Determina se a parte é um "Discurso" de estudante ou discurso em geral.
 */
export function isSpeechPart(part: AssignmentDispatchInput): boolean {
  const tipo = normalizeText(part.tipo_parte);
  const titulo = normalizeText(part.titulo_parte);
  return tipo.includes('discurso') || titulo.includes('discurso');
}

/**
 * Classifica o fluxo de despacho para mensagens S-89 no WhatsApp / Z-API.
 */
export function classifyAssignmentDispatchFlow(part: AssignmentDispatchInput): AssignmentDispatchFlow {
  // 1. Leitura da Bíblia: SEMPRE fluxo clássico completo
  if (isBibleReadingPart(part)) {
    return 'CLASSIC_FULL';
  }

  // 2. Se a designação é para a função de "Ajudante", faz parte de uma dupla de estudante: clássico
  const funcao = normalizeText(part.funcao);
  if (funcao === 'ajudante') {
    return 'CLASSIC_FULL';
  }

  // 3. Se explicitamente tem ajudante definido ou atribuído
  if (part.has_assistant === true || Boolean(part.assistant_id) || Boolean(part.assistant_name)) {
    return 'CLASSIC_FULL';
  }

  // 4. Se for Discurso (seja na FSM ou em qualquer outra seção): é parte individual -> simplificado
  if (isSpeechPart(part)) {
    return 'SIMPLIFIED_EXTERNAL_APP';
  }

  // 5. Verificar se é uma modalidade de estudante da FSM que estruturalmente exige ajudante
  // (Conversas, Demonstrações, Cultivando o interesse, Explicando suas crenças, Fazendo discípulos)
  const tipo = normalizeText(part.tipo_parte);
  
  const isStudentDialogueModalidade = 
    tipo.includes('conversa') ||
    tipo.includes('iniciando') ||
    tipo.includes('cultivando') ||
    tipo.includes('explicando') ||
    tipo.includes('fazendo discipulo') ||
    tipo.includes('demonstracao');

  // Se for uma das tarefas de demonstração/conversa da FSM, mesmo que o ajudante ainda esteja vago/pendente,
  // pertence estruturalmente ao fluxo com parceiro
  if (isStudentDialogueModalidade) {
    return 'CLASSIC_FULL';
  }

  // 6. Todas as demais partes (Tesouros, Joias, EBC Dirigente/Leitor, NVC, Orações, Presidente, partes individuais)
  return 'SIMPLIFIED_EXTERNAL_APP';
}

/**
 * Papéis autorizados a receber o pacote gerencial S-140 (PDF e imagem da programação).
 * Restrito estritamente a: SRVM, Ajudante do SRVM, Administrador Técnico e Responsável pelo Quadro de Anúncios.
 * Rejeita explicitamente: Ajudante SRVM Lembretes (recebe apenas o Pacote Status),
 * outros anciãos, SMs comuns e grupos.
 */
const S140_AUTHORIZED_ROLES = [
  'superintendente da reuniao vida e ministerio',
  'srvm',
  'ajudante do superintendente da reuniao vida e ministerio',
  'ajudante srvm',
  'administrador tecnico',
  'admin',
  'technical_admin',
  'quadro de anuncios',
  'resp. quadro anuncios',
  'resp quadro anuncios',
  'responsavel pelo quadro de anuncios'
];

/**
 * Papéis autorizados a receber o Pacote Status (PDF interativo e quadro de status).
 * Restrito estritamente a: SRVM, Ajudante do SRVM, Ajudante SRVM Lembretes e Administrador Técnico.
 * Rejeita explicitamente: Responsável pelo Quadro de Anúncios (recebe apenas S-140),
 * outros anciãos, SMs comuns e grupos.
 */
const STATUS_PDF_AUTHORIZED_ROLES = [
  'superintendente da reuniao vida e ministerio',
  'srvm',
  'ajudante do superintendente da reuniao vida e ministerio',
  'ajudante srvm',
  'ajudante srvm lembretes',
  'administrador tecnico',
  'admin',
  'technical_admin'
];

/**
 * Valida se um destinatário está autorizado a receber o pacote S-140.
 */
export function isS140AuthorizedRecipient(roleOrFuncao?: string | null, permissions?: string[] | null): boolean {
  if (roleOrFuncao) {
    const normalizedRole = normalizeText(roleOrFuncao);
    // Ajudante SRVM Lembretes recebe apenas o Pacote Status, não o Pacote S-140
    if (normalizedRole.includes('lembrete')) {
      return false;
    }
    const isDirectRoleMatch = S140_AUTHORIZED_ROLES.some(authRole =>
      normalizedRole === authRole || normalizedRole.includes(authRole)
    );
    if (isDirectRoleMatch) {
      return true;
    }
  }

  if (permissions && Array.isArray(permissions)) {
    const hasAdminPerm = permissions.some(p => {
      const norm = normalizeText(p);
      if (norm.includes('lembrete')) return false;
      return norm === 'admin' || norm === 'technical_admin' || norm.includes('srvm');
    });
    if (hasAdminPerm) {
      return true;
    }
  }

  return false;
}

/**
 * Valida se um destinatário está autorizado a receber o Pacote Status PDF / Status Board.
 */
export function isStatusPdfAuthorizedRecipient(roleOrFuncao?: string | null, permissions?: string[] | null): boolean {
  if (roleOrFuncao) {
    const normalizedRole = normalizeText(roleOrFuncao);
    // Responsável pelo Quadro de Anúncios recebe apenas o S-140, nunca o Pacote Status
    if (normalizedRole.includes('quadro') || normalizedRole.includes('anuncio')) {
      return false;
    }
    const isDirectRoleMatch = STATUS_PDF_AUTHORIZED_ROLES.some(authRole =>
      normalizedRole === authRole || normalizedRole.includes(authRole)
    );
    if (isDirectRoleMatch) {
      return true;
    }
  }

  if (permissions && Array.isArray(permissions)) {
    const hasStatusPerm = permissions.some(p => {
      const norm = normalizeText(p);
      return norm === 'admin' || norm === 'technical_admin' || norm.includes('srvm');
    });
    if (hasStatusPerm) {
      return true;
    }
  }

  return false;
}
