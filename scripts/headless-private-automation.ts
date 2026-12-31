import { serverKey } from '../supabase/functions/_shared/credentials';
import puppeteer from 'puppeteer';
import { attachPrivateAutomation, createNodeTransport } from './lib/privateAutomationTransport';
import fetchWorkbook from '../api/fetch-workbook';

async function main(){
  if(process.env.RVM_PRIVATE_AUTOMATION_ARMED!=='true')throw new Error('Private automation is not activated.');
  const url=process.env.SUPABASE_URL;
  const key=serverKey(name => process.env[name]);
  // Preserve the existing optional admin destination; never infer or add a recipient.
  const admin=process.env.RVM_AUTOMATION_ADMIN_PHONE?.trim() || undefined;
  if(!url||!key||(admin && admin.replace(/[^0-9]/g,'').length<10))throw new Error('Missing or invalid authorized private automation configuration.');
  const transport=createNodeTransport(url,key);
  const app=process.env.APP_BASE_URL||'https://rvm-designacoes-antigravity.vercel.app';
  const browser=await puppeteer.launch({headless:true,protocolTimeout:600000,args:['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage','--host-resolver-rules=MAP * ~NOTFOUND']});
  try{
    const page=await browser.newPage();
    let denied=0;
    await attachPrivateAutomation(page,{assetRoot:'dist-private-automation',appOrigin:app,transport,adminAlertPhone:admin,fetchWorkbook,onDeny:()=>denied++});
    await page.waitForFunction(()=>document.getElementById('worker-status')?.textContent==='FINISHED',{timeout:600000});
    if(denied)throw new Error('Private automation had denied requests; review the allowlist in bancada.');
    if((await page.$eval('#worker-status',el=>el.getAttribute('data-outcome')))!=='success')throw new Error('Private automation finished with errors.');
    console.log('Private RVM automation completed.');
  }finally{await browser.close();}
}
main().catch(()=>{console.error('Private RVM automation did not complete. Inspect sanitized bench diagnostics.');process.exitCode=1;});
