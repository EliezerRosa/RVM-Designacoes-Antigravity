# Plano de Arquitetura — Contas Vinculadas e Delegação Familiar no RVM (Multi-UI)

> **Data**: 2026-12-22  
> **Status**: **ONDAS D0, D1 e D2 IMPLEMENTADAS E VALIDADAS (`2026-12-22`)** · **Onda D3 opcional/adiada**  
> **Escopo**: Permitir que familiares autorizados (cônjuges e pais/responsáveis) consultem e executem ações legítimas em nome de outro membro da família (confirmação/recusa de designações RVM e de apoio, envio de relatório S-4, registro de ausências) com governança explícita, auditoria 5 W's e impacto entregue nas **4 UIs (UI 1, UI 2, UI 3 e UI 4)**.

---

## 1. Diagnóstico do que Já Existe no RVM (Fundação Pronta, Ainda Inativa)

Uma auditoria direta no banco em produção e no grafo de código confirmou que o RVM **já possui a fundação de banco e DAV** criada em `2026-11-30` (`20261130020000_o1b_secretariat_m4_and_bloco1.sql`), porém com **`0` delegações cadastradas** e desconectada das designações de Meio de Semana e das 4 UIs:

1. **Tabela pronta**: `public.family_delegations` (`congregation_id`, `delegator_publisher_id`, `delegate_publisher_id`, `can_confirm_assignments`, `can_submit_report`, `can_register_absence`, `notes`, `is_active`, `created_by`, `created_at`, `updated_at`).
2. **Helper SQL de autorização pronto**: `public.is_active_family_delegate(p_delegator_id text, p_permission text)` — aceita `'confirm'`, `'report'` e `'absence'`.
3. **RPC & Ação DAV de escrita prontos**: `public.secretariat_set_family_delegation(...)` exposta como ação DAV `directory.setFamilyDelegation` (`src/core/secretariat/secretariatService.ts:L181` + `src/core/actions/secretariatHandlers.ts:L176`).
4. **RPCs que JÁ honram `is_active_family_delegate` hoje**:
   - `secretariat_submit_s4_report` (`'report'`)
   - `secretariat_upsert_absence` e `secretariat_delete_absence` (`'absence'`)
   - `schedules_confirm_support_slot` (`'confirm'`)

### Lacunas Reais (Por que Ainda Não Funciona Ponta a Ponta)
- **Designações RVM (Meio de Semana) e Calendário**: `get_my_workbook_parts()`, `create_confirmation_portal_token()`, `submit_confirmation_portal_response()`, `request-fsm-role-inversion`, `respond-fsm-role-inversion` e `calendar_get_my_feed()` ainda aceitam apenas o próprio `publisher_id` logado — **não** consultam `is_active_family_delegate(..., 'confirm')`.
- **Sem RPC de leitura para o frontend**: não existe `family_list_my_context()` para listar quem o usuário logado pode representar (delegantes) e quem o representa (delegados).
- **Zero exposição nas 4 UIs**: nenhuma das 4 interfaces (`UI 1`, `UI 2`, `UI 3`, `UI 4`) chama `directory.setFamilyDelegation` nem oferece seletor de contexto familiar.
- **Trilha de autoria em designações**: falta registrar explicitamente `actor_publisher_id` ≠ `target_publisher_id` nas respostas de confirmação/recusa RVM (e decidir se recusa por delegado em parte já `DESIGNADA` segue direta ou retida).

---

## 2. Regras de Governança e Segurança Recomendadas

1. **Opt-in Explícito e Granular (Nunca Implícito)**:
   - `spouseId` e `parentIds` no cadastro servem apenas como **sugestão assistida** na tela de configuração — **não** liberam ação automática sem linha ativa em `public.family_delegations`.
   - Permissões independentes por vínculo: `can_confirm_assignments`, `can_submit_report`, `can_register_absence` (e opcional `can_view_schedule`).
   - **Quem pode conceder/revogar**:
     - O próprio publicador delegante (para seu cônjuge ou responsável);
     - Admin Técnico ou portador de `congregation.admin` (essencial para menores e idosos **sem conta própria** no RVM).
2. **Trilha de Autoria Inequívoca (5 W's) e Transparência ao Titular**:
   - Toda ação feita por delegado grava `author_label = "<Nome do Delegado>"` distinto de `publisher_name = "<Nome do Titular>"`, exibido no sino como `Origem: App-Nosso (<UI>) · Registrado por: <Delegado>` e no texto como `(registrado por <Delegado>)`.
   - **Notificação espelho no WhatsApp**: ao confirmar ou recusar em nome do familiar, o recibo vai ao **Titular** (se tiver telefone, informando que `<Delegado>` registrou por ele) **e** ao **Delegado** que agiu — eliminando surpresas silenciosas.
3. **Limites de Segurança (O que Fica Bloqueado para Delegados)**:
   - **Privilégios, governança e acesso técnico (`V-6`/`V-7`)**: jamais delegáveis.
   - **Aceite/Recusa de inversão bilateral FSM (`respond-fsm-role-inversion`)**: manter **exclusivo do parceiro afetado** (ou exigir decisão explícita caso deseje liberar para pais de menores sem conta).
   - **Recusa de parte já confirmada (`DESIGNADA`) por delegado**: decidir antes da Onda D1 entre (a) aceitar como recusa legítima com notificação imediata ao titular, ou (b) aplicar retenção para decisão humana da liderança.
4. **Saneamento Cadastral Prévio (Higiene)**:
   - Corrigir o `1` vínculo `spouseId` órfão remanescente no cadastro;
   - Revisar contas `profiles` sem `publisher_id` vinculado (exceto conta técnica de Admin);
   - Opcionalmente preparar ativação assistida para famílias em que apenas 1 cônjuge ou apenas os pais possuem conta no RVM.

---

## 3. Efeito Detalhado em Cada Interface (Multi-UI) e Canais

### UI 1 — Painel Clássico (`index.html`, preservado por `V-3`)
- **Layout principal (`8` abas / Apostila)**: **0 alterações estruturais** (`V-3` intacta).
- **Modal de Publicador / Gestão de Vínculos**: bloco compacto *Delegações Familiares* (somente Admin/Secretário) listando sugestões de `spouseId`/`parentIds` com toggles 1-clique (`Confirmar partes`, `Relatório S-4`, `Ausências`) ligados à ação DAV `directory.setFamilyDelegation`.
- **Sino de Notificações (Admin)**: já passa a distinguir `Origem (canal) · Registrado por (autor)` de forma padronizada (`App-Nosso (Mobile/Desktop/Conversa)` vs. `App-Terceiros`).

### UI 2 — Conversa RVM (`conversa.html`)
- **NLU L0 (Custo `$0`)**: reconhecer entidades familiares mapeadas exclusivamente a delegantes ativos do usuário logado (ex.: *"partes da minha esposa"*, *"confirmar a parte de <Familiar>"*, *"enviar relatório de <Familiar>"*, *"registrar ausência de <Familiar>"*).
- **Card / Carrossel (`cardPlanner.ts` + `DocumentCarousel`)**: exibir selo explícito `👤 Em nome de <Nome do Familiar>` no topo do cartão S-89/Briefing.
- **Confirmação Contextual Obrigatória**: toda escrita em nome de terceiro cita explicitamente o nome do familiar antes de executar (`"Confirmar a parte de <Familiar> em <data>?"`).
- **Zero ruído para quem não delega**: se o usuário não representa ninguém, a UI 2 permanece 100% idêntica à atual.

### UI 3 — Celular Android (`mobile.html`)
- **Seletor Compacto de Pessoa (`MobileMyAssignmentsPanel.tsx` + `ActionRunnerSheet.tsx`)**: quando o usuário possui delegantes ativos, exibe uma barra discreta de pílulas no topo das telas pessoais (*Minhas Partes*, *Meu Relatório S-4*, *Minhas Ausências*): `[ Eu ] [ <Familiar 1> ] [ <Familiar 2> ]`. **Oculta** quando não há delegações.
- **Cartão "Minha Família" (dentro de *Meu Perfil*)**: permite ao próprio publicador ativar/desativar permissões para cônjuge/pais com 1 toque (via `directory.setFamilyDelegation`) e visualizar quem tem acesso ativo.

### UI 4 — Console Desktop Modular (`desktop-ui`, repo privado `V-8`)
- **"Minha Página" (`HomeModule.tsx`)**: novo subcomponente desacoplado `FamilyContextSwitcher.tsx` (preservando a guarda anti-monolito `<= 500 L`) permitindo alternar entre *Minha Página* e cada familiar representado nos 3 cartões acima da dobra (Próximas Designações 1-clique, Relatório S-4 1-clique e Ausências), com faixa visual clara `Atuando em nome de <Nome>` enquanto estiver no contexto do familiar.
- **Drawer de Publicador (`PublishersModule`)**: nova subseção `PublisherDelegationsSection.tsx` permitindo ao Secretário/Admin gerenciar `family_delegations` (especialmente útil para menores e idosos sem login próprio).
- **Zero impacto em `CORE_LOCK.json` fora do planejado**: novas ações DAV entram em `@rvm/core` e são sincronizadas via `sync-rvm-core.mjs`.

### WhatsApp (Z-API) & Portal Público S-89
- **WhatsApp Z-API**: manter estritamente **1 telefone = 1 identidade** nos botões interativos (evita ambiguidade). Como melhoria opcional (Onda D3), permitir *fallback* ou cópia informativa de S-89 para o responsável de menor **sem telefone próprio**, sempre com cabeçalho claro `👨‍👩‍👧 *Designação de <Filho(a)>*`.
- **Portal Público de Confirmação S-89**: manter token individual por `(part_id, publisher_id)`; se o delegado abrir via UI 2/3/4 autenticada, a RPC emite/consome o token validando `is_active_family_delegate(target_publisher_id, 'confirm')` e registrando `actor_publisher_id`.

---

## 4. Roadmap de Implementação em Ondas (Sob Demanda)

| Onda | Alvo | Entregas Concretas | Critério de Aceite |
| :--- | :--- | :--- | :--- |
| **D0 — Fundação de Leitura & Higiene** | SQL + `@rvm/core` DAV | Corrigir 1 `spouseId` órfão; criar RPC `family_list_my_context()` (delegantes, delegados e sugestões) + ação DAV `directory.listFamilyDelegations` + testes unitários. | Usuário logado lista seus delegantes/delegados com fail-closed (`42501` fora do próprio escopo). |
| **D1 — Extensão RVM & Calendário** | SQL + `lifecycleMessagingHandlers.ts` | Estender `get_my_workbook_parts(p_target_publisher_id?)`, `create_confirmation_portal_token`, `submit_confirmation_portal_response` e `calendar_get_my_feed` para aceitar delegado ativo (`'confirm'`), gravando autoria `Registrado por: <Delegado>` e recibo espelho ao titular. | Delegado confirma/recusa parte RVM com auditoria 5 W's; não-delegado ou revogado recebe `42501`. |
| **D2 — Exposição Multi-UI (UI 1, 2, 3, 4)** | `src/features/{conversa,mobile}`, `src/components/`, `desktop-ui` | Seletor familiar condicional nas UIs 2/3/4 (invisível se 0 delegações) + gestão visual em UI 1 e UI 4 (`FamilyContextSwitcher.tsx` / `PublisherDelegationsSection.tsx` mantendo `<= 500 L`). | Zero mudança visual para quem não usa delegação; fluxo completo 1-clique para quem usa. |
| **D3 — Opcional WhatsApp Menores sem Telefone** | `weekPublishService` / `zapiOrchestrator` | Fallback controlado de entrega S-89 para responsável quando menor/idoso não possui telefone, identificado explicitamente. | Menor sem telefone recebe aviso via responsável sem misturar identidade. |

---

## 5. Decisões Aprovadas e Aplicadas (`2026-12-22`)

1. **Escopo inicial de permissões**: **Aprovado — todas as 3 permissões** (`can_confirm_assignments`, `can_submit_report`, `can_register_absence`), informadas explicitamente no RPC `secretariat_set_family_delegation`.
2. **Recusa por delegado em parte já confirmada (`DESIGNADA`)**: **Aprovado — retenção para revisão humana da liderança** (`status` mantido como `'DESIGNADA'`, `needs_reassignment = TRUE`, `reassignment_kind = 'refusal'`, `reassignment_resolution = 'manual_decision'`, sino Admin + recibo espelho WhatsApp), implementada na migration `20261222181849_family_delegation_d0_d1.sql`.
3. **Inversão bilateral FSM (`Titular → Ajudante`)**: **Aprovado — mantida estritamente exclusiva do próprio titular/parceiro afetado** (jamais delegável; travada em `DELEGABLE_SELF_ACTION_IDS`, UI 2, UI 3, UI 4 e Edge Functions `request-fsm-role-inversion`/`respond-fsm-role-inversion`).
4. **Prioridade de UI**: **Aprovado — Ondas D0 + D1 + D2 entregues juntas** (SQL `20261222181849_family_delegation_d0_d1.sql`, `@rvm/core` com `122` ações DAV — `+directory.listFamilyDelegations`, `+self.getFamilyContext`, `+self.setFamilyDelegation` —, UI 1 `PublisherDelegationsPanel`, UI 2 `familyDelegationHelper`/`cardPlanner`/`l0Grammar`/`MicroPanel`, UI 3 `FamilyContextBar`/`MyFamilyDelegationCard`/`ActionRunnerSheet`/`MobileMyAssignmentsPanel`, UI 4 `FamilyContextSwitcher`/`PublisherDelegationsSection`). **Onda D3** (fallback WhatsApp para menores sem telefone próprio) mantida como opcional/futura.
