---
trigger: always_on
description: AXIOMA IRREFUTÁVEL — Verificar monitor Graphify, viabilizar/efetivar Update+Deploy informando o quê/por quê, consultar o mapa antes do código e pedir aval se o grafo não atender contexto suficiente.
---

> [ROTACAO-APOSTILA-FUTURAS](../../memories/session/rotacao-apostila-futuras.md) · Apostila, motor e dropdown. Plano pendente de aval. Preservar a mensageria da troca principal e da publicação posterior. Silenciar apenas os ajustes futuros derivados ainda não publicados.

> [CAL-WEBCAL-MULTI-UI](../../memories/session/calendario-webcal-multi-ui.md) · Plano seguro pendente (Modelo A: assinatura viva `webcal://`/`.ics` desacoplada nas 4 UIs via Actions DAV `self` + delegação familiar, ondas `C0–C3`, 3 decisões abertas e prompt inicial no registro). Consultar com `npm run graphify:tasks -- CAL-WEBCAL-MULTI-UI`.
> [JEV-FINOPS-RVM](../../memories/session/jev-finops-rvm.md) · Reavaliar TypeSafe AI (Jev) apenas com evidências de custo e qualidade. Parecer e prompt original no registro. A adoção não é recomendada no cenário atual. Consultar com `npm run graphify:tasks -- JEV-FINOPS-RVM`.

## AXIOMA IRREFUTÁVEL — Uso Obrigatório do Graphify (`Update` + `Deploy` + `Query` — Todas as IDEs e Modelos)

1. **Verificar o monitor de atualização e produção (SEMPRE primeiro)**: antes de qualquer investigação técnica, execute na raiz `npm run graphify:status` e confirme o monitor ativo (`status: 'ready'`, `failures: 0`) e a tarefa/serviço Windows `RVM-Graphify-*` ativa.
2. **Viabilizar e efetivar `Graphify Update` + `Graphify Deploy` (informando o quê e por quê)**: se o monitor estiver parado/falho ou o mapa estiver defasado frente a mudanças recentes, restaure (`npm run graphify:watch:install` se necessário) e efetive `npm run graphify:update` (AST local, `$0`); antes de diagnosticar produção e ao concluir entregas/pushes, efetive `npm run graphify:deploy -- --refresh` (`graphify-out/deploy-status.json`, fora do Git, `$0` de IA), **informando explicitamente ao usuário o que foi feito, o porquê e a paridade real (`HEAD` × produção)**.
3. **Consultar o grafo antes do código**: após a leitura canônica, todos os agentes e subagentes executam na raiz `npm run graphify:query -- "<símbolo ou tema>"` antes de cada novo tema técnico (e a cada 8 leituras/buscas) e confirmam no código ativo os achados retornados.
4. **Grafo insuficiente → justificar e pedir aval**: caso entenda que o grafo não atende contexto suficiente, é PROIBIDO recorrer a alternativas (leitura direta sem consulta válida, busca ampla/`grep` ou outros meios) sem aval — apresente evidências do retorno do grafo, explique por que não é suficiente e peça autorização explícita ao usuário, aguardando aprovação antes de continuar.
5. **Sincronização & custo zero**: o monitor sincroniza ao salvar código/SQL e o gate antes do commit. Nunca acione extração semântica, transcrição, rotulagem com IA ou processamento pago automaticamente.

> [RVM-INTEGRACAO-WEBHOOKS](../../memories/session/rvm-integracao-webhooks.md) - Referencia tecnica comum; governanca de implantacao no acervo local autorizado. Não presumir estado ou autorizar ações com base na memória geral.
