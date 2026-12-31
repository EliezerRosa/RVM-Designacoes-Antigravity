# Copilot — Instruções do Projeto RVM Designações

> [ROTACAO-APOSTILA-FUTURAS](../memories/session/rotacao-apostila-futuras.md) · Apostila, motor e dropdown. Plano pendente de aval. Preservar a mensageria da troca principal e da publicação posterior. Silenciar apenas os ajustes futuros derivados ainda não publicados.

> [CAL-WEBCAL-MULTI-UI](../memories/session/calendario-webcal-multi-ui.md) · Plano seguro pendente (Modelo A: assinatura viva `webcal://`/`.ics` desacoplada nas 4 UIs via Actions DAV `self` + delegação familiar, ondas `C0–C3`, 3 decisões abertas e prompt inicial no registro). Consultar com `npm run graphify:tasks -- CAL-WEBCAL-MULTI-UI`.
> [JEV-FINOPS-RVM](../memories/session/jev-finops-rvm.md) · Reavaliar TypeSafe AI (Jev) apenas com evidências de custo e qualidade. Parecer e prompt original no registro. A adoção não é recomendada no cenário atual. Consultar com `npm run graphify:tasks -- JEV-FINOPS-RVM`.

## AXIOMA IRREFUTÁVEL: Uso Obrigatório do Graphify (`Update` + `Deploy` + `Query` — Todas as IDEs e Modelos)

1. **Verificar sempre o monitor de atualização e produção**: antes de qualquer investigação técnica, execute na raiz `npm run graphify:status` e confirme o monitor ativo (`status: 'ready'`, `failures: 0`) e a tarefa/serviço Windows `RVM-Graphify-*` em execução.
2. **Viabilizar e efetivar `Graphify Update` + `Graphify Deploy` (informando o quê e por quê)**:
   - **Update**: se o monitor estiver parado/falho ou o mapa estiver defasado frente a mudanças recentes, restaure (`npm run graphify:watch:install` se necessário) e efetive `npm run graphify:update` (AST local, `$0`) antes de prosseguir e após modificar código, **informando explicitamente ao usuário o que fez e por quê**.
   - **Deploy**: mantenha atualizado o índice auxiliar local de produção (`npm run graphify:deploy -- --refresh` → `graphify-out/deploy-status.json`, fora do Git, `$0` de IA), executando-o antes de diagnosticar produção e obrigatoriamente ao concluir qualquer entrega, push ou publicação (Vercel UI 1/2/3/4, Supabase, GitHub Pages/CI), reportando a paridade real (`HEAD` × produção).
3. **Consultar o grafo antes do código**: após a leitura canônica, todos os agentes/subagentes executam, na raiz, `npm run graphify:query -- "<símbolo ou tema>"` antes de cada novo tema técnico (e a cada 8 leituras/buscas) e confirmam nos trechos ativos apontados.
4. **Grafo insuficiente → justificar e pedir aval**: caso entenda que o grafo não atende contexto suficiente, **não** recorra por conta própria a leitura direta, busca ampla ou outra alternativa — apresente evidências, explique por que o grafo não bastou e **peça aval explícito ao usuário** aguardando aprovação antes de continuar.
5. **Sincronização & custo zero**: o monitor sincroniza ao salvar código/SQL e o gate antes do commit. Nunca execute processamento semântico, pago ou externo automaticamente. Siga [a política do projeto](../AGENTS.md#axioma-irrefutável-uso-obrigatório-do-graphify-update--deploy--query-por-todas-as-ides-e-modelos-de-ia).

## AXIOMA: Memória persistente é obrigatória

A cada conversa neste workspace você DEVE:

0. **ESTADO VIVO (ler PRIMEIRO)** — Existe um arquivo canônico de estado de nome FIXO: `/memories/repo/_ESTADO-ATUAL.md`. Leia-o ANTES de agir, para se posicionar no estado mais recente da conversa e objetivos. Ao fim de cada bloco lógico, atualize-o in-place (substituir, não duplicar; nome perene, nunca datado, nunca descartado).
1. **No início** — Listar `/memories/`, `/memories/session/` e `/memories/repo/` e ler os arquivos relevantes ao tópico antes de agir.
2. **Durante** — Manter uma nota viva em `/memories/session/<assunto>.md` com objetivo, decisões, arquivos tocados (links workspace-relative) e próximos passos. Atualizar a cada marco real.
3. **Ao final de blocos significativos** — Promover aprendizados para:
   - `/memories/repo/<tema>-YYYY-MM-DD.md` se é específico deste workspace,
   - `/memories/<tema>.md` se é preferência transversal do usuário.
4. **Nunca esperar comando explícito** ("salve", "memorize") para gravar. O default é gravar.
5. **A cada bloco lógico fechado, salvar ANTES de prosseguir** — reduz janela de perda por shutdown/crash.
6. **Antes de criar arquivo novo** — Listar primeiro para evitar duplicatas; preferir atualizar.
7. **SINCRONIZAÇÃO REMOTA OBRIGATÓRIA (Axioma Irrevogável Multi-IDE)** — Toda memória de conversas (`/memories/session/`), estado atual (`_ESTADO-ATUAL.md`) e aprendizados correlatos (`/memories/`) DEVE subir para o repositório remoto (`git commit` + `git push`) ao final de cada bloco lógico ou sessão, e obrigatoriamente antes de trocar de agente ou mudar de IDE. Qualquer agente, ao iniciar a conversa em qualquer IDE (VS Code, Cursor, Antigravity, Claude Code), DEVE primeiro ler as memórias antes de agir. Exceção estrita de envio: apenas o que estiver no `.gitignore` (dumps, sessões de browser, tokens/chaves) — e, por **regra inflexível (2026-11-07)**, **tudo** o que diz respeito à integração externa HG (código, scripts, docs, memórias, dados) DEVE estar no `.gitignore` (bloco "HG"); memória sobre o tema só em arquivos locais (`docs-local/_ESTADO-LOCAL.md`, `README-HG-RVM.md`, memórias com `hg` no nome).

### O que MERECE memória
- Decisões arquiteturais, restrições descobertas.
- Comandos/paths/configs não-óbvios.
- Erros + soluções (para não repetir).
- Convenções de build/deploy/encoding.
- Gaps e backlog acordados.

### O que NÃO vira memória
- Conversa social/trivial.
- Conteúdo já no código (basta apontar caminho).

## Convenções do repo (referência rápida)

- Path do workspace: `c:\Antigravity - RVM Designações\rvm-designacoes-unified`
- Branch padrão: `main`
- Deploy canônico: https://rvm-designacoes-antigravity.vercel.app
- Encoding: workspace tem `ç` e `ã` no path — usar `&` em comandos Python.
- PowerShell: NUNCA `&&`, sempre `;` para encadear.
- Auditoria: `auditService.logAction` aceita SOMENTE `operation: 'AGENT_INTENT' | 'MANUAL_OVERRIDE' | 'SCRIPT_EXEC'`.
- Cases novos no dispatcher seguem padrão `MANAGE_LOCAL_NEEDS` (subAction string).
- Slash commands usam `requiredAction: AgentActionType` para filtragem via `canExecute()`.
- Nova aba planejada: `'monthly-reports'` (RM). Ver `/memories/repo/rm-planejamento-fase1-2026-07-03.md`.
  Fase 1 toca: `useAuthenticatedAppData.ts`, `permissionService.ts`, `App.tsx` (4 pontos); 5 migrations `20260704*`.

> [RVM-INTEGRACAO-WEBHOOKS](../memories/session/rvm-integracao-webhooks.md) - Referencia tecnica comum; governanca de implantacao no acervo local autorizado. Não presumir estado ou autorizar ações com base na memória geral.
