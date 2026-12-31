import assert from 'node:assert/strict';
import puppeteer from 'puppeteer';
import { preview } from 'vite';
import type { AddressInfo } from 'node:net';
import { openLocalPrint } from './lib/localPrintBrowser';
import type { LocalPrintPayload } from '../src/services/localPrintPayload';
import type { WorkbookPart } from '../src/types';
const weekId='2027-01-04';
const p:WorkbookPart={id:'synthetic-part-1',weekId,weekDisplay:'04 Jan 2027',date:weekId,year:2027,section:'Ministerio',tipoParte:'Leitura',modalidade:'',tituloParte:'4. Leitura da Bíblia',descricaoParte:'Texto fictício',detalhesParte:'',seq:1,funcao:'Titular',duracao:'4',horaInicio:'19:30',horaFim:'19:34',rawPublisherName:'Pessoa Ficticia',resolvedPublisherId:'synthetic-publisher-1',resolvedPublisherName:'Pessoa Ficticia',status:'DESIGNADA' as WorkbookPart['status'],createdAt:'2026-12-30T00:00:00Z'};
const payload: Omit<LocalPrintPayload,'kind'|'target'>={parts:[p],publishers:[{id:'synthetic-publisher-1',name:'Pessoa Ficticia',phone:'00000000000'}],meetingDay:4,events:[]};
const browser=await puppeteer.launch({headless:true, executablePath:process.env.BENCH_CHROME, args:['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage']});
try {
  for (const [kind,target,selector] of [
    ['s89-print',p.id,'#s89-card-canvas'], ['s140-print',weekId,'#s140-unified-canvas'], ['status-pdf-print',weekId,'#status-pdf-root'],
  ] as const) {
    const page=await browser.newPage();
    const stop=await openLocalPrint(page,{...payload,kind,target});
    try {
      await page.waitForSelector(selector,{timeout:20000});
      const okay=kind==='status-pdf-print' ? (await page.pdf({format:'A4'})).length>100 : await page.$eval(selector,el=> (el.getAttribute('src')||'').startsWith('data:image/png;base64,'));
      assert.ok(okay); console.log(kind+': OK (synthetic document)');
    } catch(e) { console.log(kind+': FAILED '+(await page.evaluate(()=>document.body.innerText.slice(0,180)))); throw e; }
    finally {await page.close(); await stop();}
  }
  const local=await preview({configFile:false,preview:{host:'127.0.0.1',port:0,strictPort:true},build:{outDir:'dist'}});
  const origin='http://127.0.0.1:'+(local.httpServer.address() as AddressInfo).port;
  try {
    for (const [kind,target,parameter] of [['s89-print',p.id,'partId'],['s140-print',weekId,'weekId'],['status-pdf-print',weekId,'weekId']] as const) {
      const page=await browser.newPage();
      try {
        await page.setRequestInterception(true);
        page.on('request', req=>void(req.url().startsWith(origin+'/') || req.url().startsWith('data:') ? req.continue():req.abort()));
        await page.goto(origin+'/?portal='+kind+'&'+parameter+'='+target+'&token=fake-old-print-secret',{waitUntil:'networkidle0'});
        const content=await page.evaluate(()=>document.body.innerText);
        assert.match(content,/Print data is missing/);
        assert.doesNotMatch(content,/Pessoa Ficticia/);
        console.log(kind+': unauthorized URL denied');
      } finally { await page.close(); }
    }
  } finally { await new Promise<void>(r=>local.httpServer.close(()=>r())); }
} finally { await browser.close(); }
