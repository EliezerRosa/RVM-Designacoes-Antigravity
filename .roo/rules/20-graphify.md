# AXIOMA IRREFUTÁVEL — Uso Obrigatório do Graphify

1. **Sempre verificar o monitor de atualização**: antes de buscar contexto técnico, execute na raiz `npm run graphify:status` e confirme o monitor ativo (`status: 'ready'`) e a tarefa/serviço Windows `RVM-Graphify-*` em execução. Se parado/falho, avise e restaure antes de seguir.
2. **Consultar o grafo antes do código**: após a leitura canônica, todos os agentes/subagentes executam na raiz `npm run graphify:query -- "<símbolo ou tema>"` antes de cada novo tema técnico (e a cada 8 leituras/buscas) e confirmam no código ativo.
3. **Grafo insuficiente → explicar e pedir aval**: caso entenda que o grafo não atende contexto suficiente, NÃO prossiga com alternativas por conta própria — apresente evidências, explique por que o grafo não bastou e peça aval explícito ao usuário, aguardando aprovação antes de continuar.
4. **Sincronização & custo zero**: o monitor sincroniza ao salvar código/SQL e o gate antes do commit (`npm run graphify:update` para recuperação manual). Nunca execute processamento semântico, pago ou externo automaticamente.
