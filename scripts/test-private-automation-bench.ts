import assert from 'node:assert/strict';
import puppeteer from 'puppeteer';
import { authorizeVirtualRequest,attachPrivateAutomation,createNodeTransport,PRIVATE_DATA_ORIGIN } from './lib/privateAutomationTransport';
import type { VirtualRequest,VirtualResponse } from './lib/privateAutomationTransport';

const req=(path:string,method='GET',body?:object):VirtualRequest=>({url:PRIVATE_DATA_ORIGIN+path,method,headers:{authorization:'attacker-choice',apikey:'attacker-choice'},body:body?JSON.stringify(body):undefined});
assert.equal(authorizeVirtualRequest(req('/rest/v1/app_settings?key=eq.pending_auto_import&select=value')),true);
assert.equal(authorizeVirtualRequest(req('/rest/v1/rpc/rvm_get_or_create_availability_token','POST',{p_publisher_id:'fixture'})),true);
for(const bad of [
 req('/rest/v1/app_settings?key=eq.availability_tokens&select=value'),req('/rest/v1/rpc/rvm_get_or_create_availability_token','POST',{p_publisher_id:'fixture',p_assignment_portal_token:'fake'}),
 req('/rest/v1/app_settings?select=*'),req('/rest/v1/app_settings?key=eq.automation_bot_token&select=value'),
 req('/rest/v1/app_settings?key=eq.pending_auto_import','POST',{key:'automation_bot_token',value:'fake'}),
 req('/rest/v1/publishers','DELETE'),req('/rest/v1/profiles','PATCH',{role:'admin'}),
 req('/rest/v1/rpc/verify_automation_bot_token','POST',{p_token:'fake'}),
 req('/rest/v1/rpc/some_admin_rpc','POST'),req('/rest/v1/publishers?select=profiles(*)'),
 req('/rest/v1/workbook_parts','DELETE'),req('/functions/v1/send-whatsapp','POST',{action:'delete-message',phone:'000'}),
]) assert.equal(authorizeVirtualRequest(bad),false);
let called=0;
const transport=createNodeTransport('https://db-fixture.invalid','SYNTHETIC-SERVER-KEY',async(_url,init)=>{
 called++;
 assert.equal((init?.headers as Record<string,string>).apikey,'SYNTHETIC-SERVER-KEY');
 assert.equal((init?.headers as Record<string,string>).authorization,'Bearer SYNTHETIC-SERVER-KEY');
 return new Response('[]',{headers:{'content-type':'application/json','authorization':'SYNTHETIC-SERVER-KEY'}});
});
assert.equal((await transport(req('/rest/v1/app_settings?key=eq.pending_auto_import&select=value'))).headers?.authorization,undefined);
assert.equal((await transport(req('/rest/v1/profiles','PATCH',{role:'admin'}))).status,403);
assert.equal(called,1);
const reflected=createNodeTransport('https://db-fixture.invalid','SYNTHETIC-SERVER-KEY',async()=>new Response('SYNTHETIC-SERVER-KEY'));
await assert.rejects(reflected(req('/rest/v1/publishers')),/rejected/);
const modernKey=['sb','secret','fixture-only'].join('_');
const internalToken='fixture-'.repeat(6);
const mockEnv=(name:string)=>name==='RVM_INTERNAL_EDGE_TOKEN'?internalToken:undefined;
let modernCalls=0;
const modernTransport=createNodeTransport('https://db-fixture.invalid',modernKey,async(_url,init)=>{
 modernCalls++;const h=new Headers(init?.headers);assert.equal(h.get('apikey'),modernKey);assert.equal(h.get('authorization'),null);assert.equal(h.get('x-bot-token'),internalToken);return new Response('{}');
},mockEnv);
const sendReq=req('/functions/v1/send-whatsapp','POST',{action:'send-text',phone:'00000000000',message:'fixture'});
assert.equal((await modernTransport(sendReq)).status,200);assert.equal(modernCalls,1);
const reflectedToken=createNodeTransport('https://db-fixture.invalid',modernKey,async()=>new Response(internalToken),mockEnv);
await assert.rejects(reflectedToken(sendReq),/rejected/);
console.log('Transport authorization and credential boundaries OK');

const active=process.argv.includes('--active');
const hasAdmin=!process.argv.includes('--no-admin');
const importSuccess=process.argv.includes('--import-success');
const today=new Date();
const add=(n:number)=>{const x=new Date(today);x.setDate(x.getDate()+n); return x.toISOString().slice(0,10)};
const late=add(26), near=add(14), importWeek=add(60);
const roles=[
 ['srvm','Superintendente da Reunião Vida e Ministério','00000000001'],
 ['ajd','Ajudante do Superintendente da Reunião Vida e Ministério','00000000002'],
 ['cca','Coordenador do Corpo de Anciãos','00000000003'],
 ['sec','Secretário','00000000004'],
 ['ss','Superintendente de Serviço','00000000005'],
 ['pub','Publicador','00000000006'],
] as const;
const pubs=roles.map(([id,funcao,phone])=>({id,data:{id,name:'Fixture '+id,funcao,phone,isServing:true,gender:'brother',condition:'Publicador',ageGroup:'Adulto',isBaptized:true,isHelperOnly:false,parentIds:[],canPairWithNonParent:true,aliases:[],privileges:{canGiveTalks:true,canGiveStudentTalks:true,canConductCBS:true,canReadCBS:true,canPray:true,canPreside:true},privilegesBySection:{canParticipateInTreasures:true,canParticipateInMinistry:true,canParticipateInLife:true},availability:{mode:'always',exceptionDates:[],availableDates:[]}}}));
const parts=[
 {id:'fixture-d30',week_id:late,date:late,tipo_parte:'Leitura da Bíblia',part_title:'3. Leitura da Bíblia',section:'Tesouros da Palavra de Deus',modalidade:'Leitura de Estudante',duracao:'4',status:'PENDENTE',seq:1,funcao:'Titular'},
 {id:'fixture-d21',week_id:near,date:near,tipo_parte:'Leitura da Bíblia',part_title:'3. Leitura da Bíblia',section:'Tesouros da Palavra de Deus',modalidade:'Leitura de Estudante',duracao:'4',status:'PROPOSTA',resolved_publisher_id:'pub',resolved_publisher_name:'Fixture pub',seq:1,funcao:'Titular'},
];
const calls:VirtualRequest[]=[];
const workbookHtml=`<article><h1>4-10 de janeiro</h1><h2>REFERÊNCIA FICTÍCIA</h2>
<h3>Cântico 1 e oração | Comentários iniciais (1 min)</h3>
<h2>TESOUROS DA PALAVRA DE DEUS</h2><h3>1. Tema fictício A</h3><p>(10 min) Exercício.</p>
<h3>2. Joias espirituais</h3><p>(10 min) Exercício.</p><h3>3. Leitura da Bíblia</h3><p>(4 min) Exercício.</p>
<h2>FAÇA SEU MELHOR NO MINISTÉRIO</h2><h3>4. Cultivando o interesse</h3><p>(4 min) DE CASA EM CASA.</p>
<h3>5. Cultivando o interesse</h3><p>(4 min) TESTEMUNHO INFORMAL.</p><h3>6. O que você diria?</h3><p>(3 min) Exercício.</p>
<h2>NOSSA VIDA CRISTÃ</h2><h3>Cântico 2</h3><h3>7. Necessidades locais</h3><p>(15 min)</p>
<h3>8. Estudo bíblico de congregação</h3><p>(30 min) Exercício.</p><h3>Comentários finais (3 min) | Cântico 3 e oração</h3></article>`;

let importCalls=0;
const json=(body:unknown):VirtualResponse=>({status:200,headers:{'content-type':'application/json'},body:JSON.stringify(body)});
const mock=async(r:VirtualRequest)=>{
  calls.push(r); const u=new URL(r.url);
  if(u.pathname.endsWith('/app_settings')){
    if(r.method==='POST')return json([]);
    if(u.searchParams.get('key')==='eq.pending_auto_import')return json([{value:{weeks:[importWeek]}}]);
    if(u.searchParams.get('key')==='eq.week_published')return json([{value:{}}]);
  }
  if(u.pathname.endsWith('/publishers'))return json(pubs);
  if(u.pathname.endsWith('/workbook_parts'))return json(r.method==='GET'?parts:[]);
  if(u.pathname.endsWith('/workbook_batches'))return json(r.method==='POST'?{id:'fixture-import-batch',file_name:'Fixture',week_range:'Fixture'}:[]);
  if(u.pathname.endsWith('/automation_bot_log'))return json(active?(r.method==='POST'?{id:'fixture-new-log'}:[]):[{id:'fixture-prior-success'}]);
  if(u.pathname.endsWith('/settings')&&u.searchParams.get('key')==='eq.zapi_automation_active')return json({value:true});
  if(u.pathname.endsWith('/rvm_get_or_create_availability_token'))return json('synthetic-availability-token');
  if(u.pathname.endsWith('/create_confirmation_portal_token'))return json('synthetic-portal-token');
  if(u.pathname.endsWith('/send-whatsapp'))return json({success:true,messageId:'mock-only'});
  return json([]);
};
const browser=await puppeteer.launch({headless:true,executablePath:process.env.BENCH_CHROME,args:['--no-sandbox','--disable-setuid-sandbox','--host-resolver-rules=MAP * ~NOTFOUND']});
try{
  const page=await browser.newPage();
  let denied=0;
  await attachPrivateAutomation(page,{assetRoot:'dist-private-automation',appOrigin:'https://automation-fixture.invalid',transport:mock,adminAlertPhone:hasAdmin?'00000000009':undefined,fetchWorkbook:async()=>{importCalls++;return new Response(JSON.stringify(importSuccess?{success:true,html:workbookHtml,articleUrl:'https://fixture.invalid/workbook',source:'fixture'}:{error:'Synthetic unavailable'}),{status:importSuccess?200:404,headers:{'content-type':'application/json'}})},onDeny:(method,path)=>{denied++; console.log("Mock deny",method,path)}});
  await page.waitForFunction(()=>document.getElementById('worker-status')?.textContent==='FINISHED',{timeout:60000});
  const out=await page.$eval('#worker-status',el=>el.getAttribute('data-outcome'));
  assert.equal(out,'success');
  assert.equal(importCalls,1);
  const retries=calls.filter(r=>new URL(r.url).pathname.endsWith('/app_settings')&&r.method==='POST'&&JSON.parse(r.body||'{}').key==='pending_auto_import');
  if(importSuccess){
    console.log(JSON.stringify({importSuccess, retries:retries.length, batchWrites:calls.filter(r=>r.method==='POST'&&new URL(r.url).pathname.endsWith('/workbook_batches')).length, partWrites:calls.filter(r=>r.method==='POST'&&new URL(r.url).pathname.endsWith('/workbook_parts')).length}));
    assert.equal(retries.length,0);
    assert.ok(calls.some(r=>r.method==='DELETE'&&new URL(r.url).pathname.endsWith('/app_settings')));
  }else{
    assert.equal(retries.length,1);
    assert.deepEqual(JSON.parse(retries[0].body||'{}').value.weeks,[importWeek]);
  }
  const messages=calls.filter(r=>new URL(r.url).pathname.endsWith('/send-whatsapp')).map(r=>JSON.parse(r.body||'{}'));
  if(!hasAdmin)assert.ok(messages.every(m=>m.phone!=='00000000009'));
  const logs=calls.filter(r=>new URL(r.url).pathname.endsWith('/automation_bot_log'));
  if(!active){
    assert.deepEqual(messages.map(m=>m.phone).sort(),importSuccess?[]:['00000000001','00000000002',...(hasAdmin?['00000000009']:[])]);
    assert.equal(logs.length,2);
    assert.equal(logs.every(r=>r.method==='GET'),true);
    assert.equal(denied,0);
    console.log('D60 failed import retained for retry; alerts only Admin/SRVM/Ajd; D30 and D21 duplicate-success skips confirmed. All outbound responses mocked.');
  }else{
    const report=logs.filter(r=>r.method==='PATCH'||r.method==='POST').map(r=>{const b=JSON.parse(r.body||'{}');return {method:r.method,action:b.action_type,status:b.status,partsGenerated:b.details?.partsGenerated,s89Sent:b.details?.s89Sent,s89Failed:b.details?.s89Failed,errors:b.details?.errors}});
    console.log(JSON.stringify({active:true,denied,mockMessages:messages.map(m=>({action:m.action,phone:m.phone})),logTransitions:report}));
    assert.ok(logs.some(r=>JSON.parse(r.body||'{}').action_type==='D-30_GENERATION'));
    assert.ok(logs.some(r=>JSON.parse(r.body||'{}').action_type==='D-21_PUBLICATION'));
    assert.ok(report.some(r=>r.status==='SUCCESS'&&r.partsGenerated===1));
    assert.ok(report.some(r=>r.status==='SUCCESS'&&r.s89Sent===1&&r.s89Failed===0));
    assert.ok(messages.some(m=>m.action==='send-image'&&m.phone==='00000000006'));
    assert.ok(messages.some(m=>m.action==='send-button-actions'&&m.phone==='00000000006'));
    assert.ok(messages.every(m=>!['00000000003','00000000004','00000000005'].includes(m.phone)));
    assert.ok(calls.some(r=>new URL(r.url).pathname.endsWith('/rvm_get_or_create_availability_token')));
    assert.equal(denied,0);
  }
}finally{await browser.close()}
