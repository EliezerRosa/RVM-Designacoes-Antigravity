import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { verifyAuthenticationResponse } from "npm:@simplewebauthn/server";
import { createClient as sdkCreateClient } from "https://esm.sh/@supabase/supabase-js@2";
import { serverKey, publicKey, apiHeaders, internalHeaders, isInternal, wrapClient } from '../_shared/credentials.ts';
const createClient = wrapClient(sdkCreateClient);
const readEnv = (name: string) => Deno.env.get(name);

const getCorsHeaders = (req: Request) => {
  const origin = req.headers.get('Origin') || '';
  const allowedOrigins = ['https://rvm-designacoes-antigravity.vercel.app', 'http://localhost:5173'];
  const allowOrigin = allowedOrigins.includes(origin) ? origin : 'https://rvm-designacoes-antigravity.vercel.app';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  };
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: getCorsHeaders(req) });
  }

  try {
    const { email, authenticationResponse, rpID } = await req.json();

    if (!email || !authenticationResponse) {
      return new Response(JSON.stringify({ error: 'Faltam parametros' }), { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' }, status: 200 });
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      serverKey(readEnv) ?? ''
    );

    // 1. Buscar a credencial específica que o navegador enviou (ignora o e-mail que o frontend acha que é)
    const { data: usedCredential, error: credError } = await supabaseAdmin
      .from('webauthn_credentials')
      .select('*')
      .eq('id', authenticationResponse.id)
      .single();

    if (credError || !usedCredential) {
      const errDetail = credError ? credError.message : '0 records';
      return new Response(JSON.stringify({ error: 'Nenhuma credencial WebAuthn encontrada para este aparelho. Cadastre novamente. (' + errDetail + ')' }), { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' }, status: 200 });
    }

    // 2. Buscar o ID do usuário (profile) a partir da credencial encontrada
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('id, email')
      .eq('id', usedCredential.profile_id)
      .single();

    if (!profile) {
      return new Response(JSON.stringify({ error: 'Usuario dono desta credencial nao encontrado' }), { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' }, status: 200 });
    }

    // Pegar o último challenge gravado (ordenado por created_at)
    const { data: challengeData, error: challengeError } = await supabaseAdmin
      .from('webauthn_challenges')
      .select('id, challenge, expires_at')
      .eq('profile_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (challengeError || !challengeData) {
      return new Response(JSON.stringify({ error: 'Challenge expirado ou não encontrado' }), { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' }, status: 200 });
    }

    // [SECURITY] Verificar expiração do challenge
    if (challengeData.expires_at && new Date(challengeData.expires_at) < new Date()) {
      await supabaseAdmin.from('webauthn_challenges').delete().eq('id', challengeData.id);
      return new Response(JSON.stringify({ error: 'Challenge expirado. Tente novamente.' }), { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' }, status: 200 });
    }

    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response: authenticationResponse,
        expectedChallenge: challengeData.challenge,
        expectedOrigin: req.headers.get('origin') || '',
        expectedRPID: rpID || 'localhost',
        credential: {
          id: usedCredential.id,
          publicKey: Uint8Array.from(atob(usedCredential.public_key), c => c.charCodeAt(0)),
          counter: usedCredential.counter,
          transports: usedCredential.transports || [],
        },
        requireUserVerification: true,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return new Response(JSON.stringify({ error: 'Falha na verificacao criptografica: ' + msg }), { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' }, status: 200 });
    }

    if (!verification.verified || !verification.authenticationInfo) {
      return new Response(JSON.stringify({ error: 'Verificacao falhou' }), { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' }, status: 200 });
    }

    // Atualizar counter
    await supabaseAdmin
      .from('webauthn_credentials')
      .update({ counter: verification.authenticationInfo.newCounter, updated_at: new Date() })
      .eq('id', usedCredential.id);

    // Limpar os challenges
    await supabaseAdmin.from('webauthn_challenges').delete().eq('profile_id', profile.id);

    // O PULO DO GATO: Gerar um Magic Link via Admin API para obter o hashed_token
    // E retornar esse token pro Front-end poder logar de verdade!
    const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: 'magiclink',
      email: profile.email,
    });

    if (linkError) {
      throw new Error('Falha ao gerar sessao segura: ' + linkError.message);
    }

    // Obter apenas o fragmento #access_token ou token_hash (no GoTrue novo)
    // O link gerado geralmente contém o 'token_hash' como param
    const magicLink = linkData.properties.action_link;
    const url = new URL(magicLink);
    const hashed_token = url.searchParams.get('token');

    return new Response(JSON.stringify({ 
      success: true, 
      hashed_token, 
      type: 'magiclink' 
    }), {
      headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
    });

  } catch (error) {
    const e = error as Error;
    return new Response(JSON.stringify({ error: e.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    });
  }
});
