// ============================================================================
// Edge Function: push-subscribe
//
// Parte da funcionalidade "Notificações de Alertas e Agendas" (desacoplada).
// Gerencia inscrições Web Push (notificações nativas do SO):
//   GET  ? { publicKey }                          (chave VAPID pública p/ o frontend)
//   POST { action:'subscribe', subscription }     (upsert por endpoint)
//   POST { action:'unsubscribe', endpoint }       (remove)
//
// Secrets necessárias:
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY  (gerar com: npx web-push generate-vapid-keys)
// ============================================================================

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore Deno import
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore Deno import
import { createClient as sdkCreateClient } from "https://esm.sh/@supabase/supabase-js@2.42.0";
import { serverKey, publicKey, apiHeaders, internalHeaders, isInternal, wrapClient } from '../_shared/credentials.ts';
const createClient = wrapClient(sdkCreateClient);
const readEnv = (name: string) => Deno.env.get(name);

declare const Deno: { env: { get(name: string): string | undefined } };

const supabase = createClient(
    Deno.env.get("SUPABASE_URL") || "",
    serverKey(readEnv) || ""
);

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
}

serve(async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

    if (req.method === 'GET') {
        const publicKey = Deno.env.get('VAPID_PUBLIC_KEY') || '';
        if (!publicKey) return json({ error: 'VAPID não configurado.' }, 503);
        return json({ publicKey });
    }

    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

    const auth = req.headers.get('authorization') || '';
    if (!/^Bearer\s+\S+$/i.test(auth)) return json({error:'Unauthorized'},401);
    const actor = createClient(readEnv('SUPABASE_URL') || '', publicKey(readEnv), {auth:{persistSession:false}});
    const { data: { user }, error: userError } = await actor.auth.getUser(auth.replace(/^Bearer\s+/i,''));
    if (!user || userError) return json({error:'Unauthorized'},401);
    const {data:profile,error:profileError} = await supabase.from('profiles').select('role,publisher_id,whatsapp_verified').eq('id',user.id).single();
    if (profileError || !profile || (profile.role !== 'admin' && (!profile.whatsapp_verified || !profile.publisher_id))) return json({error:'Forbidden'},403);
    const ownId = profile.publisher_id == null ? null : String(profile.publisher_id);
    let body: {
        action?: string;
        endpoint?: string;
        publisherId?: string;
        userAgent?: string;
        subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
    };
    try {
        body = await req.json();
    } catch {
        return json({ error: 'JSON inválido.' }, 400);
    }

    if (body.action === 'subscribe') {
        const sub = body.subscription;
        if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) {
            return json({ error: 'Subscription incompleta.' }, 400);
        }
        if (body.publisherId != null && String(body.publisherId) !== ownId) return json({error:'Forbidden'},403);
        const {data:existing,error:lookupError} = await supabase.from('push_subscriptions').select('publisher_id').eq('endpoint',sub.endpoint).maybeSingle();
        if (lookupError || (existing && (existing.publisher_id==null?null:String(existing.publisher_id))!==ownId)) return json({error:'Forbidden'},403);
        const { error } = await supabase.from('push_subscriptions').upsert({
            endpoint: sub.endpoint,
            p256dh: sub.keys.p256dh,
            auth: sub.keys.auth,
            publisher_id: ownId,
            user_agent: body.userAgent || null,
        }, { onConflict: 'endpoint' });
        if (error) return json({ error: error.message }, 500);
        return json({ success: true });
    }

    if (body.action === 'unsubscribe') {
        if (!body.endpoint) return json({ error: 'endpoint obrigatório.' }, 400);
        const deletion = supabase.from('push_subscriptions').delete().eq('endpoint',body.endpoint);
        const { error } = await (ownId===null?deletion.is('publisher_id',null):deletion.eq('publisher_id',ownId));
        if (error) return json({ error: error.message }, 500);
        return json({ success: true });
    }

    return json({ error: 'action inválida.' }, 400);
});
