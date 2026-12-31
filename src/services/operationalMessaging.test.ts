import assert from 'node:assert/strict';
import test from 'node:test';
import { countCurrentAcceptedReminders, currentSummaryPublisher, formatConfirmationPending, formatOperationalReport, summaryPhoneMatches } from '../../supabase/functions/_shared/operationalMessaging';
test('AO comunica ações claras, deduplica e não informa estatísticas de tráfego', () => {
 const item = formatConfirmationPending('Pessoa fictícia','Leitura da Bíblia','quarta-feira, 13 de janeiro');
 const text = formatOperationalReport('31/12/2026',[{title:'Confirmações pendentes',items:[item,item]},{title:'Vazia',items:[]}]);
 assert.match(text,/Acompanhamento Operacional/);assert.match(text,/Providência: contatar/);assert.match(text,/13 de janeiro/);
 assert.equal(text.split('Pessoa fictícia').length,2);assert.doesNotMatch(text,/Ghosting|PROPOSTA|Mensagens enviadas|recebeu|Vazia/);
 assert.match(formatOperationalReport('31/12/2026',[]),/Nenhuma pendência identificada/);
 assert.doesNotMatch(formatOperationalReport('31/12/2026',[{title:'Conferência',items:['Não foi possível conferir.']}]),/Nenhuma pendência/);
});
test('evidência de cobrança corresponde à atribuição vigente e não duplica IDs',()=>{
 const part={id:'part',publisherId:'p1',phone:'(00) 00000-0001',currentSince:'2026-12-30T10:00:00Z'};
 const base={part_id:'part-titular',publisher_id:'p1',recipient_phone:'5500000000001',message_id:'id1',dispatched_at:'2026-12-30T11:00:00Z'};
 const logs=[base,{...base},{...base,message_id:'id2'},{...base,message_id:'id3',publisher_id:'old'},{...base,message_id:'id4',recipient_phone:'00000000002'},{...base,message_id:'id5',dispatched_at:'2026-12-29T11:00:00Z'},{...base,message_id:null},{...base,message_id:'id6',part_id:'other'}];
 assert.equal(countCurrentAcceptedReminders(part,logs,true),2);assert.equal(countCurrentAcceptedReminders(part,logs,false),0);assert.equal(countCurrentAcceptedReminders({...part,currentSince:null},logs,true),0);
});
test('resumo exige concordância entre publicador enfileirado, atual e telefone',()=>{
 assert.equal(currentSummaryPublisher('p1','p2'),null);assert.equal(currentSummaryPublisher('p1',null),null);assert.equal(currentSummaryPublisher(null,'p2'),'p2');assert.equal(currentSummaryPublisher(12,'12'),'12');
 assert.equal(summaryPhoneMatches('5500000000001','(00) 00000-0001'),true);assert.equal(summaryPhoneMatches('00000000001','00000000002'),false);assert.equal(summaryPhoneMatches('5500000000001@lid','00000000001'),false);assert.equal(summaryPhoneMatches('',''),false);
});