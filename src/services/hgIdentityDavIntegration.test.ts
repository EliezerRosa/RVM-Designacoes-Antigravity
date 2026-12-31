import test from 'node:test';
import assert from 'node:assert/strict';
import type { ActionActorContext } from '../core/actions/types';

test('UI1 DAV: HG-only existing profile is listed and individually approved through same RPC, with no outbound message when group present', async () => {
  const names=['VITE_SUPABASE_URL','VITE_SUPABASE_ANON_KEY','RVM_SUPABASE_SERVER_KEY','SUPABASE_SERVICE_ROLE_KEY','RVM_REQUIRE_MODERN_KEYS'];
  const original=Object.fromEntries(names.map(k=>[k,process.env[k]]));
  const originalFetch=globalThis.fetch;
  let restore: (()=>void)|undefined;
  try {
    for(const k of names) delete process.env[k];
    Object.assign(process.env,{VITE_SUPABASE_URL:'https://fixture.invalid',VITE_SUPABASE_ANON_KEY:'sb_publishable_fixture',RVM_REQUIRE_MODERN_KEYS:'true'});
    globalThis.fetch=async()=>{throw new Error('Fixture forbids external fetch');};
    const {supabase}=await import('../lib/supabase');
    const {zapiGroupSyncService}=await import('./zapiGroupSyncService');
    const {canSelectHgIdentity}=await import('./hgIdentityMembership');
    const publisherId='fixture-publisher';
    const profileId='00000000-0000-4000-8000-000000000001';
    const phone='00000000001';
    const tableRows:Record<string,unknown[]>={
      publishers:[{id:publisherId,data:{name:'Fixture',email:'contact@example.invalid',phone}}],
      profiles:[{id:profileId,publisher_id:publisherId,email:'login@example.invalid',phone:null,whatsapp_verified:false}]
    };
    const calls:{name:string;payload?:Record<string,unknown>}[]=[];
    const oldFrom=supabase.from,oldRpc=supabase.rpc;
    supabase.from=((table:string)=>({select:()=>{
      const reply=Promise.resolve({data:tableRows[table]||[],error:null});
      const chain={then:reply.then.bind(reply),in:()=>chain,not:()=>chain};
      return chain;
    }})) as unknown as typeof supabase.from;
    supabase.rpc=(async(name:string,payload?:Record<string,unknown>)=>{
      calls.push({name,payload});
      if(name==='admin_list_whatsapp_identity_candidates')return {data:[{publisher_id:publisherId,profile_id:profileId,hg_verified:true,inbound_verified:false,hg_identity_verified:true,eligible:true,membership_authority:'hg'}],error:null};
      assert.equal(name,'admin_reconcile_whatsapp_identity');
      assert.deepEqual(payload,{p_publisher_id:publisherId,p_profile_id:profileId,p_phone:phone,p_expected_authority:'hg',p_group_present:true});
      return {data:{success:true,status:'verified',publisher_id:publisherId,profile_id:profileId,membership_authority:'hg',evidence_source:'hg-attestation'},error:null};
    }) as unknown as typeof supabase.rpc;
    restore=()=>{supabase.from=oldFrom;supabase.rpc=oldRpc;};
    const noGroup=await zapiGroupSyncService.reconcileWithRvm([],false);
    assert.equal(noGroup.length,1);
    assert.equal(noGroup[0].groupMembership,'unknown');
    assert.equal(noGroup[0].inboundVerified,false);
    assert(canSelectHgIdentity(noGroup[0]));
    const present=await zapiGroupSyncService.reconcileWithRvm([{phone,name:'Fixture'}],true,{query:'Grupo fictício',name:'Grupo fictício'});
    assert.equal(present.length,1);
    assert.equal(present[0].profileId,profileId);
    assert.equal(present[0].profileEmail,'login@example.invalid');
    assert(canSelectHgIdentity(present[0]));
    const admin:ActionActorContext={isAdmin:true,actorPublisherId:null,capabilities:new Set(['governance.permissions','governance.ui.classic_rvm'])};
    const denied=await zapiGroupSyncService.executeSync(present,admin,false);
    assert(denied.errors.length>0);
    assert.equal(calls.filter(c=>c.name==='admin_reconcile_whatsapp_identity').length,0);
    const result=await zapiGroupSyncService.executeSync(present,admin,true);
    assert.deepEqual(result.errors,[]);
    assert.equal(result.updatedProfiles,1);
    assert.equal(result.updatedPublishers,0);
    assert.equal(result.alertsSent,0);
    assert.equal(calls.filter(c=>c.name==='admin_reconcile_whatsapp_identity').length,1);
  } finally {
    restore?.();globalThis.fetch=originalFetch;
    for(const [k,v] of Object.entries(original)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
  }
});
