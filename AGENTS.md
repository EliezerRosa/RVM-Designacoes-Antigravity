# Regras e Diretrizes do Agente Antigravity

> [ROTACAO-APOSTILA-FUTURAS](memories/session/rotacao-apostila-futuras.md) — Plano de reorganização cancelado. Substituto: alerta informativo na mensagem existente de troca automática, com a janela do motor; manual e demais mensagerias intactos.

> [CAL-WEBCAL-MULTI-UI](memories/session/calendario-webcal-multi-ui.md) · Plano seguro pendente (Modelo A: assinatura viva `webcal://`/`.ics` desacoplada nas 4 UIs via Actions DAV `self` + delegação familiar, ondas `C0–C3`, 3 decisões abertas e prompt inicial no registro). Consultar com `npm run graphify:tasks -- CAL-WEBCAL-MULTI-UI`.
> [JEV-FINOPS-RVM](memories/session/jev-finops-rvm.md) · Reavaliar TypeSafe AI (Jev) apenas com evidências de custo e qualidade. Parecer e prompt original no registro. A adoção não é recomendada no cenário atual. Consultar com `npm run graphify:tasks -- JEV-FINOPS-RVM`.

## AXIOMA ABSOLUTO E IRREVERSÍVEL: Sempre Deixe Tudo Pronto para Qualquer Transição de Agente ou IDE

1. **Prontidão Imediata**: Antes de encerrar qualquer turno, bloco de trabalho ou sessão, ou antes de alternar de agente ou IDE, o agente DEVE deixar o ambiente 100% pronto, documentado, commitado e autossuficiente para que qualquer outro agente ou IDE possa assumir imediatamente sem perda de contexto ou ambiguidade.
2. **Leitura Obrigatória no Início**: Ao iniciar qualquer conversa ou sessão em qualquer IDE (VS Code, Cursor, Antigravity, Claude Code), o agente DEVE PRIMEIRO ler `/memories/repo/_ESTADO-ATUAL.md`, `_ESTADO-ATUAL.md` e os arquivos relevantes em `/memories/` e `/memories/session/`.
3. **Atualização Contínua**: Durante a sessão, manter notas em `/memories/session/<assunto>.md` e atualizar o estado em `_ESTADO-ATUAL.md`.
4. **Commit e Push Obrigatório para o Remoto**: Toda a memória de conversas, estado atual e correlatos DEVE ser commitada e enviada para o repositório remoto Git (`origin/main`) ao final de cada bloco lógico ou sessão, e obrigatoriamente antes de trocar de agente ou mudar de IDE. A árvore de trabalho deve ficar limpa.
5. **Isolamento de Segredos e da integração externa HG (regra inflexível, 2026-11-07)**: arquivos protegidos pelo `.gitignore` NÃO sobem para o remoto — e **tudo** o que diz respeito à integração externa HG (código, scripts, documentação, memórias, dados, sessões de browser, tokens/senhas) DEVE estar no `.gitignore` (ver o bloco "HG" do `.gitignore`). Memória sobre esse tema fica apenas em arquivos locais (`docs-local/_ESTADO-LOCAL.md`, `README-HG-RVM.md`, memórias com `hg` no nome). Todo o restante do ecossistema de memória deve ser versionado no GitHub.

## Auditoria de Código e Investigação

**Diretriz Absoluta:**
- IGNORE comentários, blocos de documentação morta ou notas soltas no código que descrevam como o sistema *deveria* funcionar.
- NUNCA confie em arquivos de documentação antigos para entender a lógica atual do projeto.
- A partir de agora, você deve SEMPRE investigar a verdade rastreando a execução ativa do código-fonte (ex: arquivos `.ts`, `.tsx`, fluxos de invocações e gatilhos de banco de dados).
- Baseie suas decisões, refatorações e diagnósticos ESTRITAMENTE no que o código ativo está fazendo no momento.
- SEMPRE que examinar o código-fonte e tirar conclusões (como previsões de agendamento ou status lógicos), VALIDE essas conclusões inspecionando os dados reais armazenados no banco de dados em produção usando o Supabase MCP Server (ferramentas como `execute_sql`, `list_tables`, etc).
- SEMPRE que examinar código-fonte, sua auditoria deve ser INTEGRAL e MULTIDISCIPLINAR. Inclua e investigue TODOS os vetores relevantes, abrangendo backend (Node.js, Supabase Edge Functions), frontend (React, Vite), serviços externos integrados (Z-API), rotinas de automação (GitHub Actions, CRONs, arquivos `.yml`), e quaisquer scripts referenciados pelo app (independente da linguagem). Não se limite apenas aos arquivos `.ts` mais óbvios.

## AXIOMA IRREFUTÁVEL: Uso Obrigatório do Graphify (`Update` + `Deploy` + `Query`) por Todas as IDEs e Modelos de IA

O uso do grafo local do Graphify é **regra obrigatória e axioma irrefutável** para **todos os modelos de IA, agentes e subagentes em todas as IDEs** (Antigravity, VS Code/GitHub Copilot Chat, Cursor, Claude Code, Codex, Roo Code, Gemini CLI).

1. **Verificação Obrigatória do Monitor de Atualização e Produção (SEMPRE primeiro)**:
   - Antes de buscar contexto técnico ou alterar código, execute na raiz do repositório `npm run graphify:status` e confirme que o monitor de atualização automática em segundo plano (`status: 'ready'`, `failures: 0`) e, no Windows, a tarefa agendada/serviço `RVM-Graphify-*` (`Running`/`Ready`) estão ativos.
2. **Viabilizar e Efetivar `Graphify Update` + `Graphify Deploy` (Informando O Quê e Por Quê)**:
   - **Update**: caso o monitor esteja parado, degradado, ausente ou o mapa esteja defasado frente a mudanças recentes, **viabilize a restauração** (`npm run graphify:watch:install` se necessário) e **efetive o update do mapa** (`npm run graphify:update`, AST local, custo `$0`) antes de prosseguir e após modificar código, **informando explicitamente ao usuário o que foi feito e o porquê**.
   - **Deploy**: mantenha atualizado o índice auxiliar local de produção (`npm run graphify:deploy -- --refresh` → `graphify-out/deploy-status.json`, separado do `graph.json` nativo, fora do Git, custo `$0` de IA), executando-o antes de diagnosticar produção e obrigatoriamente ao concluir qualquer entrega, push ou publicação (Vercel UI 1/2/3/4, Supabase, GitHub Pages/CI), reportando a paridade real (`HEAD` local × produção).
3. **Consulta Obrigatória ao Grafo Antes do Código**:
   - Após ler o estado canônico, **todos os modelos, agentes e subagentes** DEVEM consultar o mapa antes de buscar contexto sobre código, arquitetura, dependências ou impacto, executando na raiz do repositório em comando separado:
     `npm run graphify:query -- "<símbolo ou tema>"`
   - Repita ao mudar de tarefa/tema ou ao atingir oito chamadas de leitura ou busca. Confirme os achados nos arquivos ativos apontados pelo grafo antes de concluir.
   - Para aprofundar, use `graphify affected "<símbolo>"`, `graphify explain "<símbolo>"` ou `graphify path "<A>" "<B>"`. Reserve o relatório completo para análises amplas.
4. **Grafo Insuficiente Exige Justificativa e Aval Explícito Antes de Alternativas**:
   - Caso a IDE ou o modelo entenda que o grafo **não atende contexto suficiente** (ou precise ir direto ao código-fonte sem consulta válida, usar `grep`/busca direta ou qualquer alternativa fora do grafo), é **PROIBIDO** prosseguir por conta própria.
   - O agente DEVE primeiro apresentar evidências do que o grafo retornou, **explicar claramente por que o grafo não é suficiente** e **pedir aval explícito do usuário** para continuar com a alternativa (aguardando aprovação para cada arquivo ou estratégia antes de executar).
5. **Regras de Ambiente, Pendências e Custo Zero**:
   - No VS Code, abra `Graphify.code-workspace`. Para Claude Code, Codex e Chat, mantenha o contexto automático desligado e não anexe abas nem seleções antes da consulta. No Codex, confira o controle **IDE context** antes de iniciar a conversa. A mesma política vale para comandos de terminal, interpretadores e ferramentas de leitura.
   - Use `npm run graphify:audit` para conferir a conformidade local ([documentação de auditoria](README.md#auditoria-local)) e `npm run graphify:tasks` para prioridades/bloqueios ([formato de pendências](README.md#pendências)).
   - Ao receber `/graphify`, consulte primeiro a skill instalada ou [as instruções versionadas](.claude/skills/graphify/SKILL.md).
   - Siga o [preparo do Graphify](README.md#graphify) por clone. O monitor sincroniza ao salvar código/SQL e o pré-commit valida a sincronização (`npm run graphify:update` para recuperação manual).
   - Mantenha `graphify-out/` local e ignorado pelo Git. Extração semântica de documentos e mídia, transcrição, rotulagem com IA e envio a serviços externos exigem autorização explícita após informar possíveis custos.

> [RVM-INTEGRACAO-WEBHOOKS](memories/session/rvm-integracao-webhooks.md) - Referencia tecnica comum; governanca de implantacao no acervo local autorizado. Não presumir estado ou autorizar ações com base na memória geral.
