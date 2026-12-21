@AGENTS.md

## AXIOMA IRREFUTÁVEL — Uso Obrigatório do Graphify (Todas as IDEs e Modelos)

1. **Verificar o monitor primeiro**: antes de qualquer busca técnica, execute na raiz `npm run graphify:status` e confirme o monitor ativo (`status: 'ready'`) e a tarefa/serviço Windows `RVM-Graphify-*` ativa. Se parado/falho, avise e restaure antes de continuar.
2. **Consultar o grafo antes do código**: após a leitura canônica, todos os agentes/subagentes executam na raiz `npm run graphify:query -- "<símbolo ou tema>"` antes de cada novo tema técnico (e a cada 8 leituras/buscas) e confirmam nos trechos ativos.
3. **Grafo insuficiente → justificar e pedir aval**: se entender que o grafo não atende contexto suficiente, NÃO prossiga com alternativas por conta própria — apresente evidências, explique por que o grafo não bastou e peça aval explícito do usuário (aguardando aprovação antes de continuar).
4. **Custo zero**: o monitor sincroniza ao salvar código/SQL e o gate antes do commit (`npm run graphify:update` para recuperação manual). Nunca execute processamento semântico, pago ou externo automaticamente.
