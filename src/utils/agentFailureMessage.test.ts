import test from 'node:test';
import assert from 'node:assert/strict';
import { agentFailureMessage } from './agentFailureMessage';

test('transport failure is explained without minified stack, URLs or tokens',()=>{
  const privateStack='TypeError: Failed to fetch at Object.apply (private.js:1) https://fixture.invalid/?token=fictional';
  const message=agentFailureMessage(privateStack);
  assert.match(message,/conexão/i);
  assert.doesNotMatch(message,/TypeError|Failed to fetch|private.js|https|token|fictional/i);
});
test('HTTP authentication rejection remains distinct from network failure',()=>{
  assert.match(agentFailureMessage('Error: HTTP 401: Unauthorized'),/sessão/i);
  assert.match(agentFailureMessage('HTTP 403'),/permissões/i);
  assert.match(agentFailureMessage('HTTP 429'),/limite/i);
  assert.match(agentFailureMessage('HTTP 504'),/demorou/i);
});
