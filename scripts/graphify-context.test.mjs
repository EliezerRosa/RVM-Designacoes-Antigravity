import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { evaluateGraphifyContext as guard, hookResponse, parseHookPayload } from "./graphify-context.mjs";

function fixture(t, withMap = true) {
  const temp = realpathSync(tmpdir());
  const cwd = mkdtempSync(join(temp, "rvm graphify ç-"));
  t.after(() => {
    if (dirname(realpathSync(cwd)) === temp) rmSync(cwd, { recursive: true });
  });
  mkdirSync(join(cwd, ".git"));
  const out = join(cwd, "graphify-out");
  mkdirSync(join(out, "cache"), { recursive: true });
  const map = join(out, "graph.json");
  if (withMap) writeFileSync(map, "{}");
  const event = { cwd, session_id: "a", tool_name: "Read", tool_input: { file_path: "src/a.ts" } };
  const query = { ...event, tool_name: "Bash", tool_input: { command: 'npm.cmd run graphify:query -- "a"' } };
  return { event, query, map, out };
}

test("repetir a leitura não dispensa a consulta e cada agente precisa da própria tentativa", t => {
  const { event, query, out } = fixture(t);
  assert.match(guard(event), /graphify:query/);
  assert.match(guard(event), /graphify:query/);
  assert.equal(guard(query), undefined);
  assert.match(guard(event), /graphify:query/);
  writeFileSync(join(out, "cache", "rvm-query-attempt"), "1");
  const now = Date.now() + 1000;
  assert.equal(guard(event, now), undefined);
  assert.match(guard({ ...event, session_id: "b" }, now), /graphify:query/);
  assert.match(guard({ ...event, agent_id: "sub" }, now), /graphify:query/);
  assert.match(guard({ ...event, turn_id: "outro" }, now), /graphify:query/);
  assert.match(guard(event, now + 31 * 60 * 1000), /graphify:query/);
  writeFileSync(join(out, ".rvm-watch.json"), JSON.stringify({ status: "pending", at: new Date(now).toISOString() }));
  assert.match(guard(event, now), /graphify:query/);
});

test("os cinco clientes usam o mesmo verificador local com o protocolo correspondente", () => {
  const clients = [
    [".codex/hooks.json", "codex", "PreToolUse"],
    [".claude/settings.json", "claude", "PreToolUse"],
    [".cursor/hooks.json", "cursor", "beforeShellExecution"],
    [".cursor/hooks.json", "cursor", "beforeReadFile"],
    [".cursor/hooks.json", "cursor", "preToolUse"],
    [".github/hooks/graphify.json", "copilot", "PreToolUse"],
    [".gemini/settings.json", "gemini", "BeforeTool"],
  ];
  for (const [file, host, event] of clients) {
    const config = JSON.parse(readFileSync(new URL("../" + file, import.meta.url), "utf8"));
    const hooks = config.hooks[event].flatMap(group => group.hooks ?? [group]);
    const command = "node scripts/graphify-context.mjs --host=" + host;
    assert.ok(hooks.some(item => item.command === command || (item.bash === command && item.powershell === command)), file);
    if (host === "gemini") assert.ok(hooks[0].timeout >= 1000);
  }
});

test("a marca nativa vale até a próxima geração do grafo", t => {
  const { event, query, out, map } = fixture(t);
  guard(query);
  writeFileSync(join(out, "cache", "last_query_stamp"), "1");
  const now = Date.now() + 1000;
  assert.equal(guard(event, now), undefined);
  utimesSync(map, now / 1000, now / 1000);
  assert.match(guard(event, now), /graphify:query/);
});

test("leitura canônica, regras, reparos, Git, build e testes continuam disponíveis", t => {
  const { event } = fixture(t);
  for (const file_path of ["_ESTADO-ATUAL.md", "memories/repo/_ESTADO-ATUAL.md", "AGENTS.md", "scripts/graphify-watch.mjs", "../externo.ts"]) {
    assert.equal(guard({ ...event, tool_input: { file_path } }), undefined, file_path);
  }
  for (const command of ["git status", "npm test", "npm run build", "npm run graphify:update", "Get-Content _ESTADO-ATUAL.md"]) {
    assert.equal(guard({ ...event, tool_name: "Bash", tool_input: { command } }), undefined, command);
  }
  assert.equal(guard(fixture(t, false).event), undefined);
});

test("reconhece as ferramentas de busca e os formatos de entrada de cada IDE", t => {
  const { event: { cwd } } = fixture(t);
  for (const payload of [
    { tool_name: "Glob", tool_input: { pattern: "src/*" } },
    { toolName: "view", toolArgs: '{"path":"src/file.test.ts"}' },
    { tool_name: "Bash", tool_input: { command: "Get-Content 'src/file.test.ts'" } },
    { tool_name: "Bash", tool_input: { command: "npm test && rg Controller" } },
    { tool_name: "run_shell_command", tool_input: { command: "cat src/a.ts" } },
    { hook_event_name: "beforeReadFile", file_path: "src/index.ts" },
    { hook_event_name: "beforeShellExecution", command: "rg -n desenho src" },
  ]) assert.match(guard({ cwd, ...payload }), /graphify:query/);
  assert.deepEqual(parseHookPayload('\uFEFF{"tool_name":"Read"}'), { tool_name: "Read" });
});

test("o formato de bloqueio respeita cada host", () => {
  for (const host of ["codex", "claude"]) {
    assert.equal(hookResponse("mapa", host).hookSpecificOutput.permissionDecision, "deny");
  }
  assert.equal(hookResponse("mapa", "copilot").permissionDecision, "deny");
  assert.equal(hookResponse("mapa", "cursor").permission, "deny");
  assert.equal(hookResponse("mapa", "gemini").decision, "deny");
  assert.deepEqual(hookResponse(undefined, "copilot"), {});
});

test("o comando real responde por stdin em caminhos com espaços e acentos", t => {
  const { event } = fixture(t);
  const script = fileURLToPath(new URL("./graphify-context.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [script, "--host=codex"], {
    input: JSON.stringify(event), cwd: event.cwd, encoding: "utf8", windowsHide: true,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).hookSpecificOutput.permissionDecision, "deny");
});
