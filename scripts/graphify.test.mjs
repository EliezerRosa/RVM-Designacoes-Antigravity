import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { updateGraph } from "./graphify.mjs";
import { extractTasks, filterTasks, isTaskSource } from "./graphify-tasks.mjs";

test("a consulta de próxima etapa exclui citações em etapas concluídas", () => {
  const rows = [{ status: "concluida", title: "Próxima U4" }, { status: "proxima", key: "U4" }];
  assert.deepEqual(filterTasks(rows, ["próxima"]), [rows[1]]);
  assert.deepEqual(filterTasks(rows, ["U4"]), [rows[1]]);
});

test("ondas concluídas em colunas diferentes e etapa opcional", () => {
  const rows = [
    "| **F0 — Base** | ✅ **CONCLUÍDA** | arquivos | impacto | teste |",
    "| **U3 — Redução** | arquivos | ✅ **CONCLUÍDA** | ganho |",
    "| **U4 — Chat** | `src/chat/` | atalhos | quatro |",
    "| **U5 — Polimento (Opcional)** | css | cores | contraste |",
  ];
  const items = extractTasks("memories/repo/plano.md", rows.join("\n"));
  assert.deepEqual(items.map(t => t.status), ["concluida", "concluida", "pendente", "opcional"]);
  assert.deepEqual(items[2].files, ["src/chat/"]);
});

test("marcadores explícitos preservam origem, prioridade, dependência e aceite", () => {
  const [t] = extractTasks("memories/session/teste.md", "BLOQUEADA: Chat | id=C | prioridade=P1 | depende=U4 | arquivos=src/a.ts | aceite=OK");
  assert.deepEqual([t.id, t.status, t.key, t.priority, t.depends, t.files, t.criteria],
    ["memories/session/teste.md:1", "bloqueada", "C", "P1", ["U4"], ["src/a.ts"], "OK"]);
  assert.ok(isTaskSource("memories\\session\\teste.md"));
  assert.ok(!isTaskSource("docs-local/secreto.md"));
});

test("separa indícios, conclusões e exemplos de documentação", () => {
  const doc = "- [ ] validar\n- [x] feito\n~~~\nPENDENTE: exemplo\n~~~";
  assert.deepEqual(extractTasks("docs/test.md", doc).map(t => t.status), ["revisar", "concluida"]);
  assert.equal(extractTasks("src/a.ts", "// todo dia\n// TODO: corrigir\nconst s = 'FIXME';").length, 1);
});
import { createQueue, refreshGraph, relevantChange } from "./graphify-watch.mjs";

test("as duas tarefas usam o iniciador sem console, sem abrir um shell", () => {
  const installer = readFileSync(new URL("./graphify-windows.mjs", import.meta.url), "utf8");
  const launcher = readFileSync(new URL("./graphify-launcher.py", import.meta.url), "utf8");
  assert.equal(installer.match(/New-ScheduledTaskAction -Execute \$pythonw /g)?.length, 2);
  assert.match(installer, /Get-Command pythonw\.exe/);
  assert.match(launcher, /creationflags=subprocess\.CREATE_NO_WINDOW/);
});

test("o Python sem console preserva caminhos, modos e códigos de saída do Node", { skip: process.platform !== "win32" }, t => {
  const dir = mkdtempSync(join(tmpdir(), "RVM ação & teste "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const launcher = join(dir, "graphify-launcher.py");
  copyFileSync(new URL("./graphify-launcher.py", import.meta.url), launcher);
  const run = (mode, ...args) => {
    const result = spawnSync("pythonw.exe", ["-I", "-S", launcher, mode, process.execPath, ...args], {
      cwd: dir, windowsHide: true, timeout: 30000,
    });
    if (result.error) throw result.error;
    return result.status;
  };
  const binary = join(dir, "graphify.exe");
  for (const [mode, code, args] of [["watch", 17, [binary]], ["alerts", 23, []]]) {
    writeFileSync(join(dir, "graphify-" + mode + ".mjs"),
      `import { writeFileSync } from 'node:fs';
       writeFileSync('${mode}.json', JSON.stringify(process.argv.slice(2)));
       process.exitCode = ${code};`);
    assert.equal(run(mode, ...args), code);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, mode + ".json"))), mode === "watch" ? ["--background", binary] : []);
  }
  assert.equal(run("watch"), 2);
  assert.equal(run("alerts", binary), 2);
  assert.equal(run("arbitrary"), 2);
});

test("somente a execução manual herda o terminal", async () => {
  for (const background of [true, false]) {
    const child = new EventEmitter();
    const done = refreshGraph("graphify", background, (command, args, options) => {
      assert.equal(command, "graphify");
      assert.deepEqual(args, ["update", "."]);
      assert.equal(options.windowsHide, true);
      assert.equal(options.stdio, background ? "ignore" : "inherit");
      return child;
    }, () => true);
    child.emit("close", 0);
    await done;
  }
});

test("o diagnóstico diferencia sinal, erro do CLI e ausência do mapa", async () => {
  for (const [code, signal, reason] of [
    [null, "SIGINT", /interrompido por SIGINT/],
    [null, null, /sem código de saída/],
    [2, null, /código de saída 2/],
    [0, null, /graph.json ausente/],
  ]) {
    const child = new EventEmitter();
    const done = refreshGraph("graphify", true, () => child, () => false);
    child.emit("close", code, signal);
    await assert.rejects(done, reason);
  }
});

test("o relógio pode avançar durante a suspensão sem encerrar o processo", async t => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const before = Date.now();
  const child = new EventEmitter();
  child.kill = t.mock.fn(() => true);
  const done = refreshGraph("graphify", true, () => child, () => true);
  t.mock.method(Date, "now", () => before + 8 * 3600 * 1000);
  t.mock.timers.tick(10000);
  assert.equal(child.kill.mock.callCount(), 0);
  child.emit("close", 0);
  await done;
});

test("o limite de tempo identifica a interrupção e evita novas tentativas de encerrar o filho", async t => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const child = new EventEmitter();
  child.kill = t.mock.fn(() => true);
  const done = refreshGraph("graphify", true, () => child);
  for (let i = 0; i < 59; i++) t.mock.timers.tick(10000);
  assert.equal(child.kill.mock.callCount(), 0);
  t.mock.timers.tick(10000);
  assert.equal(child.kill.mock.callCount(), 1);
  child.emit("close", null, "SIGTERM");
  await assert.rejects(done, /tempo limite/);
  t.mock.timers.tick(10000);
  assert.equal(child.kill.mock.callCount(), 1);
});

test("o monitor detecta código, SQL, exclusões e renomeações entre IDEs", () => {
  for (const file of ["src\\view.tsx", "scripts/check.mjs", "supabase/migrations/a.sql", ".gitignore", ".graphifyignore"]) {
    assert.equal(relevantChange(file, "change"), true, file);
    assert.equal(relevantChange(file, "rename"), true, file);
  }
  assert.equal(relevantChange("src/componentes", "rename"), true);
  assert.equal(relevantChange(null, "change"), true);
});

test("as próprias saídas, segredos e pastas externas não disparam outra atualização", () => {
  for (const file of ["graphify-out/graph.json", "graphify-out\\.rvm-watch.json", "graphify-out/cache/rvm-query-attempt",
    ".git/index", "dist/index.js", "node_modules/dep/src.ts", "docs-local/conf.json", "desktop-ui/src/view.ts",
    ".env.local", "whatsapp_session_data/user.json", "public/territories/index.json", "backup_rvm_1.json", "main.min.mjs"]) {
    assert.equal(relevantChange(file, "rename"), false, file);
  }
});

test("rajadas são agrupadas e uma edição durante o processamento gera só mais uma passada", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const statuses = [];
  let done;
  const refresh = t.mock.fn(() => new Promise(resolve => { done = resolve; }));
  const schedule = createQueue(refresh, state => statuses.push(state));
  schedule();
  t.mock.timers.tick(2000);
  schedule();
  t.mock.timers.tick(2999);
  assert.equal(refresh.mock.callCount(), 0);
  t.mock.timers.tick(1);
  schedule();
  schedule();
  t.mock.timers.tick(4000);
  assert.equal(refresh.mock.callCount(), 1);
  done();
  await Promise.resolve();
  t.mock.timers.tick(3000);
  assert.equal(refresh.mock.callCount(), 2);
  done();
  await Promise.resolve();
  assert.deepEqual(statuses, ["pending", "updating", "pending", "updating", "ready"]);
});

test("o monitor tenta novamente após falha transitória", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(console, "error", () => {});
  const statuses = [];
  let attempt = 0;
  const schedule = createQueue(async () => {
    if (++attempt === 1) throw new Error("erro transitório");
  }, state => statuses.push(state));
  schedule();
  t.mock.timers.tick(3000);
  await Promise.resolve();
  assert.equal(statuses.at(-1), "failed");
  t.mock.timers.tick(60000);
  await Promise.resolve();
  assert.equal(statuses.at(-1), "ready");
});

test("o instalador prepara os hooks e o mapa sem chamar extração semântica", () => {
  const calls = [];
  const run = (command, args, { env, shell }) => {
    assert.equal(command, "graphify");
    assert.ok(!shell);
    assert.equal(env.GRAPHIFY_BACKEND, "none");
    assert.equal(env.GRAPHIFY_OUT, "graphify-out");
    assert.equal(env.GRAPHIFY_FORCE, "0");
    assert.equal(env.GRAPHIFY_MAX_WORKERS, process.env.GRAPHIFY_MAX_WORKERS || "1");
    assert.equal(env.PYTHONHASHSEED, "0");
    calls.push(args);
    return { status: 0 };
  };
  const exists = (path) => path === "graphify-out/graph.json";
  updateGraph([], { install: true, run, exists });
  updateGraph([], { run, exists });
  updateGraph(["--force"], { run, exists });
  assert.deepEqual(calls, [
    ["hook", "install"],
    ["update", "."],
    ["update", "."],
    ["update", ".", "--force"],
  ]);
});

test("argumentos inesperados não chegam ao Graphify", () => {
  for (const args of [["extract"], ["--backend", "auto"], ["--force", ".."]]) {
    assert.throws(() => updateGraph(args, { run: assert.fail }), /Uso/);
  }
});

test("CLI ausente gera aviso na instalação e falha na atualização explícita", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const run = () => ({ error: { code: "ENOENT" } });
  updateGraph([], { install: true, run });
  assert.match(warn.mock.calls[0].arguments[0], /Graphify ausente/);
  assert.throws(() => updateGraph([], { run }), /Graphify ausente/);
});

test("uma falha do CLI ou falta do mapa não passa como sucesso", () => {
  assert.throws(() => updateGraph([], { run: () => ({ status: 1 }) }), /status 1/);
  assert.throws(() => updateGraph([], { run: () => ({ status: 0 }), exists: () => false }), /graph.json/);
});
