import test from 'node:test';
import assert from 'node:assert/strict';
import { parseL0Grammar, normalizeText, type L0ParseResult } from '../core/nlu/l0Grammar';
import { clearL1Cache, getCachedIntent, setCachedIntent } from '../core/nlu/l1Cache';
import { resolveIntent } from '../core/nlu/l2Classifier';

const question = 'partes vagas da próxima semana';
const obsolete: L0ParseResult = {
  intentId: 'query-vacant-parts',
  slots: { weekId: 'next-week', tense: 'future', personName: 'proxima semana' },
  confidence: 0.95,
  resolvedBy: 'l0-grammar',
  rawText: question,
};

test('warm L1 cannot override a conclusive current L0 interpretation', async () => {
  clearL1Cache();
  try {
    setCachedIntent(question, obsolete);
    assert.equal(getCachedIntent(question)?.slots.personName, 'proxima semana');
    const answer = await resolveIntent(question);
    assert.equal(answer.layer, 'l0-grammar');
    assert.equal(answer.intentId, 'query-vacant-parts');
    assert.equal(answer.slots.weekId, 'next-week');
    assert.equal(answer.slots.personName, undefined);
  } finally { clearL1Cache(); }
});

test('previous persisted namespace is ignored while current L1 remains usable for inconclusive L0', async () => {
  const prior = Object.getOwnPropertyDescriptor(globalThis,'window');
  const data=new Map<string,string>();
  const storage={
    get length(){ return data.size; },
    key(i:number){return [...data.keys()][i]??null;},
    getItem(k:string){return data.get(k)??null;},
    setItem(k:string,v:string){data.set(k,v);},
    removeItem(k:string){data.delete(k);},
  };
  Object.defineProperty(globalThis,'window',{configurable:true,value:{sessionStorage:storage}});
  clearL1Cache();
  try {
    const legacyKey='rvm_conversa_l1:default:'+normalizeText(question);
    storage.setItem(legacyKey,JSON.stringify(obsolete));
    assert.equal(getCachedIntent(question),null);
    const actual=await resolveIntent(question);
    assert.equal(actual.slots.personName,undefined);
    const unknown='xilofone nebuloso abstrato';
    assert.equal(parseL0Grammar(unknown).intentId,null);
    const semantic={...obsolete,slots:{weekId:'next-week'},rawText:unknown};
    setCachedIntent(unknown,semantic);
    const result=await resolveIntent(unknown);
    assert.equal(result.layer,'l1-cache');
    assert.equal(result.slots.weekId,'next-week');
    storage.setItem('other-app:key','keep');
    clearL1Cache();
    assert.equal(storage.getItem(legacyKey),null);
    assert.equal(getCachedIntent(unknown),null);
    assert.equal(storage.getItem('other-app:key'),'keep');
  } finally {
    clearL1Cache();
    if(prior)Object.defineProperty(globalThis,'window',prior);
    else Reflect.deleteProperty(globalThis,'window');
  }
});
