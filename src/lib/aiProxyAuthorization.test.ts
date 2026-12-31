import test from 'node:test';
import assert from 'node:assert/strict';
import {authorizeAiProxy} from '../../api/_authorizeAiProxy';
const key=['sb','publishable','fixture'].join('_');
const env={VITE_SUPABASE_URL:'https://fixture.invalid',VITE_SUPABASE_PUBLISHABLE_KEY:key};
const req=(token?:string)=>new Request('https://fixture.invalid/api/chat',{headers:token?{Authorization:'Bearer '+token}:{}});
test('AI proxy rejects anonymous, API-key-as-JWT, and unverified actor without provider calls',async()=>{
 let calls=0;
 const fake:typeof fetch=async(input,init)=>{calls++;const h=new Headers(init?.headers);assert.equal(h.get('apikey'),key);assert.equal(h.get('authorization'),'Bearer fixture-user');return new Response(String(input).includes('/auth/v1/user')?' {"id":"fixture"}':'[{"role":"publicador","publisher_id":"fixture","whatsapp_verified":false}]',{status:200});};
 assert.equal(await authorizeAiProxy(req(),env,fake),false);assert.equal(await authorizeAiProxy(req(key),env,fake),false);assert.equal(calls,0);
 assert.equal(await authorizeAiProxy(req('fixture-user'),env,fake),false);assert.equal(calls,2);
});
test('verified actor and technical admin can invoke existing proxy',async()=>{
 for(const actor of [{role:'publicador',publisher_id:'fixture',whatsapp_verified:true},{role:'admin',whatsapp_verified:false}]){
  const fake:typeof fetch=async(input)=>new Response(String(input).includes('/auth/v1/user')?' {"id":"fixture"}':JSON.stringify([actor]));
  assert.equal(await authorizeAiProxy(req('fixture-user'),env,fake),true);
 }
});
