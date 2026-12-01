# Sessão: Onda 4 (`M3` + `M5`) — 7 Estados Derivados, Explicabilidade, Mensageria Unificada & FinOps IA (2026-11-30)

> **Escopo**: Onda 4 do Roadmap Mestre `v2` — 100% aditiva (`Expand-and-Bridge`), com impacto zero no motor `M-0…M-12`, nos 6 logs legados de mensageria e na UI 1 (`index.html`, `src/App.tsx`, `src/components/*`).

---

## 1. Banco de Dados (aplicado e registrado em produção `pevstuyzlewvjidjkmea`)

### `supabase/migrations/20261130050000_o4_m3_assignment_states_and_m5_messaging_finops.sql`
- **M3 — 7 Estados Derivados & Explicabilidade**:
  - Tabela `public.assignment_explanations` (multi-congregação, RLS estrita) para registro auditável de fatores e justificativas de designação.
  - Função pura `public.fn_derive_assignment_state(...)` com precedência rigorosa (`COMPLETED > CONFLICTING_ABSENCE > DECLINED > REASSIGNED > POTENTIAL_CONFLICT > ACCEPTED > PENDING > UNSENT`, incluindo aceite tácito em D-2 apenas para Anciãos/SM com S-89 enviado).
  - View oficial `public.v_assignment_board` (`security_invoker = true`), projetando os 7 estados derivados + explicação pt-BR sobre `workbook_parts` cruzados ao vivo com `publisher_absences`, `zapi_dispatch_log`, `zapi_smart_interactions`, `confirmation_portal_responses` e colisões de data em `workbook_parts`/`schedule_slots`.
  - 3 RPCs `SECURITY DEFINER`: `assignment_get_week_board`, `assignment_explain_part` e `assignment_record_explanation`.
- **M5 — Mensageria Unificada & FinOps IA Observável**:
  - 6 tabelas multi-congregação com RLS estrita: `message_templates` (CHECK `<= 3` botões nativos, 6 templates oficiais semeados), `message_queue` (`UNIQUE (congregation_id, dedupe_key)` para invariante `I-M1`), `message_dispatches`, `message_interactions`, `ai_decision_log` (camadas `L0_rules`…`L5_human`, tokens, custo, latência, `pii_scope`, `shadow_mode`) e `ai_budget_policies` (teto padrão US$ 3,00/mês, aviso/desligamento L3-L4 em 80%, parada L2 em 100%, L2 em modo sombra).
  - 2 views (`security_invoker = true`): `v_unified_message_timeline` (ponte retrocompatível unindo `message_dispatches`, `message_interactions` e `vw_canonical_communication_log`) e `v_ai_finops_monthly`.
  - 6 RPCs `SECURITY DEFINER`: `messaging_list_templates`, `messaging_enqueue`, `messaging_get_timeline`, `ai_record_decision`, `ai_get_finops_summary` e `ai_set_budget_policy` (trava V-6 `technical_admin` / `governance.integrations`).
- **Prova funcional ao vivo em produção**: `6` templates ativos, `budget_usd = 3.0000`, `1.232` linhas em `v_assignment_board` (`COMPLETED: 949`, `UNSENT: 231`, `ACCEPTED: 37`, `DECLINED: 13`, `POTENTIAL_CONFLICT: 2`), `5.205` eventos em `v_unified_message_timeline`, e provas de `fn_derive_assignment_state` (`ACCEPTED` D-2 tácito, `CONFLICTING_ABSENCE`, `POTENTIAL_CONFLICT`) todas verdes.

## 2. Bounded Contexts Isolados & Portão DAV (`51 → 60` ações)
- `src/core/lifecycle/` (`types.ts`, `stateMachine.ts`, `lifecycleRepository.ts`, `lifecycleService.ts`, `index.ts`, `__tests__/lifecycle.test.ts`): espelho 1:1 da máquina de 7 estados, ícones/cores acessíveis para daltonismo, gerador de fatores de explicabilidade, fronteira e vocabulário neutro.
- `src/core/messaging/` (`types.ts`, `finopsPolicy.ts`, `messagingRepository.ts`, `messagingService.ts`, `index.ts`, `__tests__/messaging.test.ts`): avaliação do kill-switch progressivo (80%/100%, garantindo que L0/L1/L5 nunca parem), gerador de `dedupe_key` (`I-M1`, janela 10 min), validador `<= 3` botões nativos e fronteira neutra.
- `src/core/actions/`: `lifecycleMessagingHandlers.ts` + 9 novas micro-funções DAV (`assignment.{getWeekBoard,explainPart,recordExplanation}`, `messaging.{listTemplates,enqueue,getTimeline}`, `ai.{recordDecision,getFinOpsSummary,setBudgetPolicy}`), totalizando **60 ações atômicas**.

## 3. Integração UI 2 e UI 3
- **UI 2 (`Conversa RVM`)**: `ports/lifecycleMessagingPort.ts`; 3 intenções DAV (`assignment-week-board`, `messaging-timeline`, `ai-finops-summary`) com regras L0 (`$0` de LLM), correção de stop-words em `extractPotentialPersonName` (`ia`, `finops`, `mensagens`, `estados`, `territorios`) e suíte `lifecycleMessagingIntegration.test.ts`.
- **UI 3 (`mobile.html`)**: 4 novos micro-apps (`7 Estados`, `Mensagens` em Reunião & Apoio; `FinOps IA`, `Teto IA` em Governança Técnica sob V-6) integrados em `defaultRvmManifest.ts` e `ActionRunnerSheet.tsx`.

## 4. Verificação
- `npm run test:gate`: **9/9 PASS** (`0` falhas)
- `npm test`: **238/238 PASS** (`0` falhas)
- `npm run build`: **Exit 0** (`dist/index.html`, `dist/conversa.html`, `dist/mobile.html`)
- `node scripts/deterministic-gate.mjs --worktree` e `--staged`: **`[GATE-OK]`** (`$0`) — registrado em `_ESTADO-ATUAL.md` §43.44.
- Próximo passo do Roadmap Mestre `v2`: **Onda 5** (**UI 4** — Console Desktop Modular em repositório privado próprio, *thin shell* plugada nos 60 DAVs prontos).
