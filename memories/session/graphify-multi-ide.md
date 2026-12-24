# Graphify entre IDEs · 17/12/2026

## Inicialização sem console no Windows · 18/12/2026

O Agendador abria o PowerShell no login para iniciar o monitor e a cada minuto para verificar os alertas. A janela podia aparecer antes de o PowerShell aplicar `-WindowStyle Hidden`. O [instalador](../../scripts/graphify-windows.mjs) agora copia [o iniciador](../../scripts/graphify-launcher.py) para `.git/rvm-graphify/`. As duas tarefas o executam com `pythonw.exe` em modo isolado. Ele abre o Node sem console, aguarda o fim do processo e devolve o código de saída ao Agendador.

Em cada clone com as tarefas antigas, execute `npm run graphify:watch:install` para substituí-las. O instalador localiza `pythonw.exe` pelo `PATH`. A verificação de alertas continua independente do monitor e preserva as notificações do Windows. A execução manual com `npm run graphify:watch` continua no terminal.

## Política comum do VS Code · 18/12/2026

Claude Code, Codex e Copilot Chat compartilham o validador de leitura e terminal. O arquivo Graphify.code-workspace versiona as preferências do Chat. Os anexos do Claude Code foram desligados nas preferências de usuário do VS Code. No Codex, confira IDE context no compositor e use /ide se estiver ligado. Os hooks só alcançam ferramentas que o cliente encaminha. A validação usa eventos simulados de cada canal.

## Alertas e autorização de leitura · 18/12/2026

O monitor e a verificação independente de alertas estão instalados no Windows. A regra exige evidência e autorização antes de consultar diretamente o fonte sem uma resposta válida do mapa. O bloqueio gera um pedido individual para arquivos identificados. A confirmação é local e de uso único. A opção de hooks foi ativada na configuração local do VS Code deste clone. O README descreve a cobertura e os limites da fiscalização.

## Auditoria de contexto · 18/12/2026

DECISÃO: Associar consultas locais a leituras reconhecidas por cliente, sessão, agente e tarefa conforme os identificadores disponíveis. | id=RVM-AUDIT | arquivos=scripts/graphify-audit.mjs,scripts/graphify-context.mjs

O resumo fica em `npm run graphify:audit`. As evidências locais são eventos pseudonimizados e dispensam modelos de IA. O limite inicial é de oito operações reconhecidas por consulta. A documentação registra a fórmula de conformidade, a estimativa hipotética de volume e as limitações dos hooks. Os registros não medem créditos faturados.

## Estado de produção e deploys · 21/12/2026

DECISÃO: Manter o snapshot de deploy em produção separado do grafo nativo (`graphify-out/deploy-status.json`), sob demanda (`npm run graphify:deploy`) e exibido em modo somente-leitura no `npm run graphify:status`. | id=RVM-DEPLOY | arquivos=scripts/graphify-deploy.mjs,scripts/graphify-watch.mjs

O coletor cruza o `HEAD` local com Vercel (UI 1/2/3 e UI 4 + `CORE_LOCK.json`), GitHub Actions (Pages e Gate CI) e Supabase (Edge Functions e migrations), com cache local de 2 minutos, zero segredos persistidos e zero chamadas de IA.

## Pendências locais · 18/12/2026

DECISÃO: Manter o índice de pendências local e separado do grafo nativo para preservar as atualizações estruturais. | id=RVM-GRAFO | arquivos=scripts/graphify-tasks.mjs

Na reinstalação, o supervisor anterior encerrou sem parar o Node. O instalador passou a conferir o executável e o caminho do monitor deste clone, encerrar o filho remanescente e verificar a criação de um novo processo. Validados o build e 33 testes de manutenção.

O índice auxiliar cruza o Plano Mestre com o estado canônico, lê marcadores de trabalho e associa referências de arquivos ao mapa estrutural. Execute `npm run graphify:tasks -- proxima` e consulte a origem indicada. A U4 é a próxima onda registrada. A U5 continua opcional. Comentários e checklists abertos precisam de confirmação. O índice é regenerável e fica fora do Git. Consulte o formato no README.

O objetivo é reduzir a leitura repetida de código. A [política comum](../../AGENTS.md#graphify) orienta os agentes a consultar o grafo antes de explorar arquivos e confirmar os trechos relevantes no código. A [configuração do clone](../../README.md#graphify) explica a instalação, a consulta e a recuperação de um mapa defasado.

O [instalador](../../scripts/install-git-hooks.mjs) preserva o gate pré-commit e chama os hooks nativos. O [comando de atualização](../../scripts/graphify.mjs) restringe a rotina ao grafo local de código. A automação dispensa credenciais de IA. As regras do Git e do Graphify continuam válidas. Em ambiente isolado com acesso negado às exclusões globais, use o terminal do proprietário para atualizar o mapa sem alterar as permissões do perfil.

Validação em 17/12/2026. Os quatro hooks foram instalados e reconhecidos na reinstalação. Em um repositório isolado, o commit de uma função TypeScript tornou o símbolo consultável. No RVM, a atualização encontrou o agente de voz e o relatório indicou zero tokens de modelo. A segunda execução detectou sete arquivos modificados. O build passou, com 371 testes de aplicação e 14 do gate e da integração aprovados.

O Graphify sinalizou possível extração parcial em `scripts/jevPatch.ts`, `scripts/truthVerificationPatch.ts` e `test_edge.js`. Confira diretamente esses arquivos quando relevantes. A redução de contexto por consulta não mede a economia total de créditos de uma sessão.

## Atualização ao salvar e consulta obrigatória

O [monitor](../../scripts/graphify-watch.mjs) agrupa eventos durante três segundos e repete a análise se outro arquivo mudar enquanto ela estiver em curso. O pré-commit aguarda a sincronização. A [instalação por usuário](../../scripts/graphify-windows.mjs) iniciou o monitor do clone principal no Windows e registrou o início nos próximos logins com privilégios limitados. Ao mudar o monitor, reinstale a tarefa com `npm run graphify:watch:install`. Em outros ambientes, veja o [README](../../README.md#graphify).

Depois de ler o estado canônico, cada agente consulta `npm run graphify:query -- "<tema>"` antes de buscar contexto novo. Os hooks das IDEs verificam as leituras e buscas reconhecidas em clientes que os carregam e autorizam. A identificação de mudanças de assunto continua a cargo do agente. A consulta espera pela atualização do monitor e registra apenas a tentativa local. O mapa e os registros de controle permanecem ignorados pelo Git.

Em 17/12/2026, o monitor indexou uma função TypeScript temporária sem commit. O CLI devolveu o arquivo e a linha esperados. A remoção do arquivo eliminou o símbolo na atualização automática seguinte. O build e os 371 testes da aplicação passaram. Os testes de manutenção cobrem salvamentos próximos, nova edição durante uma atualização, repetição após falha, consultas por sessão e os formatos dos hooks. A validação dos protocolos usa eventos simulados e dispensa abrir as IDEs.

## Monitor do Windows em segundo plano · 18/12/2026

A tarefa de login abria o Node em um terminal visível. A versão atual inicia o monitor sem janela, conserva os privilégios limitados do usuário e mantém o terminal disponível na execução manual. A instalação substituiu o processo antigo. A inspeção do Windows confirmou um único monitor, sem janela principal nele ou no iniciador. O comando `npm run graphify:status` mostrou `background` e `ready`.

O registro anterior exibia `status null` e a tentativa seguinte concluiu a atualização. A causa da interrupção original ficou indeterminada. O limite de dez minutos agora conta os intervalos executados pelo monitor para tolerar a suspensão do Windows. Em caso de falha, o estado local registra o último diagnóstico e o horário. Sinais de encerramento, erros do CLI, mapa ausente e limite de tempo têm mensagens próprias. O build e os 29 testes de manutenção passaram.

## Verificação de 22/12/2026

O monitor estava em `ready` com zero falhas. A tarefa principal do Windows estava em `Running` e a de alertas em `Ready`. A consulta local encontrou `synchronize()`, `refreshGraph()` e `collectDeploySnapshot()` no mapa de 6.533 nós. O `graphify:update` detectou sete arquivos alterados entre 1.055 examinados, nenhum de código rastreado. O mapa permaneceu válido sem reconstrução nem extração semântica.

Antes do registro desta sessão, `graphify:deploy -- --refresh` confirmou as UIs 1–3, Pages e Gate CI em `e393f0e`, a UI 4 em `3c85ec8` com `@rvm/core` sincronizado e 15 funções ativas no Supabase com as migrações recentes em dia. O mapa e o índice de produção continuam locais e ignorados pelo Git.

## Estimativa de economia em 22/12/2026

Corte às 12h18min08s de Brasília na 118ª tentativa, incluindo a primeira consulta desta análise. Desde 18/12, o relatório local de `graphify:audit -- --json` contabilizou 104 sucessos, 13 falhas e uma consulta com mapa desatualizado. Pelos 4 bytes por token de `report()` em `scripts/graphify-audit.mjs`, as respostas de todas as tentativas somaram 506.645 bytes, cerca de 126.662 tokens. O saldo hipotético veio nulo. A auditoria não registrou leituras liberadas ou bloqueadas.

O ponto de equilíbrio estimado é de 1.218 tokens de leitura dispensada por sucesso, descontando os trechos que continuam necessários. Se cada sucesso dispensar 1.000, 2.000 ou 3.000 tokens, a economia líquida do período será de −22.662, 81.338 ou 185.338 tokens, respectivamente. O cálculo considera apenas respostas do grafo e leituras substituídas. O efeito na cobrança depende do plano e do cache.

Exemplo isolado de localização de `report()` na versão `55dce0c`. A consulta de 4.277 bytes e a função de 2.060 bytes somam 28,4% menos que os 8.851 bytes do arquivo inteiro. Uma busca direta já limitada à função custaria menos. O teste `graphify benchmark` estimou 1.615 tokens por consulta contra 435.533 para a leitura integral simulada do corpus. Essa referência teórica não mede o uso cotidiano.

### Atualização na 169ª tentativa de 22/12/2026

No acumulado desde 18/12, `npm run graphify:audit -- --json` registrou 151 sucessos, 13 falhas e 5 consultas com mapa desatualizado. As respostas somaram 801.929 bytes, cerca de 200.483 tokens pela estimativa de 4 bytes por token. Dividindo o total de todas as tentativas pelos 151 sucessos, chegamos ao ponto de equilíbrio de 1.328 tokens de leitura evitados por sucesso.

Se a busca direta exigisse 3.000 tokens por consulta e a confirmação do código após usar o grafo ainda exigisse 1.000, a economia de contexto seria de 22,4% pela fórmula `(3.000 − 1.000 − 200.483 / 151) / 3.000`. Com uma busca direta de 2.000 tokens e a mesma confirmação, o consumo aumentaria 16,4%. São cenários de leitura. Sem registros de leituras liberadas ou bloqueadas, o saldo hipotético permanece nulo. Para medir o impacto em créditos, seria preciso comparar tarefas equivalentes com e sem o grafo, incluindo o restante do contexto, as respostas do modelo e o cache.

## Confirmação do uso contínuo em 23/12/2026

A comparação com uma busca direta serve apenas para estimar o consumo de contexto. O fluxo obrigatório do [AGENTS.md](../../AGENTS.md) vale inclusive para consultas curtas. Verifique o monitor e o estado canônico, consulte o grafo em comando separado e confirme os trechos ativos indicados. Renove a consulta ao mudar de tema, completar oito leituras ou buscas, ou perder a validade da consulta. Se faltar contexto, exponha o resultado e a lacuna e aguarde autorização explícita por arquivo ou estratégia.

O Update local processou a pendência e o monitor voltou a `ready` com zero falhas. A consulta por `graphify-context.mjs` apontou `evaluateGraphifyContext()` em `scripts/graphify-context.mjs` e `inspect()` em `scripts/graphify-audit.mjs` para a verificação do limite. A auditoria local registrou 170 consultas e nenhuma leitura liberada ou bloqueada. O percentual de conformidade permanece indeterminado.

## Graphify Cloud MCP no Dot do ChatGPT · 24/12/2026

Homologada a integração gratuita (**plano Free `$0`, sem cartão**) do **Graphify Cloud MCP** (`https://api.graphify.com/mcp`) via plugin oficial da Graphify Labs no ChatGPT (`Allow low-risk`, OAuth), liberada para o **Dot do ChatGPT** com autorização explícita do operador.

- **Repositórios indexados (`main`)**: `EliezerRosa/RVM-Designacoes-Antigravity` (`f2b0882`, `6.387` nós, `15.506` conexões, `489` comunidades) e `EliezerRosa/rvm-desktop-ui` (`ecacc31`, `1.299` nós, `3.734` conexões, `71` comunidades) — total de **`7.686` nós e `19.240` conexões** (`list_repositories` e `graph_stats` validados ao vivo no Dot).
- **Escopo e isolamento**: o Dot consulta ambos os grafos na nuvem 24/7 sem depender do PC ligado nem da franquia do Codex, limitado estritamente ao que está em `origin/main` (verificado com `0` arquivos `.env`, `docs-local/` ou `graphify-out/` rastreados no GitHub). Alterações locais não commitadas e índices auxiliares (`pendencias.json`, `deploy-status.json`) seguem exclusivos do ambiente local.
- **Convivência**: o monitor local Windows (`RVM-Graphify-*`), `graphify:update`, `graphify:deploy` e `graphify:query` permanecem intocados como fonte primária nas IDEs locais.

