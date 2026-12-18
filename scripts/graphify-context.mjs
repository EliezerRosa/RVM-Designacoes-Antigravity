import { context, inspect, record, request } from "./graphify-audit.mjs";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const prompt = 'Execute npm run graphify:query -- "<tema>" na raiz do projeto antes de ler ou buscar código. Depois repita a operação.';
const searchTools = /^(?:grep|glob|search|search_files|rg|find|codebase_search|list_directory|grep_search|file_search|textsearch|filesearch)$/i;
const readTools = /^(?:read|readfile|read_file|read_many_files|view|cat|openfile|beforeReadFile)$/i;
const shellTools = /^(?:bash|shell|powershell|run_shell_command|exec_command|run_in_terminal|beforeShellExecution)$/i;
const query = /(?:^|&&\s*|;\s*)\s*(?:npm(?:\.cmd)?\s+run\s+graphify:query\s+--|node(?:\.exe)?\s+[^\s]*graphify-watch\.mjs\s+--query)\s+(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))/i;
const maintenance = /^(?:git (?:status(?: -(?:s|sb|b|-short))?|branch|rev-parse --show-toplevel)|npm(?:\.cmd)? (?:test|run (?:build|test:gate|verify:gate|graphify:(?:audit|tasks|status|update|authorize|query)))(?: -- [^;&|`$<>\r\n]+)?)$/i;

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

function governance(path) {
  return typeof path === "string" && !/[;&|`$<>*?\r\n]/.test(path) &&
    !path.includes("..") && exempt(path) && /\.(?:md|mdc)$/i.test(path);
}

export function evaluateGraphifyContext(event, now = Date.now(), host = "local") {
  const input = parseHookPayload(event.tool_input ?? event.toolInput ?? event.tool_args ?? event.toolArgs ?? event);
  const name = event.tool_name ?? event.toolName ?? event.hook_event_name ?? "";
  const command = String(input.command ?? input.cmd ?? input.script ?? "").trim();
  let target = input.file_path ?? input.filePath ?? input.path ?? input.file ?? input.filename ?? input.uri;
  const shell = shellTools.test(name) || Boolean(command) || /exec_command|shell|terminal|powershell|bash|run_command/i.test(name);
  const topic = shell && command.match(query)?.slice(1).find(Boolean);
  if (!shell && !readTools.test(name) && !searchTools.test(name) && !target && !/search|grep|read|list_dir|codebase/i.test(name)) return;
  const root = projectRoot(event);
  if (!root) return prompt;
  const ctx = context(root, host, event);
  const out = join(root, "graphify-out");
  const graph = mtime(join(out, "graph.json"));
  if (shell) {
    if (topic && !/^pend[eê]ncias?(?:\s|$)/i.test(topic)) {
      if (/[;&|`$<>\r\n]/.test(command)) {
        record(ctx, "bloqueada", "comando_composto");
        return prompt;
      }
      request(ctx, topic);
      return;
    }
    const single = command.trim().match(/^(?:cat|get-content|type)\s+(?:-literalpath\s+)?(?:"([^"$]+)"|'([^']+)'|([^\s;&|$<>]+))$/i);
    target = single?.slice(1).find(Boolean);
    if (governance(target)) return record(ctx, "dispensada", "manutencao");
    if (maintenance.test(command)) return;
  } else if (readTools.test(name) && governance(target) && !input.paths && !input.files) {
    return record(ctx, "dispensada", "manutencao");
  }
  const path = typeof target === "string" ? resolve(event.cwd || root, target) : null;
  const touched = path ? mtime(path) : 0;
  const stat = path && statSync(path, { throwIfNoEntry: false });
  let dirty = 0;
  try {
    const state = JSON.parse(readFileSync(join(out, ".rvm-watch.json"), "utf8"));
    if (["pending", "updating"].includes(state.status)) dirty = Date.parse(state.at) || 0;
  } catch {
    // Um clone sem monitor ainda pode usar o mapa e os hooks do Git.
  }
  const reason = inspect(ctx, now, Math.max(graph, touched, dirty), stat?.isFile() ? stat.size : 0,
    stat?.isFile() && (readTools.test(name) || shell) ? path : undefined, !graph);
  if (reason) {
    const [why, key] = reason.split(" ");
    return (why === "limite" ? "Limite de leituras atingido. " : "") + prompt +
      " Se o acesso direto for justificável, apresente as evidências e peça autorização ao usuário." +
      (key ? ' Para confirmar, use npm run graphify:authorize -- ' + key + ' "<arquivo>" "<justificativa>".' : " Solicite apenas um arquivo por vez.");
  }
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
    message = evaluateGraphifyContext(parseHookPayload(readFileSync(0, "utf8")), Date.now(), host);
  } catch {
    message = "Falha na auditoria local do Graphify. Verifique o cache e repare o monitor.";
  }
  process.stdout.write(JSON.stringify(hookResponse(message, host)));
}
