# Piloto isolado de reconvites

A etapa de contenção permanece. A nova rotina não altera o cron de lembretes, não usa a fila compartilhada e não recebe respostas automáticas que mudem o rodízio. Não há agendamento nem implantação nesta entrega. O portal de consentimento está desligado por padrão; aparece em Minhas Designações com `VITE_RVM_REINVITE_CONSENT=1`, depois de validar as migrações em homologação. Só o titular autenticado e vinculado ao portal pode registrar o aceite; o acesso de administrador ao portal de outra pessoa não vale como aceite dela.

## Ordem para homologação, com autorização separada

1. Aplicar as duas migrações no ambiente **de teste**, não em produção. Usar titulares e telefones fictícios; habilitar apenas o bloco de consentimento na compilação de teste. Conferir que indeferir ou revogar não muda o cadastro de participação.
2. Implantar a função separada `rvm-reinvite-pilot` em teste. Invocação de servidor autenticada com credencial service role e lista **explícita** em `RVM_REINVITE_PILOT_ALLOWLIST` (até 20 IDs). Sem lista, sem público. Não expor essa credencial ao navegador.
3. Por padrão, a resposta traz apenas contagens da simulação. Envio exige **as duas condições**: `RVM_REINVITE_PILOT_SEND=1` no backend e o modo explícito na chamada, além da lista aprovada e do aceite vigente. Revalida consentimento e status antes de cada chamada ao provedor. Nenhum histórico legado é reprocessado; a chave é exclusiva para o ciclo corrente.
4. Não ligar envio real sem revisão de mensagem, público e cadência. Um estado `sending` ou `uncertain` requer conferência manual e nunca é reenviado automaticamente. A checagem precede a chamada externa; um aceite revogado após o provedor aceitar a mensagem não permite recolher a entrega. Se houver problema, desligar o piloto e preservar o registro; não restaurar M2/M3.
5. Diagnóstico histórico da entrega M2/M3 permanece separado da liberação. O fato de M4 ter sido recebido não prova envio direto aos publicadores.

Verificações: teste de decisão do piloto com transporte falso; teste da migração em PostgreSQL descartável; teste da troca desatualizada; build e suíte do RVM. Vercel e Supabase registram implantações separadamente.

## Agendamento de simulacao

O arquivo opcional `scripts/rvm-reinvite-pilot-schedule.sql` registra apenas uma simulacao diaria (13h20 UTC), com pg_cron/pg_net/Vault e uma autorizacao de sessao explicita. Esta fora das migracoes e nao foi aplicado. O job nao consegue enviar mesmo se a flag do backend mudar, pois omite o modo de envio. Rode o smoke SQL apenas num banco PostgreSQL vazio e descartavel chamado `rvm_reinvite_test`: `psql -X -v ON_ERROR_STOP=1 -d rvm_reinvite_test -f scripts/rvm-reinvite-sql-smoke.sql`.
