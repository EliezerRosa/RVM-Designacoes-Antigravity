import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, utimesSync, watch, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { graphifyOptions, updateGraph } from "./graphify.mjs";
import { buildTasks, isTaskSource, queryTasks } from "./graphify-tasks.mjs";

const graph = "graphify-out/graph.json";
const stateFile = "graphify-out/.rvm-watch.json";
const excluded = /(^|\/)(\.git|graphify-out|node_modules|dist|dist-ssr|coverage|\.venv|\.tmp|\.vercel|playwright-report|test-results|backups|scratch|docs-local|desktop-ui|hg-sync|_hg-local|_backups-local|whatsapp_session_data|public\/territories)(\/|$)/i;

// Só filtramos eventos. O próprio Graphify aplica as exclusões do projeto ao indexar.
export function relevantChange(filename, event) {
  if (!filename) return true; // fs.watch admite eventos sem nome.
  const path = filename.replaceAll("\\", "/");
  if (excluded.test(path) || /(^|\/)(\.env($|\.)|backup_rvm_.*\.json$|vercel_fetch\.js$)|\.min\.m?js$|_aa0414e/i.test(path)) return false;
  if (/(^|\/)(\.gitignore|\.graphifyignore|\.graphifyrc)$/.test(path)) return true;
  // Inclui movimentações de diretórios e substituições atômicas dos editores.
  return (event === "rename" && !path.split("/").at(-1).includes(".")) ||
    /\.(?:[cm]?[jt]sx?|sql|py|json|ya?ml|html?|vue|svelte|sh|ps1|rs|go|java|cs|cpp|c|h|rb|php|css|scss)$/i.test(path);
}

// Reúne salvamentos consecutivos. Uma alteração durante a atualização agenda
// outra passada sem iniciar dois processos ao mesmo tempo.
export function createQueue(refresh, report, debounce = 3000) {
  let timer, running = false, pending = false;
  function schedule() {
    if (!pending) report("pending");
    pending = true;
    clearTimeout(timer);
    if (!running) timer = setTimeout(flush, debounce);
  }
  async function flush() {
    running = true;
    pending = false;
    report("updating");
    try {
      await refresh();
      if (!pending) report("ready");
    } catch (error) {
      report(pending ? "pending" : "failed", error);
      console.error("[Graphify]", error.message, pending ? "Há alterações na fila." : "Nova tentativa em um minuto.");
      if (!pending) {
        timer = setTimeout(flush, 60000);
      }
    } finally {
      running = false;
      if (pending) schedule();
    }
  }
  return schedule;
}

function readState() {
  try {
    // Um PID pode ser reutilizado depois de fechar a sessão ou reiniciar o Windows.
    if (Date.now() - statSync(stateFile).mtimeMs > 90000) return null;
    const state = JSON.parse(readFileSync(stateFile, "utf8"));
    if (!Number.isSafeInteger(state.pid) || state.pid <= 0) return null;
    try { process.kill(state.pid, 0); } catch (error) {
      if (error.code !== "EPERM") return null;
    }
    return state;
  } catch {
    return null;
  }
}

function windowsTaskStatus() {
  if (process.platform !== "win32") return null;
  const taskName = "RVM-Graphify-" + createHash("sha256").update(resolve(".").toLowerCase()).digest("hex").slice(0, 12);
  const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
    "$ErrorActionPreference = 'Stop'; try { $task = Get-ScheduledTask -TaskName $env:RVM_GRAPHIFY_TASK -ErrorAction Stop; if ($task) { $task.State } else { 'not registered' } } catch { [Console]::Error.WriteLine($_); exit 2 }"], {
    encoding: "utf8", windowsHide: true, env: { ...process.env, RVM_GRAPHIFY_TASK: taskName },
  });
  if (result.error || result.status !== 0) return `${taskName}: status unavailable (Windows denied Task Scheduler access)`;
  const state = result.stdout.trim();
  return `${taskName}: ${state || "not registered"}`;
}

export function refreshGraph(binary, background, run = spawn, hasGraph = () => existsSync(graph)) {
  return new Promise((done, fail) => {
    const started = Date.now();
    const child = run(binary, ["update", "."], {
      ...graphifyOptions(), stdio: background ? "ignore" : "inherit",
    });
    // Contar os intervalos efetivamente executados evita que uma suspensão
    // longa do computador esgote o limite assim que o Windows voltar.
    let ticks = 0, timedOut = false;
    const timer = setInterval(() => {
      if (++ticks < 60) return;
      clearInterval(timer);
      timedOut = child.kill();
    }, 10000);
    child.once("error", error => {
      clearInterval(timer);
      fail(error);
    });
    child.once("close", (code, signal) => {
      clearInterval(timer);
      if (code === 0 && hasGraph()) return done();
      const reason = timedOut ? "tempo limite de 10 minutos atingido"
        : signal ? "interrompido por " + signal
        : code === 0 ? "graph.json ausente"
        : code == null ? "encerrado sem código de saída" : "código de saída " + code;
      const seconds = Math.round((Date.now() - started) / 1000);
      fail(new Error(`graphify update — ${reason} (após ${seconds} s).`));
    });
  });
}

function startWatcher(binary = "graphify", background = false) {
  if (readState()) throw new Error("Já há um monitor Graphify neste clone.");
  mkdirSync("graphify-out", { recursive: true });
  const mode = background ? "background" : "foreground";
  let lastFailure, lastSuccess, dirtySince, failures = 0;
  const report = (status, error) => {
    const at = new Date().toISOString();
    if (error) {
      lastFailure = { at, message: error.message };
      failures++;
    }
    if (status === "ready") {
      lastSuccess = at;
      dirtySince = undefined;
      failures = 0;
    } else dirtySince ??= Date.now();
    writeFileSync(stateFile, JSON.stringify({ pid: process.pid, mode, status, at, lastSuccess, lastFailure, dirtySince, failures }));
  };
  let codeDirty = true;
  const schedule = createQueue(async () => {
    if (codeDirty) {
      codeDirty = false;
      try {
        await refreshGraph(binary, background);
      } catch (error) {
        codeDirty = true;
        throw error;
      }
    }
    buildTasks();
  }, report);
  watch(".", { recursive: true }, (event, file) => {
    if (relevantChange(file, event)) codeDirty = true;
    else if (!isTaskSource(file)) return;
    schedule();
  });
  schedule();
  setInterval(() => {
    const now = new Date();
    utimesSync(stateFile, now, now);
  }, 30000).unref();
  if (!background) console.log("Graphify ativo neste clone. Use Ctrl+C para encerrar o monitor em primeiro plano.");
}

async function synchronize() {
  // A consulta pode chegar durante os três segundos de espera do monitor.
  const deadline = Date.now() + 600000;
  let state = readState();
  while (["pending", "updating"].includes(state?.status)) {
    if (Date.now() >= deadline) throw new Error("O monitor ainda está processando os arquivos.");
    await delay(500);
    state = readState();
  }
  if (state?.status !== "ready" || !existsSync(graph)) updateGraph();
}

function inlineGraphQuery(args) {
  let mode = "bfs";
  let budget = 2000;
  const question = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--dfs") mode = "dfs";
    else if (args[i] === "--budget") budget = Number(args[++i]) || budget;
    else if (args[i].startsWith("--")) continue;
    else question.push(args[i]);
  }
  const data = JSON.parse(readFileSync(graph, "utf8"));
  const nodes = new Map(data.nodes.map(node => [node.id, node]));
  const terms = question.join(" ").toLowerCase().split(/[^\p{L}\p{N}_]+/u).filter(term => term.length >= 3);
  const score = node => terms.reduce((total, term) => total + Number((node.label ?? "").toLowerCase().includes(term)), 0);
  const starts = [...nodes.entries()].map(([id, node]) => ({ id, node, score: score(node) }))
    .filter(item => item.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
  if (!starts.length) return { text: `No matching nodes found for query terms: ${terms.join(", ")}`, matched: false };

  const adjacency = new Map([...nodes.keys()].map(id => [id, []]));
  for (const edge of data.links ?? []) {
    adjacency.get(edge.source)?.push(edge.target);
    adjacency.get(edge.target)?.push(edge.source);
  }
  const visited = new Set();
  const depthLimit = mode === "dfs" ? 6 : 3;
  if (mode === "dfs") {
    const stack = starts.slice().reverse().map(({ id }) => [id, 0]);
    while (stack.length) {
      const [id, depth] = stack.pop();
      if (visited.has(id) || depth > depthLimit) continue;
      visited.add(id);
      for (const next of adjacency.get(id) ?? []) if (!visited.has(next)) stack.push([next, depth + 1]);
    }
  } else {
    const queue = starts.map(({ id }) => [id, 0]);
    for (let i = 0; i < queue.length; i++) {
      const [id, depth] = queue[i];
      if (visited.has(id)) continue;
      visited.add(id);
      if (depth < depthLimit) for (const next of adjacency.get(id) ?? []) if (!visited.has(next)) queue.push([next, depth + 1]);
    }
  }

  const ranked = [...visited].map(id => ({ id, node: nodes.get(id) })).sort((a, b) => score(b.node) - score(a.node));
  const lines = [`Traversal: ${mode.toUpperCase()} | Start: ${starts.map(item => item.node.label).join(", ")} | ${visited.size} nodes`];
  for (const { node } of ranked) lines.push(`  NODE ${node.label} [src=${node.source_file ?? ""} loc=${node.source_location ?? ""}]`);
  for (const edge of data.links ?? []) if (visited.has(edge.source) && visited.has(edge.target)) {
    lines.push(`  EDGE ${nodes.get(edge.source)?.label ?? edge.source} --${edge.relation ?? ""} [${edge.confidence ?? ""}]--> ${nodes.get(edge.target)?.label ?? edge.target}`);
  }
  const cap = Math.max(400, budget * 4);
  let text = lines.join("\n");
  if (text.length > cap) text = `${text.slice(0, cap)}\n... (truncated at ~${budget} token budget; local BFS fallback)`;
  return { text, matched: true };
}

async function main([operation, ...args]) {
  if (operation === "--watch") return startWatcher(args[0]);
  if (operation === "--background") return startWatcher(args[0], true);
  if (operation === "--status") {
    console.log("Monitor Graphify", readState() ?? "inativo");
    const task = windowsTaskStatus();
    if (task) console.log("Windows Scheduled Task", task);
    const result = spawnSync("graphify", ["hook", "status"], graphifyOptions());
    if (result.error) throw result.error;
    try {
      const { readCachedDeploySnapshot, formatDeploySummaryLines } = await import("./graphify-deploy.mjs");
      for (const line of formatDeploySummaryLines(readCachedDeploySnapshot(process.cwd()))) {
        console.log(line);
      }
    } catch {
      // Snapshot de produção é auxiliar e opcional
    }
    process.exitCode = result.status ?? 1;
    return;
  }
  if (operation === "--ensure") return synchronize();
  if (operation !== "--query" || !args[0]?.trim() || args[0].startsWith("-") ||
      args.some(arg => /^--graph(?:=|$)/.test(arg))) {
    throw new Error('Uso: npm run graphify:query -- "tema"');
  }
  const tasksOnly = /^pend[eê]ncias?(?:\s|$)/i.test(args[0]);
  const { begin, finish } = await import("./graphify-audit.mjs");
  const ticket = tasksOnly ? null : begin(process.cwd(), args[0]);
  let stale = false;
  try {
    await synchronize();
  } catch (error) {
    if (!existsSync(graph)) {
      if (ticket) finish(ticket, "sem_mapa", 0);
      throw error;
    }
    stale = true;
    console.warn("[Graphify] Mapa possivelmente desatualizado.", error.message);
  }
  if (tasksOnly) {
    queryTasks([args[0].replace(/^\S+\s*/, ""), ...args.slice(1)]);
    return;
  }
  const result = spawnSync("graphify", ["query", ...args], {
    ...graphifyOptions(), stdio: ["ignore", "pipe", "inherit"], maxBuffer: 16 * 1024 * 1024, timeout: 15000,
  });
  const timedOut = result.error?.code === "ETIMEDOUT";
  let output = result.stdout ?? "";
  let status = result.status;
  let fallback = false;
  if (timedOut) {
    if (process.platform === "win32" && result.pid) {
      spawnSync("taskkill.exe", ["/PID", String(result.pid), "/T", "/F"], { windowsHide: true, timeout: 3000 });
    }
    const local = inlineGraphQuery(args);
    output = `[Graphify] CLI excedeu 15 s; usando BFS local sem custo externo.\n${local.text}\n`;
    status = local.matched ? 0 : 1;
    fallback = true;
  }
  if (output) process.stdout.write(output);
  const outcome = result.error?.code === "ENOENT" ? "cli_ausente" :
    fallback ? "timeout_bfs_local" : stale ? "mapa_desatualizado" : status === 0 ? "ok" :
    status === 1 && output.includes("No matching nodes") ? "sem_resultado" : "falha";
  finish(ticket, outcome, output.length);
  if (result.error && !timedOut) throw result.error;
  process.exitCode = status ?? 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
