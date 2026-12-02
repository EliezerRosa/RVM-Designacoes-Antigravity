/**
 * Helper unificado de observabilidade Sentry/APM para bots Node.js / GitHub Actions.
 * Compatível com scripts `.ts` (via tsx) e `.js` (via node ESM).
 * Lê SENTRY_DSN exclusivamente de variáveis de ambiente (fail-open se ausente)
 * e aplica scrubber LGPD/zero-PII em todos os eventos e breadcrumbs.
 */

import * as Sentry from '@sentry/node';

const SENSITIVE_KEY_PATTERN =
  /^(phone|cellphone|telephone|telefone|recipient_phone|email|mail|token|secret|password|passwd|apikey|api_key|authorization|cookie|cookies|set-cookie|service_role|access_token|refresh_token)$/i;

const QUERY_SECRET_PATTERN =
  /([?&](?:token|apikey|api_key|key|secret|password|access_token|refresh_token)=)([^&\s#]+)/gi;
const BEARER_PATTERN = /\b(Bearer|Token)\s+[A-Za-z0-9._~+/-]{8,}=*/gi;
const KNOWN_SECRET_PREFIX_PATTERN = /\b(?:rvm_prt|rvm_bot|sb_secret|sbp|ghp|gho|vercel)_[A-Za-z0-9_-]{8,}/g;
const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const BR_PHONE_PATTERN =
  /(?:\+?55[\s.-]?)?(?:\(?\d{2}\)?[\s.-]?)9?\d{4}[\s.-]?\d{4}\b|\b55\d{10,11}\b/g;

export function maskPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 6) return '***';
  return `${digits.slice(0, 4)}****${digits.slice(-2)}`;
}

export function redactSecretsAndPii(input) {
  if (!input || typeof input !== 'string') return input;
  return input
    .replace(QUERY_SECRET_PATTERN, '$1[REDACTED]')
    .replace(BEARER_PATTERN, '$1 [REDACTED]')
    .replace(KNOWN_SECRET_PREFIX_PATTERN, '[REDACTED_SECRET]')
    .replace(EMAIL_PATTERN, '[REDACTED_EMAIL]')
    .replace(BR_PHONE_PATTERN, '[REDACTED_PHONE]');
}

function scrubUnknown(val, depth = 0) {
  if (depth > 6 || val === null || val === undefined) return val;
  if (typeof val === 'string') return redactSecretsAndPii(val);
  if (typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map((item) => scrubUnknown(item, depth + 1));

  const out = {};
  for (const [k, v] of Object.entries(val)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      out[k] = typeof v === 'string' && /phone|tel/i.test(k) ? maskPhone(v) : '[REDACTED]';
    } else {
      out[k] = scrubUnknown(v, depth + 1);
    }
  }
  return out;
}

function scrubEvent(event) {
  const copy = { ...event };
  if (typeof copy.message === 'string') copy.message = redactSecretsAndPii(copy.message);
  if (copy.request && typeof copy.request === 'object') {
    const req = { ...copy.request };
    if (typeof req.url === 'string') req.url = redactSecretsAndPii(req.url);
    if (typeof req.query_string === 'string') {
      req.query_string = redactSecretsAndPii(`?${req.query_string.replace(/^\?/, '')}`).replace(/^\?/, '');
    }
    if (req.headers) req.headers = scrubUnknown(req.headers);
    if (req.data !== undefined) req.data = scrubUnknown(req.data);
    delete req.cookies;
    copy.request = req;
  }
  if (copy.user) delete copy.user;
  if (copy.exception?.values && Array.isArray(copy.exception.values)) {
    copy.exception = {
      ...copy.exception,
      values: copy.exception.values.map((v) => ({
        ...v,
        value: typeof v.value === 'string' ? redactSecretsAndPii(v.value) : v.value,
      })),
    };
  }
  if (Array.isArray(copy.breadcrumbs)) {
    copy.breadcrumbs = copy.breadcrumbs.map((b) =>
      b && typeof b === 'object'
        ? {
            ...b,
            message: typeof b.message === 'string' ? redactSecretsAndPii(b.message) : b.message,
            data: b.data ? scrubUnknown(b.data) : b.data,
          }
        : b
    );
  }
  if (copy.extra) copy.extra = scrubUnknown(copy.extra);
  if (copy.contexts) copy.contexts = scrubUnknown(copy.contexts);
  return copy;
}

let initialized = false;
let enabled = false;

export function initBotSentry(botName) {
  if (initialized) return enabled;
  initialized = true;
  const dsn = (process.env.SENTRY_DSN || process.env.VITE_SENTRY_DSN || '').trim();
  if (!dsn) {
    console.log(`[Observability][${botName}] SENTRY_DSN não configurado — telemetria Sentry desativada.`);
    enabled = false;
    return false;
  }

  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT || (process.env.GITHUB_ACTIONS ? 'github-actions' : 'local'),
    release: process.env.GITHUB_SHA ? `rvm@${process.env.GITHUB_SHA.slice(0, 7)}` : undefined,
    tracesSampleRate: 0.2,
    sendDefaultPii: false,
    beforeSend(event) {
      return scrubEvent(event);
    },
    beforeBreadcrumb(breadcrumb) {
      return {
        ...breadcrumb,
        message: typeof breadcrumb.message === 'string' ? redactSecretsAndPii(breadcrumb.message) : breadcrumb.message,
        data: breadcrumb.data ? scrubUnknown(breadcrumb.data) : breadcrumb.data,
      };
    },
  });

  Sentry.setTag('rvm.surface', 'node-bot');
  Sentry.setTag('rvm.bot', botName);
  if (process.env.GITHUB_RUN_ID) {
    Sentry.setTag('github.run_id', process.env.GITHUB_RUN_ID);
  }
  enabled = true;
  return true;
}

export function captureBotException(err, context = undefined) {
  if (!enabled) return;
  Sentry.withScope((scope) => {
    if (context && typeof context === 'object') {
      scope.setExtras(scrubUnknown(context));
    }
    Sentry.captureException(err);
  });
}

export function captureBotMessage(message, level = 'warning', context = undefined) {
  if (!enabled) return;
  Sentry.withScope((scope) => {
    scope.setLevel(level);
    if (context && typeof context === 'object') {
      scope.setExtras(scrubUnknown(context));
    }
    Sentry.captureMessage(redactSecretsAndPii(String(message)));
  });
}

export async function flushBotSentry(timeoutMs = 2500) {
  if (!enabled) return;
  try {
    await Sentry.flush(timeoutMs);
  } catch {
    // Nunca quebra o encerramento do bot por erro de flush
  }
}
