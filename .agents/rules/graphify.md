---
trigger: always_on
description: AXIOMA IRREFUTÁVEL — Verificar monitor Graphify, consultar o mapa antes do código e pedir aval se o grafo não atender contexto suficiente.
---

## AXIOMA IRREFUTÁVEL — Uso Obrigatório do Graphify (Todas as IDEs e Modelos)

1. **Verificar o monitor de atualização (SEMPRE primeiro)**: antes de qualquer investigação técnica, execute na raiz `npm run graphify:status` e confirme o monitor ativo (`status: 'ready'`, `failures: 0`) e a tarefa/serviço Windows `RVM-Graphify-*` ativa. Se estiver parado ou com falha, avise o usuário e restaure antes de seguir.
2. **Consultar o grafo antes do código**: após a leitura canônica, todos os agentes e subagentes executam na raiz `npm run graphify:query -- "<símbolo ou tema>"` antes de cada novo tema técnico (e a cada 8 leituras/buscas) e confirmam no código ativo os achados retornados.
3. **Grafo insuficiente → justificar e pedir aval**: caso entenda que o grafo não atende contexto suficiente, é PROIBIDO recorrer a alternativas (leitura direta sem consulta válida, busca ampla/`grep` ou outros meios) sem aval — apresente evidências do retorno do grafo, explique por que não é suficiente e peça autorização explícita ao usuário, aguardando aprovação antes de continuar.
4. **Sincronização & custo zero**: o monitor sincroniza ao salvar código/SQL e o gate antes do commit (`npm run graphify:update` para recuperação manual). Nunca acione extração semântica, transcrição, rotulagem com IA ou processamento pago automaticamente.
