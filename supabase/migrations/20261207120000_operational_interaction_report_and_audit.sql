-- Migration: 20261207120000_operational_interaction_report_and_audit.sql
-- Descrição:
--   1. Estende o CHECK constraint de `confirmation_portal_responses.trust_level` para aceitar `'external_sync'`
--      (diferenciando respostas vindas do WhatsApp vs sincronização externa vs link de confirmação).
--   2. Cria função determinística `public.resolve_effective_midweek_date(text)` usando as 3 camadas:
--      exceção semanal (`s89_meeting_day_by_week`) -> rodízio anual (`congregation_meeting_schedule.rotations`)
--      -> horário vigente (`congregation_meeting_schedule.current`) -> fallback quinta-feira (4).
--   3. Cria a View Canônica de Negócio `public.vw_operational_interaction_report` (Log Canônico Humano):
--      100% em português natural (sem nomes de funções, tabelas, enums internos, stacks ou marcas externas),
--      separando-a claramente do Log Técnico (`zapi_smart_interactions`, `zapi_dispatch_log`, `audit_log`,
--      `alert_notification_log` e logs locais de serviço).

-- ============================================================================
-- 1. CHECK constraint seguro em confirmation_portal_responses.trust_level
-- ============================================================================
DO $$
DECLARE
    v_conname text;
BEGIN
    SELECT c.conname INTO v_conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'confirmation_portal_responses'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%trust_level%';

    IF v_conname IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.confirmation_portal_responses DROP CONSTRAINT %I', v_conname);
    END IF;

    ALTER TABLE public.confirmation_portal_responses
        ADD CONSTRAINT confirmation_portal_responses_trust_level_check
        CHECK (trust_level IN ('token_only', 'identified', 'verified', 'admin', 'zapi', 'external_sync'));
END $$;

-- ============================================================================
-- 2. Função canônica para resolver a data efetiva da reunião de meio de semana
-- ============================================================================
CREATE OR REPLACE FUNCTION public.resolve_effective_midweek_date(p_week_id text)
RETURNS date
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_base date;
    v_overrides jsonb;
    v_schedule jsonb;
    v_dow int := NULL;
    v_rot jsonb;
    v_rot_dow int;
    v_rot_from date;
    v_cand date;
    v_base_dow int;
BEGIN
    IF p_week_id IS NULL OR p_week_id !~ '^\d{4}-\d{2}-\d{2}' THEN
        RETURN NULL;
    END IF;

    v_base := substring(p_week_id FROM 1 FOR 10)::date;
    v_base_dow := EXTRACT(DOW FROM v_base)::int; -- 0=dom .. 6=sab

    SELECT value INTO v_overrides
    FROM public.app_settings
    WHERE key = 's89_meeting_day_by_week'
    LIMIT 1;

    -- Prioridade 1: Exceção pontual da semana
    IF v_overrides IS NOT NULL AND (v_overrides ? p_week_id) THEN
        BEGIN
            v_dow := (v_overrides->>p_week_id)::int;
        EXCEPTION WHEN OTHERS THEN
            v_dow := NULL;
        END;
    END IF;

    -- Prioridade 2 & 3: Rodízio anual por vigência / Horário vigente
    IF v_dow IS NULL THEN
        SELECT value INTO v_schedule
        FROM public.app_settings
        WHERE key = 'congregation_meeting_schedule'
        LIMIT 1;

        IF v_schedule IS NOT NULL AND jsonb_typeof(v_schedule->'rotations') = 'array' THEN
            FOR v_rot IN
                SELECT elem
                FROM jsonb_array_elements(v_schedule->'rotations') AS elem
                ORDER BY COALESCE(elem->>'effectiveFrom', '') DESC
            LOOP
                IF COALESCE(v_rot->>'effectiveFrom', '') ~ '^\d{4}-\d{2}-\d{2}'
                   AND COALESCE(v_rot->>'midweekDow', '') ~ '^\d+$' THEN
                    v_rot_from := substring(v_rot->>'effectiveFrom' FROM 1 FOR 10)::date;
                    v_rot_dow := (v_rot->>'midweekDow')::int;
                    v_cand := v_base + ((v_rot_dow - v_base_dow + 7) % 7);
                    IF v_cand >= v_rot_from THEN
                        v_dow := v_rot_dow;
                        EXIT;
                    END IF;
                END IF;
            END LOOP;
        END IF;

        IF v_dow IS NULL AND v_schedule IS NOT NULL AND COALESCE(v_schedule->'current'->>'midweekDow', '') ~ '^\d+$' THEN
            v_dow := (v_schedule->'current'->>'midweekDow')::int;
        END IF;
    END IF;

    IF v_dow IS NULL OR v_dow < 0 OR v_dow > 6 THEN
        v_dow := 4; -- Fallback seguro: quinta-feira
    END IF;

    RETURN v_base + ((v_dow - v_base_dow + 7) % 7);
END;
$$;

GRANT EXECUTE ON FUNCTION public.resolve_effective_midweek_date(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_effective_midweek_date(text) TO service_role;

-- ============================================================================
-- 3. LOG CANÔNICO OPERACIONAL HUMANO (Relatório de Gestão e Pastoral)
--    Zero termos técnicos, zero nomes de tabelas/funções, zero enums internos.
-- ============================================================================
CREATE OR REPLACE VIEW public.vw_operational_interaction_report AS

-- A. Interações recebidas (confirmações, recusas, pedidos de troca e decisões da liderança)
SELECT
    s.created_at AS event_at,
    to_char(s.created_at AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') AS event_at_brt,
    wp.week_id,
    public.resolve_effective_midweek_date(wp.week_id) AS meeting_date,
    to_char(public.resolve_effective_midweek_date(wp.week_id), 'DD/MM/YYYY') AS meeting_date_br,
    COALESCE(NULLIF(trim(wp.part_title), ''), NULLIF(trim(wp.tipo_parte), ''), 'Designação') AS part_label,
    COALESCE(NULLIF(trim(s.publisher_name), ''), NULLIF(trim(wp.resolved_publisher_name), ''), 'Publicador') AS participant_name,
    CASE
        WHEN s.action_taken = 'EXCLUDED_SWAP_APPROVED' THEN 'Decisão da liderança'
        WHEN s.action_taken = 'EXCLUDED_SWAP_HELD_MANUAL' THEN 'Decisão da liderança'
        WHEN s.action_taken = 'HELD_THIRD_PARTY_EXTERNAL_REFUSAL' THEN 'Aguardando confirmação da liderança'
        WHEN s.detected_intent = 'CONFIRMAR' THEN 'Confirmação'
        WHEN s.detected_intent = 'RECUSAR' THEN 'Recusa'
        WHEN s.detected_intent = 'PERMUTA' THEN 'Pedido de troca'
        WHEN s.detected_intent = 'DISPONIBILIDADE' THEN 'Disponibilidade'
        ELSE 'Mensagem recebida'
    END AS event_category,
    CASE
        WHEN s.action_taken = 'STATUS_CONFIRMADA' THEN
            COALESCE(s.publisher_name, 'Publicador') || ' confirmou presença em "' ||
            COALESCE(NULLIF(trim(wp.part_title), ''), NULLIF(trim(wp.tipo_parte), ''), 'Designação') || '"' ||
            CASE WHEN wp.week_id IS NOT NULL THEN ' (reunião de ' || to_char(public.resolve_effective_midweek_date(wp.week_id), 'DD/MM/YYYY') || ')' ELSE '' END || '.'
        WHEN s.action_taken = 'STATUS_REJEITADA' THEN
            COALESCE(s.publisher_name, 'Publicador') || ' informou que não poderá realizar "' ||
            COALESCE(NULLIF(trim(wp.part_title), ''), NULLIF(trim(wp.tipo_parte), ''), 'Designação') || '"' ||
            CASE WHEN wp.week_id IS NOT NULL THEN ' (reunião de ' || to_char(public.resolve_effective_midweek_date(wp.week_id), 'DD/MM/YYYY') || ')' ELSE '' END || '.'
        WHEN s.action_taken = 'HELD_THIRD_PARTY_EXTERNAL_REFUSAL' THEN
            'Recusa registrada por ' || COALESCE(NULLIF(trim(s.raw_payload->'metadata'->>'actor_name'), ''), 'outro usuário') ||
            ' em parte já confirmada de ' || COALESCE(s.publisher_name, 'Publicador') ||
            ' — troca automática retida para decisão da liderança.'
        WHEN s.action_taken = 'EXCLUDED_SWAP_APPROVED' THEN
            COALESCE(s.publisher_name, 'Liderança') || ' autorizou a substituição imediata de "' ||
            COALESCE(NULLIF(trim(wp.part_title), ''), NULLIF(trim(wp.tipo_parte), ''), 'Designação') || '".'
        WHEN s.action_taken = 'EXCLUDED_SWAP_HELD_MANUAL' THEN
            COALESCE(s.publisher_name, 'Liderança') || ' optou por manter "' ||
            COALESCE(NULLIF(trim(wp.part_title), ''), NULLIF(trim(wp.tipo_parte), ''), 'Designação') || '" para escolha manual.'
        WHEN s.detected_intent = 'PERMUTA' THEN
            COALESCE(s.publisher_name, 'Publicador') || ' solicitou avaliação de troca para "' ||
            COALESCE(NULLIF(trim(wp.part_title), ''), NULLIF(trim(wp.tipo_parte), ''), 'Designação') || '".'
        ELSE
            COALESCE(s.publisher_name, 'Publicador') || ' enviou mensagem sobre a reunião.'
    END AS summary,
    COALESCE(
        NULLIF(trim(s.raw_payload->'metadata'->>'actor_name'), ''),
        NULLIF(trim(s.publisher_name), ''),
        'Publicador'
    ) AS actor_name,
    CASE
        WHEN s.raw_payload->'metadata'->>'source' IN ('hg-sync-inbound', 'external_sync') THEN 'Aplicativo externo'
        WHEN s.raw_payload->'metadata'->>'source' = 'confirmation-portal' THEN 'Link de confirmação'
        ELSE 'WhatsApp'
    END AS channel_label
FROM public.zapi_smart_interactions s
LEFT JOIN public.workbook_parts wp ON wp.id::text = s.workbook_part_id::text
WHERE s.action_taken IN (
    'STATUS_CONFIRMADA',
    'STATUS_REJEITADA',
    'HELD_THIRD_PARTY_EXTERNAL_REFUSAL',
    'EXCLUDED_SWAP_APPROVED',
    'EXCLUDED_SWAP_HELD_MANUAL',
    'SWAP_REQUESTED',
    'DISPONIBILIDADE_REQUESTED'
)

UNION ALL

-- B. Envios relevantes pelo WhatsApp (convites, resumos, lembretes, remoções e avisos à liderança)
SELECT
    z.dispatched_at AS event_at,
    to_char(z.dispatched_at AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') AS event_at_brt,
    wp.week_id,
    public.resolve_effective_midweek_date(wp.week_id) AS meeting_date,
    to_char(public.resolve_effective_midweek_date(wp.week_id), 'DD/MM/YYYY') AS meeting_date_br,
    COALESCE(NULLIF(trim(wp.part_title), ''), NULLIF(trim(wp.tipo_parte), ''), 'Programação da reunião') AS part_label,
    COALESCE(
        (SELECT p.data->>'name' FROM public.publishers p WHERE p.id::text = z.publisher_id::text LIMIT 1),
        NULLIF(trim(wp.resolved_publisher_name), ''),
        'Destinatário'
    ) AS participant_name,
    CASE
        WHEN z.dispatch_type = 'PUBLICACAO_S89' THEN 'Convite enviado'
        WHEN z.dispatch_type = 'RESUMO_DESIGNAGOES_FUTURAS' THEN 'Resumo de designações'
        WHEN z.dispatch_type = 'ALERTA_REMOCAO' THEN 'Aviso de alteração'
        WHEN z.dispatch_type = 'ALERTA_PARCEIRO' THEN 'Aviso ao parceiro'
        WHEN z.dispatch_type IN ('ALERTA_LIDERANCA_SUBSTITUICAO', 'ALERTA_RECUSA_LIDERANCA', 'ALERTA_PERMUTA_LIDERANCA') THEN 'Aviso à liderança'
        WHEN z.dispatch_type = 'ALERTA_EXCLUSAO_DECISAO' THEN 'Pedido de decisão (exclusão)'
        WHEN z.dispatch_type LIKE 'LEMBRETE_%' OR z.dispatch_type LIKE 'COBRANCA_%' THEN 'Lembrete'
        ELSE 'Comunicação enviada'
    END AS event_category,
    CASE
        WHEN z.dispatch_type = 'PUBLICACAO_S89' THEN
            'Convite de designação enviado para "' || COALESCE(NULLIF(trim(wp.part_title), ''), NULLIF(trim(wp.tipo_parte), ''), 'Designação') || '"' ||
            CASE WHEN wp.week_id IS NOT NULL THEN ' (reunião de ' || to_char(public.resolve_effective_midweek_date(wp.week_id), 'DD/MM/YYYY') || ')' ELSE '' END || '.'
        WHEN z.dispatch_type = 'RESUMO_DESIGNAGOES_FUTURAS' THEN
            'Resumo consolidado das próximas designações enviado.'
        WHEN z.dispatch_type = 'ALERTA_REMOCAO' THEN
            'Aviso de retirada/transferência da parte "' || COALESCE(NULLIF(trim(wp.part_title), ''), NULLIF(trim(wp.tipo_parte), ''), 'Designação') || '" enviado.'
        WHEN z.dispatch_type = 'ALERTA_PARCEIRO' THEN
            'Aviso de atualização de parceiro enviado.'
        WHEN z.dispatch_type = 'ALERTA_LIDERANCA_SUBSTITUICAO' THEN
            'Liderança avisada sobre a substituição em "' || COALESCE(NULLIF(trim(wp.part_title), ''), NULLIF(trim(wp.tipo_parte), ''), 'Designação') || '".'
        WHEN z.dispatch_type = 'ALERTA_EXCLUSAO_DECISAO' THEN
            'Pedido de decisão enviado para Comissão de Serviço, SRVM e Admin sobre publicador excluído.'
        WHEN z.dispatch_type LIKE 'LEMBRETE_%' OR z.dispatch_type LIKE 'COBRANCA_%' THEN
            'Lembrete de designação enviado.'
        ELSE
            'Comunicação operacional enviada.'
    END AS summary,
    'Sistema'::text AS actor_name,
    'WhatsApp'::text AS channel_label
FROM public.zapi_dispatch_log z
LEFT JOIN public.workbook_parts wp ON wp.id::text = regexp_replace(COALESCE(z.part_id::text, ''), '-(titular|ajudante)$', '', 'i')
WHERE z.status LIKE 'SUCCESS%'
  AND z.dispatch_type NOT IN ('SYSTEM_ERROR', 'STATUS_BOARD', 'AUTOMACAO_D21', 'AUTOMACAO_D30');

COMMENT ON VIEW public.vw_operational_interaction_report IS
  'Log Canônico Operacional Humano (gestão e cuidado pastoral): apresenta a linha do tempo de convites, confirmações, recusas, substituições e decisões em português claro, sem detalhes técnicos, nomes de tabelas/funções ou erros de ambiente.';

GRANT SELECT ON public.vw_operational_interaction_report TO authenticated;
GRANT SELECT ON public.vw_operational_interaction_report TO service_role;
