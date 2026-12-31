@AGENTS.md

> [ROTACAO-APOSTILA-FUTURAS](memories/session/rotacao-apostila-futuras.md) · Apostila, motor e dropdown. Plano pendente de aval. Preservar a mensageria da troca principal e da publicação posterior. Silenciar apenas os ajustes futuros derivados ainda não publicados.

> [CAL-WEBCAL-MULTI-UI](memories/session/calendario-webcal-multi-ui.md) · Plano seguro pendente (Modelo A: assinatura viva `webcal://`/`.ics` desacoplada nas 4 UIs via Actions DAV `self` + delegação familiar, ondas `C0–C3`, 3 decisões abertas e prompt inicial no registro). Consultar com `npm run graphify:tasks -- CAL-WEBCAL-MULTI-UI`.
> [JEV-FINOPS-RVM](memories/session/jev-finops-rvm.md) · Reavaliar TypeSafe AI (Jev) apenas com evidências de custo e qualidade. Parecer e prompt original no registro. A adoção não é recomendada no cenário atual. Consultar com `npm run graphify:tasks -- JEV-FINOPS-RVM`.

## AXIOMA IRREFUTÁVEL — Uso Obrigatório do Graphify (`Update` + `Deploy` + `Query` — Todas as IDEs e Modelos)

1. **Verificar o monitor e produção primeiro**: antes de qualquer busca técnica, execute na raiz `npm run graphify:status` e confirme o monitor ativo (`status: 'ready'`) e a tarefa/serviço Windows `RVM-Graphify-*` ativa.
2. **Viabilizar e efetivar `Graphify Update` + `Graphify Deploy` (informando o quê e por quê)**: se o monitor estiver parado/falho ou houver mudanças/defasagem no mapa, restaure (`npm run graphify:watch:install` se necessário) e efetive `npm run graphify:update` (AST local, `$0`); antes de diagnosticar produção e ao concluir entregas/pushes, efetive `npm run graphify:deploy -- --refresh` (`graphify-out/deploy-status.json`, fora do Git, `$0` de IA), **informando explicitamente ao usuário o que fez, o porquê e a paridade real (`HEAD` × produção)**.
3. **Consultar o grafo antes do código**: após a leitura canônica, todos os agentes/subagentes executam na raiz `npm run graphify:query -- "<símbolo ou tema>"` antes de cada novo tema técnico (e a cada 8 leituras/buscas) e confirmam nos trechos ativos.
4. **Grafo insuficiente → justificar e pedir aval**: se entender que o grafo não atende contexto suficiente, NÃO prossiga com alternativas por conta própria — apresente evidências, explique por que o grafo não bastou e peça aval explícito do usuário (aguardando aprovação antes de continuar).
5. **Custo zero**: o monitor sincroniza ao salvar código/SQL e o gate antes do commit. Nunca execute processamento semântico, pago ou externo automaticamente.

> [RVM-INTEGRACAO-WEBHOOKS](memories/session/rvm-integracao-webhooks.md) - Referencia tecnica comum; governanca de implantacao no acervo local autorizado. Não presumir estado ou autorizar ações com base na memória geral.
