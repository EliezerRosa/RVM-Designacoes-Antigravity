import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyAssignmentDispatchFlow,
  isS140AuthorizedRecipient,
  isStatusPdfAuthorizedRecipient,
  DEFAULT_EXTERNAL_APP_CONFIG
} from './assignmentDispatchClassifier.ts';

describe('assignmentDispatchClassifier - Classificação de fluxo S-89', () => {
  it('1. Leitura da Bíblia SEMPRE segue fluxo CLASSIC_FULL', () => {
    assert.equal(
      classifyAssignmentDispatchFlow({
        tipo_parte: 'Leitura da Bíblia',
        titulo_parte: 'Leitura da Bíblia'
      }),
      'CLASSIC_FULL'
    );

    assert.equal(
      classifyAssignmentDispatchFlow({
        tipo_parte: 'leitura da biblia',
        titulo_parte: '1 Crônicas 10'
      }),
      'CLASSIC_FULL'
    );
  });

  it('2. Partes com ajudante atribuído ou função Ajudante seguem fluxo CLASSIC_FULL', () => {
    // Titular com ajudante definido
    assert.equal(
      classifyAssignmentDispatchFlow({
        tipo_parte: 'Iniciando conversas',
        titulo_parte: 'Iniciando conversas',
        has_assistant: true,
        assistant_name: 'Irmão Auxiliar'
      }),
      'CLASSIC_FULL'
    );

    // Designação do próprio ajudante
    assert.equal(
      classifyAssignmentDispatchFlow({
        tipo_parte: 'Iniciando conversas',
        funcao: 'Ajudante'
      }),
      'CLASSIC_FULL'
    );

    // Modalidade de diálogo FSM (ex: Cultivando o interesse, Explicando suas crenças, Fazendo discípulos)
    assert.equal(
      classifyAssignmentDispatchFlow({
        tipo_parte: 'Cultivando o interesse',
        titulo_parte: 'Cultivando o interesse'
      }),
      'CLASSIC_FULL'
    );

    assert.equal(
      classifyAssignmentDispatchFlow({
        tipo_parte: 'Explicando suas crenças (Demonstração)',
        titulo_parte: 'Explicando suas crenças'
      }),
      'CLASSIC_FULL'
    );

    assert.equal(
      classifyAssignmentDispatchFlow({
        tipo_parte: 'Fazendo discípulos'
      }),
      'CLASSIC_FULL'
    );
  });

  it('3. Discurso de Estudante na FSM segue fluxo SIMPLIFIED_EXTERNAL_APP', () => {
    assert.equal(
      classifyAssignmentDispatchFlow({
        tipo_parte: 'Discurso',
        secao: 'Faça Seu Melhor no Ministério',
        has_assistant: false
      }),
      'SIMPLIFIED_EXTERNAL_APP'
    );

    assert.equal(
      classifyAssignmentDispatchFlow({
        tipo_parte: 'Discurso de Estudante',
        titulo_parte: 'Discurso'
      }),
      'SIMPLIFIED_EXTERNAL_APP'
    );
  });

  it('4. Demais partes com 1 titular (sem ajudante) seguem fluxo SIMPLIFIED_EXTERNAL_APP', () => {
    // Tesouros
    assert.equal(
      classifyAssignmentDispatchFlow({
        tipo_parte: 'Discurso de Tesouros',
        secao: 'Tesouros da Palavra de Deus'
      }),
      'SIMPLIFIED_EXTERNAL_APP'
    );

    // Joias Espirituais
    assert.equal(
      classifyAssignmentDispatchFlow({
        tipo_parte: 'Encontre Joias Espirituais',
        secao: 'Tesouros da Palavra de Deus'
      }),
      'SIMPLIFIED_EXTERNAL_APP'
    );

    // Nossa Vida Cristã (partes locais)
    assert.equal(
      classifyAssignmentDispatchFlow({
        tipo_parte: 'Necessidades Locais',
        secao: 'Nossa Vida Cristã'
      }),
      'SIMPLIFIED_EXTERNAL_APP'
    );

    // EBC Dirigente e Leitor
    assert.equal(
      classifyAssignmentDispatchFlow({
        tipo_parte: 'Estudo Bíblico de Congregação (Dirigente)',
        funcao: 'Dirigente'
      }),
      'SIMPLIFIED_EXTERNAL_APP'
    );

    assert.equal(
      classifyAssignmentDispatchFlow({
        tipo_parte: 'Estudo Bíblico de Congregação (Leitor)',
        funcao: 'Leitor'
      }),
      'SIMPLIFIED_EXTERNAL_APP'
    );

    // Presidente e Orações
    assert.equal(
      classifyAssignmentDispatchFlow({
        tipo_parte: 'Presidente da Reunião'
      }),
      'SIMPLIFIED_EXTERNAL_APP'
    );

    assert.equal(
      classifyAssignmentDispatchFlow({
        tipo_parte: 'Oração Inicial'
      }),
      'SIMPLIFIED_EXTERNAL_APP'
    );

    assert.equal(
      classifyAssignmentDispatchFlow({
        tipo_parte: 'Oração Final'
      }),
      'SIMPLIFIED_EXTERNAL_APP'
    );
  });
});

describe('assignmentDispatchClassifier - Destinatários autorizados S-140', () => {
  it('1. SRVM e Ajudante SRVM são autorizados (Ajudante SRVM Lembretes recebe apenas Pacote Status)', () => {
    assert.equal(isS140AuthorizedRecipient('Superintendente da Reunião Vida e Ministério'), true);
    assert.equal(isS140AuthorizedRecipient('SRVM'), true);
    assert.equal(isS140AuthorizedRecipient('Ajudante do Superintendente da Reunião Vida e Ministério'), true);
    assert.equal(isS140AuthorizedRecipient('Ajudante SRVM'), true);
    assert.equal(isS140AuthorizedRecipient('Ajudante SRVM Lembretes'), false);
  });

  it('2. Administrador Técnico é autorizado', () => {
    assert.equal(isS140AuthorizedRecipient('Administrador Técnico'), true);
    assert.equal(isS140AuthorizedRecipient('Admin'), true);
    assert.equal(isS140AuthorizedRecipient('technical_admin'), true);
    assert.equal(isS140AuthorizedRecipient(null, ['technical_admin']), true);
  });

  it('3. Responsável pelo Quadro de Anúncios é autorizado', () => {
    assert.equal(isS140AuthorizedRecipient('Quadro de Anúncios'), true);
    assert.equal(isS140AuthorizedRecipient('Resp. Quadro Anúncios'), true);
    assert.equal(isS140AuthorizedRecipient('Responsável pelo Quadro de Anúncios'), true);
  });

  it('4. Outros Anciãos, Servos Ministeriais e Grupos NÃO são autorizados', () => {
    assert.equal(isS140AuthorizedRecipient('Ancião'), false);
    assert.equal(isS140AuthorizedRecipient('Servo Ministerial'), false);
    assert.equal(isS140AuthorizedRecipient('SM'), false);
    assert.equal(isS140AuthorizedRecipient('Publicador'), false);
    assert.equal(isS140AuthorizedRecipient('Pioneiro Regular'), false);
    assert.equal(isS140AuthorizedRecipient('Grupo de Serviço'), false);
    assert.equal(isS140AuthorizedRecipient('Grupo 1'), false);
    assert.equal(isS140AuthorizedRecipient(''), false);
    assert.equal(isS140AuthorizedRecipient(null, null), false);
  });
});

describe('assignmentDispatchClassifier - Destinatários autorizados Pacote Status PDF', () => {
  it('1. SRVM, Ajudante SRVM, Ajudante SRVM Lembretes e Admin são autorizados', () => {
    assert.equal(isStatusPdfAuthorizedRecipient('Superintendente da Reunião Vida e Ministério'), true);
    assert.equal(isStatusPdfAuthorizedRecipient('Ajudante do Superintendente da Reunião Vida e Ministério'), true);
    assert.equal(isStatusPdfAuthorizedRecipient('Ajudante SRVM Lembretes'), true);
    assert.equal(isStatusPdfAuthorizedRecipient('Administrador Técnico'), true);
    assert.equal(isStatusPdfAuthorizedRecipient(null, ['admin']), true);
  });

  it('2. Responsável pelo Quadro de Anúncios, demais anciãos, SMs e grupos NÃO recebem Pacote Status', () => {
    assert.equal(isStatusPdfAuthorizedRecipient('Responsável pelo Quadro de Anúncios'), false);
    assert.equal(isStatusPdfAuthorizedRecipient('Quadro de Anúncios'), false);
    assert.equal(isStatusPdfAuthorizedRecipient('Resp. Quadro Anúncios'), false);
    assert.equal(isStatusPdfAuthorizedRecipient('Ancião'), false);
    assert.equal(isStatusPdfAuthorizedRecipient('Servo Ministerial'), false);
    assert.equal(isStatusPdfAuthorizedRecipient('Publicador'), false);
    assert.equal(isStatusPdfAuthorizedRecipient(null, null), false);
  });
});

describe('assignmentDispatchClassifier - Configuração padrão neutra', () => {
  it('Configuração padrão possui texto e url neutros', () => {
    assert.ok(DEFAULT_EXTERNAL_APP_CONFIG.buttonText);
    assert.ok(DEFAULT_EXTERNAL_APP_CONFIG.url);
    assert.equal(typeof DEFAULT_EXTERNAL_APP_CONFIG.buttonText, 'string');
    assert.equal(typeof DEFAULT_EXTERNAL_APP_CONFIG.url, 'string');
  });
});
