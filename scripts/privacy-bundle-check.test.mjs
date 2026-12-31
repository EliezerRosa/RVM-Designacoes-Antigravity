import test from 'node:test';
import assert from 'node:assert/strict';
import { privateRules } from './privacy-bundle-check.mjs';
test('public config allowed and private env denied', () => {
  assert.deepEqual(privateRules('public-fixture', {VITE_SUPABASE_ANON_KEY:'public-fixture'}), []);
  assert.deepEqual(privateRules('private-fixture', {VITE_PRINT_SECRET:'private-fixture'}), ['private-environment:VITE_PRINT_SECRET']);
});
test('server API key and service-role JWT denied', () => {
  assert.deepEqual(privateRules('sb_'+'secret_'+'x'.repeat(25)), ['server-api-key']);
  const token = ['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({role:'service_role'})).toString('base64url'),'fixture'].join('.');
  assert.deepEqual(privateRules(token), ['service-role-jwt']);
  assert.deepEqual(privateRules('-----BEGIN '+'PRIVATE KEY-----'), ['private-key']);
});
