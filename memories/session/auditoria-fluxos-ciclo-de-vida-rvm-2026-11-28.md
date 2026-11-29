# Sessão 2026-11-28 — Auditoria Forense de Ciclo de Vida & Conflitos no RVM (§43.35)

- **Data:** 2026-11-28 (BRT)
- **Responsável Epistêmico:** Eliezer Rosa
- **Tipo de Atividade:** Auditoria somente-leitura (`0` linhas de código executável alteradas; ambos os repositórios preservados intactos sobre os commits anteriores)
- **Referência complementar (local):** detalhes específicos da integração externa mantidos exclusivamente em `docs-local/_ESTADO-LOCAL.md` (§44)

## 1. Estado Verificado em Produção (`pevstuyzlewvjidjkmea`)
- `app_settings.zapi_automation_active = "true"` (auto-reassignment ativo em produção).
- **Triggers SQL ativos**:
  - `public.publishers`: `audit_publishers`, `trg_auto_publisher_portal_token` (`AFTER INSERT`), `trg_sync_publisher_jsonb_to_mer` (`AFTER INSERT/UPDATE OF data`, com trava dura SQL V-6).
  - `public.workbook_parts`: `audit_workbook_parts`, `trg_auto_resolve_publisher_fk`, `trg_enqueue_status_pdf` (dispara **somente** quando `OLD.status IS DISTINCT FROM NEW.status`), `trg_sync_chairman_derived_parts` (propaga Presidente para partes derivadas da semana).
  - `confirmation_portal_responses`, `refusal_logs`, `zapi_smart_interactions`: **0 triggers SQL**.

## 2. Comportamento Confirmado por Evento no RVM
1. **Confirmação via `zapi-smart-webhook`**: grava `status = 'DESIGNADA'`, limpa `needs_reassignment`, registra `confirmation_portal_responses` + `zapi_smart_interactions`, envia mensagem cordial de retorno, enfileira `status_pdf_queue` e atualiza a UI 1 em Realtime.
2. **Recusa via `zapi-smart-webhook`**: grava `status = 'REJEITADA'`, `needs_reassignment = true`, `had_refusal = true`, grava `refusal_logs` (Memória de Recusa `M-12`), aciona `headless-auto-reassign.yml` (`scripts/auto-reassign-bot.ts` ➡️ `replacementOrchestratorService.executeAutoReassignment`), executa o motor estrito `M-0…M-12`, gera S-89/S-140 e notifica partes envolvidas + liderança (ou `MÁQUINA PARADA` se não houver candidato elegível).
3. **Indisponibilidade / Ausência sobre partes futuras**: bloqueia imediatamente novas gerações (Regra 2 de `eligibilityService.ts`), silencia lembretes no `cron-whatsapp-reminders` (L670) quando `needs_reassignment = true` e aciona o banner manual `WeekConflictQueueBanner` na UI 1 — mas **não** dispara auto-reassign, **não** enfileira `status_pdf_queue` e **não** envia alerta imediato.
4. **Alteração de privilégios, papéis ou status em `public.publishers`**: efeito imediato em novas gerações/substituições (`eligibilityService.ts`), projeção automática para `M0–M2` (`trg_sync_publisher_jsonb_to_mer`), atualização de `hasCapability()` (M2) e atualização de `permission_policies` na UI 1 por `(condition, funcao)` sem nunca alterar `profiles.role` ou `governance.*` (V-6).

## 3. Lacunas Concretas Encontradas no Código do RVM (Pendentes de Decisão)
1. **`cron-whatsapp-reminders/index.ts` (L500–512 — `checkRefusalsLapsing`)**: quando uma parte já `DESIGNADA` recebe `needs_reassignment = true` sem alteração de `status`, a linha 510 a classifica como `isResolved = true` e a omite do alerta diário *"Substituições Pendentes (14 dias)"* à liderança.
2. **Auditoria de `workbook_parts` futuras em `UPDATE` de `publishers`**: perda de privilégio, seção, `condition`, mudança para `isHelperOnly = true` ou inativação (`isServing = false`) sem exclusão não marca automaticamente `needs_reassignment = true` nas partes futuras já designadas.
3. **Sinos da UI 1 (`confirmation_change_notifications`, `availability_change_notifications`, `publisher_profile_change_notifications`)**: populados apenas pelas RPCs do portal/UI, não por gravações diretas via webhook/integrações.

## 4. Próximo Passo Sugerido
- Aguardar escolha de Eliezer sobre quais lacunas priorizar (ordem recomendada: auditoria de partes futuras em perda de privilégio/status ➡️ correção de `checkRefusalsLapsing` + política de alerta/auto-reassign para conflitos ➡️ ajustes de sincronização local descritos em `docs-local/_ESTADO-LOCAL.md` §44).
