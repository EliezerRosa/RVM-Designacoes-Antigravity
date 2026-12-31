-- Integrated privacy release: one transactional migration, ten previously unpublished components.
-- No production migration history is replaced. The CLI records this one version with its SQL batch.

-- BEGIN COMPONENT 20261230165000_privacy_sensitive_views.sql
-- Restrict private raw communication and RM status projections at the database boundary.
-- Retain exact columns and view dependencies. No data deletion or change to application writes.
DO $protect$
DECLARE
 v record;
 d text;
BEGIN
 FOR v IN SELECT * FROM (VALUES
  ('public','vw_canonical_communication_log','dabfb595a3243cae351d693cd1b0a985'),
  ('public','vw_operational_interaction_report','c4a650f098706828db4d86890036e03f'),
  ('rm','v_publishers_status','fd200007ce947bf8c65444a6ed26501e')
 ) AS t(s,n,h)
 LOOP
  SELECT pg_get_viewdef(format('%I.%I',v.s,v.n)::regclass,true) INTO d;
  IF md5(d) IS DISTINCT FROM v.h THEN RAISE EXCEPTION 'Sensitive projection source drift: %',v.n; END IF;
  d:=regexp_replace(d,';[[:space:]]*$','');
  -- Caller privileges + row security are enforced; even an authenticated ordinary
  -- user or a verified editor does not receive raw administrative messages.
  EXECUTE format('CREATE OR REPLACE VIEW %I.%I WITH (security_invoker=true,security_barrier=true) AS SELECT projection.* FROM (%s) AS projection WHERE (public.is_admin() OR public.rvm_is_trusted_db_caller())',v.s,v.n,d);
  EXECUTE format('REVOKE ALL ON %I.%I FROM PUBLIC,anon,authenticated',v.s,v.n);
  EXECUTE format('GRANT SELECT ON %I.%I TO authenticated,service_role',v.s,v.n);
 END LOOP;
END $protect$;

-- The unified timeline is an invoker view already but depends on the private
-- canonical projection. Never grant it to anonymous visitors or browser writes.
ALTER VIEW public.v_unified_message_timeline SET (security_invoker=true,security_barrier=true);
REVOKE ALL ON public.v_unified_message_timeline FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.v_unified_message_timeline TO authenticated,service_role;

-- Defense in depth for the underlying inbound log; keep verified operational
-- permissions and all service-role writes, not a blanket browser grant.
CREATE POLICY rvm_verified_inbound_log_select
 ON public.zapi_smart_interactions AS RESTRICTIVE FOR SELECT TO authenticated
 USING (public.rvm_actor_verified() AND (public.is_admin() OR public.is_editor()));

-- END COMPONENT 20261230165000_privacy_sensitive_views.sql

-- BEGIN COMPONENT 20261230165100_privacy_sensitive_table_scope.sql
-- Human editor only. Do not permit a client-supplied automation header here.
CREATE OR REPLACE FUNCTION public.rvm_privacy_human_editor() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_catalog AS $$
 SELECT EXISTS(
 SELECT 1 FROM public.profiles p LEFT JOIN public.publishers u ON u.id=p.publisher_id
 WHERE p.id=auth.uid() AND (p.role='admin' OR (
 COALESCE(p.whatsapp_verified,false) AND u.data->>'funcao' IN (
 'Superintendente da Reunião Vida e Ministério','Ajudante do Superintendente da Reunião Vida e Ministério',
 'Coordenador do Corpo de Anciãos','Secretário','Superintendente de Serviço'))));
$$;
REVOKE ALL ON FUNCTION public.rvm_privacy_human_editor() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rvm_privacy_human_editor() TO anon,authenticated,service_role;
-- BENCH CANDIDATE ONLY. Do not deploy without complete integrated test and explicit approval.
-- Leave service_role, postgres and trusted server flows untouched.

CREATE POLICY privacy_p0_notifications_scope ON public.notifications AS RESTRICTIVE FOR ALL TO anon, authenticated
 USING (auth.uid() IS NOT NULL AND public.rvm_privacy_human_editor())
 WITH CHECK (auth.uid() IS NOT NULL AND public.rvm_privacy_human_editor());
CREATE POLICY privacy_p0_cache_scope ON public.ai_intent_cache AS RESTRICTIVE FOR ALL TO anon, authenticated
 USING (auth.uid() IS NOT NULL AND public.is_admin())
 WITH CHECK (auth.uid() IS NOT NULL AND public.is_admin());
CREATE POLICY privacy_p0_local_needs_scope ON public.local_needs_preassignments AS RESTRICTIVE FOR ALL TO anon, authenticated
 USING (auth.uid() IS NOT NULL AND public.rvm_privacy_human_editor())
 WITH CHECK (auth.uid() IS NOT NULL AND public.rvm_privacy_human_editor());
CREATE POLICY privacy_p0_confirmation_tokens_scope ON public.confirmation_portal_tokens AS RESTRICTIVE FOR ALL TO anon, authenticated
 USING (auth.uid() IS NOT NULL AND public.is_admin())
 WITH CHECK (auth.uid() IS NOT NULL AND public.is_admin());
CREATE POLICY privacy_p0_confirmation_responses_scope ON public.confirmation_portal_responses AS RESTRICTIVE FOR ALL TO anon, authenticated
 USING (auth.uid() IS NOT NULL AND public.is_admin())
 WITH CHECK (auth.uid() IS NOT NULL AND public.is_admin());

-- Rollback is DROP POLICY for each new policy, never wholesale reset of RLS or grants.
-- Settings maps excluded pending token issuance RPC and map migration; do not drop their access blind.

-- END COMPONENT 20261230165100_privacy_sensitive_table_scope.sql

-- BEGIN COMPONENT 20261230165200_privacy_internal_rpcs.sql
-- BENCH CANDIDATE ONLY. Separate from table policies/availability map changes.
-- Provenance: five public SECURITY DEFINER functions currently grant anon/auth execute.
-- Owner is postgres; legitimate SQL wrappers/triggers are postgres SECURITY DEFINER.

REVOKE EXECUTE ON FUNCTION public.save_publisher_hg_id(text,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_publisher_hg_id(text,integer,text) TO service_role;
REVOKE EXECUTE ON FUNCTION public.sync_publisher_absences_to_legacy_jsonb(text) FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public._insert_announcement_notification(uuid,bigint,text,text,text,text) FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.audit_publisher_future_parts_eligibility(text,jsonb,text) FROM PUBLIC,anon,authenticated;
-- Preserve explicit service_role privileges for trusted backend only.
GRANT EXECUTE ON FUNCTION public.sync_publisher_absences_to_legacy_jsonb(text) TO service_role;
GRANT EXECUTE ON FUNCTION public._insert_announcement_notification(uuid,bigint,text,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.audit_publisher_future_parts_eligibility(text,jsonb,text) TO service_role;

-- Profile history has a legitimate direct browser caller after successful publisher
-- upsert; keep the public name and signature, restrict it to trusted service or
-- authenticated, verified editor (admin exception maintained in actor guard).
-- The former implementation becomes internal and cannot be invoked by PostgREST client roles.
ALTER FUNCTION public.record_publisher_profile_change(text,jsonb,jsonb,text,text,text,text,text,text)
 RENAME TO record_publisher_profile_change_internal_privacy;
REVOKE EXECUTE ON FUNCTION public.record_publisher_profile_change_internal_privacy(text,jsonb,jsonb,text,text,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_publisher_profile_change_internal_privacy(text,jsonb,jsonb,text,text,text,text,text,text) TO service_role;
CREATE FUNCTION public.record_publisher_profile_change(
 p_publisher_id text,p_prev_data jsonb,p_new_data jsonb,p_source text,p_author_label text,
 p_author_id text DEFAULT NULL,p_token text DEFAULT NULL,p_ip text DEFAULT NULL,p_ua text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
BEGIN
 IF NOT public.rvm_is_trusted_db_caller() AND NOT (
   auth.uid() IS NOT NULL AND public.rvm_privacy_human_editor()
 ) THEN
   RAISE EXCEPTION 'forbidden' USING ERRCODE='42501';
 END IF;
 RETURN public.record_publisher_profile_change_internal_privacy(
 p_publisher_id,p_prev_data,p_new_data,p_source,p_author_label,p_author_id,p_token,p_ip,p_ua);
END $$;
REVOKE EXECUTE ON FUNCTION public.record_publisher_profile_change(text,jsonb,jsonb,text,text,text,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_publisher_profile_change(text,jsonb,jsonb,text,text,text,text,text,text) TO authenticated,service_role;

-- Follow-up: authoritative history should use server-derived old/new and actor,
-- not caller-supplied snapshots. Do not alter semantics in this narrow containment.
-- Rollback must restore the original name/grants only after explicit security review.

-- A public client must not invoke the internal mutation, even with an automation header.
REVOKE EXECUTE ON FUNCTION public.apply_availability_change_internal(text,jsonb,text,text,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_availability_change_internal(text,jsonb,text,text,text,text,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.record_availability_change(p_publisher_id text,p_new_availability jsonb,p_source text,p_author_label text,p_author_id text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
DECLARE v_actor_label text; v_actor_id text;
BEGIN
 IF NOT public.rvm_is_trusted_db_caller() THEN
  IF auth.uid() IS NULL OR NOT public.rvm_privacy_human_editor() THEN
   RETURN jsonb_build_object('success',false,'error','unauthorized');
  END IF;
  IF NOT public.is_admin() AND NOT EXISTS(
   SELECT 1 FROM profiles p JOIN publishers a ON a.id=p.publisher_id JOIN publishers b ON b.id=p_publisher_id
   WHERE p.id=auth.uid() AND a.congregation_id=b.congregation_id) THEN
   RETURN jsonb_build_object('success',false,'error','unauthorized');
  END IF;
  IF p_source NOT IN ('admin_app','admin_agent') THEN RETURN jsonb_build_object('success',false,'error','invalid_source'); END IF;
  SELECT COALESCE(full_name,email,'Admin'),id::text INTO v_actor_label,v_actor_id FROM profiles WHERE id=auth.uid();
 ELSE
  IF p_source NOT IN ('admin_app','admin_agent','system') THEN RETURN jsonb_build_object('success',false,'error','invalid_source'); END IF;
  v_actor_label:=COALESCE(p_author_label,'Sistema'); v_actor_id:=p_author_id;
 END IF;
 RETURN public.apply_availability_change_internal(p_publisher_id,p_new_availability,p_source,v_actor_label,v_actor_id,NULL,NULL,NULL);
END $$;
REVOKE EXECUTE ON FUNCTION public.record_availability_change(text,jsonb,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_availability_change(text,jsonb,text,text,text) TO authenticated,service_role;
-- END COMPONENT 20261230165200_privacy_internal_rpcs.sql

-- BEGIN COMPONENT 20261230165300_privacy_availability_map.sql
-- Canonical availability map; legacy mirror is retained but cannot override a revocation.
CREATE POLICY privacy_availability_map_read_app ON public.app_settings AS RESTRICTIVE FOR SELECT TO anon,authenticated
 USING (key NOT IN ('availability_tokens','publisher_form_tokens') OR public.is_admin());
CREATE POLICY privacy_availability_map_read_legacy ON public.settings AS RESTRICTIVE FOR SELECT TO anon,authenticated
 USING (key NOT IN ('availability_tokens','publisher_form_tokens','automation_bot_token','admin_seed_emails') OR public.is_admin());
CREATE POLICY privacy_availability_map_insert_app ON public.app_settings AS RESTRICTIVE FOR INSERT TO anon,authenticated
 WITH CHECK (key <> 'availability_tokens' AND (key <> 'publisher_form_tokens' OR public.is_admin()));
CREATE POLICY privacy_availability_map_update_app ON public.app_settings AS RESTRICTIVE FOR UPDATE TO anon,authenticated
 USING (key <> 'availability_tokens' AND (key <> 'publisher_form_tokens' OR public.is_admin()))
 WITH CHECK (key <> 'availability_tokens' AND (key <> 'publisher_form_tokens' OR public.is_admin()));
CREATE POLICY privacy_availability_map_delete_app ON public.app_settings AS RESTRICTIVE FOR DELETE TO anon,authenticated
 USING (key <> 'availability_tokens' AND (key <> 'publisher_form_tokens' OR public.is_admin()));
CREATE POLICY privacy_availability_map_insert_legacy ON public.settings AS RESTRICTIVE FOR INSERT TO anon,authenticated
 WITH CHECK (key <> 'availability_tokens' AND (key NOT IN ('publisher_form_tokens','automation_bot_token','admin_seed_emails') OR public.is_admin()));
CREATE POLICY privacy_availability_map_update_legacy ON public.settings AS RESTRICTIVE FOR UPDATE TO anon,authenticated
 USING (key <> 'availability_tokens' AND (key NOT IN ('publisher_form_tokens','automation_bot_token','admin_seed_emails') OR public.is_admin()))
 WITH CHECK (key <> 'availability_tokens' AND (key NOT IN ('publisher_form_tokens','automation_bot_token','admin_seed_emails') OR public.is_admin()));
CREATE POLICY privacy_availability_map_delete_legacy ON public.settings AS RESTRICTIVE FOR DELETE TO anon,authenticated
 USING (key <> 'availability_tokens' AND (key NOT IN ('publisher_form_tokens','automation_bot_token','admin_seed_emails') OR public.is_admin()));

CREATE OR REPLACE FUNCTION public.authorize_my_assignments_portal(p_publisher_id text,p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
DECLARE e text; admin boolean; t public.publisher_portal_tokens%ROWTYPE; pub jsonb; blocked boolean; first_access boolean;
BEGIN
 SELECT lower(trim(email)) INTO e FROM auth.users WHERE id=auth.uid() AND email_confirmed_at IS NOT NULL;
 IF e IS NULL OR e='' THEN RETURN jsonb_build_object('authorized',false,'reason','authentication_required'); END IF;
 admin:=public.is_admin();
 SELECT COALESCE((value->>'blocked')::boolean,false) INTO blocked FROM app_settings WHERE key='my_assignments_portal_global_block';
 blocked:=COALESCE(blocked,false);
 IF blocked AND NOT admin THEN RETURN jsonb_build_object('authorized',false,'reason','global_block'); END IF;
 SELECT * INTO t FROM publisher_portal_tokens WHERE publisher_id=p_publisher_id AND token=p_token AND is_active FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('authorized',false,'reason','invalid_token'); END IF;
 IF t.is_blocked AND NOT admin THEN RETURN jsonb_build_object('authorized',false,'reason','publisher_blocked'); END IF;
 SELECT data INTO pub FROM publishers WHERE id=p_publisher_id;
 IF pub IS NULL THEN RETURN jsonb_build_object('authorized',false,'reason','invalid_token'); END IF;
 IF NOT admin AND (lower(trim(COALESCE(pub->>'email','')))<>e
 OR (SELECT count(*) FROM publishers WHERE lower(trim(data->>'email'))=e)<>1
 OR (t.bound_email IS NOT NULL AND lower(trim(t.bound_email))<>e)) THEN
  RETURN jsonb_build_object('authorized',false,'reason','email_mismatch');
 END IF;
 first_access:=t.bound_email IS NULL AND NOT admin;
 IF first_access THEN UPDATE publisher_portal_tokens SET bound_email=e WHERE id=t.id; END IF;
 RETURN jsonb_build_object('authorized',true,'first_access',first_access,'publisher_id',p_publisher_id,
 'publisher_name',COALESCE(pub->>'name',''),'bound_email',CASE WHEN admin THEN t.bound_email ELSE e END,
 'is_admin',admin,'is_blocked',t.is_blocked,'global_blocked',blocked);
END $$;
REVOKE EXECUTE ON FUNCTION public.authorize_my_assignments_portal(text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.authorize_my_assignments_portal(text,text) TO authenticated,service_role;

-- Only authorized actors can obtain an individual link. Never return the entire map.
CREATE OR REPLACE FUNCTION public.rvm_get_or_create_availability_token(p_publisher_id text,p_assignment_portal_token text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
DECLARE a jsonb; selected jsonb; v_token text; target public.publishers%ROWTYPE;
BEGIN
 SELECT * INTO target FROM publishers WHERE id=p_publisher_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'publisher not found' USING ERRCODE='42501'; END IF;
 IF NOT public.rvm_is_trusted_db_caller() AND NOT public.is_admin() AND NOT (
   public.rvm_actor_verified() AND EXISTS(SELECT 1 FROM profiles p WHERE p.id=auth.uid() AND p.publisher_id=p_publisher_id)
 ) AND NOT (
   public.rvm_privacy_human_editor() AND EXISTS(SELECT 1 FROM profiles p JOIN publishers u ON u.id=p.publisher_id
      WHERE p.id=auth.uid() AND u.congregation_id=target.congregation_id)
 ) THEN
   IF p_assignment_portal_token IS NULL OR NOT COALESCE((public.authorize_my_assignments_portal(p_publisher_id,p_assignment_portal_token)->>'authorized')::boolean,false)
   THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('rvm.availability_tokens',0));
 SELECT value INTO a FROM app_settings WHERE key='availability_tokens';
 IF a IS NULL THEN SELECT value INTO a FROM settings WHERE key='availability_tokens'; END IF;
 a:=COALESCE(a,'[]'::jsonb);
 IF jsonb_typeof(a)<>'array' THEN RAISE EXCEPTION 'invalid map'; END IF;
 SELECT x INTO selected FROM jsonb_array_elements(a) x WHERE x->>'publisherId'=p_publisher_id AND x->>'active'='true' ORDER BY x->>'createdAt',x->>'token' LIMIT 1;
 v_token:=selected->>'token';
 IF v_token IS NOT NULL THEN RETURN v_token; END IF;
 v_token:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 a:=a||jsonb_build_array(jsonb_build_object('token',v_token,'publisherId',p_publisher_id,'publisherName',COALESCE(target.data->>'name',''),'createdAt',now(),'createdBy','server','active',true));
 INSERT INTO app_settings(key,value) VALUES('availability_tokens',a) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now();
 INSERT INTO settings(key,value) VALUES('availability_tokens',a) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now();
 RETURN v_token;
END $$;
REVOKE ALL ON FUNCTION public.rvm_get_or_create_availability_token(text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rvm_get_or_create_availability_token(text,text) TO authenticated,service_role;

-- DAV still guards the administrator's UI command; the database independently requires admin.
CREATE OR REPLACE FUNCTION public.rvm_manage_availability_token(p_action text,p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
DECLARE a jsonb;
BEGIN
 IF NOT public.is_admin() OR auth.uid() IS NULL THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF p_action NOT IN ('revoke','reactivate','delete') OR p_token IS NULL THEN RAISE EXCEPTION 'invalid action'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('rvm.availability_tokens',0));
 SELECT value INTO a FROM app_settings WHERE key='availability_tokens';
 IF a IS NULL OR jsonb_typeof(a)<>'array' THEN RAISE EXCEPTION 'invalid map'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(a) x WHERE x->>'token'=p_token) THEN RAISE EXCEPTION 'token not found'; END IF;
 SELECT COALESCE(jsonb_agg(CASE WHEN x->>'token'=p_token THEN jsonb_set(x,'{active}',to_jsonb(p_action='reactivate')) ELSE x END ORDER BY n),'[]'::jsonb)
 INTO a FROM jsonb_array_elements(a) WITH ORDINALITY AS t(x,n) WHERE p_action<>'delete' OR x->>'token'<>p_token;
 UPDATE app_settings SET value=a,updated_at=now() WHERE key='availability_tokens';
 INSERT INTO settings(key,value) VALUES('availability_tokens',a) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now();
 RETURN a;
END $$;
REVOKE ALL ON FUNCTION public.rvm_manage_availability_token(text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rvm_manage_availability_token(text,text) TO authenticated;

-- No fall-through to a stale legacy mirror for a revoked/deleted canonical token.
CREATE OR REPLACE FUNCTION public.authorize_availability_portal(p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
DECLARE v_pub_id text; v_pub_data jsonb; v_meeting_days jsonb; v_meeting_schedule jsonb;
BEGIN
 IF p_token IS NULL OR p_token='' THEN RETURN jsonb_build_object('authorized',false,'reason','missing_token'); END IF;
 SELECT t->>'publisherId' INTO v_pub_id FROM app_settings s, jsonb_array_elements(s.value) t
 WHERE s.key='availability_tokens' AND jsonb_typeof(s.value)='array' AND t->>'token'=p_token
 AND t->>'active'='true' LIMIT 1;
 IF v_pub_id IS NULL THEN RETURN jsonb_build_object('authorized',false,'reason','invalid_or_revoked_token'); END IF;
 SELECT data INTO v_pub_data FROM publishers WHERE id=v_pub_id;
 IF v_pub_data IS NULL THEN RETURN jsonb_build_object('authorized',false,'reason','publisher_not_found'); END IF;
 SELECT value INTO v_meeting_days FROM app_settings WHERE key='s89_meeting_day_by_week' LIMIT 1;
 IF v_meeting_days IS NULL THEN SELECT value INTO v_meeting_days FROM settings WHERE key='s89_meeting_day_by_week' LIMIT 1; END IF;
 SELECT value INTO v_meeting_schedule FROM app_settings WHERE key='congregation_meeting_schedule' LIMIT 1;
 RETURN jsonb_build_object('authorized',true,'publisher_id',v_pub_id,'publisher_name',v_pub_data->>'name',
  'availability',COALESCE(v_pub_data->'availability','{}'::jsonb),
  'meeting_day_by_week',COALESCE(v_meeting_days,'{}'::jsonb),'meeting_schedule',COALESCE(v_meeting_schedule,'null'::jsonb));
END $$;
-- END COMPONENT 20261230165300_privacy_availability_map.sql

-- BEGIN COMPONENT 20261230165400_privacy_settings_default_scope.sql
-- Anonymous sees only minimum meeting/auth bootstrap config; all future keys default to admin.
-- Public-facing link config is intended for app routing. Never allow anonymous mutations.
CREATE OR REPLACE FUNCTION public.rvm_privacy_setting_allowed(p_key text,p_write boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_catalog AS $$
 SELECT CASE
 WHEN p_key IN ('automation_bot_token','zapi_instance_id','zapi_instance_token','zapi_client_token') THEN false
 WHEN p_key IN ('availability_tokens','publisher_form_tokens','admin_seed_emails') THEN public.is_admin()
 WHEN p_key ~* '(secret|password|credential|private_?key|service_?role|access_?key|(^|_)api_?key($|_)|(^|_)token(s)?($|_))' THEN false
 WHEN public.is_admin() THEN true
 WHEN NOT p_write AND p_key IN ('auth_system_mode','congregation_meeting_schedule','congregation_timezone','s89_meeting_day_by_week','external_app_link_config') THEN true
 WHEN p_key='activeTab' THEN public.rvm_actor_verified()
 WHEN NOT p_write AND p_key IN ('week_published','engine_config') THEN public.rvm_actor_verified()
 WHEN p_key IN ('manual_selections_v1','historyResolutions','rotation_indices_v7','rotation_indices_v9','rotation_queues_v8',
 's140_snapshots','week_published','weekend_history','engine_config','pending_auto_import','pending_auto_generate',
 'hg_av_schedule','s89_meeting_day_by_week','workbook_monthly_import','congregation_meeting_schedule') THEN public.rvm_privacy_human_editor()
 WHEN NOT p_write AND p_key IN ('zapi_group_id','zapi_automation_active','congregation_roles','admin_phones','alert_notifications_active',
 'bidirectional_sync_config','local_sync_console_url') THEN public.rvm_privacy_human_editor()
 ELSE false END;
$$;
REVOKE ALL ON FUNCTION public.rvm_privacy_setting_allowed(text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rvm_privacy_setting_allowed(text,boolean) TO anon,authenticated,service_role;
CREATE POLICY privacy_settings_default_read_app ON public.app_settings AS RESTRICTIVE FOR SELECT TO anon,authenticated USING(public.rvm_privacy_setting_allowed(key,false));
CREATE POLICY privacy_settings_default_insert_app ON public.app_settings AS RESTRICTIVE FOR INSERT TO anon,authenticated WITH CHECK(public.rvm_privacy_setting_allowed(key,true));
CREATE POLICY privacy_settings_default_update_app ON public.app_settings AS RESTRICTIVE FOR UPDATE TO anon,authenticated USING(public.rvm_privacy_setting_allowed(key,true)) WITH CHECK(public.rvm_privacy_setting_allowed(key,true));
CREATE POLICY privacy_settings_default_delete_app ON public.app_settings AS RESTRICTIVE FOR DELETE TO anon,authenticated USING(public.rvm_privacy_setting_allowed(key,true));
CREATE POLICY privacy_settings_default_read_legacy ON public.settings AS RESTRICTIVE FOR SELECT TO anon,authenticated USING(public.rvm_privacy_setting_allowed(key,false));
CREATE POLICY privacy_settings_default_insert_legacy ON public.settings AS RESTRICTIVE FOR INSERT TO anon,authenticated WITH CHECK(public.rvm_privacy_setting_allowed(key,true));
CREATE POLICY privacy_settings_default_update_legacy ON public.settings AS RESTRICTIVE FOR UPDATE TO anon,authenticated USING(public.rvm_privacy_setting_allowed(key,true)) WITH CHECK(public.rvm_privacy_setting_allowed(key,true));
CREATE POLICY privacy_settings_default_delete_legacy ON public.settings AS RESTRICTIVE FOR DELETE TO anon,authenticated USING(public.rvm_privacy_setting_allowed(key,true));

-- Write-only admin command: the Edge Function consumes credentials as service_role.
CREATE OR REPLACE FUNCTION public.rvm_store_zapi_credentials(p_instance_id text,p_instance_token text,p_client_token text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF coalesce(length(trim(p_instance_id)),0)=0 OR coalesce(length(trim(p_instance_token)),0)=0
 OR coalesce(length(trim(p_client_token)),0)=0 THEN RAISE EXCEPTION 'missing credential'; END IF;
 INSERT INTO app_settings(key,value) VALUES('zapi_instance_id',to_jsonb(trim(p_instance_id))),
 ('zapi_instance_token',to_jsonb(trim(p_instance_token))),('zapi_client_token',to_jsonb(trim(p_client_token)))
 ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now();
END $$;
REVOKE ALL ON FUNCTION public.rvm_store_zapi_credentials(text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rvm_store_zapi_credentials(text,text,text) TO authenticated;
-- END COMPONENT 20261230165400_privacy_settings_default_scope.sql

-- BEGIN COMPONENT 20261230165500_privacy_remaining_tables.sql
-- BENCH CANDIDATE ONLY: clearly unsafe tables with no unverified browser caller.
-- Actual services: cron/worker use service_role; historical_imports/scheduled_assignments
-- have no runtime frontend calls; availability raw history HG uses server service role;
-- editor hook reads notifications; backup history is Admin backup service.

CREATE POLICY privacy_remaining_whatsapp_read ON public.whatsapp_queue AS RESTRICTIVE FOR SELECT TO anon,authenticated
 USING (auth.uid() IS NOT NULL AND public.is_admin());
CREATE POLICY privacy_remaining_whatsapp_insert ON public.whatsapp_queue AS RESTRICTIVE FOR INSERT TO anon,authenticated WITH CHECK (false);
CREATE POLICY privacy_remaining_whatsapp_update ON public.whatsapp_queue AS RESTRICTIVE FOR UPDATE TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY privacy_remaining_whatsapp_delete ON public.whatsapp_queue AS RESTRICTIVE FOR DELETE TO anon,authenticated USING (false);
CREATE POLICY privacy_remaining_import_scope ON public.historical_imports AS RESTRICTIVE FOR ALL TO anon,authenticated
 USING (auth.uid() IS NOT NULL AND public.is_admin()) WITH CHECK (auth.uid() IS NOT NULL AND public.is_admin());
CREATE POLICY privacy_remaining_scheduled_scope ON public.scheduled_assignments AS RESTRICTIVE FOR ALL TO anon,authenticated
 USING (auth.uid() IS NOT NULL AND public.is_admin()) WITH CHECK (auth.uid() IS NOT NULL AND public.is_admin());
CREATE POLICY privacy_remaining_availability_history_read ON public.availability_history AS RESTRICTIVE FOR SELECT TO anon,authenticated
 USING (auth.uid() IS NOT NULL AND public.is_admin());
-- Authoritative history via existing SECURITY DEFINER or trusted service only.
CREATE POLICY privacy_remaining_availability_history_insert ON public.availability_history AS RESTRICTIVE FOR INSERT TO anon,authenticated WITH CHECK (false);
CREATE POLICY privacy_remaining_availability_history_update ON public.availability_history AS RESTRICTIVE FOR UPDATE TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY privacy_remaining_availability_history_delete ON public.availability_history AS RESTRICTIVE FOR DELETE TO anon,authenticated USING (false);
CREATE POLICY privacy_remaining_availability_notification_scope ON public.availability_change_notifications AS RESTRICTIVE FOR ALL TO anon,authenticated
 USING (auth.uid() IS NOT NULL AND public.rvm_privacy_human_editor())
 WITH CHECK (auth.uid() IS NOT NULL AND public.rvm_privacy_human_editor());
CREATE POLICY privacy_remaining_backup_scope ON public.backup_history AS RESTRICTIVE FOR ALL TO anon,authenticated
 USING (auth.uid() IS NOT NULL AND public.is_admin()) WITH CHECK (auth.uid() IS NOT NULL AND public.is_admin());

-- END COMPONENT 20261230165500_privacy_remaining_tables.sql

-- BEGIN COMPONENT 20261230165600_privacy_worker_curator_tables.sql
-- BENCH CANDIDATE ONLY, DEFERRED: do NOT release before moving worker/s38 writes to trusted service.
-- Daily headless AutomationWorker uses anonymous browser portal token, direct automation_bot_log,
-- imports workbook_batches. s38-sync-bot.ts directly uses anon key to insert curator_profiles.
-- These usage paths must migrate to server-side trusted credential, not broaden RLS for exposed tokens.

CREATE POLICY privacy_remaining_bot_log_scope ON public.automation_bot_log AS RESTRICTIVE FOR ALL TO anon,authenticated
 USING (auth.uid() IS NOT NULL AND public.rvm_privacy_human_editor())
 WITH CHECK (auth.uid() IS NOT NULL AND public.rvm_privacy_human_editor());
CREATE POLICY privacy_remaining_batch_scope ON public.workbook_batches AS RESTRICTIVE FOR ALL TO anon,authenticated
 USING (auth.uid() IS NOT NULL AND public.rvm_privacy_human_editor())
 WITH CHECK (auth.uid() IS NOT NULL AND public.rvm_privacy_human_editor());
CREATE POLICY privacy_remaining_curator_profile_scope ON public.curator_profiles AS RESTRICTIVE FOR ALL TO anon,authenticated
 USING (auth.uid() IS NOT NULL AND public.rvm_privacy_human_editor())
 WITH CHECK (auth.uid() IS NOT NULL AND public.rvm_privacy_human_editor());
CREATE POLICY privacy_remaining_curator_batch_scope ON public.curator_batch_insights AS RESTRICTIVE FOR ALL TO anon,authenticated
 USING (auth.uid() IS NOT NULL AND public.rvm_privacy_human_editor())
 WITH CHECK (auth.uid() IS NOT NULL AND public.rvm_privacy_human_editor());

-- END COMPONENT 20261230165600_privacy_worker_curator_tables.sql

-- BEGIN COMPONENT 20261230165700_privacy_critical_rpc_acl.sql
-- Critical SQL/Push containment, part of the integrated candidate. No table data changes.
DO $$
BEGIN
 IF md5(pg_get_functiondef('public.exec_sql(text)'::regprocedure)) IS DISTINCT FROM '366c3ad7b9f5de2f1869c370c3bb741d'
 OR md5(pg_get_functiondef('public.get_pending_push_events()'::regprocedure)) IS DISTINCT FROM 'fc88cace27052b3d65f60cc1944deda0'
 OR md5(pg_get_functiondef('public.get_pending_push_alerts()'::regprocedure)) IS DISTINCT FROM '22be56c61b01fa13b03bf010c6ae7854'
 OR md5(pg_get_functiondef('public.reset_push_dispatch_log(uuid)'::regprocedure)) IS DISTINCT FROM '3bf10c933d47b017f787a402acb5faa8'
 OR md5(pg_get_functiondef('public.confirmation_assignment_matches_publisher(text,text)'::regprocedure)) IS DISTINCT FROM 'df28bc6bfd0de6a74500c89130d91d81'
 THEN RAISE EXCEPTION 'Unexpected source fingerprint; review required'; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.exec_sql(text) FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.get_pending_push_events() FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.get_pending_push_alerts() FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.confirmation_assignment_matches_publisher(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.exec_sql(text),public.get_pending_push_events(),public.get_pending_push_alerts(),public.confirmation_assignment_matches_publisher(text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.reset_push_dispatch_log(p_zapi_log_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
BEGIN
 IF NOT public.rvm_is_trusted_db_caller() AND (auth.uid() IS NULL OR NOT public.is_admin()) THEN
  RAISE EXCEPTION 'Acesso negado. Apenas administradores podem resetar o log de Web Push.' USING ERRCODE='42501';
 END IF;
 DELETE FROM public.push_dispatch_log WHERE zapi_log_id=p_zapi_log_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.reset_push_dispatch_log(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.reset_push_dispatch_log(uuid) TO authenticated,service_role;
-- END COMPONENT 20261230165700_privacy_critical_rpc_acl.sql

-- BEGIN COMPONENT 20261230165800_privacy_events_directory.sql
-- Raw draft/internal event fields are not a public schedule.
CREATE OR REPLACE FUNCTION public.rvm_privacy_event_editor()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_catalog AS $$
 SELECT public.rvm_privacy_human_editor() OR (public.rvm_actor_verified() AND public.has_effective_capability('congregation.information_board'));
$$;
REVOKE ALL ON FUNCTION public.rvm_privacy_event_editor() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rvm_privacy_event_editor() TO anon,authenticated,service_role;
CREATE POLICY privacy_special_events_raw_scope ON public.special_events AS RESTRICTIVE FOR ALL TO anon,authenticated
 USING(public.rvm_privacy_event_editor()) WITH CHECK(public.rvm_privacy_event_editor());

-- Existing single-congregation deployment: ordinary verified members see only program fields.
-- Before adding another tenant, events must have an explicit congregation_id and scoped authorization.
CREATE OR REPLACE FUNCTION public.rvm_list_special_events(p_week text DEFAULT NULL,p_from text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_catalog AS $$
DECLARE v_full boolean; result jsonb;
BEGIN
 v_full:=public.rvm_is_trusted_db_caller() OR public.rvm_privacy_event_editor();
 IF NOT v_full AND NOT public.rvm_actor_verified() THEN RETURN '[]'::jsonb; END IF;
 SELECT COALESCE(jsonb_agg(CASE WHEN v_full THEN to_jsonb(e) ELSE
 jsonb_build_object('id',e.id,'week',e.week,'template_id',e.template_id,'theme',e.theme,'responsible',e.responsible,
 'duration',e.duration,'boletim_year',e.boletim_year,'boletim_number',e.boletim_number,'is_applied',e.is_applied,
 'override_action',e.override_action,'approval_status',e.approval_status,'published_at',e.published_at,
 'content',CASE WHEN e.approval_status='APPROVED' AND e.published_at IS NOT NULL THEN COALESCE(e.content,e.details->>'content') END)
 END ORDER BY e.week,e.created_at),'[]'::jsonb) INTO result
 FROM public.special_events e
 WHERE (p_week IS NULL OR e.week=p_week) AND (p_from IS NULL OR e.week>=p_from)
 AND (v_full OR (NOT e.is_template AND (e.is_applied OR (e.approval_status='APPROVED' AND e.published_at IS NOT NULL))));
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.rvm_list_special_events(text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rvm_list_special_events(text,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.rvm_privacy_congregation_scope(p_congregation uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_catalog AS $$
 SELECT public.is_admin() OR (public.rvm_actor_verified() AND EXISTS(
 SELECT 1 FROM public.profiles p JOIN public.publishers u ON u.id=p.publisher_id
 WHERE p.id=auth.uid() AND u.congregation_id=p_congregation));
$$;
REVOKE ALL ON FUNCTION public.rvm_privacy_congregation_scope(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rvm_privacy_congregation_scope(uuid) TO anon,authenticated,service_role;
CREATE POLICY privacy_congregation_directory_scope ON public.congregations AS RESTRICTIVE FOR SELECT TO anon,authenticated USING(public.rvm_privacy_congregation_scope(id));
CREATE POLICY privacy_field_groups_directory_scope ON public.field_groups AS RESTRICTIVE FOR SELECT TO anon,authenticated USING(public.rvm_privacy_congregation_scope(congregation_id));
-- END COMPONENT 20261230165800_privacy_events_directory.sql

-- BEGIN COMPONENT 20261230235000_retire_browser_automation_editor_token.sql
-- Apply only together with homologated private CI automation.
-- Do not restore this bypass on rollback: an old browser credential was exposed.
DO $$
BEGIN
 IF md5(pg_get_functiondef('public.is_editor()'::regprocedure)) IS DISTINCT FROM '58d506c94902d24925b3cf5d1146fb25'
 OR md5(pg_get_functiondef('public.verify_automation_bot_token(text)'::regprocedure)) IS DISTINCT FROM '33bdf6d28a0098133f63039be4785534'
 THEN RAISE EXCEPTION 'Unexpected authorization fingerprint'; END IF;
END $$;
CREATE OR REPLACE FUNCTION public.is_editor()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_catalog
AS $function$
DECLARE v_role text; v_pub_id text; v_funcao text;
BEGIN
  IF public.rvm_is_trusted_db_caller() THEN RETURN true; END IF;
  IF NOT public.rvm_actor_verified() THEN RETURN false; END IF;
  SELECT role,publisher_id INTO v_role,v_pub_id FROM public.profiles WHERE id=auth.uid();
  IF v_role='admin' THEN RETURN true; END IF;
  SELECT data->>'funcao' INTO v_funcao FROM public.publishers WHERE id=v_pub_id;
  RETURN coalesce(v_funcao,'') IN (
    'Superintendente da Reunião Vida e Ministério',
    'Ajudante do Superintendente da Reunião Vida e Ministério',
    'Coordenador do Corpo de Anciãos','Secretário','Superintendente de Serviço'
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.verify_automation_bot_token(text) FROM PUBLIC,anon,authenticated;

-- END COMPONENT 20261230235000_retire_browser_automation_editor_token.sql
