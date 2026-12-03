-- ============================================================================
-- Fase 1 (Paridade UI 4) — Configurações da Congregação, Grupos de Campo & Tags
-- Data: 2026-12-02
--
-- 100% aditivo (zero DROP, impacto zero na UI 1 e no motor M-0…M-12):
--   1. Colunas aditivas em `public.congregations` para salas auxiliares
--      (`school_size` 1..3) e mudança futura agendada de horários.
--   2. 6 RPCs transacionais `SECURITY DEFINER` sob `assert_capability()` (V-6/V-7):
--      - `congregation_get_settings`
--      - `congregation_update_settings`
--      - `directory_list_field_groups`
--      - `directory_upsert_field_group`
--      - `directory_list_tags`
--      - `directory_set_publisher_tags`
-- ============================================================================

ALTER TABLE public.congregations
    ADD COLUMN IF NOT EXISTS school_size smallint NOT NULL DEFAULT 1
        CHECK (school_size BETWEEN 1 AND 3),
    ADD COLUMN IF NOT EXISTS future_midweek_dow smallint
        CHECK (future_midweek_dow IS NULL OR future_midweek_dow BETWEEN 1 AND 7),
    ADD COLUMN IF NOT EXISTS future_midweek_time time,
    ADD COLUMN IF NOT EXISTS future_weekend_dow smallint
        CHECK (future_weekend_dow IS NULL OR future_weekend_dow BETWEEN 1 AND 7),
    ADD COLUMN IF NOT EXISTS future_weekend_time time,
    ADD COLUMN IF NOT EXISTS future_effective_date date;

-- 1. Consultar configurações da congregação ativa
CREATE OR REPLACE FUNCTION public.congregation_get_settings(
    p_congregation_id uuid DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_cong record;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO v_cong
    FROM public.congregations
    WHERE id = COALESCE(p_congregation_id, '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid)
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Congregação não localizada.' USING ERRCODE = 'P0002';
    END IF;

    RETURN jsonb_build_object(
        'id', v_cong.id,
        'congregationNumber', v_cong.congregation_number,
        'name', v_cong.name,
        'timezone', v_cong.timezone,
        'locale', v_cong.locale,
        'midweekDow', v_cong.midweek_dow,
        'midweekTime', to_char(v_cong.midweek_time, 'HH24:MI'),
        'weekendDow', v_cong.weekend_dow,
        'weekendTime', to_char(v_cong.weekend_time, 'HH24:MI'),
        'schoolSize', v_cong.school_size,
        'futureMidweekDow', v_cong.future_midweek_dow,
        'futureMidweekTime', CASE WHEN v_cong.future_midweek_time IS NOT NULL THEN to_char(v_cong.future_midweek_time, 'HH24:MI') ELSE NULL END,
        'futureWeekendDow', v_cong.future_weekend_dow,
        'futureWeekendTime', CASE WHEN v_cong.future_weekend_time IS NOT NULL THEN to_char(v_cong.future_weekend_time, 'HH24:MI') ELSE NULL END,
        'futureEffectiveDate', CASE WHEN v_cong.future_effective_date IS NOT NULL THEN to_char(v_cong.future_effective_date, 'YYYY-MM-DD') ELSE NULL END,
        'isActive', v_cong.is_active,
        'updatedAt', v_cong.updated_at
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.congregation_get_settings(uuid) TO authenticated;

-- 2. Atualizar configurações da congregação (congregation.admin)
CREATE OR REPLACE FUNCTION public.congregation_update_settings(
    p_name text,
    p_congregation_number text DEFAULT NULL,
    p_timezone text DEFAULT 'America/Sao_Paulo',
    p_midweek_dow smallint DEFAULT 4,
    p_midweek_time text DEFAULT '19:30',
    p_weekend_dow smallint DEFAULT 7,
    p_weekend_time text DEFAULT '18:00',
    p_school_size smallint DEFAULT 1,
    p_future_midweek_dow smallint DEFAULT NULL,
    p_future_midweek_time text DEFAULT NULL,
    p_future_weekend_dow smallint DEFAULT NULL,
    p_future_weekend_time text DEFAULT NULL,
    p_future_effective_date date DEFAULT NULL,
    p_congregation_id uuid DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_cong_id uuid := COALESCE(p_congregation_id, '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid);
    v_clean_name text := NULLIF(trim(COALESCE(p_name, '')), '');
BEGIN
    PERFORM public.assert_capability('congregation.admin');

    IF v_clean_name IS NULL THEN
        RAISE EXCEPTION 'Nome da congregação é obrigatório.' USING ERRCODE = '22023';
    END IF;
    IF p_midweek_dow NOT BETWEEN 1 AND 7 OR p_weekend_dow NOT BETWEEN 1 AND 7 THEN
        RAISE EXCEPTION 'Dia da semana deve estar entre 1 (segunda) e 7 (domingo).' USING ERRCODE = '22023';
    END IF;
    IF p_school_size NOT BETWEEN 1 AND 3 THEN
        RAISE EXCEPTION 'Número de salas deve estar entre 1 e 3.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.congregations
    SET name = v_clean_name,
        congregation_number = NULLIF(trim(COALESCE(p_congregation_number, '')), ''),
        timezone = COALESCE(NULLIF(trim(COALESCE(p_timezone, '')), ''), timezone),
        midweek_dow = p_midweek_dow,
        midweek_time = p_midweek_time::time,
        weekend_dow = p_weekend_dow,
        weekend_time = p_weekend_time::time,
        school_size = p_school_size,
        future_midweek_dow = p_future_midweek_dow,
        future_midweek_time = CASE WHEN NULLIF(trim(COALESCE(p_future_midweek_time, '')), '') IS NOT NULL THEN trim(p_future_midweek_time)::time ELSE NULL END,
        future_weekend_dow = p_future_weekend_dow,
        future_weekend_time = CASE WHEN NULLIF(trim(COALESCE(p_future_weekend_time, '')), '') IS NOT NULL THEN trim(p_future_weekend_time)::time ELSE NULL END,
        future_effective_date = p_future_effective_date,
        updated_at = now()
    WHERE id = v_cong_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Congregação não localizada.' USING ERRCODE = 'P0002';
    END IF;

    RETURN public.congregation_get_settings(v_cong_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.congregation_update_settings(
    text, text, text, smallint, text, smallint, text, smallint, smallint, text, smallint, text, date, uuid
) TO authenticated;

-- 3. Listar grupos de campo enriquecidos (Dirigente, Ajudante e contagem de membros)
CREATE OR REPLACE FUNCTION public.directory_list_field_groups(
    p_congregation_id uuid DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_cong_id uuid := COALESCE(p_congregation_id, '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid);
    v_rows jsonb := '[]'::jsonb;
BEGIN
    PERFORM public.assert_capability('congregation.view_all');

    SELECT COALESCE(jsonb_agg(row_obj ORDER BY group_number, name), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            fg.group_number,
            fg.name,
            jsonb_build_object(
                'id', fg.id,
                'congregationId', fg.congregation_id,
                'groupNumber', fg.group_number,
                'name', fg.name,
                'overseerPublisherId', fg.overseer_publisher_id,
                'overseerName', ov.data->>'name',
                'assistantPublisherId', fg.assistant_publisher_id,
                'assistantName', asst.data->>'name',
                'isActive', fg.is_active,
                'memberCount', (
                    SELECT count(*)::int
                    FROM public.publishers p
                    WHERE p.field_group_id = fg.id
                )
            ) AS row_obj
        FROM public.field_groups fg
        LEFT JOIN public.publishers ov ON ov.id = fg.overseer_publisher_id
        LEFT JOIN public.publishers asst ON asst.id = fg.assistant_publisher_id
        WHERE fg.congregation_id = v_cong_id
    ) t;

    RETURN v_rows;
END;
$$;

GRANT EXECUTE ON FUNCTION public.directory_list_field_groups(uuid) TO authenticated;

-- 4. Criar ou atualizar grupo de campo + Dirigente e Ajudante (congregation.admin)
CREATE OR REPLACE FUNCTION public.directory_upsert_field_group(
    p_group_number smallint,
    p_name text,
    p_overseer_publisher_id text DEFAULT NULL,
    p_assistant_publisher_id text DEFAULT NULL,
    p_is_active boolean DEFAULT true,
    p_id uuid DEFAULT NULL,
    p_congregation_id uuid DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_cong_id uuid := COALESCE(p_congregation_id, '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid);
    v_clean_name text := NULLIF(trim(COALESCE(p_name, '')), '');
    v_overseer text := NULLIF(trim(COALESCE(p_overseer_publisher_id, '')), '');
    v_assistant text := NULLIF(trim(COALESCE(p_assistant_publisher_id, '')), '');
    v_saved_id uuid;
BEGIN
    PERFORM public.assert_capability('congregation.admin');

    IF v_clean_name IS NULL THEN
        RAISE EXCEPTION 'Nome do grupo de campo é obrigatório.' USING ERRCODE = '22023';
    END IF;
    IF p_group_number IS NULL OR p_group_number < 1 THEN
        RAISE EXCEPTION 'Número do grupo deve ser >= 1.' USING ERRCODE = '22023';
    END IF;
    IF v_overseer IS NOT NULL AND v_assistant IS NOT NULL AND v_overseer = v_assistant THEN
        RAISE EXCEPTION 'Dirigente e Ajudante do grupo não podem ser a mesma pessoa.' USING ERRCODE = '22023';
    END IF;

    IF p_id IS NOT NULL THEN
        UPDATE public.field_groups
        SET group_number = p_group_number,
            name = v_clean_name,
            overseer_publisher_id = v_overseer,
            assistant_publisher_id = v_assistant,
            is_active = COALESCE(p_is_active, true),
            updated_at = now()
        WHERE id = p_id AND congregation_id = v_cong_id
        RETURNING id INTO v_saved_id;

        IF v_saved_id IS NULL THEN
            RAISE EXCEPTION 'Grupo de campo não localizado.' USING ERRCODE = 'P0002';
        END IF;
    ELSE
        INSERT INTO public.field_groups (
            congregation_id,
            group_number,
            name,
            overseer_publisher_id,
            assistant_publisher_id,
            is_active
        )
        VALUES (
            v_cong_id,
            p_group_number,
            v_clean_name,
            v_overseer,
            v_assistant,
            COALESCE(p_is_active, true)
        )
        ON CONFLICT (congregation_id, group_number) DO UPDATE
        SET name = EXCLUDED.name,
            overseer_publisher_id = EXCLUDED.overseer_publisher_id,
            assistant_publisher_id = EXCLUDED.assistant_publisher_id,
            is_active = EXCLUDED.is_active,
            updated_at = now()
        RETURNING id INTO v_saved_id;
    END IF;

    -- Mantém canonicalProfile.fieldGroupName sincronizado nos publicadores do grupo
    PERFORM set_config('app.skip_mer_projection', 'on', true);
    UPDATE public.publishers
    SET data = jsonb_set(
        COALESCE(data, '{}'::jsonb),
        '{canonicalProfile,fieldGroupName}',
        to_jsonb(v_clean_name),
        true
    )
    WHERE field_group_id = v_saved_id
      AND data ? 'canonicalProfile';

    RETURN jsonb_build_object(
        'id', v_saved_id,
        'congregationId', v_cong_id,
        'groupNumber', p_group_number,
        'name', v_clean_name,
        'overseerPublisherId', v_overseer,
        'assistantPublisherId', v_assistant,
        'isActive', COALESCE(p_is_active, true)
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.directory_upsert_field_group(
    smallint, text, text, text, boolean, uuid, uuid
) TO authenticated;

-- 5. Listar tags de publicadores da congregação
CREATE OR REPLACE FUNCTION public.directory_list_tags(
    p_congregation_id uuid DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_cong_id uuid := COALESCE(p_congregation_id, '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid);
    v_rows jsonb := '[]'::jsonb;
BEGIN
    PERFORM public.assert_capability('congregation.view_all');

    SELECT COALESCE(jsonb_agg(row_obj ORDER BY label), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT
            t.label,
            jsonb_build_object(
                'id', t.id,
                'slug', t.slug,
                'label', t.label,
                'color', t.color,
                'publisherIds', COALESCE((
                    SELECT jsonb_agg(pt.publisher_id ORDER BY pt.publisher_id)
                    FROM public.publisher_tags pt
                    WHERE pt.tag_id = t.id
                ), '[]'::jsonb)
            ) AS row_obj
        FROM public.tags t
        WHERE t.congregation_id = v_cong_id
    ) x;

    RETURN v_rows;
END;
$$;

GRANT EXECUTE ON FUNCTION public.directory_list_tags(uuid) TO authenticated;

-- 6. Definir conjunto de tags de um publicador (criando slugs novos automaticamente)
CREATE OR REPLACE FUNCTION public.directory_set_publisher_tags(
    p_publisher_id text,
    p_tag_labels text[],
    p_congregation_id uuid DEFAULT '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_cong_id uuid := COALESCE(p_congregation_id, '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid);
    v_label text;
    v_slug text;
    v_tag_id uuid;
    v_tag_ids uuid[] := ARRAY[]::uuid[];
    v_saved_labels text[] := ARRAY[]::text[];
BEGIN
    PERFORM public.assert_capability('congregation.admin');

    IF NOT EXISTS (SELECT 1 FROM public.publishers WHERE id = p_publisher_id) THEN
        RAISE EXCEPTION 'Publicador "%" não encontrado.', p_publisher_id USING ERRCODE = 'P0002';
    END IF;

    FOREACH v_label IN ARRAY COALESCE(p_tag_labels, ARRAY[]::text[])
    LOOP
        v_label := NULLIF(trim(COALESCE(v_label, '')), '');
        IF v_label IS NULL THEN
            CONTINUE;
        END IF;
        v_slug := regexp_replace(lower(v_label), '[^a-z0-9]+', '-', 'g');
        v_slug := trim(BOTH '-' FROM v_slug);
        IF v_slug = '' THEN
            v_slug := 'tag-' || substr(md5(v_label), 1, 8);
        END IF;

        INSERT INTO public.tags (congregation_id, slug, label)
        VALUES (v_cong_id, v_slug, v_label)
        ON CONFLICT (congregation_id, slug) DO UPDATE
        SET label = EXCLUDED.label
        RETURNING id INTO v_tag_id;

        v_tag_ids := array_append(v_tag_ids, v_tag_id);
        v_saved_labels := array_append(v_saved_labels, v_label);
    END LOOP;

    DELETE FROM public.publisher_tags
    WHERE publisher_id = p_publisher_id
      AND NOT (tag_id = ANY(v_tag_ids));

    INSERT INTO public.publisher_tags (publisher_id, tag_id)
    SELECT p_publisher_id, tid
    FROM unnest(v_tag_ids) AS tid
    ON CONFLICT (publisher_id, tag_id) DO NOTHING;

    RETURN jsonb_build_object(
        'publisherId', p_publisher_id,
        'tags', to_jsonb(v_saved_labels)
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.directory_set_publisher_tags(text, text[], uuid) TO authenticated;
