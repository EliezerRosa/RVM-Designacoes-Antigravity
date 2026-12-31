import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve, relative, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';

export function privateRules(text, env = {}) {
  const findings = new Set();
  if (/\bsb_secret_[A-Za-z0-9_-]{12,}\b/.test(text)) findings.add('server-api-key');
  if (/-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/.test(text)) findings.add('private-key');
  for (const match of text.matchAll(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g)) {
    try {
      if (JSON.parse(Buffer.from(match[0].split('.')[1], 'base64url').toString()).role === 'service_role') findings.add('service-role-jwt');
    } catch { /* unrelated text */ }
  }
  for (const [name, value] of Object.entries(env)) {
    if (/(?:^|_)(?:SECRET|TOKEN|SERVICE_ROLE|PRIVATE_KEY|API_KEY)(?:_|$)/i.test(name) &&
      !/(?:PUBLIC|PUBLISHABLE|ANON)/i.test(name) && typeof value === 'string' && value.length >= 12 && text.includes(value)) {
      findings.add(`private-environment:${name}`);
    }
  }
  return [...findings];
}
export function checkBundle(root, env) {
  const findings = [];
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = resolve(dir, entry.name);
      const label = relative(root, path);
      if (entry.isSymbolicLink()) { findings.push({ file: label, rule: 'unexpected-link' }); continue; }
      if (/private-automation|tutorial_(?:completo|cs)\.mp4|(?:^|[\\/])\.env(?:\.|$)|\.(?:pem|pfx|p12|sqlite3?|db|dump|bak|key)$/i.test(label)) findings.push({file: label, rule: 'private-artifact'});
      if (entry.isDirectory()) walk(path);
      else if (/\.(?:js|mjs|cjs|html|json|css|map|txt|xml|svg|webmanifest)$/i.test(entry.name)) {
        for (const rule of privateRules(readFileSync(path, 'utf8'), env)) findings.push({file: label, rule});
      }
    }
  }
  if (!statSync(root).isDirectory()) throw new Error('Public bundle directory missing');
  walk(root);
  return findings;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const env = { ...loadEnv('production', process.cwd(), ''), ...process.env };
  const findings = checkBundle(resolve(process.cwd(), 'dist'), env);
  if (findings.length) { console.error(JSON.stringify(findings)); process.exitCode = 1; }
  else console.log('Public bundle: privacy checks passed.');
}
