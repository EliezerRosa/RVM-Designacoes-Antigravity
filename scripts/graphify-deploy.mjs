/**
 * Índice Auxiliar Local de Produção & Deploys do Graphify (`scripts/graphify-deploy.mjs`).
 *
 * Mantido separado do `graph.json` nativo (decisão `RVM-GRAFO`), em `graphify-out/deploy-status.json`
 * (fora do Git, regenerável, custo R$ 0 de IA). Cruza o estado real de produção (Vercel UI 1/2/3,
 * Vercel UI 4 `desktop-ui`, GitHub Pages/CI e Supabase Edge Functions/Migrations) com o Git local.
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DEPLOY_CACHE_TTL_MS = 120_000;
const HTTP_TIMEOUT_MS = 8_000;
// No fluxo RVM, Edge Functions costumam ser publicadas, validadas em produção e commitadas até ~2h depois.
export const POST_DEPLOY_COMMIT_GRACE_MS = 2 * 60 * 60 * 1000;
const RECENT_MIGRATION_WINDOW_DAYS = 14;

export function deployStatusPath(root = process.cwd()) {
  return join(root, "graphify-out", "deploy-status.json");
}

function safeReadJson(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

export function readCachedDeploySnapshot(root = process.cwd()) {
  return safeReadJson(deployStatusPath(root));
}

export function writeDeploySnapshot(root, snapshot) {
  mkdirSync(join(root, "graphify-out"), { recursive: true });
  writeFileSync(deployStatusPath(root), JSON.stringify(snapshot, null, 2) + "\n", { mode: 0o600 });
}

function gitRun(cwd, args) {
  const res = spawnSync("git", args, { cwd, encoding: "utf8", timeout: 5_000, windowsHide: true });
  if (res.error || res.status !== 0) return "";
  return (res.stdout || "").trim();
}

export function readGitHead(cwd) {
  if (!existsSync(cwd)) return null;
  const sha = gitRun(cwd, ["rev-parse", "HEAD"]);
  if (!sha) return null;
  const shortSha = sha.slice(0, 7);
  const subject = gitRun(cwd, ["log", "-1", "--format=%s"]);
  const dirty = gitRun(cwd, ["status", "--porcelain"]).length > 0;
  return { sha, shortSha, subject, dirty };
}

export function listGitChangedFilesBetween(cwd, fromSha, toSha = "HEAD") {
  if (!fromSha || !toSha || fromSha === toSha) return [];
  const out = gitRun(cwd, ["diff", "--name-only", `${fromSha}..${toSha}`]);
  return out ? out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : [];
}

export function isFrontendPath(filePath) {
  const norm = String(filePath || "").replace(/\\/g, "/");
  if (!norm) return false;
  if (/\.(md|txt)$/i.test(norm)) return false;
  if (/\.(test|spec)\.[cm]?[jt]sx?$/i.test(norm)) return false;
  return (
    norm.startsWith("src/") ||
    norm.startsWith("public/") ||
    norm.startsWith("vendor/rvm-core/") ||
    /^(index|conversa|mobile)\.html$/i.test(norm) ||
    /^package\.json$/i.test(norm) ||
    /^vite\.config\.[cm]?[jt]s$/i.test(norm)
  );
}

export function classifyFrontendParity({ headSha, deployedSha, state, changedFiles = [] }) {
  const upperState = String(state || "").toUpperCase();
  if (!upperState) {
    return { status: "unknown", icon: "⚪", label: "Sem dados de deploy", pendingFrontendFiles: [] };
  }
  if (["BUILDING", "INITIALIZING", "QUEUED"].includes(upperState)) {
    return { status: "building", icon: "🔄", label: `Deploy em andamento (${upperState})`, pendingFrontendFiles: [] };
  }
  if (["ERROR", "CANCELED", "FAILED"].includes(upperState)) {
    return { status: "error", icon: "🔴", label: `Falha no deploy (${upperState})`, pendingFrontendFiles: [] };
  }
  if (upperState === "READY") {
    if (headSha && deployedSha && headSha.startsWith(deployedSha.slice(0, 7))) {
      return { status: "in_sync", icon: "🟢", label: "Em produção (HEAD publicado)", pendingFrontendFiles: [] };
    }
    const pendingFrontendFiles = changedFiles.filter(isFrontendPath);
    if (deployedSha && pendingFrontendFiles.length === 0) {
      return {
        status: "in_sync",
        icon: "🟢",
        label: "Em produção (commits pós-deploy sem mudança de frontend)",
        pendingFrontendFiles: [],
      };
    }
    return {
      status: "pending_deploy",
      icon: "🟡",
      label: `Só no GitHub (${pendingFrontendFiles.length || "novos"} arquivo(s) de frontend após último deploy)`,
      pendingFrontendFiles,
    };
  }
  return { status: "unknown", icon: "⚪", label: `Estado ${upperState}`, pendingFrontendFiles: [] };
}

export function classifyCiRun({ headSha, run, changedFiles = [] }) {
  if (!run) return { status: "unknown", icon: "⚪", label: "Sem execução registrada" };
  if (run.status !== "completed") {
    return { status: "running", icon: "🔄", label: `Em execução (${run.status})` };
  }
  if (run.conclusion !== "success") {
    return { status: "error", icon: "🔴", label: `Falhou (${run.conclusion})` };
  }
  if (headSha && run.headSha && headSha.startsWith(run.headSha.slice(0, 7))) {
    return { status: "in_sync", icon: "🟢", label: "Concluído no HEAD" };
  }
  const pendingFrontend = changedFiles.filter(isFrontendPath);
  if (run.headSha && pendingFrontend.length === 0) {
    return { status: "in_sync", icon: "🟢", label: "Atualizado (sem mudanças de frontend pós-run)" };
  }
  return { status: "pending_deploy", icon: "🟡", label: `Último run em ${String(run.headSha || "").slice(0, 7)}` };
}

function normalizeMigrationName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function parseMigrationVersionMs(version) {
  const m = String(version || "").match(/^(\d{4})(\d{2})(\d{2})/);
  if (!m) return 0;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function classifySupabaseParity({
  localMigrations = [],
  remoteMigrations = [],
  remoteVersions = [],
  localFunctions = [],
  remoteFunctions = [],
  nowMs = Date.now(),
}) {
  const normalizedRemoteMigs =
    remoteMigrations.length > 0
      ? remoteMigrations
      : remoteVersions.map((v) => ({ version: String(v), name: "" }));

  const remoteVerSet = new Set(normalizedRemoteMigs.map((m) => String(m.version || "")).filter(Boolean));
  const remoteNameSet = new Set(
    normalizedRemoteMigs.map((m) => normalizeMigrationName(m.name)).filter(Boolean)
  );

  const recentCutoffMs = nowMs - RECENT_MIGRATION_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const unappliedAll = localMigrations.filter((m) => {
    const hasVer = m.version && remoteVerSet.has(String(m.version));
    const hasName = m.name && remoteNameSet.has(normalizeMigrationName(m.name));
    return !hasVer && !hasName;
  });
  const unappliedMigrations = unappliedAll.filter(
    (m) => parseMigrationVersionMs(m.version) >= recentCutoffMs
  );
  const unappliedLegacyCount = unappliedAll.length - unappliedMigrations.length;

  const remoteFnBySlug = new Map(remoteFunctions.map((f) => [f.slug, f]));
  const staleFunctions = [];
  const undeployedFunctions = [];

  for (const lf of localFunctions) {
    const rf = remoteFnBySlug.get(lf.slug);
    if (!rf) {
      undeployedFunctions.push(lf);
      continue;
    }
    const remoteMs = Number(rf.updatedAtMs) || 0;
    const localMs = Number(lf.lastCommitAtMs) || 0;
    if (localMs > remoteMs + POST_DEPLOY_COMMIT_GRACE_MS) {
      staleFunctions.push({
        slug: lf.slug,
        deployedVersion: rf.version,
        deployedAt: rf.updatedAt,
        lastCommitSha: lf.lastCommitSha,
        lastCommitAt: lf.lastCommitAt,
        lastCommitSubject: lf.lastCommitSubject,
      });
    }
  }

  const activeCount = remoteFunctions.filter((f) => String(f.status || "").toUpperCase() === "ACTIVE").length;

  if (remoteFunctions.length === 0 && normalizedRemoteMigs.length === 0) {
    return {
      status: "unknown",
      icon: "⚪",
      label: "Sem acesso à API Supabase (verifique SUPABASE_ACCESS_TOKEN)",
      activeCount: 0,
      unappliedMigrations: [],
      unappliedLegacyCount: 0,
      undeployedFunctions,
      staleFunctions,
    };
  }

  if (unappliedMigrations.length > 0) {
    return {
      status: "pending_backend",
      icon: "🔴",
      label: `${activeCount} ativa(s) · ${unappliedMigrations.length} migration(s) recente(s) sem registro remoto`,
      activeCount,
      unappliedMigrations,
      unappliedLegacyCount,
      undeployedFunctions,
      staleFunctions,
    };
  }

  if (staleFunctions.length > 0) {
    return {
      status: "review_functions",
      icon: "🟡",
      label: `${activeCount} ativa(s) · ${staleFunctions.length} função(ões) com commit >2h após deploy`,
      activeCount,
      unappliedMigrations: [],
      unappliedLegacyCount,
      undeployedFunctions,
      staleFunctions,
    };
  }

  return {
    status: "in_sync",
    icon: "🟢",
    label: `${activeCount} Edge Function(s) ativa(s) · migrations recentes sincronizadas`,
    activeCount,
    unappliedMigrations: [],
    unappliedLegacyCount,
    undeployedFunctions,
    staleFunctions: [],
  };
}

export function readVercelProjectConfig(dir) {
  const data = safeReadJson(join(dir, ".vercel", "project.json"));
  if (!data?.projectId) return null;
  return {
    projectId: String(data.projectId),
    orgId: data.orgId ? String(data.orgId) : null,
    projectName: data.projectName ? String(data.projectName) : null,
  };
}

export function readSupabaseProjectRef(root = process.cwd()) {
  if (process.env.SUPABASE_PROJECT_REF?.trim()) return process.env.SUPABASE_PROJECT_REF.trim();
  const tempRef = join(root, "supabase", ".temp", "project-ref");
  if (existsSync(tempRef)) {
    const raw = readFileSync(tempRef, "utf8").trim();
    if (/^[a-z0-9]{10,40}$/i.test(raw)) return raw;
  }
  const envFile = join(root, ".env");
  if (existsSync(envFile)) {
    const raw = readFileSync(envFile, "utf8");
    const m = raw.match(/^VITE_SUPABASE_URL=https:\/\/([a-z0-9]+)\.supabase\.co/m);
    if (m?.[1]) return m[1];
  }
  return null;
}

async function fetchJsonWithTimeout(url, headers = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HTTP_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) return { ok: false, status: res.status, data: null };
    const data = await res.json();
    return { ok: true, status: res.status, data };
  } catch (error) {
    return { ok: false, status: 0, error: error instanceof Error ? error.message : String(error), data: null };
  } finally {
    clearTimeout(timer);
  }
}

async function collectVercelDeployment(cwd, label) {
  const head = readGitHead(cwd);
  const cfg = readVercelProjectConfig(cwd);
  const token = process.env.VERCEL_TOKEN?.trim();
  if (!cfg || !token) {
    return {
      label,
      projectName: cfg?.projectName ?? null,
      headSha: head?.shortSha ?? null,
      deployedSha: null,
      state: null,
      createdAt: null,
      parity: classifyFrontendParity({ headSha: head?.sha, deployedSha: null, state: null }),
      note: !cfg ? ".vercel/project.json ausente" : "VERCEL_TOKEN ausente",
    };
  }
  const params = new URLSearchParams({ projectId: cfg.projectId, target: "production", limit: "3" });
  if (cfg.orgId) params.set("teamId", cfg.orgId);
  const res = await fetchJsonWithTimeout(`https://api.vercel.com/v6/deployments?${params.toString()}`, {
    Authorization: `Bearer ${token}`,
  });
  const latest = Array.isArray(res.data?.deployments) ? res.data.deployments[0] : null;
  if (!res.ok || !latest) {
    return {
      label,
      projectName: cfg.projectName,
      headSha: head?.shortSha ?? null,
      deployedSha: null,
      state: null,
      createdAt: null,
      parity: classifyFrontendParity({ headSha: head?.sha, deployedSha: null, state: null }),
      note: res.error || `HTTP ${res.status}`,
    };
  }
  const deployedSha = latest.meta?.githubCommitSha || latest.meta?.gitCommitSha || null;
  const changedFiles = deployedSha && head?.sha ? listGitChangedFilesBetween(cwd, deployedSha, head.sha) : [];
  const parity = classifyFrontendParity({
    headSha: head?.sha,
    deployedSha,
    state: latest.readyState || latest.state,
    changedFiles,
  });
  const createdMs = Number(latest.createdAt || latest.created) || null;
  const readyMs = Number(latest.ready) || null;
  return {
    label,
    projectName: cfg.projectName || latest.name || null,
    headSha: head?.shortSha ?? null,
    deployedSha: deployedSha ? String(deployedSha).slice(0, 7) : null,
    state: latest.readyState || latest.state || null,
    createdAt: createdMs ? new Date(createdMs).toISOString() : null,
    durationSec: createdMs && readyMs && readyMs >= createdMs ? Math.round((readyMs - createdMs) / 1000) : null,
    parity,
  };
}

function collectGitHubWorkflows(root, headSha) {
  const res = spawnSync(
    "gh",
    [
      "run",
      "list",
      "--limit",
      "15",
      "--json",
      "databaseId,workflowName,status,conclusion,headSha,createdAt,updatedAt",
    ],
    { cwd: root, encoding: "utf8", timeout: HTTP_TIMEOUT_MS, windowsHide: true }
  );
  if (res.error || res.status !== 0) {
    return {
      available: false,
      pages: { run: null, parity: classifyCiRun({ headSha, run: null }) },
      gateCi: { run: null, parity: classifyCiRun({ headSha, run: null }) },
    };
  }
  let runs = [];
  try {
    runs = JSON.parse(res.stdout || "[]");
  } catch {
    runs = [];
  }
  const pick = (namePattern) => {
    const found = runs.find((r) => namePattern.test(String(r.workflowName || "")));
    if (!found) return { run: null, parity: classifyCiRun({ headSha, run: null }) };
    const changedFiles = found.headSha && headSha ? listGitChangedFilesBetween(root, found.headSha, headSha) : [];
    const normalized = {
      id: found.databaseId,
      workflowName: found.workflowName,
      status: found.status,
      conclusion: found.conclusion,
      headSha: String(found.headSha || "").slice(0, 7),
      updatedAt: found.updatedAt || found.createdAt || null,
    };
    return {
      run: normalized,
      parity: classifyCiRun({ headSha, run: { ...normalized, headSha: found.headSha }, changedFiles }),
    };
  };
  return {
    available: true,
    pages: pick(/GitHub Pages/i),
    gateCi: pick(/Deterministic Gate/i),
  };
}

function scanLocalMigrations(root) {
  const dir = join(root, "supabase", "migrations");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .map((file) => {
      const m = file.match(/^(\d{8,14})_(.+)\.sql$/);
      return m ? { version: m[1], name: m[2], file } : null;
    })
    .filter(Boolean);
}

function scanLocalEdgeFunctions(root) {
  const dir = join(root, "supabase", "functions");
  if (!existsSync(dir)) return [];
  const entries = readdirSync(dir, { withFileTypes: true });
  const list = [];
  for (const e of entries) {
    if (!e.isDirectory() || e.name.startsWith("_") || e.name.startsWith(".")) continue;
    const slug = e.name;
    const raw = gitRun(root, ["log", "-1", "--format=%at|%h|%s", "--", `supabase/functions/${slug}`]);
    const [ctStr, sha = "", ...subjParts] = raw.split("|");
    const lastCommitAtMs = Number(ctStr) ? Number(ctStr) * 1000 : 0;
    list.push({
      slug,
      lastCommitAtMs,
      lastCommitAt: lastCommitAtMs ? new Date(lastCommitAtMs).toISOString() : null,
      lastCommitSha: sha || null,
      lastCommitSubject: subjParts.join("|") || null,
    });
  }
  return list;
}

async function collectSupabaseProduction(root) {
  const projectRef = readSupabaseProjectRef(root);
  const token = process.env.SUPABASE_ACCESS_TOKEN?.trim();
  const localMigrations = scanLocalMigrations(root);
  const localFunctions = scanLocalEdgeFunctions(root);

  if (!projectRef || !token) {
    return {
      projectRef,
      parity: classifySupabaseParity({ localMigrations, remoteVersions: [], localFunctions, remoteFunctions: [] }),
      note: !projectRef ? "project-ref não detectado" : "SUPABASE_ACCESS_TOKEN ausente",
    };
  }

  const headers = { Authorization: `Bearer ${token}` };
  const [fnRes, migRes] = await Promise.all([
    fetchJsonWithTimeout(`https://api.supabase.com/v1/projects/${projectRef}/functions`, headers),
    fetchJsonWithTimeout(`https://api.supabase.com/v1/projects/${projectRef}/database/migrations`, headers),
  ]);

  const remoteFunctions = Array.isArray(fnRes.data)
    ? fnRes.data.map((f) => ({
        slug: String(f.slug || f.name || ""),
        status: String(f.status || ""),
        version: Number(f.version) || 0,
        updatedAtMs: Number(f.updated_at) || 0,
        updatedAt: Number(f.updated_at) ? new Date(Number(f.updated_at)).toISOString() : null,
      }))
    : [];

  const remoteMigrations = Array.isArray(migRes.data)
    ? migRes.data
        .map((m) => ({
          version: String(m.version || ""),
          name: String(m.name || ""),
        }))
        .filter((m) => m.version || m.name)
    : [];

  const parity = classifySupabaseParity({
    localMigrations,
    remoteMigrations,
    localFunctions,
    remoteFunctions,
  });

  return {
    projectRef,
    remoteFunctionsCount: remoteFunctions.length,
    remoteMigrationsCount: remoteMigrations.length,
    parity,
  };
}

function readDesktopCoreLock(root) {
  const lock = safeReadJson(join(root, "desktop-ui", "vendor", "rvm-core", "CORE_LOCK.json"));
  if (!lock?.sourceCommitSha) return null;
  const rootHead = readGitHead(root);
  const lockedSha = String(lock.sourceCommitSha);
  const changed = rootHead?.sha ? listGitChangedFilesBetween(root, lockedSha, rootHead.sha) : [];
  const coreChanged = changed.filter(
    (f) => f.startsWith("src/core/") || f.startsWith("src/contracts/") || f === "src/types.ts"
  );
  return {
    sourceCommitSha: lockedSha.slice(0, 7),
    fileCount: Number(lock.fileCount) || 0,
    coreDriftFiles: coreChanged,
    inSync: coreChanged.length === 0,
  };
}

export async function collectDeploySnapshot(root = process.cwd(), options = {}) {
  const force = Boolean(options.force);
  const offline = Boolean(options.offline);
  const desktopDir = join(root, "desktop-ui");
  const rootHead = readGitHead(root);
  const desktopHead = readGitHead(desktopDir);

  const cached = readCachedDeploySnapshot(root);
  if (offline) return cached;

  if (!force && cached?.capturedAt) {
    const ageMs = Date.now() - Date.parse(cached.capturedAt);
    const sameRootHead = cached.git?.root?.sha === rootHead?.sha;
    const sameDeskHead = cached.git?.desktopUi?.sha === desktopHead?.sha;
    if (ageMs >= 0 && ageMs < DEPLOY_CACHE_TTL_MS && sameRootHead && sameDeskHead) {
      return { ...cached, fromCache: true };
    }
  }

  const [vercelMain, vercelDesktop, supabase] = await Promise.all([
    collectVercelDeployment(root, "UI 1/2/3 (rvm-designacoes-antigravity)"),
    collectVercelDeployment(desktopDir, "UI 4 (rvm-desktop-ui)"),
    collectSupabaseProduction(root),
  ]);

  const github = collectGitHubWorkflows(root, rootHead?.sha);
  const desktopCoreLock = readDesktopCoreLock(root);

  const snapshot = {
    schemaVersion: 1,
    capturedAt: new Date().toISOString(),
    fromCache: false,
    git: {
      root: rootHead,
      desktopUi: desktopHead,
    },
    desktopCoreLock,
    vercel: {
      main: vercelMain,
      desktopUi: vercelDesktop,
    },
    github,
    supabase,
  };

  writeDeploySnapshot(root, snapshot);
  return snapshot;
}

function formatAgePt(iso) {
  if (!iso) return "—";
  const diffSec = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const min = Math.round(diffSec / 60);
  if (min < 60) return `${min}m`;
  const hrs = Math.round(min / 60);
  if (hrs < 48) return `${hrs}h`;
  return `${Math.round(hrs / 24)}d`;
}

export function formatDeploySummaryLines(snapshot) {
  if (!snapshot) {
    return ["Produção (Graphify): sem snapshot local (rode npm run graphify:deploy)."];
  }
  const lines = [];
  const age = formatAgePt(snapshot.capturedAt);
  const cacheTag = snapshot.fromCache ? " · cache" : "";
  lines.push(
    `Produção (Graphify · há ${age}${cacheTag} · HEAD ${snapshot.git?.root?.shortSha || "—"})`
  );

  const vm = snapshot.vercel?.main;
  if (vm) {
    lines.push(
      `  ${vm.parity?.icon || "⚪"} Vercel UI 1/2/3: ${vm.parity?.label || "—"}` +
        (vm.deployedSha ? ` [deploy ${vm.deployedSha} · há ${formatAgePt(vm.createdAt)}]` : "")
    );
  }

  const vd = snapshot.vercel?.desktopUi;
  if (vd) {
    const lockNote = snapshot.desktopCoreLock
      ? snapshot.desktopCoreLock.inSync
        ? " · @rvm/core OK"
        : ` · @rvm/core drift (${snapshot.desktopCoreLock.coreDriftFiles.length})`
      : "";
    lines.push(
      `  ${vd.parity?.icon || "⚪"} Vercel UI 4: ${vd.parity?.label || "—"}` +
        (vd.deployedSha ? ` [deploy ${vd.deployedSha} · há ${formatAgePt(vd.createdAt)}]` : "") +
        lockNote
    );
  }

  const gp = snapshot.github?.pages;
  const gci = snapshot.github?.gateCi;
  if (gp || gci) {
    lines.push(
      `  ${gp?.parity?.icon || "⚪"} GitHub Pages: ${gp?.parity?.label || "—"}` +
        (gp?.run?.headSha ? ` [${gp.run.headSha}]` : "") +
        ` | ${gci?.parity?.icon || "⚪"} Gate CI: ${gci?.parity?.label || "—"}`
    );
  }

  const sb = snapshot.supabase;
  if (sb) {
    lines.push(`  ${sb.parity?.icon || "⚪"} Supabase (${sb.projectRef || "—"}): ${sb.parity?.label || "—"}`);
    if (sb.parity?.unappliedMigrations?.length) {
      const shown = sb.parity.unappliedMigrations.slice(0, 4).map((m) => m.file);
      const extra = sb.parity.unappliedMigrations.length - shown.length;
      lines.push(
        `     ↳ Migrations recentes sem match remoto: ${shown.join(", ")}${extra > 0 ? ` (+${extra})` : ""}`
      );
    }
    if (sb.parity?.staleFunctions?.length) {
      for (const sf of sb.parity.staleFunctions.slice(0, 4)) {
        lines.push(
          `     ↳ Função pós-deploy: ${sf.slug} (v${sf.deployedVersion} vs ${sf.lastCommitSha}: ${sf.lastCommitSubject})`
        );
      }
      if (sb.parity.staleFunctions.length > 4) {
        lines.push(`     ↳ (+${sb.parity.staleFunctions.length - 4} outra(s) função(ões) pós-deploy)`);
      }
    }
    if (sb.parity?.undeployedFunctions?.length) {
      lines.push(
        `     ↳ Funções só locais (piloto/teste): ${sb.parity.undeployedFunctions.map((f) => f.slug).join(", ")}`
      );
    }
  }

  return lines;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = new Set(process.argv.slice(2));
  const force = args.has("--force") || args.has("--refresh");
  const offline = args.has("--offline");
  const asJson = args.has("--json");

  collectDeploySnapshot(process.cwd(), { force, offline })
    .then((snapshot) => {
      if (asJson) {
        console.log(JSON.stringify(snapshot, null, 2));
      } else {
        for (const line of formatDeploySummaryLines(snapshot)) {
          console.log(line);
        }
      }
    })
    .catch((err) => {
      console.error("Falha ao consultar estado de produção:", err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    });
}
