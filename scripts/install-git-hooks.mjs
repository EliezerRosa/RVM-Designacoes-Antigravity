#!/usr/bin/env node
/**
 * Instala o gate pre-commit e os hooks nativos de atualização do Graphify.
 * - Preserva qualquer outro bloco/hook já existente (componível com `idd init` e hooks futuros).
 * - Garante terminações LF (evita erro de CRLF no Git Bash no Windows).
 * - Nunca sobrescreve `core.hooksPath`.
 */

import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { updateGraph } from "./graphify.mjs";

const START_MARKER = "# >>> rvm-deterministic-gate >>>";
const END_MARKER = "# <<< rvm-deterministic-gate <<<";

const template = readFileSync(new URL("./git-hooks/pre-commit", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const BLOCK = template.slice(template.indexOf(START_MARKER)).trimEnd();
if (!BLOCK.startsWith(START_MARKER) || !BLOCK.endsWith(END_MARKER)) {
  throw new Error("Marcadores inválidos no modelo do pre-commit.");
}

const repoRoot = process.cwd();
const hooksDir = path.join(repoRoot, ".git", "hooks");
const hookPath = path.join(hooksDir, "pre-commit");

if (!existsSync(path.join(repoRoot, ".git"))) {
  console.error("Erro: diretório .git não encontrado na raiz atual.");
  process.exit(1);
}

const activeHooks = execFileSync("git", ["rev-parse", "--git-path", "hooks"], { encoding: "utf8" }).trim();
if (path.relative(hooksDir, path.resolve(activeHooks)) !== "") {
  console.error("Hooks Git personalizados ou worktree vinculado. Instale no clone principal com o diretório de hooks padrão.");
  process.exit(1);
}

mkdirSync(hooksDir, { recursive: true });

let content = "";
if (existsSync(hookPath)) {
  content = readFileSync(hookPath, "utf8").replace(/\r\n/g, "\n");
  const startIdx = content.indexOf(START_MARKER);
  const endIdx = content.indexOf(END_MARKER);
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    content =
      content.slice(0, startIdx).trimEnd() +
      "\n" +
      BLOCK +
      "\n" +
      content.slice(endIdx + END_MARKER.length).trimStart();
  } else {
    content = content.trimEnd() + "\n\n" + BLOCK + "\n";
  }
} else {
  content = `#!/bin/sh\n${BLOCK}\n`;
}

if (!content.startsWith("#!")) {
  content = `#!/bin/sh\n${content}`;
}

writeFileSync(hookPath, content.replace(/\r\n/g, "\n"), "utf8");
try {
  chmodSync(hookPath, 0o755);
} catch {
  // Windows NTFS ignora chmod POSIX
}

console.log(`✅ Hook pre-commit instalado com sucesso (LF, componível): ${hookPath}`);

try {
  updateGraph([], { install: true });
} catch (error) {
  console.error(`[Graphify] ${error.message} O gate pre-commit continua instalado.`);
  process.exitCode = 1;
}
