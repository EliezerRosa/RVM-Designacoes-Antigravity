import { internalHeaders } from '../../supabase/functions/_shared/credentials';
import { readFile,realpath,stat } from 'node:fs/promises';
import { resolve,sep,extname } from 'node:path';
import type { Page,HTTPRequest } from 'puppeteer';

export const PRIVATE_DATA_ORIGIN='https://rvm-private-data.invalid';
const tables: Record<string,readonly string[]>={
  app_settings:['GET','POST','PATCH','DELETE'], settings:['GET','POST'], publishers:['GET'], profiles:['GET'],
  workbook_parts:['GET','POST','PATCH','DELETE'], workbook_batches:['GET','POST','PATCH','DELETE'],
  automation_bot_log:['GET','POST','PATCH'], zapi_dispatch_log:['GET','POST','PATCH'],
  schedule_slots:['GET'], refusal_logs:['GET'], confirmation_change_notifications:['GET'],
  local_needs_preassignments:['GET','PATCH'], audit_log:['POST'], special_events:['GET'],
  notifications:['GET','POST','PATCH'], activity_logs:['POST'], push_subscriptions:['GET'],
};
const readableSettings=new Set([
  'pending_auto_import','week_published','weekend_history','hg_av_schedule','s89_meeting_day_by_week',
  'congregation_meeting_schedule','external_app_link_config','zapi_automation_active','zapi_group_id',
  'admin_phones','s140_snapshots','congregation_roles',
]);
const writableSettings=new Set(['pending_auto_import','week_published','s140_snapshots','zapi_group_id']);
const rpcs=new Set(['get_portal_responses_for_week','create_confirmation_portal_token']);
const actions=new Set(['send-text','send-image','send-document','send-button-list','send-button-actions','send-option-list','send-link','send-message']);
export type VirtualRequest={url:string;method:string;headers:Record<string,string>;body?:string};
export type VirtualResponse={status:number;headers?:Record<string,string>;body?:Buffer|string};
export type VirtualTransport=(request:VirtualRequest)=>Promise<VirtualResponse>;
const cors={'access-control-allow-origin':'*','access-control-allow-headers':'authorization, apikey, content-type, x-client-info, prefer, accept-profile, content-profile, range, range-unit, x-supabase-api-version','access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS','access-control-expose-headers':'content-range,location,preference-applied'};
const denied=():VirtualResponse=>({status:403,headers:{...cors,'content-type':'application/json'},body:'{"message":"Private worker operation denied"}'});
function keysFromQuery(url:URL):string[] {
  const values=url.searchParams.getAll('key');
  if(values.length!==1)return [];
  const v=values[0];
  if(v.startsWith('eq.'))return [v.slice(3)];
  if(v.startsWith('in.(')&&v.endsWith(')'))return v.slice(4,-1).split(',').map(s=>s.replace(/^"|"$/g,''));
  return [];
}
function keysFromBody(body?:string):string[] {
  try {const parsed=JSON.parse(body||'null');return (Array.isArray(parsed)?parsed:[parsed]).map(x=>typeof x?.key==='string'?x.key:'');} catch{return []}
}
export function authorizeVirtualRequest(r:VirtualRequest):boolean{
  const u=new URL(r.url);
  if(u.origin!==PRIVATE_DATA_ORIGIN || u.username || u.password || u.hash)return false;
  const method=r.method.toUpperCase();
  if(method==='OPTIONS')return true;
  const match=u.pathname.match(/^\/rest\/v1\/([a-z_]+)$/);
  if(match){
    const table=match[1];
    if(!tables[table]?.includes(method))return false;
    const select=u.searchParams.get('select')||'';
    // No embedded relationship escape into other tables.
    if(/[():]/.test(select)&&!(table==='schedule_slots'&&select.replace(/\s/g,'')==='id,slot_date,schedule_type_code,status,assignee_publisher_id,slot_templates(label)'))return false;
    if(table==='app_settings'||table==='settings'){
      const keys=method==='POST'?keysFromBody(r.body):keysFromQuery(u);
      const permitted=method==='GET'?readableSettings:writableSettings;
      if(!keys.length||!keys.every(k=>permitted.has(k)))return false;
      if(method==='PATCH'&&keysFromBody(r.body).some(k=>!permitted.has(k)))return false;
    }
    if(method==='DELETE' && table!=='app_settings' && !['id','week_id','batch_id'].some(k=>u.searchParams.has(k)))return false;
    return true;
  }
  const rpc=u.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
  if(rpc){
    if(method!=='POST')return false;
    if(rpc[1]==='rvm_list_special_events'){
      try{const b=JSON.parse(r.body||'{}');return Object.entries(b).every(([k,v])=>['p_week','p_from'].includes(k)&&typeof v==='string');}catch{return false;}
    }
    if(rpc[1]==='rvm_get_or_create_availability_token'){
      try{const b=JSON.parse(r.body||'');return Object.keys(b).length===1&&typeof b.p_publisher_id==='string'&&b.p_publisher_id.trim().length>0;}catch{return false;}
    }
    return rpcs.has(rpc[1]);
  }
  if(u.pathname==='/functions/v1/send-whatsapp'&&method==='POST'){
    try {const b=JSON.parse(r.body||''); return actions.has(b.action)&&typeof b.phone==='string'&&b.phone.length>0;}catch{return false}
  }
  return false;
}
// This function runs only in Node. No browser-provided Authorization/apikey is ever forwarded.
export function createNodeTransport(origin:string,key:string,fetcher:typeof fetch=fetch,readEnv:(name:string)=>string|undefined=name=>process.env[name]):VirtualTransport{
  const base=new URL(origin);
  if(base.protocol!=='https:'||base.username||base.password||base.pathname!=='/'||base.search||base.hash||!key)throw new Error('Invalid private backend configuration');
  return async r=>{
    if(!authorizeVirtualRequest(r))return denied();
    if(r.method==='OPTIONS')return {status:204,headers:cors};
    const v=new URL(r.url);
    const outgoing=new URL(v.pathname+v.search,base);
    const headers:Record<string,string>={apikey:key};
    // Legacy JWT still needs the Bearer header; migration to sb_secret uses apikey only.
    if(!key.startsWith('sb_secret_')) headers.authorization='Bearer '+key;
    if(v.pathname.startsWith('/functions/v1/')) for(const [name,value] of Object.entries(internalHeaders(key,readEnv))) headers[name.toLowerCase()]=value;
    for(const name of ['content-type','prefer','accept','accept-profile','content-profile','range','range-unit','x-supabase-api-version'])if(r.headers[name])headers[name]=r.headers[name];
    const result=await fetcher(outgoing,{method:r.method,headers,body:r.body,redirect:'error'});
    const safeHeaders:Record<string,string>={...cors};
    for(const h of ['content-type','content-range','preference-applied']){const value=result.headers.get(h);if(value)safeHeaders[h]=value;}
    const body=Buffer.from(await result.arrayBuffer());
    // Do not allow upstream to reflect a service credential to the browser.
    const token=readEnv('RVM_INTERNAL_EDGE_TOKEN') || '';
    if(body.includes(key)||(token && body.includes(token)))throw new Error('Private response rejected');
    return {status:result.status,headers:safeHeaders,body};
  };
}
const mime:Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.pdf':'application/pdf','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff':'font/woff','.woff2':'font/woff2','.json':'application/json','.mjs':'text/javascript; charset=utf-8'};
export async function attachPrivateAutomation(page:Page, opts:{assetRoot:string;appOrigin:string;transport:VirtualTransport;adminAlertPhone?:string;fetchWorkbook:(r:Request)=>Promise<Response>;onDeny?:(method:string,path:string)=>void}){
  const root=await realpath(opts.assetRoot);
  const app=new URL(opts.appOrigin);
  if(app.protocol!=='https:'||app.username||app.password||app.pathname!=='/'||app.search||app.hash)throw new Error('Invalid canonical app origin');
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  await page.evaluateOnNewDocument((origin,phone)=>{
    if(location.origin===origin&&window.top===window) Object.defineProperty(window,'__RVM_AUTOMATION_PRIVATE__',{value:{adminAlertPhone:phone},writable:false,configurable:false});
  },app.origin,opts.adminAlertPhone);
  page.on('request', req=>void (async()=>{
    const respond=(r:VirtualResponse)=>req.respond({status:r.status,headers:r.headers,body:r.body});
    const reject=async()=>{opts.onDeny?.(req.method(),new URL(req.url()).pathname);await respond(denied());};
    try{
      const u=new URL(req.url());
      if(u.protocol==='data:'||u.protocol==='blob:'){await req.continue();return;}
      if(u.origin===PRIVATE_DATA_ORIGIN){
        const r:VirtualRequest={url:u.toString(),method:req.method(),headers:req.headers(),body:req.postData()};
        if(!authorizeVirtualRequest(r)){await reject();return;}
        const result=r.method==='OPTIONS'?{status:204,headers:cors}:await opts.transport(r);
        await respond({...result,headers:{...cors,...result.headers}});return;
      }
      if(u.origin!==app.origin||req.method()!=='GET'){await reject();return;}
      if(u.pathname==='/favicon.ico'){await respond({status:204});return;}
      if(u.pathname==='/api/fetch-workbook'){
        const response=await opts.fetchWorkbook(new Request(u.toString()));
        await respond({status:response.status,headers:{'content-type':'application/json'},body:Buffer.from(await response.arrayBuffer())});return;
      }
      const path=decodeURIComponent(u.pathname);
      const file=await realpath(resolve(root,'.'+path));
      if(!file.startsWith(root+sep)||!(await stat(file)).isFile()||!mime[extname(file)]){await reject();return;}
      await respond({status:200,headers:{'content-type':mime[extname(file)],'cache-control':'no-store'},body:await readFile(file)});
    }catch{try{await reject();}catch{/* closed page */}}
  })());
  await page.goto(app.origin+'/private-automation.html',{waitUntil:'networkidle0',timeout:45000});
}
