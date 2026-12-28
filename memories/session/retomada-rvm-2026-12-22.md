# Retomada do RVM em 22/12/2026

Verificação em `c193507` após a interrupção da conversa no Antigravity. O pedido foi conferir as pendências. Não houve checkpoint de implementação, alteração funcional, gravação no Supabase ou envio de WhatsApp. As escolhas abaixo continuam abertas. Consulta rápida com `npm run graphify:tasks -- retomada-rvm`.

## Delegação familiar

O [plano de contas vinculadas](../repo/plano-contas-vinculadas-familia-rvm-2026-12-22.md) traz quatro decisões na seção 5. O índice de tarefas reconhece tabelas das ondas U e F. Para que as decisões das ondas D também apareçam na consulta, os registros abaixo usam os marcadores do índice.

- CONCLUIDA: Escopo inicial da delegação familiar definido: todas as 3 permissões (`confirm`, `report`, `absence`). | id=FAM-ESCOPO | arquivos=src/core/secretariat/secretariatRepository.ts
- CONCLUIDA: Recusa por delegado em parte DESIGNADA será retida para revisão humana da liderança (igual App-Terceiros). | id=FAM-RECUSA
- CONCLUIDA: Inversão FSM mantida exclusiva do próprio titular/parceiro afetado (delegado não inverte papéis). | id=FAM-FSM
- CONCLUIDA: Ordem/escopo de entrega aprovado: D0 + D1 + D2 completo (UI 1, UI 2, UI 3 e UI 4), deixando D3 para depois. | id=FAM-UI
- CONCLUIDA: Delegação Familiar Ondas D0 + D1 + D2 implementadas e validadas (SQL `20261222181849_family_delegation_d0_d1.sql`, `@rvm/core` 122 ações DAV e UIs 1/2/3/4; D3 opcional adiada). | id=FAM-ONDAS | arquivos=supabase/migrations/20261222181849_family_delegation_d0_d1.sql,src/core/secretariat/secretariatService.ts,src/core/actions/secretariatHandlers.ts

No Supabase foi aplicada a migration `20261222181849_family_delegation_d0_d1.sql` (`family_list_my_context`, `get_family_workbook_parts`, `create_confirmation_portal_token`, `submit_confirmation_portal_response` com retenção para liderança em recusa de parte `DESIGNADA` por delegado e `calendar_get_my_feed`). O núcleo DAV passou a `122` ações (`directory.listFamilyDelegations`, `self.getFamilyContext`, `self.setFamilyDelegation`), com recibo espelho best-effort no WhatsApp para titular e delegado, mantendo inversão FSM estritamente exclusiva do próprio participante. As 4 UIs receberam seletores/gestores condicionais preservando `V-3` e `V-8`.

## Cadastro e verificação de tipos

- CONCLUIDA: Cinco contas de publicador sem vínculo excluídas atomicamente em 26/12 mediante autorização; zero perfis de publicador sem vínculo confirmados em 28/12. Administrador separado preservado. | id=FAM-CADASTRO | arquivos=src/types.ts
- CONCLUIDA: Dívida TypeScript zerada (`297 → 0` erros em `npm run type-check`, `vite build` Exit 0 nos dois repositórios). | id=RVM-TS | arquivos=src/features/mobile/ui/ActionRunnerSheet.tsx,src/features/conversa/core/cardPlanner.ts,src/features/conversa/ports/queryPort.ts,src/components/PushOnboardingPortal.tsx

Há também um perfil de administrador sem vínculo, a validar separadamente como possível conta técnica. A dívida TypeScript anterior (`297` diagnósticos em 82 arquivos) foi integralmente zerada em `72ab64e` e mantida em `0` após as Ondas D0 + D1 + D2.

## Piloto de reconvite

`rvm-reinvite-pilot` v1 publicado e sem intervenção. A consulta de produção apontou zero consentimentos vigentes, zero registros de disparo e nenhum cron ativo identificado para o piloto. A função exige lista autorizada, envio habilitado e solicitação explícita de envio. Os valores das variáveis de ambiente não foram consultados. Não ativar o piloto nesta retomada.
