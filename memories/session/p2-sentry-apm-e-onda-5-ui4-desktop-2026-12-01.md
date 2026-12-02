# Sessão: Fechamento de P2 (Sentry/APM) e Entrega da Onda 5 — UI 4 Console Desktop Modular (2026-12-01)

> **Data**: 2026-12-01 (BRT)  
> **Escopo**: Execução autorizada em sequência dos dois itens restantes do backlog ativo — (1) ampliação da cobertura **Sentry/APM** com scrubber LGPD/zero-PII em todo o ecossistema RVM (`8502391`) e (2) entrega completa da **Onda 5 / UI 4 — Console Desktop Modular** em repositório privado próprio (`EliezerRosa/rvm-desktop-ui`, `f123a81`) com deploy independente na Vercel Hobby (`https://rvm-desktop-ui.vercel.app`).

---

## 1. P2 — Observabilidade Sentry / APM LGPD-Safe (`8502391`)

- **Scrubber LGPD / Zero-PII & Browser SDK (`src/observability/`)**:
  - Criados [`piiScrubber.ts`](../../src/observability/piiScrubber.ts), [`browserSentry.ts`](../../src/observability/browserSentry.ts), [`index.ts`](../../src/observability/index.ts) e suíte [`observability.test.ts`](../../src/observability/__tests__/observability.test.ts) (`4/4` testes).
  - Remove tokens de querystring, prefixos `rvm_prt_*`/`rvm_bot_*`/`sb_secret_*`, headers `Authorization`/cookies, e-mails e telefones brasileiros em eventos e breadcrumbs (`sendDefaultPii: false`, `tracesSampleRate: 0.1` no browser, *fail-open* se `VITE_SENTRY_DSN` ausente).
  - Instrumentadas as 3 SPAs públicas (`src/main.tsx` → `ui1-classic`, `src/features/conversa/main.tsx` → `ui2-conversa`, `src/features/mobile/main.tsx` → `ui3-mobile`) e [`ErrorBoundary.tsx`](../../src/components/ErrorBoundary.tsx).
- **Bots Node / GitHub Actions (`scripts/lib/sentryNode.mjs`)**:
  - Módulo ESM unificado compatível com `.ts` e `.js`, lendo `process.env.SENTRY_DSN` (zero DSN hardcoded no código rastreado).
  - Instrumentados todos os 5 bots: `whatsapp-queue-consumer.ts`, `status-pdf-bot.ts`, `auto-reassign-bot.ts`, `headless-bot.js` e `s38-sync-bot.ts` (corrigindo também logs crus residuais de telefones/URL em `status-pdf-bot.ts:207`, `auto-reassign-bot.ts:103`, `whatsapp-queue-consumer.ts` e `headless-bot.js`).
  - Atualizados os 6 workflows (`.github/workflows/{whatsapp-queue-consumer,status-pdf-bot,headless-auto-reassign,headless-bot,s38-sync,deploy}.yml`) e modernizado `status-pdf-bot.yml` para `actions/checkout@v4`, `setup-node@v4` e Node 22.
- **Rotas API Vercel (`api/_sentryEdge.ts`)**:
  - Reporter leve de Sentry Envelope via Web Fetch (`0` novas funções HTTP na Vercel Hobby, timeout 1,5s *fail-open*) integrado em `api/chat.ts`, `api/conversa-nlu.ts`, `api/fetch-workbook.ts` e `api/save.js`.
- **Segredos & Verificação**:
  - `SENTRY_DSN` e `VITE_SENTRY_DSN` sincronizados no GitHub Secrets, Vercel (`production`/`preview`) e `.env.local` (gitignored); `HARDCODED_DSN_HITS=0`.
  - `test:gate` **9/9**, `npm test` **245/245**, `vite build` Exit 0, `[GATE-OK]`, CI `#46782998800` e Pages `#46782998837` ambos **`success`**.

---

## 2. P3 · Onda 5 — UI 4: Console Desktop Modular (`97b3d07` + `EliezerRosa/rvm-desktop-ui @ f123a81`)

- **Preparação no Repositório Público (`97b3d07`, Impacto Zero na UI 1 e Motor `M-0…M-12`)**:
  - Isolada a pasta aninhada `desktop-ui/` em `.gitignore` e `eslint.config.js` (mantendo os 3 únicos projetos ativos no disco `C:\`).
  - Adicionado barrel neutro [`src/core/index.ts`](../../src/core/index.ts) expondo os 7 bounded contexts de `src/core/` + `canonicalPublisherContract`.
  - **Correção real detectada durante tipagem estrita da UI 4**: corrigido o wrapper DAV em [`src/core/actions/lifecycleMessagingHandlers.ts`](../../src/core/actions/lifecycleMessagingHandlers.ts) para encapsular retornos de M3/M5 em `{ ok: true, data }` (com teste de regressão em `actions.test.ts`), e expostas as ações de governança técnica no `actionRegistry.ts` para `desktop_suite` sob trava dura SQL V-6.
  - Verificação: `test:gate` **9/9**, build Exit 0, `[GATE-OK]`, CI `#46786255079` e Pages `#46786254931` ambos **`success`**.
- **Repositório Privado `EliezerRosa/rvm-desktop-ui` (`desktop-ui/`, commit `f123a81`)**:
  - Sincronização determinística de `@rvm/core` (`scripts/sync-rvm-core.mjs` + `vendor/rvm-core/CORE_LOCK.json` com SHA-256 de `46` arquivos pinados em `97b3d07` e checagem `--check` contra drift).
  - Autenticação Google compartilhada com Supabase `pevstuyzlewvjidjkmea` + resolução de `ActionActorContext` via `profiles` e RPC `get_my_effective_capabilities`.
  - **Concessão em 2 Níveis (`V-7`)**: Portão Nível 1 *fail-closed* exigindo `governance.ui.desktop_suite` + Nível 2 derivando dinamicamente os **9 módulos** (`home`, `publishers`, `midweek`, `weekend`, `support`, `reports`, `territories`, `messaging`, `governance`) e modal universal de confirmação humana para comandos DAV.
  - Observabilidade Sentry LGPD-safe ativa desde o dia 0 (`ui4-desktop`).
  - Verificação: `verify:core` OK, `npm test` **4/4** (V-6/V-7/V-8 + fronteira zero escrita direta em tabela), `tsc --noEmit && vite build` Exit 0 (`0` Serverless Functions), CI Linux `#46786366339` **`success`**.
- **Deploy Independente em Produção (Vercel Hobby · `$0`)**:
  - Projeto `rvm-desktop-ui` (`prj_BLSr3sWOzqqi7V4gW7BX01exlQhk`), deploy `dpl_9BtvGzDqrNwgVjgrfCZ8WcNNxkCx` **`READY`** em `https://rvm-desktop-ui.vercel.app` (`HTTP 200`, `VITE_SENTRY_DSN` configurado).
  - `uri_allow_list` do Supabase Auth atualizado para autorizar OAuth Google em `https://rvm-desktop-ui.vercel.app` e `https://rvm-desktop-ui.vercel.app/**` (preservando integralmente `https://rvm-designacoes-antigravity.vercel.app`).
