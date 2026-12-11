# Plano Extra-Preparativo da UI 1 — Legado & Redundâncias, Log Canônico 5 W's (Admin) e Micro-ações × Modais × Permissões

> **Status**: ✅ **CONCLUÍDO (Ondas E1 ✅ · E2 ✅ · E3 ✅ + Ajustes Apostila ✅ · E4 ✅)**  
> **Data**: 2026-12-11  
> **Checkpoint Git**: `checkpoint-pre-extra-ui1-2026-12-11` (commit `059752f`)  
> **Pré-requisito de**: [`plano-sync-funcional-e-ux-multi-ui-2026-12-11.md`](./plano-sync-funcional-e-ux-multi-ui-2026-12-11.md) (que será revisto após a conclusão deste plano)  
> **Invariantes preservadas**: `M-0…M-13` (motor de designações intocado), `V-2` (núcleo neutro), `V-3` (fluxos operacionais da Apostila, S-89/S-140, Z-API e crise preservados), `V-6`/`V-7` (portão único DAV e concessão em 2 níveis).

---

## 0. Resumo Executivo da Auditoria (Fatos Medidos em 2026-12-11)

Auditoria estática e funcional sobre os **341 arquivos de produção** em `src/` (**114 componentes/páginas** da UI 1 e **97 serviços** em `src/services/`), **19 views SQL** e **29 tabelas de log/auditoria/interação**:

| Pilar | Achado Principal Medido | Impacto Esperado |
| :--- | :--- | :--- |
| **1. Legado Inútil + Funcionalidades/UI Redundantes** | **15 arquivos 100% mortos** (`~1.849 L`) + **5 redundâncias funcionais/UI diretas** (`ChatAgent` modal FAB, `CommunicationTab` antiga, CRUD/Z-API duplicado em `AgentModalHost`, botões duplicados `WorkbookManager` × `WorkbookToolbar`, `ProposalApprovalMicroUi` pós-ciclo simplificado) + **3 blocos maiores sob decisão** (`ActionDiagnosticPanel` `2.229 L`, `S38ProfilesTab` `286 L`, `SemanticDraggableGenerator` `1.483 L`). | Remoção segura de **`~2.700 a 6.700` linhas** de ruído, zero código zumbi e menos atrito cognitivo na UI 1. |
| **2. Log Canônico Efetivo 5 W's (Admin)** | Hoje fragmentado em **4 lugares** (`CommunicationLogPanel` limitado a 50 linhas fixas de 3 tabelas sem filtro; `AuthLogsPanel`; `CommunicationTab`; `ai_system_logs` com 20 linhas na `Visão Geral`), com `operationalReportService.ts` **órfão** e **10+ tabelas de auditoria/erros/bots sem visão alguma na UI 1**. | **1 painel unificado 5 W's** (`Quem / O quê / Quando / Onde / Por quê`) em `Admin → Log Canônico` com filtros reais, modo Humano/Técnico, severidade, busca e cobertura integral de mensageria + interações + ocorrências técnicas. |
| **3. Micro-ações × Modais × Permissões** | Apenas **3 dos 114 componentes** da UI 1 consultam `usePermissions`. Encontradas **8 lacunas concretas**: `SHOW_MODAL` sem validação por modal (`FALLBACK_PERMISSIONS` abre `profile_links`/`publishers`), `AgentModalHost` sem guarda e com bug divergente em impedimentos, `WorkbookManager`/`WorkbookToolbar` sem `usePermissions`, botão `🧹 Limpar designação` em `ActionControlPanel` sem guarda, `App.tsx` aba `Publicadores` sem guarda de escrita, `ChatAgent` FAB sem `canViewTab('agent')`, e **5 ações faltando** em `permissionService`/`PermissionManager`. | Fechamento de **100% das brechas de UI/permissão** (fail-closed) com matriz única auditável + testes unitários cobrindo cada guarda. |

---

## 1. Pilar 1 — Limpeza de Legado Inútil & Funcionalidades/Componentes-UI Redundantes

### 1.1 Faixa 1A — Código 100% Morto / Inalcançável (Risco Zero · ~1.849 linhas em 15 arquivos)
Comprovadamente sem nenhum caminho alcançável em runtime a partir de `index.html`, `conversa.html` ou `mobile.html`:

| Grupo | Arquivos | Linhas | Evidência / Ação |
| :--- | :--- | :---: | :--- |
| **Cluster zumbi Z-API Audit/SmartManager** | `src/components/admin/ZApiAuditPanel.tsx` (`145`), `CustomPushModal.tsx` (`116`), `ZApiSmartManagerModal.tsx` (`335`), `src/services/zapiSmartManagerService.ts` (`126`) | `722` | `ZApiAuditPanel` tem `0` importadores; os outros 3 só são referenciados dentro do próprio cluster morto. **Remover os 4.** |
| **Componentes React mortos do Chat Drawer** | `src/components/ui/FloatingMicroUiHost.tsx` (`314`), `ChatActionChips.tsx` (`85`), `PostResponseActions.tsx` (`62`) | `461` | Comentários explícitos em `TemporalChat.tsx` confirmam substituição por `LeftPanelActions` e `RightPanelDetails`; sobrevivem apenas por `import type`. **Extrair ~25L de tipos para `src/components/ui/agentDrawerTypes.ts` e remover os 3 componentes.** |
| **Componentes RM e Micro-UI órfãos** | `src/components/rm/RmReportForm.tsx` (`120`), `src/components/rm/RmS1ReportEditModal.tsx` (`177`), `src/components/ui/PartCompletionMicroUi.tsx` (`87`) | `384` | `0` importadores em produção e testes. **Remover os 3.** |
| **Serviços e tipos órfãos** | `src/services/agentIntentCatalog.ts` (`151`), `src/services/onboardingTokenService.ts` (`51`), `src/lib/ai/types.ts` (`49`), `src/services/workbookOverviewQueryService.ts` (`6`), `src/services/workbookOverviewQueryServiceCore.ts` (`25`) | `282` | `0` importadores em produção (`workbookOverviewQueryServiceCore` só tem teste órfão). **Remover os 5 + teste órfão correspondente.** |

> **Explicitamente PRESERVADOS (NÃO são lixo):**
> - `src/core/index.ts` (`17 L`) — Barrel canônico consumido pela UI 4 (`desktop-ui` via `@rvm/core`).
> - `src/services/operationalReportService.ts` (`69 L`) — Será ativado/estendido no Pilar 2 (Log Canônico 5 W's).
> - `src/test/componentTestUtils.ts` e `src/test/factories.ts` — Infraestrutura de testes.

---

### 1.2 Faixa 1B — Funcionalidades e Componentes-UI Redundantes (Consolidação / Remoção Direta)

| # | Redundância Detectada | Arquivos Envolvidos | Problema Atual | Ação Proposta |
| :---: | :--- | :--- | :--- | :--- |
| **R1** | **Modal flutuante `ChatAgent` (FAB 🤖) vs Aba `🤖 Agente` + UI 2** | `src/components/ChatAgent.tsx` (`382 L`), `src/App.tsx` (FAB L825–858), `src/services/agentService.ts` (parte exclusiva) | Redundante com `PowerfulAgentTab`/`TemporalChat` e com a UI 2 (`Conversa RVM`). Ainda fura permissões (aparece para todo usuário sem `canViewTab('agent')`), chumba `accessLevel = 'publisher'` e recebe props `initialCommand`/`initialWeekId` inexistentes. | **Remover FAB + `ChatAgent.tsx`** e enxugar de `agentService.ts` funções só usadas por `ChatAgent` (mantendo apenas tipos/helpers realmente usados por `TemporalChat`/`contextBuilder`). |
| **R2** | **Aba `💬 Comunicação` (`CommunicationTab.tsx`) vs Z-API + Log Canônico Admin** | `src/components/CommunicationTab.tsx` (`463 L`), `src/App.tsx`, `src/services/permissionService.ts`, `PermissionManager.tsx` | Mistura fila legada `notifications` de WhatsApp Web manual (`window.open`), `activity_logs` e recorte de 14 dias de `audit_log` (`AGENT_*`), competindo diretamente com o Log Canônico 5 W's do Admin e o despacho Z-API automático. | **Aposentar a aba `💬 Comunicação` após migrar**: (a) o `PushSubscribeButton` para um ponto discreto de perfil/header ou `PublisherHomeView`; (b) a visibilidade de `activity_logs` + `audit_log` para o **Log Canônico 5 W's** (Pilar 2). *(Manter funções de `communicationService.ts` usadas por `s89`/`s140`/Z-API intactas.)* |
| **R3** | **CRUD & Fluxo Z-API duplicados no `AgentModalHost.tsx`** | `src/components/AgentModalHost.tsx` (`442 L`) vs `App.tsx` + `WorkbookManager.tsx` | Copia toda a lógica de `savePublisher`/`deletePublisher`/`PublisherImpedimentModal` (já **divergente**: omite `reflectPublisherImpediments` e back-link de cônjuge!) e copia ~80 linhas do fluxo Z-API de `ManualReplacementModal` do `WorkbookManager`. | **Extrair serviço/hook único** (`executeManualReplacement` + `usePublisherCrud`) compartilhado entre `App`, `WorkbookManager` e `AgentModalHost`, eliminando a divergência silenciosa. |
| **R4** | **Botões de modais duplicados na Apostila (`WorkbookManager` × `WorkbookToolbar`)** | `src/components/WorkbookManager.tsx`, `src/components/WorkbookToolbar.tsx` | `Eventos Especiais`, `Necessidades Locais` e `S-140 Multi-Semanas` aparecem duplicados entre o cabeçalho do `WorkbookManager` e a `WorkbookToolbar` (além da 3ª via em `AgentModalHost`). | **Unificar em um único ponto de disparo** na Apostila (sem alterar o layout base da tabela/`WeekHorizonStrip`, respeitando `V-3`). |
| **R5** | **`ProposalApprovalMicroUi` (resíduo do ciclo de aprovação aposentado)** | `src/components/ui/ProposalApprovalMicroUi.tsx` (`188 L`), `src/components/TemporalChat.tsx` | A aba `Aprovações` foi aposentada em 2026-05-22 (ciclo simplificado fase E), mas o micro-UI de aprovar/rejeitar `PROPOSTA` permanece montado no `TemporalChat`. | **Confirmar em banco se ainda há partes `PROPOSTA` aguardando aprovação manual**; não havendo fluxo ativo, remover `ProposalApprovalMicroUi` e limpar gatilhos mortos no `TemporalChat`. |
| **R6** | **Relatórios duplicados dentro da Apostila (`ReportsTab` vs `ParticipationAnalytics`)** | `src/components/ReportsTab.tsx` (`159 L`), `src/components/ParticipationAnalytics.tsx` (`517 L`), `WorkbookManager.tsx` | Dois painéis de gráficos de designação montados dentro do mesmo `WorkbookManager` com métricas sobrepostas. | **Consolidar ou eliminar redundância** mantendo a visão mais completa (`ParticipationAnalytics`) ou separando claramente o propósito sem duplicar KPIs. |
| **R7** | **Seção `Visão Geral` obsoleta no `AdminDashboard.tsx` + `CostMonitor.tsx`** | `src/pages/AdminDashboard.tsx`, `src/components/admin/CostMonitor.tsx` (`132 L`) | Exibe textos em inglês/2024 ("Antigravity Admin Core", "Loading Intelligence", "Gemini 1.5 Flash", `ai_intent_cache` 50 linhas) e duplica `ai_system_logs` (20 linhas) fora do Log Canônico. | **Modernizar `Visão Geral`** para um resumo enxuto em PT-BR (Auditoria de Versão de Regras + FinOps real `v_ai_finops_monthly` + link rápido para alertas do Log Canônico 5 W's) e remover referências legadas a `Gemini 1.5 Flash`. |

---

### 1.3 Faixa 1C — Blocos Maiores (Decisões Registradas em 2026-12-11)

| # | Bloco | Pegada | Decisão do Responsável Epistêmico | Status |
| :---: | :--- | :---: | :--- | :---: |
| **D1** | **Sub-aba Admin `Diagnóstico`** (`ActionDiagnosticPanel` + `actionDiagnosticAgent*` + `visualDiagnosticService`) | **`2.229 L`** (4 arquivos + 1 teste) | **Remover completamente (`remove_all`)**. | ✅ Removido na Onda E1 |
| **D2** | **Aba `📖 S-38` (`S38ProfilesTab.tsx`)** | **`286 L`** (+ `curatorKnowledgeBaseService`) | **MANTER** — preserva a identificação de perfis organizacionais na S-38 para suporte futuro ao CRUD de perfis padrões + curador cruzando perfis identificados por apostila com perfis padrões associados aos publicadores. | 🛡️ Preservado |
| **D3** | **Gerador Semântico Arrastável (`SemanticDraggableGenerator` + `semanticAgentService` + `semanticRulesService`)** | **`1.483 L`** (3 arquivos) | **MANTER** — parte do curador semântico que será evoluído em ciclo futuro. | 🛡️ Preservado |

---

## 2. Pilar 2 — Log Canônico Efetivo na UI 1 para Admin (5 W's Completo)

### 2.1 Diagnóstico do Gap Atual
1. **Fragmentação em 4 telas**: `Admin → Log Canônico` (`CommunicationLogPanel.tsx`, só 50 linhas fixas de 3 tabelas, sem filtros, sem busca, sem paginação), `Admin → Autenticação` (`AuthLogsPanel.tsx`), `Admin → Visão Geral` (`ai_system_logs`, 20 linhas), `Comunicação` (`CommunicationTab.tsx`, `activity_logs` + `audit_log` parcial).
2. **View humana órfã**: `vw_operational_interaction_report` (`operationalReportService.ts`) nunca foi plugada na UI 1.
3. **10+ tabelas invisíveis para o Admin na UI 1**: `alert_notification_log`, `automation_bot_log`, `confirmation_portal_responses`, `availability_history`, `publisher_profile_history`, `announcement_history`, `ai_decision_log`, `whatsapp_queue`, `status_pdf_queue`, `audit_log` completo e `congregation_get_activity_log` (7 tabelas da Fase 6).

### 2.2 Arquitetura Alvo — Contrato Único dos 5 W's (Backend + Frontend UI 1)

#### Camada 1 — Migration Aditiva (`supabase/migrations/20261211XXXXXX_admin_canonical_5w_log.sql`)
Criar RPC `SECURITY DEFINER` **estritamente Admin** (`IF NOT public.is_admin() THEN RAISE EXCEPTION '42501'`):
- `public.admin_get_canonical_5w_log(p_days_back int DEFAULT 14, p_category text DEFAULT NULL, p_severity text DEFAULT NULL, p_channel text DEFAULT NULL, p_search text DEFAULT NULL, p_view_mode text DEFAULT 'all', p_limit int DEFAULT 100, p_offset int DEFAULT 0)`
- Retorna `{ total, summaryByCategory, summaryBySeverity, items: Canonical5WLogEntry[] }` com cada linha normalizada nos **5 W's**:
  - **WHEN (`Quando`)**: `occurred_at` (ISO), `occurred_at_brt` (`DD/MM/YYYY HH24:MI:SS`)
  - **WHO (`Quem` → `Alvo`)**: `who_actor` (autor real: publicador, Admin, SRVM, CS, Sistema/Cron/Robô), `who_actor_role`, `who_target` (publicador/destinatário afetado)
  - **WHAT (`O quê`)**: `category` (`MENSAGERIA | INTERACAO | DESIGNACAO | CADASTRO_PERFIL | DISPONIBILIDADE | AUTENTICACAO | AUTOMACAO_BOT | ERRO_TECNICO | IA_FINOPS | GOVERNANCA | CONGREGACAO`), `action_code`, `what_summary` (descrição clara em português), `status`, `severity` (`info | warn | error | critical`)
  - **WHERE (`Onde`)**: `where_channel` (`WhatsApp | Web Push | Portal Confirmação | UI 1 | UI 2 | UI 3 | UI 4 | Cron/Bot | Sync Externo | Banco/Trigger`), `where_entity_type`, `where_entity_id`, `week_id`, `source_table`
  - **WHY (`Por quê`)**: `why_reason` (motivo de recusa, justificativa de troca/impedimento, causa de erro técnico, regra/gatilho de disparo) + `technical_details` (JSONB expansível sob demanda para diagnóstico do Admin, **sem segredos/tokens**).

**Fontes unificadas na RPC (cobertura 100%):**
1. **Mensageria & Interações**: `zapi_dispatch_log`, `zapi_smart_interactions`, `push_dispatch_log`, `confirmation_portal_responses`, `message_dispatches`, `message_interactions`, `whatsapp_queue`, `status_pdf_queue`.
2. **Ocorrências Técnicas & Automação**: `ai_system_logs`, `alert_notification_log`, `automation_bot_log`, falhas (`status NOT LIKE 'SUCCESS%'` ou `dispatch_type = 'SYSTEM_ERROR'`) de mensageria/filas.
3. **Interações Operacionais & Cadastro**: `availability_history`, `publisher_profile_history`, `announcement_history`, `activity_logs`, `assignment_explanations`, `congregation_announcements`, `territory_records`, `month_closures`.
4. **Segurança, Governança & IA**: `auth_logs`, `transaction_logs`, `audit_log`, `circuit_overseer_access_codes`, `ai_decision_log`.

#### Camada 2 — Serviço + Painel UI 1 (`Admin → Log Canônico`)
- Evoluir `src/services/operationalReportService.ts` (ou criar `src/services/canonicalAdminLogService.ts` preservando a consulta humana `fetchOperationalInteractionReport` para relatórios/Conversa).
- Substituir o corpo limitado de `src/components/admin/CommunicationLogPanel.tsx` pelo painel **Log Canônico 5 W's (Admin)**:
  - **Toggle de Modo**: `Tudo (5 W's Completo)` · `Só Interações Humanas` · `Só Mensageria` · `Só Ocorrências Técnicas / Erros`.
  - **Filtros combináveis**: Período (`24h`, `7d`, `14d`, `30d`, `90d`), Categoria, Severidade, Canal/Origem e Busca textual livre (nome, parte, semana, erro, telefone).
  - **KPIs no topo**: Total no recorte · Erros/Alertas críticos · Interações/Recusas · Envios WhatsApp/Push · Execuções de Bots/Crons.
  - **Tabela 5 W's explícita**: colunas `Quando` · `Quem → Alvo` · `O quê` (com badge de categoria/status/severidade) · `Onde` · `Por quê`, + expansão inline com payload técnico (`source_table`, `entity_id`, `week_id`, `technical_details`) e botão "Copiar diagnóstico".
  - **Paginação real** (`Carregar mais` / páginas de `100` itens), **exportação JSON/CSV** e **Realtime opt-in** (toggle "Ao vivo", sem sobrecarregar com refetches cegos).
  - Mover o botão "🤖 Forçar Motor Z-API" da barra do Log para a sub-aba `Config. Z-API` (`ZApiConfigPanel.tsx`), onde pertence semanticamente.

---

## 3. Pilar 3 — Completude & Qualidade da UI 1: Matriz Micro-ações × Modais × Permissões

### 3.1 Mapa Completo de Brechas e Inconsistências Encontradas

| # | Componente / Serviço | Brecha / Defeito Encontrado | Correção Cirúrgica |
| :---: | :--- | :--- | :--- |
| **P1** | `agentActionService.ts` (`SHOW_MODAL`) + `AgentModalHost.tsx` | `SHOW_MODAL` está liberado no `FALLBACK_PERMISSIONS` e aceita **qualquer** `modal` sem checar permissão! Um não-admin consegue disparar `profile_links` (admin-only), `publishers`, `territories`, `workbook_import`, `events`, `local_needs` ou `manual_replacement`. | Criar matriz central `MODAL_PERMISSION_REQUIREMENTS` verificada **em dupla barreira**: (1) dentro do `case 'SHOW_MODAL'` em `agentActionService.ts` e (2) no guarda de entrada do `AgentModalHost.tsx` (fail-closed com mensagem clara de acesso negado). |
| **P2** | `permissionService.ts` (`ADMIN_ONLY_ACTIONS` + `FULL_ADMIN_PERMISSIONS` + `FALLBACK_PERMISSIONS`) | `RESOLVE_PENDING_LINKS` está **fora** de `ADMIN_ONLY_ACTIONS`. E 5 `AgentActionType` (`QUERY_COOLDOWN_STATUS`, `QUERY_LAST_PARTICIPATION`, `QUERY_PENDING_WEEKS`, `QUERY_ANALYTICS`, `RESOLVE_PENDING_LINKS`) estão ausentes das listas de permissão. | Adicionar `RESOLVE_PENDING_LINKS` a `ADMIN_ONLY_ACTIONS`, sincronizar as 45 `AgentActionType` em fonte única (`ALL_AGENT_ACTIONS`) compartilhada por `permissionService.ts` e `PermissionManager.tsx`. |
| **P3** | `PermissionManager.tsx` | `ALL_ACTIONS` desatualizado (40 vs 45 ações), permite marcar `MANAGE_PERMISSIONS` em policy não-admin sem aviso, e `TAB_LABELS` omite `s38-profiles`. | Consumir `ALL_AGENT_ACTIONS` + `ADMIN_ONLY_ACTIONS` da fonte única (desabilitando ações admin-only com badge explicativo) e completar `TAB_LABELS`. |
| **P4** | `WorkbookManager.tsx` + `WorkbookToolbar.tsx` | Não consome `usePermissions`; só checa `isAdmin` em 2 botões e `canSendZap` em `Publicar`. Qualquer usuário com leitura na aba `workbook` vê botões destrutivos/de escrita (Upload Excel, Importar JW.ORG, Gerar, Reset em Lote, Eventos, Necessidades Locais, Editar Parte, Troca Manual). | Integrar `usePermissions(profile)` no `WorkbookManager` e passar flags explícitas (`canImport`, `canGenerate`, `canEditPart`, `canClearWeek`, `canManageEvents`, `canManageLocalNeeds`, `canSendZap`) para `WorkbookToolbar`, `WorkbookTable` e os modais — ocultando/bloqueando ações não permitidas. |
| **P5** | `ActionControlPanel.tsx` (L588) | Botão `🧹 Limpar designação` (escreve via `workbookManagementService.updatePart`) aparece para todo Ancião com `showControlPanel = true`, sem verificar permissão de edição de parte (`MANAGE_WORKBOOK_PART` / `ASSIGN_PART`). | Receber prop `canEditPart: boolean` (derivada de `permissions.canAgentAction('MANAGE_WORKBOOK_PART') || permissions.canAgentAction('ASSIGN_PART')`) e esconder o botão destrutivo para quem só tem leitura. |
| **P6** | `App.tsx` (Aba `Publicadores` + FAB `ChatAgent`) | (a) Aba `Publicadores` renderiza `+ Novo Publicador`, `🔍 Verificar Duplicatas`, `Editar` e `Excluir` sem checar `permissions.canAgentAction('UPDATE_PUBLISHER')` / escrita; (b) FAB `ChatAgent` ignora `canViewTab('agent')`. | (a) Proteger ações de escrita na aba `Publicadores` (modo somente-leitura para quem não pode editar); (b) remover FAB `ChatAgent` (R1). |
| **P7** | `TemporalChat.tsx` (Micro-UIs no `RightPanelDetails`) | `PublisherQuickEditMicroUi` checa `UPDATE_PUBLISHER + canSeeSensitiveData`, mas revisar `AvailabilityUpdateMicroUi` (`UPDATE_AVAILABILITY`) e `ProposalApprovalMicroUi` (`APPROVE_PROPOSAL`/`REJECT_PROPOSAL` ou remoção em R5) para garantir simetria fail-closed e estados de erro/loading consistentes. | Padronizar checagem de permissão + feedback visual de erro/sucesso em todas as micro-UIs ativas do `TemporalChat`. |
| **P8** | `AgentModalHost.tsx` (Qualidade & Paridade de Impedimentos) | Ao salvar alteração de publicador com impedimento no `AgentModalHost`, não chama `reflectPublisherImpediments(...)` nem sincroniza back-link de cônjuge (diferente do `App.tsx`). | Resolvido definitivamente em **R3** ao unificar o hook de CRUD de publicadores. |

### 3.2 Matriz Canônica Alvo: Modal / Micro-UI → Permissão Requerida

| Modal / Superfície UI 1 | Permissão Exigida (Fail-Closed) |
| :--- | :--- |
| `profile_links` (`ProfileLinksPanel`) | `isFullAdmin()` (`ADMIN_ONLY_ACTIONS`) |
| `publishers` (visualizar) / (criar·editar·excluir) | `canViewTab('publishers')` / `canAgentAction('UPDATE_PUBLISHER')` |
| `workbook` (visualizar) / (editar parte · trocar publicador) | `canViewTab('workbook')` / `canAgentAction('MANAGE_WORKBOOK_PART') \|\| canAgentAction('ASSIGN_PART')` |
| `workbook_import` / Excel Upload | `canAgentAction('IMPORT_WORKBOOK')` |
| `GenerationModal` | `canAgentAction('GENERATE_WEEK')` |
| `BulkResetModal` | `canAgentAction('CLEAR_WEEK') \|\| canAgentAction('CLEAR_RANGE')` |
| `events` (`SpecialEventsManager`) | `canAgentAction('MANAGE_SPECIAL_EVENT')` |
| `local_needs` (`LocalNeedsQueue`) | `canAgentAction('MANAGE_LOCAL_NEEDS')` |
| `territories` (`TerritoryManager`) | `canViewTab('territories')` |
| `manual_replacement` (`ManualReplacementModal`) | `canAgentAction('ASSIGN_PART')` |
| `S89SelectionModal` / Publicar Z-API | `canSendZap()` |
| `CSClearanceModal` | `isFullAdmin()` |
| `ActionControlPanel` → `🧹 Limpar designação` | `canAgentAction('MANAGE_WORKBOOK_PART') \|\| canAgentAction('ASSIGN_PART')` |
| `AvailabilityUpdateMicroUi` | `canAgentAction('UPDATE_AVAILABILITY')` |
| `PublisherQuickEditMicroUi` | `canAgentAction('UPDATE_PUBLISHER') && canSeeSensitiveData()` |

---

## 4. Plano de Execução Gradual (Ondas E1 → E4) & Gates

| Onda | Escopo | Risco | Verificação Obrigatória |
| :--- | :--- | :---: | :--- |
| **E1 — Limpeza Segura (Faixa 1A + R1 + D1)** | ✅ **CONCLUÍDA (2026-12-11)**: removidos **22 arquivos** (`-4.689 L` líquidas: 15 arquivos mortos Faixa 1A + teste órfão + 5 arquivos D1 + `ChatAgent.tsx` FAB R1), extraído `src/components/ui/agentDrawerTypes.ts`, `D2`/`D3` preservados, `ProposalApprovalMicroUi` mantido condicional sob guarda. | Baixo | ✅ `329/329` testes PASS (`23` suítes, `0` FAIL) · `tsc --noEmit` Exit 0 · `vite build` Exit 0 · `deterministic-gate` `[GATE-OK]` |
| **E2 — Log Canônico 5 W's para Admin (Pilar 2)** | ✅ **CONCLUÍDA (2026-12-11)**: aplicada migration `20261211103000_admin_canonical_5w_log.sql` (`admin_get_canonical_5w_log` `SECURITY DEFINER` fail-closed `42501` unificando 20 fontes reais — `3.385` eventos/14d em produção), criados `canonicalAdminLogService.ts` + testes, renovado `CommunicationLogPanel.tsx` com os 5 W's + filtros + modos + paginação + CSV + Realtime opt-in, movidos gatilho Z-API e `PushSubscribeButton` para `ZApiConfigPanel.tsx`, modernizada `Visão Geral` (`R7`, removendo query morta `ai_system_logs`) e aposentada aba redundante `Comunicação` (`R2`, `-463 L`). | Baixo–Médio | ✅ `332/332` testes PASS (`23` suítes, `0` FAIL) · smoke fail-closed `42501` validado em produção · `tsc --noEmit` Exit 0 · `vite build` Exit 0 · `deterministic-gate` `[GATE-OK]` |
| **E3 — Matriz Permissões × Modais × Micro-ações (Pilar 3) + Ajustes Apostila** | ✅ **CONCLUÍDA (2026-12-11)**: implementados `P1–P8` + `R3`/`R4`/`R6` + ajustes da Apostila — `ALL_AGENT_ACTIONS` (`45` ações), `RESOLVE_PENDING_LINKS` em `ADMIN_ONLY_ACTIONS`, guarda fail-closed `canOpenAgentModal` em dupla barreira (`agentActionService` + `AgentModalHost`), consolidação `R3`, `usePermissions` em `WorkbookManager`/`WorkbookToolbar`/`WorkbookTable` (`P4`), `ActionControlPanel` (`P5`), `App.tsx`/`PublisherList` (`P6`), remoção dos botões duplicados no header da Apostila (`R4`), remoção de `ReportsTab.tsx` (`R6`, `-159 L`) e do botão redundante `Minhas Designações` da Apostila, e correção Fase 9 em `CSClearanceModal.tsx` (token individual por `publisher_id`, mantido na Apostila pelo princípio de localização funcional vs técnica). | Médio | ✅ `339/339` testes PASS (`23` suítes, `0` FAIL) · `tsc --noEmit` Exit 0 · `vite build` Exit 0 · `deterministic-gate` `[GATE-OK]` |
| **E4 — Revisão do Plano Mestre Multi-UI** | ✅ **CONCLUÍDA (2026-12-11)**: re-medida a linha de base real pós-saneamento (`321` arquivos prod em `src/`, `103` comp/páginas UI 1, `8` abas, `30` arquivos com escrita direta `supabase.from`, `-3.181` linhas líquidas desde `059752f`, `339/339` testes PASS) e atualizado [`plano-sync-funcional-e-ux-multi-ui-2026-12-11.md`](./plano-sync-funcional-e-ux-multi-ui-2026-12-11.md) incorporando o Princípio de Localização Funcional vs Técnica, o Log Canônico 5 W's no DAV (`F0`/`F1`), a blindagem `trigger-github-workflow` (`F4`) e a preservação do Curador S-38. | Baixo | ✅ `_ESTADO-ATUAL.md` (§43.88) atualizado + `deterministic-gate` `[GATE-OK]` |
