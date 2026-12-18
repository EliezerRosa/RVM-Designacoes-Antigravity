---
trigger: always_on
description: Consulte o mapa local antes de buscar novo contexto técnico.
---

## Graphify

Após a leitura canônica, todos os agentes e subagentes usam, na raiz, `npm run graphify:query -- "<símbolo ou tema>"` antes de cada novo tema técnico. Confirme no código ativo os achados retornados. Antes de ir direto ao fonte sem consulta válida, apresente evidências, explique por que o arquivo é necessário e peça autorização explícita ao usuário. Aguarde a aprovação para cada arquivo. O monitor sincroniza ao salvar código/SQL e o gate antes do commit. `npm run graphify:update` permite sincronização manual. Nunca acione extração semântica, transcrição, rotulagem por IA ou processamento pago automaticamente.
