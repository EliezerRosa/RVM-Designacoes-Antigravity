---
name: graphify
description: AXIOMA IRREFUTÁVEL — Verificar monitor Graphify, viabilizar/efetivar update informando o quê/por quê, consultar o mapa local e pedir aval antes de qualquer alternativa
---

# AXIOMA IRREFUTÁVEL — Consulta Obrigatória ao Graphify

1. **Verificar monitor primeiro**: execute na raiz `npm run graphify:status` e confirme o monitor ativo (`status: 'ready'`, `failures: 0`) e a tarefa/serviço Windows `RVM-Graphify-*` em execução.
2. **Viabilizar e efetivar o update do Graphify (informando o quê e por quê)**: se o monitor estiver parado/falho ou o mapa estiver defasado, restaure (`npm run graphify:watch:install` se necessário) e efetive `npm run graphify:update` antes de prosseguir, **informando explicitamente ao usuário o que fez e por quê**.
3. **Consultar o grafo antes do código**: após a leitura canônica, antes de cada novo tema técnico (e a cada 8 leituras/buscas), execute na raiz `npm run graphify:query -- "<símbolo ou tema>"` e confirme os achados no código ativo.
4. **Grafo insuficiente → justificar e pedir aval**: caso entenda que o grafo não atende contexto suficiente, apresente evidências, explique por que não bastou e peça aval explícito do usuário antes de recorrer a qualquer alternativa (aguardando aprovação).
5. **Custo zero**: o monitor sincroniza ao salvar código/SQL e o gate antes do commit. Não execute processamento semântico, pago ou externo sem autorização explícita.
