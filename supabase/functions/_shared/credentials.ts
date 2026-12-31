// Shared compatibility boundary. No configured values may enter source or logs.
export type EnvReader = (name: string) => string | undefined;
export function serverKey(get: EnvReader): string {
  const modern = get('RVM_SUPABASE_SERVER_KEY')?.trim() || '';
  if (modern.startsWith('sb_secret_')) return modern;
  if (modern || get('RVM_REQUIRE_MODERN_KEYS') === 'true') return '';
  return get('SUPABASE_SERVICE_ROLE_KEY') || '';
}
export function publicKey(get: EnvReader): string {
  const modern = get('RVM_SUPABASE_PUBLISHABLE_KEY')?.trim() || '';
  if (modern.startsWith('sb_publishable_')) return modern;
  if (modern || get('RVM_REQUIRE_MODERN_KEYS') === 'true') return '';
  return get('SUPABASE_ANON_KEY') || '';
}
export function apiHeaders(key: string): Record<string, string> {
  if (!key) throw new Error('Missing API credential');
  return key.startsWith('sb_') ? { apikey: key } : { apikey: key, Authorization: 'Bearer ' + key };
}
export function internalHeaders(key: string, get: EnvReader): Record<string, string> {
  const token = get('RVM_INTERNAL_EDGE_TOKEN') || '';
  if (key.startsWith('sb_') || get('RVM_REQUIRE_MODERN_KEYS') === 'true') {
    if (token.length < 32) throw new Error('Missing internal Edge credential');
    return { ...apiHeaders(key), 'x-bot-token': token };
  }
  // During migration only: prefer dedicated token even with legacy DB key.
  return { ...apiHeaders(key), 'x-bot-token': token.length >= 32 ? token : key };
}
export function isInternal(req: Request, get: EnvReader): boolean {
  const key = serverKey(get);
  const token = get('RVM_INTERNAL_EDGE_TOKEN') || '';
  const header = req.headers.get('x-bot-token') || '';
  const api = req.headers.get('apikey') || '';
  const auth = req.headers.get('authorization') || '';
  if (token.length >= 32 && header === token && key && (api === key || (!!publicKey(get) && api === publicKey(get)))) return true;
  // Reject acceptance of modern keys as JWT and disable legacy compatibility at cutover.
  const legacy = get('SUPABASE_SERVICE_ROLE_KEY') || '';
  return !!legacy && !legacy.startsWith('sb_') && get('RVM_REQUIRE_MODERN_KEYS') !== 'true' &&
    (auth === 'Bearer ' + legacy || header === legacy);
}
export function keyAwareFetch(key: string, upstream: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    if (!key.startsWith('sb_')) return upstream(input, init);
    const headers = new Headers(input instanceof Request ? input.headers : undefined);
    new Headers(init?.headers).forEach((value, name) => headers.set(name, value));
    if (headers.get('authorization') === 'Bearer ' + key) headers.delete('authorization');
    return upstream(input, { ...init, headers });
  };
}
// Preserve every SDK option and JWT; only suppress a non-JWT API key used as Bearer.
export function wrapClient<T>(factory: T): T {
  const fn = factory as unknown as (url: string, key: string, options?: Record<string, unknown>) => unknown;
  return ((url: string, key: string, options?: Record<string, unknown>) => {
    const global = (options?.global ?? {}) as { fetch?: typeof fetch };
    return fn(url, key, { ...options, global: { ...global, fetch: keyAwareFetch(key, global.fetch) } });
  }) as unknown as T;
}

// Server transport only. Scope the dedicated credential to the exact configured
// messaging endpoint and never forward it on redirects or other SDK requests.
export function serverMessagingFetch(origin: string, key: string, get: EnvReader, upstream: typeof fetch = fetch): typeof fetch {
  const base = new URL(origin);
  if (base.protocol !== 'https:' || base.username || base.password || base.pathname !== '/' || base.search || base.hash) throw new Error('Invalid private server origin');
  if (serverKey(get) !== key || !key) throw new Error('Server credential required');
  const aware = keyAwareFetch(key, upstream);
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    if (url.origin !== base.origin || url.pathname !== '/functions/v1/send-whatsapp' || url.search || url.hash || method !== 'POST') {
      return aware(input, init);
    }
    const headers = new Headers(input instanceof Request ? input.headers : undefined);
    new Headers(init?.headers).forEach((value, name) => headers.set(name, value));
    for (const [name, value] of Object.entries(internalHeaders(key, get))) headers.set(name, value);
    return aware(input, { ...init, headers, redirect: 'error' });
  };
}
