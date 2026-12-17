import assert from "node:assert/strict";
import { test } from "node:test";
import { updateGraph } from "./graphify.mjs";

test("o instalador prepara os hooks e o mapa sem chamar extração semântica", () => {
  const calls = [];
  const run = (command, args, { env, shell }) => {
    assert.equal(command, "graphify");
    assert.ok(!shell);
    assert.equal(env.GRAPHIFY_BACKEND, "none");
    assert.equal(env.GRAPHIFY_OUT, "graphify-out");
    assert.equal(env.GRAPHIFY_FORCE, "0");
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
