# Contenção dos reconvites mensais M2/M3

O relatório M4 para CS, SRVM e Admin é um fluxo separado. Os reconvites diretos M2/M3 não vinham sendo observados e não devem voltar antes do aceite expresso, registrado separadamente.

Esta etapa retira os disparos legados do cron e torna inertes os dois botões antigos no webhook. Mantém M1, M4, os lembretes, as demais intenções do webhook, as UIs e o portal autenticado. Não altera banco nem outros repositórios. O portal é uma solicitação ativa de preferência, não um aceite de reconvites.

Teste focado: `node --import tsx --test src/services/legacyMonthlyReinviteIsolation.test.ts`. O teste do cron simula o banco e o envio; não aciona o WhatsApp. Não publicar automaticamente. A investigação histórica, o registro de autorização e uma nova automação ficam para os próximos PRs.
