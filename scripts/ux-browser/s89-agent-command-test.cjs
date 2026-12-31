const esbuild = require('esbuild');
const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
// Isolated browser fixture. No real auth, data, messages, network or provider.
const week = '2027-01-11';
const part = {id:'fixture-p1',weekId:week,weekDisplay:week,date:'2027-01-13',section:'Ministério',tituloParte:'6. Explicando suas crenças',tipoParte:'Explicando suas crenças',funcao:'Titular',seq:15,status:'DESIGNADA',resolvedPublisherName:'Ana Teste'};
const parts=[part,{...part,id:'fixture-p2',funcao:'Ajudante',seq:16,resolvedPublisherName:'Ana Outra'},{...part,id:'fixture-p3',weekId:'2027-01-18'}];
const pubs=[{id:'fixture-a',name:'Ana Teste',gender:'sister',condition:'Publicadora',privileges:{}},{id:'fixture-b',name:'Ana Outra',gender:'sister',condition:'Publicadora',privileges:{}}];
const modules={
  AuthContext:'export const useAuth=()=>({profile:{id:"fixture-profile",role:"admin",publisher_id:"fixture-a"},isAdmin:true});',
  chatHistoryService:'export const chatHistoryService={getRecentSessions:async()=>{window.__sessionReady=true;return [{id:"fixture-session",title:"Temporal Chat",messages:[]}]},createSession:async()=>({id:"fixture-session"}),addMessage:async()=>{await new Promise(r=>setTimeout(r,30));}};',
  agentService:'export const isAgentConfigured=()=>true;export const getSuggestedQuestions=()=>[];export const askAgent=async()=>{window.__agentCalls++;await new Promise(r=>setTimeout(r,60));return window.__agentCalls===1?{success:false,error:"TypeError: Failed to fetch at Object.apply (private-fixture.js:1)",message:"",actions:[{type:"SEND_S89",params:{},description:"never execute"}]}:{success:true,message:"Resposta ficticia",actions:[]}};',
  agentActionService:'export const WRITE_AGENT_ACTIONS=new Set();export const agentActionService={executeAction:async(action)=>{window.__executed.push(action);await new Promise(r=>setTimeout(r,30));if(!["SHOW_MODAL","QUERY_PUBLISHER_PROFILE","QUERY_PUBLISHER_LIST","QUERY_WEEK_ASSIGNMENTS","QUERY_VACANT_PARTS"].includes(action.type))throw Error("unexpected action");return {success:true,message:"Consulta local: "+action.description,actionType:action.type,data:action.type==="SHOW_MODAL"?{modal:action.params.modal}:undefined}},detectAllActions:()=>[]};',
  supabase:'const chain={select(){return this},eq(){return this},in(){return this},is(){return this},order(){return this},limit(){return this},maybeSingle(){return Promise.resolve({data:null,error:null})},single(){return Promise.resolve({data:null,error:null})},then(r){return Promise.resolve({data:[],error:null}).then(r)}};const ch={on(){return this},subscribe(){return this}};export const supabase={from:()=>chain,rpc:async()=>({data:null,error:null}),channel:()=>ch,removeChannel:()=>{}};',
  AvailabilityChangesBanner:'export const AvailabilityChangesBanner=()=>null;',
};
(async()=>{
 const entry=[
  "import React from 'react';import {createRoot} from 'react-dom/client';",
  "import TemporalChat from './src/components/TemporalChat';import {loadPermissions,clearPermissions} from './src/services/permissionService';",
  "window.__agentCalls=0;window.__executed=[];window.__open=[];window.__focused=[];window.__mine=0;const root=createRoot(document.getElementById('root'));let renderKey=0;",
  "window.__restrict=()=>clearPermissions();window.__render=async(canSendZap,currentWeekId,withPart=true,reset=true,admin=true)=>{if(admin)await loadPermissions('fixture-profile','admin',null);else clearPermissions();if(reset){renderKey++;window.__sessionReady=false;}root.render(<TemporalChat key={renderKey} publishers="+JSON.stringify(pubs)+" parts={withPart?"+JSON.stringify(parts)+":[]}",
  "currentWeekId={currentWeekId||undefined} accessLevel=\"elder\" canSendZap={canSendZap} focusedPartId={null} onPartFocus={id=>window.__focused.push(id)} onOpenMyAssignments={()=>{window.__mine++}} onAction={r=>window.__open.push(r)}/>);};",
  "void window.__render(true,'"+week+"');",
 ].join('\n').replace('publishers=[','publishers={[').replace('}] parts','}]} parts');
 const bundle=await esbuild.build({stdin:{contents:entry,loader:'tsx',resolveDir:process.cwd()},jsx:'automatic',bundle:true,write:false,format:'iife',define:{'import.meta.env':'{}'},loader:{'.css':'text'},plugins:[{name:'fixture-transport',setup(b){b.onResolve({filter:/.*/},args=>{const k=args.path.split('/').pop().replace(/\.(tsx?|js)$/,'');return Object.hasOwn(modules,k)?{path:k,namespace:'fixture'}:undefined});b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:modules[args.path],loader:'js',resolveDir:process.cwd()}));}}]});
 if(process.env.RVM_UX_DOM==='1') return runDom(bundle.outputFiles[0].text);
 const path=process.env.RVM_UX_BROWSER_EXECUTABLE||(process.platform==='win32'&&fs.existsSync('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe')?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':undefined);
 const browser=await chromium.launch({executablePath:path,headless:true,args:['--disable-background-networking','--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1200,height:800}});
  await page.route('**/*',r=>r.request().url()==='https://fixture.invalid/'?r.fulfill({contentType:'text/html',body:'<html><body><div id=root></div></body></html>'}):r.abort());
  page.on('pageerror',e=>console.error('fixture page error:',e.message));
  await page.goto('https://fixture.invalid/');await page.addScriptTag({content:bundle.outputFiles[0].text});
  const input=page.getByPlaceholder('Peça uma ação ou digite / para atalhos');
  const counts=()=>page.evaluate(()=>({agents:window.__agentCalls,actions:window.__executed.length,opens:window.__open.length,focus:window.__focused.length}));
  const twice=async(text)=>{await input.fill(text);await input.evaluate(el=>{for(let i=0;i<2;i++)el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',bubbles:true}));});};
  const send=async(text)=>{await input.fill(text);await input.press('Enter');};
  const render=async(z,w=week,p=true,reset=true,admin=true)=>{await page.evaluate(x=>window.__render(...x),[z,w,p,reset,admin]);if(reset)await page.waitForFunction(()=>window.__sessionReady);await page.waitForTimeout(80);};
  const picker=page.getByRole('group',{name:'Escolha a correspondência'});
  const lastAction=()=>page.evaluate(()=>window.__executed.at(-1));
  await twice('S-89');
  await page.getByText('Abrindo o modal S-89. Nenhuma mensagem foi enviada.',{exact:true}).waitFor();
  assert.deepEqual(await counts(),{agents:0,actions:0,opens:1,focus:0});
  assert.equal(await page.evaluate(()=>window.__open[0].data.weekId),week);
  console.log('PASS S-89 bare, double Enter, no provider/action');
  await render(false);await send('S-89');
  await page.getByText('Acesso à ferramenta S-89 não autorizado.',{exact:true}).waitFor();
  assert.equal((await counts()).opens,1);
  console.log('PASS S-89 permission');
  await render(true,null);await send('S-89');
  await page.getByText('Selecione a semana antes de abrir o S-89.',{exact:true}).waitFor();
  console.log('PASS S-89 no week');
  await render(true,week,false);await send('S-89');
  await page.getByText(/Os dados da semana ainda não estão disponíveis/).waitFor();
  assert.deepEqual(await counts(),{agents:0,actions:0,opens:1,focus:0});
  console.log('PASS S-89 no phantom week');
  await render(true);await send('Publicadores');
  await page.getByText(/Consulta local: Consultar publicadores/).waitFor();
  assert.equal((await lastAction()).type,'QUERY_PUBLISHER_LIST');
  assert.equal((await counts()).agents,0);
  console.log('PASS direct collection subject');
  await send('Apostila');
  await page.getByText(/Consulta local: Abrir apostila/).waitFor();
  assert.equal((await lastAction()).params.modal,'workbook');
  assert.equal((await counts()).opens,2);
  console.log('PASS existing permitted modal');
  await send('Ana');
  await picker.waitFor();assert.equal(await picker.getByRole('button',{name:/Publicador:/}).count(),2);
  assert.equal((await counts()).actions,2);
  await picker.getByRole('button',{name:/Ana Outra/}).click();
  await page.getByText(/Consulta local: Publicador: Ana Outra/).waitFor();
  assert.equal((await lastAction()).params.publisherId,'fixture-b');
  assert.equal((await counts()).agents,0);
  console.log('PASS ambiguity exact ID after explicit choice');
  await send('Ana Teste');
  await page.getByText(/Consulta local: Publicador: Ana Teste/).waitFor();
  assert.equal((await lastAction()).params.publisherId,'fixture-a');
  console.log('PASS exact full name direct');
  await send('Explicando suas crenças');
  await picker.waitFor();assert.equal(await picker.getByRole('button',{name:/Parte:/}).count(),2);
  await picker.getByRole('button',{name:/Ajudante/}).click();
  await page.getByText(/em foco. Nenhuma alteração realizada/).waitFor();
  assert.equal(await page.evaluate(()=>window.__focused.at(-1)),'fixture-p2');
  console.log('PASS part ambiguity restricted to current week');
  await send('designações');await picker.waitFor();
  await picker.getByRole('button',{name:/partes pendentes/}).click();
  await page.getByText(/Consulta local: Consultar partes pendentes/).waitFor();
  assert.equal((await lastAction()).type,'QUERY_VACANT_PARTS');
  console.log('PASS semantic ambiguity of generic subject');
  await send('designações');await picker.waitFor();
  const before=(await counts()).actions;
  await render(true,'2027-01-18',true,false);
  await picker.getByRole('button',{name:/designações da semana/}).click();
  await page.getByText(/O contexto ou as permissões mudaram/).waitFor();
  assert.equal((await counts()).actions,before);
  console.log('PASS stale week choice rejected');
  await render(true);await send('Ana');await picker.waitFor();
  await page.evaluate(()=>window.__restrict());
  await picker.getByRole('button',{name:/Ana Teste/}).click();
  await page.getByText(/O contexto ou as permissões mudaram/).waitFor();
  assert.equal((await counts()).actions,before);
  await render(true,week,true,true,false);
  await send('Ana Teste');await page.getByText(/Não há correspondência disponível/).waitFor();
  assert.equal((await counts()).actions,before);assert.equal((await counts()).agents,0);
  console.log('PASS stale and out-of-scope publisher rejected');
  await render(true);
  const prompt='Explique o fluxo ficticio desta demonstracao.';
  await twice(prompt);await page.getByText(/Não foi possível conectar ao servidor/).waitFor();
  assert.equal(await input.inputValue(),prompt);assert.equal(await page.getByText(/private-fixture|TypeError|Failed to fetch/).count(),0);
  assert.equal((await counts()).agents,1);assert.equal((await counts()).actions,before);
  await page.waitForTimeout(150);assert.equal((await counts()).agents,1);
  await input.press('Enter');await page.getByText('Resposta ficticia',{exact:true}).waitFor();
  assert.equal((await counts()).agents,2);assert.equal((await counts()).actions,before);
  console.log('PASS failed network and deliberate retry, no duplicate actions');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

// Same real bundled component and same transport fixtures, no browser layout
// claim. This fallback works where the Chromium binary cannot be installed.
async function runDom(bundle){
 const { JSDOM }=require('jsdom');
 const dom=new JSDOM('<html><body><div id=root></div></body></html>',{url:'https://fixture.invalid/',runScripts:'dangerously',pretendToBeVisual:true});
 const w=dom.window,d=w.document;
 w.HTMLElement.prototype.scrollIntoView=()=>{};
 w.ResizeObserver=class {observe(){} unobserve(){} disconnect(){}};
 w.IntersectionObserver=class {observe(){} unobserve(){} disconnect(){}};
 w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}});
 w.fetch=()=>Promise.reject(new TypeError('fixture network disabled'));
 w.alert=()=>{};w.confirm=()=>false;
 const delay=ms=>new Promise(r=>setTimeout(r,ms));
 const wait=async(fn,label)=>{for(let i=0;i<150;i++){const v=fn();if(v)return v;await delay(20);}throw Error('Missing '+label+' | '+d.body.textContent.slice(0,600));};
 const input=()=>d.querySelector('input[placeholder="Peça uma ação ou digite / para atalhos"]');
 const picker=()=>d.querySelector('fieldset[aria-label="Escolha a correspondência"]');
 const text=rx=>wait(()=>rx.test(d.body.textContent),String(rx));
 const send=async(v,double=false)=>{const field=await wait(()=>{const a=input();return a&&!a.disabled?a:null;},'input enabled');field.focus();field.value=v;field.dispatchEvent(new w.Event('input',{bubbles:true}));const button=[...d.querySelectorAll('button')].find(b=>b.textContent.trim()==='Enviar');assert.ok(button);button.click();if(double) button.click();};
 const choose=async(rx)=>{const button=await wait(()=>[...(picker()?.querySelectorAll('button')||[])].find(b=>rx.test(b.textContent)&&!b.disabled),'choice '+rx);button.click();};
 const render=async(...args)=>{await w.__render(...args);if(args[3]!==false)await wait(()=>w.__sessionReady,'chat session fixture');await delay(120);};
 const last=()=>w.__executed.at(-1);
 const total=()=>w.__executed.length;
 const check=(label)=>console.log('PASS DOM '+label);
 try{
  w.eval(bundle);await wait(()=>w.__sessionReady,'chat session fixture');await delay(100);
  await send('S-89',true);await text(/Abrindo o modal S-89/);assert.equal(w.__open.length,1);assert.equal(w.__agentCalls,0);assert.equal(total(),0);assert.equal(w.__open[0].data.weekId,week);check('bare S89, duplicate submit');
  await render(false,week);await send('S-89');await text(/Acesso à ferramenta S-89 não autorizado/);assert.equal(w.__open.length,1);check('S89 permission');
  await render(true,null);await send('S-89');await text(/Selecione a semana antes de abrir/);check('S89 no week');
  await render(true,week,false);await send('S-89');await text(/Os dados da semana ainda não estão disponíveis/);assert.equal(w.__open.length,1);assert.equal(w.__agentCalls,0);check('S89 no data');
  await render(true,week);await send('Publicadores');await text(/Consulta local: Consultar publicadores/);assert.equal(last().type,'QUERY_PUBLISHER_LIST');check('direct collection');
  await send('Apostila');await text(/Consulta local: Abrir apostila/);assert.equal(last().params.modal,'workbook');assert.equal(w.__open.length,2);check('existing permitted modal');
  await send('Ana');await wait(picker,'ambiguous name picker');assert.equal(total(),2);assert.equal([...picker().querySelectorAll('button')].filter(b=>/Publicador:/.test(b.textContent)).length,2);
  await choose(/Ana Outra/);await text(/Consulta local: Publicador: Ana Outra/);assert.equal(last().params.publisherId,'fixture-b');check('ambiguous publisher exact selected ID');
  await send('Ana Teste');await text(/Consulta local: Publicador: Ana Teste/);assert.equal(last().params.publisherId,'fixture-a');check('exact full name');
  await send('Explicando suas crenças');await wait(picker,'part picker');assert.equal([...picker().querySelectorAll('button')].filter(b=>/Parte:/.test(b.textContent)).length,2);
  await choose(/Ajudante/);await text(/em foco. Nenhuma alteração realizada/);assert.equal(w.__focused.at(-1),'fixture-p2');check('part ambiguity restricted to week');
  await send('designações');await wait(picker,'subject picker');await choose(/partes pendentes/);await text(/Consulta local: Consultar partes pendentes/);assert.equal(last().type,'QUERY_VACANT_PARTS');check('generic subject options');
  await send('designações');await wait(picker,'stale subject picker');const before=total();await render(true,'2027-01-18',true,false);
  await choose(/designações da semana/);await text(/O contexto ou as permissões mudaram/);assert.equal(total(),before);check('stale week rejected');
  await render(true,week);await send('Ana');await wait(picker,'stale profile picker');w.__restrict();await choose(/Ana Teste/);await text(/O contexto ou as permissões mudaram/);assert.equal(total(),before);
  await render(true,week,true,true,false);await send('Ana Teste');await text(/Não há correspondência disponível/);assert.equal(total(),before);assert.equal(w.__agentCalls,0);check('stale and out-of-scope publisher rejected');
  await render(true,week);const q='Explique o fluxo ficticio desta demonstracao.';await send(q,true);await text(/Não foi possível conectar ao servidor/);
  assert.equal(input().value,q);assert.doesNotMatch(d.body.textContent,/private-fixture|TypeError|Failed to fetch/);assert.equal(w.__agentCalls,1);assert.equal(total(),before);
  await delay(150);assert.equal(w.__agentCalls,1);await send(q);await text(/Resposta ficticia/);assert.equal(w.__agentCalls,2);assert.equal(total(),before);check('network failure/manual retry without duplicate actions');
 }finally{w.close();}
}
