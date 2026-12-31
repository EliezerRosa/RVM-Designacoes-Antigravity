import { createClient as sdkCreateClient } from 'jsr:@supabase/supabase-js@2';
import { serverKey, publicKey, apiHeaders, internalHeaders, isInternal, wrapClient } from '../_shared/credentials.ts';
const createClient = wrapClient(sdkCreateClient);
const readEnv = (name: string) => Deno.env.get(name);
import { runPilot, type Candidate } from './pilot.ts';

const followupMessage = 'Olá! Você autorizou o RVM a entrar em contato sobre sua participação nas designações. Se você quiser conversar sobre voltar ou ampliar sua participação, procure a liderança responsável. Caso prefira continuar como está, não é necessário responder. Você pode retirar a autorização no portal Minhas Designações.';

Deno.serve(async request => {
    if (request.method !== 'POST') return new Response(null, { status: 405 });
    const serviceKey = serverKey(readEnv);
    const url = Deno.env.get('SUPABASE_URL');
    if (!serviceKey || !url || !isInternal(request, readEnv)) {
        return new Response(null, { status: 403 });
    }
    const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const allowlist = (Deno.env.get('RVM_REINVITE_PILOT_ALLOWLIST') ?? '').split(',');
    try {
        const result = await runPilot({
            allowlist,
            liveEnabled: Deno.env.get('RVM_REINVITE_PILOT_SEND') === '1',
            requestLive: request.headers.get('x-rvm-reinvite-mode') === 'send',
        }, {
            candidates: async (ids): Promise<Candidate[]> => {
                const { data, error } = await db.rpc('rvm_reinvite_candidates', { p_allowlist: ids });
                if (error) throw error;
                return data ?? [];
            },
            reserve: async c => {
                const { data, error } = await db.rpc('rvm_reserve_reinvite', {
                    p_publisher_id: c.publisher_id, p_consent_event_id: c.consent_event_id,
                });
                if (error) throw error;
                return data;
            },
            begin: async (id, cycle) => {
                const { data, error } = await db.rpc('rvm_begin_reinvite', {
                    p_publisher_id: id, p_cycle: cycle,
                });
                if (error) throw error;
                return data;
            },
            send: async phone => {
                const response = await fetch(`${url}/functions/v1/send-whatsapp`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', ...internalHeaders(serviceKey, readEnv) },
                    body: JSON.stringify({ action: 'send-text', phone, message: followupMessage }),
                    signal: AbortSignal.timeout(12000),
                });
                if (!response.ok) return false;
                const payload = await response.json();
                return payload?.success !== false && typeof (payload?.messageId ?? payload?.id) === 'string';
            },
            finish: async (id, cycle, outcome) => {
                const { error } = await db.from('rvm_reinvite_dispatch')
                    .update({ status: outcome, updated_at: new Date().toISOString() })
                    .eq('publisher_id', id).eq('cycle', cycle).eq('status', 'sending');
                if (error) throw error;
            },
        });
        return Response.json(result);
    } catch {
        // No phone number, message content, or tokens in logs/responses.
        return Response.json({ error: 'reinvite_pilot_failed' }, { status: 500 });
    }
});
