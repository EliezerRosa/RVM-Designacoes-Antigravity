import { spawn, spawnSync } from "node:child_process";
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

async function main([operation, ...args]) {
  if (operation === "--watch") return startWatcher(args[0]);
  if (operation === "--background") return startWatcher(args[0], true);
  if (operation === "--status") {
    console.log("Monitor Graphify", readState() ?? "inativo");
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
    ...graphifyOptions(), stdio: ["ignore", "pipe", "inherit"], maxBuffer: 16 * 1024 * 1024,
  });
  if (result.stdout) process.stdout.write(result.stdout);
  const outcome = result.error?.code === "ENOENT" ? "cli_ausente" :
    stale ? "mapa_desatualizado" : result.status === 0 ? "ok" :
    result.status === 1 && result.stdout?.includes("No matching nodes") ? "sem_resultado" : "falha";
  finish(ticket, outcome, result.stdout?.length ?? 0);
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
