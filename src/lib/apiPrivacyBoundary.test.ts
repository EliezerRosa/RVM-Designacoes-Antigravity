import test from 'node:test';
import assert from 'node:assert/strict';
import nlu from '../../api/conversa-nlu';
import chat from '../../api/chat';
// @ts-expect-error Existing Vercel JavaScript handler has no TS declaration.
import legacySave from '../../api/save.js';

test('API privacy boundaries: both IA routes deny anonymous/unverified, authorized calls contain no key in URL, errors never reflect data', async () => {
 const names=['VITE_SUPABASE_URL','VITE_SUPABASE_PUBLISHABLE_KEY','RVM_SUPABASE_PUBLISHABLE_KEY','RVM_REQUIRE_MODERN_KEYS','GEMINI_API_KEY','MISTRAL_API_KEY','DEEPSEEK_API_KEY','CF_AI_TOKEN','SENTRY_DSN','VITE_SENTRY_DSN'];
 const backup=Object.fromEntries(names.map(k=>[k,process.env[k]]));
 const orig=globalThis.fetch;
 const key='fixture-provider-secret-not-real';
 const privateError='fixture-private-prompt-or-token';
 let verified=false, providerCalls=0, providerStatus=200;
 let redirectAt: string | null = null;
 let opaqueRedirect=false;
 let authCalls=0;
 const req=(path:string, token?:string)=>new Request('https://fixture.invalid/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify({utterance:'fixture utterance',thinking_level:'LOW',contents:[{role:'user',parts:[{text:'fixture'}]}]})});
 try {
 for(const n of names) delete process.env[n];
 Object.assign(process.env,{VITE_SUPABASE_URL:'https://fixture.invalid',RVM_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',RVM_REQUIRE_MODERN_KEYS:'true',GEMINI_API_KEY:key});
 globalThis.fetch=async(input,init)=>{
   const u=new URL(String(input));
   if(u.hostname==='fixture.invalid'){
     authCalls++;
     // Reproduz a limitacao documentada pela bancada Edge do calendario:
     // redirect:'error' lanca antes de executar o request, mesmo sem redirect real.
     if(init?.redirect==='error') throw new TypeError('Edge runtime does not support redirect:error');
     assert.equal(init?.redirect,'manual');
     assert.equal(new Headers(init?.headers).get('apikey'),'sb_publishable_fixture');
     if (u.pathname===redirectAt) {
       if(opaqueRedirect){
         const opaque=Response.error();
         Object.defineProperty(opaque,'type',{value:'opaqueredirect'});
         assert.equal(opaque.status,0);assert.equal(opaque.ok,false);
         return opaque;
       }
       return new Response(null,{status:307,headers:{Location:'https://other.invalid/should-not-follow'}});
     }
     assert.equal(new Headers(init?.headers).get('Authorization'),'Bearer fixture-user');
     if(u.pathname==='/auth/v1/user') return Response.json({id:'fixture'});
     assert.equal(u.pathname,'/rest/v1/profiles');
     return Response.json([{role:'publicador',publisher_id:'fixture',whatsapp_verified:verified}]);
   }
   assert.equal(u.hostname,'generativelanguage.googleapis.com');
   assert.equal(u.search,'');assert.equal(new Headers(init?.headers).get('x-goog-api-key'),key);
   providerCalls++;
   if(providerStatus!==200)return new Response(JSON.stringify({error:{message:privateError+key}}),{status:providerStatus});
   return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({intentId:'query-week-assignments',slots:{},confidence:0.95})}]}}]});
 };
 for(const [path,handler] of [['chat',chat],['conversa-nlu',nlu]] as const){
   assert.equal((await handler(req(path))).status,401);
   assert.equal((await handler(req(path,'fixture-user'))).status,401);
 }
 assert.equal(providerCalls,0);
 verified=true;
 assert.equal((await chat(req('chat','fixture-user'))).status,200);
 const classification=await nlu(req('conversa-nlu','fixture-user'));
 assert.equal(classification.status,200);assert.equal((await classification.json()).intentId,'query-week-assignments');
 assert.equal(providerCalls,2);
 // Nenhum redirecionamento de Auth ou perfil pode encaminhar o JWT ou autorizar IA.
 for(const opaque of [false,true]) for(const stage of ['/auth/v1/user','/rest/v1/profiles']){
   opaqueRedirect=opaque;
   redirectAt=stage;
   for(const [path,handler] of [['chat',chat],['conversa-nlu',nlu]] as const){
     const before=authCalls;
     const response=await handler(req(path,'fixture-user'));
     assert.equal(response.status,401);
     assert.equal(authCalls-before,stage==='/auth/v1/user'?1:2);
   }
 }
 redirectAt=null;
 assert.equal(providerCalls,2);
 providerStatus=400;
 for(const [path,handler] of [['chat',chat],['conversa-nlu',nlu]] as const){
   const response=await handler(req(path,'fixture-user'));
   const body=await response.text();
   assert.ok(!body.includes(key));assert.ok(!body.includes(privateError));
   assert.equal(response.headers.get('cache-control'),'no-store');
 }
 assert.equal(providerCalls,4);
 } finally {
 globalThis.fetch=orig;for(const [k,v] of Object.entries(backup)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
 }
});

test('legacy write route is retired without reading private payload or contacting GitHub',()=>{
 const req={method:'POST',get body(){throw new Error('Must not read body');}};
 let status=0;const headers:Record<string,string>={};
 const res={setHeader(k:string,v:string){headers[k]=v;},status(v:number){status=v;return this;},json(v:unknown){return v;},end(){}};
 const response=legacySave(req,res);
 assert.equal(status,410);assert.equal(headers['Cache-Control'],'no-store');
 assert.deepEqual(response,{error:'Legacy persistence retired'});
});
