import { spawnSync } from "node:child_process";
import { buildTasks } from "./graphify-tasks.mjs";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function graphifyOptions() {
  return {
    stdio: "inherit",
    windowsHide: true,
    env: {
      ...process.env,
      GRAPHIFY_BACKEND: "none",
      GRAPHIFY_NO_TIPS: "1",
      GRAPHIFY_OUT: "graphify-out",
      GRAPHIFY_FORCE: "0",
      GRAPHIFY_MAX_WORKERS: process.env.GRAPHIFY_MAX_WORKERS || "1",
      PYTHONHASHSEED: "0",
      PYTHONUTF8: "1",
    },
  };
}

// Manutenção estrutural da cópia local. Nunca repassar comandos de extração
// semântica nem parâmetros arbitrários para o CLI durante a instalação.
export function updateGraph(args = [], { install = false, run = spawnSync, exists = existsSync } = {}) {
  if (args.length && (args.length !== 1 || args[0] !== "--force")) {
    throw new Error("Uso: npm run graphify:update [-- --force]");
  }
  const options = graphifyOptions();
  const steps = install ? [["hook", "install"]] : [];
  steps.push(["update", ".", ...args]);
  for (const step of steps) {
    const { error, status } = run("graphify", step, options);
    if (error?.code === "ENOENT") {
      const message = "Graphify ausente no PATH. Consulte o README e repita npm run hooks:install.";
      if (install) {
        console.warn(message);
        return;
      }
      throw new Error(message);
    }
    if (error) throw error;
    if (status !== 0) throw new Error(`Falha em graphify ${step.join(" ")} (status ${status}).`);
  }
  if (!exists("graphify-out/graph.json")) {
    throw new Error("Graphify terminou sem gerar graphify-out/graph.json.");
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    updateGraph(process.argv.slice(2));
    buildTasks();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
