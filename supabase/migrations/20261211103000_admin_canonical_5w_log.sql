-- ============================================================================
-- Migration: 20261211103000_admin_canonical_5w_log.sql
-- Descrição:
--   Cria a RPC canônica `public.admin_get_canonical_5w_log` (SECURITY DEFINER,
--   estritamente fail-closed para Administrador Técnico via `public.is_admin()`).
--
--   Unifica todas as fontes reais de interações humanas, mensageria (WhatsApp,
--   Web Push, Portal de Confirmação, Filas), ocorrências técnicas (erros de
--   despacho, alertas sentinelas, bots/crons), cadastro/perfil, disponibilidade,
--   anúncios, autenticação, transações, IA/FinOps e auditoria estrutural sob o
--   contrato padronizado dos 5 W's:
--     - WHEN  : occurredAt / occurredAtBrt
--     - WHO   : whoActor / whoActorRole / whoTarget
--     - WHAT  : category / actionCode / whatSummary / status / severity
--     - WHERE : whereChannel / whereEntityType / whereEntityId / weekId / sourceTable
--     - WHY   : whyReason / technicalDetails (sanitizado, sem tokens/hashes)
--
-- Segurança:
--   - 100% ADITIVA (zero DROP, zero alteração no motor M-0..M-13).
--   - Exclusiva de `public.is_admin()` (não-admin recebe ERRCODE 42501).
--   - Nunca expõe tokens (`availability_history.token`, `publisher_profile_history.token`)
--     nem hashes (`circuit_overseer_access_codes.code_hash`).
--
-- ROLLBACK_SQL:
--   REVOKE ALL ON FUNCTION public.admin_get_canonical_5w_log(integer, text, text, text, text, text, integer, integer) FROM authenticated, service_role;
--   DROP FUNCTION IF EXISTS public.admin_get_canonical_5w_log(integer, text, text, text, text, text, integer, integer);
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_get_canonical_5w_log(
    p_days_back integer DEFAULT 14,
    p_view_mode text DEFAULT 'all',
    p_category text DEFAULT NULL,
    p_severity text DEFAULT NULL,
    p_channel text DEFAULT NULL,
    p_search text DEFAULT NULL,
    p_limit integer DEFAULT 100,
    p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_days integer := greatest(1, least(coalesce(p_days_back, 14), 365));
    v_mode text := lower(coalesce(nullif(trim(p_view_mode), ''), 'all'));
    v_cat text := upper(nullif(trim(coalesce(p_category, '')), ''));
    v_sev text := lower(nullif(trim(coalesce(p_severity, '')), ''));
    v_chan text := nullif(trim(coalesce(p_channel, '')), '');
    v_search text := nullif(trim(coalesce(p_search, '')), '');
    v_lim integer := greatest(10, least(coalesce(p_limit, 100), 500));
    v_off integer := greatest(0, coalesce(p_offset, 0));
    v_cutoff timestamptz := now() - make_interval(days => v_days);
    v_total integer := 0;
    v_by_cat jsonb := '{}'::jsonb;
    v_by_sev jsonb := '{}'::jsonb;
    v_items jsonb := '[]'::jsonb;
BEGIN
    IF coalesce(auth.role(), '') = 'service_role' THEN
        -- Chamada autorizada de backend/service_role
        NULL;
    ELSIF auth.uid() IS NULL
      AND coalesce(current_setting('request.jwt.claim.role', true), '') = ''
      AND session_user IN ('postgres', 'supabase_admin', 'service_role')
    THEN
        -- Execução administrativa direta via SQL/DBA sem contexto JWT de usuário
        NULL;
    ELSIF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Acesso negado: o Log Canônico 5 W''s é exclusivo do Administrador Técnico.'
            USING ERRCODE = '42501';
    END IF;

    IF v_mode NOT IN ('all', 'human', 'messaging', 'technical') THEN
        v_mode := 'all';
    END IF;

    WITH raw_events AS (
        -- 1. Z-API Outbound (disparos WhatsApp e erros técnicos de envio)
        SELECT
            'zapi:' || z.id::text AS id,
            z.dispatched_at AS occurred_at,
            'Sistema (Z-API)'::text AS who_actor,
            'Automação'::text AS who_actor_role,
            COALESCE(
                (SELECT p.data->>'name' FROM public.publishers p WHERE p.id::text = z.publisher_id::text LIMIT 1),
                NULLIF(trim(wp.resolved_publisher_name), ''),
                CASE WHEN z.recipient_phone IS NOT NULL THEN 'Tel: ***' || right(regexp_replace(z.recipient_phone, '\D', '', 'g'), 4) ELSE 'Destinatário' END
            ) AS who_target,
            CASE
                WHEN z.dispatch_type = 'SYSTEM_ERROR' OR upper(coalesce(z.status, '')) NOT LIKE 'SUCCESS%' THEN 'ERRO_TECNICO'
                ELSE 'MENSAGERIA'
            END AS category,
            coalesce(z.dispatch_type, 'ZAPI_DISPATCH') AS action_code,
            CASE
                WHEN z.dispatch_type = 'SYSTEM_ERROR' THEN 'Erro técnico registrado no fluxo Z-API'
                WHEN z.dispatch_type = 'PUBLICACAO_S89' THEN 'Convite S-89 enviado' || CASE WHEN wp.tipo_parte IS NOT NULL THEN ' (' || coalesce(nullif(trim(wp.part_title), ''), wp.tipo_parte) || ')' ELSE '' END
                WHEN z.dispatch_type = 'RESUMO_DESIGNAGOES_FUTURAS' THEN 'Resumo de próximas designações enviado'
                WHEN z.dispatch_type = 'ALERTA_REMOCAO' THEN 'Aviso de alteração/retirada de parte enviado'
                WHEN z.dispatch_type = 'ALERTA_PARCEIRO' THEN 'Aviso de atualização de parceiro enviado'
                WHEN z.dispatch_type LIKE 'LEMBRETE_%' OR z.dispatch_type LIKE 'COBRANCA_%' THEN 'Lembrete/cobrança (' || z.dispatch_type || ') enviado'
                WHEN z.dispatch_type LIKE 'ALERTA_%' THEN 'Alerta à liderança (' || z.dispatch_type || ')'
                ELSE 'Disparo WhatsApp (' || coalesce(z.dispatch_type, 'OUTBOUND') || ')'
            END AS what_summary,
            coalesce(z.status, 'UNKNOWN') AS status,
            CASE
                WHEN z.dispatch_type = 'SYSTEM_ERROR' THEN 'critical'
                WHEN upper(coalesce(z.status, '')) LIKE 'ERROR%' OR upper(coalesce(z.status, '')) LIKE 'FAIL%' THEN 'error'
                WHEN upper(coalesce(z.status, '')) NOT LIKE 'SUCCESS%' THEN 'warn'
                ELSE 'info'
            END AS severity,
            'WhatsApp'::text AS where_channel,
            'workbook_part'::text AS where_entity_type,
            z.part_id::text AS where_entity_id,
            wp.week_id AS week_id,
            'zapi_dispatch_log'::text AS source_table,
            CASE
                WHEN z.dispatch_type = 'SYSTEM_ERROR' THEN 'Falha reportada no despacho: ' || coalesce(z.status, 'sem detalhe')
                WHEN upper(coalesce(z.status, '')) NOT LIKE 'SUCCESS%' THEN 'Status de envio não bem-sucedido: ' || coalesce(z.status, 'desconhecido')
                WHEN z.incident_id IS NOT NULL THEN 'Vinculado ao incidente de redesignação ' || left(z.incident_id::text, 8)
                ELSE 'Fluxo automático/operacional de mensageria (' || coalesce(z.dispatch_type, 'Z-API') || ')'
            END AS why_reason,
            jsonb_strip_nulls(jsonb_build_object(
                'dispatch_type', z.dispatch_type,
                'status', z.status,
                'message_id', z.message_id,
                'incident_id', z.incident_id,
                'publisher_id', z.publisher_id,
                'phone_tail', CASE WHEN z.recipient_phone IS NOT NULL THEN right(regexp_replace(z.recipient_phone, '\D', '', 'g'), 4) ELSE NULL END
            )) AS technical_details,
            (z.dispatch_type <> 'SYSTEM_ERROR' AND upper(coalesce(z.status, '')) LIKE 'SUCCESS%') AS is_human,
            true AS is_messaging,
            (z.dispatch_type = 'SYSTEM_ERROR' OR upper(coalesce(z.status, '')) NOT LIKE 'SUCCESS%') AS is_technical
        FROM public.zapi_dispatch_log z
        LEFT JOIN public.workbook_parts wp
               ON wp.id::text = regexp_replace(coalesce(z.part_id::text, ''), '-(titular|ajudante)$', '', 'i')
        WHERE z.dispatched_at >= v_cutoff

        UNION ALL

        -- 2. Z-API Smart Interactions (mensagens recebidas, confirmações, recusas, permutas e decisões)
        SELECT
            'zsmart:' || s.id::text AS id,
            s.created_at AS occurred_at,
            COALESCE(NULLIF(trim(s.raw_payload->'metadata'->>'actor_name'), ''), NULLIF(trim(s.publisher_name), ''), 'Publicador') AS who_actor,
            CASE
                WHEN s.action_taken IN ('EXCLUDED_SWAP_APPROVED', 'EXCLUDED_SWAP_HELD_MANUAL') THEN 'Liderança'
                WHEN s.raw_payload->'metadata'->>'source' IN ('hg-sync-inbound', 'external_sync') THEN 'Sync Externo'
                ELSE 'Publicador'
            END AS who_actor_role,
            COALESCE(NULLIF(trim(s.publisher_name), ''), NULLIF(trim(wp.resolved_publisher_name), ''), 'Sistema') AS who_target,
            CASE
                WHEN upper(coalesce(s.action_taken, '')) LIKE '%ERROR%' THEN 'ERRO_TECNICO'
                ELSE 'INTERACAO'
            END AS category,
            coalesce(s.action_taken, s.detected_intent, 'INBOUND') AS action_code,
            CASE
                WHEN s.action_taken = 'STATUS_CONFIRMADA' THEN 'Confirmou presença em "' || coalesce(nullif(trim(wp.part_title), ''), nullif(trim(wp.tipo_parte), ''), 'Designação') || '"'
                WHEN s.action_taken = 'STATUS_REJEITADA' THEN 'Recusou designação "' || coalesce(nullif(trim(wp.part_title), ''), nullif(trim(wp.tipo_parte), ''), 'Designação') || '"'
                WHEN s.action_taken = 'HELD_THIRD_PARTY_EXTERNAL_REFUSAL' THEN 'Recusa de terceiro retida para decisão da liderança'
                WHEN s.action_taken = 'EXCLUDED_SWAP_APPROVED' THEN 'Liderança autorizou substituição imediata'
                WHEN s.action_taken = 'EXCLUDED_SWAP_HELD_MANUAL' THEN 'Liderança reteve parte para escolha manual'
                WHEN s.detected_intent = 'PERMUTA' THEN 'Solicitou troca/permuta de designação'
                WHEN s.detected_intent = 'DISPONIBILIDADE' THEN 'Interagiu sobre disponibilidade'
                ELSE 'Mensagem recebida: ' || left(coalesce(nullif(trim(s.inbound_text), ''), coalesce(s.detected_intent, 'sem texto')), 120)
            END AS what_summary,
            coalesce(s.action_taken, 'RECEIVED') AS status,
            CASE
                WHEN upper(coalesce(s.action_taken, '')) LIKE '%ERROR%' THEN 'error'
                WHEN s.action_taken IN ('STATUS_REJEITADA', 'HELD_THIRD_PARTY_EXTERNAL_REFUSAL') THEN 'warn'
                ELSE 'info'
            END AS severity,
            CASE
                WHEN s.raw_payload->'metadata'->>'source' IN ('hg-sync-inbound', 'external_sync') THEN 'Sync Externo'
                WHEN s.raw_payload->'metadata'->>'source' = 'confirmation-portal' THEN 'Portal Confirmação'
                ELSE 'WhatsApp'
            END AS where_channel,
            'workbook_part'::text AS where_entity_type,
            s.workbook_part_id::text AS where_entity_id,
            wp.week_id AS week_id,
            'zapi_smart_interactions'::text AS source_table,
            COALESCE(
                NULLIF(trim(s.reason_extracted), ''),
                CASE WHEN s.matched_by IS NOT NULL THEN 'Casamento via ' || s.matched_by || ' (intenção ' || coalesce(s.detected_intent, 'N/A') || ')' ELSE 'Interação recebida via webhook' END
            ) AS why_reason,
            jsonb_strip_nulls(jsonb_build_object(
                'detected_intent', s.detected_intent,
                'action_taken', s.action_taken,
                'matched_by', s.matched_by,
                'confidence', s.confidence,
                'processing_time_ms', s.processing_time_ms,
                'inbound_text', left(coalesce(s.inbound_text, ''), 300),
                'outbound_reply_text', left(coalesce(s.outbound_reply_text, ''), 300),
                'source', s.raw_payload->'metadata'->>'source'
            )) AS technical_details,
            true AS is_human,
            true AS is_messaging,
            (upper(coalesce(s.action_taken, '')) LIKE '%ERROR%') AS is_technical
        FROM public.zapi_smart_interactions s
        LEFT JOIN public.workbook_parts wp ON wp.id = s.workbook_part_id
        WHERE s.created_at >= v_cutoff

        UNION ALL

        -- 3. Web Push Outbound
        SELECT
            'push:' || p.id::text AS id,
            p.created_at AS occurred_at,
            'Sistema (Web Push)'::text AS who_actor,
            'Automação'::text AS who_actor_role,
            COALESCE(pub.data->>'name', p.publisher_id, 'Publicador') AS who_target,
            CASE WHEN upper(coalesce(p.status, '')) NOT LIKE 'SUCCESS%' THEN 'ERRO_TECNICO' ELSE 'MENSAGERIA' END AS category,
            coalesce(p.dispatch_type, 'WEB_PUSH') AS action_code,
            'Notificação Web Push (' || coalesce(p.dispatch_type, 'PUSH') || ')' AS what_summary,
            coalesce(p.status, 'UNKNOWN') AS status,
            CASE WHEN upper(coalesce(p.status, '')) NOT LIKE 'SUCCESS%' THEN 'error' ELSE 'info' END AS severity,
            'Web Push'::text AS where_channel,
            'workbook_part'::text AS where_entity_type,
            p.part_id::text AS where_entity_id,
            wp.week_id AS week_id,
            'push_dispatch_log'::text AS source_table,
            CASE
                WHEN upper(coalesce(p.status, '')) NOT LIKE 'SUCCESS%' THEN 'Falha no envio Web Push: ' || coalesce(p.status, 'erro')
                ELSE 'Espelhamento nativo de aviso (' || coalesce(p.dispatch_type, 'PUSH') || ')'
            END AS why_reason,
            jsonb_strip_nulls(jsonb_build_object(
                'zapi_log_id', p.zapi_log_id,
                'publisher_id', p.publisher_id,
                'status', p.status
            )) AS technical_details,
            (upper(coalesce(p.status, '')) LIKE 'SUCCESS%') AS is_human,
            true AS is_messaging,
            (upper(coalesce(p.status, '')) NOT LIKE 'SUCCESS%') AS is_technical
        FROM public.push_dispatch_log p
        LEFT JOIN public.publishers pub ON pub.id::text = p.publisher_id::text
        LEFT JOIN public.workbook_parts wp ON wp.id::text = p.part_id::text
        WHERE p.created_at >= v_cutoff

        UNION ALL

        -- 4. Respostas no Portal de Confirmação
        SELECT
            'portal:' || c.id::text AS id,
            c.created_at AS occurred_at,
            COALESCE(NULLIF(trim(c.authenticated_email), ''), pub.data->>'name', c.publisher_id, 'Publicador') AS who_actor,
            CASE WHEN c.trust_level = 'admin' THEN 'Admin' WHEN c.trust_level = 'external_sync' THEN 'Sync Externo' ELSE 'Publicador' END AS who_actor_role,
            COALESCE(pub.data->>'name', wp.resolved_publisher_name, c.publisher_id, 'Publicador') AS who_target,
            'INTERACAO'::text AS category,
            'PORTAL_' || upper(coalesce(c.response, 'RESPONSE')) AS action_code,
            CASE
                WHEN c.response = 'confirmed' THEN 'Confirmou designação via Portal' || CASE WHEN wp.tipo_parte IS NOT NULL THEN ' (' || coalesce(nullif(trim(wp.part_title), ''), wp.tipo_parte) || ')' ELSE '' END
                ELSE 'Recusou designação via Portal' || CASE WHEN wp.tipo_parte IS NOT NULL THEN ' (' || coalesce(nullif(trim(wp.part_title), ''), wp.tipo_parte) || ')' ELSE '' END
            END AS what_summary,
            coalesce(c.part_status_after, upper(c.response)) AS status,
            CASE WHEN c.response = 'refused' THEN 'warn' ELSE 'info' END AS severity,
            CASE WHEN c.trust_level = 'external_sync' THEN 'Sync Externo' ELSE 'Portal Confirmação' END AS where_channel,
            'workbook_part'::text AS where_entity_type,
            c.part_id::text AS where_entity_id,
            wp.week_id AS week_id,
            'confirmation_portal_responses'::text AS source_table,
            COALESCE(NULLIF(trim(c.response_reason), ''), 'Resposta registrada com confiança ' || coalesce(c.trust_level, 'token_only')) AS why_reason,
            jsonb_strip_nulls(jsonb_build_object(
                'response', c.response,
                'trust_level', c.trust_level,
                'part_status_after', c.part_status_after,
                'authenticated_email', c.authenticated_email
            )) AS technical_details,
            true AS is_human,
            true AS is_messaging,
            false AS is_technical
        FROM public.confirmation_portal_responses c
        LEFT JOIN public.publishers pub ON pub.id::text = c.publisher_id::text
        LEFT JOIN public.workbook_parts wp ON wp.id::text = c.part_id::text
        WHERE c.created_at >= v_cutoff

        UNION ALL

        -- 5. Alertas Sentinelas (A1–A4 / Cron Alerts)
        SELECT
            'alert:' || a.id::text AS id,
            a.created_at AS occurred_at,
            'Sentinela (Cron Alertas)'::text AS who_actor,
            'Monitoramento'::text AS who_actor_role,
            CASE WHEN a.recipient_phone IS NOT NULL THEN 'Liderança (***' || right(regexp_replace(a.recipient_phone, '\D', '', 'g'), 4) || ')' ELSE 'Liderança' END AS who_target,
            'ERRO_TECNICO'::text AS category,
            coalesce(a.alert_type, 'ALERT') AS action_code,
            'Alerta operacional ' || coalesce(a.alert_type, '') || ' [' || coalesce(a.alert_key, '') || ']' AS what_summary,
            coalesce(a.status, 'SENT') AS status,
            CASE
                WHEN a.alert_type = 'DISPATCH_ERROR' OR upper(coalesce(a.status, '')) LIKE 'ERR%' THEN 'error'
                ELSE 'warn'
            END AS severity,
            'Cron / Bot'::text AS where_channel,
            'alert'::text AS where_entity_type,
            a.alert_key AS where_entity_id,
            NULL::text AS week_id,
            'alert_notification_log'::text AS source_table,
            COALESCE(a.payload->>'summary', a.payload->>'reason', a.payload->>'message', 'Condição de alerta detectada pelo sentinela diário') AS why_reason,
            jsonb_strip_nulls(jsonb_build_object('alert_key', a.alert_key, 'alert_type', a.alert_type, 'status', a.status, 'payload', a.payload)) AS technical_details,
            false AS is_human,
            true AS is_messaging,
            true AS is_technical
        FROM public.alert_notification_log a
        WHERE a.created_at >= v_cutoff

        UNION ALL

        -- 6. Logs de Robô / Automação (D-30 / D-21)
        SELECT
            'bot:' || b.id::text AS id,
            b.created_at AS occurred_at,
            'Robô de Automação'::text AS who_actor,
            'Automação'::text AS who_actor_role,
            'Semana ' || b.week_id AS who_target,
            CASE WHEN b.status = 'ERROR' THEN 'ERRO_TECNICO' ELSE 'AUTOMACAO_BOT' END AS category,
            b.action_type AS action_code,
            'Execução ' || b.action_type || ' para semana ' || b.week_id AS what_summary,
            b.status AS status,
            CASE WHEN b.status = 'ERROR' THEN 'error' ELSE 'info' END AS severity,
            'Cron / Bot'::text AS where_channel,
            'week'::text AS where_entity_type,
            b.week_id AS where_entity_id,
            b.week_id AS week_id,
            'automation_bot_log'::text AS source_table,
            COALESCE(b.details->>'error', b.details->>'message', 'Execução agendada do robô de automação') AS why_reason,
            coalesce(b.details, '{}'::jsonb) AS technical_details,
            false AS is_human,
            false AS is_messaging,
            true AS is_technical
        FROM public.automation_bot_log b
        WHERE b.created_at >= v_cutoff

        UNION ALL

        -- 7. Fila WhatsApp (pendentes e erros)
        SELECT
            'wqueue:' || q.id::text AS id,
            coalesce(q.processed_at, q.created_at) AS occurred_at,
            'Fila WhatsApp'::text AS who_actor,
            'Automação'::text AS who_actor_role,
            COALESCE(q.payload->>'publisherName', q.payload->>'recipientName', 'Fila ' || q.type) AS who_target,
            CASE WHEN q.status = 'ERROR' THEN 'ERRO_TECNICO' ELSE 'MENSAGERIA' END AS category,
            'QUEUE_' || coalesce(q.type, 'WHATSAPP') AS action_code,
            'Item na fila WhatsApp (' || q.type || ') — ' || q.status AS what_summary,
            q.status AS status,
            CASE WHEN q.status = 'ERROR' THEN 'error' WHEN q.status = 'PENDING' THEN 'warn' ELSE 'info' END AS severity,
            'WhatsApp'::text AS where_channel,
            'whatsapp_queue'::text AS where_entity_type,
            q.id::text AS where_entity_id,
            q.payload->>'weekId' AS week_id,
            'whatsapp_queue'::text AS source_table,
            COALESCE(NULLIF(trim(q.error_message), ''), 'Enfileirado para processamento pelo robô WhatsApp') AS why_reason,
            jsonb_strip_nulls(jsonb_build_object('type', q.type, 'status', q.status, 'error_message', q.error_message, 'processed_at', q.processed_at)) AS technical_details,
            false AS is_human,
            true AS is_messaging,
            (q.status <> 'PROCESSED') AS is_technical
        FROM public.whatsapp_queue q
        WHERE coalesce(q.processed_at, q.created_at) >= v_cutoff

        UNION ALL

        -- 8. Fila Status PDF S-140
        SELECT
            'spdf:' || sp.id::text AS id,
            sp.status_changed_at AS occurred_at,
            'Gatilho Status PDF'::text AS who_actor,
            'Automação'::text AS who_actor_role,
            'Semana ' || sp.week_id AS who_target,
            'AUTOMACAO_BOT'::text AS category,
            'STATUS_PDF_QUEUE'::text AS action_code,
            'Solicitação de PDF de Status S-140 (semana ' || sp.week_id || ')' AS what_summary,
            CASE WHEN sp.processed THEN 'PROCESSED' ELSE 'PENDING' END AS status,
            CASE WHEN sp.processed THEN 'info' ELSE 'warn' END AS severity,
            'Cron / Bot'::text AS where_channel,
            'week'::text AS where_entity_type,
            sp.week_id AS where_entity_id,
            sp.week_id AS week_id,
            'status_pdf_queue'::text AS source_table,
            'Alteração de status/redesignação acionou emissão do PDF S-140'::text AS why_reason,
            jsonb_build_object('week_id', sp.week_id, 'processed', sp.processed) AS technical_details,
            false AS is_human,
            false AS is_messaging,
            true AS is_technical
        FROM public.status_pdf_queue sp
        WHERE sp.status_changed_at >= v_cutoff

        UNION ALL

        -- 9. Mensageria DAV (Onda 4 — message_dispatches)
        SELECT
            'mdisp:' || md.id::text AS id,
            md.sent_at AS occurred_at,
            'Mensageria DAV (' || coalesce(md.provider, 'system') || ')' AS who_actor,
            'Automação'::text AS who_actor_role,
            COALESCE(pub.data->>'name', md.publisher_id, 'Destinatário') AS who_target,
            CASE WHEN md.error IS NOT NULL OR lower(coalesce(md.status, '')) IN ('failed', 'error') THEN 'ERRO_TECNICO' ELSE 'MENSAGERIA' END AS category,
            coalesce(md.template_key, 'MESSAGE_DISPATCH') AS action_code,
            'Despacho ' || coalesce(md.channel, 'canal') || ': ' || left(coalesce(nullif(trim(md.content_preview), ''), coalesce(md.template_key, 'mensagem')), 120) AS what_summary,
            coalesce(md.status, 'SENT') AS status,
            CASE WHEN md.error IS NOT NULL OR lower(coalesce(md.status, '')) IN ('failed', 'error') THEN 'error' ELSE 'info' END AS severity,
            coalesce(md.channel, 'App / DAV') AS where_channel,
            'message_dispatch'::text AS where_entity_type,
            coalesce(md.workbook_part_id::text, md.schedule_slot_id::text, md.id::text) AS where_entity_id,
            NULL::text AS week_id,
            'message_dispatches'::text AS source_table,
            COALESCE(NULLIF(trim(md.error), ''), 'Despacho via mensageria unificada DAV') AS why_reason,
            jsonb_strip_nulls(jsonb_build_object('provider', md.provider, 'template_key', md.template_key, 'status', md.status, 'error', md.error)) AS technical_details,
            (md.error IS NULL) AS is_human,
            true AS is_messaging,
            (md.error IS NOT NULL) AS is_technical
        FROM public.message_dispatches md
        LEFT JOIN public.publishers pub ON pub.id::text = md.publisher_id::text
        WHERE md.sent_at >= v_cutoff

        UNION ALL

        -- 10. Interações DAV (Onda 4 — message_interactions)
        SELECT
            'minter:' || mi.id::text AS id,
            mi.received_at AS occurred_at,
            COALESCE(pub.data->>'name', mi.publisher_id, 'Publicador') AS who_actor,
            'Publicador'::text AS who_actor_role,
            'Sistema'::text AS who_target,
            'INTERACAO'::text AS category,
            coalesce(mi.resolved_intent, mi.kind, 'INTERACTION') AS action_code,
            'Interação (' || coalesce(mi.kind, 'msg') || '): ' || left(coalesce(nullif(trim(mi.raw_text), ''), mi.button_id, 'sem texto'), 120) AS what_summary,
            coalesce(mi.resolution, 'RECEIVED') AS status,
            'info'::text AS severity,
            'App / DAV'::text AS where_channel,
            'message_interaction'::text AS where_entity_type,
            coalesce(mi.dispatch_id::text, mi.id::text) AS where_entity_id,
            NULL::text AS week_id,
            'message_interactions'::text AS source_table,
            'Resolução: ' || coalesce(mi.resolution, 'pendente') || CASE WHEN mi.confidence IS NOT NULL THEN ' (confiança ' || round(mi.confidence::numeric, 2)::text || ')' ELSE '' END AS why_reason,
            jsonb_strip_nulls(jsonb_build_object('kind', mi.kind, 'button_id', mi.button_id, 'resolved_intent', mi.resolved_intent, 'resolution', mi.resolution, 'confidence', mi.confidence)) AS technical_details,
            true AS is_human,
            true AS is_messaging,
            false AS is_technical
        FROM public.message_interactions mi
        LEFT JOIN public.publishers pub ON pub.id::text = mi.publisher_id::text
        WHERE mi.received_at >= v_cutoff

        UNION ALL

        -- 11. Histórico de Disponibilidade (sem expor token)
        SELECT
            'avail:' || av.id::text AS id,
            av.changed_at AS occurred_at,
            coalesce(nullif(trim(av.author_label), ''), av.source) AS who_actor,
            av.source AS who_actor_role,
            coalesce(nullif(trim(av.publisher_name), ''), av.publisher_id) AS who_target,
            'DISPONIBILIDADE'::text AS category,
            'AVAILABILITY_CHANGED'::text AS action_code,
            'Disponibilidade atualizada para ' || coalesce(nullif(trim(av.publisher_name), ''), av.publisher_id) AS what_summary,
            'UPDATED'::text AS status,
            'info'::text AS severity,
            CASE av.source
                WHEN 'admin_app' THEN 'UI 1'
                WHEN 'admin_agent' THEN 'UI 1 (Agente)'
                WHEN 'publisher_portal' THEN 'Portal Disponibilidade'
                ELSE av.source
            END AS where_channel,
            'publisher'::text AS where_entity_type,
            av.publisher_id AS where_entity_id,
            NULL::text AS week_id,
            'availability_history'::text AS source_table,
            'Alteração de disponibilidade registrada via ' || coalesce(av.source, 'sistema') AS why_reason,
            jsonb_strip_nulls(jsonb_build_object(
                'source', av.source,
                'old_availability', av.old_availability,
                'new_availability', av.new_availability
            )) AS technical_details,
            true AS is_human,
            false AS is_messaging,
            false AS is_technical
        FROM public.availability_history av
        WHERE av.changed_at >= v_cutoff

        UNION ALL

        -- 12. Histórico de Perfil / Privilégios de Publicadores (sem expor token)
        SELECT
            'prof:' || pf.id::text AS id,
            pf.changed_at AS occurred_at,
            coalesce(nullif(trim(pf.author_label), ''), pf.source) AS who_actor,
            pf.source AS who_actor_role,
            coalesce(nullif(trim(pf.publisher_name), ''), pf.publisher_id) AS who_target,
            'CADASTRO_PERFIL'::text AS category,
            'PROFILE_UPDATED'::text AS action_code,
            'Cadastro atualizado (' || coalesce(array_to_string(pf.changed_fields, ', '), 'campos') || ') para ' || coalesce(nullif(trim(pf.publisher_name), ''), pf.publisher_id) AS what_summary,
            'UPDATED'::text AS status,
            CASE
                WHEN pf.changed_fields && ARRAY['privileges', 'condition', 'funcao', 'isServing', 'isHelperOnly'] THEN 'warn'
                ELSE 'info'
            END AS severity,
            CASE pf.source WHEN 'web_form' THEN 'Formulário CS' ELSE coalesce(pf.source, 'UI 1') END AS where_channel,
            'publisher'::text AS where_entity_type,
            pf.publisher_id AS where_entity_id,
            NULL::text AS week_id,
            'publisher_profile_history'::text AS source_table,
            'Campos alterados: ' || coalesce(array_to_string(pf.changed_fields, ', '), 'não informado') AS why_reason,
            jsonb_strip_nulls(jsonb_build_object(
                'source', pf.source,
                'changed_fields', pf.changed_fields,
                'author_id', pf.author_id
            )) AS technical_details,
            true AS is_human,
            false AS is_messaging,
            false AS is_technical
        FROM public.publisher_profile_history pf
        WHERE pf.changed_at >= v_cutoff

        UNION ALL

        -- 13. Histórico de Anúncios / Eventos Especiais
        SELECT
            'annh:' || ah.id::text AS id,
            ah.created_at AS occurred_at,
            coalesce(nullif(trim(ah.actor_label), ''), 'Sistema') AS who_actor,
            'Liderança'::text AS who_actor_role,
            'Evento ' || left(ah.event_id::text, 8) AS who_target,
            'CONGREGACAO'::text AS category,
            'ANNOUNCEMENT_' || upper(ah.action) AS action_code,
            'Anúncio/Evento: ' || ah.action || CASE WHEN nullif(trim(coalesce(ah.new_text, '')), '') IS NOT NULL THEN ' — ' || left(trim(ah.new_text), 100) ELSE '' END AS what_summary,
            upper(ah.action) AS status,
            CASE WHEN ah.action IN ('rejected', 'revoked') THEN 'warn' ELSE 'info' END AS severity,
            'UI 1'::text AS where_channel,
            'special_event'::text AS where_entity_type,
            ah.event_id::text AS where_entity_id,
            NULL::text AS week_id,
            'announcement_history'::text AS source_table,
            COALESCE(ah.metadata->>'reason', 'Fluxo de aprovação/gestão de anúncios') AS why_reason,
            coalesce(ah.metadata, '{}'::jsonb) AS technical_details,
            true AS is_human,
            (ah.action = 'whatsapp_dispatched') AS is_messaging,
            false AS is_technical
        FROM public.announcement_history ah
        WHERE ah.created_at >= v_cutoff

        UNION ALL

        -- 14. Activity Logs (interações operacionais + acessos SC)
        SELECT
            'act:' || al.id::text AS id,
            al.created_at AS occurred_at,
            coalesce(nullif(trim(al.publisher_name), ''), 'Sistema') AS who_actor,
            'Operação'::text AS who_actor_role,
            coalesce(nullif(trim(al.publisher_name), ''), 'Congregação') AS who_target,
            CASE
                WHEN al.type = 'CO_CODE_ACCESS' THEN 'GOVERNANCA'
                WHEN al.type IN ('CONFIRMATION', 'REFUSAL') THEN 'INTERACAO'
                WHEN upper(coalesce(al.status, '')) LIKE 'ERR%' THEN 'ERRO_TECNICO'
                ELSE 'MENSAGERIA'
            END AS category,
            coalesce(al.type, 'ACTIVITY') AS action_code,
            coalesce(nullif(trim(al.details), ''), al.type, 'Atividade registrada') AS what_summary,
            coalesce(al.status, 'OK') AS status,
            CASE
                WHEN upper(coalesce(al.status, '')) LIKE 'ERR%' THEN 'error'
                WHEN al.type = 'REFUSAL' THEN 'warn'
                ELSE 'info'
            END AS severity,
            'UI 1'::text AS where_channel,
            'workbook_part'::text AS where_entity_type,
            al.part_id::text AS where_entity_id,
            NULL::text AS week_id,
            'activity_logs'::text AS source_table,
            coalesce(nullif(trim(al.details), ''), 'Registro operacional (' || coalesce(al.type, 'EVENT') || ')') AS why_reason,
            jsonb_strip_nulls(jsonb_build_object('type', al.type, 'status', al.status, 'part_id', al.part_id)) AS technical_details,
            true AS is_human,
            (al.type NOT IN ('CO_CODE_ACCESS')) AS is_messaging,
            (upper(coalesce(al.status, '')) LIKE 'ERR%') AS is_technical
        FROM public.activity_logs al
        WHERE al.created_at >= v_cutoff

        UNION ALL

        -- 15. Explicações / Decisões Auditáveis de Designação (DAV)
        SELECT
            'exp:' || ae.id::text AS id,
            ae.created_at AS occurred_at,
            coalesce(nullif(trim(ae.created_by), ''), 'Motor / DAV') AS who_actor,
            coalesce(ae.decision_source, 'dav') AS who_actor_role,
            COALESCE(pub.data->>'name', ae.publisher_id, 'Designação') AS who_target,
            'DESIGNACAO'::text AS category,
            'EXPLANATION_' || upper(coalesce(ae.derived_state, 'RECORDED')) AS action_code,
            coalesce(nullif(trim(ae.summary_pt), ''), 'Decisão de designação registrada') AS what_summary,
            coalesce(ae.derived_state, 'RECORDED') AS status,
            'info'::text AS severity,
            'App / DAV'::text AS where_channel,
            'workbook_part'::text AS where_entity_type,
            ae.workbook_part_id::text AS where_entity_id,
            wp.week_id AS week_id,
            'assignment_explanations'::text AS source_table,
            'Regras ' || coalesce(ae.rules_version, 'vigente') || ' · origem ' || coalesce(ae.decision_source, 'dav') AS why_reason,
            jsonb_strip_nulls(jsonb_build_object('rules_version', ae.rules_version, 'decision_source', ae.decision_source, 'factors', ae.factors)) AS technical_details,
            true AS is_human,
            false AS is_messaging,
            false AS is_technical
        FROM public.assignment_explanations ae
        LEFT JOIN public.publishers pub ON pub.id::text = ae.publisher_id::text
        LEFT JOIN public.workbook_parts wp ON wp.id = ae.workbook_part_id
        WHERE ae.created_at >= v_cutoff

        UNION ALL

        -- 16. Autenticação & Segurança (auth_logs)
        SELECT
            'auth:' || au.id::text AS id,
            au.created_at AS occurred_at,
            coalesce(nullif(trim(au.email), ''), 'Usuário') AS who_actor,
            'Sessão'::text AS who_actor_role,
            'Sistema Auth'::text AS who_target,
            'AUTENTICACAO'::text AS category,
            'AUTH_' || upper(au.event_type) AS action_code,
            CASE au.event_type
                WHEN 'login' THEN 'Login realizado por ' || au.email
                WHEN 'logout' THEN 'Logout realizado por ' || au.email
                WHEN '2fa_request' THEN 'Solicitação de código 2FA para ' || au.email
                WHEN '2fa_verified' THEN '2FA validado com sucesso por ' || au.email
                WHEN '2fa_failed' THEN 'Falha na validação 2FA de ' || au.email
                ELSE 'Evento de autenticação (' || au.event_type || ') — ' || au.email
            END AS what_summary,
            upper(au.event_type) AS status,
            CASE WHEN au.event_type = '2fa_failed' THEN 'warn' ELSE 'info' END AS severity,
            'Autenticação'::text AS where_channel,
            'profile'::text AS where_entity_type,
            coalesce(au.profile_id::text, au.email) AS where_entity_id,
            NULL::text AS week_id,
            'auth_logs'::text AS source_table,
            COALESCE(au.metadata->>'reason', au.metadata->>'method', 'Evento de controle de acesso') AS why_reason,
            jsonb_strip_nulls(jsonb_build_object('event_type', au.event_type, 'ip_address', au.ip_address, 'user_agent', left(coalesce(au.user_agent, ''), 160), 'metadata', au.metadata)) AS technical_details,
            false AS is_human,
            false AS is_messaging,
            true AS is_technical
        FROM public.auth_logs au
        WHERE au.created_at >= v_cutoff

        UNION ALL

        -- 17. Transações de Aplicativo (transaction_logs)
        SELECT
            'tx:' || tx.id::text AS id,
            tx.created_at AS occurred_at,
            coalesce(nullif(trim(tx.email), ''), 'Sistema') AS who_actor,
            'Operador'::text AS who_actor_role,
            coalesce(tx.entity_type, 'entidade') || CASE WHEN tx.entity_id IS NOT NULL THEN ' (' || left(tx.entity_id, 16) || ')' ELSE '' END AS who_target,
            CASE
                WHEN tx.entity_type IN ('workbook_part', 'week') THEN 'DESIGNACAO'
                WHEN tx.entity_type = 'publisher' THEN 'CADASTRO_PERFIL'
                ELSE 'GOVERNANCA'
            END AS category,
            upper(tx.action) AS action_code,
            coalesce(nullif(trim(tx.description), ''), tx.action || ' em ' || coalesce(tx.entity_type, 'sistema')) AS what_summary,
            'COMMITTED'::text AS status,
            'info'::text AS severity,
            'UI 1'::text AS where_channel,
            coalesce(tx.entity_type, 'transaction') AS where_entity_type,
            tx.entity_id AS where_entity_id,
            NULL::text AS week_id,
            'transaction_logs'::text AS source_table,
            coalesce(nullif(trim(tx.description), ''), 'Transação registrada pela aplicação') AS why_reason,
            jsonb_strip_nulls(jsonb_build_object('action', tx.action, 'entity_type', tx.entity_type, 'entity_id', tx.entity_id)) AS technical_details,
            true AS is_human,
            false AS is_messaging,
            true AS is_technical
        FROM public.transaction_logs tx
        WHERE tx.created_at >= v_cutoff

        UNION ALL

        -- 18. Auditoria Estrutural de Banco (audit_log)
        SELECT
            'aud:' || alog.id::text AS id,
            alog.changed_at AS occurred_at,
            COALESCE(
                alog.new_data->>'updated_by',
                alog.new_data->>'created_by',
                alog.new_data->>'actor',
                'Trigger / BD'
            ) AS who_actor,
            'Auditoria BD'::text AS who_actor_role,
            COALESCE(
                alog.new_data->>'name',
                alog.new_data->>'resolved_publisher_name',
                alog.old_data->>'name',
                alog.table_name || '#' || left(coalesce(alog.record_id, ''), 10)
            ) AS who_target,
            CASE
                WHEN alog.operation IN ('AGENT_INTENT', 'AGENT_ACTION') THEN 'IA_FINOPS'
                WHEN alog.table_name IN ('workbook_parts', 'workbook_batches') THEN 'DESIGNACAO'
                WHEN alog.table_name = 'publishers' THEN 'CADASTRO_PERFIL'
                WHEN alog.table_name LIKE '%permission%' OR alog.table_name = 'profiles' THEN 'GOVERNANCA'
                ELSE 'GOVERNANCA'
            END AS category,
            alog.table_name || ':' || alog.operation AS action_code,
            alog.operation || ' em ' || alog.table_name ||
            CASE
                WHEN coalesce(alog.new_data->>'tipo_parte', '') <> '' THEN ' (' || (alog.new_data->>'tipo_parte') || ')'
                WHEN coalesce(alog.new_data->>'name', '') <> '' THEN ' (' || (alog.new_data->>'name') || ')'
                ELSE ''
            END AS what_summary,
            alog.operation AS status,
            CASE WHEN alog.operation = 'DELETE' THEN 'warn' ELSE 'info' END AS severity,
            'Banco / Trigger'::text AS where_channel,
            alog.table_name AS where_entity_type,
            alog.record_id AS where_entity_id,
            coalesce(alog.new_data->>'week_id', alog.old_data->>'week_id') AS week_id,
            'audit_log'::text AS source_table,
            CASE
                WHEN alog.operation IN ('AGENT_INTENT', 'AGENT_ACTION') THEN coalesce(alog.new_data->>'summary', alog.new_data->>'intent', 'Ação auditada do Agente')
                ELSE 'Alteração estrutural capturada por trigger em ' || alog.table_name
            END AS why_reason,
            jsonb_strip_nulls(jsonb_build_object(
                'table_name', alog.table_name,
                'operation', alog.operation,
                'record_id', alog.record_id,
                'ip_address', alog.ip_address
            )) AS technical_details,
            false AS is_human,
            false AS is_messaging,
            true AS is_technical
        FROM public.audit_log alog
        WHERE alog.changed_at >= v_cutoff

        UNION ALL

        -- 19. Decisões IA & FinOps (ai_decision_log)
        SELECT
            'aidec:' || ad.id::text AS id,
            ad.created_at AS occurred_at,
            COALESCE(pub.data->>'name', ad.actor_publisher_id, 'Assistente IA') AS who_actor,
            coalesce(ad.layer, 'IA') AS who_actor_role,
            coalesce(ad.action_id, ad.context_class, 'Consulta IA') AS who_target,
            'IA_FINOPS'::text AS category,
            coalesce(ad.layer, 'AI') || ':' || coalesce(ad.action_id, 'QUERY') AS action_code,
            'Decisão IA [' || ad.layer || '] ' || coalesce(ad.action_id, ad.context_class) ||
            CASE WHEN ad.model IS NOT NULL THEN ' (' || ad.model || ')' ELSE '' END AS what_summary,
            coalesce(ad.resolved_by, 'RESOLVED') AS status,
            'info'::text AS severity,
            coalesce(ad.channel, 'IA') AS where_channel,
            'ai_decision'::text AS where_entity_type,
            coalesce(ad.action_id, ad.id::text) AS where_entity_id,
            NULL::text AS week_id,
            'ai_decision_log'::text AS source_table,
            'Camada ' || ad.layer || ' · tokens ' || coalesce(ad.input_tokens, 0)::text || '/' || coalesce(ad.output_tokens, 0)::text ||
            ' · US$' || coalesce(round(ad.cost_usd::numeric, 5), 0)::text || ' · ' || coalesce(ad.latency_ms, 0)::text || 'ms' AS why_reason,
            jsonb_strip_nulls(jsonb_build_object(
                'layer', ad.layer,
                'provider', ad.provider,
                'model', ad.model,
                'input_tokens', ad.input_tokens,
                'output_tokens', ad.output_tokens,
                'cost_usd', ad.cost_usd,
                'latency_ms', ad.latency_ms,
                'confidence', ad.confidence,
                'pii_scope', ad.pii_scope
            )) AS technical_details,
            false AS is_human,
            false AS is_messaging,
            true AS is_technical
        FROM public.ai_decision_log ad
        LEFT JOIN public.publishers pub ON pub.id::text = ad.actor_publisher_id::text
        WHERE ad.created_at >= v_cutoff

        UNION ALL

        -- 20. Governança & Congregação (códigos SC, anúncios, fechamento mensal, territórios)
        SELECT
            'co:' || co.id::text AS id,
            coalesce(co.revoked_at, co.created_at) AS occurred_at,
            coalesce(co.revoked_by, co.created_by, 'Administração') AS who_actor,
            'Admin'::text AS who_actor_role,
            'Código SC ' || co.code_prefix AS who_target,
            'GOVERNANCA'::text AS category,
            CASE WHEN co.revoked_at IS NOT NULL THEN 'CO_CODE_REVOKED' ELSE 'CO_CODE_CREATED' END AS action_code,
            'Código de acesso SC ' || co.code_prefix || ' ("' || co.label || '")' AS what_summary,
            CASE WHEN co.revoked_at IS NOT NULL THEN 'REVOKED' ELSE 'ACTIVE' END AS status,
            CASE WHEN co.revoked_at IS NOT NULL THEN 'warn' ELSE 'info' END AS severity,
            'App / DAV'::text AS where_channel,
            'co_access_code'::text AS where_entity_type,
            co.id::text AS where_entity_id,
            NULL::text AS week_id,
            'circuit_overseer_access_codes'::text AS source_table,
            'Validade até ' || to_char(co.expires_at AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY') || ' · acessos: ' || coalesce(co.access_count, 0)::text AS why_reason,
            jsonb_build_object('code_prefix', co.code_prefix, 'access_count', co.access_count, 'expires_at', co.expires_at) AS technical_details,
            true AS is_human,
            false AS is_messaging,
            true AS is_technical
        FROM public.circuit_overseer_access_codes co
        WHERE coalesce(co.revoked_at, co.created_at) >= v_cutoff

        UNION ALL

        SELECT
            'mcls:' || mc.id::text AS id,
            coalesce(mc.updated_at, mc.created_at) AS occurred_at,
            coalesce(mc.closed_by, 'Secretaria') AS who_actor,
            'Secretaria'::text AS who_actor_role,
            'Mês ' || lpad(mc.reference_month::text, 2, '0') || '/' || mc.reference_year::text AS who_target,
            'CONGREGACAO'::text AS category,
            'MONTH_CLOSURE_' || upper(mc.status) AS action_code,
            'Fechamento mensal ' || lpad(mc.reference_month::text, 2, '0') || '/' || mc.reference_year::text || ' (' || mc.status || ')' AS what_summary,
            upper(mc.status) AS status,
            'info'::text AS severity,
            'App / DAV'::text AS where_channel,
            'month_closure'::text AS where_entity_type,
            mc.id::text AS where_entity_id,
            NULL::text AS week_id,
            'month_closures'::text AS source_table,
            COALESCE(NULLIF(trim(mc.notes), ''), 'Fechamento de relatório mensal da secretaria') AS why_reason,
            jsonb_build_object('reference_year', mc.reference_year, 'reference_month', mc.reference_month, 'status', mc.status) AS technical_details,
            true AS is_human,
            false AS is_messaging,
            false AS is_technical
        FROM public.month_closures mc
        WHERE coalesce(mc.updated_at, mc.created_at) >= v_cutoff

        UNION ALL

        SELECT
            'cann:' || ca.id::text AS id,
            coalesce(ca.updated_at, ca.created_at) AS occurred_at,
            coalesce(ca.updated_by, ca.created_by, 'Quadro de Anúncios') AS who_actor,
            'Liderança'::text AS who_actor_role,
            'Público: ' || ca.audience AS who_target,
            'CONGREGACAO'::text AS category,
            CASE WHEN ca.is_archived THEN 'ANNOUNCEMENT_ARCHIVED' ELSE 'ANNOUNCEMENT_PUBLISHED' END AS action_code,
            'Anúncio "' || ca.title || '" [' || ca.category || ']' AS what_summary,
            CASE WHEN ca.is_archived THEN 'ARCHIVED' ELSE 'PUBLISHED' END AS status,
            'info'::text AS severity,
            'App / DAV'::text AS where_channel,
            'announcement'::text AS where_entity_type,
            ca.id::text AS where_entity_id,
            NULL::text AS week_id,
            'congregation_announcements'::text AS source_table,
            'Quadro de anúncios (' || ca.category || ' / ' || ca.audience || ')' AS why_reason,
            jsonb_build_object('category', ca.category, 'audience', ca.audience, 'pinned', ca.pinned, 'is_archived', ca.is_archived) AS technical_details,
            true AS is_human,
            false AS is_messaging,
            false AS is_technical
        FROM public.congregation_announcements ca
        WHERE coalesce(ca.updated_at, ca.created_at) >= v_cutoff
    ),
    mode_scoped AS (
        SELECT *
        FROM raw_events
        WHERE v_mode = 'all'
           OR (v_mode = 'human' AND is_human)
           OR (v_mode = 'messaging' AND is_messaging)
           OR (v_mode = 'technical' AND is_technical)
    ),
    filtered AS (
        SELECT *
        FROM mode_scoped
        WHERE (v_cat IS NULL OR category = v_cat)
          AND (
              v_sev IS NULL
              OR (v_sev = 'errors_only' AND severity IN ('warn', 'error', 'critical'))
              OR severity = v_sev
          )
          AND (v_chan IS NULL OR lower(where_channel) = lower(v_chan))
          AND (
              v_search IS NULL
              OR who_actor ILIKE '%' || v_search || '%'
              OR who_target ILIKE '%' || v_search || '%'
              OR what_summary ILIKE '%' || v_search || '%'
              OR why_reason ILIKE '%' || v_search || '%'
              OR action_code ILIKE '%' || v_search || '%'
              OR coalesce(week_id, '') ILIKE '%' || v_search || '%'
              OR source_table ILIKE '%' || v_search || '%'
              OR coalesce(where_entity_id, '') ILIKE '%' || v_search || '%'
          )
    ),
    paged AS (
        SELECT *
        FROM filtered
        ORDER BY occurred_at DESC, id DESC
        LIMIT v_lim
        OFFSET v_off
    )
    SELECT
        (SELECT count(*)::int FROM filtered),
        coalesce(
            (SELECT jsonb_object_agg(cat, cnt)
             FROM (SELECT category AS cat, count(*)::int AS cnt FROM mode_scoped GROUP BY category) s1),
            '{}'::jsonb
        ),
        coalesce(
            (SELECT jsonb_object_agg(sev, cnt)
             FROM (SELECT severity AS sev, count(*)::int AS cnt FROM mode_scoped GROUP BY severity) s2),
            '{}'::jsonb
        ),
        coalesce(
            (SELECT jsonb_agg(
                jsonb_build_object(
                    'id', p.id,
                    'occurredAt', p.occurred_at,
                    'occurredAtBrt', to_char(p.occurred_at AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI:SS'),
                    'whoActor', p.who_actor,
                    'whoActorRole', p.who_actor_role,
                    'whoTarget', p.who_target,
                    'category', p.category,
                    'actionCode', p.action_code,
                    'whatSummary', p.what_summary,
                    'status', p.status,
                    'severity', p.severity,
                    'whereChannel', p.where_channel,
                    'whereEntityType', p.where_entity_type,
                    'whereEntityId', p.where_entity_id,
                    'weekId', p.week_id,
                    'sourceTable', p.source_table,
                    'whyReason', p.why_reason,
                    'technicalDetails', p.technical_details
                ) ORDER BY p.occurred_at DESC, p.id DESC
            ) FROM paged p),
            '[]'::jsonb
        )
    INTO v_total, v_by_cat, v_by_sev, v_items;

    RETURN jsonb_build_object(
        'daysBack', v_days,
        'viewMode', v_mode,
        'total', v_total,
        'limit', v_lim,
        'offset', v_off,
        'returned', jsonb_array_length(v_items),
        'summaryByCategory', v_by_cat,
        'summaryBySeverity', v_by_sev,
        'items', v_items
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_get_canonical_5w_log(integer, text, text, text, text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_canonical_5w_log(integer, text, text, text, text, text, integer, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.admin_get_canonical_5w_log(integer, text, text, text, text, text, integer, integer) IS
  'Log Canônico 5 W''s (Admin Técnico): linha do tempo unificada de mensageria, interações humanas, erros técnicos, bots/crons, cadastro, disponibilidade, autenticação, IA/FinOps e auditoria.';
