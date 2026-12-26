// Synthetic loopback harness only: actual SQL + actual HTTP proxy; Edge transport is a test adapter.
import {createServer, type Server} from 'node:http';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import handler from '../api/calendar-feed';
import {resolveCalendarEnvironment,buildCalendarSubscriptionLink} from '../src/core/schedules/calendarSubscription';
const [psql,cluster]=process.argv.slice(2);
if(!psql||!cluster||!cluster.includes('rvm-calendar-isolated-pg-')) throw new Error('Explicit synthetic cluster required.');
const sql=(query:string)=>execFileSync(psql,['-X','-h','127.0.0.1','-p','55479','-U','postgres','-d','postgres','-qAt','-v','ON_ERROR_STOP=1'],{input:query,encoding:'utf8'}).trim();
const normalize=(p:string)=>p.replaceAll(String.fromCharCode(92),'/').toLowerCase();
assert.equal(normalize(sql("SELECT current_setting('data_directory');")),normalize(cluster));
assert.equal(sql("SELECT count(*) FROM public.workbook_parts WHERE id='00000000-0000-4000-8000-000000000011' AND resolved_publisher_id='self';"),'1');
const actor="SET SESSION AUTHORIZATION authenticator; SET ROLE authenticated; SET request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';";
const token=sql(actor+"SELECT public.calendar_get_or_create_subscription_token('self')->>'token';");
assert.match(token,/^[a-f0-9]{64}$/);
sql("INSERT INTO public.publisher_absences VALUES('00000000-0000-4000-8000-000000000016','self',CURRENT_DATE,CURRENT_DATE+1,'SYNTHETIC PRIVATE REASON',true);");
const edge=createServer(async(req,res)=>{
 try{
  if(req.method!=='POST'||req.url!=='/functions/v1/calendar-ics-feed'){res.writeHead(404).end();return;}
  let input='';for await(const chunk of req)input+=chunk;
  const t=JSON.parse(input).token;
  if(typeof t!=='string'||!/^[a-f0-9]{64}$/.test(t)){res.writeHead(404).end();return;}
  const data=sql("SET SESSION AUTHORIZATION authenticator; SET ROLE service_role; SELECT public.calendar_get_feed_by_token('"+t+"');");
  if(!data){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':'application/json'}).end(data);
 }catch{res.writeHead(503).end();}
});
const proxy=createServer(async(req,res)=>{
 try{const r=await handler(new Request('http://'+req.headers.host+req.url));res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));}
 catch{res.writeHead(503).end();}
});
const listen=(s:Server)=>new Promise<string>((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const a=s.address();if(typeof a!=='object'||!a)reject(new Error('No address'));else resolve('http://127.0.0.1:'+a.port);});});
try{
 const backend=await listen(edge),origin=await listen(proxy);
 Object.assign(process.env,{CALENDAR_MODE:'test',CALENDAR_FEED_ORIGIN:origin,CALENDAR_SUPABASE_URL:backend,SUPABASE_URL:backend,VERCEL_ENV:'preview'});
 const url=buildCalendarSubscriptionLink(token,resolveCalendarEnvironment('test',origin,backend,backend)).httpsUrl!;
 const first=await fetch(url);assert.equal(first.status,200);assert.match(first.headers.get('cache-control')!,/no-store/);
 const initial=await first.text();assert.match(initial,/T190000/);assert.match(initial,/DTSTART;VALUE=DATE:/);assert.doesNotMatch(initial,/SYNTHETIC PRIVATE REASON|Proposta/);
 const uid=initial.match(/UID:midweek-[^\\r\\n]+/)?.[0];assert.ok(uid);
 sql("UPDATE public.workbook_parts SET hora_inicio='20:00',hora_fim='20:05' WHERE id='00000000-0000-4000-8000-000000000011';");
 const changed=await (await fetch(url)).text();assert.ok(changed.includes(uid));assert.match(changed,/T200000/);assert.doesNotMatch(changed,/T190000/);
 sql("UPDATE public.workbook_parts SET status='PENDENTE' WHERE id='00000000-0000-4000-8000-000000000011';");
 const cancelled=await (await fetch(url)).text();assert.ok(!cancelled.includes(uid));assert.match(cancelled,/DTSTART;VALUE=DATE:/);
 sql(actor+"SELECT public.calendar_rotate_subscription_token('self',true);");
 assert.equal((await fetch(url)).status,404);
 console.log('LOCAL HTTP + SQL PASS: timed/all-day, stable UID, edit, cancellation, privacy, revocation.');
}finally{edge.close();proxy.close();}
