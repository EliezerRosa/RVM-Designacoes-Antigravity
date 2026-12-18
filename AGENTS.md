# Regras e Diretrizes do Agente Antigravity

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

## Graphify

No VS Code, abra `Graphify.code-workspace`. Para Claude Code, Codex e Chat, mantenha o contexto automático desligado e não anexe abas nem seleções antes da consulta. No Codex, confira o controle **IDE context** antes de iniciar a conversa. A mesma política vale para comandos de terminal, interpretadores e ferramentas de leitura.

Execute cada consulta de código em comando separado. Repita ao mudar de tarefa ou ao atingir oito chamadas de leitura ou busca. Use `npm run graphify:audit` para conferir os eventos locais e [a documentação de auditoria](README.md#auditoria-local) para interpretar os limites e exceções.

Para identificar prioridades, bloqueios e trabalho restante, consulte `npm run graphify:tasks` e confira a origem de cada registro. Registre mudanças no item de origem conforme o [formato de pendências](README.md#pendências). A consulta ao código continua obrigatória antes da investigação técnica.

Ao receber `/graphify`, consulte primeiro a skill instalada ou [as instruções versionadas](.claude/skills/graphify/SKILL.md).

Após ler o estado canônico, **todos os modelos, agentes e subagentes** devem consultar o mapa antes de buscar contexto sobre código, arquitetura, dependências ou impacto. Execute o comando abaixo na raiz do repositório a cada novo tema técnico.

`npm run graphify:query -- "<símbolo ou tema>"`

- O comando mantém o mapa estrutural local sincronizado quando necessário e retorna os elementos e conexões relevantes. Confirme os achados nos arquivos ativos apontados antes de concluir.
- Para aprofundar, use `graphify affected "<símbolo>"`, `graphify explain "<símbolo>"` ou `graphify path "<A>" "<B>"`. Reserve o relatório completo para análises amplas.
- Antes de ir direto ao fonte sem consulta válida, apresente evidências, explique por que o arquivo é necessário e peça autorização explícita ao usuário. Aguarde a aprovação para cada arquivo.
- Siga o [preparo do Graphify](README.md#graphify) por clone. Confira `npm run graphify:status`. O monitor atualiza o mapa ao salvar código ou SQL. Execute os testes e valide o build antes do commit. O pré-commit verifica a sincronização. Use `npm run graphify:update` para recuperação manual.
- Mantenha `graphify-out/` local e ignorado pelo Git. Extração semântica de documentos e mídia, transcrição, rotulagem com IA e envio a serviços externos exigem autorização explícita após informar possíveis custos.
