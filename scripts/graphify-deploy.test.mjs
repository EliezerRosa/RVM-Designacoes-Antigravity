import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  classifyCiRun,
  classifyFrontendParity,
  classifySupabaseParity,
  formatDeploySummaryLines,
  isFrontendPath,
} from "./graphify-deploy.mjs";

describe("graphify-deploy (índice auxiliar local de produção)", () => {
  it("distingue arquivos de frontend de documentação e testes", () => {
    assert.equal(isFrontendPath("src/features/mobile/ui/ActionRunnerSheet.tsx"), true);
    assert.equal(isFrontendPath("conversa.html"), true);
    assert.equal(isFrontendPath("vendor/rvm-core/types.ts"), true);
    assert.equal(isFrontendPath("_ESTADO-ATUAL.md"), false);
    assert.equal(isFrontendPath("src/features/conversa/core/quickSuggestions.test.ts"), false);
    assert.equal(isFrontendPath("supabase/functions/cron-whatsapp-reminders/index.ts"), false);
  });

  it("classifica paridade Vercel entre HEAD, deploy READY, docs-only e drift de frontend", () => {
    const exact = classifyFrontendParity({
      headSha: "7ef9e21abc",
      deployedSha: "7ef9e21abc",
      state: "READY",
    });
    assert.equal(exact.status, "in_sync");

    const docsOnly = classifyFrontendParity({
      headSha: "aaaa111",
      deployedSha: "7ef9e21",
      state: "READY",
      changedFiles: ["_ESTADO-ATUAL.md", "memories/repo/_ESTADO-ATUAL.md"],
    });
    assert.equal(docsOnly.status, "in_sync");

    const pending = classifyFrontendParity({
      headSha: "bbbb222",
      deployedSha: "7ef9e21",
      state: "READY",
      changedFiles: ["src/features/mobile/ui/MobileApp.tsx", "_ESTADO-ATUAL.md"],
    });
    assert.equal(pending.status, "pending_deploy");
    assert.deepEqual(pending.pendingFrontendFiles, ["src/features/mobile/ui/MobileApp.tsx"]);

    const building = classifyFrontendParity({
      headSha: "bbbb222",
      deployedSha: "7ef9e21",
      state: "BUILDING",
    });
    assert.equal(building.status, "building");

    const failed = classifyFrontendParity({
      headSha: "bbbb222",
      deployedSha: "7ef9e21",
      state: "ERROR",
    });
    assert.equal(failed.status, "error");
  });

  it("classifica GitHub Actions Pages e Gate CI", () => {
    const ok = classifyCiRun({
      headSha: "7ef9e21abc",
      run: { status: "completed", conclusion: "success", headSha: "7ef9e21abc" },
    });
    assert.equal(ok.status, "in_sync");

    const fail = classifyCiRun({
      headSha: "7ef9e21abc",
      run: { status: "completed", conclusion: "failure", headSha: "7ef9e21abc" },
    });
    assert.equal(fail.status, "error");
  });

  it("classifica Supabase casando migrations por nome (MCP), tolerando janela 2h de commit pós-deploy e detectando pendências recentes", () => {
    const nowMs = Date.UTC(2026, 11, 21, 13, 0, 0);

    // Migration aplicada via MCP tem timestamp servidor diferente mas mesmo nome normalizado
    const syncedByName = classifySupabaseParity({
      nowMs,
      localMigrations: [
        { version: "20261220180000", name: "audit_publisher_privilege_impact_trigger", file: "20261220180000_audit_publisher_privilege_impact_trigger.sql" },
      ],
      remoteMigrations: [
        { version: "20261220203456", name: "audit_publisher_privilege_impact_trigger" },
      ],
      localFunctions: [
        // Commit feito 20 min depois do deploy (mesma sessão): deve ser considerado sincronizado
        { slug: "cron-alert-notifications", lastCommitAtMs: 1_797_717_729_978 + 20 * 60_000, lastCommitSha: "aaa1111" },
      ],
      remoteFunctions: [
        { slug: "cron-alert-notifications", status: "ACTIVE", version: 6, updatedAtMs: 1_797_717_729_978 },
      ],
    });
    assert.equal(syncedByName.status, "in_sync");
    assert.equal(syncedByName.activeCount, 1);

    // Commit feito >2h depois do deploy deve acionar revisão
    const staleFn = classifySupabaseParity({
      nowMs,
      localMigrations: [{ version: "20261220180000", name: "trigger", file: "20261220180000_trigger.sql" }],
      remoteMigrations: [{ version: "20261220180000", name: "trigger" }],
      localFunctions: [
        {
          slug: "cron-whatsapp-reminders",
          lastCommitAtMs: 1_797_717_722_241 + 3 * 60 * 60_000,
          lastCommitSha: "effe293",
          lastCommitSubject: "chore(hygiene): limpa TODO obsoleto",
        },
      ],
      remoteFunctions: [
        { slug: "cron-whatsapp-reminders", status: "ACTIVE", version: 59, updatedAtMs: 1_797_717_722_241 },
      ],
    });
    assert.equal(staleFn.status, "review_functions");
    assert.equal(staleFn.staleFunctions.length, 1);
    assert.equal(staleFn.staleFunctions[0].slug, "cron-whatsapp-reminders");

    // Migration recente não aplicada aciona alerta vermelho; legada (>14d) fica apenas em contagem auxiliar
    const pendingMig = classifySupabaseParity({
      nowMs,
      localMigrations: [
        { version: "20260901100000", name: "legacy_sql", file: "20260901100000_legacy_sql.sql" },
        { version: "20261220180000", name: "a", file: "20261220180000_a.sql" },
        { version: "20261221100000", name: "b", file: "20261221100000_b.sql" },
      ],
      remoteMigrations: [{ version: "20261220180000", name: "a" }],
      localFunctions: [],
      remoteFunctions: [],
    });
    assert.equal(pendingMig.status, "pending_backend");
    assert.equal(pendingMig.unappliedMigrations.length, 1);
    assert.equal(pendingMig.unappliedLegacyCount, 1);
  });

  it("gera resumo compacto legível para todas as IDEs e trata ausência de snapshot", () => {
    const empty = formatDeploySummaryLines(null);
    assert.match(empty[0], /npm run graphify:deploy/);

    const lines = formatDeploySummaryLines({
      capturedAt: new Date().toISOString(),
      fromCache: true,
      git: { root: { shortSha: "7ef9e21" } },
      desktopCoreLock: { inSync: true, coreDriftFiles: [] },
      vercel: {
        main: { deployedSha: "7ef9e21", createdAt: new Date().toISOString(), parity: { icon: "🟢", label: "Em produção" } },
        desktopUi: { deployedSha: "b4e2c82", createdAt: new Date().toISOString(), parity: { icon: "🟢", label: "Em produção" } },
      },
      github: {
        pages: { run: { headSha: "7ef9e21" }, parity: { icon: "🟢", label: "Concluído no HEAD" } },
        gateCi: { run: { headSha: "7ef9e21" }, parity: { icon: "🟢", label: "Concluído no HEAD" } },
      },
      supabase: {
        projectRef: "projref123",
        parity: { icon: "🟢", label: "14 Edge Function(s) ativa(s)", unappliedMigrations: [], staleFunctions: [] },
      },
    });
    assert.ok(lines.some((l) => l.includes("Vercel UI 1/2/3")));
    assert.ok(lines.some((l) => l.includes("@rvm/core OK")));
    assert.ok(lines.some((l) => l.includes("GitHub Pages")));
    assert.ok(lines.some((l) => l.includes("Supabase")));
  });
});
