import * as Sentry from '@sentry/browser';
import {
  redactSecretsAndPii,
  scrubSentryBreadcrumb,
  scrubSentryEvent,
  scrubUnknownValue,
} from './piiScrubber';

export type RvmUiSurface = 'ui1-classic' | 'ui2-conversa' | 'ui3-mobile' | 'ui4-desktop';

let initialized = false;
let enabled = false;

export function isBrowserObservabilityEnabled(): boolean {
  return enabled;
}

export function initBrowserObservability(surface: RvmUiSurface): boolean {
  if (initialized) return enabled;
  initialized = true;

  const dsn =
    typeof import.meta !== 'undefined' && import.meta.env
      ? String(import.meta.env.VITE_SENTRY_DSN || '').trim()
      : '';

  if (!dsn || typeof window === 'undefined') {
    enabled = false;
    return false;
  }

  try {
    Sentry.init({
      dsn,
      environment: import.meta.env.MODE || 'production',
      tracesSampleRate: 0.1,
      ...{ sendDefaultPii: false },
      integrations: [Sentry.browserTracingIntegration()],
      beforeSend(event) {
        return scrubSentryEvent(event as unknown as Record<string, unknown>) as unknown as typeof event;
      },
      beforeBreadcrumb(breadcrumb) {
        return scrubSentryBreadcrumb(
          breadcrumb as unknown as Record<string, unknown>
        ) as unknown as typeof breadcrumb;
      },
    });

    Sentry.setTag('rvm.surface', surface);
    enabled = true;
  } catch (err) {
    console.warn('[Observability] Falha ao inicializar Sentry no browser:', err);
    enabled = false;
  }

  return enabled;
}

export function captureUiException(
  error: unknown,
  context?: Record<string, unknown>
): void {
  if (!enabled) return;
  try {
    Sentry.withScope((scope) => {
      if (context) {
        scope.setExtras(scrubUnknownValue(context) as Record<string, unknown>);
      }
      Sentry.captureException(error);
    });
  } catch {
    // Fail-open
  }
}

export function captureUiMessage(
  message: string,
  level: 'info' | 'warning' | 'error' = 'warning',
  context?: Record<string, unknown>
): void {
  if (!enabled) return;
  try {
    Sentry.withScope((scope) => {
      scope.setLevel(level);
      if (context) {
        scope.setExtras(scrubUnknownValue(context) as Record<string, unknown>);
      }
      Sentry.captureMessage(redactSecretsAndPii(message));
    });
  } catch {
    // Fail-open
  }
}
