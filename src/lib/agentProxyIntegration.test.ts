import test from 'node:test';
import assert from 'node:assert/strict';
import type { Session } from '@supabase/supabase-js';
import chat from '../../api/chat';

test('UI1 Agente: comando textual uses session JWT and authenticated Edge proxy', async () => {
  const names = ['VITE_SUPABASE_URL','VITE_SUPABASE_ANON_KEY','RVM_SUPABASE_PUBLISHABLE_KEY','RVM_SUPABASE_SERVER_KEY','SUPABASE_SERVICE_ROLE_KEY','RVM_REQUIRE_MODERN_KEYS','GEMINI_API_KEY','MISTRAL_API_KEY','DEEPSEEK_API_KEY','CF_AI_TOKEN','SENTRY_DSN','VITE_SENTRY_DSN'];
  const backup = Object.fromEntries(names.map(k => [k,process.env[k]]));
  const originalFetch = globalThis.fetch;
  let proxyCalls = 0;
  let providerCalls = 0;
  let signedIn = true;
  const fixtureKey = 'sb_publishable_fixture';
  const fixtureJwt = 'fictional-user-jwt';
  const prompt = 'Explique o fluxo ficticio desta demonstracao.';
  let restoreSession: (() => void) | undefined;
  try {
    for (const k of names) delete process.env[k];
    Object.assign(process.env, {
      VITE_SUPABASE_URL:'https://fixture.invalid',
      VITE_SUPABASE_ANON_KEY:fixtureKey,
      RVM_SUPABASE_PUBLISHABLE_KEY:fixtureKey,
      RVM_REQUIRE_MODERN_KEYS:'true',
      GEMINI_API_KEY:'fixture-provider-secret-not-real',
    });
    globalThis.fetch = async (input,init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      const headers = new Headers(init?.headers);
      if(url.pathname==='/api/chat'){
        proxyCalls++;
        assert.equal(url.origin,'https://rvm-designacoes-antigravity.vercel.app');
        assert.equal(headers.get('Authorization'),'Bearer '+fixtureJwt);
        const requestBody = JSON.parse(String(init?.body));
        assert.equal(requestBody.contents.at(-1).parts[0].text,prompt);
        return chat(new Request('https://fixture.invalid/api/chat',init));
      }
      if(url.hostname==='fixture.invalid'){
        if(init?.redirect==='error') throw new TypeError('Edge runtime does not support redirect:error');
        assert.equal(init?.redirect,'manual');
        assert.equal(headers.get('apikey'),fixtureKey);
        assert.equal(headers.get('Authorization'),'Bearer '+fixtureJwt);
        if(url.pathname==='/auth/v1/user')return signedIn ? Response.json({id:'fictional-id'}) : new Response(null,{status:401});
        assert.equal(url.pathname,'/rest/v1/profiles');
        return Response.json([{role:'admin'}]);
      }
      assert.equal(url.hostname,'generativelanguage.googleapis.com');
      providerCalls++;
      assert.equal(headers.get('authorization'),null);
      return Response.json({candidates:[{content:{parts:[{text:'Resposta inteiramente ficticia.'}]}}]});
    };
    const {supabase} = await import('./supabase');
    const originalSession = supabase.auth.getSession;
    supabase.auth.getSession = async () => ({data:{session:{access_token:fixtureJwt} as Session},error:null});
    restoreSession = () => {supabase.auth.getSession=originalSession;};
    const {askAgent} = await import('../services/agentService');
    const authorized = await askAgent(prompt,[],[]);
    assert.equal(authorized.success,true,authorized.error);
    assert.equal(authorized.message,'Resposta inteiramente ficticia.');
    assert.equal(authorized.actions.length,0);
    assert.equal(proxyCalls,1);
    assert.equal(providerCalls,1);
    signedIn=false;
    const denied=await askAgent(prompt,[],[]);
    assert.equal(denied.success,false);
    assert.match(denied.error || '',/HTTP 401/);
    assert.equal(proxyCalls,2);
    assert.equal(providerCalls,1);
  }finally{
    restoreSession?.();
    globalThis.fetch=originalFetch;
    for(const [k,v] of Object.entries(backup)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
  }
});
