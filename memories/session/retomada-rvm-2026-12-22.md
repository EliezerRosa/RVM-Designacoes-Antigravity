# Retomada do RVM em 22/12/2026

Verificação em `c193507` após a interrupção da conversa no Antigravity. O pedido foi conferir as pendências. Não houve checkpoint de implementação, alteração funcional, gravação no Supabase ou envio de WhatsApp. As escolhas abaixo continuam abertas. Consulta rápida com `npm run graphify:tasks -- retomada-rvm`.

## Delegação familiar

O [plano de contas vinculadas](../repo/plano-contas-vinculadas-familia-rvm-2026-12-22.md) traz quatro decisões na seção 5. O índice de tarefas reconhece tabelas das ondas U e F. Para que as decisões das ondas D também apareçam na consulta, os registros abaixo usam os marcadores do índice.

- PENDENTE: Definir se a delegação familiar inicial inclui S-4 além de confirmações e ausências. | id=FAM-ESCOPO | arquivos=src/core/secretariat/secretariatRepository.ts
- PENDENTE: Decidir se a recusa por delegado em parte DESIGNADA é direta com aviso ao titular ou retida para análise da liderança. | id=FAM-RECUSA
- PENDENTE: Decidir se a inversão FSM fica com o próprio participante ou admite pais de menores sem conta. | id=FAM-FSM
- PENDENTE: Definir a ordem das interfaces. O plano sugere gestão em UI 1 e UI 4 e uso na UI 3 antes da Conversa na UI 2. | id=FAM-UI
- BLOQUEADA: Delegação familiar D0–D3 aguarda as quatro decisões e autorização de implementação. D3 é opcional. | id=FAM-ONDAS | depende=FAM-ESCOPO,FAM-RECUSA,FAM-FSM,FAM-UI | arquivos=src/core/secretariat/secretariatService.ts,src/core/actions/secretariatHandlers.ts

No Supabase havia zero delegações e a função `family_list_my_context` ainda não existia. S-4, ausências e apoio já usam `is_active_family_delegate`. A consulta de partes, as duas funções de confirmação do portal e o calendário ainda não chamam esse verificador diretamente. Em `secretariatRepository.ts` e na função `secretariat_set_family_delegation` em produção, omitir as permissões habilita as três. Na implementação, informar cada permissão explicitamente para respeitar o consentimento.

## Cadastro e verificação de tipos

- PENDENTE: Sanear um spouseId órfão após autorização e revisar cinco perfis de publicador sem vínculo. Conferir novamente antes de alterar dados. | id=FAM-CADASTRO | arquivos=src/types.ts
- PENDENTE: Dívida TypeScript de 297 erros em 82 arquivos. A correção aguarda definição de escopo. | id=RVM-TS | arquivos=src/features/mobile/ui/ActionRunnerSheet.tsx,src/features/conversa/core/cardPlanner.ts,src/features/conversa/ports/queryPort.ts,src/components/PushOnboardingPortal.tsx

Há também um perfil de administrador sem vínculo, a validar separadamente como possível conta técnica. O comando `npm run type-check` terminou com código 1. Os arquivos acima concentram, na ordem, 30, 27, 20 e 12 erros. São 89 dos 297 diagnósticos.

## Piloto de reconvite

`rvm-reinvite-pilot` v1 publicado e sem intervenção. A consulta de produção apontou zero consentimentos vigentes, zero registros de disparo e nenhum cron ativo identificado para o piloto. A função exige lista autorizada, envio habilitado e solicitação explícita de envio. Os valores das variáveis de ambiente não foram consultados. Não ativar o piloto nesta retomada.
