import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findCanonicalS89Partner } from './s89NoticeProtocol';
import { parseS89ModalCommand } from '../utils/s89ModalCommand';
import { replacementNoticeContent, verifyRecoverySelection, type ReplacementNoticeRecovery } from './replacementRecoveryService';
import { isPreProviderAuthorizationRejection, zapiOrchestrator } from './zapiOrchestrator';
import type { WorkbookPart } from '../types';

const stamp='2026-12-31T12:00:00.000Z';
const part=(id:string,funcao:'Titular'|'Ajudante',extra:Partial<WorkbookPart>={})=>({id,funcao,weekId:'2027-01-11',tituloParte:'6. Explicando suas crenças',tipoParte:'Explicando suas crenças',modalidade:'Demonstração',status:'DESIGNADA',isSubstitution:true,resolvedPublisherId:id,updatedAt:stamp,...extra} as WorkbookPart);

test('S89 current command is UI-only, exact date and validation',()=>{
    assert.deepEqual(parseS89ModalCommand('S-89','2027-01-11'),{weekId:'2027-01-11'});
    assert.deepEqual(parseS89ModalCommand('  s89  ','2027-01-11'),{weekId:'2027-01-11'});
    assert.match(parseS89ModalCommand('S-89')!.error!,/Selecione a semana/);
    assert.equal(parseS89ModalCommand('o que significa S-89?','2027-01-11'),null);
    assert.deepEqual(parseS89ModalCommand('Enviar S-89 da semana de 13/01/2027'),{weekId:'2027-01-11'});
    assert.deepEqual(parseS89ModalCommand('abrir s89','2027-01-11'),{weekId:'2027-01-11'});
    assert.match(parseS89ModalCommand('Enviar S-89 da semana de 31/02/2027')!.error!,/inválida/);
    assert.equal(parseS89ModalCommand('envie a todos os publicadores agora'),null);
});
test('S89 one canonical partner, no leakage across hall or ambiguous candidates',()=>{
    const t=part('t','Titular'),a=part('a','Ajudante'),b=part('b','Ajudante',{modalidade:'Sala B'});
    assert.equal(findCanonicalS89Partner(t,[t,a,b])?.id,'a');
    assert.equal(findCanonicalS89Partner(a,[t,a,b])?.id,'t');
    assert.equal(findCanonicalS89Partner(t,[t,a,part('c','Ajudante')]),undefined);
});
test('S89 canonical text distinguishes substitute and current partner',()=>{
    assert.match(replacementNoticeContent('new',true,'base'),/SUBSTITUIÇÃO DE DESIGNAÇÃO/);
    assert.match(replacementNoticeContent('partner',true,'base'),/MUDANÇA DE PARCEIRO.*\n_Houve uma substituição e o seu Ajudante/);
    assert.match(replacementNoticeContent('partner',false,'base'),/Titular/);
    assert.doesNotMatch(replacementNoticeContent('partner',true,'base'),/Você foi designado/);
    assert.match(replacementNoticeContent('partner',true,'base',true),/já confirmada permanece válida/);
});
test('S89 recovery verifies both current owners and timestamps',()=>{
    const t=part('t','Titular'),a=part('a','Ajudante');
    const row={source_part_id:'t',target_part_id:'a',source_publisher_id:'t',target_publisher_id:'a',source_updated_at:stamp,target_updated_at:stamp} as ReplacementNoticeRecovery;
    assert.ok(verifyRecoverySelection(row,[t,a]));
    assert.equal(verifyRecoverySelection(row,[t,{...a,resolvedPublisherId:'other'}]),undefined);
    assert.equal(verifyRecoverySelection(row,[t,{...a,updatedAt:'2027-01-01T00:00:00Z'}]),undefined);
    assert.equal(verifyRecoverySelection(row,[{...t,needsReassignment:true},a]),undefined);
});
test('S89 explicit pre-provider authorization error only; ambiguity never safe',async()=>{
    const response=(status:number,error:string)=>({context:new Response(JSON.stringify({success:false,error}),{status})});
    assert.equal(await isPreProviderAuthorizationRejection(response(403,'Unauthorized')),true);
    assert.equal(await isPreProviderAuthorizationRejection(response(401,'Unauthorized')),true);
    assert.equal(await isPreProviderAuthorizationRejection(response(403,'provider rejected')),false);
    assert.equal(await isPreProviderAuthorizationRejection(response(500,'Unauthorized')),false);
    assert.equal(await isPreProviderAuthorizationRejection(new Error('timeout')),false);
});
test('S89 strict recovery never falls back or sends text after failed image',async()=>{
    const image=zapiOrchestrator.sendImageDirect, buttons=zapiOrchestrator.sendButtonActionsDirect;
    let calls=0;
    try {
        zapiOrchestrator.sendImageDirect=async()=>({success:false,definitelyNotSent:true});
        zapiOrchestrator.sendButtonActionsDirect=async()=>{calls++;return {success:true}};
        const r=await zapiOrchestrator.sendS89Direct('test','5511999999999','text','img',undefined,undefined,undefined,{strictRecovery:true});
        assert.equal(r.success,false);assert.equal(r.definitelyNotSent,true);assert.equal(calls,0);
    } finally {zapiOrchestrator.sendImageDirect=image;zapiOrchestrator.sendButtonActionsDirect=buttons;}
});
test('S89 modal preview only; no independent flag mutation; manual opening not success',()=>{
    const src=readFileSync('src/components/S89SelectionModal.tsx','utf8');
    assert.match(src,/readOnly\s+aria-label="Prévia canônica/);
    assert.doesNotMatch(src,/setEditingMessages|handleInsertAvailabilityLink|update\(\{ is_substitution/);
    assert.match(src,/PREPARED_MANUAL/);
    assert.doesNotMatch(src,/SUCCESS_MANUAL|MANUAL_WHATSAPP/);
    assert.match(src,/result\.completeDelivery === true/);
    assert.match(src,/Recover|Recuperar somente este aviso/);
});


test('S89 recovery orchestrator sends only selected partner and never resends the new card or summary', async () => {
    const { replacementOrchestratorService } = await import('./replacementOrchestratorService');
    const { workbookQueryService } = await import('./workbookQueryService');
    const { zapiSimplifiedDispatchService } = await import('./zapiSimplifiedDispatchService');
    const { communicationService } = await import('./communicationService');
    const { supabase } = await import('../lib/supabase');
    const root=part('00000000-0000-4000-8000-000000000001','Ajudante',{resolvedPublisherId:'new',resolvedPublisherName:'Substituta fictícia',substitutedPublisherName:'Anterior fictícia',section:'ministério'});
    const partner=part('00000000-0000-4000-8000-000000000002','Titular',{resolvedPublisherId:'partner',resolvedPublisherName:'Titular fictícia',section:'ministério'});
    const pubs=[{id:'new',name:root.resolvedPublisherName,phone:'5511999990001'},{id:'partner',name:partner.resolvedPublisherName,phone:'5511999990002'}] as any[];
    const notice={id:'fixture',source_part_id:root.id,target_part_id:partner.id,source_publisher_id:'new',target_publisher_id:'partner',source_updated_at:stamp,target_updated_at:stamp,stage:'partner',recipient_phone:'5511999990002',is_manual:false,failed_at:stamp,state:'ready'} as ReplacementNoticeRecovery;
    const origWeek=workbookQueryService.getWeekParts, origRpc=supabase.rpc, origPrepare=communicationService.prepareS89Message, origLog=communicationService.logNotification, origDispatch=zapiSimplifiedDispatchService.dispatchS89, origSummary=zapiOrchestrator.dispatchUpcomingAssignmentsSummary;
    let claimed=false,finished='',dispatched:any[]=[],summary=0;
    try {
        workbookQueryService.getWeekParts=async()=>[root,partner];
        (supabase as any).rpc=async(name:string,args:any)=>{
            if(name==='rvm_claim_replacement_notice'){const ok=!claimed;claimed=true;return {data:ok,error:null};}
            if(name==='rvm_finish_replacement_notice'){finished=args.p_result;return {data:true,error:null};}
            throw new Error('unexpected RPC '+name);
        };
        communicationService.prepareS89Message=async(_p,_pubs,_parts,opts)=>{assert.equal(opts?.isSubstitution,false);return {content:'Mensagem canônica fictícia'};};
        communicationService.logNotification=async(x)=>x;
        zapiSimplifiedDispatchService.dispatchS89=async(params)=>{dispatched.push(params);return {success:true,completeDelivery:true,messageId:'fixture-id',flow:'CLASSIC_FULL'};};
        zapiOrchestrator.dispatchUpcomingAssignmentsSummary=async()=>{summary++;return {success:true};};
        const result=await replacementOrchestratorService.recoverNotice(notice,root.weekId,pubs,async()=> 'fixture-image');
        assert.equal(result.success,true);assert.equal(finished,'sent');assert.equal(dispatched.length,1);assert.equal(dispatched[0].partId,partner.id);
        assert.equal(dispatched[0].phone,pubs[1].phone);assert.match(dispatched[0].content,/MUDANÇA DE PARCEIRO/);
        assert.equal(dispatched[0].options.strictRecovery,true);assert.equal(dispatched[0].options.alreadyConfirmed,true);assert.equal(summary,0);
        assert.equal((await replacementOrchestratorService.recoverNotice(notice,root.weekId,pubs,async()=> 'fixture-image')).success,false);
        assert.equal(dispatched.length,1);
    } finally {
        workbookQueryService.getWeekParts=origWeek;(supabase as any).rpc=origRpc;communicationService.prepareS89Message=origPrepare;communicationService.logNotification=origLog;
        zapiSimplifiedDispatchService.dispatchS89=origDispatch;zapiOrchestrator.dispatchUpcomingAssignmentsSummary=origSummary;
    }
});


test('S89 confirmed partner retains decline/availability but no duplicate confirmation prompt',async()=>{
    const img=zapiOrchestrator.sendImageDirect, btn=zapiOrchestrator.sendButtonActionsDirect, log=zapiOrchestrator.logDispatch;
    let actions:any[]=[];
    try{
        zapiOrchestrator.sendImageDirect=async()=>({success:true,messageId:'fixture-image'});
        zapiOrchestrator.sendButtonActionsDirect=async(_p,_text,b)=>{actions=b;return {success:true,messageId:'fixture-text'};};
        zapiOrchestrator.logDispatch=async()=>{};
        const r=await zapiOrchestrator.sendS89Direct('fixture','5511999999999','text','image',undefined,'https://fixture.invalid/availability',undefined,{alreadyConfirmed:true,strictRecovery:true});
        assert.equal(r.completeDelivery,true);
        assert.ok(actions.some(a=>a.id.startsWith('RECUSAR:')));
        assert.ok(actions.some(a=>a.id.startsWith('DISPONIBILIDADE:')));
        assert.ok(!actions.some(a=>a.id.startsWith('CONFIRMAR:')));
    }finally{zapiOrchestrator.sendImageDirect=img;zapiOrchestrator.sendButtonActionsDirect=btn;zapiOrchestrator.logDispatch=log;}
});
