import test from 'node:test';
import assert from 'node:assert/strict';
import {
    canAccessGovernanceConsole,
    canUseCapability,
    createDirectoryPublisher,
    deactivateDirectoryPublisher,
    DEFAULT_CONGREGATION_ID,
    findGovernanceViolations,
    getVisibleUi3MiniApps,
    resolveEffectiveCapabilities,
    setDirectoryPublisherCapabilities,
    setDirectoryPublisherFieldGroup,
    setDirectoryPublisherPrivileges,
    setDirectoryPublisherRoles,
    type DirectoryDataSource,
    type UnifiedPublisherRecord,
} from '../index';
import { CANONICAL_CAPABILITY_CATALOG } from '../../../contracts/canonicalPublisherContract';
import { createPermissionGate } from '../../../services/permissionService';
import type { Publisher } from '../../../types';

function makeMockDataSource(seed: UnifiedPublisherRecord[] = []): {
    deps: DirectoryDataSource;
    db: Map<string, UnifiedPublisherRecord>;
    calls: string[];
} {
    const db = new Map<string, UnifiedPublisherRecord>(seed.map((p) => [p.id, p]));
    const calls: string[] = [];

    const deps: DirectoryDataSource = {
        async listCongregations() {
            return [];
        },
        async listFieldGroups() {
            return [];
        },
        async listUnifiedPublishers() {
            return Array.from(db.values());
        },
        async getUnifiedPublisherById(id) {
            return db.get(id) || null;
        },
        async findPublisherIdsWithPrivilege() {
            return [];
        },
        async findPublisherIdsWithRole() {
            return [];
        },
        async getMyEffectiveCapabilities() {
            return {
                profileId: null,
                publisherId: null,
                isAdmin: false,
                congregationId: DEFAULT_CONGREGATION_ID,
                capabilities: [],
                congregationRoles: [],
            };
        },
        async upsertPublisherRpc(params) {
            calls.push(`upsert:${params.id}`);
            const prev = db.get(params.id);
            db.set(params.id, {
                id: params.id,
                congregationId: params.congregationId || DEFAULT_CONGREGATION_ID,
                congregationName: 'Congregação Teste',
                fieldGroupId: params.fieldGroupId ?? prev?.fieldGroupId ?? null,
                fieldGroupName: params.data.canonicalProfile?.fieldGroupName ?? null,
                name: params.data.name,
                gender: params.data.gender,
                condition: params.data.condition,
                funcao: params.data.funcao,
                isBaptized: params.data.isBaptized,
                isServing: params.data.isServing,
                isHelperOnly: params.data.isHelperOnly,
                serviceStatus: params.data.canonicalProfile?.serviceStatus || 'baptized_publisher',
                extendedPrivileges: params.data.canonicalProfile?.extendedPrivileges || [],
                congregationRoles: params.data.canonicalProfile?.congregationRoles || [],
                domainCapabilities: params.data.canonicalProfile?.domainCapabilities || [],
                externalIdentities: params.data.externalLinks || [],
                rawData: params.data,
            });
            return {
                id: params.id,
                congregationId: params.congregationId || DEFAULT_CONGREGATION_ID,
                fieldGroupId: params.fieldGroupId ?? null,
            };
        },
        async setPublisherPrivilegesRpc(params) {
            calls.push(`privs:${params.publisherId}`);
            const prev = db.get(params.publisherId)!;
            const nextRaw: Publisher = {
                ...prev.rawData,
                privileges: params.projectedPrivileges,
                privilegesBySection: params.projectedSections,
                isHelperOnly: params.isHelperOnly,
            };
            db.set(params.publisherId, {
                ...prev,
                isHelperOnly: params.isHelperOnly,
                extendedPrivileges: params.privilegeKeys,
                rawData: nextRaw,
            });
            return {
                publisherId: params.publisherId,
                extendedPrivileges: params.privilegeKeys,
                updatedAt: '2026-11-28T20:00:00.000Z',
            };
        },
        async setPublisherRolesRpc(params) {
            calls.push(`roles:${params.publisherId}`);
            const prev = db.get(params.publisherId)!;
            db.set(params.publisherId, {
                ...prev,
                funcao: params.primaryFuncao,
                congregationRoles: params.roleKeys,
            });
            return {
                publisherId: params.publisherId,
                congregationRoles: params.roleKeys,
                funcao: params.primaryFuncao,
                updatedAt: '2026-11-28T20:00:00.000Z',
            };
        },
        async setPublisherCapabilitiesRpc(params) {
            calls.push(`caps:${params.publisherId}:${params.source}`);
            const prev = db.get(params.publisherId);
            if (prev) {
                db.set(params.publisherId, { ...prev, domainCapabilities: params.capabilityKeys });
            }
            return {
                publisherId: params.publisherId,
                capabilities: params.capabilityKeys,
                updatedAt: '2026-11-28T20:00:00.000Z',
            };
        },
        async setPublisherFieldGroupRpc(params) {
            calls.push(`group:${params.publisherId}:${params.fieldGroupId}`);
            return {
                publisherId: params.publisherId,
                fieldGroupId: params.fieldGroupId,
                fieldGroupName: params.fieldGroupId ? 'Belém' : null,
                updatedAt: '2026-11-28T20:00:00.000Z',
            };
        },
    };

    return { deps, db, calls };
}

test('capabilityResolver - trava dura V-6 impede governance.* fora de manual_technical_admin', () => {
    const nonAdminCaps = resolveEffectiveCapabilities({
        isAdmin: false,
        grants: [
            { key: 'congregation.admin', source: 'projection' },
            { key: 'schedules.midweek.manage', source: 'manual_congregation' },
            { key: 'governance.console', source: 'projection' },
            { key: 'governance.permissions', source: 'manual_congregation' },
        ],
    });
    assert.equal(canUseCapability(nonAdminCaps, 'congregation.admin'), true);
    assert.equal(canUseCapability(nonAdminCaps, 'schedules.midweek.manage'), true);
    assert.equal(canAccessGovernanceConsole(nonAdminCaps), false);
    assert.equal(canUseCapability(nonAdminCaps, 'governance.permissions'), false);

    // Concessão manual explícita pelo Admin Técnico é respeitada
    const explicitTech = resolveEffectiveCapabilities({
        isAdmin: false,
        grants: [{ key: 'governance.console', source: 'manual_technical_admin' }],
    });
    assert.equal(canAccessGovernanceConsole(explicitTech), true);

    // Admin completo recebe todas as capabilities do catálogo canônico (33 incl. governance.ui.* e territories.request)
    const adminCaps = resolveEffectiveCapabilities({ isAdmin: true });
    assert.equal(adminCaps.size, CANONICAL_CAPABILITY_CATALOG.length);
    assert.equal(adminCaps.size, 33);
    assert.equal(canAccessGovernanceConsole(adminCaps), true);

    // UI 3 mini-apps derivados estritamente das capabilities
    const ui3Apps = getVisibleUi3MiniApps(nonAdminCaps);
    assert.ok(ui3Apps.includes('midweek'));
    assert.ok(ui3Apps.includes('directory'));
    assert.equal(ui3Apps.includes('governance_console'), false);

    assert.deepEqual(findGovernanceViolations(['governance.console', 'territories.view'], 'manual_congregation'), [
        'governance.console',
    ]);
    assert.deepEqual(findGovernanceViolations(['governance.console'], 'manual_technical_admin'), []);
});

test('publisherCommandService - criação soberana valida I-P3, bloqueia governance.* e mantém A2 manual', async () => {
    const { deps, db } = makeMockDataSource();

    const res = await createDirectoryPublisher(
        {
            id: 'pub-sovereign-1',
            name: 'Irmã Maria Soberana',
            gender: 'sister',
            condition: 'Publicador',
            serviceStatus: 'regular_pioneer',
            fieldGroupName: 'Belém',
            extendedPrivileges: ['midweek.student_init_call', 'midweek.chairman', 'field.public_witnessing'],
            domainCapabilities: ['governance.console', 'schedules.view'],
        },
        deps
    );

    assert.equal(res.ok, true);
    assert.deepEqual(res.rejectedKeys, ['midweek.chairman']); // bloqueado por I-P3 (gênero/condição)
    const saved = db.get('pub-sovereign-1')!;
    assert.equal(saved.isBaptized, true);
    assert.equal(saved.serviceStatus, 'regular_pioneer');
    assert.deepEqual(saved.extendedPrivileges, ['field.public_witnessing', 'midweek.student_init_call']);
    assert.deepEqual(saved.domainCapabilities, ['schedules.view']); // governance.console filtrado
    assert.equal(saved.rawData.privilegesBySection.canParticipateInMinistry, true);
    assert.equal(saved.rawData.privilegesBySection.canParticipateInTreasures, false);
});

test('publisherCommandService - privilégios preservam elderCanDoStudentParts, papéis atualizam funcao e capabilities bloqueiam V-6', async () => {
    const { deps, db } = makeMockDataSource();
    await createDirectoryPublisher(
        {
            id: 'elder-1',
            name: 'Ancião Exemplo',
            gender: 'brother',
            condition: 'Ancião',
            extendedPrivileges: ['midweek.chairman', 'midweek.cbs_conductor'],
        },
        deps
    );
    // Simula controle manual elderCanDoStudentParts=true
    db.get('elder-1')!.rawData.privileges.elderCanDoStudentParts = true;

    const privRes = await setDirectoryPublisherPrivileges(
        {
            publisherId: 'elder-1',
            extendedPrivileges: ['midweek.chairman', 'midweek.prayer', 'midweek.bible_reading'],
        },
        deps
    );
    assert.equal(privRes.ok, true);
    assert.equal(db.get('elder-1')!.rawData.privileges.elderCanDoStudentParts, true); // A2 preservado!
    assert.equal(db.get('elder-1')!.rawData.privileges.canPray, true);
    assert.equal(db.get('elder-1')!.rawData.privilegesBySection.canParticipateInTreasures, true);

    const roleRes = await setDirectoryPublisherRoles(
        {
            publisherId: 'elder-1',
            congregationRoles: ['cca', 'public_talks_coordinator'],
        },
        deps
    );
    assert.equal(roleRes.ok, true);
    assert.equal(roleRes.data?.funcao, 'Coordenador do Corpo de Anciãos');

    const badCap = await setDirectoryPublisherCapabilities(
        {
            publisherId: 'elder-1',
            capabilities: ['congregation.admin', 'governance.console'],
            source: 'manual_congregation',
        },
        deps
    );
    assert.equal(badCap.ok, false);
    assert.deepEqual(badCap.rejectedKeys, ['governance.console']);

    const grpRes = await setDirectoryPublisherFieldGroup('elder-1', '0d43e796-62ef-4585-87a1-19e2e30c499d', deps);
    assert.equal(grpRes.ok, true);
    assert.equal(grpRes.data?.fieldGroupName, 'Belém');

    const deactRes = await deactivateDirectoryPublisher('elder-1', deps);
    assert.equal(deactRes.ok, true);
    assert.equal(db.get('elder-1')!.isServing, false);
    assert.equal(db.get('elder-1')!.serviceStatus, 'inactive');
});

test('publisherCommandService - persiste 5 campos estruturados de nome e evita vazamento pai/filho nos aliases', async () => {
    const { deps, db } = makeMockDataSource();

    const created = await createDirectoryPublisher(
        {
            id: 'pub-son-1',
            firstName: 'José Luiz',
            middleName: 'Fouraux',
            lastName: 'Maciel',
            nameSuffix: 'Júnior',
            preferredName: 'Júnior Fouraux',
            gender: 'brother',
            condition: 'Publicador',
            serviceStatus: 'baptized_publisher',
        },
        deps
    );
    assert.equal(created.ok, true);
    assert.equal(created.data?.publisher.name, 'José Luiz Maciel Júnior');
    assert.equal(created.data?.publisher.canonicalProfile?.firstName, 'José Luiz');
    assert.equal(created.data?.publisher.canonicalProfile?.middleName, 'Fouraux');
    assert.equal(created.data?.publisher.canonicalProfile?.lastName, 'Maciel');
    assert.equal(created.data?.publisher.canonicalProfile?.nameSuffix, 'Júnior');
    assert.equal(created.data?.publisher.canonicalProfile?.preferredName, 'Júnior Fouraux');
    assert.deepEqual(created.data?.publisher.aliases, ['Júnior Fouraux']);

    // Simula registro antigo truncado sem sufixo sendo atualizado com nameSuffix='Júnior':
    // não deve registrar "José Luiz Maciel" (nome do pai) como alias do filho.
    const existing = db.get('pub-son-1')!;
    db.set('pub-son-1', {
        ...existing,
        name: 'José Luiz Maciel',
        rawData: { ...existing.rawData, name: 'José Luiz Maciel', aliases: [] },
    });

    const updated = await createDirectoryPublisher(
        {
            id: 'pub-son-1',
            firstName: 'José Luiz',
            middleName: 'Fouraux',
            lastName: 'Maciel',
            nameSuffix: 'Júnior',
            preferredName: 'Júnior Fouraux',
            gender: 'brother',
            condition: 'Publicador',
            serviceStatus: 'baptized_publisher',
        },
        deps
    );
    assert.equal(updated.ok, true);
    assert.equal(updated.data?.publisher.name, 'José Luiz Maciel Júnior');
    assert.equal(updated.data?.publisher.aliases.includes('José Luiz Maciel'), false);
    assert.equal(updated.data?.publisher.aliases.includes('Júnior Fouraux'), true);
});

test('permissionService - extensão aditiva hasCapability/getCapabilities funciona sem quebrar chamadores legados', () => {
    const legacyGate = createPermissionGate({
        tabs: new Set(),
        agentActions: new Set(),
        blockedActions: new Set(),
        dataAccessLevel: 'self',
        canSeeSensitiveData: false,
        canSeeAgentControlPanel: false,
        canSendZap: false,
        publisherFilters: { accessLevel: 'self' },
        isAdmin: false,
        selfPublisherId: 'pub-1',
        resolvedAt: Date.now(),
    });
    // Sem `capabilities` no objeto legado -> retorna false/[] com segurança
    assert.equal(legacyGate.hasCapability('schedules.midweek.manage'), false);
    assert.deepEqual(legacyGate.getCapabilities(), []);

    const capGate = createPermissionGate({
        tabs: new Set(),
        agentActions: new Set(),
        blockedActions: new Set(),
        dataAccessLevel: 'all',
        canSeeSensitiveData: true,
        canSeeAgentControlPanel: true,
        canSendZap: false,
        publisherFilters: { accessLevel: 'all' },
        isAdmin: false,
        selfPublisherId: 'pub-2',
        capabilities: new Set(['territories.manage', 'schedules.view']),
        resolvedAt: Date.now(),
    });
    assert.equal(capGate.hasCapability('territories.manage'), true);
    assert.equal(capGate.hasCapability('governance.console'), false);
    assert.deepEqual(capGate.getCapabilities(), ['schedules.view', 'territories.manage']);

    const adminGate = createPermissionGate({
        tabs: new Set(),
        agentActions: new Set(),
        blockedActions: new Set(),
        dataAccessLevel: 'all',
        canSeeSensitiveData: true,
        canSeeAgentControlPanel: true,
        canSendZap: true,
        publisherFilters: { accessLevel: 'all' },
        isAdmin: true,
        selfPublisherId: null,
        resolvedAt: Date.now(),
    });
    assert.equal(adminGate.hasCapability('governance.console'), true);
    assert.equal(adminGate.getCapabilities().length, CANONICAL_CAPABILITY_CATALOG.length);
});
