import assert from 'node:assert/strict';
import {isInternal} from '../supabase/functions/_shared/credentials';
const origin='https://rvm-worker-fixture.invalid';
const key=['sb','secret','fixture_worker'].join('_');
const token='test-message-authority-'.repeat(2);
Object.assign(process.env,{VITE_SUPABASE_URL:origin,SUPABASE_URL:origin,RVM_SUPABASE_SERVER_KEY:key,RVM_INTERNAL_EDGE_TOKEN:token,RVM_REQUIRE_MODERN_KEYS:'true'});
const env=(name:string)=>process.env[name];
const calls:Array<{action:string;authorized:boolean;token:boolean}>=[];
let rejectText=false;
globalThis.fetch=async (input,init)=>{
 const url=new URL(input instanceof Request?input.url:String(input));
 assert.equal(url.origin,origin,'no external network allowed');
 const headers=new Headers(init?.headers);
 if(url.pathname==='/functions/v1/send-whatsapp'){
   const body=JSON.parse(String(init?.body));
   const req=new Request(url,{headers});
   const authorized=isInternal(req,env);
   calls.push({action:body.action,authorized,token:headers.get('x-bot-token')===token});
   if(!authorized || (rejectText&&body.action!=='send-image'))return new Response(JSON.stringify({success:false}),{status:403,headers:{'content-type':'application/json'}});
   return new Response(JSON.stringify({success:true,messageId:'fixture-id'}),{headers:{'content-type':'application/json'}});
 }
 assert.equal(headers.has('x-bot-token'),false,'no internal token on DB calls');
 return new Response('[]',{headers:{'content-type':'application/json'}});
};
const {zapiOrchestrator}=await import('../src/services/zapiOrchestrator');
const {createS38ServerClient}=await import('./lib/s38ServerClient');
// Real direct send methods, no real database, network or recipients.
const phone='00000000000';
assert.equal((await zapiOrchestrator.sendTextDirect(phone,'fixture')).success,true);
assert.equal((await zapiOrchestrator.sendImageDirect(phone,'Zml4dHVyZQ==')).success,true);
assert.equal((await zapiOrchestrator.sendButtonActionsDirect(phone,'fixture',[{id:'x',type:'REPLY',label:'Test'}])).success,true);
const s38=createS38ServerClient(process.env);
assert.equal((await s38.functions.invoke('send-whatsapp',{body:{action:'send-text',phone,message:'fixture'}})).data.success,true);
const origLog=zapiOrchestrator.logDispatch;
zapiOrchestrator.logDispatch=async()=>{};
try{
 const full=await zapiOrchestrator.sendS89Direct('fixture-part',phone,'fixture','Zml4dHVyZQ==');
 assert.equal(full.completeDelivery,true);
 rejectText=true;
 const partial=await zapiOrchestrator.sendS89Direct('fixture-part',phone,'fixture','Zml4dHVyZQ==');
 assert.equal(partial.completeDelivery,false);
 assert.ok(calls.every(x=>x.authorized&&x.token));
 console.log('Node entrypoints: '+calls.length+' authenticated simulated requests; S38 + classic S89 full and partial verified; zero external traffic');
}finally{zapiOrchestrator.logDispatch=origLog}


// Real summary entrypoint rejects old telephone or reassigned part before any provider call.
{
 const oldFetch=globalThis.fetch, oldActive=zapiOrchestrator.isAutomationActive, oldLog=zapiOrchestrator.logDispatch;
 let lookupPhone='00000000002', owner='fixture-new', blocked=0;
 zapiOrchestrator.isAutomationActive=async()=>true;
 zapiOrchestrator.logDispatch=async(_id,_type,_phone,status)=>{assert.equal(status,'BLOCKED_IDENTITY');blocked++};
 globalThis.fetch=async(input,init)=>{
   const url=new URL(input instanceof Request?input.url:String(input));
   assert.equal(url.origin,origin);
   const fixture=url.pathname.endsWith('/publishers')?{data:{phone:lookupPhone}}:url.pathname.endsWith('/workbook_parts')?{resolved_publisher_id:owner}:null;
   assert.ok(fixture,'no unexpected call or provider dispatch');
   return new Response(JSON.stringify(fixture),{headers:{'content-type':'application/json'}});
 };
 try{
   assert.equal((await zapiOrchestrator.dispatchUpcomingAssignmentsSummary('fixture-publisher','00000000001')).success,false);
   lookupPhone='00000000001';
   assert.equal((await zapiOrchestrator.dispatchUpcomingAssignmentsSummary('fixture-publisher','00000000001',{expectedPartId:'fixture-part'})).success,false);
   assert.equal(blocked,2);
   console.log('Summary: old telephone and reassigned part rejected before provider call.');
 }finally{globalThis.fetch=oldFetch;zapiOrchestrator.isAutomationActive=oldActive;zapiOrchestrator.logDispatch=oldLog}
}

// Real queue entrypoint: secondary summary failure must not requeue primary.
rejectText=false;
process.env.SENTRY_DSN='';
let reads=0;let queueStatus='';let summaryCalls=0;
const existingFetch=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
 const url=new URL(input instanceof Request?input.url:String(input));
 assert.equal(url.origin,origin);
 if(url.pathname==='/rest/v1/workbook_parts'){return new Response(JSON.stringify({resolved_publisher_id:'fixture-publisher'}),{headers:{'content-type':'application/json'}});}
 if(url.pathname==='/rest/v1/whatsapp_queue'){
   const method=init?.method||'GET';
   if(method==='GET')return new Response(JSON.stringify(reads++===0?[{id:'fixture-queue',type:'COBRANCA_72H',payload:{phone,message:'fixture',options:{action:'send-text'},partId:'fixture-part',publisherId:'fixture-publisher',isLackOfConfirmation:true}}]:[]),{headers:{'content-type':'application/json'}});
   if(method==='PATCH'){queueStatus=JSON.parse(String(init?.body)).status;return new Response('',{status:200});}
 }
 return existingFetch(input,init);
};
const origSummary=zapiOrchestrator.dispatchUpcomingAssignmentsSummary;
zapiOrchestrator.dispatchUpcomingAssignmentsSummary=async()=>{summaryCalls++;return {success:false,error:'fixture failure'}};
try{
 await import('./whatsapp-queue-consumer');
 const deadline=Date.now()+15000;
 while(process.exitCode!==1 && Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,100));
 assert.equal(summaryCalls,1);assert.equal(queueStatus,'PROCESSED');assert.equal(process.exitCode,1);
 console.log('Queue: main reminder processed once; secondary summary failure exposes failed job without replay.');
 process.exitCode=0;
}finally{zapiOrchestrator.dispatchUpcomingAssignmentsSummary=origSummary}
