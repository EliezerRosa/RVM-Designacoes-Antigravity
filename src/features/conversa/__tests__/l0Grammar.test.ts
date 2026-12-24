import test from 'node:test';
import assert from 'node:assert/strict';
import { parseL0Grammar } from '../core/nlu/l0Grammar';

test('L0 Grammar: detects document intents', () => {
  const r1 = parseL0Grammar('mostrar s-140 da semana que vem');
  assert.equal(r1.intentId, 'view-s140');
  assert.equal(r1.confidence, 0.95);

  const r2 = parseL0Grammar('quero ver o S89');
  assert.equal(r2.intentId, 'view-s89');

  const r3 = parseL0Grammar('abrir s-4');
  assert.equal(r3.intentId, 'view-s4');

  const r4 = parseL0Grammar('ver folhinha');
  assert.equal(r4.intentId, 'view-s89');
});

test('L0 Grammar: detects vacant parts and parts list', () => {
  const r1 = parseL0Grammar('quais partes estão vagas?');
  assert.equal(r1.intentId, 'query-vacant-parts');

  const r2 = parseL0Grammar('tem alguma vaga esta semana?');
  assert.equal(r2.intentId, 'query-vacant-parts');

  const r3 = parseL0Grammar('quais as partes da reunião');
  assert.equal(r3.intentId, 'query-week-assignments');
});

test('L0 Grammar: detects agenda view with dates', () => {
  const r1 = parseL0Grammar('o que tem na reunião de hoje?');
  assert.equal(r1.intentId, 'query-week-assignments');

  const r2 = parseL0Grammar('minhas designações');
  assert.equal(r2.intentId, 'query-my-assignments');

  const r3 = parseL0Grammar('o que tem dia 25/12/2026?');
  assert.equal(r3.intentId, 'query-week-assignments');
  assert.equal(r3.slots.targetDate, '2026-12-25');
});

test('L0 Grammar: detects rule explanations', () => {
  const r1 = parseL0Grammar('qual a regra da oração?');
  assert.equal(r1.intentId, 'explain-engine-rules');
  assert.equal(r1.slots.ruleId, 'oracao');

  const r2 = parseL0Grammar('por que não posso designar o presidente?');
  assert.equal(r2.intentId, 'explain-engine-rules');
  assert.equal(r2.slots.ruleId, 'presidente');

  const r3 = parseL0Grammar('como funciona o intervalo entre partes?');
  assert.equal(r3.intentId, 'explain-engine-rules');
  assert.equal(r3.slots.ruleId, 'intervalo');
});

test('L0 Grammar: detects disambiguation responses (choices and ordinals)', () => {
  const r1 = parseL0Grammar('opção 1');
  assert.equal(r1.intentId, 'clarify-ambiguity');
  assert.equal(r1.slots.choiceIndex, 0);

  const r2 = parseL0Grammar('o segundo');
  assert.equal(r2.intentId, 'clarify-ambiguity');
  assert.equal(r2.slots.choiceIndex, 1);

  const r3 = parseL0Grammar('3');
  assert.equal(r3.intentId, 'clarify-ambiguity');
  assert.equal(r3.slots.choiceIndex, 2);
});

test('L0 Grammar: detects briefing and sync status', () => {
  const r1 = parseL0Grammar('quais minhas pendências?');
  assert.equal(r1.intentId, 'proactive-briefing');

  const r2 = parseL0Grammar('como está a sincronização?');
  assert.equal(r2.intentId, 'query-sync-status');
});

test('L0 Grammar: detects specialist RVM intents (quantas designacoes, z-api, generate/clear, lists, confirm/refuse)', () => {
  const rCount = parseL0Grammar('Quantas designações eu tenho');
  assert.equal(rCount.intentId, 'query-my-assignments');

  const rAny = parseL0Grammar('Tenho alguma parte esta semana?');
  assert.equal(rAny.intentId, 'query-my-assignments');

  const rZapi = parseL0Grammar('Quais são os botões do Z-API?');
  assert.equal(rZapi.intentId, 'explain-engine-rules');
  assert.equal(rZapi.slots.ruleId, 'mensageria-zapi-e-botoes');

  const rGoal = parseL0Grammar('Qual o objetivo do sistema RVM?');
  assert.equal(rGoal.intentId, 'explain-engine-rules');
  assert.equal(rGoal.slots.ruleId, 'objetivo-sistema-rvm');

  const rGen = parseL0Grammar('Gerar designações da semana');
  assert.equal(rGen.intentId, 'generate-week');

  const rClear = parseL0Grammar('Limpar semana');
  assert.equal(rClear.intentId, 'clear-week');

  const rList = parseL0Grammar('Listar anciãos');
  assert.equal(rList.intentId, 'query-publisher-list');
  assert.match(rList.slots.filter || '', /anciao/i);

  const rConf = parseL0Grammar('Confirmar minha designação');
  assert.equal(rConf.intentId, 'confirm-my-assignment');

  const rRef = parseL0Grammar('Recusar minha parte');
  assert.equal(rRef.intentId, 'refuse-my-assignment');

  const rFunc = parseL0Grammar('Quais são suas funcionalidades?');
  assert.equal(rFunc.intentId, 'explain-engine-rules');

  const rPerm = parseL0Grammar('O que é que é permitido eu fazer?');
  assert.equal(rPerm.intentId, 'explain-engine-rules');

  const rTabs = parseL0Grammar('Quais são as abas do RVM?');
  assert.equal(rTabs.intentId, 'explain-engine-rules');
});

test('L0 Grammar: reconhece tempo verbal (passado/presente/futuro), sinonimos populares (S-38/Organizados/WOL) e comandos de voz/texto', () => {
  const pastSelf = parseL0Grammar('O que eu fiz na semana passada?');
  assert.equal(pastSelf.intentId, 'query-last-participation');
  assert.equal(pastSelf.slots.tense, 'past');
  assert.equal(pastSelf.slots.weekId, 'previous-week');

  const pastWeek = parseL0Grammar('Quem presidiu a reunião na semana retrasada?');
  assert.equal(pastWeek.intentId, 'query-week-assignments');
  assert.equal(pastWeek.slots.tense, 'past');
  assert.equal(pastWeek.slots.weekId, 'two-weeks-ago');
  assert.equal(pastWeek.slots.partType, 'chairman');

  const futureSelf = parseL0Grammar('Tenho parte na semana que vem?');
  assert.equal(futureSelf.slots.tense, 'future');
  assert.equal(futureSelf.slots.weekId, 'next-week');

  const papelzinho = parseL0Grammar('Cadê o meu papelzinho da parte?');
  assert.equal(papelzinho.intentId, 'view-s89');

  const mural = parseL0Grammar('Mostra o quadro de anúncios');
  assert.equal(mural.intentId, 'announcement-list');

  const folha = parseL0Grammar('Mostra a folha da reunião');
  assert.equal(folha.intentId, 'view-s140');

  const dictQuery = parseL0Grammar('O que significa S-38 segundo o livro Organizados e o wol?');
  assert.equal(dictQuery.intentId, 'explain-engine-rules');

  const helper = parseL0Grammar('Quem vai ser o morador com a Maria?');
  assert.equal(helper.slots.partType, 'ajudante');

  const pauseAll = parseL0Grammar('pausar a voz');
  assert.equal(pauseAll.intentId, 'control-voice-mode');
  assert.equal(pauseAll.slots.voiceCommand, 'pause-all');

  const pauseListen = parseL0Grammar('parar de ouvir');
  assert.equal(pauseListen.intentId, 'control-voice-mode');
  assert.equal(pauseListen.slots.voiceCommand, 'pause-listening');

  const pauseSpeak = parseL0Grammar('parar de falar');
  assert.equal(pauseSpeak.intentId, 'control-voice-mode');
  assert.equal(pauseSpeak.slots.voiceCommand, 'pause-speaking');

  const resumeAll = parseL0Grammar('ativar a voz');
  assert.equal(resumeAll.intentId, 'control-voice-mode');
  assert.equal(resumeAll.slots.voiceCommand, 'resume-all');
});
