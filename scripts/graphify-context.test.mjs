import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { evaluateGraphifyContext as guard, hookResponse, parseHookPayload } from "./graphify-context.mjs";
import { begin, finish, report, limit } from "./graphify-audit.mjs";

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
  assert.match(guard(event), /graphify:query/);
  finish(begin(event.cwd, "a"), "ok", 400);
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

test("uma marca compartilhada não libera o agente e a nova geração invalida a prova", t => {
  const { event, query, out, map } = fixture(t);
  guard(query);
  writeFileSync(join(out, "cache", "last_query_stamp"), "1");
  assert.match(guard(event), /graphify:query/);
  finish(begin(event.cwd, "a"), "ok", 120);
  const now = Date.now() + 1000;
  assert.equal(guard(event, now), undefined);
  utimesSync(map, now / 1000, now / 1000);
  assert.match(guard(event, now), /graphify:query/);
});

test("o limite exige nova consulta e a auditoria preserva a privacidade", t => {
  const { event, query, out } = fixture(t);
  query.tool_input.command = 'npm run graphify:query -- "tema reservado"';
  event.session_id = query.session_id = "sessao-reservada";
  guard(query);
  finish(begin(event.cwd, "tema reservado"), "ok", 400);
  for (let i = 0; i < limit; i++) assert.equal(guard(event), undefined);
  assert.match(guard(event), /Limite/);
  guard(query);
  finish(begin(event.cwd, "tema reservado"), "sem_resultado", 20);
  assert.equal(guard(event), undefined);
  const [g] = report(event.cwd).grupos;
  assert.equal(g.liberadas, limit);
  assert.equal(g.bloqueadas, 1);
  assert.equal(g.excecoes, 1);
  assert.equal(g.tokensRespostaEstimados, 105);
  const log = readFileSync(join(out, "cache", "rvm-audit", "events.jsonl"), "utf8");
  assert.doesNotMatch(log, /tema reservado|sessao-reservada|src\/a.ts|npm run/);
});

test("uma consulta de outro tema ou outra tarefa não libera uma reserva", t => {
  const { event, query } = fixture(t);
  guard(query);
  finish(begin(event.cwd, "outro"), "ok", 100);
  assert.match(guard(event), /graphify:query/);
  finish(begin(event.cwd, "a"), "ok", 100);
  assert.match(guard({ ...event, task_id: "outro" }), /graphify:query/);
  assert.match(guard(event, Date.now(), "cursor"), /graphify:query/);
  assert.equal(guard(event), undefined);
});

test("ausência do grafo é contabilizada como exceção", t => {
  const { event } = fixture(t, false);
  assert.equal(guard(event), undefined);
  const [g] = report(event.cwd).grupos;
  assert.equal(g.motivos["excecao/sem_mapa"], 1);
  assert.equal(g.conformidadePct, 0);
});

test("estimativa deduplica bloqueios e retira arquivos posteriormente autorizados", t => {
  const { event, query } = fixture(t);
  mkdirSync(join(event.cwd, "src"));
  writeFileSync(join(event.cwd, "src/a.ts"), "a".repeat(400));
  guard(event);
  guard(event);
  assert.equal(report(event.cwd).grupos[0].saldoHipoteticoTokens, 100);
  guard(query);
  finish(begin(event.cwd, "a"), "ok", 40, Date.now() + 5);
  assert.equal(report(event.cwd).grupos[0].saldoHipoteticoTokens, 90);
  assert.equal(guard(event, Date.now() + 10), undefined);
  assert.equal(report(event.cwd).grupos[0].saldoHipoteticoTokens, null);
});

test("uma consulta com erro não conta como prova nem libera leitura", t => {
  const { event, query } = fixture(t);
  guard(query);
  finish(begin(event.cwd, "a"), "falha", 0);
  assert.match(guard(event), /graphify:query/);
  assert.equal(report(event.cwd).grupos[0].motivos["bloqueada/consulta_invalida"], 1);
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
