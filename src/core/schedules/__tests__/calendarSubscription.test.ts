import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCalendarSubscriptionLink, parseSubscriptionFeedItems } from '../calendarSubscription';
import { generateIcsCalendar } from '../icsGenerator';
import { runCalendarGetSubscriptionLink, runCalendarRotateSubscriptionLink, type ActionActorContext, type CalendarSubscriptionRpc } from '../../actions';
import handler from '../../../../api/calendar-feed';
const token='a'.repeat(64);
const actor:ActionActorContext={actorPublisherId:'self',isAdmin:false,capabilities:new Set(),delegatedPublisherIds:new Set(['child'])};
const row={uid:'midweek-a',category:'midweek',event_date:'2027-01-04',end_date:'2027-01-04',title:'Leitura da Bíblia',start_time:'19:00',end_time:'19:05',location:'Salão do Reino',subtitle:'NÃO EXPOR'};
test('DAV: link creation and rotation require explicit confirmation and self/delegate target',async()=>{
 let calls=0;const rpc:CalendarSubscriptionRpc=async()=>{calls++;return {ok:true,data:buildCalendarSubscriptionLink(token)};};
 assert.equal((await runCalendarGetSubscriptionLink({publisherId:'self'},actor,{},rpc)).ok,false);
 assert.equal((await runCalendarGetSubscriptionLink({publisherId:'other'},actor,{confirmed:true},rpc)).ok,false);
 assert.equal(calls,0);
 assert.equal((await runCalendarGetSubscriptionLink({publisherId:'child'},actor,{confirmed:true},rpc)).ok,true);
 assert.equal((await runCalendarRotateSubscriptionLink({publisherId:'self'},actor,{confirmed:true},rpc)).ok,true);
 assert.equal(calls,2);
});
test('subscription ICS reuses stable UIDs, excludes subtitle, folds UTF-8 safely; invalid links rejected',()=>{
 assert.throws(()=>buildCalendarSubscriptionLink('bad'));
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
 let called=0;
 globalThis.fetch=async(input,init)=>{called++;assert.doesNotMatch(String(input),new RegExp(token));assert.equal(JSON.parse(String(init?.body)).token,token);return called===1?Response.json({items:[row]}):new Response(null,{status:404});};
 try{
   assert.equal((await handler(new Request('https://example.invalid/api/calendar-feed?t=bad'))).status,404);
   const res=await handler(new Request('https://example.invalid/api/calendar-feed?t='+token));
   assert.equal(res.status,200);assert.match(res.headers.get('cache-control')||'',/no-store/);assert.match(await res.text(),/BEGIN:VCALENDAR/);
   assert.equal((await handler(new Request('https://example.invalid/api/calendar-feed?t='+token))).status,404);
 }finally{globalThis.fetch=old;}
});
