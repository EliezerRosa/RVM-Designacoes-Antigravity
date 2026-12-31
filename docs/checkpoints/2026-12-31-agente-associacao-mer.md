# Bancada: associação literal de sujeitos na UI1

## Fonte e limites

Os desenhos MER em docs/database_model.excalidraw, database_modelANT.excalidraw e docs/database_model_view.html são recortes, não prova de um catálogo integral automatizado. Migrações M0–M2 materializam o núcleo; canonicalPublisherContract, actionRegistry, intentCatalogData e handlers ativos determinam a semântica. S-89 e S-140 são funcionalidades/documentos, não novas entidades de banco. Não há geração de SQL nem acesso genérico a tabelas.

O resolvedor puro src/lib/agent/literalSubject.ts mapeia apenas sujeitos/aliases literais para objetos semânticos fechados. O módulo compartilhável entre UI1 e UI2 não integra o pacote de motor @rvm/core da UI4. UI1 é um adaptador que usa as operações existentes:

- publicadores: QUERY_PUBLISHER_LIST, e nome/alias admitido: QUERY_PUBLISHER_PROFILE com ID exato e escopo revalidado;
- apostila, eventos especiais, necessidades locais, territórios, vínculos pendentes e importação de apostila: SHOW_MODAL pelo guarda existente, sem executar gravações;
- parte com título/tipo real na semana em foco: selecionar o objeto existente, sem alterar designação;
- designações/partes: opções de consultar semana, partes vagas ou minhas designações, conforme o contexto e permissões;
- S-89: abrir modal existente; S-140: visualizar o documento; agenda ou minhas designações: abrir a mesma janela pessoal já disponível;
- S-4/Relatório Mensal: orientar a aba existente, sem inventar um modal do Agente ou enviar relatório.

Nomes completos e aliases admitidos têm precedência; token exato e múltiplos candidatos exigem escolha, nunca aproximação por substring. A enquete mostra somente opções autorizadas, revalida identidade, disponibilidade e semana ao selecionar, cancela se o contexto mudou e não executa registros indistinguíveis. Reconhecimento literal não autoriza mutação, envio, publicação, exclusão, aprovação ou atribuição. Interpretar texto fora desta cobertura permanece no fluxo preexistente. Não se afirma cobertura completa de todo o MER nem reconhecimento irrestrito de linguagem natural.

## Handy + Decider + RAG (etapa posterior, não instalada)

UI2 já possui L0 determinístico, L1 cache, L1.5 matcher local e L2 externo via /api/conversa-nlu; sua knowledgePort usa contexto e permissões. Isso não comprova um RAG vetorial completo nem custo zero do L2. UI1 tem voz experimental com LocalOllamaModel restrito ao loopback e adaptador de ferramentas, não Handy. Não foi identificada integração de um Decider externo no código ativo. A possibilidade futura é Handy local como entrada de texto, resolvedor compartilhado como primeira decisão, opções ao usuário diante de ambiguidade e, só com autorização e custo comprovadamente zero, Decider e recuperação RAG restrita ao perfil/tenant. Dados pastorais ficam fora da transmissão, a fonte é autorizada e a ação/permite continua determinística. Nenhuma instalação Handy, chamada externa, índice com dados reais ou alteração UI2 foi realizada nesta bancada.
