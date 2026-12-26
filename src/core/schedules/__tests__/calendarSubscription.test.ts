import test from 'node:test';
import assert from 'node:assert/strict';
import { assertCalendarClientOrigin, buildCalendarSubscriptionLink, resolveCalendarEnvironment, parseSubscriptionFeedItems } from '../calendarSubscription';
import { generateIcsCalendar } from '../icsGenerator';
import { runCalendarGetSubscriptionLink, runCalendarRotateSubscriptionLink, type ActionActorContext, type CalendarSubscriptionRpc } from '../../actions';
import handler from '../../../../api/calendar-feed';
const token='a'.repeat(64);
const environment=resolveCalendarEnvironment('test','https://example.invalid','https://test-db.invalid','https://test-db.invalid');
const actor:ActionActorContext={actorPublisherId:'self',isAdmin:false,capabilities:new Set(),delegatedPublisherIds:new Set(['child'])};
const row={uid:'midweek-a',category:'midweek',event_date:'2027-01-04',end_date:'2027-01-04',title:'Leitura da Bíblia',start_time:'19:00',end_time:'19:05',location:'Salão do Reino',subtitle:'NÃO EXPOR'};
test('DAV: link creation and rotation require explicit confirmation and self/delegate target',async()=>{
 let calls=0;const rpc:CalendarSubscriptionRpc=async()=>{calls++;return {ok:true,data:buildCalendarSubscriptionLink(token,environment)};};
 assert.equal((await runCalendarGetSubscriptionLink({publisherId:'self'},actor,{},rpc)).ok,false);
 assert.equal((await runCalendarGetSubscriptionLink({publisherId:'other'},actor,{confirmed:true},rpc)).ok,false);
 assert.equal(calls,0);
 assert.equal((await runCalendarGetSubscriptionLink({publisherId:'child'},actor,{confirmed:true},rpc)).ok,true);
 assert.equal((await runCalendarRotateSubscriptionLink({publisherId:'self'},actor,{confirmed:true},rpc)).ok,true);
 assert.equal(calls,2);
});
test('subscription ICS reuses stable UIDs, excludes subtitle, folds UTF-8 safely; invalid links rejected',()=>{
 assert.throws(()=>buildCalendarSubscriptionLink('bad',environment));
 const items=parseSubscriptionFeedItems({items:[row,row]});
 assert.equal(items.length,1);
 const ics=generateIcsCalendar(items,{subscription:true,dtstampUtc:'20261226T000000Z'});
 assert.match(ics,/UID:midweek-a@rvm-designacoes.local/);
 assert.doesNotMatch(ics,/NÃO EXPOR/);assert.match(ics,/REFRESH-INTERVAL/);
 const long=generateIcsCalendar([{...items[0],title:'á'.repeat(100)}],{subscription:true});
 assert.ok(long.split('\r\n').every(line=>new TextEncoder().encode(line).length<=75));
 assert.throws(()=>parseSubscriptionFeedItems({items:[{...row,category:'bad'}]}));
});
test('HTTP: active feed 200, revoked 404; private no-store; token submitted only in upstream body',async()=>{
 const old=globalThis.fetch;
 const vars=['CALENDAR_MODE','CALENDAR_FEED_ORIGIN','CALENDAR_SUPABASE_URL','SUPABASE_URL','VERCEL_ENV'];
 const saved=Object.fromEntries(vars.map(k=>[k,process.env[k]]));
 delete process.env.CALENDAR_MODE;
 let called=0;
 globalThis.fetch=async(input,init)=>{called++;assert.equal(String(input),environment.backend+'/functions/v1/calendar-ics-feed');assert.doesNotMatch(String(input),new RegExp(token));assert.equal(JSON.parse(String(init?.body)).token,token);assert.equal(init?.redirect,'manual');return called===1?Response.json({items:[row]}):called===2?new Response(null,{status:404}):new Response(null,{status:302,headers:{Location:'https://wrong-db.invalid'}});};
 try{
   assert.equal((await handler(new Request('https://example.invalid/api/calendar-feed?t=bad'))).status,404);
   assert.equal((await handler(new Request('https://example.invalid/api/calendar-feed?t='+token))).status,503);
   assert.equal(called,0);
   Object.assign(process.env,{CALENDAR_MODE:'test',CALENDAR_FEED_ORIGIN:environment.origin,CALENDAR_SUPABASE_URL:environment.backend,SUPABASE_URL:environment.backend,VERCEL_ENV:'preview'});
   assert.equal((await handler(new Request('https://wrong.invalid/api/calendar-feed?t='+token))).status,503);
   assert.equal(called,0);
   process.env.SUPABASE_URL='https://wrong-db.invalid';
   assert.equal((await handler(new Request('https://example.invalid/api/calendar-feed?t='+token))).status,503);
   assert.equal(called,0);
   process.env.SUPABASE_URL=environment.backend;
   const res=await handler(new Request('https://example.invalid/api/calendar-feed?t='+token));
   assert.equal(res.status,200);assert.match(res.headers.get('cache-control')||'',/no-store/);assert.match(await res.text(),/BEGIN:VCALENDAR/);
   assert.equal((await handler(new Request('https://example.invalid/api/calendar-feed?t='+token))).status,404);
   assert.equal((await handler(new Request('https://example.invalid/api/calendar-feed?t='+token))).status,503);assert.equal(called,3);
 }finally{globalThis.fetch=old;for(const k of vars){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k];}}
});

test('explicit configuration cannot mix preview and production',()=>{
 assert.equal(buildCalendarSubscriptionLink(token,environment).httpsUrl,environment.origin+'/api/calendar-feed?t='+token);
 assert.throws(()=>resolveCalendarEnvironment('test','https://rvm-designacoes-antigravity.vercel.app',environment.backend,environment.backend));
 assert.throws(()=>resolveCalendarEnvironment('test',environment.origin,'https://pevstuyzlewvjidjkmea.supabase.co','https://pevstuyzlewvjidjkmea.supabase.co'));
 assert.throws(()=>resolveCalendarEnvironment('test',environment.origin,environment.backend,'https://wrong.invalid'));
 assert.throws(()=>resolveCalendarEnvironment(undefined,environment.origin,environment.backend,environment.backend));
});

test('production calendar permits the two official UI origins but not previews, localhost or third-party clients',()=>{
 const origin='https://rvm-designacoes-antigravity.vercel.app';
 const backend='https://pevstuyzlewvjidjkmea.supabase.co';
 const production=resolveCalendarEnvironment('production',origin,backend,backend);
 assert.doesNotThrow(()=>assertCalendarClientOrigin(production,origin,'production'));
 assert.doesNotThrow(()=>assertCalendarClientOrigin(production,'https://rvm-desktop-ui.vercel.app','production'));
 assert.throws(()=>assertCalendarClientOrigin(production,'https://rvm-desktop-ui-preview.vercel.app','preview'));
 assert.throws(()=>assertCalendarClientOrigin(production,origin,'preview'));
 assert.throws(()=>assertCalendarClientOrigin(production,'https://unrelated.example','production'));
 assert.throws(()=>assertCalendarClientOrigin(production,'http://localhost:5173','production'));
 assert.throws(()=>assertCalendarClientOrigin(production,'',undefined));
 assert.throws(()=>assertCalendarClientOrigin(environment,origin,'production'));
 assert.throws(()=>assertCalendarClientOrigin(environment,'https://rvm-desktop-ui.vercel.app','production'));
 assert.doesNotThrow(()=>assertCalendarClientOrigin(environment,'http://127.0.0.1:4173','preview'));
 assert.doesNotThrow(()=>assertCalendarClientOrigin(environment,'https://rvm-agenda-homologacao.vercel.app','preview'));
 assert.equal(buildCalendarSubscriptionLink(token,production).httpsUrl,origin+'/api/calendar-feed?t='+token);
});
