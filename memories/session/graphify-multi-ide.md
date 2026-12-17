# Graphify entre IDEs · 17/12/2026

O objetivo é reduzir a leitura repetida de código. A [política comum](../../AGENTS.md#graphify) orienta os agentes a consultar o grafo antes de explorar arquivos e confirmar os trechos relevantes no código. A [configuração do clone](../../README.md#graphify) explica a instalação, a consulta e a recuperação de um mapa defasado.

O [instalador](../../scripts/install-git-hooks.mjs) preserva o gate pré-commit e chama os hooks nativos. O [comando de atualização](../../scripts/graphify.mjs) restringe a rotina ao grafo local de código. A automação dispensa credenciais de IA. As regras do Git e do Graphify continuam válidas. Em ambiente isolado com acesso negado às exclusões globais, use o terminal do proprietário para atualizar o mapa sem alterar as permissões do perfil.

Validação em 17/12/2026. Os quatro hooks foram instalados e reconhecidos na reinstalação. Em um repositório isolado, o commit de uma função TypeScript tornou o símbolo consultável. No RVM, a atualização encontrou o agente de voz e o relatório indicou zero tokens de modelo. A segunda execução detectou sete arquivos modificados. O build passou, com 371 testes de aplicação e 14 do gate e da integração aprovados.

O Graphify sinalizou possível extração parcial em `scripts/jevPatch.ts`, `scripts/truthVerificationPatch.ts` e `test_edge.js`. Confira diretamente esses arquivos quando relevantes. A redução de contexto por consulta não mede a economia total de créditos de uma sessão.
