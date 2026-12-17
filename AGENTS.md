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

## graphify

Ao receber `/graphify`, consulte primeiro a skill instalada ou [as instruções versionadas](.claude/skills/graphify/SKILL.md).

- Após ler o estado canônico, agentes e subagentes devem iniciar investigações de código, arquitetura e impacto com `graphify query "<símbolo ou tema>"` na raiz deste repositório. Aplique a mesma orientação ao delegar. Respeite um pedido explícito para dispensar o mapa.
- Use `graphify affected "<símbolo>"`, `graphify explain "<símbolo>"` ou `graphify path "<A>" "<B>"` para aprofundar. Abra os trechos indicados e confirme o comportamento no código ativo. Se o mapa falhar, estiver incompleto ou for o objeto da investigação, use buscas pontuais. Reserve o relatório completo para análises amplas.
- Em cada clone de desenvolvimento, siga o [preparo do Graphify](README.md#graphify) uma vez. Verifique os quatro hooks com `npm run graphify:status`. Se o mapa estiver ausente ou desatualizado, rode `npm run graphify:update`. Se faltar a ferramenta, avise e prossiga com buscas direcionadas.
- Ao mudar código ou SQL, teste, valide o build e execute `npm run graphify:update` antes do commit. Os hooks também atualizam o mapa em segundo plano após operações do Git. Atualize manualmente para consultar edições ainda não indexadas ou se o cliente ignorar hooks.
- Mantenha `graphify-out/` local e ignorado pelo Git. A rotina automática usa análise estrutural local. Extração semântica de documentos e mídia, transcrição, rotulagem com IA e envio a serviços externos só com autorização explícita após informar possíveis custos.
