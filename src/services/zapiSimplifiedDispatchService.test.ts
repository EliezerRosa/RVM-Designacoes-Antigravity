import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { zapiSimplifiedDispatchService } from './zapiSimplifiedDispatchService.ts';
import { zapiOrchestrator } from './zapiOrchestrator.ts';

describe('ZapiSimplifiedDispatchService', () => {
  it('1. Direciona partes de Estudante com Ajudante para o fluxo CLASSIC_FULL', async () => {
    let classicCalled = false;
    const origSendS89 = zapiOrchestrator.sendS89Direct;
    
    // Mock do método clássico
    zapiOrchestrator.sendS89Direct = async () => {
      classicCalled = true;
      return { success: true, messageId: 'msg-classic-1' };
    };

    try {
      const res = await zapiSimplifiedDispatchService.dispatchS89({
        partId: 'part-1',
        phone: '5527999999999',
        content: 'Designação teste',
        imageBase64: 'base64img',
        partInfo: {
          tipo_parte: 'Iniciando conversas',
          has_assistant: true,
          assistant_name: 'Ajudante Teste'
        }
      });

      assert.equal(res.flow, 'CLASSIC_FULL');
      assert.equal(classicCalled, true);
      assert.equal(res.success, true);
    } finally {
      zapiOrchestrator.sendS89Direct = origSendS89;
    }
  });

  it('2. Direciona Leitura da Bíblia para o fluxo CLASSIC_FULL mesmo sendo individual', async () => {
    let classicCalled = false;
    const origSendS89 = zapiOrchestrator.sendS89Direct;
    
    zapiOrchestrator.sendS89Direct = async () => {
      classicCalled = true;
      return { success: true, messageId: 'msg-classic-bible' };
    };

    try {
      const res = await zapiSimplifiedDispatchService.dispatchS89({
        partId: 'part-bible',
        phone: '5527999999999',
        content: 'Leitura da Bíblia',
        imageBase64: 'base64img',
        partInfo: {
          tipo_parte: 'Leitura da Bíblia'
        }
      });

      assert.equal(res.flow, 'CLASSIC_FULL');
      assert.equal(classicCalled, true);
      assert.equal(res.success, true);
    } finally {
      zapiOrchestrator.sendS89Direct = origSendS89;
    }
  });

  it('3. Direciona Discurso de Estudante e partes individuais para o fluxo SIMPLIFIED_EXTERNAL_APP com 1 único botão e orientação da aba Designações', async () => {
    let imageSent = false;
    const buttonsBySend: Array<Parameters<typeof zapiOrchestrator.sendButtonActionsDirect>[2]> = [];
    let messageSent = '';

    const origSendImage = zapiOrchestrator.sendImageDirect;
    const origSendButtonActions = zapiOrchestrator.sendButtonActionsDirect;
    const origLogDispatch = zapiOrchestrator.logDispatch;

    zapiOrchestrator.sendImageDirect = async () => {
      imageSent = true;
      return { success: true, messageId: 'msg-img-1' };
    };

    zapiOrchestrator.sendButtonActionsDirect = async (_phone, content, buttons) => {
      messageSent = content;
      buttonsBySend.push(buttons);
      return { success: true, messageId: 'msg-btn-1' };
    };

    zapiOrchestrator.logDispatch = async () => {};

    try {
      const res = await zapiSimplifiedDispatchService.dispatchS89({
        partId: 'part-discurso',
        phone: '5527999999999',
        content: 'Discurso de Estudante',
        imageBase64: 'base64img',
        partInfo: {
          tipo_parte: 'Discurso',
          secao: 'Faça Seu Melhor no Ministério'
        }
      });

      assert.equal(res.flow, 'SIMPLIFIED_EXTERNAL_APP');
      assert.equal(imageSent, true);
      assert.equal(buttonsBySend.length, 1);
      const [buttonActionsSent] = buttonsBySend;
      assert.equal(buttonActionsSent.length, 1);
      assert.equal(buttonActionsSent[0].type, 'URL');
      assert.ok(buttonActionsSent[0].url);
      assert.ok(buttonActionsSent[0].label);
      assert.match(messageSent, /aba \*Designações\*/);
    } finally {
      zapiOrchestrator.sendImageDirect = origSendImage;
      zapiOrchestrator.sendButtonActionsDirect = origSendButtonActions;
      zapiOrchestrator.logDispatch = origLogDispatch;
    }
  });

  it('4. buildResolvedAppUrl interpola corretamente publisherId e phone para levar à aba de designações do publicador em foco', () => {
    const template = 'https://app.externo.com/portal/designacoes?pub={{publisher_id}}&tel={{phone}}&part={{part_id}}';
    const resolved = zapiSimplifiedDispatchService.buildResolvedAppUrl(template, {
      partId: 'part-xyz',
      phone: '(27) 99888-7766',
      content: '',
      imageBase64: '',
      publisherId: 'pub-uuid-1234',
      partInfo: { tipo_parte: 'Discurso' }
    });

    assert.equal(resolved, 'https://app.externo.com/portal/designacoes?pub=pub-uuid-1234&tel=27998887766&part=part-xyz');
  });
});
