import test from 'node:test';
import assert from 'node:assert/strict';
import {
    replacementOrchestratorService,
    replacementDeliveryComplete,
    sanitizeHumanReason,
    isExcludedPublisherReassignment,
    isLeadershipAuthorizedReassignment,
    isHeldForManualLeadershipDecision,
    shouldNotifyOldPublisherOnAutoReassign,
    type NotificationDeliveryReport,
} from './replacementOrchestratorService';
import { zapiOrchestrator } from './zapiOrchestrator';
import { zapiSimplifiedDispatchService } from './zapiSimplifiedDispatchService';
import { communicationService } from './communicationService';
import type { Publisher, WorkbookPart } from '../types';

function makePub(id: string, name: string, phone: string, funcao: string = ''): Publisher {
    return {
        id,
        name,
        phone,
        funcao,
        gender: 'brother',
        condition: 'Publicador',
        isServing: true,
        ageGroup: 'Adulto',
        parentIds: [],
        isHelperOnly: false,
        canPairWithNonParent: true,
        privileges: { canGiveTalks: true, canConductCBS: false, canReadCBS: false, canPray: true, canPreside: false },
        privilegesBySection: { canParticipateInMinistry: true },
        availability: { mode: 'always', exceptionDates: [] },
        aliases: []
    } as unknown as Publisher;
}

function makePart(overrides: Partial<WorkbookPart>): WorkbookPart {
    return {
        id: 'part-ajudante',
        weekId: '2026-11-23',
        weekDisplay: '23-29 de Novembro',
        date: '2026-11-23',
        section: 'Faça Seu Melhor no Ministério',
        tipoParte: 'Iniciando Conversas (Ajudante)',
        tituloParte: '4. Iniciando conversas - Ajudante',
        modalidade: 'Demonstração',
        funcao: 'Ajudante',
        seq: 10,
        status: 'PROPOSTA',
        resolvedPublisherId: 'pub-new',
        resolvedPublisherName: 'Substituto Teste',
        rawPublisherName: 'Substituto Teste',
        ...overrides
    } as WorkbookPart;
}

test('ReplacementOrchestrator - executeNotificationPipeline reports S-89 failures accurately instead of swallowing them', async () => {
    const origManualAlert = zapiOrchestrator.dispatchManualReplacementAlert;
    const origSendS89 = zapiOrchestrator.sendS89Direct;
    const origSummary = zapiOrchestrator.dispatchUpcomingAssignmentsSummary;
    const origPrepare = communicationService.prepareS89Message;

    zapiOrchestrator.dispatchManualReplacementAlert = async () => true;
    zapiOrchestrator.sendS89Direct = async () => ({ success: true, messageId: 'm1' });
    zapiOrchestrator.dispatchUpcomingAssignmentsSummary = async () => ({ success: true, skipped: true });
    communicationService.prepareS89Message = async () => ({ content: 'msg', availabilityUrl: '' } as any);

    try {
        const oldPub = makePub('pub-old', 'Anterior Teste', '27999990001');
        const newPub = makePub('pub-new', 'Substituto Teste', '27999990002');
        const partnerPub = makePub('pub-partner', 'Titular Teste', '27999990003');

        const partAjudante = makePart({});
        const partTitular = makePart({
            id: 'part-titular',
            tipoParte: 'Iniciando Conversas',
            tituloParte: '4. Iniciando conversas',
            funcao: 'Titular',
            seq: 9,
            resolvedPublisherId: 'pub-partner',
            resolvedPublisherName: 'Titular Teste',
            rawPublisherName: 'Titular Teste'
        });

        const failingS89Provider = async () => {
            throw new Error('TimeoutError: #s89-card-canvas not found');
        };

        const report = await replacementOrchestratorService.executeNotificationPipeline(
            partAjudante,
            'Anterior Teste',
            [oldPub, newPub, partnerPub],
            [partTitular, partAjudante],
            { notifyOld: true, notifyNew: true, notifyPartner: true },
            failingS89Provider
        );

        assert.equal(report.oldAttempted, true);
        assert.equal(report.oldNotified, true);
        assert.equal(report.newAttempted, true);
        assert.equal(report.newNotified, false);
        assert.equal(report.partnerAttempted, true);
        assert.equal(report.partnerNotified, false);
        assert.equal(report.errors.length, 2);
        assert.match(report.errors[0], /TimeoutError/);
    } finally {
        zapiOrchestrator.dispatchManualReplacementAlert = origManualAlert;
        zapiOrchestrator.sendS89Direct = origSendS89;
        zapiOrchestrator.dispatchUpcomingAssignmentsSummary = origSummary;
        communicationService.prepareS89Message = origPrepare;
    }
});

test('ReplacementOrchestrator - alertLeadershipAboutReplacement warns honestly when S-89 delivery failed', async () => {
    const origGetAdminPhones = zapiOrchestrator.getAdminPhones;
    const origSendTextDirect = zapiOrchestrator.sendTextDirect;
    const sentMessages: Array<{ phone: string; text: string }> = [];

    zapiOrchestrator.getAdminPhones = async () => [];
    zapiOrchestrator.sendTextDirect = async (phone: string, text: string) => {
        sentMessages.push({ phone, text });
        return { success: true, messageId: 'ok' };
    };

    try {
        const srvm = makePub('pub-srvm', 'SRVM Teste', '27999990099', 'Superintendente da Reunião Vida e Ministério');
        const part = makePart({});
        const failedDelivery: NotificationDeliveryReport = {
            oldAttempted: true,
            oldNotified: true,
            newAttempted: true,
            newNotified: false,
            partnerAttempted: true,
            partnerNotified: false,
            errors: ['Erro S-89 novo: TimeoutError']
        };

        await replacementOrchestratorService.alertLeadershipAboutReplacement(
            part,
            'Anterior Teste',
            'Substituto Teste',
            [srvm],
            false,
            failedDelivery
        );

        assert.equal(sentMessages.length, 1);
        assert.equal(sentMessages[0].phone, '27999990099');
        assert.doesNotMatch(sentMessages[0].text, /Ambos já foram notificados/i);
        assert.match(sentMessages[0].text, /Falha de Notificação/i);
        assert.match(sentMessages[0].text, /❌ Novo designado \(Substituto Teste\)/);
        assert.match(sentMessages[0].text, /❌ Parceiro\(a\) da dupla/);
    } finally {
        zapiOrchestrator.getAdminPhones = origGetAdminPhones;
        zapiOrchestrator.sendTextDirect = origSendTextDirect;
    }
});

test('ReplacementOrchestrator - alertLeadershipAboutReplacement includes triggerReason and never notifies CS roles', async () => {
    const origGetAdminPhones = zapiOrchestrator.getAdminPhones;
    const origSendTextDirect = zapiOrchestrator.sendTextDirect;
    const sentMessages: Array<{ phone: string; text: string }> = [];

    zapiOrchestrator.getAdminPhones = async () => ['27999990000'];
    zapiOrchestrator.sendTextDirect = async (phone: string, text: string) => {
        sentMessages.push({ phone, text });
        return { success: true, messageId: 'ok' };
    };

    try {
        const srvm = makePub('pub-srvm', 'SRVM Teste', '27999990011', 'Superintendente da Reunião Vida e Ministério');
        const ajSrvm = makePub('pub-aj', 'Aj SRVM Teste', '27999990012', 'Ajudante do Superintendente da Reunião Vida e Ministério');
        const cca = makePub('pub-cca', 'CCA Teste', '27999990013', 'Coordenador do Corpo de Anciãos');
        const sec = makePub('pub-sec', 'SEC Teste', '27999990014', 'Secretário');
        const ss = makePub('pub-ss', 'SS Teste', '27999990015', 'Superintendente de Serviço');
        const part = makePart({});

        await replacementOrchestratorService.alertLeadershipAboutReplacement(
            part,
            'Anterior Teste',
            'Substituto Teste',
            [srvm, ajSrvm, cca, sec, ss],
            false,
            undefined,
            'Ausência informada (2026-11-23 a 2026-11-29)'
        );

        const phones = sentMessages.map(m => m.phone).sort();
        assert.deepEqual(phones, ['27999990000', '27999990011', '27999990012']);
        assert.match(sentMessages[0].text, /Motivo: Ausência informada/);
    } finally {
        zapiOrchestrator.getAdminPhones = origGetAdminPhones;
        zapiOrchestrator.sendTextDirect = origSendTextDirect;
    }
});

test('ReplacementOrchestrator - executeNotificationPipeline skips notifying old publisher when notifyOld is false (pastoral guard)', async () => {
    const origManualAlert = zapiOrchestrator.dispatchManualReplacementAlert;
    const origSendS89 = zapiOrchestrator.sendS89Direct;
    const origSummary = zapiOrchestrator.dispatchUpcomingAssignmentsSummary;
    const origPrepare = communicationService.prepareS89Message;

    let oldCalled = false;
    zapiOrchestrator.dispatchManualReplacementAlert = async () => {
        oldCalled = true;
        return true;
    };
    zapiOrchestrator.sendS89Direct = async () => ({ success: true, messageId: 'm2' });
    zapiOrchestrator.dispatchUpcomingAssignmentsSummary = async () => ({ success: true, skipped: true });
    communicationService.prepareS89Message = async () => ({ content: 'msg', availabilityUrl: '' } as any);

    try {
        const oldPub = makePub('pub-old', 'Inativo Teste', '27999990001');
        oldPub.isServing = false;
        const newPub = makePub('pub-new', 'Substituto Teste', '27999990002');
        const part = makePart({ funcao: 'Titular', tipoParte: 'Leitura da Bíblia', tituloParte: '3. Leitura da Bíblia' });

        const report = await replacementOrchestratorService.executeNotificationPipeline(
            part,
            'Inativo Teste',
            [oldPub, newPub],
            [part],
            { notifyOld: false, notifyNew: true, notifyPartner: false },
            async () => 'base64png'
        );

        assert.equal(oldCalled, false);
        assert.equal(report.oldAttempted, false);
        assert.equal(report.newAttempted, true);
        assert.equal(report.newNotified, true);
    } finally {
        zapiOrchestrator.dispatchManualReplacementAlert = origManualAlert;
        zapiOrchestrator.sendS89Direct = origSendS89;
        zapiOrchestrator.dispatchUpcomingAssignmentsSummary = origSummary;
        communicationService.prepareS89Message = origPrepare;
    }
});

test('ReplacementOrchestrator - high-visibility relaxation alert notifies ONLY Admin, SRVM and SRVM Ajds with upcoming PROPOSTA parts', async () => {
    const origGetAdminPhones = zapiOrchestrator.getAdminPhones;
    const origSendTextDirect = zapiOrchestrator.sendTextDirect;
    const sentMessages: Array<{ phone: string; text: string }> = [];

    zapiOrchestrator.getAdminPhones = async () => ['27999990000'];
    zapiOrchestrator.sendTextDirect = async (phone: string, text: string) => {
        sentMessages.push({ phone, text });
        return { success: true, messageId: 'ok' };
    };

    try {
        const srvm = makePub('pub-srvm', 'Edmardo', '27999990011', 'Superintendente da Reunião Vida e Ministério');
        const ajd1 = makePub('pub-aj1', 'Eliezer', '27999990012', 'Ajudante do Superintendente da Reunião Vida e Ministério');
        const ajd2 = makePub('pub-aj2', 'Ajudante 2', '27999990016', '2º Ajudante do Superintendente da Reunião Vida e Ministério');
        const cca = makePub('pub-cca', 'Israel', '27999990013', 'Coordenador do Corpo de Anciãos');
        const sec = makePub('pub-sec', 'Marcos', '27999990014', 'Secretário');
        const ss = makePub('pub-ss', 'Domingos', '27999990015', 'Superintendente de Serviço');
        const regularElder = makePub('pub-renato', 'Renato', '27999990019', 'Ancião');
        const part = makePart({ tipoParte: 'Presidente', tituloParte: 'Presidente', weekId: '2026-12-14', date: '2026-12-14' });

        await replacementOrchestratorService.alertLeadershipAboutReplacement(
            part,
            'Edmardo Queiroz',
            'Renato Oliveira',
            [srvm, ajd1, ajd2, cca, sec, ss, regularElder],
            false,
            undefined,
            undefined,
            {
                partId: part.id,
                weekId: '2026-12-14',
                partLabel: 'Presidente',
                selectedPublisherId: '19',
                selectedPublisherName: 'Renato Oliveira',
                reason: 'repetiu Presidente (outra em 2026-11-30, dentro de ±4 sem.)',
                samePartRelaxed: true,
                highVisibilityRelaxed: false,
                upcomingProposedParts: [{ weekId: '2026-12-28', date: '2026-12-28', tipoParte: 'Joias Espirituais' }],
            }
        );

        const phones = sentMessages.map(m => m.phone).sort();
        assert.deepEqual(phones, ['27999990000', '27999990011', '27999990012', '27999990016']);
        assert.match(sentMessages[0].text, /Alta Visibilidade com Intervalo Relaxado/);
        assert.match(sentMessages[0].text, /repetiu Presidente/);
        assert.match(sentMessages[0].text, /Joias Espirituais \(2026-12-28\)/);
    } finally {
        zapiOrchestrator.getAdminPhones = origGetAdminPhones;
        zapiOrchestrator.sendTextDirect = origSendTextDirect;
    }
});

test('ReplacementOrchestrator - executeNotificationPipeline avisa o designado anterior pelo id quando o nome gravado na parte difere do cadastro', async () => {
    const origManualAlert = zapiOrchestrator.dispatchManualReplacementAlert;

    const oldAlerts: string[] = [];
    zapiOrchestrator.dispatchManualReplacementAlert = async (oldPhone: string) => {
        oldAlerts.push(oldPhone);
        return true;
    };

    try {
        // Cadastro renomeado depois da designação: a parte ainda guardava "Anterior Antigo"
        const oldPub = makePub('pub-old', 'Anterior Renomeado no Cadastro', '27999990001');
        const newPub = makePub('pub-new', 'Substituto Teste', '27999990002');
        const part = makePart({ funcao: 'Titular', tipoParte: 'Leitura da Bíblia', tituloParte: '3. Leitura da Bíblia' });
        const run = (oldPublisherId?: string) => replacementOrchestratorService.executeNotificationPipeline(
            part,
            'Anterior Antigo',
            [oldPub, newPub],
            [part],
            { notifyOld: true, notifyNew: false, notifyPartner: false },
            async () => 'base64png',
            oldPublisherId
        );

        const report = await run('pub-old');
        assert.equal(report.oldAttempted, true);
        assert.equal(report.oldNotified, true);
        assert.deepEqual(oldAlerts, ['27999990001']);

        // O id do novo designado nunca identifica quem saiu
        oldAlerts.length = 0;
        const guarded = await run('pub-new');
        assert.equal(guarded.oldAttempted, false);
        assert.deepEqual(oldAlerts, []);
    } finally {
        zapiOrchestrator.dispatchManualReplacementAlert = origManualAlert;
    }
});

test('ReplacementOrchestrator - par é localizado pelo id quando o nome gravado difere do cadastro, e o nome exato prevalece sobre id defasado', async () => {
    const origSendS89 = zapiOrchestrator.sendS89Direct;
    const origPrepare = communicationService.prepareS89Message;

    const sent: Array<{ partId: string; phone: string }> = [];
    zapiOrchestrator.sendS89Direct = async (partId: string, phone: string) => {
        sent.push({ partId, phone });
        return { success: true, messageId: 'm4' };
    };
    communicationService.prepareS89Message = async () => ({ content: 'msg', availabilityUrl: '' });

    try {
        const newPub = makePub('pub-new', 'Substituto Teste', '27999990002');
        const partnerPub = makePub('pub-partner', 'Titular Renomeado no Cadastro', '27999990003');
        const other = makePub('pub-other', 'Outro Teste', '27999990004');
        const partAjudante = makePart({});
        const partTitular = makePart({
            id: 'part-titular',
            tipoParte: 'Iniciando Conversas',
            tituloParte: '4. Iniciando conversas',
            funcao: 'Titular',
            seq: 9,
            resolvedPublisherId: 'pub-partner',
            resolvedPublisherName: 'Titular Antigo',
            rawPublisherName: 'Titular Antigo'
        });

        const report = await replacementOrchestratorService.executeNotificationPipeline(
            partAjudante,
            'Anterior Teste',
            [other, newPub, partnerPub],
            [partTitular, partAjudante],
            { notifyOld: false, notifyNew: false, notifyPartner: true },
            async () => 'base64png'
        );
        assert.equal(report.partnerAttempted, true);
        assert.equal(report.partnerNotified, true);
        assert.deepEqual(sent, [{ partId: 'part-titular', phone: '27999990003' }]);

        // Estado otimista da tela: nome já atualizado, id ainda do designado anterior
        const staleIdTitular = { ...partTitular, resolvedPublisherId: 'pub-other', resolvedPublisherName: 'Titular Renomeado no Cadastro' };
        const found = replacementOrchestratorService.findPartner(partAjudante, [staleIdTitular, partAjudante], [other, newPub, partnerPub]);
        assert.equal(found?.id, 'pub-partner');
    } finally {
        zapiOrchestrator.sendS89Direct = origSendS89;
        communicationService.prepareS89Message = origPrepare;
    }
});

test('ReplacementOrchestrator - higiene Z-API remove termos técnicos/código e alerta de exclusão envia botões Sim/Não para CS + SRVM + Admin', async () => {
    assert.equal(sanitizeHumanReason('Publicador removido do sistema externo (soft-delete ext-sync)'), 'Publicador excluído ou inativado no cadastro');
    assert.doesNotMatch(sanitizeHumanReason('Parte PROPOSTA via Auto-Healing'), /PROPOSTA|Auto-Healing/);
    assert.equal(isExcludedPublisherReassignment('Publicador excluído do cadastro', null, false), true);
    assert.equal(isExcludedPublisherReassignment('Substituição autorizada por Israel Vieira após exclusão', null, false), false);
    assert.equal(isLeadershipAuthorizedReassignment('Substituição autorizada por Marcos Rogerio Oliveira após exclusão do cadastro'), true);
    assert.equal(isLeadershipAuthorizedReassignment('Recusado pelo portal'), false);

    const origGetAdminPhones = zapiOrchestrator.getAdminPhones;
    const origSendButtons = zapiOrchestrator.sendButtonActionsDirect;
    const origSendText = zapiOrchestrator.sendTextDirect;
    const origLogDispatch = zapiOrchestrator.logDispatch;

    const sentButtons: Array<{ phone: string; message: string; buttons: Array<{ id: string; label: string }> }> = [];
    const sentTexts: Array<{ phone: string; message: string }> = [];
    const loggedTypes: string[] = [];

    zapiOrchestrator.getAdminPhones = async () => ['27999990000'];
    zapiOrchestrator.sendButtonActionsDirect = async (phone, message, buttonActions) => {
        sentButtons.push({ phone, message, buttons: buttonActions.map(b => ({ id: b.id, label: b.label })) });
        return { success: true, messageId: 'btn-ok' };
    };
    zapiOrchestrator.sendTextDirect = async (phone, message) => {
        sentTexts.push({ phone, message });
        return { success: true, messageId: 'txt-ok' };
    };
    zapiOrchestrator.logDispatch = async (_partId, dispatchType) => {
        loggedTypes.push(String(dispatchType));
    };

    try {
        const srvm = makePub('pub-srvm', 'Edmardo', '27999990011', 'Superintendente da Reunião Vida e Ministério');
        const ajd = makePub('pub-aj', 'Eliezer', '27999990012', 'Ajudante do Superintendente da Reunião Vida e Ministério');
        const cca = makePub('pub-cca', 'Israel', '27999990013', 'Coordenador do Corpo de Anciãos');
        const sec = makePub('pub-sec', 'Marcos', '27999990014', 'Secretário');
        const ss = makePub('pub-ss', 'Domingos', '27999990015', 'Superintendente de Serviço');
        const regular = makePub('pub-reg', 'Irmão Comum', '27999990099', 'Ancião');
        const part = makePart({ id: 'part-vinicius', weekId: '2026-12-21', date: '2026-12-21', tipoParte: 'Iniciando Conversas (Ajudante)', tituloParte: '4. Iniciando conversas - Ajudante' });

        // C.1 Exclusão: botões (3 opções) SOMENTE para SEC + SRVM + Admin; ciência sem botões para CCA + SS + Aj. SRVM
        const res = await replacementOrchestratorService.requestDecisionForExcludedPublisher(
            part,
            'Vinicius Pessanha',
            [srvm, ajd, cca, sec, ss, regular],
            { skipIdempotencyCheck: true, changedBy: 'Marcos Rogério Oliveira', changedAtIso: '2026-12-06T22:22:00Z' }
        );

        assert.equal(res.sentCount, 6);
        assert.deepEqual(
            sentButtons.map(s => s.phone).sort(),
            ['27999990000', '27999990011', '27999990014'],
            'Botões devem ir SOMENTE para SEC + SRVM + Admin'
        );
        assert.deepEqual(
            sentTexts.map(s => s.phone).sort(),
            ['27999990012', '27999990013', '27999990015'],
            'CCA, SS e Ajudante SRVM devem receber apenas ciência em texto puro (sem botões), nunca publicador comum'
        );
        assert.deepEqual(
            sentButtons[0].buttons.map(b => b.id),
            [
                'TROCAR_EXCLUIDO_SIM:part-vinicius',
                'TROCAR_EXCLUIDO_NAO:part-vinicius',
                'TROCAR_EXCLUIDO_MANTER:part-vinicius',
            ]
        );
        assert.match(sentButtons[0].message, /Marcos Rogério Oliveira/);
        assert.match(sentTexts[0].message, /Marcos Rogério Oliveira/);
        assert.match(sentButtons[0].message, /📍 \*Origem:\*/);
        assert.match(sentTexts[0].message, /📍 \*Origem:\*/);
        assert.match(sentButtons.find(s => s.phone === '27999990000')!.message, /Visão Admin/);
        assert.doesNotMatch(sentButtons[0].message, /soft-delete|ext-sync|Auto-Healing|PROPOSTA|DESIGNADA/i);
        assert.ok(loggedTypes.includes('ALERTA_EXCLUSAO_DECISAO'));
        assert.ok(loggedTypes.includes('ALERTA_EXCLUSAO_CIENCIA'));

        // C.2 Privilégio com incidentId determinístico (Modelo 1): botões carregam `:incidentId` e logDispatch recebe `incidentId`
        sentButtons.length = 0;
        sentTexts.length = 0;
        const loggedIncidents: Array<string | null | undefined> = [];
        zapiOrchestrator.logDispatch = async (_partId, dispatchType, _phone, _status, _msgId, _pubId, incidentId) => {
            loggedTypes.push(String(dispatchType));
            loggedIncidents.push(incidentId);
        };
        const partPriv = makePart({
            id: 'part-carlos',
            weekId: '2026-12-28',
            date: '2026-12-28',
            tipoParte: 'Leitor EBC',
            tituloParte: 'Leitor do Estudo Bíblico',
            reassignmentIncidentId: '11111111-2222-4333-8444-555555555555',
        });
        const resPriv = await replacementOrchestratorService.requestLeadershipDecision(
            partPriv,
            'Carlos Ramos',
            [srvm, ajd, cca, sec, ss, regular],
            {
                kind: 'privilege',
                reasonDetail: 'Sem privilégio de Leitor do EBC',
                changedBy: 'Israel Vieira',
                changedAtIso: '2026-11-10T01:04:00Z',
                skipIdempotencyCheck: true,
            }
        );
        assert.equal(resPriv.sentCount, 6);
        assert.deepEqual(sentButtons.map(s => s.phone).sort(), ['27999990000', '27999990011', '27999990014']);
        assert.deepEqual(sentTexts.map(s => s.phone).sort(), ['27999990012', '27999990013', '27999990015']);
        assert.deepEqual(
            sentButtons[0].buttons.map(b => b.id),
            [
                'TROCAR_PRIVILEGIO_SIM:part-carlos:11111111-2222-4333-8444-555555555555',
                'TROCAR_PRIVILEGIO_NAO:part-carlos:11111111-2222-4333-8444-555555555555',
                'TROCAR_PRIVILEGIO_MANTER:part-carlos:11111111-2222-4333-8444-555555555555',
            ]
        );
        assert.equal(loggedIncidents.length, 6);
        assert.ok(loggedIncidents.every(id => id === '11111111-2222-4333-8444-555555555555'));
        assert.match(sentButtons[0].message, /Israel Vieira/);
        assert.match(sentButtons.find(s => s.phone === '27999990000')!.message, /incidente `11111111`/);

        // Predicados estruturados (Modelo 1) prevalecem sobre texto livre
        assert.equal(isLeadershipAuthorizedReassignment('texto qualquer', 'auto_swap_approved'), true);
        assert.equal(isLeadershipAuthorizedReassignment('Substituição autorizada por X', 'open'), false);
        assert.equal(isExcludedPublisherReassignment('texto qualquer', null, false, 'removed', 'open'), true);
        assert.equal(isExcludedPublisherReassignment('Publicador excluído', null, false, 'removed', 'auto_swap_approved'), false);
        assert.equal(isExcludedPublisherReassignment('Publicador excluído', null, false, 'privilege', 'open'), false);
        assert.equal(isHeldForManualLeadershipDecision('texto qualquer', 'manual_decision'), true);
        assert.equal(isHeldForManualLeadershipDecision('Decisão manual escolhida', 'open'), false);
    } finally {
        zapiOrchestrator.getAdminPhones = origGetAdminPhones;
        zapiOrchestrator.sendButtonActionsDirect = origSendButtons;
        zapiOrchestrator.sendTextDirect = origSendText;
        zapiOrchestrator.logDispatch = origLogDispatch;
    }
});

test('ReplacementOrchestrator - executeHumanFallbackAlert envia todos os 5 W\'s ao Admin', async () => {
    const origGetAdminPhones = zapiOrchestrator.getAdminPhones;
    const origSendText = zapiOrchestrator.sendTextDirect;
    const origLogDispatch = zapiOrchestrator.logDispatch;
    const sent: Array<{ phone: string; text: string }> = [];

    zapiOrchestrator.getAdminPhones = async () => ['27999990000'];
    zapiOrchestrator.sendTextDirect = async (phone: string, text: string) => {
        sent.push({ phone, text });
        return { success: true, messageId: 'fb-5w' };
    };
    zapiOrchestrator.logDispatch = async () => {};

    try {
        const part = makePart({
            id: 'part-fallback-5w',
            weekId: '2026-12-14',
            weekDisplay: '14-20 de Dezembro',
            date: '2026-12-14',
            tipoParte: 'Presidente',
            tituloParte: 'Presidente',
            funcao: 'Titular',
            resolvedPublisherId: undefined,
            resolvedPublisherName: '',
            rawPublisherName: '',
            substitutedPublisherName: 'Marcos Santos',
            hadRefusal: true,
            reassignmentReason: '❌ Não poderei',
            reassignmentMarkedAt: '2026-12-09T11:08:10Z',
        });

        await replacementOrchestratorService.executeHumanFallbackAlert('part-fallback-5w', [part], []);

        assert.equal(sent.length, 1);
        assert.match(sent[0].text, /Substituição Manual Necessária/);
        assert.match(sent[0].text, /\*O quê\*:/);
        assert.match(sent[0].text, /\*Quem saiu\*:\s*Marcos Santos/);
        assert.match(sent[0].text, /\*Quando\*:/);
        assert.match(sent[0].text, /\*Por quê\*:/);
        assert.match(sent[0].text, /\*Onde\/Como\*:/);
    } finally {
        zapiOrchestrator.getAdminPhones = origGetAdminPhones;
        zapiOrchestrator.sendTextDirect = origSendText;
        zapiOrchestrator.logDispatch = origLogDispatch;
    }
});

test('ReplacementOrchestrator - shouldNotifyOldPublisherOnAutoReassign evita 2a mensagem apos recusa e protege inativos', () => {
    assert.equal(shouldNotifyOldPublisherOnAutoReassign(true, { isServing: true }), false);
    assert.equal(shouldNotifyOldPublisherOnAutoReassign(true, null), false);
    assert.equal(shouldNotifyOldPublisherOnAutoReassign(false, { isServing: false }), false);
    assert.equal(shouldNotifyOldPublisherOnAutoReassign(false, { isServing: true }), true);
    assert.equal(shouldNotifyOldPublisherOnAutoReassign(null, undefined), true);
});

test('ReplacementOrchestrator - executeNotificationPipeline usa fluxo simplificado (1 botao URL + dica da aba e sem resumo extra) em parte individual', async () => {
    const origSendS89 = zapiOrchestrator.sendS89Direct;
    const origSendImg = zapiOrchestrator.sendImageDirect;
    const origSendButtons = zapiOrchestrator.sendButtonActionsDirect;
    const origLogDispatch = zapiOrchestrator.logDispatch;
    const origHasBeen = zapiOrchestrator.hasBeenDispatched;
    const origSummary = zapiOrchestrator.dispatchUpcomingAssignmentsSummary;
    const origPrepare = communicationService.prepareS89Message;
    const origGetConfig = zapiSimplifiedDispatchService.getExternalAppConfig;

    let classicCalls = 0;
    let summaryCalls = 0;
    let imgCalls = 0;
    const buttonPayloads: Array<{ message: string; buttons: Parameters<typeof zapiOrchestrator.sendButtonActionsDirect>[2] }> = [];

    zapiOrchestrator.sendS89Direct = async () => {
        classicCalls++;
        return { success: true, messageId: 'classic-should-not-run' };
    };
    zapiOrchestrator.sendImageDirect = async () => {
        imgCalls++;
        return { success: true, messageId: 'img-simp-1' };
    };
    zapiOrchestrator.sendButtonActionsDirect = async (_phone: string, message: string, buttons: any) => {
        buttonPayloads.push({ message, buttons });
        return { success: true, messageId: 'btn-simp-1' };
    };
    zapiOrchestrator.logDispatch = async () => {};
    zapiOrchestrator.hasBeenDispatched = async () => false;
    zapiOrchestrator.dispatchUpcomingAssignmentsSummary = async () => {
        summaryCalls++;
        return { success: true, skipped: false };
    };
    communicationService.prepareS89Message = async () => ({ content: 'Ola irmao, segue sua designacao.', availabilityUrl: '' } as any);
    zapiSimplifiedDispatchService.getExternalAppConfig = async () => ({
        buttonText: 'Abrir Aplicativo',
        url: 'https://rvm-designacoes-antigravity.vercel.app/api/open-app'
    });

    try {
        const newPub = makePub('pub-new', 'Substituto Joias', '27999990002');
        const part = makePart({
            id: 'part-joias-sub',
            section: 'Tesouros da Palavra de Deus',
            tipoParte: 'Joias Espirituais',
            tituloParte: '2. Joias espirituais',
            modalidade: 'Discurso de Ensino',
            funcao: 'Titular',
            resolvedPublisherId: 'pub-new',
            resolvedPublisherName: 'Substituto Joias',
            rawPublisherName: 'Substituto Joias'
        });

        const report = await replacementOrchestratorService.executeNotificationPipeline(
            part,
            'Anterior Joias',
            [newPub],
            [part],
            { notifyOld: false, notifyNew: true, notifyPartner: false },
            async () => 'base64-png-joias'
        );

        assert.equal(report.newAttempted, true);
        assert.equal(report.newNotified, true);
        assert.equal(classicCalls, 0, 'Parte individual 1-titular nao deve usar fluxo classico');
        assert.equal(imgCalls, 1, 'Deve enviar imagem S-89');
        assert.equal(summaryCalls, 0, 'Fluxo simplificado nao deve disparar resumo extra');
        assert.equal(buttonPayloads.length, 1);
        const [buttonPayload] = buttonPayloads;
        assert.ok(buttonPayload, 'Deve enviar mensagem com 1 botao URL');
        assert.equal(buttonPayload.buttons.length, 1);
        assert.equal(buttonPayload.buttons[0].type, 'URL');
        assert.match(buttonPayload.message, /aba \*Designações\*/);
    } finally {
        zapiOrchestrator.sendS89Direct = origSendS89;
        zapiOrchestrator.sendImageDirect = origSendImg;
        zapiOrchestrator.sendButtonActionsDirect = origSendButtons;
        zapiOrchestrator.logDispatch = origLogDispatch;
        zapiOrchestrator.hasBeenDispatched = origHasBeen;
        zapiOrchestrator.dispatchUpcomingAssignmentsSummary = origSummary;
        communicationService.prepareS89Message = origPrepare;
        zapiSimplifiedDispatchService.getExternalAppConfig = origGetConfig;
    }
});


test('automatic exchange adds proximity to the existing leadership message, never to the manual flow', async () => {
    const origGetAdminPhones = zapiOrchestrator.getAdminPhones;
    const origSendTextDirect = zapiOrchestrator.sendTextDirect;
    const sent: Array<{ phone: string; text: string }> = [];
    zapiOrchestrator.getAdminPhones = async () => ['27999990000'];
    zapiOrchestrator.sendTextDirect = async (phone, text) => {
        sent.push({ phone, text });
        return { success: true, messageId: 'ok' };
    };
    try {
        const srvm = makePub('srvm', 'SRVM Teste', '27999990011', 'Superintendente da Reunião Vida e Ministério');
        const ajd = makePub('ajd', 'Ajudante Teste', '27999990012', 'Ajudante do Superintendente da Reunião Vida e Ministério');
        const cs = makePub('cs', 'CS Teste', '27999990013', 'Coordenador do Corpo de Anciãos');
        const target = makePart({});
        const proximity = {
            partId: target.id,
            occurrences: [{ date: '2026-12-07', tipoParte: 'Iniciando Conversas', status: 'PROPOSTA' as const }]
        };
        await replacementOrchestratorService.alertLeadershipAboutReplacement(
            target, 'Anterior', 'Novo', [srvm, ajd, cs], false, undefined, undefined, undefined, proximity,
        );
        assert.deepEqual(sent.map(m => m.phone).sort(), ['27999990000', '27999990011', '27999990012']);
        for (const m of sent) {
            assert.match(m.text, /Proximidade no rodízio/);
            assert.match(m.text, /Iniciando Conversas.*07\/12\/2026.*proposta/);
        }
        sent.length = 0;
        await replacementOrchestratorService.alertLeadershipAboutReplacement(
            target, 'Anterior', 'Novo', [srvm, ajd, cs], true, undefined, undefined, undefined, proximity,
        );
        assert.equal(sent.length, 3);
        assert.ok(sent.every(m => !m.text.includes('Proximidade no rodízio')));
    } finally {
        zapiOrchestrator.getAdminPhones = origGetAdminPhones;
        zapiOrchestrator.sendTextDirect = origSendTextDirect;
    }
});

test('delivery report rejects partial and missing notifications even if the replacement is persisted',()=>{
 const complete:NotificationDeliveryReport={oldAttempted:false,oldNotified:false,newAttempted:true,newNotified:true,partnerAttempted:true,partnerNotified:true,errors:[]};
 assert.equal(replacementDeliveryComplete(complete),true);
 assert.equal(replacementDeliveryComplete({...complete,newNotified:false}),false);
 assert.equal(replacementDeliveryComplete({...complete,partnerNotified:false}),false);
 assert.equal(replacementDeliveryComplete({...complete,errors:['partial']}),false);
});
