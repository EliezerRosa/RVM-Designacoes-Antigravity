---
name: graphify
description: AXIOMA IRREFUTÁVEL — Verificar monitor Graphify, viabilizar/efetivar Update+Deploy informando o quê/por quê, consultar o mapa local e pedir aval antes de qualquer alternativa
---

> [ROTACAO-APOSTILA-FUTURAS](../../memories/session/rotacao-apostila-futuras.md) · Apostila, motor e dropdown. Plano pendente de aval. Preservar a mensageria da troca principal e da publicação posterior. Silenciar apenas os ajustes futuros derivados ainda não publicados.

> [CAL-WEBCAL-MULTI-UI](../../memories/session/calendario-webcal-multi-ui.md) · Plano seguro pendente (Modelo A: assinatura viva `webcal://`/`.ics` desacoplada nas 4 UIs via Actions DAV `self` + delegação familiar, ondas `C0–C3`, 3 decisões abertas e prompt inicial no registro). Consultar com `npm run graphify:tasks -- CAL-WEBCAL-MULTI-UI`.
> [JEV-FINOPS-RVM](../../memories/session/jev-finops-rvm.md) · Reavaliar TypeSafe AI (Jev) apenas com evidências de custo e qualidade. Parecer e prompt original no registro. A adoção não é recomendada no cenário atual. Consultar com `npm run graphify:tasks -- JEV-FINOPS-RVM`.

# AXIOMA IRREFUTÁVEL — Consulta Obrigatória ao Graphify (`Update` + `Deploy` + `Query`)

1. **Verificar monitor e produção primeiro**: execute na raiz `npm run graphify:status` e confirme o monitor ativo (`status: 'ready'`, `failures: 0`) e a tarefa/serviço Windows `RVM-Graphify-*` em execução.
2. **Viabilizar e efetivar `Graphify Update` + `Graphify Deploy` (informando o quê e por quê)**: se o monitor estiver parado/falho ou o mapa estiver defasado, restaure (`npm run graphify:watch:install` se necessário) e efetive `npm run graphify:update` (AST local, `$0`); antes de diagnosticar produção e ao concluir entregas/pushes, efetive `npm run graphify:deploy -- --refresh` (`graphify-out/deploy-status.json`, fora do Git, `$0` de IA), **informando explicitamente ao usuário o que fez, o porquê e a paridade real (`HEAD` × produção)**.
3. **Consultar o grafo antes do código**: após a leitura canônica, antes de cada novo tema técnico (e a cada 8 leituras/buscas), execute na raiz `npm run graphify:query -- "<símbolo ou tema>"` e confirme os achados no código ativo.
4. **Grafo insuficiente → justificar e pedir aval**: caso entenda que o grafo não atende contexto suficiente, apresente evidências, explique por que não bastou e peça aval explícito do usuário antes de recorrer a qualquer alternativa (aguardando aprovação).
5. **Custo zero**: o monitor sincroniza ao salvar código/SQL e o gate antes do commit. Não execute processamento semântico, pago ou externo sem autorização explícita.
