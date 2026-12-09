import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react';
import { installDom } from '../../test/componentTestUtils';
import { WeekConflictQueueBanner } from './WeekConflictQueueBanner';
import { ProfileChangeTooltipChip } from './ProfileChangeTooltipChip';
import { buildWorkbookPart } from '../../test/factories';
import { WorkbookStatus } from '../../types';
import { supabase } from '../../lib/supabase';
void React;

test('WeekConflictQueueBanner: retorna null quando lista de conflitos está vazia', () => {
    installDom();
    const { container } = render(
        <WeekConflictQueueBanner
            weekId="2026-11-23"
            conflictParts={[]}
            publishers={[]}
            allParts={[]}
        />
    );
    assert.equal(container.firstChild, null);
});

test('WeekConflictQueueBanner: renderiza banner contextual com chip dinâmico e autoria (quem/quando)', () => {
    installDom();
    const part = buildWorkbookPart({
        id: 'part-conf-1',
        weekId: '2026-12-28',
        tipoParte: 'Leitor EBC',
        funcao: 'Titular',
        resolvedPublisherId: 'pub-carlos',
        resolvedPublisherName: 'Carlos Ramos',
        needsReassignment: true,
        reassignmentReason: 'Privilégio de Leitor do EBC removido no cadastro',
        reassignmentMarkedAt: '2026-12-08T01:05:00Z',
        status: WorkbookStatus.DESIGNADA,
    });

    const { getByText, queryByText } = render(
        <WeekConflictQueueBanner
            weekId="2026-12-28"
            conflictParts={[part]}
            publishers={[]}
            allParts={[part]}
            profileChangeNotifications={[
                {
                    id: 10,
                    history_id: 1,
                    publisher_id: 'pub-carlos',
                    publisher_name: 'Carlos Ramos',
                    severity: 'warning',
                    summary: 'Privilégio de Leitor do EBC removido',
                    changed_fields: ['privileges.canReadCBS'],
                    affected_part_ids: ['part-conf-1'],
                    affected_part_count: 1,
                    source: 'sync',
                    author_label: 'Israel Vieira',
                    dismissed_at: null,
                    dismissed_by: null,
                    created_at: '2026-11-10T01:04:00Z',
                },
            ]}
        />
    );

    assert.ok(getByText(/Fila de Revisão \/ Reatribuição na Semana \(1 parte pendente\)/));
    assert.equal(queryByText(/Holy Grounds/i), null);
    assert.ok(getByText(/⚠️ Privilégio/));
    assert.ok(getByText(/Carlos Ramos/));
    assert.ok(getByText(/Privilégio de Leitor do EBC removido no cadastro/));
    assert.ok(getByText(/Alterado por Israel Vieira/));

    // Passar o mouse sobre o enunciado exibe o tooltip rico com todos os 5 W's
    const enunciado = getByText(/Privilégio de Leitor do EBC removido no cadastro/);
    fireEvent.mouseEnter(enunciado);
    assert.ok(getByText(/O quê:/));
    assert.ok(getByText(/Quem:.*Israel Vieira/));
    assert.ok(getByText(/Quando:/));
    assert.ok(getByText(/Por quê:/));
    assert.ok(getByText(/Onde\/Como:/));
});

test('WeekConflictQueueBanner: ignora profileMeta legado antigo e preserva data real de reassignmentMarkedAt', () => {
    installDom();
    const part = buildWorkbookPart({
        id: 'part-carlos-legacy',
        weekId: '2026-12-28',
        tipoParte: 'Leitor EBC',
        funcao: 'Titular',
        resolvedPublisherId: 'pub-carlos',
        resolvedPublisherName: 'Carlos Ramos',
        needsReassignment: true,
        reassignmentReason: 'Privilégio de Leitor do EBC removido no cadastro',
        reassignmentMarkedAt: '2026-12-08T01:01:08Z',
        status: WorkbookStatus.DESIGNADA,
    });
    const stalePublisher = {
        id: 'pub-carlos',
        name: 'Carlos Ramos',
        profileMeta: { updatedBy: 'legado', updatedAt: '2026-07-01T22:12:46Z' },
    } as unknown as import('../../types').Publisher;

    const { getByText, queryByText } = render(
        <WeekConflictQueueBanner
            weekId="2026-12-28"
            conflictParts={[part]}
            publishers={[stalePublisher]}
            allParts={[part]}
        />
    );

    assert.equal(queryByText(/01\/07\/2026/), null, 'Nunca deve exibir data antiga de profileMeta legado');
    assert.ok(getByText(/Sinalizado em 07\/12\/2026/));
});

test('WeekConflictQueueBanner: dispensar chama callback onDismissConflict', async () => {
    installDom();
    const originalRpc = supabase.rpc.bind(supabase);
    let rpcCalledWith = '';
    (supabase as unknown as { rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: null; error: null }> }).rpc =
        async (fn, args) => {
            rpcCalledWith = `${fn}:${String(args?.p_part_id ?? '')}`;
            return { data: null, error: null };
        };

    try {
        const part = buildWorkbookPart({
            id: 'part-conf-2',
            weekId: '2026-11-23',
            tipoParte: 'Discurso de Estudante',
            funcao: 'Titular',
            resolvedPublisherName: 'João Santos',
            needsReassignment: true,
            reassignmentReason: 'Férias',
            status: WorkbookStatus.DESIGNADA,
        });

        let dismissedPartId = '';
        const { getByText } = render(
            <WeekConflictQueueBanner
                weekId="2026-11-23"
                conflictParts={[part]}
                publishers={[]}
                allParts={[part]}
                onDismissConflict={(id) => {
                    dismissedPartId = id;
                }}
            />
        );

        const dismissBtn = getByText('✕ Dispensar');
        fireEvent.click(dismissBtn);

        await waitFor(() => {
            assert.equal(dismissedPartId, 'part-conf-2');
        });
        assert.equal(rpcCalledWith, 'clear_part_reassignment_flag:part-conf-2');
    } finally {
        supabase.rpc = originalRpc;
    }
});

test('WeekConflictQueueBanner: recusa em parte esvaziada exibe quem recusou (Marcos Santos) e ⚠️ Recusada sem vazar substitutedPublisherName antigo nem duplicar title', () => {
    installDom();
    const part = buildWorkbookPart({
        id: 'part-pres-refusal',
        weekId: '2026-12-14',
        weekDisplay: '14-20 de Dezembro',
        tipoParte: 'Presidente',
        funcao: 'Titular',
        resolvedPublisherId: undefined,
        resolvedPublisherName: '',
        rawPublisherName: '',
        substitutedPublisherName: 'Renato Oliveira',
        hadRefusal: true,
        needsReassignment: true,
        reassignmentReason: '',
        reassignmentMarkedAt: '2026-12-09T11:08:10Z',
        status: WorkbookStatus.PENDENTE,
    });

    const { container, getByText, queryByText } = render(
        <WeekConflictQueueBanner
            weekId="2026-12-14"
            conflictParts={[part]}
            publishers={[]}
            allParts={[part]}
            confirmationChangeNotifications={[
                {
                    id: 312,
                    part_id: 'part-pres-refusal',
                    publisher_id: '12',
                    publisher_name: 'Marcos Santos',
                    severity: 'critical',
                    summary: 'Marcos Santos RECUSOU "Presidente"',
                    response: 'refused',
                    reason: '❌ Não poderei',
                    affected_part_ids: ['part-pres-refusal'],
                    affected_part_count: 1,
                    source: 'whatsapp_webhook',
                    author_label: 'Marcos Santos',
                    author_email: null,
                    dismissed_at: null,
                    dismissed_by: null,
                    created_at: '2026-12-09T11:08:10Z',
                },
            ]}
        />
    );

    assert.ok(getByText(/⚠️ Recusada/));
    assert.ok(getByText(/^Marcos Santos$/));
    assert.ok(getByText(/Recusado por Marcos Santos/));
    assert.equal(queryByText(/Renato Oliveira/), null, 'Nunca deve atribuir recusa ao substitutedPublisherName de troca antiga');
    // Não deve duplicar title nativo na linha que já tem <Tooltip openOnHover>
    const rowWithTitle = container.querySelector('div[title*="Presidente"]');
    assert.equal(rowWithTitle, null, 'Linha com Tooltip openOnHover não deve ter atributo title nativo duplicado');
});

test('ProfileChangeTooltipChip: nunca exibe notificação de outro publicador quando a parte está sem designado (publisherName vazio)', () => {
    installDom();
    const { container } = render(
        <ProfileChangeTooltipChip
            publisherName=""
            notifications={[
                {
                    id: 99,
                    history_id: 1,
                    publisher_id: 'pub-vinicius',
                    publisher_name: 'Vinicius Pessanha',
                    severity: 'critical',
                    summary: 'Vinicius Pessanha marcado como inativo',
                    changed_fields: ['isServing'],
                    affected_part_ids: ['other-part'],
                    affected_part_count: 1,
                    source: 'sync',
                    author_label: 'Marcos Rogerio Oliveira',
                    dismissed_at: null,
                    dismissed_by: null,
                    created_at: '2026-12-06T23:06:00Z',
                },
            ]}
        />
    );
    assert.equal(container.firstChild, null);
});
