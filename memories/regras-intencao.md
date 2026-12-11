# Regras de Intenção do Projeto RVM

> Fontes canônicas (prevalecem sobre o código): `.agents/workflows/visao-arquitetural-rvm.intent.md` (V-1…V-8),
> `.agents/workflows/motor-invariants.intent.md` (M-0…M-12), `rm-invariants.intent.md` (I-0…I-7),
> `supabase-migration.intent.md`, `deploy-and-validate.intent.md`, `rotate-secrets.intent.md`, `AGENTS.md`, `_ESTADO-ATUAL.md`.
> **Nota sobre o Jev (`typesafe/jev`)**: O uso do Jev como gate de diffs foi idealizado para a futura extensão do projeto **`idd-ide`**. Por ora, **não** usar `scripts/jev-check.mjs` nas sessões do RVM Designações.

## Regras de negócio
- Motor: não introduzir score numérico/aditivo; a decisão é por faixa (bucket) e ordem lexicográfica estrita (M-0).
- Motor: gates absolutos não relaxáveis — elegibilidade estrutural, disponibilidade, uma parte por semana (exceto Oração Final) (M-0).
- Diff em `eligibilityService`, `rankedEligibleService`, `unifiedRotationService` ou `generationService` deve também
  bumpar `ELIGIBILITY_RULES_VERSION` e `RULES_TEXT_VERSION` (`contextBuilder`) e tocar um `*.test.ts` (motor-invariants, frontmatter).
- Demonstração: titular e ajudante de sexos opostos só se cônjuges ou pai/mãe↔filho(a); a checagem é bidirecional
  (Titular↔Ajudante) e não pode ser removida (sessão 2026-10-15, regras `2026-10-15.01`).
- Irmãs têm faixa absoluta em demonstrações fora da seca de anciãos/SM; não converter em desempate (M-4).
- CANCELADA e REJEITADA não são participação; fonte única `historyAdapter` / `DEAD_PARTICIPATION_STATUSES` (M-6).
- Quem recusou ou foi substituído na semana fica inelegível para qualquer parte daquela semana (M-12).
- Propostas manuais (`is_manual_override`) e partes DESIGNADA/APROVADA não são regeneradas sem pedido explícito (M-11).
- Sanity-check sem substituto gera `PENDENTE`, nunca `CONCLUIDA` vazia (M-10).
- Cron não gera designações nem envia S-89; S-89 só pelo botão "Publicar" (`weekPublishService`);
  lembretes D-7/D-2 só com `PUBLICACAO_S89` = SUCCESS em `zapi_dispatch_log` (_ESTADO-ATUAL §3).
- CCA não tem nem recebe status de Admin de sistema; irmãos são descritos pela função cadastrada (_ESTADO-ATUAL §2).
- Visão Arquitetural (V-1…V-8): núcleo do RVM é agnóstico a sistemas externos; pontes externas são opcionais e traduzem contra o Contrato Canônico Neutro (`src/contracts/canonicalPublisherContract.ts`); UI 1 original permanece preservada com impacto zero; toda nova ação do backend passa pelo portão único de Micro-Funções Atômicas DAV (`src/core/actions/`) e Concessão em 2 Níveis (`governance.ui.*` sob trava dura SQL V-6 + capabilities de domínio); UI 2 (Conversa), UI 3 (UIX Launcher Android dirigida por JSON em `memories/repo/especificacao-ui3-android-launcher-json.md`) e clientes desktop modulares isolados (UI 4 em repo próprio) compartilham o mesmo núcleo soberano; capabilities `governance.*` nunca vêm de sync externo ou papel congregacional.
- Localização Funcional vs Técnica na UI (decisão Eliezer 2026-12-11): funcionalidades de administração funcional ligadas ao objeto-fim (ex.: gestão de designações, Status PDF gerencial, solicitação de liberação à CS, pacotes S-140, reset de período) ficam na aba da classe de objeto-fim (`Apostila`), nunca deslocadas para `Admin`; a aba `Admin` concentra exclusivamente configurações e intervenções de natureza técnica (login/auth, Log Canônico 5 W's, permissões, acesso às 4 UIs, parâmetros técnicos do motor, auditoria de órfãs e config. Z-API).
- RM: `is_congregated` (membresia) e `field_service_status` (campo) são eixos ortogonais; nunca usar um pelo outro (I-0).
- RM: `service_year = mês >= 9 ? ano+1 : ano`; mês pendente = mês anterior ao atual (I-1, I-2).
- RM: no máximo um relatório por publicador por mês civil; `hours` só para pioneiros (I-4, I-6).
- Datas ao usuário em DD/MM/AAAA; textos de WhatsApp em tom teocrático e cordial (_ESTADO-ATUAL, cabeçalho).

## Convenções de código
- TypeScript com `strict`, `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax` (tsconfig.app/node);
  não adicionar `any`, `@ts-ignore`, `@ts-expect-error` ou `eslint-disable` em `src/`.
- Gates antes de commit/deploy: `npm test` (node --test via tsx em `src/**/*.test.ts(x)`), `npm run type-check` (`tsc -b`),
  `npm run lint` (eslint) e `npm run build` (package.json; deploy-and-validate).
- Mudança de regra de negócio em `src/services/**` vem acompanhada de teste em `src/**/*.test.ts` no mesmo diff.
- Migrations só em `supabase/migrations/`, append-only, nome `YYYYMMDDHHMMSS_descricao_snake.sql`, com comentário
  `ROLLBACK_SQL`; nenhum `DROP` de tabela/schema/função sem autorização per-step (supabase-migration).
- Não editar `.agents/workflows/*.intent.md` nem alterar dados retroativos de produção sem decisão explícita do Eliezer.
- Commits `tipo: descricao` em snake_case, sem `--no-verify`; push sem `--force` (deploy-and-validate).
- Memórias (`memories/**`, `_ESTADO-ATUAL.md`) atualizadas in-place ao fechar bloco lógico (AGENTS.md).

## Segurança
- O diff não pode tocar `.env`, `.env.local`, `.env.*.local`, `supabase/.env`, nem conter valores de chave, token,
  JWT ou senha em código, teste, log, fixture, commit ou documento.
- Segredos só por nome: `process.env.X` (scripts Node), `Deno.env.get('X')` (Edge Functions em `supabase/functions/**`),
  `import.meta.env.VITE_*` apenas para valores públicos do frontend.
- Prefixo `VITE_*` nunca para chave server-side (OpenRouter, service_role, Z-API, Gemini) (rotate-secrets §5).
- Supabase `service_role` só em Edge Functions e scripts server-side; o frontend usa a chave publishable/anon.
- Dados pessoais de publicadores (telefones, e-mails, S-89/S-140, planilhas) não entram em código, fixtures ou docs
  versionados; `docs-local/`, `dados_sensiveis/`, `*.xlsx`, `*.pdf`, `*.csv` permanecem ignorados pelo Git.
- Todo novo arquivo que contenha segredo exige entrada em `.gitignore` e `.rooignore` no mesmo diff.
- Nenhum `git commit`, `git push` ou `git reset --hard` em scripts/automações sem autorização explícita do usuário.
