---
description: "Declaração de Intenção Final e Visão Arquitetural do RVM Designações — fonte canônica de longo alcance"
authorization: per-step
invariants:
  - "NUNCA alterar esta declaração de visão sem decisão explícita do Eliezer (Responsável Epistêmico)"
  - "O núcleo do RVM (MER, serviços, ações DAV e capabilities) permanece 100% agnóstico e livre de dialetos de sistemas externos"
  - "Pontes externas de sincronização são sempre opcionais, desacopladas e atuam apenas como Camada Anticorrupção (ACL)"
  - "Todas as UIs oficiais e clientes externos autorizados compartilham o mesmo núcleo determinístico (Micro-Funções Atômicas DAV), as mesmas RPCs transacionais e o mesmo modelo de capabilities"
  - "Capabilities de governança técnica (governance.*, incluindo o portão de entrada governance.ui.* de cada UI) exigem concessão explícita do Administrador Técnico e nunca são concedidas automaticamente por responsabilidades congregacionais ou sincronizações externas"
---

# Declaração de Intenção Final — Visão Arquitetural do RVM (2026-11-27 · Adenda 2026-11-29)

> **Documento canônico de intenção (Paradigma IDD).** Ratificado pelo Responsável Epistêmico (Eliezer Rosa) em 2026-11-27 e atualizado com autorização expressa em 2026-11-29 (`V-3`, `V-7`, `V-8`).
> Em caso de conflito de rumo arquitetural, esta visão prevalece sobre atalhos locais de implementação.

---

## V-1. Cobertura Funcional Completa da Gestão Congregacional
- O RVM tem como destino dar suporte nativo a **todas** as funcionalidades operacionais de gestão congregacional, incluindo:
  - Reunião de Meio de Semana (apostila, motor determinístico `M-0…M-12`, S-89/S-140, confirmações e substituições);
  - Reunião de Fim de Semana (presidente, leitor de A Sentinela, oradores locais/visitantes, esboços e discursos fora);
  - Relatórios Mensais de Campo e Assistência (S-4, S-1, S-21, S-10, S-88 e fechamento mensal);
  - Territórios com ciclo de vida completo (retirada, devolução, prazos, pedidos e S-13);
  - Escalas de apoio e rotina congregacional (áudio/vídeo, indicadores, microfones, limpeza, serviço de campo, testemunho público, quadro de avisos e escalas personalizadas);
  - **Integração com calendários** (exportação/assinatura `.ics`, interoperabilidade com calendários pessoais, ausências por intervalo `[start_at, end_at]` com fuso horário e eventos congregacionais).

## V-2. Pontes Externas Opcionais e Desacoplamento Total (Anti-Corruption Layer)
- Qualquer ponte externa de sincronização com sistemas terceiros deve permanecer **100% desacoplada do núcleo do RVM**, coesa em si mesma e **opcional** para qualquer congregação que adote o RVM no futuro.
- O núcleo do RVM **não depende** de nenhum sistema externo para operar e **não adota** nomes, formatos ou semânticas proprietárias de terceiros em seu modelo de domínio.
- Toda tradução entre sistemas externos e o RVM ocorre estritamente na borda do adaptador externo, gravando e lendo exclusivamente através do **Contrato Canônico Neutro do RVM** (`src/contracts/canonicalPublisherContract.ts` e futuras tabelas M0–M2 com `external_identities` e `congregation_id`).

## V-3. UI 1 — Console Original do RVM (Diferenciais Completos, Governança e Crises)
- A interface clássica original (`index.html`) preserva integralmente os diferenciais exclusivos do RVM — Motor `M-0…M-12`, aba Apostila, aba Agente, workflow de Eventos Especiais, pré-designação de Necessidades Locais, mensageria Z-API (S-89/S-140) e ferramentas de governança/crise — com **impacto zero** durante a evolução das demais UIs.
- Novas interfaces cotidianas de gestão evoluem em shells separados (UI 2, UI 3 e clientes desktop modulares opcionais em V-8), evitando sobrecarga ou regressões na UI 1.

## V-4. UI 2 — Conversa RVM (Interação Orientada a Intenções + DAV)
- Interface conversacional (já iniciada em `src/features/conversa/`) onde intenções em linguagem natural são discernidas por camada determinística L0 + Chat-IA-LLM, executando **exclusivamente Micro-Funções Atômicas de código duro (DAV)** sujeitas às permissões do usuário, com confirmação humana antes de mutações e modais/relatórios de saída flexível (visual, PDF, imagem S-n, compartilhamento).

## V-5. UI 3 — Experiência "Celular Android" (UIX Launcher Dirigida por JSON)
- Interface construída sobre um **motor UIX estilo Tela Inicial do Android dirigida por input JSON** (`memories/repo/especificacao-ui3-android-launcher-json.md`), com barra superior de busca/atalho rápido, grade multi-páginas (padrão `5×6`), **pastas translúcidas com miniatura 2×2 contendo micro-funções executáveis**, widgets encaixáveis no grid (ex.: agenda central de próximos compromissos com botão `+`) e **dock inferior fixo**.
- Suporta **toda a dinâmica nativa de um launcher Android** (touch + pointer): pressionar e arrastar ícones/pastas/widgets no grid e no dock, **criar pastas arrastando um app sobre outro**, adicionar/reordenar/renomear pastas inline, retirar apps arrastando para fora da pasta (com dissolução automática), alternar/criar páginas nas bordas e persistir/exportar o JSON de layout pessoal — sempre reconciliado de forma *fail-closed* contra as capabilities autorizadas do usuário.
- A UI 3 consome **exatamente o mesmo núcleo de serviços, contratos e Micro-Funções Atômicas DAV** da UI 2 — nunca duplica regras de negócio nem acessa tabelas diretamente fora das portas de domínio.

## V-6. Núcleo Único, Capabilities de Domínio e Evolução Incremental (Sem Big-Bang)
- **Arquitetura Hexagonal:** todas as UIs, canais de mensageria (WhatsApp/Web Push) e pontes externas opcionais são adaptadores sobre um único núcleo (MER tipado + Serviços Determinísticos + Micro-Funções Atômicas DAV + Capabilities).
- **Capabilities Unificadas:** permissões evoluem de listas de abas fixas para **capabilities de domínio** + escopo (`self_only`, `group_only`, `congregation`, `technical_admin`) que filtram simultaneamente a visibilidade e a execução em qualquer UI.
- **Isolamento Estrito de Governança Técnica:** capabilities `governance.*` (acesso às UIs, administração de banco, credenciais, webhooks e overrides) são sempre concedidas por ato explícito do Administrador Técnico e **jamais** derivadas automaticamente de funções congregacionais (preservando a invariante do CCA) ou de sincronizações externas.
- **Multi-congregação desde a raiz:** novas entidades do MER já nascem preparadas para `congregation_id` (default da congregação ativa), viabilizando uso futuro por outras congregações sem reescrita de esquema.
- **Migração em Fatias Verticais (M0–M7):** priorizar o alicerce comum (M0–M2: cadastro único de publicadores, catálogo de privilégios, papéis congregacionais, capabilities e vínculos externos) e ativar os demais módulos apenas em fatias verticais completas (schema + Micro-Função Atômica DAV + interfaces + testes), evitando tabelas vazias sem consumidor.

## V-7. Micro-Funções Atômicas (DAV) como Único Portão do Backend & Concessão em 2 Níveis
- **Único Meio de Execução Determinística:** toda nova operação de leitura/escrita no RVM é modelada como uma **Micro-Função Atômica (`src/core/actions/`)** acoplada a uma **RPC transacional `SECURITY DEFINER`** no backend (com revalidação fail-closed de capability, escopo e `congregation_id` dentro do banco). Nenhuma UI nova escreve diretamente em tabela fora das micro-funções atômicas.
- **Concessão em 2 Níveis para Todas as UIs:**
  1. **Portão de Entrada por UI (`governance.ui.*`):** o acesso de entrada a **qualquer UI** (`classic_rvm`, `conversa`, `mobile`, `desktop_suite`) exige concessão explícita do Administrador Técnico sob a trava dura SQL V-6.
  2. **Visibilidade e Ação Interna por Capabilities:** dentro de cada UI autorizada, abas, mini-apps, intenções e botões são filtrados deterministicamente pelas capabilities de domínio e escopo do usuário.

## V-8. Clientes Desktop Modulares Isolados sobre o Mesmo Backend Soberano
- Interfaces desktop modulares adicionais (ex.: console operacional limpo em abas por domínio congregacional) podem operar em **repositório próprio e isolado**, com deploy independente, consumindo o **mesmo backend soberano** (mesmo Supabase, mesmas RPCs transacionais e o mesmo `src/core/` pinado), garantindo **impacto zero** na UI 1 original e coexistência plena com pontes externas opcionais (`V-2`).
