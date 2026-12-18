# Especificação Canônica: Ajuste Emergencial Z-API (S-89, Lembretes e S-140)

> **Data**: 2026-12-18  
> **Status**: Aprovado por Eliezer Rosa  
> **Tag de Checkpoint**: `checkpoint-pre-zapi-emergencial-2026-12-18`  

---

## 1. Classificação das Designações S-89

A lógica de envio de mensagens Z-API para S-89 é bifurcada em dois fluxos estritamente desacoplados:

### Fluxo A — Clássico / Completo (Mantido 100% igual a hoje)
Aplica-se exclusivamente a:
1. **Designações de Estudante com Ajudante na FSM**: partes onde há titular E ajudante definido ou previsto estruturalmente (demonstrações, conversas, etc.).
2. **Leitura da Bíblia**: parte individual que expressamente permanece no fluxo completo por decisão teocrática.

**Comportamento do Fluxo A**:
- Envio da imagem do S-89.
- Botões interativos completos (Confirmar, Não Poderei, Trocar p/ Ajudante / Inversão FSM).
- Lembretes automáticos (72h / D-9) normais.
- Resumo de próximas partes com status e botões de ação rápida.

---

### Fluxo B — Simplificado / App Externo (Novo Ajuste)
Aplica-se a:
1. **Todas as demais partes individuais** (1 titular, sem ajudante):
   - Discurso de Estudante na FSM.
   - Tesouros da Palavra de Deus (Discurso).
   - Encontre Joias Espirituais.
   - Nossa Vida Cristã (partes locais, necessidades, etc.).
   - Estudo Bíblico de Congregação (Dirigente e Leitor).
   - Oração Inicial / Oração Final / Presidente.
   - Qualquer outra parte sem ajudante, exceto Leitura da Bíblia.

**Comportamento do Fluxo B**:
- Envio da imagem do S-89.
- **Apenas 1 botão**: abrir o app oficial externo (rótulo e URL obtidos de `app_settings` / variável segura do Supabase; sem valores fixos em código).
- **Zero lembretes**: nenhuma cobrança (72h / D-9).
- **Zero resumo de partes**: não envia o resumo desacoplado nem botões de aceite/recusa.

---

## 2. Destinatários do Pacote S-140

O pacote S-140 gerencial (PDF/painel unificado com links WhatsApp) terá envio restrito:

### Recebem S-140 (conforme agenda/cron):
- Superintendente da Reunião Vida e Ministério (SRVM).
- Ajudantes do SRVM (`Ajudante do Superintendente da Reunião Vida e Ministério` e `Ajudante SRVM Lembretes`).
- Administrador Técnico (`Admin`).
- Responsável pelo Quadro de Anúncios (`Quadro de Anúncios` / `Resp. Quadro Anúncios`).

### NÃO recebem S-140:
- Demais Anciãos que não exercem as funções acima.
- Servos Ministeriais (SMs) em geral.
- Grupos de WhatsApp.

---

## 3. Diretrizes de Implementação e Arquitetura
1. **Desacoplamento Absoluto**: Novas Edge Functions / endpoints de webhook para os fluxos novos, mantendo as rotas legadas intactas para contingência e isolamento de riscos.
2. **Isolamento de Segurança**: URL e título do botão do app externo gerenciados dinamicamente via `app_settings` (chave `external_app_link_config`), mantendo o repositório público 100% neutro e limpo de qualquer referência literal externa.
3. **Função Pura Classificadora**: Implementada no core (`src/core/dispatch/`) e amplamente coberta por testes unitários antes de qualquer deploy em produção.
