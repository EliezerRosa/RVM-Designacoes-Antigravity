---
description: "Invariantes do Motor de Designações (eleição e rotação) — fonte canônica de verdade"
authorization: per-step
invariants:
  - "NUNCA alterar estas regras sem decisão explícita do Eliezer (comando epistêmico)"
  - "Toda alteração em eligibilityService/rankedEligibleService/unifiedRotationService/generationService exige bump de ELIGIBILITY_RULES_VERSION e de RULES_TEXT_VERSION (contextBuilder) + teste em node --test"
  - "A ordem lexicográfica e as faixas (buckets) são a ÚNICA fonte de decisão; não reintroduzir score aditivo"
---

# Motor de Designações — Invariantes (2026-10-09, atualizado 2026-12-21, versão de regras 2026-12-21.01)

> Documento canônico. Em caso de conflito, a regra aqui prevalece sobre o código.
> Decisões registradas do Eliezer em 2026-10-09 (itens 3.1–3.7 do parecer do motor), 2026-12-04 (M-7/M-13), 2026-12-09 (S-38-T 8/26), 2026-12-10 (isolamento Presidente FDS + ajuste fino de proximidade), 2026-12-14 (inversão temporária 1-shot FSM) e 2026-12-21 (M-14 blindagem bidirecional de menores/restritos a pais).

---

## M-0. Modelo de decisão
- **Não existe score numérico aditivo entre chaves.** A escolha é: FAIXA (bucket, menor primeiro) e, dentro da faixa, ordem ESTRITA
  proximidade MAIN ±4 sem › carga ±12 sem › frescor nesta parte › mais esquecido › menos partes no ano › nome.
- **Ajuste fino da 1ª chave `proximityCost` (decisão 2026-12-10, `2026-12-10.01`)**:
  - Curva convexa por distância em `±HEAVY_ROLE_RADIUS`: `1 sem = 1.00`, `2 sem = 0.45`, `3 sem = 0.20`, `≥4 sem = 0.00`.
  - Peso determinístico por classe de parte: **Âncora / Alta Visibilidade (`1.50`)** (`Presidente` RVM, `Dirigente EBC`, `Discurso Público`) · **Ensino com Preparo (`1.00`)** (`Discurso Tesouros`, `Parte Vida Cristã`, `Necessidades Locais`) · **Ensino Leve / Leitura / FDS (`0.65`)** (`Joias Espirituais`, `Consideração FSM`, `Leitor EBC`, `Presidente FDS`, `Leitor de A Sentinela`) · **Estudante / Ajudante / Vídeo (`0.50`)** (`Demonstração`, `Discurso de Estudante`, `Leitura da Bíblia`, `Ajudante`, `Evento Especial` / Boletim CG) · **Isentas (`0.00`)** (`Oração Final`, derivadas do Presidente, `Cânticos`).
  - Multiplicador **`1.5×`** quando a parte próxima é a **mesma parte** (protege a semana adjacente quando o gate `samePart` relaxa).
  - **Deduplicação semanal (`max` por `weekId`)**: múltiplas partes na mesma noite (ex.: `Presidente + Evento Especial` Boletim CG) cobram apenas o maior custo daquela semana.
- `explanation` e toda superfície (UI, agente) descrevem estas chaves — nunca uma fórmula aditiva entre chaves.
- Gates relaxáveis em cascata (nunca deixam parte vazia): Q2/Q3 + mesma-parte + alta-visibilidade → Q2/Q3 + mesma-parte → Q2/Q3 → nenhum. O soft gate intra-seção (`M-7`) atua dentro do estágio vencedor sem nunca piorar a faixa nem trocar um candidato descansado (`proximityCost = 0`) por alguém em semana recente.
- Gates absolutos: elegibilidade estrutural, disponibilidade, uma parte por semana (exceto Oração Final).

## M-1. Presidência é fila cíclica (3.1/decisão 2026-10-09 = ciclo (a); isolamento FDS 2026-12-10)
- Faixa do Presidente = nº de presidências **da RVM** na janela ±`PRESIDENCY_CYCLE_WINDOW_WEEKS` (52).
- `Presidente FDS` (Fim de Semana / Reunião Pública) **NÃO** conta na fila cíclica M-1, nem dispara `samePartConflict` da Presidência RVM, nem entra no gate cruzado M-13 (segue pesando apenas em proximidade/carga geral com peso `0.65`).
- Ninguém recebe a (k+1)-ésima presidência enquanto houver elegível **disponível** com k.
- Presidências manuais contam. Disponibilidade (modo `never`/exceções) restringe o pool da semana, não a fila.

## M-2. Presidência é escolhida antes de todas as outras partes (3.4 = a)
- F1 roda para TODAS as semanas do batch antes de F2/F3/F4. A presidência tem precedência sobre todo outro uso de anciãos.
- Com M-1 em vigor, essa precedência não concentra presidências.

## M-3. Garantia de parte de estudante para anciãos e SMs (decisão 2026-10-09, atualizada 2026-11-17)
- Ancião/SM sem NENHUMA parte de estudante (leitura, demonstração, discurso de estudante; **titular ou ajudante**)
  em ±`STUDENT_PART_GUARANTEE_WEEKS` (13) → faixa 0 (antes das irmãs) em qualquer modalidade de estudante elegível.
- **Trava de Seca para Ancião (decisão 2026-11-17)**: O Ancião DEVE possuir a flag `elderCanDoStudentParts: true` em seus privilégios (padrão `false`). Se a flag estiver inativa ou ausente, o ancião NÃO entra na faixa 0 e permanece em sua faixa regular (faixa 3 em discurso/leitura, faixa 4 em demonstração). Servos Ministeriais mantêm a promoção normal de seca sem necessidade da flag.
- **Bônus de Ineditismo em Discurso de Estudante (decisão 2026-11-17)**: Na ordenação de Discurso de Estudante (Camada 2/3), candidatos com 0 discursos de estudante no ano civil da data de referência vêm primeiro (`studentTalksInYear === 0`), garantindo que todos os irmãos habilitados tenham oportunidade de discursar antes de repetições.
- Teto `STUDENT_GUARANTEE_MAX_PER_WEEK` (2) titulares ancião/SM por semana — equilíbrio com o ensino.
- Fora da seca: demonstração irmãs 1 › irmãos 2 › SM 3 › anciãos 4; leitura/discurso de estudante publicador 1 › SM 2 › ancião 3.
- Removida a antiga promoção condicionada a cobertura Tesouros+Vida Cristã.

## M-4. Irmãs têm faixa absoluta em demonstrações (3.3 = a)
- Fora da seca de M-3, toda irmã elegível vem antes de qualquer irmão em demonstração, independentemente de proximidade/carga.
- É política declarada, não rotação. Não converter em desempate sem nova decisão.

## M-5. Ensino ordenado por escassez real (3.5 = b)
- Dentro da semana, as partes de ensino (Discurso de Ensino, Dirigente EBC, Leitor EBC) são processadas
  da MENOR para a MAIOR quantidade de candidatos elegíveis naquele momento (`countEligibleCandidates`), desempate por `seq`.
- Não existe lista fixa de prioridade entre tipos de ensino.

## M-6. Toda parte com publicador em status VIVO é participação (3.6 = a, restrito em .05)
- PROPOSTA, DESIGNADA, APROVADA e CONCLUIDA pesam igual no histórico (carga, proximidade, fila).
- CANCELADA e REJEITADA **não são participação**, mesmo com nome na linha (o nome fica só para avisos/S-140).
  Fonte única: `historyAdapter` (`DEAD_PARTICIPATION_STATUSES`, `partsToHistoryRecords`).
- Higiene de propostas recusadas/expiradas é responsabilidade do ciclo de vida, não do motor.

## M-7. Gate de seção só compara partes da mesma classe e nunca piora espaçamento
- Tesouros: Discurso Tesouros ↔ Joias. Vida Cristã: Parte Vida Cristã ↔ Dirigente EBC.
- Leitura da Bíblia e Leitor EBC NÃO entram na dívida de seção (caso Israel Vieira).
- **Precedência de espaçamento (decisão 2026-12-04)**: o soft gate intra-seção nunca pode piorar a faixa (`priorityBucket`), nem descartar um candidato descansado (`proximityCost = 0`) ou mais espaçado para forçar alguém em semanas adjacentes (`proximityCost >= 0.5`).

## M-8. Semânticas de partes especiais
- Oração Final: isenta de proximidade; não conta como carga ao avaliar OUTRAS partes; conta ao avaliar a própria; pode ser 2ª parte da semana; nunca o presidente.
- Derivadas do presidente (oração inicial, comentários, elogios) e cânticos: nunca rodam, nunca contam.
- Necessidades Locais: conta como MAIN; pré-designações da fila são honradas.
- Ajudante conta como MAIN para proximidade e como "participação de estudante" para M-3.

## M-9. Restrição textual de gênero só em modalidades mistas
- "irmã/irmão" no texto da apostila restringe gênero apenas em demonstração e ajudante; em modalidades já exclusivas de irmãos é conteúdo, não restrição.

## M-10. Fidelidade do histórico
- Regeneração remove do histórico as próprias partes em regeneração (sem ghost history).
- Histórico sintético intra-batch: um registro por parte, com `resolvedPublisherId`.
- Sanity-check refaz designações inválidas; sem substituto → `PENDENTE` (nunca `CONCLUIDA` vazia).
- Identidade casa por id quando há id; nome só para legado.

## M-11. Operador > motor
- Na UI manual (`applyEngineRules=false`) não há texto da apostila, Q2/Q3 nem gates de parte/seção — só elegibilidade estrutural.
- Propostas manuais (`is_manual_override`) e partes DESIGNADA/APROVADA não são regeneradas sem pedido explícito.

## M-12. Memória de Recusa é semanal e vale para toda a semana (decisão 2026-10-09; ajuste UI 2026-11-30)
- Quem **recusou** (`refusal_logs` da semana: portal, Z-API, agente) ou **foi substituído** (`substituted_publisher_name`
  em qualquer parte da semana) fica inelegível para QUALQUER parte daquela semana no **motor** (geração, reatribuição automática e sugestão de substituto no painel).
- **Exceção de override manual na aba Apostila (decisão 2026-11-30, alinhada a M-11)**: no dropdown manual da aba Apostila (`PublisherSelect`), o publicador barrado exclusivamente pela Memória de Recusa permanece selecionável **no fim da lista com aviso explícito** (`optgroup` "Recusou / trocado nesta semana — forçar redesignação"), desde que estruturalmente elegível e sem outra parte ativa na mesma semana; o motor continua pulando-o integralmente.
- Fora da semana a recusa é neutra: nem crédito (M-6) nem penalidade.
- Aplicação: `getRankedEligibleForPart` lê substituições de `allWeekParts` e recebe recusas via `excludedPublisherNames` (`refusalMemoryService`).
- Troca manual em semana NÃO publicada não grava `substituted_publisher_name` (é remanejo, não ausência) — não gera exclusão.

## M-13. Proteção de Alta Visibilidade Pública — Papéis Exclusivos de Anciãos (decisão 2026-12-04)
- **Classe de Alta Visibilidade**: `Presidente` da RVM e `Dirigente do EBC` (partes âncora públicas exclusivas de anciãos; derivadas do Presidente e Ajudante não contam).
- **Fila cíclica do Dirigente do EBC**: faixa = nº de conduções do EBC na janela ±`CBS_CONDUCTOR_CYCLE_WINDOW_WEEKS` (52, simétrica; `0` desliga), garantindo equilíbrio anual igual ao da Presidência (`M-1`).
- **Gate cruzado `Presidente ↔ Dirigente EBC`**: quem assumiu um dos dois papéis não recebe o outro dentro de ±`HIGH_VISIBILITY_ELDER_RADIUS_WEEKS` (3 semanas, simétrico: passado e futuro; `0` desliga). Não duplica `samePartConflict` (repetição da mesma parte continua sob ±`HEAVY_ROLE_RADIUS`).
- **Cascata + Alerta Opção B (escopo estrito)**: se o pool esgotar em substituição automática (`replacementOrchestratorService`), o motor relaxa o gate para não deixar a parte descoberta, mas dispara alerta destacado indicando o motivo do relaxamento e eventuais partes `PROPOSTA` próximas do substituto **exclusivamente para SRVM, seus Ajudantes e Admin** (nunca CCA, Secretário, SS ou demais publicadores).

## M-14. Proteção Bidirecional de Menores / Pareamento Familiar Obrigatório (decisão 2026-12-21, `2026-12-21.01`)
- **Gate estrutural absoluto** (não relaxável, válido na geração, reatribuição e validação de dropdown): qualquer publicador com `canPairWithNonParent === false` **só pode formar par em demonstrações com responsáveis cadastrados em seu `parentIds`**, nos dois sentidos:
  - Como **Titular**: somente responsáveis em `titular.parentIds` são elegíveis como Ajudante.
  - Como **Ajudante**: somente pode atuar quando o Titular estiver em `publisher.parentIds`.
  - Sem responsáveis vinculados (`parentIds` vazio): bloqueado em demonstrações.
- **Composição estrita com S-38-T §7/§8/§10/§11**: a restrição familiar atua **antes** dos bypasses de gênero; em `Cultivando o Interesse` (§8) e `Fazendo Discípulos` (§10), além de estar em `parentIds`, o responsável precisa ser do **mesmo sexo** do menor (`km 5/97 p. 3`).
- **Guarda anti-beco-sem-saída (`rankedEligibleService`)**: ao avaliar um menor/restrito como Titular de demonstração sem ajudante ainda definido, o motor exige que exista **ao menos 1 responsável em `parentIds`** elegível como Ajudante para aquela modalidade, disponível na data, livre na semana (`excludeAssignedInSameWeek`) e fora da memória de recusa (`M-12`).
