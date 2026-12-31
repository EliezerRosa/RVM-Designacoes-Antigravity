import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'
import { createClient } from '@supabase/supabase-js'
import conversaNluHandler from './api/conversa-nlu'
import { serverKey, wrapClient } from './supabase/functions/_shared/credentials'

function conversaLocalDevAuthPlugin(env: Record<string, string>): Plugin {
  return {
    name: 'conversa-local-dev-auth',
    apply: 'serve',
    configureServer(server) {
      for (const name of ['GEMINI_API_KEY','VITE_SUPABASE_URL','VITE_SUPABASE_PUBLISHABLE_KEY','VITE_SUPABASE_ANON_KEY','RVM_SUPABASE_PUBLISHABLE_KEY','RVM_REQUIRE_MODERN_KEYS']) {
        if (env[name] && !process.env[name]) process.env[name] = env[name];
      }

      server.middlewares.use('/api/conversa-nlu', async (req, res) => {
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          const rawBody = Buffer.concat(chunks).toString('utf8');
          const webReq = new Request('http://localhost/api/conversa-nlu', {
            method: req.method || 'POST',
            headers: { 'Content-Type': 'application/json', ...(req.headers.authorization ? { Authorization: req.headers.authorization } : {}) },
            body: req.method === 'POST' ? rawBody : undefined,
          });
          const webRes = await conversaNluHandler(webReq);
          res.statusCode = webRes.status;
          webRes.headers.forEach((val, key) => res.setHeader(key, val));
          res.end(await webRes.text());
        } catch {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              intentId: 'fallback.unknown',
              slots: {},
              confidence: 0,
              reason: 'Local NLU fallback',
            })
          );
        }
      });

      server.middlewares.use('/__conversa_dev_auth', async (req, res) => {
        const remote = req.socket.remoteAddress || '';
        const isLoopback =
          remote === '127.0.0.1' ||
          remote === '::1' ||
          remote === '::ffff:127.0.0.1';
        if (!isLoopback || req.method !== 'POST') {
          res.statusCode = 403;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Forbidden' }));
          return;
        }

        const supabaseUrl = env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL;
        // Implicit admin login is only allowed for an explicitly armed isolated local fixture.
        // Never generate an administrative magic link against any hosted project.
        const fixtureArmed = (env.RVM_DEV_FIXTURE_AUTH || process.env.RVM_DEV_FIXTURE_AUTH) === 'true';
        let fixtureLocal = false;
        try {
          const u = new URL(supabaseUrl || '');
          fixtureLocal = u.protocol === 'http:' && ['127.0.0.1','localhost','[::1]'].includes(u.hostname) && !u.username && !u.password;
        } catch { /* fail closed */ }
        if (!fixtureArmed || !fixtureLocal) {
          res.statusCode = 403;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Fixture-only dev authentication disabled' }));
          return;
        }
        const serviceKey = serverKey(name => env[name] || process.env[name]);

        if (!supabaseUrl || !serviceKey) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Missing local SUPABASE_SERVICE_ROLE_KEY' }));
          return;
        }

        try {
          const admin = wrapClient(createClient)(supabaseUrl, serviceKey, {
            auth: { persistSession: false, autoRefreshToken: false },
          });
          const { data: profiles } = await admin
            .from('profiles')
            .select('email, role, publisher_id')
            .eq('role', 'admin');

          const preferredProfile =
            profiles?.find((p) => Boolean(p.publisher_id)) || profiles?.[0];
          const targetEmail = preferredProfile?.email;
          if (!targetEmail) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'No admin profile found' }));
            return;
          }

          const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
            type: 'magiclink',
            email: targetEmail,
          });

          const hashedToken = linkData?.properties?.hashed_token;
          if (linkErr || !hashedToken) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Failed to generate dev token' }));
            return;
          }

          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ email: targetEmail, hashed_token: hashedToken }));
        } catch {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              error: 'Internal dev auth error',
            })
          );
        }
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  if (!env.VITE_SUPABASE_URL && !process.env.VITE_SUPABASE_URL) {
    console.warn('[Vite Config] WARNING: VITE_SUPABASE_URL is MISSING in environment variables!');
  }

  const isDev = command === 'serve';
  if ((env.VITE_REQUIRE_MODERN_SUPABASE_KEYS || process.env.VITE_REQUIRE_MODERN_SUPABASE_KEYS) === 'true' && !(env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').startsWith('sb_publishable_')) throw new Error('Modern public key required');

  return {
    // Never expose the VITE_ namespace wholesale to browser code.
    // Only the following public values are permitted; secrets are server-only.
    envPrefix: [],
    define: {
      ...Object.fromEntries([
        'VITE_REQUIRE_MODERN_SUPABASE_KEYS',
        'VITE_CALENDAR_FEED_ORIGIN',
        'VITE_CALENDAR_MODE',
        'VITE_CALENDAR_SUPABASE_URL',
        'VITE_VERCEL_ENV',
        'VITE_SENTRY_DSN',
        'VITE_RVM_REINVITE_CONSENT',
        'VITE_VOICE_AGENT_ENABLED',
        'VITE_VOICE_AGENT_OLLAMA_MODEL',
        'VITE_VOICE_AGENT_OLLAMA_URL',
        'VITE_DESKTOP_UI_URL',
        'VITE_AI_PROXY_ORIGIN',
        'VITE_VAPID_PUBLIC_KEY',
        'VITE_WHATSAPP_PROVIDER',
      ].map(name => [
        `import.meta.env.${name}`,
        JSON.stringify(env[name] || process.env[name] || ''),
      ])),
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(
        env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL || 'https://pevstuyzlewvjidjkmea.supabase.co'
      ),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(
        (
          env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
          env.VITE_SUPABASE_ANON_KEY ||
          process.env.VITE_SUPABASE_ANON_KEY ||
          'sb_publishable_SObnBXFPKyoPO7-b4ldeqg_i2gpKOrv'
        ).trim()
      ),
    },
    plugins: [react(), conversaLocalDevAuthPlugin(env)],
    build: {
      rollupOptions: {
        input: {
          main: resolve(__dirname, 'index.html'),
          conversa: resolve(__dirname, 'conversa.html'),
          mobile: resolve(__dirname, 'mobile.html'),
        },
        output: {
          manualChunks: {
            vendor: ['react', 'react-dom'],
            supabase: ['@supabase/supabase-js'],
            charts: ['recharts'],
          }
        }
      }
    },
    // Dev usa raiz; produção usa paths relativos para o mesmo artefato funcionar
    // tanto em GitHub Pages quanto em Vercel sem rebuild específico por host.
    base: isDev ? '/' : './',
    server: {
      proxy: {
        '/api': {
          target: 'http://localhost:8000',
          changeOrigin: true,
          bypass(req) {
            if (req.url?.startsWith('/api/conversa-nlu')) {
              return req.url;
            }
          },
        },
      },
    },
  };
})
