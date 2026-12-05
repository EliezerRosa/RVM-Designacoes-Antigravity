# Diagnóstico — troca/recusa Z-API sem aviso ao designado anterior (2026-12-04)

## Pedido
Eliezer, 20:35: aparente bug notado em troca recente na semana de 14/12. Na recusa/troca os "pares" teriam deixado de receber mensagem e o novo designado não teria sido informado de que era substituição. Suspeita: o ajuste de "Próximas Designações" (§43.62) ou uma interrupção por limite de uso.

## Como foi verificado (somente leitura)
Logs do workflow `headless-auto-reassign`, tabelas `zapi_dispatch_log`, `zapi_smart_interactions`, `workbook_parts`, `refusal_logs` e `notifications`, diffs dos commits do dia e o bundle em produção na Vercel.

## Fatos
- Trocas de 2026-12-04: 12:23 (Presidente, semana 14/12, manual), 13:51 (Dirigente EBC, semana 07/12, manual), 18:18 (recusa por botão seguida do robô, Parte Vida Cristã, semana 21/12), 20:12 (Joias Espirituais, semana 14/12, manual) e 20:15 (Dirigente EBC, semana 14/12, manual).
- **Novo designado**: recebeu o S-89 (imagem e texto com botões, com identificadores de mensagem distintos) nas cinco. O texto leva o cabeçalho `AVISO IMPORTANTE: SUBSTITUIÇÃO DE DESIGNAÇÃO` e a linha `Pedido de Substituição`; os dois constam do bundle em produção (publicado às 18:20). O novo designado das 20:12 confirmou pelo botão às 20:33.
- **Par**: recebeu o S-89 de mudança de parceiro nas duas trocas que têm par (13:51 e 20:15). As outras três partes não têm par.
- **Designado anterior**: o `ALERTA_REMOCAO` saiu às 12:23 e 13:51 e **não saiu às 18:18, 20:12 e 20:15**. Nas trocas de 30/11 e 01/12 saiu em todas.
- Os commits `2759e60` e `9178675` não tocam o pipeline de troca. O `9cac58c` só acrescenta o alerta de Alta Visibilidade à mensagem da liderança.

## Causa
- `replacementOrchestratorService.executeNotificationPipeline` localiza o designado anterior pelo nome (`publishers.find(p => p.name === oldPublisherName ...)`), e `findPartner` devolve o par também pelo nome. Nas três trocas sem aviso, o nome gravado na parte não é igual ao `name` do cadastro.
- Desde a semana de 2026-09-28, 14 de 76 publicadores com partes têm alguma parte com `resolved_publisher_name` diferente do nome do cadastro. Nas semanas a partir de 2026-11-30 são 32 de 102 partes (9 publicadores). O cadastro desses publicadores recebeu atualizações da sincronização externa de cadastro em 28 e 29/11; as partes designadas antes guardam o nome antigo. O campo alterado em cada atualização não foi conferido.
- `alertLeadershipAboutReplacement` informa "Ambos já foram notificados!" ou "Todos os envolvidos (anterior, novo e parceiro) já foram notificados!" mesmo quando o anterior não foi localizado (`oldAttempted = false`). A liderança não fica sabendo da falta.

## Não reproduzido
- "Novo designado sem aviso de substituição" e "par sem mensagem" no caminho do orquestrador: código, bundle e registros mostram os dois avisos enviados.

## Achados adjacentes
- `AgentModalHost.tsx` (`manual_replacement`, substituição iniciada pela aba Agente) tem implementação própria: não acrescenta o cabeçalho de substituição, procura o par por `seq` igual (nunca casa), não marca `is_substitution` e não trata Dirigente/Leitor do EBC.
- `communicationService.prepareS89Message` também procura o destinatário pelo nome gravado na parte; com nome divergente, o tratamento cai no padrão "irmão" e o telefone do par não entra no texto.
- `zapiOrchestrator.sendS89Direct` registra `SUCCESS` quando a imagem **ou** o texto é enviado. Em 23/11 e 30/11, 43 de 110 pares de linhas têm o mesmo `message_id`, sinal de que o texto com botões não devolveu identificador próprio. Não apurado.

## Correção aplicada (2026-12-04 21:45)
Decisão do Eliezer: trabalhar só a causa; as notificações que faltaram ele já resolveu. "Os pares" eram os designados anteriores.

- `src/services/replacementOrchestratorService.ts`: `findPublisherByNameOrId` (nome exato, depois `resolved_publisher_id`, depois nome normalizado) passa a localizar o designado anterior (aviso, proteção pastoral e pausa) e o par. `findPartnerPart` devolve a parte do par sem depender do nome. `executeNotificationPipeline` ganhou o parâmetro opcional `oldPublisherId`; um id igual ao do novo designado é ignorado.
- O nome exato continua primeiro porque a atualização otimista da tela (`WorkbookManager.executePublisherUpdate`) troca o nome e deixa o id defasado até recarregar.
- `+2` testes em `replacementOrchestratorService.test.ts`, que falham contra o código anterior. Suíte completa `282/282`, `vite build` Exit 0. `tsc -b` com os mesmos `194` erros de antes; ESLint com os mesmos `6` erros de antes nesses dois arquivos.
- Nenhum dado foi alterado e nenhuma mensagem foi reenviada.
- Publicação (commit `f00ef60`, push às 21:28): o robô de troca usa o `main` a cada execução; `Deploy to GitHub Pages` e `Deterministic Gate & Verify CI` terminaram com sucesso; o deploy de produção da Vercel foi aberto pelo `vercel[bot]` e concluído. Conferido às 21:30 que a produção serve o chunk `replacementOrchestratorService` com `findPartnerPart`.
- Não houve troca real depois da publicação; o comportamento novo está coberto pelos testes, não por um caso ao vivo.

## Meta declarada pelo Eliezer e adiada (2026-12-04 21:56)
Meta: identificar o publicador sempre pelo id, em todas as funcionalidades. Situação: só o orquestrador de substituição foi corrigido, e nele o nome exato ainda vem antes do id. Oferecida a extensão (levantamento, pontos conhecidos ou tudo); resposta dele: "não agora".

## Próximos passos (adiados)
1. Levantar todas as buscas de publicador por nome no sistema. Não foi feito: só o fluxo de troca/recusa foi investigado.
2. Fazer a atualização otimista da tela gravar também o id; só depois disso inverter a ordem para id primeiro.
3. Dar a mesma busca por id a `communicationService.prepareS89Message`.
4. Passar a substituição da aba Agente pelo mesmo orquestrador.
5. Fazer o alerta da liderança dizer quando o anterior ou o par não foram localizados.
6. Decidir se as partes futuras devem ter o nome realinhado ao cadastro (alteração de dados em produção).
