import { supabase } from '../../lib/supabase';
import { buildCalendarSubscriptionLink, type CalendarSubscriptionLink } from '../schedules/calendarSubscription';
import { executeAtomicAction } from './actionDispatcher';
import type { ActionActorContext, ActionExecutionOptions, ActionExecutionResult } from './types';
type Input = { publisherId: string; revokeOnly?: boolean };
type Result = {ok:boolean;data?:CalendarSubscriptionLink;error?:string};
export type CalendarSubscriptionRpc = (publisherId:string,rotate:boolean,revokeOnly:boolean)=>Promise<Result>;
const rpc: CalendarSubscriptionRpc=async(publisherId,rotate,revokeOnly)=>{
  const {data,error}=await supabase.rpc(rotate?'calendar_rotate_subscription_token':'calendar_get_or_create_subscription_token',
     rotate?{p_publisher_id:publisherId,p_revoke_only:revokeOnly}:{p_publisher_id:publisherId});
  if(error) return {ok:false,error:'Não foi possível gerir a assinatura. Confira seu acesso.'};
  if(data?.active===false) return {ok:true,data:{active:false}};
  return {ok:true,data:buildCalendarSubscriptionLink(data?.token)};
};
function run(actionId:string,input:Input,actor:ActionActorContext,options:ActionExecutionOptions,transport:CalendarSubscriptionRpc,rotate:boolean):Promise<ActionExecutionResult<CalendarSubscriptionLink>>{
  if (!input.publisherId || !actor.actorPublisherId) return Promise.resolve({ok:false,actionId,error:'Perfil de publicador obrigatório.'});
  return executeAtomicAction(actionId,input,actor,p=>transport(p.publisherId,rotate,Boolean(p.revokeOnly)),{...options,target:{targetPublisherId:input.publisherId}});
}
export const runCalendarGetSubscriptionLink=(input:Input,actor:ActionActorContext,options:ActionExecutionOptions={},transport=rpc)=>run('calendar.getSubscriptionLink',input,actor,options,transport,false);
export const runCalendarRotateSubscriptionLink=(input:Input,actor:ActionActorContext,options:ActionExecutionOptions={},transport=rpc)=>run('calendar.rotateSubscriptionLink',input,actor,options,transport,true);
