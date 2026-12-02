/**
 * Reporter leve de Sentry Envelope para Vercel Edge Runtime e API Routes Node.
 * Prefixo `_` garante que a Vercel não expõe este arquivo como endpoint HTTP (0 funções extras).
 * Fail-open e LGPD-safe: nunca bloqueia respostas e remove tokens, e-mails e telefones.
 */

import { redactSecretsAndPii, scrubUnknownValue } from '../src/observability/piiScrubber';

export interface ParsedSentryDsn {
  envelopeUrl: string;
  publicKey: string;
  host: string;
  projectId: string;
}

export function parseSentryDsn(dsn: string | undefined): ParsedSentryDsn | null {
  if (!dsn || !dsn.trim()) return null;
  try {
    const parsed = new URL(dsn.trim());
    const publicKey = parsed.username;
    const segments = parsed.pathname.split('/').filter(Boolean);
    const projectId = segments[segments.length - 1];
    if (!publicKey || !projectId) return null;
    const prefix = segments.slice(0, -1).join('/');
    const basePath = prefix ? `/${prefix}` : '';
    return {
      envelopeUrl: `${parsed.protocol}//${parsed.host}${basePath}/api/${projectId}/envelope/`,
      publicKey,
      host: parsed.host,
      projectId,
    };
  } catch {
    return null;
  }
}

function generateEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
}

export function buildSentryEnvelope(
  dsn: string,
  route: string,
  err: unknown,
  extra?: Record<string, unknown>
): string {
  const eventId = generateEventId();
  const sentAt = new Date().toISOString();
  const errObj = err instanceof Error ? err : new Error(String(err));
  const cleanMessage = redactSecretsAndPii(errObj.message || 'Unhandled API error');
  const cleanStack = typeof errObj.stack === 'string' ? redactSecretsAndPii(errObj.stack) : undefined;

  const header = JSON.stringify({
    event_id: eventId,
    sent_at: sentAt,
    dsn,
  });

  const itemHeader = JSON.stringify({
    type: 'event',
    content_type: 'application/json',
  });

  const payload = JSON.stringify({
    event_id: eventId,
    timestamp: Date.now() / 1000,
    platform: 'javascript',
    level: 'error',
    environment: process.env.VERCEL_ENV || process.env.NODE_ENV || 'production',
    tags: {
      'rvm.surface': 'vercel-api',
      'rvm.route': route,
    },
    exception: {
      values: [
        {
          type: errObj.name || 'Error',
          value: cleanMessage,
        },
      ],
    },
    extra: scrubUnknownValue({
      ...(extra || {}),
      ...(cleanStack ? { stackPreview: cleanStack.slice(0, 1200) } : {}),
    }),
  });

  return `${header}\n${itemHeader}\n${payload}`;
}

export async function reportApiException(
  route: string,
  err: unknown,
  extra?: Record<string, unknown>
): Promise<boolean> {
  const dsn = process.env.SENTRY_DSN || process.env.VITE_SENTRY_DSN;
  const parsed = parseSentryDsn(dsn);
  if (!parsed || !dsn) return false;

  try {
    const body = buildSentryEnvelope(dsn, route, err, extra);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      const res = await fetch(parsed.envelopeUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-sentry-envelope',
          'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${parsed.publicKey}, sentry_client=rvm-edge/1.0`,
        },
        body,
        signal: controller.signal,
      });
      return res.ok;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return false;
  }
}
