import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { installDom } from '../test/componentTestUtils';
import { supabase } from '../lib/supabase';
import { CalendarSubscriptionPanel } from './CalendarSubscriptionPanel';
import type { ActionActorContext } from '../core/actions';
test('calendar panel: no token until consent; private link visible only in component, revoke clears it',async()=>{
  const dom=installDom();
  const oldRpc=supabase.rpc;
  let calls=0, allow=false;
  const actor:ActionActorContext={actorPublisherId:'self',isAdmin:false,capabilities:new Set()};
  const token='b'.repeat(64);
  Object.defineProperty(window,'confirm',{configurable:true,value:()=>allow});
  Object.defineProperty(supabase,'rpc',{configurable:true,value:async(name:string)=>{calls++;return {data:name==='calendar_rotate_subscription_token'?{active:false}:{active:true,token},error:null};}});
  try{
    const {render,fireEvent,waitFor}=await import('@testing-library/react');
    const ui=render(React.createElement(CalendarSubscriptionPanel,{actor,publisherId:'self'}));
    assert.equal(ui.queryByLabelText('Link privado da agenda'),null);
    fireEvent.click(ui.getByText('Criar ou mostrar link privado'));
    assert.equal(calls,0);
    allow=true;
    fireEvent.click(ui.getByText('Criar ou mostrar link privado'));
    await waitFor(()=>assert.ok(ui.getByLabelText('Link privado da agenda')));
    assert.equal(calls,1);
    assert.equal((ui.getByLabelText('Link privado da agenda') as HTMLInputElement).value.includes(token),true);
    fireEvent.click(ui.getByText('Revogar assinatura'));
    await waitFor(()=>assert.match(ui.getByRole('status').textContent||'',/revogado/i));
    assert.equal(ui.queryByLabelText('Link privado da agenda'),null);
    assert.equal(calls,2);
  }finally{Object.defineProperty(supabase,'rpc',{configurable:true,value:oldRpc});dom.cleanup();}
});
