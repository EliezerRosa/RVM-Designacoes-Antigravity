// @ts-ignore
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
// @ts-ignore
import { createClient as sdkCreateClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";
import { serverKey, publicKey, apiHeaders, internalHeaders, isInternal, wrapClient } from '../_shared/credentials.ts';
const createClient = wrapClient(sdkCreateClient);
const readEnv = (name: string) => Deno.env.get(name);

// ============================================================================
// Supabase Client Initialization
// ============================================================================
// @ts-ignore
const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
// @ts-ignore
const supabaseServiceKey = serverKey(readEnv) || "";
const supabase = createClient(supabaseUrl, supabaseServiceKey);

// ============================================================================
// Tipos e Helpers
// ============================================================================
interface ZApiPayload {
  phone?: string;
  senderPhone?: string;
  fromMe?: boolean;
  isGroup?: boolean;
  messageId?: string;
  referenceMessageId?: string;
  type?: string;
  text?: { message?: string };
  message?: string;
  quotedMsg?: {
    messageId?: string;
    caption?: string;
    text?: string;
  };
  buttonsResponseMessage?: {
    buttonId?: string;
    message?: string;
  };
  reaction?: {
    value?: string;
    messageId?: string;
  };
  reactionMessage?: {
    value?: string;
    messageId?: string;
  };
}

const DEFAULT_EXTERNAL_ORIGIN_LABEL = "App-Terceiros";
const DEFAULT_INTERNAL_ORIGIN_LABEL = "App-Nosso";

let originLabelsCache: { value: { external: string; internal: string }; expiresAt: number } | null = null;

function isExternalSyncSource(source?: string | null): boolean {
  const norm = String(source || "").trim().toLowerCase();
  return norm === "external_sync" || norm.endsWith("-sync-inbound");
}

async function getOriginLabelsFromSettings(): Promise<{ external: string; internal: string }> {
  const now = Date.now();
  if (originLabelsCache && now < originLabelsCache.expiresAt) {
    return originLabelsCache.value;
  }
  const fallback = {
    external: DEFAULT_EXTERNAL_ORIGIN_LABEL,
    internal: DEFAULT_INTERNAL_ORIGIN_LABEL,
  };
  try {
    const { data } = await supabase
      .from("app_settings")
      .select("value")
      .eq("key", "external_app_link_config")
      .maybeSingle();
    const val = (data?.value && typeof data.value === "object") ? (data.value as Record<string, unknown>) : null;
    const resolved = {
      external:
        val && typeof val.externalOriginLabel === "string" && val.externalOriginLabel.trim()
          ? val.externalOriginLabel.trim()
          : fallback.external,
      internal:
        val && typeof val.internalOriginLabel === "string" && val.internalOriginLabel.trim()
          ? val.internalOriginLabel.trim()
          : fallback.internal,
    };
    originLabelsCache = { value: resolved, expiresAt: now + 60_000 };
    return resolved;
  } catch {
    return fallback;
  }
}

function resolveStimulusOriginLabel(
  payload: any,
  labels: { external: string; internal: string }
): string {
  const meta = payload?.metadata || {};
  const explicitLabel = typeof meta.source_label === "string" ? meta.source_label.trim() : "";
  if (explicitLabel) return explicitLabel;

  const src = String(meta.source || "").trim().toLowerCase();
  if (isExternalSyncSource(src)) return labels.external;
  if (src === "confirmation-portal") return `${labels.internal} (Portal)`;
  if (src === "conversa-action-port") return `${labels.internal} (Conversa)`;
  return `${labels.internal} (WhatsApp)`;
}

function withOriginFooter(message: string, originLabel: string): string {
  const trimmed = String(message || "").trimEnd();
  if (!trimmed) return `📍 *Origem:* ${originLabel}`;
  if (/📍\s*\*?Origem:?/i.test(trimmed)) return trimmed;
  return `${trimmed}\n\n📍 *Origem:* ${originLabel}`;
}

/** Limpa e normaliza telefone para comparação flexível (últimos 8 ou 9 dígitos) */
function cleanPhoneDigits(raw: string): string {
  if (!raw) return "";
  return raw.replace(/\D/g, "").replace(/^55/, "").replace(/^0+/, "");
}

function phoneMatches(phoneA?: string, phoneB?: string): boolean {
  if (!phoneA || !phoneB) return false;
  const a = cleanPhoneDigits(phoneA);
  const b = cleanPhoneDigits(phoneB);
  if (a === b) return true;
  // Comparação pelos últimos 8 dígitos (ignora variação do 9º dígito móvel)
  if (a.length >= 8 && b.length >= 8) {
    return a.slice(-8) === b.slice(-8);
  }
  return false;
}

/** Saudação dinâmica pelo fuso horário de Brasília (UTC-3) */
function getGreeting(): string {
    const now = new Date();
    const brasiliaHour = (now.getUTCHours() - 3 + 24) % 24;
    if (brasiliaHour >= 5 && brasiliaHour < 12) return 'Bom dia';
    if (brasiliaHour >= 12 && brasiliaHour < 18) return 'Boa tarde';
    return 'Boa noite';
}

/** Pronome pelo gênero do publisher */
function getHonorific(gender?: string): string {
    return gender === 'sister' ? 'Irmã' : 'Irmão';
}

/** Formata data YYYY-MM-DD para DD/MM/YYYY */
function formatPartDateStr(dateStr?: string): string {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

const DIAS_PT_WEBHOOK = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];

let cachedMeetingSettings: {
  ts: number;
  overrides: Record<string, number>;
  schedule: { current?: { midweekDow?: number }; rotations?: Array<{ effectiveFrom: string; midweekDow: number }> } | null;
} | null = null;

async function resolveEffectiveMeetingDateLabel(weekId?: string | null, fallbackDate?: string | null): Promise<string> {
  const baseKey = String(weekId || fallbackDate || "").trim();
  const m = baseKey.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return formatPartDateStr(fallbackDate || weekId || "");

  try {
    if (!cachedMeetingSettings || Date.now() - cachedMeetingSettings.ts > 60_000) {
      const { data: rows } = await supabase
        .from("app_settings")
        .select("key, value")
        .in("key", ["s89_meeting_day_by_week", "congregation_meeting_schedule"]);
      const ov = (rows || []).find((r: any) => r.key === "s89_meeting_day_by_week")?.value || {};
      const sc = (rows || []).find((r: any) => r.key === "congregation_meeting_schedule")?.value || null;
      cachedMeetingSettings = { ts: Date.now(), overrides: ov, schedule: sc };
    }

    const baseUtc = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    let dow: number | undefined = cachedMeetingSettings.overrides?.[baseKey];

    if (typeof dow !== "number" && cachedMeetingSettings.schedule) {
      const rots = Array.isArray(cachedMeetingSettings.schedule.rotations)
        ? [...cachedMeetingSettings.schedule.rotations]
        : [];
      rots.sort((a, b) => String(b.effectiveFrom || "").localeCompare(String(a.effectiveFrom || "")));
      for (const rot of rots) {
        if (!rot?.effectiveFrom || typeof rot.midweekDow !== "number") continue;
        const cand = new Date(baseUtc.getTime());
        cand.setUTCDate(cand.getUTCDate() + ((rot.midweekDow - cand.getUTCDay() + 7) % 7));
        if (cand.toISOString().slice(0, 10) >= rot.effectiveFrom) {
          dow = rot.midweekDow;
          break;
        }
      }
      if (typeof dow !== "number" && typeof cachedMeetingSettings.schedule.current?.midweekDow === "number") {
        dow = cachedMeetingSettings.schedule.current.midweekDow;
      }
    }

    const effectiveDow = typeof dow === "number" && dow >= 0 && dow <= 6 ? dow : 4;
    const meetingUtc = new Date(baseUtc.getTime());
    meetingUtc.setUTCDate(meetingUtc.getUTCDate() + ((effectiveDow - meetingUtc.getUTCDay() + 7) % 7));
    const dd = String(meetingUtc.getUTCDate()).padStart(2, "0");
    const mm = String(meetingUtc.getUTCMonth() + 1).padStart(2, "0");
    const yyyy = String(meetingUtc.getUTCFullYear());
    const dayName = DIAS_PT_WEBHOOK[meetingUtc.getUTCDay()] || "quinta-feira";
    return `${dayName}, ${dd}/${mm}/${yyyy}`;
  } catch {
    return formatPartDateStr(fallbackDate || weekId || "");
  }
}

function formatBrtShortTimestamp(iso?: string | null): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d).replace(",", " às");
  } catch {
    return "";
  }
}

function isAuthorizedForLeadershipDecision(pubData: any): boolean {
  if (!pubData) return false;
  const funcao = String(pubData.funcao || "").toLowerCase();
  const role = String(pubData.role || "").toLowerCase();
  const roles = new Set<string>(Array.isArray(pubData.canonicalProfile?.congregationRoles) ? pubData.canonicalProfile.congregationRoles : []);
  const isAdmin = role === "admin";
  const isSec =
    roles.has("secretary") ||
    funcao.includes("secretário") ||
    funcao.includes("secretario");
  const isSrvmTitular =
    roles.has("rvm_overseer") ||
    (funcao.includes("superintendente da reunião vida e ministério") && !funcao.includes("ajudante"));
  return isAdmin || isSec || isSrvmTitular;
}

function formatNowBrtLabel(): string {
  try {
    return new Date().toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return new Date().toISOString().slice(0, 16).replace("T", " ");
  }
}

async function notifyOtherLeadersOfDecision(
  actorPhone: string,
  message: string
): Promise<void> {
  try {
    const targetPhones = new Map<string, string>(); // last8 -> raw phone
    const addPhone = (raw?: string | null) => {
      const d = cleanPhoneDigits(String(raw || ""));
      if (d.length >= 8 && !phoneMatches(d, actorPhone)) {
        targetPhones.set(d.slice(-8), d.startsWith("55") ? d : `55${d}`);
      }
    };

    try {
      const { data: admCfg } = await supabase.from("app_settings").select("value").eq("key", "zapi_admin_phones").maybeSingle();
      if (Array.isArray(admCfg?.value)) {
        for (const ap of admCfg.value) addPhone(String(ap || ""));
      }
    } catch { /* ignore */ }

    const { data: allPubs } = await supabase.from("publishers").select("id, data");
    const leaderRoleSet = new Set(["cca", "secretary", "service_overseer", "rvm_overseer", "rvm_assistant"]);
    for (const row of allPubs || []) {
      const d = (row as any).data || {};
      if (d.isServing === false) continue;
      const roles: string[] = Array.isArray(d.canonicalProfile?.congregationRoles) ? d.canonicalProfile.congregationRoles.map(String) : [];
      const funcao = String(d.funcao || "").toLowerCase();
      const isLeader =
        roles.some((r) => leaderRoleSet.has(r)) ||
        funcao.includes("superintendente da reunião vida e ministério") ||
        funcao.includes("coordenador do corpo") ||
        funcao.includes("secretário") ||
        funcao.includes("secretario") ||
        funcao.includes("superintendente de serviço") ||
        funcao.includes("superintendente de servico");
      if (isLeader) addPhone(d.phone || d.contact_phone);
    }

    for (const phone of targetPhones.values()) {
      await dispatchTextMessage(phone, message);
    }
  } catch (err) {
    console.warn("[zapi-smart-webhook] Falha não-bloqueante ao enviar recibo de desfecho à liderança:", err);
  }
}

/** 
 * PROTOCOLO B: Verificação JEV AI via OpenRouter 
 * Evita Ejeto Incorreto de Repasses (Proxies) e Datas Incompatíveis.
 */
export interface TruthAnalysis {
  id_designacao_identificada: string | null;
  percentual_verdade: number;
  classificacao: 'ALTA_PLAUSIBILIDADE' | 'MEDIANA' | 'INCONSISTENTE' | 'DIVERGENCIA_CRITICA' | 'FALSO_ALUCINACAO';
  fatores_convergentes: string[];
  fatores_divergentes: string[];
  analise_sintetica: string;
  sugestao_acao: 'APROVAR_AUTOMATICO' | 'SOLICITAR_CONFIRMACAO' | 'NOTIFICAR_COORDENADOR' | 'RECUSAR';
}

/**
 * PROTOCOLO B: MOTOR DETERMINÍSTICO (JEV AI - System One)
 * Seleciona a designação correta e calcula o score de veracidade e coerência.
 */
async function verifyIntentWithAI(
  inboundText: string,
  detectedIntent: string,
  publisherName: string,
  upcomingPartsList: any[],
  chatHistory: string[] = []
): Promise<TruthAnalysis> {
  // @ts-ignore
  const apiKey = Deno.env.get("OPENROUTER_API_KEY");
  if (!apiKey) {
    console.warn("[zapi-smart-webhook] OPENROUTER_API_KEY ausente — Fail-Closed ativado para evitar falsos positivos em texto livre.");
    return {
      id_designacao_identificada: null,
      percentual_verdade: 0,
      classificacao: "INCONSISTENTE",
      fatores_convergentes: [],
      fatores_divergentes: ["OPENROUTER_API_KEY ausente — revisão manual obrigatória"],
      analise_sintetica: "Fallback Seguro (Fail-Closed): texto livre sem validação da IA bloqueado",
      sugestao_acao: "NOTIFICAR_COORDENADOR"
    };
  }

  try {
    const historyText = chatHistory.length > 0 
      ? `\n\n--- HISTÓRICO DE MENSAGENS RECENTES (Cronológico) ---\n${chatHistory.join("\n")}\n--------------------------------------------------------------\n` 
      : "";

    // Mapeamento simplificado para a IA consumir
    const listaDesignacoes = upcomingPartsList.map(p => ({
      id: String(p.id),
      data: p.date,
      semana: p.week_display,
      titulo: p.part_title,
      tipo_parte: p.tipo_parte
    }));

    const payload = {
      mensagemRecebida: inboundText,
      contexto: {
        nomePublicador: publisherName,
        intencaoPrimariaDetectada: detectedIntent,
        designacoesAgendadas: listaDesignacoes
      },
      historicoChat: historyText || "Nenhum histórico recente."
    };

    const SYSTEM_PROMPT = `Você atua como Jev AI, um motor determinístico de verificação de coerência factual e plausibilidade para o Protocolo B (System One).

TAREFA: Leia a mensagem avulsa do publicador e cruze-a com a lista de "designacoesAgendadas".
ZERO (CRÍTICO): Primeiro, verifique se a mensagem REALMENTE se refere a uma designação/parte da Reunião Vida e Ministério. Se for conversa pessoal, agendamento particular, cumprimento ou assunto paralelo sem relação explícita com a reunião (ex.: "Ok as 17h", "podemos fazer em particular", "bom dia amigo"), VETE IMEDIATAMENTE retornando id_designacao_identificada: null, percentual_verdade: 0, classificacao: "DIVERGENCIA_CRITICA", sugestao_acao: "NOTIFICAR_COORDENADOR".
Primeiro: Identifique a qual designação (id) ele está se referindo com base em datas, meses ou tipo de parte mencionados no texto.
Segundo: Calcule o percentual de plausibilidade e correspondência fática (0 a 100%) da mensagem em relação à designação identificada.

REGRAS ESTRITAS:
- Retorne EXCLUSIVAMENTE um objeto JSON estrito com os seguintes campos (tipos exatos):
  - id_designacao_identificada (string do ID ou null se a mensagem fala de uma data inexistente na lista ou conversa paralela)
  - percentual_verdade (number 0 a 100)
  - classificacao ("ALTA_PLAUSIBILIDADE" | "MEDIANA" | "INCONSISTENTE" | "DIVERGENCIA_CRITICA" | "FALSO_ALUCINACAO")
  - fatores_convergentes (array de strings curtas)
  - fatores_divergentes (array de strings curtas indicando por que a data não bate, se é conversa pessoal/paralela ou recado de terceiro)
  - analise_sintetica (string fria com max 20 palavras explicando a decisão)
  - sugestao_acao ("APROVAR_AUTOMATICO" | "NOTIFICAR_COORDENADOR" | "RECUSAR")

DIRETRIZES DE PONTUAÇÃO:
- Se a mensagem NÃO menciona explicitamente reunião, parte, designação, ajudante, discurso, leitura ou uma data/semana da lista e parece conversa pessoal do dia a dia, retorne id_designacao_identificada: null e percentual_verdade <= 15 (veto automático).
- Se ele menciona uma data ou semana que não bate com NENHUMA das designações da lista, retorne id_designacao_identificada: null e percentual_verdade baixo (veto automático).
- Analise se parece um repasse de terceiro (ex: "fulano pediu pra avisar que não vai", "meu marido não pode"). Isso reduz o percentual.
- PROIBIDO incluir texto (markdown, backticks) antes ou depois do JSON.`;

    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: Deno.env.get("JEV_MODEL_ID") || "typesafe/jev-router", 
        temperature: 0.0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: JSON.stringify(payload) }
        ]
      })
    });
    
    if (res.ok) {
      const json = await res.json();
      const content = json.choices?.[0]?.message?.content || "";
      const parsed = JSON.parse(content);
      
      // Validação defensiva (Deno runtime duck typing)
      return {
        id_designacao_identificada: parsed.id_designacao_identificada || null,
        percentual_verdade: typeof parsed.percentual_verdade === "number" ? parsed.percentual_verdade : 0,
        classificacao: parsed.classificacao || "DIVERGENCIA_CRITICA",
        fatores_convergentes: Array.isArray(parsed.fatores_convergentes) ? parsed.fatores_convergentes : [],
        fatores_divergentes: Array.isArray(parsed.fatores_divergentes) ? parsed.fatores_divergentes : [],
        analise_sintetica: parsed.analise_sintetica || "Análise gerada.",
        sugestao_acao: parsed.sugestao_acao || "NOTIFICAR_COORDENADOR"
      };
    } else {
      console.error("[zapi-smart-webhook] OpenRouter falhou com status:", res.status, await res.text());
    }
  } catch (e) {
    console.error("[zapi-smart-webhook] OpenRouter Error:", e);
  }
  
  // Fail-Closed obrigatório: se a IA falhar, NUNCA aprovar recusa/confirmação automática de texto livre
  return { 
    id_designacao_identificada: null,
    percentual_verdade: 0, 
    classificacao: "INCONSISTENTE", 
    fatores_convergentes: [], 
    fatores_divergentes: ["Falha na API da IA — revisão manual obrigatória"], 
    analise_sintetica: "Fallback Seguro (Fail-Closed): IA indisponível", 
    sugestao_acao: "NOTIFICAR_COORDENADOR" 
  };
}

serve(async (req: Request) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  };

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers });
  }

  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers });
  }

  try {
    const body: any = await req.json();
    const authorization = await authorizeWebhookSource(req, body);
    if (!authorization) return new Response('Unauthorized', {status:401,headers});
    console.log("[zapi-smart-webhook] Authenticated event received");

    // Aguardar o processamento COMPLETAMENTE antes de retornar.
    // Em Serverless/Edge, retornar a Response precocemente congela a CPU (Isolate suspend),
    // o que mata chamadas assíncronas (como fetch pro OpenRouter) no meio do voo!
    await processWebhookPayload(authorization.payload, authorization.authority);

    return new Response(JSON.stringify({ success: true }), { headers, status: 200, headers: { "Content-Type": "application/json", ...headers } });
  } catch (err: any) {
    return new Response(JSON.stringify({ success: false, error: 'Invalid or unavailable webhook request' }), { headers, status: 400 });
  }
});

type WebhookAuthority = 'provider' | 'hg' | 'portal' | 'conversa';

function syntheticAssignment(payload: any): { partId: string; intent: 'CONFIRMAR' | 'RECUSAR'; publisherId: string } | null {
  const button = String(payload?.buttonsResponseMessage?.buttonId || '');
  const match = /^(CONFIRMAR|RECUSAR):([^:\s]{1,100})$/.exec(button);
  const publisherId = String(payload?.metadata?.publisher_id || '').trim();
  if (!match) return null;
  return { intent: match[1] as 'CONFIRMAR' | 'RECUSAR', partId: match[2], publisherId };
}

// Distinct authenticated sources. No browser receives either internal secret.
async function authorizeWebhookSource(req: Request, body: any): Promise<{authority: WebhookAuthority; payload: any} | null> {
  const payload = body?.data || body;
  if (!payload || typeof payload !== 'object') return null;
  const meta = payload.metadata || {};
  const source = String(meta.source || '').trim().toLowerCase();
  const expected = readEnv('RVM_ZAPI_WEBHOOK_SECRET') || '';
  const header = req.headers.get('x-rvm-webhook-secret') || '';
  const query = new URL(req.url).searchParams.get('secret') || '';
  if (header && query && header !== query) return null;
  const supplied = header || query;
  const provider = !!expected && supplied === expected;
  // Force modern independent machine credentials even before global cutover.
  const internal = isInternal(req, name => name === 'RVM_REQUIRE_MODERN_KEYS' ? 'true' : readEnv(name));
  if (isExternalSyncSource(source)) {
    const action = syntheticAssignment(payload);
    if (supplied || !internal || source !== 'external_sync' || !action) return null;
    if (!String(payload.messageId || '').startsWith(`hg-inbound-${action.partId}-${action.intent.toLowerCase()}-`)) return null;
    if (!(Number(meta.hg_assignee) > 0) || !(Number(meta.hg_notification_id) > 0)) return null;
    return {authority:'hg',payload:{phone: String(payload.phone || ''),senderPhone: String(payload.senderPhone || ''),messageId:payload.messageId,buttonsResponseMessage:{buttonId:`${action.intent}:${action.partId}`,message:action.intent==='CONFIRMAR'?'Confirmar':'Não Poderei'},metadata:{source:'external_sync',source_label:'App-Terceiros',publisher_id:action.publisherId||undefined,hg_notification_id:meta.hg_notification_id,hg_assignee:meta.hg_assignee,slot_key:meta.slot_key,date:meta.date,actor_id:meta.actor_id,actor_name:meta.actor_name,actor_at:meta.actor_at,actor_is_self:meta.actor_is_self}}};
  }
  if (source === 'confirmation-portal' || source === 'conversa-action-port') {
    // UI actions are not provider callbacks and cannot assert a trusted origin by metadata alone.
    if (supplied || internal) return null;
    const action = syntheticAssignment(payload);
    if (!action || !action.publisherId) return null;
    const { partId, intent, publisherId } = action;
    if (source === 'confirmation-portal') {
      if (intent !== 'RECUSAR' || !String(payload.messageId || '').startsWith(`portal-s89-recusar-${partId}-`)) return null;
      const token = typeof meta.portal_token === 'string' ? meta.portal_token.trim() : '';
      if (!token || token.length > 256) return null;
      const {data, error} = await supabase.from('confirmation_portal_tokens').select('id')
        .eq('part_id', partId).eq('publisher_id', publisherId).eq('token', token)
        .is('used_at', null).gt('expires_at', new Date().toISOString()).limit(1).maybeSingle();
      if (error || !data) return null;
      const match = await supabase.rpc('confirmation_assignment_matches_publisher', { p_part_id: partId, p_publisher_id: publisherId });
      if (match.error || match.data !== true) return null;
    } else {
      if (!String(payload.messageId || '').startsWith(`conversa-s89-${intent.toLowerCase()}-${partId}-`)) return null;
      const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i,'').trim();
      const key = publicKey(name => name === 'RVM_REQUIRE_MODERN_KEYS' ? 'true' : readEnv(name));
      if (!jwt || jwt.startsWith('sb_') || !key || jwt === key) return null;
      const client = createClient(supabaseUrl, key, {auth:{persistSession:false},global:{headers:{Authorization:'Bearer '+jwt}}});
      const {data:{user},error:authError} = await client.auth.getUser(jwt);
      if (authError || !user) return null;
      const verified = await client.rpc('rvm_actor_verified');
      if (verified.error || verified.data !== true) return null;
      const permitted = await client.rpc('assert_agent_action', {p_action:intent === 'CONFIRMAR'?'CONFIRM_ASSIGNMENT':'REFUSE_ASSIGNMENT'});
      if (permitted.error) return null;
      // Reuse the canonical issuer's self/editor/family and exact assignment guard.
      const authorization = await client.rpc('create_confirmation_portal_token', {p_part_id:partId,p_publisher_id:publisherId});
      if (authorization.error || authorization.data?.success !== true) return null;
    }
    // Canonical synthetic payload: no caller-supplied phone, quoted/reaction/list fields,
    // override metadata, or link token survives into processing or the audit record.
    const reason = typeof meta.reason === 'string' ? meta.reason.trim() : typeof payload.text?.message === 'string' ? payload.text.message.trim() : '';
    const label = intent === 'CONFIRMAR' ? 'Confirmar' : 'Não Poderei';
    return {authority:source === 'confirmation-portal' ? 'portal' : 'conversa',payload:{
      phone:'',senderPhone:'',fromMe:false,isGroup:false,messageId:payload.messageId,
      buttonsResponseMessage:{buttonId:`${intent}:${partId}`,message:label},
      text:{message:intent==='RECUSAR'&&reason?reason:label},message:intent==='RECUSAR'&&reason?reason:label,
      metadata:{source,publisher_id:publisherId,reason:intent==='RECUSAR'&&reason?reason:undefined}
    }};
  }
  if (internal || !provider) return null;
  return {authority:'provider',payload:body};
}

async function processWebhookPayload(body: any, authority: WebhookAuthority) {
  const startTime = Date.now();
  try {
    const payload = body.data || body;
    const dataObj = payload.data || payload;

    // 1. Filtrar eventos puramente de status/presença que NÃO são mensagens nem ações de usuários
    const eventType = payload.type || (payload as any).event;
    if (eventType === "DisconnectedCallback" || eventType === "ConnectedCallback") {
      await handleConnectionLifecycleEvent(eventType, payload);
      return;
    }
    if (eventType && ["DeliveryCallback", "MessageStatusCallback", "PresenceChatCallback"].includes(eventType)) {
      return;
    }

    const rawPollVote = (payload as any).pollVote || dataObj.pollVote || (payload as any).poll || dataObj.poll;
    const isPoll = Boolean(rawPollVote);

    const listRowId = payload.listResponseMessage?.selectedRowId ||
                     payload.listResponseMessage?.rowId ||
                     payload.listResponseMessage?.id ||
                     (payload as any).data?.listResponseMessage?.selectedRowId ||
                     (payload as any).data?.listResponseMessage?.rowId ||
                     dataObj.listResponseMessage?.selectedRowId ||
                     (payload as any).selectedRowId;
    const listRowTitle = payload.listResponseMessage?.title ||
                         (payload as any).data?.listResponseMessage?.title ||
                         dataObj.listResponseMessage?.title ||
                         "";

    const buttonId = payload.buttonsResponseMessage?.buttonId || 
                     payload.buttonsResponseMessage?.selectedButtonId ||
                     (payload as any).buttonReply?.buttonId ||
                     (payload as any).data?.buttonsResponseMessage?.buttonId ||
                     (payload as any).data?.buttonsResponseMessage?.selectedButtonId ||
                     (payload as any).data?.buttonReply?.buttonId ||
                     (payload as any).selectedButtonId ||
                     (payload as any).buttonId ||
                     listRowId;
    const buttonMessage = payload.buttonsResponseMessage?.message || 
                          (payload as any).buttonReply?.message ||
                          (payload as any).data?.buttonsResponseMessage?.message || 
                          (payload as any).data?.buttonReply?.message ||
                          (payload as any).buttonText ||
                          listRowTitle ||
                          "";
    const reactionVal = payload.reaction?.value || payload.reactionMessage?.value;
    const reactionMsgId = payload.reaction?.messageId || payload.reactionMessage?.messageId;
    const quotedMsgId = payload.quotedMsg?.messageId || 
                        payload.referenceMessageId || 
                        (payload as any).referencedMessage?.messageId ||
                        (payload as any).contextInfo?.stanzaId;
    const inboundText = (payload.text?.message || payload.message || buttonMessage || (payload as any).body || "").trim();

    const hasQuotedMsg = Boolean(quotedMsgId);
    const isInteraction = Boolean(buttonId || reactionVal || rawPollVote || hasQuotedMsg || listRowId);

    // Ignora absolutamente mensagens disparadas por nossa própria API
    if (payload.fromApi === true) {
      return;
    }

    // Ignora mensagens enviadas pelo dono do celular no WhatsApp Web, exceto se for interação ou resposta com palavra-chave
    if (payload.fromMe === true && !isInteraction) {
      const lower = inboundText.toLowerCase();
      const hasKeyword = /\b(confirmar|confirmo|sim|não|recusar|poderei|disponibilidade)\b/i.test(lower);
      if (!hasKeyword) {
        return;
      }
    }
    if (payload.isGroup === true && !isPoll) {
      return;
    }

    // Bloqueio de Segurança para "Proxy Assumido" (Evitar que o bot analise mensagens encaminhadas e puna a parte de quem encaminhou)
    if (payload.isForwarded === true || dataObj.isForwarded === true) {
      console.log(`[zapi-smart-webhook] SECURITY LOCK: Ignorando mensagem porque é um texto ENCAMINHADO (isForwarded=true).`);
      return;
    }

    let senderPhone = payload.phone || 
                      payload.senderPhone || 
                      (payload as any).participantPhone || 
                      dataObj.phone || 
                      dataObj.senderPhone || 
                      (dataObj.sender ? String(dataObj.sender).replace(/@.*$/, "") : "") || 
                      "";

    // Se o senderPhone for um LID (@lid), tenta obter o telefone numérico real de outros campos
    if (senderPhone.includes("@lid")) {
      const realPhone = payload.senderPhone || (payload as any).participantPhone || dataObj.phone || "";
      if (realPhone && !realPhone.includes("@lid")) {
        senderPhone = realPhone;
      }
    }
    senderPhone = senderPhone.replace(/@.*$/, "").replace(/\D/g, "");

    const inboundMessageId = payload.messageId || "";
    
    // ========================================================================
    // DEDUPLICAÇÃO DE WEBHOOKS
    // Verifica se a mensagem já foi processada anteriormente para evitar duplo processamento
    // causado por retentativas de entrega de webhook da Z-API.
    // ========================================================================
    if (inboundMessageId) {
      // Usamos INSERT inicial com tratamento de erro de unicidade para evitar race conditions!
      const { error: insertLockError } = await supabase
        .from("zapi_smart_interactions")
        .insert({
          inbound_message_id: inboundMessageId,
          action_taken: "PROCESSING",
          raw_payload: payload
        });
      
      if (insertLockError) {
        console.log(`[zapi-smart-webhook] Webhook ignorado (Race Condition Lock): mensagem ${inboundMessageId} já processada ou em processamento concorrente.`);
        return new Response(JSON.stringify({ success: true, message: "Ignored duplicate" }), { headers, status: 200 });
      }
    }

    let matchedBy = "UNMATCHED";
    let detectedIntent = "OUTRO";
    let confidence = 1.0;
    let actionTaken = "IGNORED";
    let reasonExtracted: string | null = null;
    let outboundReply: string | null = null;

    let targetPartId: string | null = null;
    let targetPart: any = null;
    let publisherData: any = null;
    let possiblePublishers: any[] = [];

    // Se temos quotedMsgId, tenta resolver a parte imediatamente pelo histórico de despachos
    if (quotedMsgId) {
      const { data: logEntry } = await supabase
        .from("zapi_dispatch_log")
        .select("part_id, recipient_phone")
        .eq("message_id", quotedMsgId)
        .maybeSingle();

      if (logEntry?.part_id) {
        targetPartId = logEntry.part_id.replace(/-(titular|ajudante)$/i, "");
        matchedBy = "QUOTED_MSG";
        if (!senderPhone && logEntry.recipient_phone) {
          senderPhone = logEntry.recipient_phone.replace(/\D/g, "");
        }
      }
    }

    // --------------------------------------------------------------------------
    // 1. Identificar possíveis Publicadores pelo Telefone (ou metadados autenticados Portal/HG-Sync)
    // --------------------------------------------------------------------------
    const { data: allPubs } = await supabase.from("publishers").select("id, hg_id, data");
    if (senderPhone && allPubs && allPubs.length > 0) {
      for (const p of allPubs) {
        const pPhone = p.data?.phone || p.data?.contact_phone || "";
        if (phoneMatches(senderPhone, pPhone)) {
          possiblePublishers.push({
            id: p.id,
            name: p.data?.name || "Irmão(ã)",
            gender: p.data?.gender || "brother",
            phone: pPhone,
            data: p.data || {},
          });
        }
      }
    }

    // Fallback seguro para Portal de Confirmação (token validado) ou HG-Sync/Conversa quando publicador não tem telefone
    if (possiblePublishers.length === 0 && allPubs && allPubs.length > 0) {
      const meta = (payload as any)?.metadata || {};
      const metaPubId = meta.publisher_id ? String(meta.publisher_id).trim() : "";
      const metaHgId = meta.hg_assignee ? Number(meta.hg_assignee) : 0;
      const allowMetadataLookup = (authority === 'portal' || authority === 'conversa')
        ? Boolean(metaPubId)
        : authority === 'hg' && Boolean(metaPubId || metaHgId);

      if (allowMetadataLookup) {
        const matchedPub = allPubs.find((p: any) =>
          (metaPubId && String(p.id) === metaPubId) ||
          (metaHgId > 0 && (Number(p.hg_id) === metaHgId || Number(p.data?.hg_id) === metaHgId))
        );
        if (matchedPub) {
          const pPhone = matchedPub.data?.phone || matchedPub.data?.contact_phone || "";
          possiblePublishers.push({
            id: matchedPub.id,
            name: matchedPub.data?.name || "Irmão(ã)",
            gender: matchedPub.data?.gender || "brother",
            phone: pPhone,
          });
        }
      }
    }

    if (possiblePublishers.length > 0) {
      // Pick the first one as default for now. We will refine this if we find a targetPart.
      publisherData = possiblePublishers[0];
    }

    let pubName = publisherData?.name || "Irmão(ã)";

    // 🚨 INVARIANTE 1: Bloqueio estrito para não-publicadores
    if (!publisherData) {
      console.log(`[zapi-smart-webhook] IGNORED: Telefone ${senderPhone} não pertence a nenhum publicador cadastrado.`);
      return;
    }

    // --------------------------------------------------------------------------
    // 2. Resolução do Contexto (Botão, Reação, QuotedMsg ou Janela Temporal)
    // --------------------------------------------------------------------------

    // VIA A: Botão Clicado ou Opção de Lista Selecionada
    let leadershipDecisionKind: "removed" | "privilege" = "removed";
    let targetIncidentId: string | null = null;
    let targetInversionRequestId: string | null = null;
    let targetPreferencePubId: string | null = null;
    if (buttonId) {
      matchedBy = listRowId ? "LIST_OPTION" : "BUTTON";
      const bIdUpper = String(buttonId).toUpperCase().trim();
      const splitBtn = String(buttonId).split(":");
      if (bIdUpper.startsWith("INVERTER_TITULAR_AJUDANTE:")) {
        detectedIntent = "INVERTER_TITULAR_AJUDANTE";
        targetPartId = splitBtn[1]?.trim() || null;
      } else if (bIdUpper.startsWith("ACEITAR_INVERSAO:")) {
        detectedIntent = "ACEITAR_INVERSAO";
        targetInversionRequestId = splitBtn[1]?.trim() || null;
      } else if (bIdUpper.startsWith("RECUSAR_INVERSAO:")) {
        detectedIntent = "RECUSAR_INVERSAO";
        targetInversionRequestId = splitBtn[1]?.trim() || null;
      } else if (bIdUpper.startsWith("REVERTER_NAO_PARTICIPAR:")) {
        detectedIntent = "REVERTER_NAO_PARTICIPAR";
        targetPreferencePubId = splitBtn[1]?.trim() || null;
      } else if (bIdUpper.startsWith("REVERTER_SO_AJUDANTE:")) {
        detectedIntent = "REVERTER_SO_AJUDANTE";
        targetPreferencePubId = splitBtn[1]?.trim() || null;
      } else if (bIdUpper.startsWith("TROCAR_EXCLUIDO_SIM:") || bIdUpper.startsWith("TROCAR_PRIVILEGIO_SIM:")) {
        detectedIntent = "APROVAR_TROCA_EXCLUIDO";
        leadershipDecisionKind = bIdUpper.startsWith("TROCAR_PRIVILEGIO_") ? "privilege" : "removed";
        targetPartId = splitBtn[1]?.trim() || null;
        targetIncidentId = splitBtn[2]?.trim() || null;
      } else if (bIdUpper.startsWith("TROCAR_EXCLUIDO_NAO:") || bIdUpper.startsWith("TROCAR_PRIVILEGIO_NAO:")) {
        detectedIntent = "MANTER_TROCA_MANUAL";
        leadershipDecisionKind = bIdUpper.startsWith("TROCAR_PRIVILEGIO_") ? "privilege" : "removed";
        targetPartId = splitBtn[1]?.trim() || null;
        targetIncidentId = splitBtn[2]?.trim() || null;
      } else if (bIdUpper.startsWith("TROCAR_EXCLUIDO_MANTER:") || bIdUpper.startsWith("TROCAR_PRIVILEGIO_MANTER:")) {
        detectedIntent = "MANTER_ESTA_VEZ";
        leadershipDecisionKind = bIdUpper.startsWith("TROCAR_PRIVILEGIO_") ? "privilege" : "removed";
        targetPartId = splitBtn[1]?.trim() || null;
        targetIncidentId = splitBtn[2]?.trim() || null;
      } else if (bIdUpper.includes("CONFIRM") || bIdUpper === "SIM") {
        detectedIntent = "CONFIRMAR";
        if (buttonId.includes(":")) targetPartId = buttonId.split(":")[1].trim();
      } else if (bIdUpper.includes("RECUS") || bIdUpper.includes("NAO") || bIdUpper.includes("NÃO") || bIdUpper.includes("CANCEL")) {
        detectedIntent = "RECUSAR";
        if (buttonId.includes(":")) targetPartId = buttonId.split(":")[1].trim();
      } else if (bIdUpper.includes("DISP")) {
        detectedIntent = "DISPONIBILIDADE";
        if (buttonId.includes(":")) targetPartId = buttonId.split(":")[1].trim();
      }
    }

    // VIA B: Reação com Emoji no S-89
    else if (reactionVal && reactionMsgId) {
      matchedBy = "REACTION";
      // Localiza o part_id em zapi_dispatch_log pelo message_id
      const { data: logEntry } = await supabase
        .from("zapi_dispatch_log")
        .select("part_id")
        .eq("message_id", reactionMsgId)
        .maybeSingle();

      if (logEntry?.part_id) {
        targetPartId = logEntry.part_id.replace(/-(titular|ajudante)$/i, "");
      }

      const positiveEmojis = ["👍", "✅", "❤️", "🙏", "👏", "👌"];
      const negativeEmojis = ["👎", "❌", "🚫", "🙅‍♂️", "🙅‍♀️"];

      if (positiveEmojis.includes(reactionVal)) {
        detectedIntent = "CONFIRMAR";
      } else if (negativeEmojis.includes(reactionVal)) {
        detectedIntent = "RECUSAR";
      }
    }

    // VIA E: Voto em Enquete (Poll Vote)
    if (rawPollVote) {
      matchedBy = "POLL_VOTE";
      let votedOption = "";
      let pollMsgId = (payload as any).pollMessageId || 
                      dataObj.pollMessageId || 
                      payload.referenceMessageId || 
                      (payload as any).referencedMessage?.messageId ||
                      (payload as any).messageId ||
                      "";

      if (Array.isArray(rawPollVote)) {
        votedOption = (rawPollVote[0]?.name || rawPollVote[0] || "").toLowerCase();
      } else if (typeof rawPollVote === "object") {
        pollMsgId = rawPollVote.pollMessageId || pollMsgId;
        if (Array.isArray(rawPollVote.options) && rawPollVote.options.length > 0) {
          votedOption = (rawPollVote.options[0]?.name || rawPollVote.options[0] || "").toLowerCase();
        } else if (Array.isArray(rawPollVote.votes) && rawPollVote.votes.length > 0) {
          votedOption = (rawPollVote.votes[0]?.name || rawPollVote.votes[0] || "").toLowerCase();
        } else if (Array.isArray(rawPollVote.selectedOptions) && rawPollVote.selectedOptions.length > 0) {
          votedOption = (rawPollVote.selectedOptions[0]?.name || rawPollVote.selectedOptions[0] || "").toLowerCase();
        } else if (rawPollVote.name) {
          votedOption = String(rawPollVote.name).toLowerCase();
        } else if (rawPollVote.vote) {
          votedOption = String(rawPollVote.vote).toLowerCase();
        } else if (rawPollVote.option) {
          votedOption = String(rawPollVote.option).toLowerCase();
        }
      }

      if (pollMsgId) {
        const { data: logEntry } = await supabase
          .from("zapi_dispatch_log")
          .select("part_id")
          .eq("message_id", pollMsgId)
          .maybeSingle();

        if (logEntry?.part_id) {
          targetPartId = logEntry.part_id.replace(/-(titular|ajudante)$/i, "");
        }
      }

      // Se ainda não achou targetPartId por pollMsgId, busca última enquete disparada para este telefone
      if (!targetPartId && senderPhone) {
        const cleanPhone = senderPhone.replace(/\D/g, "");
        const { data: recentDispatch } = await supabase
          .from("zapi_dispatch_log")
          .select("part_id")
          .like("phone", `%${cleanPhone.slice(-8)}%`)
          .order("dispatched_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (recentDispatch?.part_id) {
          targetPartId = recentDispatch.part_id.replace(/-(titular|ajudante)$/i, "");
        }
      }

      if (votedOption.includes("confirmar") || votedOption.includes("confirm") || votedOption.includes("participa")) {
        detectedIntent = "CONFIRMAR";
      } else if (votedOption.includes("não poderei") || votedOption.includes("recusar") || votedOption.includes("nao") || votedOption.includes("poderei")) {
        detectedIntent = "RECUSAR";
      } else if (votedOption.includes("disponibilidade") || votedOption.includes("disp")) {
        detectedIntent = "DISPONIBILIDADE";
      }
    }

    // VIA D: Resolução por Janela Temporal (Publicador respondeu por texto)
    // INVARIANTE IMPOSTA: Imediatamente antes da msg/texto DEVE TER HAVIDO o envio de msg-do-app(z-api) relativa à designação.
    let recentDispatch = null;
    
    if (senderPhone) {
      const cleanPhone = senderPhone.replace(/\D/g, "");
      // Janela de resposta causal: até 72 horas após o envio de mensagem pelo app via Z-API
      const seventyTwoHoursAgo = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();

      const { data } = await supabase
        .from("zapi_dispatch_log")
        .select("part_id, dispatched_at, status")
        .like("recipient_phone", `%${cleanPhone.slice(-8)}%`)
        .eq("status", "SUCCESS")
        .gte("dispatched_at", seventyTwoHoursAgo)
        .order("dispatched_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (data) {
        // INVARIANTE: O texto puro só é válido se não houve NENHUMA outra mensagem do publicador 
        // após o disparo (ou seja, se a resposta foi IMEDIATAMENTE vinculada ao disparo sem mensagens no meio).
        const { count } = await supabase
          .from("zapi_smart_interactions")
          .select("id", { count: "exact", head: true })
          .like("phone", `%${cleanPhone.slice(-8)}%`)
          .gte("created_at", data.dispatched_at)
          .neq("inbound_message_id", inboundMessageId);
        
        if (count === 0) {
          recentDispatch = data;
        } else {
          console.log(`[zapi-smart-webhook] TEXT IGNORED: Intervening messages found after dispatch at ${data.dispatched_at}`);
        }
      }
    }

    const isNonPartExplicitIntent =
      detectedIntent === "ACEITAR_INVERSAO" ||
      detectedIntent === "RECUSAR_INVERSAO" ||
      detectedIntent === "REVERTER_NAO_PARTICIPAR" ||
      detectedIntent === "REVERTER_SO_AJUDANTE";

    if (!targetPartId && !isNonPartExplicitIntent && recentDispatch?.part_id) {
      const candidatePartId = recentDispatch.part_id.replace(/-(titular|ajudante)$/i, "");
      // Verifica se a designação associada ao dispatch ainda está pendente de resposta (ENVIADA)
      const { data: partCheck } = await supabase
        .from("workbook_parts")
        .select("*")
        .eq("id", candidatePartId)
        .maybeSingle();

      if (partCheck && partCheck.status !== "CONCLUIDA" && partCheck.status !== "CANCELADA") {
        targetPartId = candidatePartId;
        targetPart = partCheck;
        matchedBy = "TEMPORAL_WINDOW";
        if (partCheck.resolved_publisher_name) {
          pubName = partCheck.resolved_publisher_name;
        }
      }
    }

    const hasExplicitInteraction = Boolean(buttonId || reactionVal || rawPollVote || quotedMsgId);
    
    // HEURÍSTICA DE FALLBACK (Busca na agenda do publicador)
    const lower = inboundText.toLowerCase();
    // Sem disparo recente/interação explícita, exigir termos inequívocos (evita que "ok"/"sim"/"particular" em chat pessoal dispare ação!)
    const isStrictConfirmKeyword = /\b(confirmo|confirmar|confirmado|estarei presente|vou fazer a parte|pode contar comigo)\b/i.test(lower) || lower.includes("confirmar");
    const isCasualConfirmKeyword = /\b(confirmo|confirmar|confirmado|estarei|vou fazer|fa[cç]o|pode contar|sim|ok|beleza|certo)\b/i.test(lower) || lower.includes("confirmar");
    const isConfirmKeyword = recentDispatch ? isCasualConfirmKeyword : isStrictConfirmKeyword;
    const isDeclineKeyword = /\b(n[aã]o posso|n[aã]o vou|n[aã]o poderei|n[aã]o consigo|n[aã]o vou poder|imposs[ií]vel|recusar|rejeitar|estou doente|fiquei doente|com gripe|com dengue|com febre|estou viajando|vou viajar|de plant[aã]o|cirurgia|imprevisto)\b/i.test(lower) || lower.includes("não poderei") || lower.includes("nao poderei") || lower.includes("recusar");
    const hasIntentKeyword = isConfirmKeyword || isDeclineKeyword;

    let upcomingPartsList: any[] = [];
    if (!targetPartId && publisherData && hasIntentKeyword) {
      const { data: upcomingParts } = await supabase
        .from("workbook_parts")
        .select("*")
        .eq("resolved_publisher_id", publisherData.id)
        .in("status", ["ENVIADA", "DESIGNADA"])
        .gte("date", new Date().toISOString().split("T")[0])
        .order("date", { ascending: true })
        .limit(5);

      if (upcomingParts && upcomingParts.length > 0) {
        upcomingPartsList = upcomingParts;
      }
    }
    
    // 🚨 INVARIANTE 2: Ação estrita para Texto Livre sem resposta a envio recente E sem palavra-chave
    if (!hasExplicitInteraction && !recentDispatch && !hasIntentKeyword) {
      console.log(`[zapi-smart-webhook] INVARIANTE 2: Texto livre ignorado por falta de envio recente para ${senderPhone}`);
      
      const processingTimeMs = Date.now() - startTime;
      const finalPayload = {
        phone: senderPhone,
        publisher_id: publisherData?.id || null,
        publisher_name: pubName,
        workbook_part_id: null,
        inbound_message_id: inboundMessageId,
        inbound_text: inboundText,
        raw_payload: payload,
        matched_by: "UNMATCHED_NO_CONTEXT",
        detected_intent: "OUTRO",
        confidence: 0,
        action_taken: "IGNORED_DUE_TO_INVARIANT",
        reason_extracted: null,
        outbound_reply_text: null,
        processing_time_ms: processingTimeMs,
      };

      if (inboundMessageId) {
        await supabase.from("zapi_smart_interactions").update(finalPayload).eq("inbound_message_id", inboundMessageId);
      } else {
        await supabase.from("zapi_smart_interactions").insert(finalPayload);
      }

      return;
    }

    // Se encontramos targetPartId mas ainda não carregamos targetPart, carrega do DB
    if (targetPartId && !targetPart) {
      const realId = targetPartId.replace(/-(titular|ajudante)$/i, "");
      const { data: pData } = await supabase
        .from("workbook_parts")
        .select("*")
        .eq("id", realId)
        .maybeSingle();
      if (pData) {
        targetPart = pData;

        // Agora que temos a parte, vamos refinar o publisherData caso o celular seja compartilhado
        if (possiblePublishers.length > 1 && pData.resolved_publisher_id) {
          const exactMatch = possiblePublishers.find(p => p.id === pData.resolved_publisher_id);
          if (exactMatch) {
            publisherData = exactMatch;
            pubName = exactMatch.name;
          }
        }

        // Só sobrescreve pubName com resolved_publisher_name se a parte pertencer ao remetente identificado
        if (pData.resolved_publisher_name && (!publisherData || String(pData.resolved_publisher_id) === String(publisherData.id))) {
          pubName = pData.resolved_publisher_name;
        }
      }
    }

    // 3. Classificação de Intenção por Texto (se não foi botão/reação direta)
    // --------------------------------------------------------------------------
    if (detectedIntent === "OUTRO" && inboundText) {
      // Memória de Conversação: Verifica se o publicador acabou de clicar em RECUSAR (nos últimos 20 minutos)
      const twentyMinsAgo = new Date(Date.now() - 20 * 60 * 1000).toISOString();
      const { data: recentRefusal } = await supabase
        .from("zapi_smart_interactions")
        .select("*")
        .eq("phone", senderPhone)
        .eq("detected_intent", "RECUSAR")
        .is("reason_extracted", null)
        .gte("created_at", twentyMinsAgo)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (recentRefusal) {
        detectedIntent = "RECUSAR";
        reasonExtracted = inboundText;
        if (recentRefusal.workbook_part_id) {
          targetPartId = recentRefusal.workbook_part_id;
        }
        matchedBy = "QUOTED_MSG";
      } else {
        const lower = inboundText.toLowerCase();

        // Regras heurísticas de alta precisão (usando word boundaries para evitar falsos positivos)
        const isConfirm = recentDispatch
          ? (/\b(confirmo|confirmar|confirmado|estarei|vou fazer|fa[cç]o|pode contar|sim|ok|beleza|certo)\b/i.test(lower) || lower.includes("confirmar"))
          : (/\b(confirmo|confirmar|confirmado|estarei presente|vou fazer a parte|pode contar comigo)\b/i.test(lower) || lower.includes("confirmar"));
        const isDecline = /\b(n[aã]o posso|n[aã]o vou|n[aã]o poderei|n[aã]o consigo|n[aã]o vou poder|imposs[ií]vel|recusar|rejeitar|estou doente|fiquei doente|com gripe|com dengue|com febre|estou viajando|vou viajar|de plant[aã]o|cirurgia|imprevisto)\b/i.test(lower) || lower.includes("não poderei") || lower.includes("nao poderei") || lower.includes("recusar");
        const isAvailability = /\b(disponibilidade|agenda|f[eé]rias|datas|ausente|aus[eê]ncia)\b/i.test(lower);
        const isSwap = /\b(troca|trocar|permuta|permutar|passar para|substituir)\b/i.test(lower);

        if (isAvailability) {
          detectedIntent = "DISPONIBILIDADE";
        } else if (isSwap) {
          detectedIntent = "PERMUTA";
        } else if (isDecline) {
          detectedIntent = "RECUSAR";
          reasonExtracted = inboundText;
        } else if (isConfirm) {
          detectedIntent = "CONFIRMAR";
        }
      }
    }

    console.log(`[zapi-smart-webhook] Intent: ${detectedIntent}, MatchedBy: ${matchedBy}, PartId: ${targetPartId}`);

    const isExplicitButtonOrReaction = matchedBy === "BUTTON" || matchedBy === "REACTION" || matchedBy === "POLL_VOTE";

    // ========================================================================
    // PROTOCOLO B: JEV AI (OpenRouter)
    // Verifica se a heurística não caiu em uma armadilha de proxy/repasse
    // ========================================================================
    if (!isExplicitButtonOrReaction && (detectedIntent === "RECUSAR" || detectedIntent === "CONFIRMAR") && inboundText && (targetPart || upcomingPartsList.length > 0)) {
      console.log(`[zapi-smart-webhook] Protocolo B: Invocando JEV AI para dupla checagem e roteamento...`);
      
      let chatHistory: string[] = [];
      if (senderPhone) {
        // Busca as últimas interações deste telefone para dar contexto à IA
        const { data: recentMsgs } = await supabase
          .from("zapi_smart_interactions")
          .select("inbound_text, created_at")
          .eq("phone", senderPhone)
          .order("created_at", { ascending: false })
          .limit(5);
          
        if (recentMsgs && recentMsgs.length > 0) {
          // Reverte para ficar em ordem cronológica (mais antiga -> mais nova)
          chatHistory = recentMsgs.reverse().map(m => `[${m.created_at}] Usuário: "${m.inbound_text}"`);
        }
      }

      const partsToPass = targetPart ? [targetPart] : upcomingPartsList;
      const aiResult = await verifyIntentWithAI(
        inboundText,
        detectedIntent,
        pubName || "Desconhecido",
        partsToPass,
        chatHistory
      );
      
      console.log(`[zapi-smart-webhook] JEV AI Result:`, aiResult);

      if (aiResult.id_designacao_identificada && !targetPart) {
        targetPartId = aiResult.id_designacao_identificada;
        targetPart = upcomingPartsList.find(p => String(p.id) === targetPartId);
        matchedBy = "JEV_AI_ROUTER";
      }
      
      const isRejectedByJev = aiResult.percentual_verdade < 60 || aiResult.sugestao_acao === "NOTIFICAR_COORDENADOR" || aiResult.sugestao_acao === "RECUSAR" || !targetPart;
      
      if (isRejectedByJev) {
        console.log(`[zapi-smart-webhook] JEV AI VETOU A AÇÃO: ${aiResult.analise_sintetica} (Certeza: ${aiResult.percentual_verdade}%)`);
        detectedIntent = "OUTRO"; // Reverte a intenção para OUTRO para forçar moderação manual
        const divergentReason = aiResult.fatores_divergentes.length > 0 ? aiResult.fatores_divergentes.join(" | ") : (targetPart ? "Incompatibilidade temporal/factual" : "Nenhuma data válida encontrada na lista");
        reasonExtracted = `[BLOQUEADO JEV AI (${aiResult.percentual_verdade}% verdade)] ${aiResult.analise_sintetica} | Fatores: ${divergentReason} - Original: ${inboundText}`;
      } else {
        // Enriquecer o reasonExtracted com a análise da IA se foi validado com sucesso!
        if (detectedIntent === "RECUSAR") {
          const enrichScore = aiResult.percentual_verdade;
          const enrichFactors = aiResult.fatores_convergentes.length > 0 ? aiResult.fatores_convergentes.join(" | ") : "Plenamente justificado";
          reasonExtracted = `${inboundText} (Aprovado JEV AI - Score: ${enrichScore}% - ${enrichFactors})`;
        }
      }
    }

    // --------------------------------------------------------------------------
    // 4. Fechamento de Ciclo (Ações e Respostas)
    // --------------------------------------------------------------------------
    const replyPhone = publisherData?.phone || targetPart?.phone || (senderPhone ? senderPhone.replace(/@.*$/, "") : "");
    const greeting = getGreeting();
    const honorific = getHonorific(publisherData?.gender || targetPart?.gender || "brother");
    const originLabels = await getOriginLabelsFromSettings();
    const originLabel = resolveStimulusOriginLabel(payload, originLabels);

    // CENÁRIO 0: DECISÃO DA LIDERANÇA (SOMENTE SEC + SRVM + Admin) PARA C.1 (EXCLUSÃO) E C.2 (PRIVILÉGIO)
    if (
      detectedIntent === "APROVAR_TROCA_EXCLUIDO" ||
      detectedIntent === "MANTER_TROCA_MANUAL" ||
      detectedIntent === "MANTER_ESTA_VEZ"
    ) {
      const tipoParte = targetPart?.part_title || targetPart?.tipo_parte || "sua designação";
      const meetingLabel = targetPart
        ? await resolveEffectiveMeetingDateLabel(targetPart.week_id, targetPart.date)
        : "";
      const partDateStr = meetingLabel ? ` da reunião de *${meetingLabel}*` : "";
      const ctxLabel = leadershipDecisionKind === "privilege" ? "após alteração de privilégio" : "após exclusão/inativação do cadastro";

      let isConfiguredAdmin = false;
      try {
        const { data: admCfg } = await supabase.from("app_settings").select("value").eq("key", "zapi_admin_phones").maybeSingle();
        const admList: string[] = Array.isArray(admCfg?.value) ? admCfg.value : [];
        isConfiguredAdmin = admList.some((ap: string) => phoneMatches(senderPhone, String(ap || "")));
      } catch {
        isConfiguredAdmin = false;
      }

      if (!isConfiguredAdmin && publisherData) {
        try {
          const { data: adminProfiles } = await supabase
            .from("profiles")
            .select("publisher_id, email")
            .eq("role", "admin");
          const pubIdStr = publisherData.id ? String(publisherData.id) : "";
          const pubEmail = String(publisherData.data?.email || "").trim().toLowerCase();
          isConfiguredAdmin = (adminProfiles || []).some((ap: any) =>
            (pubIdStr && ap.publisher_id && String(ap.publisher_id) === pubIdStr) ||
            (pubEmail && ap.email && String(ap.email).trim().toLowerCase() === pubEmail)
          );
        } catch {
          // non-blocking
        }
      }

      const isAuthorizedLeader = isConfiguredAdmin || isAuthorizedForLeadershipDecision(publisherData?.data);
      const partIncidentId = targetPart?.reassignment_incident_id ? String(targetPart.reassignment_incident_id).trim() : null;
      const isStaleIncident = Boolean(targetIncidentId && partIncidentId && targetIncidentId !== partIncidentId);
      const currentResolution = targetPart?.reassignment_resolution ? String(targetPart.reassignment_resolution).trim() : null;
      const currentReasonLower = String(targetPart?.reassignment_reason || "").toLowerCase();
      const alreadyDecided =
        !targetPart?.needs_reassignment ||
        (currentResolution !== null
          ? currentResolution !== "open"
          : (
            String(targetPart?.status || "").toUpperCase() === "EM_SUBSTITUICAO" ||
            currentReasonLower.includes("substituição autorizada por") ||
            currentReasonLower.includes("substituicao autorizada por") ||
            currentReasonLower.includes("decisão manual escolhida por") ||
            currentReasonLower.includes("decisao manual escolhida por") ||
            currentReasonLower.includes("mantido esta vez por")
          ));

      if (!targetPart) {
        actionTaken = "IGNORED_PART_NOT_FOUND";
      } else if (!isAuthorizedLeader) {
        actionTaken = "IGNORED_UNAUTHORIZED_LEADER";
        outboundReply = withOriginFooter(`⚠️ ${greeting}, ${honorific} *${pubName}*. Apenas o Secretário, o Superintendente da RVM ou o Admin podem confirmar esta decisão.`, originLabel);
        await dispatchTextMessage(replyPhone, outboundReply);
      } else if (isStaleIncident) {
        actionTaken = "IGNORED_STALE_INCIDENT";
        outboundReply = withOriginFooter(`ℹ️ ${greeting}, ${honorific} *${pubName}*. Este botão refere-se a uma pendência anterior de *${tipoParte}*${partDateStr} que já foi encerrada ou substituída por um novo evento. Caso ainda haja pendência aberta, utilize a mensagem mais recente. 🙏`, originLabel);
        await dispatchTextMessage(replyPhone, outboundReply);
      } else if (alreadyDecided) {
        actionTaken = "ALREADY_RESOLVED";
        if (currentResolution === "auto_recovered") {
          outboundReply = `✅ ${greeting}, ${honorific} *${pubName}*. A pendência de *${tipoParte}*${partDateStr} foi encerrada automaticamente porque o publicador voltou a atender aos requisitos da parte. Nenhuma ação é necessária. 🙏`;
        } else if (currentResolution === "kept_this_time") {
          outboundReply = `ℹ️ ${greeting}, ${honorific} *${pubName}*. A parte *${tipoParte}*${partDateStr} já foi encerrada anteriormente com a decisão de manter a designação desta vez.`;
        } else if (currentResolution === "manual_decision") {
          outboundReply = `ℹ️ ${greeting}, ${honorific} *${pubName}*. A parte *${tipoParte}*${partDateStr} já foi reservada anteriormente para decisão manual no painel.`;
        } else if (currentResolution === "auto_swap_approved") {
          outboundReply = `ℹ️ ${greeting}, ${honorific} *${pubName}*. A substituição automática de *${tipoParte}*${partDateStr} já foi autorizada anteriormente.`;
        } else if (currentResolution === "replaced") {
          outboundReply = `ℹ️ ${greeting}, ${honorific} *${pubName}*. A parte *${tipoParte}*${partDateStr} já foi reatribuída para outro publicador.`;
        } else {
          outboundReply = `ℹ️ ${greeting}, ${honorific} *${pubName}*. A parte *${tipoParte}*${partDateStr} já teve uma decisão registrada anteriormente.`;
        }
        outboundReply = withOriginFooter(outboundReply, originLabel);
        await dispatchTextMessage(replyPhone, outboundReply);
      } else {
        const nowAuthIso = new Date().toISOString();
        const whenBr = formatNowBrtLabel();
        const currentAssignee = targetPart.resolved_publisher_name || targetPart.raw_publisher_name || "Designado atual";
        const resolvedKind = targetPart.reassignment_kind || leadershipDecisionKind;

        if (detectedIntent === "APROVAR_TROCA_EXCLUIDO") {
          const approvalReason = `Substituição autorizada por ${pubName} em ${whenBr} ${ctxLabel}`;
          await supabase
            .from("workbook_parts")
            .update({
              status: "EM_SUBSTITUICAO",
              reassignment_reason: approvalReason,
              needs_reassignment: true,
              reassignment_kind: resolvedKind,
              reassignment_resolution: "auto_swap_approved",
              had_refusal: leadershipDecisionKind === "removed",
              reassignment_marked_at: nowAuthIso,
              status_changed_at: nowAuthIso,
            })
            .eq("id", targetPart.id);

          actionTaken = leadershipDecisionKind === "privilege" ? "PRIVILEGE_SWAP_APPROVED" : "EXCLUDED_SWAP_APPROVED";
          outboundReply = withOriginFooter(`✅ *Substituição autorizada!*\n\n${greeting}, ${honorific} *${pubName}*! Confirmamos sua autorização para substituir *${currentAssignee}* em *${tipoParte}*${partDateStr}.\n\nO sistema vai selecionar o próximo irmão disponível e enviar o convite em seguida. 🙏`, originLabel);
          await dispatchTextMessage(replyPhone, outboundReply);

          await notifyOtherLeadersOfDecision(
            senderPhone,
            withOriginFooter(`ℹ️ *Decisão registrada*\n\n*${pubName}* autorizou a substituição automática de *${currentAssignee}* em *${tipoParte}*${partDateStr} (${whenBr}).`, originLabel)
          );

          try {
            await dispatchGitHubAction(targetPart, currentAssignee, approvalReason, originLabel);
          } catch (ghErr: any) {
            console.error("[zapi-smart-webhook] Erro ao disparar substituição autorizada:", ghErr);
          }
        } else if (detectedIntent === "MANTER_TROCA_MANUAL") {
          const manualReason = `Decisão manual escolhida por ${pubName} em ${whenBr} ${ctxLabel}`;
          await supabase
            .from("workbook_parts")
            .update({
              reassignment_reason: manualReason,
              needs_reassignment: true,
              reassignment_kind: resolvedKind,
              reassignment_resolution: "manual_decision",
            })
            .eq("id", targetPart.id);

          actionTaken = leadershipDecisionKind === "privilege" ? "PRIVILEGE_SWAP_HELD_MANUAL" : "EXCLUDED_SWAP_HELD_MANUAL";
          outboundReply = withOriginFooter(`✏️ *Decisão manual registrada!*\n\n${greeting}, ${honorific} *${pubName}*! A parte *${tipoParte}*${partDateStr} (*${currentAssignee}*) permanece reservada para escolha manual no painel, sem novas cobranças automáticas. 🙏`, originLabel);
          await dispatchTextMessage(replyPhone, outboundReply);

          await notifyOtherLeadersOfDecision(
            senderPhone,
            withOriginFooter(`ℹ️ *Decisão registrada*\n\n*${pubName}* optou por definir manualmente a substituição de *${currentAssignee}* em *${tipoParte}*${partDateStr} (${whenBr}).`, originLabel)
          );
        } else {
          // 3ª opção: "❌ Manter esta vez" — mantém a designação atual e dispensa o alerta da fila
          const keepReason = `Mantido esta vez por ${pubName} em ${whenBr} ${ctxLabel}`;
          await supabase
            .from("workbook_parts")
            .update({
              needs_reassignment: false,
              reassignment_reason: keepReason,
              reassignment_kind: resolvedKind,
              reassignment_resolution: "kept_this_time",
            })
            .eq("id", targetPart.id);

          actionTaken = leadershipDecisionKind === "privilege" ? "PRIVILEGE_KEPT_THIS_TIME" : "EXCLUDED_KEPT_THIS_TIME";
          outboundReply = withOriginFooter(`✅ *Designação mantida desta vez!*\n\n${greeting}, ${honorific} *${pubName}*! A parte *${tipoParte}*${partDateStr} permanece com *${currentAssignee}* e o alerta foi encerrado. 🙏`, originLabel);
          await dispatchTextMessage(replyPhone, outboundReply);

          await notifyOtherLeadersOfDecision(
            senderPhone,
            withOriginFooter(`ℹ️ *Decisão registrada*\n\n*${pubName}* decidiu *manter desta vez* a designação de *${currentAssignee}* em *${tipoParte}*${partDateStr} (${whenBr}).`, originLabel)
          );
        }
      }
    }

    // CENÁRIO 0B: INVERSÃO BILATERAL FSM (SENTIDO ÚNICO: TITULAR → AJUDANTE) — SOLICITAÇÃO DO TITULAR
    else if (detectedIntent === "INVERTER_TITULAR_AJUDANTE") {
      if (!targetPart) {
        actionTaken = "IGNORED_PART_NOT_FOUND";
      } else if (targetPart.status === "CONCLUIDA" || targetPart.status === "CANCELADA" || targetPart.status === "REJEITADA" || targetPart.status === "EM_SUBSTITUICAO") {
        actionTaken = "ALREADY_PROCESSED";
        outboundReply = `ℹ️ ${greeting}, ${honorific} *${pubName}*. Esta designação não está mais disponível para inversão de papéis.`;
        await dispatchTextMessage(replyPhone, outboundReply);
      } else if (targetPart.funcao !== "Titular") {
        actionTaken = "IGNORED_NOT_TITULAR";
        outboundReply = `ℹ️ ${greeting}, ${honorific} *${pubName}*. A opção de inverter papéis é válida apenas no sentido *Titular → Ajudante*.`;
        await dispatchTextMessage(replyPhone, outboundReply);
      } else if (targetPart.resolved_publisher_id && String(targetPart.resolved_publisher_id) !== String(publisherData?.id)) {
        actionTaken = "ALREADY_REASSIGNED";
        outboundReply = `⚠️ ${greeting}, ${honorific} *${pubName}*. Esta designação já foi atualizada para outro publicador.`;
        await dispatchTextMessage(replyPhone, outboundReply);
      } else if (!isDemonstrationPartRow(targetPart)) {
        actionTaken = "IGNORED_NOT_DEMONSTRATION";
        outboundReply = `ℹ️ ${greeting}, ${honorific} *${pubName}*. A inversão de papéis aplica-se apenas a demonstrações com parceiro na seção Faça Seu Melhor no Ministério.`;
        await dispatchTextMessage(replyPhone, outboundReply);
      } else {
        const assistantPart = await findPairedAssistantPart(targetPart);
        const partnerRow = assistantPart && allPubs
          ? (
            (assistantPart.resolved_publisher_id
              ? allPubs.find((p: any) => String(p.id) === String(assistantPart.resolved_publisher_id))
              : undefined) ||
            allPubs.find((p: any) =>
              String(p.data?.name || "").trim().toLowerCase() ===
              String(assistantPart.resolved_publisher_name || assistantPart.raw_publisher_name || "").trim().toLowerCase()
            )
          )
          : undefined;

        const partnerId = partnerRow ? String(partnerRow.id) : String(assistantPart?.resolved_publisher_id || "");
        const partnerName = String(partnerRow?.data?.name || assistantPart?.resolved_publisher_name || assistantPart?.raw_publisher_name || "").trim();
        const partnerPhone = String(partnerRow?.data?.phone || partnerRow?.data?.contact_phone || "").trim();
        const partnerCleanPhone = partnerPhone.replace(/\D/g, "");
        const partnerData = partnerRow?.data || {};
        const partnerHonorific = getHonorific(partnerData.gender || "brother");

        const partnerEligibleForInversion =
          Boolean(assistantPart && partnerId && partnerName && partnerCleanPhone.length >= 10) &&
          partnerId !== String(publisherData.id) &&
          partnerData.isServing !== false &&
          partnerData.isHelperOnly !== true &&
          partnerData.isNotQualified !== true &&
          partnerData.requestedNoParticipation !== true;

        if (!assistantPart || !partnerEligibleForInversion) {
          actionTaken = "FSM_INVERSION_PARTNER_UNAVAILABLE";
          outboundReply = `ℹ️ ${greeting}, ${honorific} *${pubName}*. No momento não foi possível encaminhar a inversão automática porque o parceiro desta demonstração não está disponível para atuar como Titular ou não possui telefone cadastrado. Caso precise de ajuste, fale diretamente com o irmão responsável pela reunião. 🙏`;
          await dispatchTextMessage(replyPhone, outboundReply);
        } else {
          const tipoParte = targetPart.part_title || targetPart.tipo_parte || "Demonstração";
          const meetingLabel = (await resolveEffectiveMeetingDateLabel(targetPart.week_id, targetPart.date)) || targetPart.date || "";
          const nowInvIso = new Date().toISOString();

          // REGRA TEMPORÁRIA (1-SHOT): ativada imediatamente no pedido do Titular,
          // INDEPENDENTEMENTE de o parceiro aceitar ou recusar. Vale apenas para a próxima 1 demonstração.
          try {
            const { data: freshReqPub } = await supabase
              .from("publishers")
              .select("id, data")
              .eq("id", publisherData.id)
              .maybeSingle();
            if (freshReqPub?.data) {
              await supabase
                .from("publishers")
                .update({
                  data: {
                    ...freshReqPub.data,
                    fsmNextAsHelperOnce: {
                      active: true,
                      sourceWeekId: String(targetPart.week_id),
                      sourcePartId: String(targetPart.id),
                      requestedAt: nowInvIso,
                    },
                  },
                })
                .eq("id", freshReqPub.id);
            }
          } catch (flagErr) {
            console.error("[zapi-smart-webhook] Falha ao gravar fsmNextAsHelperOnce:", flagErr);
          }

          // Verifica se já existe pedido pendente para esta mesma parte/dupla
          const { data: existingPending } = await supabase
            .from("fsm_role_inversion_requests")
            .select("*")
            .eq("titular_part_id", targetPart.id)
            .eq("requester_publisher_id", String(publisherData.id))
            .eq("partner_publisher_id", partnerId)
            .eq("status", "pending")
            .order("requested_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (existingPending) {
            const minsAgo = (Date.now() - new Date(existingPending.requested_at || 0).getTime()) / (1000 * 60);
            if (minsAgo < 5) {
              actionTaken = "IGNORED_RECENT_DUPLICATE";
            } else {
              actionTaken = "FSM_INVERSION_ALREADY_PENDING";
              outboundReply = `ℹ️ ${greeting}, ${honorific} *${pubName}*. Já encaminhamos seu pedido de inversão de *${tipoParte}* (${meetingLabel}) para *${partnerName}* e estamos aguardando a resposta. Caso prefira manter como está, nada será alterado. 🙏`;
              await dispatchTextMessage(replyPhone, outboundReply);
            }
          } else {
            const { data: insertedReq, error: insErr } = await supabase
              .from("fsm_role_inversion_requests")
              .insert({
                week_id: String(targetPart.week_id),
                titular_part_id: targetPart.id,
                assistant_part_id: assistantPart.id,
                requester_publisher_id: String(publisherData.id),
                requester_publisher_name: pubName,
                partner_publisher_id: partnerId,
                partner_publisher_name: partnerName,
                part_title: tipoParte,
                status: "pending",
                requested_at: nowInvIso,
              })
              .select("*")
              .single();

            if (insErr || !insertedReq) {
              console.error("[zapi-smart-webhook] Erro ao inserir fsm_role_inversion_requests:", insErr);
              actionTaken = "FSM_INVERSION_DB_ERROR";
              outboundReply = `⚠️ ${greeting}, ${honorific} *${pubName}*. Não foi possível registrar o pedido de inversão no momento. Tente novamente em instantes ou avise o responsável pela reunião.`;
              await dispatchTextMessage(replyPhone, outboundReply);
            } else {
              const partnerMsg = withOriginFooter(
                `🔄 *Pedido de Inversão de Papéis — Faça Seu Melhor no Ministério*\n\n` +
                `${greeting}, ${partnerHonorific} *${partnerName}*! 🙏\n\n` +
                `*${pubName}* (designado(a) como *Titular* da parte *${tipoParte}* na reunião de *${meetingLabel}*) perguntou se haveria possibilidade de vocês *inverterem os papéis* nesta apresentação:\n\n` +
                `• *Novo Titular:* ${partnerName}\n` +
                `• *Novo Ajudante:* ${pubName}\n\n` +
                `Você fica totalmente à vontade para decidir: caso prefira manter como está, basta tocar em *"❌ Manter como está"* e nada será alterado.\n\n` +
                `O que prefere fazer?`,
                originLabel
              );

              const partnerSend = await dispatchButtonActions(partnerPhone, partnerMsg, [
                { id: `ACEITAR_INVERSAO:${insertedReq.id}`, type: "REPLY", label: "✅ Aceitar inversão" },
                { id: `RECUSAR_INVERSAO:${insertedReq.id}`, type: "REPLY", label: "❌ Manter como está" },
              ]);

              if (!partnerSend.ok) {
                await dispatchTextMessage(partnerPhone, partnerMsg);
              } else if (partnerSend.messageId) {
                await supabase
                  .from("fsm_role_inversion_requests")
                  .update({ partner_dispatch_message_id: partnerSend.messageId })
                  .eq("id", insertedReq.id);
              }

              await supabase.from("zapi_dispatch_log").insert({
                part_id: String(assistantPart.id),
                dispatch_type: "PEDIDO_INVERSAO_FSM",
                recipient_phone: partnerCleanPhone,
                status: partnerSend.ok ? "SUCCESS" : "ERROR",
                message_id: partnerSend.messageId || null,
                publisher_id: partnerId,
              });

              outboundReply = withOriginFooter(
                `🔄 *Pedido de Inversão Enviado!*\n\n` +
                `${greeting}, ${honorific} *${pubName}*! Encaminhamos a sua solicitação para *${partnerName}* sobre a parte *${tipoParte}* (reunião de *${meetingLabel}*).\n\n` +
                `⚠️ *Lembrete:* A inversão depende da aceitação de *${partnerName}*. Caso não aceite, os papéis permanecem exatamente como foram designados e avisaremos você em seguida. 🙏`,
                originLabel
              );
              await dispatchTextMessage(replyPhone, outboundReply);
              actionTaken = "FSM_INVERSION_REQUESTED";
            }
          }
        }
      }
    }

    // CENÁRIO 0C: INVERSÃO BILATERAL FSM — RESPOSTA DO PARCEIRO (ACEITAR / RECUSAR)
    else if (detectedIntent === "ACEITAR_INVERSAO" || detectedIntent === "RECUSAR_INVERSAO") {
      if (!targetInversionRequestId) {
        actionTaken = "IGNORED_INVERSION_ID_MISSING";
      } else {
        const { data: invReq } = await supabase
          .from("fsm_role_inversion_requests")
          .select("*")
          .eq("id", targetInversionRequestId)
          .maybeSingle();

        if (!invReq) {
          actionTaken = "IGNORED_INVERSION_NOT_FOUND";
          outboundReply = `ℹ️ ${greeting}, ${honorific} *${pubName}*. Não localizamos este pedido de inversão (ele pode ter sido cancelado ou já encerrado).`;
          await dispatchTextMessage(replyPhone, outboundReply);
        } else {
          // Refina publisherData para celulares compartilhados
          const exactPartner = possiblePublishers.find(
            (p) => String(p.id) === String(invReq.partner_publisher_id)
          );
          if (!exactPartner) {
            actionTaken = "IGNORED_UNAUTHORIZED_PARTNER";
          } else {
            publisherData = exactPartner;
            pubName = exactPartner.name;
            const partnerReplyPhone = exactPartner.phone || replyPhone;
            const partnerHonorific = getHonorific(exactPartner.gender || "brother");

            const requesterRow = (allPubs || []).find((p: any) => String(p.id) === String(invReq.requester_publisher_id));
            const requesterPhone = String(requesterRow?.data?.phone || requesterRow?.data?.contact_phone || "").trim();
            const requesterHonorific = getHonorific(requesterRow?.data?.gender || "brother");

            const { data: titPartSnap } = await supabase
              .from("workbook_parts")
              .select("id, week_id, date, status, part_title, tipo_parte")
              .eq("id", invReq.titular_part_id)
              .maybeSingle();
            const meetingLabel =
              (await resolveEffectiveMeetingDateLabel(invReq.week_id, titPartSnap?.date)) ||
              titPartSnap?.date ||
              invReq.week_id;
            const partLabel = invReq.part_title || titPartSnap?.part_title || titPartSnap?.tipo_parte || "Demonstração";

            if (detectedIntent === "ACEITAR_INVERSAO") {
              const { data: rpcRes, error: rpcErr } = await supabase.rpc("accept_fsm_role_inversion", {
                p_request_id: invReq.id,
                p_partner_publisher_id: String(exactPartner.id),
              });

              if (rpcErr || !rpcRes) {
                console.error("[zapi-smart-webhook] Erro na RPC accept_fsm_role_inversion:", rpcErr);
                actionTaken = "FSM_INVERSION_RPC_ERROR";
                outboundReply = `⚠️ ${greeting}, ${partnerHonorific} *${pubName}*. Ocorreu um erro técnico ao confirmar a inversão. Por favor, avise o responsável pela reunião.`;
                await dispatchTextMessage(partnerReplyPhone, outboundReply);
              } else if (rpcRes.code === "ALREADY_DECIDED") {
                actionTaken = "ALREADY_PROCESSED";
                const statusTxt =
                  rpcRes.status === "accepted"
                    ? "já havia sido confirmada anteriormente"
                    : rpcRes.status === "declined"
                    ? "já havia sido encerrada mantendo os papéis originais"
                    : "já havia sido encerrada anteriormente";
                outboundReply = `ℹ️ ${greeting}, ${partnerHonorific} *${pubName}*. A solicitação de inversão de *${partLabel}* (${meetingLabel}) ${statusTxt}. 🙏`;
                await dispatchTextMessage(partnerReplyPhone, outboundReply);
              } else if (!rpcRes.ok) {
                actionTaken = `FSM_INVERSION_REJECTED_${String(rpcRes.code || "INVALID")}`;
                outboundReply = `ℹ️ ${greeting}, ${partnerHonorific} *${pubName}*. Esta designação (*${partLabel}*, ${meetingLabel}) sofreu alteração no programa antes da confirmação, portanto a inversão não pôde ser aplicada. 🙏`;
                await dispatchTextMessage(partnerReplyPhone, outboundReply);
              } else {
                const nowAccIso = new Date().toISOString();
                // Registra confirmações oficiais para ambos os slots invertidos
                try {
                  await supabase.from("confirmation_portal_responses").insert([
                    {
                      part_id: String(rpcRes.titular_part_id),
                      publisher_id: String(rpcRes.new_titular_id),
                      response: "confirmed",
                      part_status_after: "DESIGNADA",
                      trust_level: "zapi",
                      created_at: nowAccIso,
                    },
                    {
                      part_id: String(rpcRes.assistant_part_id),
                      publisher_id: String(rpcRes.new_assistant_id),
                      response: "confirmed",
                      part_status_after: "DESIGNADA",
                      trust_level: "zapi",
                      created_at: nowAccIso,
                    },
                  ]);
                  await supabase.from("confirmation_change_notifications").insert({
                    part_id: String(rpcRes.titular_part_id),
                    publisher_id: String(rpcRes.new_titular_id),
                    publisher_name: String(rpcRes.new_titular_name),
                    severity: "info",
                    summary: `Inversão FSM aceita em "${partLabel}" (${meetingLabel}): ${rpcRes.new_titular_name} assumiu Titular e ${rpcRes.new_assistant_name} assumiu Ajudante.`,
                    response: "confirmed",
                    reason: "Inversão Titular → Ajudante aceita pelo parceiro via WhatsApp",
                    affected_part_ids: [String(rpcRes.titular_part_id), String(rpcRes.assistant_part_id)],
                    affected_part_count: 2,
                    source: "whatsapp_webhook",
                    author_label: String(rpcRes.new_titular_name),
                    author_email: null,
                  });
                  await supabase.from("activity_logs").insert({
                    type: "FSM_INVERSION_ACCEPTED",
                    publisher_name: String(rpcRes.new_titular_name),
                    part_id: String(rpcRes.titular_part_id),
                    status: "ACCEPTED",
                    details: `Inversão FSM aceita pelo parceiro via WhatsApp em "${partLabel}" (${meetingLabel}): ${rpcRes.new_titular_name} assumiu Titular e ${rpcRes.new_assistant_name} assumiu Ajudante.`,
                  });
                } catch (auditErr) {
                  console.warn("[zapi-smart-webhook] Falha não-bloqueante ao auditar inversão aceita:", auditErr);
                }

                // 1. Confirmação ao parceiro (novo Titular)
                outboundReply = withOriginFooter(
                  `✅ *Inversão Confirmada!*\n\n` +
                  `${greeting}, ${partnerHonorific} *${rpcRes.new_titular_name}*! Muito obrigado pela sua disposição! 🙏\n\n` +
                  `Os papéis da parte *${partLabel}* (reunião de *${meetingLabel}*) foram atualizados oficialmente:\n` +
                  `• *Titular:* ${rpcRes.new_titular_name} (você)\n` +
                  `• *Ajudante:* ${rpcRes.new_assistant_name}\n\n` +
                  `Ambas as participações já constam como *confirmadas*. Que Jeová abençoe ricamente a sua preparação!`,
                  originLabel
                );
                await dispatchTextMessage(partnerReplyPhone, outboundReply);

                // 2. Aviso ao solicitante (novo Ajudante)
                if (requesterPhone) {
                  const reqNotice = withOriginFooter(
                    `✅ *Inversão Aceita e Confirmada!*\n\n` +
                    `${greeting}, ${requesterHonorific} *${rpcRes.new_assistant_name}*! *${rpcRes.new_titular_name}* aceitou gentilmente o seu pedido de inversão para a parte *${partLabel}* (reunião de *${meetingLabel}*).\n\n` +
                    `Papéis atualizados oficialmente:\n` +
                    `• *Titular:* ${rpcRes.new_titular_name}\n` +
                    `• *Ajudante:* ${rpcRes.new_assistant_name} (você)\n\n` +
                    `Ambas as participações já constam como *confirmadas*. Que Jeová abençoe a apresentação de vocês! 🙏`,
                    originLabel
                  );
                  const reqOk = await dispatchTextMessage(requesterPhone, reqNotice);
                  await supabase.from("zapi_dispatch_log").insert({
                    part_id: String(rpcRes.assistant_part_id),
                    dispatch_type: "INVERSAO_FSM_CONFIRMADA",
                    recipient_phone: requesterPhone.replace(/\D/g, ""),
                    status: reqOk ? "SUCCESS" : "ERROR",
                    message_id: null,
                    publisher_id: String(rpcRes.new_assistant_id),
                  });
                }

                // 3. Ciência informativa à liderança RVM (SRVM + Ajudante + Admin)
                await notifyRvmLeadership(
                  withOriginFooter(
                    `🔄 *Inversão Titular ↔ Ajudante Confirmada*\n\n` +
                    `📖 *Parte:* ${partLabel}\n` +
                    `📅 *Reunião:* ${meetingLabel}\n` +
                    `• *Novo Titular:* ${rpcRes.new_titular_name}\n` +
                    `• *Novo Ajudante:* ${rpcRes.new_assistant_name} (solicitante)\n` +
                    `🕒 *Quando:* ${formatNowBrtLabel()}\n` +
                    `📌 *Situação:* Ambos confirmados (DESIGNADA) via WhatsApp.`,
                    originLabel
                  ),
                  "ALERTA_INVERSAO_FSM",
                  String(rpcRes.titular_part_id)
                );

                actionTaken = "FSM_INVERSION_ACCEPTED";
              }
            } else {
              // RECUSAR_INVERSAO: nada muda na programação!
              if (invReq.status !== "pending") {
                actionTaken = "ALREADY_PROCESSED";
                outboundReply = `ℹ️ ${greeting}, ${partnerHonorific} *${pubName}*. Esta solicitação de inversão de *${partLabel}* (${meetingLabel}) já foi encerrada anteriormente. 🙏`;
                await dispatchTextMessage(partnerReplyPhone, outboundReply);
              } else {
                const nowDecIso = new Date().toISOString();
                const {data: declinedRows, error: declinedError} = await supabase
                  .from("fsm_role_inversion_requests")
                  .update({
                    status: "declined",
                    responded_at: nowDecIso,
                    updated_at: nowDecIso,
                    response_note: "Parceiro optou por manter os papéis originais.",
                  })
                  .eq("id", invReq.id)
                  .eq("status", "pending").select("id");
                if (declinedError || !declinedRows?.length) {
                  actionTaken = declinedError ? "FSM_INVERSION_DB_ERROR" : "ALREADY_PROCESSED";
                  outboundReply = withOriginFooter(declinedError
                    ? "N\u00e3o foi poss\u00edvel registrar a resposta. Tente novamente."
                    : "Esta solicita\u00e7\u00e3o de invers\u00e3o j\u00e1 foi encerrada. Consulte a programa\u00e7\u00e3o atualizada.", originLabel);
                  await dispatchTextMessage(partnerReplyPhone, outboundReply);
                } else {


                try {
                  await supabase.from("activity_logs").insert({
                    type: "FSM_INVERSION_DECLINED",
                    publisher_name: String(invReq.partner_publisher_name),
                    part_id: String(invReq.titular_part_id),
                    status: "DECLINED",
                    details: `Inversão FSM recusada ("Manter como está") pelo parceiro ${invReq.partner_publisher_name} via WhatsApp em "${partLabel}" (${meetingLabel}); papéis originais mantidos.`,
                  });
                } catch { /* non-blocking */ }

                // 1. Retorno cordial ao parceiro
                outboundReply = withOriginFooter(
                  `👍 *Sem problema algum!*\n\n` +
                  `${greeting}, ${partnerHonorific} *${invReq.partner_publisher_name}*! Mantivemos tudo exatamente como foi designado originalmente na parte *${partLabel}* (reunião de *${meetingLabel}*):\n` +
                  `• *Titular:* ${invReq.requester_publisher_name}\n` +
                  `• *Ajudante:* ${invReq.partner_publisher_name} (você)\n\n` +
                  `Já avisamos *${invReq.requester_publisher_name}* com todo carinho. Muito obrigado pelo pronto retorno! 🙏`,
                  originLabel
                );
                await dispatchTextMessage(partnerReplyPhone, outboundReply);

                // 2. Retorno gentil ao solicitante (com botões típicos se ainda estiver PROPOSTA)
                if (requesterPhone) {
                  const stillPending = titPartSnap?.status === "PROPOSTA";
                  let reqMsg =
                    `ℹ️ *Retorno sobre o Pedido de Inversão*\n\n` +
                    `${greeting}, ${requesterHonorific} *${invReq.requester_publisher_name}*. *${invReq.partner_publisher_name}* prefere manter os papéis como foram designados originalmente na parte *${partLabel}* (reunião de *${meetingLabel}*).\n\n` +
                    `Portanto, nada foi alterado:\n` +
                    `• *Titular:* ${invReq.requester_publisher_name} (você)\n` +
                    `• *Ajudante:* ${invReq.partner_publisher_name}`;

                  let reqSentOk = false;
                  let reqMsgId: string | null = null;
                  if (stillPending) {
                    reqMsg = withOriginFooter(`${reqMsg}\n\nPor favor, confirme abaixo se poderá realizar a parte como Titular:`, originLabel);
                    const btnRes = await dispatchButtonActions(requesterPhone, reqMsg, [
                      { id: `CONFIRMAR:${invReq.titular_part_id}`, type: "REPLY", label: "✅ Confirmar" },
                      { id: `RECUSAR:${invReq.titular_part_id}`, type: "REPLY", label: "❌ Não Poderei" },
                    ]);
                    reqSentOk = btnRes.ok;
                    reqMsgId = btnRes.messageId || null;
                    if (!reqSentOk) {
                      reqSentOk = await dispatchTextMessage(requesterPhone, reqMsg);
                    }
                  } else {
                    reqMsg = withOriginFooter(`${reqMsg}\n\nQue Jeová abençoe a preparação de vocês! 🙏`, originLabel);
                    reqSentOk = await dispatchTextMessage(requesterPhone, reqMsg);
                  }

                  await supabase.from("zapi_dispatch_log").insert({
                    part_id: String(invReq.titular_part_id),
                    dispatch_type: "INVERSAO_FSM_RECUSADA",
                    recipient_phone: requesterPhone.replace(/\D/g, ""),
                    status: reqSentOk ? "SUCCESS" : "ERROR",
                    message_id: reqMsgId,
                    publisher_id: String(invReq.requester_publisher_id),
                  });
                }

                actionTaken = "FSM_INVERSION_DECLINED";
                }
              }
            }
          }
        }
      }
    }

    // CENÁRIO 0D: RECONVITE MENSAL — REVERSÃO DE PREFERÊNCIA (1 BOTÃO NATIVO)
    else if (detectedIntent === "REVERTER_NAO_PARTICIPAR" || detectedIntent === "REVERTER_SO_AJUDANTE") {
      // Botoes de reconvites legados nao alteram preferencias nem geram mensagens.
      actionTaken = "IGNORED_LEGACY_MONTHLY_REINVITE";
    }

    // CENÁRIO 1: CONFIRMAÇÃO
    else if (detectedIntent === "CONFIRMAR") {
      const tipoParte = targetPart?.tipo_parte || targetPart?.part_title || "sua designação";
      const effectiveMeetingLabel = targetPart
        ? await resolveEffectiveMeetingDateLabel(targetPart.week_id, targetPart.date)
        : "";
      const partDateStr = effectiveMeetingLabel ? ` da reunião de *${effectiveMeetingLabel}*` : "";
      const payloadMeta = (payload as any)?.metadata || {};
      const isExternalSync = isExternalSyncSource(payloadMeta.source);
      const actorName = payloadMeta.actor_name ? String(payloadMeta.actor_name).trim() : "";

      if (!targetPart) {
        actionTaken = "IGNORED_NO_PRECEDING_DISPATCH";
        console.log(`[zapi-smart-webhook] Texto de confirmação ignorado: nenhum dispatch prévio recente para ${senderPhone}`);
      } else if (targetPart.status === "CONCLUIDA" || targetPart.status === "CANCELADA") {
        actionTaken = "ALREADY_PROCESSED";
      } else if (targetPart.status === "DESIGNADA" && targetPart.resolved_publisher_id === publisherData?.id) {
        const changedAt = new Date(targetPart.status_changed_at || targetPart.updated_at || 0).getTime();
        const now = Date.now();
        const minutesSinceChange = (now - changedAt) / (1000 * 60);

        if (minutesSinceChange < 5) {
          actionTaken = "IGNORED_RECENT_DUPLICATE";
          console.log(`[zapi-smart-webhook] Confirmação ignorada silenciosamente (Duplo clique em menos de 5 min)`);
        } else {
          actionTaken = "ALREADY_PROCESSED_SPAM_LOCKED";
          outboundReply = withOriginFooter(`✅ ${greeting}, ${honorific} *${pubName}*! Vimos que sua designação de *${tipoParte}*${partDateStr} já estava confirmada. Muito obrigado pela sua disposição! Que Jeová abençoe sua preparação. 🙏`, originLabel);
          console.log(`[zapi-smart-webhook] Confirmação ignorada (Duplo Clique): Parte já estava DESIGNADA para ${pubName}`);
          await dispatchTextMessage(replyPhone, outboundReply);
        }
      } else if (targetPart.resolved_publisher_id && targetPart.resolved_publisher_id !== publisherData?.id) {
        actionTaken = "ALREADY_REASSIGNED";
        outboundReply = withOriginFooter(`⚠️ ${greeting}, ${honorific} *${pubName}*. A designação de *${tipoParte}*${partDateStr} já foi repassada para outro irmão. Agradecemos de coração a sua disposição e o seu espírito voluntário! Que Jeová o(a) abençoe. 🙏`, originLabel);
        console.log(`[zapi-smart-webhook] Confirmação negada: Parte já repassada para outro publicador.`);
        await dispatchTextMessage(replyPhone, outboundReply);
      } else if (
        isExternalSync &&
        (targetPart.status === "REJEITADA" || targetPart.status === "EM_SUBSTITUICAO")
      ) {
        actionTaken = "IGNORED_STALE_EXTERNAL_CONFIRM_ON_REJECTED";
        console.log(`[zapi-smart-webhook] Confirmação inbound externa ignorada: parte ${targetPart.id} já está ${targetPart.status}.`);
      } else {
        // Concorrência segura: assegura status DESIGNADA e limpa needs_reassignment para cancelar qualquer troca em voo
        await supabase
          .from("workbook_parts")
          .update({
            status: "DESIGNADA",
            needs_reassignment: false,
            reassignment_reason: null,
            reassignment_marked_at: null,
            ...(targetPart.needs_reassignment ? { reassignment_resolution: "dismissed" } : {}),
            status_changed_at: new Date().toISOString(),
          })
          .eq("id", targetPart.id);

        // Registra em confirmation_portal_responses para o modal S-89 carimbar como ACEITA!
        const confirmedPublisherId = String(targetPart.resolved_publisher_id || targetPart.publisher_id || publisherData?.id || "0");
        const nowConfirmIso = new Date().toISOString();
        await supabase
          .from("confirmation_portal_responses")
          .insert({
            part_id: String(targetPart.id),
            publisher_id: confirmedPublisherId,
            response: "confirmed",
            part_status_after: "DESIGNADA",
            trust_level: isExternalSync ? "external_sync" : "zapi",
            created_at: nowConfirmIso,
          });

        // Alimenta o sino confirmation_change_notifications (UI 1) de forma não-bloqueante
        try {
          const actorSuffix = isExternalSync && actorName && actorName !== pubName
            ? ` (registrado por ${actorName})`
            : "";
          await supabase.from("confirmation_change_notifications").insert({
            part_id: String(targetPart.id),
            publisher_id: confirmedPublisherId,
            publisher_name: pubName,
            severity: "info",
            summary: `${pubName} CONFIRMOU a parte "${tipoParte}"${partDateStr.replace(/\*/g, "")}${actorSuffix}.`,
            response: "confirmed",
            reason: null,
            affected_part_ids: [],
            affected_part_count: 0,
            source: isExternalSync ? "external_sync" : "whatsapp_webhook",
            author_label: actorName || pubName,
            author_email: null,
          });
        } catch (bellErr) {
          console.warn("[zapi-smart-webhook] Falha não-bloqueante ao registrar sino de confirmação:", bellErr);
        }

        actionTaken = "STATUS_CONFIRMADA";

        outboundReply = withOriginFooter(
          `✅ *Confirmação Registrada!*\n\n${greeting}, ${honorific} *${pubName}*! Ficamos muito felizes com a sua confirmação para a parte de *${tipoParte}*${partDateStr}.\n\nQue Jeová abençoe ricamente a sua preparação! 🙏`,
          originLabel
        );
        if ((payload as any)?.metadata?.suppressReply === true) {
          console.log(`[zapi-smart-webhook] Resposta direta suprimida por metadata.suppressReply=true.`);
        } else {
          console.log(`[zapi-smart-webhook] Despachando resposta cordial de confirmação para ${replyPhone}...`);
          await dispatchTextMessage(replyPhone, outboundReply);
        }
      }
    }

    // CENÁRIO 2: RECUSA
    else if (detectedIntent === "RECUSAR") {
      const tipoParte = targetPart?.tipo_parte || targetPart?.part_title || "sua designação";
      const effectiveMeetingLabel = targetPart
        ? await resolveEffectiveMeetingDateLabel(targetPart.week_id, targetPart.date)
        : "";
      const partDateStr = effectiveMeetingLabel ? ` da reunião de *${effectiveMeetingLabel}*` : "";
      const payloadMeta = (payload as any)?.metadata || {};
      const isExternalSync = isExternalSyncSource(payloadMeta.source);
      const actorName = payloadMeta.actor_name ? String(payloadMeta.actor_name).trim() : "";
      const actorAtFormatted = formatBrtShortTimestamp(payloadMeta.actor_at);
      const actorIsSelf = payloadMeta.actor_is_self === true;

      if (!targetPart) {
        actionTaken = "IGNORED_NO_PRECEDING_DISPATCH";
        console.log(`[zapi-smart-webhook] Texto de recusa ignorado: nenhum dispatch prévio recente para ${senderPhone}`);
      } else if (["CONCLUIDA","CANCELADA"].includes(targetPart.status)) {
        actionTaken = "ALREADY_PROCESSED";
      } else if (targetPart.status === "REJEITADA" || targetPart.status === "EM_SUBSTITUICAO") {
        const changedAt = new Date(targetPart.status_changed_at || targetPart.updated_at || 0).getTime();
        const now = Date.now();
        const minutesSinceChange = (now - changedAt) / (1000 * 60);

        if (minutesSinceChange < 5) {
          actionTaken = "IGNORED_RECENT_DUPLICATE";
          console.log(`[zapi-smart-webhook] Recusa ignorada silenciosamente (Duplo clique em menos de 5 min)`);
        } else {
          actionTaken = "ALREADY_REJECTED_SPAM_LOCKED";
          outboundReply = withOriginFooter(`⚠️ ${greeting}, ${honorific} *${pubName}*. Já havíamos registrado que você não poderá realizar a parte de *${tipoParte}*${partDateStr}. Fique em paz, os irmãos responsáveis já foram avisados. 🙏`, originLabel);
          console.log(`[zapi-smart-webhook] Recusa ignorada (Duplo Clique): Parte já estava REJEITADA/EM_SUBSTITUICAO`);
          await dispatchTextMessage(replyPhone, outboundReply);
        }
      } else if (!targetPart.resolved_publisher_id || !publisherData?.id || String(targetPart.resolved_publisher_id) !== String(publisherData.id)) {
        actionTaken = "ALREADY_REASSIGNED";
        outboundReply = withOriginFooter(`⚠️ ${greeting}, ${honorific} *${pubName}*. A designação de *${tipoParte}*${partDateStr} já foi repassada para outro irmão. Agradecemos por nos avisar! Que Jeová o(a) abençoe. 🙏`, originLabel);
        console.log(`[zapi-smart-webhook] Recusa cancelada: Designado atual (${targetPart.resolved_publisher_name || "vazio"}) não corresponde ao solicitante (${pubName}).`);
        await dispatchTextMessage(replyPhone, outboundReply);
      } else {
        const metaReason = payloadMeta.reason ? String(payloadMeta.reason).trim() : "";
        const customTextReason = inboundText && !["Não Poderei", "❌ Não Poderei"].includes(inboundText.trim()) ? inboundText.trim() : "";
        const reason = reasonExtracted || metaReason || customTextReason || "Impossibilidade informada.";

        // REGRA DE AUTORIA (decisão Eliezer):
        // Se a parte JÁ estava confirmada (DESIGNADA) e a recusa veio do aplicativo externo
        // sem confirmação de que foi o PRÓPRIO designado (ex.: alteração por terceiro ou autor indefinido),
        // SEGURA a troca automática e alerta a liderança (SRVM, Ajudantes e Admin) com a autoria.
        const isThirdPartyExternalRefusalOnConfirmed =
          isExternalSync &&
          targetPart.status === "DESIGNADA" &&
          !actorIsSelf;

        if (isThirdPartyExternalRefusalOnConfirmed) {
          const authorDesc = actorName
            ? `${actorName}${actorAtFormatted ? ` (${actorAtFormatted})` : ""}`
            : "autor não identificado no aplicativo externo";
          const holdReason = `Recusa registrada por ${authorDesc} sobre parte já confirmada — aguardando confirmação da liderança`;

          await supabase
            .from("workbook_parts")
            .update({
              needs_reassignment: true,
              reassignment_reason: holdReason,
              reassignment_marked_at: new Date().toISOString(),
              reassignment_incident_id: crypto.randomUUID(),
              reassignment_kind: "refusal",
              reassignment_resolution: "manual_decision",
            })
            .eq("id", targetPart.id);

          try {
            await supabase.from("confirmation_change_notifications").insert({
              part_id: String(targetPart.id),
              publisher_id: String(targetPart.resolved_publisher_id || publisherData?.id || "0"),
              publisher_name: pubName,
              severity: "critical",
              summary: `Recusa externa sobre parte já confirmada de ${pubName} ("${tipoParte}"${partDateStr.replace(/\*/g, "")}) — alteração feita por ${authorDesc}. Troca automática retida para decisão humana.`,
              response: "refused",
              reason: holdReason,
              affected_part_ids: [targetPart.id],
              affected_part_count: 1,
              source: "external_sync",
              author_label: actorName || "Aplicativo externo",
              author_email: null,
            });
          } catch (bellErr) {
            console.warn("[zapi-smart-webhook] Falha não-bloqueante ao registrar sino de recusa por terceiro:", bellErr);
          }

          actionTaken = "HELD_THIRD_PARTY_EXTERNAL_REFUSAL";
          await dispatchAlertToLeadership(
            targetPart,
            pubName,
            `Alteração registrada no aplicativo externo por *${authorDesc}* em uma parte que já estava confirmada. A troca automática foi retida para confirmação manual.`,
            originLabel
          );
        } else {
        // Ler a chave zapi_automation_active da app_settings (mesma da UI)
        const { data: settingsData } = await supabase
          .from("app_settings")
          .select("value")
          .eq("key", "zapi_automation_active")
          .maybeSingle();
        
        const isAutoReassignON = settingsData?.value === "ON" || settingsData?.value === "true" || settingsData?.value === true;

        const refusalIncidentId = crypto.randomUUID();
        const { data: appliedRefusal, error: refusalError } = await supabase
          .from("workbook_parts")
          .update({
            status: "REJEITADA",
            needs_reassignment: true,
            had_refusal: true,
            rejected_reason: reason,
            reassignment_incident_id: refusalIncidentId,
            reassignment_kind: "refusal",
            reassignment_resolution: "open",
            reassignment_marked_at: new Date().toISOString(),
            status_changed_at: new Date().toISOString(),
          })
          .eq("id", targetPart.id)
          .eq("resolved_publisher_id", String(publisherData.id))
          .eq("status", targetPart.status)
          .select("id")
          .maybeSingle();
        if (refusalError || !appliedRefusal) {
          actionTaken = refusalError ? "REFUSAL_WRITE_FAILED" : "STALE_REFUSAL";
        } else {
        // The database trigger closed only requests invalidated by this incident.
        // A failure here must never re-open the refusal or suppress the reassignment.
        try {
          const {data: cancelled, error: cancelledError} = await supabase
            .from("fsm_role_inversion_requests").select("id,titular_part_id,assistant_part_id,requester_publisher_id,partner_publisher_id,part_title")
            .eq("status","cancelled").eq("response_note", "Designacao recusada; incidente: " + refusalIncidentId);
          if (cancelledError) throw cancelledError;
          for (const req of cancelled || []) {
            const isRequester = String(req.requester_publisher_id) === String(publisherData.id) && String(req.titular_part_id) === String(targetPart.id);
            const isPartner = String(req.partner_publisher_id) === String(publisherData.id) && String(req.assistant_part_id) === String(targetPart.id);
            if (!isRequester && !isPartner) continue;
            const otherId = isRequester ? req.partner_publisher_id : req.requester_publisher_id;
            const otherPartId = isRequester ? req.assistant_part_id : req.titular_part_id;
            const {data: otherPart} = await supabase.from("workbook_parts").select("resolved_publisher_id,status").eq("id",otherPartId).maybeSingle();
            if (!otherPart || String(otherPart.resolved_publisher_id)!==String(otherId) || ["CONCLUIDA","CANCELADA","REJEITADA","EM_SUBSTITUICAO"].includes(otherPart.status)) continue;
            const {data: otherPublisher} = await supabase.from("publishers").select("id,data").eq("id",otherId).maybeSingle();
            const otherPhone = String(otherPublisher?.data?.phone || "").replace(/\D/g,"");
            if (!otherPhone || otherPublisher?.data?.isServing === false || otherPhone.slice(-11) === String(senderPhone || "").replace(/\D/g,"").slice(-11)) continue;
            const message = withOriginFooter(
              "*Pedido de invers\u00e3o encerrado*\n\nO pedido de invers\u00e3o de pap\u00e9is para *" + (req.part_title || tipoParte) + "*" + partDateStr +
              " n\u00e3o pode mais ser aplicado porque a dupla sofreu uma altera\u00e7\u00e3o. A invers\u00e3o n\u00e3o foi realizada. Aguarde a comunica\u00e7\u00e3o da programa\u00e7\u00e3o atualizada.",
              originLabel);
            const ok = await dispatchTextMessage(otherPhone, message);
            await supabase.from("zapi_dispatch_log").insert({
              part_id: String(otherPartId), dispatch_type: "INVERSAO_FSM_CANCELADA", recipient_phone: otherPhone,
              publisher_id: String(otherId), incident_id: refusalIncidentId, status: ok ? "SUCCESS" : "ERROR"
            });
          }
        } catch {
          console.warn("[zapi-smart-webhook] Inversion cancellation notice requires recovery");
        }


        const refusedPublisherId = String(targetPart.resolved_publisher_id || targetPart.publisher_id || publisherData?.id || "0");
        await supabase
          .from("confirmation_portal_responses")
          .insert({
            part_id: String(targetPart.id),
            publisher_id: refusedPublisherId,
            response: "refused",
            response_reason: reason,
            part_status_after: "REJEITADA",
            trust_level: isExternalSync ? "external_sync" : "zapi",
            created_at: new Date().toISOString(),
          });

        await supabase.from("refusal_logs").insert({
          part_id: targetPart.id,
          publisher_name: pubName,
          reason: reason,
          week_id: targetPart.week_id,
          tipo_parte: targetPart.tipo_parte || targetPart.part_title,
        });

        // Alimenta o sino confirmation_change_notifications (UI 1) de forma não-bloqueante
        try {
          const actorNote = isExternalSync && actorName
            ? ` (alteração feita por ${actorName}${actorAtFormatted ? ` em ${actorAtFormatted}` : ""})`
            : "";
          await supabase.from("confirmation_change_notifications").insert({
            part_id: String(targetPart.id),
            publisher_id: refusedPublisherId,
            publisher_name: pubName,
            severity: "critical",
            summary: `${pubName} RECUSOU "${tipoParte}"${partDateStr.replace(/\*/g, "")}${actorNote} — motivo: ${reason}`,
            response: "refused",
            reason: reason,
            affected_part_ids: [targetPart.id],
            affected_part_count: 1,
            source: isExternalSync ? "external_sync" : "whatsapp_webhook",
            author_label: actorName || pubName,
            author_email: null,
          });
        } catch (bellErr) {
          console.warn("[zapi-smart-webhook] Falha não-bloqueante ao registrar sino de recusa:", bellErr);
        }

        actionTaken = "STATUS_REJEITADA";

        if (isAutoReassignON) {
          console.log(`[zapi-smart-webhook] AUTOMAÇÃO ON: Disparando GitHub Action (repository_dispatch) para a parte ${targetPart.id}`);
          outboundReply = withOriginFooter(`Muito obrigado por nos avisar com antecedência, ${honorific} *${pubName}*! Registramos que você não poderá realizar a parte de *${tipoParte}*${partDateStr}. Os irmãos responsáveis pela reunião já foram informados para providenciar um substituto. Que Jeová continue abençoando seu serviço! 🙏`, originLabel);
          if (payloadMeta.suppressReply !== true) {
            await dispatchTextMessage(replyPhone, outboundReply);
          }

          // Disparar o GitHub Actions webhook com fallback defensivo para a liderança
          try {
            await dispatchGitHubAction(targetPart, pubName, reason, originLabel);
          } catch (ghErr: any) {
            console.error('[zapi-smart-webhook] Erro não tratado ao disparar GitHub Action:', ghErr);
            
            // Log técnico de falha de infraestrutura (nunca exposto no WhatsApp)
            await supabase.from("zapi_dispatch_log").insert({
              dispatch_type: "SYSTEM_ERROR",
              recipient_phone: "Sistema",
              status: "FAILED",
              message_id: ghErr.message || "Erro desconhecido",
              part_id: targetPart.id
            });
          }
          
          // Nota: dispatchAlertToLeadership não é chamado aqui porque o robô headless assumirá o comando e alertará a liderança após trocar.
        } else {
          console.log(`[zapi-smart-webhook] AUTOMAÇÃO OFF: Fluxo semi-automático tradicional.`);
          if (!reasonExtracted) {
            outboundReply = withOriginFooter(`${greeting}, ${honorific} *${pubName}*. Registramos que não será possível realizar a parte de *${tipoParte}*${partDateStr}.\n\nPor favor, poderia nos informar brevemente o *motivo* para que possamos repassar aos irmãos responsáveis pela reunião?`, originLabel);
            await dispatchTextMessage(replyPhone, outboundReply);
          } else {
            outboundReply = withOriginFooter(`Muito obrigado por nos avisar com antecedência, ${honorific} *${pubName}*! Registramos que não poderá realizar a parte de *${tipoParte}*${partDateStr}. Já informamos aos irmãos responsáveis para providenciar a substituição. Desejamos tudo de bom e, se for o caso de saúde, uma pronta recuperação! 🙏`, originLabel);
            await dispatchTextMessage(replyPhone, outboundReply);
            await dispatchAlertToLeadership(targetPart, pubName, reason, originLabel);
          }
        }
        } // persisted refusal only
        }
      }
    }

    // CENÁRIO 3: DISPONIBILIDADE
    else if (detectedIntent === "DISPONIBILIDADE") {
      actionTaken = "DISPONIBILIDADE_REQUESTED";
      const appUrl = "https://rvm-designacoes-antigravity.vercel.app";
      const token = publisherData?.id ? await getOrCreateAvailabilityToken(publisherData.id, pubName) : "";
      const link = token ? `${appUrl}/?portal=availability&token=${token}` : `${appUrl}/`;

      if (matchedBy === "TEMPORAL_WINDOW" || matchedBy === "UNMATCHED") {
        // Soft Confirmation para texto livre: evita enviar o painel intrusivamente
        outboundReply = withOriginFooter(`${greeting}, ${honorific} *${pubName}*, notamos que mencionou algo sobre sua agenda ou disponibilidade.\n\nDeseja acessar seu painel para atualizar suas datas ausentes?`, originLabel);
        const btnSent = await dispatchButtonActionUrl(replyPhone, outboundReply, "📅 Sim, Abrir Painel", link);
        if (!btnSent) await dispatchTextMessage(replyPhone, withOriginFooter(`${outboundReply}\n\nAcesse aqui: ${link}`, originLabel));
      } else {
        // Disparo direto via Botão explícito
        const promptMsg = withOriginFooter(`📅 *Painel de Disponibilidade*\n\n${greeting}, ${honorific} *${pubName}*, por favor, toque no botão abaixo para abrir o seu painel e indicar as semanas em que estará ausente:`, originLabel);
        const buttonSent = await dispatchButtonActionUrl(replyPhone, promptMsg, "📅 Abrir Painel", link);
        
        if (!buttonSent) {
          outboundReply = withOriginFooter(`📅 *Atualização de Disponibilidade*\n\n${greeting}, ${honorific} *${pubName}*, por favor, toque no link abaixo para marcar as semanas em que estará ausente ou disponível nos próximos meses:\n\n👉 ${link}\n\n_As datas marcadas são bloqueadas automaticamente nas próximas designações._`, originLabel);
          await dispatchTextMessage(replyPhone, outboundReply);
        } else {
          outboundReply = `[Botão CTA de Disponibilidade enviado: ${link}]`;
        }
      }
    }

    // CENÁRIO 4: PERMUTA (TROCA COM OUTRO IRMÃO)
    else if (detectedIntent === "PERMUTA") {
      actionTaken = "SWAP_REQUESTED";
      outboundReply = withOriginFooter(`${greeting}, ${honorific} *${pubName}*, registramos o seu pedido de troca!\n\nJá encaminhamos a sua solicitação para avaliação dos irmãos responsáveis. Lembramos que toda troca precisa da aprovação deles para ter validade oficial no programa da reunião.\n\nAssim que eles analisarem, você será avisado(a)! 🙏`, originLabel);
      await dispatchTextMessage(replyPhone, outboundReply);

      // Alerta a liderança sobre a tentativa de permuta
      await dispatchSwapAlertToLeadership(targetPart, pubName, inboundText, originLabel);
    }

    // --------------------------------------------------------------------------
    // 5. Auditoria na Tabela zapi_smart_interactions
    // --------------------------------------------------------------------------
    const processingTimeMs = Date.now() - startTime;
    const finalPayload = {
      phone: senderPhone,
      publisher_id: publisherData?.id || null,
      publisher_name: pubName,
      workbook_part_id: targetPart?.id || null,
      inbound_message_id: inboundMessageId,
      inbound_text: inboundText,
      raw_payload: payload,
      matched_by: matchedBy,
      detected_intent: detectedIntent,
      confidence: confidence,
      action_taken: actionTaken,
      reason_extracted: reasonExtracted,
      outbound_reply_text: outboundReply,
      processing_time_ms: processingTimeMs,
    };
    
    if (inboundMessageId) {
      await supabase.from("zapi_smart_interactions").update(finalPayload).eq("inbound_message_id", inboundMessageId);
    } else {
      await supabase.from("zapi_smart_interactions").insert(finalPayload);
    }

    return;
  } catch (err: any) {
    console.error("[zapi-smart-webhook] Erro ao processar webhook:", err);
    return;
  }
}

// ============================================================================
// Funções Auxiliares de Envio e Notificação
// ============================================================================

/** Dispara botões nativos Z-API (REPLY/URL) via Edge Function send-whatsapp */
async function dispatchButtonActions(
  phone: string,
  message: string,
  buttonActions: Array<{ id: string; type: "REPLY" | "URL"; label: string; url?: string }>
): Promise<{ ok: boolean; messageId?: string }> {
  const cleanPhone = String(phone || "").replace(/\D/g, "");
  if (cleanPhone.length < 10) return { ok: false };
  try {
    const res = await fetch(`${supabaseUrl}/functions/v1/send-whatsapp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...internalHeaders(supabaseServiceKey, readEnv),
      },
      body: JSON.stringify({
        action: "send-button-actions",
        phone: cleanPhone,
        message,
        buttonActions,
      }),
    });
    const data = await res.json().catch(() => ({}));
    console.log(`[zapi-smart-webhook] dispatchButtonActions status=${res.status}`);
    return {
      ok: res.ok && data?.success !== false,
      messageId: data?.messageId ? String(data.messageId) : undefined,
    };
  } catch (err) {
    console.error("[zapi-smart-webhook] Falha ao enviar dispatchButtonActions:", err);
    return { ok: false };
  }
}

/** Verifica se a linha de workbook_parts é uma Demonstração FSM (exige parceiro, S-38 §7/§8/§10/§11). */
function isDemonstrationPartRow(part: any): boolean {
  if (!part) return false;
  const norm = (s: any) =>
    String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  const titleNorm = norm(part.part_title || part.tipo_parte);
  const descNorm = norm(part.descricao);
  const modNorm = norm(part.modalidade);

  // S-38 §9: "O que você diria?" é Consideração (ensino), não demonstração
  if (titleNorm.includes("o que voce diria")) return false;

  // S-38 §11: "Explicando suas crenças" pode ser Discurso (solo) ou Demonstração (com parceiro)
  if (titleNorm.includes("explicando")) {
    const descStartsDemo = /^demonstrac/.test(descNorm);
    const isSpeech =
      modNorm.includes("discurso") ||
      (!descStartsDemo && (titleNorm.includes("discurso") || /^discurso\b/.test(descNorm)));
    return !isSpeech;
  }

  return modNorm.includes("demonstrac");
}

/** Localiza a linha pareada de Ajudante para uma Demonstração Titular na mesma semana e sala. */
async function findPairedAssistantPart(titularPart: any): Promise<any | null> {
  if (!titularPart?.week_id) return null;
  const { data: weekRows } = await supabase
    .from("workbook_parts")
    .select("*")
    .eq("week_id", titularPart.week_id)
    .eq("funcao", "Ajudante")
    .neq("id", titularPart.id);

  if (!weekRows || weekRows.length === 0) return null;

  const isSalaB = (row: any) => String(row?.modalidade || "").toLowerCase().includes("b");
  const titSalaB = isSalaB(titularPart);
  const titNum = String(titularPart.part_title || titularPart.tipo_parte || "").match(/^(\d+)/)?.[1] || null;

  const candidates = weekRows.filter(
    (r: any) =>
      r.status !== "CANCELADA" &&
      r.status !== "CONCLUIDA" &&
      isSalaB(r) === titSalaB &&
      (r.resolved_publisher_id || r.resolved_publisher_name || r.raw_publisher_name)
  );

  if (titNum) {
    const byNum = candidates.find(
      (r: any) => String(r.part_title || r.tipo_parte || "").match(/^(\d+)/)?.[1] === titNum
    );
    if (byNum) return byNum;
  }

  const bySeq = candidates.find((r: any) => r.seq === titularPart.seq || r.seq === Number(titularPart.seq) + 1);
  if (bySeq) return bySeq;

  return candidates.find((r: any) => String(r.tipo_parte || "") === String(titularPart.tipo_parte || "")) || null;
}

/** Envia notificação operacional exclusivamente para SRVM + Ajudante SRVM + Admins. */
async function notifyRvmLeadership(message: string, dispatchType: string, partId: string | null): Promise<void> {
  try {
    const targetPhones = new Map<string, string>(); // last8 -> phone
    const addPhone = (raw?: string | null) => {
      const d = cleanPhoneDigits(String(raw || ""));
      if (d.length >= 10) {
        targetPhones.set(d.slice(-8), d.startsWith("55") ? d : `55${d}`);
      }
    };

    try {
      const { data: admCfg } = await supabase.from("app_settings").select("value").eq("key", "zapi_admin_phones").maybeSingle();
      if (Array.isArray(admCfg?.value)) {
        for (const ap of admCfg.value) addPhone(String(ap || ""));
      }
    } catch { /* ignore */ }

    const { data: pubs } = await supabase.from("publishers").select("id, data");
    for (const pub of pubs || []) {
      const d = (pub as any).data || {};
      if (d.isServing === false) continue;
      const funcao = String(d.funcao || "");
      const role = String(d.role || "");
      const roles: string[] = Array.isArray(d.canonicalProfile?.congregationRoles)
        ? d.canonicalProfile.congregationRoles.map(String)
        : [];
      const isSrvm = roles.includes("rvm_overseer") || funcao.includes("Superintendente da Reunião Vida e Ministério");
      const isAjdSrvm = roles.includes("rvm_assistant") || funcao.includes("Ajudante do Superintendente da Reunião Vida e Ministério");
      const isAdmin = role === "admin";
      if (isSrvm || isAjdSrvm || isAdmin) {
        addPhone(d.phone || d.contact_phone);
      }
    }

    for (const phone of targetPhones.values()) {
      const ok = await dispatchTextMessage(phone, message);
      await supabase.from("zapi_dispatch_log").insert({
        part_id: partId,
        dispatch_type: dispatchType,
        recipient_phone: phone,
        status: ok ? "SUCCESS" : "ERROR",
        message_id: null,
      });
    }
  } catch (err) {
    console.warn("[zapi-smart-webhook] Falha não-bloqueante ao notificar liderança RVM:", err);
  }
}

/** Dispara botão de ação (CTA URL) via Edge Function send-whatsapp */
async function dispatchButtonActionUrl(phone: string, message: string, buttonLabel: string, url: string): Promise<boolean> {
  try {
    const res = await fetch(`${supabaseUrl}/functions/v1/send-whatsapp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...internalHeaders(supabaseServiceKey, readEnv),
      },
      body: JSON.stringify({
        action: "send-button-actions",
        phone: phone,
        message: message,
        buttonActions: [
          {
            id: "1",
            type: "URL",
            url: url,
            label: buttonLabel,
          }
        ]
      }),
    });
    const data = await res.json().catch(() => ({}));
    console.log(`[zapi-smart-webhook] dispatchButtonActionUrl status=${res.status}`);
    return res.ok && Boolean(data?.success);
  } catch (err) {
    console.error("[zapi-smart-webhook] Falha ao enviar button-actions:", err);
    return false;
  }
}

/** Dispara mensagem de texto via Edge Function send-whatsapp */
async function dispatchTextMessage(phone: string, message: string) {
  if (!phone || String(phone).replace(/\D/g, "").length < 10) {
    return false;
  }
  try {
    const res = await fetch(`${supabaseUrl}/functions/v1/send-whatsapp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...internalHeaders(supabaseServiceKey, readEnv),
      },
      body: JSON.stringify({
        action: "send-text",
        phone: phone,
        message: message,
      }),
    });
    const data = await res.json().catch(() => ({}));
    console.log(`[zapi-smart-webhook] dispatchTextMessage status=${res.status}`);
    return res.ok && Boolean(data?.success);
  } catch (err) {
    console.error("[zapi-smart-webhook] Falha ao enviar mensagem:", err);
    return false;
  }
}

/**
 * Dispara alerta de recusa EXCLUSIVAMENTE para:
 * 1. O Superintendente (SRVM)
 * 2. Ajudante do SRVM
 * 3. Admins
 * (CS - Comissão de Serviço - é estritamente excluída)
 */
async function dispatchAlertToLeadership(part: any, publisherName: string, reason: string, originLabel?: string) {
  try {
    const { data: publishers } = await supabase.from("publishers").select("data");
    if (!publishers || publishers.length === 0) return;

    const targetPhones = new Set<string>();

    for (const pub of publishers) {
      const data = pub.data || {};
      const funcao = data.funcao || "";
      const role = data.role || "";
      const phone = data.phone || data.contact_phone;

      if (!phone) continue;

      // Invariante Estrito:
      const isSrvm = funcao.includes("Superintendente da Reunião Vida e Ministério") && !funcao.includes("Ajudante");
      const isAjdSrvm = funcao.includes("Ajudante do Superintendente da Reunião Vida e Ministério");
      const isAdmin = role === "admin";

      if (isSrvm || isAjdSrvm || isAdmin) {
        targetPhones.add(phone);
      }
    }

    const tipoParte = part?.tipo_parte || part?.part_title || "Designação";
    const dataPart = (await resolveEffectiveMeetingDateLabel(part?.week_id, part?.date)) || "Próxima reunião";
    const resolvedOrigin = originLabel || `${DEFAULT_INTERNAL_ORIGIN_LABEL} (WhatsApp)`;

    const alertMessage = withOriginFooter(
      `🚨 *Aviso de Recusa de Designação — Reunião Vida e Ministério*\n\n` +
      `👤 *Publicador:* ${publisherName}\n` +
      `📖 *Parte:* ${tipoParte}\n` +
      `📅 *Data da reunião:* ${dataPart}\n` +
      `💬 *Motivo informado:* "${reason}"\n\n` +
      `📌 *Situação:* A parte foi atualizada e aguarda designação de um substituto no programa da reunião.`,
      resolvedOrigin
    );

    for (const phone of targetPhones) {
      const success = await dispatchTextMessage(phone, alertMessage);
      
      // LOG CANÔNICO (Outbound para a liderança)
      await supabase.from("zapi_dispatch_log").insert({
        part_id: part?.id || null,
        dispatch_type: 'ALERTA_RECUSA_LIDERANCA',
        recipient_phone: phone,
        status: success ? 'SUCCESS' : 'ERROR',
        message_id: null
      });
    }
  } catch (err) {
    console.error("[zapi-smart-webhook] Falha ao alertar liderança:", err);
  }
}

/** Alerta sobre tentativa de permuta (troca) */
async function dispatchSwapAlertToLeadership(part: any, publisherName: string, swapDetails: string, originLabel?: string) {
  try {
    const { data: publishers } = await supabase.from("publishers").select("data");
    if (!publishers || publishers.length === 0) return;

    const targetPhones = new Set<string>();

    for (const pub of publishers) {
      const data = pub.data || {};
      const funcao = data.funcao || "";
      const role = data.role || "";
      const phone = data.phone || data.contact_phone;

      if (!phone) continue;

      const isSrvm = funcao.includes("Superintendente da Reunião Vida e Ministério") && !funcao.includes("Ajudante");
      const isAjdSrvm = funcao.includes("Ajudante do Superintendente da Reunião Vida e Ministério");
      const isAdmin = role === "admin";

      if (isSrvm || isAjdSrvm || isAdmin) {
        targetPhones.add(phone);
      }
    }

    const tipoParte = part?.tipo_parte || part?.part_title || "Designação";
    const dataPart = (await resolveEffectiveMeetingDateLabel(part?.week_id, part?.date)) || "Próxima reunião";
    const resolvedOrigin = originLabel || `${DEFAULT_INTERNAL_ORIGIN_LABEL} (WhatsApp)`;

    const alertMessage = withOriginFooter(
      `🔄 *Pedido de Troca de Designação — Reunião Vida e Ministério*\n\n` +
      `👤 *Publicador:* ${publisherName}\n` +
      `📖 *Parte:* ${tipoParte}\n` +
      `📅 *Data da reunião:* ${dataPart}\n` +
      `💬 *Mensagem do publicador:* "${swapDetails}"\n\n` +
      `📌 *Nota:* A solicitação aguarda avaliação e alinhamento dos irmãos responsáveis.`,
      resolvedOrigin
    );

    for (const phone of targetPhones) {
      const success = await dispatchTextMessage(phone, alertMessage);
      
      // LOG CANÔNICO (Outbound para a liderança)
      await supabase.from("zapi_dispatch_log").insert({
        part_id: part?.id || null,
        dispatch_type: 'ALERTA_PERMUTA_LIDERANCA',
        recipient_phone: phone,
        status: success ? 'SUCCESS' : 'ERROR',
        message_id: null
      });
    }
  } catch (err) {
    console.error("[zapi-smart-webhook] Falha ao alertar liderança sobre permuta:", err);
  }
}

/** Gera ou recupera token de disponibilidade existente */
async function getOrCreateAvailabilityToken(publisherId: string, publisherName: string): Promise<string> {
  try {
    const { data: settingsData } = await supabase
      .from("settings")
      .select("value")
      .eq("key", "availability_tokens")
      .maybeSingle();

    let tokens: any[] = settingsData?.value || [];
    if (!Array.isArray(tokens)) tokens = [];

    const existing = tokens.find((t: any) => t.publisherId === publisherId && t.active);
    if (existing?.token) return existing.token;

    // Gera novo token
    const arr = new Uint8Array(16);
    crypto.getRandomValues(arr);
    const newToken = Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");

    tokens.push({
      token: newToken,
      publisherId,
      publisherName,
      createdAt: new Date().toISOString(),
      active: true,
    });

    await supabase.from("settings").upsert({
      key: "availability_tokens",
      value: tokens,
    });

    return newToken;
  } catch {
    return "";
  }
}

/** Dispara o Workflow Assíncrono no GitHub Actions com Fallback Defensivo */
async function dispatchGitHubAction(targetPart: any, pubName: string, reason: string, originLabel?: string): Promise<boolean> {
  const partId = targetPart?.id;
  try {
    const githubToken = Deno.env.get("GITHUB_DISPATCH_TOKEN") || Deno.env.get("GITHUB_PAT");
    const githubRepo = Deno.env.get("GITHUB_REPO") || "EliezerRosa/RVM-Designacoes-Antigravity";

    if (!githubToken) {
      console.error("[zapi-smart-webhook] Erro técnico: GITHUB_DISPATCH_TOKEN ou GITHUB_REPO ausente. Acionando fallback para liderança.");
      await dispatchAlertToLeadership(
        targetPart, 
        pubName, 
        `${reason} — Não foi possível concluir a substituição automática neste momento; por favor, escolha um substituto manualmente no painel.`,
        originLabel
      );
      return false;
    }

    const res = await fetch(`https://api.github.com/repos/${githubRepo}/dispatches`, {
      method: "POST",
      headers: {
        "Accept": "application/vnd.github.v3+json",
        "Authorization": `token ${githubToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        event_type: "trigger-auto-reassign",
        client_payload: { part_id: partId }
      })
    });

    if (!res.ok) {
      const errorText = await res.text();
      console.error(`[zapi-smart-webhook] Erro disparando GitHub Action: ${res.status} ${errorText}. Acionando fallback para liderança.`);
      await dispatchAlertToLeadership(
        targetPart, 
        pubName, 
        `${reason} (Aviso do Sistema: Falha ao acionar GitHub Action [status ${res.status}]. Ação manual necessária.)`,
        originLabel
      );
      return false;
    } else {
      console.log(`[zapi-smart-webhook] GitHub Action disparada com sucesso para part_id: ${partId}`);
      return true;
    }
  } catch (err) {
    console.error("[zapi-smart-webhook] Falha no disparo do GitHub Action:", err);
    await dispatchAlertToLeadership(
      targetPart, 
      pubName, 
      `${reason} (Aviso do Sistema: Erro inesperado ao acionar automação. Ação manual necessária.)`,
      originLabel
    );
    return false;
  }
}

// ============================================================================
// P10: Monitoramento Ativo de Desconexão / Reconexão Z-API (Cooldown + Web Push Lazy)
// ============================================================================
const ZAPI_CONNECTION_SETTING_KEY = "zapi_connection_status";
const ZAPI_DISCONNECT_COOLDOWN_MS = 30 * 60 * 1000;

interface ZApiConnectionStatusState {
  connected?: boolean;
  updatedAt?: string;
  lastConnectedAt?: string | null;
  lastDisconnectedAt?: string | null;
  lastAlertAt?: string | null;
  reason?: string | null;
}

interface PushSubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  publisher_id: string | null;
}

interface PublisherMinimalRow {
  id: string;
  data?: {
    role?: string;
    funcao?: string;
  } | null;
}

function readEnvVar(name: string): string {
  const denoObj = (globalThis as unknown as {
    Deno?: { env?: { get(key: string): string | undefined } };
  }).Deno;
  return denoObj?.env?.get(name) || "";
}

async function handleConnectionLifecycleEvent(
  eventType: "DisconnectedCallback" | "ConnectedCallback",
  payload: Record<string, unknown>
): Promise<void> {
  try {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const { data: settingRow } = await supabase
      .from("app_settings")
      .select("value")
      .eq("key", ZAPI_CONNECTION_SETTING_KEY)
      .maybeSingle();

    const prev = (settingRow?.value && typeof settingRow.value === "object")
      ? (settingRow.value as ZApiConnectionStatusState)
      : null;

    if (eventType === "ConnectedCallback") {
      await supabase.from("app_settings").upsert(
        {
          key: ZAPI_CONNECTION_SETTING_KEY,
          value: {
            connected: true,
            updatedAt: nowIso,
            lastConnectedAt: nowIso,
            lastDisconnectedAt: prev?.lastDisconnectedAt || null,
            lastAlertAt: prev?.lastAlertAt || null,
            reason: null,
          },
        },
        { onConflict: "key" }
      );

      if (prev?.connected === false) {
        await supabase.from("zapi_dispatch_log").insert({
          part_id: null,
          dispatch_type: "ZAPI_RECONNECTED",
          recipient_phone: "SYSTEM",
          status: "SUCCESS",
          message_id: null,
          publisher_id: null,
        });
        console.log("[P10] Instância Z-API reconectada — recuperação registrada no log canônico.");
      }
      return;
    }

    // DisconnectedCallback
    const rawReason =
      payload.error ||
      payload.reason ||
      payload.disconnectedReason ||
      payload.status ||
      "Instância desconectada";
    const reason = String(rawReason).trim().slice(0, 160) || "Instância desconectada";

    const lastAlertMs = prev?.lastAlertAt ? Date.parse(prev.lastAlertAt) : NaN;
    const withinCooldown = Number.isFinite(lastAlertMs) && (nowMs - lastAlertMs) < ZAPI_DISCONNECT_COOLDOWN_MS;

    await supabase.from("app_settings").upsert(
      {
        key: ZAPI_CONNECTION_SETTING_KEY,
        value: {
          connected: false,
          updatedAt: nowIso,
          lastConnectedAt: prev?.lastConnectedAt || null,
          lastDisconnectedAt: nowIso,
          lastAlertAt: withinCooldown ? (prev?.lastAlertAt || nowIso) : nowIso,
          reason,
        },
      },
      { onConflict: "key" }
    );

    if (withinCooldown) {
      console.log(`[P10] Cooldown ativo (<30min) — alerta repetido de desconexão suprimido (${reason}).`);
      return;
    }

    // 1. Registra no Log Canônico (renderizado como 🚨 SYSTEM_ERROR no CommunicationLogPanel)
    const { error: logErr } = await supabase.from("zapi_dispatch_log").insert({
      part_id: null,
      dispatch_type: "SYSTEM_ERROR",
      recipient_phone: "ZAPI_DISCONNECTED",
      status: "ERROR",
      message_id: null,
      publisher_id: null,
    });
    if (logErr) {
      console.error("[P10] Falha ao gravar SYSTEM_ERROR em zapi_dispatch_log:", logErr);
    }

    // 2. Dispara Web Push sob demanda (import lazy — 0ms de impacto no fluxo normal do WhatsApp)
    const vapidPublicKey = readEnvVar("VAPID_PUBLIC_KEY");
    const vapidPrivateKey = readEnvVar("VAPID_PRIVATE_KEY");
    const vapidSubject = readEnvVar("VAPID_SUBJECT") || "mailto:suporte@rvm.com.br";

    if (!vapidPublicKey || !vapidPrivateKey) {
      console.warn("[P10] Chaves VAPID ausentes — alerta registrado apenas no log canônico.");
      return;
    }

    const [{ data: subsRaw }, { data: pubsRaw }] = await Promise.all([
      supabase.from("push_subscriptions").select("id, endpoint, p256dh, auth, publisher_id"),
      supabase.from("publishers").select("id, data"),
    ]);

    const subs = (subsRaw || []) as PushSubscriptionRow[];
    if (subs.length === 0) {
      console.warn("[P10] Nenhuma assinatura Web Push ativa encontrada.");
      return;
    }

    const leadershipIds = new Set<string>();
    for (const pub of (pubsRaw || []) as PublisherMinimalRow[]) {
      const role = String(pub.data?.role || "").toLowerCase();
      const funcao = String(pub.data?.funcao || "").toLowerCase();
      if (role === "admin" || funcao.includes("vida e minist")) {
        leadershipIds.add(String(pub.id));
      }
    }

    // Inclui assinaturas vinculadas à liderança (Admin/SRVM) + assinaturas administrativas legadas (publisher_id NULL)
    const targetSubs = subs.filter(
      (s) => s.publisher_id === null || leadershipIds.has(String(s.publisher_id))
    );

    if (targetSubs.length === 0) {
      console.warn("[P10] Nenhuma assinatura Web Push elegível (Admin/SRVM ou legada).");
      return;
    }

    const webPushModule = await import("https://esm.sh/web-push@3.6.7");
    const webpush = webPushModule.default || webPushModule;
    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

    const pushPayload = JSON.stringify({
      title: "🚨 WhatsApp Z-API Desconectado",
      body: `A instância do WhatsApp desconectou (${reason}). Reconecte o aparelho na Z-API para retomar os envios do RVM.`,
      url: "/",
      data: { url: "/" },
    });

    let sentCount = 0;
    for (const sub of targetSubs) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          pushPayload
        );
        sentCount++;
      } catch (pushErr: unknown) {
        const statusCode = (pushErr as { statusCode?: number } | null)?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await supabase.from("push_subscriptions").delete().eq("id", sub.id);
        } else {
          console.error(`[P10] Erro ao enviar Web Push para assinatura ${sub.id}:`, pushErr);
        }
      }
    }

    console.log(`[P10] Alerta de desconexão Z-API processado: SYSTEM_ERROR gravado + ${sentCount}/${targetSubs.length} Web Push enviados.`);
  } catch (err) {
    console.error("[P10] Erro inesperado no handler de conexão Z-API:", err);
  }
}

