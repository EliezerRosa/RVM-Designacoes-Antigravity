import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const prompt = 'Execute npm run graphify:query -- "<tema>" na raiz do projeto antes de ler ou buscar código. Depois repita a operação.';
const ttl = 30 * 60 * 1000;
const searchTools = /^(?:grep|glob|search|search_files|rg|find|codebase_search|list_directory|grep_search|file_search|textsearch|filesearch)$/i;
const readTools = /^(?:read|readfile|read_file|read_many_files|view|cat|openfile|beforeReadFile)$/i;
const shellTools = /^(?:bash|shell|powershell|run_shell_command|exec_command|run_in_terminal|beforeShellExecution)$/i;
const query = /(?:\b(?:npm(?:\.cmd)?\s+run\s+graphify:query\s+--|graphify(?:\.exe)?\s+query|graphify-watch\.mjs\s+--query))\s+\S/i;
const inspection = /(?:^|[;&|\s])(?:rg|grep|egrep|fgrep|find|fd|ack|ag|select-string|cat|type|get-content|head|tail|sed|more|less|bat|ls|get-childitem)(?:\.exe)?(?:\s|$)/i;

export function parseHookPayload(raw) {
  if (raw && typeof raw === "object") return raw;
  try {
    const obj = JSON.parse(String(raw).replace(/^\uFEFF/, ""));
    return obj && typeof obj === "object" ? obj : {};
  } catch {
    return {};
  }
}

function projectRoot(event) {
  for (const start of [event.cwd, event.project_root, event.workspace_roots?.[0], process.cwd()]) {
    if (typeof start !== "string" || !start) continue;
    for (let dir = resolve(start); ; dir = dirname(dir)) {
      if (existsSync(join(dir, ".git"))) return dir;
      if (dirname(dir) === dir) break;
    }
  }
}

function mtime(path) {
  try { return statSync(path).mtimeMs; } catch { return 0; }
}

function exempt(value) {
  return /(?:^|[\/\\\s"'])(?:memories|docs-local|\.agents|\.claude|\.codex|\.cursor|\.roo|\.gemini|graphify-out)(?:[\/\\\s"']|$)|\b(?:AGENTS|CLAUDE|GEMINI|copilot-instructions|_ESTADO-ATUAL)\.md\b|scripts[\/\\]graphify(?:[-.]\w+)*\.mjs\b/i.test(value);
}

function outside(root, path) {
  const rel = relative(root, resolve(root, path));
  return isAbsolute(rel) || rel === ".." || rel.startsWith(".." + sep);
}

function shellSearch(command, root) {
  return command.split(/[;&|\n]/).some(part => {
    if (!inspection.test(part) || exempt(part)) return false;
    const file = part.match(/["']([a-z]:[\\/][^"']+)["']|(?:^|\s)([a-z]:[\\/][^\s"']+)/i);
    return !file || !outside(root, file[1] ?? file[2]);
  });
}

// O hook registra só o instante em que esta sessão iniciou a consulta. O CLI
// precisa também ter produzido uma marca após a geração atual do mapa.
export function evaluateGraphifyContext(event, now = Date.now()) {
  const input = parseHookPayload(event.tool_input ?? event.toolInput ?? event.tool_args ?? event.toolArgs ?? event);
  const name = event.tool_name ?? event.toolName ?? event.hook_event_name ?? "";
  const command = String(input.command ?? input.cmd ?? "");
  const target = input.file_path ?? input.filePath ?? input.path ?? input.file ?? input.filename;
  const shell = shellTools.test(name) || (!name && command);
  const isQuery = shell && query.test(command);
  if (!shell && !readTools.test(name) && !searchTools.test(name) && !(!name && target)) return;
  const root = projectRoot(event);
  if (!root || event.user_initiated === true) return;
  const out = join(root, "graphify-out");
  const cache = join(out, "cache");
  const graph = mtime(join(out, "graph.json"));
  if (!graph) return; // É preciso permitir o diagnóstico e a instalação inicial.

  const id = event.session_id ?? event.sessionId ?? event.conversation_id ?? event.conversationId;
  const key = id && createHash("sha256")
    .update(JSON.stringify([id, event.agent_id ?? event.agentId, event.turn_id ?? event.turnId])).digest("hex");
  const session = key && join(cache, "rvm-context", key);
  if (isQuery && session) {
    mkdirSync(dirname(session), { recursive: true });
    writeFileSync(session, "");
  }

  if (shell) {
    if (!shellSearch(command, root)) return;
  } else if (typeof target === "string" && (outside(root, target) || exempt(target))) {
    return;
  }
  const checked = Math.max(mtime(join(cache, "last_query_stamp")), mtime(join(cache, "rvm-query-attempt")));
  const started = session ? mtime(session) : checked;
  const touched = typeof target === "string" ? mtime(resolve(root, target)) : 0;
  let dirty = 0;
  try {
    const state = JSON.parse(readFileSync(join(out, ".rvm-watch.json"), "utf8"));
    if (["pending", "updating"].includes(state.status)) dirty = Date.parse(state.at) || 0;
  } catch {
    // Um clone sem monitor ainda pode usar o mapa e os hooks do Git.
  }
  if (started && checked >= started && checked >= Math.max(graph, touched, dirty) &&
      now >= checked && now - started <= ttl && now - checked <= ttl) return;
  return prompt;
}

export function hookResponse(message, host) {
  if (host === "cursor") {
    return message ? { permission: "deny", user_message: message, agent_message: message } : { permission: "allow" };
  }
  if (!message) return {};
  if (host === "gemini") return { decision: "deny", reason: message };
  const decision = { permissionDecision: "deny", permissionDecisionReason: message };
  if (host === "copilot") return decision;
  return { hookSpecificOutput: { hookEventName: "PreToolUse", ...decision } };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const host = process.argv.find(arg => arg.startsWith("--host="))?.slice(7);
  let message;
  try {
    message = evaluateGraphifyContext(parseHookPayload(readFileSync(0, "utf8")));
  } catch {
    // Mesmo uma falha de leitura do cache deve deixar os comandos de reparo disponíveis.
  }
  process.stdout.write(JSON.stringify(hookResponse(message, host)));
}
