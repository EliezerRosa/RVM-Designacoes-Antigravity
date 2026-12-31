const esbuild=require('esbuild');
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const output=process.env.RVM_UX_OUT||path.resolve('docs-local/s89-recovery-browser');
fs.mkdirSync(output,{recursive:true});
const source='00000000-0000-4000-8000-000000000001', target='00000000-0000-4000-8000-000000000002';
const week='2027-01-11', stamp='2026-12-31T12:00:00.000Z';
const parts=[{id:source,weekId:week,weekDisplay:week,date:'2027-01-13',section:'Ministério',tituloParte:'6. Fixture',tipoParte:'Explicando suas crenças',modalidade:'Demonstração',funcao:'Titular',seq:15,resolvedPublisherId:'1',resolvedPublisherName:'Titular fictícia',rawPublisherName:'Titular fictícia',status:'DESIGNADA',isSubstitution:true,updatedAt:stamp},{id:target,weekId:week,weekDisplay:week,date:'2027-01-13',section:'Ministério',tituloParte:'6. Fixture - Ajudante',tipoParte:'Explicando suas crenças',modalidade:'Demonstração',funcao:'Ajudante',seq:16,resolvedPublisherId:'2',resolvedPublisherName:'Ajudante fictícia',rawPublisherName:'Ajudante fictícia',status:'PROPOSTA',isSubstitution:true,updatedAt:stamp}];
const publishers=[{id:'1',name:'Titular fictícia',phone:'000000000005'},{id:'2',name:'Ajudante fictícia',phone:'000000000006'}];
const rows=[{id:'fixture-a',source_part_id:target,target_part_id:target,source_publisher_id:'2',target_publisher_id:'2',source_updated_at:stamp,target_updated_at:stamp,stage:'new',recipient_phone:'000000000006',is_manual:false,failed_at:stamp,state:'ready'},{id:'fixture-b',source_part_id:target,target_part_id:source,source_publisher_id:'2',target_publisher_id:'1',source_updated_at:stamp,target_updated_at:stamp,stage:'partner',recipient_phone:'000000000005',is_manual:false,failed_at:stamp,state:'sent'}];
const modules={
  supabase:'const chain={select(){return this},eq(){return this},in(){return this},order(){return this},then(r){return Promise.resolve({data:window.__rows,error:null}).then(r)}};const ch={on(){return this},subscribe(){return this}};export const supabase={from:()=>chain,rpc:async()=>({data:[],error:null}),channel:()=>ch,removeChannel:()=>{}};',
  communicationService:'export const communicationService={prepareS89Message:async(p)=>({content:"Cartão atual de "+p.resolvedPublisherName}),getHistory:async()=>[],logNotification:async()=>{},sanitizeMessageForZApi:x=>x,prepareS89ReconfirmationMessage:async()=>({content:"fixture",phone:"000000000005"})};',
  zapiOrchestrator:'export const zapiOrchestrator={logDispatch:async()=>{},dispatchUpcomingAssignmentsSummary:async()=>({success:true,skipped:true})};',
  zapiSimplifiedDispatchService:'export const zapiSimplifiedDispatchService={dispatchS89:async()=>{window.__ordinary++;return {success:true,completeDelivery:true,flow:"CLASSIC_FULL"}}};',
  s89Generator:'export const copyS89ToClipboard=async()=>true;export const generateS89PngBase64=async()=>"fixture-image";',
  meetingScheduleService:'export const clearMeetingScheduleCache=()=>{};export const loadMeetingScheduleBundle=async()=>({overrides:{},schedule:{}});export const resolveMidweekMeetingInfo=()=>({dayOfWeek:3});export const resolveEffectiveMidweekDow=async()=>3;',
  s140GeneratorUnified:'export const prepareS140UnifiedData=async(p)=>({parts:[{id:p[0].id,mainHallAssignee:"Titular fictícia",mainHallAssistant:"Ajudante fictícia",tipoParte:"Explicando suas crenças"}]});export const renderS140ToElement=()=>"<div>Fixture</div>";',
  api:'export const api={getSetting:async(_k,d)=>d,setSetting:async()=>{}};',
  usePublisherProfileNotifications:'export const usePublisherProfileNotifications=()=>({notifications:[],dismiss:()=>{}});',
  AvailabilityChangesBanner:'export const AvailabilityChangesBanner=()=>null;',
  ConfirmationRefusalsBanner:'export const ConfirmationRefusalsBanner=()=>null;',
  ProfileChangeTooltipChip:'export const ProfileChangeTooltipChip=()=>null;',
  replacementOrchestratorService:'export const replacementOrchestratorService={recoverNotice:async(r)=>{window.__calls.push(r.id);r.state="sent";window.__rows.find(x=>x.id===r.id).state="sent";return {success:true,message:"Aviso recuperado"}}};',
};
(async()=>{
 const bundle=await esbuild.build({stdin:{contents:'import React from "react";import {createRoot} from "react-dom/client";import {S89SelectionModal} from "./src/components/S89SelectionModal";window.__rows='+JSON.stringify(rows)+';window.__calls=[];window.__ordinary=0;createRoot(document.getElementById("root")).render(<S89SelectionModal isOpen={true} onClose={()=>{}} weekParts={'+JSON.stringify(parts)+'} weekId="'+week+'" publishers={'+JSON.stringify(publishers)+'}/>);',loader:'tsx',resolveDir:process.cwd()},jsx:'automatic',bundle:true,write:false,format:'iife',loader:{'.css':'text'},plugins:[{name:'fixture-transport',setup(b){b.onResolve({filter:/.*/},args=>{const key=args.path.split('/').pop();return Object.hasOwn(modules,key)?{path:key,namespace:'fixture'}:undefined});b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:modules[args.path],loader:'js',resolveDir:process.cwd()}));}}]});
 const browser=await chromium.launch({executablePath:process.env.RVM_UX_BROWSER_EXECUTABLE||(process.platform==='win32'&&fs.existsSync('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe')?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':undefined),headless:true,args:['--disable-background-networking']});
 try{
 const page=await browser.newPage({viewport:{width:1360,height:900}});await page.route('**/*',r=>r.abort());page.on('pageerror',e=>console.error('UI fixture',e.message));await page.setContent('<html><body><div id="root"></div></body></html>');await page.addScriptTag({content:bundle.outputFiles[0].text});
 const checks=[];const ok=(x)=>{checks.push(x);console.log('PASS '+x)};
 await page.getByRole('heading',{name:/Enviar Cartões/}).waitFor();
 const previews=page.getByRole('textbox',{name:/Prévia canônica/});await previews.first().waitFor();assert.equal(await previews.count(),2);assert.ok(await previews.first().evaluate(x=>x.readOnly));assert.ok(await previews.nth(1).evaluate(x=>x.readOnly));ok('Duas prévias canônicas somente leitura');
 assert.equal(await page.getByRole('button',{name:/Substituição/}).count(),0);assert.equal(await page.getByTitle(/Gera\/recupera link/).count(),0);ok('Sem botão para adulterar flag ou link');
 assert.equal(await page.getByRole('button',{name:/S-89 z-api/}).count(),2);assert.equal(await page.getByRole('button',{name:/Reconf/}).count(),2);ok('Ações distintas preservadas');
 await page.screenshot({path:path.join(output,'s89-normal.png')});
 await page.getByRole('button',{name:'Recuperar avisos',exact:true}).click();await page.getByText('Não enviado (recuperável)',{exact:false}).waitFor();assert.equal(await page.getByRole('textbox',{name:/Prévia canônica/}).count(),0);assert.equal(await page.getByRole('button',{name:/S-89 z-api/}).count(),0);ok('Recuperação isolada de envio comum');
 const btn=page.getByRole('button',{name:'Recuperar somente este aviso'});assert.equal(await btn.count(),2);assert.equal(await btn.nth(1).isEnabled(),false);ok('Aviso entregue não pode ser recuperado');
 page.once('dialog',d=>d.dismiss());await btn.first().click();assert.equal(await page.evaluate(()=>window.__calls.length),0);ok('Cancelamento não envia');
 page.on('dialog',d=>d.accept());await btn.first().click();await page.getByText('Recuperado',{exact:false}).first().waitFor();assert.equal(await page.evaluate(()=>window.__calls.length),1);assert.equal(await page.evaluate(()=>window.__ordinary),0);await page.waitForFunction(()=>document.querySelectorAll('button:disabled').length>=2);ok('Uma confirmação, um aviso, nenhum envio genérico');
 await page.screenshot({path:path.join(output,'s89-recovery.png')});
 await page.getByRole('button',{name:'Voltar aos cartões individuais'}).click();await previews.first().waitFor();ok('Retorna ao modal sem perda de controles');
 console.log(JSON.stringify({checks,passed:checks.length}));fs.writeFileSync(path.join(output,'results.json'),JSON.stringify({checks,passed:checks.length},null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
