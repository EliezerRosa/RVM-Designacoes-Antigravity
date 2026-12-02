/**
 * Scrubber LGPD / Zero-PII / Zero-Secrets para observabilidade (Sentry / APM / logs).
 * Puro, sem dependências externas — seguro para Browser, Node.js e Vercel Edge Runtime.
 */

const SENSITIVE_KEY_PATTERN =
  /^(phone|cellphone|telephone|telefone|recipient_phone|email|mail|token|secret|password|passwd|apikey|api_key|authorization|cookie|cookies|set-cookie|service_role|access_token|refresh_token)$/i;

const QUERY_SECRET_PATTERN =
  /([?&](?:token|apikey|api_key|key|secret|password|access_token|refresh_token)=)([^&\s#]+)/gi;

const BEARER_PATTERN = /\b(Bearer|Token)\s+[A-Za-z0-9._~+/-]{8,}=*/gi;
const KNOWN_SECRET_PREFIX_PATTERN = /\b(?:rvm_prt|rvm_bot|sb_secret|sbp|ghp|gho|vercel)_[A-Za-z0-9_-]{8,}/g;
const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const BR_PHONE_PATTERN =
  /(?:\+?55[\s.-]?)?(?:\(?\d{2}\)?[\s.-]?)9?\d{4}[\s.-]?\d{4}\b|\b55\d{10,11}\b/g;

export function maskPhone(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 6) return '***';
  return `${digits.slice(0, 4)}****${digits.slice(-2)}`;
}

export function redactSecretsAndPii(input: string): string {
  if (!input) return input;
  return input
    .replace(QUERY_SECRET_PATTERN, '$1[REDACTED]')
    .replace(BEARER_PATTERN, '$1 [REDACTED]')
    .replace(KNOWN_SECRET_PREFIX_PATTERN, '[REDACTED_SECRET]')
    .replace(EMAIL_PATTERN, '[REDACTED_EMAIL]')
    .replace(BR_PHONE_PATTERN, '[REDACTED_PHONE]');
}

export function scrubUnknownValue(val: unknown, depth = 0): unknown {
  if (depth > 6 || val === null || val === undefined) return val;
  if (typeof val === 'string') return redactSecretsAndPii(val);
  if (typeof val !== 'object') return val;

  if (Array.isArray(val)) {
    return val.map((item) => scrubUnknownValue(item, depth + 1));
  }

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      out[k] = typeof v === 'string' && /phone|tel/i.test(k) ? maskPhone(v) : '[REDACTED]';
    } else {
      out[k] = scrubUnknownValue(v, depth + 1);
    }
  }
  return out;
}

export function scrubSentryBreadcrumb<T extends Record<string, unknown>>(breadcrumb: T): T {
  const copy: Record<string, unknown> = { ...breadcrumb };
  if (typeof copy.message === 'string') {
    copy.message = redactSecretsAndPii(copy.message);
  }
  if (copy.data && typeof copy.data === 'object') {
    copy.data = scrubUnknownValue(copy.data, 0);
  }
  return copy as T;
}

export function scrubSentryEvent<T extends Record<string, unknown>>(event: T): T {
  const copy: Record<string, unknown> = { ...event };

  if (typeof copy.message === 'string') {
    copy.message = redactSecretsAndPii(copy.message);
  }

  if (copy.request && typeof copy.request === 'object') {
    const req = { ...(copy.request as Record<string, unknown>) };
    if (typeof req.url === 'string') req.url = redactSecretsAndPii(req.url);
    if (typeof req.query_string === 'string') {
      req.query_string = redactSecretsAndPii(`?${req.query_string.replace(/^\?/, '')}`).replace(/^\?/, '');
    } else if (req.query_string && typeof req.query_string === 'object') {
      req.query_string = scrubUnknownValue(req.query_string, 0);
    }
    if (req.headers && typeof req.headers === 'object') {
      req.headers = scrubUnknownValue(req.headers, 0);
    }
    if (req.data !== undefined) {
      req.data = scrubUnknownValue(req.data, 0);
    }
    delete req.cookies;
    copy.request = req;
  }

  if (copy.user && typeof copy.user === 'object') {
    const user = copy.user as Record<string, unknown>;
    const rawId = typeof user.id === 'string' ? user.id : undefined;
    const safeId =
      rawId && !EMAIL_PATTERN.test(rawId) && !BR_PHONE_PATTERN.test(rawId) ? rawId : undefined;
    copy.user = safeId ? { id: safeId } : undefined;
  }

  if (copy.exception && typeof copy.exception === 'object') {
    const exc = copy.exception as { values?: Array<Record<string, unknown>> };
    if (Array.isArray(exc.values)) {
      copy.exception = {
        ...exc,
        values: exc.values.map((v) => ({
          ...v,
          value: typeof v.value === 'string' ? redactSecretsAndPii(v.value) : v.value,
        })),
      };
    }
  }

  if (Array.isArray(copy.breadcrumbs)) {
    copy.breadcrumbs = copy.breadcrumbs.map((b) =>
      b && typeof b === 'object' ? scrubSentryBreadcrumb(b as Record<string, unknown>) : b
    );
  }

  if (copy.extra && typeof copy.extra === 'object') {
    copy.extra = scrubUnknownValue(copy.extra, 0);
  }

  if (copy.contexts && typeof copy.contexts === 'object') {
    copy.contexts = scrubUnknownValue(copy.contexts, 0);
  }

  return copy as T;
}
