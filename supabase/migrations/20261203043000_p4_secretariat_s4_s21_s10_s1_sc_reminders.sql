-- ============================================================================
-- Fase 4 — Secretaria Completa (S-4 em lote/por grupo, Cartão S-21 individual,
--          Análise Anual S-10, Pacote Visita do SC & Lembretes via Mensageria M5)
-- ============================================================================
-- Padrão: Expand-and-Bridge (100% ADITIVO — zero DROP, zero alteração no motor
--         M-0..M-12 e zero alteração na UI 1).
--
-- RPCs criadas (SECURITY DEFINER + fail-closed):
--   1. public.secretariat_list_month_reports(p_reference_year, p_reference_month, p_field_group_id)
--   2. public.secretariat_get_s21_card(p_publisher_id, p_service_year)
--   3. public.secretariat_get_s10_analysis(p_service_year)
--   4. public.secretariat_get_co_visit_package(p_service_year)
--   5. public.secretariat_queue_missing_report_reminders(p_reference_year, p_reference_month, p_publisher_ids, p_custom_message)
-- ============================================================================

-- 1. LISTAGEM MENSAL DE S-4 + STATUS DE ATIVIDADE (Ativo / Irregular / Inativo) + RESUMO S-1
CREATE OR REPLACE FUNCTION public.secretariat_list_month_reports(
    p_reference_year smallint,
    p_reference_month smallint,
    p_field_group_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, rm, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_actor_group uuid;
    v_can_all boolean := false;
    v_effective_group uuid;
    v_target_ym integer := (p_reference_year::int * 12) + p_reference_month::int;
    v_rows jsonb;
    v_s1 jsonb;
    v_closure jsonb;
BEGIN
    IF p_reference_month < 1 OR p_reference_month > 12 THEN
        RAISE EXCEPTION 'Mês de referência inválido: %', p_reference_month USING ERRCODE = '22023';
    END IF;

    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;
    SELECT field_group_id INTO v_actor_group FROM public.publishers WHERE id = v_actor_pub;

    v_can_all :=
        current_user IN ('postgres', 'service_role', 'supabase_admin')
        OR public.is_admin()
        OR public.has_effective_capability('reports.field_service.enter');

    IF NOT v_can_all THEN
        IF NOT public.has_effective_capability('reports.group.view')
           AND NOT public.has_effective_capability('reports.group.enter')
        THEN
            RAISE EXCEPTION 'Acesso negado para consultar relatórios mensais S-4.' USING ERRCODE = '42501';
        END IF;
        IF v_actor_group IS NULL THEN
            RAISE EXCEPTION 'Seu perfil não possui grupo de campo vinculado.' USING ERRCODE = '42501';
        END IF;
        IF p_field_group_id IS NOT NULL AND p_field_group_id <> v_actor_group THEN
            RAISE EXCEPTION 'Acesso restrito aos relatórios do seu próprio grupo de campo.' USING ERRCODE = '42501';
        END IF;
        v_effective_group := v_actor_group;
    ELSE
        v_effective_group := p_field_group_id;
    END IF;

    WITH recent_window AS (
        -- Últimos 6 meses encerrados até o mês de referência (inclusive)
        SELECT
            v.publisher_id,
            max(CASE WHEN v.has_preached THEN (v.reference_year::int * 12 + v.reference_month::int) ELSE NULL END) AS last_preached_ym,
            count(*) FILTER (
                WHERE (v.reference_year::int * 12 + v.reference_month::int) BETWEEN (v_target_ym - 5) AND v_target_ym
                  AND v.has_preached
            )::int AS preached_last_6m
        FROM public.v_secretariat_monthly_reports v
        WHERE v.congregation_id = v_cong_id
          AND v.publisher_id IS NOT NULL
          AND (v.reference_year::int * 12 + v.reference_month::int) <= v_target_ym
        GROUP BY v.publisher_id
    ),
    month_rep AS (
        SELECT DISTINCT ON (v.publisher_id)
            v.id,
            v.publisher_id,
            v.has_preached,
            v.hours,
            v.bible_studies,
            v.is_regular_pioneer,
            v.is_auxiliary_pioneer,
            v.is_special_pioneer,
            v.is_late_report,
            v.notes,
            v.submitted_at
        FROM public.v_secretariat_monthly_reports v
        WHERE v.congregation_id = v_cong_id
          AND v.publisher_id IS NOT NULL
          AND v.reference_year = p_reference_year
          AND v.reference_month = p_reference_month
        ORDER BY v.publisher_id, v.updated_at DESC NULLS LAST
    ),
    combined AS (
        SELECT
            p.id AS publisher_id,
            coalesce(p.data ->> 'name', p.id) AS publisher_name,
            coalesce(p.data ->> 'condition', 'Publicador') AS condition,
            coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', 'baptized_publisher') AS service_status,
            p.field_group_id,
            coalesce(fg.name, p.data -> 'canonicalProfile' ->> 'fieldGroupName') AS field_group_name,
            coalesce((p.data ->> 'isServing')::boolean, false) AS is_serving,
            (mr.id IS NOT NULL) AS submitted,
            mr.id AS report_id,
            coalesce(mr.has_preached, false) AS has_preached,
            mr.hours,
            coalesce(mr.bible_studies, 0)::int AS bible_studies,
            coalesce(mr.is_auxiliary_pioneer, false) AS is_auxiliary_pioneer,
            coalesce(mr.is_regular_pioneer, (p.data -> 'canonicalProfile' ->> 'serviceStatus') = 'regular_pioneer') AS is_regular_pioneer,
            coalesce(mr.is_special_pioneer, (p.data -> 'canonicalProfile' ->> 'serviceStatus') = 'special_pioneer') AS is_special_pioneer,
            coalesce(mr.is_late_report, false) AS is_late_report,
            mr.notes,
            CASE
                WHEN rw.last_preached_ym IS NULL THEN 6
                ELSE greatest(0, v_target_ym - rw.last_preached_ym)
            END AS consecutive_missed_months,
            CASE
                WHEN coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', '') = 'inactive'
                     OR (rw.last_preached_ym IS NOT NULL AND (v_target_ym - rw.last_preached_ym) >= 6)
                     OR (rw.last_preached_ym IS NULL AND NOT coalesce((p.data ->> 'isServing')::boolean, false))
                THEN 'inactive'
                WHEN rw.last_preached_ym IS NOT NULL AND (v_target_ym - rw.last_preached_ym) BETWEEN 1 AND 5
                THEN 'irregular'
                ELSE 'active'
            END AS activity_status
        FROM public.publishers p
        LEFT JOIN public.field_groups fg ON fg.id = p.field_group_id
        LEFT JOIN month_rep mr ON mr.publisher_id = p.id
        LEFT JOIN recent_window rw ON rw.publisher_id = p.id
        WHERE p.congregation_id = v_cong_id
          AND (v_effective_group IS NULL OR p.field_group_id = v_effective_group)
          AND (
              coalesce((p.data ->> 'isServing')::boolean, false) = true
              OR mr.id IS NOT NULL
              OR coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', '') = 'inactive'
          )
    )
    SELECT coalesce(jsonb_agg(row_to_json(c) ORDER BY c.field_group_name NULLS LAST, c.publisher_name ASC), '[]'::jsonb)
    INTO v_rows
    FROM combined c;

    -- Consolidação S-1 do mês (inclui todos os registros de rm.monthly_reports no escopo)
    SELECT jsonb_build_object(
        'reportsCount', count(*)::int,
        'preachedCount', count(*) FILTER (WHERE mr.has_preached)::int,
        'publishersCount', count(*) FILTER (
            WHERE mr.has_preached AND NOT coalesce(mr.is_auxiliary_pioneer, false)
              AND NOT coalesce(mr.is_regular_pioneer, false) AND NOT coalesce(mr.is_special_pioneer, false)
        )::int,
        'publishersStudies', coalesce(sum(mr.bible_studies) FILTER (
            WHERE mr.has_preached AND NOT coalesce(mr.is_auxiliary_pioneer, false)
              AND NOT coalesce(mr.is_regular_pioneer, false) AND NOT coalesce(mr.is_special_pioneer, false)
        ), 0)::int,
        'auxiliaryPioneersCount', count(*) FILTER (WHERE mr.has_preached AND coalesce(mr.is_auxiliary_pioneer, false))::int,
        'auxiliaryPioneersHours', coalesce(sum(mr.hours) FILTER (WHERE mr.has_preached AND coalesce(mr.is_auxiliary_pioneer, false)), 0),
        'auxiliaryPioneersStudies', coalesce(sum(mr.bible_studies) FILTER (WHERE mr.has_preached AND coalesce(mr.is_auxiliary_pioneer, false)), 0)::int,
        'regularPioneersCount', count(*) FILTER (WHERE mr.has_preached AND coalesce(mr.is_regular_pioneer, false))::int,
        'regularPioneersHours', coalesce(sum(mr.hours) FILTER (WHERE mr.has_preached AND coalesce(mr.is_regular_pioneer, false)), 0),
        'regularPioneersStudies', coalesce(sum(mr.bible_studies) FILTER (WHERE mr.has_preached AND coalesce(mr.is_regular_pioneer, false)), 0)::int,
        'specialPioneersCount', count(*) FILTER (WHERE mr.has_preached AND coalesce(mr.is_special_pioneer, false))::int,
        'totalHours', coalesce(sum(mr.hours) FILTER (WHERE mr.has_preached), 0),
        'totalBibleStudies', coalesce(sum(mr.bible_studies) FILTER (WHERE mr.has_preached), 0)::int
    )
    INTO v_s1
    FROM public.v_secretariat_monthly_reports mr
    WHERE mr.congregation_id = v_cong_id
      AND mr.reference_year = p_reference_year
      AND mr.reference_month = p_reference_month
      AND (v_effective_group IS NULL OR mr.field_group_id = v_effective_group);

    SELECT jsonb_build_object(
        'status', mc.status,
        'submittedAt', mc.submitted_at,
        'notes', mc.notes
    )
    INTO v_closure
    FROM public.month_closures mc
    WHERE mc.congregation_id = v_cong_id
      AND mc.reference_year = p_reference_year
      AND mc.reference_month = p_reference_month
    LIMIT 1;

    RETURN jsonb_build_object(
        'referenceYear', p_reference_year,
        'referenceMonth', p_reference_month,
        'scope', CASE WHEN v_effective_group IS NULL THEN 'congregation' ELSE 'group' END,
        'fieldGroupId', v_effective_group,
        'closure', coalesce(v_closure, jsonb_build_object('status', 'open', 'submittedAt', NULL, 'notes', NULL)),
        's1Summary', coalesce(v_s1, '{}'::jsonb),
        'rows', v_rows
    );
END;
$function$;

-- 2. CARTÃO INDIVIDUAL DE PUBLICADOR (S-21) POR ANO DE SERVIÇO
CREATE OR REPLACE FUNCTION public.secretariat_get_s21_card(
    p_publisher_id text,
    p_service_year integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, rm, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_actor_group uuid;
    v_target_group uuid;
    v_sy integer;
    v_pub jsonb;
    v_cong jsonb;
    v_months jsonb;
    v_totals jsonb;
    v_avail_years jsonb;
BEGIN
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;
    SELECT field_group_id INTO v_actor_group FROM public.publishers WHERE id = v_actor_pub;
    SELECT field_group_id INTO v_target_group FROM public.publishers WHERE id = p_publisher_id;

    IF NOT EXISTS (SELECT 1 FROM public.publishers WHERE id = p_publisher_id AND congregation_id = v_cong_id) THEN
        RAISE EXCEPTION 'Publicador % não encontrado.', p_publisher_id USING ERRCODE = 'P0002';
    END IF;

    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('reports.field_service.enter')
       AND NOT (public.has_effective_capability('reports.group.view') AND v_actor_group IS NOT NULL AND v_actor_group = v_target_group)
       AND v_actor_pub IS DISTINCT FROM p_publisher_id
    THEN
        RAISE EXCEPTION 'Acesso negado ao Cartão S-21 deste publicador.' USING ERRCODE = '42501';
    END IF;

    v_sy := coalesce(
        p_service_year,
        CASE WHEN EXTRACT(MONTH FROM current_date)::int >= 9 THEN EXTRACT(YEAR FROM current_date)::int + 1 ELSE EXTRACT(YEAR FROM current_date)::int END
    );

    SELECT jsonb_build_object(
        'name', c.name,
        'congregationNumber', c.congregation_number
    )
    INTO v_cong
    FROM public.congregations c
    WHERE c.id = v_cong_id;

    SELECT jsonb_build_object(
        'publisherId', p.id,
        'name', coalesce(p.data ->> 'name', p.id),
        'gender', coalesce(p.data ->> 'gender', 'brother'),
        'condition', coalesce(p.data ->> 'condition', 'Publicador'),
        'serviceStatus', coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', 'baptized_publisher'),
        'birthDate', coalesce(p.data -> 'canonicalProfile' ->> 'birthDate', to_char(rp.birth_date, 'YYYY-MM-DD')),
        'baptismDate', coalesce(p.data -> 'canonicalProfile' ->> 'baptismDate', to_char(rp.baptism_date, 'YYYY-MM-DD')),
        'hopeClass', coalesce(rp.hope_class, 'Outras Ovelhas'),
        'fieldGroupName', coalesce(fg.name, p.data -> 'canonicalProfile' ->> 'fieldGroupName'),
        'isElder', coalesce(p.data ->> 'condition', '') IN ('Ancião', 'Anciao'),
        'isMinisterialServant', coalesce(p.data ->> 'condition', '') = 'Servo Ministerial',
        'isRegularPioneer', coalesce(rp.is_regular_pioneer, (p.data -> 'canonicalProfile' ->> 'serviceStatus') = 'regular_pioneer'),
        'isSpecialPioneer', coalesce(rp.is_special_pioneer, (p.data -> 'canonicalProfile' ->> 'serviceStatus') = 'special_pioneer'),
        'pioneerStartDate', to_char(rp.pioneer_start_date, 'YYYY-MM-DD')
    )
    INTO v_pub
    FROM public.publishers p
    LEFT JOIN public.field_groups fg ON fg.id = p.field_group_id
    LEFT JOIN public.external_identities ei
        ON ei.entity_type = 'publisher' AND ei.provider = 'rm_legacy' AND ei.entity_id = p.id
    LEFT JOIN rm.publishers rp ON rp.id::text = ei.external_id
    WHERE p.id = p_publisher_id
    LIMIT 1;

    WITH sy_calendar AS (
        SELECT
            ord,
            CASE WHEN m >= 9 THEN (v_sy - 1) ELSE v_sy END AS ref_year,
            m AS ref_month
        FROM unnest(ARRAY[9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8]) WITH ORDINALITY AS t(m, ord)
    ),
    pub_reports AS (
        SELECT DISTINCT ON (v.reference_year, v.reference_month)
            v.reference_year,
            v.reference_month,
            v.has_preached,
            v.hours,
            v.bible_studies,
            v.is_auxiliary_pioneer,
            v.is_regular_pioneer,
            v.is_late_report,
            v.notes
        FROM public.v_secretariat_monthly_reports v
        WHERE v.congregation_id = v_cong_id
          AND v.publisher_id = p_publisher_id
          AND v.service_year = v_sy
        ORDER BY v.reference_year, v.reference_month, v.updated_at DESC NULLS LAST
    ),
    joined AS (
        SELECT
            c.ord,
            c.ref_year AS "referenceYear",
            c.ref_month AS "referenceMonth",
            (r.reference_month IS NOT NULL) AS submitted,
            coalesce(r.has_preached, false) AS "hasPreached",
            r.hours,
            coalesce(r.bible_studies, 0)::int AS "bibleStudies",
            coalesce(r.is_auxiliary_pioneer, false) AS "isAuxiliaryPioneer",
            coalesce(r.is_late_report, false) AS "isLateReport",
            r.notes
        FROM sy_calendar c
        LEFT JOIN pub_reports r
            ON r.reference_year = c.ref_year AND r.reference_month = c.ref_month
    )
    SELECT
        coalesce(jsonb_agg(row_to_json(j) ORDER BY j.ord ASC), '[]'::jsonb),
        jsonb_build_object(
            'monthsReported', count(*) FILTER (WHERE j.submitted)::int,
            'monthsPreached', count(*) FILTER (WHERE j."hasPreached")::int,
            'auxMonthsCount', count(*) FILTER (WHERE j."isAuxiliaryPioneer")::int,
            'totalHours', coalesce(sum(j.hours), 0),
            'totalStudies', coalesce(sum(j."bibleStudies"), 0)::int,
            'avgHours', coalesce(round(avg(j.hours) FILTER (WHERE j.hours IS NOT NULL), 1), 0),
            'avgStudies', coalesce(round(avg(j."bibleStudies") FILTER (WHERE j."hasPreached"), 1), 0)
        )
    INTO v_months, v_totals
    FROM joined j;

    SELECT coalesce(jsonb_agg(DISTINCT v.service_year ORDER BY v.service_year DESC), jsonb_build_array(v_sy))
    INTO v_avail_years
    FROM public.v_secretariat_monthly_reports v
    WHERE v.congregation_id = v_cong_id
      AND v.publisher_id = p_publisher_id;

    RETURN jsonb_build_object(
        'serviceYear', v_sy,
        'availableServiceYears', v_avail_years,
        'congregation', coalesce(v_cong, '{}'::jsonb),
        'publisher', v_pub,
        'months', v_months,
        'totals', v_totals
    );
END;
$function$;

-- 3. ANÁLISE ANUAL DA CONGREGAÇÃO (S-10)
CREATE OR REPLACE FUNCTION public.secretariat_get_s10_analysis(
    p_service_year integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, rm, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_sy integer;
    v_cong jsonb;
    v_headcount jsonb;
    v_monthly jsonb;
    v_annual jsonb;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('reports.field_service.enter')
       AND NOT public.has_effective_capability('congregation.admin')
    THEN
        RAISE EXCEPTION 'Acesso negado para consultar Análise Anual S-10.' USING ERRCODE = '42501';
    END IF;

    v_sy := coalesce(
        p_service_year,
        CASE WHEN EXTRACT(MONTH FROM current_date)::int >= 9 THEN EXTRACT(YEAR FROM current_date)::int + 1 ELSE EXTRACT(YEAR FROM current_date)::int END
    );

    SELECT jsonb_build_object(
        'name', c.name,
        'congregationNumber', c.congregation_number
    )
    INTO v_cong
    FROM public.congregations c
    WHERE c.id = v_cong_id;

    SELECT jsonb_build_object(
        'activePublishers', count(*) FILTER (WHERE coalesce((p.data ->> 'isServing')::boolean, false) = true)::int,
        'inactivePublishers', count(*) FILTER (
            WHERE coalesce((p.data ->> 'isServing')::boolean, false) = false
               OR coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', '') = 'inactive'
        )::int,
        'elders', count(*) FILTER (WHERE coalesce((p.data ->> 'isServing')::boolean, false) = true AND coalesce(p.data ->> 'condition', '') IN ('Ancião', 'Anciao'))::int,
        'ministerialServants', count(*) FILTER (WHERE coalesce((p.data ->> 'isServing')::boolean, false) = true AND coalesce(p.data ->> 'condition', '') = 'Servo Ministerial')::int,
        'regularPioneers', count(*) FILTER (WHERE coalesce((p.data ->> 'isServing')::boolean, false) = true AND coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', '') = 'regular_pioneer')::int,
        'continuousAuxPioneers', count(*) FILTER (WHERE coalesce((p.data ->> 'isServing')::boolean, false) = true AND coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', '') = 'continuous_auxiliary_pioneer')::int,
        'unbaptizedPublishers', count(*) FILTER (WHERE coalesce((p.data ->> 'isServing')::boolean, false) = true AND coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', '') = 'unbaptized_publisher')::int,
        'fieldGroups', (SELECT count(*)::int FROM public.field_groups fg WHERE fg.congregation_id = v_cong_id AND fg.is_active = true)
    )
    INTO v_headcount
    FROM public.publishers p
    WHERE p.congregation_id = v_cong_id;

    WITH sy_calendar AS (
        SELECT
            ord,
            CASE WHEN m >= 9 THEN (v_sy - 1) ELSE v_sy END AS ref_year,
            m AS ref_month
        FROM unnest(ARRAY[9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8]) WITH ORDINALITY AS t(m, ord)
    ),
    rep_agg AS (
        SELECT
            mr.reference_year,
            mr.reference_month,
            count(*) FILTER (WHERE mr.has_preached)::int AS total_active,
            count(*) FILTER (
                WHERE mr.has_preached AND NOT coalesce(mr.is_auxiliary_pioneer, false)
                  AND NOT coalesce(mr.is_regular_pioneer, false) AND NOT coalesce(mr.is_special_pioneer, false)
            )::int AS publishers_count,
            count(*) FILTER (WHERE mr.has_preached AND coalesce(mr.is_auxiliary_pioneer, false))::int AS aux_pioneers_count,
            count(*) FILTER (WHERE mr.has_preached AND coalesce(mr.is_regular_pioneer, false))::int AS reg_pioneers_count,
            coalesce(sum(mr.hours) FILTER (WHERE mr.has_preached), 0) AS total_hours,
            coalesce(sum(mr.bible_studies) FILTER (WHERE mr.has_preached), 0)::int AS total_studies
        FROM public.v_secretariat_monthly_reports mr
        WHERE mr.congregation_id = v_cong_id
          AND mr.service_year = v_sy
        GROUP BY mr.reference_year, mr.reference_month
    ),
    att_agg AS (
        SELECT
            reference_year,
            reference_month,
            max(average_attendance) FILTER (WHERE meeting_type = 'midweek') AS midweek_avg,
            max(average_attendance) FILTER (WHERE meeting_type = 'weekend') AS weekend_avg
        FROM public.v_attendance_s88_monthly
        WHERE congregation_id = v_cong_id
          AND service_year = v_sy
        GROUP BY reference_year, reference_month
    ),
    joined AS (
        SELECT
            c.ord,
            c.ref_year AS "referenceYear",
            c.ref_month AS "referenceMonth",
            coalesce(r.total_active, 0) AS "totalReporting",
            coalesce(r.publishers_count, 0) AS "publishersCount",
            coalesce(r.aux_pioneers_count, 0) AS "auxPioneersCount",
            coalesce(r.reg_pioneers_count, 0) AS "regPioneersCount",
            coalesce(r.total_hours, 0) AS "totalHours",
            coalesce(r.total_studies, 0) AS "totalStudies",
            a.midweek_avg AS "midweekAttendanceAvg",
            a.weekend_avg AS "weekendAttendanceAvg"
        FROM sy_calendar c
        LEFT JOIN rep_agg r ON r.reference_year = c.ref_year AND r.reference_month = c.ref_month
        LEFT JOIN att_agg a ON a.reference_year = c.ref_year AND a.reference_month = c.ref_month
    )
    SELECT
        coalesce(jsonb_agg(row_to_json(j) ORDER BY j.ord ASC), '[]'::jsonb),
        jsonb_build_object(
            'monthsWithData', count(*) FILTER (WHERE j."totalReporting" > 0)::int,
            'peakPublishers', coalesce(max(j."totalReporting"), 0)::int,
            'avgPublishers', coalesce(round(avg(j."totalReporting") FILTER (WHERE j."totalReporting" > 0), 1), 0),
            'avgAuxPioneers', coalesce(round(avg(j."auxPioneersCount") FILTER (WHERE j."totalReporting" > 0), 1), 0),
            'avgRegPioneers', coalesce(round(avg(j."regPioneersCount") FILTER (WHERE j."totalReporting" > 0), 1), 0),
            'totalHours', coalesce(sum(j."totalHours"), 0),
            'avgBibleStudies', coalesce(round(avg(j."totalStudies") FILTER (WHERE j."totalReporting" > 0), 1), 0),
            'avgMidweekAttendance', coalesce(round(avg(j."midweekAttendanceAvg") FILTER (WHERE j."midweekAttendanceAvg" IS NOT NULL), 1), 0),
            'avgWeekendAttendance', coalesce(round(avg(j."weekendAttendanceAvg") FILTER (WHERE j."weekendAttendanceAvg" IS NOT NULL), 1), 0)
        )
    INTO v_monthly, v_annual
    FROM joined j;

    RETURN jsonb_build_object(
        'serviceYear', v_sy,
        'congregation', coalesce(v_cong, '{}'::jsonb),
        'headcount', v_headcount,
        'monthly', v_monthly,
        'annual', v_annual
    );
END;
$function$;

-- 4. PACOTE CONSOLIDADO DA VISITA DO SUPERINTENDENTE DE CIRCUITO (SC)
CREATE OR REPLACE FUNCTION public.secretariat_get_co_visit_package(
    p_service_year integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, rm, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_sy integer;
    v_s10 jsonb;
    v_next_visit jsonb;
    v_groups jsonb;
    v_pioneers jsonb;
    v_attention jsonb;
    v_latest_ym integer;
BEGIN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
       AND NOT public.is_admin()
       AND NOT public.has_effective_capability('reports.field_service.enter')
       AND NOT public.has_effective_capability('congregation.admin')
    THEN
        RAISE EXCEPTION 'Acesso negado para gerar Pacote da Visita do SC.' USING ERRCODE = '42501';
    END IF;

    v_sy := coalesce(
        p_service_year,
        CASE WHEN EXTRACT(MONTH FROM current_date)::int >= 9 THEN EXTRACT(YEAR FROM current_date)::int + 1 ELSE EXTRACT(YEAR FROM current_date)::int END
    );

    v_s10 := public.secretariat_get_s10_analysis(v_sy);

    SELECT jsonb_build_object(
        'title', ce.title,
        'startDate', ce.start_date,
        'endDate', ce.end_date,
        'notes', ce.notes
    )
    INTO v_next_visit
    FROM public.congregation_events ce
    WHERE ce.congregation_id = v_cong_id
      AND ce.event_type = 'co_visit'
      AND ce.end_date >= current_date
    ORDER BY ce.start_date ASC
    LIMIT 1;

    SELECT coalesce(jsonb_agg(row_to_json(g) ORDER BY g.group_number ASC, g.name ASC), '[]'::jsonb)
    INTO v_groups
    FROM (
        SELECT
            fg.id,
            fg.group_number,
            fg.name,
            p_over.data ->> 'name' AS overseer_name,
            p_asst.data ->> 'name' AS assistant_name,
            (
                SELECT count(*)::int FROM public.publishers p
                WHERE p.field_group_id = fg.id AND coalesce((p.data ->> 'isServing')::boolean, false) = true
            ) AS active_members
        FROM public.field_groups fg
        LEFT JOIN public.publishers p_over ON p_over.id = fg.overseer_publisher_id
        LEFT JOIN public.publishers p_asst ON p_asst.id = fg.assistant_publisher_id
        WHERE fg.congregation_id = v_cong_id AND fg.is_active = true
    ) g;

    -- Progresso dos Pioneiros Regulares no Ano de Serviço
    SELECT coalesce(jsonb_agg(row_to_json(pr) ORDER BY pr.publisher_name ASC), '[]'::jsonb)
    INTO v_pioneers
    FROM (
        SELECT
            p.id AS publisher_id,
            coalesce(p.data ->> 'name', p.id) AS publisher_name,
            fg.name AS field_group_name,
            count(mr.id)::int AS months_reported,
            coalesce(sum(mr.hours), 0) AS total_hours,
            coalesce(round(avg(mr.hours) FILTER (WHERE mr.hours IS NOT NULL), 1), 0) AS avg_hours,
            coalesce(round(avg(mr.bible_studies) FILTER (WHERE mr.has_preached), 1), 0) AS avg_studies
        FROM public.publishers p
        LEFT JOIN public.field_groups fg ON fg.id = p.field_group_id
        LEFT JOIN public.v_secretariat_monthly_reports mr
            ON mr.publisher_id = p.id AND mr.service_year = v_sy AND mr.congregation_id = v_cong_id
        WHERE p.congregation_id = v_cong_id
          AND coalesce((p.data ->> 'isServing')::boolean, false) = true
          AND coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', '') IN ('regular_pioneer', 'special_pioneer')
        GROUP BY p.id, p.data, fg.name
    ) pr;

    -- Último mês com relatórios para apuração de irregulares / inativos
    SELECT coalesce(max(reference_year::int * 12 + reference_month::int), EXTRACT(YEAR FROM current_date)::int * 12 + EXTRACT(MONTH FROM current_date)::int - 1)
    INTO v_latest_ym
    FROM public.v_secretariat_monthly_reports
    WHERE congregation_id = v_cong_id;

    SELECT coalesce(jsonb_agg(row_to_json(att) ORDER BY att.missed_months DESC, att.publisher_name ASC), '[]'::jsonb)
    INTO v_attention
    FROM (
        SELECT
            p.id AS publisher_id,
            coalesce(p.data ->> 'name', p.id) AS publisher_name,
            fg.name AS field_group_name,
            CASE
                WHEN max(CASE WHEN mr.has_preached THEN mr.reference_year::int * 12 + mr.reference_month::int END) IS NULL THEN 6
                ELSE greatest(0, v_latest_ym - max(CASE WHEN mr.has_preached THEN mr.reference_year::int * 12 + mr.reference_month::int END))
            END AS missed_months
        FROM public.publishers p
        LEFT JOIN public.field_groups fg ON fg.id = p.field_group_id
        LEFT JOIN public.v_secretariat_monthly_reports mr
            ON mr.publisher_id = p.id AND mr.congregation_id = v_cong_id
        WHERE p.congregation_id = v_cong_id
          AND (
              coalesce((p.data ->> 'isServing')::boolean, false) = true
              OR coalesce(p.data -> 'canonicalProfile' ->> 'serviceStatus', '') = 'inactive'
          )
        GROUP BY p.id, p.data, fg.name
        HAVING (
            max(CASE WHEN mr.has_preached THEN mr.reference_year::int * 12 + mr.reference_month::int END) IS NULL
            OR (v_latest_ym - max(CASE WHEN mr.has_preached THEN mr.reference_year::int * 12 + mr.reference_month::int END)) >= 1
        )
    ) att;

    RETURN jsonb_build_object(
        'generatedAt', now(),
        'serviceYear', v_sy,
        'nextCoVisit', v_next_visit,
        's10', v_s10,
        'fieldGroups', v_groups,
        'regularPioneers', v_pioneers,
        'pastoralAttention', v_attention
    );
END;
$function$;

-- 5. ENFILEIRAR LEMBRETES DE S-4 EM FALTA VIA MENSAGERIA CANÔNICA M5 (`message_queue`)
CREATE OR REPLACE FUNCTION public.secretariat_queue_missing_report_reminders(
    p_reference_year smallint,
    p_reference_month smallint,
    p_publisher_ids text[] DEFAULT NULL,
    p_custom_message text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, rm, pg_catalog
AS $function$
DECLARE
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_pub text;
    v_actor_group uuid;
    v_can_all boolean := false;
    v_missing_json jsonb;
    v_entry jsonb;
    v_pub_id text;
    v_pub_name text;
    v_dedupe text;
    v_queued integer := 0;
    v_skipped integer := 0;
    v_recipients jsonb := '[]'::jsonb;
    v_period_label text := lpad(p_reference_month::text, 2, '0') || '/' || p_reference_year::text;
BEGIN
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;
    SELECT field_group_id INTO v_actor_group FROM public.publishers WHERE id = v_actor_pub;

    v_can_all :=
        current_user IN ('postgres', 'service_role', 'supabase_admin')
        OR public.is_admin()
        OR public.has_effective_capability('reports.field_service.enter');

    IF NOT v_can_all AND NOT public.has_effective_capability('reports.group.enter') THEN
        RAISE EXCEPTION 'Acesso negado para enfileirar lembretes de relatório S-4.' USING ERRCODE = '42501';
    END IF;

    v_missing_json := public.secretariat_list_missing_reports(
        p_reference_year,
        p_reference_month,
        CASE WHEN v_can_all THEN NULL ELSE v_actor_group END
    );

    FOR v_entry IN SELECT * FROM jsonb_array_elements(coalesce(v_missing_json -> 'missing_publishers', '[]'::jsonb)) LOOP
        v_pub_id := v_entry ->> 'publisher_id';
        v_pub_name := v_entry ->> 'publisher_name';

        IF p_publisher_ids IS NOT NULL AND NOT (v_pub_id = ANY(p_publisher_ids)) THEN
            CONTINUE;
        END IF;

        v_dedupe := format('s4-reminder:%s:%s-%s', v_pub_id, p_reference_year, lpad(p_reference_month::text, 2, '0'));

        IF EXISTS (
            SELECT 1 FROM public.message_queue
            WHERE congregation_id = v_cong_id AND dedupe_key = v_dedupe
        ) THEN
            v_skipped := v_skipped + 1;
            CONTINUE;
        END IF;

        INSERT INTO public.message_queue (
            congregation_id, template_key, publisher_id, channel, payload, status, dedupe_key, created_by
        ) VALUES (
            v_cong_id,
            'RM_COBRANCA',
            v_pub_id,
            'whatsapp',
            jsonb_build_object(
                'nome', v_pub_name,
                'mes', v_period_label,
                'reference_year', p_reference_year,
                'reference_month', p_reference_month,
                'custom_message', nullif(trim(coalesce(p_custom_message, '')), '')
            ),
            'QUEUED',
            v_dedupe,
            coalesce(v_actor_pub, auth.uid()::text, 'system')
        );

        v_queued := v_queued + 1;
        v_recipients := v_recipients || jsonb_build_array(
            jsonb_build_object('publisherId', v_pub_id, 'publisherName', v_pub_name)
        );
    END LOOP;

    RETURN jsonb_build_object(
        'referenceYear', p_reference_year,
        'referenceMonth', p_reference_month,
        'queuedCount', v_queued,
        'skippedDuplicates', v_skipped,
        'recipients', v_recipients
    );
END;
$function$;

-- GRANTS EXPLÍCITOS
REVOKE ALL ON FUNCTION public.secretariat_list_month_reports(smallint, smallint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.secretariat_list_month_reports(smallint, smallint, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.secretariat_get_s21_card(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.secretariat_get_s21_card(text, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.secretariat_get_s10_analysis(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.secretariat_get_s10_analysis(integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.secretariat_get_co_visit_package(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.secretariat_get_co_visit_package(integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.secretariat_queue_missing_report_reminders(smallint, smallint, text[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.secretariat_queue_missing_report_reminders(smallint, smallint, text[], text) TO authenticated, service_role;
