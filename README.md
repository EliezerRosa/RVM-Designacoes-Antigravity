# RVM Designações (Antigravity)

**Sistema Unificado de Gestão de Designações para Reuniões Cristãs**

## 📋 Sinopse
Plataforma web para coordenadores e secretários gerenciarem de forma automatizada as designações semanais de reuniões, com geração inteligente baseada em rodízio justo e elegibilidade.

## ✨ Funcionalidades

### 📖 Apostila (WorkbookManager)
- Importação de apostilas via Excel/PDF.
- Visualização e edição de partes por semana.
- Geração automática de designações com motor de rodízio unificado.
- Geração de formulários S-140 (Room B A4) e S-89.

### 🤖 Agente RVM
- Chat com IA (Gemini) contextualizado com dados reais.
- Preview S-140 integrado com navegação por semana.
- Painel de controle com análise de scores e explicações.
- Ações ativas: designar, simular, limpar, navegar.

### 🎯 Agente Curador IA & Base de Conhecimento Permanente
- Botão flutuante retrátil ergonômico posicionado no rodapé esquerdo.
- Curadoria semântica e casting assistido parte a parte na semana em foco.
- Base de conhecimento relacional de perfis sintéticos no Supabase (`curator_profiles` e `curator_batch_insights`).
- Agente Especialista de Lote que auto-analisa temas de novas apostilas importadas e enriquece os perfis com insights práticos.
- Sistema Híbrido: ponto de partida determinístico via multi-select no cadastro de publicadores (+300 pts) mantendo flexibilidade total de escolha para todos os elegíveis da semana.
- Isolamento absoluto: zero alteração no motor determinístico de rodízio automático.


### ✅ Aprovações
- Fluxo de revisão para anciãos confirmarem propostas.

### 👥 Publicadores
- Cadastro com privilégios, gênero, grupo e disponibilidade.
- Verificador de duplicatas.

### 💾 Backup
- Exportação/importação completa (JSON/Excel) de todas as tabelas.

### 📊 Admin Dashboard
- Monitoramento de custos da API Gemini.
- Métricas de resiliência e saúde do sistema.

## 🏗️ Arquitetura

| Camada | Tecnologia |
|---|---|
| Frontend | React 19, TypeScript, Vite 7 |
| Backend (API) | Supabase (PostgreSQL + Realtime) |
| IA | Gemini 1.5 Flash via Serverless Function |
| Deploy | GitHub Pages (CI/CD via GitHub Actions) |

## 🚀 Desenvolvimento Local

```bash
npm install
npm run dev
```

### Graphify

Na raiz do clone principal, com Node 22+, Git e `graphify` no PATH, execute uma vez `npm run hooks:install`. Isso mantém a verificação pré-commit, instala os quatro hooks locais do Graphify e atualiza o mapa. A versão usada neste projeto é `graphifyy 0.9.112`. Em uma máquina nova com uv, use `uv tool install graphifyy==0.9.112 --with tree-sitter-sql==0.3.13` se faltar o CLI. Repita a instalação dos hooks ao trocar de clone ou de ambiente Python.

- No Windows, execute `npm run graphify:watch:install` na raiz do clone principal. O instalador precisa de `pythonw.exe` no `PATH` e fixa o caminho do executável gráfico do Python nas tarefas. Ele copia o iniciador e os scripts para `.git/rvm-graphify/`. A tarefa `RVM-Graphify-…` inicia o monitor na sessão atual e a cada login. A tarefa `RVM-Graphify-…-Alertas` verifica os alertas a cada minuto. Ambas usam o iniciador com privilégios limitados. Você pode fechar o terminal do instalador.
- Se as tarefas ainda iniciam pelo PowerShell, repita `npm run graphify:watch:install` em cada clone do Windows para atualizá-las. Repita a instalação também se mudar o caminho do CLI ou atualizar o iniciador, o monitor ou a rotina de alertas. Antes de mover o clone, remova as duas tarefas com `npm run graphify:watch:remove`.
- Para uma sessão em primeiro plano em qualquer sistema compatível, use `npm run graphify:watch` e encerre com Ctrl+C. Basta um monitor por clone, compartilhado pelas IDEs. Ele agrupa salvamentos, renomeações e remoções por três segundos e executa a mesma atualização estrutural de `npm run graphify:update`. Se houver uma edição durante o processamento, o monitor executa outra passada.
- Confira `npm run graphify:status`. O modo `background` identifica a tarefa do Windows e `foreground` identifica o monitor manual. O estado `ready` indica que a atualização terminou. Durante a execução, `lastSuccess` registra a última conclusão e `lastFailure` mostra o último erro, se houver. O monitor tenta novamente após um minuto ou ao receber uma alteração. O pré-commit aguarda o monitor e tenta sincronizar se ele estiver inativo. Os hooks `post-commit`, `post-checkout`, `post-merge` e `post-rewrite` continuam cobrindo operações do Git.
- Após a leitura canônica, agentes e subagentes devem executar `npm run graphify:query -- "VoiceChatShell"` substituindo o símbolo por cada novo tema de investigação. A consulta aguarda o monitor e tenta atualizar o mapa se necessário. Use `--budget` para limitar a resposta. Veja [as regras para os agentes](AGENTS.md#graphify).
- Para recuperar uma atualização, use `npm run graphify:update`. Se a IDE bloquear a leitura das exclusões globais do Git, execute no terminal autorizado do proprietário.
- O diretório `graphify-out/` fica fora do Git. A análise estrutural usa CPU e disco locais, sem chamadas a modelos. Documentos e mídia ficam fora da extração semântica automática.

#### Pendências

Execute `npm run graphify:tasks` para ver os primeiros dez registros ou filtre com `npm run graphify:tasks -- proxima`, `npm run graphify:tasks -- bloqueada`, `npm run graphify:tasks -- concluida` ou `npm run graphify:query -- "pendências U4"`. Os filtros combinam palavras sem distinguir acentos. O índice auxiliar `graphify-out/pendencias.json` contém todos os itens, caminhos e linhas, dependências e ligações por arquivo com o grafo de código. O HTML nativo continua mostrando a estrutura do código.

O monitor acompanha o estado canônico, Markdown em `memories/`, `docs/`, `.agents/`, o arquivo `AGENTS.md` e marcadores em comentários de código. Ao mudar o monitor, reinstale a tarefa do Windows. A consulta também recalcula o índice local. O Plano Mestre usa a indicação da próxima onda no estado atual. Checklists abertos e comentários TODO, FIXME e HACK entram como `revisar`, pois podem estar desatualizados. Confirme cada item na fonte.

Use uma linha por item e mantenha o identificador único. Atualize a linha original para registrar a conclusão. Os marcadores aceitos são PENDENTE, BLOQUEADA, CONCLUÍDA, DECISÃO e PRÓXIMA ETAPA. Campos opcionais ficam em branco quando não declarados.

~~~text
BLOQUEADA: Conferir atalhos | id=CHAT-01 | prioridade=P1 | depende=U4 | arquivos=src/features/conversa/ | aceite=Quatro atalhos validados
~~~

#### Uso obrigatório por agentes de IA

Abra a raiz do clone para que o cliente encontre as configurações do projeto. Em clientes com os hooks do projeto ativos e autorizados, [a verificação de contexto](scripts/graphify-context.mjs) intercepta leituras e buscas de código reconhecidas. Uma consulta ao mapa deve preceder a leitura. Tentar a mesma leitura de novo sem consultar o mapa continua bloqueado. Uma consulta sem resultados exige autorização para leitura direta. As leituras iniciais de estado, os comandos de manutenção, o Git, os testes e o build continuam disponíveis.

Execute `npm run graphify:query -- "tema"` em um comando separado. O hook registra a solicitação e o comando confirma a execução local. A consulta de pendências e as marcas globais do CLI não liberam leituras de código. O limite é de **8 chamadas reconhecidas por consulta**, por até 30 minutos. Uma busca pode abranger vários arquivos. Uma alteração detectada ou um novo mapa exige nova consulta. Se o mapa ou o CLI faltar, a leitura direta também exige autorização.

#### Auditoria local

Abra [Graphify.code-workspace](Graphify.code-workspace) no VS Code para usar a raiz do clone e as preferências versionadas. O workspace desliga a inclusão implícita do editor e as sugestões de contexto no Chat. No Claude Code, configure `claudeCode.attachOpenFile` e `claudeCode.attachSelection` como `false` nas preferências de usuário do VS Code. Essas opções são globais. No Codex, se **IDE context** estiver ligado, use `/ide` no compositor para desligá-lo antes de iniciar uma nova conversa. A extensão instalada mantém esse controle internamente. Os hooks de ferramentas não interceptam conteúdo já anexado ao prompt.

Claude Code, Codex e Copilot Chat encaminham os eventos de ferramenta ao mesmo verificador. Antes da consulta, o terminal só dispensa comandos simples de governança e manutenção previstos no verificador. Scripts, interpretadores, buscas e comandos compostos passam pela verificação. Uma resposta válida pertence ao canal e ao contexto que a solicitaram. O registro de um cliente não libera os outros.

No VS Code, abra a raiz do clone em um espaço de trabalho confiável e confira se os hooks estão habilitados. O Copilot usa `.github/hooks/graphify.json`. Na ausência de consulta válida, o agente deve identificar o arquivo e justificar a exceção antes de pedir permissão. Para uma leitura individual reconhecida com sessão identificada, o bloqueio fornece um código. O agente executa `npm run graphify:authorize -- CODIGO "caminho" "evidência"` no Windows. A confirmação local tem resposta padrão negativa e expira em 90 segundos. A permissão vale por cinco minutos para uma leitura do arquivo no mesmo contexto. Sem confirmação, não prossiga. O controle depende da execução dos hooks e não isola processos com acesso ao disco.

O instalador do monitor configura também uma verificação independente a cada minuto no Windows. Os alertas cobrem monitor inativo, três falhas seguidas, atraso de 15 minutos, recuperação, três bloqueios em dez minutos e conformidade abaixo de 80% após dez operações por agente em uma hora. Um incidente contínuo gera um aviso. Há um intervalo mínimo de 30 minutos por categoria e agente. O histórico local fica em `graphify-out/cache/rvm-audit/alerts.jsonl`. A visibilidade depende das configurações de notificações do Windows.

Use `npm run graphify:audit` para o resumo ou `npm run --silent graphify:audit -- --json` para os motivos e volumes por grupo. O agrupamento usa cliente, sessão, agente e tarefa ou turno quando a IDE informa esses identificadores. Sem tarefa, vale a sessão. Sem identificadores, o escopo pode abranger todo o cliente. Os códigos de agente são pseudônimos e não comprovam o nome do modelo. A cada mudança de assunto, repita a consulta.

O arquivo local `graphify-out/cache/rvm-audit/events.jsonl` registra horário, decisão, motivo, volumes e identificadores opacos. O campo `ref` liga pedido, resposta e leituras. Consultas feitas fora dos hooks aparecem como locais. A associação usa um resumo do tema e uma reserva de até 60 segundos. Consultas simultâneas idênticas podem exigir repetição. Os registros permanecem no clone até a limpeza do cache e são editáveis por quem tem acesso local.

A conformidade mede chamadas liberadas com resposta válida divididas por liberadas, bloqueadas e excepcionais. Dispensas de governança e manutenção ficam fora do denominador. Sem chamadas observadas não há percentual. O controle cobre apenas eventos reconhecidos em clientes com hooks habilitados. Não verifica se o agente leu a resposta ou se escolheu um tema pertinente.

O indicador de volume estima um token por quatro bytes da resposta. O saldo hipotético considera uma leitura integral por arquivo bloqueado distinto que não recebeu autorização posterior no grupo e desconta as respostas do mapa. Sem esse cenário o saldo é nulo. Buscas sem arquivo identificado, leitura parcial, cache do modelo e ferramentas externas impedem medir créditos ou economia real. A auditoria não chama modelos nem registra os textos dos pedidos, comandos, caminhos ou respostas.

## 📚 Documentação

- [Manifesto Técnico do RVM Designações](docs/manifesto_tecnico_rvm_designacoes.md)

---

## 🎙 IDD em Produção — Série no YouTube

Este projeto é a **implementação viva** do paradigma **IDD (Intent-Driven Development)** — onde a intenção humana em linguagem natural governa todo o código, construído em parceria com **GitHub Copilot Agent**.

[![IDD Ep.1 — O que é Intent-Driven Development?](https://img.youtube.com/vi/lNEr7vb0Gyo/maxresdefault.jpg)](https://www.youtube.com/watch?v=lNEr7vb0Gyo)

**▶ [Ep.1 — O que é IDD? (23 min)](https://www.youtube.com/watch?v=lNEr7vb0Gyo)**  
Deep-dive completo: definição, as 6 propriedades essenciais, Confirm-Once Pattern, genealogia intelectual (Engelbart → Kay → Brooks → IDD) e demonstração prática com este projeto.

📺 [Série completa: IDD — Base de Conhecimento](https://www.youtube.com/playlist?list=PLkbRMhsplHjaLEi9O7SsJN3pH8TvsS6k7)

---
*Desenvolvido por [Eliezer Rosa](https://github.com/EliezerRosa) como parte do projeto Antigravity.*
