# Sessão — Onda 0 do Roadmap Mestre `v2`: Portão DAV (`src/core/actions/`), Concessão em 2 Níveis (`governance.ui.*`) & Integração na UI 2 (2026-11-29)

> **Data**: 2026-11-29 (BRT)  
> **Escopo**: Execução integral da **Onda 0** do Roadmap Mestre `v2` (autorizada por Eliezer em 2026-11-29), mantendo **impacto zero** na UI 1 (`index.html`, `src/App.tsx`, `src/components/*`) e no motor de designações (`M-0…M-12`).  
> **Checkpoint Pré-Alteração**: Tag `checkpoint-pre-roadmap-v2-2026-11-29` e branch `rescue/pre-roadmap-v2-2026-11-29` (sobre `6ee9243`).

---

## 1. Banco de Dados (Supabase Produção `pevstuyzlewvjidjkmea`)

- **Migration aditiva**: [`supabase/migrations/20261129120000_o0_atomic_actions_and_ui_gates.sql`](../../supabase/migrations/20261129120000_o0_atomic_actions_and_ui_gates.sql) aplicada ao vivo e registrada em `supabase_migrations.schema_migrations`.
- **Concessão em 2 Níveis (`V-7`)**:
  - Inseridas 4 capabilities técnicas de entrada de interface em `public.capability_catalog` (catálogo expandido de `28` → **`32` capabilities**, sendo **`7` técnicas** protegidas pela trava dura SQL `V-6`):
    - `governance.ui.classic_rvm` (UI 1 — Console Clássico RVM)
    - `governance.ui.conversa` (UI 2 — Conversa RVM)
    - `governance.ui.mobile` (UI 3 — Celular Android)
    - `governance.ui.desktop_suite` (UI 4 — Console Desktop Modular)
- **Helpers & RPCs Soberanas (`SECURITY DEFINER`)**:
  - `public.has_effective_capability(p_capability_key text) RETURNS boolean`
  - `public.assert_capability(p_capability_key text, p_action_id text, p_target_congregation_id text)` — lança `ERRCODE 42501` se ausente.
  - `public.governance_set_ui_access(p_publisher_id text, p_ui_capability text, p_grant boolean)` — restrita a `public.is_admin()`, gravando exclusivamente com `source = 'manual_technical_admin'` e trilha de auditoria.
  - `public.governance_list_ui_access()` — listagem auditável das concessões de entrada de UI (Admin Técnico).
- **Prova ao Vivo da Trava Dura SQL V-6**: tentativa de inserção de `governance.ui.desktop_suite` com `source = 'projection'` rejeitada diretamente pelo banco com `ERRCODE 42501` (`V6_LIVE_GUARD_PASSED`).

---

## 2. Contrato Canônico & Bounded Context `src/core/actions/` (Portão Único DAV)

- **Contrato & Resolvedor**:
  - [`src/contracts/canonicalPublisherContract.ts`](../../src/contracts/canonicalPublisherContract.ts): adicionadas as 4 chaves `governance.ui.*` ao `CANONICAL_CAPABILITY_CATALOG` (`32` chaves canônicas).
  - [`src/core/directory/capabilityResolver.ts`](../../src/core/directory/capabilityResolver.ts): adicionados `UiShellKey`, `UI_SHELL_CAPABILITY_MAP`, `canAccessUiShell()` e `getAccessibleUiShells()`, preservando `canAccessGovernanceConsole()` retrocompatível (`governance.console` ou `governance.ui.classic_rvm`).
- **Novo Bounded Context Isolado (`src/core/actions/`)**:
  - `types.ts`: tipos do ator (`ActorActionContext`), descritores, políticas, resultado padronizado (`AtomicActionResult`) e envelope de execução.
  - `actionRegistry.ts`: catálogo fechado de **16 micro-funções atômicas DAV** (`directory.*`, `governance.{setUiAccess,listUiAccess}`, `self.*`, `midweek.*`, `reports.*`), cada uma declarando capability, escopo, exigência de confirmação e shells suportados.
  - `visibilityResolver.ts`: avaliação determinística de **Nível 1** (`canEnterUiShell`, `getVisibleUiShells`) e **Nível 2** (`evaluateActionAccess`, `getVisibleActionsForShell`, `getVisibleDesktopSuiteModules`) reutilizável por todas as UIs (UI 1, UI 2, UI 3 e futura UI 4).
  - `actionDispatcher.ts`: `executeAtomicAction()` *fail-closed* exigindo simultaneamente Nível 1 + Nível 2 + `confirmed: true` quando `requiresConfirmation` for verdadeiro.
  - `directoryHandlers.ts`: bindings determinísticos de `directory.*` e `governance.{setUiAccess,listUiAccess}` sobre `src/core/directory/` e RPCs Supabase.
  - `index.ts`: barril público pronto para consumo tanto pelas UIs internas quanto por shells isolados futuros.
  - Testes: `src/core/actions/__tests__/actions.test.ts` e `src/core/actions/__tests__/boundary.test.ts` (garantindo zero import de UI 1/UI 2/motor legado e vocabulário 100% neutro).

---

## 3. Integração na UI 2 (`Conversa RVM`)

- [`src/features/conversa/ports/directoryPort.ts`](../../src/features/conversa/ports/directoryPort.ts): porta fina sobre o Portão DAV (`src/core/actions/`).
- [`src/features/conversa/core/policyGuard.ts`](../../src/features/conversa/core/policyGuard.ts): `buildActorContextFromGate()`, `checkConversaUiAccess()` (Nível 1) e roteamento unificado para `evaluateActionAccess()` sempre que a intenção declarar `atomicActionId`.
- [`src/features/conversa/core/intentCatalog.ts`](../../src/features/conversa/core/intentCatalog.ts): campo opcional `atomicActionId` + 3 novas intenções ligadas ao Portão DAV (`directory-set-field-group`, `governance-set-ui-access`, `governance-list-ui-access`).
- [`src/features/conversa/core/nlu/l0Grammar.ts`](../../src/features/conversa/core/nlu/l0Grammar.ts): regras L0 determinísticas (`$0` de LLM) para listar/conceder/revogar acesso às UIs e alterar grupo de campo.
- [`src/features/conversa/core/cardPlanner.ts`](../../src/features/conversa/core/cardPlanner.ts): fluxo completo de pré-visualização (`action-preview`) + confirmação explícita (`sim`) + execução via `directoryPort`.
- [`src/features/conversa/ui/ConversaApp.tsx`](../../src/features/conversa/ui/ConversaApp.tsx): verificação de entrada Nível 1 via `checkConversaUiAccess()` exibindo aviso cordial quando o usuário não possui concessão técnica `governance.ui.conversa`.
- Testes: [`src/features/conversa/__tests__/davIntegration.test.ts`](../../src/features/conversa/__tests__/davIntegration.test.ts).

---

## 4. Verificação Completa

- `npm run test:gate`: **9/9 PASS**
- `npm test`: **189/189 PASS** (`0` falhas — aumento de `178` → `189` cobrindo DAV, fronteiras e integração UI 2)
- `npm run build`: **Exit 0** (`dist/index.html` + `dist/conversa.html`)
- `node scripts/deterministic-gate.mjs --worktree`: **`✅ [GATE-OK]`** (zero `any`, zero `@ts-ignore`, zero PII/segredos, zero alterações no motor `M-0…M-12`)
- **Impacto na UI 1 e Motor `M-0…M-12`**: **0 linhas alteradas**.

---

## 5. Próximo Passo

- **Onda 1 do Roadmap Mestre `v2`**: Higiene FinOps definitiva do banco (causa-raiz em `rm.submission_audit` + `audit_log` + retenção 180d + backup frio + `VACUUM FULL`) + Secretaria (`M4` + `S-88` + unificação `rm.*` + ausências por intervalo + contatos de emergência + delegação familiar + áreas de notificação) + **UI 3 Celular Android MVP** (`mobile.html`).
