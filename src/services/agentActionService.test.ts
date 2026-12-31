import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPermissions, clearPermissions } from './permissionService';
import { agentActionService } from './agentActionService';
import type { Publisher } from '../types';
const name='Publicador fictício';
const pubs=[
  {id:'fixture-a',name,gender:'brother',parentIds:[]},
  {id:'fixture-b',name,gender:'brother',parentIds:['fixture-a']},
] as Publisher[];
test('profile lookup by selected exact ID never falls back to same name',async()=>{
  try {
    await loadPermissions('fixture-admin','admin',null);
    const chosen=await agentActionService.executeAction({type:'QUERY_PUBLISHER_PROFILE',params:{publisherId:'fixture-b'},description:'Fixture'},[],pubs);
    assert.equal(chosen.success,true);
    assert.equal(chosen.data.publisher.id,'fixture-b');
    const missing=await agentActionService.executeAction({type:'QUERY_PUBLISHER_PROFILE',params:{publisherId:'missing',publisherName:name},description:'Fixture'},[],pubs);
    assert.equal(missing.success,false);
    assert.doesNotMatch(missing.message,/missing|fixture/);
  } finally { clearPermissions(); }
  const denied=await agentActionService.executeAction({type:'QUERY_PUBLISHER_PROFILE',params:{publisherId:'fixture-a'},description:'Fixture'},[],pubs);
  assert.equal(denied.success,false);
});
