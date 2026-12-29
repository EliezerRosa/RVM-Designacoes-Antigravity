-- P0 stage B2: same RPC signatures and result shapes; protect own/delegated data.
CREATE OR REPLACE FUNCTION public.get_my_workbook_parts()
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT to_jsonb(t) FROM (
    SELECT
      wp.id, wp.week_id, wp.week_display, wp.date, wp.section, wp.tipo_parte,
      wp.part_title, wp.descricao, wp.seq, wp.funcao, wp.duracao,
      wp.hora_inicio, wp.hora_fim, wp.resolved_publisher_id,
      wp.resolved_publisher_name, wp.status, wp.year, wp.modalidade,
      wp.detalhes_parte, wp.original_duration, wp.completed_at,
      wp.created_at, wp.updated_at
    FROM public.workbook_parts wp
    WHERE wp.resolved_publisher_id = (
      SELECT publisher_id FROM public.profiles WHERE id = auth.uid() AND public.rvm_actor_verified() LIMIT 1
    )
    ORDER BY wp.year DESC, wp.week_id DESC, wp.seq
  ) t
$function$;

CREATE OR REPLACE FUNCTION public.get_publisher_self()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'id', p.id,
    'data', jsonb_build_object(
      'name',                    p.data->>'name',
      'gender',                  p.data->>'gender',
      'ageGroup',                p.data->>'ageGroup',
      'condition',               p.data->>'condition',
      'funcao',                  p.data->>'funcao',
      'isBaptized',              (p.data->>'isBaptized')::boolean,
      'isHelperOnly',            COALESCE((p.data->>'isHelperOnly')::boolean, false),
      'spouseId',                p.data->>'spouseId',
      'parentIds',               COALESCE(p.data->'parentIds', '[]'::jsonb),
      'canPairWithNonParent',    COALESCE((p.data->>'canPairWithNonParent')::boolean, false),
      'phone',                   p.data->>'phone',
      'contact_phone',           p.data->>'contact_phone',
      'email',                   p.data->>'email',
      'availability',            COALESCE(p.data->'availability', '[]'::jsonb),
      'availabilityMeta',        COALESCE(p.data->'availabilityMeta', '{}'::jsonb)
    )
  )
  FROM public.publishers p
  JOIN public.profiles pr ON pr.publisher_id = p.id
  WHERE pr.id = auth.uid() AND public.rvm_actor_verified()
  LIMIT 1
$function$;

CREATE OR REPLACE FUNCTION public.get_my_permissions()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH me AS (
    SELECT
      pr.id AS profile_id,
      pr.role AS profile_role,
      pr.publisher_id,
      p.data AS pdata
    FROM public.profiles pr
    LEFT JOIN public.publishers p ON p.id = pr.publisher_id
    WHERE pr.id = auth.uid() AND public.rvm_actor_verified()
    LIMIT 1
  )
  SELECT jsonb_build_object(
    'profileId',        me.profile_id,
    'profileRole',      me.profile_role,
    'publisherId',      me.publisher_id,
    'isAdmin',          me.profile_role = 'admin',
    'isEditor',         public.is_editor(),
    'condition',        me.pdata->>'condition',
    'funcao',           me.pdata->>'funcao',
    'isNotQualified',   COALESCE((me.pdata->>'isNotQualified')::boolean, false),
    'isServing',        COALESCE((me.pdata->>'isServing')::boolean, true),
    'isHelperOnly',     COALESCE((me.pdata->>'isHelperOnly')::boolean, false),
    'isBaptized',       COALESCE((me.pdata->>'isBaptized')::boolean, false),
    'name',             me.pdata->>'name'
  ) FROM me
$function$;

CREATE OR REPLACE FUNCTION public.has_effective_capability(p_capability text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_uid uuid := auth.uid();
    v_profile record;
    v_has boolean := false;
BEGIN
    IF v_uid IS NULL OR NOT public.rvm_actor_verified() OR p_capability IS NULL OR length(trim(p_capability)) = 0 THEN
        RETURN false;
    END IF;

    SELECT id, publisher_id, role
    INTO v_profile
    FROM public.profiles
    WHERE id = v_uid
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    IF v_profile.role = 'admin' THEN
        RETURN EXISTS (
            SELECT 1
            FROM public.capability_catalog cc
            WHERE cc.key = p_capability
              AND cc.is_active = true
        );
    END IF;

    IF v_profile.publisher_id IS NULL THEN
        RETURN false;
    END IF;

    IF p_capability = 'territories.request' AND public.territory_actor_can_request(v_profile.publisher_id) THEN
        RETURN true;
    END IF;

    SELECT EXISTS (
        SELECT 1
        FROM public.publisher_capabilities pc
        JOIN public.capability_catalog cc
          ON cc.key = pc.capability_key
         AND cc.is_active = true
        WHERE pc.publisher_id = v_profile.publisher_id
          AND (
              pc.capability_key = p_capability
              OR (p_capability = 'governance.ui.classic_rvm' AND pc.capability_key = 'governance.console')
          )
          AND (cc.is_technical_governance = false OR pc.source = 'manual_technical_admin')
    )
    INTO v_has;

    RETURN COALESCE(v_has, false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_effective_capabilities()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_uid uuid := auth.uid();
    v_profile record;
    v_caps text[] := ARRAY[]::text[];
    v_roles text[] := ARRAY[]::text[];
    v_cong_id uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object(
            'profileId', NULL,
            'publisherId', NULL,
            'isAdmin', false,
            'congregationId', v_cong_id,
            'capabilities', '[]'::jsonb,
            'congregationRoles', '[]'::jsonb
        );
    END IF;

    SELECT id, publisher_id, role
    INTO v_profile
    FROM public.profiles
    WHERE id = v_uid
    LIMIT 1;

    IF NOT FOUND OR NOT public.rvm_actor_verified() THEN
        RETURN jsonb_build_object(
            'profileId', v_uid,
            'publisherId', NULL,
            'isAdmin', false,
            'congregationId', v_cong_id,
            'capabilities', '[]'::jsonb,
            'congregationRoles', '[]'::jsonb
        );
    END IF;

    IF v_profile.publisher_id IS NOT NULL THEN
        SELECT COALESCE(p.congregation_id, v_cong_id)
        INTO v_cong_id
        FROM public.publishers p
        WHERE p.id = v_profile.publisher_id;

        SELECT COALESCE(array_agg(pr.role_key ORDER BY pr.role_key), ARRAY[]::text[])
        INTO v_roles
        FROM public.publisher_congregation_roles pr
        WHERE pr.publisher_id = v_profile.publisher_id;
    END IF;

    IF v_profile.role = 'admin' THEN
        SELECT COALESCE(array_agg(cc.key ORDER BY cc.key), ARRAY[]::text[])
        INTO v_caps
        FROM public.capability_catalog cc
        WHERE cc.is_active = true;
    ELSIF v_profile.publisher_id IS NOT NULL THEN
        SELECT COALESCE(array_agg(DISTINCT pc.capability_key ORDER BY pc.capability_key), ARRAY[]::text[])
        INTO v_caps
        FROM public.publisher_capabilities pc
        JOIN public.capability_catalog cc ON cc.key = pc.capability_key AND cc.is_active = true
        WHERE pc.publisher_id = v_profile.publisher_id
          AND (cc.is_technical_governance = false OR pc.source = 'manual_technical_admin');

        IF public.territory_actor_can_request(v_profile.publisher_id)
           AND NOT ('territories.request' = ANY(v_caps))
        THEN
            SELECT COALESCE(array_agg(x ORDER BY x), ARRAY[]::text[])
            INTO v_caps
            FROM unnest(array_append(v_caps, 'territories.request')) AS x;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'profileId', v_profile.id,
        'publisherId', v_profile.publisher_id,
        'isAdmin', v_profile.role = 'admin',
        'congregationId', v_cong_id,
        'capabilities', to_jsonb(v_caps),
        'congregationRoles', to_jsonb(v_roles)
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.assert_capability(p_capability text, p_scope text DEFAULT 'congregation'::text, p_target_publisher_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_uid uuid := auth.uid();
    v_profile record;
    v_actor_cong uuid := '40a1feb0-25eb-4290-9083-31c771248c5f'::uuid;
    v_actor_group uuid := NULL;
    v_target_cong uuid := NULL;
    v_target_group uuid := NULL;
    v_is_tech boolean := false;
    v_norm_scope text := COALESCE(NULLIF(trim(p_scope), ''), 'congregation');
BEGIN
    IF v_uid IS NULL OR NOT public.rvm_actor_verified() THEN
        RAISE EXCEPTION 'Autenticação obrigatória para executar esta operação.'
            USING ERRCODE = '42501';
    END IF;

    IF v_norm_scope NOT IN ('self_only', 'group_only', 'congregation', 'technical_admin') THEN
        RAISE EXCEPTION 'Escopo de autorização inválido: %.', v_norm_scope
            USING ERRCODE = '22023';
    END IF;

    SELECT id, publisher_id, role
    INTO v_profile
    FROM public.profiles
    WHERE id = v_uid
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Perfil autenticado não localizado.'
            USING ERRCODE = '42501';
    END IF;

    IF v_profile.publisher_id IS NOT NULL THEN
        SELECT COALESCE(p.congregation_id, v_actor_cong), p.field_group_id
        INTO v_actor_cong, v_actor_group
        FROM public.publishers p
        WHERE p.id = v_profile.publisher_id;
    END IF;

    -- Admin Técnico tem passagem integral (respeitando catálogo ativo)
    IF v_profile.role = 'admin' THEN
        RETURN jsonb_build_object(
            'authorized', true,
            'isAdmin', true,
            'profileId', v_profile.id,
            'actorPublisherId', v_profile.publisher_id,
            'congregationId', v_actor_cong,
            'fieldGroupId', v_actor_group,
            'scope', v_norm_scope
        );
    END IF;

    -- Escopo `self_only`: qualquer usuário autenticado agindo apenas sobre si mesmo
    IF v_norm_scope = 'self_only' THEN
        IF v_profile.publisher_id IS NULL THEN
            RAISE EXCEPTION 'Perfil sem publicador vinculado para operação pessoal.'
                USING ERRCODE = '42501';
        END IF;
        IF p_target_publisher_id IS NOT NULL AND p_target_publisher_id <> v_profile.publisher_id THEN
            RAISE EXCEPTION 'Acesso negado: esta operação permite atuar apenas sobre o próprio cadastro.'
                USING ERRCODE = '42501';
        END IF;
        IF p_capability IS NOT NULL AND p_capability <> 'self' AND NOT public.has_effective_capability(p_capability) THEN
            RAISE EXCEPTION 'Permissão insuficiente: requer capability "%".', p_capability
                USING ERRCODE = '42501';
        END IF;

        RETURN jsonb_build_object(
            'authorized', true,
            'isAdmin', false,
            'profileId', v_profile.id,
            'actorPublisherId', v_profile.publisher_id,
            'congregationId', v_actor_cong,
            'fieldGroupId', v_actor_group,
            'scope', v_norm_scope
        );
    END IF;

    -- Demais escopos exigem capability explícita
    IF p_capability IS NULL OR length(trim(p_capability)) = 0 THEN
        RAISE EXCEPTION 'Capability obrigatória para o escopo "%".', v_norm_scope
            USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(cc.is_technical_governance, false)
    INTO v_is_tech
    FROM public.capability_catalog cc
    WHERE cc.key = p_capability;

    IF v_norm_scope = 'technical_admin' OR v_is_tech OR p_capability LIKE 'governance.%' THEN
        IF NOT public.has_effective_capability(p_capability) THEN
            RAISE EXCEPTION 'Invariante V-6: requer concessão técnica explícita para "%".', p_capability
                USING ERRCODE = '42501';
        END IF;
    ELSE
        IF NOT public.has_effective_capability(p_capability) THEN
            RAISE EXCEPTION 'Permissão insuficiente: requer capability "%".', p_capability
                USING ERRCODE = '42501';
        END IF;
    END IF;

    -- Validação de fronteira de grupo / congregação quando houver publicador alvo
    IF p_target_publisher_id IS NOT NULL THEN
        SELECT p.congregation_id, p.field_group_id
        INTO v_target_cong, v_target_group
        FROM public.publishers p
        WHERE p.id = p_target_publisher_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Publicador alvo "%" não encontrado.', p_target_publisher_id
                USING ERRCODE = 'P0002';
        END IF;

        IF v_target_cong IS DISTINCT FROM v_actor_cong THEN
            RAISE EXCEPTION 'Acesso negado: publicador pertence a outra congregação.'
                USING ERRCODE = '42501';
        END IF;

        IF v_norm_scope = 'group_only' THEN
            IF v_actor_group IS NULL OR v_target_group IS DISTINCT FROM v_actor_group THEN
                RAISE EXCEPTION 'Acesso negado: operação restrita ao próprio grupo de campo.'
                    USING ERRCODE = '42501';
            END IF;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'authorized', true,
        'isAdmin', false,
        'profileId', v_profile.id,
        'actorPublisherId', v_profile.publisher_id,
        'congregationId', v_actor_cong,
        'fieldGroupId', v_actor_group,
        'scope', v_norm_scope
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.is_active_family_delegate(p_delegator_id text, p_permission text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_actor_pub text;
BEGIN
    SELECT publisher_id INTO v_actor_pub
    FROM public.profiles
    WHERE id = auth.uid() AND public.rvm_actor_verified()
    LIMIT 1;

    IF v_actor_pub IS NULL OR p_delegator_id IS NULL THEN
        RETURN false;
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM public.family_delegations fd
        WHERE fd.delegator_publisher_id = p_delegator_id
          AND fd.delegate_publisher_id = v_actor_pub
          AND fd.is_active = true
          AND (
              (p_permission = 'confirm' AND fd.can_confirm_assignments)
              OR (p_permission = 'report' AND fd.can_submit_report)
              OR (p_permission = 'absence' AND fd.can_register_absence)
              OR (p_permission = 'any' AND (fd.can_confirm_assignments OR fd.can_submit_report OR fd.can_register_absence))
          )
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_link_profile_to_publisher(p_profile_id uuid, p_publisher_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_profile profiles%ROWTYPE;
    v_publisher_email text;
    v_publisher_exists boolean;
    v_already_linked_to uuid;
BEGIN
    PERFORM admin_assert_admin();

    SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'profile_not_found');
    END IF;

    SELECT EXISTS(SELECT 1 FROM publishers WHERE id = p_publisher_id) INTO v_publisher_exists;
    IF NOT v_publisher_exists THEN
        RETURN jsonb_build_object('success', false, 'error', 'publisher_not_found');
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended('rvm-profile-link:'||p_publisher_id,0));
    -- Bloqueio duro: publicador já pertence a outro e-mail?
    SELECT id INTO v_already_linked_to
    FROM profiles
    WHERE publisher_id = p_publisher_id AND id <> p_profile_id
    LIMIT 1;
    IF v_already_linked_to IS NOT NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'publisher_already_linked');
    END IF;

    UPDATE profiles
    SET publisher_id = p_publisher_id, updated_at = now()
    WHERE id = p_profile_id;

    -- Hook 2: consome pré-aprovação de 2FA (se houver) — seta whatsapp_verified=true
    PERFORM consume_whatsapp_2fa_preapproval(p_publisher_id, p_profile_id);

    -- Espelha e-mail do profile no publisher se estiver vazio
    SELECT lower(coalesce(data->>'email', '')) INTO v_publisher_email
    FROM publishers WHERE id = p_publisher_id;

    IF (v_publisher_email IS NULL OR v_publisher_email = '')
        AND v_profile.email IS NOT NULL AND v_profile.email <> '' THEN
        UPDATE publishers
        SET data = jsonb_set(coalesce(data, '{}'::jsonb), '{email}', to_jsonb(lower(v_profile.email)), true)
        WHERE id = p_publisher_id;
    END IF;

    RETURN jsonb_build_object('success', true, 'publisher_id', p_publisher_id, 'profile_id', p_profile_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_email text;
    v_is_admin boolean := false;
    v_admin_emails text;
BEGIN
    v_email := LOWER(COALESCE(NEW.email, ''));

    -- Verificar se o e-mail está na lista de admins configurada em app_settings
    SELECT value::text INTO v_admin_emails
    FROM app_settings
    WHERE key = 'admin_seed_emails';

    -- Se a configuração existir, checar se o e-mail está na lista (JSON array de strings)
    IF v_admin_emails IS NOT NULL THEN
        BEGIN
            v_is_admin := EXISTS (
                SELECT 1
                FROM jsonb_array_elements_text(v_admin_emails::jsonb) AS admin_email
                WHERE LOWER(TRIM(admin_email)) = v_email
            );
        EXCEPTION WHEN OTHERS THEN
            -- Fallback: se o valor não for um JSON array válido, comparar diretamente
            v_is_admin := LOWER(TRIM(v_admin_emails)) = v_email;
        END;
    ELSE
        -- Fallback de segurança: se app_settings não estiver configurada,
        -- manter o admin original para não perder acesso
        v_is_admin := v_email = 'zico.josias@gmail.com';
    END IF;

    v_is_admin := v_is_admin AND NEW.email_confirmed_at IS NOT NULL;

    INSERT INTO profiles (id, email, full_name, role, whatsapp_verified)
    VALUES (
        NEW.id,
        COALESCE(NEW.email, ''),
        COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', ''),
        CASE WHEN v_is_admin THEN 'admin' ELSE 'publicador' END,
        v_is_admin  -- Admins entram pré-verificados
    );

    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.calendar_manage_subscription(p_publisher_id text, p_rotate boolean, p_revoke_only boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE v_actor uuid := auth.uid(); v_pub text; v_grant uuid; v_version timestamptz; v_token text;
BEGIN
  SELECT p.publisher_id INTO v_pub FROM public.profiles p WHERE p.id=v_actor;
  IF v_actor IS NULL OR v_pub IS NULL OR coalesce(p_publisher_id,'')='' OR (NOT p_revoke_only AND NOT public.rvm_actor_verified()) THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501';
  END IF;
  IF v_pub <> p_publisher_id THEN
    SELECT fd.id,fd.updated_at INTO v_grant,v_version
    FROM public.family_delegations fd
    WHERE fd.delegate_publisher_id=v_pub AND fd.delegator_publisher_id=p_publisher_id
      AND fd.is_active=true AND fd.can_confirm_assignments=true
    ORDER BY fd.updated_at DESC NULLS LAST LIMIT 1;
    IF v_grant IS NULL THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_actor::text||':'||p_publisher_id,0));
  UPDATE public.calendar_subscription_tokens SET revoked_at=now()
    WHERE actor_id=v_actor AND publisher_id=p_publisher_id AND revoked_at IS NULL
      AND (p_rotate OR actor_publisher_id<>v_pub OR delegation_id IS DISTINCT FROM v_grant OR delegation_version IS DISTINCT FROM v_version);
  IF p_revoke_only THEN RETURN jsonb_build_object('active',false); END IF;
  SELECT token INTO v_token FROM public.calendar_subscription_tokens
    WHERE actor_id=v_actor AND publisher_id=p_publisher_id AND revoked_at IS NULL;
  IF v_token IS NULL THEN
    v_token := encode(extensions.gen_random_bytes(32),'hex');
    INSERT INTO public.calendar_subscription_tokens(actor_id,actor_publisher_id,publisher_id,delegation_id,delegation_version,token)
      VALUES(v_actor,v_pub,p_publisher_id,v_grant,v_version,v_token);
  END IF;
  RETURN jsonb_build_object('active',true,'token',v_token);
END $function$;

CREATE OR REPLACE FUNCTION public.calendar_get_my_feed(p_publisher_id text, p_start_date date DEFAULT CURRENT_DATE, p_end_date date DEFAULT (CURRENT_DATE + 90))
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
    v_actor_pub text;
    v_caller_role text := COALESCE(NULLIF(current_setting('role', true), 'none'), session_user::text);
    v_privileged boolean := false;
    v_items jsonb;
BEGIN
    SELECT publisher_id INTO v_actor_pub FROM public.profiles WHERE id = auth.uid() LIMIT 1;

    -- Validate the invoker's database role, not the SECURITY DEFINER owner.
    v_privileged := v_caller_role IN ('postgres', 'service_role', 'supabase_admin');
    IF NULLIF(trim(p_publisher_id), '') IS NULL THEN
        RAISE EXCEPTION 'Acesso negado ao feed de calendario deste publicador.' USING ERRCODE = '42501';
    END IF;
    IF NOT COALESCE(v_privileged, false) THEN
        IF v_caller_role IS DISTINCT FROM 'authenticated' OR auth.uid() IS NULL
           OR NOT public.rvm_actor_verified() THEN
            RAISE EXCEPTION 'Acesso negado ao feed de calendario deste publicador.' USING ERRCODE = '42501';
        END IF;
        IF NOT COALESCE(public.is_admin(), false)
           AND NOT COALESCE(public.has_effective_capability('schedules.view'), false)
           AND v_actor_pub IS DISTINCT FROM p_publisher_id
       AND NOT COALESCE(public.is_active_family_delegate(p_publisher_id, 'any'), false)
        THEN
            RAISE EXCEPTION 'Acesso negado ao feed de calendario deste publicador.' USING ERRCODE = '42501';
        END IF;
    END IF;

    WITH midweek_resolved AS (
        SELECT
            wp.id,
            wp.part_title,
            wp.tipo_parte,
            wp.section,
            wp.status,
            wp.hora_inicio,
            wp.hora_fim,
            COALESCE(public.resolve_effective_midweek_date(wp.week_id), wp.date::date) AS eff_date
        FROM public.workbook_parts wp
        WHERE wp.resolved_publisher_id = p_publisher_id
          AND wp.date ~ '^\d{4}-\d{2}-\d{2}$'
          AND coalesce(wp.status, '') NOT IN ('CANCELADA', 'REJEITADA')
    ),
    unified AS (
        SELECT
            'midweek-' || mw.id::text AS uid,
            'midweek' AS category,
            mw.eff_date AS event_date,
            mw.eff_date AS end_date,
            coalesce(nullif(trim(mw.part_title), ''), mw.tipo_parte, 'Designação RVM') AS title,
            coalesce(mw.section, 'Reunião Meio de Semana') || ' · ' || coalesce(mw.status, 'DESIGNADA') AS subtitle,
            nullif(trim(mw.hora_inicio), '') AS start_time,
            nullif(trim(mw.hora_fim), '') AS end_time,
            'Salão do Reino'::text AS location
        FROM midweek_resolved mw
        WHERE mw.eff_date BETWEEN p_start_date AND p_end_date

        UNION ALL

        SELECT
            'support-' || ss.id::text AS uid,
            'support' AS category,
            ss.slot_date AS event_date,
            ss.slot_date AS end_date,
            tpl.label || ' (' || st.label || ')' AS title,
            'Status: ' || ss.status AS subtitle,
            NULL::text AS start_time,
            NULL::text AS end_time,
            'Salão do Reino'::text AS location
        FROM public.schedule_slots ss
        JOIN public.schedule_types st ON st.code = ss.schedule_type_code
        JOIN public.slot_templates tpl ON tpl.id = ss.template_id
        WHERE ss.assignee_publisher_id = p_publisher_id
          AND ss.slot_date BETWEEN p_start_date AND p_end_date
          AND ss.status NOT IN ('cancelled', 'refused')

        UNION ALL

        SELECT
            'weekend-' || wk.id::text AS uid,
            'weekend' AS category,
            wk.meeting_date AS event_date,
            wk.meeting_date AS end_date,
            CASE
                WHEN wk.chairman_publisher_id = p_publisher_id THEN 'Presidente — Reunião Fim de Semana'
                WHEN wk.watchtower_conductor_publisher_id = p_publisher_id THEN 'Dirigente de A Sentinela'
                WHEN wk.watchtower_reader_publisher_id = p_publisher_id THEN 'Leitor de A Sentinela'
                WHEN wk.hospitality_host_publisher_id = p_publisher_id THEN 'Hospitalidade ao Orador'
                ELSE 'Discurso Público'
            END AS title,
            coalesce(wk.talk_title_override, ol.title, 'Reunião de Fim de Semana') AS subtitle,
            NULL::text AS start_time,
            NULL::text AS end_time,
            'Salão do Reino'::text AS location
        FROM public.weekend_programs wk
        LEFT JOIN public.speakers sp ON sp.id = wk.speaker_id
        LEFT JOIN public.public_talk_outlines ol ON ol.id = wk.outline_id
        WHERE wk.meeting_date BETWEEN p_start_date AND p_end_date
          AND wk.status <> 'cancelled'
          AND (
              wk.chairman_publisher_id = p_publisher_id
              OR wk.watchtower_conductor_publisher_id = p_publisher_id
              OR wk.watchtower_reader_publisher_id = p_publisher_id
              OR wk.hospitality_host_publisher_id = p_publisher_id
              OR sp.publisher_id = p_publisher_id
          )

        UNION ALL

        SELECT
            'pw-' || psa.id::text AS uid,
            'public_witnessing' AS category,
            ps.shift_date AS event_date,
            ps.shift_date AS end_date,
            'Testemunho Público — ' || loc.name AS title,
            ps.start_time || '–' || ps.end_time AS subtitle,
            ps.start_time,
            ps.end_time,
            coalesce(loc.address, loc.name) AS location
        FROM public.pw_shift_assignments psa
        JOIN public.pw_shifts ps ON ps.id = psa.shift_id
        JOIN public.pw_locations loc ON loc.id = ps.location_id
        WHERE psa.publisher_id = p_publisher_id
          AND ps.shift_date BETWEEN p_start_date AND p_end_date
          AND psa.status NOT IN ('cancelled', 'refused')

        UNION ALL

        SELECT
            'absence-' || pa.id::text AS uid,
            'absence' AS category,
            pa.start_date AS event_date,
            pa.end_date AS end_date,
            coalesce('Ausência: ' || nullif(trim(pa.reason), ''), 'Período de Ausência') AS title,
            'até ' || to_char(pa.end_date, 'DD/MM/YYYY') AS subtitle,
            NULL::text AS start_time,
            NULL::text AS end_time,
            NULL::text AS location
        FROM public.publisher_absences pa
        WHERE pa.publisher_id = p_publisher_id
          AND pa.is_active = true
          AND pa.end_date >= p_start_date
          AND pa.start_date <= p_end_date
    )
    SELECT coalesce(jsonb_agg(row_to_json(u) ORDER BY u.event_date ASC, u.category ASC), '[]'::jsonb)
    INTO v_items
    FROM unified u;

    RETURN jsonb_build_object(
        'publisher_id', p_publisher_id,
        'start_date', p_start_date,
        'end_date', p_end_date,
        'items', v_items
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.calendar_get_feed_by_token(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE v_sub public.calendar_subscription_tokens%ROWTYPE; v_feed jsonb; v_items jsonb;
  v_absences boolean := false; v_today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  SELECT * INTO v_sub FROM public.calendar_subscription_tokens WHERE token=p_token AND revoked_at IS NULL;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=v_sub.actor_id AND p.publisher_id=v_sub.actor_publisher_id AND (p.role='admin' OR coalesce(p.whatsapp_verified,false))) THEN RETURN NULL; END IF;
  IF v_sub.actor_publisher_id = v_sub.publisher_id THEN
    IF v_sub.delegation_id IS NOT NULL THEN RETURN NULL; END IF;
    v_absences:=true;
  ELSE
    SELECT fd.can_register_absence INTO v_absences FROM public.family_delegations fd
      WHERE fd.id=v_sub.delegation_id AND fd.updated_at IS NOT DISTINCT FROM v_sub.delegation_version
        AND fd.delegate_publisher_id=v_sub.actor_publisher_id AND fd.delegator_publisher_id=v_sub.publisher_id
        AND fd.is_active=true AND fd.can_confirm_assignments=true;
    IF NOT FOUND THEN RETURN NULL; END IF;
  END IF;
  -- Reuse the existing canonical read model. The external view is strictly narrower:
  -- no unpublished/draft assignments, no free-text notes or absence reasons.
  v_feed := public.calendar_get_my_feed(v_sub.publisher_id,v_today-7,v_today+120);
  SELECT coalesce(jsonb_agg(
    (e - 'subtitle' - 'location' - 'title' - 'event_date' - 'end_date') || jsonb_build_object(
       'event_date',greatest((e->>'event_date')::date,v_today-7),
       'end_date',least((e->>'end_date')::date,v_today+120),
       'title', CASE e->>'category'
         WHEN 'midweek' THEN coalesce(wp.tipo_parte,'Designação RVM')
         WHEN 'support' THEN 'Apoio — ' || coalesce(tpl.label,'Escala')
         WHEN 'weekend' THEN e->>'title'
         WHEN 'public_witnessing' THEN 'Testemunho Público'
         WHEN 'absence' THEN 'Período de ausência'
       END,
       'subtitle',NULL,'location',CASE WHEN e->>'category' IN ('midweek','support','weekend') THEN 'Salão do Reino' ELSE NULL END)
    ORDER BY e->>'event_date', e->>'uid'),'[]'::jsonb)
  INTO v_items
  FROM jsonb_array_elements(v_feed->'items') e
  LEFT JOIN public.workbook_parts wp ON e->>'uid'='midweek-'||wp.id::text AND wp.resolved_publisher_id=v_sub.publisher_id
  LEFT JOIN public.schedule_slots ss ON e->>'uid'='support-'||ss.id::text AND ss.assignee_publisher_id=v_sub.publisher_id
  LEFT JOIN public.slot_templates tpl ON tpl.id=ss.template_id
  LEFT JOIN public.weekend_programs wk ON e->>'uid'='weekend-'||wk.id::text
  LEFT JOIN public.pw_shift_assignments psa ON e->>'uid'='pw-'||psa.id::text AND psa.publisher_id=v_sub.publisher_id
  WHERE
   (e->>'category'='midweek' AND wp.status IN ('DESIGNADA','APROVADA','CONCLUIDA')
    AND EXISTS(SELECT 1 FROM public.app_settings s WHERE s.key='week_published' AND jsonb_typeof(s.value->wp.week_id)='string' AND nullif(s.value->>wp.week_id,'') IS NOT NULL))
   OR (e->>'category'='support' AND ss.status IN ('assigned','confirmed','completed'))
   OR (e->>'category'='weekend' AND wk.status IN ('scheduled','confirmed','completed'))
   OR (e->>'category'='public_witnessing' AND psa.status IN ('assigned','confirmed','completed'))
   OR (e->>'category'='absence' AND coalesce(v_absences,false));
  RETURN jsonb_build_object('items',v_items);
END $function$;
