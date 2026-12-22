/**
 * notificationOrigin.ts
 *
 * Padronização de identificação de origem em mensagens/notificações de reação
 * (confirmações, recusas, substituições, inversões, ausências e alterações de perfil/privilégios).
 *
 * Blindagem do repositório público:
 * - Os fallbacks padrão em código público usam exclusivamente os rótulos neutros
 *   `App-Terceiros` (estímulo vindo de aplicativo externo) e `App-Nosso` (estímulo nativo).
 * - Em produção, rótulos por extenso podem ser injetados dinamicamente via
 *   `app_settings` (`external_app_link_config`) ou `metadata.source_label`.
 */

export const DEFAULT_EXTERNAL_APP_ORIGIN_LABEL = 'App-Terceiros';
export const DEFAULT_INTERNAL_APP_ORIGIN_LABEL = 'App-Nosso';

export interface NotificationOriginLabels {
    external: string;
    internal: string;
}

export function isExternalSyncSource(source?: string | null): boolean {
    const norm = String(source || '').trim().toLowerCase();
    return norm === 'external_sync' || norm.endsWith('-sync-inbound');
}

export function resolveNotificationOriginLabels(
    rawConfig?: Record<string, unknown> | null
): NotificationOriginLabels {
    const ext =
        rawConfig && typeof rawConfig.externalOriginLabel === 'string' && rawConfig.externalOriginLabel.trim()
            ? rawConfig.externalOriginLabel.trim()
            : DEFAULT_EXTERNAL_APP_ORIGIN_LABEL;
    const intl =
        rawConfig && typeof rawConfig.internalOriginLabel === 'string' && rawConfig.internalOriginLabel.trim()
            ? rawConfig.internalOriginLabel.trim()
            : DEFAULT_INTERNAL_APP_ORIGIN_LABEL;
    return { external: ext, internal: intl };
}

export function resolveStimulusOriginLabel(
    options: {
        source?: string | null;
        sourceLabel?: string | null;
        channel?: string | null;
    },
    labels: NotificationOriginLabels = {
        external: DEFAULT_EXTERNAL_APP_ORIGIN_LABEL,
        internal: DEFAULT_INTERNAL_APP_ORIGIN_LABEL,
    }
): string {
    const explicit = String(options.sourceLabel || '').trim();
    if (explicit) return explicit;

    if (isExternalSyncSource(options.source)) {
        return labels.external;
    }

    const src = String(options.source || '').trim().toLowerCase();
    const channel = String(options.channel || '').trim();
    if (channel) {
        return `${labels.internal} (${channel})`;
    }
    if (src === 'confirmation-portal') {
        return `${labels.internal} (Portal)`;
    }
    if (src === 'conversa-action-port' || src === 'conversa') {
        return `${labels.internal} (Conversa)`;
    }
    if (src === 'mobile') {
        return `${labels.internal} (Mobile)`;
    }
    if (src === 'classic_rvm' || src === 'desktop_suite' || src === 'panel') {
        return `${labels.internal} (Painel)`;
    }
    return `${labels.internal} (WhatsApp)`;
}

/**
 * Converte o valor da coluna `source` das tabelas `*_change_notifications`
 * (ex.: `external_sync`, `whatsapp_webhook`, `confirmation_portal`, `admin_app`)
 * em rótulo blindado para exibição nos banners e tooltips da UI.
 */
export function resolveBellNotificationOriginLabel(
    source?: string | null,
    labels: NotificationOriginLabels = {
        external: DEFAULT_EXTERNAL_APP_ORIGIN_LABEL,
        internal: DEFAULT_INTERNAL_APP_ORIGIN_LABEL,
    }
): string {
    const src = String(source || '').trim().toLowerCase();
    if (!src) return labels.internal;
    if (isExternalSyncSource(src) || src === 'sync') {
        return labels.external;
    }
    if (src === 'whatsapp_webhook' || src === 'whatsapp' || src === 'zapi') {
        return `${labels.internal} (WhatsApp)`;
    }
    if (
        src === 'confirmation_portal' ||
        src === 'confirmation-portal' ||
        src === 'publisher_portal' ||
        src === 'publisher_form_portal' ||
        src === 'portal' ||
        src === 'public_portal'
    ) {
        return `${labels.internal} (Portal)`;
    }
    if (src === 'admin_app' || src === 'classic_rvm' || src === 'desktop_suite' || src === 'panel' || src === 'manual_replacement') {
        return `${labels.internal} (Painel)`;
    }
    if (src === 'conversa' || src === 'conversa-action-port') {
        return `${labels.internal} (Conversa)`;
    }
    if (src === 'mobile') {
        return `${labels.internal} (Mobile)`;
    }
    if (src === 'family_delegate') {
        return `${labels.internal} (Delegação Familiar)`;
    }
    return labels.internal;
}

export function formatNotificationOriginLine(originLabel: string): string {
    const clean = String(originLabel || '').trim() || DEFAULT_INTERNAL_APP_ORIGIN_LABEL;
    return `📍 *Origem:* ${clean}`;
}

export function appendNotificationOrigin(message: string, originLabel: string): string {
    const trimmed = String(message || '').trimEnd();
    if (!trimmed) return formatNotificationOriginLine(originLabel);
    if (/📍\s*\*?Origem:?/i.test(trimmed)) return trimmed;
    return `${trimmed}\n\n${formatNotificationOriginLine(originLabel)}`;
}
