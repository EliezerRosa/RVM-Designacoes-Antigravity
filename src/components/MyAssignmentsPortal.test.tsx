import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { installDom } from '../test/componentTestUtils';

test('Minhas Designações: server authorization controls data loading for linked account', async () => {
    const startFetch = globalThis.fetch;
    globalThis.fetch = async () => { throw new Error('Bancada: rede não permitida'); };
    const oldUrl = process.env.VITE_SUPABASE_URL;
    const oldKey = process.env.VITE_SUPABASE_ANON_KEY;
    process.env.VITE_SUPABASE_URL = 'https://fixture.test.invalid';
    process.env.VITE_SUPABASE_ANON_KEY = 'synthetic-only';
    const { supabase } = await import('../lib/supabase');
    const { MyAssignmentsPortalView } = await import('./MyAssignmentsPortal');
    const dom = installDom();
    const { render, waitFor } = await import('@testing-library/react');
    const oldRpc = supabase.rpc;
    const calls: string[] = [];
    let reason: string | null = 'verification_required';
    Object.defineProperty(supabase, 'rpc', { configurable: true, value: async (name: string) => {
        calls.push(name);
        if (name === 'authorize_my_assignments_portal') return { data: reason
            ? { authorized: false, reason }
            : { authorized: true, publisher_name: 'Pessoa fictícia', bound_email: 'login@example.invalid' }, error: null };
        return { data: [], error: null };
    } });
    const auth = {
        user: { id: 'fictional', email: 'login@example.invalid' } as NonNullable<React.ComponentProps<typeof MyAssignmentsPortalView>['auth']['user']>,
        profile: { id: 'fictional', email: 'login@example.invalid', publisher_id: 'other', whatsapp_verified: true,
            role: 'publicador' as const, phone: null, full_name: null },
        isLoading: false, signInWithGoogle: async () => {}, signOut: async () => {},
    };
    try {
        const blocked = render(<MyAssignmentsPortalView publisherId="fixture" token="fake-token" auth={auth} />);
        await waitFor(() => assert.match(blocked.container.textContent || '', /cadastro ainda precisa ser vinculado ou verificado/i));
        assert.deepEqual(calls, ['authorize_my_assignments_portal']);
        blocked.unmount();
        reason = 'identity_mismatch';
        const stolen = render(<MyAssignmentsPortalView publisherId="fixture" token="fake-token" auth={auth} />);
        await waitFor(() => assert.match(stolen.container.textContent || '', /link pertence a outra identidade/i));
        assert.equal(calls.filter(c => c === 'get_my_workbook_parts').length, 0);
        stolen.unmount();
        reason = null;
        const own = render(<MyAssignmentsPortalView publisherId="fixture" token="fake-token" auth={{...auth, profile:{...auth.profile,publisher_id:'fixture'}}} />);
        await waitFor(() => assert.match(own.container.textContent || '', /Pessoa fictícia/));
        await waitFor(() => assert.ok(calls.includes('get_my_workbook_parts')));
        assert.match(own.container.textContent || '', /login@example.invalid/);
        own.unmount();
    } finally {
        Object.defineProperty(supabase, 'rpc', { configurable: true, value: oldRpc });
        globalThis.fetch = startFetch;
        if (oldUrl === undefined) delete process.env.VITE_SUPABASE_URL; else process.env.VITE_SUPABASE_URL = oldUrl;
        if (oldKey === undefined) delete process.env.VITE_SUPABASE_ANON_KEY; else process.env.VITE_SUPABASE_ANON_KEY = oldKey;
        dom.cleanup();
    }
});
