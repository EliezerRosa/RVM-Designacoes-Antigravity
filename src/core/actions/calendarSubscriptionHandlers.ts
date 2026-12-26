import { supabase } from '../../lib/supabase';
import { buildCalendarSubscriptionLink, resolveCalendarEnvironment, type CalendarSubscriptionLink } from '../schedules/calendarSubscription';
import { executeAtomicAction } from './actionDispatcher';
import type { ActionActorContext, ActionExecutionOptions, ActionExecutionResult } from './types';
type Input = { publisherId: string; revokeOnly?: boolean };
type Result = {ok:boolean;data?:CalendarSubscriptionLink;error?:string};
export type CalendarSubscriptionRpc = (publisherId:string,rotate:boolean,revokeOnly:boolean)=>Promise<Result>;
const rpc: CalendarSubscriptionRpc=async(publisherId,rotate,revokeOnly)=>{
  // Check before the RPC; never use the global client's legacy production defaults.
  const meta=(import.meta as ImportMeta & {env?:Record<string,string|undefined>}).env;
  const env=(name:string)=>meta?.[name] || (typeof process!=='undefined'?process.env[name]:undefined);
  let config;
  try {
    config=resolveCalendarEnvironment(env('VITE_CALENDAR_MODE'),env('VITE_CALENDAR_FEED_ORIGIN'),env('VITE_CALENDAR_SUPABASE_URL'),env('VITE_SUPABASE_URL'));
    if (!env('VITE_SUPABASE_ANON_KEY')) throw new Error('Missing explicit client key.');
    const host=typeof window!=='undefined'?window.location.hostname:'';
    if(config.mode==='production' && (env('VITE_VERCEL_ENV')==='preview'||(host.endsWith('.vercel.app')&&host!==new URL(config.origin).hostname))) throw new Error('Preview cannot access production calendar.');
  } catch {return {ok:false,error:'Ambiente de assinatura da agenda não configurado ou incompatível.'};}
  const {data,error}=await supabase.rpc(rotate?'calendar_rotate_subscription_token':'calendar_get_or_create_subscription_token',
     rotate?{p_publisher_id:publisherId,p_revoke_only:revokeOnly}:{p_publisher_id:publisherId});
  if(error) return {ok:false,error:'Não foi possível gerir a assinatura. Confira seu acesso.'};
  if(data?.active===false) return {ok:true,data:{active:false}};
  return {ok:true,data:buildCalendarSubscriptionLink(data?.token,config)};
};
function run(actionId:string,input:Input,actor:ActionActorContext,options:ActionExecutionOptions,transport:CalendarSubscriptionRpc,rotate:boolean):Promise<ActionExecutionResult<CalendarSubscriptionLink>>{
  if (!input.publisherId || !actor.actorPublisherId) return Promise.resolve({ok:false,actionId,error:'Perfil de publicador obrigatório.'});
  return executeAtomicAction(actionId,input,actor,p=>transport(p.publisherId,rotate,Boolean(p.revokeOnly)),{...options,target:{targetPublisherId:input.publisherId}});
}
export const runCalendarGetSubscriptionLink=(input:Input,actor:ActionActorContext,options:ActionExecutionOptions={},transport=rpc)=>run('calendar.getSubscriptionLink',input,actor,options,transport,false);
export const runCalendarRotateSubscriptionLink=(input:Input,actor:ActionActorContext,options:ActionExecutionOptions={},transport=rpc)=>run('calendar.rotateSubscriptionLink',input,actor,options,transport,true);
