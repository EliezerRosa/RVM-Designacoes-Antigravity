const esbuild=require('esbuild'),{chromium}=require('playwright'),fs=require('fs'),assert=require('node:assert/strict'),path=require('path');
const root=process.cwd(), output=process.env.RVM_UX_OUT || path.resolve(root,'docs-local/ux-browser'), checks=[];fs.mkdirSync(output,{recursive:true});
async function bundle(contents,dir=root,plugins=[]){return (await esbuild.build({stdin:{contents,loader:'tsx',resolveDir:dir},jsx:'automatic',bundle:true,write:false,format:'iife',plugins,loader:{'.css':'text'}})).outputFiles[0].text}
async function pageFor(ctx,html,code){const p=await ctx.newPage();await p.setContent(html);await p.addScriptTag({content:code});return p}
const html=css=>'<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+'</style></head><body><div id="root"></div></body></html>';
const read=f=>fs.readFileSync(path.join(root,f),'utf8').replace(/^@import[^;]+;/gm,'');
(async()=>{
const browser=await chromium.launch({executablePath:process.env.RVM_UX_BROWSER_EXECUTABLE || (process.platform==='win32' && fs.existsSync('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe')?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':undefined),headless:true,args:['--disable-background-networking']});
try{
 const ctx=await browser.newContext({viewport:{width:1366,height:900}});await ctx.route('**/*',r=>r.abort());
 const ui2=await bundle(`import React,{useState} from 'react'; import {createRoot} from 'react-dom/client';import {BriefingModal} from './src/features/conversa/ui/BriefingModal'; const briefing={userName:'Pessoa fictícia',hasPendingItems:true,assignmentsToConfirm:[],assignmentsToFulfill:[],upcomingEvents:[{id:'e',name:'Evento fictício',startDate:'2027-01-04'}],writtenGreeting:'Olá, pessoa fictícia!',spokenSummary:''}; function App(){const [open,setOpen]=useState(false);return <main><button id="open" onClick={()=>setOpen(true)}>Abrir pendências</button><button id="background" onClick={()=>window.__back=(window.__back||0)+1}>Ação ao fundo</button><input aria-label="Mensagem de conversa"/>{open&&<BriefingModal briefing={briefing} onClose={()=>setOpen(false)}/>}</main>}createRoot(document.getElementById('root')).render(<App/>);`);
 const p=await pageFor(ctx,html(read('src/styles/tokens.css')+read('src/features/conversa/ui/conversa.css')),ui2);
 const opener=p.getByRole('button',{name:'Abrir pendências'});await opener.focus();await p.keyboard.press('Enter');
 const modal=p.getByRole('dialog',{name:/Pendências/});await modal.waitFor();assert.equal(await p.evaluate(()=>document.activeElement.getAttribute('aria-label')),'Fechar');checks.push('UI2 foco inicial dentro do diálogo');
 for(let i=0;i<8;i++){await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.activeElement.closest('dialog')!==null),true)}
 for(let i=0;i<5;i++){await p.keyboard.press('Shift+Tab');assert.equal(await p.evaluate(()=>document.activeElement.closest('dialog')!==null),true)}
 await p.evaluate(()=>document.querySelector('#background').focus());assert.equal(await p.evaluate(()=>document.activeElement.closest('dialog')!==null),true);assert.equal(await p.evaluate(()=>window.__back||0),0);checks.push('UI2 Tab, Shift+Tab e foco de fundo isolados');
 await p.screenshot({path:path.join(output,'ui2-candidate.png')});
 await p.keyboard.press('Escape');await modal.waitFor({state:'detached'});assert.equal(await opener.evaluate(e=>document.activeElement===e),true);checks.push('UI2 Escape e restauração do foco');
 await opener.click();await p.getByRole('button',{name:'Entendido'}).click();await modal.waitFor({state:'detached'});checks.push('UI2 fechamento explícito');
 const ui3=await bundle(`import React from 'react'; import {createRoot} from 'react-dom/client';import {CalendarWidget} from './src/features/mobile/ui/CalendarWidget';const d=new Date();d.setDate(d.getDate()+1);const date=d.toISOString().slice(0,10);createRoot(document.getElementById('root')).render(<div style={{width:196,height:520,margin:10}}><CalendarWidget events={[{id:'f',date,title:'Dirigente de A Sentinela — Como fazer amizades fortes e verdadeiras',subtitle:'Reunião de fim de semana',color:'indigo'}]} onQuickAdd={()=>window.__add=(window.__add||0)+1} onSyncCalendar={()=>window.__sync=(window.__sync||0)+1}/></div>);`);
 const mobctx=await browser.newContext({viewport:{width:360,height:780},isMobile:true,hasTouch:true});await mobctx.route('**/*',r=>r.abort());
 const m=await pageFor(mobctx,html(read('src/styles/tokens.css')+read('src/features/mobile/ui/mobile.css')),ui3);
 const sync=m.getByRole('button',{name:'Sincronizar agenda'}),add=m.getByRole('button',{name:'Registrar ausência rápida'});await sync.waitFor();
 for(const button of [sync,add]){const rect=await button.boundingBox();assert.ok(rect.width>=44&&rect.height>=44,JSON.stringify(rect))}
 const title=m.locator('.rvm-cal-chip-title');assert.equal(await title.evaluate(e=>getComputedStyle(e).whiteSpace),'normal');assert.ok(await title.evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.scrollHeight===e.clientHeight));checks.push('UI3 alvos 44px e título longo sem corte em widget 196px');
 await sync.tap();await add.tap();assert.deepEqual(await m.evaluate(()=>[window.__sync,window.__add]),[1,1]);checks.push('UI3 toque alcança cada ação uma vez');await m.screenshot({path:path.join(output,'ui3-candidate.png')});
 console.log(JSON.stringify({checks,passed:checks.length}));fs.writeFileSync(path.join(output,'ui23-browser-results.json'),JSON.stringify({checks,passed:checks.length},null,2));
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});


