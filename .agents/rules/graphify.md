---
trigger: always_on
description: Consulte o mapa local antes de buscar novo contexto técnico.
---

## Graphify

Após a leitura canônica, todos os agentes e subagentes usam, na raiz, `npm run graphify:query -- "<símbolo ou tema>"` antes de cada novo tema técnico. Confirme no código ativo os achados retornados. Sem resultado, indisponibilidade, reparo da ferramenta ou opt-out explícito do usuário, avise e use busca pontual. O monitor sincroniza ao salvar código/SQL e o gate antes do commit. `npm run graphify:update` permite sincronização manual. Nunca acione extração semântica, transcrição, rotulagem por IA ou processamento pago automaticamente.
