# Sessão 2026-11-28 — Fatia de Ouro do MER (`M0–M2`) e Diretório Soberano do RVM

- **Data:** 2026-11-28 (BRT)
- **Responsável Epistêmico:** Eliezer Rosa
- **Checkpoint Git pré-entrega:** tag anotada `checkpoint-pre-fatia-ouro-m0-m2-2026-11-28` sobre `f891790`
- **Alinhamento:** `.agents/workflows/visao-arquitetural-rvm.intent.md` (`V-1…V-6`)

## Resumo da Entrega (§43.34)
1. **Arquitetura Expand-and-Bridge (Desacoplamento Máximo, Impacto Zero no Motor `M-0…M-12`)**:
   - Nenhuma tabela, coluna, policy RLS ou regra do motor legado foi alterada ou removida.
   - Um trigger SQL leve com guarda anti-loop (`trg_sync_publisher_jsonb_to_mer`) espelha automaticamente alterações em `public.publishers.data` para o MER relacional (`M0–M2`), enquanto as 5 RPCs soberanas gravam atomicamente no MER e projetam de volta em `public.publishers.data`.
2. **Migrations Aplicadas em Produção (`pevstuyzlewvjidjkmea`)**:
   - `20261129010000_m0_congregations_groups_identities.sql`: `congregations` (`1`), `field_groups` (`7`), `publishers.congregation_id` + `publishers.field_group_id` (`111` mapeados), `external_identities` (`218` vínculos, sendo `104` `rm_legacy` unificados sem tocar em `rm.*`).
   - `20261129020000_m1_privileges_roles_catalog.sql`: `privilege_catalog` (`36`), `publisher_privileges` (`1.082`), `congregation_role_catalog` (`17`), `publisher_congregation_roles` (`15`).
   - `20261129030000_m2_capabilities_and_projection.sql`: `capability_catalog` (`28`), `publisher_capabilities` (`51`), trava dura SQL `enforce_technical_governance_guard` (V-6 verificada ao vivo com `ERRCODE 42501`), views `v_unified_publishers` e `v_effective_user_capabilities`, RPC `get_my_effective_capabilities()` e 5 RPCs soberanas `directory_*`.
3. **Bounded Context Isolado (`src/core/directory/`) & Extensão Aditiva (`permissionService.ts`)**:
   - `types.ts`, `capabilityResolver.ts` (incl. `getVisibleUi3MiniApps`), `directoryRepository.ts`, `publisherCommandService.ts` (validação I-P3, preservação manual de `elderCanDoStudentParts`, bloqueio V-6 de `governance.*`).
   - Extensão aditiva retrocompatível `hasCapability()` e `getCapabilities()` no `PermissionGate`.
   - Testes em `src/core/directory/__tests__/{directory.test.ts, boundary.test.ts}`.
4. **Verificação Completa**:
   - `npm run test:gate`: **9/9**
   - `npm test`: **176/176** (`0` falhas)
   - `npm run build`: **Exit 0**
   - `deterministic-gate.mjs --worktree`: **`[GATE-OK]`** (`$0`)

## Próxima Frente Sugerida
- Plugue das novas ações DAV de `src/core/directory/` na **UI 2 (`Conversa RVM`)** e/ou início da **UI 3 (Experiência Celular Android — `M8`)** ou próxima fatia vertical do MER (`M3` Motor Genérico de Escalas de Apoio / `M5` Territórios S-13).
