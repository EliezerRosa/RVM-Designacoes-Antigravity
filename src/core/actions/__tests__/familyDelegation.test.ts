import test from 'node:test';
import assert from 'node:assert/strict';
import {
    DELEGABLE_SELF_ACTION_IDS,
    evaluateActionAccess,
    runDirectoryListFamilyDelegations,
    runSelfConfirmOrRefuseAssignment,
    runSelfGetFamilyContext,
    runSelfQueryMyAssignments,
    runSelfRequestFsmRoleInversion,
    runSelfRespondFsmRoleInversion,
    runSelfSetFamilyDelegation,
    type ActionActorContext,
} from '../index';
import type { FamilyContextData, FamilyDelegationInput, SecretariatDataSource } from '../../secretariat';
import type { AssignmentBoardRow, LifecycleDataSource } from '../../lifecycle';
import { resolveBellNotificationOriginLabel } from '../../../utils/notificationOrigin';
import { humanizeRefusalChannel } from '../../../services/refusalMemoryService';

function makeActor(overrides: Partial<ActionActorContext> = {}): ActionActorContext {
    return {
        isAdmin: false,
        actorPublisherId: 'pub-delegate',
        capabilities: new Set(['governance.ui.mobile', 'governance.ui.conversa', 'governance.ui.desktop_suite']),
        delegatedPublisherIds: new Set(['pub-spouse']),
        ...overrides,
    };
}

function makeSecretariatDeps(overrides: Partial<SecretariatDataSource> = {}): SecretariatDataSource {
    const sampleCtx: FamilyContextData = {
        actorPublisherId: 'pub-delegate',
        targetPublisherId: 'pub-delegate',
        delegators: [
            {
                id: 'fd-1',
                delegatorPublisherId: 'pub-spouse',
                delegatorName: 'Clara Ficticia',
                canConfirmAssignments: true,
                canSubmitReport: true,
                canRegisterAbsence: true,
                isActive: true,
                notes: null,
                updatedAt: '2026-12-22T12:00:00Z',
            },
        ],
        delegates: [],
        suggestions: [
            { publisherId: 'pub-spouse', publisherName: 'Clara Ficticia', relationship: 'spouse' },
        ],
    };

    return {
        upsertAbsenceRpc: async () => { throw new Error('unused'); },
        deleteAbsenceRpc: async () => { throw new Error('unused'); },
        recordAttendanceRpc: async () => { throw new Error('unused'); },
        getS88SummaryRpc: async () => [],
        submitS4ReportRpc: async () => { throw new Error('unused'); },
        listMissingReportsRpc: async () => { throw new Error('unused'); },
        closeMonthRpc: async () => { throw new Error('unused'); },
        upsertEmergencyContactRpc: async () => { throw new Error('unused'); },
        setFamilyDelegationRpc: async (input: FamilyDelegationInput) => ({
            id: 'fd-saved',
            delegatorPublisherId: input.delegatorPublisherId,
            delegatePublisherId: input.delegatePublisherId,
            isActive: input.isActive ?? true,
        }),
        listFamilyContextRpc: async () => sampleCtx,
        setNotificationRecipientRpc: async () => { throw new Error('unused'); },
        recordFormInstanceRpc: async () => { throw new Error('unused'); },
        listMonthReportsRpc: async () => { throw new Error('unused'); },
        getS21CardRpc: async () => { throw new Error('unused'); },
        getS10AnalysisRpc: async () => { throw new Error('unused'); },
        getCoVisitPackageRpc: async () => { throw new Error('unused'); },
        queueMissingRemindersRpc: async () => { throw new Error('unused'); },
        ...overrides,
    };
}

test('Onda D0: self.getFamilyContext e directory.listFamilyDelegations respeitam V-7 fail-closed', async () => {
    const delegate = makeActor();
    const deps = makeSecretariatDeps();

    const selfRes = await runSelfGetFamilyContext({}, delegate, { shell: 'mobile' }, deps);
    assert.equal(selfRes.ok, true);
    assert.equal(selfRes.data?.delegators.length, 1);
    assert.equal(selfRes.data?.delegators[0].delegatorPublisherId, 'pub-spouse');

    // Publicador sem congregation.admin não acessa directory.listFamilyDelegations
    const denied = await runDirectoryListFamilyDelegations(
        { targetPublisherId: 'pub-other' },
        delegate,
        { shell: 'desktop_suite' },
        deps
    );
    assert.equal(denied.ok, false);
    assert.equal(denied.deniedAtLevel, 'capability');

    // Secretário com congregation.admin acessa normalmente
    const secretary = makeActor({
        capabilities: new Set(['governance.ui.desktop_suite', 'congregation.admin']),
    });
    const allowed = await runDirectoryListFamilyDelegations(
        { targetPublisherId: 'pub-other' },
        secretary,
        { shell: 'desktop_suite' },
        deps
    );
    assert.equal(allowed.ok, true);
});

test('Onda D0: self.setFamilyDelegation exige confirmação, trava delegator no próprio usuário e preserva booleans explícitos', async () => {
    const actor = makeActor({ actorPublisherId: 'pub-self' });
    let captured: FamilyDelegationInput | null = null;
    const deps = makeSecretariatDeps({
        setFamilyDelegationRpc: async (input) => {
            captured = input;
            return {
                id: 'fd-1',
                delegatorPublisherId: input.delegatorPublisherId,
                delegatePublisherId: input.delegatePublisherId,
                isActive: input.isActive ?? true,
            };
        },
    });

    // Sem confirmação → bloqueado
    const unconfirmed = await runSelfSetFamilyDelegation(
        {
            delegatePublisherId: 'pub-spouse',
            canConfirmAssignments: true,
            canSubmitReport: false,
            canRegisterAbsence: true,
            isActive: true,
        },
        actor,
        { shell: 'mobile', confirmed: false },
        deps
    );
    assert.equal(unconfirmed.ok, false);
    assert.equal(unconfirmed.deniedAtLevel, 'confirmation');

    // Tentando configurar delegação de terceiro → bloqueado em scope
    const foreign = await runSelfSetFamilyDelegation(
        {
            delegatorPublisherId: 'pub-other',
            delegatePublisherId: 'pub-spouse',
            canConfirmAssignments: true,
            canSubmitReport: false,
            canRegisterAbsence: false,
            isActive: true,
        },
        actor,
        { shell: 'mobile', confirmed: true },
        deps
    );
    assert.equal(foreign.ok, false);
    assert.equal(foreign.deniedAtLevel, 'scope');

    // Próprio titular confirmado → sucesso com boolean false preservado
    const ok = await runSelfSetFamilyDelegation(
        {
            delegatePublisherId: 'pub-spouse',
            canConfirmAssignments: true,
            canSubmitReport: false,
            canRegisterAbsence: true,
            isActive: true,
        },
        actor,
        { shell: 'mobile', confirmed: true },
        deps
    );
    assert.equal(ok.ok, true);
    assert.equal(captured!.delegatorPublisherId, 'pub-self');
    assert.equal(captured!.canSubmitReport, false);
});

test('Onda D1: delegado ativo consulta e confirma/recusa designação do familiar, mas terceiros e inversão FSM (Decisão A2) são bloqueados', async () => {
    const delegate = makeActor({
        actorPublisherId: 'pub-delegate',
        delegatedPublisherIds: new Set(['pub-spouse']),
    });

    let queriedTarget: string | null | undefined;
    const lifecycleDeps: LifecycleDataSource = {
        getWeekBoard: async () => { throw new Error('unused'); },
        listMyUpcomingParts: async (targetId) => {
            queriedTarget = targetId;
            return [{ id: 'part-1', publisher_id: 'pub-spouse' } as unknown as AssignmentBoardRow];
        },
        explainPart: async () => { throw new Error('unused'); },
        recordExplanation: async () => { throw new Error('unused'); },
        getRotationAuditMatrix: async () => { throw new Error('unused'); },
        getWeekProgramSheet: async () => { throw new Error('unused'); },
        reassignMidweekPart: async () => { throw new Error('unused'); },
        setReassignmentFlag: async () => { throw new Error('unused'); },
    };

    // Consulta designações do familiar delegado → permitido e repassa targetPublisherId
    const qOk = await runSelfQueryMyAssignments(
        { publisherId: 'pub-spouse' },
        delegate,
        { shell: 'mobile' },
        lifecycleDeps
    );
    assert.equal(qOk.ok, true);
    assert.equal(queriedTarget, 'pub-spouse');
    assert.equal(qOk.data?.length, 1);

    // Consulta de terceiro não-delegado → bloqueado (scope)
    const qDenied = await runSelfQueryMyAssignments(
        { publisherId: 'pub-stranger' },
        delegate,
        { shell: 'mobile' },
        lifecycleDeps
    );
    assert.equal(qDenied.ok, false);
    assert.equal(qDenied.deniedAtLevel, 'scope');

    // Confirmação/recusa em nome do familiar delegado → permitido com confirmação
    let submittedTarget: string | null | undefined;
    const confirmRes = await runSelfConfirmOrRefuseAssignment(
        {
            partId: 'part-1',
            publisherId: 'pub-spouse',
            response: 'refused',
            reason: 'Viagem',
        },
        delegate,
        { shell: 'mobile', confirmed: true },
        {
            submitConfirmationResponse: async (p) => {
                submittedTarget = p.publisherId;
                return { success: true, is_family_delegate: true, retained_for_leadership: true };
            },
        }
    );
    assert.equal(confirmRes.ok, true);
    assert.equal(submittedTarget, 'pub-spouse');
    assert.equal(confirmRes.data?.retained_for_leadership, true);

    // Decisão A2: inversão bilateral FSM NUNCA é delegável
    assert.equal(DELEGABLE_SELF_ACTION_IDS.has('self.requestFsmRoleInversion'), false);
    assert.equal(DELEGABLE_SELF_ACTION_IDS.has('self.respondFsmRoleInversion'), false);

    const fsmReqDenied = await runSelfRequestFsmRoleInversion(
        { partId: 'part-1' },
        delegate,
        { shell: 'mobile', confirmed: true, target: { targetPublisherId: 'pub-spouse' } }
    );
    assert.equal(fsmReqDenied.ok, false);
    assert.equal(fsmReqDenied.deniedAtLevel, 'scope');

    const fsmRespDenied = await runSelfRespondFsmRoleInversion(
        { requestId: 'req-1', decision: 'accept' },
        delegate,
        { shell: 'mobile', confirmed: true, target: { targetPublisherId: 'pub-spouse' } }
    );
    assert.equal(fsmRespDenied.ok, false);
    assert.equal(fsmRespDenied.deniedAtLevel, 'scope');

    // Verifica evaluateActionAccess direto para S-4 e ausência delegadas
    assert.equal(
        evaluateActionAccess('report.submitS4', delegate, {
            shell: 'mobile',
            target: { targetPublisherId: 'pub-spouse' },
        }).allowed,
        true
    );
    assert.equal(
        evaluateActionAccess('absence.upsert', delegate, {
            shell: 'mobile',
            target: { targetPublisherId: 'pub-spouse' },
        }).allowed,
        true
    );
});

test('Origem blindada reconhece source family_delegate nos banners e memória de recusa', () => {
    assert.equal(resolveBellNotificationOriginLabel('family_delegate'), 'App-Nosso (Delegação Familiar)');
    assert.equal(humanizeRefusalChannel('family_delegate'), 'App-Nosso (Delegação Familiar)');
});
