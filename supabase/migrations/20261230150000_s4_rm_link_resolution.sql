-- S-4: provisionamento transacional singular, sem backfill de dados.
-- Rollback: restaurar exclusivamente a definição anterior (md5 abaixo) e reverter
-- o cliente HG-Sync antes de remover a função auxiliar; autorização separada.
DO $guard$
BEGIN
    IF md5(pg_get_functiondef('public.secretariat_submit_s4_report(text,smallint,smallint,boolean,numeric,smallint,boolean,text)'::regprocedure))
       IS DISTINCT FROM 'eb87580ecb06788ec308b1947ee8c2ec' THEN
        RAISE EXCEPTION 'S4: definicao de origem divergente; interromper migracao';
    END IF;
    IF to_regprocedure('public.secretariat_resolve_s4_rm_publisher(text,boolean,boolean)') IS NOT NULL THEN
        RAISE EXCEPTION 'S4: resolvedor preexistente; interromper migracao';
    END IF;
END
$guard$;

-- Somente o proprietário do RPC S4 e o serviço confiável podem resolver/provisionar RM.
-- Não substitui identidade/2FA nem concede capacidade a um usuário.
CREATE FUNCTION public.secretariat_resolve_s4_rm_publisher(
    p_publisher_id text,
    p_is_regular_pioneer boolean DEFAULT false,
    p_is_special_pioneer boolean DEFAULT false
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog, public, rm
AS $function$
DECLARE
    v_cong uuid;
    v_group uuid;
    v_name text;
    v_gender text;
    v_funcao text;
    v_norm text;
    v_links integer;
    v_linked integer;
    v_external text;
    v_legacy_count integer;
    v_legacy_valid integer;
    v_legacy uuid;
    v_candidate_count integer;
    v_rm_id uuid;
    v_exact boolean;
BEGIN
    IF nullif(trim(p_publisher_id), '') IS NULL OR
       (coalesce(p_is_regular_pioneer,false) AND coalesce(p_is_special_pioneer,false)) THEN
        RAISE EXCEPTION 'S4: parametros de resolucao invalidos.' USING ERRCODE='22023';
    END IF;

    -- Serializa os dois caminhos (UI/RPC e HG-Sync) pelo mesmo publicador.
    PERFORM pg_advisory_xact_lock(hashtextextended('rvm.s4.rm.publisher:' || p_publisher_id,0));
    SELECT congregation_id,field_group_id,data->>'name',data->>'gender',data->>'funcao'
      INTO v_cong,v_group,v_name,v_gender,v_funcao
      FROM public.publishers WHERE id=p_publisher_id;
    v_norm := public.normalize_identity_text(v_name);
    IF v_cong IS NULL OR nullif(v_norm,'') IS NULL THEN
        RAISE EXCEPTION 'S4: publicador inexistente ou sem identidade congregacional.' USING ERRCODE='P0002';
    END IF;

    SELECT count(*),count(*) FILTER (WHERE status='linked'),min(external_id)
      INTO v_links,v_linked,v_external
      FROM public.external_identities
      WHERE entity_type='publisher' AND provider='rm_legacy' AND entity_id=p_publisher_id;
    IF v_links>1 OR v_linked<>v_links THEN
        RAISE EXCEPTION 'S4: vinculo RM ambiguo ou inativo; conferir identidade antes de lancar.' USING ERRCODE='23514';
    END IF;

    SELECT count(*),count(*) FILTER(WHERE match_status IN ('auto','admin-confirmed')),
           min(rm_publisher_id::text)::uuid
      INTO v_legacy_count,v_legacy_valid,v_legacy
      FROM rm.publisher_sync_map WHERE rvm_publisher_id=p_publisher_id;
    IF v_legacy_count>1 OR v_legacy_valid<>v_legacy_count OR
       (v_links=1 AND v_legacy_count=1 AND v_external<>v_legacy::text) THEN
        RAISE EXCEPTION 'S4: mapeamentos RM divergentes; conferir identidade.' USING ERRCODE='23514';
    END IF;

    IF v_links=1 THEN
        SELECT id INTO v_rm_id FROM rm.publishers
         WHERE id::text=v_external AND congregation_id=v_cong;
        IF v_rm_id IS NULL THEN
            RAISE EXCEPTION 'S4: destino RM inexistente ou de outra congregacao.' USING ERRCODE='23514';
        END IF;
    ELSIF v_legacy_count=1 THEN
        SELECT id INTO v_rm_id FROM rm.publishers WHERE id=v_legacy AND congregation_id=v_cong;
        IF v_rm_id IS NULL THEN
            RAISE EXCEPTION 'S4: destino legado RM inexistente ou de outra congregacao.' USING ERRCODE='23514';
        END IF;
    ELSE
        -- Mantem o fallback historico de nome exato somente quando inequivoco;
        -- normalizacao detecta variantes para impedir a criacao de duplicata.
        PERFORM pg_advisory_xact_lock(hashtextextended('rvm.s4.rm.name:'||v_cong::text||':'||v_norm,0));
        IF (SELECT count(*) FROM public.publishers p
             WHERE p.congregation_id=v_cong AND public.normalize_identity_text(p.data->>'name')=v_norm)>1 THEN
            RAISE EXCEPTION 'S4: homonimos no cadastro; conferir vinculo RM.' USING ERRCODE='23514';
        END IF;
        SELECT count(*),min(id::text)::uuid,
               coalesce(bool_and(lower(trim(name))=lower(trim(v_name))),false)
          INTO v_candidate_count,v_rm_id,v_exact
          FROM rm.publishers WHERE congregation_id=v_cong AND public.normalize_identity_text(name)=v_norm;
        IF v_candidate_count>1 OR (v_candidate_count=1 AND NOT v_exact) THEN
            RAISE EXCEPTION 'S4: correspondencia nominal RM inconclusiva; conferir vinculo.' USING ERRCODE='23514';
        END IF;

        IF v_candidate_count=0 THEN
            -- As duas insercoes pertencem a mesma transacao. Se o vinculo falhar,
            -- a criacao RM tambem e desfeita, sem orfaos.
            INSERT INTO rm.publishers(congregation_id,current_group_id,name,funcao,gender,is_congregated,is_regular_pioneer,is_special_pioneer)
            VALUES(v_cong,v_group,v_name,coalesce(v_funcao,'Publicador'),
                   CASE WHEN v_gender='sister' THEN 'F' ELSE 'M' END,true,
                   coalesce(p_is_regular_pioneer,false),coalesce(p_is_special_pioneer,false))
            RETURNING id INTO v_rm_id;
            INSERT INTO public.external_identities(congregation_id,entity_type,entity_id,provider,external_id,external_name,status)
            VALUES(v_cong,'publisher',p_publisher_id,'rm_legacy',v_rm_id::text,v_name,'linked');
        END IF;
    END IF;

    -- Nao adivinha o dono de um destino RM ja associado a outro publicador.
    IF EXISTS(SELECT 1 FROM public.external_identities
              WHERE entity_type='publisher' AND provider='rm_legacy' AND external_id=v_rm_id::text
                AND entity_id<>p_publisher_id)
       OR EXISTS(SELECT 1 FROM rm.publisher_sync_map
                 WHERE rm_publisher_id=v_rm_id AND rvm_publisher_id IS NOT NULL
                   AND rvm_publisher_id<>p_publisher_id) THEN
        RAISE EXCEPTION 'S4: destino RM associado a outro publicador.' USING ERRCODE='23514';
    END IF;
    RETURN v_rm_id;
END
$function$;

REVOKE ALL ON FUNCTION public.secretariat_resolve_s4_rm_publisher(text,boolean,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.secretariat_resolve_s4_rm_publisher(text,boolean,boolean) TO service_role;

-- Extrai somente a resolucao RM da funcao atual. Mantem guardas 2FA/DAV,
-- delegacoes, mes fechado, regras de horas, upsert e retorno ja homologados.
DO $patch$
DECLARE
    v_def text := pg_get_functiondef('public.secretariat_submit_s4_report(text,smallint,smallint,boolean,numeric,smallint,boolean,text)'::regprocedure);
    v_start integer;
    v_end integer;
    v_new text;
BEGIN
    IF md5(v_def) IS DISTINCT FROM 'eb87580ecb06788ec308b1947ee8c2ec' THEN
        RAISE EXCEPTION 'S4: definicao alterada antes do patch.';
    END IF;
    v_start:=strpos(v_def,'    -- Resolve ou provisiona vínculo rm.publishers');
    v_end:=strpos(v_def,'    SELECT coalesce(is_regular_pioneer, false), coalesce(is_special_pioneer, false)');
    IF v_start=0 OR v_end<=v_start OR
       strpos(substring(v_def from v_start for v_end-v_start),'v_rm_pub_id::text, v_pub_name, ''active''')=0 THEN
        RAISE EXCEPTION 'S4: fronteira de substituicao nao encontrada.';
    END IF;
    v_new := substring(v_def from 1 for v_start-1) ||
        E'    -- Resolucao RM atomica compartilhada com HG-Sync.\n    v_rm_pub_id := public.secretariat_resolve_s4_rm_publisher(p_publisher_id);\n\n' ||
        substring(v_def from v_end);
    EXECUTE v_new;
    IF pg_get_functiondef('public.secretariat_submit_s4_report(text,smallint,smallint,boolean,numeric,smallint,boolean,text)'::regprocedure)
       NOT LIKE '%rvm_actor_verified()%' THEN
        RAISE EXCEPTION 'S4: guarda de identidade ausente.';
    END IF;
END
$patch$;
