/**
 * Layout JSON Padrão do RVM para UI 3 (100% sanitizado — zero dado pessoal).
 *
 * Espelha a anatomia visual Android de referência (grade 5×5, linha superior de pastas 2×2,
 * widget central 3×4 de agenda/próximas designações com `+`, ícones laterais e dock fixo)
 * mapeando cada ícone diretamente para uma Micro-Função Atômica DAV (`src/core/actions/`).
 */

import type { LauncherAppDef, LauncherConfig } from './types';

export const RVM_DEFAULT_APPS: LauncherAppDef[] = [
  // Pasta: Minhas Partes
  {
    id: 'my-assignments',
    name: 'Minhas Partes',
    actionId: 'self.queryMyAssignments',
    description: 'Consultar suas próximas designações na reunião',
    icon: { symbol: '📋', bg: '#2563eb' },
  },
  {
    id: 'confirm-assignment',
    name: 'Confirmar S-89',
    actionId: 'self.confirmOrRefuseAssignment',
    description: 'Confirmar ou informar impossibilidade de parte designada',
    icon: { symbol: '✓', bg: '#16a34a' },
  },
  {
    id: 'register-absence',
    name: 'Ausências',
    actionId: 'absence.upsert',
    description: 'Registrar período de indisponibilidade com espelho no motor',
    icon: { symbol: '✈', bg: '#ea580c' },
  },
  {
    id: 'remove-absence',
    name: 'Remover Aus.',
    actionId: 'absence.delete',
    description: 'Remover período de ausência registrado',
    icon: { symbol: '↺', bg: '#d97706' },
  },
  {
    id: 'calendar-ics',
    name: 'Meu .ics',
    actionId: 'calendar.exportIcs',
    description: 'Exportar agenda unificada (.ics) para Google/Apple Calendar',
    icon: { symbol: 'ICS', bg: '#0284c7' },
  },

  // Pasta: Apoio & Fim de Semana (Onda 2 · M6)
  {
    id: 'support-list',
    name: 'Apoio A/V',
    actionId: 'support.listSlots',
    description: 'Consultar escalas de Áudio/Vídeo, Indicadores e Limpeza',
    icon: { symbol: '🎧', bg: '#0369a1' },
  },
  {
    id: 'support-av',
    name: 'Escalar A/V',
    actionId: 'support.assignAvSlot',
    description: 'Designar operador de áudio, vídeo ou transmissão',
    icon: { symbol: '🎛', bg: '#1d4ed8' },
  },
  {
    id: 'support-attendants',
    name: 'Indicadores',
    actionId: 'support.assignAttendantSlot',
    description: 'Designar indicadores e microfones volantes',
    icon: { symbol: '🎤', bg: '#2563eb' },
  },
  {
    id: 'support-cleaning',
    name: 'Limpeza',
    actionId: 'support.assignCleaningSlot',
    description: 'Escalar limpeza do salão por grupo ou irmão',
    icon: { symbol: '🧹', bg: '#059669' },
  },
  {
    id: 'weekend-list',
    name: 'Fim Semana',
    actionId: 'weekend.listPrograms',
    description: 'Consultar presidente, leitor de A Sentinela e discurso público',
    icon: { symbol: '☀', bg: '#7c3aed' },
  },
  {
    id: 'weekend-manage',
    name: 'Gerir FDS',
    actionId: 'weekend.upsertProgram',
    description: 'Agendar presidente, leitor, orador e esboço do fim de semana',
    icon: { symbol: '🎙', bg: '#6d28d9' },
  },
  {
    id: 'pw-shift',
    name: 'Test. Público',
    actionId: 'pw.assignShift',
    description: 'Escalar turnos e pontos do Testemunho Público',
    icon: { symbol: '🛒', bg: '#0f766e' },
  },

  // Pasta: Territórios S-13 (Onda 3 · M7)
  {
    id: 'territory-mine',
    name: 'Meus Terr.',
    actionId: 'territory.listMyRecords',
    description: 'Consultar territórios designados a você e seus prazos',
    icon: { symbol: '🗺', bg: '#0f766e' },
  },
  {
    id: 'territory-available',
    name: 'Terr. Livres',
    actionId: 'territory.listAvailable',
    description: 'Consultar territórios disponíveis para pedir',
    icon: { symbol: '📍', bg: '#16a34a' },
  },
  {
    id: 'territory-request',
    name: 'Pedir Terr.',
    actionId: 'territory.request',
    description: 'Pedir um território para pregar',
    icon: { symbol: '✋', bg: '#2563eb' },
  },
  {
    id: 'territory-return',
    name: 'Devolver',
    actionId: 'territory.return',
    description: 'Devolver território concluído',
    icon: { symbol: '↩', bg: '#d97706' },
  },
  {
    id: 'territory-dnc',
    name: 'Não Visitar',
    actionId: 'territory.markDoNotCall',
    description: 'Marcar endereço como "Não Visitar"',
    icon: { symbol: '⛔', bg: '#dc2626' },
  },
  {
    id: 'territory-requests',
    name: 'Pedidos',
    actionId: 'territory.listRequests',
    description: 'Consultar pedidos de território',
    icon: { symbol: '📨', bg: '#ca8a04' },
  },
  {
    id: 'territory-approve',
    name: 'Decidir Pedido',
    actionId: 'territory.approveRequest',
    description: 'Aprovar ou rejeitar pedido de território',
    icon: { symbol: '✔', bg: '#7c3aed' },
  },
  {
    id: 'territory-checkout',
    name: 'Designar Terr.',
    actionId: 'territory.checkout',
    description: 'Designar território a um publicador',
    icon: { symbol: '📌', bg: '#1d4ed8' },
  },
  {
    id: 'territory-s13',
    name: 'S-13',
    actionId: 'territory.renderS13',
    description: 'Registro de Designação de Território (S-13) e vencidos',
    icon: { symbol: 'S13', bg: '#334155' },
  },

  // Pasta: Secretaria & Campo
  {
    id: 'submit-s4',
    name: 'Campo S-4',
    actionId: 'report.submitS4',
    description: 'Enviar relatório mensal de serviço de campo (S-4)',
    icon: { symbol: 'S4', bg: '#7c3aed' },
  },
  {
    id: 'record-attendance',
    name: 'Assistência',
    actionId: 'attendance.recordMeeting',
    description: 'Lançar assistência presencial e online da reunião (S-88)',
    icon: { symbol: '👥', bg: '#0891b2' },
  },
  {
    id: 's88-summary',
    name: 'Médias S-88',
    actionId: 'attendance.getS88Summary',
    description: 'Consultar médias mensais de assistência (S-88)',
    icon: { symbol: 'S88', bg: '#0284c7' },
  },
  {
    id: 'missing-reports',
    name: 'Em Falta',
    actionId: 'report.listMissing',
    description: 'Listar publicadores pendentes no relatório mensal',
    icon: { symbol: '!', bg: '#dc2626' },
  },
  {
    id: 'close-month',
    name: 'Fechar S-1',
    actionId: 'report.closeMonth',
    description: 'Consolidar e fechar o relatório mensal S-1 da congregação',
    icon: { symbol: 'S1', bg: '#4f46e5' },
  },

  // Pasta: Diretório
  {
    id: 'directory-list',
    name: 'Publicadores',
    actionId: 'directory.listUnified',
    description: 'Consultar diretório unificado de publicadores',
    icon: { symbol: '🪪', bg: '#0d9488' },
  },
  {
    id: 'set-field-group',
    name: 'Grupos',
    actionId: 'directory.setFieldGroup',
    description: 'Alterar grupo de campo de um publicador',
    icon: { symbol: '⊞', bg: '#059669' },
  },
  {
    id: 'emergency-contact',
    name: 'Emergência',
    actionId: 'directory.upsertEmergencyContact',
    description: 'Cadastrar ou atualizar contato de emergência',
    icon: { symbol: '✚', bg: '#e11d48' },
  },
  {
    id: 'family-delegation',
    name: 'Delegação',
    actionId: 'directory.setFamilyDelegation',
    description: 'Configurar delegação familiar de confirmações e S-4',
    icon: { symbol: '🤝', bg: '#9333ea' },
  },

  // Pasta: Meio de Semana
  {
    id: 'midweek-query',
    name: 'S-140 Semana',
    actionId: 'midweek.queryWeek',
    description: 'Visualizar programação da reunião de meio de semana',
    icon: { symbol: '📅', bg: '#1d4ed8' },
  },
  {
    id: 'midweek-manage',
    name: 'Gerir RVM',
    actionId: 'midweek.manageWeek',
    description: 'Gerenciar escalas e substituições da reunião de meio de semana',
    icon: { symbol: '⚙', bg: '#334155' },
  },
  {
    id: 'notif-areas',
    name: 'Avisos Área',
    actionId: 'directory.setNotificationRecipient',
    description: 'Gerenciar destinatários de alertas por área',
    icon: { symbol: '🔔', bg: '#ca8a04' },
  },

  // Pasta: Governança Técnica (somente Admin Técnico V-6)
  {
    id: 'gov-list-ui',
    name: 'Acessos UI',
    actionId: 'governance.listUiAccess',
    description: 'Listar concessões técnicas de entrada nas UIs',
    icon: { symbol: '🛡', bg: '#1e293b' },
  },
  {
    id: 'gov-set-ui',
    name: 'Liberar UI',
    actionId: 'governance.setUiAccess',
    description: 'Conceder ou revogar acesso de entrada a uma UI (V-6)',
    icon: { symbol: '🔑', bg: '#0f172a' },
  },
  {
    id: 'gov-json',
    name: 'Editor JSON',
    shortcut: 'json-editor',
    description: 'Inspecionar, importar e ajustar o manifesto JSON desta tela',
    icon: { symbol: '{}', bg: '#475569' },
  },

  // Atalhos entre UIs (filtrados por Nível 1 governance.ui.*)
  {
    id: 'open-conversa',
    name: 'Conversa IA',
    shortcut: 'conversa',
    requiredShell: 'conversa',
    description: 'Abrir a UI 2 Conversa RVM por texto e voz',
    icon: { symbol: '💬', bg: '#0f766e' },
  },
  {
    id: 'open-classic-rvm',
    name: 'Console RVM',
    shortcut: 'classic_rvm',
    requiredShell: 'classic_rvm',
    description: 'Abrir o Console Original RVM (UI 1)',
    icon: { symbol: 'RVM', bg: '#1e3a8a' },
  },
];

export function createDefaultRvmLauncherConfig(): LauncherConfig {
  return {
    schemaVersion: '1.0',
    columns: 5,
    rows: 5,
    locale: 'pt-BR',
    wallpaper: 'gradient:ocean',
    search: { enabled: true },
    apps: RVM_DEFAULT_APPS.map((a) => ({ ...a, icon: { ...a.icon } })),
    pages: [
      {
        id: 'home-1',
        items: [
          {
            type: 'folder',
            id: 'f-partes',
            name: 'Minhas Partes',
            x: 0,
            y: 0,
            apps: ['my-assignments', 'confirm-assignment', 'register-absence', 'calendar-ics', 'remove-absence'],
          },
          {
            type: 'folder',
            id: 'f-secretaria',
            name: 'Secretaria',
            x: 1,
            y: 0,
            apps: ['submit-s4', 'record-attendance', 's88-summary', 'missing-reports', 'close-month'],
          },
          {
            type: 'folder',
            id: 'f-diretorio',
            name: 'Diretório',
            x: 2,
            y: 0,
            apps: ['directory-list', 'set-field-group', 'emergency-contact', 'family-delegation'],
          },
          {
            type: 'folder',
            id: 'f-reuniao',
            name: 'Reunião & Apoio',
            x: 3,
            y: 0,
            apps: [
              'midweek-query',
              'weekend-list',
              'support-list',
              'support-av',
              'support-attendants',
              'support-cleaning',
              'weekend-manage',
              'pw-shift',
              'midweek-manage',
              'notif-areas',
            ],
          },
          {
            type: 'folder',
            id: 'f-gov',
            name: 'Governança',
            x: 4,
            y: 0,
            apps: ['gov-list-ui', 'gov-set-ui', 'gov-json', 'open-classic-rvm'],
          },
          {
            type: 'folder',
            id: 'f-territorios',
            name: 'Territórios',
            x: 0,
            y: 4,
            apps: [
              'territory-mine',
              'territory-available',
              'territory-request',
              'territory-return',
              'territory-dnc',
              'territory-requests',
              'territory-approve',
              'territory-checkout',
              'territory-s13',
            ],
          },
          {
            type: 'app',
            id: 'a-s4',
            x: 0,
            y: 1,
            appId: 'submit-s4',
          },
          {
            type: 'widget',
            id: 'w-agenda',
            x: 1,
            y: 1,
            w: 3,
            h: 4,
            widget: 'calendar',
            quickAddActionId: 'absence.upsert',
          },
          {
            type: 'app',
            id: 'a-s88',
            x: 4,
            y: 1,
            appId: 'record-attendance',
          },
          {
            type: 'app',
            id: 'a-ausencia',
            x: 0,
            y: 2,
            appId: 'register-absence',
          },
          {
            type: 'app',
            id: 'a-faltantes',
            x: 4,
            y: 2,
            appId: 'missing-reports',
          },
          {
            type: 'app',
            id: 'a-conversa',
            x: 0,
            y: 3,
            appId: 'open-conversa',
          },
          {
            type: 'app',
            id: 'a-emergencia',
            x: 4,
            y: 3,
            appId: 'emergency-contact',
          },
        ],
      },
    ],
    dock: [
      { id: 'd-conversa', appId: 'open-conversa' },
      { id: 'd-partes', appId: 'my-assignments' },
      { id: 'd-s4', appId: 'submit-s4' },
      { id: 'd-ausencia', appId: 'register-absence' },
    ],
    events: [],
  };
}
