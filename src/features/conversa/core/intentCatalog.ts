/**
 * Catálogo Fechado de Intenções — Conversa RVM
 *
 * Cada intenção declara obrigatoriamente:
 * - intentId: Identificador único e imutável
 * - category: 'query' | 'document' | 'explain' | 'action'
 * - actionType: O AgentActionType governante que define a permissão herdada
 * - slots: Nomes dos slots que podem ser extraídos
 * - cardType: Tipo de visualização derivada na UI
 * - risk: 'low' | 'medium' | 'high'
 * - examplePhrases: Exemplos em linguagem natural para calibração do L0/L2
 */

import type { AgentActionType } from '../../../services/agentActionService';

export type IntentCategory = 'query' | 'document' | 'explain' | 'action';
export type CardVisualType = 'micro-panel' | 'document-carousel' | 'explain' | 'action-preview' | 'clarify';
export type IntentRisk = 'low' | 'medium' | 'high';

export interface IntentContract {
  intentId: string;
  title: string;
  category: IntentCategory;
  actionType: AgentActionType;
  /** Quando definido, governa permissão via Portão Único DAV (`src/core/actions/`). */
  atomicActionId?: string;
  slots: string[];
  cardType: CardVisualType;
  risk: IntentRisk;
  examplePhrases: string[];
}

export const CONVERSA_INTENTS: readonly IntentContract[] = [
  // --- CONSULTAS (Leitura) ---
  {
    intentId: 'query-my-assignments',
    title: 'Minhas designações futuras',
    category: 'query',
    actionType: 'QUERY_PUBLISHER_ASSIGNMENTS',
    slots: ['personName', 'timeRange'],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'minhas designações',
      'o que eu tenho para fazer',
      'quais são minhas partes este mês',
      'quando é minha próxima parte',
      'minhas partes',
    ],
  },
  {
    intentId: 'query-week-assignments',
    title: 'Designações de uma semana específica',
    category: 'query',
    actionType: 'QUERY_WEEK_ASSIGNMENTS',
    slots: ['weekId', 'partType'],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'quem faz a leitura dia 20',
      'quem está escalado na semana que vem',
      'designações da semana de 17/11',
      'quem é o presidente esta semana',
      'quem dirige o estudo bíblico dia 24',
      'quem faz joias na próxima semana',
    ],
  },
  {
    intentId: 'query-vacant-parts',
    title: 'Partes vagas ou pendentes',
    category: 'query',
    actionType: 'QUERY_VACANT_PARTS',
    slots: ['weekId', 'section'],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'partes vagas da próxima semana',
      'quais partes ainda estão sem designação',
      'o que falta preencher este mês',
      'partes pendentes',
      'tem alguma parte vaga',
    ],
  },
  {
    intentId: 'query-last-participation',
    title: 'Última participação de um publicador',
    category: 'query',
    actionType: 'QUERY_LAST_PARTICIPATION',
    slots: ['personName', 'partType'],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'quando o João participou por último',
      'última vez que a Maria fez leitura',
      'histórico recente do Carlos',
      'quando o Pedro fez discurso por último',
    ],
  },
  {
    intentId: 'query-eligibility',
    title: 'Elegibilidade de um publicador para partes',
    category: 'query',
    actionType: 'QUERY_ELIGIBILITY',
    slots: ['personName', 'partType'],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'o Pedro pode fazer joias',
      'a irmã Ana pode ser ajudante',
      'quais partes o Marcos pode fazer',
      'elegibilidade do irmão Lucas',
    ],
  },
  {
    intentId: 'query-pending-weeks',
    title: 'Semanas pendentes de aprovação ou publicação',
    category: 'query',
    actionType: 'QUERY_PENDING_WEEKS',
    slots: ['month'],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'quais semanas ainda não foram publicadas',
      'semanas pendentes de aprovação',
      'status das semanas do mês',
      'quais semanas estão em rascunho',
    ],
  },
  {
    intentId: 'query-publisher-profile',
    title: 'Perfil, privilégios e disponibilidade de um publicador',
    category: 'query',
    actionType: 'QUERY_PUBLISHER_PROFILE',
    slots: ['personName'],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'perfil do João',
      'quais são os privilégios do Pedro',
      'disponibilidade da Maria',
      'dados do publicador Carlos',
    ],
  },
  {
    intentId: 'query-publisher-list',
    title: 'Listagem e contagem de publicadores',
    category: 'query',
    actionType: 'QUERY_PUBLISHER_LIST',
    slots: ['filter'],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'listar anciãos',
      'quantos publicadores ativos temos',
      'quem são os servos ministeriais',
      'listar irmãs',
    ],
  },
  {
    intentId: 'query-analytics',
    title: 'Estatísticas, eventos especiais e fila de necessidades locais',
    category: 'query',
    actionType: 'GET_ANALYTICS',
    slots: ['personName', 'partType'],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'estatísticas de participação',
      'quem participou mais',
      'quais os eventos especiais',
      'como está a fila de necessidades locais',
    ],
  },

  // --- DOCUMENTOS (Carrossel Cronológico) ---
  {
    intentId: 'view-s140',
    title: 'Programação da Reunião (S-140)',
    category: 'document',
    actionType: 'VIEW_S140',
    slots: ['weekId', 'month'],
    cardType: 'document-carousel',
    risk: 'low',
    examplePhrases: [
      'mostra o S-140 de novembro',
      'ver programação da semana que vem',
      'abrir o S-140',
      'programação da reunião de meio de semana',
      'ver S140',
      'S-140 desta semana',
    ],
  },
  {
    intentId: 'view-s89',
    title: 'Designação Individual de Estudante (S-89)',
    category: 'document',
    actionType: 'SHOW_MODAL',
    slots: ['personName', 'weekId', 'partType'],
    cardType: 'document-carousel',
    risk: 'low',
    examplePhrases: [
      'mostra o S-89 da Maria',
      'ver S89 do João',
      'meu S-89 da semana que vem',
      'cartão de designação da irmã Ana',
      'abrir S-89',
    ],
  },
  {
    intentId: 'view-s4',
    title: 'Relatório Mensal de Serviço de Campo (S-4)',
    category: 'document',
    actionType: 'SHOW_MODAL',
    slots: ['personName', 'month'],
    cardType: 'document-carousel',
    risk: 'low',
    examplePhrases: [
      'mostra o relatório S-4 de outubro do Carlos',
      'meu cartão S-4',
      'ver relatório de campo da irmã Beatriz',
      'S-4 deste mês',
    ],
  },
  {
    intentId: 'view-s1-consolidation',
    title: 'Consolidação de Relatório de Congregação (S-1)',
    category: 'document',
    actionType: 'SHOW_MODAL',
    slots: ['month'],
    cardType: 'document-carousel',
    risk: 'low',
    examplePhrases: [
      'mostra o fechamento S-1 de outubro',
      'ver relatório mensal da congregação',
      'relatório S-1 consolidado',
    ],
  },

  // --- EXPLICAÇÕES (Especialista com Fonte) ---
  {
    intentId: 'explain-ranking',
    title: 'Explicação de ranking / escolha de designado',
    category: 'explain',
    actionType: 'EXPLAIN_RANKING',
    slots: ['weekId', 'partType', 'personName'],
    cardType: 'explain',
    risk: 'low',
    examplePhrases: [
      'por que o Paulo foi escolhido',
      'como foi calculada a nota da Maria para leitura',
      'por que outro irmão não foi escalado',
      'critério de desempate do leitor',
    ],
  },
  {
    intentId: 'explain-engine-rules',
    title: 'Explicação das regras teocráticas do motor',
    category: 'explain',
    actionType: 'GET_ENGINE_RULES',
    slots: ['ruleName', 'partType'],
    cardType: 'explain',
    risk: 'low',
    examplePhrases: [
      'como funciona o rodízio',
      'o que diz o S-38 sobre ajudante de demonstração',
      'quais são as regras de gênero para partes de estudante',
      'o que é aquiescência tácita',
      'quais os critérios de intervalo entre discursos',
    ],
  },

  // --- ESCRITAS / AÇÕES COM PRÉVIA E CONFIRMAÇÃO ---
  {
    intentId: 'register-absence',
    title: 'Registrar período de ausência',
    category: 'action',
    actionType: 'UPDATE_AVAILABILITY',
    slots: ['personName', 'startDate', 'endDate', 'reason'],
    cardType: 'action-preview',
    risk: 'medium',
    examplePhrases: [
      'vou viajar de 18 a 25',
      'o João estará ausente em dezembro',
      'marcar ausência da Maria do dia 10 ao dia 20',
      'não poderei participar na última semana',
    ],
  },
  {
    intentId: 'approve-week-proposal',
    title: 'Aprovar proposta de semana',
    category: 'action',
    actionType: 'APPROVE_PROPOSAL',
    slots: ['weekId'],
    cardType: 'action-preview',
    risk: 'medium',
    examplePhrases: [
      'aprova a semana 47',
      'aprovar semana de 24/11',
      'aprovar rascunho da semana que vem',
    ],
  },
  {
    intentId: 'reassign-part-assignee',
    title: 'Substituir designado de uma parte',
    category: 'action',
    actionType: 'ASSIGN_PART',
    slots: ['weekId', 'partType', 'currentAssignee', 'newAssignee'],
    cardType: 'action-preview',
    risk: 'medium',
    examplePhrases: [
      'troca o leitor do dia 20 pelo Marcos',
      'substituir a irmã Ana pela Carla na demonstração',
      'mudar designado da leitura',
    ],
  },
  {
    intentId: 'undo-last-action',
    title: 'Desfazer última alteração',
    category: 'action',
    actionType: 'UNDO_LAST',
    slots: [],
    cardType: 'action-preview',
    risk: 'medium',
    examplePhrases: [
      'desfaz',
      'desfazer última ação',
      'voltar como estava antes',
      'cancelar alteração anterior',
    ],
  },
  {
    intentId: 'confirm-my-assignment',
    title: 'Confirmar minha designação (S-89 / Z-API)',
    category: 'action',
    actionType: 'SHOW_MODAL',
    slots: ['weekId', 'partType'],
    cardType: 'action-preview',
    risk: 'low',
    examplePhrases: [
      'confirmar minha designação',
      'confirmar minha parte de joias',
      'confirmo minha designação da semana 23/11',
    ],
  },
  {
    intentId: 'refuse-my-assignment',
    title: 'Recusar minha designação (S-89 / Z-API)',
    category: 'action',
    actionType: 'SHOW_MODAL',
    slots: ['weekId', 'partType', 'reason'],
    cardType: 'action-preview',
    risk: 'medium',
    examplePhrases: [
      'recusar minha designação',
      'não poderei fazer minha parte',
      'avisar que não poderei fazer a leitura',
    ],
  },
  {
    intentId: 'generate-week',
    title: 'Gerar designações automáticas da semana',
    category: 'action',
    actionType: 'GENERATE_WEEK',
    slots: ['weekId'],
    cardType: 'action-preview',
    risk: 'medium',
    examplePhrases: [
      'gerar semana 30/11',
      'gerar designações da próxima semana',
      'rodar motor na semana',
    ],
  },
  {
    intentId: 'clear-week',
    title: 'Limpar designações de uma semana',
    category: 'action',
    actionType: 'CLEAR_WEEK',
    slots: ['weekId'],
    cardType: 'action-preview',
    risk: 'high',
    examplePhrases: [
      'limpar semana 30/11',
      'limpar designações da semana',
      'resetar semana',
    ],
  },
  {
    intentId: 'reject-part-proposal',
    title: 'Rejeitar proposta de uma parte',
    category: 'action',
    actionType: 'REJECT_PROPOSAL',
    slots: ['weekId', 'partType', 'reason'],
    cardType: 'action-preview',
    risk: 'medium',
    examplePhrases: [
      'rejeitar proposta da leitura na semana 30/11',
      'recusar proposta de joias',
    ],
  },
  {
    intentId: 'complete-part',
    title: 'Concluir parte ou semana realizada',
    category: 'action',
    actionType: 'COMPLETE_PART',
    slots: ['weekId', 'partType'],
    cardType: 'action-preview',
    risk: 'medium',
    examplePhrases: [
      'concluir parte de leitura da semana passada',
      'marcar semana como concluída',
    ],
  },
  {
    intentId: 'manage-local-needs',
    title: 'Gerenciar fila de Necessidades Locais',
    category: 'action',
    actionType: 'MANAGE_LOCAL_NEEDS',
    slots: ['personName', 'weekId', 'reason'],
    cardType: 'action-preview',
    risk: 'medium',
    examplePhrases: [
      'adicionar necessidade local para Marcos sobre adoração em família',
      'agendar necessidade local para o João na semana 30/11',
    ],
  },
  {
    intentId: 'proactive-briefing',
    title: 'Briefing e pendências do usuário',
    category: 'query',
    actionType: 'QUERY_PUBLISHER_ASSIGNMENTS',
    slots: ['personName'],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'quais minhas pendências',
      'o que tenho que fazer',
      'meu briefing',
      'minhas pendências',
    ],
  },
  {
    intentId: 'clarify-ambiguity',
    title: 'Resposta a esclarecimento / escolha',
    category: 'query',
    actionType: 'FETCH_DATA',
    slots: ['choiceIndex', 'confirmation'],
    cardType: 'clarify',
    risk: 'low',
    examplePhrases: [
      'opção 1',
      'o segundo',
      '1',
      '2',
      'sim',
      'não',
    ],
  },
  {
    intentId: 'query-sync-status',
    title: 'Status da sincronização externa',
    category: 'query',
    actionType: 'FETCH_DATA',
    slots: [],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'como está a sincronização',
      'status da sincronização',
    ],
  },
  {
    intentId: 'control-voice-mode',
    title: 'Controlar modo de voz (ouvir e falar) ou texto',
    category: 'explain',
    actionType: 'GET_ENGINE_RULES',
    slots: ['voiceCommand'],
    cardType: 'explain',
    risk: 'low',
    examplePhrases: [
      'pausar voz',
      'parar de ouvir',
      'parar de falar',
      'modo texto',
      'ativar voz',
      'voltar a ouvir',
      'voltar a falar',
    ],
  },
  // --- DIRETÓRIO SOBERANO & GOVERNANÇA DE UI (Onda 0 / Portão DAV) ---
  {
    intentId: 'directory-set-field-group',
    title: 'Alterar grupo de campo de um publicador',
    category: 'action',
    actionType: 'UPDATE_PUBLISHER',
    atomicActionId: 'directory.setFieldGroup',
    slots: ['personName', 'fieldGroupName'],
    cardType: 'action-preview',
    risk: 'medium',
    examplePhrases: [
      'mover o João para o grupo 3',
      'alterar grupo de campo da Maria para grupo 2',
      'mudar grupo do Carlos para Grupo 1',
    ],
  },
  {
    intentId: 'governance-set-ui-access',
    title: 'Conceder ou revogar acesso de entrada a uma UI',
    category: 'action',
    actionType: 'MANAGE_PERMISSIONS',
    atomicActionId: 'governance.setUiAccess',
    slots: ['personName', 'uiShell', 'grant'],
    cardType: 'action-preview',
    risk: 'high',
    examplePhrases: [
      'liberar acesso à UI 4 para o Edmardo',
      'conceder acesso à Conversa para o Israel',
      'revogar acesso ao celular para o Carlos',
    ],
  },
  {
    intentId: 'governance-list-ui-access',
    title: 'Listar acessos concedidos às UIs',
    category: 'query',
    actionType: 'MANAGE_PERMISSIONS',
    atomicActionId: 'governance.listUiAccess',
    slots: [],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'quem tem acesso às UIs',
      'listar acessos de UI',
      'quem pode acessar a UI 4',
    ],
  },
  {
    intentId: 'secretariat-record-attendance',
    title: 'Lançar assistência de reunião (S-88)',
    category: 'action',
    actionType: 'UPDATE_PUBLISHER',
    atomicActionId: 'attendance.recordMeeting',
    slots: ['targetDate'],
    cardType: 'action-preview',
    risk: 'medium',
    examplePhrases: [
      'registrar assistência de hoje: 82 presenciais e 14 online',
      'lançar assistência meio de semana 95',
      'anotar assistência fim de semana 110 presenciais e 12 online',
    ],
  },
  {
    intentId: 'secretariat-query-s88',
    title: 'Consultar médias mensais de assistência (S-88)',
    category: 'query',
    actionType: 'GET_ANALYTICS',
    atomicActionId: 'attendance.getS88Summary',
    slots: ['month'],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'resumo s-88',
      'média de assistência do mês',
      'ver assistência s88',
    ],
  },
  {
    intentId: 'secretariat-submit-s4',
    title: 'Enviar relatório mensal de campo (S-4)',
    category: 'action',
    actionType: 'UPDATE_PUBLISHER',
    atomicActionId: 'report.submitS4',
    slots: ['month'],
    cardType: 'action-preview',
    risk: 'medium',
    examplePhrases: [
      'enviar meu relatório s-4: preguei, 2 estudos',
      'lançar meu relatório de campo: preguei e fiz 1 estudo',
      'entregar relatório s4 30 horas pioneiro auxiliar',
    ],
  },
  {
    intentId: 'secretariat-list-missing-reports',
    title: 'Listar relatórios S-4 em falta',
    category: 'query',
    actionType: 'GET_ANALYTICS',
    atomicActionId: 'report.listMissing',
    slots: ['month'],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'quem falta entregar relatório',
      'listar relatórios em falta',
      'relatórios s-4 pendentes',
    ],
  },
  {
    intentId: 'schedules-list-support',
    title: 'Consultar escalas de apoio (A/V, Indicadores, Limpeza, RSC)',
    category: 'query',
    actionType: 'QUERY_WEEK_ASSIGNMENTS',
    atomicActionId: 'support.listSlots',
    slots: ['weekId'],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'ver escala de áudio e vídeo',
      'quem está nos indicadores e microfones',
      'escala de limpeza da semana',
    ],
  },
  {
    intentId: 'schedules-list-weekend',
    title: 'Consultar programação da Reunião de Fim de Semana',
    category: 'query',
    actionType: 'QUERY_WEEK_ASSIGNMENTS',
    atomicActionId: 'weekend.listPrograms',
    slots: ['weekId'],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'programação de fim de semana',
      'quem preside no domingo',
      'qual o discurso público desta semana',
    ],
  },
  {
    intentId: 'calendar-export-ics',
    title: 'Exportar minha agenda unificada em formato .ics',
    category: 'document',
    actionType: 'QUERY_PUBLISHER_ASSIGNMENTS',
    atomicActionId: 'calendar.exportIcs',
    slots: [],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'exportar meu calendário ics',
      'baixar minha agenda em .ics',
      'gerar arquivo de calendário',
    ],
  },
  {
    intentId: 'territory-list-available',
    title: 'Consultar territórios disponíveis',
    category: 'query',
    actionType: 'FETCH_DATA',
    atomicActionId: 'territory.listAvailable',
    slots: [],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'territórios disponíveis',
      'quais territórios estão livres',
      'ver territórios para pegar',
    ],
  },
  {
    intentId: 'territory-list-my',
    title: 'Consultar meus territórios e prazos',
    category: 'query',
    actionType: 'FETCH_DATA',
    atomicActionId: 'territory.listMyRecords',
    slots: [],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'meus territórios',
      'qual território eu estou com',
      'prazo do meu território',
    ],
  },
  {
    intentId: 'territory-request',
    title: 'Pedir um território',
    category: 'action',
    actionType: 'UPDATE_PUBLISHER',
    atomicActionId: 'territory.request',
    slots: ['territoryNumber'],
    cardType: 'action-preview',
    risk: 'low',
    examplePhrases: [
      'quero pedir um território',
      'pedir o território 12',
      'solicitar território para pregar',
    ],
  },
  {
    intentId: 'territory-return',
    title: 'Devolver território concluído',
    category: 'action',
    actionType: 'UPDATE_PUBLISHER',
    atomicActionId: 'territory.return',
    slots: ['territoryNumber'],
    cardType: 'action-preview',
    risk: 'medium',
    examplePhrases: [
      'devolver o território 12',
      'terminei o território',
      'devolver meu território',
    ],
  },
  {
    intentId: 'territory-list-requests',
    title: 'Consultar pedidos de território pendentes',
    category: 'query',
    actionType: 'FETCH_DATA',
    atomicActionId: 'territory.approveRequest',
    slots: [],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'pedidos de território pendentes',
      'fila de pedidos de território',
      'quem pediu território',
    ],
  },
  {
    intentId: 'territory-s13-summary',
    title: 'Resumo do Registro S-13 (vencidos e nunca trabalhados)',
    category: 'query',
    actionType: 'GET_ANALYTICS',
    atomicActionId: 'territory.renderS13',
    slots: [],
    cardType: 'micro-panel',
    risk: 'low',
    examplePhrases: [
      'resumo do S-13',
      'territórios vencidos',
      'registro de territórios',
    ],
  },
] as const;

export type ConversaIntentId = (typeof CONVERSA_INTENTS)[number]['intentId'];

const INTENTS_BY_ID = new Map<string, IntentContract>(
  CONVERSA_INTENTS.map((intent) => [intent.intentId, intent])
);

export function getIntentContract(intentId: string): IntentContract | undefined {
  return INTENTS_BY_ID.get(intentId);
}

export function getAllIntents(): readonly IntentContract[] {
  return CONVERSA_INTENTS;
}
