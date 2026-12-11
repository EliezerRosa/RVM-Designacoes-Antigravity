# Plano Mestre de Sync Funcional (DAV) & UX/Ergonomia Multi-UI

> **Status**: ⏸️ **A SER REVISTO** após a conclusão do **Plano Extra-Preparativo da UI 1** (Limpeza de Legado + Log Canônico Efetivo 5 W's para Admin + Revisão Micro-ações × Modais × Permissões).  
> **Data da Linha de Base**: 2026-12-11 (Checkpoint `checkpoint-pre-extra-ui1-2026-12-11` em `059752f`).  
> **Escopo**: UI 1 (Clássico), UI 2 (Conversa RVM), UI 3 (Celular Android Launcher JSON), UI 4 (Console Desktop Modular `EliezerRosa/rvm-desktop-ui`) e ponte opcional de sincronismo externo (ACL `V-2`, detalhada localmente em `docs-local/`).

---

## 0. Linha de Base Medida (2026-12-11)

| Superfície | Cobertura DAV Real | Escritas Diretas `supabase.from` | Pegada de UI / CSS | Papel Atual |
| :--- | :---: | :---: | :---: | :--- |
| **Catálogo DAV** (`src/core/actions/actionRegistry.ts`) | **`109` ações** (`96` runners `run*` exportados + `13` declaradas sem runner) | — | 22 domínios | Portão único soberano (`V-7`) |
| **UI 4 — Desktop** (`desktop-ui/`) | **`89 / 96`** runners (**92,7%**) | **`0`** | `10` módulos · `desktop.css` **`1.282` L** · 3 telas `> 1.180` L (`Weekend` `1.351`, `Publishers` `1.240`, `Support` `1.182`) | Console operacional modular |
| **UI 3 — Mobile** (`src/features/mobile/`) | **`40 / 109`** ações (**36,7%**) | **`0`** | Launcher JSON `5×6` · `mobile.css` **`918` L** | Acesso rápido no celular |
| **UI 2 — Conversa** (`src/features/conversa/`) | **`19 / 109`** ações (**17,4%**) | **`1`** (`actionPort.ts`) | Chat L0 `$0` + L2 · `conversa.css` **`1.043` L** | Intenção em linguagem natural |
| **UI 1 — Clássico** (`src/components/` + `src/services/`) | **`0 / 109`** ações (**0%**) | **`44`** (`18` em `components` + `26` em `services`) | `9` abas fixas · `index+App.css` **`1.001` L** | Motor `M-0…M-13`, S-89/S-140, Z-API, crises |
| **Ponte Externa Opcional (ACL `V-2`)** | **`15` domínios** bidirecionais | Via `service_role` na ACL | Detalhamento mantido apenas em `docs-local/` | Sincronismo externo opcional |

---

## 1. Plano 1 — Sync Funcional & Micro-Ações Atômicas (Frontends ↔ Backends ↔ ACL Externa)

### Princípios-guia (`V-2`, `V-3`, `V-7`)
- Cada UI expõe **100% das ações pertinentes à sua vocação**, sempre passando pela mesma micro-ação atômica DAV + RPC `SECURITY DEFINER`.
- A ponte de sincronismo externo atua via Camada Anticorrupção (`V-2`), mantendo o núcleo do RVM 100% neutro.

### Ondas Graduais (com Impacto Medido)

| Onda | Escopo Exato | Arquivos / Pontos | Impacto Funcional Medido | Risco & Gate |
| :--- | :--- | :--- | :--- | :--- |
| **F0 — Saneamento DAV & Gate de Drift UI 4** | 1. Resolver `13` ações declaradas sem runner (`self.*`, `midweek.queryWeek/manageWeek`, `directory.queryPublisherProfile`, `reports.viewGroup`).<br>2. Alerta no `deterministic-gate.mjs` quando `src/{core,contracts,types.ts}` mudar sem sincronizar `desktop-ui`.<br>3. Atualizar glossário (`60` → contagem real). | `actionRegistry.ts`, `*Handlers.ts`, `deterministic-gate.mjs`, `_ESTADO-ATUAL.md` | 100% do registro = 100% executável; zera drift silencioso entre RVM e UI 4. | Baixo · `npm test` + `verify:gate` + `verify:core`. |
| **F1 — UI 4 a 100% dos runners (`89 → 96/96`)** | Ligar os `7` runners ausentes: `runSupportConfirmSlot`, `runAbsenceDelete`, `runReportListMissing`, `runDirectorySetCapabilities`, `runMessagingEnqueue`, `runAssignmentRecordExplanation`, `runAiRecordDecision`. | `desktop-ui/src/ui/modules/{Home,Publishers,Reports,Support,MessagingGovernance}Module.tsx` | UI 4 atinge 100% dos runners DAV e paridade cotidiana completa. | Baixo (repo isolado `V-8`). |
| **F2 — Pacote Móvel UI 3 (`40 → ~62` ações úteis)** | Expor no manifest JSON: `announcement.list`, `events.list`, `weekend.listPrograms`, `support.listSlots`, `support.confirmSlot`, `pw.listShifts`, `pw.setAvailability`, `report.listMissing`, `absence.delete`. | `src/features/mobile/launcher/defaultRvmManifest.ts`, `ActionRunnerSheet.tsx` | Cobertura móvel sobe de 36,7% → ~57% (100% dos casos cotidianos no celular). | Baixo (`0` impacto em UI 1). |
| **F3 — Expansão Conversacional UI 2 (`19 → ~45` intenções L0/L2)** | 1. Zerar escrita direta em `actionPort.ts` (`1 → 0`).<br>2. Ligar no NLU L0 (`$0`) consultas/comandos cotidianos (`calendar.getMyFeed`, `support.listSlots`, `report.listMissing`, `weekend.listPrograms`, `announcement.list`, `events.list`, `absence.register/delete`). | `src/features/conversa/{core/nlu,ports,core/cardPlanner.ts}` | `0` escritas fora do DAV na UI 2; cobertura sobe de 17% → ~41% com custo L0 `$0`. | Baixo–Médio (regressão L0). |
| **F4 — Ponte Gradual UI 1 (`V-3` preservada)** | 1. Encapsular ações exclusivas da UI 1 no DAV (`midweek.generateWeek`, `midweek.publishS89`, `midweek.enqueueLocalNeeds`).<br>2. Migrar gradualmente escritas críticas de `workbook_parts` (`reassignmentService`, `workbookService`) para RPCs DAV sem alterar a tela da UI 1. | `src/core/actions/`, `src/services/{reassignmentService,workbookService}.ts` | Fecha assimetria funcional UI 1 ↔ UI 4 mantendo 100% dos fluxos de governança/crise na UI 1. | Médio · `333+` testes + smoke Apostila. |
| **F5 — Paridade & Blindagem da Ponte Externa (ACL `V-2`)** | 1. Zerar `~14` erros TS pré-existentes no módulo externo isolado + instalar gate leve.<br>2. Conferir simetria fina dos `15` domínios (`support_av`, `cleaning`, `public_witnessing`, `territories`, `midweek`). | Módulo isolado (ver `docs-local/`) | Módulo externo com `tsc --noEmit` Exit 0 e 15/15 domínios auditados em dry-run antes de apply. | Baixo–Médio. |

---

## 2. Plano 2 — Aparência, Fluidez, Leveza, Ergonomia, Pouca Navegação e Obviedade para Leigo

### Tratamento Diferenciado por Superfície
- **UI 4 (Desktop)**: **Rigor total** (design system moderno e leve, sidebar enxuta com 1–2 cliques, divulgação progressiva com drawers laterais, quebra de monolitos `> 1.100 L`, zero jargão técnico para usuário leigo).
- **UI 1 (Clássico)**: **Leve e cirúrgico (`V-3`)** — alinhar tokens visuais e micro-textos sem mover botões nem quebrar memória muscular operacional.
- **UI 2 (Conversa)**: **Leveza adaptada** — preservar paradigma conversacional; foco em chips de entrada óbvios por perfil, cards mais limpos e ocultar metadados técnicos (`L0`/`intent`/`actionId`) atrás de toggle Admin.
- **UI 3 (Mobile)**: **Leveza adaptada** — preservar paradigma Launcher Android (`5×6`, pastas `2×2`, dock); foco em substituir todos os inputs de ID numérico em `ActionRunnerSheet.tsx` por seletores por nome humano e enxugar formulários para 1 tela.

### Ondas Graduais (com Impacto Medido)

| Onda | Alvo | Entregas Concretas | Métrica Antes → Meta |
| :--- | :--- | :--- | :--- |
| **U1 — Tokens Compartilhados & Glossário Humano** | Base transversal | `tokens.css` unificado (tipografia, escala 4/8/16/24px, paleta neutra de alto contraste, estados); remover jargão de engenharia (*DAV*, *RPC*, *M3*, *Onda*, *capability*) das telas do usuário leigo. | `4` sistemas CSS → `1` conjunto de tokens; `0` jargão técnico para publicador leigo. |
| **U2 — Menu Enxuto & "Minha Página" na UI 4** | `desktop-ui` (`DesktopShell`, `HomeModule`) | Agrupar navegação em 4 áreas humanas (*Início*, *Reuniões*, *Campo*, *Congregação* + *Admin* no rodapé); `HomeModule` estilo "Minha Página" com 3 cartões diretos acima da dobra (Designações 1-clique, Meu S-4, Ausências/Anúncios). | Cliques até tarefa principal: `3–4` → `1–2`; itens de menu para leigo: até `10` → `2–4`. |
| **U3 — Drawers Sob Demanda & Quebra de Monolitos na UI 4** | `desktop-ui` (`Weekend`, `Publishers`, `Support`, `Reports`, `Territories`) | Formulários deixam de ficar empilhados abaixo de tabelas e abrem em drawer lateral ao clicar na linha ou em `+ Novo`; quebrar módulos `> 1.100 L` em subcomponentes `≤ 350 L`; visão semanal/calendário limpa em Fim de Semana e Apoio. | Redução de ~50–60% na altura antes do 1º clique útil; zero módulo `> 500 L`. |
| **U4 — Leveza Específica em UI 3 & UI 2** | `src/features/mobile/`, `src/features/conversa/` | UI 3: `0` inputs de ID numérico (trocar por seletor buscável por nome). UI 2: 4 atalhos contextuais por perfil + toggle Admin para metadados técnicos. | `0` inputs de ID técnico no celular; redução de ruído cognitivo no chat. |
| **U5 — Polimento Conservador UI 1 (Opcional)** | `src/App.css`, `src/index.css` | Aplicar apenas tokens de cor/borda/tipografia/foco mantendo 100% intactos layout das 9 abas, Apostila, `WeekHorizonStrip` e fluxos de crise. | Consistência visual UI 1 ↔ UI 4 com `0` risco funcional. |

---

## 3. Nota de Revisão Pós-Preparativo
Este plano será revisado imediatamente após a execução do **[Plano Extra-Preparativo da UI 1](./plano-extra-preparativo-ui1-2026-12-11.md)**, incorporando:
1. A nova contagem de arquivos/escritas diretas da UI 1 após a limpeza de legado e funcionalidades/componentes-UI redundantes;
2. A consolidação do Log Canônico 5 W's para Admin na UI 1;
3. As correções de completude em Micro-ações × Modais × Permissões descobertas na auditoria da UI 1.
