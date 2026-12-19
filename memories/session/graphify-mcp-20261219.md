
## Graphify MCP em 19/12/2026

Em 19/12/2026, o servidor local rvm_graphify voltou a responder após instalar graphifyy[mcp]==0.9.112 no ambiente uv da ferramenta. Na nova sessão do Codex, `graph_stats` respondeu com 6.358 nós e 15.220 arestas. O monitor estava em `background` e `ready`. O MCP informou a referência `89d0cb3`, anterior à revisão consultada (`7eba36f`). Conferir a atualização do mapa ao investigar as mudanças posteriores na Z-API.

### Conferência da fila em 19/12/2026

O índice de `npm.cmd run graphify:tasks` continha 35 registros. Havia uma próxima etapa, duas pendências, um item opcional, 20 itens para revisão, duas decisões, nove conclusões e nenhum bloqueio.

- [Plano 2, U4 e U5](../repo/plano-sync-funcional-e-ux-multi-ui-2026-12-11.md#L63) — Na U4, trocar IDs por busca por nome no celular e oferecer quatro atalhos por perfil e controle administrativo dos metadados no Conversa. A U5 é opcional.
- [Relatórios, I-1 e I-5](../../.agents/workflows/rm-invariants.intent.md) — A última definição de `rm.v_s1_consolidation` nas migrações agrupa por ano e mês de referência, sem aplicar `late_consolidation_period`. Não foi localizada a visão `v_s4_annual` por ano de serviço nas migrações. O levantamento cobre o repositório. O banco de produção não foi consultado.
- As 20 marcações para revisão incluem 12 perguntas de processo, cinco critérios da UI 3 e três comentários em código ou testes. Verificar a origem antes de tratá-las como trabalho de implementação.

Validação local em 19/12/2026 — 384 testes passaram em 28 suítes. O build Vite terminou com avisos de empacotamento. Somente a documentação foi alterada.
