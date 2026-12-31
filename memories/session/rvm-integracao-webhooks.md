# RVM | Integrações de webhook: referência técnica compartilhável

ID de referência: RVM-INTEGRACAO-WEBHOOKS

Esta nota registra princípios técnicos gerais, não a configuração de um ambiente. A governança de releases, dados, credenciais, auditorias, evidências e decisões pertence ao acervo privado autorizado de cada implantação. Não incluir nele ou aqui valores de segredos em texto, dados pessoais, URLs autenticadas ou payloads reais.

## Distinções técnicas
- Autenticar chamadas de um consumidor à API do provedor é distinto de autenticar as notificações que o provedor envia ao receptor.
- A identificação de uma pessoa pelo cadastro local não é evidência criptográfica de origem da requisição.
- Um GET confirmando configuração não prova o caminho de entrega em execução: combinar read-back, evidência do transporte e resultados de negócio; comparar dados sensíveis apenas por verificação criptográfica agregada.
- Usar fixtures sintéticas para teste de autorização e restauração; preservar escopo, consentimento, idempotência, disponibilidade e os fluxos legítimos existentes.

## Z-API: precedência documentada
No produto Z-API Web, a configuração de recebimento normal e a configuração de recebimento incluindo mensagens próprias têm regras de precedência documentadas. Quando a segunda está habilitada, consultar o endpoint apropriado, preservar a semântica existente e verificar o destino efetivo. Referências públicas:
- https://developer.z-api.io/webhooks/on-message-received
- https://developer.z-api.io/webhooks/on-message-received-and-delivery
- https://developer.z-api.io/webhooks/update-notify-sent-by-me
- https://developer.z-api.io/instance/restart

## Continuidade entre IDEs
Todas as IDEs e agentes devem usar o mesmo grafo federado e as mesmas referências, confirmar commit/frescor, verificar o código, e seguir os gates e autorizações válidos para a implantação. Em ambiente local autorizado, consultar o índice privado docs-local/_ESTADO-LOCAL.md quando existir. Ausência do acervo privado não autoriza inferir estado, obter credenciais, alterar produção ou repetir testes reais.
CONCLUIDO: RVM-INTEGRACAO-WEBHOOKS - referência técnica geral documentada | id=RVM-INTEGRACAO-WEBHOOKS | arquivos=memories/session/rvm-integracao-webhooks.md | aceite=Referência compartilhável; governança operacional privada separada.
