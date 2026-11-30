# Sessão: Onda 2 (`M6`) — Escalas de Apoio Genéricas, Fim de Semana & Oradores, Testemunho Público e Calendário `.ics` (2026-11-30)

> **Data**: 2026-11-30 (BRT)  
> **Escopo**: Onda 2 do Roadmap Mestre `v2` (`M6`) — 100% aditiva (`Expand-and-Bridge`), com impacto zero na UI 1 (`index.html`, `src/App.tsx`, `src/components/*`) e no motor `M-0…M-12`.

---

## 1. Banco de Dados (`supabase/migrations/20261130030000_o2_support_weekend_pw_calendar.sql`)

Aplicada e registrada em `supabase_migrations.schema_migrations` no projeto Supabase de produção (`pevstuyzlewvjidjkmea`):

- **Escalas de Apoio Genéricas**: `public.schedule_types` (`7` tipos: `av_sound`, `attendants`, `cleaning`, `field_service_meeting`, `maintenance`, `memorial`, `custom`), `public.slot_templates` (`16` postos vinculados às chaves canônicas de `public.privilege_catalog`) e `public.schedule_slots` (suporte a designação por publicador ou por grupo de campo).
- **Testemunho Público**: `public.pw_locations` (seed inicial `ponto_central`), `public.pw_shifts`, `public.pw_shift_assignments` e `public.pw_availability`.
- **Reunião de Fim de Semana & Oradores**: `public.other_congregations`, `public.public_talk_outlines`, `public.speakers`, `public.speaker_outlines` e `public.weekend_programs`.
- **RLS Estrita Multi-Congregação** habilitada em todas as novas tabelas.
- **10 RPCs Transacionais `SECURITY DEFINER`** validadas *fail-closed* via `assert_capability()`:
  - `schedules_assign_support_slot`, `schedules_list_support_slots`, `schedules_confirm_support_slot`
  - `weekend_upsert_program`, `weekend_list_programs`, `weekend_upsert_speaker`, `weekend_upsert_outline`
  - `pw_assign_shift`, `pw_set_availability`
  - `calendar_get_my_feed` (unifica **5 categorias** — Meio de Semana, Apoio, Fim de Semana, Testemunho Público e Ausências — testada ao vivo em produção retornando itens reais).

---

## 2. Bounded Context Isolado `src/core/schedules/` + Portão DAV (`27 → 39` Ações)

- **`src/core/schedules/`**:
  - `types.ts`, `icsGenerator.ts` (gerador RFC 5545 com *escaping*, *line-folding* em 75 caracteres, eventos com horário e eventos de dia inteiro `DTEND` exclusivo +1 dia), `supportRotationPlanner.ts` (planejador lexicográfico puro independente do motor `M-0…M-12`), `schedulesRepository.ts`, `schedulesService.ts`, `index.ts`.
  - Testes: `schedules.test.ts` e `boundary.test.ts` (garante isolamento absoluto da UI 1 e do motor `M-0…M-12`).
- **Portão DAV (`src/core/actions/`)**:
  - Catálogo expandido de `27` → **`39` micro-funções atômicas fechadas** em `actionRegistry.ts` (+12 ações `M6`: `support.{listSlots,assignAvSlot,assignAttendantSlot,assignCleaningSlot,confirmSlot}`, `weekend.{listPrograms,upsertProgram,upsertSpeaker,upsertOutline}`, `pw.{assignShift,setAvailability}`, `calendar.exportIcs`).
  - Handlers soberanos em `src/core/actions/schedulesHandlers.ts`.

---

## 3. Integração na UI 2 (`Conversa RVM`) e UI 3 (`mobile.html` Launcher Android)

- **UI 2 (`Conversa RVM`)**:
  - `src/features/conversa/ports/schedulesPort.ts`
  - 3 novas intenções DAV em `intentCatalog.ts` (`schedules-list-support`, `schedules-list-weekend`, `calendar-export-ics`), regras determinísticas L0 (`$0` de LLM) em `l0Grammar.ts`, execução em `cardPlanner.ts` e suíte `schedulesIntegration.test.ts`.
- **UI 3 (`mobile.html` — Launcher Android UIX)**:
  - `defaultRvmManifest.ts`: 8 novos micro-apps DAV nas pastas `Minhas Partes` (`Meu .ics`) e `Reunião & Apoio` (`Apoio A/V`, `Escalar A/V`, `Indicadores`, `Limpeza`, `Fim Semana`, `Gerir FDS`, `Test. Público`), filtrados *fail-closed* por capability no reconciliador.
  - `MobileApp.tsx`: widget central de agenda migrado para a RPC unificada `calendar_get_my_feed` (exibindo as 5 categorias com suas cores nativas e corrigindo o seletor antigo `titulo_parte` → `part_title`).
  - `ActionRunnerSheet.tsx`: suporte completo às consultas `support.listSlots` / `weekend.listPrograms`, download direto e cópia de `.ics` (RFC 5545) em `calendar.exportIcs`, e micro-formulários confirmados para `support.assign*`, `weekend.upsertProgram` e `pw.assignShift`.

---

## 4. Verificação & Qualidade

- `npm run test:gate`: **9/9 PASS**
- `npm test`: **212/212 PASS** (`0` falhas)
- `npm run build`: **Exit 0** (`dist/index.html`, `dist/conversa.html`, `dist/mobile.html` — `mobile.js` `23,78 kB` gzip, `schedulesHandlers.js` `13,00 kB` gzip)
- `node scripts/deterministic-gate.mjs --worktree`: **`✅ [GATE-OK]`** (`$0`)
- UI 1 e Motor `M-0…M-12`: **0 linhas alteradas**
- Próximo passo natural do Roadmap Mestre `v2`: **Onda 3** (`M7` Territórios S-13 & fechamento de RLS)
