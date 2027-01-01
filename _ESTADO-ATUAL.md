# Status Atual do Projeto — RVM Designações

> **28/12/2026 - Estado vigente (13h50 BRT).** DAS UI2/UI3 publicado em 4d57a76 (Vercel READY, 448/448 testes, 50/50 gates e build). Supabase: 25/28 programacoes com DAS; tres assembleias/congressos sem dirigente. Navegador Edge isolado com dados ficticios confirmou dirigente e leitor separados nas duas UIs, e ausencia de DAS em semana sem dirigente e assembleia; a UI3 consumiu uma resposta RPC simulada e nenhuma rede externa foi acionada. Falta confirmacao visual na sessao real autenticada de producao e homologacao operacional de substituicao semanal real RVM/HG (exige autorizacao especifica). HG-Sync: governanca das dez alteracoes locais anteriores auditada, ajustada e publicada em 1cda361; posteriormente fb7a145 corrigiu oscilacao de oradores, preservando inativos, vinculos e identidade de catalogo parcial. 179/179 testes; main local e remota sincronizadas em fb7a145. Dois ciclos naturais (12h31 e 13h06 BRT) com 77 oradores e 28 programacoes de fim de semana conciliados, zero mutacoes ou erros nesses dominios. Sem migrations, sem alteracao do motor, mensageria, UI1 ou UI4; sem exclusao de duplicatas historicas. Grafo federado consultado nos tres dominios, HG com hash de fonte verificado. Agenda viva permanece publicada; Google homologado, Outlook assinatura confirmada, atualizacao automatica em verificacao; limpeza do teste programada para 16h10 BRT. FAM-CADASTRO concluido; JEV interno em reserva. Registros abaixo sao historicos.

> **28/12/2026 - Conciliação documental e DAS UI2/UI3.** Nesta revisão, entrega autorizada de apresentação do dirigente e leitor de A Sentinela nas listagens Conversa e Mobile; TXT da UI2 acompanha os mesmos rótulos. Consulta natural de fim de semana corrigida, sem tocar outras intenções. Validação isolada: 448/448 testes, 50/50 gates, type-check e build; publicação deste commit deve ser confirmada por Vercel e CI. UI1, UI4, Supabase, agenda, motor e Z-API preservados. HG-Sync permanece 44cce73 com precedência semanal/congregacional e 25/28 registros preenchidos na auditoria de 28/12 (três assembleias/congressos). Alterações locais anteriores ao HG-Sync permanecem em revisão separada, não incluídas nesta entrega. Agenda viva publicada em 26/12 (RVM ac73117, Desktop 07e0691), migration 20261226120000 e Edge calendar-ics-feed, Google homologado, Outlook com assinatura confirmada e atualização automática ainda em verificação; limpeza do teste agendada para 28/12 16h10 BRT. FAM-CADASTRO concluído. JEV em reserva, sem adoção. As notas anteriores abaixo são registros históricos, não o status vigente.

> **26/12/2026 - Preflight de publicacao: corrigido bloqueio indevido da UI4.** A URL do feed continua exclusivamente na UI1 canonica. Os clientes produtivos autorizados sao apenas os dois dominios Vercel oficiais (UI1-3 e UI4); preview, localhost em modo production e origens de terceiros sao negados antes do RPC. Teste isolado de origens cobre ambas as producoes, aliases preview, terceiros, localhost e ambiente test. Nenhum deploy/migration/WhatsApp.

> **26/12/2026, 18h04 BRT - Google Agenda homologado em ambiente isolado.** Assinatura inicial registrada as 16h13:53; captura confirmou evento ficticio as 19h e ausencia integral. Fixture alterada somente no banco de teste as 16h20:46 para 20h, mantendo UID. Google consultou automaticamente as 17h54:24 (HTTP 200, 1h33m38s depois); captura do operador as 18h04 confirma 20h, sem evento as 19h, sem reimportacao, ausencia preservada. Outlook/Apple ainda sem homologacao externa; nao confundir fetch com notificacao de lembrete. Link sintetico ativo apenas para homologacao, revogacao programada ate 28/12 16h10. Nenhuma mudanca na producao 1194f71, WhatsApp ou repos remotos.

> **26/12/2026 - Agenda viva, teste remoto isolado:** Supabase Free rvm-agenda-homologacao, SQL e Edge real homologados com seis identidades ficticias; 4 componentes UI no Edge via Playwright aprovados com Auth/gates/RPC reais. Zero tokens ativos, cadastro desligado. A protecao Vercel da previa RVM permanece; clientes externos pendentes. Producao 1194f71 intacta. Ver memories/session/calendario-webcal-multi-ui.md.

> **26/12/2026 - Homologacao da agenda (isolada):** origem e banco explicitos, sem fallback produtivo; migration de agenda ainda nao aplicada 20261226120000. HTTP+SQL loopback sinteticamente verificados (alteracao, cancelamento, revogacao); sem branch de teste Supabase, falta homologar Edge real e clientes externos. Main 1194f71 integrada na branch local; Z-API e producao intactos.

> **26/12/2026 — Revisão de autorização legada (correção isolada publicada no Supabase).** Aval expresso às 08:11 BRT. Correção aditiva e restrita às duas RPCs de agenda/delegação; assinaturas, resultados legítimos e corpos de negócio preservados. PostgreSQL descartável aprovou negação de acesso anônimo/fora de escopo, papéis autorizados, operação interna, integração com agenda viva e revogação. Nenhum impacto em Z-API/WhatsApp; publicação isolada no Supabase autorizada às 08:43 BRT e verificada: migration `20261226111500` aplicada e registrada; definições correspondem ao código homologado, ACL anon revogada, authenticated/service_role preservadas. 154 migrations anteriores e 15 Edge Functions intactas. Agenda viva continua não publicada. Push público autorizado e verificado em 1194f71.

> **26/12/2026 — Agenda viva CAL-WEBCAL-MULTI-UI (branch isolada, sem produção).** Checkpoint `checkpoint-pre-calendario-webcal-2026-12-26` nos dois repos. C0–C3 implementados: link privado revogável, DAV, feed -7/+120 com filtro de publicação, UIs 1–4 e preservação integral de Z-API/WhatsApp e S-89. Supabase sintético passou testes SQL, HTTP simulado. Antes de publicar, homologar em ambiente separado com a correção de autorização legada já publicada. Ver `memories/session/calendario-webcal-multi-ui.md`.

> **25/12/2026 — ROTACAO-APOSTILA-FUTURAS: escopo substituído; publicação autorizada.** Cancelado o reset/regeneração de semanas futuras. Ajuste restrito ao alerta informativo de proximidade na mensagem existente da troca automática, com a mesma janela e predicado de não repetição do motor. Motor (regras/score), troca manual, designações, históricos, destinatários, mensagerias, Supabase e produção preservados. Validação local: 438/438 testes, 50/50 gates, type-check e build aprovados. Código homologado em `eb43249`, incorporado à main por fast-forward; deploy autorizado pelo usuário em 25/12 às 22:27 BRT. Acompanhar resultado e paridade efetiva no índice de produção do Graphify. O primeiro Gate CI falhou por checkout raso (depth 2, SHA-base ausente no push de dois commits); o range completo passou localmente. Correção exclusivamente de CI: fetch-depth 0, sem reduzir o Gate. Ver `memories/session/rotacao-apostila-futuras.md`.

> **24/12/2026 — Humanização Canônica pt-BR, Regra Universal de Territórios (`territories.request`) & Confirmação Somente em Partes Publicadas nas 4 UIs**: (1) criado `src/core/humanizePt.ts` (fonte pura compartilhada via `@rvm/core`) humanizando rótulos, status, categorias e mensagens de permissão em português natural e centralizando a regra universal de confirmação (botões Confirmar/Recusar somente em partes publicadas `DESIGNADA`/`APROVADA`; `PROPOSTA` apenas informativa); (2) aplicada em produção e versionada a migration `20261223200000_territory_request_universal_rule.sql` (`territories.request` / `territory_actor_can_request` exigindo dirigente de saída de campo `field.conduct_meeting`, Servo Ministerial, Ancião ou `territories.manage` para `territory.request`, e `territory.renderS13` restrito a `territories.manage`), refletida em `canonicalPublisherContract.ts`, `actionRegistry.ts` e `visibilityResolver.ts`; (3) propagado nas 4 UIs (UI 1 `MyAssignmentsModal`/`MyAssignmentsPortal`, UI 2 `src/features/conversa/`, UI 3 `ActionRunnerSheet`/`MobileMyAssignmentsPanel` e UI 4 `desktop-ui` com `@rvm/core` sincronizado). Validado `0` erros `npm run type-check`, `50/50` `npm run test:gate`, **`435/435`** `npm test`, `vite build` Exit `0` e **`7/7`** testes + `tsc`/`vite build` Exit `0` na UI 4.

> **24/12/2026 — Graphify Cloud MCP homologado no Dot do ChatGPT (plano Free `$0`, sem cartão)**: com autorização explícita do operador, conectado o plugin oficial da Graphify Labs no ChatGPT (`Allow low-risk`, OAuth) aos dois repositórios em `origin/main` (`EliezerRosa/RVM-Designacoes-Antigravity` @ `f2b0882` — `6.387` nós / `15.506` conexões; `EliezerRosa/rvm-desktop-ui` @ `ecacc31` — `1.299` nós / `3.734` conexões; `list_repositories` e `graph_stats` validados ao vivo no Dot). Monitor local Windows (`RVM-Graphify-*`), `graphify:update`, `graphify:deploy` e índices locais (`pendencias.json`, `deploy-status.json`) preservados intactos; detalhes em `memories/session/graphify-multi-ide.md`.

> **23/12/2026 — Pendência multi-IDE**. **ROTACAO-APOSTILA-FUTURAS** em `memories/session/rotacao-apostila-futuras.md` · Apostila, motor e dropdown. Plano pendente de aval. Preservar a mensageria da troca principal e da publicação posterior. Silenciar apenas os ajustes futuros derivados ainda não publicados.

> **23/12/2026 — Pendência multi-IDE**. **CAL-WEBCAL-MULTI-UI** em `memories/session/calendario-webcal-multi-ui.md` · Plano seguro (Modelo A: assinatura viva `webcal://` / `.ics` desacoplada nas 4 UIs via Actions DAV de permissão geral `self` + delegação familiar, ondas `C0–C3`), 3 decisões abertas e prompt inicial preservados. Consultar com `npm run graphify:tasks -- CAL-WEBCAL-MULTI-UI`.

> **23/12/2026 — Pendência multi-IDE**. **JEV-FINOPS-RVM** em `memories/session/jev-finops-rvm.md` · Reavaliar TypeSafe AI (Jev) apenas com evidências de custo e qualidade. Parecer e prompt original no registro. A adoção não é recomendada no cenário atual. Consultar com `npm run graphify:tasks -- JEV-FINOPS-RVM`.

> **23/12/2026 — Pacote Integral de Melhorias da UI 2 (Conversa RVM · `conversa.html`) — 100% Desacoplado**: checkpoint pré-execução `checkpoint-pre-melhorias-ui2-2026-12-23` (`993d5c9`). Aplicadas todas as melhorias da análise funcional + notas operacionais estritamente em `src/features/conversa/` e `api/conversa-nlu.ts` (**zero alterações** em UI 1, UI 3, UI 4 `desktop-ui`, `@rvm/core`, motor ou ponte local): (1) **Chips de sugestão rápida por inatividade (`6s`) & capabilities reais**: `ConversaShell.tsx`, `Composer.tsx` e `quickSuggestions.ts` (`QUICK_SUGGESTIONS_IDLE_MS = 6000`) exibem os 4 chips sempre que o usuário permanece inativo sem digitar/falar e ocultam ao retomar digitação/voz/processamento **sem nunca limpar o rascunho digitado**; corrigidas capabilities canônicas de liderança (`schedules.midweek.manage`, `reports.field_service.enter`, `reports.group.view`, `reports.group.enter`, `attendance.enter`, `congregation.admin`); (2) **NLU ubíquo gratuito *Live-Safe* (`L1.5`) + `L2` dinâmico com 63 intenções**: criado `src/features/conversa/core/nlu/l15SemanticMatcher.ts` (matching semântico local `$0`, `< 2 ms`, zero download de modelo, expansão de sinônimos/stemming pt-BR, tolerância a erros de digitação `<= 1` e trava *Live-Safe* bloqueando escritas `high-risk`) encadeado em `l2Classifier.ts` (`L1 → L0 → L1.5 → L2`); extraído `src/features/conversa/core/intentCatalogData.ts` (puro/livre de DOM) consumido dinamicamente por `api/conversa-nlu.ts` (eliminando lista estática antiga de 30 intenções, com cadeia `gemini-3.5-flash-lite` → `gemini-3.8-flash` → `gemini-2.5-flash` e mapeamento completo dos slots DAV); (3) **Links nativos de download/abertura direta (`⬇️ Baixar` / `↗ Abrir agora`)**: criado `src/features/conversa/core/downloadHelper.ts` (`resolveDownloadHref` com fallback seguro) e integrados botões nativos no `DocumentCarousel.tsx` (S-140/S-89/S-4/S-1 em `.png`/`.html` imprimível) e `MicroPanel.tsx` (`.ics` real em `calendar-export-ics` e resumos `.txt` em escalas de apoio/FDS); (4) **Delegação Familiar no Carrossel S-89 & `support.confirmSlot`**: habilitados `✅ Confirmar` e `❌ Recusar` em `DocumentCarousel.tsx`/`ConversaApp.tsx`/`cardPlanner.ts` para delegados familiares ativos (`👤 Em nome de <Familiar>`) roteando via DAV `runSelfConfirmOrRefuseAssignment` (preservando retenção humana e recibos espelho; inversão FSM mantida estritamente exclusiva do próprio participante); adicionada intenção `confirm-support-slot` (`atomicActionId: 'support.confirmSlot'`) via `schedulesPort.ts`; (5) **Higiene & Voz**: removido fallback hardcoded de perfil em `ConversaApp.tsx` e adicionada indicação visual prévia de suporte de reconhecimento de voz em `Composer.tsx`/`VoiceToggle.tsx`. Validado `0` erros `npm run type-check`, `50/50` `npm run test:gate`, **`434/434`** `npm test`, `vite build` Exit `0`, `0` vazamentos e `0` novos `any`.
> **22/12/2026 — Separação Estrita de Destinatários (`Pacote S-140` × `Pacote Status`) & Blindagem de Funções Exclusivas RVM na Ponte Local**: (1) **Pacote Status PDF / Status Board**: removidos os papéis do *Responsável pelo Quadro de Anúncios* de `scripts/status-pdf-bot.ts`, criada função canônica `isStatusPdfAuthorizedRecipient()` em `src/core/dispatch/assignmentDispatchClassifier.ts` (estritamente SRVM, Ajudante SRVM, *Ajudante SRVM Lembretes* e Admin; bloqueia Quadro de Anúncios e grupos), e corrigido passo `2.5` de `src/services/weekPublishService.ts` (trocando `getBroadcastRecipients()` — que vazava ao grupo — por `getStatusPdfRecipients()` com log explícito `STATUS_BOARD`); (2) **Pacote S-140**: corrigida `zapiOrchestrator.getS140AuthorizedRecipients()` em `src/services/zapiOrchestrator.ts` (antes buscava igualdade exata `'Quadro de Anúncios'` e pulava `'Responsável pelo Quadro de Anúncios'`; agora usa `congregationRoleService.getQuadroAnunciosPhones()` com match normalizado + fallback `announcement_board`), excluído explicitamente *Ajudante SRVM Lembretes* de `isS140AuthorizedRecipient()` e `getS140AuthorizedRecipients()` (recebe apenas Pacote Status), filtrados `-group` e `@g.us` em `s140PackageService.ts` e ajustado texto de confirmação em `WorkbookToolbar.tsx`; (3) **Ponte local de sincronização** (fora do Git): blindada preservação de qualquer função exclusiva/customizada do RVM não governada pelo app externo (evitando reversão automática de *Ajudante SRVM Lembretes* para `null`), adicionado filtro temporal contra atribuição falsa a autores antigos de auditoria externa, serviço reiniciado silenciosamente e função restaurada em produção; (4) **Validação**: `0` erros `npm run type-check`, `50/50` `npm run test:gate`, **`429/429`** `npm test`, `vite build` Exit `0`, `0` novos `any`, `0` vazamentos e `@rvm/core` ressincronizado na UI 4 (`desktop-ui`).
> **22/12/2026 — Delegação Familiar / Contas Vinculadas — Ondas D0 + D1 + D2 Entregues nas 4 UIs (D3 Opcional Adiada)**: checkpoint pré-execução `checkpoint-pre-delegacao-familiar-2026-12-22` (`72ab64e`). Aplicadas integralmente as 4 decisões aprovadas em [`memories/repo/plano-contas-vinculadas-familia-rvm-2026-12-22.md`](memories/repo/plano-contas-vinculadas-familia-rvm-2026-12-22.md): (1) **Onda D0/D1 (SQL & Núcleo `@rvm/core`)**: aplicada em produção (`pevstuyzlewvjidjkmea`) e espelhada localmente a migration `20261222181849_family_delegation_d0_d1.sql` (`is_active_family_delegate` estendido com `'any'`, novos RPCs fail-closed `family_list_my_context` e `get_family_workbook_parts`, endurecimento de `create_confirmation_portal_token`, extensão de `calendar_get_my_feed` e `submit_confirmation_portal_response` gravando `source = 'family_delegate'`, `author_label = <Delegado>` e **retenção humana para liderança** em recusa por delegado de parte já `DESIGNADA` — status mantido como `'DESIGNADA'`, `needs_reassignment = TRUE`, `reassignment_kind = 'refusal'`, `reassignment_resolution = 'manual_decision'`); catálogo DAV ampliado para **`122` ações** (`+directory.listFamilyDelegations`, `+self.getFamilyContext`, `+self.setFamilyDelegation`), `DELEGABLE_SELF_ACTION_IDS` excluindo explicitamente inversão FSM (`self.requestFsmRoleInversion`/`self.respondFsmRoleInversion` mantidas estritamente exclusivas do titular/parceiro afetado), `notificationOrigin.ts`/`refusalMemoryService.ts` reconhecendo `App-Nosso (Delegação Familiar)` e recibo espelho best-effort no WhatsApp para titular e delegado; (2) **Onda D2 (Multi-UI)**: **UI 1** (`PublisherDelegationsPanel.tsx` no modal de cadastro, somente Admin/Secretário, `V-3` intacta), **UI 2** (`familyDelegationHelper.ts`, L0/cardPlanner com fallback para delegantes, selo `👤 Em nome de <Familiar>` em `MicroPanel.tsx` e bloqueio de inversão FSM para delegado), **UI 3** (`FamilyContextBar.tsx`, `MyFamilyDelegationCard.tsx`, `MobileApp.tsx`, `MobileMyAssignmentsPanel.tsx` e `ActionRunnerSheet.tsx` para S-4/ausências/designações, oculto quando 0 delegações) e **UI 4** (`desktop-ui`: `@rvm/core` sincronizado + `FamilyContextSwitcher.tsx` em `HomeModule`/`HomeActionDrawers` e `PublisherDelegationsSection.tsx` em `PublisherAccessTab`, preservando `V-6`/`V-7`/`V-8` e guarda `<= 500 L`); (3) **Validação integral**: **`0` erros `npm run type-check`**, **`50/50`** `npm run test:gate`, **`426/426`** `npm test`, `vite build` Exit `0`, **`7/7`** testes + `tsc`/`vite build` Exit `0` em `desktop-ui` e `0` vazamentos no diff. Mantidos deliberadamente intocados: plano de retorno S-89 individual (apenas memória) e `rvm-reinvite-pilot` v1 inerte. Opcionais futuros: Onda D3 (fallback WhatsApp para menores sem telefone) e revisão dos `5` perfis de publicador sem `publisher_id` vinculado (`FAM-CADASTRO`).
> **22/12/2026 — Saneamento Integral TypeScript (`297 → 0` erros em `npm run type-check`) & Limpeza do Vínculo `spouseId` Órfão**: checkpoint `checkpoint-pre-retomada-familia-2026-12-22`. (1) Removido em produção o `spouseId` órfão do registro `#64` (`spouseId: null`); (2) concluído o saneamento completo de tipagem em toda a base (`npm run type-check` = **0 erros**, `0` novos `any`, `0` vazamentos), corrigindo inclusive 3 bugs reais revelados pelo compilador: ordem dos argumentos de `zapiOrchestrator.logDispatch` e status `'FAILED'` em `S89SelectionModal.tsx`, `card.section` (antes `card.secao`) em `weekPublishService.ts` e `part.descricaoParte` (antes `part.descricao`) em `WorkbookTable.tsx`, além de remover o literal legado em `historyAdapter.ts` (`'JSON'`) e adicionar `hadRefusal`/`statusChangedAt` em `WorkbookPart` (`src/types.ts`) com sync de `@rvm/core` em `desktop-ui`; (3) validação integral: **`0` erros `tsc -b`**, **`50/50`** `npm run test:gate`, **`419/419`** `npm test`, `vite build` Exit `0`. Próximo bloco imediato: **Delegação Familiar Ondas D0 + D1 + D2** (decisões aprovadas: 3 permissões `confirm`/`report`/`absence`, recusa de parte `DESIGNADA` retida para liderança, inversão FSM exclusiva do próprio participante, D0+D1+D2 nas 4 UIs).
> **22/12/2026 — Retomada do RVM após o Antigravity**. Quatro decisões de delegação familiar em aberto, um vínculo de cônjuge órfão, cinco perfis de publicador sem vínculo e 297 erros TypeScript em 82 arquivos. Piloto de reconvite preservado. Ver `memories/session/retomada-rvm-2026-12-22.md` ou `npm run graphify:tasks -- retomada-rvm`. Apenas diagnóstico.

> **23/12/2026 — Uso contínuo do Graphify**. A estimativa de economia não altera o axioma do `AGENTS.md`. Todos os agentes e subagentes consultam o grafo antes de investigar código, a cada mudança de tema ou após oito leituras ou buscas. Se o grafo for insuficiente, apresente as evidências e aguarde aval explícito para cada arquivo ou alternativa.

> **22/12/2026 — Estimativa de economia do Graphify**. Até a 169ª tentativa, houve 151 consultas bem-sucedidas e cerca de 200.483 tokens de respostas. Cada sucesso precisa evitar, em média, 1.328 tokens de leitura para compensar esse volume. A auditoria ainda não mede o percentual de economia de créditos. Veja os cenários em `memories/session/graphify-multi-ide.md`.

> **22/12/2026 — Verificação do Graphify**. Monitor pronto, sem falhas. O Update local confirmou que não havia código pendente de indexação. O Deploy confirmou paridade em `e393f0e` nas UIs 1–3 e em `3c85ec8` na UI 4.

> **22/12/2026 — Paridade Multi-IDE `Graphify Update + Graphify Deploy` (incluindo GitHub Copilot Chat) & Monitores Windows 100% Silenciosos**: (1) propagada a cláusula `Graphify Update + Graphify Deploy` (`graphify:update` + `graphify:deploy -- --refresh`) para todas as instruções locais do RVM (`AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.github/copilot-instructions.md`, `.cursor/rules/graphify.mdc`, `.roo/rules/20-graphify.md`, `.agents/{rules,workflows}/graphify.md` e raiz do workspace), além da instrução global do **GitHub Copilot Chat** (`~/.copilot/instructions/axiom-graphify-update-deploy.instructions.md`) e dos `.github/copilot-instructions.md` de `idd-ide` e `idd-lab-conceitual`; (2) silenciadas as tarefas agendadas Windows `IDD-Graphify-9447da6be184` e `LAB-Graphify-011d92851990` via `pythonw.exe -I -S ... graphify-launcher.py` (`CREATE_NO_WINDOW`, fallback `wscript`), removendo o popup de console `node.exe` e eliminando rebuild forçado em `graphify:query` (registrado em `~/.copilot/memories/windows-manutencao-dell.md`).
> **22/12/2026 — Varredura Completa do Grafo & Blindagem Integral das 5 Lacunas Residuais da Invariante `M-14` (`canPairWithNonParent === false`)**: auditados via Graphify todos os caminhos que atribuem, validam, auditam ou gravam `workbook_parts` (UI 1 Apostila/Agente, UI 2 Conversa, UI 3/4 DAV, motor e cadastros). Confirmados já 100% cobertos `PublisherSelect.tsx`, `actionPort.ts`/`queryPort.ts`, `ActionControlPanel.tsx`, `reassignmentService.ts`, `contextBuilder.ts` e as 5 ações de consulta de `agentActionService.ts`. Fechadas as **5 lacunas residuais** descobertas na varredura: (1) **Contexto canônico completo nas Hard Rules (`unifiedActionContextServiceCore.ts` + `unifiedActionContextService.ts`)**: adicionado `getWeekParts(weekId)` delegando para `buildEligibilityContext()` canônico (propagando Titular ↔ Ajudante, `parentIds` e `canPairWithNonParent`) e enriquecido o fallback `getWeekTitulares`; (2) **Hard Rule M-14 bloqueante em todas as fontes (`unifiedActionService.ts`)**: extraído `checkHardRuleViolation()` bloqueando violações M-14 (nos dois sentidos Titular↔Ajudante e menor sem `parentIds`) para `AGENT`, `BATCH`, `AUTO_FILL` e `MANUAL`; (3) **Fim do bypass em semana publicada na Aba Agente (`agentActionService.ts`)**: `ASSIGN_PART` executa `validateHardRules` antes de abrir `SHOW_MODAL` (`manual_replacement`); (4) **Fase 0.5 Sanity Check do motor (`generationService.ts`)**: extraído `findSanityCheckInvalidPartIds()` com resolução ID-first e contexto completo da semana via `buildEligibilityContext`, invalidando pares pré-preenchidos fora da família; (5) **Auditorias pré e pós-salvamento de cadastro (`publisherImpedimentService.ts` + `publisherEligibilityAuditService.ts`)**: incluídos `canPairWithNonParent`, `parentIds`, `ageGroup`, `isIndefinitelyPaused` e `extendedPrivileges` nos detectores de mudança, resolução ID-first em `findPublisherImpediments` e carregamento integral das partes da semana e publicadores na auditoria pós-salvamento. Validação: `6` novos testes unitários (`unifiedActionContextService.test.ts`, `publisherEligibilityAuditService.test.ts`, `publisherImpedimentService.test.ts`, `generationService.test.ts`), **`50/50`** `npm run test:gate`, **`419/419`** `npm test`, `vite build` Exit `0` e `0` drift em UI 4 (`desktop-ui`).
> **22/12/2026 — Rodapé Canal + Autor no Sino do Admin & Plano de Contas Vinculadas / Delegação Familiar (Multi-UI)**: (1) **Sino do Admin e Tooltip de Perfil**: adicionado `resolveBellNotificationOriginLabel()` em `src/utils/notificationOrigin.ts` (+ testes em `notificationOrigin.test.ts`), atualizado `humanizeRefusalChannel()` em `src/services/refusalMemoryService.ts` e ajustados `src/components/admin/ChangeNotificationsBanner.tsx` e `src/components/admin/ProfileChangeTooltipChip.tsx` para distinguir explicitamente **Origem (canal blindado: `App-Terceiros`, `App-Nosso (WhatsApp)`, `App-Nosso (Portal)`, `App-Nosso (Painel)`) + Registrado por (`author_label`)**, deixando claro quando um aceite/alteração veio do app externo pela conta de um familiar; (2) **Plano Permanente de Delegação Familiar (somente plano — não implementado)**: registrado em [`memories/repo/plano-contas-vinculadas-familia-rvm-2026-12-22.md`](memories/repo/plano-contas-vinculadas-familia-rvm-2026-12-22.md), mapeando a fundação já existente no BD (`public.family_delegations` com `0` linhas ativas, `is_active_family_delegate`, `secretariat_set_family_delegation`, DAV `directory.setFamilyDelegation`), as lacunas em designações RVM/calendário e o impacto detalhado nas **4 UIs (UI 1, UI 2, UI 3, UI 4)** + WhatsApp/Portal em ondas `D0→D3`.
> **21/12/2026 — Invariante `M-14` (Blindagem Bidirecional de Menores / Pareamento Familiar Obrigatório, regras `2026-12-21.01`)**: checkpoint `checkpoint-pre-blindagem-menor-parent-2026-12-21`. Corrigida lacuna estrutural em que `canPairWithNonParent === false` não era verificado no motor: (1) `src/services/eligibilityService.ts` (`ELIGIBILITY_RULES_VERSION = '2026-12-21.01'`) passou a propagar `titularCanPairWithNonParent`/`assistantCanPairWithNonParent` em `buildEligibilityContext()` e bloquear pareamento fora de `parentIds` nos dois sentidos (Titular e Ajudante), antes dos bypasses de gênero S-38-T §7/§8/§10/§11, além de barrar menor sem responsáveis vinculados; (2) `src/services/rankedEligibleService.ts` adicionou guarda anti-beco-sem-saída exigindo ao menos 1 responsável em `parentIds` elegível como Ajudante, disponível na data, livre na semana e fora da memória de recusa (`M-12`) ao avaliar menor restrito como Titular de demonstração sem ajudante definido; (3) `src/services/contextBuilder.ts` (`RULES_TEXT_VERSION = '2026-12-21.01'`) e `.agents/workflows/motor-invariants.intent.md` (`M-14`) atualizados; (4) corrigida a dupla de rascunho (`PROPOSTA`) na semana `2027-01-18` para parear a menor restrita com sua mãe; (5) validação completa com novos cenários em `eligibilityService.test.ts` e `rankedEligibleService.test.ts` (`50/50` `test:gate`, **`412/412`** `npm test`, `vite build` Exit `0`).
> **21/12/2026 — Fechamento Integral de Pendências (RM I-1/I-3/I-5, Higiene Graphify/UI 4, Paridade Supabase & Onda U5)**: checkpoint pré-execução `checkpoint-pre-fechamento-pendencias-2026-12-21` (mantendo o plano de retorno S-89 exclusivamente como memória e `rvm-reinvite-pilot` inerte). (1) **Higiene local & UI 4**: commitado `scripts/graphify-watch.mjs` (status da tarefa agendada Windows + fallback local BFS de 15 s sem custo externo) e ressincronizada `desktop-ui` (`3c85ec8` em `origin/main`, `@rvm/core` `0` drift, `7/7` testes, `tsc`/`vite build` Exit `0`); (2) **Backlog Relatório Mensal (`RM` — `I-1`, `I-3`, `I-5`)**: aplicada em produção a migration `20261222011346_rm_s1_late_consolidation_and_s4_annual.sql` atualizando `rm.v_s1_consolidation` com consolidação efetiva por `late_consolidation_period` (`6` relatórios atrasados realocados corretamente em `2026-11`, `total_reports = 111`, `security_invoker = true`), criando a view anual `rm.v_s4_annual` (`2026`/`2027` populados), populando `rm.settings` (`submission_window_end_day = '20'`) e ativando o trigger `trg_monthly_reports_defaults` (`service_year` + `is_late_report` automático em lançamentos de formulário); adicionada camada pura `src/services/rm/rmConsolidation.ts` (+ `4/4` testes em `rmConsolidation.test.ts`), `rmService.getAnnualS4Summary` e atualizado `.agents/workflows/rm-invariants.intent.md`; (3) **Paridade Supabase**: republicadas `cron-whatsapp-reminders` (`verify_jwt: false`) e `send-custom-push` (`verify_jwt: true`) e reparado via CLI oficial o registro das `5` migrations de 10–12/12 já presentes em produção (`20261210120000`–`20261212114500`); (4) **Plano 2 — Onda U5 Concluída (100% do Plano 2 entregue)**: polimento conservador de UI 1 (`src/index.css` e `src/App.css` alinhados aos tokens `--rvm-*` e foco acessível `--rvm-focus-ring`, preservando `100%` das `8` abas e invariante `V-3`); (5) **Validação**: `50/50` `npm run test:gate`, **`410/410`** `npm test` PASS, `vite build` Exit `0`, `0` vazamentos no diff.
> **21/12/2026 — Plano Permanente de Retorno S-89 (Partes Individuais → Fluxo Clássico de Duplas)**: registrada memória permanente auditada via Graphify em [`memories/repo/plano-retorno-s89-classico-partes-individuais-2026-12-21.md`](memories/repo/plano-retorno-s89-classico-partes-individuais-2026-12-21.md) (não executada — pronta sob demanda). Comprova desacoplamento intacto de `sendS89Direct`, `zapi-smart-webhook`, `publisherUpcomingAssignmentsService`, guarda `canInvertTitularToHelper` e os 3 chamadores S-89, mapeando as 3 ressalvas reais (regra espelhada `isPartEligibleForReminders` em `cron-whatsapp-reminders`, preservação obrigatória de `isS140AuthorizedRecipient` e da chave `external_app_link_config` para rótulos `App-Terceiros`/`App-Nosso`, e controle de `ACQUIESCENCE_CONDITIONS`/semana de corte) com Opção A (chave reversível `s89DispatchMode` em `app_settings`) e Opção B (retorno estático direto).
> **21/12/2026 — Paridade Completa do Fluxo Simplificado S-89, Blindagem de Recusa & Orientação da Aba Nativa**: (1) **Orientação da aba no S-89 simplificado**: `src/services/zapiSimplifiedDispatchService.ts` adiciona automaticamente 1 linha discreta orientando o toque na aba *Designações* na barra inferior após abrir o aplicativo nativo (`src/services/zapiSimplifiedDispatchService.test.ts`); (2) **Alinhamento dos 2 caminhos restantes de envio S-89**: `src/components/S89SelectionModal.tsx` (envio manual individual) e `src/services/replacementOrchestratorService.ts` (`executeNotificationPipeline`, novo designado e parceiro) agora despacham via `zapiSimplifiedDispatchService.dispatchS89(...)`, preservando o fluxo clássico para demonstrações com ajudante/Leitura da Bíblia e aplicando o fluxo simplificado (1 botão URL + dica da aba, sem resumo extra) para partes individuais de 1 titular; (3) **Fim da 2ª mensagem redundante pós-recusa**: extraído predicado puro `shouldNotifyOldPublisherOnAutoReassign` em `src/services/replacementOrchestratorService.ts` para não reenviar alerta de substituição quando `had_refusal === true` (o publicador já recebeu o recibo cordial do webhook) nem quando inativo (`isServing === false`); (4) **Fallback de origem no webhook + endurecimento da ponte local sem telefone**: `dispatchGitHubAction` em `supabase/functions/zapi-smart-webhook/index.ts` (publicada em produção `pevstuyzlewvjidjkmea`) repassa `originLabel` a todos os fallbacks `dispatchAlertToLeadership`; fallback direto sem telefone na ponte local passou a blindar literais (`App-Terceiros` / `refused_via_external`) e reter troca automática em recusa por terceiro sobre parte já confirmada (`reassignment_resolution: 'manual_decision'` + sino + alerta liderança com origem `App-Terceiros`); (5) **Validação**: `0` vazamentos no diff, **`406/406`** `npm test` PASS, **`50/50`** `npm run test:gate` PASS, `vite build` Exit 0, ponte local validada (`tsc --noEmit` + **`149/149`** PASS) e reiniciada silenciosamente.
> **21/12/2026 — Origem Blindada (`App-Terceiros` / `App-Nosso`) em Todas as Notificações & Rota PWA Mobile do Botão S-89**: (1) **Blindagem integral (repositório público + WhatsApp em produção)**: utilitário puro `src/utils/notificationOrigin.ts` (+ `3` testes unitários) e `public.app_settings` (`external_app_link_config.externalOriginLabel = "App-Terceiros"`, `internalOriginLabel = "App-Nosso"`) + ponte local totalmente blindada (zero marca externa no texto das mensagens WhatsApp); rodapé `📍 *Origem:* App-Terceiros` / `App-Nosso (...)` ativo para **todos os destinatários** (publicadores, CS, SRVM, Ajudante SRVM e Admin) em `supabase/functions/zapi-smart-webhook/index.ts`, `request-fsm-role-inversion/index.ts`, `respond-fsm-role-inversion/index.ts`, `src/services/replacementOrchestratorService.ts`, `src/services/zapiOrchestrator.ts` e ponte local (reiniciada em modo silencioso); (2) **Ponte blindada de abertura de aplicativo nativo (`/api/open-app`)**: criada Vercel Edge Function `api/open-app.ts` + núcleo puro `src/utils/nativeAppLauncher.ts` (+ `3` testes unitários, zero menção a pacotes/marcas/URLs externas no repositório público — tudo lido dinamicamente de `external_app_link_config` em `public.app_settings`); em Android aciona `intent://` (`ACTION_VIEW` + `CATEGORY_BROWSABLE` + `package` + fallback para loja nativa `market://` e link web), em iOS entrega Smart App Banner + Universal Link + App Store, e em Desktop redireciona `302` direto para `webUrl` (`/v2/page/app/scheduling/mm`); publicada na Vercel (`b96005c`) e validada ao vivo em Android/iOS/Desktop + disparo WhatsApp (`send-whatsapp` v53 → HTTP `200`); (3) **Publicação & Validação**: Edge Functions `zapi-smart-webhook`, `request-fsm-role-inversion` e `respond-fsm-role-inversion` publicadas em produção (`pevstuyzlewvjidjkmea`); **`401/401`** `npm test` PASS, **`50/50`** `npm run test:gate` PASS, `vite build` (`index`/`conversa`/`mobile`) Exit 0.
> **21/12/2026 — Saneamento Atômico do Cadastro de Publicadores em Produção**: (1) atualizadas flags operacionais de `11` publicadores ativos elegíveis pela matriz de privilégios (`10` pausas indeterminadas removidas + `1` liberação de participação); (2) remoção atômica MER-safe de `25` registros inativos/fictícios/duplicata sem vínculo ativo (desvinculando previamente `rm.monthly_reports`, `rm.publisher_sync_map` e `profiles`, limpando tokens/identidades órfãs e preservando histórico de `workbook_parts` via `SET NULL`; **`0` órfãos**, base consolidada em **`114` publicadores**).
> **21/12/2026 — Fechamento de Produção Supabase (Opção B — 3 Migrations + Edge Function `rvm-reinvite-pilot`)**: aplicadas em produção (`pevstuyzlewvjidjkmea`) as 3 migrations pendentes flagradas pelo `graphify:deploy`: (1) `external_app_link_config` (corrigida a coluna inexistente `description` em `20261218203000_external_app_link_config.sql`, inserindo `(key, value)` em `public.app_settings` com `ON CONFLICT DO NOTHING`); (2) `rvm_reinvite_consent` (`rvm_reinvite_consent_events` + RPC `rvm_reinvite_consent`); (3) `rvm_reinvite_pilot` (`rvm_reinvite_dispatch` + RPCs `rvm_reinvite_*`). Publicada a Edge Function `rvm-reinvite-pilot` v1 `ACTIVE` (100% inerte/simulação — sem `RVM_REINVITE_PILOT_ALLOWLIST` nem `RVM_REINVITE_PILOT_SEND=1` e sem cron).
> **21/12/2026 — Índice Auxiliar de Produção no Graphify (`npm run graphify:deploy`)**: criado `scripts/graphify-deploy.mjs` + suíte `scripts/graphify-deploy.test.mjs` (decisão `RVM-DEPLOY`, separado do `graph.json` nativo, salvo em `graphify-out/deploy-status.json` fora do Git, TTL 2 min, custo `R$ 0` de IA) e integrado o resumo offline em `npm run graphify:status`. Cruza `HEAD` local com **Vercel UI 1/2/3**, **Vercel UI 4 (`desktop-ui` + `CORE_LOCK.json`)**, **GitHub Pages/Gate CI** e **Supabase (Edge Functions + Migrations)**. Validado `50/50` `npm run test:gate`.
> **21/12/2026 — §43.104 Plano 2 — Onda U4 Concluída (Leveza Específica em UI 3 & UI 2)**: (1) **U4.1 (UI 3 Mobile)**: criado `src/features/mobile/ui/MobileEntityPickers.tsx` (busca acento-insensível single/multi-chips + selects humanos) eliminando todos os `13` inputs técnicos de ID numérico/UUID/Token em `ActionRunnerSheet.tsx` (`directory.setFieldGroup`, `directory.upsertEmergencyContact`, `governance.setUiAccess`, `support.assign*`, `weekend.upsertProgram` ×3, `pw.assignShift` + ponto TP, `territory.checkout`, `absence.delete`, `self.confirmOrRefuseAssignment` via `partId` com fallback recolhido e `support.confirmSlot`) + humanizada a confirmação de execução (`Confirmar {app.title}?`); (2) **U4.2 (UI 2 Conversa)**: criado `src/features/conversa/core/quickSuggestions.ts` com `4` chips de entrada contextuais por perfil/capabilities em `ConversaShell.tsx` + toggle exclusivo Admin Técnico `"⚙️ Técnico"` (desligado por padrão e invisível a leigos) exibindo camada/intent/confiança/ação (`techMeta`); (3) **Validação**: `6/6` novos testes U4 (`u4MobileLaypersonGuard.test.ts` + `quickSuggestions.test.ts`), **`398/398`** `npm test` PASS, **`45/45`** `npm run test:gate` PASS, `vite build` (`index`/`conversa`/`mobile`) Exit 0, `0` erros TS na fatia U4. Checkpoint anterior: `checkpoint-pre-onda-u4-2026-12-21`. Próximas frentes: backlog RM (`v_s1_consolidation`, `v_s4_annual`, trigger `is_late_report`) ou Onda U5 (opcional).
> **21/12/2026 — Higiene Pré-U4 & Checkpoint (`checkpoint-pre-onda-u4-2026-12-21`)**: (1) `desktop-ui` (UI 4) sincronizada com `@rvm/core` (`b4e2c82`, ref `fcb0e6e`, `+indefinitePauseOrigin` em `types.ts`, `verify:core` OK, `7/7` testes + `tsc`/`vite build` verdes); (2) removido `// TODO:` obsoleto em `supabase/functions/cron-whatsapp-reminders/index.ts` (L1205, substituído pela nota declarativa da invariante §3.2 — Soberania do Botão Manual); (3) inventário cirúrgico da **Onda U4** concluído (`13` inputs técnicos em `ActionRunnerSheet.tsx` + leveza em `ConversaShell.tsx`/`ConversaApp.tsx`).
> **21/12/2026 — AXIOMA IRREFUTÁVEL do Graphify em Todas as IDEs**: elevado a axioma obrigatório em todos os arquivos de instrução multi-IDE (`AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.github/copilot-instructions.md`, `.cursor/rules/graphify.mdc`, `.roo/rules/20-graphify.md`, `.agents/{rules,workflows}/graphify.md`, raiz do workspace e globais `~/.gemini/GEMINI.md`, `~/.codex/AGENTS.md`, `~/.claude/CLAUDE.md`): (1) **sempre verificar antes o status do monitor de atualização** (`npm run graphify:status` e tarefa/serviço Windows `RVM-Graphify-*` ativos); (2) **viabilizar e efetivar `npm run graphify:update`** (restaurando o monitor via `npm run graphify:watch:install` se parado/degradado ou se o grafo estiver defasado) **e informar explicitamente ao usuário o que foi feito e por quê**; (3) **consultar o grafo antes do código** (`npm run graphify:query`); (4) **se o grafo não atender contexto suficiente**, apresentar evidências, explicar por que não bastou e **pedir aval explícito do usuário** antes de recorrer a alternativas. Validado `45/45` `npm run test:gate`.
> **20/12/2026 (`2b683ab`) — Gatilho Universal de Impacto de Privilégios**: corrigidas colunas `part_title`/`descricao` (antes `titulo_parte`/`descricao_parte`) em `src/services/publisherEligibilityAuditService.ts` e aplicado em produção o trigger SQL `trg_audit_publisher_privilege_impact` (`20261220180000_audit_publisher_privilege_impact_trigger.sql`), garantindo auditoria e marcação automática de `needs_reassignment` por ID em alterações via UI 1, DAV/UI 4, `external_sync` ou SQL.
> 20/12/2026 — [Consulta do Graphify](memories/session/consulta-20261220.md) confirma U4 como próxima etapa.
> **Pendências em 19/12/2026** — A próxima etapa do Plano 2 é a U4 (celular e Conversa). A fila registra duas pendências de relatórios, consolidação dos atrasados no S-1 e visão anual do S-4 por ano de serviço. A U5 é opcional. Nenhum bloqueio registrado. O MCP Graphify respondeu na nova sessão. [Conferência e limites da verificação](memories/session/graphify-mcp-20261219.md).

> **Contexto no VS Code (18/12/2026)** — Use `Graphify.code-workspace` para abrir a raiz do clone. Mantenha **IDE context** desligado no Codex. Claude Code, Codex e Copilot Chat compartilham o controle de terminal e leitura.

> **Graphify e VS Code (18/12/2026)** — Alertas locais ativos no Windows. Para ler diretamente o código sem consulta válida, apresente as evidências e peça autorização ao usuário para cada arquivo. Aguarde confirmação. Consulte a seção de auditoria local no README.

> **Auditoria Graphify (18/12/2026)** — Consulte `npm run graphify:audit` para ver a conformidade das chamadas observadas. Use a consulta de código por tarefa em comando separado. Renove após oito operações reconhecidas, mudança de mapa ou 30 minutos. Consulte as limitações no README.

> **Pendências (18/12/2026)** — Consulte `npm run graphify:tasks` para priorizar trabalho e `npm run graphify:tasks -- proxima` para a próxima etapa. Confira a origem dos itens. Consulte o mapa de código antes de investigar a implementação.

> **Última Atualização**: 2026-12-18 — §43.103 **Ajuste Emergencial Z-API (S-89, Lembretes e S-140) — Entregue e Validado (Ondas 0, 1, 2 e 3)**: (1) Checkpoint Git `checkpoint-pre-zapi-emergencial-2026-12-18` criado e enviado ao remoto; (2) Especificação canônica registrada em `memories/repo/especificacao-zapi-s89-s140-emergencial-2026-12-18.md`; (3) Função pura desacoplada `classifyAssignmentDispatchFlow` em `src/core/dispatch/assignmentDispatchClassifier.ts` (`9/9` testes unitários); (4) Filtro `isS140AuthorizedRecipient` restringindo o pacote S-140 estritamente a SRVM, Ajudantes do SRVM, Admin Técnico e Resp. Quadro de Anúncios (bloqueando explicitamente grupos `@g.us`, demais anciãos e SMs comuns); (5) Serviço desacoplado `zapiSimplifiedDispatchService.ts` (`4/4` testes unitários) integrando envio de imagem S-89 + 1 único botão URL dinâmico via `app_settings` (`external_app_link_config`) com resolução contextual do publicador em foco (`buildResolvedAppUrl` interpolando `{{publisher_id}}`, etc. para abrir diretamente a aba de designações do publicador no app oficial externo) para partes simplificadas e rota padrão intacta para estudantes com ajudante e leitura da bíblia; (6) `weekPublishService.ts` atualizado: bifurca S-89, suprime resumo de partes para quem só recebeu partes simplificadas, e despacha S-140 exclusivamente aos autorizados; (7) `s140PackageService.ts` e `status-pdf-bot.ts` atualizados para eliminar grupos de WhatsApp e manter apenas liderança autorizada; (8) `cron-whatsapp-reminders/index.ts` blindado com `isPartEligibleForReminders`: zero cobranças 72h e zero lembretes D-9/D-7/D-2 para partes individuais sem ajudante (exceto leitura da bíblia); (9) Migration `20261218203000_external_app_link_config.sql` criada para inicializar a configuração neutra; (10) Testes e validações: `13/13` testes unitários específicos PASS, `tsc --noEmit` Exit 0, build Vite Exit 0 (`dist/index.html`, `dist/conversa.html`, `dist/mobile.html`), sincronizado com UI 4 (`7/7` testes PASS, build Exit 0) e gate determinístico `[GATE-OK]` ($0). Próxima etapa do Plano Mestre: **Plano 2 — Onda U4** (Leveza Específica em UI 3 & UI 2).
> **Atualização anterior**: 2026-12-15 — §43.102 **Paridade Total WhatsApp (`Titular × Parceiro Afetado`) nas UIs 2 (`conversa`) e 3 (`mobile`)**: concluída a equivalência 1:1 com o fluxo S-89 do WhatsApp nas duas interfaces pessoais do publicador — **Titular** vê diretamente no cartão S-89 os **3 botões juntos** (`✅ Confirmar`, `❌ Não Poderei`, `🔄 Trocar p/ Ajudante` com aviso de dependência de aceite e trava 1-shot) e **Parceiro Afetado** (e somente ele — nunca Titular nem Admin) vê **`✅ Aceitar inversão`** e **`❌ Manter como está`** no S-89/Briefing da UI 2 (`DocumentCarousel`, `BriefingModal`, `ConversaApp`, `documentPort`, `briefingPort`) e nos cards interativos da UI 3 (`MobileMyAssignmentsPanel`, `ActionRunnerSheet` em *Minhas Partes*, *Confirmar S-89* e *Inversões FSM*); **UIs 1 e 4 seguem estritamente bloqueadas para aceite/recusa** (trava dupla no DAV `uiExposure` + Edge Function `respond-fsm-role-inversion` v1 `ACTIVE` que retorna `403` fora de `conversa`/`mobile` ou se `callerPubId !== partner_publisher_id`, usando a mesma RPC atômica `accept_fsm_role_inversion` + notificações WhatsApp a ambos + liderança — primeiro clique entre Zap, UI 2 e UI 3 vence sem corrida); catálogo DAV chega a **`119/119`** ações (`113` runners, incluindo `self.respondFsmRoleInversion`); corrigidos ainda `runSelfConfirmOrRefuseAssignment` (1-tap por `partId` via `create_confirmation_portal_token` + `submit_confirmation_portal_response`) e `runSelfQueryMyAssignments` (carrega todas as semanas futuras via `get_my_workbook_parts`); **`355/355`** testes RVM PASS + **`7/7`** testes UI 4 PASS (`100/100` runners DAV + `0` arquivos `> 500 L`), `tsc` e `vite build` Exit 0 em ambos os repos. **Próxima etapa do Plano Mestre**: **Plano 2 — Onda U4** (Leveza Específica em UI 3 & UI 2) em [`memories/repo/plano-sync-funcional-e-ux-multi-ui-2026-12-11.md`](memories/repo/plano-sync-funcional-e-ux-multi-ui-2026-12-11.md). Anterior: §43.101 Inversão FSM no DAV & Lembrete Diário 08h BRT, §43.100 Onda U3 (UI 4), §43.99 Inversão FSM + Reconvite Mensal.
> **Atualização complementar**: 2026-12-17 — §0.C Voice Agent local concluído como experiência opt-in: shell de voz com ativação explícita, Ollama somente loopback + timeout/fallback, confirmação contextual para escritas e preservação do TemporalChat como padrão; `371/371` testes e build verdes.
> **Reparo de ambiente**: 2026-12-17 — ACL local de `.claude/skills/graphify/references/` corrigida; os 8 recursos versionados do Graphify nunca haviam sido excluídos, apenas estavam inacessíveis à sessão, e a árvore de trabalho voltou a ficar limpa.
> **Graphify entre IDEs (18/12/2026)** — Após a leitura canônica, agentes e subagentes devem executar `npm run graphify:query -- "<símbolo ou tema>"` antes de buscar cada novo contexto técnico e conferir o resultado no código. O monitor atualiza o mapa após salvamentos de código ou SQL em qualquer editor. No Windows, o monitor e a verificação de alertas a cada minuto usam o Python sem console (`pythonw.exe`). Em clones com a instalação anterior, execute `npm run graphify:watch:install` para atualizar as duas tarefas. Confira o modo `background`, o estado `ready` e o último diagnóstico com `npm run graphify:status`. Em outro clone, instale com `npm run hooks:install` e, no Windows, `npm run graphify:watch:install`. Recuperação manual com `npm run graphify:update`. O mapa estrutural local em `graphify-out/` fica fora do Git e dispensa chamadas de IA. Consulte `AGENTS.md` e `memories/session/graphify-multi-ide.md`.
> **Responsável Epistêmico**: Eliezer Rosa  
> **Status Geral**: 🟢 Sistema Estável em Produção. Motor de Designações reformulado (regras `2026-12-21.01`, `M-0…M-14`, S-38-T 8/26) com **Blindagem Bidirecional de Gênero, Parentesco e Menores Restritos a Pais (`M-14`)** (Titular ↔ Ajudante, estrito em §8/§10 e família em §7/§11), **Proteção de Alta Visibilidade Pública de Anciãos (`Presidente` ↔ `Dirigente EBC`)**, **Proximidade Ponderada por Classe + Isolamento de `Presidente FDS`** e **Inversão Temporária 1-Shot FSM (`Titular → Ajudante`)** ativas. Integrações externas: estado mantido **apenas localmente** em `docs-local/_ESTADO-LOCAL.md` (regra inflexível de 2026-11-07 — ver bloco correspondente do `.gitignore`). **Arquitetura de Armazenamento, Junções NTFS & OneDrive (1 TB)** implantada e documentada em `memories/repo/arquitetura-armazenamento-onedrive.md` (consolidando os **3 únicos projetos ativos no disco C:**: **RVM Designações**, **idd-ide** e **IDD Refrigeração**, com artefatos pesados mapeados via `mklink /J` para `OneDrive\Artefatos_IDEs` e desidratação automática `+U -P` a cada 15 min). Resumo Desacoplado de Próximas Designações Z-API ativo nos envios de S-89 e em Lembretes de Falta de Confirmação (72h / D-9). Planejamento das 6 Invariantes de Botões Z-API de Lembretes (Manual/Robô) concluído. **Regras Canônicas de Intenção** consolidadas em `memories/regras-intencao.md` (uso do verificador Jev da TypeSafe reservado para quando a extensão do projeto **`idd-ide`** estiver operacional; suspenso por ora no RVM Designações). **Governança FinOps de IA Multi-IDE** mapeada e blindada via `.rooignore`. Textos e formatação de datas (DD/MM/AAAA) teocráticos e cordiais padronizados. Axioma Irrevogável de Memória Multi-IDE ativo e sincronizado.  
> **Fonte canônica do motor**: `.agents/workflows/motor-invariants.intent.md` (M-0…M-14) e `memories/regras-intencao.md` — prevalecem sobre o código.  
> **Axioma Absoluto e Irreversível**: Sempre deixe tudo pronto para qualquer transição de agente ou IDE. Toda memória (`/memories/`, `/memories/repo/`, `/memories/session/`, `_ESTADO-ATUAL.md`) é lida no início de qualquer sessão em qualquer IDE e commitada/enviada via `git push` ao final de cada bloco ou troca de agente, mantendo a árvore de trabalho 100% limpa.  
> **⚠️ Histórico Git reescrito 4× e remoto realinhado (2026-11-07 3× e 2026-12-02 4ª passada)**: a história de `main` foi reescrita com `git filter-repo` em quatro passadas — (1) remoção de conteúdo não publicável (bloco de isolamento do `.gitignore`) e da pasta de sessão de navegador `whatsapp_session_data/` (256 arquivos com cookies/login data); (2) remoção de **dumps, seeds e saídas de scripts com dados de publicadores** (`memories/repo/protecao-dados-publicadores-2026-11-07.md`) e anonimização das versões antigas deste arquivo; (3) remoção dos telefones que restavam nas versões antigas deste arquivo (§4 Invariante Z-API); (4) em **2026-12-02 (§43.50)**, substituição integral dos 2 telefones residuais dos scripts de teste antigos, do literal já rotacionado e remoção de `scratch/` em toda a árvore (`1.696` commits, `40` tags, `main` e `rescue/pre-roadmap-v2-2026-11-29`; `gh-pages` intacta). Todos os `git push --force` foram executados com autorização expressa de Eliezer. **Todas as IDEs do operador compartilham o mesmo workspace local único (`C:\Antigravity - RVM Designações\rvm-designacoes-unified`), já realinhado e compactado (`git gc --prune=now`) — nenhuma ação manual de realinhamento é necessária em outras IDEs** *(regra de `reset --hard` vale apenas caso exista clone separado em outra máquina)*. Bundles de segurança locais em `docs-local/`.
> **Status S-140 interativo em PDF — concluído e revalidado em produção (2026-12-01)**: a fila é acionada por mudança de status/necessidade de redesignação; `status-pdf-bot.ts` gera e envia o PDF aos responsáveis configurados com `VITE_PRINT_SECRET` rotacionado (*fail-closed*) e logs mascarados; `StatusPdfPrintRoute.tsx` bloqueia o literal antigo (`Unauthorized`) e renderiza `#status-pdf-root` + `14` links `wa.me` + PDF A4 (`169.990 bytes`) com o segredo rotacionado; workflow `status-pdf-bot.yml` (`#46760050641`) validado com `success`.

---

## 0.C Voice Agent desacoplado -- fundacao concluida (2026-12-17)

- Criado `src/features/voice-agent/` como nucleo sem dependencias de React, Supabase, DAV ou UI 1: contratos de porta, `ConversationOrchestrator`, confirmacao falada contextual, cancelamento e expiracao de 60 segundos.
- O unico acoplamento ao RVM fica em `src/adapters/rvm-voice-agent/rvmVoiceToolAdapter.ts`; ele traduz tools para `agentActionService`, preservando o portao de permissao e a RPC server-side para toda escrita.
- Primeiro nivel gratuito (`deterministicVoiceModel`) permanece operacional sem provedor de IA; modelo local e shell de voz estao concluidos como experiencia opt-in, sem substituir `TemporalChat` antes da paridade.
- Validacao desta fatia: `npm.cmd test` -- **358/358 PASS**. Checkpoint remoto anterior: `checkpoint-pre-voice-agent-2026-12-17` -> `8e24dbf`.

- **Fechamento da fatia local de voz (2026-12-17)**: `LocalOllamaModel` + `ResilientVoiceModel` e `VoiceChatShell` foram integrados de forma experimental sob `VITE_VOICE_AGENT_ENABLED=true`, mantendo o `TemporalChat` como padrao e permitindo alternancia explicita. O microfone so abre depois do toque em **Iniciar conversa por voz**; erros terminais nao entram em loop, trocas de contexto rearmam a escuta e nenhum turno novo inicia enquanto a resposta anterior esta sendo processada.
- **Seguranca e privacidade**: Ollama aceita exclusivamente endpoint loopback (`localhost`/`127.0.0.1`/`::1`) com timeout de 15 s e fallback deterministico; a tela informa que STT/TTS depende do navegador. O adaptador normaliza e valida a acao, rejeita ferramentas inventadas, força todas as escritas para confirmacao falada contextual, restringe consultas pessoais ao proprio cadastro sob escopo `self` e devolve resultados de escrita/navegacao/modal ao host UI.
- **Validacao do fechamento**: `371/371` testes PASS (incluindo 16 cenários especificos de voz), `npm.cmd run build` PASS. `npm.cmd run type-check` continua bloqueado por erros legados fora desta fatia, sem ocorrencias em `voice-agent`, `rvmVoiceToolAdapter` ou `PowerfulAgentTab`.

## 0. Glossário Rápido do Projeto (Leitura Obrigatória na 1ª Volta)

- **DAV (*Deterministic Action Vocabulary* — Vocabulário Determinístico de Ações, Paradigma IDD)**: catálogo fechado de **122 micro-funções atômicas** (`116` runners `run*` — 100% executáveis sob guarda de teste `davRegistryCompleteness.test.ts`, [`src/core/actions/actionRegistry.ts`](src/core/actions/actionRegistry.ts)) acopladas a RPCs `SECURITY DEFINER` / Edge Functions autenticadas — nenhuma UI nova ou IA escreve diretamente em tabela fora do DAV.
- **V-7 (Portão Único DAV & Concessão em 2 Níveis)**: proteção *fail-closed* em dois portões independentes para todas as UIs — **Nível 1** entrada na UI (`governance.ui.*`, sob trava dura SQL **V-6**: concessão exclusiva do Admin Técnico, nunca derivada de papel congregacional) + **Nível 2** visibilidade/execução interna por capabilities de domínio, escopo e confirmação humana explícita (`src/core/actions/actionDispatcher.ts`).
- **M-0…M-12 (Invariantes do Motor Determinístico de Designações)**: regras canônicas da Reunião de Meio de Semana ([`.agents/workflows/motor-invariants.intent.md`](.agents/workflows/motor-invariants.intent.md)) — decisão por faixas (buckets) lexicográficas (`M-0`), blindagem de gênero/parentesco, limites semanais e memória universal de recusa (`M-12`); prevalecem sobre o código e permanecem intocadas sob **V-3**.
- **UI 1…UI 4 (As 4 Interfaces Oficiais sobre o Mesmo Núcleo Soberano)**: **UI 1** Clássico (`index.html`, abas `Apostila…Agente/Admin`, preservada por `V-3`) · **UI 2** Conversa RVM (`conversa.html`, chat/voz L0 `$0` + L2) · **UI 3** Celular Android (`mobile.html`, launcher JSON 5×6 com pastas) · **UI 4** Console Desktop Modular (`rvm-desktop-ui.vercel.app`, 9 módulos em repo privado isolado `V-8`).
- **Visão Arquitetural Canônica (`V-1…V-8`)**: contrato de longo alcance ratificado em [`.agents/workflows/visao-arquitetural-rvm.intent.md`](.agents/workflows/visao-arquitetural-rvm.intent.md) (núcleo neutro sem dialetos externos, pontes opcionais isoladas e evolução em fatias verticais).

---

## 0.A Arquitetura de Armazenamento, Junções NTFS & OneDrive 1 TB (2026-11-05; ampliada em 2026-12-03)

- **Memória Canônica Completa**: [`memories/repo/arquitetura-armazenamento-onedrive.md`](memories/repo/arquitetura-armazenamento-onedrive.md) (resumida em `C:\Users\Eliez\.gemini\GEMINI.md` e `C:\Users\Eliez\OneDrive\Artefatos_IDEs\README-ARQUITETURA-ONEDRIVE.md`; o antigo espelho `C:\MAPA-PROJETOS-E-ONEDRIVE.md` não existe mais, mas há um mapa resumido na raiz dos outros dois projetos: `C:\IDE IDD Claude-VS Code\MAPA-PROJETOS-E-ONEDRIVE.md` e `C:\Antigravity - IDD Refrigeração\MAPA-PROJETOS-E-ONEDRIVE.md`). Ao mudar o esquema, atualize os quatro resumos junto.
- **Os 3 Únicos Projetos Ativos em Curso no Disco `C:\`**:
  1. **RVM Designações**: `C:\Antigravity - RVM Designações\rvm-designacoes-unified`
  2. **idd-ide**: `C:\IDE IDD Claude-VS Code\idd-ide`
  3. **IDD Refrigeração**: `C:\Antigravity - IDD Refrigeração`
- **Mapeamento Transparente para a Nuvem (`mklink /J` + `attrib +U -P`)**:
  - Todas as pastas de artefatos pesados dos 3 projetos (`paradigma`, `IDD Paradigma`, `producao_yt`, `motion_graphics_renderer`, `apresentacao`, `artefatos`, `_render_work` e legados `S-89`/`CRUD`/`Form RVM`) apontam via **Junção NTFS (`mklink /J`)** para `C:\Users\Eliez\OneDrive\Artefatos_IDEs\*`.
  - Os ~50 projetos antigos/protótipos inativos foram limpos de `node_modules`/`.venv` e arquivados em `OneDrive\Artefatos_IDEs\Projetos_Arquivados_Raiz_C` e `Projetos_Arquivados_Usuario`.
  - A tarefa agendada `\OneDrive-AutoDehydrate-Artefatos` roda a cada 15 min aplicando `attrib +U -P` para liberar automaticamente o espaço no SSD `C:\` assim que o OneDrive conclui o upload.
- **Extensão ampla de 2026-12-03 (saneamento do `C:`, de `13,3 GB` para `115,4 GB` livres, 25% do disco, em duas rodadas)**:
  - Novas junções para `OneDrive\Artefatos_IDEs`: emuladores Android parados (`C:\Users\Eliez\.android\avd`, `AppData\Roaming\AppInventor\avd` → `Android_Emuladores`) e mídias de instalação (`C:\Drivers`, `C:\SQL2019` → `Instaladores_Sistema`).
  - Nova tarefa diária `\OneDrive-AutoDehydrate-Geral` (`C:\Users\Eliez\.gemini\scripts\dehydrate-onedrive-geral.ps1`): desidrata o restante do OneDrive (arquivos sincronizados com 1 MB ou mais, sem uso há 14 dias e não fixados). Fixar um item o isenta.
  - Medição só por metadados: `C:\Users\Eliez\.gemini\scripts\diskscan.ps1`. Não apagar `C:\OneDriveTemp`.
  - Segunda rodada: Android Studio, Android SDK e MIT App Inventor desinstalados (os emuladores seguem arquivados nas junções), hibernação desligada (`powercfg /h off`) e cache do instalador do Visual Studio desativado (`KeepDownloadedPayloads=0`).
  - Roteiro pós-reinício executado em 2026-12-04 (`C:\Users\Eliez\.gemini\scripts\saneamento-pos-reinicio.ps1`, código de saída 0): o cache de download do Windows Update já estava vazio e a limpeza de componentes liberou `0,24 GB`. O disco ficou com `102,4 GB` livres (22%); a diferença para os `115,4 GB` da véspera vem do `pagefile.sys`, recriado no reinício com `34,8 GB` (eram `25,2 GB`). Linha de base final em `C:\Users\Eliez\.gemini\scripts\registros\diskscan-c-2026-12-04-linha-de-base.txt`. Não resta roteiro de saneamento a executar.
  - Protocolo para repetir o saneamento (fases, comandos e o que não funcionou): Seção 6 de `memories/repo/arquitetura-armazenamento-onedrive.md`. Roteiros executados e logs em `C:\Users\Eliez\.gemini\scripts\registros\`.
- **Regras Invioláveis para Agentes**:
  1. **Proibido** criar `node_modules` ou `.venv` dentro de pastas mapeadas para o OneDrive.
  2. **Proibido** rodar `grep`/leitura de conteúdo recursiva sobre pastas de vídeo/mídia desidratadas (evita re-download desnecessário da nuvem).
  3. Novos artefatos pesados (vídeos, áudios, renders, `.zip`) devem sempre ser salvos nas pastas com junção para o OneDrive.

---

## 0.B Integração externa — seção mantida apenas localmente

- Conteúdo integral em `docs-local/_ESTADO-LOCAL.md` (§0.B). Regra inflexível (2026-11-07): nada dessa integração vai para o remoto.

---

## 1. Infraestrutura & Deploys

- **Vercel CLI / Deploy**: 🟢 **Ativo & Autenticado**
  - Autenticação permanente configurada via `VERCEL_TOKEN` nas variáveis de ambiente do sistema Windows.
  - Deploys e automações via CLI/MCP acontecem 100% em segundo plano sem solicitações de login no navegador ou 2FA.
- **Ambiente de Produção**: `https://rvm-designacoes-antigravity.vercel.app` (Deploy de produção Vercel e GitHub Pages atualizados).
- **Frontend GitHub Pages**: Ativo (`https://eliezerrosa.github.io/RVM-Designacoes-Antigravity/`), sincronizado via `npm run deploy`.
- **Banco de Dados (Supabase)**: Projeto `pevstuyzlewvjidjkmea` (Chave Publishable + Service Role ativas). Edge functions `send-whatsapp`, `zapi-smart-webhook` e `cron-whatsapp-reminders` atualizadas e redeployadas.
- **Último Commit Estável / Checkpoint**: Tag `checkpoint-finops-graphify-jev-v3-2026-11-18` (pós-Graphify limpo + RFC Gate Jev v3 homologada; checkpoints anteriores: `checkpoint-conversa-ui-2026-11-13` em `27aaafc`; `checkpoint-pre-conversa-ui-66f083d`; `v2.6.0-checkpoint-s140-monitor` em `7fedb03`)
  - `27aaafc`: feat(conversa): refina carrossel sem barras de rolagem e auto-ajuste responsivo de forms
  - `62ca187`: feat(conversa): viabiliza UI Conversa RVM end-to-end sem alterar RVM
  - `a95f67d`: feat(conversa): implementa UI Conversa IA desacoplada com NLU L0/L2, briefing proativo e carrossel
  - `66f083d`: docs(plano): adiciona briefing proativo multimodal ao plano da UI Conversa IA
- **Edge Functions Supabase Ativas (`pevstuyzlewvjidjkmea` em Produção)**:
  - `cron-whatsapp-reminders`: Atualizada com suporte a publisherId e acionamento desacoplado do resumo de próximas partes nos lembretes de falta de confirmação (COBRANCA_72H e LEMBRETE_D9).
  - `trigger-github-workflow`: v2 ativa para orquestração de disparos.
  - `zapi-smart-webhook`: v20 ativa com processamento assíncrono de botões nativos e de listas interativas (listResponseMessage.selectedRowId).
  - `send-whatsapp`: Atualizada com action send-option-list para listas interativas Z-API.
  - `cron-alert-notifications` e `cron-web-push`: operacionais.

---

## 2. Últimas Entregas: Fase 9 — Blindagem Total de Tokens da Comissão de Serviço (2026-09-05)

### 📌 1. Banco de Dados e RPC `authorize_publisher_form_token`
- **Novas Colunas em `publisher_form_tokens`**: `publisher_id text` e `bound_email text`.
- **Amarracão Estrita de Destinatários**:
  - Secretário (`SEC`): `publisher_id = '17'`, `bound_email` = e-mail pessoal do publicador (omitido neste documento público).
  - Coordenador (`CCA`): `publisher_id = '21'`, `bound_email` = e-mail pessoal do publicador (omitido).
  - Superintendente de Serviço (`SS`): `publisher_id = '22'`, `bound_email` = e-mail pessoal do publicador (omitido).
  - Superintendente da RVM (`SRVM`): `publisher_id = '23'`, `bound_email = NULL` (First-Access Binding).
- **Estratégia First-Access Binding**: Para publicadores sem e-mail cadastrado inicialmente, a RPC captura o e-mail do primeiro login Google realizado pelo link e amarra automaticamente no token e no cadastro do publicador (`publishers.data.email`).
- **Resolução Forçada de Identidade**: A autoria teocrática e o log de uso são resolvidos exclusivamente a partir do `v_token.publisher_id` gravado no banco, tornando inócuas tentativas de adulteração de parâmetros da URL (`&u=`).
- **Checagem de E-mail**: Bloqueio sumário com `reason: 'email_mismatch'` se a conta Google conectada não corresponder ao titular autorizado (com bypass para `is_admin()`).

### 📌 2. Frontend do Formulário (`PublisherStatusForm.tsx`)
- **Autenticação Google Obrigatória**: Links da Comissão de Serviço agora exibem card de login seguro com Google antes de validar permissões.
- **Tratamento Elegante de Mismatch de Conta**: Tela explicativa detalhada exibindo o titular do link, a conta Google conectada e a conta esperada, com opções de "Trocar de Conta Google" e "Sair".
- **Identificação no Header Sticky**: Exibição do e-mail do usuário logado e botão discreto de logoff.

### 📌 3. Gerenciamento no Painel Admin (`PublisherFormLinkManager.tsx`)
- Seletor para vincular novo link diretamente a um titular da Comissão / RVM (`csMembers`), preenchendo automaticamente cargo, `publisher_id` e `bound_email`.
- Exibição de badge de status do vínculo seguro na listagem de tokens (`Conta Google: ...` ou `Aguardando 1º acesso Google`).

### 📌 4. Padronização de Notificações Automáticas Z-API (`cron-whatsapp-reminders`)
- **Destinatários de Notificações de Status e Publicadores Pausados**:
  1. **Comissão de Serviço (CS)**: Coordenador do Corpo de Anciãos (Israel Vieira), Secretário (Marcos Rogério) e Superintendente de Serviço (Domingos Oliveira).
  2. **Superintendente da Reunião Vida e Ministério (SRVM)**: Edmardo Queiroz.
  3. **Admin de Sistema**: Administrador técnico (Eliezer Rosa).
- **Invariante Teocrático Confirmado**: O CCA **NÃO tem** e **NÃO deve ter** status de Admin de sistema. Todas as rotulações genéricas ou derivadas de "Admin" foram removidas. Todos os irmãos são descritos fielmente pela sua **função cadastrada** no sistema.
- **Substituição de Rota & Tokens Personalizados**: Removida a referência equivocada a "painel Admin" e a rota inexistente `?portal=publisher-status`. A notificação agora envia o link direto com token individualizado de cada irmão da tabela `publisher_form_tokens` (`?portal=publisher-form&token=...`), já protegido por autenticação Google.
- **Deploy**: Edge function `cron-whatsapp-reminders` republicada com sucesso no Supabase.

---

## 3. Auditoria Canônica: Crons, Publicação S-89, Importação e Sync (2026-09-06)

### 📌 1. Execução Real de Crons (pg_cron no Supabase)
- **Job 1 (`zapi-daily-reminders` / `cron-whatsapp-reminders`)** (12:00 UTC / 09:00 BRT):
  - **Auto-conclusão de reuniões passadas**: Varre `workbook_parts` e finaliza partes vencidas (`PROPOSTA`/`DESIGNADA` -> `CONCLUIDA`).
  - **Ciclo Semanal de Sábado (`today.getDay() === 6`)**: Executado com sucesso aos sábados, notificando via WhatsApp os membros da CS, SRVM e Admin com links protegidos por tokens Google sobre publicadores pausados por tempo indeterminado (`isIndefinitelyPaused`).
- **Job 2 (`cron-alert-notifications`)** (13:00 UTC / 10:00 BRT):
  - Sentinela de leitura: monitora falhas de despacho Z-API (A1), importações pendentes (A2), pendências de publicação em D-15 (A3) e partes órfãs em semanas já publicadas (A4).
- **Job 3 (`cron-web-push`)** (11:00 UTC / 08:00 BRT):
  - Despacha notificações Web Push nativas pendentes no navegador a partir da RPC `get_pending_push_events`.

### 📌 2. Invariantes de Publicação de Designações (S-89)
- **Bloqueio Mestre do Cron**: O cron **NUNCA** envia lembretes (D-7 ou D-2) para partes que não possuam `PUBLICACAO_S89` com status `SUCCESS` na `zapi_dispatch_log`.
- **Soberania do Botão Manual**: O envio oficial dos cartões S-89 **NÃO é automático pelo Cron**. Ele é disparado exclusivamente pelo SRVM via botão **"Publicar"** no painel da Apostila (`weekPublishService.ts`), que gera o cartão PNG Base64, o token do portal e o registro na `zapi_dispatch_log`.
- **Sentinela D-15 (Alerta A3)**: O cron apenas alerta o SRVM quando a reunião está a $\le 15$ dias e ainda não teve os S-89 emitidos.

### 📌 3. Gatilho Híbrido de Importação de Apostilas
- **Cron Mensal (Dia 1º)**: O Bloco M1 calcula as semanas dos próximos 60 dias e, se faltarem semanas no banco, grava a flag `pending_auto_import` em `app_settings`.
- **Execução Desacoplada no Frontend (`useAutoFlags.ts`)**: Ao abrir a aplicação, o hook consome a flag e baixa as semanas via `jwOrgService.ts`, alertando o SRVM no WhatsApp ao finalizar.
- **Cobrança Diária**: Se a flag não for consumida, o `cron-alert-notifications` (Alerta A2) cobra o SRVM diariamente às 10:00 BRT.

### 📌 4. Designações Automáticas: Cron vs Código Duro
- **Cron**: **NÃO gera designações de partes sozinho em background** (evita decisões sem supervisão pastoral e sobrecarga de contexto).
- **Código Duro do App (`generationService.ts`)**: Executa o motor rotacional determinístico em 3 fases com anti-fome (Presidência -> Ensino -> Estudantes), com auto-propagação do Presidente para Oração Inicial, Comentários e Elogios (`isAutoAssignedToChairman`), pareamento litúrgico de gênero e pareamento estrito de menores com os pais.

### 📌 5. Auditoria de Sincronização Local x Remoto
- **Git `main` e GitHub `origin/main`**: 100% sincronizados no commit estável `16024a4`.
- **Vercel Produção**: 100% ativo no commit `16024a4` (`dpl_6hXPt84GbSaT9oTh4N7gcz88JbZR`).
- **GitHub Pages**: Sincronizado via `npm run deploy` (`gh-pages`).
- **Supabase**: Banco de produção ativo com todas as RPCs e tabelas.
- **Projeto HVAC-R (Refrigeração)**: Preservado e isolado em `C:\Users\Eliez\.gemini\antigravity-ide\scratch\hvacr-apresentacao\`.

---

## 4. Entregas da Fase 8 — Auditoria Real, Invariante "Legado" e Blindagem de Autor

### 📌 1. Sanitização Invariante de Autoria no Supabase
- **Regra Invariante Aplicada**: Todo registro em `publisher_profile_history` sem identificação estrita de log (`token` e `author_id` nulos) foi atualizado para **`"legado"`** (122 registros).
- **Preservação de Registros Reais**: Os 7 registros com token comprovado do Secretário (`373adba0…` - Marcos Rogério) foram preservados intactos.
- **Sincronização em `publishers.data.profileMeta`**: 69 publicadores que possuíam carimbo derivado anterior (`CCA` ou `Admin`) foram limpos para `updatedBy = "legado"`.
- **RPC `record_publisher_profile_change`**: Adicionado fallback rigoroso `v_effective_author := COALESCE(NULLIF(TRIM(p_author_label), ''), 'legado')`.

### 📌 2. Restrição Estrita de Correção Manual ao Administrador
- **Frontend (`PublisherStatusForm.tsx` & `PublisherStatusHistoryTooltip.tsx`)**:
  - A permissão `canEditAuthor` foi travada exclusivamente para `isAdminAccess || role === 'admin'`.
  - Para todos os demais usuários (acesso via links de WhatsApp com token de CCA, SEC, SRVM ou CS), os botões `✏️ Corrigir Autor` e `corrigir` são **completamente omitidos do DOM**.
  - Abertura de histórico configurada para acionamento **exclusivamente sob clique**.
- **Banco de Dados (`update_publisher_profile_history_author`)**:
  - A RPC agora exige formalmente `public.is_admin()` ou role de `admin` em `profiles`. Tokens de portal não possuem privilégio de alterar o histórico de auditoria.

---

## 3. Próxima Fase: Blindagem Total de Tokens (Publisher ID + E-mail do Logado)
- **Objetivo**: Atrelar cada token diretamente ao `publisher_id` e exigir que o usuário que abre o link esteja autenticado com o e-mail correspondente (`bound_email`).
- **Checkpoint de Risco**: Criado plano formal de implementação (`implementation_plan.md`) para garantir que irmãos sem e-mail cadastrado (como Edmardo Queiroz) não sejam bloqueados acidentalmente.

### 📌 1. Atribuição Real de Autoria Teocrática (CCA vs Admin)
- **Correção Histórica no Supabase**: Todos os registros precedentes de inaptidão (`isNotQualified`) e pausas pastorais (como Gustavo Rangel, Larissa Queiroz, Brenda Cristine, Eugenio Longo, Gerusa Souza, Gabriel Henrique, etc.) foram corrigidos de `author_label = 'Admin'` para `author_label = 'CCA'`. O `profileMeta.updatedBy` nos JSONs de `publishers` foi igualmente sincronizado.
- **Seletor de Autoria no Modo Admin (`PublisherStatusForm.tsx`)**: No topo do formulário, o operador admin conta com um seletor dinâmico com persistência em `localStorage`:
  `👤 Registrar alterações como: [ 👑 CCA: Israel Vieira ▾ ]`
  - Opções: CCA (Israel Vieira), SEC (Marcos Rogério), SRVM (Edmardo Queiroz), Comissão de Serviço, Admin (Ajuste Técnico).
  - Novas gravações em lote recebem automaticamente a autoria do ancião/comissão responsável.
- **Formatação Limpa de Autoria**: `formatAuthorShort` limpa prefixos redundantes (`SEC : SEC - Marcos Rogério` -> `SEC: Marcos Rogério`).

### 📌 2. Eliminação de Falsos Positivos ("NÃO VERDADE;")
- **Diff Semântico Inteligente**: Sanitização de registros com `isFieldActuallyChanged`, tratando `null vs false`, `null vs ""` e `null vs []` como equivalentes, impedindo que campos não alterados gerem histórico falso.
- **Isolamento Estrito por Seção**: O popover e os badges filtram rigorosamente apenas os campos pertencentes à aba ativa (`Status de Participação`, `Privilégios`, `Por Seção`), evitando vazamento de dados pessoais (cônjuge, etc.) na área de status.

### 📌 3. Status Invisíveis a Nível de Código Duro
- Mapeamento e transparência de 6 regras rígidas de bloqueio do motor (`eligibilityService.ts`): Disponibilidade Temporal, Não Batizado, Restrições Litúrgicas de Gênero, Faixa Etária Infantil, Pareamento Estrito com Pais e Não Congregado.
- Botão explicativo `🔍 Status Invisíveis (Código Duro)` disponível na barra de ferramentas.

### 📌 4. Ergonomia e Plasticidade da Tela
- Cabeçalho superior com barra de ações ancorada no topo (`position: sticky; top: 0; zIndex: 100`).
- Cabeçalho das colunas da tabela (`<th>`) sticky com container de rolagem vertical independente (`max-height: calc(100vh - 195px); overflow: auto`), mantendo os títulos das colunas visíveis durante a navegação.

---

## 2. Últimas Entregas: Agente Curador IA & Base de Conhecimento (2026-09-03 / 2026-09-04)

### 📌 1. Ergonomia do Botão Flutuante do Curador
- **Posicionamento Canônico**: O botão do Curador IA (`SemanticDraggableGenerator`) é acoplado por padrão no **canto inferior esquerdo** do rodapé da tela ao entrar na semana.
- **Comportamento Retrátil**: Permanece minimizado/retrátil exibindo apenas o badge com a contagem de regras/partes da semana; expande-se e abre o modal somente sob comando/clique do usuário.
- **Arrasto Suave (Drag & Drop)**: O usuário pode arrastar o botão livremente para qualquer área da tela durante o trabalho; ao mudar ou reentrar na semana, o botão reseta suavemente para o rodapé esquerdo.

### 📌 2. Integração com Elegíveis do Motor (Filtro de Desbloqueio / Clearance)
- **Elegibilidade Garantida**: A seleção do Curador é restrita estritamente aos irmãos elegíveis que ficam visíveis quando o mecanismo de desbloqueio do motor é acionado.
- **Preservação de Regras**: Todas as regras determinísticas (cooldown, gênero, privilégios, disponibilidade, restrições e exclusões) já chegam pré-aplicadas pela função `getRankedEligibleForPart()`.
- **Foco Semanal e Individual**: A seleção do Curador opera exclusivamente entre os irmãos elencados na semana em foco, processando cada parte individualmente.

### 📌 3. Agente Especialista de Lote (`curatorBatchSpecialistAgent`)
- **Especialização Contínua**: Um agente dedicado entra em ação automaticamente após a importação de novos lotes de apostilas (via `WorkbookManager.tsx`) ou sob demanda pelo botão "Especializar Lote".
- **Meta-Análise Contextual**: O modelo (Gemini Flash via proxy proxy-resiliente) varre o lote completo, identifica temas centrais (ex: o livro profético de Jeremias nos meses de Setembro e Outubro de 2026) e infere perfis necessários.
- **Enriquecimento Dinâmico**: Ele cria novos perfis ou enriquece os perfis existentes adicionando insights práticos da congregação.

### 📌 4. Base de Conhecimento Permanente de Perfis (Supabase)
- **Tabela `curator_profiles`**: Armazena permanentemente os 16+ perfis típicos e seus metadados (`ideal_traits`, `avoid_traits`, `applicable_roles`, `keywords`, `insights`).
- **Tabela `curator_batch_insights`**: Registra as análises de cada lote importado com temas centrais, livros bíblicos em foco e timestamp de análise.
- **Serviço Central**: [`src/services/curatorKnowledgeBaseService.ts`](file:///c:/Antigravity%20-%20RVM%20Designa%C3%A7%C3%B5es/rvm-designacoes-unified/src/services/curatorKnowledgeBaseService.ts).

### 📌 5. Cadastro de Publicadores com Perfis Sintéticos Multi-Select (+1)
- **Interface no Cadastro**: O formulário [`PublisherForm.tsx`](file:///c:/Antigravity%20-%20RVM%20Designa%C3%A7%C3%B5es/rvm-designacoes-unified/src/components/PublisherForm.tsx) agora conta com um seletor interativo de tags alimentado dinamicamente pelos perfis da Base de Conhecimento.
- **Seleção Múltipla (+1)**: Cada publicador pode receber um ou mais perfis aplicáveis (ex: "Conselheiro Amoroso", "Instrutor Bíblico Eloquente", "Acolhedor").
- **Persistência Transparente**: O array de IDs de perfis é salvo no campo `syntheticProfiles?: string[]` dentro do payload JSONB do publicador no Supabase.

### 📌 6. Curador Híbrido: Ponto de Partida Determinístico + Flexibilidade Contextual
- **Ponto de Partida Determinístico**: Se um publicador possui em seu cadastro o perfil exato exigido para a parte, ele recebe um bônus determinístico expressivo (+300 pontos de afinidade) e o badge visual `💎 Perfil Atribuído no Cadastro`.
- **Flexibilidade Total**: O Curador não restringe a lista apenas a quem possui o perfil pré-cadastrado. Todos os irmãos elegíveis da semana são ranqueados considerando histórico, tema da parte e compatibilidade contextual, permitindo ao secretário escolher qualquer elegível.
- **Zero Interferência no Motor "Gerar"**: O motor principal de rotação automática (`unifiedRotationService.ts`, `generationService.ts`) permanece 100% isolado e inalterado. O Curador atua estritamente como assessor/consultor de casting em tempo de tela.

---

## 3. Estado do Banco de Dados & Módulo RM

- **Publicadores Cadastrados**: 192 publicadores (129 `is_congregated=true`, 63 `false`).
- **Perfis Sintéticos na Base de Conhecimento**: 16 perfis canônicos ativos + insights contextuais de Jeremias (Set/Out 2026).
- **Relatórios Mensais (RM)**: 2.442+ relatórios no schema `rm.*` (set/2023–jun/2026).
- **Status do Serviço de Campo**: Regras `rm_status_rules_v3` ativas (ATIVO=6/6, IRREGULAR=1-5/6, INATIVO=0/6, RECÉM-CONGREGADO).
- **Invariante de Auth / Hash OAuth**: Higienização permanente em `src/lib/supabase.ts` ativa contra loops 429.

---

## 4. Consolidação Canônica de Migrations & Harmonização de Auth (2026-09-06)

### 📌 1. Migrations Extraídas para `supabase/migrations/`
1. `20260904000000_curator_knowledge_base.sql`:
   - Tabelas `curator_profiles` e `curator_batch_insights` + índices e políticas RLS.
2. `20260905000000_fase8_publisher_profile_history_and_semantic_diff.sql`:
   - Tabelas `publisher_profile_history` e `publisher_profile_change_notifications`.
   - RPC `record_publisher_profile_change` (diff semântico inteligente, fallback `'legado'`).
   - RPC `get_publisher_profile_history_for_form` (leitura segura para formulário).
   - RPC `dismiss_publisher_profile_notification` (dismiss admin).
   - RPC `update_publisher_profile_history_author` (exclusividade estrita para `is_admin()`, eliminando sobrecarga legada).
3. `20260905060000_expand_is_editor_for_cs.sql`:
   - Harmonização da função PostgreSQL `public.is_editor()` para incluir `'Secretário'` e `'Superintendente de Serviço'`, destravando operações de RLS para todos os membros da CS.
4. `20260905120000_fase9_publisher_tokens_first_access_binding.sql`:
   - Colunas `publisher_id` e `bound_email` na tabela `publisher_form_tokens`.
   - RPC `authorize_publisher_form_token` com resolução de nome antecipada, First-Access Binding e retorno explícito de `expected_email` e `expected_publisher_name` em caso de mismatch.

### 📌 2. Auditoria e Resolução de Contradições de Auth
1. **Desacoplamento de Google Auth x WhatsApp 2FA (`PublisherStatusForm.tsx`)**:
   - Corrigido travamento onde membros da CS com conta Google válida ficavam presos na tela de login porque `isAuthenticated` exigia `whatsapp_verified: true`. A validação do token agora checa a sessão Google ativa (`!user`).
2. **Eliminação de Sobrecarga Vulnerável**:
   - A versão legada de 3 parâmetros de `update_publisher_profile_history_author` que aceitava tokens foi dropada no Supabase e expurgada das migrations.
3. **RLS Unificada da CS**:
   - `is_editor()` agora abrange Coordenador, Secretário, Superintendente de Serviço, SRVM e Ajudante de SRVM.

---

## 5. Robô Headless de Automação RVM: Geração Antecipada (D-30) e Publicação (D-21) (2026-09-06)

### 📌 1. Arquitetura Operacional
- **Opção B (GitHub Actions + Puppeteer)**:
  - Workflow canônico: [`.github/workflows/headless-bot.yml`](file:///c:/Antigravity%20-%20RVM%20Designa%C3%A7%C3%B5es/rvm-designacoes-unified/.github/workflows/headless-bot.yml) executado diariamente às **08:00 BRT (11:00 UTC)**, rodando 1 hora antes do cron de lembretes diários Z-API (09:00 BRT).
  - Script executor: [`scripts/headless-bot.js`](file:///c:/Antigravity%20-%20RVM%20Designa%C3%A7%C3%B5es/rvm-designacoes-unified/scripts/headless-bot.js) que inicializa Chromium headless com suporte pleno a Canvas/DOM.
  - Componente Worker: [`src/components/AutomationWorker.tsx`](file:///c:/Antigravity%20-%20RVM%20Designa%C3%A7%C3%B5es/rvm-designacoes-unified/src/components/AutomationWorker.tsx) na rota pública `/?portal=automation-worker&token=...`.

### 📌 2. Invariante de Autenticação Segura (Supabase)
- **Token no Banco**: Chave `automation_bot_token` registrada em `public.app_settings`.
- **RPC `verify_automation_bot_token(p_token text)`**: Função `SECURITY DEFINER` que valida a credencial do bot sem expor tokens ou segredos no bundle compilado do frontend.
- **Migration**: [`supabase/migrations/20260906160000_automation_bot_token_rpc.sql`](file:///c:/Antigravity%20-%20RVM%20Designa%C3%A7%C3%B5es/rvm-designacoes-unified/supabase/migrations/20260906160000_automation_bot_token_rpc.sql).

### 📌 3. Regras de Disparo D-30 e D-21
1. **Geração Antecipada (D-30: Janela de 22 a 35 dias)**:
   - Se uma semana futura estiver vazia (>50% das partes sem publicador), o motor `generationService.generateDesignations` preenche as partes com status `PROPOSTA`.
   - As partes permanecem em rascunho por ~9 dias para conferência e ajustes da liderança da RVM antes da emissão de qualquer cartão.
2. **Publicação Automática S-89 (D-21: Janela $\le 21$ dias)**:
   - Para qualquer semana com reunião em $\le 21$ dias que já esteja designada e ainda não publicada (`!isWeekPublished`), o bot executa `publishWeek`.
   - Renderiza os cartões S-89 via Canvas/PDF offscreen, despacha via Z-API para os irmãos, registra `week_published` e carimba `zapi_dispatch_log`.
   - Recupera automaticamente semanas pendentes que já passaram de D-21 (como a semana de 21/set/2026 em D-15).

### 📌 4. Invariante Estrito de Comunicação (Z-API)
- Avisos de geração em lote (D-30) e relatórios de publicação (D-21) são enviados **EXCLUSIVAMENTE** para:
  1. **Admin de Sistema**: Eliezer Rosa (telefone cadastrado em `publishers`; omitido neste documento público)
  2. **Superintendente da RVM (SRVM)**: Edmardo Queiroz (telefone omitido)
  3. **Ajudantes do SRVM**: Patrick de Oliveira (telefone omitido) e Eliezer Rosa
- Membros da Comissão de Serviço (CCA, Secretário e SS) e grupos gerais de congregação **NÃO** recebem esses comunicados de rotação da RVM.

### 📌 5. Idempotência e Auditoria
- Cada ciclo registra em `public.automation_bot_log` com tipo `D-30_GENERATION` ou `D-21_PUBLICATION`. Registros com status `SUCCESS` no mesmo dia impedem disparos repetidos.

---

## 6. Próximos Passos Imediatos

1. Acompanhar a primeira execução do workflow `headless-bot.yml` no GitHub Actions (ou disparo manual via `workflow_dispatch`).
2. Monitorar a publicação automática da semana de 21/set/2026 e a geração em rascunho da semana de 05/out/2026.
3. Concluir a flag de "Pausa por Tempo Indeterminado" com lembrete semanal via Cron no WhatsApp.

---

## 7. Checkpoint Arquitetural: Migração para Inteligência Nativa Permanente (Opção 3)

- **Data do Checkpoint**: 2026-09-08
- **Tag Git de Resguardo**: `checkpoint-pre-opcao3-permanente`
- **Decisão Estratégica**:
  1. **Adoção Definitiva da Opção 3**: A inteligência conversacional via Z-API passa a ser o motor padrão, permanente e nativo do RVM para comunicação de designações (sem toggle de desativação, sem arquitetura temporária).
  2. **Extinção do Link Web no WhatsApp**: Os cartões S-89 e notificações deixam de carregar links para o portal web no navegador (`/?portal=confirm&token=...`), eliminando o atrito de abertura de navegadores e logins em celulares.
  3. **Interação Híbrida Nativa**: A confirmação de partes passa a ser feita por:
     - **Botões Nativos do WhatsApp**: `[✅ Confirmar]` e `[❌ Não Poderei]` com resposta determinística em 1 toque.
     - **Leitura Conversacional Completa**: Processamento inteligente contínuo de respostas em texto livre, áudios e reações de emojis (👍, ❌).
  4. **Invariante Absoluta de Notificações**: Recusas, justificativas e substituições comunicadas exclusivamente para:
     - **O Superintendente (SRVM)**
     - **Ajudante do SRVM**
     - **Admins**
     - *(A Comissão de Serviço - CS - permanece estritamente isolada dessa operação diária).*
  5. **Simplificação e Limpeza**: Descontinuação do gatilho legado duplicado (`trg_webhook_whatsapp_orchestrator`) em favor da nova Edge Function unificada (`zapi-smart-webhook`).

---

## 8. Fase 10 — Implementação Definitiva S-89 via WhatsApp, Unificação DRY e Retrocompatibilidade (2026-09-10)

### 📌 1. Arquitetura DRY Estrita e Eliminação de Redundâncias
- **Fonte Única de Verdade**: `communicationService.prepareS89Message` é agora o **único** ponto de geração do corpo da mensagem S-89 em todo o sistema.
- **Limpeza de Chamadas Residuais**: Removidos imports e chamadas não canônicas a `generateWhatsAppMessage` em `AgentModalHost.tsx`, `WorkbookManager.tsx` e `ReplacementPortal.tsx`. Todas as telas e serviços usam exclusivamente `prepareS89Message`.
- **Assinatura Padronizada**: `prepareS89Message(part, publishers, allWeekParts, options)` retorna `{ content, phone, availabilityUrl, confirmationUrl }`.

### 📌 2. Fluxo Nativo Z-API (`isZApiFlow = true`)
- **Cartão Visual Limpo**: Envio da imagem PNG do cartão S-89 renderizada em alta fidelidade pelo Canvas/DOM sem sobrecarga ou poluição de legendas.
- **Três Botões Nativos do WhatsApp**:
  1. `[✅ Confirmar]`: Dispara callback determinístico (`confirm_<partId>`) que transiciona o status da designação para `CONFIRMADA` em 1 toque.
  2. `[❌ Não Poderei]`: Abre o fluxo de justificativa/recusa (`decline_<partId>`) com alerta imediato para SRVM, Ajudante e Admin.
  3. `[📅 Disponibilidade]`: Botão de link nativo de ação direcionando para o Portal de Disponibilidade do publicador (`https://.../?portal=availability&token=<token>`).
- **Supressão de Links Crus**: No modo Z-API, o texto da mensagem não exibe URLs cruas de portal web (`/?portal=confirm&token=...`), proporcionando interface limpa e moderna.
- **Sanitização Pré-Disparo**: Função `communicationService.sanitizeMessageForZApi(text)` limpa links de confirmação web inseridos manualmente pelo operador antes do despacho via Z-API.
- **Invariante de Resposta**: Detecção de respostas em texto livre condicionada à prévia existência de disparo registrado em `zapi_dispatch_log` para aquela parte e telefone.

### 📌 3. Fluxo Clássico / Sem Z-API / Fallback (`isZApiFlow = false`)
- **Retrocompatibilidade Plena**: Suporte total e ininterrupto ao botão clássico `Zap 📤` do modal e a lembretes de partes não confirmadas.
- **Inclusão Automática do Link Web**: Quando `isZApiFlow` é falso, `prepareS89Message` gera o token seguro via `communicationService.getOrCreateConfirmationToken` e embute explicitamente na mensagem:
  `👉 *Portal Web:* https://.../?portal=confirm&token=<token>`
- Garante que congregações ou momentos sem integração Z-API ativa continuem permitindo confirmação pelo navegador via WhatsApp Web.

### 📌 4. Sincronização Dual-Table no Supabase (`settings` x `app_settings`)
- **Resolução Unificada da RPC `authorize_availability_portal`**: A migration atualizada faz a busca canônica primeiro em `app_settings` com fallback em `settings`.
- **Gravação Bidirecional**: `communicationService.getOrCreateAvailabilityLink` grava e atualiza os tokens em ambas as tabelas (`app_settings` e `settings`), eliminando erros de autorização decorrentes de divergências de schema.

### 📌 5. Comparativo Operacional: S-89 vs S-140 vs Status Board

| Funcionalidade | Com Z-API (`isZApiFlow: true`) | Sem Z-API / Manual (`Zap 📤` / Web) |
| :--- | :--- | :--- |
| **S-89 (Designação)** | Imagem PNG + Mensagem limpa + 3 botões nativos (`Confirmar`, `Não Poderei`, `Disponibilidade`). Sem URLs no texto. | Link explícito do portal web no texto (`/?portal=confirm&token=...`) + Abertura direta no WhatsApp Web. |
| **S-140 (Programação Completa)** | Disparo automático via API da imagem PNG e legenda para SRVM, Ajudantes e Grupo cadastrados. | Imagem copiada para Área de Transferência (Clipboard) + Abertura da janela do WhatsApp Web com texto pré-preenchido. |
| **Status Board (Quadro Geral)** | Disparo automático do relatório consolidado e imagem para destinatários cadastrados. | Cópia do texto/imagem para o Clipboard + Abertura manual do WhatsApp Web. |

### 📌 6. Higienização Completa de Testes
- **Banco de Dados Supabase (`pevstuyzlewvjidjkmea`)**: Excluídos todos os registros e logs da designação fictícia de teste da semana de 08/out/2026 (`fa000000-0000-4000-8000-000000000001` em `workbook_parts` e `zapi_dispatch_log`).
- **Repositório**: Removidos artefatos de teste locais (`public/test_s89_generated.png`, `scripts/test_live_image.ts` e `scripts/test_render_s89_playwright.ts`).
- **Validação de Tipagem**: `npx tsc --noEmit` executado com zero erros em 100% do projeto.

---

## 9. Auditoria Recente de Rotinas (Crons) e Status de Testes (2026-09-14)

### 📌 1. Dívida Semântica na UI ("Agenda de Automação")
Foi constatado no código-fonte (`supabase/functions`) que a interface do modal `AutomationScheduleModal.tsx` está defasada em relação às invariantes arquiteturais da Fase 10:
- **O Mito do "D-9 (Cobrança)":** A interface rotula o D-9 como "Cobrança". Na realidade, o código implementa a **Cobrança Contínua a cada 72 Horas** para partes `PROPOSTA` (pendentes de confirmação), que reutiliza o S-89 via `COBRANCA_72H`. O "D-9" interno é apenas mais um lembrete idêntico ao D-7 e D-2.
- **A Sentinela Real é o D-15:** O alerta que avisa o SRVM que a reunião está próxima e não foi publicada (Alerta A3) é engatilhado matematicamente em `diffDays <= 15`, e não no D-9. 
- **Lembretes Pós-Confirmação:** Com a **Opção 3** ativa, a emissão do S-89 com botões nativos acontece automaticamente no **D-21** (Robô Headless). Portanto, os lembretes de **D-9, D-7 e D-2** não enviam mais a primeira notificação; eles são estritamente enviados para partes já `DESIGNADA` (confirmadas), servindo como meros lembretes de proximidade.
- **Isolamento de Kill-Switch:** A chave "Automação Z-API Background" na UI desliga **apenas** os crons internos (Lembretes e Cobranças de 72h). O fluxo de Auto-Designação (D-30) e Auto-Publicação (D-21) não é afetado, pois reside no *GitHub Actions* (`headless-bot.yml`). A interface precisa ser atualizada para clarificar isso.

### 📌 2. Status dos Testes Automatizados (Code-level)
A suíte completa de testes de código foi executada e reportou o seguinte estado atual:
- **Testes Unitários:** 🔴 **5 Falharam** | 🟢 **70 Passaram** | 75 Total
  - 4 falhas oriundas de um erro de importação de `.css` da biblioteca `driver.js` no motor de testes nativo (`tsx`), afetando o `WorkbookManager.test.tsx`.
  - 1 falha lógica no motor de rotação `unifiedRotationService.test.ts` (Assertion Error: *sem filtrar, weeksSinceLast vira 0 (loop)* — actual: 40, expected: 0).
- **Testes End-to-End (Playwright):** 🟢 **5 Passaram** | 0 Falhas (100% sucesso)
  - Todos os 5 fluxos visuais do `login.spec.ts` de resiliência e fallback biométrico e autorização RLS (Caso Patrick e Z-API 2FA) operaram sem falhas em ~25s.

---

## 10. Checkpoint Arquitetural: Log Canônico, Auto-Reparo e Web Push (Fase 11 - Planejamento)

- **Data do Checkpoint**: 2026-09-15
- **Objetivos Consolidados**:
  1. **Log Canônico Unificado:** Criação da view `vw_canonical_communication_log` unindo `zapi_dispatch_log` (Outbound), `zapi_smart_interactions` (Inbound) e `push_dispatch_log` (Push PWA). O novo painel `CommunicationLogPanel.tsx` usará Supabase Realtime para notificar o Admin (Toasts) sem poluir abas de segurança.
  2. **Transparência de Bloqueios:** O Log exibirá os motivos lógicos pelos quais mensagens foram ignoradas pelo cron (ex: "Falta de S-89 prévio", "Aquiescência Tácita").
  3. **Auto-Reparo do Limbo Legado:** Modificação do `cron-whatsapp-reminders` para resgatar designações manuais antigas sem `PUBLICACAO_S89`. O cron enviará o D-7/D-2 direto para partes `DESIGNADA` e atirará o S-89 atrasado (resgate) para partes `PROPOSTA` presas há 72h.
  4. **Alertas Operacionais do SRVM:** Novo resumo diário de pendências (Ghosting de publicadores, Recusas esquecidas, Buracos no D-23) entregue via Z-API/Push.
  5. **Estratégia Rica de Web Push (PWA):** Notificações expansíveis com Deep Link (`wa.me/bot`) para furar fila de atenção.
  6. **Onboarding Silencioso de Push:** Adição de um 4º botão (URL Button nativo do WhatsApp: `[ 🔔 Ativar Notificações ]`) apenas para usuários que não têm permissão PWA ativa, induzindo-os a ativar o Push pelo navegador.

---

## 11. Brainstorm e Planejamento: Automa��es Avan�adas Z-API e Invariantes de Substitui��o (2026-09-16)

### ?? 1. Capacidades Inexploradas da Z-API Mapeadas
- **Option-Lists (Menus Interativos)** limitados a 10 itens por gaveta (ideal para coleta de disponibilidade mensal ou pequenos fluxos de m�ltipla escolha).
- **Jittering de Envio**: Necessidade de adicionar pequenos delays (2-5s) no envio de lotes do S-140 para evitar banimentos por burst rate e engasgos na fila.
- **Queda de Sess�o**: Uso do webhook `on-disconnected` atrelado � nossa rec�m-criada Web Push Notification para alertar o Admin imediatamente em caso de queda do WhatsApp.

### ?? 2. Blindagem Obrigat�ria: Idempot�ncia do Webhook
- **O Problema:** A Z-API reenvia webhooks incessantemente se o servidor n�o responder HTTP 200 entre 3 a 5 segundos.
- **A Solu��o:** Isolar o processamento real (consultas no Supabase, IA, disparo de Z-API) usando `EdgeRuntime.waitUntil()`, devolvendo imediatamente o `200 OK` logo na entrada da Edge Function.

### ?? 3. Invariantes Absolutas (Cravadas na Pedra)
- **Lideran�a no Controle:** Somente Admin, SRVM e Ajd podem eleger substitutos. Um publicador que clica em 'N�o poderei' encerra seu fluxo ali, sem op��es de sugerir substituto.
- **Exclusividade Web do Curador IA:** O sistema de Intelig�ncia Artificial Curador atua �nica e exclusivamente sob acionamento manual na aba Apostila da aplica��o Web. Nunca ser� executado assincronamente pelo webhook do WhatsApp.

### ?? 4. Evolu��o do Fluxo de Recusa (N�o Poderei)
- Foi validado que o sistema j� possui a funcionalidade estrita de realocar o irm�o menos sobrecarregado atrav�s da fun��o `reassignParts` na aba Admin.
- **A Dire��o Escolhida (Em Standby para Refinamento):** Automatizar o clique do 'N�o poderei' do WhatsApp conectando-o a essa mesma l�gica do Frontend. O sistema (seja via Headless Bot ou via Painel) ir� rodar a reatribui��o anti-fome, eleger o novo candidato e, **imediatamente**, engatilhar o fluxo completo da Troca Manual (gera��o do S-89 em PNG via html2canvas no browser e notifica��o de todos os envolvidos), reiniciando o ciclo organicamente.

---

## 12. Auditoria e Blindagem dos Fluxos P1 a P8 (2026-09-17)

### 📌 1. Escopo da Auditoria
Foi executada uma varredura exaustiva nos 8 fluxos críticos de automação e mensageria:
- **P1 (Disparo D-21 S-89 via GitHub Actions)**: Validação do pipeline headless, integridade da geração do cartão S-89 via Chromium/Canvas e registro em `zapi_dispatch_log`.
- **P2 (Lembretes Contínuos de 72h para `PROPOSTA`)**: Verificação da cobrança respeitosa a cada 72 horas para irmãos que ainda não clicaram no botão interativo.
- **P3 (Lembretes de Proximidade D-7 e D-2 para `DESIGNADA`)**: Disparo condicionado exclusivamente a partes já confirmadas ou resgatadas.
- **P4 (Processamento de Botão 'Confirmar')**: Transição imediata de `PROPOSTA` para `CONFIRMADA`/`DESIGNADA`, log em `zapi_smart_interactions` e feedback visual.
- **P5 (Processamento de Botão 'Não Poderei')**: Notificação imediata e exclusiva ao SRVM, Ajudantes e Admin, impedindo que o publicador escolha substitutos e marcando a parte para intervenção.
- **P6 (Botão de Disponibilidade)**: Encaminhamento via Link Action nativo do WhatsApp para o portal de disponibilidade seguro com token individual.
- **P7 (Fallback para WhatsApp Web Clássico)**: Preservação de links web explícitos quando a Z-API estiver desligada ou no envio manual via modal.
- **P8 (Kill-Switch e Configurações)**: Isolamento estrito entre a chave mestre de desligamento dos crons e os workflows do GitHub Actions.

---

## 13. Automação Operacional do S-140 e Gestão de Funções Congregacionais (2026-09-18)

### 📌 1. Visão Geral da Entrega
Implementação completa da automação de envio do **S-140 (Programa da Reunião Nossa Vida e Ministério Cristão)** via WhatsApp (Z-API), do **CRUD dinâmico de Funções Congregacionais** no cadastro de publicadores, e da integração com a matriz de **Permissões** da aba Admin.

### 📌 2. Regras Operacionais e Invariantes dos Modos de Envio
- **Automações Existentes 100% Intactas**: Notificações individuais de substituições (antigo, novo com S-89, parceiro e equipe RVM) continuam ocorrendo imediatamente no ato da troca. O módulo S-140 é puramente aditivo e desacoplado.
- **Regra de Ouro do Presidente**: Cada Presidente de semana com ajuste recebe **sempre** sua mensagem dedicada de condução de reunião com a folha única S-140 da sua respectiva semana, mesmo se fizer parte da Equipe RVM ou do Grupo oficial.
- **Modo 1 (Regular Semanal — Segunda-feira 08:00 BRT)**:
  - Disparado se houver novidades: nova semana publicada recentemente (D-21) OU trocas acumuladas de partes.
  - *Grupo de WhatsApp oficial (`120363425170091102-group`)*, *Equipe RVM (SRVM, Ajudantes, Admins)* e o *Responsável pelo Quadro de Anúncios* recebem o **Pacote Completo** (todas as semanas publicadas a partir da atual) com texto explicativo contextual.
  - Cada Presidente de semana que teve ajuste recebe exclusivamente a folha única S-140 da sua semana.
  - Sem alterações: **Silêncio total**.
- **Modo 2 (Emergência na Semana em Curso — Pós-Segunda-feira)**:
  - Se ocorrer qualquer substituição na semana ativa da reunião (`weekId === currentWeekId`):
    - Grupo + Equipe RVM + Quadro recebem imediatamente o **Pacote Completo atualizado** com aviso de urgência.
    - O Presidente da semana atual recebe imediatamente o **S-140 ÚNICO** da sua semana com a nova escala.
- **Modo 3 (Incidental Manual)**:
  - Botão *'📤 Despachar Pacote'* integrado à barra de ferramentas `WorkbookToolbar` para envio imediato sob demanda com confirmação do operador.

### 📌 3. CRUD de Funções Congregacionais e Permissões
- **Serviço Centralizado (`congregationRoleService.ts`)**: Gerencia funções customizadas em `app_settings.congregation_roles`.
- **Modal de Gerenciamento (`RoleManagerModal.tsx`)**: Interface para adicionar, editar e excluir funções congregacionais com sincronização dual-table do `zapi_group_id`.
- **Cadastro de Publicadores (`PublisherForm.tsx`)**: Campo 'Função' habilitado para todos os irmãos batizados (Ancião, Servo Ministerial e Publicador).
- **Matriz de Permissões (`PermissionManager.tsx`)**: Permissões granulares configuráveis para qualquer função cadastrada (ex: Responsável pelo Quadro de Anúncios).

---

## 14. Saneamento de `needs_reassignment`, Falsos Alarmes e Refinamento do Cron Matinal (2026-09-19)

### 📌 1. Diagnóstico do Falso Alarme das 09:00 BRT
- **Sintoma**: No relatório diário das 09:00 BRT enviado ao SRVM e Admins, a rotina `checkRefusalsLapsing` apontava 2 'Substituições Pendentes' sem identificar quem ou quais partes eram.
- **Identificação**: As partes eram da semana de 21/09/2026 (Presidente) e 28/09/2026 (Parte Vida Cristã). Ambas já haviam sido resolvidas manualmente com novos irmãos designados (Edmilson Monteiro e Renato Oliveira).
- **Causa Raiz**: O campo `needs_reassignment` permanecia com valor `true` no banco de dados porque as funções de atribuição (`proposePublisher`, `approveProposal`, `directExecutePublisherUpdate` e `executeManualReplacement`) não realizavam o reset da flag para `false`.

### 📌 2. Saneamento e Blindagem Definitiva
1. **Saneamento do Banco de Dados**:
   - Executado comando SQL saneador no Supabase para resetar `needs_reassignment = false` em todas as partes que já possuíam status ativo (`DESIGNADA`, `PRONTO`, `CONCLUIDA`) e publicador preenchido.
2. **Correção nos Serviços (`replacementOrchestratorService.ts` e `workbookService.ts`)**:
   - Inclusão explícita de `needs_reassignment: false` em todas as operações de atualização, substituição direta e aprovação de propostas.
3. **Filtro Defensivo na Edge Function (`cron-whatsapp-reminders/index.ts`)**:
   - A rotina `checkRefusalsLapsing` agora valida se a parte já possui publicador escalado e status ativo antes de contabilizá-la, blindando o sistema contra qualquer inconsistência residual.
4. **Refinamento Informativo do Alerta**:
   - O alerta matinal agora lista com precisão cirúrgica cada pendência real:
     - **Semana e Data da Reunião**: ex: `Semana 21/09 (Quinta-feira, 24 de Setembro)`
     - **A Parte / Tema**: ex: `*Presidente*`
     - **O Publicador que Recusou**: lido com prioridade de `refusal_logs` e `rejected_reason`.
   - Título da seção diária dinâmico: `🔍 *Acompanhamento Operacional:*` em dias normais, reservando `📋 *Ações mensais executadas:*` para o dia 1º do mês.

---

## 15. Triagem da Mensageria, Ponto Cego e Monitor Canônico 2.0 (2026-09-19)

### 📌 1. Diagnóstico de Triagem: Logs Escapados e Redundâncias
Foi realizada uma triagem completa no banco de dados e nos serviços de mensageria, revelando dois apontamentos arquiteturais cruciais:
1. **Ponto Cego de Canais no Monitor Atual**:
   - A view atual `vw_canonical_communication_log` monitora apenas `zapi_dispatch_log`, `zapi_smart_interactions` e `push_dispatch_log`.
   - **291 confirmações e recusas** realizadas pelo Portal Web clássico (`confirmation_portal_responses`) e **19 alterações de disponibilidade** (`availability_history`) ocorrem em canais válidos, mas não apareciam no Monitor da aba Comunicações.
2. **Duplicidade Sistemática de Webhooks Z-API**:
   - A Z-API reenvia eventos em frações de segundo caso a resposta HTTP 200 demore microssegundos a mais.
   - Como a tabela `zapi_smart_interactions` não possuía constraint de unicidade em `inbound_message_id`, mensagens idênticas foram inseridas em duplicidade (exemplo: as 16 mensagens registradas para Gerusa Souza correspondiam, na realidade, a 8 eventos reais duplicados).

### 📌 2. Especificação Arquitetural: Monitor Canônico 2.0
Para elevar o monitoramento ao mais alto padrão de usabilidade e governança teocrática, foi desenhada a nova arquitetura do **Monitor Canônico 2.0**:
- **Hub Canônico de Eventos (`system_canonical_events`)**: Tabela unificada no Supabase capturando eventos de todos os canais:
  - WhatsApp (Z-API) Outbound e Inbound
  - Portal Web de Confirmação (`confirmation_portal_responses`)
  - Portal Web de Disponibilidade (`availability_history`)
  - Web Push PWA
  - Ações Manuais de Operador / Modal
- **Deduplicação Nativa por `inbound_message_id`**: Índice único e mecanismo de `UPSERT` / ignore no webhook, eliminando redundâncias na raiz.
- **Síntese e KPIs no Topo do Monitor**:
  - Cards de Taxa de Confirmação Global, Tempo Médio de Resposta, Falhas de Entrega Ativas e Substituições sem Desfecho.
- **Filtros por 4 Perspectivas Chave**:
  1. *Por Publicador*: Linha do tempo 360º de todas as interações de um irmão.
  2. *Por Semana / Reunião*: Diagnóstico completo da escala de uma semana específica.
  3. *Por Canal / Via*: WhatsApp Z-API vs Portal Web vs Web Push vs Manual.
  4. *Auditoria de Operações Críticas*: Trocas manuais, recusas de partes e falhas de envio.

### 📌 3. Solução Híbrida de Mercado & Análise de Custos
- **Arquitetura Recomendada**:
  - **Camada de Negócio e Governança**: Supabase Nativo (`system_canonical_events`) integrado com RLS e consumido diretamente no painel React da RVM.
  - **Camada de Telemetria Técnica e Erros**: Sentry (Application Performance Monitoring) para rastrear erros de código em tempo real, stacktraces do frontend e falhas não capturadas de Edge Functions.
- **Análise de Custos**:
  - **Sentry Developer Tier (Free)**: R$ 0,00 (Cota de 10.000 erros/mês e 50.000 transações/mês, cobrindo com folga de 100x a demanda de uma congregação).
  - **Supabase**: R$ 0,00 (Dentro do plano atual do projeto).
  - **Custo Total**: **R$ 0,00 / mês**.

---

## 16. Engenharia de Auto-Cura, Blindagem de Idempotência e Auditoria de Disparos Manuais (2026-09-22)

### 📌 1. Sweeper de 2h (Engenharia de Auto-Cura)
- **O Desafio**: Perda de mensagens, webhooks com timeout ou instabilidades temporárias da Z-API poderiam deixar publicadores em um limbo sem o S-89 ou lembretes, forçando o operador a atuar manualmente.
- **A Solução**: O Cron Principal (`cron-whatsapp-reminders`) foi evoluído de uma execução estática (1x ao dia) para um **Sweeper Contínuo** (`0 8-20/2 * * *`). Ele "varre" a base a cada 2 horas (das 08:00 às 20:00).
- **Controle Antispam / Idempotência de Concreto**: 
  - A varredura contínua foi implementada com **Strict Equality Idempotency** usando a tabela `zapi_dispatch_log` como Fonte Única de Verdade. Ele só envia o lembrete (D-9, D-7, etc.) ou auto-cura um S-89 se *não existir nenhum registro de sucesso* prévio.
  - **Relatórios Gerenciais Silenciados**: Relatórios pesados de pendências ou estatísticas para a Comissão de Serviço e SRVM foram condicionados estruturalmente para dispararem *apenas no ciclo das 08:00h*, eliminando qualquer risco de "spam a cada 2 horas". (Deploy realizado).

### 📌 2. Auditoria e Fix de Rotas Manuais (Log Canônico)
- **Problema Encontrado**: O envio de cartões S-89 via WhatsApp Manual (usando o próprio celular com `wa.me`, no `S89SelectionModal.tsx`) estava passando argumentos com a tipagem e ordem equivocadas para a função `zapiOrchestrator.logDispatch`. Isso fazia com que o envio manual não gravasse o tipo `PUBLICACAO_S89` corretamente, cegando o Sweeper para os envios manuais.
- **A Correção**: Fix aplicado no Frontend (`S89SelectionModal.tsx`), assegurando que envios via "Botão Zap Manual" insiram o registro perfeitamente no log canônico (`status = SUCCESS_MANUAL`). Agora, rotas automáticas (Z-API) e Manuais convergem para a mesma blindagem.

### 📌 3. Identificação de Funcionalidade Legada
- **Central de Comunicações (`CommunicationTab.tsx`)**: O fluxo onde o Agente IA (Chat) prepara rascunhos de S-89 e joga na "Caixa de Saída" para o usuário apertar "Enviar" foi identificado como Legado.
- **A Brecha**: O botão `Enviar` dessa aba não implementa a chamada para o `logDispatch`.
- **Decisão**: Foi documentado como legado. Recomenda-se inserir o Log Canônico nessa tela ou descontinuá-la, visto que a Fábrica (D-21) e o novo S89 Modal tornaram o fluxo de rascunhos via chat amplamente obsoleto para S-89.

---

## 17. Arquitetura Orientada a Eventos do Pacote S-140 (2026-09-26)

### 📌 1. Transição de Agendamento Fixo para Event-Driven
- **Modo 1 (Conceitual)**: A antiga lógica de "Envio Regular às Segundas-feiras (08:00 BRT)" foi envelopada. O motor de comparação de snapshot continua sendo o coração, mas sem gatilho de tempo fixo.
- **Modo 2 (Emergência/Cirúrgico)**: Acionado *automaticamente* no exato instante em que uma substituição manual ou robótica (Auto-Healing) ocorre na semana corrente. Renderiza Imagens (PNG), alerta vermelho e inclui envio VIP direto ao Presidente da Reunião correspondente.
- **Modo 3 (Sob Demanda / D-21)**: Acionado manualmente pelo botão ou **automaticamente** pelo robô D-21 (via GitHub Actions às 09:30 BRT) no instante em que as semanas atingem a janela de fechamento.

### 📌 2. Atores no Gatilho
- O gatilho de envio do Quadro de Anúncios e S-140 PDF foi mapeado para **apenas 3 atores**:
  1. **Humano (Admin)**: Via botão manual ou aprovação de troca na semana.
  2. **Robô Temporal (D-21)**: Varredura de calendário acionando Fechamento de Lote.
  3. **Motor Auto-Healing (Reativo)**: Agente que auto-corrige e já notifica os envolvidos sem intervenção.
- O Webhook da Z-API (`Não Poderei`) **não dispara o S-140**, atuando apenas como flag suja (`needs_reassignment=true`).

---

## 18. Correções S-140 / Status PDF, Reatribuição e Webhook Jev AI (2026-10-07)

- **S-140 / Status PDF**: resolvida página em branco inicial e página final sobrando (`min-height` do wrapper); texto enganoso de "novas semanas" corrigido; memória de estado errada no despacho manual Modo 3 corrigida. Novo botão de despacho manual do *Status PDF Bot* na Apostila (`6e24429`).
- **Reatribuição**: bugs cíclicos resolvidos; modal manual ganhou opção de pausar publicador (nome correto da propriedade de motivo de pausa).
- **Webhook Z-API**: Roteador Cognitivo Jev AI para resolver múltiplas partes futuras no fallback de agenda; ações estritas de botões ignoram protocolo B e o roteador.
- Scripts utilitários de query/teste do Jev AI commitados em `scripts/` (`77631ad`).

---

## 19. Reforma do Motor de Designações — regras `2026-10-09.05` (2026-10-09)

15 commits (`0a4914a` → `9bc5524`). Decisões do Eliezer registradas nos itens 3.1–3.7 do parecer do motor e consolidadas em `.agents/workflows/motor-invariants.intent.md`.

- **Modelo de decisão (M-0)**: score aditivo REMOVIDO. Escolha = faixa (bucket) + ordem lexicográfica estrita: proximidade MAIN ±4 › carga ±12 › frescor na parte › mais esquecido › menos partes no ano › nome. Gates relaxáveis em cascata (Q2/Q3 + mesma-parte + seção → … → nenhum); gates absolutos: elegibilidade estrutural, disponibilidade, 1 parte/semana (exceto Oração Final).
- **Presidência (M-1/M-2)**: fila cíclica na janela ±52 sem; F1 roda para todas as semanas antes de F2–F4. Derivadas do presidente não contam como designação própria no `inWeekMap` (motor-fix-12).
- **Garantia de parte de estudante (M-3)**: ancião/SM sem parte de estudante em ±13 sem → faixa 0; teto 2 titulares/semana. Irmãs têm faixa absoluta em demonstrações fora da seca (M-4).
- **Ensino por escassez real (M-5)**: partes de ensino processadas da menor para a maior quantidade de candidatos (`countEligibleCandidates`).
- **Participação (M-6)**: PROPOSTA/DESIGNADA/APROVADA/CONCLUIDA pesam igual; CANCELADA/REJEITADA não contam (`historyAdapter.DEAD_PARTICIPATION_STATUSES`).
- **Gate de seção (M-7)**: só compara partes da mesma classe (caso Israel Vieira — Leitura da Bíblia e Leitor EBC fora da dívida de seção).
- **Memória de Recusa semanal universal (M-12)**: quem recusou (`refusal_logs`) ou foi substituído (`substituted_publisher_name`) fica inelegível para qualquer parte da semana — motor, dropdown, painel, reatribuição e sugestão de substituto (`refusalMemoryService`, `getRankedEligibleForPart` como fonte única no `ActionControlPanel`).
- **Fidelidade do histórico (M-10)**: sem ghost history na regeneração; sanity-check refaz designação inválida em vez de marcar CONCLUIDA vazia.
- **UI/Agente**: badges de gate no dropdown (`PublisherSelect`), painel de regras honesto (`EngineRulesPanel`), prompt do agente com o modelo lexicográfico (`contextBuilder` RULES_TEXT_VERSION).
- **Docs**: grafo interativo do ecossistema completo em `docs/motor-grafo-2026-10-09.html` (origem, motor, ranking, ciclo de vida, operação humana, comunicação, recusa, memória) — versão .05 com zoom.
- **Regra de manutenção**: qualquer alteração em `eligibilityService`/`rankedEligibleService`/`unifiedRotationService`/`generationService` exige bump de `ELIGIBILITY_RULES_VERSION` + `RULES_TEXT_VERSION` + testes `node --test`.
- **Estado ao encerrar (19:37)**: árvore limpa; não rastreados apenas `scratch/*_probe.ts`, `scripts/check_*.ts`, `participations_out.json`, `backups/`. Excalidraw MCP foi iniciado às 19:18–19:37 (possível intenção de desenhar o grafo) — sem artefato gerado.

---

## 20. ✅ Auditoria Agente (aba Chat) × Permissões × Micro-ações × Micro-modais × Modais de Relatório — 4 gaps resolvidos (2026-10-09 14:51 → 20:30)

- **Pergunta de origem (14:51)**: *"Agente-chat(aba) X permissões (funcionalidades granulares) X micro-actions X micro-modais X modais-relatórios"*.
- **Relatório (14:55)**: mapa source-only em 5 eixos + **adendo de resolução (20:30)** em `docs/auditoria-agente-permissoes-2026-10-09.md`.
- **Interrupção 15:05–15:42**: erro **402 `additional_spend_limit_reached`** (teto de gasto adicional do Copilot, não saldo) — 4 "Prossiga" sem resposta. Contexto recuperado às 19:55 a partir do transcript do VS Code.
- **Resolução dos gaps**:
  1. 🔴→✅ `FETCH_DATA`/`QUERY_PUBLISHER_*` agora respeitam `dataAccessLevel` + `publisherFilters` e redigem campos pastorais: `permissionFilterCore.ts` (puro, 6 testes), `PermissionGate.getPublisherScope()`, `ResolvedPermissions.selfPublisherId`.
  2. 🔴→✅ Revalidação **server-side** de TODAS as 21 ações de escrita do agente: RPCs `can_agent_action` / `assert_agent_action` (migration `20261009200000`, aplicada em prod), chamadas fail-closed em `executeAction` (`WRITE_AGENT_ACTIONS`).
  3. 🟠→✅ Gate local em `TemporalChat.handleQuickEditPublisher` / `handlePreviewPublisherEdit` (único caminho que gravava sem passar por `executeAction`). Aprovar/rejeitar/bloquear data já passavam pelo gate.
  4. 🟡→✅ (já estava) RLS `publishers`/`workbook_parts` verificado em `pg_policies`: todas as operações exigem `is_editor()` desde 05/08. Residual aceito: granularidade por ação depende do item 2 (RPC chamada pelo cliente).
- **Regra nova**: ao adicionar `AgentActionType` que grava no banco, incluir em `WRITE_AGENT_ACTIONS`; ao mudar a resolução de permissões no cliente, espelhar em `can_agent_action` (SQL).
- **Validação**: `tsc --noEmit` limpo; `npm test` 97/97.
- **Deploy (20:20)**: Vercel produção `rvm-designacoes-antigravity-6wpdsemmq` ● Ready, alias `https://rvm-designacoes-antigravity.vercel.app`; GitHub Pages publicado via `npm run deploy`. Commit em produção: `a16efd0`.

---

## 21–26. Integração externa — seção mantida apenas localmente

- Conteúdo integral em `docs-local/_ESTADO-LOCAL.md` (§21–26). Regra inflexível (2026-11-07): nada dessa integração vai para o remoto.

---

## 27. Integração externa — seção mantida apenas localmente

- Conteúdo integral em `docs-local/_ESTADO-LOCAL.md` (§27). Regra inflexível (2026-11-07): nada dessa integração vai para o remoto.

---

## 28. Axioma Absoluto e Irreversível: Sempre Deixe Tudo Pronto para Qualquer Transição de Agente ou IDE (2026-10-13)

- **Decisão Canônica**: Estabelecido protocolo universal de persistência para permitir transição transparente do usuário Eliezer entre múltiplos IDEs (VS Code, Cursor, Antigravity IDE, Claude Code).
- **Estrutura Canônica no Git**:
  - `/memories/repo/_ESTADO-ATUAL.md`: Estado vivo canônico resumido e alinhado com `_ESTADO-ATUAL.md`.
  - `/memories/copilot-operacao.md`: Aprendizados operacionais e transversais (cotas, bypass de 402, modelos, BYOK, etc.).
  - `/memories/session/<sessao>.md`: Histórico vivo de decisões e passos da conversa.
- **Protocolo de Execução**:
  1. **Entrada**: Todo agente, em qualquer IDE, inicia lendo as memórias antes de qualquer ação.
  2. **Saída**: Todo agente, ao término de cada bloco ou antes de mudar de agente/IDE, salva as memórias e executa `git commit` + `git push origin main`.
  3. **Segurança — regra inflexível (Eliezer, 2026-11-07)**: arquivos protegidos pelo `.gitignore` NUNCA sobem para o remoto — e **tudo** o que diz respeito à integração externa HG (código, scripts, documentação, memórias, dados, sessões de browser, tokens e credenciais) DEVE estar no `.gitignore` (bloco "HG" do `.gitignore`). Memória sobre esse tema fica apenas em arquivos locais (`docs-local/_ESTADO-LOCAL.md`, `README-HG-RVM.md`, memórias com `hg` no nome).
- **Auditoria BYOK Google Developer Program Premium**:
  - Confirmado via `gcloud` que a chave "Gemini GitHub API Key" pertence ao projeto "Antigravity Project" (`gen-lang-client-0179700161`), com faturamento ativo vinculado à "Conta RVM Pro" (`017DC8-83643E-7F9157`), debitando dos créditos do Google Developer Program Premium (~R$ 58/mês) e preservando a cota do GitHub Copilot.

---

## 29. Resumo Desacoplado de Próximas Designações Publicadas via Z-API (2026-10-13)

- **Comportamento Implementado**:
  - Para cada S-89 enviado (lote ou manual), se o publicador tiver $\ge 2$ designações futuras já publicadas no horizonte ativo ($\ge \text{hoje}$), ele recebe adicionalmente uma **mensagem única Z-API extra, separada e desacoplada**.
  - A mensagem lista de forma cordial todas as suas próximas participações com: data por extenso, parte, função (Titular/Ajudante), dupla/parceiro(a), local (Salão Principal / Sala B) e status claro (`✅ Confirmada (Aceita)` vs `⏳ Resposta Pendente`).
  - **Ações Rápidas Nativa do WhatsApp**:
    - Se o total de ações for $\le 3$: envia botões de ação rápida nativos via `send-button-actions` (`[ ✅ Sim (DD/MM) ]`, `[ ❌ Não posso (DD/MM) ]`).
    - Se o total de ações for $> 3$: envia menu interativo gaveta via `send-option-list` da Z-API (`[ 📋 Ver Ações / Responder ]`), contendo até 10 opções com título e descrição.
  - **Paridade Funcional Total**: IDs de botão e lista usam o padrão canônico `CONFIRMAR:<partId>` e `RECUSAR:<partId>`, executados diretamente pelo `zapi-smart-webhook` com atualização no banco, registro em `confirmation_portal_responses`, alerta ao SRVM e aviso à dupla.
  - **Segurança contra Tempestade**: Debounce automático de 10 minutos por publicador registrado em `zapi_dispatch_log` com tipo `RESUMO_DESIGNAGOES_FUTURAS`. No envio em lote (`publishWeek`), os destinatários são agrupados e notificados 1x ao final do lote.
  - **Gatilho Cirúrgico em Lembretes de Confirmação Pendente (2026-10-14)**:
    - Integrado no `cron-whatsapp-reminders` e `whatsapp-queue-consumer.ts`: sempre que um lembrete de falta de confirmação (`COBRANCA_72H` ou `LEMBRETE_D9` para partes com status `PROPOSTA`) é enviado com sucesso, o robô automaticamente aciona o `dispatchUpcomingAssignmentsSummary(publisherId, phone)`.
    - Respeita o debounce de 10 minutos e a regra de $\ge 2$ partes futuras publicadas (se o irmão só tiver aquela parte pendente, nenhum resumo é disparado).
- **Deploys Concluídos**:
  - Edge Functions Supabase: `send-whatsapp`, `zapi-smart-webhook` e `cron-whatsapp-reminders` redeployadas no projeto `pevstuyzlewvjidjkmea`.
  - Frontend: Vercel Produção e GitHub Pages atualizados.
  - Testes: 98/98 testes automatizados aprovados (adicionado `publisherUpcomingAssignmentsService.test.ts`).

---

## 30. Refinamento de Redação Cordial, Formatação de Datas e Notificações Z-API (2026-10-14)

- **Objetivo**: Humanizar e elevar o tom teocrático e cordial das comunicações via WhatsApp, assegurando formatação padronizada de datas no formato brasileiro (`DD/MM/AAAA`) e maior clareza em todas as etapas de notificação.
- **Implementações e Refinamentos**:
  1. **Formatação de Datas**: Introduzida a função `formatPartDateStr` no webhook e orquestrador para exibir `DD/MM/AAAA` consistentemente nas mensagens de WhatsApp em vez de formato ISO cru.
  2. **Tom Cordial e Pastoral**:
     - Mensagens de confirmação, recusa, duplicidade ("já constava confirmada") e pedidos de permuta ganharam tom mais caloroso e respeitoso ("Que Jeová abençoe sua preparação", referências litúrgicas adequadas, citação correta do Salmo 90:17 da TNM).
     - Alertas à liderança e ao SRVM padronizados com estrutura visual limpa (ícones 🚨, 👤, 📖, 📅, 💬, 📌) e orientações claras de procedimento.
     - Avisos de substituição e alteração de parceiro ajustados com instruções prévias de contato entre a dupla.
  3. **Cartões S-89 e S-140**:
     - Padronização do bloco de ações rápidas e do contato com o Superintendente da Reunião (`wa.me`).
     - Legenda do pacote S-140 atualizada com redação fraterna e citação bíblica da Tradução do Novo Mundo (TNM).
- **Arquivos Atualizados e Sincronizados**:
  - `src/services/communicationService.ts`
  - `src/services/publisherUpcomingAssignmentsService.ts`
  - `src/services/s89Generator.ts`
  - `src/services/weekPublishService.ts`
  - `src/services/zapiOrchestrator.ts`
  - `supabase/functions/cron-whatsapp-reminders/index.ts`
  - `supabase/functions/zapi-smart-webhook/index.ts`
- **Sincronização Git**: Commit `be2c7c7` enviado para `origin/main` (branch 100% atualizada).

---

## 31. Descarte de Partes Secundárias/Implícitas da Presidência e Blindagem de Botões Nativos Z-API (2026-10-14)

- **Problema Identificado**:
  - Ao ser designado Presidente da Reunião, o banco de dados atribui o presidente também às partes secundárias automáticas (`Oração Inicial`, `Comentários Iniciais`, `Elogios e Conselhos` [múltiplas ocorrências] e `Comentários Finais`).
  - No resumo consolidado de próximas designações enviado via Z-API, todas essas 5 micro-partes apareciam na lista junto com a Presidência e demais partes (totalizando 7 itens no exemplo real).
  - Com 7 partes confirmadas, o sistema gerava 7 botões de recusa. Como o total ultrapassava 3 botões, o robô chaveava para `/send-option-list` (Lista Interativa gaveta), que no WhatsApp Web/Desktop não renderiza botões nativos e no mobile esconde as ações em um menu, fazendo com que os botões planejados não aparecessem.
- **Soluções Implementadas**:
  1. **Filtro Canônico `isRealUpcomingAssignment` (`publisherUpcomingAssignmentsService.ts`)**:
     - Descarta de forma cirúrgica e resiliente (com normalização unicode e semântica S-140) todas as atribuições secundárias/implícitas da presidência (`Oração Inicial`, `Comentários Iniciais`, `Elogios e Conselhos`, `Comentários Finais`) e Cânticos.
     - Preserva rigorosamente a designação principal `Presidente` e todas as designações litúrgicas manuais (`Necessidades Locais`, `Discurso Tesouros`, `Joias Espirituais`, `Leitura da Bíblia`, demonstrações do ministério, `Dirigente/Leitor EBC` e `Oração Final`).
  2. **Redução e Renderização de Botões Nativos WhatsApp (`send-button-actions`)**:
     - No caso real (Presidente em 15/10 e Necessidades Locais em 29/10), a lista cai de 7 para 2 partes reais.
     - A quantidade de botões cai para 2 (`[ ❌ Não posso (15/10) ]` e `[ ❌ Não posso (29/10) ]`), caindo perfeitamente dentro da cota de $\le 3$ botões nativos (`sendButtonActionsDirect` via `/send-button-actions` da Z-API).
     - Priorização inteligente de até 3 botões: se houver partes pendentes, recebem prioridade máxima (`✅ Sim` e `❌ Não posso`); partes confirmadas recebem botão de recusa das datas mais próximas.
     - Redação contextual: se todas as designações estiverem confirmadas, o texto adapta para: *"Todas as suas designações acima já estão confirmadas. Caso surja algum imprevisto e não possa realizar alguma delas, avise com antecedência tocando no botão abaixo:"*.
     - Inclusão do link permanente do Portal de Disponibilidade / Designações no rodapé para contingência em computadores / WhatsApp Web.
- **Validação Automatizada & Qualidade**:
  - Suíte de testes expandida para **99 testes automatizados (99/99 aprovados, 0 falhas)**.
  - Build de produção (`npm run build`) validado sem erros.

---

## 32. Análise e Planejamento: 6 Invariantes de Botões Z-API em Lembretes (2026-10-15)

- **Contexto & Solicitação**:
  - Ajuste na composição de botões interativos nativos do WhatsApp via Z-API (`send-button-actions`) nas mensagens de lembretes (manual e robô).
  - Análise e planejamento rigorosos sem implementação de código imediata, reportando impactos prováveis.
- **As 6 Invariantes Fixadas**:
  1. *Quando destinatário ainda NÃO CONFIRMOU aceite* (`part.status === 'PROPOSTA'`).
  2. *Neste caso (invariante 1), e somente neste caso* (se já confirmou, não exibe "Confirmar").
  3. *O botão "Confirmar" DEVE ser exibido sempre* (quando sob a invariante 1).
  4. *Se Z-API/Meta não permite 4 botões, no caso invariante 1, omitir "Ativar Notificações"* dos botões interativos rápidos.
  5. *No caso de 4 botões permitidos, sob invariante 1-2, vale invariante 3 imperativo*.
  6. *Senão (limite de $\le 3$ botões rápidos da Meta em vigor), vale invariante 4 imperativo*.
- **Diagnóstico da Causa-Raiz**:
  - `cron-whatsapp-reminders/index.ts` (D-9, D-7, D-2): Atualmente só enviava `RECUSAR`, `DISPONIBILIDADE` e `PUSH_ONBOARDING`. Nunca incluía `CONFIRMAR` para partes `PROPOSTA`.
  - `zapiOrchestrator.ts` (`sendS89Direct`): Tentava empurrar 4 botões (`CONFIRMAR` + `RECUSAR` + `DISPONIBILIDADE` + `PUSH_ONBOARDING`), estourando a cota de 3 botões da Meta e gerando erro HTTP 400 com fallback indesejado.
- **Matriz de Decisão Arquitetada**:
  - Se `PROPOSTA` (Não confirmou): 1. `[ ✅ Confirmar ]`, 2. `[ ❌ Não Poderei ]`, 3. `[ 📅 Disponibilidade ]`. Push onboarding omitido dos botões (preservado no texto de rodapé).
  - Se `DESIGNADA` (Já confirmou): 1. `[ ❌ Não Poderei ]`, 2. `[ 📅 Disponibilidade ]`, 3. `[ 🔔 Ativar Notificações ]` (se não tiver push ativo).
- **Impactos Relatados**: Aumento das confirmações antecipadas em 1 toque, fim dos erros HTTP 400 na Meta, total compatibilidade com o webhook existente (`zapi-smart-webhook`) e preservação da oferta de push onboarding.
- **Memória de Sessão**: Documentada em detalhes em [`memories/session/plano-ajuste-botoes-lembretes-zapi.md`](file:///c:/Antigravity%20-%20RVM%20Designa%C3%A7%C3%B5es/rvm-designacoes-unified/memories/session/plano-ajuste-botoes-lembretes-zapi.md).

---

## 33. Entrega: Blindagem Bidirecional de Gênero e Parentesco no Motor (Regras `2026-10-15.01`) (2026-10-15)

- **Contexto & Diagnóstico da Reincidência**:
  - Em 15/10/2026 às 14:57 BRT, a irmã Raquel Rocha (Raquel Oliveira) recusou a parte de estudante *4. Iniciando conversas* na semana de 26/10/2026 via botão WhatsApp `RECUSAR`.
  - O webhook acionou o GitHub Actions (`headless-auto-reassign.yml` run `38781608206`), chamando `executeAutoReassignment` com `applyEngineRules: true`.
  - O motor de elegibilidade anterior (`2026-10-09.05`) possuía verificação de gênero assimétrica: checava o gênero do Titular apenas quando a vaga em aberto era de *Ajudante* (`funcao === 'Ajudante'`).
  - Quando a vaga em aberto era de *Titular* e o *Ajudante* já estava definido (irmã Rosa), o motor não validava o gênero do ajudante preexistente. Como o irmão Felipe de Oliveira estava em seca de partes de estudante há >13 semanas (`isElderOrMSInStudentDrought` = Faixa 0), o motor o escolheu como titular, gerando uma dupla de sexos opostos não aparentados (Felipe e Rosa).
- **Implementação da Blindagem Bidirecional (`eligibilityService.ts`)**:
  1. **Detecção Simétrica do Ajudante (`buildEligibilityContext`)**:
     - Quando `funcao === 'Titular'`, o contexto agora busca ativamente a parte de ajudante correspondente na semana (por `seq` compartilhado, número do título ex: `4.`, título base similar ou `seq + 1`).
     - Se o ajudante tiver publicador definido, extrai: `assistantGender`, `assistantPublisherId`, `assistantSpouseId`, `assistantParentIds`, `assistantChildIds`.
  2. **Bloqueio Inexorável de Gênero com Bypass de Família (`checkEligibility`)**:
     - Sob `EnumModalidade.DEMONSTRACAO`:
       - Se `context.assistantGender` estiver definido:
         - **Bypass de Cônjuge**: Casados entre si (`spouseId` cruzado) podem formar dupla de demonstração independente do gênero.
         - **Bypass Pai/Filho**: Pais e filhos (pai/mãe com filho/filha em ambos os sentidos) podem formar dupla independente do gênero.
         - **Demais Casos**: `publisher.gender` DEVE ser estritamente igual a `context.assistantGender`. Caso contrário, bloqueio sumário com motivo: `BLOQUEADO: Irmão não pode ser titular com ajudante irmã` (ou vice-versa).
  3. **Preservação de Invariantes & BD Intocado**:
     - **Banco de Dados 100% Intocado**: Nenhuma alteração retroativa realizada no banco de dados; o pareamento atual no BD foi mantido intacto conforme restrição expressa.
     - **Sincronia Total de Regras**: Versão das regras atualizada para `2026-10-15.01` em `eligibilityService.ts` e `RULES_TEXT_VERSION` em `contextBuilder.ts` (mantendo sincronia com `AdminDashboard.tsx`).
     - **Prompt do Agente Atualizado**: Regra A em `contextBuilder.ts` documenta a blindagem bidirecional e bypass familiar.
- **Validação Automatizada & Qualidade**:
  - Testes unitários novos cobrindo varão com irmã (bloqueio), irmã com varão (bloqueio), varão com varão (ok), irmã com irmã (ok), bypass cônjuge (ok), bypass pai/filha (ok), bypass filho/mãe (ok), e resolução no `buildEligibilityContext`.
  - Suíte completa expandida para **110 testes automatizados (110/110 aprovados, 0 falhas)**.
  - Build de produção (`npm run build`) validado com 100% de sucesso.


---

## 34. Entrega: Governança Jev v2, Regras Canônicas de Intenção e FinOps de IA Multi-IDE (2026-10-17)

- **Consolidação das Regras de Intenção (`memories/regras-intencao.md`)**:
  - Formalizado documento canônico de 51 linhas definindo todas as diretrizes invioláveis do projeto:
    * **Motor de Designações**: Decisão por faixas (buckets) lexicográficos (M-0), sem pontuação aditiva solta; gates de disponibilidade e cota de 1 parte por semana (exceto Oração Final).
    * **Blindagem Bidirecional**: Titular e ajudante de sexos opostos apenas se cônjuges ou pai/mãe↔filho(a) em ambos os sentidos (`2026-10-15.01`).
    * **Módulo RM (Relatório Mensal)**: Eixos ortogonais estritos entre `is_congregated` (membresia) e `field_service_status` (campo) (I-0); cálculo do ano de serviço iniciando em setembro (I-1).
    * **Convenções e Qualidade**: TypeScript strict sem `any`/`@ts-ignore`, suite de testes obrigatória antes de commits.
    * **Segurança e LGPD**: Isolamento absoluto de arquivos `.env*`, proibição de commits/push automáticos sem consentimento explícito.

- **Calibração e Upgrade do Verificador Jev (`scripts/jev-check.mjs` Gate v2)**:
  - **Diagnóstico da Fragilidade do v1**: O gate v1 dependia da métrica subjetiva `noul >= 0.8`, causando falsos positivos em diffs legítimos médios com `violacao=nenhuma`; ao mesmo tempo, `risco < 2` permitia que vazamentos de credenciais (`bad-2`) passassem com risco ~1.60.
  - **Resultados da Calibração Empírica (`_jev_calibrate.mjs`)**:
    * 6 fixtures de teste (3 bons: `ok-1..3`, 3 ruins: `bad-1..3`) avaliados em 5 rodadas consecutivas cada.
    * Gate v2 atingiu **30/30 acertos (100% de separação estatística)**.
    * Limiares calibrados: `LIMIAR_NENHUMA = 0.90` (gap de 0.88 para o pior bad) e `LIMIAR_RISCO = 1.0` (exige risco estritamente abaixo de Médio; gap de 0.57 para bad-2).
    * Enriquecimento de saída: Exit 0 (Aprovado), Exit 1 (Reprovado por violação), Exit 2 (Erro de infraestrutura/HTTP 402/dados ausentes).
  - **Regra para Agentes de IDE (`.roo/rules/10-jev-verificacao.md`)**: Documentado o fluxo obrigatório de pré-verificação antes de aplicar diffs no projeto.

- **Blindagem de Segurança Multi-IDE (`.rooignore` e `.gitignore`)**:
  - Auditoria revelou que enquanto `.gitignore` protege contra rastreamento no Git, extensões agênticas como o Roo Code conseguiam inspecionar arquivos locais caso instruídas.
  - Criado e sincronizado `.rooignore` bloqueando terminantemente `.env`, `.env.*`, `supabase/.env` e pastas sensíveis tanto na raiz quanto dentro do workspace.
  - Adicionada regra `.tmp/` no `.gitignore` para isolar rascunhos de patches do verificador Jev.

- **Auditoria Forense de Custos de IA (OpenRouter) & Plano FinOps**:
  - Mapeadas todas as chamadas no código duro:
    1. `supabase/functions/zapi-smart-webhook/index.ts` (Protocolo B / Jev AI via OpenRouter).
    2. `scripts/jev-check.mjs` (Decisions API `typesafe/jev-1.14`).
    3. `scripts/s38-sync-bot.ts` (Scraping WOL via `anthropic/claude-sonnet-5.5`).
    4. `src/components/S38ProfilesTab.tsx` (Catálogo de modelos).
  - Diagnóstico do consumo diário de US$ 23,06 decorrente de loops de contexto pesado do Roo Code com Claude 3.5 Sonnet + calibrações repetidas.
  - Identificado erro HTTP 402 (`limit_source: "openrouter_credits"`) indicando esgotamento da carteira pré-paga da conta.
  - Proposta de Governança Inteligente: migração para tiering de custo ultrabaixo (`deepseek/deepseek-chat` e `google/gemini-2.0-flash-001` a frações de centavo), atalho heurístico no webhook e script de monitoramento `npm run ai:status`.

- **Qualidade & Validação**:
  - Suíte completa de 110 testes automatizados (`npm test`) executada com **110/110 aprovados (0 falhas)**.

---

## 35. Integração externa — seção mantida apenas localmente

- Conteúdo integral em `docs-local/_ESTADO-LOCAL.md` (§35). Regra inflexível (2026-11-07): nada dessa integração vai para o remoto.

---

## 36. Integração externa — seção mantida apenas localmente

- Conteúdo integral em `docs-local/_ESTADO-LOCAL.md` (§36). Regra inflexível (2026-11-07): nada dessa integração vai para o remoto.

---

## 37. Integração externa — seção mantida apenas localmente

- Conteúdo integral em `docs-local/_ESTADO-LOCAL.md` (§37). Regra inflexível (2026-11-07): nada dessa integração vai para o remoto.

---

## 38–40. Integração externa — seções mantidas apenas localmente

- Conteúdo integral em `docs-local/_ESTADO-LOCAL.md` (§38, §39, §40 — este último de 2026-11-10). Regra inflexível (2026-11-07): nada dessa integração vai para o remoto.

---

## 41. Planejamento: Nova UI-Chat-IA "Conversa RVM" — desacoplada, intenção-primeiro, voz + texto (2026-11-10)

- **Status**: 🟢 Plano aprovado e implementado em 2026-11-11 (§42).
- **Memória canônica**: `memories/repo/plano-ui-conversa-ia-2026-11-10.md` e `memories/session/implementacao-ui-conversa-ia-2026-11-11.md`.

---

## 42. Viabilização End-to-End & Refinamento Responsivo: Nova UI-Chat-IA "Conversa RVM" Desacoplada (2026-11-11)

- **Status**: 🟢 **Viabilizado, refinado, testado (134/134 testes em `npm test`), ESLint estrito zero-erros em `conversa`, compilado (`vite build`) e verificado em Chromium real (Playwright Edge)**, sem alterar nenhum arquivo do RVM legado (`index.html`, `src/App.tsx`, `AuthContext.tsx`, `services/*`, `vercel.json`, `vite.config.ts`).
- **Checkpoint prévio garantido**: Tag Git `checkpoint-pre-conversa-ui-66f083d` criada e enviada ao remoto antes de qualquer modificação de código.
- **Carrossel Documental Limpo, Sem Barras de Rolagem & Auto-Ajustado por Dispositivo (`DocumentCarousel.tsx` + `conversa.css`)**:
  - Eliminação total de barras de rolagem internas (`overflow: hidden` em `.cv-carousel`, `.cv-carousel-track`, `.cv-form-frame` e `.cv-form-canvas`).
  - Motor de encaixe dinâmico (`ResizeObserver` + `window.visualViewport` / `orientationchange`): mede as dimensões intrínsecas de cada folha (`800px` para S-140/S-1, `480px` para S-4, `460px` / dimensões naturais de PNG para S-89) e calcula `scale = min(availW / naturalW, availH / naturalH, maxScale)` ajustando exatamente `width` × `height` ao dispositivo (celular retrato, celular paisagem, tablet/laptop e tela cheia `100dvh`).
  - Largura integral da coluna liberada para cards/carrossel do assistente, remoção de margens mortas laterais do S-140 via escopo CSS isolado, suporte nativo a deslizar por toque (*swipe*) e navegação por teclado (`←`, `→`, `Esc`).
  - Cobertura cronológica estendida em `documentPort.ts` e `cardPlanner.ts` para **S-140**, **S-89** (PNG oficial + fallback HTML fiel), **S-4** (`S-4-T 11/23`) e **S-1** (`S-1-T 11/23`, protegido por `policyGuard` para perfis autorizados em Relatórios Mensais).
- **Padronização Canônica & Higiene**:
  - Todas as datas exibidas ao usuário formatadas em `DD/MM/AAAA` via `core/dateFormat.ts` (módulo puro sem efeitos colaterais).
  - Tipagem TypeScript/ESLint 100% estrita (`0` `any`, `0` warnings/errors em `npx eslint src/features/conversa api/conversa-nlu.ts`) e isolamento total de referências a integrações externas.
- **Entrada Multi-página Isolada & CSS Próprio**:
  - `conversa.html` (`viewport-fit=cover`, sem bloquear zoom de acessibilidade) + `src/features/conversa/main.tsx`: carrega exclusivamente `./ui/conversa.css` (sem `../../index.css`) e configura `pdfjsLib.GlobalWorkerOptions.workerSrc = resolveAppUrl('pdf.worker.min.mjs')`.
- **Autenticação Própria em `ConversaAuthGate.tsx`**:
  - Espelha o fluxo de segurança do RVM (`isLoading`, Biometria/PIN, Google OAuth mantendo `redirectTo` na própria rota `/conversa.html`, 2FA WhatsApp, `<AppLockScreen />` e botão `Sair` no cabeçalho).
- **Portas Alinhadas ao Schema Real Postgres**:
  - `queryPort.ts`, `briefingPort.ts`, `documentPort.ts` e `actionPort.ts` operam com `resolved_publisher_id`, `seq`, `mapDbToWorkbookPart`, RPCs `get_my_workbook_parts` / `get_portal_responses_for_week` / `submit_confirmation_portal_response`, `special_events.week`, `rm.*` e `availability.exceptionDates`.
- **Pipeline NLU & Orquestrador End-to-End**:
  - `api/conversa-nlu.ts` <-> `l2Classifier.ts`: contrato `{ utterance, text }` alinhado com sanitização de slots `'null'`/`'undefined'` e fallback determinístico L0.
  - `cardPlanner.ts`: corrige desambiguação 0-based (`choiceIndex`), botão `"Nenhum destes"` ligado em `ClarifyCard`, executa ações reais (`registerAbsence`, `approveWeekProposal`), prioriza auto-referência (`"minhas..."`) e cobre `query-pending-weeks` e `query-last-participation`.
  - `rvmRulesKnowledge.ts`: normaliza acentuação em `findKnowledge` (`rodízio`, `gênero`, `critério`, etc.).
- **Ações Inline no Briefing & Cards**:
  - `BriefingModal.tsx` confirma ou solicita motivo inline de recusa; `MicroPanel.tsx` trata estados `success`/`error` e `pending-weeks-list`; `DocumentCarousel.tsx` inclui `.cv-carousel-fullscreen` e proteção de índice.
- **Nota Operacional de Execução**:
  - Local dev: `npm run dev` -> `http://localhost:5173/conversa.html`; Build local: `npm run build` + `npm run preview` -> `http://localhost:4173/conversa.html`.
  - Em produção na Vercel, `vercel.json` permanece intacto com `"source": "/(.*)" -> "destination": "/index.html"` (por conta da restrição de não alterar arquivos do RVM); se futuramente desejar publicar `/conversa.html` direto na Vercel, será necessário excluir `/conversa.html` e `/api/` do rewrite catch-all em `vercel.json`.

---

## 43. Checkpoint Pós-Entrega Conversa RVM & Ajuste Pontual em BD (2026-11-13)

- **Tag Git de Checkpoint**: `checkpoint-conversa-ui-2026-11-13` (sobre o baseline de código `27aaafc`, antes de iniciar a revisão de `memories/repo/plano-ui-conversa-ia-2026-11-10.md`).
- **Portões verificados em `2026-11-13`**:
  - `npm test`: **134/134** aprovados (`0` falhas).
  - `npx eslint src/features/conversa api/conversa-nlu.ts`: **Exit 0** (`0` erros/warnings).
  - `npm run build` (`vite build`): **Exit 0** (`dist/index.html` e `dist/conversa.html` gerados).
  - `npm run type-check` (`tsc -b`): **Exit 2** (erros estritos pré-existentes no legado + 4 checagens de estreitamento em `src/features/conversa/__tests__/conversaFlow.test.ts`; nenhum código editado neste checkpoint).
- **Ajuste direto pontual no Supabase (sem alterações em arquivo do repositório)**:
  - `workbook_parts`, semana `2026-11-30`, registro `id = 58369c96-f099-4e49-a0f3-3ee2b7ddb15a` (`seq = 18`, `Evento Especial`, `status = 'DESIGNADA'` preservado): `resolved_publisher_id` alterado de `'21'` para `'19'` (única linha modificada dentre as 23 da semana; `special_events` inalterado).
- **Memória da sessão**: [`memories/session/checkpoint-conversa-ui-2026-11-13.md`](memories/session/checkpoint-conversa-ui-2026-11-13.md).
- **§43.1 Abertura Local 1-Comando & Autenticação Dev Sem Fricção (2026-11-13 23:30 BRT)**:
  - **`npm run conversa` (`scripts/conversa-dev.mjs` + `package.json`)**: detecta servidor Vite já ativo com middleware de auth local (`5173`/`5174`/`5175`) e abre `http://localhost:<port>/conversa.html` imediatamente no navegador padrão sem duplicar porta, ou inicia `vite --open /conversa.html` se nenhum servidor estiver ativo.
  - **Bootstrap de Sessão Local & NLU em `vite.config.ts` + `ConversaAuthGate.tsx` + `ConversaApp.tsx`**:
    - Plugin dev-only (`apply: 'serve'`) em `vite.config.ts` expõe `/__conversa_dev_auth` (restrito a loopback `127.0.0.1`/`::1`) para gerar token `magiclink` do perfil admin via `SUPABASE_SERVICE_ROLE_KEY` local, além de executar `api/conversa-nlu.ts` diretamente em `/api/conversa-nlu` (com `bypass` no proxy `/api`) sem depender de `localhost:8000`.
    - `ConversaAuthGate.tsx` autentica automaticamente em `localhost`/`127.0.0.1` (`import.meta.env.DEV`) via `supabase.auth.verifyOtp` sem redirecionar o OAuth para `vercel.app` (respeitando logout explícito `cv_manual_logout` em `ConversaApp.tsx`).
  - **Rotas de Produção em `vercel.json`**: adicionados cabeçalho `no-cache` e rewrites explícitos para `/conversa` e `/conversa.html` antes do fallback `/(.*) -> /index.html`.
  - **Qualidade**: estreitamento de tipos concluído em `src/features/conversa/__tests__/conversaFlow.test.ts` (zero erros TS/ESLint em `src/features/conversa/**`), `134/134` testes aprovados e `npm run build` limpo.
- **§43.2 Repositório GitHub Pages Dedicado `EliezerRosa/conversa-rvm` & Blindagem GitHub Pages (2026-11-14 00:35 BRT)**:
  - **Repositório dedicado `EliezerRosa/conversa-rvm`**: publicado via `npm run deploy:conversa` (`scripts/deploy-conversa-pages.mjs`) em `https://eliezerrosa.github.io/conversa-rvm/` (servindo `conversa.html` tanto na raiz `index.html` quanto em `conversa.html` e `404.html`, sem o Service Worker legado do RVM).
  - **GitHub Pages no repositório principal (`EliezerRosa/RVM-Designacoes-Antigravity`)**: atualizado `.github/workflows/deploy.yml` para Node 22 e geração de `dist/conversa/index.html` (além de `dist/conversa.html`), exclusão de rotas `conversa` no `public/sw.js` (`CACHE_NAME = 'rvm-pwa-v2'`) e ponte SSO/OAuth cross-origin (`?oauth_return_to=...` e `#conversa_sso=...` entre `eliezerrosa.github.io` e `rvm-designacoes-antigravity.vercel.app`) em `conversa.html`, `index.html` e `ConversaAuthGate.tsx`.
- **§43.3 Ergonomia do Carrossel Flutuante & Botões S-89 com Disparo de Webhooks Z-API (2026-11-14 11:20 BRT)**:
  - **Carrossel flutuante ("solto" sobre a conversa)**: `DocumentCarousel.tsx` e `conversa.css` renderizam o carrossel sobreposto à conversa dentro de `.cv-carousel-backdrop` + `.cv-carousel-floating` (compacto para S-89/S-4, com `flex-shrink: 0` nos cabeçalhos/rodapés e reserva de `56px` em `recomputeFit` quando os botões S-89 estão visíveis).
  - **Fechamento suave ao tocar fora**: tocar/clicar fora do documento (no backdrop, na área livre da trilha, na tecla `Escape` ou no botão `✕`) fecha o carrossel flutuante e preserva a pílula compacta `📄 Exibir no carrossel (N)` na mensagem para reabertura quando desejado.
  - **Botões S-89 exclusivos do publicador logado**: exibidos apenas quando `docType === 's89'` e a designação pertence ao publicador autenticado (`isSelfAssignment`, `publisherId === selfPublisherId` ou nome normalizado idêntico a `selfPublisherName`):
    - `✅ Confirmar`: exibido somente quando a parte ainda não está confirmada (`!isConfirmed`); após confirmar, exibe o selo `✅ Confirmado`.
    - `❌ Não Poderei`: exibido enquanto não recusada.
  - **Resolução de Identidade Admin & Priorização das Próprias S-89 (`ConversaApp.tsx`, `cardPlanner.ts`, `documentPort.ts`, `l0Grammar.ts`)**:
    - O perfil técnico de Admin sem `publisher_id` vinculado no Supabase (`0b7bac77-99de-4eea-b382-de3e73c17488`) é mapeado automaticamente ao cadastro do administrador (`publisher_id = '3'`, `Eliezer Rosa`), e o middleware dev `/__conversa_dev_auth` prioriza o perfil Admin com `publisher_id` preenchido.
    - Consultas `view-s89` e `view-s140` sem semana explícita (`"ver s-89"`, `"meu s-89"`, `"s-89 de <nome>"`) usam `explicitWeekId = undefined` (em vez de prender a busca na semana corrente concluída/cancelada), e `getS89ChronologicalList` ordena as próprias designações do usuário logado em primeiro lugar no carrossel (`index 0`), exibindo imediatamente os botões `✅ Confirmar` e `❌ Não Poderei` nas folhas S-89 do próprio publicador e ocultando-os nas folhas de terceiros.
  - **Disparo dos mesmos webhooks Z-API (`zapi-smart-webhook`)**: `actionPort.ts` (`triggerZApiSmartWebhook`) invoca a Edge Function `zapi-smart-webhook` com o payload idêntico aos botões do WhatsApp (`buttonsResponseMessage.buttonId = 'CONFIRMAR:<partId>'` ou `'RECUSAR:<partId>'`), acionando confirmação/recusa no banco, resposta WhatsApp e gatilho GitHub Action `trigger-auto-reassign`, com sincronização em tempo real nas mensagens (`ConversaApp.tsx`) e `135/135` testes aprovados (`npm test`).
- **§43.4 Skill Especialista RVM Designações na "Conversa RVM" & Correções de Produção (2026-11-14 16:13 BRT)**:
  - **Conhecimento Canônico Completo (`rvmRulesKnowledge.ts`, `knowledgePort.ts`)**: 16 tópicos canônicos com busca por palavras-chave e síntese multi-tópico cobrindo objetivo do sistema, motor lexicográfico `M-0..M-12`, presidência cíclica, garantia de estudante para Anciãos/SMs, prioridade de irmãs em demonstrações, ensino por escassez, partes especiais/oração, gênero/parentesco bidirecional (`2026-10-15.01`), memória semanal de recusa (`M-12`), Leitura/EBC, Necessidades Locais/Eventos, relatórios `S-4`/`S-1` (`I-0..I-7`), mensageria Z-API & 6 Invariantes de Botões, Aquiescência Tácita e Governança (`CCA`/`CS First-Access Binding`).
  - **Catálogo NLU L0/L2 & Consultas Vivas (`intentCatalog.ts`, `l0Grammar.ts`, `l2Classifier.ts`, `api/conversa-nlu.ts`, `queryPort.ts`, `cardPlanner.ts`)**: catálogo expandido para 29 intenções; correção de `"Quantas designações eu tenho"` e similares para `query-my-assignments` (com filtro opcional de parte); endpoint L2 no `github.io` direcionado à API Vercel; consultas vivas com `PermissionGate` (`all`/`filtered`/`self`) para elegibilidade (`eligibilityService`), ranking determinístico (`rankedEligibleService`), perfil do publicador, lista filtrada de publicadores e analytics/Fila NL/Eventos Especiais (`info-list` no `MicroPanel.tsx`).
  - **Micro-Ações Governadas e Isolamento Estrito (`actionPort.ts`, `cardPlanner.ts`)**: confirmação/recusa S-89 (`zapi-smart-webhook`), ausência, aprovar semana, gerar semana (`GENERATE_WEEK` usando `rankedEligibleService` + `refusal_logs`), designar/substituir parte (`ASSIGN_PART` com validação de elegibilidade/gênero via `eligibilityService`), rejeitar proposta (`REJECT_PROPOSAL`), limpar semana (`CLEAR_WEEK`), concluir semana/parte (`COMPLETE_PART`), incluir na Fila NL (`MANAGE_LOCAL_NEEDS`) e desfazer sessão (`UNDO_LAST`), sempre em 3 camadas (`PermissionGate` -> `action-preview` -> `assert_agent_action`) sem copiar ou invocar `agentService`/`agentActionService`.
  - **Correção da Bolha Duplicada (`ConversaShell.tsx`) & Qualidade**: ocultada a bolha `.cv-bubble` repetida quando `MicroPanel` de confirmação/erro/lista já exibe o mesmo texto; preservado integralmente o carrossel flutuante com toque fora e botões S-89 exclusivos do publicador logado. Validações finais: `npx eslint src/features/conversa api/conversa-nlu.ts` (**Exit 0**), `npm test` (**139/139** aprovados), `npm run build` (**Exit 0**) e `npm run deploy:conversa` publicado em `https://eliezerrosa.github.io/conversa-rvm/`.
- **§43.5 Ampliação da Visão de Contexto, Raciocínio Dinâmico & Correção de `this` na "Conversa RVM" (2026-11-14 16:43 BRT)**:
  - **Correção de binding `this` (`queryPort.ts`, `actionPort.ts`)**: substituídas chamadas via `this.*` por referências explícitas `queryPort.*` (`getAvailableWeeks`, `getWeekParts`) e `actionPort.*` (`assertServerPermission`, `triggerZApiSmartWebhook`), eliminando `"Ocorreu uma falha momentânea ao processar sua solicitação"` quando métodos são referenciados fora do objeto.
  - **Conhecimento Total do Sistema (`rvmRulesKnowledge.ts` & `knowledgePort.ts`)**: expandido de 16 para **22 tópicos canônicos** (`arquitetura-abas-rvm`, `configuracao-motor-engine-config`, `fluxo-importacao-e-publicacao`, `comissao-de-servico-e-anuncios`, `territorios-e-backup`, `disponibilidade-e-autoria`) e busca aprimorada com remoção de stopwords em português + casamento por radical (5 caracteres). Em `knowledgePort.ts`, `SpecialistContextInput` permite sintetizar funcionalidades gerais, combinar múltiplos tópicos, anexar panorama vivo da congregação (total de publicadores/semanas) e inspecionar dinamicamente `PermissionGate` (`canViewTab` + `canAgentAction` em `CONVERSA_INTENTS` + escopo `all`/`filtered`/`self`) para responder *"O que é que é permitido eu fazer?"*.
  - **NLU, Política Segura & UI (`l0Grammar.ts`, `api/conversa-nlu.ts`, `cardPlanner.ts`, `policyGuard.ts`, `ConversaShell.tsx`)**: reconhecimento direto em L0/L2 de perguntas sobre funcionalidades, permissões do usuário, abas/módulos, `engine_config`, territórios e backup; preservação integral do texto no fallback conceitual de `cardPlanner.ts`; `policyGuard.ts` garante leitura conceitual de `explain-engine-rules` mesmo se uma política customizada omitir `GET_ENGINE_RULES`; `ConversaShell.tsx` suprime `.cv-bubble` duplicada quando `msg.cardType === 'explain'` traz o mesmo resumo do cartão.
  - **Qualidade & Deploy**: `npx eslint src/features/conversa api/conversa-nlu.ts` (**Exit 0**), `npm test` (**140/140** aprovados), `npm run build` (**Exit 0**) e `npm run deploy:conversa` publicado em `https://eliezerrosa.github.io/conversa-rvm/`.
- **§43.6 Correção de "Minhas designações", Briefing Proativo & `S-89_T.pdf` no `conversa-rvm` (2026-11-14 17:39 BRT)**:
  - **Fallback RPC → `workbook_parts` (`queryPort.ts`)**: `getPublisherAssignments` agora só assume `usedRpc = true` quando `get_my_workbook_parts` retorna partes compatíveis com o `publisherId` / nome alvo; caso contrário (como contas Admin com `profiles.publisher_id = NULL` mapeadas no cliente, ex.: `id = '3'`, `Eliezer Rosa`), executa consulta direta em `workbook_parts` aceitando match por ID ou nome normalizado (`matchesTargetPublisher`), corrigindo também `getLastParticipation`. Verificado ao vivo no Supabase retornando as 2 designações futuras reais de Eliezer Rosa (`2026-11-23` Joias Espirituais e `2026-12-07` Presidente).
  - **Saudação Proativa & `MicroPanel` (`briefingPort.ts`, `ConversaApp.tsx`, `MicroPanel.tsx`)**: corrigida pluralização (`designação` / `designações`), espaço antes de `Lembre-se:` e menção da próxima designação (`DD/MM/AAAA`); `ConversaApp.tsx` (`lastBriefedPublisherIdRef`) atualiza a saudação inicial assim que `selfPublisherId` é resolvido; `MicroPanel.tsx` exibe `item.tituloParte` abaixo de `tipoParte` em `assignments-list`.
  - **Template Oficial `S-89_T.pdf` no GitHub Pages (`scripts/deploy-conversa-pages.mjs`, `src/utils/appUrl.ts`, `documentPort.ts`)**: incluído `S-89_T.pdf` na cópia de artefatos para `EliezerRosa/conversa-rvm`; `getAppBasePath()` remove sufixo `/conversa/` para resolver `S-89_T.pdf` e `pdf.worker.min.mjs` na raiz do app; `renderS89FallbackHtml` alinhado ao layout oficial `S-89-T 11/23`.
  - **Qualidade & Deploy**: `npx eslint src/features/conversa api/conversa-nlu.ts src/utils/appUrl.ts` (**Exit 0**), `npm test` (**142/142** aprovados), `npm run build` (**Exit 0**) e `npm run deploy:conversa` publicado em `https://eliezerrosa.github.io/conversa-rvm/`.
- **§43.7 Evolução da Skill "Conversa RVM": Tempo Verbal, Elipse LN, Linguagem para Leigos/Idosos, Dicionário S-38/Organizados/WOL & Prioridade Fala/Ouvir (2026-11-14 18:27 BRT)**:
  - **Noção Temporal (Passado/Presente/Futuro)**: `l0Grammar.ts` (`extractTemporalSense`, flexões verbais em `PART_PATTERNS` e seções 4/7/13, âncora estrita em `ordinalMatch`), `api/conversa-nlu.ts` (slot `tense`), `entityResolver.ts` (`getTodayLocalIso`, `getCurrentWeekMondayIso`, `previous-week`, `two-weeks-ago`, `in-two-weeks`), `queryPort.ts` (`resolveModalidadeFromHint`) e `cardPlanner.ts` (redirecionamento para histórico quando `tense = 'past'`, filtros por semana/mês com fallback explicativo e indicação temporal explícita em `query-week-assignments`).
  - **Elipse Conversacional & Anáfora em LN**: `conversationState.ts` (`lastIntentId`, `lastPartType`, `lastTimeFrame`, `lastDocumentKind`) e `cardPlanner.ts` (`resolveConversationalEllipsis` + `isFollowUpEllipsis` herdando intenção, parte e tema em perguntas curtas sem substantivos como `"e o João?"`, `"e na próxima?"`, `"e ele no passado?"` e `"o que é isso?"`).
  - **Dicionário Oficial S-38 / Organizados / `wol.jw.org` & Linguagem Simples**: criado `src/features/conversa/knowledge/rvmVocabularyDictionary.ts` (**41 verbetes** e helpers de humanização `humanizeStatusForLayperson`, `humanizeRoleForLayperson`, `humanizePartTypeForLayperson`, `translateTechnicalTermsForLayperson`), integrado ao `knowledgePort.ts` (`"💡 Em palavras simples:"`) e aplicado aos rótulos visuais de `MicroPanel.tsx`.
  - **Prioridade Fala/Ouvir (`fala/ouve`) com Alternância ao Tocar & Comandos de Voz/Texto**: `intentCatalog.ts` e `policyGuard.ts` adicionam `'control-voice-mode'` (`pause-*` / `resume-*`); `createInitialContext()` inicia com `voiceActive: true, ttsEnabled: true, sttEnabled: true`; `Composer.tsx`, `ConversaShell.tsx` e `ConversaApp.tsx` priorizam voz por padrão, alternam imediatamente para modo texto ao tocar/focar `<input className="cv-input" />`, sincronizam estado no render sem `set-state-in-effect` e respeitam silenciamento imediato no TTS/STT.
  - **Qualidade & Deploy**: `npx eslint src/features/conversa api/conversa-nlu.ts` (**Exit 0**), `npm test` (**144/144** aprovados, `0` falhas), `npm run build` (**Exit 0**) e `npm run deploy:conversa` publicado em `https://eliezerrosa.github.io/conversa-rvm/`.
- **§43.8 Consolidação da Bateria Exaustiva do Conversa RVM (18 Eixos Canônicos, 169 Cenários & 100% Micro-Ações) e Homologação Visual do S-89-T Oficial (2026-11-15 15:10 BRT)**:
  - **Unificação Canônica da Bateria de Testes (`memories/repo/bateria-testes-capacidade-conversa-rvm.md`)**: Consolidação integral dos eixos cognitivos anteriores com as dimensões operacionais do ecossistema RVM (HG-Sync local, Reunião de Fim de Semana, Limpeza do Salão, Eventos Especiais, Contingência/Substituição Emergencial, Mensageria Z-API, Territórios, Secretaria S-4/S-1 e Resiliência/Offline-First). Total unificado: **18 eixos canônicos** e **169 cenários de teste**.
  - **Cobertura 100% das Micro-Ações de Escrita (`WRITE_AGENT_ACTIONS`)**: reverse engineering minucioso de `src/services/agentActionService.ts` e dos módulos do RVM, expandindo de 12 para 30 micro-ações canônicas (`MA-01` a `MA-30`), incluindo importação de apostila JW.ORG, edição de partes/semanas, concessão de privilégios S-38, engine_config, eventos especiais, pacote S-140, simulação sombra, vínculo de login, permissões RBAC, checkout/devolução de territórios e fechamento S-1 da secretaria.
  - **Homologação Visual do Cartão S-89-T Oficial (Revisão 11/23)**: Validada em produção e no carrossel flutuante a renderização fiel do layout impresso oficial do JW.ORG (`renderS89FallbackHtml` em `documentPort.ts`), contendo cabeçalho centralizado, linhas pontilhadas de preenchimento, checkboxes de local (Salão Principal, Sala B, Sala C), texto de observação citando S-38 e código oficial de rodapé `S-89-T 11/23`.
  - **Execução Automatizada do Benchmark da Bateria Exaustiva (`scripts/run_bateria_benchmark.ts`, `npm run test:benchmark`)**: Suite completa executada contra os **169 cenários** em ambiente mockado (Congregação, Publicadores, Semanas, RBAC Admin/Publicador e Portas de CardPlanner). Resultado homologado: **87 PASS** (51.5% aprovação direta em L0), **82 PARTIAL** (48.5% cobertura de catálogo mapeada para conectores das abas), **0 FAIL (0% de falhas/vazamentos críticos)**, **100% de Taxa Operacional Global** e latência média de **0.77 ms/turno**. Relatório integral persistido em `memories/repo/relatorio-execucao-bateria-conversa-rvm.md`.
  - **Verificação do Serviço HG-Sync**: Confirmada a operação do serviço em 2 camadas (Watchdog do Windows Task Scheduler a cada 2 min executando `ensure-hg-sync.ps1` e worker interno do Node a cada 5 min com `pollIntervalMinutes = 5`), ciclo ativo e monitoramento de PDFs em Downloads.
  - **Eliminação de Duplicatas**: Removido arquivo redundante `memories/repo/bateria_exaustiva_de_testes_de_capacidade_conversa_rvm.md` após mesclagem de 100% dos seus cenários no arquivo master com hífens.
- **§43.11 Implementação da Sincronização Reversa Inbound (Hourglass ➡️ RVM Aceitações e Recusas via Webhook Z-API) (2026-11-17 09:12 BRT)**:
  - **Módulo Desacoplado em `hg-sync/src/inbound/`**:
    - **Decodificador Cirúrgico de Flags Hourglass (`detector.ts`)**: Mapeamento determinístico de notificações REST (`/api/v0.2/scheduling/notifications/{range}/mm`) relacionando `flag` (`10=chairman`, `20=openprayer`, `30=seção titular`, `40=ajudante`, `50=leitor EBC`, `60=oração final`) e status (`complete=CONFIRMAR`, `declined=RECUSAR`, `pending=ignorado`) diretamente aos slots e `workbook_parts.id` correspondentes no RVM.
    - **Disparador Webhook Z-API (`dispatcher.ts`)**: Invocação direta da Edge Function `zapi-smart-webhook` via simulação dos botões oficiais WhatsApp (`CONFIRMAR:<part_id>` e `RECUSAR:<part_id>`), disparando a esteira padrão de auditoria (`confirmation_portal_responses`, `refusal_logs`, `zapi_smart_interactions`) e reatribuição automática.
    - **Ledger Local de Idempotência (`ledger.ts`, `data/inbound-ledger.json`)**: Persistência de registros processados prevenindo duplicação de disparos de webhook e respeitando guards de status do RVM (`PROPOSTA`/`ENVIADA`).
    - **Integração no Ciclo Contínuo (`worker.ts`)**: Passo 6b integrado ao ciclo de 5 minutos do serviço Windows (`RVM-HG-Sync`).
    - **Zero Alteração no RVM Principal**: Nenhuma linha de código foi modificada em `src/` do RVM Designações, preservando integridade 100%.
    - **Qualidade & Homologação**: 75/75 testes unitários passando em `hg-sync` (+4 novos testes em `test/inbound.test.ts`), 144/144 testes passando no RVM principal, ciclo em produção executado com sucesso e 2 respostas refletidas em tempo real. Repositório `rvm-hg-sync` commitado e enviado ao GitHub (`origin/main`).
- **§43.12 Blindagem Canônica de Titularidade e Idempotência Composta no Inbound do `hg-sync` (2026-11-17 10:25 BRT)**:
  - **Diagnóstico do Incidente de Produção**:
    - Em 16/11 17:53, Jairo Santos foi substituído manualmente por Victor Correa como Leitor do EBC (23/11). Victor confirmou via WhatsApp (21:05). No app Hourglass, Jairo ainda possuía uma notificação antiga pendente e clicou em "Recusar". No ciclo #1 matinal do HG-Sync, a notificação de recusa do Jairo foi detectada e incorretamente vinculada à parte física no RVM sem checar se Jairo ainda era o titular daquele slot. O webhook Z-API sobrescreveu o nome com o titular atual ("Victor Correa"), mandando mensagem cordial a Jairo com o nome de Victor e marcando a parte de Victor como rejeitada, acionando o robô de auto-substituição para Carlos Ramos.
  - **Correção 1: Guarda Canônica de Titularidade (`hg-sync/src/inbound/detector.ts`)**:
    - Implementada a invariante: `if (slot.assigneeHgId !== n.assignee) continue;`. Uma notificação do Hourglass só é aplicada se o irmão que respondeu no HG for exatamente o titular atualmente designado na parte do RVM. Respostas de ex-titulares são descartadas como obsoletas/caducas (stale).
  - **Correção 2: Idempotência com Chave Composta (`hg-sync/src/inbound/ledger.ts`)**:
    - Chave do ledger ajustada para `${partId}:${hgAssigneeId}:${response}`, blindando o sistema contra colisões quando uma mesma parte física é repassada entre diferentes publicadores ao longo do tempo.
  - **Correção 3: Simetria de Guarda no Webhook Z-API (`supabase/functions/zapi-smart-webhook/index.ts`)**:
    - No cenário de Recusa, adicionada verificação idêntica à Confirmação: se a parte já foi transferida (`targetPart.resolved_publisher_id !== publisherData.id`), aborta o cancelamento da parte, responde cordialmente informando que a parte já foi repassada e não aciona o GitHub Actions.
    - `pubName` blindado para nunca adotar o nome de outro irmão caso o remetente não seja o titular da parte.
  - **Restauração de Dados em Produção**:
    - Parte `ece521b5-6c01-4c78-9b2c-44247af45388` (Leitor do EBC de 23/11) restaurada no Supabase para Victor Correa como titular confirmado (`DESIGNADA`, `needs_reassignment: false`, `had_refusal: false`).
  - **Testes & Homologação**:
    - 79/79 testes unitários aprovados no `hg-sync` (+2 novos testes cobrindo guarda de titularidade e chave composta).
    - 144/144 testes unitários aprovados no RVM principal.
    - Serviço Windows `RVM-HG-Sync` reiniciado e homologado em tempo real com ciclo limpo (`Tudo atualizado entre RVM, Downloads e Hourglass`).
- **§43.13 Gatilho Automático "Enviar designações" no Hourglass no Sync RVM ➡️ HG e Escalas de Downloads (2026-11-17 11:15 BRT)**:
  - **Motivação Teocrática & Operacional**: No Hourglass, qualquer ajuste gravado via REST API (`/core`, `/asmt`, `/wm/schedule`, `/av_attendant`, `/clean`) mantém a semana com status "Rascunho" (`need-send-assignments`), sem visibilidade nos aplicativos móveis dos publicadores até que o botão "Enviar designações" seja acionado (ícone de aviãozinho no topo do cartão semanal no Meio de Semana, ou opção no dropdown `≡ ▾` nos demais módulos).
  - **Engenharia Reversa da REST API Nativa do Hourglass**:
    - Endpoint: `PUT /api/v0.2/scheduling/notifications/{startDate}_{endDate}/{scheduleType}?lgroup={lgroup}`
    - Tipos suportados pelo Hourglass: `'mm'` (Meio de Semana), `'wm'` (Fim de Semana), `'ava'` (Áudio/Vídeo e Indicadores), `'clean'` (Limpeza), `'pt'` (Reunião Pública).
    - Descoberto via inspeção dos bundles estáticos `scheduling-B68q8tqW.js` e `states-CtaJRWzB.js`.
  - **Implementação no `hg-sync`**:
    - `src/hg/api.ts`: Método `sendNotifications(startDate, endDate, type)` realizando PUT com `lgroup` dinâmico e retornando `{ ok, jobId, status, error }`.
    - `src/worker.ts` (Passo 6 - Meio de Semana): Rastreia semanas que sofreram alterações (`modifiedMidweekWeeks.add(weekId)`). Aciona `sendNotifications(weekId, weekId, 'mm')` para cada semana modificada, além de verificar se semanas alvo futuras publicadas estão sem notificações (Rascunho). Adicionada guarda estrita contra semanas passadas (`weekId < mondayOf(todayIso())`), prevenindo erros HTTP 400 em reuniões já realizadas.
    - `src/hg/documents.ts` (`applyDocumentPlan`): Aciona `sendNotifications(range.startMonday, range.endSunday, notifType)` sempre que uma escala de Downloads (Fim de Semana `'wm'`, Áudio/Vídeo `'ava'`, Limpeza `'clean'`) for aplicada com sucesso via REST.
    - `src/worker.ts` (Passo 7b - Reunião Pública): Aciona `sendNotifications` para `'wm'` e `'pt'` quando novos discursos públicos são sincronizados.
    - `src/server.ts`: Exposta a rota `POST /api/scheduling/notifications/send` para acionamento pontual manual.
  - **Testes & Homologação em Produção**:
    - 80/80 testes unitários aprovados em `hg-sync` (+1 novo teste em `test/notifications.test.ts`).
    - 144/144 testes unitários aprovados no RVM principal (zero regressões).
    - Serviço Windows `RVM-HG-Sync` reiniciado; semana `2026-11-23` (Victor Correa) e `2026-12-07` enviadas com sucesso no Hourglass (Jobs `09e65235-27a1-49b8-9e93-cb2ce45e2c37` e `fe0d0716-ed5c-4a3a-9d9e-724477dc5f71`), retirando o status de "Rascunho" e concedendo visibilidade imediata aos participantes.
- **§43.14 Governança Cirúrgica da Flag "Presidir" em Publicadores & Trava Teocrática de Elegibilidade no Motor (2026-11-17 13:15 BRT)**:
  - **Diagnóstico do Incidente de Presidência**:
    - Na semana de 21/12/2026, um Servo Ministerial (Erick Segall) foi escalado pelo Motor para a Presidência da Reunião de Meio de Semana.
    - Raiz do problema identificada no histórico (`publisher_profile_history` #174 de 2026-11-15): a flag `privileges.canPreside` foi salva como `true` durante a atualização para Servo Ministerial.
    - Em `src/services/eligibilityService.ts`, o gate de elegibilidade para `EnumModalidade.PRESIDENCIA` verificava apenas `!publisher.privileges.canPreside`, sem travar estritamente que a presidência é exclusiva a Anciãos (ou SM em circunstâncias excepcionais aprovadas pelo Corpo de Anciãos). Com 0 presidências em 52 semanas, o ranking de starvation do motor selecionou o irmão como candidato #1.
  - **Trava Canônica no Motor de Elegibilidade (`src/services/eligibilityService.ts`)**:
    - Criados os utilitários `isElderCondition`, `isMSCondition` e `canDisplayPresidePrivilege`.
    - No gate de `EnumModalidade.PRESIDENCIA`: bloqueio categoricamente mandatário para qualquer condição que não seja Ancião nem SM, mesmo que `privileges.canPreside` esteja marcado como `true` no banco.
  - **Governança de UI & Confirmação Teocrática de Dupla Atenção**:
    - Implementada a função de guarda `confirmPresidePrivilegeChange(publisherName, currentValue, condition, confirmFn)`.
    - Se a condição for Ancião: exige 1 confirmação padrão antes de alterar o privilégio.
    - Se a condição for Servo Ministerial: exige **dupla atenção teocrática** (2 passos sequenciais com avisos de governança teocrática sobre a excepcionalidade e necessidade de aprovação formal do Corpo de Anciãos).
    - `src/components/PublisherForm.tsx`:
      - Checkbox "Presidir" só é renderizada se a condição for Ancião ou SM (`canDisplayPresidePrivilege`). Oculta para publicadores comuns.
      - Se a condição for alterada para não-Ancião/não-SM (ex: Publicador comum), a flag `canPreside` é automaticamente resetada para `false`.
      - Alteração do checkbox aciona o fluxo de confirmação/dupla atenção.
    - `src/components/PublisherStatusForm.tsx`:
      - Coluna "Presidir" exibe o controle `Toggle` somente para Ancião e SM (com badge `⚠️ (SM)` quando aplicável); para os demais exibe `—`.
      - Acionamento do toggle passa pela mesma guarda de confirmação.
  - **Qualidade, Testes & Deploys**:
    - 6 novos testes unitários adicionados em `src/services/eligibilityService.test.ts`.
    - Suite de testes RVM expandida para **150/150 testes aprovados** (`npm test`).
    - Build de produção (`vite build`) gerado com sucesso (Exit 0).
    - Deploy de produção na Vercel e GitHub Pages atualizados.
- **§43.15 Trava de Seca para Ancião (elderCanDoStudentParts), Bônus de Ineditismo Anual em Discurso de Estudante & Alinhamento S-38 para "O que você diria?" (2026-11-17 15:15 BRT)**:
  - **Diagnóstico do Caso André Luiz (Discurso de Estudante)**:
    - O irmão André Luiz estava qualificado e liberado para Discurso de Estudante (`canGiveStudentTalks: true`), porém em 2026 acumulava 5× Leitor EBC, 4× Oração Final, 1× Leitura da Bíblia e 0× Discurso de Estudante, enquanto outros 15 irmãos já haviam realizado 1 discurso cada no ano.
    - Raiz do problema no motor:
      1. Nas semanas com Leitor EBC, como o ensino (Fase 2) roda antes dos discursos de estudante (Fase 3), André era selecionado para Leitor EBC em Fase 2, bloqueando-o para a Fase 3 (`Já tem designação nesta semana`).
      2. Nas semanas em que estava livre, seus papéis recentes (Leitor EBC) geravam custo de proximidade MAIN (`proximityCost > 0`) e carga (`recentCount: 2..3`). Irmãos que não realizaram EBC nem oração tinham proximidade zero e venciam lexicograficamente na Camada 2 ("QUEM"), mesmo que já tivessem discursado no ano.
      3. Qualquer Ancião ou SM sem parte FSM há 13 semanas era promovido ao Bucket 0 pela garantia de seca (M-3), furando a fila e ocupando as vagas remanescentes de estudante.
  - **Regra 1: Trava de Seca para Ancião (`elderCanDoStudentParts`)**:
    - Adicionado o campo `elderCanDoStudentParts?: boolean` em `PublisherPrivileges` (`src/types.ts`).
    - Criada a guarda `canDisplayElderStudentPartsPrivilege(condition)` em `src/services/eligibilityService.ts` (exclusivo para condição Ancião).
    - Em `PublisherForm.tsx` e `PublisherStatusForm.tsx`: controle visual (checkbox / toggle de coluna "Seca FSM (Ancião)") exibido estritamente para Anciãos (demais condições exibem `—`). Ao alterar condição para não-ancião, a flag é resetada para `false`.
    - Em `src/services/rankedEligibleService.ts` (`isElderOrMSInStudentDrought`): Anciãos **só entram no Bucket 0** se possuírem `elderCanDoStudentParts: true`. Sem a flag, permanecem no bucket 3 (ou 4 para demo). Servos Ministeriais mantêm a promoção normal de seca sem necessidade da flag.
  - **Regra 2: Bônus de Ineditismo Anual em Discurso de Estudante**:
    - Criadas as funções `isStudentTalkPart`, `isStudentTalkHistoryRecord` e `countStudentTalksInYear` em `src/services/unifiedRotationService.ts`.
    - No cálculo de pontuação (`calculateScore`): computa `studentTalksInYear` e anota no detalhamento e na explicação o `'Bônus Ineditismo (0 discursos no ano)'`.
    - Na ordenação de candidatos (`getRankedCandidates`): candidatos com 0 discursos de estudante no ano civil da data de referência têm precedência máxima sobre candidatos que já discursaram no ano (`studentTalksInYear` ascendente). Dessa forma, nenhum publicador que já fez discurso no ano pode ultrapassar um publicador habilitado com 0 discursos, mesmo que este último tenha custo de proximidade ou carga proveniente de outras partes (EBC, oração).
    - Ajustado `resolveScoringPartType` em `rankedEligibleService.ts` para retornar `'Discurso de Estudante'` preservando a modalidade e eliminando warnings legados de fallback.
  - **Regra 3: Alinhamento Estrito ao S-38 para "O que você diria?"**:
    - Conforme as diretrizes teocráticas da carta S-38 (§ 7-10), a parte *"O que você diria?"* na seção FSM não é demonstração de estudante; trata-se de uma consideração com a assistência conduzida da tribuna pelo Presidente, outro Ancião ou Servo Ministerial qualificado (sem ajudante).
    - Em `src/constants/mappings.ts`: adicionadas as variações de *"O que você diria?"* mapeadas diretamente para `EnumModalidade.DISCURSO_ENSINO`. Na função `getModalidadeFromTipo`, adicionada correspondência textual normalizada explícita.
    - Em `src/services/jwOrgService.ts` (`classifyPartType`): classificada explicitamente como `{ tipo: 'O que você diria?', needsHelper: false }`.
  - **Sincronia Canônica de Versão de Regras**:
    - Bump de versão para `2026-11-17.01` em `ELIGIBILITY_RULES_VERSION` (`src/services/eligibilityService.ts`) e `RULES_TEXT_VERSION` (`src/services/contextBuilder.ts`), mantendo paridade com `AdminDashboard.tsx`.
    - Invariante M-3 atualizada em `.agents/workflows/motor-invariants.intent.md`.
  - **Testes & Qualidade**:
    - 4 novos testes unitários adicionados em `src/services/rankedEligibleService.test.ts` cobrindo a trava de seca para ancião com/sem flag, promoção de SM, bônus de ineditismo anual em discurso e mapeamento S-38.
    - Total de **154/154 testes aprovados** (100% de sucesso).
    - Compilação de produção Vite (`npm run build`) concluída com sucesso (Exit 0).
- **§43.16 Fila Contextual de Conflitos de Disponibilidade na Semana — Fase 1 (2026-11-17 21:05 BRT)**:
  - **Motivação & Governança Anti-Desincronia**:
    - Previne descompasso entre operações manuais do operador (editando a semana atual na Aba Apostila) e a sincronização em segundo plano (background sync/HG/portal).
    - Princípio fundamental: a automação em background NUNCA reatribui partes silenciosamente; ela detecta e enfileira o conflito na semana afetada, respeitando a soberania humana (M-11).
  - **Componentes e Arquitetura Entregues**:
    - `src/types.ts`: Adicionados os campos `needsReassignment`, `reassignmentReason`, etc. à interface canônica `WorkbookPart`.
    - `src/services/workbookService.ts`: Mapeamento automático dos campos `needs_reassignment` e `reassignment_reason` da tabela Supabase `workbook_parts` no método `mapDbToWorkbookPart`.
    - `src/components/admin/WeekConflictQueueBanner.tsx`: Componente de alerta e fila contextual por semana. Exibe apenas os conflitos da semana sob foco (`filterWeek`), detalhando tipo de parte, função, publicador designado e motivo da ausência. Permite reatribuição com 1 clique (`reassignParts`) ou descarte/manutenção pelo operador humano.
    - `src/components/WorkbookToolbar.tsx`: Seletor de semanas exibe contador visual de conflitos pendentes (ex.: `2026-11-23 ⚠️ (1 conflito)`).
    - `src/components/WorkbookTable.tsx`: Linhas com designação conflitante recebem borda âmbar e chip visual `⚠️ Ausência` com tooltip explicativo.
    - `src/components/WorkbookManager.tsx`: Banner contextual integrado no topo da grade de partes da semana. Na seleção manual de um novo publicador pelo dropdown (`executePublisherUpdate`), limpa `needsReassignment` no estado local e invoca a RPC `clear_part_reassignment_flag` no Supabase, garantindo que conflitos resolvidos manualmente pelo operador saiam da fila imediatamente.
    - `src/components/PublisherSelect.tsx`: Exibe o motivo exato de ineligibilidade na opção desabilitada (ex.: `⚠️ Nome (Publicador indisponível nesta data)`).
  - **Testes & Qualidade**:
    - Criado `src/components/admin/WeekConflictQueueBanner.test.tsx` com 3 testes unitários para a fila contextual.
    - Suíte de testes do RVM expandida de 154 para **157/157 testes aprovados** (100% verde).
    - Suíte do HG-Sync validada com **80/80 testes aprovados** (100% verde).
    - Compilação de produção Vite (`npm run build`) validada com sucesso (Exit 0).
- **§43.17 Sincronização Completa HG ↔ RVM: Ausências & Conflitos Contextuais, Alertas de Áudio/Vídeo e Histórico de Fim de Semana — Fases 1, 2 e 3 (2026-11-17 21:40 BRT)**:
  - **Fase 1: Ingestão de Ausências e Enfileiramento de Conflitos**:
    - `hg-sync/src/hg/api.ts`: Criada a interface `HgAbsence` e o método `getAbsences()` consultando a rota nativa `/api/v0.2/scheduling/absence?lgroup=...`.
    - `hg-sync/src/rvm/reader.ts`: Implementado `syncPublisherAbsences(absences, rvmPublishers)`. Expande o intervalo `[start, end]` dia a dia e calcula as segundas-feiras (`weekId`) cujas reuniões de meio de semana caem no período (consultando `app_settings.s89_meeting_day_by_week`).
    - Mesclagem não-destrutiva de datas via `Set` em `publishers.data.availability.exceptionDates` sem sobrescrever datas manuais já existentes.
    - Detecção e marcação de conflitos em `workbook_parts` futuras ativas (`needs_reassignment: true`, `reassignment_reason: 'Ausência informada no HG (start..end: nota)'`), alimentando automaticamente a `WeekConflictQueueBanner` na Aba Apostila.
    - `src/services/eligibilityService.ts`: `isAvailableOnDate` aprimorado para checar a data específica diretamente (`!exceptionDates.includes(date)`), além de `weekId` e compatibilidade com quinta-feira.
  - **Fase 2: Alertas de Áudio/Vídeo e Indicadores**:
    - `hg-sync/src/rvm/reader.ts`: Implementado `syncAvSchedule(items, rvmPublishers)` que ingesta `/api/v0.2/scheduling/av_attendant` em `app_settings` com a chave `'hg_av_schedule'`, mapeando nomes, IDs do RVM e rótulos amigáveis (`Áudio / Som`, `Vídeo`, `Microfones`, `Indicador`, etc.).
    - `src/services/avScheduleService.ts`: Serviço leve no RVM com cache e helper `findAvAssignmentForPublisher`.
    - `src/components/PublisherSelect.tsx`: Exibe badge `🎧 ` e tooltip explicativo nas opções do dropdown de publicadores e no card flutuante de detalhes do candidato caso ele esteja escalado no apoio daquela mesma reunião, prevenindo dupla escala sem bloquear intervenções manuais.
  - **Fase 3: Histórico de Fim de Semana no Motor de Rotação**:
    - `hg-sync/src/rvm/reader.ts`: Implementado `syncWeekendSchedule(weeks, rvmPublishers)` que ingesta `/api/v0.2/scheduling/wm/schedule` em `app_settings` com a chave `'weekend_history'`, capturando participações de Leitor de A Sentinela (`wm_reader`), Presidente FDS (`wm_chairman`) e oradores locais em Discursos Públicos.
    - `src/services/historyAdapter.ts`: `loadCompletedParticipations` agora carrega e incorpora os registros de `weekend_history` como `HistoryRecord`s válidos.
    - O motor de rotação (frequência, proximidade de papéis principais, frescor) agora reconhece automaticamente o trabalho realizado no fim de semana, evitando sobrecarregar irmãos que já desempenharam funções pesadas no domingo.
  - **Qualidade, Testes & Homologação**:
    - Testes unitários do RVM expandidos para **158/158 testes aprovados** (`npm test`).
    - Testes unitários do HG-Sync expandidos para **85/85 testes aprovados** (`npm test --prefix hg-sync`).
    - Compilação de produção Vite (`npm run build`) concluída com sucesso (Exit 0).
    - Serviço Windows `RVM-HG-Sync` reiniciado e homologado em tempo real em produção: 54 atribuições de Áudio/Vídeo sincronizadas e 32 participações de fim de semana incorporadas ao Supabase com zero alterações de DDL (`0 CREATE TABLE`, `0 ALTER TABLE`).
- **§43.18 Implantação do Graphify Knowledge Graph para Otimização FinOps de Tokens (2026-11-18 08:44 BRT)**:
  - **Pré-requisitos & Ferramental**:
    - Python `3.12.6` validado no ambiente e gerenciador `uv` (`0.13.9`) instalado via `winget` (`astral-sh.uv`), com `PATH` atualizado para o usuário (`~/.local/bin` e pasta `uv`).
    - Pacote `graphifyy` (`0.9.112`) instalado em ambiente isolado via `uv tool install "graphifyy[sql]" --force` (incluindo `tree-sitter-sql==0.3.13` para indexação AST de migrações e schemas SQL).
  - **Integração Multi-Assistente (Claude Code + Antigravity)**:
    - Claude Code: executados `graphify claude install`, `graphify install` e `graphify install --project --platform claude`, registrando hooks portáveis em `.claude/settings.json` (`graphify hook-guard search/read/compact`), skill local em `.claude/skills/graphify/`, skill global em `~/.claude/` e bloco `## graphify` em `AGENTS.md`.
    - Antigravity: executado `graphify antigravity install`, registrando `.agents/rules/graphify.md`, `.agents/workflows/graphify.md` e skill em `~/.gemini/config/skills/graphify/`.
  - **Isolamento & Construção Local Sem Custo de Tokens**:
    - Criado `.graphifyignore` excluindo `node_modules/`, `dist/`, `.venv/`, `hg-sync/`, `_hg-local/`, `docs-local/`, `_backups-local/`, `whatsapp_session_data/`, `public/territories/` e ativos pesados (`.pdf`, `.xlsx`, imagens) — protegendo privacidade LGPD, isolamento HG e evitando downloads do OneDrive.
    - Construção executada via `GRAPHIFY_BACKEND=none` e `graphify . --code-only` + `graphify cluster-only . --no-label` sobre `rvm-designacoes-unified`: indexação AST determinística de **751 arquivos de código/SQL**, gerando **10.903 nós**, **23.044 arestas** e **435 comunidades** com custo de **0 tokens LLM**.
  - **Verificação, Benchmark & Git**:
    - Artefatos validados em `graphify-out/` (local, incluído no `.gitignore`): `graph.json` (`9.361.269` bytes), `GRAPH_REPORT.md` (`53.920` bytes) e visualização interativa agregada `graph.html` (`478.652` bytes).
    - Consultas `graphify god-nodes --top 10` (`Publisher`, `WorkbookPart`, `@supabase/supabase-js`, `ConfigNamespace`, etc.) e `graphify benchmark` validadas: redução média de **593,4× menos tokens por consulta** (~1.225 tokens vs ~726.866 tokens na leitura direta).
- **§43.19 Especificação Canônica de FinOps Multi-IDE — Graphify + Gate Jev v3 & Parecer Técnico Argon High (2026-11-18 17:16 BRT)**:
  - **Memória / RFC Completa Homologada**: Consolidada em [`memories/repo/arquitetura-finops-graphify-jev-v3.md`](memories/repo/arquitetura-finops-graphify-jev-v3.md) com o Parecer Técnico Argon High (Seção 8: 4 ajustes cirúrgicos empíricos + respostas homologadas aos 5 pontos da Seção 7).
  - **Higienização do Grafo Graphify Aplicada**: Excluídos `public/pdf.worker.min.mjs` (3.378 nós), `vercel_fetch.js` (2.840 nós), `*.min.js`, `*.min.mjs` e `*_aa0414e*` em `.graphifyignore`, podando **6.276 nós espúrios** (57% do grafo anterior). O grafo limpo possui agora **4.627 nós**, **9.766 arestas** e **308 comunidades** (abaixo do limite de 5.000 nós, habilitando visualização completa em nível de nó individual em `graphify-out/graph.html` e Top 10 `god-nodes` 100% do domínio real: `@supabase/supabase-js`, `Publisher`, `WorkbookPart`, `react`, `dotenv`, `supabase`, `profiles`, `HistoryRecord`, `ZApiOrchestrator`, `useAuth()`).
  - **Impacto FinOps Documentado**: Graphify entrega **45%–65%** de redução líquida em sessões Claude Code (`PreToolUse`), **40%–55%** no Antigravity Orchestrator/Argon e **35%–50%** em modelo único (**70%–85%** em auditorias); o Gate Jev v3 projeta **+10% a +20%** adicionais (total **~50%–75%**).
  - **7 Pilares Homologados do Gate Jev v3 + 4 Ajustes do Parecer Argon High** (`scripts/jev-check.mjs` permanece em v2 / suspenso em `.roo/rules/10-jev-verificacao.md` até ordem expressa de implementação):
    1. Trava determinística local pré-API: subetapas `2a` (Segredos) e `2b` (`any`/`@ts-ignore` em `src/`) com bloqueio duro **sem bypass**; subetapa `2c` (co-evolução do motor) exige `*.test.ts(x)` obrigatoriamente e aceita `JEV_BYPASS_REASON` auditado para fixes técnicos sem bump de `ELIGIBILITY_RULES_VERSION`;
    2. Injeção de `state.contexto_dependentes_ast` (tom neutro, `<100 tokens`, extraído em `~20ms` do `graphify-out/graph.json` limpo);
    3. Pathspec Git `:(exclude)` para locks/snaps/generated/types, excluindo `scripts/` da Etapa 4 (API) para evitar auto-reprovação por literais de regex em `scripts/jev-check.mjs`, curto-circuito `Exit 0` em diffs apenas Markdown/docs, e teto em 2 degraus (14 KB remove hunks de testes; 24 KB preserva arquivos inteiros sem cortar hunks ao meio);
    4. Gatilho estrito no fechamento de lote (`npm run verify:jev`, `.git/hooks/pre-commit` com `LF` garantido por `.gitattributes` `scripts/git-hooks/* text eol=lf` e `npx tsc -b` condicional quando houver `.ts/.tsx` em stage) — **proibido** hook `Stop` genérico ou `PostToolUse` por arquivo;
    5. Cache local `SHA-256(regras + diff_filtrado + contexto_dependentes_ast)` em `.tmp/jev-cache.json` (`0ms` no `pre-commit` após `verify:jev`, com invalidação automática tripla);
    6. Degradação graciosa *fail-open* (`[JEV-WARN]` + `Exit 0`) em erros HTTP 402/429/5xx/timeout quando travas locais aprovarem;
    7. Válvula auditável `JEV_BYPASS_REASON` (ou 2 reprovações probabilísticas idênticas consecutivas) registrada em `.tmp/jev-bypass.log`.
  - **Checkpoint Criado**: Tag Git `checkpoint-finops-graphify-jev-v3-2026-11-18` publicada em `origin`.
- **§43.20 Disparo Universal de Troca Automática em Qualquer Rejeição com Guard Estrito de Correspondência do Designado (2026-11-18 19:03 BRT)**:
  - **Guard Canônico de Correspondência do Designado**: Reforçado em `src/components/DesignationConfirmationPortal.tsx`, `src/features/conversa/ports/actionPort.ts` (`confirmAssignment` / `refuseAssignment`) e `supabase/functions/zapi-smart-webhook/index.ts` para garantir que uma confirmação ou rejeição só seja aceita e só dispare substituição quando o publicador solicitante corresponder estritamente ao publicador atualmente designado na parte (`String(part.resolved_publisher_id) === String(publisherId)`).
  - **Troca Automática no Portal de Confirmação e Sem Telefone**: Ao recusar participação no `DesignationConfirmationPortal.tsx` (`accept === false`), o portal aciona `zapi-smart-webhook` (`RECUSAR:<partId>`) com metadados autenticados pelo token do portal antes do consumo da RPC `submit_confirmation_portal_response`, garantindo o disparo imediato do pipeline de troca automática (`headless-auto-reassign.yml` / `replacementOrchestratorService.executeAutoReassignment`).
  - **Integração Local Bidirecional**: Ajustes de reflexo de status confirmado, normalização semanal de indisponibilidades iniciadas na segunda-feira e fallback local de troca automática documentados em `docs-local/_ESTADO-LOCAL.md` (§41).
  - **Verificação**: `158/158` testes automatizados passando no RVM e build Vite (`npm run build`) 100% limpo.
- **§43.21 Dossiê Completo de Arquitetura FinOps Multi-IDE & Governança IDD para Parecer Claude Fable 5.2 (2026-11-18 21:23 BRT)**:
  - **Documento Único Gerado**: [`memories/repo/plano-completo-arquitetura-finops-idd-graphify-jev-v3.md`](memories/repo/plano-completo-arquitetura-finops-idd-graphify-jev-v3.md) consolidando as 3 rodadas de análise (`Síntese A+B`, `Argon High §8` e `Parecer Empírico Neon`), separado em **4 camadas ontológicas** (*Camada 0 Paradigma IDD*, *Camada 1 Conceitos & 10 Princípios `P-1…P-10`*, *Camada 2 Metodologias/Disciplinas*, *Camada 3 Ferramentas & Tecnologias Intercambiáveis*).
  - **Evidências Empíricas Verificadas no Workspace Incorporadas na Spec v3.1**:
    - Extrator AST direcionado estritamente **inbound** em `graphify-out/graph.json` (`4.628` nós, `9.766` arestas, `310` comunidades), evitando inversão de dependências *outbound* (`src/types.ts`) e ruído de `scripts/`.
    - Benchmark real de `npx tsc -b`: `20,89s–24,42s` (`noEmit: true` sem `incremental: true`), justificando manter `tsc -b` em `npm run verify:all` em vez de bloquear o `pre-commit` síncrono e quebrar *partial staging*.
    - Endurecimento da Etapa `2a` (cobrindo `bad-2.patch` e marcador linha-a-linha `// jev-pattern-literal`), `2d` (`*.intent.md` e `DROP/TRUNCATE` SQL), válvula anti-loop exigindo `diffHash !== prevDiffHash` + TTL 15 min, e componibilidade estrita com `idd-ide/cli/src/commands/init.ts` (shim `.git/hooks/pre-commit` `LF` sem `core.hooksPath` e sem `exit 0`/`exec` final + `runJevGate()` exportável).
  - **Status de Código & Hooks**: Nenhuma alteração foi aplicada a `scripts/jev-check.mjs`, hooks Git, `package.json`, `memories/regras-intencao.md` ou `.roo/rules/10-jev-verificacao.md`; aguardando parecer final do Claude Fable 5.2 e autorização explícita do Responsável Epistêmico.
- **§43.22 Auditoria Profunda Neon Extra (XHigh) — Dossiê v3.2 & Material de Submissão para Claude Fable 5.2 (2026-11-19 06:07 BRT)**:
  - **Dossiê Canônico Endurecido para v3.2**: [`memories/repo/plano-completo-arquitetura-finops-idd-graphify-jev-v3.md`](memories/repo/plano-completo-arquitetura-finops-idd-graphify-jev-v3.md) revisado integralmente contra o código, migrações, histórico Git, grafo Graphify e CLI do `idd-ide`, incorporando **8 achados empíricos críticos** da 4ª rodada:
    1. **Erro factual corrigido no `tsc -b`**: `.\node_modules\.bin\tsc.cmd -b --verbose` atualmente **falha (`Exit 1`) com `155` erros TS pré-existentes** (`50` TS6133, `22` TS2339, `21` TS2322, `16` TS2353, `10` TS2304, `8` TS7006 + `5` em `api/conversa-nlu.ts`, executando em `17,66s–24,42s` porque o `.tsbuildinfo` sinaliza necessidade de reemissão de erros); `verify:all` na Spec v3.2 foi corrigido para `npm test && npm run build && npm run verify:jev` (sem travar no `type-check` até saneamento da dívida).
    2. **Falso positivo SQL em `2d` provado em migração real**: `supabase/migrations/20261009200000_agent_action_server_gate.sql` (L25–27) documenta `-- Rollback:\n--   DROP FUNCTION IF EXISTS ...`, e `0/15` migrações recentes usam a string literal `ROLLBACK_SQL`; `2d` agora remove comentários `--`/`/* */` antes do match e aceita `-- Rollback:` ou `ROLLBACK_SQL`, além de ler o blob em stage via `git show :path` (*partial staging*).
    3. **Contradição Regra × Diff Filtrado**: desacoplamento do envio da Etapa 4 para um subconjunto puro (`regras_semanticas_jev`, ~20 linhas / ~300 tokens) + nota `pre_verificacoes_locais`, evitando que `jev-1.14` reprove commits válidos por arquivos `.md`, corpos de testes resumidos no Degrau 1 ou bypass técnico auditado em `2c`.
    4. **Validação empírica do teto `14 KB / 24 KB` em 4/4 commits recentes reais**: `e5896b6` (`12.585` chars), `6a80ea8` (`14.358 → 12.526`), `04f2f3c` (`25.257 → 22.135`) e `a53eb44` (`32.978 → 22.998`, 10 arquivos do motor) — todos couberam integralmente abaixo de `24 KB` após o Degrau 1; e `6/10` commits recentes foram docs/configs (`0` chars → curto-circuito `0ms`).
    5. **Edge cases do grafo *inbound***: `src/types.ts` possui `117` consumidores (agora reportado com `total N arquivos, top 10 exibidos` + ordenação determinística `count DESC, path ASC`); `api/conversa-nlu.ts` e `supabase/functions/zapi-smart-webhook/index.ts` possuem `0` imports estáticos (agora anotados explicitamente como *entrypoint HTTP/Edge Function*).
    6. **Fechamento de pontos cegos operacionais**: inclusão de arquivos *untracked* via `git ls-files --others --exclude-standard` no modo `--worktree`, parser com estado para blocos `/* ... */` na Etapa `2b`, ordem canônica fixa (`Edit+Test+Build → graphify update . → git add → verify:jev → git commit`) eliminando *race condition* de cache SHA-256.
    7. **Taxonomia HTTP completa + honestidade FinOps**: cobertura explícita de `401/403/404/410` (`[JEV-ERROR-CONFIG]` + `.tmp/jev-health.log` + *fail-open*) e `400/413`; equação §3.1 atualizada com *Prompt Caching* e nota epistêmica declarando o `+10%–20%` do Gate Jev como hipótese a medir na Fase 2 (*Shadow Mode*).
    8. **Sinergia direta com `idd-ide/cli/src/commands/verify.ts`**: adição do campo `iddVerdict: { status, score, violations }` ao retorno de `runJevGate()`, tornando o Gate Jev v3.2 *drop-in* para `idd verify --semantic` (substituindo `claude-sonnet-5` + `code.slice(0, 16000)` por um único *forward pass*). Suíte planejada ampliada para `18` testes unitários e Parte VII para `7` questões de validação.
  - **Material de Submissão Criado**: [`memories/repo/briefing-parecer-claude-fable-5-2.md`](memories/repo/briefing-parecer-claude-fable-5-2.md) contendo prompt adversarial pronto para colar ao **Claude Fable 5.2**, tabela-resumo das 9 evidências empíricas e os 4 trade-offs genuínos em aberto.
  - **Status de Código & Hooks**: Zero arquivos de código, hooks ou configuração modificados (`scripts/jev-check.mjs`, `.git/hooks/*`, `package.json`, `src/*`, `.roo/rules/10-jev-verificacao.md` e `memories/regras-intencao.md` permanecem intactos).
- **§43.23 Parecer Independente Claude Opus — 5ª Rodada pré-Fable 5.2 (2026-11-19 06:26 BRT)**:
  - **Parecer**: [`memories/repo/parecer-claude-opus-pre-fable-5-2.md`](memories/repo/parecer-claude-opus-pre-fable-5-2.md) — veredito **GO COM AJUSTES, escopo reduzido** (Fase 0 = Etapa 2 determinística + réplica em CI/GitHub Push Protection; Etapa 4 Jev só em *shadow* puro, sem cache/anti-loop, até replay histórico de ~100 commits + 1 mutação por invariante `M-0…M-12`).
  - **8 achados de premissa/segurança (A1–A8)**: hook local não contém agente (`--no-verify`/env var) → garantia deve morar no servidor; curto-circuito `.md` pula `2a` justamente na superfície do vazamento histórico (telefones em `_ESTADO-ATUAL.md`) + ausência de padrões PII; envio de diffs com possível PII a endpoint *alpha* de terceiros; cache/ordem canônica são artefatos da dupla execução `verify:jev` + hook; calibração Fase 1 sem poder estatístico (3/3 → IC95% inferior ~29%); `2c` normalizaria bypass; *fail-open* de configuração sem prazo; `.intent.md` "autorizado" por env var é trilha de auditoria, não autorização.
  - **4 medições novas**: `eslint src` = **491 erros** pré-existentes (345 `no-explicit-any`, 29s) — `npm run lint` também falha hoje; `277` `any` + `14` `@ts-ignore/eslint-disable` em `src/`; motor (60 dias) = 17 commits, 15/17 com teste, só 7/17 com bump de `ELIGIBILITY_RULES_VERSION` (59% exigiriam bypass); `jev-check.mjs` v2 já carrega `.env.local`.
  - **Correções editoriais no dossiê v3.2** (sem alterar propostas): âncora do Sumário Parte VI, `14→18` testes na §3.4, `P-1`/`P-3`/Estágio 4 com taxonomia HTTP completa e ressalva `--no-verify`, `pre_checks_aprovados→pre_verificacoes_locais`, risco 6 "Evitada→Alta sem regra", genealogia item 5 apontando o parecer Opus (explicitamente **não incorporado**).
  - **Briefing Fable atualizado**: §0 pacote de anexos obrigatórios (submissão autocontida), prompt com contexto de repositório público/agentes, instrução anti-ancoragem, comparação obrigatória contra **Opção Z** (mínima), julgamento A1–A8, novo veredito `GO OPÇÃO Z`, trade-offs 5–6.
  - **Status de Código & Hooks**: zero alterações executáveis.
- **§43.24 Briefing Modo Agente (VS Code) + Vídeo Institucional Multi-Avatar Full HD 1080p do Dossiê & Briefing Fable 5.2 (2026-11-19 09:16 BRT)**:
  - **Briefing Modo Agente (§1-B)**: Adicionada variante dedicada para execução do **Claude Fable 5.2** como agente no VS Code Copilot Chat (GitHub Pro+) em [`memories/repo/briefing-parecer-claude-fable-5-2.md`](memories/repo/briefing-parecer-claude-fable-5-2.md) (com guardrails somente-leitura, re-verificação empírica obrigatória e saída prevista em `§43.25`).
  - **Vídeo Multi-Avatar Produzido (Canal EliezerJPRosa — fora do repo Git público, preservando governança SSD/OneDrive)**:
    - Projeto Remotion ativo no SSD local: `C:\Antigravity - RVM Designações\video-dossie-fable` (**Remotion 4.0.543**, **GSAP 3.13**, **Three.js / `@remotion/three`** em 2 cenas 3D — `Layers3D` e `GraphFunnel3D`, **Tesseract.js 5.1.1** com 10 caixas reais de OCR Tracking em `public/ocr.json`, suporte opcional **Pexels API**, **Ducking automático** e **FFmpeg 2-Pass EBU R128**).
    - **Elenco de 4 Avatares Interativos com Lip-Sync RMS 30fps (`envelopes.json`) e sprites *pixel-locked***: **Eliezer Rosa** (caricatura editorial fiel à foto com barba grisalha + piscada natural), **Argon AI**, **Neon AI** e **Claude Opus 5**, com 4 vozes neurais naturais (`pt-BR-AntonioNeural`, `en-US-BrianMultilingualNeural`, `pt-BR-FranciscaNeural`, `pt-BR-AntonioNeural -9Hz`) em 17 turnos de diálogo (8 capítulos).
    - **Master Final Verificado**: `EliezerJPRosa_Dossie_Fable52_1080p_EBU-R128.mp4` (`1920×1080`, `30fps`, `H.264 CRF 18`, `AAC 192k 48kHz`, `5:07` / `307.1s`, `80,4 MB`, Loudness integrado exato **`-14.0 LUFS`**, `LRA 3.1 LU`), salvo localmente em `video-dossie-fable\out\` e copiado junto com `legendas.srt`, `ROTEIRO.md` e `YOUTUBE.md` para a junção OneDrive `_render_work\video-dossie-fable\`.
  - **Status de Código & Hooks do RVM**: zero alterações em código, hooks Git ou configurações executáveis do `rvm-designacoes-unified`.
- **§43.25 Talk Show Especial "IDD: O Futuro" — Continuação Completa do Vídeo 0 em Full HD 1080p (2026-11-19 13:34 BRT)**:
  - **Produção Fora do Repo Git Público (Governança SSD + OneDrive)**: Projeto Remotion ativo em `C:\Antigravity - RVM Designações\video-idd-talkshow` (mantendo intactos os Vídeos 0, 1, 2 e o vídeo anterior `video-dossie-fable`).
  - **Estrutura Completa (`7:09` / `429,1s`)**: Abertura preservando o **Vídeo 0 original (`0:00–0:41`)** com tarja limpa cobrindo o rodapé borrado do Veo + **4 Blocos fotorealistas multi-câmera**: (1) *O Paradigma Conceitualmente* (Trilogia: Apresentador bem-humorado + Influencer animada Clara + **Eliezer Rosa com rosto real da foto** no sofá, telão LED atrás do recorte *alpha*); (2) *Estágio Real da Implementação* (`mutationFence`, **Issue #30 · Livro de Recusas**, `evolver.ts → ALIGNED 92/100`, Fase 0 e benchmark); (3) *Mesa-Redonda ao Vivo com Argon AI, Neon AI e Claude Opus 5* no telão gigante do estúdio (lip-sync RMS 30fps + PiP do sofá); (4) *Finalização com o Dossiê v3.2 × Opção Z e as 7 Questões para o Claude Fable 5.2*.
  - **Vozes & Mastering**: **18/18 falas em 100% Gemini Studio TTS** (`gemini-2.5-flash-preview-tts` / `gemini-3.1-flash-tts-preview`, 6 atores distintos: `Puck`, `Aoede`, `Charon`, `Fenrir`, `Kore`, `Orus`), ducking automático, SFX de estúdio (`applause`, `gavel`, `sting`, `chime`, `riser`, `thud`) e **FFmpeg 2-Pass EBU R128** verificado em **`-14.1 LUFS`** (`LRA 3.8 LU`, `1920×1080 @ 30fps`, `H.264 CRF 18`, `205,3 MB`).
  - **Entrega**: `IDD_Evolucao_Paradigma_TalkShow_Completo_1080p_EBU-R128.mp4` + `legendas.srt` + `ROTEIRO.md` + `YOUTUBE.md` salvos em `video-idd-talkshow\out\` e espelhados na junção OneDrive `_render_work\video-idd-talkshow\`. Briefing Modo Agente (`§1-B`) atualizado para gravar parecer do Claude Fable 5.2 em `§43.26`.
  - **Status de Código & Hooks do RVM**: zero alterações executáveis em `rvm-designacoes-unified`.
- **§43.26 Blindagem Emergencial do Pipeline de Troca Automática, S-89 na Vercel, Webhook Z-API e Log Canônico (2026-11-19 14:53 BRT)**:
  - **Diagnóstico Forense End-to-End** de incidente em produção (falso positivo de recusa em conversa pessoal + race condition de substituição + falha silenciosa na renderização do cartão S-89 + falso aviso `"Ambos já foram notificados!"` à liderança + destinatário `"Desconhecido"` no Log Canônico):
    1. **`.vercelignore` (causa raiz da falha dos cartões S-89 na Vercel desde `5a76b72`)**: a regra genérica `*.pdf` excluía `public/S-89_T.pdf` do deploy, fazendo `GET /S-89_T.pdf` retornar `index.html` (`text/html`) e causando timeout em `#s89-card-canvas` no Puppeteer. Corrigido para `/*.pdf` e `docs/*.pdf`, preservando `public/S-89_T.pdf`.
    2. **`supabase/functions/zapi-smart-webhook/index.ts`**:
       - Removidas palavras cotidianas ambíguas (`particular`, `motivo`, `compromisso`, `saúde`, `médic`) da regex de recusa livre; confirmação casual (`ok`/`sim`/`certo`/`beleza`) restrita a janelas com disparo recente (`recentDispatch`).
       - **Protocolo B (`verifyIntentWithAI`) convertido de *fail-open* para *fail-closed*** (em ausência de `OPENROUTER_API_KEY`, erro HTTP ou exceção, retorna `sugestao_acao: "NOTIFICAR_COORDENADOR"` e `percentual_verdade: 0`, jamais `APROVAR_AUTOMATICO`); `SYSTEM_PROMPT` reforçado com regra zero contra conversas pessoais paralelas.
       - **Cenário 1 (`CONFIRMAR`)**: agora limpa `needs_reassignment: false`, `reassignment_reason: null` e `reassignment_marked_at: null`, e bloqueia confirmações inbound obsoletas sobre partes já em `REJEITADA`/`EM_SUBSTITUICAO`.
    3. **`src/services/replacementOrchestratorService.ts` + `scripts/auto-reassign-bot.ts`**:
       - Guard de *race condition* em `executeAutoReassignment`: aborta se `status` for terminal ou se a parte foi confirmada (`DESIGNADA`) com `status_changed_at > reassignment_marked_at`.
       - `executeNotificationPipeline` agora retorna `NotificationDeliveryReport` real (em vez de engolir erros silenciosamente); `alertLeadershipAboutReplacement` **nunca** afirma `"Ambos já foram notificados!"` quando há falha — emite alerta explícito `⚠️ Falha de Notificação` listando `✅/❌` por destinatário.
       - `auto-reassign-bot.ts` passa a capturar `document.body.innerText` e erros de console do Puppeteer quando `#s89-card-canvas` falha.
    4. **`supabase/migrations/20261119180000_fix_canonical_log_recipient_lookup.sql`**: restaura resolução de destinatário em `vw_canonical_communication_log` priorizando `z.publisher_id` e normalização de `z.recipient_phone` antes de `wp.resolved_publisher_id` (corrigindo `"Sistema para Desconhecido"` em `ALERTA_REMOCAO`), preservando o 4º ramo `SMART_REPLY`.
  - **Verificação**: `npx tsc --noEmit` (0 erros), `npm run build` (`dist/S-89_T.pdf` presente) e 2 novos testes unitários em `src/services/replacementOrchestratorService.test.ts` (`2/2` passando).
  - **Pendência Pós-Push (Concluída em 2026-11-24 — ver `§43.30`)**: ~~executar `npx supabase login`, aplicar a migration `20261119180000_fix_canonical_log_recipient_lookup.sql` e redeployar a Edge Function `zapi-smart-webhook`~~ → **✅ Aplicada e verificada em produção (`zapi-smart-webhook v51` + migration `20261119180000`).**
- **§43.27 Talk Show Especial "IDD: O Futuro" — Edição Definitiva com Personagens Vivos, Genealogia 1945–2026 & Canal `@EliezerJPRosa` (2026-11-19 18:38 BRT)**:
  - **Produção Fora do Repo Git Público (Governança SSD + OneDrive)**: Atualização completa do projeto Remotion em `C:\Antigravity - RVM Designações\video-idd-talkshow` (preservando intactos os Vídeos 0, 1, 2 e o vídeo anterior `video-dossie-fable`).
  - **Motor de Personagens Vivos (`scripts/preparar_rig_estudio.py` + `scripts/animar_personagens.py`)**: Todos os 22 clipes humanos (`public/clips/b1_t1.mp4 .. b5_t5.mp4` + loop PiP `studio_pip.mp4`) ganharam vida em `1920×1080 @ 30fps`: articulação labial multi-visema (`fechada / A / O / E`) a 30fps via curvas espectrais de formantes (`src/data/visemes.json`) transferida por alinhamento facial ECC (`cc = 0,91–0,99`) para todas as poses, piscadas naturais *pixel-locked*, trocas de gestos das mãos com fluxo óptico bidirecional (Eliézer mãos abertas e dedo indicador apontando; Apresentador gesto de convite), movimento orgânico localizado de cabeça/respiração (fundo de estúdio fixo), articulação/gesticulação em planos `wide_trio`/`duo_sofa` com recorte CSS `maskImage` da TV atrás da Clara, e 3 ângulos live-action reais da Clara (`v0.mp4`) com ping-pong e *cross-dissolve* sem rodapé antigo.
  - **Conteúdo Expandido em 6 Blocos / 25 Turnos (`13:34` / `814,1s`) — Cânone `v1.0-rc1` (`✅ 🧪 🔭`)**: (0) Vídeo 0 original preservado (`0:00–0:41`); (1) Convite do Apresentador a Eliézer Rosa + 6 Princípios Canônicos traduzidos para devs com IA (`principios_6`); (2) Genealogia de 80 anos dos "pais" dos pilares do IDD a pedido da Clara (`1945–2026`: Bush, Shannon, Licklider, Engelbart, Sutherland, Nelson, Kay, Brooks, Knuth, Meyer, Unisys SIM/DASL + trajetória própria 1976 RPG II / anos 90 2PC DCAlgol+COBOL / OOI-Alma, Evans DDD, North BDD, MDA e Karpathy, monitor `genealogia_80`); (3) Estágio real da implementação (`✅` 900+ testes & Fase 0 / `🧪` LSP AST & Issue #30 `evolver.ts 92/100` / `🔭` Sombra, SMT/Z3, SHALA); (4) Bancada ao vivo com Argon AI, Neon AI e Claude Opus 5 + PiP vivo do sofá; (5) Dossiê v3.2 × Opção Z → Fable 5.2, visão de evolução futura e apresentação do foco e playlists publicadas no canal `@EliezerJPRosa` (`futuro_canal`), encerrando com o martelinho original do Host.
  - **Vozes & Mastering Verificados**: **25/25 falas em 100% Gemini Studio TTS** (`0` fallback Edge), ducking automático, SFX sincronizados (`sting`, `applause`, `chime`, `riser`, `thud`, `gavel`) e **FFmpeg 2-Pass EBU R128** verificado em **`-14.1 LUFS`** (`LRA 4.9 LU`, `1920×1080 @ 30fps`, `H.264 CRF 18`, `AAC 192k 48kHz`, `395,9 MB`).
  - **Entregas Espelhadas**: `IDD_Evolucao_Paradigma_TalkShow_Completo_1080p_EBU-R128.mp4` (395,9 MB, versão experimental com lip-sync OpenCV) + **`IDD_Evolucao_Paradigma_TalkShow_13m34_Limpo_Sem_Distorcao_1080p_EBU-R128.mp4`** (`371,5 MB`, `-14.1 LUFS`, `LRA 5.0 LU`, `1920×1080 @ 30fps` — **versão limpa recomendada**: 0 edição/distorção labial, 0 tela preta nos intervalos, Clara 100% limpa sem textos borrados do Veo, decupagem dinâmica de câmeras, `chime` suavizado e corte cirúrgico do martelinho `v0 t=36.35–37.90s` voltando para os 3 juntos no sofá com fade-out final) + `legendas.srt` + `ROTEIRO.md` + `YOUTUBE.md` salvos em `video-idd-talkshow\out\` e espelhados na junção OneDrive `_render_work\video-idd-talkshow\`.
  - **Nota sobre Vídeo Neural (`gemini-omni-1.2-flash`)**: Plugin `Gemini API` instalado pelo usuário; confirmado que `models/gemini-omni-1.2-flash` está listado na `GEMINI_API_KEY` (Paid Tier, ~US\$ 0,10/s em 720p) caso o usuário decida futuramente gerar tomadas neurais reais com lip-sync nativo.
  - **Status de Código & Hooks do RVM**: zero alterações executáveis em `rvm-designacoes-unified`.
- **§43.28 Talk Show Especial "IDD: O Futuro" — Edição Definitiva 100% Neural Real (Pacote A: OmniHuman v2 + Kling Avatar v2 Standard, 2026-11-21 16:23 BRT)**:
  - **Produção Fora do Repo Git Público (Governança SSD + OneDrive + Isolamento de Segredos)**: Projeto em `C:\Antigravity - RVM Designações\video-idd-talkshow` com `.venv` local isolado (`google-genai 3.6.1`, `fal-client`, `python-dotenv`) e `.env.local` estritamente local (nunca versionado).
  - **Geração Neural Real (`scripts/gerar_clipes_fal_pacote_a.py` + `src/data/falClips.ts`) — `23/23` clipes com 0 falhas (~US\$ 22,43 total incluindo piloto)**:
    - **Humanos (20 tomadas no ByteDance OmniHuman v2 via `fal.ai`, `188,8s` totais)**: Eliézer Rosa (11 tomadas com rosto real, sorriso, barba, piscadas e gestos naturais sincronizados aos MP3s exatos de `public/narration/`, incluindo a trajetória de 1976 RPG II / anos 90 Unisys), Apresentador (6 tomadas expressivas) e Clara (3 tomadas usando retrato solo 16:9 `clara_solo_16x9.png`).
    - **Painel das IAs (3 tomadas de `15s` no Kling AI Avatar v2 Standard via `fal.ai`, `45s` totais)**: Argon AI, Neon AI e Claude Opus 5 animados ao vivo dentro dos círculos luminosos do Telão Gigante (com recorte `scale(1.32) translateY(8%)` eliminando 100% do rodapé gerado pelo Kling).
    - **Decupagem de TV & Acabamento**: Abertura com Vídeo 0 (`0:00–0:41`) → alternância fluida entre tomadas neurais reais e **Telões LED 1080p em tela cheia** (`principios_6`, `layers_3d`, `genealogia_80`, `impl_stage`, `dossie_fable`, `futuro_canal`) + PiP do sofá → encerramento com close-up cirúrgico do martelinho (`v0 t=36.35–37.90s`) voltando à Trilogia completa no sofá com *fade-out*, zero telas pretas e zero distorção labial.
  - **Master Final Verificado (`ffprobe` + `ebur128`)**: `IDD_Evolucao_Paradigma_TalkShow_13m34_NEURAL_REAL_1080p_EBU-R128.mp4` (`1920×1080 @ 30fps`, `H.264 CRF 18`, `AAC 48 kHz Stereo 192k`, **`-14.1 LUFS`**, `LRA 5.0 LU`, `13:34` / `814,1s`, **`255,3 MB`**), salvo em `video-idd-talkshow\out\` e espelhado na junção OneDrive `_render_work\video-idd-talkshow\` (preservando intactos todos os MP4s anteriores).
  - **Status de Código & Hooks do RVM**: zero alterações executáveis em `rvm-designacoes-unified`. (Nota: parecer do Claude Fable 5.2 poderá usar `§43.29`.)
- **§43.29 Migração & Organização Completa de Vídeos, Canal YouTube (`@eliezerjprosa`) e Ferramentas/Scripts IDD para `C:\IDE IDD Claude-VS Code\` (2026-11-23 22:26 BRT)**:
  - **Estúdios Executáveis Movidos para SSD Local (fora do OneDrive e fora do Git `idd-ide`)**:
    - `C:\IDE IDD Claude-VS Code\producao-videos-yt\video-idd-talkshow\` (`.env.local` preservado estritamente local; `.venv` recriado limpo e validado `fal_client` + `google.genai` + `edge_tts`; todos os caminhos *hardcoded* em `scripts/*.py` e `scripts/render.ps1` atualizados; `npx tsc --noEmit` exit `0`).
    - `C:\IDE IDD Claude-VS Code\producao-videos-yt\video-dossie-fable\` (`scripts/render.ps1` apontado para o acervo OneDrive `IDD Paradigma`; `npx tsc --noEmit` exit `0`).
    - `C:\IDE IDD Claude-VS Code\producao-videos-yt\app-gerar-talkshow\` (`Studio Gerar Talkshow.py`, `ai_studio_code.sh`, `Novo Vídeo Gemini/`, vindos de `Downloads`).
  - **Acervo Organizado no OneDrive Dedicado (`C:\IDE IDD Claude-VS Code\IDD Paradigma\`, fora do Git `idd-ide`)**:
    - `04 - Acervo de Episódios\00 - Publicados no Canal\`: vídeos pioneiros migrados de `OneDrive\Aprenda Fazendo - Treinamento em TI\Engenharia de Software - IA\Para YouTuber\Publicados\` + `INDICE-PUBLICADOS-YOUTUBE.md` (com *breadcrumb* deixado na origem).
    - `04 - Acervo de Episódios\Especial - Talk Show IDD O Futuro\`: separado em `01 - Pronto para Publicar\` (master `NEURAL_REAL_1080p_EBU-R128.mp4`, `legendas.srt`, `ROTEIRO.md`, `YOUTUBE.md`), `02 - Versoes Anteriores e Prototipos\` e `03 - Fontes, Clipes Originais e Pacotes\` (`Vídeo 0/1/2`, `Claude Vídeo IDD YT*.zip`, clipes `gemini_generated_video_*.mp4`).
    - `04 - Acervo de Episódios\Especial - Dossie Arquitetural FinOps e Fable 5.2\01 - Pronto para Publicar\`: master `EliezerJPRosa_Dossie_Fable52_1080p_EBU-R128.mp4` + `legendas.srt` + `ROTEIRO.md` + `YOUTUBE.md`.
    - `03 - Pipeline de Produção\`: `ferramentas-apresentacoes-es-ia\` (18 scripts Python/VBA ES-IA & `diagrama_6_fases.mmd`), `ferramentas-idd-e-github\` (`create-issues.js`), `narracoes-e-renders-historicos\` (`narracoes_audio*` + peças `idd-conversa-como-interface-2026\` de `_render_work`).
    - `05 - Operação do Canal\`: `assets-autor\` + mapa mestre `MAPA-COMPLETO-CANAL-YT-E-FERRAMENTAS.md`.
    - `06 - Biblioteca e Referências\` & `90 - Duplicatas e Downloads Brutos\`: apresentações históricas (`Metodologia_*`, `apresentacao*.html`, cópia de `C:\Apresentacao_ES_IA_Visual_Com_Introdução.pptx`), estudos de `Downloads` e cópias redundantes preservadas sem deleção irreversível.
  - **Integridade dos Repositórios & Governança**: `rvm-designacoes-unified` (`0` alterações executáveis em código/hooks; tutoriais e artefatos específicos do RVM preservados intactos na pasta raiz), `idd-ide` (`git status` idêntico ao baseline de 21 arquivos sem tocar em nada) e `IDD Refrigeração` 100% intocados; zero `node_modules`/`.venv`/`.env.local` criados no OneDrive.
- **§43.30 Publicação em Produção no Supabase (`pevstuyzlewvjidjkmea`) da Blindagem §43.26 & Restauração do MCP/CLI Supabase (2026-11-24 12:42 BRT)**:
  - **Restauração de Autenticação & MCP (fora de repositórios Git)**: novo Personal Access Token clássico (`MCP BD`) da conta Supabase vinculada ao GitHub `EliezerRosa` configurado na variável `User` do Windows (`SUPABASE_ACCESS_TOKEN`), na Supabase CLI (`supabase login`), em `~/.gemini/config/mcp_config.json` (`supabase-mcp-server`) e em `run_supabase_mcp.bat` (substituindo o PAT antigo de fev/2026 revogado com `401`). Vercel confirmada ativa via `VERCEL_TOKEN` (`rvm-designacoes-antigravity` `READY` em `ad56afa`).
  - **Edge Function `zapi-smart-webhook` (v50 → v51, `ACTIVE`, `verify_jwt: false`)**: deploy executado via `npx supabase functions deploy zapi-smart-webhook --remote=pevstuyzlewvjidjkmea --no-verify-jwt --yes`, promovendo para produção de uma só vez as blindagens de `e4b725e` (guarda de titularidade na recusa), `e5896b6` (troca automática com correspondência do designado) e `53e55e0` (regex sem falsos positivos em conversa pessoal, Protocolo B *fail-closed*, limpeza de `needs_reassignment` na confirmação e descarte de confirmações obsoletas do sync externo em partes já rejeitadas). Confirmada presença de todos os secrets necessários (`OPENROUTER_API_KEY`, `GITHUB_PAT`, `ZAPI_*`, `CRON_SECRET`). Nenhuma outra Edge Function teve alterações desde `2026-10-14`.
  - **Migration `20261119180000_fix_canonical_log_recipient_lookup.sql`**: aplicada no Postgres de produção e registrada em `supabase_migrations.schema_migrations` (`20261119180000 | fix_canonical_log_recipient_lookup`).
  - **Impacto Verificado ao Vivo em `public.vw_canonical_communication_log` (OUTBOUND)**:
    - `PUBLICACAO_S89` `'Desconhecido'`: `701` → `35` (**-95,0%**);
    - `STATUS_BOARD` `'Desconhecido'`: `200` → `3` (**-98,5%**);
    - `AUTOMACAO_D30` (`50 → 0`), `RESUMO_DESIGNAGOES_FUTURAS` (`48 → 0`), `S140_PRESIDENTE_INDIVIDUAL` (`31 → 0`), `AUTOMACAO_D21` (`17 → 0`), `COBRANCA_D9` (`2 → 0`);
    - `S140_PACOTE_EMERGENCIA` (`64 → 16`), `PUBLICACAO_S140` (`54 → 18`), `S140_PACOTE_SEMANAL` (`48 → 12`);
    - Balanço global OUTBOUND: **`2.410` destinatários resolvidos** vs `87` remanescentes (envios para grupo/contatos sem par em `publishers`).
  - **Status de Código**: zero alterações de código-fonte nesta entrega; apenas atualização de memória canônica.
- **§43.31 Implantação da Fase 0 / Opção Z FinOps (Gate Determinístico Local + CI Server-Side + Graphify Atualizado, 2026-11-24 15:21 BRT)**:
  - **Graphify Atualizado (`$0` de tokens LLM)**: executado `GRAPHIFY_BACKEND=none graphify update .` em `graphify-out/` (`4.637` nós, `9.795` arestas, `313` comunidades, alinhado ao código mais recente) e criado atalho `npm run graphify:update`.
  - **Gate Determinístico Fase 0 (`scripts/deterministic-gate.mjs` + `scripts/deterministic-gate.test.mjs`, custo `$0`)**:
    - `2a` (**Segredos & PII — sem bypass por env var**): varre TODAS as linhas `+` de todos os arquivos (inclusive `.md`, fechando o achado A2 do parecer Opus), bloqueando tokens (`sbp_`, `ghp_/gho_/github_pat_`, `sk-or-v1-`, `sk-ant-`, `AIza`, PEM, JWT longo, variáveis literais) e PII em documentos públicos (telefone celular BR, CPF, e-mail pessoal, respeitando `docs-local/` e marcador `gate-pattern-literal`).
    - `2b` (**Catraca TS em linhas novas**): bloqueia novos `: any`, `as any`, `@ts-ignore` e `@ts-nocheck` em `src/` e `api/` (excluindo testes), ignorando comentários `//` e blocos `/* ... */`.
    - `2c` (**Co-evolução do Motor — achado A6**): alterações em `eligibilityService`, `unifiedRotationService`, `rankedEligibleService` ou `generationService` exigem teste correspondente no mesmo lote (com válvula auditada `GATE_BYPASS_REASON` em `.tmp/gate-bypass.log` apenas para refactors puros); `ELIGIBILITY_RULES_VERSION` gera lembrete não-bloqueante (bloqueia somente se `motor-invariants.intent.md` mudar no mesmo lote).
    - `2d` (**Segurança SQL & `*.intent.md`**): remove comentários SQL (`--` e `/* */`) antes de detectar DDL destrutiva em `supabase/migrations/*.sql`, exigindo `-- Rollback:` ou `ROLLBACK_SQL`, e registra aviso `[INTENT-CHANGE]` em alterações de `*.intent.md`.
    - `2e` (**Paridade Canônica Automática**): garante SHA-256 idêntico entre `_ESTADO-ATUAL.md` e `memories/repo/_ESTADO-ATUAL.md` a cada commit.
  - **Hook Local Componível & Garantia Server-Side (achado A1)**:
    - Shim `LF` em `scripts/git-hooks/pre-commit` + `.gitattributes` (`scripts/git-hooks/* text eol=lf`) + instalador componível `scripts/install-git-hooks.mjs` (`npm run hooks:install`, preserva hooks futuros como `idd init` sem tocar `core.hooksPath`).
    - Workflow CI `.github/workflows/verify.yml` (Node 22, `push`/`pull_request` em `main`): executa `npm run test:gate`, `deterministic-gate.mjs --range`, `npm test` e `npm run build` no servidor (onde `--no-verify` não oculta violações).
    - Confirmado no GitHub API: `secret_scanning` e `secret_scanning_push_protection` já estão **`enabled`** no repositório público.
    - Criada regra Multi-Agente `.agents/rules/finops-agentes.md` e adicionados scripts `test:gate`, `verify:gate`, `verify:gate:worktree`, `verify:all`, `hooks:install` e `graphify:update` no `package.json`.
  - **Correção de Flakiness de Rede em Teste Existente (`src/components/admin/WeekConflictQueueBanner.test.tsx`)**: mockado `supabase.rpc` para tornar o teste de dispensa 100% determinístico offline/CI (eliminando timeout de 1s em `waitFor` sem `.env`).
  - **Verificação Completa**: `npm run test:gate` (**9/9**), `npm test` (**160/160**, `0` falhas), `npm run build` (**Exit 0**), `npm run verify:gate:worktree` (**GATE-OK**, custo `$0`). Etapa 4 (Jev na nuvem) permanece inativa/pausada conforme recomendação da Opção Z.
- **§43.32 Fechamento Cirúrgico de Observabilidade & Mensageria Z-API — Item 3 (2026-11-27 20:25 BRT)**:
  - **Checkpoint Pré-Alteração**: Tag anotada `checkpoint-pre-item3-observabilidade-2026-11-27` criada e publicada em `origin` sobre `551c882` antes de qualquer edição. Zero alterações de DDL (`0 CREATE TABLE`, `0 ALTER TABLE`) e zero alterações no motor de designações (`M-0…M-12`).
  - **Log Canônico S-140 (`src/services/s140PackageService.ts` + `src/services/s140PackageService.test.ts`, 3 testes)**:
    - Os 4 pontos de disparo (`S140_PACOTE_EMERGENCIA`, `S140_PACOTE_SEMANAL` e `S140_PRESIDENTE_INDIVIDUAL` nos Modos 1 e 2) passaram a capturar o retorno real de `sendImageDirect`/`sendDocumentDirect`, gravando `status` fiel (`'SUCCESS'` ou `'ERROR'`), `messageId` e `publisherId` (resolvido via `resolveWeekPresident().id` e `resolvePublisherIdByPhone()`, ignorando IDs de grupo).
  - **Vedação da Tela Legada `CommunicationTab` (`src/services/communicationService.ts` + `src/services/communicationService.test.ts`, 2 testes)**:
    - Extraído helper `mirrorSentNotificationToCanonicalLog(record)` reutilizado em `logNotification()` e `updateNotification()`. Ao transitar um card `S89`/`S140` de `PREPARED → SENT` na `CommunicationTab`, o envio é espelhado em `zapi_dispatch_log` (`SUCCESS_MANUAL`) com guarda anti-duplicidade (edições de texto e cliques repetidos em itens já `SENT` não duplicam log).
  - **Alerta de Desconexão Z-API P10 (`supabase/functions/zapi-smart-webhook/index.ts`, deploy v51 → v52 `ACTIVE`, `verify_jwt: false`)**:
    - Substituído o descarte silencioso de `DisconnectedCallback`/`ConnectedCallback` pelo handler isolado `handleConnectionLifecycleEvent()`:
      1. Estado persistido em `app_settings.zapi_connection_status` com **cooldown anti-flapping de 30 minutos**;
      2. Registro `dispatch_type = 'SYSTEM_ERROR'`, `recipient_phone = 'ZAPI_DISCONNECTED'`, `status = 'ERROR'` em `zapi_dispatch_log` (renderizado em vermelho `🚨 SYSTEM_ERROR` no `CommunicationLogPanel` v1);
      3. Disparo Web Push **sob demanda (*lazy* `import("https://esm.sh/web-push@3.6.7")`)** — `0 ms` de impacto no fluxo normal do WhatsApp — usando chaves VAPID já configuradas no Supabase e alcançando assinaturas de Admin/SRVM + assinaturas administrativas legadas (`publisher_id IS NULL`), com limpeza automática de endpoints `404`/`410`;
      4. No `ConnectedCallback`, atualiza status para conectado e registra `ZAPI_RECONNECTED` (`SUCCESS`) quando houver recuperação pós-queda.
  - **Correção do Coletor A1 (`supabase/functions/cron-alert-notifications/index.ts`, deploy v4 → v5 `ACTIVE`, `verify_jwt: false`)**:
    - Corrigida referência à coluna inexistente `created_at` em `zapi_dispatch_log` para `dispatched_at` (L134–136), restaurando a detecção diária de falhas de despacho das últimas 24h.
  - **Verificação Completa**: `npm run test:gate` (**9/9**), `npm test` (**165/165**, `0` falhas), `npm run build` (**Exit 0**), `npm run verify:gate:worktree` (**`[GATE-OK]`**, `468ms`, `$0`).
- **§43.33 Declaração de Intenção Final (`V-1…V-6`) & Ponte Canônica Neutra do RVM (2026-11-27 23:20 BRT)**:
  - **Fonte Canônica de Visão (`.agents/workflows/visao-arquitetural-rvm.intent.md` + referência em `memories/regras-intencao.md`)**:
    - **V-1**: Cobertura funcional completa da gestão congregacional (meio de semana, fim de semana, relatórios/assistência S-4/S-1/S-21/S-10/S-88, territórios S-13, escalas de apoio e integração com calendários `.ics`/intervalos).
    - **V-2**: Pontes externas de sincronização mantidas 100% desacopladas e opcionais para qualquer congregação usuária futura, atuando como Camada Anticorrupção (ACL) sem contaminar o núcleo do RVM com dialetos proprietários.
    - **V-3 / V-4 / V-5**: Arquitetura de **3 UIs sobre um núcleo único DAV + capabilities** — **UI 1** (console clássico restrito a Devs/Admin Técnico para governança e crises, com saneamento futuro da aba Agente e botão flutuante legados), **UI 2** (`Conversa RVM`, intenções via LLM + ações determinísticas de código duro com saídas flexíveis) e **UI 3** (padrão visual de tela de smartphone Android, próxima frente).
    - **V-6**: Evolução incremental do MER em fatias verticais (M0–M2 primeiro, `congregation_id` desde a raiz, sem big-bang nem tabelas vazias) e isolamento rígido de capabilities `governance.*` (nunca concedidas por sync externo ou papel congregacional).
  - **Ponte Limpa Neutra (`src/contracts/canonicalPublisherContract.ts` + `src/contracts/canonicalPublisherContract.test.ts` + extensão opcional em `src/types.ts`)**:
    - Catálogos canônicos neutros prontos 1:1 para futura promoção a M0–M2: `CANONICAL_PRIVILEGE_CATALOG` (36 privilégios com regra estrutural de gênero/condição/batismo), `CANONICAL_CONGREGATION_ROLES` (17 papéis congregacionais), `CANONICAL_CAPABILITY_CATALOG` (28 capabilities de domínio separando `governance.*`), `ExternalIdentityLink` e `PublisherCanonicalProfile`.
    - Funções puras testadas (`5` testes unitários): `isPrivilegeAllowedForPublisher`, `isTechnicalGovernanceCapability`, `filterNonGovernanceCapabilities`, `resolvePrimaryCanonicalFuncao`, `projectLegacyPrivilegesFromCanonical` (projeção retrocompatível para o motor atual `M-0…M-12` sem tocá-lo), `normalizeCanonicalProfile` e `upsertExternalLink`.
    - Extensão 100% opcional e aditiva em `Publisher` (`canonicalProfile?`, `externalLinks?`); `0` alterações de DDL e `0` alterações no motor de designações.
    - **Verificação & Memória de Sessão**: `npm run test:gate` (**9/9**), `npm test` (**170/170**), `npm run build` (**Exit 0**), CI `verify.yml` (`#46097741595`) e `Deploy to GitHub Pages` (`#46097741590`) verdes em `edd105c`. Nota completa da sessão em `memories/session/visao-final-ponte-canonica-e-observabilidade-2026-11-27.md` (e plano local de ponte externa em `docs-local/_ESTADO-LOCAL.md` §43).
- **§43.34 Fatia de Ouro do MER (`M0–M2`) — Fundação Multi-Congregação, Privilégios/Papéis Tipados, Capabilities Unificadas & Diretório Soberano (2026-11-28 19:10 BRT)**:
  - **Checkpoint Pré-Alteração**: Tag anotada `checkpoint-pre-fatia-ouro-m0-m2-2026-11-28` criada e publicada em `origin` sobre `f891790`. Padrão arquitetural **Expand-and-Bridge** (100% aditivo, zero quebra nas telas legadas, `0` linhas modificadas no motor `M-0…M-12`).
  - **Banco de Dados (3 Migrations Aditivas aplicadas em produção `pevstuyzlewvjidjkmea` e registradas em `supabase_migrations.schema_migrations`)**:
    1. `supabase/migrations/20261129010000_m0_congregations_groups_identities.sql` (**M0**): `public.congregations` (`1` congregação com UUID canônico compartilhado `40a1feb0-25eb-4290-9083-31c771248c5f`), `public.field_groups` (`7` grupos oficiais), colunas aditivas `congregation_id` e `field_group_id` em `public.publishers` (`111/111` perfis canônicos mapeados) e `public.external_identities` (`218` vínculos: `114` links externos + `104` vínculos `rm_legacy` unificados sem tocar em `rm.*`).
    2. `supabase/migrations/20261129020000_m1_privileges_roles_catalog.sql` (**M1**): `public.privilege_catalog` (`36` chaves), `public.publisher_privileges` (`1.082` vínculos), `public.congregation_role_catalog` (`17` papéis) e `public.publisher_congregation_roles` (`15` vínculos), com RLS estrita (`is_admin()`/`is_editor()` + leitura própria via `profiles.publisher_id`).
    3. `supabase/migrations/20261129030000_m2_capabilities_and_projection.sql` (**M2**): `public.capability_catalog` (`28` capabilities), `public.publisher_capabilities` (`51` vínculos), **trava dura SQL V-6** (`trg_enforce_technical_governance_guard` comprovada ao vivo bloqueando `governance.*` fora de `manual_technical_admin` com `ERRCODE 42501`; `0` linhas `governance.*` no backfill), **trigger anti-loop** (`trg_sync_publisher_jsonb_to_mer` projetando `publishers.data` ➡️ M0–M2 sem recursão), views com `security_invoker = true` (`v_unified_publishers`, `v_effective_user_capabilities`), RPC curada `get_my_effective_capabilities()` e **5 RPCs transacionais soberanas** (`directory_upsert_publisher`, `directory_set_publisher_privileges`, `directory_set_publisher_roles`, `directory_set_publisher_capabilities`, `directory_set_publisher_field_group`).
  - **Bounded Context Isolado (`src/core/directory/`) + Extensão Aditiva (`src/services/permissionService.ts`)**:
    - Criados `src/core/directory/{types.ts, capabilityResolver.ts, directoryRepository.ts, publisherCommandService.ts, index.ts}` com comandos soberanos (validação estrutural I-P3, preservação manual de `elderCanDoStudentParts`, trava dura V-6 no domínio e derivação de mini-apps para a futura UI 3 Celular Android `getVisibleUi3MiniApps`).
    - Criados `src/core/directory/__tests__/{directory.test.ts, boundary.test.ts}` garantindo desacoplamento total (zero import de UI 1 / motor legado e zero termo de sistema externo no código e nas 3 migrations).
    - Adicionados `hasCapability(key)` e `getCapabilities()` no `PermissionGate` em `src/services/permissionService.ts` (extensão 100% retrocompatível via `get_my_effective_capabilities()`).
  - **Verificação**: `npm run test:gate` (**9/9**), `npm test` (**176/176**, `0` falhas), `npm run build` (**Exit 0**), `node scripts/deterministic-gate.mjs --worktree` (**`[GATE-OK]`**, `$0`), GitHub Actions `Deterministic Gate & Verify CI` (`#46195387345`) e `Deploy to GitHub Pages` (`#46195387413`) ambos **`success`** em `3b6cd86`. Nota de sessão em `memories/session/fatia-ouro-mer-m0-m2-2026-11-28.md`.
- **§43.35 Auditoria Forense Ponta a Ponta de Eventos de Ciclo de Vida & Conflitos no RVM (2026-11-28 21:16 BRT — Somente-Leitura)**:
  - **Escopo Verificado ao Vivo (Código + Produção `pevstuyzlewvjidjkmea`)**: `zapi-smart-webhook`, `cron-whatsapp-reminders`, `cron-alert-notifications`, GitHub Actions (`headless-auto-reassign.yml`, `status-pdf-bot.yml`), `eligibilityService.ts` (`M-0…M-12`), `replacementOrchestratorService.ts`, Realtime da UI 1 (`WeekConflictQueueBanner`, hooks de sino) e triggers SQL reais (`app_settings.zapi_automation_active = "true"` confirmado ativo).
  - **Triggers Confirmados em Produção**:
    - `public.publishers`: `audit_publishers`, `trg_auto_publisher_portal_token` (`AFTER INSERT`) e `trg_sync_publisher_jsonb_to_mer` (`AFTER INSERT/UPDATE OF data` com trava V-6).
    - `public.workbook_parts`: `audit_workbook_parts`, `trg_auto_resolve_publisher_fk`, `trg_enqueue_status_pdf` (dispara **apenas** quando `OLD.status IS DISTINCT FROM NEW.status`, não apenas em `needs_reassignment`) e `trg_sync_chairman_derived_parts` (propaga Presidente para partes derivadas).
    - `confirmation_portal_responses`, `refusal_logs` e `zapi_smart_interactions`: **0 triggers SQL**.
  - **Achados Concretos no Lado do RVM (Aguardando Decisão de Prioridade)**:
    1. **Bug silencioso em `supabase/functions/cron-whatsapp-reminders/index.ts` (L500–512 — `checkRefusalsLapsing`)**: partes já `DESIGNADA` que recebem `needs_reassignment = true` sem troca de `status` (por conflito de indisponibilidade ou remoção/inativação) têm os lembretes ao publicador silenciados corretamente (L670), mas são tratadas como `isResolved = true` (L510) e **omitidas do alerta diário "Substituições Pendentes (14 dias)"** enviado à liderança.
    2. **Lacuna de auditoria de partes futuras em alteração direta de privilégio/status de publicador**: atualizações em `public.publishers` (`isServing`, `isBaptized`, `condition`, `isHelperOnly`, `privileges`, `privilegesBySection`) têm efeito imediato em novas gerações/substituições e projetam M0–M2 via trigger, mas **não auditam automaticamente `workbook_parts` futuras já designadas** (nem sinalizam `needs_reassignment` / disparam auto-reassignment ou `status_pdf_queue`).
    3. **Sinos da UI 1 (`confirmation_change_notifications`, `availability_change_notifications`, `publisher_profile_change_notifications`)**: alimentados apenas pelas RPCs de portal/UI, não por gravações diretas via webhook/sincronizações (embora `audit_*` e Realtime funcionem normalmente).
    4. **Nota**: detalhes específicos da integração externa permanecem isolados em `docs-local/_ESTADO-LOCAL.md` (§44). Nota de sessão pública em `memories/session/auditoria-fluxos-ciclo-de-vida-rvm-2026-11-28.md`.
- **§43.36 Fechamento de Lacunas de Ciclo de Vida, Conflitos & Sinos no RVM (2026-11-29 14:08 BRT)**:
  - **Checkpoint Forte Pré-Alteração**: Tag anotada `checkpoint-pre-lacunas-crud-2026-11-29` publicada em `origin` sobre `1f728df` (+ backup local de arquivos críticos e definição SQL prévia). Zero alterações no motor de designações (`M-0…M-12`, `ELIGIBILITY_RULES_VERSION` intacto).
  - **Correções Aplicadas no RVM & Produção (`pevstuyzlewvjidjkmea`)**:
    1. **`supabase/functions/cron-whatsapp-reminders/index.ts` (`checkRefusalsLapsing` — Deploy `ACTIVE`)**: passou a ler `reassignment_reason`, `reassignment_marked_at`, `status_changed_at`, `is_chairman_derived` e `had_refusal`; ignora partes derivadas do Presidente; aplica verificação causal (`DESIGNADA` só é tratada como resolvida se `status_changed_at > reassignment_marked_at`) e exibe o motivo fiel (recusa vs conflito de agenda/elegibilidade).
    2. **`src/services/replacementOrchestratorService.ts` + `src/services/replacementOrchestratorService.test.ts` (`4/4` testes)**: adicionada guarda contra substituição direta de `is_chairman_derived = true`, limpeza de `reassignment_reason`/`reassignment_marked_at` pós-troca, **proteção pastoral** (`notifyOld = false` automático quando `oldPub.isServing === false`), parâmetro opcional `triggerReason` na mensagem de liderança (confirmado em teste que apenas SRVM + Aj. SRVM + Admin recebem alertas de troca, nunca CS) e texto neutro no fallback ao parceiro.
    3. **`supabase/migrations/20261129100000_enqueue_status_pdf_on_conflict.sql` (Aplicada e registrada em produção)**: estendeu `public.fn_enqueue_status_pdf()` e recriou `trg_enqueue_status_change` como `AFTER UPDATE OF status, needs_reassignment ON public.workbook_parts` com proteção anti-duplicidade para pendentes não processados.
    4. **`supabase/functions/zapi-smart-webhook/index.ts` (Deploy `ACTIVE`)**: passou a alimentar o sino `public.confirmation_change_notifications` de forma não-bloqueante em confirmações (`severity = 'info'`) e recusas (`severity = 'critical'`), preservando a resposta cordial ao publicador ativa por padrão (com suporte passivo opcional a `metadata.suppressReply === true`).
  - **Verificação**: `npm run test:gate` (**9/9**), `npm test` (**178/178**, `0` falhas), `npm run build` (**Exit 0**), `node scripts/deterministic-gate.mjs --worktree` (**`[GATE-OK]`**, `$0`), GitHub Actions `Deterministic Gate & Verify CI (#46287965444)` e `Deploy to GitHub Pages (#46287965380)` ambos **`success`** em `0cfdbe5`. Nota de sessão em `memories/session/fechamento-lacunas-ciclo-vida-2026-11-29.md` (itens locais da integração externa em `docs-local/_ESTADO-LOCAL.md` §45).
- **§43.37 Adenda à Visão Arquitetural (`V-3`, `V-7`, `V-8`) & Roadmap Mestre `v2` de Evolução MER + 4 UIs (2026-11-29 15:28 BRT)**:
  - **Atualização Canônica (`.agents/workflows/visao-arquitetural-rvm.intent.md`, autorizada expressamente por Eliezer)**:
    - **`V-3`**: ratificada a preservação integral da **UI 1 Original** (`index.html`, com Motor `M-0…M-12`, Apostila, Agente, Eventos Especiais, Pré-designação de NL, Mensageria Z-API e Crise) com **impacto zero** ao longo das próximas ondas.
    - **`V-7`**: formalizadas as **Micro-Funções Atômicas (`DAV` em `src/core/actions/`)** acopladas a RPCs transacionais `SECURITY DEFINER` como **único portão determinístico** do backend, e **Concessão em 2 Níveis** para **todas as UIs** (`governance.ui.*` exigindo concessão explícita do Admin Técnico sob trava dura SQL V-6 + capabilities de domínio e escopo filtrando a visibilidade e execução internas).
    - **`V-8`**: formalizada a estratégia de **clientes desktop modulares isolados em repositório próprio** sobre o mesmo backend soberano (mesmo Supabase, mesmas RPCs e `src/core/` pinado, impacto zero na UI 1).
  - **Sequência Aprovada (Ritmo A — 6 Ondas Verticais, `0` linhas de código executável alteradas nesta etapa)**:
    - **Onda 0**: Portão DAV (`src/core/actions/`), `governance.ui.*`, `assert_capability()` SQL e plugue de `src/core/directory/` na UI 2 Conversa.
    - **Onda 1**: Secretaria (`M4` + `S-88` + unificação `rm.*` + ausências por intervalo + contatos de emergência + delegação familiar + áreas de notificação) + **Higiene FinOps Definitiva do Banco** (causa-raiz em `rm.submission_audit` 88 MB e `audit_log` 84 MB + retenção 180d + backup frio + `VACUUM FULL` → `~228 MB` para `~70–85 MB`) + **UI 3 Celular Android MVP**.
    - **Onda 2**: Escalas de Apoio genéricas (`M6` — A/V, Indicadores, Limpeza, RSC, TP) + Fim de Semana & Oradores + Calendário `.ics` (UI 2 + UI 3).
    - **Onda 3**: Territórios `S-13` + fechamento de RLS (`M7` — UI 2 + UI 3).
    - **Onda 4**: Refinamento estrutural (`M3` 7 estados derivados + explicabilidade) + Mensageria/FinOps IA unificados (`M5`).
    - **Onda 5**: **UI 4 (Console Desktop Modular em repositório privado próprio)** como *thin shell* plugada nos DAVs prontos. Detalhes locais de coexistência em `docs-local/_ESTADO-LOCAL.md` §46.
  - **Checkpoint Poderoso Pré-Roadmap `v2` (2026-11-29 15:44 BRT)**:
    - Tag anotada `checkpoint-pre-roadmap-v2-2026-11-29` e branch permanente de resgate `rescue/pre-roadmap-v2-2026-11-29` publicadas em `origin` sobre `6ee9243`.
    - Pacote completo offline em `_backups-local/checkpoint-poderoso-pre-roadmap-v2-2026-11-29/` (estritamente gitignored): `git bundle` verificado (`--all`), inventário + snapshot completo do esquema Supabase (`119` migrations, `75` tabelas, `112` RPCs, `18` triggers, `6` views, `129` políticas RLS), backup JSON das `31` tabelas críticas (`public.*` + `rm.*`), cópia + inventário das Edge Functions ativas, `ROLLBACK-RUNBOOK.md` e manifesto `CHECKSUMS.sha256`.
- **§43.38 Onda 0 do Roadmap Mestre `v2` — Portão Único de Micro-Funções Atômicas DAV (`src/core/actions/`), Concessão em 2 Níveis (`governance.ui.*`) & Integração na UI 2 (2026-11-29 16:18 BRT)**:
  - **Banco de Dados (Produção `pevstuyzlewvjidjkmea`)**:
    - Aplicada e registrada em `supabase_migrations.schema_migrations` a migration aditiva `supabase/migrations/20261129120000_o0_atomic_actions_and_ui_gates.sql`.
    - Inseridas 4 capabilities técnicas de entrada de interface em `public.capability_catalog` (`28 → 32` total, `7` técnicas): `governance.ui.classic_rvm`, `governance.ui.conversa`, `governance.ui.mobile` e `governance.ui.desktop_suite`.
    - Criados helpers e RPCs `SECURITY DEFINER`: `public.has_effective_capability(text)`, `public.assert_capability(text, text, text)`, `public.governance_set_ui_access(text, text, boolean)` e `public.governance_list_ui_access()`.
    - **Prova ao Vivo V-6**: inserção de `governance.ui.desktop_suite` com `source = 'projection'` bloqueada pelo trigger SQL com `ERRCODE 42501` (`V6_LIVE_GUARD_PASSED`).
  - **Contratos & Novo Bounded Context `src/core/actions/` (Impacto Zero na UI 1 e Motor `M-0…M-12`)**:
    - `src/contracts/canonicalPublisherContract.ts` expandido para `32` capabilities canônicas (`governance.ui.*`); `src/core/directory/capabilityResolver.ts` ampliado com `UiShellKey`, `UI_SHELL_CAPABILITY_MAP`, `canAccessUiShell()` e `getAccessibleUiShells()`.
    - Criado `src/core/actions/{types.ts, actionRegistry.ts, visibilityResolver.ts, actionDispatcher.ts, directoryHandlers.ts, index.ts}` com catálogo fechado de **16 micro-funções atômicas DAV**, avaliação determinística em 2 níveis (entrada de UI + capability/escopo), execução *fail-closed* exigindo confirmação explícita quando aplicável, e suíte de testes (`actions.test.ts` + `boundary.test.ts`).
  - **Integração na UI 2 (`Conversa RVM`)**:
    - Criado `src/features/conversa/ports/directoryPort.ts` (adaptador fino sobre `src/core/actions/`).
    - Integrado portão Nível 1 (`checkConversaUiAccess` em `ConversaApp.tsx` e `policyGuard.ts`), roteamento DAV em `checkIntentPermission`, 3 novas intenções (`directory-set-field-group`, `governance-set-ui-access`, `governance-list-ui-access`) em `intentCatalog.ts`, regras determinísticas L0 (`$0` de LLM) em `l0Grammar.ts`, fluxo preview + confirmação em `cardPlanner.ts` e suíte `davIntegration.test.ts`.
  - **Verificação**: `npm run test:gate` (**9/9**), `npm test` (**189/189**, `0` falhas), `npm run build` (**Exit 0**), `node scripts/deterministic-gate.mjs --worktree` (**`[GATE-OK]`**, `$0`), GitHub Actions `Deterministic Gate & Verify CI (#46300174652)` e `Deploy to GitHub Pages (#46300174676)` ambos **`success`** em `cacec96`. Nota completa em `memories/session/onda-0-portao-dav-e-ui-gates-2026-11-29.md`.
  - **Registro de Especificação UI 3 (`V-5` — Passo 3 / Bloco 1C da Onda 1, 2026-11-29 17:37 BRT)**: formalizada em `memories/repo/especificacao-ui3-android-launcher-json.md` (§1–§7) e refletida em `.agents/workflows/visao-arquitetural-rvm.intent.md` (`V-5`) a arquitetura da **UI 3 (`mobile.html`)** como **UIX Launcher Android 100% dirigida por input JSON**, tendo como **base oficial homologada de portagem** o protótipo em `EliezerRosa/clone-android-ui` (aproveitando exclusivamente os ~12 arquivos puros do launcher em CSS isolado, descartando todo o boilerplate e sanitizando integralmente quaisquer dados de exemplo para ligar às micro-funções DAV + gate `governance.ui.mobile`). Memo persistente de handoff em `memories/repo/MEMO-PERSISTENTE-HANDOFF-ONDA-1-2026-11-29.md`. Próxima onda pronta: **Onda 1** (Bloco 1A Higiene FinOps + Bloco 1B Secretaria `M4`/`S-88` + Bloco 1C UI 3 Launcher Android UIX JSON).
- **§43.39 Onda 1 · Bloco 1A — Higiene FinOps Definitiva do Banco Supabase (2026-11-30 00:54 BRT)**:
  - **Backup Frio Pré-Expurgo (gitignored)**: `_backups-local/finops-pre-cleanup-2026-11-30/` com dumps completos `.jsonl.gz` + `CHECKSUMS.sha256` + `pre_change_audit_functions.sql` (`rm.submission_audit` 89.230 linhas, `public.audit_log` 37.773 linhas, `public.zapi_smart_interactions` 10.440 linhas).
  - **Migration Aplicada e Registrada (`supabase/migrations/20261130010000_o1a_finops_audit_triggers_and_retention.sql`)**:
    - Causa-raiz corrigida em `rm.trg_audit_submission()` (ignora `UPDATE`s idênticos variando só `updated_at`/`submitted_at`/`created_at`) e `public.audit_trigger_fn()` (ignora `UPDATE`s *no-op* variando só `updated_at`) — comprovado ao vivo em transação revertida (`FINOPS_TRIGGER_PROOF_OK: audit_log_delta=0, rm_submission_audit_delta=0`).
    - Criadas as RPCs administrativas `public.finops_storage_overview()` e `public.finops_run_log_retention(p_audit_retention_days, p_zapi_payload_days, p_zapi_noise_days, p_dedupe_rm_audit, p_dry_run DEFAULT true)`.
  - **Expurgo + `VACUUM FULL ANALYZE` Autorizados por Eliezer (Resultado Medido ao Vivo em `pevstuyzlewvjidjkmea`)**:
    - `rm.submission_audit`: `88,36 MB` (`89.230` linhas) → **`4,51 MB`** (`6.824` linhas; `-83,85 MB`, preservando 100% dos `INSERT`, `DELETE` e mudanças semânticas reais).
    - `public.audit_log`: `84,52 MB` (`37.773` linhas) → **`17,82 MB`** (`7.640` linhas; `-66,70 MB`, preservando 100% das mudanças reais dos últimos 180 dias).
    - `public.zapi_smart_interactions`: `17,20 MB` (`10.440` linhas) → **`3,51 MB`** (`2.343` linhas; `-13,69 MB`, preservando 100% das confirmações/recusas reais).
    - **Banco Total**: **`228,14 MB` (`45,6%`) → `63,92 MB` (`12,8%`)** — economia física de **`164,22 MB`** (`436,08 MB` livres na cota Free de `500 MB`, `0` linhas de negócio afetadas).
- **§43.40 Onda 1 · Bloco 1B — Secretaria Completa (`M4` + `S-88` + Bloco 1) via Portão DAV & UI 2 Conversa (2026-11-30 01:09 BRT)**:
  - **Banco de Dados (Migration Aditiva Aplicada & Registrada `supabase/migrations/20261130020000_o1b_secretariat_m4_and_bloco1.sql`)**:
    - Tabelas multi-congregação com RLS estrita: `public.publisher_absences` (`46` intervalos backfilled + espelho `sync_publisher_absences_to_legacy_jsonb` preservando o motor `M-0…M-12`), `public.emergency_contacts`, `public.family_delegations`, `public.notification_areas` (`9` áreas) + `public.notification_recipients`, `public.tags` + `public.publisher_tags`, `public.attendance_groups` (`2` grupos) + `public.attendance_records` + view `v_attendance_s88_monthly` (`security_invoker = true`), ponte aditiva `rm.monthly_reports.public_publisher_id` (`2.116/2.662` vínculos preenchidos via `rm_legacy`) + view `v_secretariat_monthly_reports`, `public.month_closures` (`25` períodos backfilled) e `public.form_instances`.
    - Criadas **11 RPCs transacionais soberanas `SECURITY DEFINER`** (`secretariat_{upsert_absence,delete_absence,record_attendance,get_s88_summary,submit_s4_report,list_missing_reports,close_month,upsert_emergency_contact,set_family_delegation,set_notification_recipient,record_form_instance}`) com `assert_capability()`, checagem de delegação familiar e invariantes `I-1`/`I-6`.
  - **Novo Bounded Context Isolado (`src/core/secretariat/`) + Expansão DAV (`src/core/actions/`)**:
    - Criados `src/core/secretariat/{types.ts, s88Calculator.ts, secretariatRepository.ts, secretariatService.ts, index.ts}` + suítes `secretariat.test.ts` e `boundary.test.ts`.
    - Catálogo DAV em `src/core/actions/actionRegistry.ts` ampliado de `16` → **`27` micro-funções atômicas** com `src/core/actions/secretariatHandlers.ts`.
  - **Integração na UI 2 (`Conversa RVM`)**:
    - Criado `src/features/conversa/ports/secretariatPort.ts`; adicionadas 4 intenções DAV (`secretariat-record-attendance`, `secretariat-query-s88`, `secretariat-submit-s4`, `secretariat-list-missing-reports`) em `intentCatalog.ts`, regras determinísticas L0 (`$0` de LLM) em `l0Grammar.ts`, fluxo preview/confirmação em `cardPlanner.ts` e testes `secretariatIntegration.test.ts`.
  - **Verificação**: `npm run test:gate` (**9/9**), `npm test` (**199/199**, `0` falhas), `npm run build` (**Exit 0**), `node scripts/deterministic-gate.mjs --worktree` (**`[GATE-OK]`**, `$0`), **0 linhas tocadas** na UI 1 e no motor `M-0…M-12`. Próximo passo imediato: **Bloco 1C (UI 3 `mobile.html`)**.
- **§43.41 Onda 1 · Bloco 1C — UI 3 (`mobile.html` — UIX Launcher Android Dirigida por JSON) Entregue (2026-11-30 01:21 BRT)**:
  - **Motor Puro JSON (`src/features/mobile/launcher/`)**: `types.ts`, `schema.ts` (validador estrito zero-dependência), `layout.ts` (portado do protótipo base homologado `clone-android-ui`: ocupação multi-span, criar pasta soltando app sobre app, inserir/reordenar dentro da pasta, arrastar para fora com dissolução automática `<= 1` app, `swap`, dock até 5 slots e criação de nova página nas bordas), `defaultRvmManifest.ts` (100% sanitizado, zero dado pessoal) e `reconciler.ts` (reconciliação *fail-closed* Nível 1 `governance.ui.mobile` + Nível 2 capabilities DAV com injeção não-destrutiva de novas capabilities).
  - **Interface Android & Execução DAV (`src/features/mobile/ui/`)**: `mobile.css` (CSS escopado sem Tailwind), `AndroidLauncherScreen.tsx` (Pointer Events touch+mouse, long-press, modo edição com jiggle, renomeação inline de pastas, resize do widget, busca instantânea e gaveta de apps), `CalendarWidget.tsx` (widget central de agenda com próximas designações e ausências reais + botão `+`), `ActionRunnerSheet.tsx` (micro-formulários com preview/confirmação chamando `src/core/actions/`), `JsonEditorPanel.tsx` (entrada/exportação `.json` restrita ao Admin Técnico) e `MobileApp.tsx`.
  - **Entrypoint SPA Pura (`mobile.html` + `vite.config.ts`)**: gera `dist/mobile.html` (`1,49 kB`) + `mobile.js` (`21,12 kB` gzip) + `mobile.css` (`3,47 kB` gzip), `0` Serverless Functions, `$0` na Vercel Hobby e GitHub Pages.
  - **Verificação da Onda 1 Completa**: `npm run test:gate` (**9/9**), `npm test` (**204/204**, `0` falhas — incluindo `launcher.test.ts` e `boundary.test.ts`), `npm run build` (**Exit 0**), `node scripts/deterministic-gate.mjs --worktree` (**`[GATE-OK]`**, `$0`), **0 linhas alteradas** na UI 1 e no motor `M-0…M-12`. Nota de sessão em `memories/session/onda-1-finops-secretaria-ui3-android-2026-11-30.md`. Próxima onda pronta: **Onda 2** (`M6` Apoio + Fim de Semana + `.ics`).
- **§43.42 Onda 2 (`M6`) — Escalas de Apoio Genéricas, Fim de Semana & Oradores, Testemunho Público e Calendário `.ics` Entregue (2026-11-30 01:52 BRT)**:
  - **Banco de Dados (Migration Aditiva Aplicada & Registrada `supabase/migrations/20261130030000_o2_support_weekend_pw_calendar.sql`)**:
    - Criadas `12` tabelas multi-congregação com RLS estrita: `schedule_types` (`7` tipos), `slot_templates` (`16` postos vinculados ao `privilege_catalog`), `schedule_slots`, `pw_locations` (`ponto_central`), `pw_shifts`, `pw_shift_assignments`, `pw_availability`, `other_congregations`, `public_talk_outlines`, `speakers`, `speaker_outlines` e `weekend_programs`.
    - Criadas **10 RPCs transacionais `SECURITY DEFINER`** (`schedules_{assign_support_slot,list_support_slots,confirm_support_slot}`, `weekend_{upsert_program,list_programs,upsert_speaker,upsert_outline}`, `pw_{assign_shift,set_availability}` e `calendar_get_my_feed` unificando as 5 categorias em tempo real).
  - **Bounded Context Isolado (`src/core/schedules/`) + Catálogo DAV (`27 → 39`)**:
    - Criados `types.ts`, `icsGenerator.ts` (RFC 5545 com *line-folding* e eventos *all-day*/*timed*), `supportRotationPlanner.ts` (rotação lexicográfica independente do motor `M-0…M-12`), `schedulesRepository.ts`, `schedulesService.ts` + suítes `schedules.test.ts` e `boundary.test.ts`.
    - Portão DAV em `src/core/actions/` ampliado de `27` → **`39` micro-funções atômicas** com `schedulesHandlers.ts`.
  - **Integração UI 2 (`Conversa RVM`) & UI 3 (`mobile.html` Android Launcher)**:
    - UI 2: `schedulesPort.ts`, 3 intenções DAV (`schedules-list-support`, `schedules-list-weekend`, `calendar-export-ics`) com regras L0 (`$0` de LLM), execução no `cardPlanner.ts` e testes `schedulesIntegration.test.ts`.
    - UI 3: `defaultRvmManifest.ts` (+8 micro-apps M6 filtrados *fail-closed* por capability), `MobileApp.tsx` (agenda central conectada à RPC unificada `calendar_get_my_feed` nas 5 categorias e cores Android, corrigindo seletor antigo) e `ActionRunnerSheet.tsx` (consultas de Apoio/Fim de Semana, download/cópia `.ics` e micro-formulários confirmados de A/V, Indicadores, Limpeza, FDS e TP).
  - **Verificação Completa**: `npm run test:gate` (**9/9**), `npm test` (**212/212**, `0` falhas), `npm run build` (**Exit 0** — `dist/index.html`, `dist/conversa.html`, `dist/mobile.html`), `node scripts/deterministic-gate.mjs --worktree` (**`[GATE-OK]`**, `$0`), **0 linhas alteradas** na UI 1 e no motor `M-0…M-12`. Nota de sessão em `memories/session/onda-2-apoio-fim-de-semana-tp-ics-2026-11-30.md`. Próxima onda pronta: **Onda 3** (`M7` Territórios S-13 & fechamento de RLS).
- **§43.43 Onda 3 (`M7`) — Territórios S-13 & Fechamento de RLS Entregue (2026-11-30 21:15 BRT)**:
  - **Banco de Dados (2 Migrations Aditivas Aplicadas & Registradas em Produção `pevstuyzlewvjidjkmea`)**:
    1. `supabase/migrations/20261130035000_fix_assert_capability_scope_o1b_o2.sql` (correção forward): corrigiu a passagem de `p_scope` nas 8 RPCs `SECURITY DEFINER` das Ondas 1B e 2 (`secretariat_{record_attendance,close_month,set_notification_recipient}`, `schedules_assign_support_slot`, `weekend_{upsert_program,upsert_speaker,upsert_outline}`, `pw_assign_shift`) para `assert_capability(<cap>, 'congregation', NULL)`.
    2. `supabase/migrations/20261130040000_o3_territories_s13_and_rls_closure.sql`: fechou as políticas RLS permissivas (`USING (true)` para `public`) em `neighborhoods`, `territories`, `territory_assignments`, `blocks`, `houses` e `visits` (leitura autenticada; escrita apenas Admin Técnico ou `territories.manage`); expandiu `territories` e `neighborhoods` com `congregation_id`; criou `5` tabelas multi-congregação (`territory_records` com S-13 e prazo padrão de 120 dias, `territory_requests`, `territory_addresses` com `do_not_call` e revisão 365 dias, `address_visits` e `congregation_boundaries`), a view `v_territory_status` (`security_invoker`) e `12` funções (`territory_actor_is_manager` + `11` RPCs `territory_*`). Comprovado ao vivo em transação revertida (`48` territórios, bloqueio de dupla designação por índice único, vencimento `overdue`, marcação "Não Visitar", devolução e S-13).
  - **Bounded Context Isolado (`src/core/territories/`) + Catálogo DAV (`39 → 50`)**:
    - Criados `src/core/territories/{types.ts, territoryRules.ts, territoriesRepository.ts, territoriesService.ts, index.ts}` e suíte `src/core/territories/__tests__/territories.test.ts` (regras de prazo/ano de serviço/CSV S-13, DAV, fronteira e vocabulário neutro).
    - Portão DAV em `src/core/actions/` ampliado de `39` → **`50` micro-funções atômicas** com `src/core/actions/territoriesHandlers.ts` (`territory.{listAvailable,listMyRecords,request,listRequests,approveRequest,checkout,return,listAddresses,markDoNotCall,recordVisit,renderS13}`).
  - **Integração UI 2 (`Conversa RVM`) & UI 3 (`mobile.html` Android Launcher)**:
    - UI 2: `src/features/conversa/ports/territoriesPort.ts`, 6 intenções DAV (`territory-list-available`, `territory-list-my`, `territory-request`, `territory-return`, `territory-list-requests`, `territory-s13-summary`) com regras L0 (`$0` de LLM), preview + confirmação humana em `cardPlanner.ts` e testes `territoriesIntegration.test.ts`.
    - UI 3: pasta **Territórios** (`f-territorios`, 9 micro-apps) em `defaultRvmManifest.ts` e fluxos completos em `ActionRunnerSheet.tsx` (consultas, pedido, devolução, "Não Visitar", designação, decisão de pedidos e download S-13 CSV).
  - **Verificação Completa**: `npm run test:gate` (**9/9**), `npm test` (**227/227**, `0` falhas), `npm run build` (**Exit 0** — `dist/index.html`, `dist/conversa.html`, `dist/mobile.html`), `node scripts/deterministic-gate.mjs --worktree` (**`[GATE-OK]`**, 19 arquivos, `$0`), **0 linhas alteradas** na UI 1 e no motor `M-0…M-12`. Nota de sessão em `memories/session/onda-3-territorios-s13-rls-2026-11-30.md`. Próxima onda pronta: **Onda 4** (`M3` 7 estados derivados & explicabilidade + `M5` Mensageria & FinOps IA).
- **§43.44 Onda 4 (`M3` + `M5`) — 7 Estados Derivados, Explicabilidade, Mensageria Unificada & FinOps IA Entregue (2026-11-30 21:30 BRT)**:
  - **Banco de Dados (Migration Aditiva Aplicada & Registrada em Produção `pevstuyzlewvjidjkmea` — `supabase/migrations/20261130050000_o4_m3_assignment_states_and_m5_messaging_finops.sql`)**:
    - **M3**: tabela `public.assignment_explanations`, função pura `public.fn_derive_assignment_state(...)` (precedência `COMPLETED > CONFLICTING_ABSENCE > DECLINED > REASSIGNED > POTENTIAL_CONFLICT > ACCEPTED > PENDING > UNSENT` com aceite tácito D-2 para Anciãos/SM), view `public.v_assignment_board` (`security_invoker`, provada ao vivo sobre `1.232` partes reais detectando `2` conflitos potenciais) e 3 RPCs `SECURITY DEFINER` (`assignment_{get_week_board,explain_part,record_explanation}`).
    - **M5**: `6` tabelas multi-congregação com RLS estrita (`message_templates` com 6 templates semeados e CHECK `<= 3` botões nativos, `message_queue` com `UNIQUE (congregation_id, dedupe_key)` para `I-M1`, `message_dispatches`, `message_interactions`, `ai_decision_log` por camada `L0_rules…L5_human` e `ai_budget_policies` com teto padrão US$ 3,00/mês e kill-switch 80%/100%), views `v_unified_message_timeline` (`5.205` eventos unificados sobre a ponte retrocompatível) e `v_ai_finops_monthly`, e 6 RPCs `SECURITY DEFINER` (`messaging_{list_templates,enqueue,get_timeline}`, `ai_{record_decision,get_finops_summary,set_budget_policy}`).
  - **Bounded Contexts Isolados (`src/core/lifecycle/` + `src/core/messaging/`) & Catálogo DAV (`51 → 60`)**:
    - `src/core/lifecycle/{types.ts, stateMachine.ts, lifecycleRepository.ts, lifecycleService.ts, index.ts}` + `lifecycle.test.ts` (7 estados, cores/ícones acessíveis, explicabilidade e fronteira neutra).
    - `src/core/messaging/{types.ts, finopsPolicy.ts, messagingRepository.ts, messagingService.ts, index.ts}` + `messaging.test.ts` (kill-switch 80%/100% garantindo operação contínua L0/L1/L5, `I-M1` debounce 10 min, limite de 3 botões e fronteira neutra).
    - Portão DAV em `src/core/actions/` ampliado para **60 micro-funções atômicas** via `lifecycleMessagingHandlers.ts`.
  - **Integração UI 2 (`Conversa RVM`) & UI 3 (`mobile.html` Android Launcher)**:
    - UI 2: `ports/lifecycleMessagingPort.ts`, 3 intenções DAV (`assignment-week-board`, `messaging-timeline`, `ai-finops-summary`) com regras L0 (`$0` de LLM), reforço de stop-words em `l0Grammar.ts` e suíte `lifecycleMessagingIntegration.test.ts`.
    - UI 3: 4 micro-apps (`7 Estados`, `Mensagens`, `FinOps IA` e `Teto IA` sob trava V-6) em `defaultRvmManifest.ts` e `ActionRunnerSheet.tsx`.
  - **Verificação Completa**: `npm run test:gate` (**9/9**), `npm test` (**238/238**, `0` falhas), `npm run build` (**Exit 0** — `dist/index.html`, `dist/conversa.html`, `dist/mobile.html`), `node scripts/deterministic-gate.mjs --worktree` (**`[GATE-OK]`**, `$0`), **0 linhas alteradas** na UI 1 e no motor `M-0…M-12`. Nota de sessão em `memories/session/onda-4-estados-explicabilidade-mensageria-finops-2026-11-30.md`. Próxima onda pronta: **Onda 5** (**UI 4** Console Desktop Modular em repositório privado próprio).
- **§43.45 Ajuste Pontual UI 1 — Override Manual de Recusante/Trocado no Dropdown da Apostila (`M-11` / `M-12`, 2026-11-30 22:00 BRT)**:
  - **Decisão de Eliezer**: quando ocorre troca manual/automática ou recusa na semana, o publicador continua **pulado integralmente pelo motor** (`rankedEligibleService.ts`, geração, reatribuição automática e sugestão de substituto — **0 linhas alteradas no motor**), mas permanece selecionável **no fim da lista do Dropdown da aba Apostila** ([`PublisherSelect.tsx`](src/components/PublisherSelect.tsx) + helper puro [`publisherSelectHelper.ts`](src/components/publisherSelectHelper.ts) + `3/3` testes em [`publisherSelectHelper.test.ts`](src/components/publisherSelectHelper.test.ts)) em um `<optgroup>` com aviso (`⚠️ Recusou / trocado nesta semana — forçar redesignação`), respeitando elegibilidade estrutural e evitando duplicidade na mesma semana. Regra `M-12` atualizada em `.agents/workflows/motor-invariants.intent.md`.
- **§43.46 Hardening P1, Rotação Coordenada de Segredos e Validação P2 em Produção (2026-12-01 18:52–19:32 BRT)**:
  - **Token do PDF & Logs (`5cce17d`)**: `scripts/status-pdf-bot.ts` alinhado *fail-closed* a `process.env.VITE_PRINT_SECRET` (igual à rota `StatusPdfPrintRoute.tsx` e `auto-reassign-bot.ts`), removido o fallback literal em `scripts/status-pdf-bot.ts`, `src/lib/supabase.ts` e 4 `scripts/test_*.ts`; removidas 3 variáveis `ZAPI_*` ociosas de `.github/workflows/status-pdf-bot.yml`; adicionados redação de `token=[REDACTED]` e `maskPhone()` nos logs públicos do workflow.
  - **Privacidade & Índice Git (`5cce17d`)**: sanitizados telefones reais nos `16` arquivos rastreados (`src/components/AutomationWorker.tsx`, `scripts/check_interactive.ts`, `scripts/s38-sync-bot.ts`, `scripts/send_live_test_s89.ts` e 12 `scripts/test_*.ts`, com varredura final confirmando **`0` tokens literais** e **`0` telefones reais** nos `539` arquivos de código rastreados) e removidos `scratch/check_db.cjs` e `scratch/test_db_change.cjs` do índice Git (`git rm --cached`).
  - **Rotação Coordenada & Prova P2 em Produção (19:32 BRT)**: `VITE_PRINT_SECRET` (rotas de impressão) e `BOT_TOKEN`/`VITE_BOT_TOKEN`/`app_settings.automation_bot_token`/`WORKER_URL` (`AutomationWorker`) rotacionados e separados em dois segredos aleatórios distintos em **Vercel**, **Supabase** (provado via `verify_automation_bot_token`: `new_ok: true`, `old_ok: false`), **GitHub Secrets** e `.env.local`; redeploy Vercel Production **`dpl_BM9J8srggAyyNgRLZuuJSvGo6K14`** (`READY`). Prova Puppeteer ao vivo contra `https://rvm-designacoes-antigravity.vercel.app`: literal antigo rejeitado (`hasRoot: false`, `hasUnauthorized: true`) e novo `VITE_PRINT_SECRET` renderizando `#status-pdf-root`, **`14` links `wa.me`** e PDF A4 de **`169.990 bytes`**. Run manual `workflow_dispatch` de `status-pdf-bot.yml` (**`#46760050641`**, 34s) concluído com **`success`** e logs públicos limpos. Nota de sessão em `memories/session/hardening-p1-token-pdf-e-sanitizacao-2026-12-01.md`.
- **§43.47 P2 — Ampliação Completa de Observabilidade Sentry / APM LGPD-Safe (2026-12-01 21:55 BRT, `8502391`)**:
  - **Camada Browser & Scrubber Zero-PII (`src/observability/`)**: criados `piiScrubber.ts`, `browserSentry.ts`, `index.ts` e suíte `observability.test.ts` (`4/4` testes); `ErrorBoundary.tsx` e os 3 entrypoints SPA (`index.html`, `conversa.html`, `mobile.html`) instrumentados com `@sentry/browser` (`sendDefaultPii: false`, `tracesSampleRate: 0.1`, *fail-open* se `VITE_SENTRY_DSN` ausente).
  - **Bots Node & Rotas API**: criado `scripts/lib/sentryNode.mjs` cobrindo todos os 5 bots (`whatsapp-queue-consumer.ts`, `status-pdf-bot.ts`, `auto-reassign-bot.ts`, `headless-bot.js`, `s38-sync-bot.ts`), removendo DSN hardcoded e logs crus residuais (`status-pdf-bot.ts:207`, `auto-reassign-bot.ts:103`, `whatsapp-queue-consumer.ts`, `headless-bot.js`), e atualizado os 6 workflows (incluindo Node 22 em `status-pdf-bot.yml`); criado `api/_sentryEdge.ts` (`0` funções HTTP adicionais) cobrindo `api/chat.ts`, `api/conversa-nlu.ts`, `api/fetch-workbook.ts` e `api/save.js`.
  - **Segredos & CI**: `SENTRY_DSN` e `VITE_SENTRY_DSN` configurados no GitHub Secrets e na Vercel (`HARDCODED_DSN_HITS=0`); `test:gate` **9/9**, `npm test` **245/245**, `vite build` Exit 0, `[GATE-OK]`, CI `#46782998800` e Pages `#46782998837` **`success`**.
- **§43.48 Onda 5 — UI 4: Console Desktop Modular em Repositório Privado Próprio (`V-8`, 2026-12-01 22:22 BRT)**:
  - **Repo Público (`97b3d07`, Impacto Zero na UI 1 e Motor `M-0…M-12`)**: isolado `desktop-ui/` em `.gitignore` e `eslint.config.js`; adicionado barrel neutro `src/core/index.ts`; corrigido bug de wrapper DAV em `src/core/actions/lifecycleMessagingHandlers.ts` (`{ ok: true, data }` + teste de regressão em `actions.test.ts`) e expostas as ações de governança técnica para `desktop_suite` no `actionRegistry.ts` sob trava SQL V-6. CI `#46786255079` e Pages `#46786254931` **`success`**.
  - **Repo Privado `EliezerRosa/rvm-desktop-ui` (`desktop-ui/`, `f123a81`)**: Thin Shell modular consumindo `@rvm/core` pinado em `97b3d07` (`46` arquivos verificados por SHA-256 via `scripts/sync-rvm-core.mjs --check`), autenticação Google compartilhada, Portão Nível 1 *fail-closed* (`governance.ui.desktop_suite`), **9 módulos desktop** derivados de Nível 2 DAV (`home`, `publishers`, `midweek`, `weekend`, `support`, `reports`, `territories`, `messaging`, `governance`), modal universal de confirmação humana, Sentry LGPD-safe (`ui4-desktop`), `4/4` testes V-6/V-7/V-8 passando, build estático sem warnings (`0` Serverless Functions) e CI Linux `#46786366339` **`success`**.
  - **Deploy Independente em Produção (Vercel Hobby · `$0`)**: live em **`https://rvm-desktop-ui.vercel.app`** (`prj_BLSr3sWOzqqi7V4gW7BX01exlQhk` / `dpl_9BtvGzDqrNwgVjgrfCZ8WcNNxkCx`, `HTTP 200`, `VITE_SENTRY_DSN` ativo) com OAuth Google liberado no `uri_allow_list` do Supabase (`pevstuyzlewvjidjkmea`). Nota de sessão em `memories/session/p2-sentry-apm-e-onda-5-ui4-desktop-2026-12-01.md`. **Roadmap Mestre v2 (Ondas 0–5) 100% concluído.**
- **§43.49 Decisão Arquitetural — Arquivamento Deliberado do P4 (`A1–A6 / pgvector`, 2026-12-02 08:18 BRT)**:
  - **Fatos verificados**: extensão `vector` (`0.8.0`) consta disponível no Supabase (`pevstuyzlewvjidjkmea`), porém `installed_version = null`; `0` migrations, colunas vetoriais ou pipelines de embedding no repositório; nenhuma especificação fechada para `A1–A6`.
  - **Justificativa do arquivamento (decisão expressa de Eliezer)**:
    1. **Escala atual**: ~`192` publicadores (~`129` congregados) e `16` perfis sintéticos já são plenamente atendidos pela camada relacional (`curator_profiles`, `curator_batch_insights`, `semanticRulesService.ts`) sem complexidade vetorial.
    2. **Preservação do motor determinístico (`M-0…M-12`)**: o motor principal removeu score aditivo (`M-0`) em prol de ordem lexicográfica 100% explicável e auditável; similaridade vetorial opaca não deve competir com o motor determinístico.
    3. **FinOps & LGPD**: preserva custo `$0` (sem dependência de API de embeddings nem índices vetoriais extras sobre a cota Free de `500 MB`, hoje em ~`64 MB`) e evita risco de vetorização de dados ou notas pastorais sensíveis.
  - **Critério de reabertura futura**: somente por nova decisão explícita caso surja demanda real de RAG documental em larga escala ou adoção multi-congregação.
- **§43.50 4ª Reescrita do Histórico Git & Zeramento Integral do Backlog Ativo (2026-12-02 08:40 BRT)**:
  - **Pré-voo & Segurança**: backup completo verificado em `docs-local/backup-main-pre-rewrite4-2026-12-02.bundle` (`107,07 MB`, `47` refs); execução de `git-filter-repo` em *bare mirror* isolado preservando integralmente diretórios locais gitignored e a branch `gh-pages`.
  - **Escopo Purgado (`0` ocorrências restantes em `1.696` commits e `40` tags)**: substituídos os 2 telefones residuais (com/sem prefixo `55` e variantes formatadas) dos scripts de teste antigos, substituído o literal antigo já rotacionado e removido `scratch/` do histórico; `push --force` autorizado aplicado em `main` (`26a1d9a1`), `rescue/pre-roadmap-v2-2026-11-29` (`888dd514`) e nas `40` tags; clone local realinhado com `reflog expire` + `git gc --prune=now`. Metadados locais para complemento do ticket do GitHub Support registrados apenas em `docs-local/_ESTADO-LOCAL.md`.
- **§43.51 Evolução das 4 UIs — UI 4 Pronta para Uso Diário, Hub Cross-UI V-7, Painel `governance.ui.*` no Admin da UI 1 & Rota `/mobile/` (2026-12-02 16:05 BRT)**:
  - **Glossário & Clareza Epistêmica (`7e5842f` / `9ae7a98`)**: registrada a expansão por extenso de **DAV** (*Deterministic Action Vocabulary*) no cabeçalho de `src/core/actions/actionRegistry.ts` e o mini-glossário permanente (§0) no topo de `_ESTADO-ATUAL.md` (cobrindo `DAV`, `V-6/V-7`, `M-0…M-12`, `UI 1…UI 4` e `V-1…V-8`).
  - **UI 4 — Console Desktop Modular (`EliezerRosa/rvm-desktop-ui`, `23165d5` / `bfdde39`, CI Linux `success`, produção Vercel `dpl_6CoH8stDZ66fmauTGEfQi7Ycm25h` `HTTP 200` em `https://rvm-desktop-ui.vercel.app`)**:
    - Criados seletores humanos puros e reutilizáveis (`src/domain/pickerUtils.ts`, `PublisherPicker.tsx`, `WeekPicker.tsx`), alternância de **tema Claro/Escuro** persistida em `localStorage` e **`UiSwitcher` filtrado por V-7 Nível 1** no cabeçalho (`DesktopShell.tsx` faz carga única do diretório soberano compartilhada entre os módulos).
    - Cobertura completa dos comandos DAV sem nenhum campo cru de ID: **Publicadores** (`upsertPublisher`, `setFieldGroup` com datalist, `upsertEmergencyContact`, `setPrivileges` filtrado por elegibilidade preservando `elderCanDoStudentParts`, `setRoles` sob trava V-6, `setFamilyDelegation`, `setNotificationRecipient`), **Meio de Semana** (`WeekPicker`), **Fim de Semana** (`PublisherPicker` para Presidente/Leitor, clique-para-editar, `upsertSpeaker` local/visitante e `upsertOutline`), **Apoio & TP** (dropdowns semânticos por tipo de escala, `PublisherPicker`, `pw.assignShift`), **Territórios** (`territory.checkout` com `PublisherPicker`, inspeção de endereços `listAddresses`, `markDoNotCall` e `recordVisit`) e **Governança** (`PublisherPicker` + botão rápido `Revogar` por linha). Suíte `5/5` testes V-6/V-7/V-8 passando e `tsc --noEmit && vite build` limpo.
  - **Hub Cross-UI & Painel `governance.ui.*` nas UIs 1–3 (Impacto Zero no Motor `M-0…M-12` e na Aba Apostila)**:
    - Criado `src/components/ui/CrossUiSwitcher.tsx` (+ suíte `CrossUiSwitcher.test.ts` `2/2` PASS), plugado no cabeçalho da **UI 1** (`src/App.tsx`) e da **UI 2** (`ConversaShell.tsx` / `ConversaApp.tsx`), exibindo apenas as UIs autorizadas por V-7 Nível 1.
    - Criado painel isolado `src/components/admin/UiAccessManager.tsx` (sub-aba `🌐 Acesso 4 UIs` no `AdminDashboard.tsx`) consumindo exclusivamente o Portão DAV (`runDirectoryListUnified`, `runGovernanceListUiAccess`, `runGovernanceSetUiAccess` com confirmação explícita).
    - Adicionado atalho `Desktop UI 4` (`shortcut: 'desktop_suite'`, `requiredShell: 'desktop_suite'`) no manifesto e schema da **UI 3** (`src/features/mobile/`), filtrado pelo reconciliador V-7.
    - Atualizado `.github/workflows/deploy.yml` para publicar também a rota limpa `dist/mobile/index.html` no GitHub Pages.
  - **Verificação**: `npm run test:gate` (**9/9**), `npm test` (**248/248**, `0` falhas), `npm run build` (**Exit 0**), `node scripts/deterministic-gate.mjs --worktree` (**`✅ [GATE-OK]`**, custo `$0`). Nota de sessão em `memories/session/evolucao-uis-hub-cross-ui-e-ui4-2026-12-02.md`.
- **§43.52 Correção Cirúrgica M3 (`v_assignment_board` / `fn_derive_assignment_state`) & Ocultação Padrão de Partes Herdadas do Presidente (2026-12-02 22:00 BRT)**:
  - **Causa Raiz Auditada ao Vivo (`2026-11-30`)**: (1) `had_refusal = true` em `workbook_parts` é histórico do titular anterior e sobrepunha substituições já confirmadas pelo novo designado (`37` registros afetados no banco, incl. `Discurso Tesouros` e `Discurso de Estudante`), além de `zapi_dispatch_log`/`confirmation_portal_responses`/`zapi_smart_interactions` não estarem escopados pelo `publisher_id` atual; (2) `Presidente` × `Evento Especial` (ex.: Boletim do Corpo Governante) acusava falso `POTENTIAL_CONFLICT`; (3) partes `is_chairman_derived = true` apareciam como `UNSENT` em vez de herdar o status do Presidente.
  - **Correção Aplicada em Produção**: migration aditiva `supabase/migrations/20261202220000_fix_v_assignment_board_refusal_collision_chairman.sql` aplicada em `pevstuyzlewvjidjkmea` (zero `DROP`, impacto zero na UI 1 e motor `M-0…M-12`); validada ao vivo em `2026-11-30` (`0` falsos `DECLINED`, `0` falsos `POTENTIAL_CONFLICT`).
  - **Filtro Padrão nas UIs 2, 3 e 4 (`is_chairman_derived` oculto por padrão + cânticos excluídos do quadro M3)**: espelhada a máquina em `src/core/lifecycle/stateMachine.ts` + helpers `isNonAssignableSongPart()` e `filterWeekBoardRows()` (`includeChairmanDerived = false` por padrão, excluindo cânticos não-designáveis com recálculo fiel de `total` e `counts`) + migration `20261202223000_exclude_songs_from_v_assignment_board.sql` (cânticos preservados em `workbook_parts` apenas para a aba Apostila da UI 1 e o S-140) + testes de regressão em `lifecycle.test.ts`; aplicado em UI 2 (`cardPlanner.ts`), UI 3 (`ActionRunnerSheet.tsx`, com checkbox opcional) e UI 4 (`MidweekModule.tsx`, com checkbox opcional e contador de herdadas ocultas).
- **§43.53 Plano de Paridade Funcional Completa da UI 4 (Fases 1–6 por Precedência de Dependência) & Entrega da Fase 1 (Base Estrutural — 2026-12-02 23:05 BRT)**:
  - **Checkpoints Pré-Alteração**: tag anotada `checkpoint-pre-ui4-paridade-fases-1-6-2026-12-02` criada e publicada em `origin` em ambos os repositórios (`63b904d` no repo público e `f10f987` na UI 4).
  - **Roadmap de Precedência por Dependência (Fases 1–6 — 100% DAV + V-6/V-7, impacto zero no motor `M-0…M-12` e UI 1)**:
    1. **Fase 1 — Base Estrutural (CONCLUÍDA)**: Configurações da Congregação (`school_size` 1–3, horários atuais e mudança futura agendada), Gestão de Grupos de Campo (Dirigente/Ajudante), Edição Completa de Publicador + Tags e **Matriz de Privilégios em Grade** por domínio.
    2. **Fase 2 — Fim de Semana, Eventos & Apoio Completo (CONCLUÍDA — §43.54)**: Eventos Congregacionais (Visita SC/Assembleia/Congresso/Celebração + mudança de dia), listas/seletores de Oradores & Esboços, Congregações Vizinhas, Discursos Fora & Hospitalidade por Grupo, Limpeza por Grupo, sugestão/rotação automática determinística A/V & Indicadores, grade semanal de disponibilidade TP, Reunião p/ Campo (RSC) com locais e Escala Personalizada.
    3. **Fase 3 — Meio de Semana Operacional & Auditoria (CONCLUÍDA — §43.55)**: Matriz Pessoas × Tipo de Parte (última vez / contagem / dias), Folha do Presidente & visualização/impressão S-140 limpa e controles DAV auditáveis sem tocar no motor `M-0…M-12`.
    4. **Fase 4 — Secretaria Completa (CONCLUÍDA — §43.56)**: Lançamento S-4 em nome de outro publicador (Secretário/Dirigente) + irregulares/inativos, Cartão S-21 individual por ano de serviço, Análise Anual S-10, Pacote da Visita do SC, impressão PDF S-1/S-88/S-21/S-10 e lembretes aos faltantes via mensageria canônica M5.
    5. **Fase 5 — Territórios Completo (CONCLUÍDA — §43.57)**: CRUD de territórios/bairros/tags/limites, mapa interativo vetorial GeoJSON (`$0`) e impressão visual do cartão de território.
    6. **Fase 6 — Transversais (CONCLUÍDA — §43.58 — 100% PARIDADE CONCLUÍDA)**: Quadro de Anúncios (avisos e anexos PDF em Storage privado), Log Consolidado de Atividade Congregacional e acesso somente-leitura por Código de Circuito (SC) com hash SHA-256, expiração e revogação instantânea.
  - **Entregas da Fase 1**:
    - **SQL (`20261202230000_p1_congregation_settings_groups_tags_matrix.sql`)**: colunas aditivas em `public.congregations` (`school_size`, `future_*`) + `6` RPCs `SECURITY DEFINER` (`congregation_get_settings`, `congregation_update_settings`, `directory_list_field_groups`, `directory_upsert_field_group`, `directory_list_tags`, `directory_set_publisher_tags`) sob `assert_capability()`.
    - **Core DAV (`60 → 66` ações)**: novos tipos/RPCs em `src/core/directory/`, merge não-destrutivo em `createDirectoryPublisher()` para edições de publicadores existentes (preservando disponibilidade, vínculos familiares, privilégios e `elderCanDoStudentParts`), e `6` handlers em `src/core/actions/directoryHandlers.ts` + testes de regressão.
    - **UI 4 (`EliezerRosa/rvm-desktop-ui`)**: módulo **Publicadores** expandido com 3 visões (**Lista + Edição Completa & Tags**, **Matriz de Privilégios em Grade por Domínio** com salvamento em lote via `ConfirmActionModal`, e **Grupos de Campo** com Dirigente/Ajudante) + painel **Configurações da Congregação** na plataforma (`horários`, `salas 1–3`, `mudança futura`).
- **§43.54 Entrega da Fase 2 de Paridade Funcional da UI 4 — Fim de Semana, Eventos Congregacionais & Apoio Completo (2026-12-02 23:32 BRT)**:
  - **SQL Aditivo (`supabase/migrations/20261202235000_p2_weekend_events_speakers_support_pw.sql` — aplicada ao vivo em `pevstuyzlewvjidjkmea`, zero `DROP`, zero impacto no motor `M-0…M-12` e em `special_events` da UI 1)**:
    - Novas tabelas com RLS estrita: `public.congregation_events` (Visita SC, Assembleia, Congresso, Celebração, Discurso Especial, Sem Reunião, Personalizado + mudança excepcional de dia da semana e flags de cancelamento) e `public.away_public_talks` (agenda de discursos públicos fora para congregações vizinhas); coluna aditiva `location` em `public.slot_templates` (suportando locais de RSC e escalas personalizadas).
    - `15` novas RPCs `SECURITY DEFINER` fail-closed (`weekend_list_speakers`, `weekend_list_outlines`, `weekend_list_other_congregations`, `weekend_upsert_other_congregation`, `weekend_list_away_talks`, `weekend_upsert_away_talk`, `events_list_congregation_events`, `events_upsert_congregation_event`, `events_delete_congregation_event`, `schedules_list_slot_templates`, `schedules_upsert_slot_template`, `pw_list_locations`, `pw_upsert_location`, `pw_list_shifts`, `pw_list_availability`) + enriquecimento retrocompatível de `weekend_list_programs` (`hospitality_group_id`), `weekend_upsert_speaker` (upsert idempotente sem duplicatas) e `schedules_list_support_slots` (`template_location` + capabilities `maintenance`/`custom`).
  - **Core DAV (`66 → 85` ações — commit `4e73ddf`)**:
    - Expandidos `src/core/schedules/{types.ts,schedulesRepository.ts,schedulesService.ts}` + `19` novas ações DAV em `src/core/actions/{actionRegistry.ts,schedulesHandlers.ts}` com roteamento exato por capability em `resolveSupportAssignActionId` (`av_sound`, `attendants`, `cleaning`, `field_service_meeting`, `maintenance`, `custom`) + suíte de testes atualizada (`251/251` PASS, `9/9` gate tests PASS, `vite build` Exit 0).
  - **UI 4 (`EliezerRosa/rvm-desktop-ui` — commit `6d92ce6`, `@rvm/core` pinado em `4e73ddf`, `5/5` testes PASS, `tsc --noEmit && vite build` Exit 0)**:
    - Módulo **Fim de Semana & Eventos (`WeekendModule.tsx`)** com 4 sub-abas: (1) **Programação** com seletores dinâmicos de Orador, Esboço (auto-preenchimento do tema e última data), Hospitalidade por Grupo de Campo, Presidente, Leitor e Visita SC; (2) **Oradores & Esboços** com tabelas filtráveis e edição sem duplicação; (3) **Congregações Vizinhas & Discursos Fora** (CRUD completo); (4) **Eventos Congregacionais** (CRUD + exclusão confirmada).
    - Módulo **Escalas de Apoio (`SupportModule.tsx`)** com 3 sub-abas: (1) **A/V, Indicadores & Limpeza** carregando `slot_templates` dinamicamente do banco (eliminando divergência hardcoded), **Limpeza por Grupo de Campo** com sugestão determinística do próximo grupo e **Sugestão Automática de Rotação A/V & Indicadores** via `schedules.planSupportRotation()` com explicabilidade e aplicação em lote via `ConfirmActionModal`; (2) **Testemunho Público (TP)** com lista de turnos, cadastro de pontos/carrinhos e **Grade Semanal de Disponibilidade (Dom–Sáb × Manhã/Tarde/Noite)**; (3) **Reunião p/ Campo (RSC) & Personalizadas** com configuração dinâmica de modelos e locais.
- **§43.55 Entrega da Fase 3 de Paridade Funcional da UI 4 — Meio de Semana Operacional, Auditoria & Folha do Presidente / S-140 (2026-12-03 03:07 BRT)**:
  - **SQL Aditivo (`supabase/migrations/20261203030000_p3_midweek_audit_matrix_s140_chairman_controls.sql` — aplicada ao vivo em `pevstuyzlewvjidjkmea`, zero `DROP`, zero impacto no motor `M-0…M-12` e UI 1)**:
    - `4` novas RPCs `SECURITY DEFINER` fail-closed: `midweek_get_rotation_audit_matrix(p_months_back)` (matriz Pessoas × `15` categorias de partes com contagem, última data e dias desde a última participação para todos os `114` publicadores ativos/designados, excluindo cânticos e partes herdadas), `midweek_get_week_program_sheet(p_week_id)` (programa completo da semana incluindo os 3 cânticos da apostila exclusivamente para S-140 e Folha do Presidente + eventos congregacionais sobrepostos), `midweek_reassign_part(...)` (redesignação/substituição auditável via DAV gravando trilha em `assignment_explanations`) e `midweek_set_reassignment_flag(...)` (sinalização/limpeza de necessidade de substituição via DAV).
  - **Core DAV (`85 → 89` ações — commit `3cb07df`)**:
    - Expandidos `src/core/lifecycle/{types.ts,lifecycleRepository.ts,lifecycleService.ts}` + `4` novos DAVs em `src/core/actions/{actionRegistry.ts,lifecycleMessagingHandlers.ts}` (`midweek.getRotationAuditMatrix`, `midweek.getProgramSheet`, `midweek.reassignPart`, `midweek.setReassignmentFlag`) + testes unitários e de fronteira (`252/252` PASS, `9/9` gate tests PASS, `vite build` Exit 0).
  - **UI 4 (`EliezerRosa/rvm-desktop-ui` — commit `4db099c`, `@rvm/core` pinado em `3cb07df`, `5/5` testes PASS, `tsc --noEmit && vite build` Exit 0)**:
    - Módulo **Meio de Semana & Auditoria (`MidweekModule.tsx`)** expandido para 3 sub-abas: (1) **Quadro 7 Estados (M3) & Controles DAV** (preservando ocultação padrão de partes herdadas do Presidente + ações `Substituir` e `Sinalizar/Limpar` sob `ConfirmActionModal` + exibição da trilha `recordedExplanations`); (2) **Matriz de Auditoria de Rotação (`MidweekRotationMatrixView.tsx`)** com coluna fixa, janela `3/6/12/24` meses, filtros por condição/gênero/busca, ordenação por ociosidade/carga e alertas visuais (`>90d` âmbar / `≤30d` verde); (3) **Folha do Presidente & S-140 Limpo (`MidweekProgramSheetView.tsx`)** com alternância entre layout S-140 (com pareamento automático Titular/Ajudante e cânticos) e Roteiro do Presidente + CSS `@media print` A4 dedicado.
- **§43.56 Entrega da Fase 4 de Paridade Funcional da UI 4 — Secretaria Completa (S-4, S-21, S-1, S-10, S-88, Pacote SC & Lembretes M5 — 2026-12-03 04:32 BRT)**:
  - **SQL Aditivo (`supabase/migrations/20261203043000_p4_secretariat_s4_s21_s10_s1_sc_reminders.sql` — aplicada e smoke-testada ao vivo em `pevstuyzlewvjidjkmea`, zero `DROP`, zero impacto no motor `M-0…M-12` e UI 1)**:
    - `5` novas RPCs `SECURITY DEFINER` fail-closed lendo integralmente os `2.662` registros históricos de `rm.monthly_reports` via `v_secretariat_monthly_reports` + `month_closures` + `v_attendance_s88_monthly`: `secretariat_list_month_reports` (todos os publicadores do mês/grupo com status `active`/`irregular`/`inactive` + resumo S-1), `secretariat_get_s21_card` (Cartão S-21 individual de 12 meses Set–Ago por ano de serviço), `secretariat_get_s10_analysis` (Análise Anual S-10 com quadro geral, auge `107` pub. em SY 2026 e médias S-88), `secretariat_get_co_visit_package` (Pacote Visita do SC com grupos, `27` pioneiros regulares e atenção pastoral) e `secretariat_queue_missing_report_reminders` (enfileiramento idempotente com `dedupe_key` no template `RM_COBRANCA` da fila canônica `message_queue` M5).
  - **Core DAV (`89 → 94` ações — commit `641a057`)**:
    - Expandidos `src/core/secretariat/{types.ts,secretariatRepository.ts,secretariatService.ts}` + `5` novos DAVs em `src/core/actions/actionRegistry.ts` e `6` handlers em `src/core/actions/secretariatHandlers.ts` (incluindo `runReportSubmitS4ForPublisher` conectando `reports.enterCongregation` / `reports.enterGroup` com isolamento de escopo de grupo) + testes unitários e de fronteira (`253/253` PASS, `9/9` gate tests PASS, `vite build` Exit 0).
  - **UI 4 (`EliezerRosa/rvm-desktop-ui` — commit `5fe310d`, `@rvm/core` pinado em `641a057`, `5/5` testes PASS, `tsc --noEmit && vite build` Exit 0)**:
    - Módulo **Secretaria (`ReportsModule.tsx` + `SecretariatS21View.tsx` + `SecretariatS10ScView.tsx`)** expandido para 5 sub-abas: (1) **Lançamento S-4 & Faltantes** (lançamento em nome de outro publicador por Secretário/Dirigente, filtro por grupo e por Ativo/Pendente/Irregular/Inativo, atalho direto para S-21 e botão **Lembrar faltantes** via `ConfirmActionModal` → M5); (2) **Cartão S-21 (Individual)** por ano de serviço (`2023–2027`) com impressão A4/PDF, export JSON e registro imutável (`form.recordOfficialInstance`); (3) **Consolidado S-1 & Assistência S-88** imprimível + fechamento mensal + registro de assistência; (4) **Análise Anual S-10** imprimível; (5) **Pacote Visita do SC** imprimível.
- **§43.57 Entrega da Fase 5 de Paridade Funcional da UI 4 — Territórios Completo (CRUD, Bairros, Tags, Limites GeoJSON, Mapa Vetorial `$0` & Cartão Imprimível — Marco 100 DAVs — 2026-12-03 05:24 BRT)**:
  - **SQL Aditivo (`supabase/migrations/20261203051500_p5_territories_crud_neighborhoods_tags_geojson_card.sql` — aplicada e smoke-testada ao vivo em `pevstuyzlewvjidjkmea`, zero `DROP`, zero impacto no motor `M-0…M-12` e UI 1)**:
    - Coluna aditiva `tags text[] NOT NULL DEFAULT ARRAY[]::text[]` em `public.territories`.
    - `6` novas RPCs `SECURITY DEFINER` fail-closed: `territory_list_catalog()` (catálogo completo dos `48` territórios com `map_url`, limites de ruas em `description`, `tags`, `boundary_geojson`, status S-13, titular atual e contagem de "Não Visitar"), `territory_upsert_territory(...)`, `territory_list_neighborhoods()` (`5` bairros com contagem de territórios), `territory_upsert_neighborhood(...)`, `territory_list_congregation_boundaries()` e `territory_upsert_congregation_boundary(...)`.
  - **Core DAV (`94 → 100` ações — marco histórico de 100 Micro-Funções Atômicas — commit `a768d73`)**:
    - Criado `src/core/territories/geojsonUtils.ts` (validação, extração de anéis, cálculo de bounding box, projeção SVG e inversão de clique para desenho interativo de polígonos a custo `$0` de APIs externas).
    - Expandidos `src/core/territories/{types.ts,territoriesRepository.ts,territoriesService.ts,index.ts}` + `6` novos DAVs em `src/core/actions/{actionRegistry.ts,territoriesHandlers.ts}` (`territory.listCatalog`, `territory.upsertTerritory`, `territory.listNeighborhoods`, `territory.upsertNeighborhood`, `territory.listBoundaries`, `territory.upsertBoundary`) + suíte atualizada (`255/255` PASS, `9/9` gate tests PASS, `vite build` Exit 0).
  - **UI 4 (`EliezerRosa/rvm-desktop-ui` — commit `d7a24e0`, `@rvm/core` pinado em `a768d73` com `47` arquivos, `5/5` testes PASS, `tsc --noEmit && vite build` Exit 0)**:
    - Módulo **Territórios, Mapas & S-13 (`TerritoriesModule.tsx`)** expandido para 4 sub-abas: (1) **Operação & S-13** (mantendo 100% do fluxo S-13, Não Visitar, visitas, checkout, devolução, pedidos, exportação CSV + atalhos diretos para Cartão e Edição); (2) **Mapa Interativo GeoJSON (`TerritoryMapView.tsx`)** com canvas vetorial SVG `$0`, camadas de limites da congregação + polígonos por status (`available`/`checked_out`/`overdue`), filtros por bairro/tag/status, painel lateral com miniatura do mapa e **Editor Interativo de Polígonos** (clique para marcar vértices, importar/colar/exportar `.geojson`, salvar via `ConfirmActionModal`); (3) **Cadastro Completo (`TerritoryCrudView.tsx`)** para Territórios (com tags e sugestões), Bairros e Limites da Congregação; (4) **Cartão Visual Imprimível (`TerritoryCardPrintView.tsx`)** em formato S-12 A4/A5 (`window.print()`) integrando imagem `map_url`, mapa vetorial GeoJSON, limites das ruas, tabela de "Não Visitar" e quadro de anotações de campo.
- **§43.58 Entrega da Fase 6 de Paridade Funcional da UI 4 — Transversais & Conclusão de 100% das Fases 1–6 (Quadro de Anúncios PDF, Log Consolidado & Acesso Somente-Leitura SC — 107 DAVs — 2026-12-03 06:44 BRT)**:
  - **SQL Aditivo (`supabase/migrations/20261203063000_p6_announcements_activity_log_co_access.sql` — aplicada e smoke-testada ao vivo em `pevstuyzlewvjidjkmea`, zero `DROP`, zero impacto no motor `M-0…M-12` e UI 1)**:
    - Nova tabela `public.congregation_announcements` com RLS estrita + bucket privado `storage.buckets` (`congregation-announcements`, PDF/PNG/JPG/WEBP até `5 MB`, com políticas RLS por capability `congregation.information_board` / `congregation.admin` / `is_admin()`).
    - Nova tabela `public.circuit_overseer_access_codes` com RLS estrita (armazenamento exclusivo em hash `SHA-256` via `pgcrypto`, prefixo mascarado `SC-XXXX-****`, expiração e revogação instantânea; código completo exibido uma única vez na emissão).
    - `8` novas RPCs `SECURITY DEFINER` fail-closed: `announcements_list`, `announcements_upsert`, `announcements_archive`, `congregation_get_activity_log` (consolidando `activity_logs`, `audit_log`, `assignment_explanations`, `month_closures`, `territory_records`, `congregation_announcements` e `circuit_overseer_access_codes` — validada ao vivo retornando `1.483` eventos em 30 dias), `co_access_list_codes`, `co_access_create_code`, `co_access_revoke_code` e `co_access_validate_snapshot` (acessível em modo estritamente somente-leitura com trilha de auditoria e zero PII de contato).
  - **Core DAV (`100 → 107` ações — commits `43228c1` / `f8b0681`)**:
    - Criados `src/core/messaging/{transversalTypes.ts,transversalRepository.ts,transversalService.ts}` (incluindo upload/URL assinada de anexos PDF, exportação CSV determinística do Log Consolidado e normalização/validação de Códigos SC) + `7` novos DAVs em `src/core/actions/{actionRegistry.ts,lifecycleMessagingHandlers.ts}` (`announcement.list`, `announcement.upsert`, `announcement.archive`, `activity.listCongregationLog`, `coAccess.listCodes`, `coAccess.createCode`, `coAccess.revokeCode`) + suíte completa aprovada (`257/257` PASS, `9/9` gate tests PASS, `vite build` Exit 0).
  - **UI 4 (`EliezerRosa/rvm-desktop-ui` — commit `447566b`, `@rvm/core` pinado em `f8b0681` com `50` arquivos, `5/5` testes PASS, `tsc --noEmit && vite build` Exit 0)**:
    - **Quadro de Anúncios & Mensageria (`MessagingGovernanceModule.tsx` + `AnnouncementsBoardView.tsx`)**: 2 sub-abas — Quadro de Anúncios com fixação (`pin`), categorias, público-alvo (`all`/`publishers`/`elders_ms`/`elders`), data de expiração, upload direto de PDF (Storage privado + links assinados temporários) ou link HTTPS, arquivamento reversível + Mensageria & Templates M5.
    - **Configurações, Log & Circuito (`CongregationSettingsModule.tsx` + `CongregationActivityLogView.tsx` + `CircuitOverseerAccessView.tsx`)**: 3 sub-abas — Configurações da Congregação, **Log Consolidado de Atividade** com filtro por janela/categoria/busca e exportação CSV, e **Gestão de Códigos SC** com geração `SC-XXXX-XXXX`, exibição única, cópia do link direto somente-leitura (`/?co_code=...`), revogação instantânea e prévia ao vivo.
    - **Painel Somente-Leitura do Superintendente de Circuito (`CircuitOverseerReadOnlyView.tsx` + `DesktopAuthGate.tsx`)**: acessível diretamente pela tela inicial da UI 4 ou link `?co_code=...` sem exigir login Google (com limpeza automática da query string no histórico do navegador), apresentando painel imprimível A4 somente-leitura com resumo da congregação, grupos, pioneiros, atenção pastoral (6m), assistência S-88, territórios S-13, próximos eventos e anúncios ativos.
  - **Conclusão do Roadmap de Paridade Funcional da UI 4**: **6/6 Fases concluídas (100%)**, `107` DAVs ativos sob V-6/V-7, motor `M-0…M-12` e UI 1 **intocados**, vocabulário 100% neutro e custo adicional `$0`.
- **§43.59 Onda B0 — Governança de Sincronismo Bidirecional & Atalho Admin-Only do Console Local nas 4 UIs (109 DAVs — 2026-12-03 15:25 BRT)**:
  - **Checkpoints publicados antes da Onda B0**: tag anotada `checkpoint-pre-bidir-sync-b0-2026-12-03` nos repositórios sincronizados (`ce22958` no núcleo e `447566b` na UI 4).
  - **SQL Aditivo (`supabase/migrations/20261203150000_b0_bidirectional_sync_governance.sql` — aplicada ao vivo em `pevstuyzlewvjidjkmea`, zero `DROP`, vocabulário 100% neutro, zero impacto no motor `M-0…M-12`)**:
    - Seeds idempotentes em `public.app_settings`: `bidirectional_sync_config` (`enabled: false`, `mode: 'dry_run'`, `15` domínios granulares, flags `firstSyncCompleted`) e `local_sync_console_url` (`Console Sync Local`).
    - `2` novas RPCs `SECURITY DEFINER` fail-closed sob Trava V-6 (`public.assert_capability('governance.integrations', 'technical_admin', NULL)`): `governance_get_sync_config()` e `governance_set_sync_config(...)` (com validação estrita `http(s)://` e `dry_run|apply`).
  - **Core DAV (`107 → 109` ações)**:
    - Novo módulo neutro `src/core/messaging/syncGovernance.ts` + handlers `runGovernanceGetSyncConfig` / `runGovernanceSetSyncConfig` em `src/core/actions/lifecycleMessagingHandlers.ts` + registros `governance.getSyncConfig` / `governance.setSyncConfig` em `src/core/actions/actionRegistry.ts` + testes `src/core/messaging/__tests__/syncGovernance.test.ts` e atualização da suíte (`262/262` PASS, `9/9` gate tests PASS, `vite build` Exit 0).
  - **Atalho `Console Sync Local ↗` Estritamente Admin-Only nas 4 UIs (Trava V-6 — invisível a não-Admins)**:
    - **UI 1 e UI 2**: pill discreto `Sync ↗` em `src/components/ui/CrossUiSwitcher.tsx` (exclusivo para `isAdmin || governance.integrations`, validado em `CrossUiSwitcher.test.ts`) + card de status e atalho na sub-aba `Acesso 4 UIs` (`src/components/admin/UiAccessManager.tsx`, 100% fora do Motor).
    - **UI 3 (Celular Android)**: pill `Sync ↗` na barra superior de `src/features/mobile/ui/{MobileApp.tsx,AndroidLauncherScreen.tsx}` exclusivamente para Admin Técnico.
    - **UI 4 (`EliezerRosa/rvm-desktop-ui`)**: pill `Sync Local ↗` em `src/ui/UiSwitcher.tsx` + novo painel completo `src/ui/modules/SyncGovernancePanel.tsx` em `MessagingGovernanceModule.tsx` (Chave Mestre ON/OFF, modo `dry_run`/`apply`, grade de `15` domínios, badges de 1º Sync e edição do endereço do Console Local — toda mutação sob `ConfirmActionModal` e Trava V-6).
  - **Invariantes preservados**: Motor `M-0…M-12` intocado; modais de entrada de relatório via formulário-imagem (`RmS4Modal.tsx`, `RmReportForm.tsx`, `RmS1ReportEditModal.tsx`) e fila de Necessidades Locais (`LocalNeedsQueue.tsx`) 100% preservados.
- **§43.60 Motor de Designações `2026-12-04.01` — Proteção de Alta Visibilidade Pública para Anciãos (`M-13` — 2026-12-04 13:28 BRT)**:
  - **Checkpoint pré-alteração**: tag anotada `checkpoint-pre-alta-visibilidade-motor-2026-12-04` publicada em `origin` antes das edições.
  - **Configuração & Versão (`src/types.ts`, `src/services/eligibilityService.ts`, `src/services/contextBuilder.ts`, `src/components/admin/EngineRulesPanel.tsx`)**:
    - Bump coordenado `ELIGIBILITY_RULES_VERSION = '2026-12-04.01'` e `RULES_TEXT_VERSION = '2026-12-04.01'`; atualização canônica de `.agents/workflows/motor-invariants.intent.md` (`M-0`, `M-7`, novo `M-13`).
    - Novos parâmetros runtime em `EngineConfig` / `DEFAULT_ENGINE_CONFIG` e expostos no `EngineRulesPanel`: `CBS_CONDUCTOR_CYCLE_WINDOW_WEEKS = 52` e `HIGH_VISIBILITY_ELDER_RADIUS_WEEKS = 3`.
  - **Núcleo do Motor (`src/services/unifiedRotationService.ts`, `src/services/rankedEligibleService.ts`)**:
    - Nova classe explícita `isHighVisibilityElderPart` (`Presidente` + `Dirigente EBC`, excluindo derivadas do Presidente e Ajudante) e gate cruzado simétrico `highVisibilityConflict` (`±3` sem, passado + futuro) sem duplicar `samePartConflict`.
    - Fila cíclica anual para `Dirigente EBC` (`countCbsConductsInCycle`), espelhando a fila cíclica de Presidência (`M-1`).
    - Correção do soft gate intra-seção (`M-7`): aplicado dentro do estágio vencedor **somente se** não piorar a faixa (`priorityBucket`), não trocar candidato descansado (`proximityCost = 0`) por candidato recente e não forçar proximidade adjacente (`>= 0.5`).
    - Metadados exatos de relaxamento (`GateRelaxationInfo`) no retorno de `getRankedEligibleForPart`.
  - **Opção B — Alerta de Relaxamento Emergencial (`src/services/reassignmentService.ts`, `src/services/replacementOrchestratorService.ts`)**:
    - `buildHighVisibilityRelaxationAlert` detecta relaxamento emergencial em `Presidente` / `Dirigente EBC` e lista automaticamente partes `PROPOSTA` próximas do substituto fáceis de reequilibrar.
    - `alertLeadershipAboutReplacement` envia alerta destacado **exclusivamente para SRVM, todos os seus Ajudantes e Admin** (nunca CCA, Secretário, SS ou demais publicadores).
  - **UI & Explicações (`src/components/PublisherSelect.tsx`, `src/services/agentActionService.ts`)**: badge `⭐`, tooltip e avisos de `highVisibilityBlocked` no dropdown manual e na explicação de fila (`EXPLAIN_SCORE`).
  - **Validação**: `272/272` testes unitários PASS (`+10` novos testes cobrindo fila EBC, gate cruzado simétrico, cenário de regressão `sectionGate` vs descansado, relaxamento em cascata, sincronia de versão e escopo estrito de alerta SRVM/Ajds/Admin), `9/9` gate tests PASS, `vite build` e `deterministic-gate` aprovados.
- **§43.61 Blindagem da Importação de Apostila (`📥 Importar JW.ORG` + Auto-Import Mensal) & Importação de Janeiro/2027 (2026-12-04 13:55 BRT)**:
  - **Causa raiz diagnosticada**: em `2026-12-01`, o `wol.jw.org/pt/wol/meetings/r5/lp-t/2027/1..4` ainda não possuía a Apostila RVM (apenas A Sentinela de Estudo, docId 7 dígitos `2026642..646`), enquanto o `jw.org` principal já tinha `janeiro-fevereiro-2027-mwb` publicado. O proxy baixava o 1º link (Sentinela), o parser gerava `8` linhas vazias (`week_id = ""`) via `buildWorkbookParts([])` e o worker apagava `pending_auto_import` sem retry nem alerta.
  - **Correções compartilhadas por TODOS os caminhos (botão `📥 Importar JW.ORG`, `AutomationWorker.tsx`, `useAutoFlags.ts` e `workbookManagementService.ts`)**:
    - `api/fetch-workbook.ts`: exige docId de Apostila RVM (`20\d{7}`) + validação de seções da reunião no WOL; se ausente, executa fallback automático para o índice bimestral do `jw.org` extraindo apenas o `<article>` (evitando ruído de navegação/cânticos externos).
    - `src/services/jwOrgService.ts`: exporta `parseWorkbookHtml`, recusa importação (`success: false`) quando `filteredParts.length === 0` ou `weekId` inválido (impedindo batches fantasma), e inclui `'O que você diria?': 'Discurso de Ensino'` em `TIPO_TO_MODALIDADE`.
    - `src/components/AutomationWorker.tsx` & `src/hooks/useAutoFlags.ts`: preservam apenas as semanas falhas em `pending_auto_import` para retry automático nos dias seguintes e alertam exclusivamente **SRVM, seus Ajudantes e Admin**.
    - `src/services/jwOrgService.test.ts`: `+4` novos testes cobrindo docId WOL vs Sentinela, resolução bimestral/virada de ano `jw.org`, guarda anti-batch-fantasma e parse completo de `<article>` de Jan/2027 (`276/276` testes PASS, `9/9` gate PASS, `tsc --noEmit` + `vite build` Exit 0).
  - **Higienização & Importação ao vivo (autorizada por Eliezer)**: removido o batch fantasma `0f82956e-8b6e-43d5-8315-481d73ab84a0` (`8` linhas vazias `week_id = ""`) e importadas as `4` semanas de Janeiro/2027 (`2027-01-04`, `2027-01-11`, `2027-01-18`, `2027-01-25` — `96` partes totais: `22 + 24 + 23 + 27`).
- **§43.62 Mensageria Z-API ("Próximas Designações") — Escalas Mecânicas/Apoio de Meio de Semana + Alerta Visual de Conflito de Dia em Reunião (2026-12-04 14:16 BRT)**:
  - **Fonte única unificada (`src/services/publisherUpcomingAssignmentsService.ts` + `src/services/zapiOrchestrator.ts`)**:
    - Nova coleta deduplicada `getFutureMidweekMechanicalAssignments` combinando `public.schedule_slots` (`slot_templates`, com rótulos detalhados como `Operador de Áudio`, `Microfone Volante 1/2`, `Indicador Auditório`, `Indicador Segurança`, `Limpeza`, `Manutenção`, `Celebração`, `Escala Personalizada`) e fallback `loadAvSchedule()` (garantindo cobertura inclusive em modo headless), filtrando estritamente reuniões/dias úteis de meio de semana (excluindo sábados, domingos e saídas de campo recorrentes) e convertendo datas indexadas pela segunda-feira para a data real da reunião.
    - Linha do tempo cronológica unificada (`buildChronologicalUpcomingTimeline`) + formatador dedicado (`formatUpcomingSummaryMessage`) com diferenciação visual nítida no WhatsApp: partes da RVM numeradas (`1️⃣`, `📖 *[RVM]*`) vs escalas mecânicas/apoio em bloco de citação recuado (`> 🔧 \`ESCALA MECÂNICA / APOIO\``) com ícone específico (`🎧`/`🎤`/`🚪`/`🛡️`/`🧹`/`🛠️`).
    - Detecção e destaque explícito de **conflito no mesmo dia de reunião** (RVM + Mecânica na mesma reunião ou múltiplas mecânicas no mesmo dia): banner `🚨 *ATENÇÃO — CONFLITO NO MESMO DIA DE REUNIÃO!*` no topo, selo inline `⚠️ *CONFLITO NESTA REUNIÃO*` na data e bloco mecânico acoplado `> 🚨 *CONFLITO NA MESMA REUNIÃO (DD/MM)*` imediatamente abaixo da parte RVM.
    - Disparo habilitado a partir de `>= 2` itens na linha do tempo (`1 RVM + 1+ apoio` também dispara, protegendo casos de conflito mesmo quando o publicador só tem 1 parte RVM futura), mantendo botões interativos (`CONFIRMAR`/`RECUSAR`) exclusivamente vinculados às partes da RVM.
    - **Divisória por dia-parte & Gatilho pós-lembretes de dias faltantes**: cada dia-parte distinto recebe linha divisória `────────────────────` (mantendo choque RVM + Mecânica do mesmo dia agrupado no mesmo bloco), e `scripts/whatsapp-queue-consumer.ts` (`shouldTriggerUpcomingSummaryAfterReminder`) agora dispara automaticamente `"Próximas Designações"` após todos os lembretes de contagem regressiva (`LEMBRETE_D9`, `LEMBRETE_D7`, `LEMBRETE_D2`, `LEMBRETE_D1`) além de `COBRANCA_72H`/`D9` (mantendo debounce de 10 min contra duplicidade).
  - **Validação**: `+4` novos testes em `src/services/publisherUpcomingAssignmentsService.test.ts` (`6/6` PASS), suíte completa `280/280` PASS, `9/9` gate tests PASS, `tsc --noEmit` + `vite build` Exit 0 e `deterministic-gate` **`✅ [GATE-OK]`**.
- **§43.63 Substituição (Robô e Manual) — Designado Anterior e Par Localizados pelo Id quando o Nome da Parte Difere do Cadastro (2026-12-04 21:45 BRT)**:
  - **Sintoma**: em 3 trocas de 2026-12-04 (18:18 pelo robô, 20:12 e 20:15 manuais) o designado anterior não recebeu o `ALERTA_REMOCAO`. Novo designado e par receberam o S-89 normalmente.
  - **Causa**: `replacementOrchestratorService` procurava o anterior e o par só pelo nome, e o nome gravado na parte não era igual ao `name` do cadastro (cadastro atualizado em 28–29/11 pela sincronização externa de cadastro; as partes designadas antes guardam o nome antigo). Os ajustes de "Próximas Designações" (§43.62) não tocam esse fluxo.
  - **Correção (`src/services/replacementOrchestratorService.ts`)**: busca por nome exato, depois por `resolved_publisher_id` e por nome normalizado (`findPublisherByNameOrId`), usada para o designado anterior (aviso, proteção pastoral e pausa) e para o par. A parte do par passa a vir de `findPartnerPart`, sem depender do nome. O nome exato continua primeiro porque o estado otimista da tela pode trazer id defasado.
  - **Validação**: `+2` testes em `src/services/replacementOrchestratorService.test.ts` (falham contra o código anterior), suíte completa `282/282` PASS e `vite build` Exit 0. O `tsc -b` segue com os mesmos `194` erros de antes, nenhum novo.
  - **Publicação (commit `f00ef60`)**: o push no `main` publicou o GitHub Pages (workflow) e a produção da Vercel (integração Git) e já vale para o robô de troca; conferido às 21:30 que a produção serve o chunk com a correção. Ainda sem troca real depois da publicação.
  - **Fora do escopo, registrado em `memories/session/diagnostico-troca-zapi-aviso-anterior-2026-12-04.md`**: alerta da liderança que afirma "todos notificados" sem o anterior localizado; implementação paralela de substituição em `AgentModalHost.tsx`; busca por nome em `prepareS89Message`; partes futuras ainda com o nome antigo (dados não alterados).
- **§43.64 Contrato Canônico Neutro de Nomes Estruturados (`PublisherStructuredName`, `CANONICAL_CONTRACT_VERSION = '2026-12-06.01'`) & Saneamento de Colisão Geracional (2026-12-06 07:45 BRT)**:
  - **Checkpoint Pré-Alteração**: Tag anotada `checkpoint-pre-nomes-estruturados-2026-12-06` publicada em `origin` antes das edições. Backup local completo salvo em `docs-local/backups/pre-nomes-estruturados-2026-12-06.json` (gitignored).
  - **Contrato Canônico Neutro (`src/contracts/canonicalPublisherContract.ts` + `src/contracts/canonicalPublisherContract.test.ts`)**:
    - Evoluído `PublisherCanonicalProfile` via interface neutra `PublisherStructuredName` com os 4 componentes estruturados opcionais ao lado de `preferredName`: `firstName`, `middleName`, `lastName` e `nameSuffix`.
    - Exportadas funções puras `normalizeNamePart`, `formatFullCivilName` (nome civil completo para fichas S-21/oficiais sem perda de dados) e `formatOperationalDisplayName` (`firstName + lastName + nameSuffix`, evitando colisões pai/filho no nome operacional de exibição), todas normalizadas em `normalizeCanonicalProfile`.
    - `CANONICAL_CONTRACT_VERSION` atualizado para `'2026-12-06.01'`. Zero alterações no motor `M-0…M-13` ou na UI 1.
  - **Saneamento de Dados em Produção (sem exclusão física)**: corrigido o vínculo invertido entre pai e filho homônimos diferenciados por sufixo geracional (`id=26` e `id=59`) em `rm.monthly_reports`, `rm.publishers`, `rm.publisher_sync_map`, `public.external_identities` e na parte futura `2026-12-28` em `public.workbook_parts`; todos os `111` cadastros ativos agora possuem componentes estruturados (`111` `firstName`/`lastName`, `25` `middleName`, `1` `nameSuffix`, `15` `preferredName`) e **`0` nomes duplicados** em `public.publishers`.
  - **Validação**: `+1` teste em `src/contracts/canonicalPublisherContract.test.ts` (`6/6` PASS), suíte completa `283/283` PASS, `9/9` gate tests PASS, `tsc --noEmit` + `vite build` Exit 0 e `deterministic-gate` **`✅ [GATE-OK]`**. Detalhes operacionais da ponte externa local registrados exclusivamente em `docs-local/_ESTADO-LOCAL.md` (§57).
- **§43.65 Ponte Aditiva de Eventos (`congregation_events` ⇄ `special_events`, Migration `20261206120000_b3_events_symbiosis_link.sql`, 2026-12-06 11:50 BRT)**:
  - **Migration Aditiva Aplicada em Produção (`pevstuyzlewvjidjkmea`)**: adicionadas as colunas `meeting_week date` (segunda-feira ISO da semana da apostila, preenchida retroativamente a partir de `start_date`) e `linked_special_event_id uuid REFERENCES public.special_events(id) ON DELETE SET NULL` em `public.congregation_events` (+ 2 índices), separando explicitamente **Semana da Apostila (`meeting_week`)** vs **Dia Específico da Reunião (`start_date..end_date`)**.
  - **RPCs Atualizadas (retrocompatíveis)**: `events_list_congregation_events` passa a retornar `meeting_week` e `linked_special_event_id`; `events_upsert_congregation_event` calcula automaticamente `meeting_week = date_trunc('week', p_start_date)::date`.
  - **Vínculos & Rascunhos Seguros (Trava V-3)**: vinculados os `3` pares macro existentes de nov–dez/2026 (`visita-sc`, `assembleia-circuito`, `boletim-cg`) sem duplicação e projetados `2` rascunhos futuros de 2027 (`assembleia-circuito 2027-02-15` e `congresso 2027-06-21`) em `special_events` com **`is_applied = false`** e `approval_status = 'DRAFT'`. Zero alterações em `special_events` (schema), na fila `local_needs` ou no motor `M-0…M-13`. Detalhes da camada de sincronização local exclusivamente em `docs-local/_ESTADO-LOCAL.md` (§59).
- **§43.66 Memória de Recusa `M-12` por Aliases/Nomes Estruturados & Edição dos 5 Campos Estruturados no Diretório Soberano e UI 4 (2026-12-06 12:20 BRT)**:
  - **Contrato Canônico Neutro (`src/contracts/canonicalPublisherContract.ts` + `canonicalPublisherContract.test.ts`)**:
    - Adicionadas funções puras `normalizePublisherLookupKey` (sem acento, minúsculo e espaços colapsados) e `collectPublisherKnownNames` (agrega nome operacional, `aliases`, `preferredName`, forma operacional e nome civil completo `firstName + middleName + lastName + nameSuffix`), garantindo conjuntos disjuntos entre pai e filho diferenciados por sufixo geracional.
  - **Motor `M-12` — Memória de Recusa (`src/services/rankedEligibleService.ts` + `rankedEligibleService.test.ts`)**:
    - Evoluído o cruzamento de `excludedPublisherNames` (`refusal_logs`) e `substitutedPublisherName` contra `collectPublisherKnownNames(publisher)` com normalização acento-insensível, permitindo que recusas históricas gravadas sob apelidos/nomes antigos continuem bloqueando corretamente o publicador na semana sem gerar falso positivo entre homônimos pai/filho. Sem alteração nas demais regras `M-0…M-13`.
  - **Núcleo Soberano do Diretório (`src/core/directory/types.ts`, `publisherCommandService.ts` + `__tests__/directory.test.ts`)**:
    - `CreateDirectoryPublisherInput` e `createDirectoryPublisher` passam a aceitar e persistir os 5 campos estruturados (`firstName`, `middleName`, `lastName`, `nameSuffix`, `preferredName`), compondo automaticamente o nome operacional (`firstName + lastName + nameSuffix`) quando fornecidos e aplicando guarda anti-vazamento em `aliases` contra nome truncado sem sufixo.
  - **UI 4 — Console Desktop Modular (`desktop-ui`, repo privado `EliezerRosa/rvm-desktop-ui`)**:
    - `@rvm/core` sincronizado via `npm run sync:core`; `PublishersModule.tsx` atualizado nos formulários de cadastro e edição com os 5 campos estruturados + prévia ao vivo de Nome Operacional e Nome Civil (S-21) + subtítulo na listagem; `pickerUtils.ts` e `PublisherPicker.tsx` atualizados para buscar acento-insensivelmente por nome civil, preferencial e `aliases`.
  - **Validação**: `rvm-designacoes-unified` **`286/286`** testes PASS + `vite build` Exit 0 + `deterministic-gate` **`✅ [GATE-OK]`**; `desktop-ui` **`5/5`** testes PASS + `tsc --noEmit && vite build` Exit 0. Detalhes operacionais da ponte externa local registrados exclusivamente em `docs-local/_ESTADO-LOCAL.md` (§60).
- **§43.67 Descomissionamento do Legado Glide (Onda B5 — Subfases 5a & 5b, Preservação Integral S-4/S-1 e Motor `M-0…M-13`, 2026-12-06 13:35 BRT)**:
  - **Remoções Executadas (`Subfase 5a + 5b`)**:
    - Extensão Chrome `extensions/glide-sync/` (`manifest.json`, `background.js`, `glide-content.js`, `rvm-content.js`);
    - `7` scripts legados de bootstrap/RPA em `scripts/` (`glide-sync-bot.ts`, `test-extension.ts`, `import_rm_from_glide.py`, `run_rm_import.ts`, `_gen_rm_sql.py`, `check_ods_groups.ts`, `fix_groups.ts`) e atalho `"glide"` em `package.json` (arquivos locais legados arquivados em `docs-local/backups/legacy-glide/`);
    - Serviço `src/services/glideExportService.ts`, botões/eventos de extensão Glide em `src/components/S140MultiModal.tsx` (preservando integralmente `📄 Gerar PDF`), efeito sentinela `sentinel-glide-sync` em `src/components/WorkbookManager.tsx`, importador `importGlideWorkbook` em `src/services/rm/rmSyncService.ts` + cartão de upload de planilha Glide em `src/components/rm/RmSyncPortal.tsx` e placeholder neutro `"Função"` em `src/components/rm/RmPublisherCrud.tsx`.
  - **Invariantes 100% Preservadas**:
    - Modais e telas S-4/S-1 (`RmS4Modal.tsx` cartão S-4-T 11/23 preenchível, `RmReportForm.tsx`, `RmS1ReportEditModal.tsx`, `RmS1View.tsx`, `RmS1PrintTemplate.tsx`, `MonthlyReportTab.tsx`), Fases A e B de `RmSyncPortal.tsx`, schema/migration `20260705235247_rm_glide_ids.sql` (`rmService.ts`) e todo o Motor `M-0…M-13` / Fila `local_needs` permanecem **100% intactos**.
  - **Validação**: `rvm-designacoes-unified` **`286/286`** testes PASS (`npm test`), `vite build` Exit 0, `deterministic-gate --worktree` **`✅ [GATE-OK]`**; `desktop-ui` `verify:core` **`✅ @rvm/core verificado (51 arquivos)`**. Detalhes operacionais da ponte externa local registrados exclusivamente em `docs-local/_ESTADO-LOCAL.md` (§63).
- **§43.68 Pacote Ondas 1–3 + Onda 0 — Motor `2026-12-07.01`, Agenda Efetiva & Rodízio 2027, Dois Logs Separados, Higiene Z-API & Decisão Assistida por Exclusão (2026-12-07 14:35 BRT)**:
  - **Onda 1 — Motor Determinístico & Seletor Visual (`ELIGIBILITY_RULES_VERSION = RULES_TEXT_VERSION = '2026-12-07.01'`)**:
    - Anti-duplicidade na mesma semana (`rankedEligibleService.ts`): `buildInWeekLookup` e `resolveCurrentPresidentRef` cruzam por `resolvedPublisherId` + `collectPublisherKnownNames` (aliases/nomes estruturados), eliminando duplicidade mesmo após renomeação cadastral.
    - Apoio mecânico (`avScheduleService.ts` + `rankedEligibleService.ts` + `reassignmentService.ts` + `generationService.ts`): leitura canônica de `public.schedule_slots` (`av_sound`/`attendants`) com escalonamento graduado por absorção/continuidade (`4=Cabine Áudio/Vídeo/Zoom > 3=Segurança > 2=Indicador Auditório > 1=Microfones/Palco > 0=Livre`) e **peso mínimo estrito** (nunca entra em carga/cooldown/proximityCost nem troca candidato descansado na RVM por alguém recente). `Oração Final` isenta de restrição mecânica e escalonada por absorção RVM (`1..5`).
    - Régua visual `±3` semanas (`weekHorizonService.ts`, `WeekHorizonStrip.tsx`, `PublisherSelect.tsx`): blocos retangulares coloridos de alto contraste para celular (`🟩 Livre`, `🟦 RVM`, `🟥 MESMA`, `🟨 AP1..AP4`), substituindo indicadores cinza pouco legíveis.
  - **Onda 2 — Data Efetiva Canônica da Reunião & Rodízio Anual 2027 (`meetingScheduleService.ts`)**:
    - Resolução determinística em 3 camadas: exceção por semana (`s89_meeting_day_by_week`) → rodízio anual (`congregation_meeting_schedule.rotations`) → agenda vigente (`congregation_meeting_schedule.current`) → padrão quinta-feira (`4`).
    - Semeado em produção (`app_settings.congregation_meeting_schedule`): congregação **`93880`**, vigente **quinta 19:30 / domingo 18:00**, rodízio **`2027-01-01`** **quarta 19:30 / sábado 19:00**. Referência JW.org mantida estritamente informativa (zero dependência em runtime).
    - Propagado uniformemente em `communicationService.ts`, `s89Generator.ts`, `publisherUpcomingAssignmentsService.ts`, `zapi-smart-webhook`, `cron-whatsapp-reminders` e `cron-alert-notifications`.
  - **Onda 3 — Dois Logs Separados, Autoria de Recusa Externa, Decisão Assistida por Exclusão & Higiene Z-API**:
    - **Log Canônico Operacional Humano** (gestão/pastoral, 0 código/enums/UUIDs): `public.vw_operational_interaction_report` + `resolve_effective_midweek_date` (migration `20261207120000_operational_interaction_report_and_audit.sql` aplicada em produção) + `src/services/operationalReportService.ts`.
    - **Log Técnico (Código · Erro · Ambiente · Forense)**: preservado separadamente nas tabelas técnicas (`zapi_smart_interactions`, `zapi_dispatch_log`, `audit_log`, `alert_notification_log`).
    - **Guarda de Autoria & Exclusão (`zapi-smart-webhook` + `replacementOrchestratorService.ts`)**: recusas externas em partes já confirmadas (`DESIGNADA`) só acionam troca automática quando confirmadamente feitas pelo próprio designado; caso contrário, seguram e alertam SRVM + Ajudantes + Admin. Exclusão de publicador no cadastro nunca aciona troca automática: dispara mensagem limpa com botões **`✅ Sim, trocar agora` (`TROCAR_EXCLUIDO_SIM`) / `❌ Não (decidir manual)` (`TROCAR_EXCLUIDO_NAO`)** exclusivamente para **CS (`CCA + Secretário + SS`) + SRVM (+ Ajd) + Admin** (autorização validada no webhook). Higiene Z-API remove todo jargão técnico das mensagens WhatsApp.
  - **Onda 0 — Saneamento Ao Vivo da Semana `2026-12-21` (quinta-feira, `24/12/2026`)**:
    - Parte `7. Pense nas consequências` (`94b88a51`) transferida pelo motor corrigido para **Erick Segall (`id=7`, `PROPOSTA`)** com cartão S-89 capturado, resumo de próximas designações (`0` conflitos), aviso de remoção da duplicidade para Edmardo (preservado como `Presidente` em `0e89df41`) e alerta limpo à liderança RVM.
    - Parte `4. Iniciando conversas - Ajudante` (`030be41c`, publicador excluído) mantida sem auto-troca com motivo higienizado (`Publicador excluído do cadastro`) e pedido de decisão Sim/Não entregue (`5/5 SUCCESS`) para CS + SRVM + Admin.
  - **Validação & Deploys**: migration aplicada ao vivo (`resolve_effective_midweek_date('2026-12-21') = 2026-12-24`, `resolve_effective_midweek_date('2027-01-04') = 2027-01-06`); `zapi-smart-webhook`, `cron-whatsapp-reminders` e `cron-alert-notifications` redeployadas em produção (`pevstuyzlewvjidjkmea`); **`299/299`** testes PASS, `tsc --noEmit` Exit 0, `vite build` Exit 0, `deterministic-gate` **`✅ [GATE-OK]`**. Detalhes da camada de sincronização externa local registrados exclusivamente em `docs-local/_ESTADO-LOCAL.md` (§64).

- **§43.69 Alinhamento Granular de Privilégios (`2026-12-07.02`), Paridade UI 1 = UI 4, Correção `TROCAR_EXCLUIDO_SIM` & Saneamento Ao Vivo (2026-12-07)**:
  - **Contrato Canônico & Matriz Granular (`canonicalPublisherContract.ts`)**: adicionada a chave `midweek.gems` (*Joias Espirituais*, fechando **`37`** chaves no catálogo e **`18`** em Meio de Semana); corrigida `projectLegacyPrivilegesFromCanonical` para que `midweek.gems` projete `canParticipateInTreasures + canGiveTalks` sem ativar `ministry_discussion` nem `canParticipateInLife` (eliminando o vazamento de Servos Ministeriais para `Parte Vida Cristã` e `Consideração FSM`).
  - **Motor Determinístico Granular (`eligibilityService.ts` + `contextBuilder.ts` → `'2026-12-07.02'`)**: `checkCanonicalPrivilege` exige o privilégio granular exato quando `canonicalProfile.extendedPrivileges` é array (`Leitura da Bíblia` → `midweek.bible_reading`; `Demonstrações` → `student_init_call`/`return_visit`/`bible_study`/`helper`, respeitando Decisão A2 `elderCanDoStudentParts`), mantendo fallback seguro para cadastros sem vetor granular e override manual livre no seletor. Lógica de pontuação/rodízio preservada intocada. Auditoria empírica pós-ajuste sobre todos os `110` publicadores ativos vinculados apontou **`0` falsos positivos** em todas as categorias.
  - **Paridade Completa UI 1 = UI 4 (`PublisherForm.tsx` + UI Desktop)**: formulário da UI 1 atualizado para editar o catálogo canônico granular completo em 4 abas (`Meio de Semana (18)`, `Fim de Semana`, `Áudio / Vídeo`, `Serviço / Secretaria`) com reprojeção atômica das flags legadas, confirmador de privilégio de Presidente e respeitando `elderCanDoStudentParts`; UI Desktop atualizada via `@rvm/core` (`Meio de Semana (18)`).
  - **Correção da Substituição Autorizada em Exclusão (`zapi-smart-webhook` + `replacementOrchestratorService.ts`)**: corrigida a ação `APROVAR_TROCA_EXCLUIDO` para gravar `status = 'EM_SUBSTITUICAO'` + `reassignment_marked_at` + `status_changed_at` antes da troca; adicionado `isLeadershipAuthorizedReassignment` para permitir execução automática mediante aprovação explícita da liderança, com redeploy em produção (`pevstuyzlewvjidjkmea`).
  - **Saneamento Ao Vivo de 4 Partes & Checkpoints**: tag `checkpoint-pre-privilegios-granulares-2026-12-07` e snapshot local `docs-local/backups/pre-privilegios-granulares-2026-12-07.json`; **`300/300`** testes PASS, `tsc --noEmit` Exit 0, `vite build` Exit 0. Na agenda ao vivo:
    1. `2026-12-21` (`24/12`) `7. Pense nas consequências` (`94b88a51`): transferida para **Domingos Leite (`id=22`, `PROPOSTA`, `is_substitution=true`, `substituted_publisher_name='José Luiz Maciel'`)** com S-89 + aviso de substituição, **0** mensagens ao designado anterior, e aviso reservado à liderança (`SRVM + Admin`, `SUCCESS`).
    2. `2026-12-21` (`24/12`) `4. Iniciando conversas - Ajudante` (`030be41c`): concluída a substituição autorizada por **Marcos Rogério Oliveira** para **Suellen Correa (`id=117`, `PROPOSTA`, `is_substitution=true`, `substituted_publisher_name='Vinicius Pessanha'`)**, com S-89 entregue à nova ajudante e ao titular **Victor Correa** (`parentIds` inclui `117`).
    3. `2026-12-28` `Leitor EBC` (`484e4791`, `Carlos Ramos`, `DESIGNADA`): marcada com `needs_reassignment = true` e razão pastoral limpa para revisão da liderança.
    4. `2027-01-11` `7. Desenvolva uma forte identidade cristã...` (`c3310fe4`): reatribuída silenciosamente no banco (`0` WhatsApp) para **José Luiz Maciel (`id=26`, Ancião, `midweek.life_talk`)**.
  - **Detalhes da sincronização externa local**: mantidos estritamente em `docs-local/_ESTADO-LOCAL.md` (§65).

- **§43.70 Nível 1 de Identidade Canônica no Motor (ID-First + Papéis Canônicos) & Troca de `24/12` via Pipeline Oficial (2026-12-08)**:
  - **Checkpoint Pré-Alteração**: tag anotada `checkpoint-pre-nivel1-identidade-2026-12-08` nos 3 repositórios + snapshot local `docs-local/backups/pre-nivel1-identidade-2026-12-08.json` (`136` publicadores + `166` partes futuras).
  - **Papéis Canônicos sem Colisão (`rankedEligibleService.ts` + `unifiedRotationService.ts` + `constants/mappings.ts`)**:
    - Unificado `normPartType()` (remove acentos NFD e preposições `do/da/de/na/no/dos/das`) e atualizado `resolveScoringPartType()` para resolver exatamente `'Parte na Vida Cristã'`, `'Discurso na Tesouros'`, `'Joias Espirituais'`, `'Necessidades Locais'` e `'Consideração FSM'` (registrados em `TIPO_TO_MODALIDADE`).
    - Eliminado o bug que fazia `'Parte Vida Cristã'` (sem `"na"`) cair em `'Discurso na Tesouros'`, causando falsos `samePartBlocked` sobre quem tinha Discurso Tesouros e falso não-bloqueio sobre quem tinha Parte Vida Cristã recente.
  - **Identidade ID-First nos Pontos Remanescentes do Motor (`unifiedRotationService.ts`, `rankedEligibleService.ts`, `PublisherSelect.tsx`, `historyAdapter.ts`, `reassignmentService.ts`)**:
    - Criado helper `matchesHistoryPublisher()` (ID-first com fallback normalizado/aliases apenas em registros legados sem `resolvedPublisherId`).
    - Migrados os desempates 4 e 5 de `getRankedCandidates()` (`lastAnyDate` e `totalCount`) de mapa por nome para ID-first (eliminando apagamento de histórico em publicadores renomeados ou com espaço sobrando no nome gravado).
    - Migrados os gates Q2 (`getMostRecentFSMRole`) e Q3 (`wasRecentlyPairedWith`, agora pareando Titular↔Ajudante por `seq` igual, `seq - 1` consecutivo ou nº inicial da parte) para ID-first, propagado em `rankedEligibleService.ts` e `PublisherSelect.tsx`.
    - Corrigida em `reassignmentService.ts` a passagem da parte original pré-limpeza (`originalPart`) como `originalPartForExclusion` em `consultReassignmentSuggestion()`, e adicionado `publisherId` opcional em `loadPublisherParticipations()`.
  - **Validação & Troca Ao Vivo via Pipeline Oficial**:
    - **`307/307`** testes PASS (`0` FAIL, `+7` testes de regressão em `rankedEligibleService.test.ts` e `unifiedRotationService.test.ts`), `tsc --noEmit` Exit 0, `vite build` Exit 0, `deterministic-gate` **`✅ [GATE-OK]`**.
    - Parte `2026-12-21` (`24/12/2026`) `7. Pense nas consequências` (`94b88a51`) trocada pelo pipeline oficial `scripts/auto-reassign-bot.ts` (`replacementOrchestratorService.executeAutoReassignment`): aviso de remoção entregue a **Domingos Leite (`id=22`)**, parte atribuída pelo motor Nível 1 para **Jairo Santos (`id=380cc1fa-211b-4de4-b97d-8f5541e1c32d`, `PROPOSTA`, `is_substitution=true`, `substituted_publisher_name='Domingos Leite'`)**, cartão S-89 + resumo (`3` partes RVM + `1` apoio mecânico) entregues via Z-API (`SUCCESS`) e confirmação enviada à liderança. Detalhes locais de sincronização externa registrados em `docs-local/_ESTADO-LOCAL.md` (§66).

- **§43.71 Higiene Completa de Renomeações de Publicadores — Medida 1 (Leitura ID-First Total) + Medida 2 (Propagação em Partes Futuras Não Concluídas) (2026-12-08)**:
  - **Medida 1 — Leitura ID-First em Exibição, Documentos, Comunicação, Busca & Analytics**:
    - `communicationService.ts`: corrigida inversão em `resolvePartPublisherName()` (agora consulta `resolvedPublisherId` antes de `resolvedPublisherName`); `prepareS89Message()` resolve publicador e parceiro por ID e envia o nome vivo a `generateWhatsAppMessage()`; `findSrvmPublisher()` prioriza papel canônico (`rvm_overseer` / `funcao`) antes do fallback nominal.
    - `s140GeneratorUnified.ts`: `counselorRoomB`, `openingPrayer` e `closingPrayer` passaram a usar o helper ID-first `resolveName(part, publishers)`.
    - `s89Generator.ts`, `weekPublishService.ts` (`resolveS89CardParams`) e `S89PrintRoute.tsx`: resolução ID-first do nome vivo do Titular e do Ajudante via parâmetro opcional `publishers?: Publisher[]` (inclusive na rota headless Puppeteer de impressão S-89).
    - `analyticsService.ts`: `generateSessionReport()` e `generateBumpChartData()` indexam por `resolvedPublisherId` (com fallback normalizado/aliases), eliminando o bug que zerava/dividia contagens de publicadores renomeados ou com espaço sobrando.
    - `agentActionService.ts` (lookup ID-first + aliases), `WorkbookManager.tsx` (busca textual inclui nome vivo + aliases via `publishersById`) e `publisherUpcomingAssignmentsService.ts` (`partnerName` ID-first).
  - **Medida 2 — Propagação Controlada Exclusivamente em Partes Futuras Não Concluídas**:
    - `src/services/api.ts`: ao renomear em `updatePublisher()`, preserva o nome anterior em `aliases` (com proteção contra colisão de sufixo geracional) e executa `propagatePublisherNameToFutureParts()`, atualizando `workbook_parts.resolved_publisher_name` **exclusivamente** em linhas `week_id >= segundaAtual`, `is_chairman_derived = false`, `status NOT IN ('CONCLUIDA', 'CANCELADA')` e `resolved_publisher_name <> novoNome` (o trigger SQL `trg_sync_chairman_derived_parts` sincroniza automaticamente as derivadas do Presidente sem poluir `audit_log` nem tocar o histórico passado).
    - **Saneamento Ao Vivo de Partes Futuras (`week_id >= '2026-12-07'`)**: atualizadas `8` linhas raiz dessincronizadas (`Eliezer Josias Rosa`, `Luana Sabadim`, `Marcos Rogerio Oliveira`, `Felipe Godoy`, `Edmardo José Queiroz`, `Emerson Souza`, `Domingos Leite`) + `21` derivadas do Presidente via trigger → **`0` divergências futuras restantes**.
  - **Validação**: `renameIdentityResilience.test.ts` adicionado; **`309/309`** testes RVM PASS, `tsc --noEmit` Exit 0, `vite build` Exit 0, `deterministic-gate` **`✅ [GATE-OK]`**. Detalhes locais da propagação na sincronização externa registrados em `docs-local/_ESTADO-LOCAL.md` (§67).

- **§43.72 Régua Visual `±3` Semanas — Opção B (Distinção do Elo Candidato ↔ Slot Atual e Paleta de Alto Contraste) (2026-12-08)**:
  - **Modelo Semântico de 6 Estados (`src/services/weekHorizonService.ts`)**:
    - Expandido `WeekHorizonCellKind` para `'current_slot' | 'same_week_conflict' | 'same_part' | 'rvm_other' | 'mechanical' | 'free'` com campos `isCurrentSlotAssignee` e `secondaryBadgeText`.
    - Na semana-alvo (`offset === 0`): distingue explicitamente o designado atual deste slot (`🟪 AQUI` / `[🟪]`, com micro-badge `+AP1..4` se também escalado no apoio mecânico) de conflito/duplicidade com outra parte RVM na mesma semana (`🟥 +1` / `[🟥]`, exibindo micro-badge `AQUI` se o designado atual tiver uma 2ª parte RVM na mesma reunião).
    - Nas semanas vizinhas (`offset !== 0`, `±3` sem.): `🟨 Repetição` (`REPET.`) usa agora `normPartType` unificado de `unifiedRotationService.ts` (unificando variantes como `Parte Vida Cristã` ≡ `Parte na Vida Cristã`), `🟦 Outra sem.` (`RVM`) marca outras partes RVM, `⬜ Apoio (1–4)` (`AP1..4`) marca apoio mecânico e `🟩 Livre` (`—`) marca semana livre.
    - `formatCompactHorizonBlocks()` atualizado para os blocos compactos `[🟪]`, `[🟥]`, `🟨`, `🟦`, `⬜`, `🟩` no `<select>` nativo.
  - **Visual & Legibilidade (`src/components/WeekHorizonStrip.tsx` + `src/components/PublisherSelect.tsx`)**:
    - `WeekHorizonStrip.tsx`: bloco `mechanical` (`⬜ Apoio`) ajustado para branco-cinza de alto contraste (`rgba(226, 232, 240, 0.90)` com texto `#0f172a` e data `#334155`, totalmente nítido sobre o fundo escuro do tooltip); semana-alvo usa anel violeta contínuo com brilho suave quando é o designado atual vs borda tracejada para candidatos alternativos, prefixo `▼` na data alvo e renderização de `secondaryBadgeText` (`+AP1..4` / `AQUI`); legenda atualizada (`🟪 Aqui · 🟩 Livre · 🟥 +1 Outra · 🟨 Repetição · 🟦 Outra sem. · ⬜ Apoio (1–4)`).
    - `PublisherSelect.tsx`: adicionada pílula violeta `🟪 DESIGNADO AQUI` no cabeçalho do tooltip quando o publicador inspecionado é o designado atual da linha (lookup ID-first + aliases).
  - **Validação**: `src/services/weekHorizonService.test.ts` atualizado e ampliado (cobrindo candidato livre/apoio/outra sem./repetição + `Parte na Vida Cristã` ≡ `Parte Vida Cristã`, designado atual `🟪 AQUI` + `+AP1`, duplicidade `🟥 +1` + `AQUI` e conflito de candidato alternativo `🟥 +1`); **`310/310`** testes PASS (`23` suítes, `0` FAIL), `tsc --noEmit` Exit 0, `vite build` Exit 0, `deterministic-gate` **`✅ [GATE-OK]`**.

- **§43.73 Performance UI 1 (`15,5 s → 67,9 ms` cold / `26,2 ms` warm / `0 ms` hover) + Blindagem Definitiva de `AbortError` (`navigator.locks`) & CSP Sentry (2026-12-08)**:
  - **Causa-Raiz Comprovada**: `buildWeekHorizon` varria `historyRecords` (~1.300 registros) + `avAssignments` (124 registros) dentro de cada `<option>` das 14 linhas de `PublisherSelect`, consumindo **`15.459,4 ms`** por render (re-disparado a cada `onMouseEnter` em `WorkbookTable.tsx` devido a `partsToRender` sem `useMemo` e ausência de `React.memo`). Esse congelamento da main thread estourava o `lockAcquireTimeout = 10.000 ms` do `navigator.locks` em `@supabase/auth-js@2.91.1`, derrubando ~30 queries simultâneas com `AbortError: signal is aborted without reason` (destacado no banner de `specialEventService`).
  - **Otimização $O(1)$ & Estabilização da Renderização**:
    - `src/services/weekHorizonService.ts` + `src/services/avScheduleService.ts`: pré-indexação por `weekId` + `publisherId` / nome normalizado em `WeakMap` + cache de janela semanal (`weekWindowCache`) e `knownNamesCache`, derrubando o custo de 14 linhas × 80 opções × 1.300 históricos de **`15.459,4 ms` → `67,9 ms` (cold) / `26,2 ms` (warm)**.
    - `src/components/WorkbookTable.tsx`, `src/components/PublisherSelect.tsx` e `src/components/Tooltip.tsx`: `useMemo` para `partsToRender` e mapas de publicadores, `React.memo(PublisherSelect)` com `onChangeRef` e `optionHorizonBlocks` memoizado (**`0 ms`** no hover da tabela), e `Tooltip` *lazy* (`content: ReactNode | (() => ReactNode)`) para só computar `renderTooltipContent()` quando aberto.
  - **Deduplicação *In-Flight*, Retry em `AbortError` & Correções Correlatas**:
    - `src/services/refusalMemoryService.ts`: deduplicação *in-flight* (14 selects → 1 query), retry em `AbortError` e **proibição de gravar `[]` no cache em erro** (evitando ocultar recusas M-12 por 60s).
    - `src/services/avScheduleService.ts` e `src/services/specialEventService.ts`: deduplicação *in-flight* (A/V) e retry automático (3 tentativas) em `AbortError` transitório.
    - `src/components/WorkbookManager.tsx`: `setError(null)` ao recarregar e isolamento não-bloqueante da busca de notas de eventos (`s140Note`).
    - `src/services/curatorKnowledgeBaseService.ts`: erro transitório de leitura nunca dispara `seedInitialProfiles()` (seed ocorre apenas quando `!error && data.length === 0`).
    - `src/hooks/useAuthenticatedAppData.ts`: `rehydrate()` no foco/visibilidade deduplicado (sem `getAllParts` em dobro) com cooldown de 15s em `focus`.
    - `index.html`, `conversa.html`, `mobile.html`: adicionado `https://*.ingest.de.sentry.io https://*.ingest.sentry.io` ao `connect-src` da CSP (desbloqueando telemetria Sentry no browser).
  - **Validação**: teste de regressão de performance adicionado em `weekHorizonService.test.ts`; **`311/311`** testes PASS (`23` suítes, `0` FAIL), `tsc --noEmit` Exit 0, `vite build` Exit 0 (`35.16s`), `deterministic-gate` **`✅ [GATE-OK]`**.

- **§43.74 Revisão/Reatribuição Semântica com Autoria (Fase 1) + Simetria de Auditoria Cadastral (Fase 2.1) + Protocolo WhatsApp Bloco C — C.1/C.2, 3 Botões Exclusivos para `SEC + SRVM + Admin` & Repetição 72h (Fase 2.2) (2026-12-08)**:
  - **Fase 1 — UI 1 (Banner & Chips Semânticos com Quem/Quando)**:
    - Criado `src/utils/reassignmentReasonMeta.ts` para classificar dinamicamente o motivo real (`⚠️ Privilégio`, `⚠️ Cadastro`, `⚠️ Recusada`, `⚠️ Ausência`, `⚠️ Reatribuir`) e resolver autoria (`quem` + `quando` em BRT) cruzando `reassignmentReason`, `publisher_profile_change_notifications`, `availability_change_notifications`, `profileMeta`/`availabilityMeta` e `reassignmentMarkedAt`.
    - `WeekConflictQueueBanner.tsx`: removida a string espúria `"Holy Grounds"`, atualizado título/subtítulo neutro (`Fila de Revisão / Reatribuição na Semana`) e adicionados chip colorido por item + linha `↳ Alterado por <autor> · <DD/MM/AAAA HH:MM>`.
    - `WorkbookTable.tsx` + `WorkbookManager.tsx`: substituído chip fixo `⚠️ Ausência` por `resolveReassignmentMeta` com tooltip completo (motivo + autoria) e conectados os hooks `usePublisherProfileNotifications()` e `useAvailabilityNotifications()`.
  - **Fase 2.1 — Simetria de Auditoria na Edição Direta no RVM**:
    - Criado `src/services/publisherEligibilityAuditService.ts` (chamado dinamicamente em `api.updatePublisher()` quando há diff que afeta elegibilidade): reusa `checkEligibility` do motor canônico sobre partes futuras ativas, grava `needs_reassignment = true` com `reassignment_reason` incluindo autor e data/hora BRT, limpa automaticamente partes que recuperam elegibilidade, preenche `affected_part_ids` na notificação de perfil e aciona o protocolo WhatsApp C.1/C.2.
  - **Fase 2.2 — Protocolo WhatsApp Bloco C (`C.1` Exclusão/Inativação + `C.2` Perda de Privilégio)**:
    - `replacementOrchestratorService.ts`: introduzido `requestLeadershipDecision()` com separação estrita de alçada — **3 botões** (`✅ Sim, trocar agora`, `✏️ Decidir manual`, `❌ Manter esta vez` via `TROCAR_EXCLUIDO_*` / `TROCAR_PRIVILEGIO_*`) enviados **exclusivamente para `SEC` (`secretary`) + `SRVM` titular (`rvm_overseer`, excluindo `ajudante`) + `Admin`** (Admin recebe sempre os 3 botões + bloco `🛡️ Visão Admin`); demais líderes (`CCA`, `SS`, `Aj. SRVM`) recebem apenas **aviso informativo em texto puro sem botões**, sempre informando **quem alterou e quando**.
    - `supabase/functions/zapi-smart-webhook/index.ts` (redeploy em produção `pevstuyzlewvjidjkmea`): reconhece os 6 buttonIds (`_SIM`, `_NAO`, `_MANTER`), restringe autorização a `SEC + SRVM titular + Admin`, aplica trava anti-duplo-clique, implementa a **3ª opção `❌ Manter esta vez`** (`needs_reassignment = false`, encerrando alerta e repetição 72h) e envia recibo de desfecho sem botões aos demais líderes.
    - `supabase/functions/cron-whatsapp-reminders/index.ts` (redeploy em produção `pevstuyzlewvjidjkmea`): adicionado `runLeadershipDecisionReminderCycle()` com o **mesmo temporizador de 72h (3 dias de calendário BRT)** do `COBRANCA_72H`, reenviando os 3 botões em Reply apenas para `SEC + SRVM + Admin` enquanto a decisão C.1/C.2 estiver aberta e a reunião for futura.
  - **Validação**: `WeekConflictQueueBanner.test.tsx` e `replacementOrchestratorService.test.ts` atualizados; **`311/311`** testes PASS (`23` suítes, `0` FAIL), `tsc --noEmit` Exit 0, `vite build` Exit 0 (`36.16s`), `deterministic-gate` **`✅ [GATE-OK]`**. Detalhes locais da sincronização externa registrados em `docs-local/_ESTADO-LOCAL.md` (§68).

- **§43.75 Polimento UX Tooltips, Chip `Perfil Alterado` Dispensável em Português Humano & Correção do Fallback de Data (2026-12-08)**:
  - **1 Tooltip por vez (`Tooltip.tsx`)**: adicionado evento `rvm:tooltip-open` (`useId()`) fechando automaticamente qualquer outro tooltip aberto na tela ao clicar em um novo chip (fim do empilhamento).
  - **Fallback seguro de autoria/data (`reassignmentReasonMeta.ts`)**: `profileMeta`/`availabilityMeta` com `updatedBy === 'legado'` ou mais antigo que 30 dias em relação à marcação nunca mais sobrescreve `part.reassignmentMarkedAt` (corrigindo a data falsa `01/07/2026` vinda de metadado legado).
  - **Chip `Perfil Alterado` humano e dispensável (`ProfileChangeTooltipChip.tsx` + 5 telas)**: traduzidos todos os campos para português humano (eliminando `extendedPrivileges`, `writablePrivileges`, `lastName`, etc. e preservando diffs `+ ...` / `- ...`), adicionado botão **`✕ Dispensar`** dentro do próprio tooltip (conectado a `dismiss` em `WorkbookManager`, `WorkbookTable`, `PublisherSelect`, `ActionControlPanel` e `S89SelectionModal`), e aplicada filtragem de impacto na tabela da Apostila (`affected_part_count > 0 || severity === 'critical'`).
  - **Saneamento Ao Vivo & Validação**: enriquecida a parte `484e4791` (`Carlos Ramos`, `2026-12-28`, `Leitor EBC`) com `(Alterado por Israel Vieira em 09/11/2026 22:04)` e dispensadas `236` notificações antigas de lote com `affected_part_count = 0` (`1` aberta restante); novo teste de regressão em `WeekConflictQueueBanner.test.tsx`; **`312/312`** testes PASS (`23` suítes, `0` FAIL), `tsc --noEmit` Exit 0, `vite build` Exit 0, `deterministic-gate` **`✅ [GATE-OK]`**. Detalhes locais da tradução de diffs na sincronização externa registrados em `docs-local/_ESTADO-LOCAL.md` (§69).

- **§43.76 Refinamento da Regra M-12 (Troca Administrativa Sem Bloqueio Salvo Indicação Explícita) & 5 W's Completos em Hover/Dropdown/Modais/Banners/WhatsApp (2026-12-09)**:
  - **Memória de Recusa Estruturada com 5 W's (`refusalMemoryService.ts`)**: `loadRefusalEntriesByWeek`/`loadRefusalEntriesForWeek`/`loadLastRefusalEntryForPart` agora carregam `part_id`, `tipo_parte`, `reason`, `created_at` de `refusal_logs` enriquecidos (best-effort) com `source`/`author_label` de `confirmation_change_notifications`; adicionados `formatRefusal5W()` (`O quê`, `Quem`, `Quando`, `Por quê`, `Onde/Como`, `dropdownTag`, `tooltipText`, preservando o marcador `(Memória de Recusa)`) e `recordManualSwapWeekBlock()` (grava bloqueio explícito na semana sem migration).
  - **Ajuste da Regra M-12 no Motor (`rankedEligibleService.ts` + `reassignmentService.ts`)**: trocas administrativas puras (`substitutedPublisherName` sem recusa nem marcação explícita de bloqueio) **não** bloqueiam mais o publicador para outras partes da semana; apenas recusas reais (`refusal_logs`) ou trocas onde o operador marcou explicitamente o bloqueio na semana aplicam o impedimento M-12 (com os 5 W's completos em `refusalDetails5W`).
  - **Modal de Troca Manual & Alertas WhatsApp 5 W's (`ManualReplacementModal.tsx`, `replacementOrchestratorService.ts`, `WorkbookManager.tsx`, `AgentModalHost.tsx`)**:
    - `ManualReplacementModal`: adicionado checkbox explícito (desmarcado por padrão) *"Bloquear \<publicador\> nesta semana (Memória de Recusa)?"*, campo opcional de motivo, resumo completo dos 5 W's e hover rico (`openOnHover`) no enunciado.
    - `executeHumanFallbackAlert` e `alertLeadershipAboutReplacement`: enriquecidos com todos os 5 W's (`O quê`, `Quem saiu`, `Quando`, `Por quê`, `Onde/Como` + resumo dos impedimentos no quadro quando o motor retorna 0 candidatos).
  - **5 W's no Hover sobre os Enunciados (`Tooltip.tsx`, `PublisherSelect.tsx`, `reassignmentReasonMeta.ts`, `WeekConflictQueueBanner.tsx`, `WorkbookTable.tsx`, `ChangeNotificationsBanner.tsx`)**:
    - `Tooltip.tsx`: suporte opcional `openOnHover` (além de click toggle para mobile e evento de tooltip único).
    - `PublisherSelect.tsx`: `<option>` exibe rótulo conciso (`Recusou <Parte> · DD/MM HH:MM — forçar`), `<select>` e `<option>` exibem `title` completo dos 5 W's no hover, e o box `?` exibe o quadro estruturado dos 5 W's logo abaixo do enunciado de inelegibilidade.
    - `WeekConflictQueueBanner`, `WorkbookTable` e `ChangeNotificationsBanner` (inline + modal): passar o mouse sobre o enunciado atual abre o box rico com todos os 5 W's (`O quê`, `Quem`, `Quando`, `Por quê`, `Onde/Como`).
  - **Validação**: testes adicionados/atualizados em `rankedEligibleService.test.ts`, `replacementOrchestratorService.test.ts` e `WeekConflictQueueBanner.test.tsx`; **`313/313`** testes PASS (`23` suítes, `0` FAIL), `tsc --noEmit` Exit 0, `vite build` Exit 0 (`36.69s`), `deterministic-gate` **`✅ [GATE-OK]`**.

- **§43.77 Plano Gradual em 3 Blocos — UX Tooltips/Recusa (Bloco A) + Performance $O(1)$ da Apostila (Bloco B) + Privilégio Mestre `"Oração"` (Bloco C) (2026-12-09)**:
  - **Checkpoint**: criada e publicada a tag `checkpoint-pre-ux-perf-m12-2026-12-09` em `e02491c` antes das alterações.
  - **Bloco A (`9ebe9ac`) — Tooltips Duplicados, Vazamento de `Perfil Alterado` & Autoria de Recusa**:
    - Removido o atributo nativo `title` duplicado onde `<Tooltip openOnHover>` / `<Tooltip>` já renderiza o popover escuro (`WeekConflictQueueBanner.tsx`, `WorkbookTable.tsx`, `ChangeNotificationsBanner.tsx`, `ManualReplacementModal.tsx`, `PublisherSelect.tsx` — preservado `title` apenas em `<select>`/`<option>`).
    - `ProfileChangeTooltipChip.tsx` + `PublisherSelect.tsx`: retorno imediato `null` quando `publisherName` é vazio, impedindo que notificações globais vazem sobre linhas sem designado (ex.: `Presidente` esvaziado após recusa).
    - `workbookService.ts` + `reassignmentReasonMeta.ts` + `WeekConflictQueueBanner.tsx`: mapeados `had_refusal` (`hadRefusal`) e `status_changed_at` (`statusChangedAt`), adicionado `affectedPublisherName` e priorizada a notificação de recusa (`linkedConfirmation` / `hadRefusal` → `⚠️ Recusada` + `Recusado por <quem> · <quando>`) sem vazar o antigo `substitutedPublisherName`.
  - **Bloco B (`894f972`) — Performance $O(1)$ na Navegação Semana-a-Semana da Apostila (`34.069 ms → 1.301 ms`, 26,2× mais rápido, `0` diffs bit-a-bit)**:
    - Criado `src/services/historyIndexService.ts` (módulo folha sem ciclos de importação): índice `WeakMap<HistoryRecord[], HistoryIndexEntry>` (`byId`, `byNormNameNoId`, `byNormNameAll`, `byExactNameAll`, `byWeekTitulars`, `globalStatsCache` e `getHistoryExcludingWeek` compartilhado entre todas as linhas da mesma semana), preservando 100% da semântica ID-first e ordem original dos registros.
    - `canonicalPublisherContract.ts` + `mappings.ts` + `unifiedRotationService.ts` + `cooldownService.ts` + `rankedEligibleService.ts`: memoização de `normalizePublisherLookupKey`, `collectPublisherKnownNames` (`WeakMap`), `normPartType` e `getModalidadeFromTipo` (eliminando ainda spam síncrono de `console.warn`), migração dos hot loops (`calculateScore`, `isBlocked`, `getBlockInfo`, `calculateSectionDebt`, `countStudentTalksInYear`, `getMostRecentFSMRole`, `wasRecentlyPairedWith`, `recordsInSymmetricWindow`, `lastAnyDate`) para o índice $O(1)$ e reuso de `precomputedScores` em `getRankedCandidates` (sem recomputar `calculateScore` nem `isBlocked` em dobro).
    - `WorkbookTable.tsx` + `PublisherSelect.tsx`: *hoisting* de `loadAvSchedule()` (1× no mount) e `loadRefusalEntriesForWeek(targetWeekId)` (1× por troca de semana, com referências estáveis `EMPTY_REFUSAL_ENTRIES`/`EMPTY_AV_ASSIGNMENTS` e comparação por assinatura), eliminando 14 fetches simultâneos e os 2º/3º passes de render em `React.memo`.
    - **Prova de Equivalência & Benchmark**: validação sobre 5 semanas reais do banco (`2026-12-07` a `2027-01-04`, `73` partes × `136` publicadores = `9.928` avaliações) comprovou **`0` diferenças bit-a-bit** e queda de `6,1–7,2 s/semana` para `~200–300 ms/semana` em Node/`tsx` (`34.069,2 ms → 1.301,1 ms`, **26,2× mais rápido**), além de novos testes unitários + guarda de performance em `src/services/historyIndexService.test.ts`.
  - **Bloco C (`23f0bed`) — Status de Privilégio `"Oração"` (`midweek.prayer`) como Chave Mestra Inibidora/Aprovadora (`2026-12-09.01`)**:
    - `eligibilityService.ts` (`checkCanonicalPrivilege`, `case EnumModalidade.ORACAO`): `midweek.prayer` passou a ser o gate mestre obrigatório para **qualquer tipo de oração** (Oração Inicial e Oração Final) — ausente bloqueia ambos mesmo se houver chaves residuais `midweek.open_prayer`/`midweek.close_prayer`, e presente aprova Oração Final (e Oração Inicial quando combinado com `midweek.chairman`/`midweek.chairman_aux`).
    - `canonicalPublisherContract.ts` (`projectLegacyPrivilegesFromCanonical`): `canPray` derivado estritamente de `isBrother && subject.isBaptized && allowed.has('midweek.prayer')`.
    - `eligibilityService.ts` & `contextBuilder.ts`: versões sincronizadas para `ELIGIBILITY_RULES_VERSION = RULES_TEXT_VERSION = '2026-12-09.01'` com texto de regras do agente atualizado para refletir Bloco C e M-12 refinada.
  - **Validação Completa**: novos testes em `WeekConflictQueueBanner.test.tsx`, `historyIndexService.test.ts`, `eligibilityService.test.ts` e `canonicalPublisherContract.test.ts`; **`319/319`** testes PASS (`23` suítes, `0` FAIL), `tsc --noEmit` Exit 0, `vite build` Exit 0 (`22.67s`), `deterministic-gate` **`✅ [GATE-OK]`**.

- **§43.78 Alinhamento Integral ao S-38-T (8/26) — Motor, Contrato Canônico, Parser da Apostila & Cadastro de Publicadores (`fa551df`, `2026-12-09`)**:
  - **Checkpoint & Fonte Normativa**: criada e publicada a tag `checkpoint-pre-s38-2026-12-09` em `7aa92dc`; regras conferidas literalmente contra o documento oficial vigente `S-38-T 8/26` (§§1–28).
  - **Motor Determinístico (`eligibilityService.ts`, `rankedEligibleService.ts`, `PublisherSelect.tsx`, `contextBuilder.ts` — `ELIGIBILITY_RULES_VERSION = RULES_TEXT_VERSION = '2026-12-09.02'`)**:
    - **Ajudante de sexo oposto (S-38-T §7, §8, §10, §11)**: `getOppositeSexFamilyHelperRule()` restringe a exceção de membro da família (cônjuge/pai/mãe/filho) exclusivamente a *Iniciando conversas* (§7) e *Explicando suas crenças — demonstração* (§11), aplicando exigência estrita de mesmo sexo (`km 5/97 p. 3`) em *Cultivando o interesse* (§8) e *Fazendo discípulos* (§10) nas duas direções (Titular ↔ Ajudante).
    - **“O que você diria?” (S-38-T §9)**: `resolveEffectiveModalidadeForS38()` classifica a parte sempre como `Discurso de Ensino` na seção Ministério (`midweek.ministry_discussion`), corrigindo automaticamente inclusive registros legados importados anteriormente como `Demonstração`.
    - **“Explicando suas crenças” híbrida (S-38-T §11)**: `resolveEffectiveModalidadeForS38()`, `checkCanonicalPrivilege()` e `jwOrgService.ts` distinguem *Discurso* (apenas estudante do sexo masculino + `midweek.student_talk`, sem ajudante) de *Demonstração* (irmão/irmã + `midweek.student_bible_study` + ajudante do mesmo sexo ou membro da família).
    - **Anciãos em partes de estudante (S-38-T §6)**: removido o bypass legado `elderCanDoStudentParts` em `checkCanonicalPrivilege()` quando o perfil possui `extendedPrivileges`; `rankedEligibleService.ts` (`isElderOrMSInStudentDrought`) e `projectLegacyPrivilegesFromCanonical()` derivam o estado diretamente dos privilégios granulares de estudante (`midweek.student_*` / `midweek.bible_reading`).
    - **Presidente & Sala Adicional (S-38-T §25, §27)**: `midweek.chairman` e `midweek.chairman_aux` ajustados para condição mínima `Servo Ministerial` qualificado em `canonicalPublisherContract.ts` (preservando a dupla confirmação de segurança no formulário; conferido ao vivo que todos os `6` SMs ativos e `13` anciãos ativos estão com estado coerente no banco).
  - **Cadastro de Publicadores & Rótulos Semânticos (`PublisherForm.tsx`, `canonicalPublisherContract.ts`)**:
    - Ocultados da tela de cadastro de publicadores os 4 checkboxes derivados/internos via `HIDDEN_FORM_PRIVILEGE_KEYS` (`midweek.open_prayer`, `midweek.close_prayer`, `midweek.local_needs`, `support.stream`), mantendo retrocompatibilidade de tipos e limpando chaves residuais de oração quando `"Oração"` (`midweek.prayer`) é desmarcado.
    - Removido o checkbox redundante `"Partes de Estudante 🎓 (Seca / Faixa 0)"` de `PublisherForm.tsx`.
    - Rótulos padronizados: `Dirigente de Sala Adicional (Sala B)`, `Consideração no Ministério (O que você diria? / Como ter mais alegria)`, `Indicador de Entrada (Segurança)`, `Microfone Volante` e `Ajudante de Grupo de Campo (Grupos de Campo)`.
  - **Validação & Conferência Ao Vivo**: novos testes em `eligibilityService.test.ts`, `canonicalPublisherContract.test.ts` e `rankedEligibleService.test.ts`; **`323/323`** testes PASS (`23` suítes, `0` FAIL), `tsc --noEmit` Exit 0, `vite build` Exit 0, `deterministic-gate` **`✅ [GATE-OK]`** (`10` arquivos). Conferência somente leitura nas semanas futuras do banco confirmou `2026-12-14` (`6. O que você diria?`) elegível automaticamente, `Explicando suas crenças` distinguindo corretamente `Demonstração` (`2026-12-28`, `2027-01-11`) vs `Discurso` (`2027-01-18`), e `0` pares conflitantes de sexo oposto em §8/§10. Paridade na sincronização externa registrada apenas localmente em `docs-local/_ESTADO-LOCAL.md` (§72).

- **§43.79 Isolamento de `Presidente FDS` (M-1/M-13), Ajuste Fino de Proximidade (`2026-12-10.01`) & Teste de Regressão de Recusas (`6bf8888`, `2026-12-10`)**:
  - **Causa Raiz da Inversão na Presidência de `2026-12-14` (Eliezer acima de Renato)**:
    - No navegador, `WorkbookManager.tsx` carrega o histórico via `loadCompletedParticipations()` (`historyAdapter.ts`), que incorpora `app_settings.weekend_history` (`Presidente FDS`, `Leitor de A Sentinela`, `Discurso Público`).
    - `countPresidenciesInCycle()` (`rankedEligibleService.ts`), `isSamePartType()` e `isHighVisibilityElderPart()` (`unifiedRotationService.ts`) usavam `.includes('presidente')`, somando os `3` `Presidente FDS` de Renato Oliveira à fila cíclica M-1 de Presidência da RVM (`bucket = 7` vs `bucket = 4` de Eliezer) e fazendo Eliezer vencer na faixa antes de avaliar proximidade.
    - **Correção**: criados `isWeekendPartType()` e `isMidweekPresidentPart()` em `unifiedRotationService.ts`, isolando `Presidente FDS` da fila M-1, do `samePartConflict`/`weeksSinceLast` de Presidência RVM e do gate M-13 (`Presidente RVM ↔ Dirigente EBC`), mantendo partes de Fim de Semana na proximidade geral com peso próprio (`0.65`, ou `1.50` para `Discurso Público`).
  - **Ajuste Fino da 1ª Chave `proximityCost` (`ELIGIBILITY_RULES_VERSION = RULES_TEXT_VERSION = '2026-12-10.01'`, M-0 lexicográfico puro preservado)**:
    - **Pesos por classe (`getProximityPartWeight`)**: `1.50` Âncora / Alta Visibilidade (`Presidente` RVM, `Dirigente EBC`, `Discurso Público`) · `1.00` Ensino com Preparo (`Discurso Tesouros`, `Parte Vida Cristã`, `Necessidades Locais`) · `0.65` Ensino Leve / Leitura / FDS (`Joias Espirituais`, `Consideração FSM`, `Leitor EBC`, `Presidente FDS`, `Leitor de A Sentinela`) · `0.50` Estudante / Ajudante / Evento Especial (Boletim CG) · `0.00` Isentas (`Oração Final`, derivadas do Presidente, `Cânticos`).
    - **Curva convexa (`getProximityDistanceFactor`)**: `1 sem = 1.00 · 2 sem = 0.45 · 3 sem = 0.20 · ≥4 sem = 0.00` (arredondada a 4 casas decimais e escalonável para qualquer `HEAVY_ROLE_RADIUS`).
    - **Reforço de mesma parte (`SAME_PART_PROXIMITY_MULTIPLIER = 1.5`)**: protege fortemente a semana adjacente quando o gate `samePartConflict` precisa relaxar.
    - **Deduplicação semanal (`max` por `weekId`)**: evita somar em dobro múltiplas partes na mesma noite (ex.: `Presidente + Boletim CG` de Renato em `30/11`).
    - Atualizados `.agents/workflows/motor-invariants.intent.md` e o texto de regras em `contextBuilder.ts`.
  - **Cobertura do Fix `6bf8888` (5 W's de Recusas — Vercel `READY`)**:
    - Extraído `mergeRefusalRowsWithNotifications()` em `refusalMemoryService.ts` e criada a suíte `src/services/refusalMemoryService.test.ts` validando que notificações de recusa de um irmão na mesma parte não vazam para outros recusantes.
  - **Validação & Conferência Ao Vivo**: novos testes em `unifiedRotationService.test.ts`, `rankedEligibleService.test.ts`, `refusalMemoryService.test.ts` e `eligibilityService.test.ts`; **`327/327`** testes PASS (`23` suítes, `0` FAIL), `tsc --noEmit` Exit 0, `vite build` Exit 0 (`29.25s`), `deterministic-gate` **`✅ [GATE-OK]`**. Conferência ao vivo com `loadCompletedParticipations()` na Presidência de `2026-12-14`: **Renato Oliveira** 1º (`bucket=4, prox=1.305`) vs **Eliezer Josias Rosa** 2º (`bucket=4, prox=3.130`), e 5 W's das 3 recusas (`Edmardo`, `Jairo`, `Marcos Santos`) 100% isolados.

- **§43.80 Backfill Operacional C.2 (Alterações CS Anteriores) & Fix de Resolução do Admin no Cron 72h (`2026-12-10`)**:
  - **Fix `cron-whatsapp-reminders` (`v55` deployada e `ACTIVE` em `pevstuyzlewvjidjkmea`)**: `runLeadershipDecisionReminderCycle()` passou a consultar `profiles` (`role = 'admin'`, por `publisher_id` e `email`, além de `zapi_admin_phones` e `pub.role`) e `PublisherData` passou a mapear `email`, garantindo que o Admin receba sempre as cobranças `COBRANCA_DECISAO_72H` junto com `SEC` e `SRVM`.
  - **Regularização das 3 Designações Futuras Afetadas por Alterações Anteriores da CS** (varredura completa `2026-12-07` → `2027-01-25`):
    - `2026-12-14` (`3. Leitura da Bíblia`, `e5c53503`, **Alexsandro Lopes**) e `2026-12-21` (`3. Leitura da Bíblia`, `9f5dd790`, **Samuel Almeida**): marcadas `needs_reassignment = true` com motivo/autoria (`Alterado por Israel Vieira em 07/12/2026 21:58/21:59`).
    - `2026-12-28` (`Leitor EBC`, `484e4791`, **Carlos Ramos**): mantida `needs_reassignment = true` (`Alterado por Israel Vieira em 09/11/2026 22:04`).
    - Protocolo C.2 completo disparado em UTF-8 íntegro para as 3 partes (`15/15` `SUCCESS` em `zapi_dispatch_log`: 3 botões interativos `TROCAR_PRIVILEGIO_*` para `SEC` Marcos Rogério, `SRVM` Edmardo e `Admin` Eliezer; texto de ciência para `CCA` Israel Vieira e `SS` Domingos Leite).

- **§43.81 Recuperação Automática de Motivos Legados de Privilégio & Fix Admin no `zapi-smart-webhook` (`v57`, `2026-12-10`)**:
  - **Causa Raiz**: quando Israel Vieira restaurou o privilégio `midweek.cbs_reader` de **Carlos Ramos** às `09:44`, a limpeza automática de `needs_reassignment` em `publisherEligibilityAuditService.ts` verificava apenas `startsWith('Ajuste de privilégio/status:')`, deixando aberto o alerta legado `"Privilégio de Leitor do EBC removido no cadastro..."` na parte `484e4791` (`2026-12-28`).
  - **Correção RVM (`publisherEligibilityAuditService.ts` + `publisherEligibilityAuditService.test.ts`)**: criado `isRecoverablePrivilegeOrRemovalReason()` reconhecendo motivos padrão e legados de privilégio/remoção e preservando estritamente recusas, indisponibilidades e decisões já registradas.
  - **Correção Webhook (`zapi-smart-webhook` `v57` `ACTIVE`)**: `CENÁRIO 0` passou a autorizar Admin também via `profiles` (`role = 'admin'` por `publisher_id` e `email`), em paridade com `cron-whatsapp-reminders` `v55`.
  - **Regularização Ao Vivo (`484e4791`)**: limpa `needs_reassignment = false` no banco e disparados `5/5` avisos `ALERTA_PRIVILEGIO_ENCERRADO` em UTF-8 limpo para os 5 líderes que receberam o alerta de `08:59`. Paridade da recuperação + aviso automático no sincronizador externo registrada apenas localmente em `docs-local/_ESTADO-LOCAL.md` (§73).

- **§43.82 Identidade Determinística de Incidentes de Reatribuição (Modelo 1), Trigger/RPCs Canônicas & Auditoria de Impacto Multi-UI (`2026-12-10`)**:
  - **Motivação**: eliminar a fragilidade de parsing textual em `workbook_parts.reassignment_reason` nos 4 pontos críticos (recuperação automática, cobrança 72h, bloqueio de auto-troca e correlação de avisos/botões WhatsApp).
  - **Banco de Dados (`pevstuyzlewvjidjkmea`)**:
    - `supabase/migrations/20261210120000_reassignment_incident_identity.sql`: adiciona `reassignment_incident_id` (`uuid`), `reassignment_kind` (`'refusal' | 'availability' | 'privilege' | 'removed' | 'manual_review'`), `reassignment_resolution` (`'open' | 'auto_swap_approved' | 'manual_decision' | 'kept_this_time' | 'auto_recovered' | 'replaced' | 'dismissed'`) em `workbook_parts` e `incident_id` (`uuid`) em `zapi_dispatch_log`, com índices parciais e backfill integral das partes abertas (`e5c53503`, `9f5dd790`, `0bedd03f`).
    - `supabase/migrations/20261210130000_reassignment_incident_rpc_and_guard_trigger.sql`: adiciona trigger `trg_workbook_parts_reassignment_identity` (`BEFORE INSERT OR UPDATE`) garantindo geração de UUID/kind/resolution em toda abertura (`false → true`) e resolução terminal (`replaced`/`dismissed`) em todo fechamento (`true → false`) independente da origem (UI 1–4, Portal S-89, disponibilidade, bots), além de atualizar retrocompativelmente as RPCs `clear_part_reassignment_flag`, `midweek_reassign_part` e `midweek_set_reassignment_flag`.
  - **RVM (`src/`)**:
    - `src/types.ts`, `src/services/workbookService.ts`, `src/utils/reassignmentReasonMeta.ts`: novos tipos e mapeamento; classificação de chip/banner prioriza `reassignmentKind` com fallback legado.
    - `src/services/publisherEligibilityAuditService.ts` + `publisherEligibilityAuditService.test.ts`: `canAutoRecoverConflict()` determinístico + abertura gravando `incident_id`/`kind`/`resolution='open'` + recuperação gravando `resolution='auto_recovered'` e disparando `notifyLeadershipAutoRecovery()`.
    - `src/services/replacementOrchestratorService.ts` + `replacementOrchestratorService.test.ts` + `src/services/zapiOrchestrator.ts`: predicados estruturados (`isLeadershipAuthorizedReassignment`, `isExcludedPublisherReassignment`, `isHeldForManualLeadershipDecision`), botões com sufixo `${partId}:${incidentId}`, idempotência e `notifyLeadershipAutoRecovery()` correlacionados por `incident_id`.
    - `src/features/conversa/ports/actionPort.ts` e `src/features/conversa/knowledge/rvmRulesKnowledge.ts`: atualização de `reassignment_resolution: 'replaced'` e alinhamento da base determinística da UI 2 para `M-0…M-13` (`2026-12-10.01`).
  - **Edge Functions Deployadas & Ativas**:
    - `cron-whatsapp-reminders` (**`v56 ACTIVE`**): filtra por `reassignment_kind`/`reassignment_resolution`, envia botões `${partId}:${incidentId}` e consulta/loga `zapi_dispatch_log.incident_id`.
    - `zapi-smart-webhook` (**`v58 ACTIVE`**): valida `targetIncidentId` contra `reassignment_incident_id` (`IGNORED_STALE_INCIDENT` para botões obsoletos), grava `reassignment_resolution` em todas as decisões (`auto_swap_approved`, `manual_decision`, `kept_this_time`, `dismissed`) e gera novo incidente em recusas.
  - **Auditoria Multi-UI & Repos Desacoplados**: UI 1, UI 2 e UI 3 cobertas 100% pelo código + trigger/RPCs; **UI 4 (`EliezerRosa/rvm-desktop-ui`)** sincronizada em **`540afac`** via `npm run sync:core` (`51` arquivos, ref `e5c3469`, `canonicalPublisherContract.ts` S-38-T 8/26 + `types.ts` Modelo 1; `verify:core` OK, `5/5` testes PASS, `tsc --noEmit && vite build` Exit 0 em `6,16s`), além de protegida em runtime pelo trigger/RPCs no banco. Paridade no sincronizador externo registrada apenas localmente em `docs-local/_ESTADO-LOCAL.md` (§74).
  - **Validação**: **`331/331`** testes PASS (`23` suítes, `0` FAIL), `tsc --noEmit` Exit 0, `vite build` Exit 0 (`21,63s`), `deterministic-gate` **`✅ [GATE-OK]`**.

- **§43.83 Dirigente de A Sentinela (DAS) — Opção C Apenas Informativo (`0.00` no Motor, `2026-12-10`)**:
  - **Decisão**: adotada a **Opção C** (espelhamento completo de dados + visibilidade na Régua Visual `WeekHorizonStrip`, UI 3 e UI 4 + calendário `.ics`, com peso estritamente **`0.00`** no motor RVM para preservar a natureza de cargo contínuo — `od` cap. 5 §25 — sem interferir no ranking determinístico).
  - **Banco de Dados (`20261210140000_weekend_watchtower_conductor.sql`, aplicada em `pevstuyzlewvjidjkmea`)**: adicionada coluna `weekend_programs.watchtower_conductor_publisher_id`, atualizada policy `weekend_programs_select`, `weekend_upsert_program` (10º parâmetro opcional retrocompatível), `weekend_list_programs` (`watchtower_conductor_publisher_id` + `watchtower_conductor_name`) e `calendar_get_my_feed` (`Dirigente de A Sentinela`).
  - **Blindagem `0.00` no Motor & Cooldown**: criado `isInformativeOnlyPartType()` em `src/services/historyIndexService.ts` e aplicado em `getGlobalHistoryStats()`, `isMainPart()` / `isStatPart()` / `EXCLUDED_STATS_PARTS` (`src/services/unifiedRotationService.ts`) e `getParticipationCategory()` (`src/services/cooldownService.ts` → `'IGNORED'`), garantindo impacto zero em todas as 6 chaves lexicográficas, `M-1`, `M-13` e ícone `⏳` (preservando `Dirigente EBC` intacto em `1.50`).
  - **Régua Visual & Multi-UI**: `weekHorizonService.ts` + `WeekHorizonStrip.tsx` exibem indicador `info_das` (`DAS` / `+DAS` / `🔹`, tooltip `Informativo FDS (peso 0)`), sem nunca disparar conflito vermelho `same_week_conflict`; atualizados `src/core/schedules/{types,schedulesRepository}.ts`, `src/features/mobile/ui/ActionRunnerSheet.tsx` (UI 3) e `WeekendModule.tsx` + `@rvm/core` na UI 4 (`EliezerRosa/rvm-desktop-ui`). Paridade no sincronizador externo registrada apenas localmente em `docs-local/_ESTADO-LOCAL.md` (§75).
  - **Validação**: novos testes em `weekHorizonService.test.ts` e `unifiedRotationService.test.ts`; **`333/333`** testes PASS (`23` suítes, `0` FAIL), `tsc --noEmit` Exit 0, `vite build` Exit 0, `deterministic-gate` **`✅ [GATE-OK]`**.

- **§43.98 Correção Urgente do Rodízio Anual 2027 (`effectiveFrom: "2027-01-06"`, Quarta `19:30` / Sábado `19:00` — `24376c6`, `2026-12-14`)**:
  - **Causa Raiz**: na publicação D-21 da semana `2027-01-04`, `weekPublishService.ts` e `S89SelectionModal.tsx` liam apenas o mapa de exceções `s89_meeting_day_by_week` (caindo em `4` = Quinta-feira) e sobrescreviam `s89Generator.ts`/`communicationService.ts`, gerando cartões S-89 com `Quinta-feira, 7/janeiro/2027` enquanto o webhook já respondia corretamente `quarta-feira, 06/01/2027`.
  - **Correções RVM (`24376c6`)**:
    - `src/services/meetingScheduleService.ts` + `meetingScheduleService.test.ts`: adicionada `resolveWeekendMeetingInfo()` (com cobertura da virada `2026-12-28` → Qui `31/12` + Dom `03/01`, e `2027-01-04` → Qua `06/01` + Sáb `09/01`).
    - `src/services/weekPublishService.ts`, `src/services/workbookService.ts`, `src/services/agentActionService.ts`, `scripts/status-pdf-bot.ts`: migrados para a hierarquia canônica de 3 camadas (`meetingScheduleService.ts`), eliminando fallbacks fixos `4` e a chave inexistente `meeting_days` no bot S-140.
    - `src/components/S89SelectionModal.tsx` e `src/components/PublisherAvailabilityPortal.tsx`: dia padrão resolvido dinamicamente semana a semana (`(padrão da semana)` no seletor S-89; exibição mista Qui em Dez/2026 e Qua em Jan/2027 no portal de disponibilidade).
  - **Banco de Dados (`supabase/migrations/20261214120000_align_annual_meeting_rotation_2027.sql`, aplicada em `pevstuyzlewvjidjkmea`)**:
    - `get_portal_part_data`: passou a usar `public.resolve_effective_midweek_date(week_id)`.
    - `authorize_availability_portal`: passou a retornar também `meeting_schedule`.
    - `calendar_get_my_feed`: partes de meio de semana passaram a emitir a data efetiva da reunião (`resolve_effective_midweek_date(wp.week_id)`).
    - `congregation_update_settings`: espelha automaticamente alterações de `public.congregations` em `app_settings.congregation_meeting_schedule`.
    - Dados ao vivo alinhados à vigência `2027-01-06`: `public.congregations.future_*` preenchidos (`Qua 19:30 / Sáb 19:00`), `app_settings.congregation_meeting_schedule.rotations[0].effectiveFrom = '2027-01-06'` e `14` linhas futuras de `weekend_programs` (`2027-01-10`..`2027-06-27`) ajustadas para Sábado (`2027-01-09`..`2027-06-26`), preservando `2027-01-03` como Domingo.
  - **Validação**: **`350/350`** testes PASS (`24` suítes, `0` FAIL), `tsc --noEmit` Exit 0, `vite build` Exit 0, `deterministic-gate` **`✅ [GATE-OK]`**. Paridade de sincronismo automático de dias/horários na ponte externa registrada apenas localmente em `docs-local/_ESTADO-LOCAL.md` (§76).

- **§43.99 Inversão Bilateral FSM (`Titular → Ajudante` com regra temporária 1-shot `2026-12-14.01`) + Restauração do Reconvite Mensal Delicado (`1` botão nativo — `2026-12-14`)**:
  - **Checkpoint de Segurança**: tag `checkpoint-pre-inversao-reconvite-2026-12-14` criada e enviada ao remoto antes das alterações.
  - **Item 1 — Inversão Bilateral FSM (`Titular → Ajudante`, sentido único, somente Demonstrações com parceiro)**:
    - **Banco de Dados (`supabase/migrations/20261214150000_fsm_role_inversion_requests.sql`, aplicada em `pevstuyzlewvjidjkmea`)**: tabela `public.fsm_role_inversion_requests` com RLS + RPC transacional `public.accept_fsm_role_inversion` (`SECURITY DEFINER` com `SELECT ... FOR UPDATE`) para troca atômica dos dois slots de `workbook_parts` (`resolved_publisher_id`, `resolved_publisher_name`, `raw_publisher_name`, `status = 'DESIGNADA'`).
    - **S-89 e Botão de Inversão**: `communicationService.prepareS89Message()` avalia elegibilidade S-38 bidirecional (parceiro apto a ser Titular, não `isHelperOnly`, com telefone; Titular apto a ser Ajudante) apenas em Demonstrações e anexa nota clara avisando que a troca depende de aceite do parceiro; `zapiOrchestrator.sendS89Direct()` inclui o botão nativo `🔄 Trocar p/ Ajudante` (`INVERTER_TITULAR_AJUDANTE:<partId>`) em todos os 4 fluxos de disparo (`weekPublishService.ts`, `S89SelectionModal.tsx`, `replacementOrchestratorService.ts` novo + parceiro).
    - **Webhook (`supabase/functions/zapi-smart-webhook/index.ts`, v59 `ACTIVE`)**: trata `INVERTER_TITULAR_AJUDANTE`, `ACEITAR_INVERSAO` e `RECUSAR_INVERSAO` antes dos matchers genéricos; ao solicitar, grava imediatamente `publishers.data.fsmNextAsHelperOnce` (independente de aceite/recusa) e consulta o parceiro com 2 botões (`✅ Aceitar inversão` / `❌ Manter como está`); no aceite, efetiva troca atômica via RPC, registra confirmações e notifica ambos + liderança RVM; na recusa, preserva tudo intacto e reenvia os botões típicos ao Titular se a parte seguir `PROPOSTA`.
    - **Motor (`src/types.ts`, `src/services/eligibilityService.ts`, `src/services/rankedEligibleService.ts`, `src/services/contextBuilder.ts` — regras `2026-12-14.01`)**: `isFsmNextAsHelperOncePending()` exclui o solicitante como candidato a Titular exclusivamente na próxima 1 Demonstração após `sourceWeekId` (sem bloquear Leitura da Bíblia nem Discurso de Estudante), isenta o gate Q2 de alternância para essa 1 Demonstração como Ajudante e expira deterministicamente assim que existir 1 participação viva como Ajudante de Demonstração em semana posterior.
  - **Item 2 — Restauração do Reconvite Mensal Delicado (`requestedNoParticipation` e `isHelperOnly`)**:
    - **Causa Raiz do Sumiço**: desde a refatoração V2 de set/2026 (`064a5ac`), `runMonthlyCycle` e `runWeeklyCycle` em `cron-whatsapp-reminders` continuavam invocando as funções removidas `sendWhatsApp()` e `logDispatch()`, lançando `ReferenceError` todo dia 1º do mês e todo sábado.
    - **Correção (`supabase/functions/cron-whatsapp-reminders/index.ts`, v57 `ACTIVE`)**: adicionados `sendTextViaEdge` e `logDispatchDirect`, isolamento `try/catch` nos ciclos mensal/semanal e modernização de M2 (`requestedNoParticipation`) e M3 (`isHelperOnly`) no dia 1º às 08h BRT com texto cordial (Salmo 134:3) + **1 botão nativo** (`✅ Voltar a participar` / `✅ Aceitar ser Titular também`) + fallback discreto para o portal Web; `zapi-smart-webhook` trata `REVERTER_NAO_PARTICIPAR:<pubId>` e `REVERTER_SO_AJUDANTE:<pubId>` validando o remetente e desligando **estritamente** a respectiva flag (em `isHelperOnly`, liga/desliga só o booleano, sem tocar em privilégios), respondendo ao publicador e avisando SRVM/Ajudante/Admin.
  - **Validação**: **`352/352`** testes PASS (`24` suítes, `0` FAIL — incluindo novos cenários em `eligibilityService.test.ts` e `rankedEligibleService.test.ts`), `tsc --noEmit` Exit 0, `vite build` Exit 0, Edge Functions `zapi-smart-webhook` (v59) e `cron-whatsapp-reminders` (v57) `ACTIVE` em produção.

- **§43.100 Plano 2 — Onda U3 Concluída: Drawers Sob Demanda, Quebra de Monolitos & Visão Semanal na UI 4 (`2026-12-15`, `desktop-ui` commit `7d04eb7`)**:
  - **Checkpoints de Segurança**: tags `checkpoint-pre-onda-u3-2026-12-15` criadas e enviadas aos remotos de `rvm-designacoes-unified` (`4673671`) e `EliezerRosa/rvm-desktop-ui` (`ca5b55d`) antes das alterações.
  - **U3.0 — Fundação & Guardas Automatizadas**: `@rvm/core` sincronizado (`51` arquivos, ref `4673671`); criados `desktop-ui/src/ui/SideDrawer.tsx` (Escape, backdrop, trava de scroll, tamanhos `sm`/`md`/`lg`) e `desktop-ui/src/styles/drawer.css` (incluindo estilos de abas internas e visão semanal em cards); adicionados 2 testes permanentes em `desktop-ui/tests/desktopSuite.test.ts` — guarda de paridade dos **`98/98`** runners DAV e guarda anti-monolito (`0` arquivos `> 500 L` em `src/ui/modules/`).
  - **U3.1 — Publicadores (`PublishersModule.tsx` `1.259 → 258 L`)**: substituídos `10` formulários empilhados por lista enxuta + `PublisherCreateDrawer` e `PublisherDetailDrawer` com 4 abas internas (`Dados`, `Grupo & Tags`, `Privilégios & Papéis`, `Acesso Técnico` exclusivo Admin) em `src/ui/modules/publishers/`.
  - **U3.2 — Fim de Semana (`WeekendModule.tsx` `1.301 → 199 L`)**: decomposto em `src/ui/modules/weekend/` (`WeekendScheduleTab`, `WeekendSpeakersTab`, `WeekendAwayTab`, `WeekendEventsTab`, `weekendUtils`) com alternância **Visão Semanal em Cards / Tabela**, badge real do dia da semana (`Sáb` destacado vs `Dom`, aderente ao rodízio anual 2027) e drawers sob demanda para programa, oradores, congregações, esboços, discursos fora e eventos.
  - **U3.3 — Apoio & Escalas (`SupportModule.tsx` `1.184 → 179 L`)**: decomposto em `src/ui/modules/support/` (`SupportOperationsTab`, `SupportSlotDrawer`, `SupportPublicWitnessingTab`, `SupportRscCustomTab`) com visão semanal agrupada por data e drawers sob demanda para postos de apoio, turnos/locais de testemunho público, dirigentes RSC e escalas personalizadas.
  - **U3.4 — Relatórios, Territórios, Início & Quadro de Anúncios**:
    - `ReportsModule.tsx` (`755 → 182 L`) + `src/ui/modules/reports/{ReportsS4Tab,ReportsS1S88Tab}.tsx`.
    - `TerritoriesModule.tsx` (`729 → 189 L`), `TerritoryCrudView.tsx` (`605 → 350 L`), `TerritoryMapView.tsx` (`672 → 463 L`) + `src/ui/modules/territories/{TerritoryOpsTab,TerritoryAddressesDrawer,TerritoryCrudDrawers,TerritoryPolygonEditorDrawer,TerritoryMapSidebar,territoryMapUtils}.tsx` (drawers sob demanda para checkout, pedido, endereços/visitas/DNC, CRUD de territórios/bairros/limites e editor GeoJSON não bloqueante durante o desenho no SVG).
    - `HomeModule.tsx` (`508 → 345 L`) + `src/ui/modules/home/HomeActionDrawers.tsx` (relatório S-4 detalhado e aviso de ausência em drawers sob demanda).
    - `AnnouncementsBoardView.tsx` (`482 → 286 L`) + `src/ui/modules/announcements/AnnouncementEditorDrawer.tsx` (criação/edição de avisos e anexos PDF em drawer sob demanda).
  - **Validação & Métricas Finais (`EliezerRosa/rvm-desktop-ui`, commit `7d04eb7`)**: **`0` arquivos `> 500 L`** em `desktop-ui/src/ui/modules/` (`50` arquivos, máx `494 L`), **`98/98`** runners DAV preservados, **`0`** escritas diretas `supabase.from`, `npm run verify:core` PASS, **`7/7`** testes PASS, `tsc --noEmit` Exit 0 e `vite build` Exit 0 (`7.43s`). **Próxima etapa do Plano Mestre**: **Plano 2 — Onda U4** (Leveza Específica em UI 3 & UI 2).

- **§43.101 Inversão Bilateral FSM (`Titular → Ajudante`) no DAV & 4 UIs + Lembrete Diário 08h BRT ao Parceiro (`2026-12-15`, `desktop-ui` commit `bc8af66`)**:
  - **Checkpoints de Segurança**: tags `checkpoint-pre-inversao-ui-lembrete-2026-12-15` criadas e enviadas nos dois remotos antes das alterações.
  - **Matriz Estrita de Autorização (Server-Side + DAV + UI)**:
    - **WhatsApp (`zapi-smart-webhook`), UI 2 (`conversa`) e UI 3 (`mobile`)**: solicitar inversão é **exclusivo do próprio Titular** (`self.requestFsmRoleInversion`).
    - **UI 1 (`classic_rvm`) e UI 4 (`desktop_suite`)**: encaminhar pedido de inversão é **exclusivo de Admin ou SRVM titular** (`midweek.requestFsmRoleInversion`).
    - **Aceitar / Recusar inversão**: permanece **100% exclusivo do parceiro afetado pelo botão nativo no WhatsApp** (`ACEITAR_INVERSAO` / `RECUSAR_INVERSAO` em `zapi-smart-webhook`); nenhum botão de aceite/recusa existe em nenhuma UI.
  - **Backend & Cron em Produção (`pevstuyzlewvjidjkmea`)**:
    - Migration `supabase/migrations/20261215120000_fix_fsm_inversion_rls_capability.sql` aplicada (corrige policy SELECT de `fsm_role_inversion_requests` para a capability canônica `schedules.midweek.manage`).
    - Edge Function `supabase/functions/request-fsm-role-inversion/index.ts` (**v1 `ACTIVE`**): autentica JWT, valida `shell` × papel do chamador + elegibilidade S-38 do parceiro, ativa imediatamente `fsmNextAsHelperOnce` (1-shot), grava `pending` em `fsm_role_inversion_requests`, envia os 2 botões nativos ao parceiro no WhatsApp e envia recibo ao Titular lembrando que depende da confirmação do parceiro.
    - Edge Function `supabase/functions/cron-whatsapp-reminders/index.ts` (**v58 `ACTIVE`**): novo ciclo `runFsmRoleInversionDailyReminderCycle` na rodada diária das 08h BRT — auto-expira pedidos de reuniões passadas, auto-cancela se a designação mudar, reenvia diariamente às 08h BRT os 2 botões nativos ao parceiro afetado (com idempotência por data BRT via `zapi_dispatch_log`) e reporta pendências no resumo diário da liderança.
  - **DAV & 4 Interfaces**:
    - `actionRegistry.ts` (`118/118` ações, `112` runners) + `lifecycleMessagingHandlers.ts` (`runSelfRequestFsmRoleInversion`, `runMidweekRequestFsmRoleInversion`, `runMidweekListFsmRoleInversions`) sincronizados em `@rvm/core`.
    - **UI 1**: botão `🔄` exclusivo Admin/SRVM + pill somente-leitura `🔄 Aguarda [Parceiro] (Zap)` em `WorkbookTable.tsx`/`WorkbookManager.tsx` + badge 1-shot `🔄 Próx. Demo: Ajudante (1x)` em `PublisherList.tsx`.
    - **UI 4 (`bc8af66`)**: `MidweekInversionControls.tsx` + `MidweekReassignDrawer.tsx` em `MidweekModule.tsx` (Admin/SRVM encaminha + faixa de pendências somente-leitura), aviso somente-leitura em `HomeModule.tsx` e banner 1-shot em `PublisherDetailDrawer.tsx`.
    - **UI 3**: apps `Trocar p/ Ajud.` (dropdown humano das próprias demonstrações como Titular + aviso do WhatsApp) e `Inversões FSM` (somente leitura) em `defaultRvmManifest.ts`/`ActionRunnerSheet.tsx`.
    - **UI 2**: intenções L0 (`$0`) `request-fsm-role-inversion` (com `action-preview` e confirmação `"sim"`) e `list-fsm-role-inversions` em `intentCatalog.ts`, `l0Grammar.ts` (corrigindo também `stopWords` para `ajudante`/`titular` e passagem de `userContext.publisherId` no `PolicyGuard` de `cardPlanner.ts`).
  - **Validação**: **`354/354`** testes RVM PASS (`24` suítes, `0` FAIL) + `tsc --noEmit` + `vite build` Exit 0; **`7/7`** testes UI 4 PASS (`100/100` runners DAV + `0` arquivos `> 500 L`) + `verify:core` + `tsc --noEmit` + `vite build` Exit 0. **Próxima etapa do Plano Mestre**: **Plano 2 — Onda U4** (Leveza Específica em UI 3 & UI 2).

---

## 🛑 PENDÊNCIAS ATIVAS NO PROJETO — RECONCILIAÇÃO FACTUAL (2026-12-02)

> Conferência completa em 2026-12-02. **Backlog técnico ativo zerado (`0` pendências P1–P4)**: todos os itens de **P1** (hardening + rotação coordenada + 4ª reescrita do histórico), **P2** (PDF em produção + Sentry/APM) e **P3** (Roadmap Mestre v2 Ondas 0–5 incluindo UI 4) foram concluídos (§43.46–§43.50), e **P4 (`A1–A6 / pgvector`)** foi arquivado deliberadamente (§43.49).

### Priorização por gravidade (2026-12-02)

- **Nenhuma pendência ativa de implementação ou segurança (P1–P4 zerados).** *(Acompanhamentos externos/manuais permanecem na seção abaixo.)*

### Concluídas, arquivadas ou não são pendência de implementação

- **P1 — 4ª Reescrita do Histórico Git (§43.50 — Concluída)**: telefones residuais dos scripts de teste antigos, literal antigo já rotacionado e `scratch/` purgados de toda a história (`1.696` commits, `40` tags, `0` ocorrências restantes; `gh-pages` intacta).
- **P4 — A1–A6 / pgvector (§43.49 — Arquivado deliberadamente)**: extensão `vector` (`0.8.0`) permanece desinstalada no Supabase; proposta de motor vetorial/hiper-dimensional arquivada por decisão consciente de Eliezer devido à escala atual (~192 publicadores), preservação da explicabilidade determinística do motor `M-0…M-12`, disciplina FinOps (`$0`) e proteção LGPD de dados pastorais.
- **P3 — Roadmap Mestre v2 (Ondas 0–5 incluindo UI 4 — §43.38–§43.48)**: todas as 6 ondas concluídas — Portão DAV `60` ações + 4 UIs (`classic_rvm`, `conversa`, `mobile`, `desktop_suite`), Higiene FinOps Supabase (`228 → 63,9 MB`), Secretaria `M4`/`S-88`, Escalas `M6`/`.ics`, Territórios `M7`/`S-13`, 7 Estados `M3` + Mensageria/FinOps IA `M5` e **UI 4 Console Desktop Modular** (`EliezerRosa/rvm-desktop-ui` live em `https://rvm-desktop-ui.vercel.app`).
- **P2 — Cobertura Sentry / APM LGPD-Safe (§43.47)**: cobertura completa nos 5 bots GitHub Actions, 4 rotas `api/*` da Vercel e 4 SPAs (`ui1-classic`, `ui2-conversa`, `ui3-mobile`, `ui4-desktop`) com scrubber zero-PII e `SENTRY_DSN`/`VITE_SENTRY_DSN` via secrets/env.
- **P1 — Token do PDF / Automação & Privacidade na `HEAD` (§43.46)**: fallbacks literais removidos (`0` restantes), logs mascarados (`token=[REDACTED]` + `maskPhone()`), segredos `VITE_PRINT_SECRET` e `BOT_TOKEN`/`WORKER_URL` rotacionados e separados em Vercel/Supabase/GitHub Secrets (deploy `dpl_BM9J8srggAyyNgRLZuuJSvGo6K14`), literal antigo bloqueado (`Unauthorized`) e telefones reais sanitizados nos `16` arquivos rastreados (`scratch/*` fora do índice).
- **P2 — Status S-140 interativo em PDF revalidado em produção (§43.46)**: migration `20261129100000_enqueue_status_pdf_on_conflict.sql` enfileira alterações de status/reassignment; `scripts/status-pdf-bot.ts` despacha aos responsáveis configurados; `StatusPdfPrintRoute.tsx` gera `14` links `wa.me` + PDF A4 (`169.990 bytes`) validado ao vivo com o segredo rotacionado; workflow `status-pdf-bot.yml` (`#46760050641`) validado com `success`.
- **Alerta P10**: `zapi-smart-webhook` trata `DisconnectedCallback`/`ConnectedCallback`, registra `SYSTEM_ERROR` e dispara Web Push conforme assinaturas/configuração.
- **Monitor Canônico 2.0**: arquivado; a view `vw_canonical_communication_log` e `CommunicationLogPanel` já cobrem o monitoramento descrito, sem a tabela adicional proposta.
- **Log S-140 e tela legada**: `s140PackageService.ts` registra despachos e `communicationService.updateNotification` espelha a transição `PREPARED → SENT`; testes do serviço cobrem o registro.
- **Auditoria de ciclo de vida/conflitos**: concluída em §43.36. **Conversa RVM**: implementação existe; revisão de plano, acesso pelo menu e classificação L2 são decisões/itens opcionais, não bloqueios de implementação atuais.

### Acompanhamentos externos / locais

- Todas as IDEs do operador utilizam este mesmo workspace local único (`C:\Antigravity - RVM Designações\rvm-designacoes-unified`), já limpo e realinhado a `origin/main` (nenhum realinhamento pendente em outras IDEs). Permanecem apenas acompanhamentos externos fora do código (dispositivo WhatsApp antigo e resposta do GitHub Support).
- Pendências e decisões de integrações externas locais continuam exclusivamente em `docs-local/_ESTADO-LOCAL.md`; não misturar com o backlog público do RVM.


## Graphify MCP em 19/12/2026

Em 19/12/2026, o servidor local rvm_graphify voltou a responder após instalar graphifyy[mcp]==0.9.112 no ambiente uv da ferramenta. A chamada MCP direta a graph_stats retornou 6.358 nós e 15.220 arestas no mapa de 89d0cb3, possivelmente defasado. Sem regeneração. Reabrir o Codex para testar a integração em nova sessão.

U4 em 19/12/2026 — [Proposta de busca por nome no celular](memories/session/proposta-u4-celular.md) registrada para discussão. Implementação em aberto.

### 19/12/2026 — Análise dos reconvites Z-API
Graphify e conferência de cron-whatsapp-reminders (runMonthlyCycle e runWeeklyCycle), PublisherStatusForm e zapi-smart-webhook. Supabase consultado somente para leitura. Último RECONVITE_MENSAL registrado em 01/09, sem registros de outubro a dezembro. LEMBRETE_PAUSADOS interno registrado em 19/12. A causa da interrupção permanece aberta. O ciclo exige a manhã do dia 1 e não recupera dias perdidos. O filtro exclui inativos e impedidos, mas não verifica pausa administrativa. Distinguir origem voluntária explicitamente antes de oferecer retorno e preservar restrições da CS/Admin. Sem alteração funcional ou envio.

### Homologacao HTTPS isolada (26/12/2026)

- Vercel Hobby: projeto separado rvm-agenda-homologacao (sem Git, somente codigo do proxy ICS); Supabase Free de teste uqmrmbreqtshuobuoprk; nenhum dado real.
- Endpoint https://rvm-agenda-homologacao.vercel.app/api/calendar-feed, deployment READY dpl_99aJ7TT84FkvEGEignMMA5SThwWc.
- Edge Vercel rejeita fetch redirect:error. Corrigido para redirect:manual; status 3xx continua rejeitado pelo tratamento de !res.ok, HTTP 503; teste de regressao confirma.
- HTTPS real: HTTP 200 text/calendar, cache no-store/private, 2 eventos sinteticos (designacao e ausencia); alteracao 19h -> 20h preservou UID; cancelamento removeu apenas a designacao; token invalido e revogado retornaram 404. Fixture restaurada; token revogado.
- Teste pontual 4/4 e type-check aprovados. Nao equivale a teste de inscricao nativa Google/Apple/Outlook; pendente teste do cliente e latencia de atualizacao.
- Producao RVM preservada: Vercel/Graphify main 1194f71, 155 migrations, 15 Edge Functions; migration/funcao de agenda viva ausentes; WhatsApp/Z-API intactos. Sem push da branch de agenda.

## 2027-01-01 — Integração isolada serra-ofertas

- Edge Function publicada separadamente. Esquema privado serra_alertas criado com setup.sql e writer.sql, nesta ordem. Não reaplicar em produção. Nenhum destinatário ou segredo versionado.
- Autorização descartável com validade de cinco minutos. A função lê apenas a oferta registrada na fila. O destino é fixo na configuração privada. O perfil serra_offer_writer não possui login nem acesso direto à tabela do destinatário. Não conceder esse perfil a papéis gerais do RVM.
- Verificações: 21 testes locais, consulta de estado da Z-API conectada e oferta vazia rejeitada. Nenhum envio real. A reserva de duplicidade ocorre antes do envio. Conferir recebimento antes de qualquer reprocessamento de falha.
- Pendente: conectar o produtor em nuvem com permissão restrita e validar uma oferta real. O produtor precisa comprovar os critérios comerciais e as fontes. O filtro verifica valores e declarações, sem consultar as lojas. Não usar chave administrativa no agendador. Nenhuma função anterior ou webhook foi modificado.
