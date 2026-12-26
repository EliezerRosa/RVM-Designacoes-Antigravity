# Assinatura Viva de Agenda (`webcal://` / `.ics` — Modelo A) Multi-UI — Plano e Retomada

PENDENTE: Homologar e publicar Modelo A — Assinatura Viva de Agenda (`webcal://` / `.ics`) desacoplada nas 4 UIs via Actions DAV de permissão geral (`self` + delegação familiar) | id=CAL-WEBCAL-MULTI-UI | prioridade=P1 | arquivos=src/core/schedules/icsGenerator.ts,src/core/schedules/schedulesService.ts,src/core/actions/actionRegistry.ts,src/core/actions/visibilityResolver.ts,src/core/actions/schedulesHandlers.ts,src/features/conversa/ports/schedulesPort.ts,src/features/mobile/ui/ActionRunnerSheet.tsx,src/features/mobile/ui/CalendarWidget.tsx,src/components/MyAssignmentsPortal.tsx,api/calendar-feed.ts,supabase/functions/calendar-ics-feed/index.ts | aceite=Ondas C0-C3 entregues com token opaco 256 bits revogável (RLS USING false), 2 Actions DAV (calendar.getSubscriptionLink e calendar.rotateSubscriptionLink), UIs 1/2/3/4 100% desacopladas, feed /api/calendar-feed validado ao vivo (200 ativo e 404/410 após rotação), 0 erros type-check, 100% testes/build/gate e Graphify Update + Deploy.

**26/12/2026 - Preflight de publicacao: corrigido bloqueio indevido da UI4.** A URL do feed continua exclusivamente na UI1 canonica. Os clientes produtivos autorizados sao apenas os dois dominios Vercel oficiais (UI1-3 e UI4); preview, localhost em modo production e origens de terceiros sao negados antes do RPC. Teste isolado de origens cobre ambas as producoes, aliases preview, terceiros, localhost e ambiente test. Nenhum deploy/migration/WhatsApp.

**26/12/2026, 18h04 BRT - Google Agenda real: HOMOLOGADO (teste isolado).** Requisicao do Google as 16h13:53 HTTP 200 e captura inicial 16h20 confirmaram evento ficticio as 19h e ausencia de dia inteiro. Modificacao apenas da fixture no Supabase de teste as 16h20:46 para 20h (mesmo UID, HTTP 200, horario anterior ausente). Nova requisicao inequívoca Google as 17h54:24 HTTP 200 (latencia de atualizacao 1h33m38s); captura do operador as 18h04 confirmou visualmente leitura as 20h, ausencia preservada e horario antigo ausente, sem reimportacao. Teste comprova assinatura e atualizacao eventual, nao comprova entrega de notificacoes de lembrete. Outlook e Apple Calendar nao homologados; aguardar decisao sobre teste adicional. Token sintetico com limpeza em 28/12 16h10 BRT no maximo, sem publicar ou tocar dados reais. Evidencia privada no chat do operador; nao anexar capturas, dados pessoais ou link de token ao Git. Producao 1194f71 e Z-API intactos.

**26/12/2026 — Implementação autorizada e isolada (não publicada).** Checkpoint nos dois repos: `checkpoint-pre-calendario-webcal-2026-12-26` (RVM `630ac48`, Desktop `da81338`). O usuário aprovou C0–C3, janela móvel -7/+120, sem atalho S-89 e sem qualquer alteração Z-API/WhatsApp. Implementação em `feat/calendar-live-ics` nos dois repositórios.

**Contrato de segurança revisado:** assinatura externa de leitura, emissão/rotação/revogação após confirmação explícita DAV. Token aleatório 256 bits, tabela sem acesso por clientes anon/authenticated; feed service-role apenas com token validado. Vínculo do ator e delegação atual revalidados a cada consulta; links revogados cumulativamente ao mudar vínculo/permissão. Para familiar exige can_confirm_assignments; ausência somente se can_register_absence. Filtro adicional da agenda externa exige semana publicada e status ativo, remove motivos/notas/localizações privadas; exportação avulsa antiga permanece. Sem token no histórico Conversa, cache HTTP no-store, segredo em corpo POST upstream; logs de plataforma devem ser revisados antes de publicar. Google exige cadastro inicial via navegador desktop; Apple/Outlook têm assinatura própria; atualização externa não é instantânea. C0–C3 codificados, migration e Edge Function apenas em branch. PostgreSQL sintético validou emissão, delegação, exclusão de propostas, cancelamento, rotação e revogação; endpoint HTTP simulado 200/404. Nenhum teste de WhatsApp real, migration ou deploy.

**Bloqueio de publicação:** ocorreu um achado adicional no controle legado de autorização. O detalhe técnico foi comunicado privadamente ao operador; não publicar nem modificar os fluxos legados sem autorização específica. Validar a segurança do ambiente de homologação antes de liberar integrações familiares. Nenhuma consulta indevida nem alteração em produção. Validação local não equivale a teste nos clientes externos.

**26/12/2026 — Correção separada autorizada às 08:11 BRT.** Branch local `fix/calendar-family-authorization` a partir de `630ac48`, migration aditiva `20261226111500_calendar_family_authorization.sql`. Contratos legítimos preservados; testes em PostgreSQL local sintético com papéis reais simulados e integração à branch da agenda viva aprovados, inclusive revogação de familiar. Publicação isolada no Supabase autorizada às 08:43 BRT e verificada. Migration `20261226111500` aplicada sozinha em transação, registro verificado e 154 versões anteriores preservadas. Sem alteração de Z-API, 15 Edge Functions intactas e sem mudança no núcleo compartilhado. A agenda viva permanece pendente, migration `20261226104500` não aplicada; verificar ordem de migrations na futura implantação e nunca reparar versões antigas sem aprovação. Push público autorizado e verificado em 1194f71.

**26/12/2026 - Homologacao isolada (sem publicacao).** Main de seguranca 1194f71 integrada nesta branch. A agenda ainda nao foi aplicada: migration renomeada de 20261226104500 para 20261226120000, apos a correcao. O link e o proxy agora exigem configuracao explicita e falham antes de emitir token ou encaminhar requisicao quando origem/banco divergem. Modo test nao aceita origem nem banco produtivo; preview nao usa configuracao production. A homologacao HTTP+SQL local usou apenas loopback, PostgreSQL descartavel, dados ficticios e adaptador de teste (nao a Edge Function real do Supabase); comprovou evento com horario e dia inteiro, UID estavel, edicao, cancelamento, privacidade e revogacao. O Supabase nao tem development branch. Nenhuma alteracao de producao ou calendario externo. Para teste externo: configurar VITE_CALENDAR_MODE=test, VITE_CALENDAR_FEED_ORIGIN, VITE_CALENDAR_SUPABASE_URL e VITE_SUPABASE_URL/ANON_KEY do projeto de teste; no proxy CALENDAR_MODE=test, CALENDAR_FEED_ORIGIN, CALENDAR_SUPABASE_URL e SUPABASE_URL correspondente. Nunca usar credenciais/dados produtivos. Homologar a Edge Function e Google/Apple/Outlook com conta de teste antes de ativar; verificar logs de token. WhatsApp preservado.

**26/12/2026 - Homologacao Supabase externa aprovada (somente ambiente de teste).** Projeto Free rvm-agenda-homologacao (uqmrmbreqtshuobuoprk, sa-east-1), criado com aval expresso; organizacao Free confirmada antes/depois, sem custo adicional. Fixture minima sintetica: seis identidades Auth, quatro partes, SQL exato das migrations 20261226111500 e 20261226120000 registradas somente nesse banco; apenas Edge calendar-ics-feed v1. Cadastro publico desligado e autoconfirm restaurado. Teste real: login de tres atores; anon 401, escopo alheio 403, tabela de tokens 403; Edge titular/familiar 200, token aleatorio 404, filtros, horario e dia inteiro, alteracao/cancelamento do mesmo UID, revogacao titular/familiar 404. Proxy ICS executado localmente contra a Edge remota. Playwright/Edge em loopback: componentes reais Portal/UI1, painel shell Conversa/UI2 e mobile/UI3, Drawer UI4; consentimento negado nao emite link, permissao de UI real consultada via RPC, link aponta exclusivamente ao teste, feed 200 e revogacao 404. A UI2 inicialmente bloqueou corretamente ator sem gate. Nao equivale a homologacao integral dos quatro shells nem a assinatura nos clientes Google/Apple/Outlook. Fixture restaurada e zero tokens ativos. Producao 1194f71, 155 migrations, 15 Edge Functions (mesmas versoes e hashes), sem agenda, WhatsApp intacto. Faltam endpoint HTTPS publico exclusivamente sintetico e assinaturas reais externas; previa do projeto Vercel RVM tem SSO/protecao e nao deve ser exposta. Uso de projeto Vercel separado somente apos aval, sem mudar o projeto produtivo.

**Registro de 23/12/2026 · base `45517c2` · PLANO SEGURO REGISTRADO (NENHUM CÓDIGO ALTERADO).**

Este documento preserva o plano completo do **Modelo A (`webcal://` / `.ics`) desacoplado por UX nas 4 UIs**, as **3 decisões rápidas pendentes** antes da execução e o **prompt inicial integral** que originou a proposta. A abertura desta tarefa não autoriza alterações de código, migrations ou deploys sem confirmação explícita do operador.

---

## Como retomar em qualquer IDE ou IA

1. Seguir o `AGENTS.md`, verificar `npm run graphify:status` e ler os dois estados canônicos (`_ESTADO-ATUAL.md` e `memories/repo/_ESTADO-ATUAL.md`).
2. Localizar esta tarefa com `npm run graphify:tasks -- CAL-WEBCAL-MULTI-UI`.
3. Antes de iniciar qualquer código, confirmar com o operador as **3 decisões abertas** listadas na Seção 6 deste registro e criar tag de checkpoint Git (`checkpoint-pre-calendario-webcal-YYYY-MM-DD`).
4. Consultar o grafo (`npm run graphify:query`) sobre `calendar.exportIcs`, `DELEGABLE_SELF_ACTION_IDS`, `ActionRunnerSheet`, `CalendarWidget` e `MyAssignmentsPortal` para validar eventuais mudanças ocorridas desde `45517c2`.
5. Ao concluir, atualizar o status da tarefa, os estados canônicos, o `@rvm/core` na UI 4 (`desktop-ui`) se aplicável, rodar `npm run graphify:update` e `npm run graphify:deploy -- --refresh`, e preservar a seção **Prompt inicial integral** ao final.

---

## 1. Resposta Direta — Permissão Geral Única para Todas as UIs

O catálogo DAV em `src/core/actions/actionRegistry.ts` (`L790-L802`) já define `calendar.exportIcs` com:
- `requiredCapability: 'self'` (permissão geral automática para qualquer publicador autenticado e vinculado a `publisher_id`, sem configuração individual no Admin);
- `scopeRule: 'self_only'` (*fail-closed*: somente o próprio titular ou familiar delegante ativo);
- presença em `DELEGABLE_SELF_ACTION_IDS` (`src/core/actions/visibilityResolver.ts:L33-L42`);
- `uiExposure.shells: ['classic_rvm', 'conversa', 'mobile', 'desktop_suite']`.

Logo, **uma única camada de permissão geral no DAV atende as 4 UIs** adicionando **2 micro-funções atômicas** com o mesmo contrato:

| Action ID (DAV) | Kind | Risco | Confirmação | Permissão / Escopo | Delegação Familiar | Finalidade |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`calendar.getSubscriptionLink`** | `query` | `low` | Não | `self` / `self_only` | Sim (`DELEGABLE_SELF_ACTION_IDS`) | Obtém (ou cria na 1ª chamada, de forma idempotente) `{ httpsUrl, webcalUrl, googleCalendarUrl, hasActiveToken, createdAt, lastUsedAt, publisherId, publisherName }`. |
| **`calendar.rotateSubscriptionLink`** | `mutation` | `medium` | **Sim** | `self` / `self_only` | Sim (`DELEGABLE_SELF_ACTION_IDS`) | Revoga imediatamente o token anterior e emite um novo token opaco de 256 bits (ou apenas revoga quando `revokeOnly: true`). |

**Diferencial de produto:** o app externo de terceiros não trabalha com assinatura viva `webcal://` para publicadores (concentra tudo dentro do app próprio e em exportações administrativas); o Modelo A coloca o RVM à frente, mantendo RVM + Apoio + Fim de Semana + TP + Ausências (+ Delegação Familiar) atualizados automaticamente no Google Agenda, Apple Calendar e Outlook a custo `$0`, sem OAuth de escopo sensível nem verificação da Google Cloud.

---

## 2. Arquitetura Geral Desacoplada e Segurança do Feed (`webcal://`)

- **Tabela `public.calendar_subscription_tokens`:** `RLS USING (false)` (nenhum cliente `anon` ou `authenticated` lê diretamente). Acesso exclusivo via RPCs `SECURITY DEFINER` com `SET search_path = public, pg_temp`:
  - `calendar_get_or_create_subscription_token(p_publisher_id)` — valida `auth.uid()` → `publisher_id` próprio ou `is_active_family_delegate(..., 'any')`; gera token opaco de 256 bits (`encode(gen_random_bytes(32), 'hex')`).
  - `calendar_rotate_subscription_token(p_publisher_id, p_revoke_only)` — marca `revoked_at = now()` no token anterior e cria novo token (se `p_revoke_only = false`).
  - `calendar_get_feed_by_token(p_token)` — executável exclusivamente por `service_role`; retorna feed do publicador ou vazio/erro se revogado/inexistente.
- **Endpoint do Feed (`$0`):**
  - Supabase Edge Function `supabase/functions/calendar-ics-feed/index.ts` (`verify_jwt: false`, já dispõe de `SUPABASE_SERVICE_ROLE_KEY` nativo) valida `?t=<token>`, chama `calendar_get_feed_by_token`, gera `.ics` RFC 5545 via `generateIcsCalendar()` preservando `UID:<id>@rvm-designacoes.local` estável e adicionando `REFRESH-INTERVAL;VALUE=DURATION:PT1H` + `X-PUBLISHED-TTL:PT1H` (RFC 7986).
  - Proxy fino opcional na Vercel `api/calendar-feed.ts` redirecionando/repassando para a Edge Function, entregando URL limpa no domínio da aplicação sem precisar da `SERVICE_ROLE_KEY` na Vercel.
- **Travas de privacidade e blindagem:**
  - Zero PII na URL (apenas `?t=<token>`) e zero telefones/e-mails/notas pastorais no conteúdo `.ics`.
  - Cabeçalhos obrigatórios: `Content-Type: text/calendar; charset=utf-8`, `Content-Disposition: inline; filename="rvm-agenda.ics"`, `Cache-Control: private, max-age=900`, `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`.
  - Proibido logar o valor de `t=<token>` em console ou Sentry.
  - Token revogado responde imediatamente `404/410`.

---

## 3. Desacoplamento Específico por UX (4 Interfaces Independentes)

Nenhuma UI importa componente de outra UI — todas consomem exclusivamente `@rvm/core` (`calendar.getSubscriptionLink` e `calendar.rotateSubscriptionLink`):

1. **UI 3 (Mobile / Android Launcher · `src/features/mobile/`):**
   - `ActionRunnerSheet.tsx` (`L1696-L1708`, mini-app `Calendário / Agenda`): adiciona bloco **"Sincronizar Automaticamente no Celular"** com `📅 Assinar no Google Agenda` (`https://calendar.google.com/calendar/r?cid=webcal%3A%2F%2F...`), `🍎 Assinar no Calendário do Celular (iOS / Outlook)` (`webcal://...`), `📋 Copiar link de assinatura`, `⬇️ Baixar .ics avulso` (mantido) e `🔄 Renovar link privado` (com confirmação). Respeita automaticamente o contexto selecionado no `FamilyContextBar` (`👤 Agenda de <Familiar>`).
   - `CalendarWidget.tsx`: botão discreto `⇄` / `📅` ao lado do botão `+` já existente para abrir o sheet de sincronização em 1 toque.
2. **UI 2 (Conversa RVM · `src/features/conversa/`):**
   - Intenções conversacionais (`L0` + `L1.5` gratuito): *"sincronizar minha agenda"*, *"assinar no Google Agenda"*, *"conectar agenda do meu filho"*, *"renovar link da minha agenda"*.
   - `schedulesPort.ts` + card `MicroPanel` / modal leve com os botões de 1 toque + `🔄 Renovar link` via `action-preview` obrigatório (`sim`/`não`).
3. **UI 4 (`desktop-ui` · Suite Desktop):**
   - Sync de `vendor/rvm-core/` + novo `CalendarSyncDrawer.tsx` (`<= 250 L`, guarda `<= 500 L` e invariantes `V-6`/`V-7`/`V-8`) dentro do módulo `Home` (`ui4Module: 'home'`), integrado ao `FamilyContextSwitcher`.
4. **UI 1 (RVM Clássico · `index.html`):**
   - Botão discreto `📅 Sincronizar Agenda` exclusivamente em `src/components/MyAssignmentsPortal.tsx` abrindo modal leve próprio, mantendo **100% intactas as 8 abas** (invariante `V-3`).

---

## 4. Plano em 4 Ondas Reversíveis

- **Onda C0 (Checkpoint, SQL & Feed):** tag Git pré-execução; migration aditiva `calendar_subscription_tokens` + 3 RPCs `SECURITY DEFINER` (com `-- Rollback:`); Edge Function `calendar-ics-feed` publicada; proxy fino `api/calendar-feed.ts`.
- **Onda C1 (Núcleo `@rvm/core` DAV):** `buildCalendarSubscriptionUrls()`; suporte opcional `REFRESH-INTERVAL` em `icsGenerator.ts`; registro de `calendar.getSubscriptionLink` e `calendar.rotateSubscriptionLink` (`122 → 124` ações DAV, ambas `self`/`self_only` e em `DELEGABLE_SELF_ACTION_IDS`) + testes unitários.
- **Onda C2 (UI 2 & UI 3):** integração desacoplada na UI 2 (`schedulesPort` + `MicroPanel`/modal + `L0`/`L1.5`) e na UI 3 (`ActionRunnerSheet` + `CalendarWidget` + `FamilyContextBar`) + testes dedicados.
- **Onda C3 (UI 1 & UI 4 + Fechamento):** `MyAssignmentsPortal.tsx` (`V-3` intacta); sync `@rvm/core` e `CalendarSyncDrawer` no `Home` da UI 4 (`desktop-ui`); validação integral, memórias, push e `Graphify Update + Deploy`.

---

## 5. Critérios Objetivos de Aceite

- `0` erros em `npm run type-check`, `50/50` em `npm run test:gate`, `100%` PASS em `npm test` e `vite build` Exit `0`.
- `desktop-ui`: `@rvm/core` sincronizado (`verify:core` OK), `0` arquivos `> 500 L`, testes e build verdes.
- Teste ao vivo em `/api/calendar-feed?t=<token>`: HTTP `200`, `Content-Type: text/calendar; charset=utf-8`, `BEGIN:VCALENDAR` válido, e HTTP `404/410` imediato após rotação do token.
- Zero vazamento de marca externa, PII ou token nos arquivos versionados e logs (`[GATE-OK]`).
- Paridade SHA-256 em `_ESTADO-ATUAL.md` ≡ `memories/repo/_ESTADO-ATUAL.md`, árvore limpa, `git push` e `Graphify Update + Deploy` confirmados.

---

## 6. Decisões Pendentes Antes de Executar

1. **Escopo de entrega:** executar todas as ondas (**C0 → C3**, 4 UIs) de uma vez, ou iniciar por **C0 + C1 + C2 (UI 2 e UI 3)** e deixar UI 1/UI 4 para o bloco seguinte?
2. **Atalho avulso no cartão S-89:** incluir também o link `➕ Salvar só esta parte no Google` (`calendar.google.com/calendar/render?action=TEMPLATE`) no cartão S-89, ou manter o foco apenas na assinatura viva completa (`webcal://`)?
3. **Janela do feed assinado:** confirmar **últimos 7 dias + próximos 120 dias**?

---

## Prompt inicial integral

As transcrições abaixo preservam exatamente a cadeia de prompts do operador (23/12/2026) que gerou a análise e este plano.

~~~text
[Prompt 1 — 23/12/2026 13:50]
Obrigado! Excelente exposição!
Considere sobre "Minha Agenda (calendar-export-ics): arquivo real .ics (text/calendar;charset=utf-8) pronto para importar direto no Google Agenda / Apple Calendar / Outlook.":
1. Import imediato automático
2. Modal/? de permissão e login(?), não sei como, tem como?

[Prompt 2 — 23/12/2026 14:06]
Crie plano seguro para implementação: Modelo A - desacoplado para cada UX:
1. Não sei ao certo, como seria a solução para a UI 3 - talvez, uma Action de permissão geral valeria para todas as UI's?

[Prompt 3 — 23/12/2026 14:51]
Salve como pendência visível para todas as IA's + todas as IDE´s, inclusive com o prompt incial que gerou esta sua resposta/plano
~~~

### Homologacao HTTPS isolada (26/12/2026)

- Vercel Hobby: projeto separado rvm-agenda-homologacao (sem Git, somente codigo do proxy ICS); Supabase Free de teste uqmrmbreqtshuobuoprk; nenhum dado real.
- Endpoint https://rvm-agenda-homologacao.vercel.app/api/calendar-feed, deployment READY dpl_99aJ7TT84FkvEGEignMMA5SThwWc.
- Edge Vercel rejeita fetch redirect:error. Corrigido para redirect:manual; status 3xx continua rejeitado pelo tratamento de !res.ok, HTTP 503; teste de regressao confirma.
- HTTPS real: HTTP 200 text/calendar, cache no-store/private, 2 eventos sinteticos (designacao e ausencia); alteracao 19h -> 20h preservou UID; cancelamento removeu apenas a designacao; token invalido e revogado retornaram 404. Fixture restaurada; token revogado.
- Teste pontual 4/4 e type-check aprovados. Nao equivale a teste de inscricao nativa Google/Apple/Outlook; pendente teste do cliente e latencia de atualizacao.
- Producao RVM preservada: Vercel/Graphify main 1194f71, 155 migrations, 15 Edge Functions; migration/funcao de agenda viva ausentes; WhatsApp/Z-API intactos. Sem push da branch de agenda.
