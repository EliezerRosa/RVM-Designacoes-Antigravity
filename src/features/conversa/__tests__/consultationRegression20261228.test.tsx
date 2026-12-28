import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { PermissionGate } from '../../../services/permissionService';
import type { WorkbookPart } from '../../../types';
import { parseL0Grammar } from '../core/nlu/l0Grammar';
import { createInitialContext } from '../core/conversationState';
import { planTurn, type CardPlannerPorts } from '../core/cardPlanner';
import { getCurrentWeekMondayIso } from '../core/entityResolver';
import { MicroPanel } from '../ui/MicroPanel';
import { queryPort } from '../ports/queryPort';
import { supabase } from '../../../lib/supabase';

function gate(allowed = true): PermissionGate {
  return {
    canViewTab: () => allowed, canAgentAction: () => allowed,
    canSeeSensitiveData: () => allowed, canSeeAgentControlPanel: () => allowed,
    canSendZap: () => false, getAccessLevel: () => allowed ? 'elder' : 'publisher',
    getPublisherFilters: () => ({ accessLevel: allowed ? 'all' : 'self' }),
    getPublisherScope: () => ({ isAdmin: allowed, accessLevel: allowed ? 'all' : 'self', selfPublisherId: 'fixture', canSeeSensitiveData: allowed, filters: {accessLevel: allowed ? 'all' : 'self'} }),
    getAllowedAgentActions: () => [], hasCapability: () => allowed, getCapabilities: () => [],
    isFullAdmin: () => allowed, isLoaded: () => true, hasNoTabs: () => !allowed,
  };
}
const actor = { publisherId: 'fixture', publisherName: 'Operador Teste', isAdmin: true };
const week = getCurrentWeekMondayIso();
function later(days: number) {
  const d = new Date(week + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const next = later(7), two = later(14);
const fake = { id: 'part-fixture', weekId: next, tipoParte: 'Parte teste', tituloParte: 'Tema ficticio', status: 'PENDENTE' } as WorkbookPart;
function queryPorts(onVacant: (id?: string) => Promise<WorkbookPart[]>): CardPlannerPorts {
  return {queries: {getVacantParts: onVacant, getPublisherAssignments: async () => [], getWeekParts: async () => [], getLastParticipation: async () => [], getPendingWeeks: async () => []}};
}

test('L0: temporal phrase does not become a person; real names remain distinguishable', () => {
  for (const text of ['partes vagas da próxima semana', 'partes vagas da proxima semana', 'partes vagas da semana que vem']) {
    const r = parseL0Grammar(text);
    assert.equal(r.intentId, 'query-vacant-parts');
    assert.equal(r.slots.weekId, 'next-week');
    assert.equal(r.slots.personName, undefined);
  }
  assert.equal(parseL0Grammar('designações de Maria Maio').slots.personName, 'maria maio');
});

test('UI2: exact user phrase queries next Monday, not the next imported row, and renders a card', async () => {
  const calls: Array<string | undefined> = [];
  // The current week may be absent in the imported set.
  const t = await planTurn(parseL0Grammar('partes vagas da próxima semana'), createInitialContext(), gate(), [], [next,two], actor, queryPorts(async id => {calls.push(id);return [fake];}));
  assert.deepEqual(calls,[next]);
  assert.equal(t.updatedContext.lastWeekId,next);
  assert.equal(t.message.cardData?.type,'vacant-parts-list');
  assert.match(t.message.text,/1 parte/);
  const markup=renderToStaticMarkup(React.createElement(MicroPanel,{cardData:t.message.cardData}));
  assert.match(markup,/Tema ficticio/);
  assert.match(markup,/cv-list-item/);
  assert.doesNotMatch(markup,/publicador.*proxima semana/);
});

test('UI2: missing next week does not query another week or claim all filled', async () => {
  let calls=0;
  const t = await planTurn(parseL0Grammar('partes vagas da próxima semana'), createInitialContext(), gate(), [], [week,two], actor, queryPorts(async () => {calls++;return [];}));
  assert.equal(calls,0);
  assert.match(t.message.text,/ainda não está disponível/);
  assert.doesNotMatch(t.message.text,/todas as partes/i);
  assert.equal(t.updatedContext.lastWeekId,undefined);
});

test('UI2: an available next week with no pending parts keeps the zero-result case', async () => {
  let called: string|undefined;
  const t=await planTurn(parseL0Grammar('partes vagas da próxima semana'),createInitialContext(),gate(),[],[week,next],actor,queryPorts(async id=>{called=id;return [];}));
  assert.equal(called,next);
  assert.match(t.message.text,/Não encontrei partes designáveis vagas ou pendentes/);
});

const missing = [{publisherId:'a',publisherName:'Pessoa Teste A',fieldGroupId:'g',fieldGroupName:'Grupo Ficticio'},{publisherId:'b',publisherName:'Pessoa Teste B',fieldGroupId:null,fieldGroupName:null}];
test('UI2: S-4 exact request renders structured rows and scope, never JSON',async()=>{
  const t=await planTurn(parseL0Grammar('quem falta entregar relatório'),createInitialContext(),gate(),[],[week],actor,{secretariat:{listMissingReports:async()=>({ok:true,summary:{referenceYear:2026,referenceMonth:11,scope:'congregation',fieldGroupId:null,totalActivePublishers:3,submittedCount:1,missingCount:2,missingPublishers:missing}})}});
  assert.equal(t.message.cardData?.type,'info-list');
  assert.match(t.message.text,/1\/3 enviados/);
  const html=renderToStaticMarkup(React.createElement(MicroPanel,{cardData:t.message.cardData}));
  assert.match(html,/11\/2026/);
  assert.match(html,/Escopo: Congregação/);
  assert.match(html,/Pessoa Teste A/);
  assert.match(html,/Grupo Ficticio/);
  assert.match(html,/Sem grupo vinculado/);
  assert.equal((html.match(/cv-list-item/g)||[]).length,2);
  assert.doesNotMatch(html,/&quot;items&quot;|&quot;publisherId&quot;/);
});

test('UI2: unprivileged S-4 request remains denied before the port is called',async()=>{
  let calls=0;
  const t=await planTurn(parseL0Grammar('quem falta entregar relatório'),createInitialContext(),gate(false),[],[week],{...actor,isAdmin:false},{secretariat:{listMissingReports:async()=>{calls++;return {ok:false};}}});
  assert.equal(calls,0);
  assert.match(t.message.text,/permissão|acesso/i);
});

function fixtureRow(id:string,tipo:string,title:string,derived=false) {
  return {id,week_id:next,date:next,week_display:next,seq:1,section:'Início da Reunião',tipo_parte:tipo,part_title:title,funcao:'Titular',status:'PENDENTE',resolved_publisher_id:null,is_chairman_derived:derived};
}

async function withVacantRows<T>(rows:unknown[]|null, error:unknown, run:(filters: Array<unknown[]>)=>Promise<T>) {
  const original=supabase.from;
  const filters:Array<unknown[]>=[];
  const builder: Record<string, unknown> = {
    select: (...args:unknown[])=>{filters.push(['select',...args]);return builder;},
    gte: (...args:unknown[])=>{filters.push(['gte',...args]);return builder;},
    or: (...args:unknown[])=>{filters.push(['or',...args]);return builder;},
    neq: (...args:unknown[])=>{filters.push(['neq',...args]);return builder;},
    eq: (...args:unknown[])=>{filters.push(['eq',...args]);return builder;},
    order: ()=>builder,
    then: (resolve:(v:unknown)=>void)=>resolve({data:rows,error}),
  };
  (supabase as unknown as {from: (name:string)=>unknown}).from=(name)=>{assert.equal(name,'workbook_parts');return builder;};
  try {return await run(filters);}
  finally {(supabase as unknown as {from:typeof original}).from=original;}
}

const songs=[
  fixtureRow('song-1','Cântico Inicial','Cântico 83'),
  fixtureRow('song-2','Cântico do Meio','Cântico 2'),
  fixtureRow('song-3','Cântico Final','Cântico 164'),
];

test('UI2 real vacancy port: all three non-assignable songs and inherited chairman entries are excluded',async()=>{
  await withVacantRows([...songs,fixtureRow('derived','Comentários Iniciais','',true)],null,async filters=>{
    const t=await planTurn(parseL0Grammar('partes vagas da próxima semana'),createInitialContext(),gate(),[],[week,next],actor,{queries:queryPort});
    assert.match(t.message.text,/Não encontrei partes designáveis vagas ou pendentes/);
    assert.equal(t.message.cardData,undefined);
    assert.ok(filters.some(f=>f[0]==='eq'&&f[1]==='week_id'&&f[2]===next));
    assert.ok(filters.some(f=>f[0]==='neq'&&f[1]==='status'&&f[2]==='CANCELADA'));
  });
});

test('UI2 real vacancy port: display real assignable vacancy, even a talk whose title mentions a song',async()=>{
  await withVacantRows([...songs,fixtureRow('derived','Comentários Finais','',true),fixtureRow('real','Discurso','Um cântico de louvor')],null,async()=>{
    const t=await planTurn(parseL0Grammar('partes vagas da próxima semana'),createInitialContext(),gate(),[],[week,next],actor,{queries:queryPort});
    assert.match(t.message.text,/1 parte/);
    assert.equal(t.message.cardData?.type,'vacant-parts-list');
    assert.deepEqual(t.message.cardData?.items?.map(i=>('id' in i?i.id:undefined)),['real']);
  });
});

test('UI2 vacancy query distinguishes a failed read from zero vacancies',async()=>{
  await withVacantRows(null,{message:'synthetic error'},async()=>{
    const t=await planTurn(parseL0Grammar('partes vagas da próxima semana'),createInitialContext(),gate(),[],[week,next],actor,{queries:queryPort});
    assert.match(t.message.text,/Não consegui consultar/);
    assert.doesNotMatch(t.message.text,/Não encontrei|Todas as partes/);
    assert.equal(t.message.cardData,undefined);
  });
});