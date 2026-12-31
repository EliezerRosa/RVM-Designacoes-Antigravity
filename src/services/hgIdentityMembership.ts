export type GroupMembership = 'present' | 'absent' | 'unknown';
export type MembershipAuthority = 'hg' | 'rvm' | 'unknown';
export interface HgIdentityCandidate {
  publisher_id: string;
  profile_id: string | null;
  hg_verified: boolean;
  inbound_verified: boolean;
  hg_identity_verified?: boolean;
  eligible: boolean;
  membership_authority: MembershipAuthority;
}
export function normalizeIdentityPhone(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim() || /@g\.us|@lid|-group/i.test(raw)) return '';
  let digits = raw.replace(/\D/g, '');
  if ([12,13].includes(digits.length) && digits.startsWith('55')) digits=digits.slice(2);
  return [10,11].includes(digits.length) ? digits : '';
}
// Exact phone presence is positive evidence even in a partially resolved group.
export function matchesMembershipGroupQuery(query:string,returnedName:string):boolean {
  const q=query.trim(),n=returnedName.trim();
  if(!q||!n)return false;
  // Direct WhatsApp group IDs are distinct from names. Otherwise require the
  // exact returned group name, not the provider's fuzzy/substring search.
  if(/^\d{8,}(?:-\d+)?(?:@g\.us|-group)$/i.test(q)||/^\d{15,}$/.test(q))return true;
  const norm=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  return norm(q)===norm(n);
}
export function observeGroupMembership(phone:string,participants:ReadonlyArray<{phone:string}>):GroupMembership {
  const target=normalizeIdentityPhone(phone);
  if(!target || participants.length===0)return 'unknown';
  const normalized=participants.map(p=>normalizeIdentityPhone(p.phone));
  if(normalized.includes(target))return 'present';
  return normalized.every(Boolean)?'absent':'unknown';
}
export function canSelectHgIdentity(row: {
  publisherId: string | null; profileId?: string | null; hgVerified: boolean; inboundVerified: boolean; hgIdentityVerified?: boolean; eligible: boolean;
  membershipAuthority: MembershipAuthority; groupMembership: GroupMembership;
  matchType: string; hasPhoneMismatch: boolean; isVerified2FA: boolean;
}): boolean {
  const authorityOk = row.membershipAuthority === 'hg' ? row.hgVerified === true : row.membershipAuthority === 'rvm' && row.groupMembership === 'present';
  const evidenceOk = row.inboundVerified === true || (row.membershipAuthority === 'hg' && !!row.profileId && row.hgIdentityVerified === true);
  return !!row.publisherId && authorityOk && evidenceOk && row.eligible === true &&
    row.matchType === 'EXACT_PHONE' && !row.hasPhoneMismatch && !row.isVerified2FA;
}
type Publisher = {id:string; data?: {funcao?:string;phone?:string;contact_phone?:string;isServing?:boolean}};
type Admin = {publisher_id?:string|null;phone?:string|null};
export type AlertRole = 'Admin'|'SRVM'|'Ajd'|'CS:CCA'|'CS:SEC'|'CS:SS';
const normalizeRole=(s:string|undefined)=>(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const roles: Record<string,AlertRole> = {
  'superintendente da reuniao vida e ministerio':'SRVM',
  'ajudante do superintendente da reuniao vida e ministerio':'Ajd',
  'coordenador do corpo de anciaos':'CS:CCA',
  'secretario':'CS:SEC',
  'superintendente de servico':'CS:SS',
};
export function resolveIdentityAlertRecipients(publishers:Publisher[], admins:Admin[], configuredAdminPhones:unknown[]=[]){
  const phones=new Map<string, Set<AlertRole>>();
  const covered=new Set<AlertRole>();
  const add=(raw:unknown,role:AlertRole)=>{
    const phone=normalizeIdentityPhone(raw);
    if(!phone)return;
    covered.add(role);
    const existing=phones.get(phone)||new Set<AlertRole>(); existing.add(role); phones.set(phone,existing);
  };
  for(const p of publishers){
    if(p.data?.isServing===false)continue;
    const role=roles[normalizeRole(p.data?.funcao)];
    if(role)add(p.data?.phone||p.data?.contact_phone,role);
  }
  for(const admin of admins){
    const pub=publishers.find(p=>String(p.id)===String(admin.publisher_id));
    add(pub?.data?.phone||pub?.data?.contact_phone||admin.phone,'Admin');
  }
  for(const raw of configuredAdminPhones)add(raw,'Admin');
  const required:AlertRole[]=['Admin','SRVM','Ajd','CS:CCA','CS:SEC','CS:SS'];
  return {recipients:[...phones].map(([phone,roleSet])=>({phone,roles:[...roleSet]})),missing:required.filter(r=>!covered.has(r))};
}
export async function dispatchHgIdentityAlert(
  name:string, group:GroupMembership, recipients:ReturnType<typeof resolveIdentityAlertRecipients>,
  send:(phone:string, message:string)=>Promise<{success:boolean;messageId?:string;error?:string}>,
  log:(phone:string,status:string,messageId?:string,kind?:'leadership'|'publisher')=>Promise<void>,
  publisherPhone?:string,
  groupName?:string, evidenceSource?: 'hg-attestation'
): Promise<{sent:number;warnings:string[]}>{
  if(group==='present')return {sent:0,warnings:[]};
  const warnings=recipients.missing.map(r=>'Destinatário não localizado: '+r);
  const groupLabel=groupName?.trim() ? 'grupo "'+groupName.trim()+'" no WhatsApp' : 'grupo WhatsApp da congregação';
  const msg='Nosso App - RVM | Governança de identidade\n'+name+': Já cadastrado(a) no App de Terceiros; '+
    (evidenceSource==='hg-attestation'?'liberação individual administrativa efetuada com identidade e telefone confirmados no App de Terceiros, sem prova de posse do WhatsApp por código. ':'aprovação individual 2FA efetuada com evidência de identidade e telefone. ')+
    (group==='absent'?'Não consta '+name+' no '+groupLabel+'.':'Não foi possível confirmar se '+name+' consta no '+groupLabel+'.')+
    ' Cadastro no App de Terceiros prevaleceu na aceitação do cadastro para designações na RVM. Favor conferir a composição do grupo; nenhuma alteração no cadastro congregacional ou grupo foi realizada.';
  let sent=0;
  const ownPhone=group==='absent'?normalizeIdentityPhone(publisherPhone):'';
  if(group==='absent'&&!ownPhone) warnings.push('Telefone do próprio publicador não confirmado para orientação.');
  for(const recipient of recipients.recipients){
    // If the target also holds a leadership role, send the personal guidance once.
    if(ownPhone && recipient.phone===ownPhone)continue;
    let state='INCERTO', messageId:string|undefined;
    try{
      const result=await send(recipient.phone,msg);
      messageId=result.messageId;
      if(result.success && messageId){state='SUCCESS';sent++;}
      else if(!result.success){state='ERROR';}
      if(state!=='SUCCESS') warnings.push('Envio não confirmado para '+recipient.roles.join('/'));
    }catch{warnings.push('Envio não confirmado para '+recipient.roles.join('/'));}
    try{await log(recipient.phone,state,messageId,'leadership');}catch{warnings.push('Registro Z-API não confirmado para '+recipient.roles.join('/'));}
  }
  if(ownPhone){
    let status='INCERTO', messageId:string|undefined;
    try{
      const result=await send(ownPhone,'RVM | Orientação\n\nSeu cadastro na congregação foi confirmado e seu acesso ao RVM foi liberado. Não localizamos seu número no grupo WhatsApp da congregação que consultamos.\n\nPor favor, fale com o Secretário ou com o Coordenador do Corpo de Anciãos para conferirem sua participação e, se necessário, providenciarem sua inclusão. Agradecemos!');
      messageId=result.messageId;
      if(result.success && messageId){status='SUCCESS';sent++;}
      else if(!result.success)status='ERROR';
      if(status!=='SUCCESS') warnings.push('Orientação ao próprio publicador não confirmada.');
    }catch{warnings.push('Orientação ao próprio publicador não confirmada.');}
    try{await log(ownPhone,status,messageId,'publisher');}catch{warnings.push('Registro da orientação ao publicador não confirmado.');}
  }
  return {sent,warnings};
}
