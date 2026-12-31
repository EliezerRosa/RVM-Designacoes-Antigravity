import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveLiteralSubject } from './literalSubject';
const week = '2027-01-11';
const publishers = [
  {id:'fixture-a',name:'Ana Teste',aliases:['Ateste'],condition:'Publicador' as const},
  {id:'fixture-b',name:'Ana Outra',condition:'Publicador' as const},
  {id:'fixture-c',name:'Carlos Fictício',condition:'Publicador' as const},
];
const parts = [
  {id:'fixture-p1',weekId:week,tituloParte:'6. Explicando suas crenças',tipoParte:'Explicando suas crenças',funcao:'Titular' as const,seq:6},
  {id:'fixture-p2',weekId:week,tituloParte:'6. Explicando suas crenças',tipoParte:'Explicando suas crenças',funcao:'Ajudante' as const,seq:7},
  {id:'fixture-p3',weekId:'2027-01-18',tituloParte:'6. Explicando suas crenças',tipoParte:'Explicando suas crenças',funcao:'Titular' as const,seq:6},
];
const resolve=(text:string,ids=publishers.map(p=>p.id),currentWeekId: string | undefined=week,includeAliases=false)=>
  resolveLiteralSubject({text,currentWeekId,publishers,visiblePublisherIds:new Set(ids),parts,includeAliases});

test('closed literal aliases only return existing UI read/open subjects',()=>{
  assert.deepEqual(resolve('  NECESSIDADES LOCAIS ').targets.map(t=>t.key),['local-needs']);
  assert.deepEqual(resolve('publicadores').targets.map(t=>t.key),['publisher-list']);
  assert.deepEqual(resolve('S-140').targets.map(t=>t.key),['s140']);
  assert.equal(resolve('apagar publicadores').recognized,false);
  assert.equal(resolve('não abra apostila').recognized,false);
  assert.equal(resolve('publicadores da semana passada').recognized,false);
});
test('generic ambiguous subject lists distinct existing options, no invented actions',()=>{
  assert.deepEqual(resolve('designações').targets.map(t=>t.key),['week-assignments','vacant-parts','my-assignments']);
});
test('literal full name matches exactly, partial same token needs choice, no substring guess',()=>{
  assert.deepEqual(resolve('Ana Teste').targets.map(t=>t.key),['fixture-a']);
  assert.deepEqual(resolve('Ana').targets.map(t=>t.key),['fixture-a','fixture-b']);
  assert.equal(resolve('An').recognized,false);
  assert.equal(resolve('CARLOS FICTICIO').targets[0]?.key,'fixture-c');
  assert.equal(resolve('Ateste').recognized,false);
  assert.equal(resolve('Ateste',undefined,week,true).targets[0]?.key,'fixture-a');
});
test('out-of-scope ranked or exact candidates are not disclosed',()=>{
  const r=resolve('Ana',['fixture-c']);
  assert.equal(r.recognized,true);
  assert.deepEqual(r.targets,[]);
  assert.deepEqual(resolve('Ana',['fixture-b']).targets.map(t=>t.key),['fixture-b']);
  assert.deepEqual(resolve('Ana Teste',['fixture-b']).targets,[]);
});
test('same part title only considers current week and retains role distinction',()=>{
  const r=resolve('Explicando suas crenças');
  assert.deepEqual(r.targets.map(t=>t.key),['fixture-p1','fixture-p2']);
  assert.notEqual(r.targets[0].label,r.targets[1].label);
  assert.deepEqual(resolveLiteralSubject({text:'Explicando suas crenças',publishers,visiblePublisherIds:new Set(),parts}).targets,[]);
});
test('indistinguishable records are blocked, even with exact names',()=>{
  const r=resolveLiteralSubject({text:'Ana Teste',currentWeekId:week,
    publishers:[publishers[0],{...publishers[0],id:'duplicate'}],
    visiblePublisherIds:new Set(['fixture-a','duplicate']),parts});
  assert.equal(r.needsMoreDetail,true);
});
