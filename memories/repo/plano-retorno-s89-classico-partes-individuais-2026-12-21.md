# Plano Permanente de Retorno — Unificação da Mensageria e Botões S-89 (Partes Individuais → Fluxo Clássico de Duplas)

> **Data de Elaboração**: 2026-12-21  
> **Status**: Memória Permanente de Contingência / Retorno (pronto para execução sob demanda; **não aplicado**)  
> **Documento Relacionado**: [`especificacao-zapi-s89-s140-emergencial-2026-12-18.md`](especificacao-zapi-s89-s140-emergencial-2026-12-18.md)  
> **Checkpoint Histórico Pré-Bifurcação**: tag Git `checkpoint-pre-zapi-emergencial-2026-12-18`  
> **Escopo**: Retornar as designações individuais de 1 titular (Tesouros, Joias, Discurso de Estudante, Nossa Vida Cristã, EBC Dirigente/Leitor, Oração Final e Presidente) à **mesma sistemática de mensageria, botões interativos, resumo consolidado e lembretes** hoje aplicada às duplas FSM e à Leitura da Bíblia — **sem afetar** o filtro de destinatários do S-140 nem a blindagem de origem das notificações.

---

## 1. Auditoria Empírica do Desacoplamento (Verificação por Grafo, não "Fé Bayesiana")

Antes de planejar o retorno, todo o grafo de chamadas foi auditado diretamente no código ativo (`HEAD f3d463c`).

### 1.1 O que está genuinamente desacoplado e 100% intacto

| Componente | Arquivo / Referência | Estado Real Verificado |
|---|---|---|
| **Emissor clássico S-89** | `src/services/zapiOrchestrator.ts` (`sendS89Direct`, `L738`) | **Intacto.** Não sofreu alteração na bifurcação; continua enviando imagem S-89 + texto + botões `✅ Confirmar`, `❌ Não Poderei`, botão de disponibilidade e (somente quando `canInvertTitularToHelper === true`) `🔄 Trocar p/ Ajudante`. |
| **Guarda de inversão FSM** | `weekPublishService.ts` (`L437`), `S89SelectionModal.tsx` (`L573`), `replacementOrchestratorService.ts` (`L1230`), `zapiOrchestrator.ts` (`L770`) | **Intacto.** Partes individuais de 1 titular têm `canInvertTitularToHelper = false` e **nunca** recebem botão de inversão Titular → Ajudante mesmo no fluxo clássico. |
| **Webhook de respostas** | `supabase/functions/zapi-smart-webhook/index.ts` | **`0` bloqueios de bifurcação.** Já processa `CONFIRMAR:<partId>` e `RECUSAR:<partId>` para qualquer parte (1 titular ou dupla), com recibo cordial, sino, troca automática e origem blindada. |
| **Resumo de próximas partes** | `src/services/publisherUpcomingAssignmentsService.ts` | **`0` filtros contra partes individuais.** Lista todas as designações futuras; apenas os 3 chamadores condicionam o disparo a `flow === 'CLASSIC_FULL'`. |
| **Os 3 pontos de disparo S-89** | `src/services/weekPublishService.ts` (`L453`/`L480`), `src/components/S89SelectionModal.tsx` (`L595`/`L644`), `src/services/replacementOrchestratorService.ts` (`L1239`/`L1263`/`L1298`) | **100% convergidos** em `zapiSimplifiedDispatchService.dispatchS89(...)`. Todos condicionam o resumo extra a `flow === 'CLASSIC_FULL'`: se o classificador retornar `'CLASSIC_FULL'`, os 3 caminhos + resumo religam automaticamente sem edição nos chamadores. |
| **UI 4 (`desktop-ui`)** | `desktop-ui/vendor/rvm-core/` | **`0` referências** à bifurcação; totalmente imune. |
| **Ponte de app nativo** | `api/open-app.ts` + `src/utils/nativeAppLauncher.ts` | **Totalmente isolada** em rota própria (`/api/open-app`). Fica inerte com custo zero se não for referenciada em botões. |

### 1.2 As 3 Ressalvas Reais (onde confiar no desacoplamento "no escuro" falharia)

1. **Duplicação da regra na Edge Function `cron-whatsapp-reminders/index.ts` (Deno)**:
   - Como Edge Functions Deno não importam `src/core/dispatch/assignmentDispatchClassifier.ts`, a regra de elegibilidade foi **duplicada manualmente** em `isPartEligibleForReminders()` (`supabase/functions/cron-whatsapp-reminders/index.ts:L31-L64`), atuando em **2 bloqueios**:
     - `L366` (`runContinuousReminderCycle`): cobrança de 72h para partes `PROPOSTA`.
     - `L1215` (`runDailyCycle`): lembretes `D-9`, `D-7` e `D-2` para partes `PROPOSTA`/`DESIGNADA`.
   - **Risco sem este plano**: reverter apenas o frontend religaria os botões no envio inicial, mas deixaria os lembretes 72h e D-9/D-7/D-2 silenciosamente desligados para partes individuais.

2. **Coabitação de responsabilidades no mesmo arquivo e na mesma chave de banco**:
   - `isS140AuthorizedRecipient()` mora no mesmo arquivo `src/core/dispatch/assignmentDispatchClassifier.ts` (`L139`), mas controla o **pacote gerencial S-140** (SRVM, Ajudantes, Admin, Quadro de Anúncios; bloqueio de grupos). **Não reverter S-140 junto com S-89**, salvo decisão explícita.
   - A chave `public.app_settings` (`key = 'external_app_link_config'`) guarda simultaneamente a configuração do botão de app externo **e** os rótulos blindados de origem das notificações (`externalOriginLabel: "App-Terceiros"`, `internalOriginLabel: "App-Nosso"`). **NUNCA apagar essa chave**, sob risco de perder o rodapé `📍 *Origem:*` em todas as reações do sistema.

3. **Efeitos de fronteira operacional (aquiescência tácita e semana em transição)**:
   - **Aquiescência tácita (regra pré-existente à bifurcação)**: em `cron-whatsapp-reminders/index.ts` (`L24` e `L380`), `ACQUIESCENCE_CONDITIONS = ['Ancião', 'Anciao', 'Servo Ministerial']` isenta anciãos e servos ministeriais da cobrança automática de 72h (eles continuam recebendo o S-89 com botões e os lembretes D-9/D-7/D-2). Ao executar o retorno, confirmar explicitamente se essa isenção permanece ou se todos devem receber cobrança 72h.
   - **`NOISE_PARTS` (`L16-L21`)**: continua filtrando cânticos, oração inicial e comentários/elogios (invariante pré-existente).
   - **Semanas já publicadas no modo simplificado**: como já possuem `PUBLICACAO_S89` em `zapi_dispatch_log`, o retorno **não reenvia S-89 retroativamente** (evita spam), mas o cron passará a incluir essas semanas nos lembretes D-9/D-7/D-2 com botões clássicos caso não seja definida uma data de corte.

---

## 2. Duas Opções de Execução do Retorno

### Opção A — Chave Dinâmica Reversível em `app_settings` (Recomendada)

Mantém o desacoplamento intacto e transforma a escolha entre modo bifurcado e modo clássico unificado em um **interruptor de banco** sem necessidade de novo deploy para ligar/desligar ou fazer piloto em 1 semana:

1. **Banco (`public.app_settings`, chave `external_app_link_config`)**:
   - Adicionar atributo opcional `s89DispatchMode`: `'bifurcated' | 'unified_classic'` (padrão seguro: `'bifurcated'`, preservando `externalOriginLabel`, `internalOriginLabel` e campos de abertura nativa).
2. **Frontend/Motor (`src/services/zapiSimplifiedDispatchService.ts`)**:
   - Estender `ExternalAppLinkConfig` com `s89DispatchMode?: 'bifurcated' | 'unified_classic'`.
   - Em `dispatchS89()`, ler `appConfig = await this.getExternalAppConfig()` (cache 60s) e resolver:
     ```ts
     const flow = appConfig.s89DispatchMode === 'unified_classic'
       ? 'CLASSIC_FULL'
       : classifyAssignmentDispatchFlow(params.partInfo);
     ```
   - Efeito automático nos 3 chamadores (`weekPublishService`, `S89SelectionModal`, `replacementOrchestratorService`): passam a usar `zapiOrchestrator.sendS89Direct` + `dispatchUpcomingAssignmentsSummary` sem modificar nenhum dos 3 arquivos.
3. **Edge Function (`supabase/functions/cron-whatsapp-reminders/index.ts`)**:
   - Carregar `external_app_link_config.s89DispatchMode` uma vez por execução do cron.
   - Em `L366` e `L1215`, só aplicar o filtro `isPartEligibleForReminders(part)` quando `s89DispatchMode !== 'unified_classic'` (mantendo sempre `isNoisePart`, `needs_reassignment` e a decisão sobre `ACQUIESCENCE_CONDITIONS`).
   - Opcionalmente suportar `s89UnifiedEffectiveWeekId` (ex.: `'2027-01-18'`) para ativar lembretes unificados apenas a partir de uma semana específica (evitando mistura no meio de uma semana já publicada no modo simplificado).
4. **Ativação / Reversão instantânea**:
   - Ativar unificação: `UPDATE public.app_settings SET value = value || '{"s89DispatchMode":"unified_classic"}'::jsonb WHERE key = 'external_app_link_config';`
   - Voltar para bifurcado: trocar para `"bifurcated"` (efeito em até 60s no frontend e no próximo ciclo do cron).

### Opção B — Retorno Estático Definitivo no Código (Mais Simples, Sem Flag)

Caso decida abandonar de vez o modo bifurcado e voltar permanentemente ao fluxo único:

1. **`src/core/dispatch/assignmentDispatchClassifier.ts`**:
   - Fazer `classifyAssignmentDispatchFlow()` retornar `'CLASSIC_FULL'` para todas as partes elegíveis a S-89.
   - **Manter intacto** `isS140AuthorizedRecipient()` (`L139`).
2. **`supabase/functions/cron-whatsapp-reminders/index.ts`**:
   - Remover/neutralizar os 2 bloqueios de `isPartEligibleForReminders(part)` em `L366` e `L1215` (mantendo `isNoisePart` e avaliando `ACQUIESCENCE_CONDITIONS`).
   - Redeployar a Edge Function:
     `npx supabase functions deploy cron-whatsapp-reminders --project-ref pevstuyzlewvjidjkmea --no-verify-jwt --yes`
3. **Preservar sem quebrar**:
   - Manter `external_app_link_config` no banco (rótulos `App-Terceiros` / `App-Nosso`).
   - Manter `api/open-app.ts` e `src/utils/nativeAppLauncher.ts` inativos ou removê-los apenas em limpeza posterior dedicada.

---

## 3. Checklist Obrigatório Antes e Durante a Virada

### Passo 0 — Decisões Prévias do Operador (Responder antes de codar)
- [ ] **Estratégia**: Opção A (chave reversível em `app_settings`) ou Opção B (retorno estático definitivo)?
- [ ] **Escopo S-140**: manter restrição atual (SRVM, Ajudantes, Admin, Quadro de Anúncios; sem grupos)? *(Recomendado: manter.)*
- [ ] **Aquiescência tácita no ciclo 72h (`ACQUIESCENCE_CONDITIONS`)**: manter anciãos/SMs isentos da cobrança de 72h (recebendo apenas S-89 com botões + lembretes D-9/D-7/D-2) ou cobrar confirmação 72h também deles?
- [ ] **Data de corte**: aplicar lembretes unificados imediatamente para todas as semanas futuras ou somente a partir de uma semana-alvo (`week_id >= YYYY-MM-DD`)?

### Passo 1 — Checkpoint Seguro
- [ ] Criar tag Git anotada antes das edições (ex.: `checkpoint-pre-retorno-s89-classico-YYYY-MM-DD`) e enviar ao remoto.

### Passo 2 — Alterações Cirúrgicas & Testes
- [ ] Aplicar Opção A ou Opção B conforme decidido.
- [ ] Atualizar/adicionar testes unitários em:
  - `src/core/dispatch/assignmentDispatchClassifier.test.ts`
  - `src/services/zapiSimplifiedDispatchService.test.ts`
  - `src/services/replacementOrchestratorService.test.ts`
- [ ] Confirmar que `canInvertTitularToHelper` segue `false` para partes individuais de 1 titular (apenas `✅ Confirmar`, `❌ Não Poderei` e link de disponibilidade).
- [ ] Confirmar que `isS140AuthorizedRecipient` e `notificationOrigin.ts` seguem 100% verdes.
- [ ] Validar `npm run test:gate`, `npm test` e `npm run build` (Exit `0`).

### Passo 3 — Publicação e Smoke Test Controlado
- [ ] Publicar `cron-whatsapp-reminders` no Supabase (`pevstuyzlewvjidjkmea`).
- [ ] Se Opção A: alternar `s89DispatchMode` em `public.app_settings` (preservando demais campos via operador `||`).
- [ ] Fazer 1 envio de teste controlado de S-89 de parte individual (ex.: Joias Espirituais ou Presidente) para o telefone do Admin e validar:
  1. Recebimento da imagem S-89 + botões `✅ Confirmar` e `❌ Não Poderei` (sem botão de inversão FSM);
  2. Clique em `✅ Confirmar` atualiza a parte para `DESIGNADA`, registra sino e propaga para a ponte externa sem erro;
  3. Resumo de próximas partes dispara quando o publicador tem ≥ 2 designações futuras;
  4. Próximo ciclo do `cron-whatsapp-reminders` enxerga partes individuais elegíveis sem disparar duplicidade.

### Passo 4 — Memória Canônica & Graphify
- [ ] Atualizar `_ESTADO-ATUAL.md` e `memories/repo/_ESTADO-ATUAL.md` (paridade SHA-256), commitar, dar `git push`, rodar `npm run graphify:update` e `npm run graphify:deploy -- --refresh`.
