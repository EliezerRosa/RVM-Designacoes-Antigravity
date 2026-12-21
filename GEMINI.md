@AGENTS.md

## AXIOMA IRREFUTÁVEL — Uso Obrigatório do Graphify (Todas as IDEs e Modelos)

1. **Verificar o monitor primeiro**: antes de qualquer busca técnica, execute na raiz `npm run graphify:status` e confirme o monitor ativo (`status: 'ready'`) e a tarefa/serviço Windows `RVM-Graphify-*` ativa.
2. **Viabilizar e efetivar o update do Graphify (informando o quê e por quê)**: se o monitor estiver parado/falho ou houver mudanças/defasagem no mapa, restaure (`npm run graphify:watch:install` se necessário) e efetive `npm run graphify:update` antes de prosseguir, **informando explicitamente ao usuário o que fez e por quê**.
3. **Consultar o grafo antes do código**: após a leitura canônica, todos os agentes/subagentes executam na raiz `npm run graphify:query -- "<símbolo ou tema>"` antes de cada novo tema técnico (e a cada 8 leituras/buscas) e confirmam nos trechos ativos.
4. **Grafo insuficiente → justificar e pedir aval**: se entender que o grafo não atende contexto suficiente, NÃO prossiga com alternativas por conta própria — apresente evidências, explique por que o grafo não bastou e peça aval explícito do usuário (aguardando aprovação antes de continuar).
5. **Custo zero**: o monitor sincroniza ao salvar código/SQL e o gate antes do commit. Nunca execute processamento semântico, pago ou externo automaticamente.
