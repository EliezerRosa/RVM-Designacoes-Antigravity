import test from 'node:test';
import assert from 'node:assert/strict';
import {runGovernanceApproveWhatsAppIdentity} from '../identityGovernanceHandlers';
import type {ActionActorContext} from '../types';

const admin: ActionActorContext={isAdmin:true,actorPublisherId:'1',capabilities:new Set(['governance.permissions','governance.ui.classic_rvm'])};
const ordinary: ActionActorContext={isAdmin:false,actorPublisherId:'2',capabilities:new Set(['governance.ui.classic_rvm'])};
const input={publisherId:'2',profileId:'fixture',phone:'27900000000'};
test('aprovação de identidade DAV exige admin e confirmação e propaga somente confirmação do banco',async()=>{
 let calls=0;
 const db=async(p:{publisherId:string;profileId:string|null;phone:string})=>{calls++;assert.deepEqual(p,input);return {status:'verified' as const,publisherId:p.publisherId,profileId:p.profileId}};
 let r=await runGovernanceApproveWhatsAppIdentity(input,ordinary,{confirmed:true},db);
 assert.equal(r.ok,false);assert.equal(calls,0);
 r=await runGovernanceApproveWhatsAppIdentity(input,admin,{shell:'desktop_suite',confirmed:true},db);
 assert.equal(r.ok,false);assert.equal(r.deniedAtLevel,'ui_gate');assert.equal(calls,0);
 r=await runGovernanceApproveWhatsAppIdentity(input,admin,{},db);
 assert.equal(r.ok,false);assert.equal(r.deniedAtLevel,'confirmation');assert.equal(calls,0);
 r=await runGovernanceApproveWhatsAppIdentity(input,admin,{confirmed:true},db);
 assert.equal(r.ok,true);assert.equal(r.data?.status,'verified');assert.equal(calls,1);
 r=await runGovernanceApproveWhatsAppIdentity(input,admin,{confirmed:true},async()=>{throw new Error('identity mismatch')});
 assert.equal(r.ok,false);assert.match(r.error||'',/identity mismatch/);
});
