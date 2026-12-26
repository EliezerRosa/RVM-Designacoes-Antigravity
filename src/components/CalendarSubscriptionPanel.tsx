import React,{ useEffect,useRef,useState } from 'react';
import type { ActionActorContext,ActionExecutionOptions } from '../core/actions';
import type { CalendarSubscriptionLink } from '../core/schedules/calendarSubscription';
interface Props { actor:ActionActorContext; publisherId:string; shell?:ActionExecutionOptions['shell']; }
export function CalendarSubscriptionPanel({actor,publisherId,shell}:Props) {
  const [link,setLink]=React.useState<CalendarSubscriptionLink|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const generation=useRef(0);
  useEffect(()=>{generation.current++;setLink(null);setMessage('');setBusy(false);return()=>{generation.current++;};},[publisherId,actor.actorPublisherId]);
  const perform=async(mode:'get'|'rotate'|'revoke')=>{
    const text=mode==='get'?'Criar ou exibir um link privado que dá acesso somente de leitura à agenda? Não compartilhe este link.':
      mode==='rotate'?'Renovar cancela a assinatura anterior. Será preciso adicionar o novo link no calendário. Continuar?':'Revogar impede novas consultas. Cópias já baixadas podem permanecer no calendário externo. Continuar?';
    if(!window.confirm(text)) return;
    const request=++generation.current;
    setBusy(true);setMessage('');setLink(null);
    try {
      const {runCalendarGetSubscriptionLink,runCalendarRotateSubscriptionLink}=await import('../core/actions/calendarSubscriptionHandlers');
      const options={shell,confirmed:true,target:{targetPublisherId:publisherId}};
      const result=mode==='get'?await runCalendarGetSubscriptionLink({publisherId},actor,options):
        await runCalendarRotateSubscriptionLink({publisherId,revokeOnly:mode==='revoke'},actor,options);
      if(generation.current!==request)return;
      if(!result.ok||!result.data){setMessage(result.error||'Não foi possível gerir a assinatura.');return;}
      setLink(result.data);
      setMessage(mode==='revoke'?'Link revogado. Novas consultas estão bloqueadas.':'Link pronto. Mantenha-o privado.');
    } catch {if(generation.current===request)setMessage('Não foi possível gerir a assinatura.');}
    finally{if(generation.current===request)setBusy(false);}
  };
  const copy=async()=>{
    if(!link?.httpsUrl)return;
    try{await navigator.clipboard.writeText(link.httpsUrl);setMessage('Link privado copiado.');}
    catch{setMessage('Não foi possível copiar. Selecione o endereço e copie manualmente.');}
  };
  return <section style={{border:'1px solid #64748b',padding:12,borderRadius:10,margin:'12px 0',display:'grid',gap:8}} aria-label="Sincronizar agenda">
    <strong>📅 Sincronizar agenda</strong>
    <small>Somente leitura. O calendário externo pode demorar para atualizar; os avisos oficiais continuam normalmente.</small>
    <button type="button" disabled={busy} onClick={()=>void perform('get')}>Criar ou mostrar link privado</button>
    {link?.httpsUrl&&<>
      <input aria-label="Link privado da agenda" value={link.httpsUrl} readOnly onFocus={e=>e.target.select()} style={{width:'100%'}}/>
      <button type="button" onClick={()=>void copy()}>Copiar link de assinatura</button>
      <a href="https://calendar.google.com/calendar/u/0/r/settings/addbyurl" target="_blank" rel="noopener noreferrer">Google Agenda — adicionar por URL (computador)</a>
      <a href={link.webcalUrl} rel="noreferrer">Calendário Apple — assinar</a>
      <a href="https://outlook.live.com/calendar/" target="_blank" rel="noopener noreferrer">Outlook — assinar pela web</a>
      <small>No Google/Outlook, cole o link em Adicionar calendário por URL. Não importe como arquivo se quiser receber atualizações.</small>
      <button type="button" onClick={()=>setLink(null)}>Ocultar link</button>
    </>}
    <button type="button" disabled={busy} onClick={()=>void perform('rotate')}>Renovar link</button>
    <button type="button" disabled={busy} onClick={()=>void perform('revoke')}>Revogar assinatura</button>
    {message&&<small role="status">{message}</small>}
  </section>;
}
