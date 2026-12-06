-- ============================================================================
-- Onda B3a — Ponte Aditiva de Simbiose de Eventos (`congregation_events` ⇄ `special_events`)
-- ============================================================================
-- Padrão Expand-and-Bridge (100% ADITIVO — zero alteração em `special_events`
-- e zero toque no motor de designações M-0..M-13 da UI 1):
--   1. Adiciona `meeting_week` (segunda-feira ISO da semana da apostila) e
--      `linked_special_event_id` (vínculo opcional 1:1 para eventos Classe 1)
--      em `public.congregation_events`, separando explicitamente
--      Semana da Apostila (`meeting_week`) vs Dia da Reunião (`start_date..end_date`).
--   2. Preenche `meeting_week = date_trunc('week', start_date)::date` nos registros atuais.
--   3. Atualiza `events_list_congregation_events` e `events_upsert_congregation_event`
--      de forma retrocompatível para expor e manter `meeting_week` e `linked_special_event_id`.
--
-- Rollback:
--   ALTER TABLE public.congregation_events
--     DROP COLUMN IF EXISTS linked_special_event_id,
--     DROP COLUMN IF EXISTS meeting_week;
-- ============================================================================

ALTER TABLE public.congregation_events
    ADD COLUMN IF NOT EXISTS meeting_week date,
    ADD COLUMN IF NOT EXISTS linked_special_event_id uuid
        REFERENCES public.special_events(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_congregation_events_meeting_week
    ON public.congregation_events (congregation_id, meeting_week);

CREATE INDEX IF NOT EXISTS idx_congregation_events_linked_special
    ON public.congregation_events (linked_special_event_id)
    WHERE linked_special_event_id IS NOT NULL;

UPDATE public.congregation_events
SET meeting_week = date_trunc('week', start_date)::date
WHERE meeting_week IS NULL;

-- Atualiza RPC de listagem (retrocompatível, adicionando meeting_week e linked_special_event_id)
CREATE OR REPLACE FUNCTION public.events_list_congregation_events(
    p_start_date date DEFAULT NULL,
    p_end_date date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_rows jsonb;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
       AND auth.uid() IS NULL
    THEN
        RAISE EXCEPTION 'Autenticação obrigatória para listar eventos congregacionais.' USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.start_date ASC, t.title ASC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            id,
            event_type,
            title,
            start_date,
            end_date,
            coalesce(meeting_week, date_trunc('week', start_date)::date) AS meeting_week,
            linked_special_event_id,
            custom_new_weekday,
            show_on_meeting_schedule,
            cancels_midweek,
            cancels_weekend,
            notes
        FROM public.congregation_events
        WHERE congregation_id = v_cong_id
          AND (p_start_date IS NULL OR end_date >= p_start_date)
          AND (p_end_date IS NULL OR start_date <= p_end_date)
    ) t;

    RETURN jsonb_build_object('rows', v_rows);
END;
$function$;

-- Atualiza RPC de upsert (retrocompatível, preenchendo meeting_week automaticamente)
CREATE OR REPLACE FUNCTION public.events_upsert_congregation_event(
    p_event_type text,
    p_title text,
    p_start_date date,
    p_end_date date,
    p_custom_new_weekday smallint DEFAULT NULL,
    p_show_on_meeting_schedule boolean DEFAULT true,
    p_cancels_midweek boolean DEFAULT false,
    p_cancels_weekend boolean DEFAULT false,
    p_notes text DEFAULT NULL,
    p_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_clean_title text := trim(coalesce(p_title, ''));
    v_meeting_week date := date_trunc('week', p_start_date)::date;
    v_actor_pub text;
    v_id uuid;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('congregation.admin')
       AND NOT public.has_effective_capability('schedules.weekend.manage')
       AND NOT public.has_effective_capability('schedules.midweek.manage')
    THEN
        RAISE EXCEPTION 'Acesso negado para cadastrar ou editar eventos congregacionais.' USING ERRCODE = '42501';
    END IF;

    IF v_clean_title = '' THEN
        RAISE EXCEPTION 'Título do evento é obrigatório.' USING ERRCODE = '22023';
    END IF;

    IF p_end_date < p_start_date THEN
        RAISE EXCEPTION 'Data final do evento deve ser igual ou posterior à data inicial.' USING ERRCODE = '22023';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    IF p_id IS NOT NULL THEN
        UPDATE public.congregation_events
        SET event_type = p_event_type,
            title = v_clean_title,
            start_date = p_start_date,
            end_date = p_end_date,
            meeting_week = v_meeting_week,
            custom_new_weekday = p_custom_new_weekday,
            show_on_meeting_schedule = coalesce(p_show_on_meeting_schedule, true),
            cancels_midweek = coalesce(p_cancels_midweek, false),
            cancels_weekend = coalesce(p_cancels_weekend, false),
            notes = nullif(trim(coalesce(p_notes, '')), ''),
            updated_at = now()
        WHERE id = p_id AND congregation_id = v_cong_id
        RETURNING id INTO v_id;

        IF v_id IS NULL THEN
            RAISE EXCEPTION 'Evento congregacional não encontrado.' USING ERRCODE = 'P0002';
        END IF;
    ELSE
        INSERT INTO public.congregation_events (
            congregation_id,
            event_type,
            title,
            start_date,
            end_date,
            meeting_week,
            custom_new_weekday,
            show_on_meeting_schedule,
            cancels_midweek,
            cancels_weekend,
            notes,
            created_by
        )
        VALUES (
            v_cong_id,
            p_event_type,
            v_clean_title,
            p_start_date,
            p_end_date,
            v_meeting_week,
            p_custom_new_weekday,
            coalesce(p_show_on_meeting_schedule, true),
            coalesce(p_cancels_midweek, false),
            coalesce(p_cancels_weekend, false),
            nullif(trim(coalesce(p_notes, '')), ''),
            v_actor_pub
        )
        RETURNING id INTO v_id;
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'id', v_id,
        'meeting_week', v_meeting_week
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.events_list_congregation_events(date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.events_list_congregation_events(date, date) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.events_upsert_congregation_event(text, text, date, date, smallint, boolean, boolean, boolean, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.events_upsert_congregation_event(text, text, date, date, smallint, boolean, boolean, boolean, text, uuid) TO authenticated, service_role;
