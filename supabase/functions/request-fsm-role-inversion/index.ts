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

  if (titleNorm.includes("o que voce diria")) return false;

  if (titleNorm.includes("explicando")) {
    const descStartsDemo = /^demonstrac/.test(descNorm);
    const isSpeech =
      modNorm.includes("discurso") ||
      (!descStartsDemo && (titleNorm.includes("discurso") || /^discurso\b/.test(descNorm)));
    return !isSpeech;
  }

  return modNorm.includes("demonstrac");
}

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

  const bySeq = candidates.find(
    (r: any) => r.seq === titularPart.seq || r.seq === Number(titularPart.seq) + 1
  );
  if (bySeq) return bySeq;

  return candidates[0] || null;
}

function isCallerSrvmTitular(pubData: any): boolean {
  if (!pubData) return false;
  const funcao = String(pubData.funcao || "").toLowerCase();
  const roles = new Set<string>(
    Array.isArray(pubData.canonicalProfile?.congregationRoles)
      ? pubData.canonicalProfile.congregationRoles.map(String)
      : []
  );
  return (
    roles.has("rvm_overseer") ||
    (funcao.includes("superintendente da reunião vida e ministério") && !funcao.includes("ajudante"))
  );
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
    console.error("[request-fsm-role-inversion] Erro ao chamar send-whatsapp:", err);
    return { ok: false };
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

  let body: { partId?: string; shell?: string };
  try {
    body = await req.json();
  } catch {
    return jsonResp(req, 400, { ok: false, error: "Corpo JSON inválido." });
  }

  const partId = String(body.partId || "").trim();
  const shell = String(body.shell || "").trim();
  if (!partId) {
    return jsonResp(req, 400, { ok: false, error: "partId é obrigatório." });
  }
  const VALID_SHELLS = new Set(["classic_rvm", "desktop_suite", "conversa", "mobile"]);
  if (!VALID_SHELLS.has(shell)) {
    return jsonResp(req, 403, { ok: false, error: "Interface de origem não autorizada." });
  }

  // 1. Resolve perfil e publicador do chamador
  const { data: profile } = await supabase
    .from("profiles")
    .select("role, publisher_id")
    .eq("id", user.id)
    .maybeSingle();

  const callerPubId = profile?.publisher_id ? String(profile.publisher_id) : "";
  const { data: allPubs } = await supabase.from("publishers").select("id, data");
  const callerPubRow = callerPubId
    ? (allPubs || []).find((p: any) => String(p.id) === callerPubId)
    : undefined;
  const callerPubData = callerPubRow?.data || {};
  const isAdmin = String(profile?.role || "").toLowerCase() === "admin";
  const isSrvm = isCallerSrvmTitular(callerPubData);
  const callerDisplayName = String(callerPubData.name || user.email || "Responsável RVM").trim();

  // 2. Carrega a parte alvo
  const { data: targetPart } = await supabase
    .from("workbook_parts")
    .select("*")
    .eq("id", partId)
    .maybeSingle();

  if (!targetPart) {
    return jsonResp(req, 404, { ok: false, error: "Designação não encontrada." });
  }
  if (targetPart.funcao !== "Titular") {
    return jsonResp(req, 400, {
      ok: false,
      error: "A inversão de papéis é permitida apenas no sentido Titular → Ajudante.",
    });
  }
  if (targetPart.status !== "PROPOSTA" && targetPart.status !== "DESIGNADA") {
    return jsonResp(req, 400, {
      ok: false,
      error: `Esta designação (${targetPart.status}) não está mais elegível para inversão.`,
    });
  }
  if (!isDemonstrationPartRow(targetPart)) {
    return jsonResp(req, 400, {
      ok: false,
      error: "A inversão aplica-se exclusivamente a Demonstrações com parceiro na seção Faça Seu Melhor no Ministério.",
    });
  }

  // 3. Regra estrita de autorização por UI (definida por Eliezer):
  //    - UI 2 (conversa) e UI 3 (mobile): SOMENTE o próprio Titular
  //    - UI 1 (classic_rvm) e UI 4 (desktop_suite): SOMENTE Admin ou SRVM titular
  const titularId = String(targetPart.resolved_publisher_id || "").trim();
  const titularRow = (allPubs || []).find(
    (p: any) =>
      (titularId && String(p.id) === titularId) ||
      String(p.data?.name || "").trim().toLowerCase() ===
        String(targetPart.resolved_publisher_name || targetPart.raw_publisher_name || "").trim().toLowerCase()
  );
  const resolvedTitularId = titularRow ? String(titularRow.id) : titularId;
  const titularData = titularRow?.data || {};
  const titularName = String(
    titularData.name || targetPart.resolved_publisher_name || targetPart.raw_publisher_name || ""
  ).trim();

  if (!resolvedTitularId || !titularName) {
    return jsonResp(req, 400, { ok: false, error: "Titular desta demonstração não encontrado." });
  }

  if (shell === "conversa" || shell === "mobile") {
    if (!callerPubId || callerPubId !== resolvedTitularId) {
      return jsonResp(req, 403, {
        ok: false,
        error: "Nesta interface, apenas o próprio Titular designado pode solicitar a inversão para Ajudante.",
      });
    }
  } else {
    // classic_rvm | desktop_suite
    if (!isAdmin && !isSrvm) {
      return jsonResp(req, 403, {
        ok: false,
        error: "Nesta interface, apenas Admin ou Superintendente da RVM pode encaminhar pedido de inversão.",
      });
    }
  }

  // 4. Localiza e valida o parceiro (Ajudante atual) pelas regras S-38
  const assistantPart = await findPairedAssistantPart(targetPart);
  if (!assistantPart) {
    return jsonResp(req, 400, {
      ok: false,
      error: "Não foi encontrado o parceiro (Ajudante) vinculado a esta demonstração.",
    });
  }

  const partnerRow = (allPubs || []).find(
    (p: any) =>
      (assistantPart.resolved_publisher_id && String(p.id) === String(assistantPart.resolved_publisher_id)) ||
      String(p.data?.name || "").trim().toLowerCase() ===
        String(assistantPart.resolved_publisher_name || assistantPart.raw_publisher_name || "").trim().toLowerCase()
  );
  const partnerId = partnerRow ? String(partnerRow.id) : String(assistantPart.resolved_publisher_id || "");
  const partnerData = partnerRow?.data || {};
  const partnerName = String(
    partnerData.name || assistantPart.resolved_publisher_name || assistantPart.raw_publisher_name || ""
  ).trim();
  const partnerPhoneRaw = String(partnerData.phone || partnerData.contact_phone || "").trim();
  const partnerCleanPhone = cleanPhone(partnerPhoneRaw);

  const partnerEligible =
    Boolean(partnerId && partnerName && partnerCleanPhone.length >= 10) &&
    partnerId !== resolvedTitularId &&
    partnerData.isServing !== false &&
    partnerData.isHelperOnly !== true &&
    partnerData.isNotQualified !== true &&
    partnerData.requestedNoParticipation !== true;

  if (!partnerEligible) {
    return jsonResp(req, 400, {
      ok: false,
      error:
        "O parceiro atual não está apto a assumir como Titular (verifique se está ativo, se não está marcado como 'só ajudante' e se possui telefone cadastrado no WhatsApp).",
    });
  }

  if (
    titularData.isServing === false ||
    titularData.isNotQualified === true ||
    titularData.requestedNoParticipation === true
  ) {
    return jsonResp(req, 400, {
      ok: false,
      error: "O Titular atual não está apto a atuar como Ajudante no momento.",
    });
  }

  const tipoParte = String(targetPart.part_title || targetPart.tipo_parte || "Demonstração");
  const meetingLabel =
    (await resolveEffectiveMeetingDateLabel(targetPart.week_id, targetPart.date)) ||
    String(targetPart.date || "");
  const nowIso = new Date().toISOString();

  // 5. Ativa a regra temporária 1-shot no Titular (independentemente de aceite/recusa do parceiro)
  try {
    if (titularRow?.data) {
      await supabase
        .from("publishers")
        .update({
          data: {
            ...titularRow.data,
            fsmNextAsHelperOnce: {
              active: true,
              sourceWeekId: String(targetPart.week_id),
              sourcePartId: String(targetPart.id),
              requestedAt: nowIso,
            },
          },
        })
        .eq("id", titularRow.id);
    }
  } catch (flagErr) {
    console.error("[request-fsm-role-inversion] Falha ao gravar fsmNextAsHelperOnce:", flagErr);
  }

  // 6. Verifica se já existe pedido pendente para esta mesma parte/dupla
  const { data: existingPending } = await supabase
    .from("fsm_role_inversion_requests")
    .select("*")
    .eq("titular_part_id", targetPart.id)
    .eq("requester_publisher_id", resolvedTitularId)
    .eq("partner_publisher_id", partnerId)
    .eq("status", "pending")
    .order("requested_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existingPending) {
    return jsonResp(req, 200, {
      ok: true,
      alreadyPending: true,
      requestId: existingPending.id,
      titularName,
      partnerName,
      meetingLabel,
      partTitle: tipoParte,
      message: `Já existe um pedido de inversão pendente aguardando confirmação de ${partnerName} pelo botão no WhatsApp.`,
    });
  }

  // 7. Registra o pedido pendente na tabela
  const { data: insertedReq, error: insErr } = await supabase
    .from("fsm_role_inversion_requests")
    .insert({
      week_id: String(targetPart.week_id),
      titular_part_id: targetPart.id,
      assistant_part_id: assistantPart.id,
      requester_publisher_id: resolvedTitularId,
      requester_publisher_name: titularName,
      partner_publisher_id: partnerId,
      partner_publisher_name: partnerName,
      part_title: tipoParte,
      status: "pending",
      requested_at: nowIso,
    })
    .select("*")
    .single();

  if (insErr || !insertedReq) {
    console.error("[request-fsm-role-inversion] Erro ao inserir pedido:", insErr);
    return jsonResp(req, 500, { ok: false, error: "Erro ao registrar pedido de inversão no banco." });
  }

  // 8. Dispara os 2 botões nativos EXCLUSIVAMENTE ao parceiro afetado no WhatsApp
  const greeting = getGreeting();
  const partnerHonorific = getHonorific(partnerData.gender);
  const titularHonorific = getHonorific(titularData.gender);
  const forwardedByLeadership = shell === "classic_rvm" || shell === "desktop_suite";
  const channelLabel =
    shell === "conversa"
      ? "UI 2 (Conversa)"
      : shell === "mobile"
      ? "UI 3 (Mobile)"
      : shell === "classic_rvm"
      ? "UI 1 (Clássico)"
      : "UI 4 (Desktop)";
  const internalOriginLabel = await getInternalOriginLabel();
  const originLine = `📍 *Origem:* ${internalOriginLabel} (${channelLabel})`;
  const introLine = forwardedByLeadership
    ? `A liderança da Reunião Vida e Ministério (${callerDisplayName}) encaminhou o pedido de *${titularName}* (designado(a) como *Titular* da parte *${tipoParte}* na reunião de *${meetingLabel}*) para vocês *inverterem os papéis* nesta apresentação:`
    : `*${titularName}* (designado(a) como *Titular* da parte *${tipoParte}* na reunião de *${meetingLabel}*) perguntou se haveria possibilidade de vocês *inverterem os papéis* nesta apresentação:`;

  const partnerMsg =
    `🔄 *Pedido de Inversão de Papéis — Faça Seu Melhor no Ministério*\n\n` +
    `${greeting}, ${partnerHonorific} *${partnerName}*! 🙏\n\n` +
    `${introLine}\n\n` +
    `• *Novo Titular:* ${partnerName}\n` +
    `• *Novo Ajudante:* ${titularName}\n\n` +
    `⚠️ *Importante:* A troca só será efetivada com a sua confirmação por um dos botões abaixo. Caso prefira manter como está, basta tocar em *"❌ Manter como está"* e nada será alterado.\n\n` +
    `O que prefere fazer?\n\n${originLine}`;

  const partnerSend = await sendViaEdge({
    action: "send-button-actions",
    phone: partnerCleanPhone,
    message: partnerMsg,
    buttonActions: [
      { id: `ACEITAR_INVERSAO:${insertedReq.id}`, type: "REPLY", label: "✅ Aceitar inversão" },
      { id: `RECUSAR_INVERSAO:${insertedReq.id}`, type: "REPLY", label: "❌ Manter como está" },
    ],
  });

  if (!partnerSend.ok) {
    await sendViaEdge({ action: "send-text", phone: partnerCleanPhone, message: partnerMsg });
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

  // 8B. Log Canônico 5 W's (`activity_logs` -> `admin_get_canonical_5w_log`)
  try {
    await supabase.from("activity_logs").insert({
      type: "FSM_INVERSION_REQUESTED",
      publisher_name: forwardedByLeadership ? callerDisplayName : titularName,
      part_id: String(targetPart.id),
      status: "PENDING",
      details: `Pedido de inversão FSM (Titular → Ajudante) via ${channelLabel} em "${tipoParte}" (${meetingLabel}): ${titularName} → ${partnerName} (aguarda confirmação do parceiro).`,
    });
  } catch (actErr) {
    console.warn("[request-fsm-role-inversion] Falha não-bloqueante ao gravar activity_logs:", actErr);
  }

  // 9. Recibo ao Titular no WhatsApp reforçando que aguarda confirmação do parceiro
  const titularCleanPhone = cleanPhone(titularData.phone || titularData.contact_phone);
  if (titularCleanPhone.length >= 10) {
    const receiptMsg =
      `🔄 *Pedido de Inversão Enviado!*\n\n` +
      `${greeting}, ${titularHonorific} *${titularName}*! Encaminhamos o pedido de inversão de *${tipoParte}* (reunião de *${meetingLabel}*) para *${partnerName}*.\n\n` +
      `⚠️ *Lembrete:* A inversão depende da confirmação de *${partnerName}* pelo botão no WhatsApp. Enquanto não confirmar (ou caso prefira manter como está), nada será alterado e avisaremos você em seguida. 🙏\n\n${originLine}`;
    await sendViaEdge({ action: "send-text", phone: titularCleanPhone, message: receiptMsg });
  }

  return jsonResp(req, 200, {
    ok: true,
    alreadyPending: false,
    requestId: insertedReq.id,
    titularName,
    partnerName,
    meetingLabel,
    partTitle: tipoParte,
    dispatchedToPartner: partnerSend.ok,
    message: `Pedido enviado para ${partnerName} no WhatsApp. A inversão só será efetivada após confirmação dele(a) pelo botão no WhatsApp.`,
  });
});
