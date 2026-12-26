-- Agenda viva: aditiva, sem alterações de dados/fluxos existentes.
-- Rollback: DROP FUNCTION public.calendar_get_feed_by_token(text);
-- DROP FUNCTION public.calendar_rotate_subscription_token(text,boolean);
-- DROP FUNCTION public.calendar_get_or_create_subscription_token(text);
-- DROP FUNCTION public.calendar_manage_subscription(text,boolean,boolean);
-- DROP TRIGGER calendar_revoke_profile_links ON public.profiles;
-- DROP TRIGGER calendar_revoke_delegation_links ON public.family_delegations;
-- DROP FUNCTION public.calendar_revoke_profile_links();
-- DROP FUNCTION public.calendar_revoke_delegation_links();
-- DROP TABLE public.calendar_subscription_tokens;
CREATE TABLE public.calendar_subscription_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  actor_publisher_id text NOT NULL REFERENCES public.publishers(id) ON DELETE CASCADE,
  publisher_id text NOT NULL REFERENCES public.publishers(id) ON DELETE CASCADE,
  delegation_id uuid REFERENCES public.family_delegations(id) ON DELETE CASCADE,
  delegation_version timestamptz,
  token text NOT NULL UNIQUE CHECK (token ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE UNIQUE INDEX calendar_subscriptions_one_active ON public.calendar_subscription_tokens(actor_id,publisher_id) WHERE revoked_at IS NULL;
ALTER TABLE public.calendar_subscription_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY calendar_subscription_no_client ON public.calendar_subscription_tokens FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
REVOKE ALL ON public.calendar_subscription_tokens FROM PUBLIC, anon, authenticated;
-- Irreversible invalidation of this feature's links if the authorizing identity/grant changes.
-- No updates to existing profile/delegation data or messaging.
CREATE FUNCTION public.calendar_revoke_profile_links() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
BEGIN
 UPDATE public.calendar_subscription_tokens SET revoked_at=now() WHERE actor_id=OLD.id AND revoked_at IS NULL;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.calendar_revoke_profile_links() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER calendar_revoke_profile_links AFTER UPDATE OF publisher_id ON public.profiles
 FOR EACH ROW WHEN (OLD.publisher_id IS DISTINCT FROM NEW.publisher_id) EXECUTE FUNCTION public.calendar_revoke_profile_links();
CREATE FUNCTION public.calendar_revoke_delegation_links() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
BEGIN
 UPDATE public.calendar_subscription_tokens SET revoked_at=now() WHERE delegation_id=OLD.id AND revoked_at IS NULL;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.calendar_revoke_delegation_links() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER calendar_revoke_delegation_links AFTER UPDATE ON public.family_delegations FOR EACH ROW
 WHEN (OLD.is_active IS DISTINCT FROM NEW.is_active OR OLD.can_confirm_assignments IS DISTINCT FROM NEW.can_confirm_assignments
 OR OLD.can_register_absence IS DISTINCT FROM NEW.can_register_absence OR OLD.delegate_publisher_id IS DISTINCT FROM NEW.delegate_publisher_id
 OR OLD.delegator_publisher_id IS DISTINCT FROM NEW.delegator_publisher_id) EXECUTE FUNCTION public.calendar_revoke_delegation_links();
-- Link capability is scoped to the issuing account and the exact delegation revision.
CREATE FUNCTION public.calendar_manage_subscription(p_publisher_id text,p_rotate boolean,p_revoke_only boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
DECLARE v_actor uuid := auth.uid(); v_pub text; v_grant uuid; v_version timestamptz; v_token text;
BEGIN
  SELECT p.publisher_id INTO v_pub FROM public.profiles p WHERE p.id=v_actor;
  IF v_actor IS NULL OR v_pub IS NULL OR coalesce(p_publisher_id,'')='' THEN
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
END $$;
REVOKE ALL ON FUNCTION public.calendar_manage_subscription(text,boolean,boolean) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.calendar_get_or_create_subscription_token(p_publisher_id text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
  SELECT public.calendar_manage_subscription(p_publisher_id,false,false);
$$;
CREATE FUNCTION public.calendar_rotate_subscription_token(p_publisher_id text,p_revoke_only boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
  SELECT public.calendar_manage_subscription(p_publisher_id,true,p_revoke_only);
$$;
REVOKE ALL ON FUNCTION public.calendar_get_or_create_subscription_token(text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.calendar_rotate_subscription_token(text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.calendar_get_or_create_subscription_token(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.calendar_rotate_subscription_token(text,boolean) TO authenticated;
CREATE FUNCTION public.calendar_get_feed_by_token(p_token text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_catalog AS $$
DECLARE v_sub public.calendar_subscription_tokens%ROWTYPE; v_feed jsonb; v_items jsonb;
  v_absences boolean := false; v_today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  SELECT * INTO v_sub FROM public.calendar_subscription_tokens WHERE token=p_token AND revoked_at IS NULL;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=v_sub.actor_id AND p.publisher_id=v_sub.actor_publisher_id) THEN RETURN NULL; END IF;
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
END $$;
REVOKE ALL ON FUNCTION public.calendar_get_feed_by_token(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.calendar_get_feed_by_token(text) TO service_role;
