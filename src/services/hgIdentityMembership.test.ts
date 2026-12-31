import test from 'node:test';
import assert from 'node:assert/strict';
import {canSelectHgIdentity,normalizeIdentityPhone,observeGroupMembership,matchesMembershipGroupQuery,resolveIdentityAlertRecipients,dispatchHgIdentityAlert} from './hgIdentityMembership';
const base={publisherId:'fixture',hgVerified:true,inboundVerified:true,eligible:true,matchType:'EXACT_PHONE',hasPhoneMismatch:false,isVerified2FA:false,membershipAuthority:'hg' as const,groupMembership:'absent' as const};
test('HG plus inbound and server identity eligible; group observation does not become authentication',()=>{
 assert.equal(canSelectHgIdentity(base),true);
 for(const patch of [{hgVerified:false},{inboundVerified:false},{eligible:false},{hasPhoneMismatch:true},{isVerified2FA:true},{matchType:'NAME_MATCH'},{publisherId:null}]) assert.equal(canSelectHgIdentity({...base,...patch}),false);
});
test('standalone RVM requires group, not HG; ambiguous config is always held',()=>{
 assert.equal(canSelectHgIdentity({...base,membershipAuthority:'rvm',hgVerified:false,groupMembership:'present'}),true);
 for(const groupMembership of ['absent','unknown'] as const) assert.equal(canSelectHgIdentity({...base,membershipAuthority:'rvm',hgVerified:false,groupMembership}),false);
 assert.equal(canSelectHgIdentity({...base,membershipAuthority:'unknown',groupMembership:'present'}),false);
});
test('normalization rejects group ids and deduplicates country prefix',()=>{
 assert.equal(normalizeIdentityPhone('1203630@g.us'),'');
 assert.equal(normalizeIdentityPhone('2798877-0100-group'),'');
 assert.equal(normalizeIdentityPhone('+55 (27) 98877-0100'),'27988770100');
});
const publishers=[
 {id:'1',data:{funcao:'Superintendente da Reunião Vida e Ministério',phone:'27988770101'}},
 {id:'2',data:{funcao:'Ajudante do Superintendente da Reunião Vida e Ministério',phone:'27988770102'}},
 {id:'3',data:{funcao:'Coordenador do Corpo de Anciãos',phone:'27988770103'}},
 {id:'4',data:{funcao:'Secretário',phone:'27988770104'}},
 {id:'5',data:{funcao:'Superintendente de Serviço',phone:'27988770105'}},
 {id:'6',data:{funcao:'Ajudante SRVM Lembretes',phone:'27988770106'}},
 {id:'7',data:{funcao:'Superintendente da Reunião Vida e Ministério',phone:'27988770107',isServing:false}},
 {id:'8',data:{funcao:'Publicador',phone:'27988770108'}},
];
test('exact Admin, SRVM, Ajudante and three CS members; never unrelated role or group',()=>{
 const r=resolveIdentityAlertRecipients(publishers,[{publisher_id:'1',phone:'27988770999'},{phone:'27988770109'}],['+5527988770109','1234@g.us']);
 assert.equal(r.recipients.length,6);
 assert.equal(r.missing.length,0);
 assert.deepEqual(r.recipients.find(x=>x.phone==='27988770101')?.roles,['SRVM','Admin']);
 for(const forbidden of ['27988770106','27988770107','27988770108','27988770999'])assert(!r.recipients.some(x=>x.phone===forbidden));
});
test('mocked Z-API sends only on discrepancy; error and unknown receipt visible',async()=>{
 const recipients=resolveIdentityAlertRecipients(publishers,[{publisher_id:'1'}]);
 const calls:string[]=[],logs:string[]=[];
 const send=async(phone:string,message:string)=>{calls.push(phone);assert.match(message,/RVM \| (Governança|Orientação)/);assert(!message.includes('@example'));return phone.endsWith('102')?{success:true}:phone.endsWith('103')?{success:false}:{success:true,messageId:'mock-only'}};
 const log=async(phone:string,status:string)=>{logs.push(phone+':'+status)};
 assert.deepEqual(await dispatchHgIdentityAlert('Fixture','present',recipients,send,log),{sent:0,warnings:[]});
 const result=await dispatchHgIdentityAlert('Fixture','absent',recipients,send,log,'27988770110');
 assert.equal(calls.length,6);assert.equal(result.sent,4);assert.equal(result.warnings.length,2);
 assert(logs.some(x=>x.endsWith('INCERTO'))&&logs.some(x=>x.endsWith('ERROR')));
});
test('unknown group is not treated as absence; missing destination reported instead of fabricated',async()=>{
 const recipients=resolveIdentityAlertRecipients([],[]);
 assert.equal(recipients.missing.length,6);
 let called=false;const result=await dispatchHgIdentityAlert('Fixture','unknown',recipients,async()=>{called=true;return{success:true}},async()=>{});
 assert.equal(called,false);assert.equal(result.warnings.length,6);
});

test('publicador recebe orientação específica somente em ausência confirmada; não recebe mensagem por falha de consulta',async()=>{
 const recipients=resolveIdentityAlertRecipients(publishers,[{publisher_id:'1'}]); const calls:{phone:string;message:string}[]=[];
 const sender=async(phone:string,message:string)=>{calls.push({phone,message});return{success:true,messageId:'mock-only'}};
 await dispatchHgIdentityAlert('Fixture','unknown',recipients,sender,async()=>{},'27988770110');
 assert(!calls.some(c=>c.phone==='27988770110'));
 calls.length=0;
 await dispatchHgIdentityAlert('Fixture','absent',recipients,sender,async()=>{},'27988770110');
 const own=calls.filter(c=>c.phone==='27988770110');
 assert.equal(own.length,1);assert.match(own[0].message,/Secretário.*Coordenador do Corpo de Anciãos/);
 assert(!own[0].message.includes('Fixture'));
});

test('group membership lookup rejects substring or unrelated alert-group name',()=>{
 assert.equal(matchesMembershipGroupQuery('Congregação Teste','CONGREGACAO TESTE'),true);
 assert.equal(matchesMembershipGroupQuery('Congregação Teste','Congregação Teste - Anciãos'),false);
 assert.equal(matchesMembershipGroupQuery('Grupo alertas','Congregação Teste'),false);
 assert.equal(matchesMembershipGroupQuery('12345678901234567@g.us','Congregação Teste'),true);
 assert.equal(matchesMembershipGroupQuery('','Congregação Teste'),false);
});
test('partial group metadata cannot prove absence; fresh exact presence wins',()=>{
 assert.equal(observeGroupMembership('27988770100',[]),'unknown');
 assert.equal(observeGroupMembership('27988770100',[{phone:'12345678901@lid'}]),'unknown');
 assert.equal(observeGroupMembership('27988770100',[{phone:'12345678901@lid'},{phone:'+55 27 98877-0100'}]),'present');
 assert.equal(observeGroupMembership('27988770100',[{phone:'27988770101'}]),'absent');
});

test('alerta usa App de Terceiros e distingue ausência confirmada de consulta inconclusiva',async()=>{
 const recipients=resolveIdentityAlertRecipients(publishers,[{publisher_id:'1'}]);
 const messages:string[]=[];
 const send=async(_phone:string,text:string)=>{messages.push(text);return {success:true,messageId:'fixture'}};
 await dispatchHgIdentityAlert('Pessoa fictícia','unknown',recipients,send,async()=>{},'00000000001','Grupo de teste');
 assert(messages.length>0);
 assert(messages.every(text=>text.includes('Não foi possível confirmar se Pessoa fictícia consta no grupo "Grupo de teste" no WhatsApp')));
 assert(messages.every(text=>text.includes('App de Terceiros')));
 assert(messages.every(text=>!(/\bHG\b|DAV|Hourglass/.test(text))));
 messages.length=0;
 await dispatchHgIdentityAlert('Pessoa fictícia','absent',recipients,send,async()=>{},'00000000001','Grupo de teste');
 assert(messages.some(text=>text.includes('Não consta Pessoa fictícia')));
 assert(messages.some(text=>text.includes('Secretário ou com o Coordenador')));
});

test('fresh server HG attestation enables only an existing individual profile, never standalone RVM',()=>{
 const hg={...base,profileId:'fixture-uuid',inboundVerified:false,hgIdentityVerified:true};
 assert.equal(canSelectHgIdentity(hg),true);
 assert.equal(canSelectHgIdentity({...hg,groupMembership:'unknown'}),true);
 for(const patch of [{profileId:null},{hgIdentityVerified:false},{eligible:false},{hgVerified:false},{membershipAuthority:'rvm',groupMembership:'present'},{membershipAuthority:'unknown'}] as const)
  assert.equal(canSelectHgIdentity({...hg,...patch}),false);
});
test('HG-attestation alert clearly distinguishes administrative release from phone possession',async()=>{
 const recipients=resolveIdentityAlertRecipients(publishers,[{publisher_id:'1'}]);
 const calls:{phone:string;message:string}[]=[];
 const sender=async(phone:string,message:string)=>{calls.push({phone,message});return{success:true,messageId:'mock-only'}};
 await dispatchHgIdentityAlert('Fixture','unknown',recipients,sender,async()=>{},'00000000001','Grupo fictício','hg-attestation');
 assert(calls.length>0);
 assert(calls.every(c=>c.message.includes('liberação individual administrativa')&&c.message.includes('sem prova de posse')));
 assert(!calls.some(c=>c.phone==='00000000001'));
});
