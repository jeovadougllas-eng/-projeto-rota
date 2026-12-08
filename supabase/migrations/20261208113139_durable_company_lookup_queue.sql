-- Durable public-CNPJ results. Never updates clients or their coordinates.
BEGIN;
CREATE TABLE rotamapa_private.company_jobs(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 portfolio_id uuid NOT NULL, state text NOT NULL DEFAULT 'running' CHECK(state IN ('running','paused','completed','cancelled')),
 created_at timestamptz NOT NULL DEFAULT now(), dispatched_at timestamptz, completed_at timestamptz
);
CREATE INDEX company_jobs_owner ON rotamapa_private.company_jobs(user_id,portfolio_id,created_at DESC);
CREATE UNIQUE INDEX company_jobs_one_active ON rotamapa_private.company_jobs(user_id,portfolio_id) WHERE state IN ('running','paused');
CREATE TABLE rotamapa_private.company_tasks(
 job_id uuid NOT NULL REFERENCES rotamapa_private.company_jobs(id) ON DELETE CASCADE,cnpj text NOT NULL CHECK(cnpj ~ '^[0-9]{14}$'),
 targets jsonb NOT NULL CHECK(jsonb_typeof(targets)='array'),state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','inflight','done','failed','cancelled')),
 attempts integer NOT NULL DEFAULT 0, next_at timestamptz NOT NULL DEFAULT now(),request_id bigint,sent_at timestamptz,
 result jsonb,checked_at timestamptz,error text, PRIMARY KEY(job_id,cnpj)
);
CREATE INDEX company_tasks_due ON rotamapa_private.company_tasks(next_at,job_id) WHERE state='queued';
CREATE INDEX company_tasks_flight ON rotamapa_private.company_tasks(cnpj) WHERE state='inflight';
CREATE TABLE rotamapa_private.company_cache(cnpj text PRIMARY KEY,result jsonb NOT NULL,checked_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE rotamapa_private.company_queue_control(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),cooldown timestamptz NOT NULL DEFAULT now(),day date NOT NULL DEFAULT current_date,requests integer NOT NULL DEFAULT 0,last_cleanup timestamptz NOT NULL DEFAULT now());
INSERT INTO rotamapa_private.company_queue_control(singleton) VALUES(true);
ALTER TABLE rotamapa_private.company_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE rotamapa_private.company_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE rotamapa_private.company_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE rotamapa_private.company_queue_control ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rotamapa_private.company_jobs,rotamapa_private.company_tasks,rotamapa_private.company_cache,rotamapa_private.company_queue_control FROM public,anon,authenticated;

CREATE FUNCTION rotamapa_private.company_cnpj_valid(v text) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE size integer;i integer;w integer;n integer;
BEGIN
 IF v IS NULL OR v !~ '^[0-9]{14}$' OR v ~ '^([0-9])\1{13}$' THEN RETURN false;END IF;
 FOR size IN 12..13 LOOP n:=0;w:=size-7;FOR i IN 1..size LOOP n:=n+substr(v,i,1)::integer*w;w:=w-1;IF w<2 THEN w:=9;END IF;END LOOP;
 IF substr(v,size+1,1)::integer<>(CASE WHEN n%11<2 THEN 0 ELSE 11-n%11 END) THEN RETURN false;END IF;END LOOP;RETURN true;
END;$$;
REVOKE ALL ON FUNCTION rotamapa_private.company_cnpj_valid(text) FROM public,anon,authenticated;

CREATE FUNCTION rotamapa_private.company_job(p_action text,p_portfolio uuid,p_items jsonb,p_after text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid:=auth.uid();j rotamapa_private.company_jobs%rowtype;inactive boolean;counts jsonb;batch jsonb;total integer;
BEGIN
 IF who IS NULL OR coalesce(auth.jwt()->>'is_anonymous','false')='true' THEN RAISE EXCEPTION 'Entre com uma conta cadastrada.' USING ERRCODE='42501';END IF;
 IF p_action IS NULL OR p_action NOT IN ('start','status','pause') OR p_portfolio IS NULL OR NOT EXISTS(SELECT 1 FROM public.rotamapa_portfolios WHERE user_id=who AND id=p_portfolio) THEN RAISE EXCEPTION 'Carteira indisponível nesta conta.' USING ERRCODE='42501';END IF;
 IF p_action IN ('start','pause') THEN PERFORM pg_advisory_xact_lock(2081208);END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(who::text||p_portfolio::text,208));
 SELECT EXISTS(SELECT 1 FROM rotamapa_private.portfolio_lifecycle WHERE user_id=who AND portfolio_id=p_portfolio) INTO inactive;
 SELECT * INTO j FROM rotamapa_private.company_jobs WHERE user_id=who AND portfolio_id=p_portfolio ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
 IF inactive THEN
  UPDATE rotamapa_private.company_jobs SET state='cancelled' WHERE user_id=who AND portfolio_id=p_portfolio AND state IN ('running','paused');
  RETURN jsonb_build_object('state','cancelled','message','Carteira arquivada ou excluída. Busca interrompida.','results','[]'::jsonb);
 END IF;
 IF p_action='start' THEN
  IF j.id IS NOT NULL AND j.state IN ('running','paused') THEN UPDATE rotamapa_private.company_jobs SET state='running' WHERE id=j.id;j.state:='running';
  ELSE
   IF p_items IS NULL OR jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items)<1 OR jsonb_array_length(p_items)>2000 OR octet_length(p_items::text)>524288 THEN RAISE EXCEPTION 'Selecione entre 1 e 2.000 clientes.';END IF;
   IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_items) x WHERE jsonb_typeof(x)<>'object' OR NOT rotamapa_private.company_cnpj_valid(x->>'cnpj') OR NOT EXISTS(SELECT 1 FROM public.clients c WHERE c.user_id=who AND c.portfolio_id=p_portfolio AND c.local_id=x->>'id' AND c.deleted_at IS NULL)) THEN RAISE EXCEPTION 'Sincronize os clientes desta carteira antes de iniciar a busca.';END IF;
   SELECT coalesce(sum((SELECT count(*) FROM rotamapa_private.company_tasks t WHERE t.job_id=q.id)),0) INTO total FROM rotamapa_private.company_jobs q WHERE q.user_id=who AND q.created_at>=date_trunc('day',now());
   IF total+jsonb_array_length(p_items)>4000 THEN RAISE EXCEPTION 'Limite diário de consultas da conta atingido. Retome amanhã.';END IF;
   INSERT INTO rotamapa_private.company_jobs(user_id,portfolio_id) VALUES(who,p_portfolio) RETURNING * INTO j;
   INSERT INTO rotamapa_private.company_tasks(job_id,cnpj,targets) SELECT j.id,x->>'cnpj',jsonb_agg(DISTINCT x->>'id') FROM jsonb_array_elements(p_items) x GROUP BY x->>'cnpj';
  END IF;
  PERFORM cron.alter_job(job_id:=(SELECT jobid FROM cron.job WHERE jobname='rotamapa-company-queue-v1'),active:=true);
 ELSIF p_action='pause' AND j.state='running' THEN UPDATE rotamapa_private.company_jobs SET state='paused' WHERE id=j.id;j.state:='paused';
 END IF;
 IF j.id IS NULL THEN RETURN jsonb_build_object('state','none','results','[]'::jsonb);END IF;
 SELECT jsonb_build_object('total',count(*),'done',count(*) FILTER(WHERE state='done'),'failed',count(*) FILTER(WHERE state='failed'),'remaining',count(*) FILTER(WHERE state IN ('queued','inflight'))) INTO counts FROM rotamapa_private.company_tasks WHERE job_id=j.id;
 SELECT coalesce(jsonb_agg(jsonb_build_object('cnpj',cnpj,'targets',targets,'data',result,'checkedAt',checked_at) ORDER BY cnpj),'[]'::jsonb) INTO batch FROM (SELECT * FROM rotamapa_private.company_tasks WHERE job_id=j.id AND state='done' AND cnpj>coalesce(p_after,'') ORDER BY cnpj LIMIT 50) t;
 RETURN jsonb_build_object('id',j.id,'state',j.state,'counts',counts,'results',batch,'cooldown',(SELECT cooldown FROM rotamapa_private.company_queue_control WHERE singleton));
END;$$;
REVOKE ALL ON FUNCTION rotamapa_private.company_job(text,uuid,jsonb,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION rotamapa_private.company_job(text,uuid,jsonb,text) TO authenticated;
CREATE FUNCTION public.rotamapa_company_job(p_action text,p_portfolio uuid,p_items jsonb DEFAULT '[]',p_after text DEFAULT '') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT rotamapa_private.company_job(p_action,p_portfolio,p_items,p_after)$$;
REVOKE ALL ON FUNCTION public.rotamapa_company_job(text,uuid,jsonb,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.rotamapa_company_job(text,uuid,jsonb,text) TO authenticated;

CREATE FUNCTION rotamapa_private.company_queue_tick() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r record;payload jsonb;clean jsonb;control rotamapa_private.company_queue_control%rowtype;slots integer;request bigint;failure text;
BEGIN
 IF NOT pg_try_advisory_xact_lock(2081208) THEN RETURN;END IF;
 SELECT * INTO control FROM rotamapa_private.company_queue_control WHERE singleton FOR UPDATE;
 IF control.day<>current_date THEN UPDATE rotamapa_private.company_queue_control SET day=current_date,requests=0 WHERE singleton;control.requests:=0;END IF;
 UPDATE rotamapa_private.company_jobs j SET state='cancelled' WHERE j.state IN ('running','paused') AND (EXISTS(SELECT 1 FROM rotamapa_private.portfolio_lifecycle l WHERE l.user_id=j.user_id AND l.portfolio_id=j.portfolio_id) OR NOT EXISTS(SELECT 1 FROM public.rotamapa_portfolios p WHERE p.user_id=j.user_id AND p.id=j.portfolio_id));
 UPDATE rotamapa_private.company_tasks t SET state='cancelled',result=NULL WHERE state IN ('queued','inflight') AND EXISTS(SELECT 1 FROM rotamapa_private.company_jobs j WHERE j.id=t.job_id AND j.state='cancelled');
 -- Collect durable results even if the initiating browser has disappeared or paused.
 FOR r IN SELECT t.*,h.status_code,h.content,h.content_type,h.error_msg FROM rotamapa_private.company_tasks t LEFT JOIN net._http_response h ON h.id=t.request_id WHERE t.state='inflight' AND (h.id IS NOT NULL OR t.sent_at<now()-interval '2 minutes') ORDER BY t.sent_at LIMIT 12 FOR UPDATE OF t SKIP LOCKED LOOP
  payload:=NULL;clean:=NULL;
  IF r.status_code=200 AND length(r.content)<=262144 AND r.content_type ILIKE '%json%' THEN
   BEGIN payload:=r.content::jsonb;EXCEPTION WHEN invalid_text_representation THEN payload:=NULL;END;
   IF payload->>'cnpj'=r.cnpj AND jsonb_typeof(payload->'razao_social')='string' AND length(btrim(payload->>'razao_social'))>0 THEN
    SELECT jsonb_object_agg(key,to_jsonb(left(value#>>'{}',500))) INTO clean FROM jsonb_each(payload) WHERE key IN ('cnpj','razao_social','nome_fantasia','descricao_tipo_de_logradouro','logradouro','numero','complemento','bairro','municipio','uf','cep','ddd_telefone_1','email','descricao_situacao_cadastral','data_inicio_atividade','cnae_fiscal_descricao','porte') AND jsonb_typeof(value) IN ('string','number');
   END IF;
  END IF;
  IF clean IS NOT NULL THEN
   INSERT INTO rotamapa_private.company_cache VALUES(r.cnpj,clean,now()) ON CONFLICT(cnpj) DO UPDATE SET result=excluded.result,checked_at=excluded.checked_at;
   UPDATE rotamapa_private.company_tasks SET state='done',result=clean,checked_at=now(),error=NULL,request_id=NULL WHERE job_id=r.job_id AND cnpj=r.cnpj;
  ELSE
   failure:=CASE WHEN r.status_code=404 THEN 'CNPJ não encontrado na fonte pública.' WHEN r.status_code IN (403,429) THEN 'Fonte pública limitada. Aguardando para retomar.' ELSE 'Consulta pública indisponível ou resposta incompatível.' END;
   IF r.status_code IN (403,429) THEN UPDATE rotamapa_private.company_queue_control SET cooldown=greatest(cooldown,now()+CASE WHEN r.status_code=403 THEN interval '15 minutes' ELSE interval '1 minute'*power(2,least(r.attempts,4)) END) WHERE singleton;END IF;
   UPDATE rotamapa_private.company_tasks SET state=CASE WHEN r.status_code=404 OR attempts>=4 THEN 'failed' ELSE 'queued' END,next_at=now()+interval '5 seconds'*power(2,least(attempts,4)),error=failure,request_id=NULL WHERE job_id=r.job_id AND cnpj=r.cnpj;
  END IF;
 END LOOP;
 -- Successful public results may be reused for 24 hours. No private client data enters this cache.
 UPDATE rotamapa_private.company_tasks t SET state='done',result=c.result,checked_at=c.checked_at,error=NULL FROM rotamapa_private.company_cache c,rotamapa_private.company_jobs j WHERE t.job_id=j.id AND j.state='running' AND t.state='queued' AND t.cnpj=c.cnpj AND c.checked_at>now()-interval '24 hours';
 UPDATE rotamapa_private.company_jobs j SET state='completed',completed_at=now() WHERE j.state='running' AND NOT EXISTS(SELECT 1 FROM rotamapa_private.company_tasks t WHERE t.job_id=j.id AND t.state IN ('queued','inflight'));
 SELECT 4-count(*) INTO slots FROM rotamapa_private.company_tasks WHERE state='inflight';
 SELECT * INTO control FROM rotamapa_private.company_queue_control WHERE singleton;
 IF control.cooldown<=now() AND control.requests<20000 AND slots>0 THEN
  FOR r IN SELECT t.job_id,t.cnpj FROM rotamapa_private.company_tasks t JOIN rotamapa_private.company_jobs j ON j.id=t.job_id WHERE t.state='queued' AND t.next_at<=now() AND j.state='running' AND NOT EXISTS(SELECT 1 FROM rotamapa_private.company_tasks other WHERE other.state='inflight' AND other.cnpj=t.cnpj) ORDER BY j.dispatched_at NULLS FIRST,t.next_at,t.cnpj LIMIT least(slots,20000-control.requests) FOR UPDATE OF t SKIP LOCKED LOOP
   -- Recheck within this tick to coalesce duplicate CNPJs in different jobs.
   IF EXISTS(SELECT 1 FROM rotamapa_private.company_tasks WHERE state='inflight' AND cnpj=r.cnpj) OR NOT EXISTS(SELECT 1 FROM rotamapa_private.company_jobs j WHERE j.id=r.job_id AND j.state='running' AND NOT EXISTS(SELECT 1 FROM rotamapa_private.portfolio_lifecycle l WHERE l.user_id=j.user_id AND l.portfolio_id=j.portfolio_id)) THEN CONTINUE;END IF;
   request:=net.http_get(url:='https://brasilapi.com.br/api/cnpj/v1/'||r.cnpj,headers:='{"Accept":"application/json"}'::jsonb,timeout_milliseconds:=12000);
   UPDATE rotamapa_private.company_tasks SET state='inflight',request_id=request,sent_at=now(),attempts=attempts+1 WHERE job_id=r.job_id AND cnpj=r.cnpj;
   UPDATE rotamapa_private.company_jobs SET dispatched_at=now() WHERE id=r.job_id;
   UPDATE rotamapa_private.company_queue_control SET requests=requests+1 WHERE singleton;
  END LOOP;
 END IF;
 IF control.requests>=20000 THEN UPDATE rotamapa_private.company_queue_control SET cooldown=greatest(cooldown,date_trunc('day',now())+interval '1 day') WHERE singleton;END IF;
 IF control.last_cleanup<now()-interval '1 hour' THEN
  DELETE FROM rotamapa_private.company_cache WHERE checked_at<now()-interval '2 days';
  DELETE FROM rotamapa_private.company_jobs WHERE state IN ('completed','cancelled') AND created_at<now()-interval '30 days';
  DELETE FROM cron.job_run_details WHERE jobid=(SELECT jobid FROM cron.job WHERE jobname='rotamapa-company-queue-v1') AND end_time<now()-interval '1 day';
  UPDATE rotamapa_private.company_queue_control SET last_cleanup=now() WHERE singleton;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM rotamapa_private.company_jobs WHERE state='running') AND NOT EXISTS(SELECT 1 FROM rotamapa_private.company_tasks WHERE state='inflight') THEN PERFORM cron.alter_job(job_id:=(SELECT jobid FROM cron.job WHERE jobname='rotamapa-company-queue-v1'),active:=false);END IF;
END;$$;
REVOKE ALL ON FUNCTION rotamapa_private.company_queue_tick() FROM public,anon,authenticated,service_role;
SELECT cron.schedule('rotamapa-company-queue-v1','2 seconds','SELECT rotamapa_private.company_queue_tick()');
SELECT cron.alter_job(job_id:=(SELECT jobid FROM cron.job WHERE jobname='rotamapa-company-queue-v1'),active:=false);
NOTIFY pgrst,'reload schema';
COMMIT;
