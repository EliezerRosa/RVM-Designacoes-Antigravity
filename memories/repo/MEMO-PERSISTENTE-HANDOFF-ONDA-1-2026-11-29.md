# Memo Persistente de Handoff — RVM Designações (Pós-Onda 0 → Largada Onda 1)

> **Data/Hora**: 2026-11-29 16:40 (BRT)  
> **Responsável Epistêmico**: Eliezer Rosa  
> **Finalidade**: Permitir retomada imediata em **qualquer agente ou IDE** (Antigravity, VS Code, Cursor, Claude Code) sem perda de contexto, decisão ou critério de qualidade.

---

## 1. Posição Exata no Ciclo de Entregas

- **Repositório Público (`rvm-designacoes-unified`, `EliezerRosa/RVM-Designacoes-Antigravity`)**:
  - Branch: `main` sincronizada com `origin/main` (árvore 100% limpa).
  - Última entrega de código em produção: **`cacec96`** (**Onda 0 do Roadmap Mestre `v2`**) — `189/189` testes, `9/9` gate, `vite build` Exit 0, CI `Deterministic Gate & Verify CI (#46300174652)` e `Deploy to GitHub Pages (#46300174676)` ambos **`success`**.
  - Especificação canônica da UI 3 registrada em **`50092c2`**.
- **Supabase Produção (`pevstuyzlewvjidjkmea`, plano Free `500 MB`)**:
  - Todas as migrations até `20261129120000_o0_atomic_actions_and_ui_gates.sql` aplicadas e registradas em `supabase_migrations.schema_migrations`.
  - Catálogo `public.capability_catalog`: **`32` capabilities** (`7` técnicas sob trava dura SQL `V-6`, comprovada ao vivo rejeitando `governance.ui.desktop_suite` via `projection` com `ERRCODE 42501`).
  - Banco atual: **`227,90 MB / 500 MB`** — sendo `rm.submission_audit` (`88,36 MB`) + `public.audit_log` (`84,36 MB`) = **76% do espaço** (higiene definitiva já planejada na Onda 1).
- **Checkpoint Poderoso de Resgate (Pré-Roadmap `v2`)**:
  - Tag anotada `checkpoint-pre-roadmap-v2-2026-11-29` e branch permanente `rescue/pre-roadmap-v2-2026-11-29` publicadas em `origin` (sobre `6ee9243`).
  - Pacote offline completo (git bundles, schema SQL completo, JSON das 31 tabelas críticas, Edge Functions, `ROLLBACK-RUNBOOK.md`, `CHECKSUMS.sha256`) em `_backups-local/checkpoint-poderoso-pre-roadmap-v2-2026-11-29/` (gitignored).

---

## 2. Decisões Arquiteturais Invioláveis (`V-1…V-8`)

Fonte canônica: [`.agents/workflows/visao-arquitetural-rvm.intent.md`](../../.agents/workflows/visao-arquitetural-rvm.intent.md) e [`memories/regras-intencao.md`](../regras-intencao.md).

1. **Preservação Integral da UI 1 (`V-3`)**: `index.html` (`src/App.tsx`, `src/components/*`) e o motor de designações (`M-0…M-12`) permanecem **intactos** (Motor, Apostila, Agente, Eventos Especiais, pré-designação de NL, Mensageria Z-API e Crise).
2. **Portão Único de Micro-Funções Atômicas DAV (`V-7` — JÁ ENTREGUE na Onda 0)**:
   - Bounded context isolado em [`src/core/actions/`](../../src/core/actions/index.ts) (`16` ações fechadas, execução *fail-closed*, confirmação obrigatória, zero imports de UI 1/UI 2/motor legado).
   - Toda nova escrita de negócio passa exclusivamente por Micro-Funções DAV + RPCs transacionais `SECURITY DEFINER` com `public.assert_capability()`.
3. **Concessão em 2 Níveis para Todas as UIs (`V-6` + `V-7` — JÁ ENTREGUE na Onda 0)**:
   - **Nível 1 (Portão de Entrada por UI)**: `governance.ui.classic_rvm`, `governance.ui.conversa`, `governance.ui.mobile`, `governance.ui.desktop_suite` — concessão **exclusiva do Administrador Técnico** (trava dura SQL `V-6`, jamais concedida por papel congregacional ou integração externa).
   - **Nível 2 (Interno)**: capabilities de domínio + escopo filtram abas, pastas, ícones, intenções e ações via `visibilityResolver.ts`.
4. **UI 2 (`Conversa RVM`)**: já plugada ao Portão DAV (`directoryPort.ts`, `checkConversaUiAccess()`, intenções `governance-list-ui-access`, `governance-set-ui-access`, `directory-set-field-group` em L0 `$0` + fluxo preview/confirmação).
5. **UI 3 (`Celular Android` — `V-5`, Especificação Ratificada)**:
   - Documento canônico completo: [`memories/repo/especificacao-ui3-android-launcher-json.md`](./especificacao-ui3-android-launcher-json.md).
   - **Motor UIX reutilizável dirigido por input JSON (`AndroidLauncherManifest` v1.0)** fiel à tela inicial do Android:
     - Barra superior de busca/voz;
     - Grade multi-páginas (`5×6`) com **pastas translúcidas com miniatura `2×2`** contendo **micro-funções DAV executáveis**, **apps soltos** e **widget central configurável de agenda/próximas designações com botão `+`**;
     - **Dock inferior fixo** (`4–5` slots);
     - **Dinâmica completa Android (touch + mouse/ponteiro)**: *long-press*, arrastar no grid e no dock, **arrastar app sobre app para criar nova pasta**, inserir app em pasta existente, abrir pasta com **renomeação inline** e **reordenação interna**, retirar app arrastando para fora da pasta (com dissolução automática), alternar/criar páginas nas bordas e exportar/importar/resetar o JSON;
     - **Reconciliação *fail-closed*** contra `getVisibleActionsForShell(actor, 'mobile')` (revogou capability → ícone some automaticamente; ganhou capability → encaixa sem destruir o layout do usuário).
6. **UI 4 (`Console Desktop Modular` — `V-8`, Onda 5)**:
   - Operará em repositório privado isolado (*thin shell* sobre o mesmo Supabase + `src/core/` pinado, impacto zero no RVM atual).
7. **Regras de Isolamento & Governança**:
   - **Zero** referência a sistemas externos proprietários e **zero PII** (nomes/telefones/e-mails reais ou prints pessoais) no repositório público.
   - **Zero `any` / `@ts-ignore`** em `src/` (validado por `scripts/deterministic-gate.mjs --worktree`).
   - Sempre manter paridade SHA-256 exata entre `_ESTADO-ATUAL.md` e `memories/repo/_ESTADO-ATUAL.md`.
   - Antes de qualquer comando destrutivo SQL (`TRUNCATE`, `DELETE` amplo, `DROP`, `VACUUM FULL`), confirmar autorização explícita do Eliezer + backup frio prévio.

---

## 3. Escopo Exato da Próxima Execução — Onda 1 (Aguardando "Largada" do Eliezer)

A Onda 1 está dividida em 3 blocos coesos (podendo ser executados juntos ou iniciando pelo bloco que Eliezer escolher):

### Bloco 1A — Higiene FinOps Definitiva do Banco Supabase (`~228 MB → ~70–85 MB`)
1. Corrigir causa-raiz do trigger de `rm.submission_audit` (`88,36 MB`) para gravar apenas em mudança real (ignorando re-imports idênticos).
2. Endurecer `audit_trigger_fn()` em `public.audit_log` (`84,36 MB`) contra updates *no-op*.
3. Criar política de retenção automática (180 dias em `audit_log`, limpeza de `raw_payload` > 90 dias em `zapi_smart_interactions` preservando resumo).
4. **Com autorização expressa + backup frio prévio em `_backups-local/`**: expurgar excesso histórico redundante e rodar `VACUUM FULL` nas tabelas higienizadas, liberando `> 400 MB` na cota Free (`500 MB`).

### Bloco 1B — Secretaria Completa (`M4` + Bloco 1) via Portão DAV
1. **Migrations aditivas (zero quebra na UI 1 e em `rm.*`)**:
   - `publisher_absences` (intervalos `[start, end]`, `pw_only`, espelho retrocompatível em `publishers.data.availability.exceptionDates`);
   - `emergency_contacts`, `family_delegations`, `notification_areas`, `notification_recipients`, `tags`, `publisher_tags`;
   - `attendance_groups`, `attendance_records`, `attendance_months` (**S-88**);
   - `month_closures`, `form_instances` e unificação aditiva `rm.publishers → public.publishers`.
2. **Micro-Funções Atômicas DAV (`src/core/secretariat/` + registro em `src/core/actions/`)**:
   - `absence.{create,update,delete}`
   - `attendance.recordMeeting`
   - `report.{submitS4,closeMonth,listMissing,remindMissing}`
   - `directory.{upsertEmergencyContact,setDelegation,setNotificationArea}`
   - `form.renderOfficial` (`S-4`, `S-1`, `S-21`, `S-10`, `S-88`)
3. **Plugue na UI 2 (`Conversa RVM`)**: intenções L0 + cards de preview/confirmação.

### Bloco 1C — UI 3 (`Celular Android` — `mobile.html`) com UIX Launcher Android Dirigida por JSON
1. **Base oficial homologada para portagem**: repositório privado `https://github.com/EliezerRosa/clone-android-ui` (aproveitar apenas os ~12 arquivos puros em `src/lib/launcher/*` e `src/components/launcher/*`; **descartar integralmente** o boilerplate `TanStack Start`/`Nitro`/`better-auth`/`pglite`/`.grok/`/`attachments/`/`screenshots/`/`default-config.ts`/`MessagesApp`/`Calculator`).
2. Construir o motor UIX reutilizável `src/features/mobile/launcher/` conforme [`especificacao-ui3-android-launcher-json.md`](./especificacao-ui3-android-launcher-json.md) (§1–§7):
   - Sanitização LGPD 100% (layout padrão RVM sem dados pessoais);
   - Schema & validação de `AndroidLauncherManifest` v1.0 com `actionId: AtomicActionId` substituindo `url`/`builtin`;
   - Reconciliador *fail-closed* `reconcileLauncherManifestWithCapabilities()`;
   - Tela inicial Android em CSS isolado (`src/features/mobile/mobile.css`, sem Tailwind nem `eslint-disable`/`any`), widget central conectado às designações/ausências reais com `+`, painel `Entrada JSON` restrito ao Admin Técnico;
   - *Bottom sheet* / janela de execução de micro-função DAV (preview + confirmação explícita).
3. Novo entrypoint Vite `mobile.html` (SPA estática pura, `$0` na Vercel Hobby, `0` novas Serverless Functions), protegido por `governance.ui.mobile`.
4. Testes unitários do motor JSON/reconciliação/operações de pasta + `npm run test:gate` + `npm test` + `npm run build` + `deterministic-gate.mjs --worktree`.

---

## 4. Checklist Rápido de Retomada para o Próximo Agente/IDE

1. Ler `_ESTADO-ATUAL.md` (cabeçalho + `§43.37`–`§43.38`), este memo e (se disponível localmente) `docs-local/MEMO-PERSISTENTE-LOCAL-ONDA-1-2026-11-29.md`.
2. Confirmar árvore limpa (`git status --short`) e alinhamento com `origin/main`.
3. Perguntar ao Eliezer se deseja iniciar a **Onda 1 completa** (`1A → 1B → 1C`) ou começar por um bloco específico (ex.: protótipo funcional da **UIX Launcher Android JSON `1C`** ou **Higiene FinOps `1A`** primeiro).
4. Manter o protocolo obrigatório ao fim de cada bloco: testes verdes → build verde → `deterministic-gate --worktree` (`[GATE-OK]`) → espelho `_ESTADO-ATUAL.md` (SHA-256 idêntico) → commit + push.
