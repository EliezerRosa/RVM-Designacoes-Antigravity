import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ADMIN_ONLY_ACTIONS,
    ALL_AGENT_ACTIONS,
    canOpenAgentModal,
    createPermissionGate,
    type ResolvedPermissions,
} from './permissionService';

function makePerms(overrides: Partial<ResolvedPermissions> = {}): ResolvedPermissions {
    return {
        tabs: new Set(),
        agentActions: new Set(['SHOW_MODAL']),
        blockedActions: new Set(),
        dataAccessLevel: 'self',
        canSeeSensitiveData: false,
        canSeeAgentControlPanel: false,
        canSendZap: false,
        publisherFilters: { accessLevel: 'self' },
        isAdmin: false,
        selfPublisherId: 'pub-1',
        capabilities: new Set(),
        resolvedAt: Date.now(),
        ...overrides,
    };
}

test('ALL_AGENT_ACTIONS inclui todas as 45 ações e ADMIN_ONLY_ACTIONS inclui RESOLVE_PENDING_LINKS', () => {
    assert.equal(ALL_AGENT_ACTIONS.length, 45);
    assert.ok(ALL_AGENT_ACTIONS.includes('QUERY_COOLDOWN_STATUS'));
    assert.ok(ALL_AGENT_ACTIONS.includes('QUERY_LAST_PARTICIPATION'));
    assert.ok(ALL_AGENT_ACTIONS.includes('QUERY_PENDING_WEEKS'));
    assert.ok(ALL_AGENT_ACTIONS.includes('QUERY_ANALYTICS'));
    assert.ok(ALL_AGENT_ACTIONS.includes('RESOLVE_PENDING_LINKS'));

    assert.ok(ADMIN_ONLY_ACTIONS.has('MANAGE_PERMISSIONS'));
    assert.ok(ADMIN_ONLY_ACTIONS.has('RESOLVE_PENDING_LINKS'));

    // Mesmo que uma policy/override liste ações admin-only por engano, não-admin é bloqueado
    const nonAdminGate = createPermissionGate(makePerms({
        agentActions: new Set(['MANAGE_PERMISSIONS', 'RESOLVE_PENDING_LINKS']),
    }));
    assert.equal(nonAdminGate.canAgentAction('MANAGE_PERMISSIONS'), false);
    assert.equal(nonAdminGate.canAgentAction('RESOLVE_PENDING_LINKS'), false);
});

test('canOpenAgentModal aplica política fail-closed para publicador comum e modais desconhecidos', () => {
    const pubGate = createPermissionGate(makePerms());

    for (const modal of [
        'profile_links',
        'publishers',
        'workbook',
        'workbook_import',
        'events',
        'local_needs',
        'territories',
        'manual_replacement',
        'modal_inventado',
        '',
        null,
    ]) {
        const res = canOpenAgentModal(pubGate, modal);
        assert.equal(res.allowed, false, `Modal "${String(modal)}" deveria ser bloqueado para publicador sem permissão`);
    }
});

test('canOpenAgentModal libera apenas modais compatíveis com as permissões do Ancião/SRVM', () => {
    const srvmGate = createPermissionGate(makePerms({
        tabs: new Set(['workbook', 'publishers']),
        agentActions: new Set(['SHOW_MODAL', 'ASSIGN_PART', 'MANAGE_SPECIAL_EVENT']),
    }));

    assert.equal(canOpenAgentModal(srvmGate, 'workbook').allowed, true);
    assert.equal(canOpenAgentModal(srvmGate, 'publishers').allowed, true);
    assert.equal(canOpenAgentModal(srvmGate, 'manual_replacement').allowed, true);
    assert.equal(canOpenAgentModal(srvmGate, 'events').allowed, true);

    // Sem permissão específica → bloqueado
    assert.equal(canOpenAgentModal(srvmGate, 'profile_links').allowed, false);
    assert.equal(canOpenAgentModal(srvmGate, 'workbook_import').allowed, false);
    assert.equal(canOpenAgentModal(srvmGate, 'local_needs').allowed, false);
    assert.equal(canOpenAgentModal(srvmGate, 'territories').allowed, false);
});

test('canOpenAgentModal libera modais conhecidos para Admin e bloqueia desconhecidos', () => {
    const adminGate = createPermissionGate(makePerms({ isAdmin: true }));

    assert.equal(canOpenAgentModal(adminGate, 'profile_links').allowed, true);
    assert.equal(canOpenAgentModal(adminGate, 'workbook_import').allowed, true);
    assert.equal(canOpenAgentModal(adminGate, 'manual_replacement').allowed, true);
    assert.equal(canOpenAgentModal(adminGate, 'unknown_modal').allowed, false);
});
