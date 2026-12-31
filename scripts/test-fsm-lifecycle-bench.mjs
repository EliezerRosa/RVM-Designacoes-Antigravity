import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {PGlite}=await import(pathToFileURL(process.argv[2]).href);
const db=new PGlite();
const exec=s=>db.exec(s),q=(s,v=[])=>db.query(s,v);
let count=0;
const check=(label,condition)=>{assert.ok(condition,label);console.log('PASS '+label);count++};
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const week='2027-01-11';
try{
 await exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth; CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT current_setting('request.jwt.claim.role',true) $$; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT null::uuid $$; CREATE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS $$ SELECT false $$; CREATE FUNCTION public.has_effective_capability(text) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$; CREATE TABLE public.profiles(id uuid,publisher_id text); CREATE TABLE public.workbook_parts(id uuid PRIMARY KEY,week_id text,date text,part_title text,tipo_parte text,resolved_publisher_id text,resolved_publisher_name text,raw_publisher_name text,status text,needs_reassignment boolean DEFAULT false,reassignment_reason text,reassignment_marked_at timestamptz,reassignment_incident_id uuid,status_changed_at timestamptz,updated_at timestamptz);");
 const prior=await readFile(new URL('../supabase/migrations/20261214150000_fsm_role_inversion_requests.sql',import.meta.url),'utf8');
 await exec(prior);
 await exec("select set_config('request.jwt.claim.role','service_role',false);");
 async function pair(n){await q("insert into workbook_parts(id,week_id,date,part_title,resolved_publisher_id,resolved_publisher_name,status) values($1,$3,'2027-01-13','Fixture','a','A','DESIGNADA'),($2,$3,'2027-01-13','Fixture','b','B','DESIGNADA')",[id(n),id(n+1),week]);}
 async function request(n,k=n+100){await q("insert into fsm_role_inversion_requests(id,week_id,titular_part_id,assistant_part_id,requester_publisher_id,requester_publisher_name,partner_publisher_id,partner_publisher_name) values($1,$4,$2,$3,'a','A','b','B')",[id(k),id(n),id(n+1),week]);}
 const state=async n=>(await q('select status,response_note from fsm_role_inversion_requests where id=$1',[id(n+100)])).rows[0];
 const owners=async n=>(await q('select resolved_publisher_id from workbook_parts where id in ($1,$2) order by id',[id(n),id(n+1)])).rows.map(x=>x.resolved_publisher_id).join(',');
 await pair(1);await request(1);await q("update workbook_parts set resolved_publisher_id='c' where id=$1",[id(2)]);
 await pair(3);await request(3);
 const mig=await readFile(new URL('../supabase/migrations/20261231110000_fsm_inversion_lifecycle.sql',import.meta.url),'utf8');
 await exec(mig);
 check('existing stale request reconciled, no unrelated cancellation',(await state(1)).status==='cancelled'&&(await state(3)).status==='pending');
 await q("update workbook_parts set status='REJEITADA',needs_reassignment=true,reassignment_incident_id=$2 where id=$1",[id(4),id(99)]);
 const refusal=await state(3);check('assistant refusal atomically cancels request and retains incident',refusal.status==='cancelled'&&refusal.response_note.includes(id(99)));
 const late=await q('select accept_fsm_role_inversion($1,$2) result',[id(103),'b']);
 check('late accept blocked and roles unchanged',late.rows[0].result.code==='ALREADY_DECIDED'&&await owners(3)==='a,b');
 await pair(5);await request(5);
 await q("update workbook_parts set status='REJEITADA',reassignment_incident_id=$2 where id=$1",[id(5),id(98)]);
 check('titular refusal cancels request',(await state(5)).status==='cancelled');
 await pair(7);await request(7);
 await q("update workbook_parts set status='DESIGNADA' where id=$1",[id(7)]);
 check('normal confirmation does not cancel',(await state(7)).status==='pending');
 const accepted=await q('select accept_fsm_role_inversion($1,$2) result',[id(107),'b']);
 check('valid inversion still atomic and accepted, not cancelled by own updates',accepted.rows[0].result.ok===true&&(await state(7)).status==='accepted'&&await owners(7)==='b,a');
 await q("update workbook_parts set status='REJEITADA' where id=$1",[id(7)]);
 check('accepted historical inversion preserved',(await state(7)).status==='accepted');
 await pair(9);await request(9);
 await q("update workbook_parts set resolved_publisher_id='c' where id=$1",[id(10)]);
 check('manual reassignment cancels outdated pending inversion',(await state(9)).status==='cancelled');
 let staleRejected=false;try{await request(9,500)}catch(e){staleRejected=e.code==='23514'}
 check('stale new request prevented',staleRejected);
 await pair(11);await request(11);
 const wrong=await q('select accept_fsm_role_inversion($1,$2) result',[id(111),'c']);
 check('unrelated caller cannot accept',wrong.rows[0].result.code==='UNAUTHORIZED_PARTNER'&&(await state(11)).status==='pending');
 const priv=await q("select has_function_privilege('anon','public.accept_fsm_role_inversion(uuid,text)','EXECUTE') a,has_function_privilege('authenticated','public.rvm_close_obsolete_fsm_inversion()','EXECUTE') b");
 check('no anonymous RPC or direct trigger privilege',!priv.rows[0].a&&!priv.rows[0].b);
 console.log('FSM lifecycle SQL '+count+'/'+count+' passed');
}finally{await db.close()}
