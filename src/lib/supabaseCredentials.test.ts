import assert from 'node:assert/strict';
import test from 'node:test';
import { apiHeaders, internalHeaders, isInternal, keyAwareFetch, serverMessagingFetch, publicKey, serverKey } from '../../supabase/functions/_shared/credentials';
const server = ['sb','secret','fixture_only'].join('_');
const pub = ['sb','publishable','fixture_only'].join('_');
const token = 'fixture-'.repeat(6);
const legacy = 'fixture-legacy';
const env = {RVM_SUPABASE_SERVER_KEY:server,RVM_SUPABASE_PUBLISHABLE_KEY:pub,RVM_INTERNAL_EDGE_TOKEN:token,RVM_REQUIRE_MODERN_KEYS:'true',SUPABASE_SERVICE_ROLE_KEY:legacy};
const get = (key: string) => env[key as keyof typeof env];
const request = (headers:Record<string,string>) => new Request('https://fixture.invalid/functions/v1/send-whatsapp',{headers});
test('modern keys require dedicated internal credential, not raw secret or public key',()=>{
 assert.equal(serverKey(get),server);assert.equal(publicKey(get),pub);
 assert.deepEqual(apiHeaders(server),{apikey:server});
 assert.equal(isInternal(request({apikey:server}),get),false);
 assert.equal(isInternal(request({apikey:server,'x-bot-token':server}),get),false);
 assert.equal(isInternal(request({apikey:pub,'x-bot-token':token}),get),true);
 assert.equal(isInternal(request(internalHeaders(server,get)),get),true);
 assert.equal(isInternal(request({Authorization:'Bearer '+legacy}),get),false);
 assert.equal(isInternal(request({apikey:pub,'x-bot-token':'wrong'}),get),false);
 assert.throws(()=>internalHeaders(server,key=>key==='RVM_REQUIRE_MODERN_KEYS'?'true':undefined));
});
test('legacy transition only until modern flag; missing key fails closed',()=>{
 assert.equal(serverKey(key=>key==='SUPABASE_SERVICE_ROLE_KEY'?legacy:undefined),legacy);
 assert.equal(isInternal(request({Authorization:'Bearer '+legacy}),key=>key==='SUPABASE_SERVICE_ROLE_KEY'?legacy:undefined),true);
 assert.equal(serverKey(key=>key==='RVM_REQUIRE_MODERN_KEYS'?'true':undefined),'');
 assert.equal(publicKey(key=>key==='RVM_REQUIRE_MODERN_KEYS'?'true':undefined),'');
});
test('remove API key-as-Bearer only, preserve actual user JWT and apikey',async()=>{
 const values:Array<string|null>=[];
 const fetcher:typeof fetch=async(_input,init)=>{const h=new Headers(init?.headers);values.push(h.get('authorization'),h.get('apikey'));return new Response('fixture');};
 const wrapped=keyAwareFetch(pub,fetcher);
 await wrapped('https://fixture.invalid/rest/v1/publishers',{headers:{apikey:pub,Authorization:'Bearer '+pub}});
 await wrapped('https://fixture.invalid/rest/v1/publishers',{headers:{apikey:pub,Authorization:'Bearer fixture-user-jwt'}});
 assert.deepEqual(values,[null,pub,'Bearer fixture-user-jwt',pub]);
});

test('real Supabase SDK Node messaging transport uses internal auth only for canonical POST; no redirect or browser privilege', async()=>{
 const {createClient}=await import('@supabase/supabase-js');
 const calls:Array<{url:string;token:string|null;authorized:boolean;redirect?:RequestRedirect}>=[];
 const upstream:typeof fetch=async(input,init)=>{
   const url=input instanceof Request?input.url:String(input);
   const headers=new Headers(init?.headers);calls.push({url,token:headers.get('x-bot-token'),authorized:isInternal(new Request(url,{headers}),get),redirect:init?.redirect});
   return new Response(JSON.stringify({success:true,messageId:'fixture'}),{headers:{'content-type':'application/json'}});
 };
 const base='https://fixture.invalid';
 const transport=serverMessagingFetch(base,server,get,upstream);
 const client=createClient(base,server,{global:{fetch:transport},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const r=await client.functions.invoke('send-whatsapp',{body:{action:'send-text',phone:'fixture',message:'fixture'}});
 assert.equal(r.error,null);assert.equal(calls[0].authorized,true);assert.equal(calls[0].redirect,'error');
 await transport(base+'/rest/v1/publishers',{method:'GET',headers:{apikey:server}});
 await transport('https://other.invalid/functions/v1/send-whatsapp',{method:'POST',body:'fixture'});
 await transport(base+'/functions/v1/send-whatsapp?x=1',{method:'POST',body:'fixture'});
 assert.deepEqual(calls.slice(1).map(x=>x.token),[null,null,null]);
 const browser=createClient(base,pub,{global:{fetch:keyAwareFetch(pub,upstream)},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 await browser.functions.invoke('send-whatsapp',{body:{action:'send-text'}});
 assert.equal(calls.at(-1)?.authorized,false);
 const broken=serverMessagingFetch(base,server,name=>name==='RVM_INTERNAL_EDGE_TOKEN'?undefined:get(name),upstream);
 await assert.rejects(()=>broken(base+'/functions/v1/send-whatsapp',{method:'POST',body:'fixture'}),/Missing internal/);
 assert.equal(calls.length,5);
});
