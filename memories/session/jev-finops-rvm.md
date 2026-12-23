# TypeSafe AI (Jev) no RVM — parecer e retomada

PENDENTE: Reavaliar TypeSafe AI (Jev) no RVM com evidências de custo e qualidade antes de qualquer adoção | id=JEV-FINOPS-RVM | arquivos=src/features/conversa/core/nlu/l2Classifier.ts,api/conversa-nlu.ts,supabase/functions/zapi-smart-webhook/index.ts,scripts/jevPatch.ts,scripts/jev-check.mjs,src/components/admin/CostMonitor.tsx | aceite=Comparar 30 dias de uso, qualidade e custo líquido por rota, documentar a decisão e obter aval antes de implementar ou testar com tráfego real.

**Parecer de 23/12/2026 · revisão `672ba7e` · NÃO RECOMENDADO NO CENÁRIO ATUAL.**

O estudo está concluído. A pendência é reavaliar a viabilidade quando houver dados suficientes. Manter as regras locais. A abertura desta tarefa não autoriza mudanças no produto, novas chaves, chamadas externas, mensagens, implantação ou testes em paralelo. O prompt original está preservado no fim como documento histórico.

## Como retomar em qualquer IDE

1. Seguir o `AGENTS.md` e os dois estados canônicos. Localizar a tarefa com `npm run graphify:tasks -- JEV-FINOPS-RVM`. Usar este registro como fonte única do status.
2. Comparar a revisão atual com a estudada. Consultar o grafo por tema e validar os trechos ativos antes de reutilizar as conclusões.
3. Trabalhar inicialmente em modo somente leitura com dados locais e anonimizados. Se medições adicionais exigirem instrumentação, serviços ou dados reais, apresentar escopo e custo para decisão prévia.
4. Registrar aqui evidências, decisão e data da próxima revisão. Ao encerrar, atualizar o marcador da tarefa e os estados canônicos. Preservar o prompt original.

## Achados e inventário do estudo

O histórico mostra o Protocolo B em `a0c9319`, tentativas de troca de modelo em `5c18102`, `0d5d50c` e `61cfce9`, scripts em `3d47600`, Gate v2 em `81a91da`, suspensão do gate manual no RVM em `525b513` e alternativa determinística em `1588b00`. Houve falsos positivos e registro de erro 402 por créditos pré-pagos. Não há causa única demonstrada para a interrupção. Ver [memória de governança](governanca-jev-v2-regras-intencao-e-finops-ia.md).

| Fluxo e referência | Provedor e gatilho | Entrada / saída estimadas em tokens | Aderência |
|---|---|---|---|
| UI 2 · `src/features/conversa/core/nlu/l2Classifier.ts:23` e `api/conversa-nlu.ts:49` | Cache, gramática, semântica local e Gemini 3.5 Flash-Lite com alternativas por mensagem residual | 2.500–3.500 / 60–250 na etapa remota | Forte só para classificar intenção sem parâmetros exatos. Baixo retorno observado no catálogo |
| WhatsApp · `supabase/functions/zapi-smart-webhook/index.ts:333,1054` · `verifyIntentWithAI` | OpenRouter, modelo configurável após botões e regras, em confirmações e recusas por texto | 800–3.000 / 80–450 | Forte para triagem de ambiguidade. Excluir veracidade, datas e escolha de designação |
| UI 1 · `src/services/agentService.ts:1312` · `askAgent` | Perguntas após roteamento local, via proxy com cache | 15–50 mil / 300–8.192 | Só considerar roteamento que elimine uma chamada inteira. Excluir geração e execução |
| `src/services/semanticAgentService.ts:162` · `generateSemanticRulesForWeek` | Proxy LOW por semana | 2–12 mil / 500–16.384 | Excluir geração de regras |
| `src/services/curatorBatchSpecialistAgent.ts:88` · `specializeOnBatch` | Proxy LOW na importação ou especialização manual | 4–25 mil / 500–5 mil | Excluir síntese curatorial |
| `src/features/voice-agent/infra/localOllamaModel.ts:84` · `respond` | Ollama local qwen3:8b por turno, alternativa determinística | 500–4 mil / 30–500 | Marginal para rotear, excluir resposta e ferramentas |
| `scripts/s38-sync-bot.ts:22` · `runS38Sync` | OpenRouter, padrão Claude Sonnet 5.5, mensal ou manual | 5–30 mil / 1–8 mil | Excluir geração de perfis |

O proxy `api/chat.ts` centraliza Gemini, Mistral, DeepSeek e Cloudflare, com cache por corpo da requisição. Evitar dupla contagem. O endpoint da UI 2 segue outra rota. Os valores são aproximações do estudo, sem faturas verificadas.

O protótipo `scripts/jevPatch.ts` e o webhook usam o formato de chat com JSON textual e padrão `typesafe/jev-router`. A [referência pública de decisões](https://openrouter.ai/blog/insights/what-is-jev/) descreve outro contrato. Verificar a compatibilidade e o modelo efetivo antes de expandir. `scripts/jev-check.mjs` já usa decisões tipadas para diffs. `scripts/test_jev.ts` e `scripts/truthVerificationPatch.ts` referenciam Gemini. O verificador de diffs é independente do webhook.

## Medição e economia

Em 218 frases do catálogo de 63 intenções, 194 acertos vieram da gramática, 17 da camada semântica local, seis erros ocorreram antes da etapa remota e uma frase ficou sem classificação. Acerto local de 96,79% sobre exemplos conhecidos. O resultado não estima o tráfego real. Priorizar os erros de vagas, S-1 confundido com S-4, aprovação, geração e anúncios. Examinar também a redução do contexto da UI 1 e as tarifas fixas de `CostMonitor.tsx:26–50`.

Hipóteses do parecer em USD por milhão de tokens. [Gemini 3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/pricing) a 0,30 na entrada, 0,03 em cache e 2,50 na saída. Jev a 0,042 na entrada e zero na saída. Por chamada, Gemini com 3.000 tokens de entrada e 150 de saída, 60% da entrada em cache. Jev com 600 tokens e 25% de escalonamento para Gemini sem cache. Câmbio ilustrativo de R$ 5 por dólar.

| Chamadas residuais por mês | Gemini USD | Cascata USD | Economia USD | Economia BRL |
|---:|---:|---:|---:|---:|
| 100 | 0,079 | 0,034 | 0,045 | 0,22 |
| 1.000 | 0,789 | 0,344 | 0,445 | 2,23 |
| 10.000 | 7,89 | 3,44 | 4,45 | 22,25 |
| 100.000 | 78,90 | 34,40 | 44,51 | 222,53 |

Custo unitário atual hipotético de US$ 0,000789. Cascata de US$ 0,0000252 mais a taxa de escalonamento multiplicada por US$ 0,001275. Com US$ 600 iniciais amortizados em 12 meses e US$ 50 mensais de manutenção, o equilíbrio exige US$ 100 ou R$ 500 mensais de economia bruta. Para 15%, 25% e 35% de escalonamento, são 174.658, 224.694 e 314.912 chamadas elegíveis por mês. A franquia gratuita pode eliminar a economia. Recalcular com custos de incidentes, latência, armazenamento e uso medido.

## Condições para eventual piloto

Somente após aval, avaliar uma etapa opcional após L1.5 e antes do L2 da UI 2, ou após regras de texto livre do webhook. Usar estado mínimo anonimizado com canal, idioma, texto reduzido e opções permitidas. Usar Choice para intenção com opção indeterminada, Noul para ambiguidade e Score de 0 a 4 para compatibilidade. Nenhum resultado pode autorizar gravações, julgar justificativas pessoais ou definir elegibilidade, identidade, datas ou quantidades.

Como hipótese, exigir confiança de 98%, margem de 25 pontos e baixa ambiguidade para rotear consultas simples. Entre 85% e 98%, manter o classificador atual. Abaixo disso, esclarecer. Em falha ou após 600 ms, preservar o fluxo atual. Após cinco falhas consecutivas, suspender por dez minutos. Manter confirmação e validação determinísticas.

Avaliar em paralelo sem influenciar decisões, com 5.000 mensagens independentes rotuladas por pessoas em pelo menos 30 dias. Metas propostas de precisão mínima de 99,5% nas intenções aceitas, zero alterações indevidas, escalonamento até 25%, p95 adicional até 500 ms, erros técnicos abaixo de 1%, redução de pelo menos 40% no gasto elegível e retorno em até 12 meses. Exigir decisão explícita sobre dados, fornecedor, retenção, orçamento e operação antes de iniciar.

## Prompt inicial integral

A transcrição abaixo é a solicitação original do estudo, preservada para consulta.

~~~text
# ESTUDO DE VIABILIDADE TÉCNICA E ECONÔMICA — TYPE SAFE AI (JEV) NO REPOSITÓRIO

## 1. Papel, Modo e Travas Operacionais
Atue como arquiteto de sistemas e engenheiro de FinOps de IA, com **ceticismo rigoroso**.
- **MODO SOMENTE LEITURA:** não edite arquivos, não instale dependências, não rode migrations, não faça deploy e não dispare chamadas a APIs externas ou WhatsApp.
- **DISCIPLINA DE TOKENS:** comece mapeando pontos de entrada via MCP `rvm_graphify` e buscas direcionadas (`rg`). Evite ler monolitos inteiros (`agentActionService.ts`, `zapi-smart-webhook/index.ts`, `ActionRunnerSheet.tsx`, etc.); leia apenas faixas cirúrgicas de linhas onde houver chamadas de IA, roteamento ou classificação.
- **REGRA ANTI-VIÉS:** não pressuponha que a adoção é desejável. Se regras determinísticas locais ou modelos baratos/cacheados já existentes entregarem melhor custo-benefício ou menor risco que adicionar um novo fornecedor, **recomende explicitamente NÃO implementar**.

## 2. Premissas da Tecnologia Avaliada (TypeSafe AI — modelo Jev)
Considere estas especificações como base fixa para o estudo:
- **Natureza:** *System One Model* (não gera texto, código nem raciocínio longo; devolve apenas decisões tipadas com `0%` de erro de schema).
- **Primitivas:**
  - `Choice` (até 255 opções): retorna `choice`, `probabilities` (distribuição somando 100%) e `confidence` (`0–1`).
  - `Score` (rubrica ordenada de 2–10 níveis): retorna média fracionária ponderada pelas probabilidades + `confidence`.
  - `Noul` (booleano): retorna probabilidade `0–1` (próximo de `0.5` = incerteza).
  - Suporta múltiplas perguntas em paralelo sobre um único `state` compartilhado (janela `32K–64K` tokens) sem contaminar respostas entre si, permitindo composição por pesos determinísticos no código e roteamento por limiar de confiança.
- **Custo e latência:** **US$ 0,042 / 1M tokens de entrada**, **US$ 0,00 de saída**, latência típica de **70–500 ms**.
- **Limites conhecidos:** acurácia média de ~67,8% em benchmarks de workflow (abaixo de modelos de fronteira), sem conhecimento de mundo fora do `state`, **fraquezas documentadas em contagem, datas/números exatos e entradas adversariais**, e dependência de API externa de pesos fechados.

## 3. Escopo Obrigatório da Investigação

### Etapa A — Histórico local e inventário real de chamadas de IA
1. Verifique se já existe algo iniciado sobre Jev/TypeSafe no repositório (em especial `scripts/jevPatch.ts` e histórico Git recente) e explique o que foi tentado e por que parou ou ficou incompleto.
2. Mapeie **todos os pontos atuais que invocam LLMs/IA** no projeto (`src/`, `supabase/functions/`, `scripts/`, `backend/` se ativo), levantando para cada um:
   - Arquivo e função exata;
   - Provedor/modelo atual e tipo de tarefa (classificação/roteamento/guardrail vs. geração de texto/tool calling/raciocínio);
   - Tamanho aproximado de entrada/saída por chamada e gatilho de execução (por mensagem WhatsApp, por clique, por cron, por lote);
   - Se o fluxo já possui fallback determinístico (regex, botões nativos, regras fixas) ou cache.

### Etapa B — Triagem técnica (onde o Jev se encaixa e onde é desqualificado)
Classifique cada ponto de chamada em uma de três categorias:
1. **Candidato forte:** triagem de intenção em texto livre, roteamento pré-LLM, *guardrail* binário/categórico ou score composto sem dependência de cálculo exato.
2. **Candidato marginal:** funciona, mas já pode ser resolvido por regex/botão nativo ou modelo Flash/Lite sem justificar outro fornecedor.
3. **Desqualificado:** geração de resposta ao usuário, planejamento complexo, extração/validação de **datas, horários, contagens ou regras estritas de elegibilidade** (onde a fraqueza numérica do Jev e o risco de erro no domínio RVM inviabilizam o uso).

### Etapa C — Análise honesta de economia real (FinOps)
Responda objetivamente: **há ganho real em economia com IA neste projeto hoje?**
Para fundamentar, calcule e compare:
1. **Custo mensal estimado atual** nos pontos candidatos (considerando o volume realista de operação do RVM — baixo, médio e alto — e o preço atual dos modelos já configurados no código).
2. **Custo líquido com Jev em cascata**, incluindo explicitamente:
   - Custo das chamadas ao Jev;
   - **Custo do fallback/escalonamento** quando `confidence < limiar` (estime taxas realistas de escalonamento, ex.: 15%–35%, onde você paga o Jev **mais** o LLM principal);
   - Impacto de **não aproveitar o cache de prompt** do LLM principal caso o fluxo acabe escalonando.
3. **Ponto de equilíbrio (*break-even*):** qual volume mensal de chamadas seria necessário para a economia financeira compensar o custo de engenharia, manutenção de mais uma API key/billing, latência extra nos casos de fallback e risco de falso positivo/negativo?

### Etapa D — Esquema de implementação (se viável ou condicional)
Caso identifique ao menos um caso de uso defensável (ou para deixar documentado sob condição de volume futuro), proponha o desenho arquitetural mínimo e `fail-closed`:
1. **Ponto(s) exato(s) de inserção** no código atual;
2. **Contrato de primitivas (`Choice`/`Noul`/`Score`)**, campos mínimos do `state` (sem vazar dados desnecessários) e eventuais pesos compostos;
3. **Política de limiares de confiança** (`>= X%` ação direta; faixa intermediária -> fallback para LLM atual; falha/timeout -> *circuit breaker* transparente para o fluxo atual sem bloquear o usuário);
4. **Plano de validação em *Shadow Mode*:** como rodar o Jev em paralelo apenas registrando divergências e latência contra o fluxo atual (sem interferir em produção) e quais métricas objetivas de precisão, taxa de escalonamento e economia precisam ser atingidas para aprovar a virada.

## 4. Formato da Entrega
Entregue um parecer técnico estruturado contendo:
1. **Veredito Executivo** (escolha exatamente um): `VIÁVEL COM GANHO REAL` | `VIÁVEL APENAS EM SHADOW-MODE / VOLUME FUTURO` | `NÃO RECOMENDADO NO CENÁRIO ATUAL` — seguido de justificativa em até 5 linhas.
2. **Achados prévios** (`scripts/jevPatch.ts` e rastros existentes).
3. **Tabela-inventário** de todas as chamadas de IA atuais + classificação de aderência ao Jev.
4. **Quadro financeiro comparativo** (cenários de volume baixo/médio/alto, incluindo taxa de escalonamento/fallback e *break-even* em USD e BRL).
5. **Esquema de implementação *fail-closed* + plano de *Shadow Mode*** (ou critérios objetivos que precisariam mudar para reabrir o tema).
6. **Riscos ocultos e decisões em aberto** que exigem meu aval antes de qualquer linha de código.
~~~
