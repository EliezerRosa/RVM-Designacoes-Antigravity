# Sessão: Onda 3 (`M7`) — Territórios S-13 & Fechamento de RLS (2026-11-30)

> **Escopo**: Onda 3 do Roadmap Mestre `v2` — aditiva (`Expand-and-Bridge`), com impacto zero no motor `M-0…M-12` e sem alteração de código da UI 1 (`index.html`, `src/App.tsx`, `src/components/*`).

---

## 1. Banco de Dados (aplicado e registrado em produção)

### 1.1 `20261130035000_fix_assert_capability_scope_o1b_o2.sql` (correção forward)
- **Causa-raiz**: 8 RPCs `SECURITY DEFINER` das Ondas 1B e 2 chamavam `assert_capability(<cap>, '<actionId>', v_cong_id::text)`, passando o id da micro-função em `p_scope` e o UUID da congregação em `p_target_publisher_id`. A guarda aceita apenas os escopos `self_only | group_only | congregation | technical_admin`, portanto toda chamada feita por usuário autenticado não-Admin seria rejeitada (*fail-closed*).
- **Correção**: recriadas `secretariat_record_attendance`, `secretariat_close_month`, `secretariat_set_notification_recipient`, `schedules_assign_support_slot`, `weekend_upsert_program`, `weekend_upsert_speaker`, `weekend_upsert_outline` e `pw_assign_shift` com `assert_capability(<cap>, 'congregation', NULL)`, preservando lógica, assinaturas e GRANTs.

### 1.2 `20261130040000_o3_territories_s13_and_rls_closure.sql`
- **Fechamento de RLS** (substitui as políticas `USING (true)` abertas ao papel `public`) em `neighborhoods`, `territories`, `territory_assignments`, `blocks`, `houses` e `visits`: leitura apenas autenticada; escrita somente Admin Técnico ou `territories.manage`.
- **Expansão aditiva**: `territories` (+`congregation_id`, `is_active`, `kind`, `boundary_geojson`) e `neighborhoods` (+`congregation_id`).
- **Tabelas novas** (multi-congregação, RLS estrita): `territory_records` (S-13, prazo padrão 120 dias, índice único de designação aberta por território, ponte retrocompatível a partir de `territory_assignments`), `territory_requests`, `territory_addresses` (`do_not_call` + revisão em 365 dias), `address_visits`, `congregation_boundaries` (GeoJSON).
- **View** `v_territory_status` (`security_invoker`): `available | checked_out | overdue` derivado.
- **12 funções**: helper `territory_actor_is_manager()` + 11 RPCs (`territory_list_available`, `territory_list_my_records`, `territory_request`, `territory_list_requests`, `territory_decide_request`, `territory_checkout`, `territory_return`, `territory_list_addresses`, `territory_mark_do_not_call`, `territory_record_visit`, `territory_get_s13`).
- **Prova funcional ao vivo (transação revertida)**: 48 territórios disponíveis; designação com prazo vencido → `overdue`; dupla designação bloqueada (`unique_violation`); "Não Visitar" marcado; devolução → `available`; S-13 total 48.

## 2. Bounded Context `src/core/territories/` + Portão DAV (`39 → 50` ações)
- `types.ts`, `territoryRules.ts` (prazo, status derivado, ano de serviço set→ago, CSV S-13), `territoriesRepository.ts`, `territoriesService.ts`, `index.ts` + `__tests__/territories.test.ts` (regras, DAV, fronteira e vocabulário neutro).
- 11 micro-funções `territory.{listAvailable,listMyRecords,request,listRequests,approveRequest,checkout,return,listAddresses,markDoNotCall,recordVisit,renderS13}` em `actionRegistry.ts` + `territoriesHandlers.ts`. `checkout`/`approveRequest` exigem `territories.manage`; `renderS13` exige `territories.view`; as demais são pessoais (`self`), com autoridade final nas RPCs (titular/gestor).
- Ajuste de tipagem: `ui3MiniApp: 'support'` → `'support_av'` (chave válida de `Ui3MiniAppKey`).

## 3. Integração UI 2 e UI 3
- **UI 2 (`Conversa RVM`)**: `ports/territoriesPort.ts`; 6 intenções (`territory-list-available`, `territory-list-my`, `territory-request`, `territory-return`, `territory-list-requests`, `territory-s13-summary`) com regras L0 (`$0` de LLM), prévia + confirmação humana para pedir/devolver, testes `territoriesIntegration.test.ts`.
- **UI 3 (`mobile.html`)**: pasta **Territórios** (`f-territorios`) com 9 micro-apps; `ActionRunnerSheet.tsx` com consultas, seleção de território/pedido, "Não Visitar", designação, decisão de pedidos e download do S-13 em CSV.

## 4. Verificação
- `npm run test:gate`: **9/9 PASS** (`0` falhas)
- `npm test`: **227/227 PASS** (`0` falhas)
- `npm run build`: **Exit 0** (`dist/index.html`, `dist/conversa.html`, `dist/mobile.html`)
- `node scripts/deterministic-gate.mjs --worktree`: **`[GATE-OK]`** (19 arquivo(s), `$0`) — registrado em `_ESTADO-ATUAL.md` §43.43.
- Observações: (a) a UI 1 (`TerritoryManager`) continua funcionando para Admin/`territories.manage`; usuários sem essa capability deixam de escrever em territórios (objetivo do fechamento de RLS). (b) `scripts/seed_territories.ts` (seed único) deve rodar com chave de serviço.
- Próximo passo do Roadmap Mestre `v2`: **Onda 4** (`M3` 7 Estados & Explicabilidade + `M5` Mensageria & FinOps IA).
