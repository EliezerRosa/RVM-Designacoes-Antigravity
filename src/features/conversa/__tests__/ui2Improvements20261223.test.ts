import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CONVERSA_INTENTS } from '../core/intentCatalog';
import { matchSemanticL15 } from '../core/nlu/l15SemanticMatcher';
import { parseL0Grammar } from '../core/nlu/l0Grammar';
import {
  buildDocumentDownloadSpec,
  buildReportTextDownloadSpec,
} from '../core/downloadHelper';
import {
  QUICK_SUGGESTIONS_IDLE_MS,
  formatAssistantTechMetaLabel,
} from '../core/quickSuggestions';
import { planTurn } from '../core/cardPlanner';
import { createInitialContext } from '../core/conversationState';
import { createPermissionGate, type ResolvedPermissions } from '../../../services/permissionService';
import type { CanonicalCapabilityKey } from '../../../contracts/canonicalPublisherContract';

function makePublisherGate(capabilities: CanonicalCapabilityKey[] = ['governance.ui.conversa', 'schedules.view']) {
  const perms: ResolvedPermissions = {
    tabs: new Set(),
    agentActions: new Set(['QUERY_PUBLISHER_ASSIGNMENTS', 'QUERY_WEEK_ASSIGNMENTS', 'FETCH_DATA', 'SHOW_MODAL']),
    blockedActions: new Set(),
    dataAccessLevel: 'self',
    canSeeSensitiveData: false,
    canSeeAgentControlPanel: false,
    canSendZap: false,
    publisherFilters: { accessLevel: 'self' },
    isAdmin: false,
    selfPublisherId: 'pub-1',
    capabilities: new Set(capabilities),
    resolvedAt: Date.now(),
  };
  return createPermissionGate(perms);
}

describe('UI 2 Melhorias (2026-12-23) — NLU L1.5 ubíquo gratuito, chips por inatividade, downloads e apoio DAV', () => {
  it('L1.5 classifica frases naturais e com pequenos erros nas intenções DAV com custo $0', () => {
    const mural = matchSemanticL15('tem algum recado no mural de avisos da congregacao?');
    assert.equal(mural.intentId, 'announcement-list');
    assert.ok(mural.confidence >= 0.72);

    const eventos = matchSemanticL15('quando vai ser a proxima assembleia ou visita especial?');
    assert.equal(eventos.intentId, 'events-list');

    const finops = matchSemanticL15('qual o gasto de ia finops neste mes?');
    assert.equal(finops.intentId, 'ai-finops-summary');

    const typoTerritorio = matchSemanticL15('quais teritorios estao livres agora?');
    assert.equal(typoTerritorio.intentId, 'territory-list-available');
  });

  it('L1.5 Live-Safe bloqueia ações de alto risco (limpar semana e governança de UI)', () => {
    const clearWeek = matchSemanticL15('apagar todas as designacoes da semana inteira');
    assert.notEqual(clearWeek.intentId, 'clear-week');

    const grantUi = matchSemanticL15('liberar acesso para a interface desktop');
    assert.notEqual(grantUi.intentId, 'governance-set-ui-access');
  });

  it('L0 reconhece confirm-support-slot e cardPlanner gera prévia + executa via DAV', async () => {
    const l0 = parseL0Grammar('confirmar minha escala de indicador');
    assert.equal(l0.intentId, 'confirm-support-slot');

    const gate = makePublisherGate();
    let confirmedSlotId: string | null = null;
    const ports = {
      schedules: {
        listSupportSlots: async () => ({
          ok: true,
          rows: [
            {
              id: 'slot-99',
              congregationId: 'cong-1',
              scheduleTypeCode: 'attendants' as const,
              templateId: 'tpl-1',
              templateCode: 'attendant_entrance',
              templateLabel: 'Indicador Entrada',
              slotDate: '2027-01-06',
              meetingKind: 'midweek' as const,
              assigneePublisherId: 'pub-1',
              assigneeName: 'Publicador Teste',
              assignedFieldGroupId: null,
              assignedFieldGroupName: null,
              status: 'assigned' as const,
              notes: null,
              createdAt: '2026-12-23T00:00:00Z',
              updatedAt: '2026-12-23T00:00:00Z',
            },
          ],
        }),
        confirmSupportSlot: async (params: { slotId: string; accept: boolean }) => {
          confirmedSlotId = params.slotId;
          return { ok: true, message: 'Escala de apoio confirmada com sucesso!' };
        },
      },
    };

    const preview = await planTurn(
      { intentId: 'confirm-support-slot', slots: {}, confidence: 0.96, layer: 'l0-grammar', rawText: 'confirmar minha escala de indicador' },
      createInitialContext(),
      gate,
      [],
      [],
      { publisherId: 'pub-1', publisherName: 'Publicador Teste', isAdmin: false },
      ports
    );

    assert.equal(preview.message.cardType, 'action-preview');
    assert.equal(preview.message.cardData?.requiresConfirmation, true);
    assert.equal(preview.updatedContext.pendingAction?.intentId, 'confirm-support-slot');

    const confirmed = await planTurn(
      { intentId: 'clarify-ambiguity', slots: { confirmation: 'yes' }, confidence: 0.98, layer: 'l0-grammar', rawText: 'sim' },
      preview.updatedContext,
      gate,
      [],
      [],
      { publisherId: 'pub-1', publisherName: 'Publicador Teste', isAdmin: false },
      ports
    );

    assert.equal(confirmedSlotId, 'slot-99');
    assert.equal(confirmed.message.cardData?.status, 'success');
  });

  it('DownloadHelper constrói downloads nativos (.png, .html imprimível, .txt) e calendar-export-ics anexa downloadLink real', async () => {
    const s89Spec = buildDocumentDownloadSpec({
      id: 's89-1',
      docType: 's89',
      title: 'S-89 Leitura',
      subtitle: 'Reunião de 06/01/2027',
      dateStr: '2027-01-06',
      publisherName: 'Publicador Teste',
      imageBase64: 'AAAA',
    });
    assert.equal(s89Spec?.fileName, 'S89_2027-01-06_Publicador_Teste.png');
    assert.ok(s89Spec?.dataUrl?.startsWith('data:image/png;base64,'));

    const s140Spec = buildDocumentDownloadSpec({
      id: 's140-1',
      docType: 's140',
      title: 'S-140 Semana',
      subtitle: 'Semana de 04/01/2027',
      dateStr: '2027-01-04',
      htmlContent: '<div>Programa</div>',
    });
    assert.equal(s140Spec?.fileName, 'S140_2027-01-04.html');
    assert.ok(s140Spec?.content?.includes('<!doctype html>'));

    const txtSpec = buildReportTextDownloadSpec({
      fileName: 'resumo.txt',
      title: 'Resumo Teste',
      lines: ['Linha 1'],
    });
    assert.equal(txtSpec.fileName, 'resumo.txt');
    assert.ok(txtSpec.content?.includes('Linha 1'));

    const gate = makePublisherGate();
    const icsTurn = await planTurn(
      { intentId: 'calendar-export-ics', slots: {}, confidence: 0.97, layer: 'l0-grammar', rawText: 'baixar meu .ics' },
      createInitialContext(),
      gate,
      [],
      [],
      { publisherId: 'pub-1', publisherName: 'Publicador Teste', isAdmin: false },
      {
        schedules: {
          exportMyCalendarIcs: async () => ({
            ok: true,
            count: 2,
            filename: 'agenda-teste.ics',
            icsContent: 'BEGIN:VCALENDAR\nEND:VCALENDAR',
          }),
        },
      }
    );

    assert.equal(icsTurn.message.cardData?.downloadLink?.fileName, 'agenda-teste.ics');
    assert.equal(icsTurn.message.cardData?.downloadLink?.mimeType, 'text/calendar;charset=utf-8');
    assert.ok(icsTurn.message.cardData?.downloadLink?.content?.includes('BEGIN:VCALENDAR'));
  });

  it('Guards estruturais: idle chips sem apagar rascunho, L2 dinâmico com todas as intenções, delegação S-89 sem inversão FSM e higiene ConversaApp', () => {
    assert.equal(QUICK_SUGGESTIONS_IDLE_MS, 6000);
    assert.equal(
      formatAssistantTechMetaLabel({ layer: 'l1.5-semantic', intentId: 'announcement-list', confidence: 0.85 }),
      'L1.5-semântico · announcement-list · 85%'
    );

    const shellSrc = readFileSync(resolve(process.cwd(), 'src/features/conversa/ui/ConversaShell.tsx'), 'utf8');
    assert.match(shellSrc, /quick-suggestions-idle-tray/);
    assert.match(shellSrc, /handleComposerTypingActivity/);

    const composerSrc = readFileSync(resolve(process.cwd(), 'src/features/conversa/ui/Composer.tsx'), 'utf8');
    assert.match(composerSrc, /onUserTypingActivity/);
    assert.match(composerSrc, /isVoiceSupported/);

    const nluEdgeSrc = readFileSync(resolve(process.cwd(), 'api/conversa-nlu.ts'), 'utf8');
    assert.match(nluEdgeSrc, /CONVERSA_INTENTS/);
    assert.match(nluEdgeSrc, /gemini-3\.5-flash-lite/);
    assert.ok(CONVERSA_INTENTS.length >= 63);

    const carouselSrc = readFileSync(resolve(process.cwd(), 'src/features/conversa/ui/DocumentCarousel.tsx'), 'utf8');
    assert.match(carouselSrc, /carousel-download-link/);
    assert.match(carouselSrc, /s89-delegated-badge/);
    assert.match(carouselSrc, /isDelegatedS89/);

    const appSrc = readFileSync(resolve(process.cwd(), 'src/features/conversa/ui/ConversaApp.tsx'), 'utf8');
    assert.equal(appSrc.includes('zico.josias'), false, 'Sem e-mail hardcoded em ConversaApp');
    assert.equal(appSrc.includes('Eliezer Rosa'), false, 'Sem nome hardcoded em ConversaApp');
  });
});
