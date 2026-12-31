// @ts-ignore Deno import
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
// @ts-ignore Deno import
import { createClient as sdkCreateClient } from "https://esm.sh/@supabase/supabase-js@2.42.0";
import { serverKey, publicKey, apiHeaders, internalHeaders, isInternal, wrapClient } from '../_shared/credentials.ts';
const createClient = wrapClient(sdkCreateClient);
const readEnv = (name: string) => Deno.env.get(name);

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const supabaseAnonKey = publicKey(readEnv) || "";
const supabaseServiceKey = serverKey(readEnv) || "";
const supabase = createClient(supabaseUrl, supabaseServiceKey);

const ALLOWED_ORIGINS = [
  "https://rvm-designacoes-antigravity.vercel.app",
  "https://rvm-desktop-ui.vercel.app",
  "https://eliezerrosa.github.io",
  "http://localhost:5173",
  "http://localhost:5174",
  "http://localhost:4173",
];

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") || "";
  const allowOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

function jsonResp(req: Request, status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
  });
}

const DEFAULT_INTERNAL_ORIGIN_LABEL = "App-Nosso";

async function getInternalOriginLabel(): Promise<string> {
  try {
    const { data } = await supabase
      .from("app_settings")
      .select("value")
      .eq("key", "external_app_link_config")
      .maybeSingle();
    const val = data?.value as Record<string, unknown> | null;
    if (val && typeof val.internalOriginLabel === "string" && val.internalOriginLabel.trim()) {
      return val.internalOriginLabel.trim();
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_INTERNAL_ORIGIN_LABEL;
}

function getGreeting(): string {
  const now = new Date();
  const brasiliaHour = (now.getUTCHours() - 3 + 24) % 24;
  if (brasiliaHour >= 5 && brasiliaHour < 12) return "Bom dia";
  if (brasiliaHour >= 12 && brasiliaHour < 18) return "Boa tarde";
  return "Boa noite";
}

function getHonorific(gender?: string): string {
  return gender === "sister" ? "Irmã" : "Irmão";
}

function cleanPhone(raw?: string | null): string {
  return String(raw || "").replace(/\D/g, "");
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

const DIAS_PT = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];

function formatPartDateStr(dateStr?: string | null): string {
  if (!dateStr) return "";
  const p = String(dateStr).split("-");
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : String(dateStr);
}

async function resolveEffectiveMeetingDateLabel(
  weekId?: string | null,
  fallbackDate?: string | null
): Promise<string> {
  const baseKey = String(weekId || fallbackDate || "").trim();
  const m = baseKey.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return formatPartDateStr(fallbackDate || weekId || "");

  try {
    const { data: rows } = await supabase
      .from("app_settings")
      .select("key, value")
      .in("key", ["s89_meeting_day_by_week", "congregation_meeting_schedule"]);
    const ov = (rows || []).find((r: any) => r.key === "s89_meeting_day_by_week")?.value || {};
    const sc = (rows || []).find((r: any) => r.key === "congregation_meeting_schedule")?.value || null;

    const baseUtc = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    let dow: number | undefined = ov?.[baseKey];

    if (typeof dow !== "number" && sc) {
      const rots = Array.isArray(sc.rotations) ? [...sc.rotations] : [];
      rots.sort((a: any, b: any) => String(b.effectiveFrom || "").localeCompare(String(a.effectiveFrom || "")));
      for (const rot of rots) {
        if (!rot?.effectiveFrom || typeof rot.midweekDow !== "number") continue;
        const cand = new Date(baseUtc.getTime());
        cand.setUTCDate(cand.getUTCDate() + ((rot.midweekDow - cand.getUTCDay() + 7) % 7));
        if (cand.toISOString().slice(0, 10) >= rot.effectiveFrom) {
          dow = rot.midweekDow;
          break;
        }
      }
      if (typeof dow !== "number" && typeof sc.current?.midweekDow === "number") {
        dow = sc.current.midweekDow;
      }
    }

    const effectiveDow = typeof dow === "number" && dow >= 0 && dow <= 6 ? dow : 4;
    const meetingUtc = new Date(baseUtc.getTime());
    meetingUtc.setUTCDate(meetingUtc.getUTCDate() + ((effectiveDow - meetingUtc.getUTCDay() + 7) % 7));
    const dd = String(meetingUtc.getUTCDate()).padStart(2, "0");
    const mm = String(meetingUtc.getUTCMonth() + 1).padStart(2, "0");
    const yyyy = String(meetingUtc.getUTCFullYear());
    const dayName = DIAS_PT[meetingUtc.getUTCDay()] || "quinta-feira";
    return `${dayName}, ${dd}/${mm}/${yyyy}`;
  } catch {
    return formatPartDateStr(fallbackDate || weekId || "");
  }
}

async function sendViaEdge(payload: Record<string, unknown>): Promise<{ ok: boolean; messageId?: string }> {
  try {
    const res = await fetch(`${supabaseUrl}/functions/v1/send-whatsapp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: supabaseServiceKey,
        ...internalHeaders(supabaseServiceKey, readEnv),
      },
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    let ok = res.ok;
    let messageId: string | undefined;
    try {
      const parsed = JSON.parse(text);
      ok = ok && parsed.success !== false;
      if (parsed.messageId) messageId = String(parsed.messageId);
    } catch { /* ignore */ }
    return { ok, messageId };
  } catch (err) {
    console.error("[respond-fsm-role-inversion] Erro ao chamar send-whatsapp:", err);
    return { ok: false };
  }
}

async function notifyRvmLeadership(
  allPubs: Array<{ id: string; data: any }>,
  message: string,
  dispatchType: string,
  partId: string | null
): Promise<void> {
  try {
    const targetPhones = new Map<string, string>();
    const addPhone = (raw?: string | null) => {
      const d = cleanPhone(raw);
      if (d.length >= 10) {
        targetPhones.set(d.slice(-8), d.startsWith("55") ? d : `55${d}`);
      }
    };

    try {
      const { data: admCfg } = await supabase
        .from("app_settings")
        .select("value")
        .eq("key", "zapi_admin_phones")
        .maybeSingle();
      if (Array.isArray(admCfg?.value)) {
        for (const ap of admCfg.value) addPhone(String(ap || ""));
      }
    } catch { /* ignore */ }

    for (const pub of allPubs || []) {
      const d = pub.data || {};
      if (d.isServing === false) continue;
      const funcao = String(d.funcao || "");
      const role = String(d.role || "");
      const roles: string[] = Array.isArray(d.canonicalProfile?.congregationRoles)
        ? d.canonicalProfile.congregationRoles.map(String)
        : [];
      const isSrvm =
        roles.includes("rvm_overseer") ||
        funcao.includes("Superintendente da Reunião Vida e Ministério");
      const isAjdSrvm =
        roles.includes("rvm_assistant") ||
        funcao.includes("Ajudante do Superintendente da Reunião Vida e Ministério");
      const isAdmin = role === "admin";
      if (isSrvm || isAjdSrvm || isAdmin) {
        addPhone(d.phone || d.contact_phone);
      }
    }

    for (const phone of targetPhones.values()) {
      const sent = await sendViaEdge({ action: "send-text", phone, message });
      await supabase.from("zapi_dispatch_log").insert({
        part_id: partId,
        dispatch_type: dispatchType,
        recipient_phone: phone,
        status: sent.ok ? "SUCCESS" : "ERROR",
        message_id: sent.messageId || null,
        publisher_id: null,
      });
    }
  } catch (err) {
    console.warn("[respond-fsm-role-inversion] Falha não-bloqueante ao notificar liderança:", err);
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: getCorsHeaders(req) });
  }
  if (req.method !== "POST") {
    return jsonResp(req, 405, { ok: false, error: "Método não permitido." });
  }

  const authHeader = req.headers.get("Authorization") || "";
  const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!jwt) {
    return jsonResp(req, 401, { ok: false, error: "Sessão ausente. Faça login novamente." });
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: false }, global: { headers: { Authorization: "Bearer " + jwt } } });
  const {
    data: { user },
    error: authErr,
  } = await userClient.auth.getUser(jwt);
  if (authErr || !user) {
    return jsonResp(req, 401, { ok: false, error: "Sessão inválida ou expirada." });
  }
  // All privileged Edge paths must enforce the same canonical 2FA gate before using service role.
  const {data: verified, error: verifiedErr} = await userClient.rpc("rvm_actor_verified");
  if (verifiedErr || verified !== true) {
    return jsonResp(req, 403, {ok:false,error:"Verificação do perfil obrigatória."});
  }

  let body: { requestId?: string; decision?: string; shell?: string };
  try {
    body = await req.json();
  } catch {
    return jsonResp(req, 400, { ok: false, error: "Corpo JSON inválido." });
  }

  const requestId = String(body.requestId || "").trim();
  const decision = String(body.decision || "").trim().toLowerCase();
  const shell = String(body.shell || "").trim();

  if (!requestId) {
    return jsonResp(req, 400, { ok: false, error: "requestId é obrigatório." });
  }
  if (decision !== "accept" && decision !== "decline") {
    return jsonResp(req, 400, { ok: false, error: "decision deve ser 'accept' ou 'decline'." });
  }

  // Trava dura de interface: somente UI 2 (conversa) e UI 3 (mobile) — nunca UI 1 / UI 4!
  if (shell !== "conversa" && shell !== "mobile") {
    return jsonResp(req, 403, {
      ok: false,
      error: "Responder a pedido de inversão é permitido apenas ao parceiro afetado pelo WhatsApp, UI 2 (Conversa) ou UI 3 (Mobile).",
    });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, publisher_id")
    .eq("id", user.id)
    .maybeSingle();

  const callerPubId = profile?.publisher_id ? String(profile.publisher_id).trim() : "";
  if (!callerPubId) {
    return jsonResp(req, 403, {
      ok: false,
      error: "Seu perfil não está vinculado a um publicador.",
    });
  }

  const { data: invReq } = await supabase
    .from("fsm_role_inversion_requests")
    .select("*")
    .eq("id", requestId)
    .maybeSingle();

  if (!invReq) {
    return jsonResp(req, 404, { ok: false, error: "Pedido de inversão não encontrado." });
  }

  // Trava dura de identidade: EXCLUSIVAMENTE o parceiro afetado (nem o Titular nem Admin pode responder!)
  if (String(invReq.partner_publisher_id || "").trim() !== callerPubId) {
    return jsonResp(req, 403, {
      ok: false,
      error: "Apenas o parceiro afetado pode aceitar ou recusar este pedido de inversão.",
    });
  }

  const channelLabel = shell === "conversa" ? "UI 2 (Conversa)" : "UI 3 (Mobile)";
  const auditSource = shell === "conversa" ? "conversa_ui" : "mobile_ui";
  const internalOriginLabel = await getInternalOriginLabel();
  const originLine = `📍 *Origem:* ${internalOriginLabel} (${channelLabel})`;
  const greeting = getGreeting();

  const { data: allPubsRaw } = await supabase.from("publishers").select("id, data");
  const allPubs = (allPubsRaw || []) as Array<{ id: string; data: any }>;

  const partnerRow = allPubs.find((p) => String(p.id) === String(invReq.partner_publisher_id));
  const requesterRow = allPubs.find((p) => String(p.id) === String(invReq.requester_publisher_id));
  const partnerPhone = cleanPhone(partnerRow?.data?.phone || partnerRow?.data?.contact_phone);
  const requesterPhone = cleanPhone(requesterRow?.data?.phone || requesterRow?.data?.contact_phone);
  const partnerHonorific = getHonorific(partnerRow?.data?.gender);
  const requesterHonorific = getHonorific(requesterRow?.data?.gender);

  const { data: titPartSnap } = await supabase
    .from("workbook_parts")
    .select("id, week_id, date, status, part_title, tipo_parte")
    .eq("id", invReq.titular_part_id)
    .maybeSingle();

  const meetingLabel =
    (await resolveEffectiveMeetingDateLabel(invReq.week_id, titPartSnap?.date)) ||
    String(titPartSnap?.date || invReq.week_id || "");
  const partLabel = String(
    invReq.part_title || titPartSnap?.part_title || titPartSnap?.tipo_parte || "Demonstração"
  );

  if (decision === "accept") {
    const { data: rpcRes, error: rpcErr } = await supabase.rpc("accept_fsm_role_inversion", {
      p_request_id: invReq.id,
      p_partner_publisher_id: callerPubId,
    });

    if (rpcErr || !rpcRes) {
      console.error("[respond-fsm-role-inversion] Erro na RPC accept_fsm_role_inversion:", rpcErr);
      return jsonResp(req, 500, {
        ok: false,
        error: "Erro técnico ao confirmar a inversão. Por favor, tente novamente ou avise o responsável.",
      });
    }

    if (rpcRes.code === "ALREADY_DECIDED") {
      const statusTxt =
        rpcRes.status === "accepted"
          ? "já havia sido confirmada anteriormente"
          : rpcRes.status === "declined"
          ? "já havia sido encerrada mantendo os papéis originais"
          : "já havia sido encerrada anteriormente";
      return jsonResp(req, 409, {
        ok: false,
        alreadyDecided: true,
        status: rpcRes.status,
        error: `Esta solicitação de inversão (${partLabel} · ${meetingLabel}) ${statusTxt}.`,
      });
    }

    if (!rpcRes.ok) {
      return jsonResp(req, 409, {
        ok: false,
        code: rpcRes.code,
        error: `Esta designação (${partLabel} · ${meetingLabel}) sofreu alteração antes da confirmação; a inversão não pôde ser aplicada.`,
      });
    }

    const nowAccIso = new Date().toISOString();
    try {
      await supabase
        .from("fsm_role_inversion_requests")
        .update({
          response_note: `Inversão aceita pelo parceiro via ${channelLabel}.`,
          updated_at: nowAccIso,
        })
        .eq("id", invReq.id);

      await supabase.from("confirmation_portal_responses").insert([
        {
          part_id: String(rpcRes.titular_part_id),
          publisher_id: String(rpcRes.new_titular_id),
          response: "confirmed",
          part_status_after: "DESIGNADA",
          trust_level: shell,
          created_at: nowAccIso,
        },
        {
          part_id: String(rpcRes.assistant_part_id),
          publisher_id: String(rpcRes.new_assistant_id),
          response: "confirmed",
          part_status_after: "DESIGNADA",
          trust_level: shell,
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
        reason: `Inversão Titular → Ajudante aceita pelo parceiro via ${channelLabel}`,
        affected_part_ids: [String(rpcRes.titular_part_id), String(rpcRes.assistant_part_id)],
        affected_part_count: 2,
        source: auditSource,
        author_label: String(rpcRes.new_titular_name),
        author_email: user.email || null,
      });

      await supabase.from("activity_logs").insert({
        type: "FSM_INVERSION_ACCEPTED",
        publisher_name: String(rpcRes.new_titular_name),
        part_id: String(rpcRes.titular_part_id),
        status: "ACCEPTED",
        details: `Inversão FSM aceita pelo parceiro via ${channelLabel} em "${partLabel}" (${meetingLabel}): ${rpcRes.new_titular_name} assumiu Titular e ${rpcRes.new_assistant_name} assumiu Ajudante.`,
      });
    } catch (auditErr) {
      console.warn("[respond-fsm-role-inversion] Falha não-bloqueante ao auditar aceite:", auditErr);
    }

    // 1. Recibo no WhatsApp ao parceiro (novo Titular)
    if (partnerPhone.length >= 10) {
      const partnerReceipt =
        `✅ *Inversão Confirmada!*\n\n` +
        `${greeting}, ${partnerHonorific} *${rpcRes.new_titular_name}*! Muito obrigado pela sua disposição! 🙏\n\n` +
        `Os papéis da parte *${partLabel}* (reunião de *${meetingLabel}*) foram atualizados oficialmente via ${channelLabel}:\n` +
        `• *Titular:* ${rpcRes.new_titular_name} (você)\n` +
        `• *Ajudante:* ${rpcRes.new_assistant_name}\n\n` +
        `Ambas as participações já constam como *confirmadas*. Que Jeová abençoe ricamente a sua preparação!\n\n${originLine}`;
      await sendViaEdge({ action: "send-text", phone: partnerPhone, message: partnerReceipt });
    }

    // 2. Aviso no WhatsApp ao solicitante (novo Ajudante)
    if (requesterPhone.length >= 10) {
      const reqNotice =
        `✅ *Inversão Aceita e Confirmada!*\n\n` +
        `${greeting}, ${requesterHonorific} *${rpcRes.new_assistant_name}*! *${rpcRes.new_titular_name}* aceitou gentilmente o seu pedido de inversão para a parte *${partLabel}* (reunião de *${meetingLabel}*).\n\n` +
        `Papéis atualizados oficialmente:\n` +
        `• *Titular:* ${rpcRes.new_titular_name}\n` +
        `• *Ajudante:* ${rpcRes.new_assistant_name} (você)\n\n` +
        `Ambas as participações já constam como *confirmadas*. Que Jeová abençoe a apresentação de vocês! 🙏\n\n${originLine}`;
      const reqSent = await sendViaEdge({ action: "send-text", phone: requesterPhone, message: reqNotice });
      await supabase.from("zapi_dispatch_log").insert({
        part_id: String(rpcRes.assistant_part_id),
        dispatch_type: "INVERSAO_FSM_CONFIRMADA",
        recipient_phone: requesterPhone,
        status: reqSent.ok ? "SUCCESS" : "ERROR",
        message_id: reqSent.messageId || null,
        publisher_id: String(rpcRes.new_assistant_id),
      });
    }

    // 3. Ciência à liderança RVM
    await notifyRvmLeadership(
      allPubs,
      `🔄 *Inversão Titular ↔ Ajudante Confirmada*\n\n` +
        `📖 *Parte:* ${partLabel}\n` +
        `📅 *Reunião:* ${meetingLabel}\n` +
        `• *Novo Titular:* ${rpcRes.new_titular_name}\n` +
        `• *Novo Ajudante:* ${rpcRes.new_assistant_name} (solicitante)\n` +
        `🕒 *Quando:* ${formatNowBrtLabel()}\n` +
        `📌 *Situação:* Ambos confirmados (DESIGNADA) via ${channelLabel}.\n\n${originLine}`,
      "ALERTA_INVERSAO_FSM",
      String(rpcRes.titular_part_id)
    );

    return jsonResp(req, 200, {
      ok: true,
      decision: "accept",
      requestId: String(invReq.id),
      newTitularName: String(rpcRes.new_titular_name),
      newAssistantName: String(rpcRes.new_assistant_name),
      partTitle: partLabel,
      meetingLabel,
      message: `Inversão confirmada! Você assumiu como Titular e ${rpcRes.new_assistant_name} como Ajudante em "${partLabel}" (${meetingLabel}). Ambos foram notificados no WhatsApp.`,
    });
  }

  // decision === 'decline' — atômico com eq('status', 'pending') para zero corrida com WhatsApp
  const nowDecIso = new Date().toISOString();
  const { data: updatedRows, error: decErr } = await supabase
    .from("fsm_role_inversion_requests")
    .update({
      status: "declined",
      responded_at: nowDecIso,
      updated_at: nowDecIso,
      response_note: `Parceiro optou por manter os papéis originais via ${channelLabel}.`,
    })
    .eq("id", invReq.id)
    .eq("status", "pending")
    .select("id");

  if (decErr) {
    console.error("[respond-fsm-role-inversion] Erro ao recusar inversão:", decErr);
    return jsonResp(req, 500, { ok: false, error: "Erro técnico ao registrar resposta." });
  }

  if (!updatedRows || updatedRows.length === 0) {
    return jsonResp(req, 409, {
      ok: false,
      alreadyDecided: true,
      status: invReq.status,
      error: `Esta solicitação de inversão (${partLabel} · ${meetingLabel}) já foi encerrada anteriormente.`,
    });
  }

  // Log Canônico 5 W's (`activity_logs` -> `admin_get_canonical_5w_log`)
  try {
    await supabase.from("activity_logs").insert({
      type: "FSM_INVERSION_DECLINED",
      publisher_name: String(invReq.partner_publisher_name),
      part_id: String(invReq.titular_part_id),
      status: "DECLINED",
      details: `Inversão FSM recusada ("Manter como está") pelo parceiro ${invReq.partner_publisher_name} via ${channelLabel} em "${partLabel}" (${meetingLabel}); papéis originais mantidos (${invReq.requester_publisher_name} Titular / ${invReq.partner_publisher_name} Ajudante).`,
    });
  } catch (actErr) {
    console.warn("[respond-fsm-role-inversion] Falha não-bloqueante ao gravar activity_logs (decline):", actErr);
  }

  // 1. Retorno cordial no WhatsApp ao parceiro
  if (partnerPhone.length >= 10) {
    const partnerMsg =
      `👍 *Sem problema algum!*\n\n` +
      `${greeting}, ${partnerHonorific} *${invReq.partner_publisher_name}*! Mantivemos tudo exatamente como foi designado originalmente na parte *${partLabel}* (reunião de *${meetingLabel}*):\n` +
      `• *Titular:* ${invReq.requester_publisher_name}\n` +
      `• *Ajudante:* ${invReq.partner_publisher_name} (você)\n\n` +
      `Já avisamos *${invReq.requester_publisher_name}* com todo carinho. Muito obrigado pelo pronto retorno! 🙏\n\n${originLine}`;
    await sendViaEdge({ action: "send-text", phone: partnerPhone, message: partnerMsg });
  }

  // 2. Retorno gentil ao solicitante (com botões típicos se ainda estiver PROPOSTA)
  if (requesterPhone.length >= 10) {
    const stillPending = titPartSnap?.status === "PROPOSTA";
    let reqMsg =
      `ℹ️ *Retorno sobre o Pedido de Inversão*\n\n` +
      `${greeting}, ${requesterHonorific} *${invReq.requester_publisher_name}*. *${invReq.partner_publisher_name}* prefere manter os papéis como foram designados originalmente na parte *${partLabel}* (reunião de *${meetingLabel}*).\n\n` +
      `Portanto, nada foi alterado:\n` +
      `• *Titular:* ${invReq.requester_publisher_name} (você)\n` +
      `• *Ajudante:* ${invReq.partner_publisher_name}`;

    let sentRes: { ok: boolean; messageId?: string } = { ok: false };
    if (stillPending) {
      reqMsg += `\n\nPor favor, confirme abaixo se poderá realizar a parte como Titular:\n\n${originLine}`;
      sentRes = await sendViaEdge({
        action: "send-button-actions",
        phone: requesterPhone,
        message: reqMsg,
        buttonActions: [
          { id: `CONFIRMAR:${invReq.titular_part_id}`, type: "REPLY", label: "✅ Confirmar" },
          { id: `RECUSAR:${invReq.titular_part_id}`, type: "REPLY", label: "❌ Não Poderei" },
        ],
      });
      if (!sentRes.ok) {
        sentRes = await sendViaEdge({ action: "send-text", phone: requesterPhone, message: reqMsg });
      }
    } else {
      reqMsg += `\n\nQue Jeová abençoe a preparação de vocês! 🙏\n\n${originLine}`;
      sentRes = await sendViaEdge({ action: "send-text", phone: requesterPhone, message: reqMsg });
    }

    await supabase.from("zapi_dispatch_log").insert({
      part_id: String(invReq.titular_part_id),
      dispatch_type: "INVERSAO_FSM_RECUSADA",
      recipient_phone: requesterPhone,
      status: sentRes.ok ? "SUCCESS" : "ERROR",
      message_id: sentRes.messageId || null,
      publisher_id: String(invReq.requester_publisher_id),
    });
  }

  return jsonResp(req, 200, {
    ok: true,
    decision: "decline",
    requestId: String(invReq.id),
    newTitularName: String(invReq.requester_publisher_name),
    newAssistantName: String(invReq.partner_publisher_name),
    partTitle: partLabel,
    meetingLabel,
    message: `Papéis originais mantidos em "${partLabel}" (${meetingLabel}). ${invReq.requester_publisher_name} foi avisado(a) no WhatsApp e nada foi alterado.`,
  });
});
