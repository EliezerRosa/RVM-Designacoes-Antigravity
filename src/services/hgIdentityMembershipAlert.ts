import { supabase } from '../lib/supabase';
import { zapiOrchestrator } from './zapiOrchestrator';
import { dispatchHgIdentityAlert, resolveIdentityAlertRecipients, normalizeIdentityPhone, type GroupMembership } from './hgIdentityMembership';

// Invoked only after the existing DAV returns a newly verified profile.
// Resolve actual roles in the target congregation, never a generic group destination.
export async function notifyHgIdentityDiscrepancy(publisherId:string,name:string,group:GroupMembership,approvedPhone:string,groupName?:string,evidenceSource?:'hg-attestation'){
  if(group==='present') return {sent:0,warnings:[]};
  const {data:target,error:targetError}=await supabase.from('publishers').select('congregation_id,data').eq('id',publisherId).single();
  if(targetError || !target?.congregation_id) throw new Error('Congregação não localizada');
  const currentPhone=normalizeIdentityPhone(target.data?.phone||target.data?.contact_phone);
  if(!currentPhone || currentPhone!==normalizeIdentityPhone(approvedPhone)) throw new Error('Telefone mudou após aprovação');
  const [pubs,admins,config]=await Promise.all([
    supabase.from('publishers').select('id,data').eq('congregation_id',target.congregation_id),
    supabase.from('profiles').select('publisher_id,phone').eq('role','admin'),
    supabase.from('app_settings').select('key,value').in('key',['admin_phones','zapi_admin_phones']),
  ]);
  if(pubs.error || admins.error || config.error) throw new Error('Destinatários não puderam ser conferidos');
  const adminPhones=(config.data||[]).flatMap(r=>Array.isArray(r.value)?r.value:[]);
  const recipients=resolveIdentityAlertRecipients(pubs.data||[],admins.data||[],adminPhones);
  return dispatchHgIdentityAlert(name,group,recipients,
    (phone,text)=>zapiOrchestrator.sendTextDirect(phone,text),
    async(phone,status,messageId,kind)=>{
      // Keep existing canonical dispatch log; failure is visible and never rolls back verified identity.
      const {error}=await supabase.from('zapi_dispatch_log').insert({part_id:null,dispatch_type:kind==='publisher'?'HG_WHATSAPP_IDENTITY_ORIENTATION':'HG_WHATSAPP_IDENTITY_ALERT',recipient_phone:phone,status,message_id:messageId||null,publisher_id:publisherId});
      if(error)throw new Error(error.message);
    },currentPhone,groupName,evidenceSource);
}
