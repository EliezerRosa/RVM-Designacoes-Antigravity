# Retomada do RVM em 22/12/2026

Verificação em `c193507` após a interrupção da conversa no Antigravity. O pedido foi conferir as pendências. Não houve checkpoint de implementação, alteração funcional, gravação no Supabase ou envio de WhatsApp. As escolhas abaixo continuam abertas. Consulta rápida com `npm run graphify:tasks -- retomada-rvm`.

## Delegação familiar

O [plano de contas vinculadas](../repo/plano-contas-vinculadas-familia-rvm-2026-12-22.md) traz quatro decisões na seção 5. O índice de tarefas reconhece tabelas das ondas U e F. Para que as decisões das ondas D também apareçam na consulta, os registros abaixo usam os marcadores do índice.

- CONCLUIDA: Escopo inicial da delegação familiar definido: todas as 3 permissões (`confirm`, `report`, `absence`). | id=FAM-ESCOPO | arquivos=src/core/secretariat/secretariatRepository.ts
- CONCLUIDA: Recusa por delegado em parte DESIGNADA será retida para revisão humana da liderança (igual App-Terceiros). | id=FAM-RECUSA
- CONCLUIDA: Inversão FSM mantida exclusiva do próprio titular/parceiro afetado (delegado não inverte papéis). | id=FAM-FSM
- CONCLUIDA: Ordem/escopo de entrega aprovado: D0 + D1 + D2 completo (UI 1, UI 2, UI 3 e UI 4), deixando D3 para depois. | id=FAM-UI
- PENDENTE: Executar Delegação Familiar Ondas D0 + D1 + D2 conforme decisões aprovadas acima (D3 adiada). | id=FAM-ONDAS | arquivos=src/core/secretariat/secretariatService.ts,src/core/actions/secretariatHandlers.ts

No Supabase havia zero delegações e a função `family_list_my_context` ainda não existia. S-4, ausências e apoio já usam `is_active_family_delegate`. A consulta de partes, as duas funções de confirmação do portal e o calendário ainda não chamam esse verificador diretamente. Em `secretariatRepository.ts` e na função `secretariat_set_family_delegation` em produção, omitir as permissões habilita as três. Na implementação, informar cada permissão explicitamente para respeitar o consentimento.

## Cadastro e verificação de tipos

- PENDENTE: Revisar cinco perfis de publicador sem `publisher_id` vinculado (`spouseId` órfão `#64` já saneado para `null` em 2026-12-22). | id=FAM-CADASTRO | arquivos=src/types.ts
- CONCLUIDA: Dívida TypeScript zerada (`297 → 0` erros em `npm run type-check`, `419/419` testes, `vite build` Exit 0). | id=RVM-TS | arquivos=src/features/mobile/ui/ActionRunnerSheet.tsx,src/features/conversa/core/cardPlanner.ts,src/features/conversa/ports/queryPort.ts,src/components/PushOnboardingPortal.tsx

Há também um perfil de administrador sem vínculo, a validar separadamente como possível conta técnica. O comando `npm run type-check` terminou com código 1. Os arquivos acima concentram, na ordem, 30, 27, 20 e 12 erros. São 89 dos 297 diagnósticos.

## Piloto de reconvite

`rvm-reinvite-pilot` v1 publicado e sem intervenção. A consulta de produção apontou zero consentimentos vigentes, zero registros de disparo e nenhum cron ativo identificado para o piloto. A função exige lista autorizada, envio habilitado e solicitação explícita de envio. Os valores das variáveis de ambiente não foram consultados. Não ativar o piloto nesta retomada.
