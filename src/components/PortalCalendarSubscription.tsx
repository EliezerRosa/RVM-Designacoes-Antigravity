import React,{useEffect,useMemo,useState} from 'react';
import {runSelfGetFamilyContext,type ActionActorContext} from '../core/actions';
import {CalendarSubscriptionPanel} from './CalendarSubscriptionPanel';
type Delegator={id:string;name:string};
export function PortalCalendarSubscription({publisherId}:{publisherId:string}){
  const [delegators,setDelegators]=React.useState<Delegator[]>([]);
  const [selected,setSelected]=useState(publisherId);
  const actor=useMemo<ActionActorContext>(()=>({actorPublisherId:publisherId,isAdmin:false,capabilities:new Set(),delegatedPublisherIds:new Set(delegators.map(d=>d.id))}),[publisherId,delegators]);
  useEffect(()=>{
    let cancelled=false;
    void runSelfGetFamilyContext({},{actorPublisherId:publisherId,isAdmin:false,capabilities:new Set()}).then(r=>{
      if(!cancelled&&r.ok&&r.data)setDelegators(r.data.delegators.filter(d=>d.isActive&&d.canConfirmAssignments).map(d=>({id:d.delegatorPublisherId,name:d.delegatorName})));
    }).catch(()=>undefined);
    return()=>{cancelled=true;};
  },[publisherId]);
  const target=delegators.some(d=>d.id===selected)?selected:publisherId;
  return <>
    {delegators.length>0&&<label>Agenda de <select value={target} onChange={e=>setSelected(e.target.value)}>
      <option value={publisherId}>Minha agenda</option>
      {delegators.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
    </select></label>}
    <CalendarSubscriptionPanel key={target} actor={actor} publisherId={target}/>
  </>;
}
