/**
 * Catálogo Fechado de Micro-Funções Atômicas — DAV (`src/core/actions/actionRegistry.ts`).
 *
 * Fonte única da verdade que governa visibilidade e execução nas 4 UIs:
 * - UI 1 (`classic_rvm`)
 * - UI 2 (`conversa`)
 * - UI 3 (`mobile`)
 * - UI 4 (`desktop_suite`)
 */

import type { AtomicActionSpec } from './types';

export const ATOMIC_ACTIONS: readonly AtomicActionSpec[] = [
    // =========================================================================
    // 1. DIRETÓRIO SOBERANO (M0–M2 — RPCs transacionais já ativas em produção)
    // =========================================================================
    {
        actionId: 'directory.listUnified',
        title: 'Consultar diretório unificado de publicadores',
        domain: 'directory',
        kind: 'query',
        requiredCapability: 'congregation.view_all',
        scopeRule: 'congregation',
        risk: 'low',
        requiresConfirmation: false,
        legacyAgentAction: 'QUERY_PUBLISHER_LIST',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'directory',
            ui4Module: 'publishers',
        },
    },
    {
        actionId: 'directory.queryPublisherProfile',
        title: 'Consultar perfil, privilégios e papéis de um publicador',
        domain: 'directory',
        kind: 'query',
        requiredCapability: 'congregation.view_all',
        scopeRule: 'congregation',
        risk: 'low',
        requiresConfirmation: false,
        legacyAgentAction: 'QUERY_PUBLISHER_PROFILE',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'directory',
            ui4Module: 'publishers',
        },
    },
    {
        actionId: 'directory.upsertPublisher',
        title: 'Cadastrar ou atualizar publicador no diretório soberano',
        domain: 'directory',
        kind: 'command',
        requiredCapability: 'congregation.admin',
        scopeRule: 'congregation',
        risk: 'high',
        requiresConfirmation: true,
        rpcName: 'directory_upsert_publisher',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'directory',
            ui4Module: 'publishers',
        },
    },
    {
        actionId: 'directory.setPrivileges',
        title: 'Atualizar privilégios de um publicador',
        domain: 'directory',
        kind: 'command',
        requiredCapability: 'congregation.update_privileges',
        scopeRule: 'congregation',
        risk: 'medium',
        requiresConfirmation: true,
        rpcName: 'directory_set_publisher_privileges',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'directory',
            ui4Module: 'publishers',
        },
    },
    {
        actionId: 'directory.setRoles',
        title: 'Atualizar responsabilidades congregacionais de um publicador',
        domain: 'directory',
        kind: 'command',
        requiredCapability: 'congregation.admin',
        scopeRule: 'congregation',
        risk: 'high',
        requiresConfirmation: true,
        rpcName: 'directory_set_publisher_roles',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'directory',
            ui4Module: 'publishers',
        },
    },
    {
        actionId: 'directory.setFieldGroup',
        title: 'Alterar grupo de campo de um publicador',
        domain: 'directory',
        kind: 'command',
        requiredCapability: 'congregation.admin',
        scopeRule: 'congregation',
        risk: 'medium',
        requiresConfirmation: true,
        rpcName: 'directory_set_publisher_field_group',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'directory',
            ui4Module: 'publishers',
        },
    },
    {
        actionId: 'directory.setCapabilities',
        title: 'Gerenciar capabilities de um publicador',
        domain: 'governance',
        kind: 'command',
        requiredCapability: 'governance.permissions',
        scopeRule: 'technical_admin',
        risk: 'high',
        requiresConfirmation: true,
        rpcName: 'directory_set_publisher_capabilities',
        uiExposure: {
            shells: ['classic_rvm', 'conversa'],
            ui3MiniApp: 'governance_console',
        },
    },

    // =========================================================================
    // 2. GOVERNANÇA TÉCNICA (Exclusivo Admin Técnico — Trava Dura SQL V-6)
    // =========================================================================
    {
        actionId: 'governance.setUiAccess',
        title: 'Conceder ou revogar acesso de entrada a uma UI',
        domain: 'governance',
        kind: 'command',
        requiredCapability: 'governance.permissions',
        scopeRule: 'technical_admin',
        risk: 'high',
        requiresConfirmation: true,
        rpcName: 'governance_set_ui_access',
        uiExposure: {
            shells: ['classic_rvm', 'conversa'],
            ui3MiniApp: 'governance_console',
        },
    },
    {
        actionId: 'governance.listUiAccess',
        title: 'Listar acessos de entrada concedidos às UIs',
        domain: 'governance',
        kind: 'query',
        requiredCapability: 'governance.permissions',
        scopeRule: 'technical_admin',
        risk: 'low',
        requiresConfirmation: false,
        rpcName: 'governance_list_ui_access',
        uiExposure: {
            shells: ['classic_rvm', 'conversa'],
            ui3MiniApp: 'governance_console',
        },
    },

    // =========================================================================
    // 3. OPERAÇÕES PESSOAIS DO PUBLICADOR (`self_only`)
    // =========================================================================
    {
        actionId: 'self.queryMyAssignments',
        title: 'Consultar minhas designações futuras',
        domain: 'self',
        kind: 'query',
        requiredCapability: 'self',
        scopeRule: 'self_only',
        risk: 'low',
        requiresConfirmation: false,
        legacyAgentAction: 'QUERY_PUBLISHER_ASSIGNMENTS',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'midweek',
            ui4Module: 'home',
        },
    },
    {
        actionId: 'self.confirmOrRefuseAssignment',
        title: 'Confirmar ou informar impossibilidade em designação própria',
        domain: 'self',
        kind: 'command',
        requiredCapability: 'self',
        scopeRule: 'self_only',
        risk: 'medium',
        requiresConfirmation: true,
        rpcName: 'submit_confirmation_portal_response',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'midweek',
            ui4Module: 'home',
        },
    },
    {
        actionId: 'self.registerAbsence',
        title: 'Registrar indisponibilidade pessoal',
        domain: 'self',
        kind: 'command',
        requiredCapability: 'self',
        scopeRule: 'self_only',
        risk: 'medium',
        requiresConfirmation: true,
        legacyAgentAction: 'UPDATE_AVAILABILITY',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'calendar',
            ui4Module: 'home',
        },
    },

    // =========================================================================
    // 4. REUNIÃO DE MEIO DE SEMANA (Motor M-0…M-12 preservado intacto)
    // =========================================================================
    {
        actionId: 'midweek.queryWeek',
        title: 'Consultar programação da reunião de meio de semana',
        domain: 'midweek',
        kind: 'query',
        requiredCapability: 'schedules.view',
        scopeRule: 'congregation',
        risk: 'low',
        requiresConfirmation: false,
        legacyAgentAction: 'QUERY_WEEK_ASSIGNMENTS',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'midweek',
            ui4Module: 'midweek',
        },
    },
    {
        actionId: 'midweek.manageWeek',
        title: 'Gerar, aprovar, publicar ou substituir partes do meio de semana',
        domain: 'midweek',
        kind: 'command',
        requiredCapability: 'schedules.midweek.manage',
        scopeRule: 'congregation',
        risk: 'high',
        requiresConfirmation: true,
        legacyAgentAction: 'GENERATE_WEEK',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'midweek',
            ui4Module: 'midweek',
        },
    },

    // =========================================================================
    // 5. RELATÓRIOS & ASSISTÊNCIA (Pré-registrado para Onda 1)
    // =========================================================================
    {
        actionId: 'reports.viewGroup',
        title: 'Visualizar relatórios do próprio grupo de campo',
        domain: 'reports',
        kind: 'query',
        requiredCapability: 'reports.group.view',
        scopeRule: 'group_only',
        risk: 'low',
        requiresConfirmation: false,
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'reports',
            ui4Module: 'reports',
        },
    },
    {
        actionId: 'reports.enterGroup',
        title: 'Lançar relatórios do próprio grupo de campo',
        domain: 'reports',
        kind: 'command',
        requiredCapability: 'reports.group.enter',
        scopeRule: 'group_only',
        risk: 'medium',
        requiresConfirmation: true,
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'reports',
            ui4Module: 'reports',
        },
    },
    {
        actionId: 'reports.enterCongregation',
        title: 'Lançar e consolidar relatórios S-4 / S-1 da congregação',
        domain: 'reports',
        kind: 'command',
        requiredCapability: 'reports.field_service.enter',
        scopeRule: 'congregation',
        risk: 'high',
        requiresConfirmation: true,
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'reports',
            ui4Module: 'reports',
        },
    },

    // =========================================================================
    // 6. SECRETARIA COMPLETA — M4 & BLOCO 1 (Onda 1 · Bloco 1B)
    // =========================================================================
    {
        actionId: 'absence.upsert',
        title: 'Registrar ou atualizar intervalo de ausência',
        domain: 'calendar',
        kind: 'command',
        requiredCapability: 'self',
        scopeRule: 'self_only',
        risk: 'medium',
        requiresConfirmation: true,
        rpcName: 'secretariat_upsert_absence',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'calendar',
            ui4Module: 'home',
        },
    },
    {
        actionId: 'absence.delete',
        title: 'Remover intervalo de ausência registrado',
        domain: 'calendar',
        kind: 'command',
        requiredCapability: 'self',
        scopeRule: 'self_only',
        risk: 'medium',
        requiresConfirmation: true,
        rpcName: 'secretariat_delete_absence',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'calendar',
            ui4Module: 'home',
        },
    },
    {
        actionId: 'attendance.recordMeeting',
        title: 'Lançar assistência de reunião (S-88)',
        domain: 'reports',
        kind: 'command',
        requiredCapability: 'attendance.enter',
        scopeRule: 'congregation',
        risk: 'medium',
        requiresConfirmation: true,
        rpcName: 'secretariat_record_attendance',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'reports',
            ui4Module: 'reports',
        },
    },
    {
        actionId: 'attendance.getS88Summary',
        title: 'Consultar médias mensais de assistência (S-88)',
        domain: 'reports',
        kind: 'query',
        requiredCapability: 'attendance.enter',
        scopeRule: 'congregation',
        risk: 'low',
        requiresConfirmation: false,
        rpcName: 'secretariat_get_s88_summary',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'reports',
            ui4Module: 'reports',
        },
    },
    {
        actionId: 'report.submitS4',
        title: 'Enviar relatório mensal de campo (S-4)',
        domain: 'self',
        kind: 'command',
        requiredCapability: 'self',
        scopeRule: 'self_only',
        risk: 'medium',
        requiresConfirmation: true,
        rpcName: 'secretariat_submit_s4_report',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'reports',
            ui4Module: 'home',
        },
    },
    {
        actionId: 'report.listMissing',
        title: 'Listar publicadores com relatório S-4 em falta',
        domain: 'reports',
        kind: 'query',
        requiredCapability: 'reports.group.view',
        scopeRule: 'group_only',
        risk: 'low',
        requiresConfirmation: false,
        rpcName: 'secretariat_list_missing_reports',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'reports',
            ui4Module: 'reports',
        },
    },
    {
        actionId: 'report.closeMonth',
        title: 'Fechar e consolidar relatório mensal S-1 da congregação',
        domain: 'reports',
        kind: 'command',
        requiredCapability: 'reports.field_service.enter',
        scopeRule: 'congregation',
        risk: 'high',
        requiresConfirmation: true,
        rpcName: 'secretariat_close_month',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'reports',
            ui4Module: 'reports',
        },
    },
    {
        actionId: 'directory.upsertEmergencyContact',
        title: 'Cadastrar ou atualizar contato de emergência',
        domain: 'directory',
        kind: 'command',
        requiredCapability: 'reports.group.update_contacts',
        scopeRule: 'congregation',
        risk: 'medium',
        requiresConfirmation: true,
        rpcName: 'secretariat_upsert_emergency_contact',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'directory',
            ui4Module: 'publishers',
        },
    },
    {
        actionId: 'directory.setFamilyDelegation',
        title: 'Configurar delegação familiar de confirmações/relatórios',
        domain: 'directory',
        kind: 'command',
        requiredCapability: 'congregation.admin',
        scopeRule: 'congregation',
        risk: 'high',
        requiresConfirmation: true,
        rpcName: 'secretariat_set_family_delegation',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'directory',
            ui4Module: 'publishers',
        },
    },
    {
        actionId: 'directory.setNotificationRecipient',
        title: 'Gerenciar destinatários de notificações por área',
        domain: 'directory',
        kind: 'command',
        requiredCapability: 'congregation.admin',
        scopeRule: 'congregation',
        risk: 'high',
        requiresConfirmation: true,
        rpcName: 'secretariat_set_notification_recipient',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'directory',
            ui4Module: 'publishers',
        },
    },
    {
        actionId: 'form.recordOfficialInstance',
        title: 'Registrar instância imutável de formulário oficial (S-n)',
        domain: 'reports',
        kind: 'document',
        requiredCapability: 'reports.field_service.enter',
        scopeRule: 'congregation',
        risk: 'low',
        requiresConfirmation: false,
        rpcName: 'secretariat_record_form_instance',
        uiExposure: {
            shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite'],
            ui3MiniApp: 'reports',
            ui4Module: 'reports',
        },
    },
] as const;

const ACTION_BY_ID = new Map<string, AtomicActionSpec>(
    ATOMIC_ACTIONS.map((spec) => [spec.actionId, spec])
);

export function getAtomicActionSpec(actionId: string): AtomicActionSpec | undefined {
    return ACTION_BY_ID.get(actionId);
}

export function listAllAtomicActions(): readonly AtomicActionSpec[] {
    return ATOMIC_ACTIONS;
}
