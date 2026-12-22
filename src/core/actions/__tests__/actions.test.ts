import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CanonicalCapabilityKey } from '../../../contracts/canonicalPublisherContract';
import {
    canEnterUiShell,
    evaluateActionAccess,
    executeAtomicAction,
    getVisibleActionsForShell,
    getVisibleDesktopSuiteModules,
    getVisibleUiShells,
    runAssignmentGetWeekBoard,
    runCongregationUpdateSettings,
    runDirectoryUpsertFieldGroup,
    runDirectorySetPublisherTags,
    runGovernanceSetUiAccess,
    type ActionActorContext,
} from '../index';

function makeActor(overrides: Partial<ActionActorContext> = {}): ActionActorContext {
    return {
        isAdmin: false,
        actorPublisherId: 'pub-10',
        actorCongregationId: 'cong-1',
        actorFieldGroupId: 'grp-1',
        capabilities: new Set<CanonicalCapabilityKey>(),
        ...overrides,
    };
}

describe('Onda 0 — Portão Único de Micro-Funções Atômicas DAV & Concessão em 2 Níveis (V-7)', () => {
    it('Nível 1: bloqueia entrada em TODAS as UIs (inclusive UI 4) sem concessão explícita governance.ui.*', () => {
        // Ancião com capabilities congregacionais ricas, mas SEM concessão governance.ui.* do Admin Técnico
        const ccaWithoutUiGate = makeActor({
            capabilities: new Set<CanonicalCapabilityKey>([
                'congregation.admin',
                'congregation.view_all',
                'congregation.update_privileges',
                'schedules.midweek.manage',
                'reports.field_service.enter',
            ]),
        });

        assert.deepEqual(getVisibleUiShells(ccaWithoutUiGate), []);
        assert.equal(canEnterUiShell(ccaWithoutUiGate, 'classic_rvm').allowed, false);
        assert.equal(canEnterUiShell(ccaWithoutUiGate, 'conversa').allowed, false);
        assert.equal(canEnterUiShell(ccaWithoutUiGate, 'mobile').allowed, false);
        assert.equal(canEnterUiShell(ccaWithoutUiGate, 'desktop_suite').allowed, false);
        assert.equal(canEnterUiShell(ccaWithoutUiGate, 'desktop_suite').deniedAtLevel, 'ui_gate');
        assert.deepEqual(getVisibleActionsForShell(ccaWithoutUiGate, 'desktop_suite'), []);
        assert.deepEqual(getVisibleDesktopSuiteModules(ccaWithoutUiGate), []);
    });

    it('Nível 1 + Nível 2: após Admin Técnico conceder governance.ui.desktop_suite, UI 4 filtra módulos e ações pelas capabilities internas', () => {
        const srvmWithUi4 = makeActor({
            capabilities: new Set<CanonicalCapabilityKey>([
                'governance.ui.desktop_suite',
                'schedules.view',
                'schedules.midweek.manage',
                'congregation.view_all',
                'congregation.update_privileges',
            ]),
        });

        assert.deepEqual(getVisibleUiShells(srvmWithUi4), ['desktop_suite']);
        assert.equal(canEnterUiShell(srvmWithUi4, 'classic_rvm').allowed, false);
        assert.equal(canEnterUiShell(srvmWithUi4, 'desktop_suite').allowed, true);

        const modules = getVisibleDesktopSuiteModules(srvmWithUi4);
        assert.ok(modules.includes('home'));
        assert.ok(modules.includes('midweek'));
        assert.ok(modules.includes('publishers'));
        assert.equal(modules.includes('reports'), false);

        // Pode atualizar privilégios (tem congregation.update_privileges), mas NÃO pode conceder UI access (governance.permissions)
        assert.equal(
            evaluateActionAccess('directory.setPrivileges', srvmWithUi4, { shell: 'desktop_suite' }).allowed,
            true
        );
        assert.equal(
            evaluateActionAccess('governance.setUiAccess', srvmWithUi4, { shell: 'desktop_suite' }).allowed,
            false
        );
    });

    it('Escopo fail-closed: self_only bloqueia outro publicador; group_only bloqueia outro grupo; congregação bloqueia outra congregação', () => {
        const groupOverseer = makeActor({
            actorPublisherId: 'pub-sg',
            actorCongregationId: 'cong-1',
            actorFieldGroupId: 'grp-A',
            capabilities: new Set<CanonicalCapabilityKey>([
                'governance.ui.mobile',
                'reports.group.enter',
            ]),
        });

        // self_only sobre si mesmo = permitido; sobre outro = bloqueado
        assert.equal(
            evaluateActionAccess('self.registerAbsence', groupOverseer, {
                shell: 'mobile',
                target: { targetPublisherId: 'pub-sg' },
            }).allowed,
            true
        );
        const otherSelf = evaluateActionAccess('self.registerAbsence', groupOverseer, {
            shell: 'mobile',
            target: { targetPublisherId: 'pub-outro' },
        });
        assert.equal(otherSelf.allowed, false);
        assert.equal(otherSelf.deniedAtLevel, 'scope');

        // group_only sobre mesmo grupo = permitido; sobre outro grupo = bloqueado
        assert.equal(
            evaluateActionAccess('reports.enterGroup', groupOverseer, {
                shell: 'mobile',
                target: { targetFieldGroupId: 'grp-A', targetCongregationId: 'cong-1' },
            }).allowed,
            true
        );
        const otherGroup = evaluateActionAccess('reports.enterGroup', groupOverseer, {
            shell: 'mobile',
            target: { targetFieldGroupId: 'grp-B', targetCongregationId: 'cong-1' },
        });
        assert.equal(otherGroup.allowed, false);
        assert.equal(otherGroup.deniedAtLevel, 'scope');

        // Outra congregação = sempre bloqueado
        const otherCong = evaluateActionAccess('reports.enterGroup', groupOverseer, {
            shell: 'mobile',
            target: { targetFieldGroupId: 'grp-A', targetCongregationId: 'cong-2' },
        });
        assert.equal(otherCong.allowed, false);
        assert.equal(otherCong.deniedAtLevel, 'scope');
    });

    it('Dispatcher exige confirmed=true em comandos com requiresConfirmation e impede execução não confirmada', async () => {
        let handlerExecuted = false;
        const admin = makeActor({ isAdmin: true });

        const unconfirmed = await executeAtomicAction(
            'directory.setFieldGroup',
            { publisherId: 'pub-2', fieldGroupName: 'Grupo 1' },
            admin,
            async () => {
                handlerExecuted = true;
                return { ok: true };
            },
            { shell: 'conversa', confirmed: false }
        );
        assert.equal(unconfirmed.ok, false);
        assert.equal(unconfirmed.deniedAtLevel, 'confirmation');
        assert.equal(handlerExecuted, false);

        const confirmed = await executeAtomicAction(
            'directory.setFieldGroup',
            { publisherId: 'pub-2', fieldGroupName: 'Grupo 1' },
            admin,
            async () => {
                handlerExecuted = true;
                return { ok: true, data: { updated: true } };
            },
            { shell: 'conversa', confirmed: true }
        );
        assert.equal(confirmed.ok, true);
        assert.equal(handlerExecuted, true);
    });

    it('runGovernanceSetUiAccess bloqueia não-admin mesmo com congregation.admin e executa para Admin Técnico confirmado', async () => {
        const cca = makeActor({
            capabilities: new Set<CanonicalCapabilityKey>(['congregation.admin', 'governance.ui.conversa']),
        });
        const denied = await runGovernanceSetUiAccess(
            { publisherId: 'pub-2', shell: 'desktop_suite', grant: true },
            cca,
            { shell: 'conversa', confirmed: true },
            {
                setUiAccess: async () => {
                    throw new Error('Não deveria ser chamado');
                },
                listUiAccess: async () => [],
            }
        );
        assert.equal(denied.ok, false);
        assert.equal(denied.deniedAtLevel, 'capability');

        const admin = makeActor({ isAdmin: true });
        let capturedCap = '';
        const okRes = await runGovernanceSetUiAccess(
            { publisherId: 'pub-2', shell: 'desktop_suite', grant: true },
            admin,
            { shell: 'conversa', confirmed: true },
            {
                setUiAccess: async (_pubId, cap, grant) => {
                    capturedCap = cap;
                    return {
                        publisherId: 'pub-2',
                        publisherName: 'Irmão Teste',
                        uiCapability: cap,
                        granted: grant,
                        updatedAt: '2026-11-29T16:00:00Z',
                    };
                },
                listUiAccess: async () => [],
            }
        );
        assert.equal(okRes.ok, true);
        assert.equal(capturedCap, 'governance.ui.desktop_suite');
    });

    it('runAssignmentGetWeekBoard encapsula retorno em { ok: true, data } para UI 2/3/4', async () => {
        const admin = makeActor({ isAdmin: true });
        const res = await runAssignmentGetWeekBoard(
            { weekId: '2026-12-07' },
            admin,
            { shell: 'desktop_suite' },
            {
                getWeekBoard: async () => ({
                    weekId: '2026-12-07',
                    scope: 'congregation',
                    total: 0,
                    counts: {},
                    rows: [],
                }),
                explainPart: async () => {
                    throw new Error('not used');
                },
                recordExplanation: async () => {
                    throw new Error('not used');
                },
                getRotationAuditMatrix: async () => {
                    throw new Error('not used');
                },
                getWeekProgramSheet: async () => {
                    throw new Error('not used');
                },
                reassignMidweekPart: async () => {
                    throw new Error('not used');
                },
                setReassignmentFlag: async () => {
                    throw new Error('not used');
                },
            }
        );
        assert.equal(res.ok, true);
        assert.equal(res.data?.weekId, '2026-12-07');
    });

    it('Fase 1 DAVs (configurações, grupos e tags) exigem congregation.admin e confirmação explícita', async () => {
        const viewer = makeActor({
            capabilities: new Set<CanonicalCapabilityKey>(['governance.ui.desktop_suite', 'congregation.view_all']),
        });
        const deniedSettings = await runCongregationUpdateSettings(
            {
                name: 'Congregação Teste',
                midweekDow: 4,
                midweekTime: '19:30',
                weekendDow: 7,
                weekendTime: '18:00',
                schoolSize: 1,
            },
            viewer,
            { shell: 'desktop_suite', confirmed: true }
        );
        assert.equal(deniedSettings.ok, false);
        assert.equal(deniedSettings.deniedAtLevel, 'capability');

        const admin = makeActor({ isAdmin: true });
        const unconfirmedGroup = await runDirectoryUpsertFieldGroup(
            { groupNumber: 8, name: 'Grupo 8' },
            admin,
            { shell: 'desktop_suite', confirmed: false }
        );
        assert.equal(unconfirmedGroup.ok, false);
        assert.equal(unconfirmedGroup.deniedAtLevel, 'confirmation');

        const unconfirmedTags = await runDirectorySetPublisherTags(
            { publisherId: 'pub-2', tagLabels: ['Pioneiro'] },
            admin,
            { shell: 'desktop_suite', confirmed: false }
        );
        assert.equal(unconfirmedTags.ok, false);
        assert.equal(unconfirmedTags.deniedAtLevel, 'confirmation');
    });
});
