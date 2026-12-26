# Apostila · Rotação, dropdown e reorganização de designações futuras


**25/12/2026 — Escopo substituído por decisão de Eliézer.** Cancelado integralmente o plano de zerar/regenerar semanas futuras. O único ajuste aprovado é acrescentar à notificação de troca automática já enviada ao SRVM, seus ajudantes e Admin as ocorrências de partes semelhantes na janela do próprio motor. Não mudar ranking, elegibilidade, designações, históricos, troca manual, destinatários, número de envios, schema ou demais mensagens. A janela e o predicado são os do gate existente de não repetição (inclui passado e futuro, inclusive propostas); a lista é evidência informativa, sem influenciar o score.

**Implementação e publicação autorizada:** commit `eb43249` homologado na branch `feat/alerta-proximidade-troca` e incorporado à main por fast-forward. Em 25/12 às 22:27 BRT, o usuário autorizou publicar e sincronizar os repos local/remoto. Conferir paridade efetiva no índice Graphify de produção; sem alterações Supabase ou UI 4. O motor retorna metadados do gate já calculado, `reassignmentService` encaminha as ocorrências do candidato escolhido e `replacementOrchestratorService` acrescenta o bloco no aviso existente. O status da ocorrência é exibido quando consta no workbook por ID.

**Validação local:** 438/438 testes, 50/50 gates, type-check e build aprovados; mensageria simulada, Supabase consultado somente para leitura.

## Histórico do plano anterior — CANCELADO (não executar)

## Objetivo solicitado

Incluir no ranking dos elegíveis, tanto na troca manual quanto na automática, quem tem designação futura ainda não publicada. Se a pessoa escolhida precisar de ajuste de rotação, reorganizar silenciosamente apenas as designações futuras não publicadas que estiverem em conflito. A semana em tratamento tem precedência sobre compromissos provisórios posteriores. Se as duas partes forem compatíveis, manter ambas.

## Mensageria que deve ser preservada

| Operação | Comportamento exigido |
|---|---|
| Troca principal manual ou automática | Preservar os gatilhos, destinatários, condições, documentos, WhatsApp, avisos ao substituto e substituído, liderança, e-mail, notificações, pedidos de confirmação e tratamento de falhas existentes para cada cenário. Não adicionar nem suprimir mensagens. |
| Ajustes internos decorrentes da troca | Não enviar WhatsApp, e-mail, S-89, pedido de confirmação ou notificação. Não republicar, registrar recusa ou abrir incidente de substituição. Manter auditoria administrativa e vínculo com a troca principal. |
| Publicação posterior da semana ajustada | Usar o fluxo normal com os designados finais, sem duplicação nem supressão por causa do ajuste anterior. |

O silêncio deve ser exclusivo das operações derivadas, sem chave global nem marca permanente no publicador ou na semana. Conferir também gatilhos de banco, filas, bots e automações que possam emitir avisos indiretamente. Validar a mensageria com transportes simulados antes de qualquer envio real.

**Exemplo.** Na semana de 04/01, João substitui Carlos. Se a designação de João em 18/01 for provisória e conflitar, Pedro pode assumi-la se for elegível. A troca de 04/01 mantém a comunicação prevista. A mudança interna de 18/01 fica silenciosa. Pedro recebe a comunicação normal quando 18/01 for publicada.

## Propostas A–D pendentes de aval

- **A.** Permitir reorganizar uma designação aprovada somente se ainda não publicada, não comunicada, não confirmada e sem outra proteção.
- **B.** Preservar por padrão as escolhas fixadas manualmente.
- **C.** Admitir cascata estritamente para semanas posteriores não publicadas, com detecção de ciclos e preferência pelo menor número de mudanças.
- **D.** Sem solução completa, não gravar a troca conflitante. Na troca manual, explicar o bloqueio e sugerir alternativa. Na automática, avaliar o próximo elegível.

## Plano de execução

1. **Classificar compromissos.** Usar a semana da parte em tratamento como referência. Conferir `weekPublishService.getPublishedWeeks()` e `week_published`, comunicações individuais, confirmações e bloqueios manuais. Proteger histórico, mesma semana, semanas publicadas e partes já comunicadas ou confirmadas. Se a informação de publicação for inconclusiva, interromper o remanejamento. Não deduzir que uma semana está livre apenas pelo status da parte.
2. **Unificar o ranking.** Rastrear `PublisherSelect`, `splitDropdownCandidates`, `consultReassignmentSuggestion`, `reassignParts` e `getRankedEligibleForPart`. Recalcular pontuação, frequência e intervalo no cenário simulado em `unifiedRotationService`. Evitar que um compromisso reorganizável exclua ou penalize indevidamente a pessoa. Preservar compromissos fixos e avaliar a carga final da solução.
3. **Simular antes de gravar.** Identificar partes por ID, validar o ocupante atual e resolver somente os conflitos efetivos. Considerar primeiro substituição simples, depois cascata. Preservar S-38, M-14, pares de titular e ajudante, idade, gênero, modalidade, privilégios, indisponibilidade, recusas, intervalos, acúmulo na reunião, rotação de seções, alta visibilidade e conflitos de apoio. Não deixar vaga involuntária.
4. **Dropdown da Apostila.** Exibir indicação discreta e a semana do possível ajuste, com explicação ao passar o mouse. A abertura do dropdown é somente leitura. Manter a seleção em um clique quando houver solução segura. Atualizar o horizonte e a visualização da Apostila após a gravação.
5. **Troca automática.** Reutilizar a mesma avaliação e o mesmo planejador do dropdown. Não duplicar regras entre interfaces. Quando houver empate, preservar o máximo de designações e aplicar os critérios de rotação vigentes.
6. **Persistência e rastreabilidade.** Revalidar a publicação, as comunicações e as versões das partes no momento de salvar. Gravar o conjunto atomicamente. Em concorrência ou falha, descartar a simulação e recalcular sem alterações parciais. Auditar antes e depois por operação e permitir desfazer o conjunto com nova verificação das proteções. Evitar disparos duplicados em novas tentativas.
7. **Regressão.** Comparar ranking manual e automático sob a mesma entrada. Testar as situações abaixo, registrar evidências, atualizar o grafo e validar a paridade das publicações conforme as regras do projeto.

## Critérios de aceite para os testes

| Cenário | Resultado esperado |
|---|---|
| Candidato com conflito futuro solucionável | Participa do ranking. Abrir o dropdown não grava nada. |
| Parte futura compatível | Nenhuma mudança derivada. |
| Semana publicada, parte comunicada ou confirmada, bloqueio manual ou estado desconhecido | Preservar proteção, inclusive se a semana tiver sido despublicada após comunicação. |
| Duas semanas posteriores em conflito | Solução válida mínima, sem ciclos, vagas ou violação das regras das duplas. |
| Ausência de solução, falha de gravação ou publicação concorrente | Nenhuma alteração parcial e nenhuma comunicação indevida. |
| Troca principal com e sem cascata | Comparar com o fluxo anterior por canal, destinatário, documento e quantidade. Zero disparos adicionais na cascata. |
| Publicação posterior, repetição e desfazer | Comunicação normal para os destinatários finais, sem duplicações, com rastreabilidade e proteção de alterações posteriores. |

## Referência histórica

Na consulta inicial de 23/12/2026, as semanas de 21/12, 28/12, 04/01 e 11/01 estavam publicadas. As semanas de 18/01 e 25/01 de 2027 tinham 20 e 24 designações preenchidas e estavam sem publicação. As 44 linhas eram candidatas a análise, sem garantia de que todas poderiam ser movidas. Revalidar os dados ao iniciar a implementação.
