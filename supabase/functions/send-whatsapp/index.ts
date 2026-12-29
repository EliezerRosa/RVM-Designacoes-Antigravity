/**
 * Supabase Edge Function: send-whatsapp
 *
 * Proxy seguro para envio de WhatsApp via Evolution API ou Meta Cloud API.
 * As chaves de API ficam no servidor (Supabase Secrets), nunca no frontend.
 *
 * Deploy:
 *   supabase functions deploy send-whatsapp --no-verify-jwt
 *
 * Secrets necessárias (configurar via supabase secrets set):
 *   WHATSAPP_PROVIDER         — 'evolution' | 'meta-cloud'
 *   EVOLUTION_BASE_URL        — URL da Evolution API
 *   EVOLUTION_API_KEY         — Chave da Evolution API
 *   EVOLUTION_INSTANCE        — Nome da instância
 *   META_WA_ACCESS_TOKEN      — Token da Meta Cloud API
 *   META_WA_PHONE_NUMBER_ID   — Phone Number ID da Meta
 *
 * Endpoints:
 *   POST /send-whatsapp  { phone, message }            → envia mensagem
 *   POST /send-whatsapp  { action: "check-connection" } → verifica conexão
 */

// @ts-ignore Deno import
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
// @ts-ignore Deno import
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// [SECURITY] Restricted CORS — only our app origins may call this function
const ALLOWED_ORIGINS = [
  'https://rvm-designacoes-antigravity.vercel.app',
  'http://localhost:5173',
];

function getCorsHeaders(req: Request) {
  const origin = req.headers.get('Origin') || '';
  const allowOrigin = ALLOWED_ORIGINS.includes(origin)
    ? origin
    : ALLOWED_ORIGINS[0]; // default to production
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-bot-token, x-cron-secret',
  };
}

/**
 * [SECURITY] Verifica se o chamador tem uma sessão Supabase válida E é editor/admin.
 * Chamadas de cron (Edge Functions internas) usam service_role e não passam por aqui.
 * Retorna { authorized: true, userId, email } ou { authorized: false, error }.
 */
async function verifyCallerIsEditor(req: Request): Promise<{ authorized: boolean; userId?: string; email?: string; error?: string }> {
  const authHeader = req.headers.get('Authorization') || '';
  const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();

  // @ts-ignore Deno.env
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (supabaseServiceKey && jwt === supabaseServiceKey) {
    return { authorized: true, userId: 'service-role', email: 'service-role@supabase.internal' };
  }

  // Verifica se o robô headless está autenticado via x-bot-token
  const botTokenHeader = req.headers.get('x-bot-token');
  if (botTokenHeader) {
    if (supabaseServiceKey && botTokenHeader.trim() === supabaseServiceKey) {
      return { authorized: true, userId: 'service-role', email: 'service-role@supabase.internal' };
    }
    // @ts-ignore Deno.env
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const adminClient = createClient(supabaseUrl, supabaseServiceKey);
    const { data: botSetting } = await adminClient
      .from('app_settings')
      .select('value')
      .eq('key', 'automation_bot_token')
      .maybeSingle();

    if (botSetting?.value && botSetting.value === botTokenHeader.trim()) {
      return { authorized: true, userId: 'headless-automation-bot', email: 'bot@automation.internal' };
    }
  }

  if (!authHeader) {
    return { authorized: false, error: 'Missing Authorization header' };
  }
  if (!jwt) {
    return { authorized: false, error: 'Empty Bearer token' };
  }

  // @ts-ignore Deno.env
  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  // @ts-ignore Deno.env
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';

  const userClient = createClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: false } });
  const { data: { user }, error: userErr } = await userClient.auth.getUser(jwt);

  if (userErr || !user) {
    return { authorized: false, error: 'Invalid or expired token' };
  }

  // Check if user is editor via RPC (which checks profile role + publisher funcao)
  const adminClient = createClient(supabaseUrl, supabaseServiceKey);

  const { data: isEditorResult } = await adminClient
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  // Allow admin always; for non-admin, check is_editor via direct query
  if (isEditorResult?.role === 'admin') {
    return { authorized: true, userId: user.id, email: user.email };
  }

  // Check is_editor for non-admins
  const { data: editorCheck } = await adminClient.rpc('is_editor_for_user', { p_user_id: user.id }).maybeSingle();
  // Fallback: if the RPC doesn't exist yet, check profiles.publisher_id linkage
  if (editorCheck === true || editorCheck?.result === true) {
    return { authorized: true, userId: user.id, email: user.email };
  }

  // Simpler fallback: check publisher funcao directly
  const { data: profileData } = await adminClient
    .from('profiles')
    .select('publisher_id')
    .eq('id', user.id)
    .single();

  if (profileData?.publisher_id) {
    const { data: pubData } = await adminClient
      .from('publishers')
      .select('data')
      .eq('id', profileData.publisher_id)
      .single();

    const funcao = pubData?.data?.funcao || '';
    const editorFuncoes = [
      'Superintendente da Reunião Vida e Ministério',
      'Ajudante do Superintendente da Reunião Vida e Ministério',
      'Coordenador do Corpo de Anciãos',
    ];
    if (editorFuncoes.includes(funcao)) {
      return { authorized: true, userId: user.id, email: user.email };
    }
  }

  return { authorized: false, error: 'User is not an editor or admin' };
}

function removeAccents(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Verifica se a string parece ser apenas um número de telefone mascarado em vez de um nome real. */
const isPhoneString = (s: string) => !s || /^[\d\s\+\-\(\)\.\@swhatp:\/net]+$/i.test(s.trim());

/**
 * Normaliza o destino. Para telefones BR aplica as regras usuais (55 + DDD).
 * Para destinos de GRUPO do WhatsApp, preserva o ID — a função permanece
 * desacoplada (não sabe o que envia), só não mutila um destino de grupo:
 *  - "<id>@g.us"  -> mantém apenas o ID numérico (formato aceito pela Z-API)
 *  - "<id>-group" / "<id>-<ts>" (formato legado) -> mantém como veio
 *  - ID numérico longo (>13 dígitos) -> é grupo, não é telefone BR
 */
function normalizePhone(phone: string): string {
  const raw = (phone || '').trim();
  if (raw.includes('@g.us')) return raw.split('@')[0].replace(/\D/g, '');
  if (raw.includes('-')) return raw;

  let digits = raw.replace(/\D/g, '');
  if (digits.length > 13) return digits; // ID de grupo numérico, não telefone BR
  digits = digits.replace(/^0+/, '');
  if (digits.length <= 11 && !digits.startsWith('55')) {
    digits = '55' + digits;
  }
  return digits;
}

/** Envia via Evolution API. */
async function sendViaEvolution(phone: string, message: string) {
  // @ts-ignore Deno.env
  const baseUrl = (Deno.env.get('EVOLUTION_BASE_URL') || '').replace(/\/+$/, '');
  // @ts-ignore Deno.env
  const apiKey = Deno.env.get('EVOLUTION_API_KEY') || '';
  // @ts-ignore Deno.env
  const instance = Deno.env.get('EVOLUTION_INSTANCE') || 'default';

  if (!baseUrl || !apiKey) {
    return { success: false, error: 'Evolution API não configurada (faltam EVOLUTION_BASE_URL ou EVOLUTION_API_KEY).' };
  }

  const res = await fetch(`${baseUrl}/message/sendText/${instance}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: apiKey,
    },
    body: JSON.stringify({ number: phone, text: message }),
  });

  if (!res.ok) {
    const body = await res.text();
    return { success: false, error: `Evolution ${res.status}: ${body}` };
  }

  const data = await res.json();
  return {
    success: true,
    messageId: data.key?.id || data.messageId || undefined,
    provider: 'evolution',
  };
}

/** Envia via Meta Cloud API. */
async function sendViaMeta(phone: string, message: string) {
  // @ts-ignore Deno.env
  const accessToken = Deno.env.get('META_WA_ACCESS_TOKEN') || '';
  // @ts-ignore Deno.env
  const phoneNumberId = Deno.env.get('META_WA_PHONE_NUMBER_ID') || '';

  if (!accessToken || !phoneNumberId) {
    return { success: false, error: 'Meta Cloud API não configurada (faltam META_WA_ACCESS_TOKEN ou META_WA_PHONE_NUMBER_ID).' };
  }

  const res = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: phone,
      type: 'text',
      text: { body: message },
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    return { success: false, error: `Meta API ${res.status}: ${body}` };
  }

  const data = await res.json();
  return {
    success: true,
    messageId: data.messages?.[0]?.id,
    provider: 'meta-cloud',
  };
}

/** Busca credenciais Z-API via Deno.env com fallback para a tabela app_settings. */
async function getZApiCredentials() {
  // @ts-ignore Deno.env
  let instanceId = Deno.env.get('VITE_ZAPI_INSTANCE_ID') || Deno.env.get('ZAPI_INSTANCE_ID') || '';
  // @ts-ignore Deno.env
  let instanceToken = Deno.env.get('VITE_ZAPI_INSTANCE_TOKEN') || Deno.env.get('ZAPI_INSTANCE_TOKEN') || '';
  // @ts-ignore Deno.env
  let clientToken = Deno.env.get('VITE_ZAPI_CLIENT_TOKEN') || Deno.env.get('ZAPI_CLIENT_TOKEN') || '';

  if (instanceId && instanceToken && clientToken) {
    return { instanceId, instanceToken, clientToken };
  }

  try {
    // @ts-ignore Deno.env
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    // @ts-ignore Deno.env
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY') || '';

    if (supabaseUrl && supabaseKey) {
      const cleanUrl = supabaseUrl.replace(/\/+$/, '');
      const res = await fetch(`${cleanUrl}/rest/v1/app_settings?select=key,value&key=in.(zapi_instance_id,zapi_instance_token,zapi_client_token)`, {
        headers: {
          'apikey': supabaseKey,
          'Authorization': `Bearer ${supabaseKey}`,
        }
      });
      if (res.ok) {
        const rows = await res.json();
        const map = new Map<string, string>(rows.map((r: any) => [r.key, r.value]));
        instanceId = instanceId || map.get('zapi_instance_id') || '';
        instanceToken = instanceToken || map.get('zapi_instance_token') || '';
        clientToken = clientToken || map.get('zapi_client_token') || '';
      }
    }
  } catch (err) {
    console.warn('[send-whatsapp] Falha ao carregar credenciais de app_settings:', err);
  }

  if (!instanceId || !instanceToken || !clientToken) {
    return null;
  }
  return { instanceId, instanceToken, clientToken };
}

/** Envia texto via Z-API. */
async function sendViaZApi(phone: string, message: string, referenceMessageId?: string) {
  const creds = await getZApiCredentials();
  if (!creds) {
    return { success: false, error: 'Z-API não configurada (chaves ausentes no ambiente ou app_settings).' };
  }

  const { instanceId, instanceToken, clientToken } = creds;

  const payload: any = { phone, message };
  if (referenceMessageId) payload.messageId = referenceMessageId;

  const res = await fetch(`https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/send-text`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'client-token': clientToken,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const body = await res.text();
    return { success: false, error: `Z-API ${res.status}: ${body}` };
  }

  const data = await res.json();
  return { success: true, messageId: data.messageId, provider: 'z-api' };
}

/** Envia texto com botões de resposta rápida via Z-API (/send-button-list). */
async function sendButtonListViaZApi(phone: string, message: string, buttons: any[]) {
  const creds = await getZApiCredentials();
  if (!creds) {
    return { success: false, error: 'Z-API não configurada.' };
  }

  const { instanceId, instanceToken, clientToken } = creds;

  const res = await fetch(`https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/send-button-list`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'client-token': clientToken,
    },
    body: JSON.stringify({ phone, message, buttonList: { buttons } }),
  });

  if (!res.ok) {
    const body = await res.text();
    return { success: false, error: `Z-API ${res.status}: ${body}` };
  }

  const data = await res.json();
  return { success: true, messageId: data.messageId, provider: 'z-api' };
}

/** Envia texto com botões de ação via Z-API (/send-button-actions). */
async function sendButtonActionsViaZApi(phone: string, message: string, buttonActions: any[], referenceMessageId?: string) {
  const creds = await getZApiCredentials();
  if (!creds) {
    return { success: false, error: 'Z-API não configurada.' };
  }

  const { instanceId, instanceToken, clientToken } = creds;

  const payload: any = { phone, message, buttonActions };
  if (referenceMessageId) payload.messageId = referenceMessageId;

  const res = await fetch(`https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/send-button-actions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'client-token': clientToken,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const body = await res.text();
    return { success: false, error: `Z-API ${res.status}: ${body}` };
  }

  const data = await res.json();
  return { success: true, messageId: data.messageId, provider: 'z-api' };
}

/** Envia texto com lista interativa de opções via Z-API (/send-option-list). */
async function sendOptionListViaZApi(phone: string, message: string, title: string, buttonLabel: string, options: any[]) {
  const creds = await getZApiCredentials();
  if (!creds) {
    return { success: false, error: 'Z-API não configurada.' };
  }

  const { instanceId, instanceToken, clientToken } = creds;

  const payload: any = {
    phone,
    message,
    buttonLabel: buttonLabel || 'Ver Opções',
    options,
  };
  if (title) payload.title = title;

  const res = await fetch(`https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/send-option-list`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'client-token': clientToken,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const body = await res.text();
    return { success: false, error: `Z-API ${res.status}: ${body}` };
  }

  const data = await res.json();
  return { success: true, messageId: data.messageId, provider: 'z-api' };
}

/** Envia enquete (poll) via Z-API (/send-poll). */
async function sendPollViaZApi(phone: string, message: string, poll: { name: string }[]) {
  const creds = await getZApiCredentials();
  if (!creds) {
    return { success: false, error: 'Z-API não configurada.' };
  }

  const { instanceId, instanceToken, clientToken } = creds;

  const res = await fetch(`https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/send-poll`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'client-token': clientToken,
    },
    body: JSON.stringify({ phone, message, poll, pollMaxOptions: 1 }),
  });

  if (!res.ok) {
    const body = await res.text();
    return { success: false, error: `Z-API ${res.status}: ${body}` };
  }

  const data = await res.json();
  return { success: true, messageId: data.messageId, provider: 'z-api' };
}

/** Envia link com preview (card) via Z-API (/send-link). */
async function sendLinkViaZApi(phone: string, message: string, image: string, linkUrl: string, title: string, linkDescription: string) {
  const creds = await getZApiCredentials();
  if (!creds) {
    return { success: false, error: 'Z-API não configurada.' };
  }

  const { instanceId, instanceToken, clientToken } = creds;

  const res = await fetch(`https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/send-link`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'client-token': clientToken,
    },
    body: JSON.stringify({
      phone,
      message,
      image,
      linkUrl,
      title,
      linkDescription,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    return { success: false, error: `Z-API ${res.status}: ${body}` };
  }

  const data = await res.json();
  return { success: true, messageId: data.messageId, provider: 'z-api' };
}

/** Envia imagem via Z-API. */
async function sendImageViaZApi(phone: string, imageBase64: string, caption: string) {
  const creds = await getZApiCredentials();
  if (!creds) {
    return { success: false, error: 'Z-API não configurada.' };
  }

  const { instanceId, instanceToken, clientToken } = creds;

  // Se vier "data:image/png;base64,xxxxx", extrai o xxxxx
  const base64Data = imageBase64.includes('base64,') ? imageBase64.split('base64,')[1] : imageBase64;

  const res = await fetch(`https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/send-image`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'client-token': clientToken,
    },
    body: JSON.stringify({
      phone,
      image: `data:image/png;base64,${base64Data}`,
      caption,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    return { success: false, error: `Z-API ${res.status}: ${body}` };
  }

  const data = await res.json();
  return { success: true, messageId: data.messageId, provider: 'z-api' };
}

/** Envia documento (PDF) via Z-API. */
async function sendDocumentViaZApi(phone: string, documentBase64: string, extension: string, fileName: string, caption: string) {
  const creds = await getZApiCredentials();
  if (!creds) {
    return { success: false, error: 'Z-API não configurada.' };
  }

  const { instanceId, instanceToken, clientToken } = creds;

  const base64Data = documentBase64.includes('base64,') ? documentBase64.split('base64,')[1] : documentBase64;
  
  // Z-API endpoint para enviar documento é: /send-document/{extension}
  const ext = extension.replace(/^\./, '') || 'pdf';

  const res = await fetch(`https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/send-document/${ext}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'client-token': clientToken,
    },
    body: JSON.stringify({
      phone,
      document: `data:application/${ext};base64,${base64Data}`,
      fileName,
      caption,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    return { success: false, error: `Z-API ${res.status}: ${body}` };
  }

  const data = await res.json();
  return { success: true, messageId: data.messageId, provider: 'z-api' };
}

/** Exclui mensagem via Z-API ("Apagar para todos"). */
async function deleteMessageViaZApi(phone: string, messageId: string, deleteForMe: boolean = false) {
  const creds = await getZApiCredentials();
  if (!creds) {
    return { success: false, error: 'Z-API não configurada.' };
  }

  const { instanceId, instanceToken, clientToken } = creds;
  const cleanPhone = normalizePhone(phone);

  const url = `https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/messages?messageId=${encodeURIComponent(messageId)}&phone=${encodeURIComponent(cleanPhone)}&owner=true&deleteForMe=${deleteForMe ? 'true' : 'false'}`;

  const res = await fetch(url, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      'client-token': clientToken,
    },
  });

  if (!res.ok) {
    const body = await res.text();
    return { success: false, error: `Z-API DELETE ${res.status}: ${body}` };
  }

  const data = await res.json().catch(() => ({}));
  return { success: true, ...data, provider: 'z-api' };
}

/** Verifica conexão da Evolution API. */
async function checkEvolutionConnection() {
  // @ts-ignore Deno.env
  const baseUrl = (Deno.env.get('EVOLUTION_BASE_URL') || '').replace(/\/+$/, '');
  // @ts-ignore Deno.env
  const apiKey = Deno.env.get('EVOLUTION_API_KEY') || '';
  // @ts-ignore Deno.env
  const instance = Deno.env.get('EVOLUTION_INSTANCE') || 'default';

  if (!baseUrl) return { connected: false, error: 'EVOLUTION_BASE_URL não configurada.' };

  const res = await fetch(`${baseUrl}/instance/connectionState/${instance}`, {
    headers: { apikey: apiKey },
  });

  if (!res.ok) return { connected: false, error: `HTTP ${res.status}` };

  const data = await res.json();
  const state = data.instance?.state || data.state;
  return {
    connected: state === 'open',
    instanceName: instance,
    phoneNumber: data.instance?.phoneNumber,
  };
}

/** Verifica conexão da Z-API. */
async function checkZApiConnection() {
  const creds = await getZApiCredentials();
  if (!creds) return { connected: false, error: 'Z-API não configurada.' };

  const { instanceId, instanceToken, clientToken } = creds;

  const res = await fetch(`https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/status`, {
    headers: { 'client-token': clientToken },
  });

  if (!res.ok) {
    const rawBody = await res.text();
    return { connected: false, error: `HTTP ${res.status}`, zapiBody: rawBody };
  }

  const data = await res.json();
  return {
    connected: data.connected ?? false,
    phoneNumber: data.phone,
  };
}

/** Lista os grupos e listas de transmissão do WhatsApp via Z-API. */
async function listZApiGroups() {
  const creds = await getZApiCredentials();
  if (!creds) return { success: false, error: 'Z-API não configurada.' };

  const { instanceId, instanceToken, clientToken } = creds;

  const groups: Array<{ id: string; name: string; type?: 'group' | 'broadcast' }> = [];
  const seenIds = new Set<string>();

  // 1. Tentar consultar endpoint específico de broadcasts/listas da Z-API (se habilitado)
  try {
    const broadcastEndpoints = [
      `https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/broadcasts`,
      `https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/broadcast`,
    ];
    for (const bUrl of broadcastEndpoints) {
      const bRes = await fetch(bUrl, { headers: { 'client-token': clientToken } });
      if (bRes.ok) {
        const bData = await bRes.json();
        const bList = Array.isArray(bData) ? bData : (bData.broadcasts || bData.data || bData.items || []);
        if (Array.isArray(bList) && bList.length > 0) {
          for (const b of bList) {
            const id = b.phone || b.id || b.broadcastId;
            const name = b.name || b.nameList || b.subject || 'Lista de Transmissão';
            if (id && !seenIds.has(id)) {
              seenIds.add(id);
              groups.push({ id, name: `📢 [Lista] ${name}`, type: 'broadcast' });
            }
          }
          break;
        }
      }
    }
  } catch (e) {
    console.warn('[listZApiGroups] Falha opcional ao consultar endpoint de broadcasts:', e);
  }

  // 2. Pagina os chats e captura tanto grupos (isGroup) quanto listas de transmissão (@broadcast ou isBroadcast)
  for (let page = 1; page <= 20; page++) {
    const res = await fetch(
      `https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/chats?page=${page}&pageSize=100`,
      { headers: { 'client-token': clientToken } }
    );
    if (!res.ok) {
      const rawBody = await res.text();
      return { success: false, error: `HTTP ${res.status}`, zapiBody: rawBody };
    }
    const chats = await res.json();
    if (!Array.isArray(chats) || chats.length === 0) break;
    for (const c of chats) {
      const isGroup = c.isGroup === true || c.isGroup === 'true';
      const phoneStr = String(c.phone || c.id || '');
      const isBroadcast = c.isBroadcast === true || 
                          c.isBroadcast === 'true' || 
                          c.broadcast === true ||
                          phoneStr.toLowerCase().includes('broadcast');

      if (isGroup || isBroadcast) {
        const id = c.phone || c.id;
        if (id && !seenIds.has(id)) {
          seenIds.add(id);
          const prefix = isBroadcast ? '📢 [Lista] ' : '👥 [Grupo] ';
          groups.push({ 
            id, 
            name: `${prefix}${c.name || 'Sem Nome'}`, 
            type: isBroadcast ? 'broadcast' : 'group' 
          });
        }
      }
    }
    if (chats.length < 100) break;
  }
  return { success: true, groups };
}

/** Enriquece os nomes de perfil (pushName/notifyName) dos participantes usando contatos e chats da Z-API. */
async function enrichZApiParticipants(instanceId: string, instanceToken: string, clientToken: string, participants: any[], groupId?: string) {
  if (!Array.isArray(participants) || participants.length === 0) return [];
  
  const contactsMap = new Map<string, { name?: string; pushName?: string; notifyName?: string }>();
  const baseUrl = `https://api.z-api.io/instances/${instanceId}/token/${instanceToken}`;
  const headers = { 'client-token': clientToken };

  // 1. Carregar lista de contatos completa (/contacts) — inclui todos os contatos com "notify" (pushName)
  try {
    const contactsRes = await fetch(`${baseUrl}/contacts`, { headers });
    if (contactsRes.ok) {
      const contacts = await contactsRes.json();
      if (Array.isArray(contacts)) {
        contacts.forEach((c: any) => {
          const rawP = (c.phone || c.id || '').replace(/\D/g, '');
          const cleanP = rawP.startsWith('55') && rawP.length > 11 ? rawP.slice(2) : rawP;
          const info = {
            name: c.name || c.contactName || c.short,
            pushName: c.notify || c.pushName || c.name,
            notifyName: c.notify || c.notifyName,
          };
          if (rawP) contactsMap.set(rawP, info);
          if (cleanP && cleanP !== rawP) contactsMap.set(cleanP, info);
        });
      }
    }
  } catch (e) {
    console.warn('[enrich] Falha ao buscar /contacts Z-API:', e);
  }

  // 2. Complementar com cache de chats (captura pushName de conversas recentes)
  try {
    const chatsRes = await fetch(`${baseUrl}/chats?page=1&pageSize=300`, { headers });
    if (chatsRes.ok) {
      const chats = await chatsRes.json();
      if (Array.isArray(chats)) {
        chats.forEach((c: any) => {
          if (c.isGroup) return;
          const rawP = (c.phone || c.id || '').replace(/\D/g, '');
          const cleanP = rawP.startsWith('55') && rawP.length > 11 ? rawP.slice(2) : rawP;
          if (!rawP) return;
          // Só preenche se não tiver info de contato melhor
          if (!contactsMap.has(rawP) && !contactsMap.has(cleanP)) {
            const info = {
              name: c.name || c.contactName,
              pushName: c.pushName || c.notifyName || c.name,
              notifyName: c.notifyName || c.pushName,
            };
            if (rawP) contactsMap.set(rawP, info);
            if (cleanP && cleanP !== rawP) contactsMap.set(cleanP, info);
          }
        });
      }
    }
  } catch (e) {
    console.warn('[enrich] Falha ao buscar /chats Z-API:', e);
  }

  // 3. Mapear participantes e buscar individualmente os que ficaram sem nome
  const enriched = participants.map((p: any) => {
    const rawP = (p.phone || p.id || '').replace(/\D/g, '');
    const cleanP = rawP.startsWith('55') && rawP.length > 11 ? rawP.slice(2) : rawP;
    const extra = contactsMap.get(rawP) || contactsMap.get(cleanP);

    // Filtrar nomes que são na verdade telefones
    const rawName = (p.name || '');
    const effectiveName = isPhoneString(rawName) ? '' : rawName;
    const rawPush = (p.pushName || p.notifyName || '');
    const effectivePush = isPhoneString(rawPush) ? '' : rawPush;
    const extraName = (extra?.name || '');
    const effectiveExtraName = isPhoneString(extraName) ? '' : extraName;
    const extraPush = (extra?.pushName || '');
    const effectiveExtraPush = isPhoneString(extraPush) ? '' : extraPush;

    const pName = effectiveName || effectivePush || effectiveExtraName || effectiveExtraPush || '';
    const pPush = effectivePush || effectiveExtraPush || (extra?.notifyName && !isPhoneString(extra.notifyName) ? extra.notifyName : '') || '';

    const needsFetch = !pName && !pPush;
    if (needsFetch) {
      console.log(`[enrich] Participante sem nome: phone=${rawP}, p.name="${p.name}", p.pushName="${p.pushName}", extra=${JSON.stringify(extra)}`);
    }

    return {
      ...p,
      phone: p.phone || p.id || '',
      name: pName || pPush || '',
      pushName: pPush || '',
      notifyName: p.notifyName || extra?.notifyName || '',
      _needsFetch: needsFetch,
      _rawPhone: rawP,
    };
  });

  // 4. Buscar perfil individual para participantes sem nome via /contacts/{phone} e /chat-messages/{groupId}
  const needsFetch = enriched.filter(p => p._needsFetch && p._rawPhone);
  console.log(`[enrich] Total participantes: ${enriched.length}, sem nome (needsFetch): ${needsFetch.length}`);

  if (needsFetch.length > 0) {
    // 4a. Tentar resgatar stanzas de pushname no historico do grupo
    if (groupId) {
      try {
        const msgRes = await fetch(`${baseUrl}/chat-messages/${groupId}?amount=200`, { headers });
        if (msgRes.ok) {
          const messages = await msgRes.json();
          if (Array.isArray(messages)) {
            messages.forEach((msg: any) => {
              const senderPhone = (msg.participant || msg.author || msg.phone || '').replace(/\D/g, '');
              const senderPush = msg.senderName || msg.pushName || msg.notifyName || '';
              if (senderPhone && senderPush && !isPhoneString(senderPush)) {
                const target = enriched.find(ep => ep._rawPhone && (ep._rawPhone.includes(senderPhone) || senderPhone.includes(ep._rawPhone)));
                if (target && (!target.name || !target.pushName)) {
                  target.name = senderPush;
                  target.pushName = senderPush;
                  target.notifyName = senderPush;
                  target._needsFetch = false;
                  console.log(`[enrich] Encontrado pushName no histórico do grupo para ${senderPhone}: "${senderPush}"`);
                }
              }
            });
          }
        }
      } catch (e) {
        console.warn('[enrich] Erro ao buscar chat-messages do grupo:', e);
      }
    }

    const remainingNeedsFetch = enriched.filter(p => p._needsFetch && p._rawPhone);

    if (remainingNeedsFetch.length > 0) {
      const batchSize = 15;
      for (let i = 0; i < remainingNeedsFetch.length && i < 60; i += batchSize) {
        const batch = remainingNeedsFetch.slice(i, i + batchSize);
        const results = await Promise.allSettled(
          batch.map(async (p) => {
            const phone55 = p._rawPhone.startsWith('55') ? p._rawPhone : `55${p._rawPhone}`;
            try {
              const res = await fetch(`${baseUrl}/contacts/${phone55}`, { headers });
              let data: any = null;
              if (res.ok) {
                data = await res.json();
              }
              if (!data || (!data.notify && !data.pushName && !data.name)) {
                // Fallback: Tenta /chats/{phone55} para resgatar pushName/nome de conversa
                const chatRes = await fetch(`${baseUrl}/chats/${phone55}`, { headers });
                if (chatRes.ok) {
                  const chatData = await chatRes.json();
                  data = { ...(data || {}), ...chatData };
                }
              }
              return { phone: p._rawPhone, data };
            } catch (e) {
              console.warn(`[enrich] /contacts/${phone55} => Error:`, e);
            }
            return null;
          })
        );
        results.forEach((r) => {
          if (r.status === 'fulfilled' && r.value?.data) {
            const { phone, data } = r.value;
            const target = enriched.find(ep => ep._rawPhone === phone);
            if (target) {
              const notify = data.notify || data.pushName || data.name || data.short || '';
              const effectiveNotify = isPhoneString(notify) ? '' : notify;
              if (effectiveNotify) {
                target.name = effectiveNotify;
                target.pushName = effectiveNotify;
                target.notifyName = data.notify || '';
              }
            }
          }
        });
      }
    }
  }

  // Limpar campos internos antes de retornar
  return enriched.map(({ _needsFetch, _rawPhone, ...rest }) => rest);
}

/** Busca os metadados e membros de um grupo no Z-API por ID ou Nome. */
async function fetchZApiGroupMetadata(groupQuery: string) {
  const creds = await getZApiCredentials();
  if (!creds) {
    return { success: false, error: 'Z-API não configurada (chaves ausentes no ambiente ou app_settings).' };
  }

  const { instanceId, instanceToken, clientToken } = creds;
  const target = (groupQuery || '').trim();

  if (!target) {
    return { success: false, error: 'Nome ou ID do grupo é obrigatório.' };
  }

  // 1. Tentar buscar direto se parecer um ID numérico / @g.us
  try {
    const directRes = await fetch(
      `https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/group-metadata/${target}`,
      { headers: { 'client-token': clientToken } }
    );
    if (directRes.ok) {
      const data = await directRes.json();
      const enriched = await enrichZApiParticipants(instanceId, instanceToken, clientToken, data.participants || [], target);
      return { success: true, groupName: data.name || data.subject || target, participants: enriched };
    }
  } catch (e) {
    // Prossegue para busca na lista de chats
  }

  // 2. Buscar chats para localizar o grupo pelo nome
  try {
    const targetLower = target.toLowerCase();
    for (let page = 1; page <= 10; page++) {
      const chatsRes = await fetch(
        `https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/chats?page=${page}&pageSize=100`,
        { headers: { 'client-token': clientToken } }
      );
      if (!chatsRes.ok) break;
      const chats = await chatsRes.json();
      if (!Array.isArray(chats) || chats.length === 0) break;

      const found = chats.find((c: any) =>
        (c.isGroup === true || c.isGroup === 'true') &&
        ((c.name || '').toLowerCase().includes(targetLower) || c.phone === target || c.id === target)
      );

      if (found?.phone || found?.id) {
        const groupId = found.phone || found.id;
        const metaRes = await fetch(
          `https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/group-metadata/${groupId}`,
          { headers: { 'client-token': clientToken } }
        );
        if (metaRes.ok) {
          const data = await metaRes.json();
          const enriched = await enrichZApiParticipants(instanceId, instanceToken, clientToken, data.participants || [], groupId);
          return { success: true, groupName: data.name || found.name || target, participants: enriched };
        }
      }

      if (chats.length < 100) break;
    }
  } catch (e) {
    return { success: false, error: `Erro ao buscar grupo no Z-API: ${(e as Error).message}` };
  }

  return { success: false, error: `Grupo "${target}" não foi encontrado no Z-API.` };
}

serve(async (req: Request) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(JSON.stringify({ success: true, message: 'CORS OK' }), { headers: getCorsHeaders(req), status: 200 });
  }

  try {
    const body = await req.json();
    // @ts-ignore Deno.env
    const provider = Deno.env.get('WHATSAPP_PROVIDER') || 'evolution';

    // Se não for cron com service_role (que passa sem JWT na autorização padrão, ou com JWT admin),
    // verifica via `verifyCallerIsEditor`
    const origin = req.headers.get('Origin') || '';
    const isBrowserRequest = origin || req.headers.has('Authorization');

    // ── [SECURITY] Server-side 2FA OTP request ──
    // Moved UP so non-editors can access it (JWT is validated inside the block)
    if (body.action === 'request_2fa') {
      const twoFaPhone = (body.phone || '').trim();
      if (!twoFaPhone || twoFaPhone.replace(/\D/g, '').length < 10) {
        return new Response(
          JSON.stringify({ success: false, error: 'invalid_phone' }),
          { status: 400, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } }
        );
      }

      const authHeader = req.headers.get('Authorization');
      if (!authHeader) {
        return new Response(
          JSON.stringify({ success: false, error: 'Missing Authorization header' }),
          { status: 401, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } }
        );
      }
      const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();

      // @ts-ignore Deno.env
      const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
      // @ts-ignore Deno.env
      const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';

      const userClient = createClient(supabaseUrl, supabaseAnonKey, {
        auth: { persistSession: false },
      });
      const { data: { user }, error: userError } = await userClient.auth.getUser(jwt);
      if (userError || !user) {
        return new Response(JSON.stringify({ success: false, error: 'not_authenticated' }),
          { status: 401, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } });
      }
      const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
      if (!serviceKey) {
        return new Response(JSON.stringify({ success: false, error: 'rpc_failed' }),
          { status: 500, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } });
      }
      const serviceClient = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
      const { data: rpcData, error: rpcError } = await serviceClient.rpc('create_whatsapp_auth_request_for_profile', {
        p_profile_id: user.id,
        p_phone: twoFaPhone,
      });

      if (rpcError) {
        console.error('[2FA] RPC error:', rpcError);
        return new Response(
          JSON.stringify({ success: false, error: 'rpc_failed' }),
          { status: 500, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } }
        );
      }

      const rpcResult = rpcData as { success?: boolean; error?: string; code?: string; message?: string } || {};
      if (!rpcResult.success) {
        return new Response(
          JSON.stringify({ success: false, error: rpcResult.error || 'unknown', message: rpcResult.message }),
          { status: 200, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } }
        );
      }

      const serverCode = rpcResult.code;
      if (!serverCode) {
        return new Response(
          JSON.stringify({ success: false, error: 'internal_no_code' }),
          { status: 500, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } }
        );
      }

      // @ts-ignore Deno.env
      const provider = Deno.env.get('WHATSAPP_PROVIDER') || 'evolution';
      const msg = `*RVM Designações*\n\nSeu código de acesso é: *${serverCode}*\n\n_Não compartilhe este código com ninguém._`;
      
      let sendRes;
      if (provider === 'meta-cloud') {
        sendRes = await sendViaMeta(twoFaPhone, msg);
      } else if (provider === 'z-api') {
        sendRes = await sendViaZApi(twoFaPhone, msg);
      } else {
        sendRes = await sendViaEvolution(twoFaPhone, msg);
      }

      return new Response(
        JSON.stringify({ success: true, warning: sendRes.success ? undefined : 'send_failed' }),
        { status: 200, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } }
      );
    }

    let isEditor = false;
    let authErrorDetail = '';
    if (isBrowserRequest) {
      try {
        const authRes = await verifyCallerIsEditor(req);
        isEditor = authRes.authorized;
        if (!isEditor) {
          authErrorDetail = authRes.error || 'Unknown auth error';
        }
      } catch (err) {
        isEditor = false;
        authErrorDetail = err instanceof Error ? err.message : String(err);
      }
    } else {
      isEditor = true; // Internal chron jobs
    }

    // ── Check connection ──
    if (body.action === 'check-connection') {
      if (!isEditor) {
        return new Response(JSON.stringify({ success: false, error: 'Unauthorized' }), { status: 200, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } });
      }
      if (provider === 'evolution') {
        const status = await checkEvolutionConnection();
        return new Response(JSON.stringify(status), {
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      }
      const status = await checkZApiConnection();
      return new Response(JSON.stringify(status), {
        headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
      });
    }

    // ── List groups ──
    if (body.action === 'list-groups') {
      if (!isEditor) {
        return new Response(JSON.stringify({ success: false, error: 'Unauthorized' }), { status: 200, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } });
      }
      const result = await listZApiGroups();
      return new Response(JSON.stringify(result), {
        headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
      });
    }

    // ── Fetch group metadata & participants ──
    if (body.action === 'fetch-group-metadata') {
      if (!isEditor) {
        return new Response(JSON.stringify({ success: false, error: 'Unauthorized' }), { status: 401, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } });
      }
      const groupQuery = body.groupQuery || body.group || '';
      const result = await fetchZApiGroupMetadata(groupQuery);
      return new Response(JSON.stringify(result), {
        status: result.success ? 200 : 400,
        headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
      });
    }

    // ── Atualizar Webhook de Recebimento na Z-API ──
    if (body.action === 'update-zapi-webhook') {
      const creds = await getZApiCredentials();
      if (!creds) {
        return new Response(JSON.stringify({ success: false, error: 'Credenciais Z-API não encontradas.' }), {
          status: 200, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' }
        });
      }
      const { instanceId, instanceToken, clientToken } = creds;
      const targetUrl = body.url || 'https://pevstuyzlewvjidjkmea.supabase.co/functions/v1/zapi-smart-webhook';

      // 1. Atualizar webhook de mensagens recebidas
      const updateReceived = await fetch(`https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/update-webhook-received`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'client-token': clientToken,
        },
        body: JSON.stringify({ value: targetUrl }),
      });
      const receivedText = await updateReceived.text();

      // 2. Atualizar todos os webhooks (garante entrega de enquetes, status e mensagens)
      const updateAll = await fetch(`https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/update-every-webhooks`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'client-token': clientToken,
        },
        body: JSON.stringify({ value: targetUrl }),
      });
      const allText = await updateAll.text();

      // 3. Atualizar notificar enviadas por mim também (essencial para testes no próprio número e botões)
      const updateNotify = await fetch(`https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/update-notify-sent-by-me`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'client-token': clientToken,
        },
        body: JSON.stringify({ notifySentByMe: true }),
      });
      const notifyText = await updateNotify.text();

      return new Response(JSON.stringify({
        success: updateReceived.ok || updateAll.ok,
        updateReceived: { status: updateReceived.status, result: receivedText },
        updateEveryWebhooks: { status: updateAll.status, result: allText },
        updateNotifySentByMe: { status: updateNotify.status, result: notifyText },
        instanceId: instanceId.slice(0, 6) + '...'
      }), {
        status: 200, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' }
      });
    }

    // ── Excluir mensagem via Z-API ("Apagar para todos") ──
    if (body.action === 'delete-message') {
      const { messageId, phone, deleteForMe } = body;
      if (!messageId || !phone) {
        return new Response(
          JSON.stringify({ success: false, error: 'Campos "messageId" e "phone" são obrigatórios para exclusão.' }),
          { status: 200, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } }
        );
      }

      if (!isEditor) {
        // Fallback: se o telefone de destino pertence a um publicador verificado, permite exclusão
        const cleanPhone = normalizePhone(phone).replace(/\D/g, '');
        // @ts-ignore Deno.env
        const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
        // @ts-ignore Deno.env
        const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY') || '';
        const adminClient = createClient(supabaseUrl, supabaseKey);

        const { data: pubs } = await adminClient.from('publishers').select('data');
        let isVerifiedTarget = false;
        if (pubs) {
          isVerifiedTarget = pubs.some((p: any) => {
            const pPhone = (p.data?.phone || p.data?.contact_phone || '').replace(/\D/g, '');
            return pPhone && (pPhone === cleanPhone || pPhone.endsWith(cleanPhone) || cleanPhone.endsWith(pPhone));
          });
        }

        if (!isVerifiedTarget) {
          return new Response(
            JSON.stringify({ success: false, error: `Unauthorized to delete message. Editor check failed: ${authErrorDetail}` }),
            { status: 200, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } }
          );
        }
      }

      const result = await deleteMessageViaZApi(phone, messageId, deleteForMe === true);
      return new Response(JSON.stringify(result), {
        status: 200,
        headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
      });
    }

    // ── Update push name from WA Web Robot ──
    if (body.action === 'update-push-name') {
      console.log(`[robot] PushName capturado para ${body.phone}: "${body.pushName}"`);
      return new Response(JSON.stringify({ success: true, phone: body.phone, pushName: body.pushName }), {
        headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
      });
    }

    // ── Executar Robô de Varredura/Captura Z-API (Backend 2-Pass Deep Resolution) ──
    if (body.action === 'run-zapi-robot') {
      const groupQuery = body.groupQuery || body.group || 'Congregação Parque Jacaraípe';
      console.log(`[robot] Executando varredura automatizada backend (Passo 1 + Passo 2 Deep Resolution) para grupo: "${groupQuery}"`);
      
      const result = await fetchZApiGroupMetadata(groupQuery);
      const participants = result.participants || [];

      // Identifica participantes que permaneceram sem nome após o Passo 1
      const unresolved = participants.filter((p: any) => !p.name && !p.pushName);
      console.log(`[robot] Passo 1 concluído. Total: ${participants.length}, Sem Nome remanescentes: ${unresolved.length}`);

      if (unresolved.length > 0 && result.success) {
        const creds = await getZApiCredentials();
        if (creds) {
          const { instanceId, instanceToken, clientToken } = creds;
          const headers = { 'client-token': clientToken };

          // Passo 2: Tenta resgatar histórico de mensagens e perfil público na Z-API para os números não encontrados
          for (const unres of unresolved) {
            const cleanP = (unres.phone || unres.id || '').replace(/\D/g, '');
            const phone55 = cleanP.startsWith('55') ? cleanP : `55${cleanP}`;
            
            try {
              // 1. Tentar buscar /chats/{phone55}
              const chatRes = await fetch(`https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/chats/${phone55}`, { headers });
              if (chatRes.ok) {
                const cData = await chatRes.json();
                const notify = cData.name || cData.pushName || cData.notify || '';
                if (notify && !isPhoneString(notify)) {
                  unres.name = notify;
                  unres.pushName = notify;
                  console.log(`[robot] Passo 2 Deep Resolution via /chats encontrou nome para ${cleanP}: "${notify}"`);
                  continue;
                }
              }

              // 2. Tentar resgatar nome do remetente no histórico de mensagens /chat-messages/{phone55}
              const msgRes = await fetch(`https://api.z-api.io/instances/${instanceId}/token/${instanceToken}/chat-messages/${phone55}?amount=10`, { headers });
              if (msgRes.ok) {
                const msgData = await msgRes.json();
                if (Array.isArray(msgData)) {
                  for (const msg of msgData) {
                    const sender = msg.senderName || msg.pushName || msg.notifyName || '';
                    if (sender && !isPhoneString(sender)) {
                      unres.name = sender;
                      unres.pushName = sender;
                      console.log(`[robot] Passo 2 Deep Resolution via /chat-messages encontrou nome para ${cleanP}: "${sender}"`);
                      break;
                    }
                  }
                }
              }
            } catch (e) {
              console.warn(`[robot] Passo 2 erro no telefone ${cleanP}:`, e);
            }
          }
        }
      }

      // ── Passo 3: Auto-Binding e Gravacao automatica no Supabase Postgres ──
      let autoBoundCount = 0;
      try {
        // @ts-ignore Deno.env
        const supabaseUrl = Deno.env.get('SUPABASE_URL');
        // @ts-ignore Deno.env
        const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY');

        if (supabaseUrl && supabaseKey) {
          const supabaseClient = createClient(supabaseUrl, supabaseKey);
          const { data: pubs } = await supabaseClient.from('publishers').select('id, data');
          
          if (pubs && Array.isArray(pubs)) {
            for (const p of participants) {
              const pName = (p.name || p.pushName || p.notifyName || '').replace(/^~/, '').trim();
              const pPhone = (p.phone || p.id || '').replace(/\D/g, '');
              
              if (pName && pPhone && !isPhoneString(pName)) {
                const normName = removeAccents(pName);
                
                // Procura publicador por nome correspondente no RVM
                const matchPub = pubs.find(pub => {
                  const pubName = removeAccents(pub.data?.name || '');
                  return pubName && (pubName.includes(normName) || normName.includes(pubName));
                });

                if (matchPub) {
                  const currentPhone = (matchPub.data?.phone || matchPub.data?.contact_phone || '').replace(/\D/g, '');
                  if (!currentPhone || currentPhone !== pPhone) {
                    const rawPhone = pPhone.startsWith('55') && pPhone.length > 11 ? pPhone.slice(2) : pPhone;
                    const formattedPhone = rawPhone.length === 11 
                      ? `(${rawPhone.slice(0,2)}) ${rawPhone.slice(2,7)}-${rawPhone.slice(7)}`
                      : pPhone;

                    const updatedData = { ...(matchPub.data || {}), phone: formattedPhone, contact_phone: formattedPhone };

                    await supabaseClient.from('publishers').update({ data: updatedData }).eq('id', matchPub.id);
                    await supabaseClient.from('rm.publishers').update({ phone: formattedPhone }).eq('id', matchPub.id);
                    
                    p.matchedPubId = matchPub.id;
                    p.matchedPubName = matchPub.data?.name;
                    p.autoBound = true;
                    autoBoundCount++;
                    console.log(`[robot] Passo 3 Auto-Bound: Vinculado ${pName} (${formattedPhone}) a ${matchPub.data?.name}`);
                  }
                }
              }
            }
          }
        }
      } catch (bindErr) {
        console.warn('[robot] Erro no Passo 3 Auto-Binding:', bindErr);
      }

      const finalUnresolved = participants.filter((p: any) => !p.name && !p.pushName);
      const unresolvedPhones = finalUnresolved.map((p: any) => (p.phone || p.id || '').replace(/\D/g, ''));

      return new Response(JSON.stringify({
        success: result.success,
        groupName: result.groupName,
        totalParticipants: participants.length,
        unresolvedCount: finalUnresolved.length,
        unresolvedPhones: unresolvedPhones,
        needsDomSearch: finalUnresolved.length > 0,
        autoBoundCount: autoBoundCount,
        participants: participants,
        executedAt: new Date().toISOString()
      }), {
        headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
      });
    }

    const { phone, message, image, caption, action, referenceMessageId } = body;

    if (!phone) {
      return new Response(
        JSON.stringify({ success: false, error: 'Campo "phone" é obrigatório.' }),
        { status: 200, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } }
      );
    }

    const normalizedPhone = normalizePhone(phone);
    
    // [SECURITY] Se não for editor, checar se target é publicador verificado
    if (!isEditor) {
      const cleanPhone = normalizedPhone.replace(/\D/g, '');
      // @ts-ignore Deno.env
      const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
      // @ts-ignore Deno.env
      const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY') || '';
      const adminClient = createClient(supabaseUrl, supabaseKey);
      
      const { data: pubs } = await adminClient.from('publishers').select('data');
      let isVerifiedTarget = false;
      if (pubs) {
        isVerifiedTarget = pubs.some((p: any) => {
          const pPhone = (p.data?.phone || p.data?.contact_phone || '').replace(/\D/g, '');
          return pPhone && (pPhone === cleanPhone || pPhone.endsWith(cleanPhone) || cleanPhone.endsWith(pPhone));
        });
      }

      // Se for mensagem de grupo (length > 13) e não editor, bloquear.
      if (!isVerifiedTarget || cleanPhone.length > 13) {
        return new Response(
          JSON.stringify({ 
            success: false, 
            error: `Unauthorized to message this destination. Editor check failed because: ${authErrorDetail}`
          }),
          { status: 200, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } }
        );
      }
    }

    let result;

    if (action === 'send-image' || image) {
      if (!image) {
        return new Response(
          JSON.stringify({ success: false, error: 'Campo "image" é obrigatório para envio de imagem.' }),
          { status: 200, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } }
        );
      }
      result = await sendImageViaZApi(normalizedPhone, image, caption || '');
    } else if (action === 'send-document') {
      if (!body.document || !body.fileName) {
        return new Response(
          JSON.stringify({ success: false, error: 'Campos "document" e "fileName" são obrigatórios para envio de documento.' }),
          { status: 200, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } }
        );
      }
      result = await sendDocumentViaZApi(normalizedPhone, body.document, body.extension || 'pdf', body.fileName, caption || '');
    } else if (action === 'send-button-list' || (body.buttons && Array.isArray(body.buttons))) {
      result = await sendButtonListViaZApi(normalizedPhone, message || '', body.buttons);
    } else if (action === 'send-button-actions' || (body.buttonActions && Array.isArray(body.buttonActions))) {
      result = await sendButtonActionsViaZApi(normalizedPhone, message || '', body.buttonActions, referenceMessageId);
    } else if (action === 'send-option-list' || (body.options && Array.isArray(body.options))) {
      result = await sendOptionListViaZApi(
        normalizedPhone,
        message || '',
        body.title || '',
        body.buttonLabel || 'Ver Opções',
        body.options
      );
    } else if (action === 'send-poll' || (body.poll && Array.isArray(body.poll))) {
      result = await sendPollViaZApi(normalizedPhone, message || 'Como você responde à sua designação?', body.poll);
    } else if (action === 'send-link' || (body.linkUrl && (body.title || body.linkDescription))) {
      result = await sendLinkViaZApi(
        normalizedPhone,
        message || '',
        body.image || '',
        body.linkUrl,
        body.title || '',
        body.linkDescription || ''
      );
    } else {
      if (!message) {
        return new Response(
          JSON.stringify({ success: false, error: 'Campo "message" é obrigatório para envio de texto.' }),
          { status: 200, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } }
        );
      }
      if (provider === 'meta-cloud') {
        result = await sendViaMeta(normalizedPhone, message);
      } else if (provider === 'z-api' || (await getZApiCredentials())) {
        result = await sendViaZApi(normalizedPhone, message, referenceMessageId);
      } else {
        result = await sendViaEvolution(normalizedPhone, message);
      }
    }

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Error no envio via WhatsApp:', error);
    return new Response(
      JSON.stringify({ success: false, error: error instanceof Error ? error.message : String(error) }),
      { status: 200, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } }
    );
  }
});
