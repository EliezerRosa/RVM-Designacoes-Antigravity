import assert from 'node:assert/strict';
import test from 'node:test';
import { RvmVoiceToolAdapter } from './rvmVoiceToolAdapter';
import type { PublisherAccessScope } from '../../services/permissionService';
import { agentActionService } from '../../services/agentActionService';

const selfScope: PublisherAccessScope = {
    isAdmin: false,
    accessLevel: 'self',
    selfPublisherId: 'publisher-1',
    canSeeSensitiveData: false,
    filters: { accessLevel: 'self' },
};

function createAdapter(scope: PublisherAccessScope = selfScope) {
    return new RvmVoiceToolAdapter(() => ({
        parts: [],
        publishers: [],
        history: [],
        actorPublisherName: 'Publicador Atual',
        publisherScope: scope,
    }));
}

test('adaptador reclassifica escrita vinda do modelo e exige confirmação contextual', async () => {
    const prepared = await createAdapter().prepare({
        id: 'request-1',
        kind: 'query',
        name: ' assign_part ',
        input: {},
        requiresConfirmation: false,
    });

    assert.equal(prepared.name, 'ASSIGN_PART');
    assert.equal(prepared.kind, 'command');
    assert.equal(prepared.requiresConfirmation, true);
    assert.equal(prepared.confirmationLabel, 'designar parte');
});

test('adaptador força consultas pessoais ao próprio cadastro em escopo self', async () => {
    const prepared = await createAdapter().prepare({
        id: 'request-2',
        kind: 'query',
        name: 'QUERY_PUBLISHER_ASSIGNMENTS',
        input: { self: true, publisherName: 'Outra Pessoa' },
        requiresConfirmation: false,
    });

    assert.equal(prepared.input.publisherName, 'Publicador Atual');
    assert.equal(prepared.input.self, true);
});

test('adaptador rejeita ação inventada e consultas globais para escopo self', async () => {
    const adapter = createAdapter();
    const unknown = await adapter.prepare({
        id: 'request-3',
        kind: 'query',
        name: 'APAGAR_TUDO',
        input: {},
        requiresConfirmation: false,
    });
    assert.match(unknown.rejectionReason || '', /não é reconhecida/i);

    const globalQuery = await adapter.prepare({
        id: 'request-4',
        kind: 'query',
        name: 'QUERY_PUBLISHER_LIST',
        input: {},
        requiresConfirmation: false,
    });
    assert.match(globalQuery.rejectionReason || '', /não está disponível/i);
});

test('adaptador propaga resultados de escrita e navegação para a interface hospedeira', async () => {
    const originalExecute = agentActionService.executeAction;
    const received: string[] = [];
    agentActionService.executeAction = async () => ({
        success: true,
        message: 'Navegando.',
        data: { weekId: '2027-01-04' },
        actionType: 'NAVIGATE_WEEK',
    });
    try {
        const adapter = new RvmVoiceToolAdapter(() => ({
            parts: [],
            publishers: [],
            history: [],
            onActionResult: result => received.push(result.actionType || ''),
        }));
        const result = await adapter.execute({
            id: 'request-5',
            kind: 'query',
            name: 'NAVIGATE_WEEK',
            input: { weekId: '2027-01-04' },
            requiresConfirmation: false,
        });

        assert.equal(result.ok, true);
        assert.deepEqual(received, ['NAVIGATE_WEEK']);
    } finally {
        agentActionService.executeAction = originalExecute;
    }
});
