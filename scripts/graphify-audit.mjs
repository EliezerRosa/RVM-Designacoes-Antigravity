import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const limit = 8;
const ttl = 30 * 60_000;
const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 24);
const folder = root => join(root, "graphify-out", "cache", "rvm-audit");
const log = root => join(folder(root), "events.jsonl");
const pathFor = (ctx, name) => join(folder(ctx.root), name);

export function context(root, host, event = {}) {
  const session = event.session_id ?? event.sessionId ?? event.conversation_id ?? event.conversationId;
  const agent = event.agent_id ?? event.agentId ?? event.subagent_id;
  const turn = event.task_id ?? event.taskId ?? event.turn_id ?? event.turnId ?? event.generation_id;
  const client = ["claude","copilot","codex","gemini","cursor"].includes(host) ? host : "local";
  const actor = hash([client, session, agent]);
  return { root, client, actor, task: hash([actor, turn]), scope: turn ? "tarefa" : session ? "sessao" : "cliente" };
}

export function record(ctx, action, reason, bytes = 0, ref, file) {
  const { root, client, actor, task, scope } = ctx;
  mkdirSync(folder(root), { recursive: true });
  const line = { at: new Date().toISOString(), client, actor, task, scope, action, reason, bytes, ref };
  if (file) line.file = hash([task, file]);
  appendFileSync(log(root), JSON.stringify(line) + "\n", { mode: 0o600 });
}

function load(path) {
  try { return JSON.parse(readFileSync(path, "utf8")); } catch { return null; }
}

// O hook e o CLI rodam em processos separados. Uma reserva descartável
// associa o tema ao pedido sem armazenar o texto, comando ou caminho lido.
export function request(ctx, topic) {
  const ref = randomUUID();
  record(ctx, "pedido", "consulta", 0, ref);
  const { root, ...identity } = ctx;
  const pending = pathFor(ctx, "pending-" + hash(topic));
  const previous = load(pending);
  const ambiguous = previous && previous.task !== ctx.task && Date.now() - previous.at < 60000;
  writeFileSync(pathFor(ctx, ctx.task), JSON.stringify({ ref }));
  writeFileSync(pending, JSON.stringify({ ...identity, at: Date.now(), ref, ambiguous }));
}

export function begin(root, topic) {
  const local = context(root, "local");
  const pending = pathFor(local, "pending-" + hash(topic));
  const tmp = pending + "-" + randomUUID();
  try { renameSync(pending, tmp); } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return { ctx: local };
  }
  const entry = load(tmp);
  unlinkSync(tmp);
  if (!entry || entry.ambiguous || Date.now() - entry.at > 60000 ||
      !/^[a-f0-9]{24}$/.test(entry.task) || !/^[a-f0-9-]{36}$/.test(entry.ref)) return { ctx: local };
  return { ctx: { ...entry, root }, ref: entry.ref };
}

export function finish({ ctx, ref }, reason, bytes, now = Date.now()) {
  record(ctx, "consulta", reason, bytes, ref);
  if (!ref || load(pathFor(ctx, ctx.task))?.ref !== ref) return;
  writeFileSync(pathFor(ctx, ref), JSON.stringify({ reason, now }));
}

export function inspect(ctx, now, changed, bytes, file, missing = false) {
  const ref = load(pathFor(ctx, ctx.task))?.ref;
  const proof = ref && /^[a-f0-9-]{36}$/.test(ref) && load(pathFor(ctx, ref));
  let reason;
  if (missing) reason = "sem_mapa";
  else if (!proof) reason = "sem_consulta";
  else if (proof.reason !== "ok") reason = ["sem_resultado", "cli_ausente"].includes(proof.reason) ? proof.reason : "consulta_invalida";
  else if (proof.now < changed) reason = "mapa_alterado";
  else if (now < proof.now || now - proof.now > ttl) reason = "expirada";
  else {
    // Reserva atômica por leitura, inclusive quando a IDE dispara chamadas paralelas.
    for (let i = 0; i < limit; i++) {
      try { writeFileSync(pathFor(ctx, ref + "-" + i), "", { flag: "wx" }); }
      catch (error) { if (error.code === "EEXIST") continue; throw error; }
      record(ctx, "liberada", proof.reason, bytes, ref, file);
      return;
    }
    reason = "limite";
  }
  if (file && ctx.scope !== "cliente") {
    const key = hash([ctx.task, file]);
    const permit = pathFor(ctx, "permit-" + key);
    const grant = load(permit);
    if (grant?.until >= now && grant.at <= now && grant.changed === changed) {
      try {
        unlinkSync(permit);
        record(ctx, "excecao", "autorizada", bytes, key, file);
        return;
      } catch (error) { if (error.code !== "ENOENT") throw error; }
    }
    record(ctx, "bloqueada", reason, bytes, key, file);
    const { root, ...identity } = ctx;
    writeFileSync(pathFor(ctx, "ask-" + key), JSON.stringify({ ...identity, changed, now, reason }));
    return reason + " " + key;
  }
  record(ctx, "bloqueada", reason, bytes, ref, file);
  return reason;
}

export function authorize(root, key, file, evidence, confirm) {
  if (!/^[a-f0-9]{24}$/.test(key) || !file || !evidence?.trim() || evidence.length > 400 ||
      /[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(file + evidence)) throw new Error("Informe pedido, arquivo e justificativa.");
  const pending = join(folder(root), "ask-" + key);
  const item = load(pending);
  const target = resolve(root, file);
  if (!item || hash([item.task, target]) !== key || Date.now() - item.now > 300000)
    throw new Error("Pedido ausente, expirado ou arquivo diferente.");
  unlinkSync(pending);
  const ctx = { ...item, root };
  const accepted = confirm([item.client, "Arquivo: " + target, "Motivo: " + item.reason,
    "Justificativa do agente: " + evidence, "Autorizar uma leitura nos próximos cinco minutos?"].join("\n\n"));
  record(ctx, "decisao", accepted ? "sim" : "nao", 0, key);
  if (!accepted) return false;
  const at = Date.now();
  writeFileSync(pathFor(ctx, "permit-" + key), JSON.stringify({ at, until: at + 300000, changed: item.changed }));
  return true;
}

export function report(root) {
  let lines = "";
  try { lines = readFileSync(log(root), "utf8"); } catch (error) { if (error.code !== "ENOENT") throw error; }
  const groups = new Map();
  let invalid = 0;
  for (const line of lines.split("\n").filter(Boolean)) {
    let e;
    try { e = JSON.parse(line); } catch { invalid++; continue; }
    if (!e?.task || !e.action || !e.reason) { invalid++; continue; }
    if (!groups.has(e.task)) groups.set(e.task, {
      cliente: e.client, agente: e.actor, escopo: e.scope, tarefa: e.task,
      consultas: 0, liberadas: 0, bloqueadas: 0, excecoes: 0, dispensadas: 0,
      bytesResposta: 0, bytesArquivosLiberados: 0, bytesArquivosBloqueados: 0, motivos: {},
      bloqueiosUnicos: new Map(), permitidos: new Set(),
    });
    const g = groups.get(e.task);
    const b = Number(e.bytes) || 0;
    if (e.action === "consulta") { g.consultas++; g.bytesResposta += b; }
    if (e.action === "liberada") { g.liberadas++; g.bytesArquivosLiberados += b; }
    if (e.action === "bloqueada") { g.bloqueadas++; g.bytesArquivosBloqueados += b; }
    if (e.action === "excecao") g.excecoes++;
    if (e.action === "dispensada") g.dispensadas++;
    if (e.file && e.action === "bloqueada") g.bloqueiosUnicos.set(e.file, b);
    if (e.file && ["liberada", "excecao"].includes(e.action)) g.permitidos.add(e.file);
    const key = e.action + "/" + e.reason;
    g.motivos[key] = (g.motivos[key] ?? 0) + 1;
  }
  const grupos = [...groups.values()];
  for (const g of grupos) {
    const total = g.liberadas + g.bloqueadas + g.excecoes;
    g.conformidadePct = total ? Math.round(100 * g.liberadas / total) : null;
    g.tokensRespostaEstimados = Math.ceil(g.bytesResposta / 4);
    for (const file of g.permitidos) g.bloqueiosUnicos.delete(file);
    const skipped = [...g.bloqueiosUnicos.values()].reduce((a, b) => a + b, 0);
    g.saldoHipoteticoTokens = skipped ? Math.floor((skipped - g.bytesResposta) / 4) : null;
    delete g.bloqueiosUnicos;
    delete g.permitidos;
  }
  return { linhasInvalidas: invalid, grupos };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const data = report(process.cwd());
  if (process.argv.includes("--json")) console.log(JSON.stringify(data, null, 2));
  else {
    console.log("Auditoria local do Graphify · apenas eventos observados · linhas inválidas", data.linhasInvalidas);
    console.table(data.grupos.map(g => ({
      IDE: g.cliente, agente: g.agente.slice(0, 8), escopo: g.escopo, grupo: g.tarefa.slice(0, 8),
      consultas: g.consultas, liberadas: g.liberadas, bloqueadas: g.bloqueadas,
      exceções: g.excecoes, dispensas: g.dispensadas, conformidade: g.conformidadePct == null ? "—" : g.conformidadePct + "%",
      tokensAprox: g.tokensRespostaEstimados,
    })));
    console.log("Estimativa da saída do grafo a 4 bytes/token. Veja motivos e volumes com --json.");
  }
}
