# AXIOMA IRREFUTÁVEL — Uso Obrigatório do Graphify

1. **Sempre verificar o monitor de atualização**: antes de buscar contexto técnico, execute na raiz `npm run graphify:status` e confirme o monitor ativo (`status: 'ready'`) e a tarefa/serviço Windows `RVM-Graphify-*` em execução.
2. **Viabilizar e efetivar o update do Graphify (informando o quê e por quê)**: se o monitor estiver parado/falho ou o mapa estiver defasado, restaure (`npm run graphify:watch:install` se necessário) e efetive `npm run graphify:update` antes de prosseguir, **informando explicitamente ao usuário o que fez e por quê**.
3. **Consultar o grafo antes do código**: após a leitura canônica, todos os agentes/subagentes executam na raiz `npm run graphify:query -- "<símbolo ou tema>"` antes de cada novo tema técnico (e a cada 8 leituras/buscas) e confirmam no código ativo.
4. **Grafo insuficiente → explicar e pedir aval**: caso entenda que o grafo não atende contexto suficiente, NÃO prossiga com alternativas por conta própria — apresente evidências, explique por que o grafo não bastou e peça aval explícito ao usuário, aguardando aprovação antes de continuar.
5. **Sincronização & custo zero**: o monitor sincroniza ao salvar código/SQL e o gate antes do commit. Nunca execute processamento semântico, pago ou externo automaticamente.
