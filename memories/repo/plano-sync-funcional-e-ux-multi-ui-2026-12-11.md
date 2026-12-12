# Plano Mestre de Sync Funcional (DAV) & UX/Ergonomia Multi-UI

> **Status**: 🚧 **EM EXECUÇÃO — Ondas F0 ✅ · F1 ✅ · F2 ✅ · F3 ✅ CONCLUÍDAS · Próxima: Onda F4 (Ponte Gradual UI 1 & `trigger-github-workflow`)**
> **Data da Revisão**: 2026-12-11
> **Pré-requisito concluído**: [`plano-extra-preparativo-ui1-2026-12-11.md`](./plano-extra-preparativo-ui1-2026-12-11.md) (`-3.181` linhas líquidas, `24` arquivos mortos/redundantes removidos, Log Canônico 5 W's Admin ativo em produção, matriz fail-closed de permissões×modais fechada, `339/339` testes PASS).
> **Escopo**: UI 1 (Clássico), UI 2 (Conversa RVM), UI 3 (Celular Android Launcher JSON), UI 4 (Console Desktop Modular `EliezerRosa/rvm-desktop-ui`) e ponte opcional de sincronismo externo (ACL `V-2`, detalhada localmente em `docs-local/`).

---

## 0. Linha de Base Medida Pós-Saneamento (2026-12-11)

| Superfície | Cobertura DAV Real | Arquivos com Escrita Direta `supabase.from` | Pegada de UI / CSS | Papel Atual |
| :--- | :---: | :---: | :---: | :--- |
| **Catálogo DAV** (`src/core/actions/actionRegistry.ts`) | **`109` ações** (`96` runners `run*` exportados + `13` declaradas sem runner) | — | 22 domínios | Portão único soberano (`V-7`) |
| **UI 4 — Desktop** (`desktop-ui/`) | **`97 / 97`** runners operacionais (**100%**, `97/104` incl. aliases F0) | **`0`** | `10` módulos · `AdminCanonical5WLogView` · `desktop.css` **`1.282` L** | Console operacional modular |
| **UI 3 — Mobile** (`src/features/mobile/`) | **`57 / 110`** ações (**51,8%**) | **`0`** | Launcher JSON `5×5` · `mobile.css` **`918` L** | Acesso rápido no celular |
| **UI 2 — Conversa** (`src/features/conversa/`) | **`29 / 110`** ações DAV (**26,4%**, `~47` intenções L0 `$0`) | **`1`** (`actionPort.ts` só `workbook_parts` p/ `F4`; `local_needs` migrado) | Chat L0 `$0` + L2 · `conversa.css` **`1.043` L** | Intenção em linguagem natural |
| **UI 1 — Clássico** (`src/components/` + `src/services/`) | **`4`** runners DAV (`UiAccessManager`/núcleo) + **`45`** micro-ações fail-closed | **`30`** arquivos (`11` em `components/pages` + `19` em `services`) *(antes: `44` pontos)* | **`8` abas** *(era `9`)* · **`103`** comp/páginas *(era `114`)* · **`92`** serviços *(era `97`)* · `index+App.css` **`1.001` L** | Motor `M-0…M-13`, S-89/S-140, Z-API, crises, Log 5 W's Admin, Curador S-38 |
| **Ponte Externa Opcional (ACL `V-2`)** | **`15` domínios** bidirecionais | Via `service_role` na ACL | Detalhamento mantido apenas em `docs-local/` | Sincronismo externo opcional |

### 0.1 Premissas Arquiteturais Consolidadas no Saneamento (Obrigatórias nas Ondas `F0→F5` e `U1→U5`)
1. **Princípio de Localização Funcional vs Técnica (`memories/regras-intencao.md`)**: ações de administração funcional do objeto-fim (ex.: gestão de designações, Status PDF gerencial, liberação CS, pacotes S-140, reset de período) permanecem na **área/aba do objeto-fim** (`Apostila` na UI 1 · *Reuniões/Meio de Semana* na UI 4); a área **`Admin`** concentra exclusivamente configurações e intervenções de natureza técnica (autenticação/login, Log Canônico 5 W's, permissões, acesso às 4 UIs, regras técnicas do motor, auditoria de órfãs e config. Z-API).
2. **Log Canônico 5 W's como Contrato Único de Auditoria Admin**: a RPC fail-closed `admin_get_canonical_5w_log` (migration `20261211103000`, `20` fontes reais, `42501` validado em produção) já é a fonte única de observabilidade na UI 1 e deve ser exposta no DAV (`F0`) e consumida pela UI 4 (`F1`) em vez de manter logs parciais duplicados.
3. **Preservação Estratégica da Trilha do Curador Semântico**: `S38ProfilesTab.tsx` e `SemanticDraggableGenerator.tsx` (+ `semanticAgentService`/`semanticRulesService`) são ativos estratégicos preservados na UI 1 para futura evolução do CRUD de perfis padrões S-38 × curador por apostila — não remover nem quebrar em `F4`/`U5`.
4. **Higiene Fail-Closed UI 1 já Blindada**: `ALL_AGENT_ACTIONS` (`45` ações), `ADMIN_ONLY_ACTIONS` (`MANAGE_PERMISSIONS`, `RESOLVE_PENDING_LINKS`), dupla barreira `canOpenAgentModal`, `usePermissions` em `WorkbookManager`/`WorkbookToolbar`/`WorkbookTable`/`ActionControlPanel`/`App.tsx`, e tokens individuais Fase 9 em `CSClearanceModal.tsx`.

---

## 1. Plano 1 — Sync Funcional & Micro-Ações Atômicas (Frontends ↔ Backends ↔ ACL Externa)

### Princípios-guia (`V-2`, `V-3`, `V-7`)
- Cada UI expõe **100% das ações pertinentes à sua vocação**, sempre passando pela mesma micro-ação atômica DAV + RPC `SECURITY DEFINER`.
- A ponte de sincronismo externo atua via Camada Anticorrupção (`V-2`), mantendo o núcleo do RVM 100% neutro.

### Ondas Graduais Recalibradas (com Impacto Medido)

| Onda | Escopo Exato | Arquivos / Pontos | Impacto Funcional Medido | Risco & Gate |
| :--- | :--- | :--- | :--- | :--- |
| **F0 — Saneamento DAV, Log 5 W's no DAV & Gate de Drift UI 4** | ✅ **CONCLUÍDA (2026-12-11)**: 100% do registro DAV executável (`110/110` ações · `104` runners `run*`, fechados os `7` ausentes + criada `audit.getCanonical5WLog` / `runAdminCanonical5WLog` sob `technical_admin` + `governance.integrations`), teste permanente `davRegistryCompleteness.test.ts`, Etapa `2f` (`UI4_CORE_DRIFT_REMINDER`) em `deterministic-gate.mjs`, glossário atualizado e `@rvm/core` sincronizado com `desktop-ui`. | `actionRegistry.ts`, `*Handlers.ts`, `transversal*.ts`, `deterministic-gate.mjs`, `_ESTADO-ATUAL.md` | 100% do registro = 100% executável; Log Canônico 5 W's disponível via DAV; alerta automático contra drift RVM ↔ UI 4. | ✅ `10/10` `test:gate` · `343/343` `npm test` · `tsc` Exit 0 · `vite build` Exit 0 · `sync-rvm-core --check` PASS |
| **F1 — UI 4 a 100% dos runners (`89 → 97/97`)** | ✅ **CONCLUÍDA (2026-12-11)**: ligados os `7` runners ausentes (`runSupportConfirmSlot` em `SupportModule`, `runAbsenceDelete` em `HomeModule`, `runReportListMissing` em `ReportsModule`, `runDirectorySetCapabilities` em `PublishersModule`, `runAssignmentRecordExplanation` em `MidweekModule`, `runMessagingEnqueue` e `runAiRecordDecision` em `MessagingGovernanceModule`) + criado `AdminCanonical5WLogView.tsx` (`runAdminCanonical5WLog`) na sub-aba técnica *Admin* de `CongregationSettingsModule.tsx`. | `desktop-ui/src/ui/modules/{Home,Publishers,Reports,Support,Midweek,MessagingGovernance,CongregationSettings}Module.tsx`, `AdminCanonical5WLogView.tsx` | UI 4 atinge `97/97` runners operacionais (100%) + paridade total de observabilidade 5 W's com a UI 1 (`0` escritas diretas `supabase.from`). | ✅ `sync-rvm-core --check` PASS · `tsc --noEmit` Exit 0 · `vite build` Exit 0 |
| **F2 — Pacote Móvel UI 3 (`39 → 57` ações DAV úteis)** | ✅ **CONCLUÍDA (2026-12-11)**: adicionadas `18` novas ações móveis no manifest JSON (`announcement.list`, `announcement.upsert`, `events.listCongregationEvents`, `support.confirmSlot`, `pw.listShifts`, `pw.listLocations`, `pw.setAvailability`, `weekend.listSpeakers`, `midweek.getProgramSheet`, `midweek.getRotationAuditMatrix`, `report.listMonthReports`, `report.getS21Card`, `report.getS10Analysis`, `report.queueMissingReminders`, `directory.listFieldGroups`, `congregation.getSettings`, `audit.getCanonical5WLog`, `activity.listCongregationLog`) + ligados todos os handlers/micro-forms em `ActionRunnerSheet.tsx` (incluindo os consertos de `absence.delete`, `self.confirmOrRefuseAssignment` e `midweek.queryWeek`). | `src/features/mobile/launcher/defaultRvmManifest.ts`, `ActionRunnerSheet.tsx`, `launcher.test.ts` | Cobertura móvel sobe de `39` → **`57/110`** (**51,8%**, 100% dos fluxos cotidianos no celular) com **`0`** escritas fora do DAV e `0` impacto na UI 1. | ✅ `344/344` testes PASS · `tsc --noEmit` Exit 0 · `vite build` Exit 0 · `deterministic-gate` `[GATE-OK]` |
| **F3 — Expansão Conversacional UI 2 (`19 → 29` intenções DAV L0 `$0`)** | ✅ **CONCLUÍDA (2026-12-12)**: (1) eliminada escrita direta em `local_needs_preassignments` de `actionPort.ts` (delegada a `localNeedsService.addToQueue`; os `7` updates legados de `workbook_parts` migram juntos na `F4`); (2) adicionadas `10` novas intenções L0 (`$0`) sobre DAV em `intentCatalog.ts`, `l0Grammar.ts` e `cardPlanner.ts`: `announcement-list`, `events-list`, `pw-list-shifts`, `pw-list-locations`, `weekend-list-speakers`, `directory-list-field-groups`, `congregation-settings`, `report-s10-analysis`, `activity-congregation-log` e `admin-canonical-5w-log` (com exposição `'conversa'` em `audit.getCanonical5WLog` sob trava V-6). | `src/features/conversa/{core/intentCatalog,core/nlu/l0Grammar,core/cardPlanner,ports/actionPort}.ts`, `waveF3Intents.test.ts` | Cobertura DAV na UI 2 sobe de `19` → **`29/110`** (**26,4%**, ~47 intenções totais) com custo L0 **`$0`** e `0` regressões L0 (`l0Grammar.test.ts` 100% verde). | ✅ `348/348` testes PASS (`24` suítes, `0` FAIL) · `tsc --noEmit` Exit 0 · `vite build` Exit 0 · `deterministic-gate` `[GATE-OK]` |
| **F4 — Ponte Gradual UI 1 (`V-3` & Curador S-38 preservados)** | 1. Encapsular ações exclusivas da UI 1 no DAV (`midweek.generateWeek`, `midweek.publishS89`, `midweek.enqueueLocalNeeds`, `midweek.dispatchStatusPdf`, `midweek.requestCsClearance`).<br>2. Migrar gradualmente escritas críticas dos `30` arquivos restantes (`reassignmentService`, `workbookService`, `publisherMutationService`) para RPCs DAV sem quebrar a Apostila nem a trilha do Curador S-38.<br>3. Blindar `is_admin()` na Edge Function `trigger-github-workflow`. | `src/core/actions/`, `src/services/{reassignmentService,workbookService}.ts`, `supabase/functions/trigger-github-workflow/` | Fecha assimetria funcional UI 1 ↔ UI 4 mantendo 100% dos fluxos de governança/crise/curador na UI 1. | Médio · `339+` testes + smoke Apostila. |
| **F5 — Paridade & Blindagem da Ponte Externa (ACL `V-2`)** | 1. Zerar `~14` erros TS pré-existentes no módulo externo isolado + instalar gate leve.<br>2. Conferir simetria fina dos `15` domínios (`support_av`, `cleaning`, `public_witnessing`, `territories`, `midweek`). | Módulo isolado (ver `docs-local/`) | Módulo externo com `tsc --noEmit` Exit 0 e 15/15 domínios auditados em dry-run antes de apply. | Baixo–Médio. |

---

## 2. Plano 2 — Aparência, Fluidez, Leveza, Ergonomia, Pouca Navegação e Obviedade para Leigo

### Tratamento Diferenciado por Superfície
- **UI 4 (Desktop)**: **Rigor total** (design system moderno e leve, sidebar enxuta com 1–2 cliques respeitando estritamente o **Princípio de Localização Funcional vs Técnica**, divulgação progressiva com drawers laterais, quebra de monolitos `> 1.100 L`, zero jargão técnico para usuário leigo).
- **UI 1 (Clássico)**: **Leve e cirúrgico (`V-3`)** — já enxugada para `8` abas e cabeçalho limpo da Apostila no saneamento; alinhar apenas tokens visuais e micro-textos sem mover botões nem quebrar memória muscular operacional.
- **UI 2 (Conversa)**: **Leveza adaptada** — preservar paradigma conversacional; foco em chips de entrada óbvios por perfil, cards mais limpos e ocultar metadados técnicos (`L0`/`intent`/`actionId`) atrás de toggle Admin.
- **UI 3 (Mobile)**: **Leveza adaptada** — preservar paradigma Launcher Android (`5×6`, pastas `2×2`, dock); foco em substituir todos os inputs de ID numérico em `ActionRunnerSheet.tsx` por seletores por nome humano e enxugar formulários para 1 tela.

### Ondas Graduais Recalibradas (com Impacto Medido)

| Onda | Alvo | Entregas Concretas | Métrica Antes → Meta |
| :--- | :--- | :--- | :--- |
| **U1 — Tokens Compartilhados & Glossário Humano** | Base transversal | `tokens.css` unificado (tipografia, escala 4/8/16/24px, paleta neutra de alto contraste, estados); remover jargão de engenharia (*DAV*, *RPC*, *M3*, *Onda*, *capability*) das telas do usuário leigo. | `4` sistemas CSS → `1` conjunto de tokens; `0` jargão técnico para publicador leigo. |
| **U2 — Menu Enxuto (Funcional vs Técnico) & "Minha Página" na UI 4** | `desktop-ui` (`DesktopShell`, `HomeModule`) | Agrupar navegação em 4 áreas humanas (*Início*, *Reuniões*, *Campo*, *Congregação* + *Admin Técnico* no rodapé — mantendo controles funcionais de designação dentro de *Reuniões* e apenas configs/logs técnicos em *Admin*); `HomeModule` estilo "Minha Página" com 3 cartões diretos acima da dobra (Designações 1-clique, Meu S-4, Ausências/Anúncios). | Cliques até tarefa principal: `3–4` → `1–2`; itens de menu para leigo: até `10` → `2–4`. |
| **U3 — Drawers Sob Demanda & Quebra de Monolitos na UI 4** | `desktop-ui` (`Weekend`, `Publishers`, `Support`, `Reports`, `Territories`) | Formulários deixam de ficar empilhados abaixo de tabelas e abrem em drawer lateral ao clicar na linha ou em `+ Novo`; quebrar módulos `> 1.100 L` em subcomponentes `≤ 350 L`; visão semanal/calendário limpa em Fim de Semana e Apoio. | Redução de ~50–60% na altura antes do 1º clique útil; zero módulo `> 500 L`. |
| **U4 — Leveza Específica em UI 3 & UI 2** | `src/features/mobile/`, `src/features/conversa/` | UI 3: `0` inputs de ID numérico (trocar por seletor buscável por nome). UI 2: 4 atalhos contextuais por perfil + toggle Admin para metadados técnicos. | `0` inputs de ID técnico no celular; redução de ruído cognitivo no chat. |
| **U5 — Polimento Conservador UI 1 (Opcional)** | `src/App.css`, `src/index.css` | Aplicar apenas tokens de cor/borda/tipografia/foco mantendo 100% intactos layout das `8` abas atuais, Apostila, `WeekHorizonStrip`, trilha do Curador S-38 e fluxos de crise. | Consistência visual UI 1 ↔ UI 4 com `0` risco funcional. |

---

## 3. Histórico de Revisão
- **v1 (2026-12-11, pré-saneamento `059752f`)**: linha de base inicial (`341` arquivos prod, `114` comp/páginas UI 1, `9` abas, `333` testes).
- **v2 (2026-12-11, pós-saneamento `ae5b21d` — Onda E4 concluída)**: incorporadas a nova linha de base da UI 1 (`321` arquivos prod, `103` comp/páginas, `8` abas, `30` arquivos com escrita direta, `339/339` testes PASS), a RPC `admin_get_canonical_5w_log` no roadmap `F0`/`F1`, a blindagem `trigger-github-workflow` em `F4`, a preservação da trilha do Curador S-38 e o Princípio de Localização Funcional vs Técnica em `U2`/`U3`.
