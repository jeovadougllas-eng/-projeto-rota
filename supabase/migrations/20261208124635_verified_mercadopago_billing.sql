-- Paid access is derived from verified charges, independently of existing grants.
BEGIN;
GRANT USAGE ON SCHEMA rotamapa_private TO service_role;
CREATE TABLE rotamapa_private.billing_orders(
 id uuid PRIMARY KEY,cap_hash text NOT NULL CHECK(cap_hash ~ '^[a-f0-9]{64}$'),
 email text NOT NULL CHECK(length(email) BETWEEN 3 AND 320),name text NOT NULL DEFAULT '',
 user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 slug text NOT NULL CHECK(slug IN ('executivo-mensal','executivo-anual','elite-mensal','elite-anual')),
 tier text NOT NULL CHECK(tier IN ('plus','pro')),cents integer NOT NULL CHECK(cents>0),months integer NOT NULL CHECK(months IN (1,12)),
 merchant text NOT NULL,plan_id text,provider_id text UNIQUE,checkout_url text,
 subscription_state text NOT NULL DEFAULT 'pending',last_checked_at timestamptz,created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX billing_orders_owner ON rotamapa_private.billing_orders(user_id,created_at DESC);
CREATE INDEX billing_orders_email ON rotamapa_private.billing_orders(email) WHERE user_id IS NULL;
CREATE TABLE rotamapa_private.billing_payments(
 id text PRIMARY KEY,order_id uuid NOT NULL REFERENCES rotamapa_private.billing_orders,
 status text NOT NULL CHECK(status IN ('approved','pending','rejected','refunded','charged_back','cancelled','in_process','in_mediation')),
 paid_at timestamptz NOT NULL,until_at timestamptz NOT NULL,provider_updated timestamptz NOT NULL
);
CREATE INDEX billing_payments_order ON rotamapa_private.billing_payments(order_id,until_at DESC);
CREATE TABLE rotamapa_private.billing_mail(order_id uuid PRIMARY KEY REFERENCES rotamapa_private.billing_orders,state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','sent')),updated_at timestamptz NOT NULL DEFAULT now(),next_at timestamptz NOT NULL DEFAULT now(),attempts integer NOT NULL DEFAULT 0);
CREATE TABLE rotamapa_private.billing_limits(bucket text PRIMARY KEY,used integer NOT NULL DEFAULT 1,expires_at timestamptz NOT NULL);
ALTER TABLE rotamapa_private.billing_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE rotamapa_private.billing_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE rotamapa_private.billing_mail ENABLE ROW LEVEL SECURITY;
ALTER TABLE rotamapa_private.billing_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rotamapa_private.billing_orders,rotamapa_private.billing_payments,rotamapa_private.billing_mail,rotamapa_private.billing_limits FROM public,anon,authenticated;
CREATE TABLE rotamapa_private.billing_rollout(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),started_at timestamptz NOT NULL DEFAULT now());
INSERT INTO rotamapa_private.billing_rollout(singleton) VALUES(true);
CREATE TABLE rotamapa_private.billing_worker(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),ticket_hash text,expires_at timestamptz);
INSERT INTO rotamapa_private.billing_worker(singleton) VALUES(true);
ALTER TABLE rotamapa_private.billing_rollout ENABLE ROW LEVEL SECURITY;
ALTER TABLE rotamapa_private.billing_worker ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rotamapa_private.billing_rollout,rotamapa_private.billing_worker FROM public,anon,authenticated;
CREATE FUNCTION rotamapa_private.billing_service(action text,d jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o rotamapa_private.billing_orders%rowtype;previous_payment rotamapa_private.billing_payments%rowtype;n integer;r jsonb;at_time timestamptz;updated timestamptz;
BEGIN
 IF coalesce(auth.jwt()->>'role','')<>'service_role' THEN RAISE EXCEPTION 'Server only' USING ERRCODE='42501';END IF;
 IF action='rate' THEN
  INSERT INTO rotamapa_private.billing_limits VALUES(d->>'bucket',1,(d->>'expires')::timestamptz) ON CONFLICT(bucket) DO UPDATE SET used=billing_limits.used+1 RETURNING used INTO n;
  DELETE FROM rotamapa_private.billing_limits WHERE expires_at<now();
  RETURN jsonb_build_object('allowed',n<=(d->>'limit')::integer);
 ELSIF action='worker_claim' THEN
  UPDATE rotamapa_private.billing_worker SET ticket_hash=NULL WHERE singleton AND ticket_hash=d->>'ticketHash' AND expires_at>now() RETURNING 1 INTO n;
  IF n IS NULL THEN RAISE EXCEPTION 'Invalid worker ticket' USING ERRCODE='42501';END IF;
  RETURN (SELECT coalesce(jsonb_agg(order_id),'[]'::jsonb) FROM (SELECT m.order_id FROM rotamapa_private.billing_mail m WHERE (m.state='pending' AND m.next_at<=now() OR m.state='sending' AND m.updated_at<now()-interval '2 minutes') AND EXISTS(SELECT 1 FROM rotamapa_private.billing_payments p WHERE p.order_id=m.order_id AND p.status='approved' AND p.until_at>now()) ORDER BY m.updated_at LIMIT 3) q);
 ELSIF action='create' THEN
  INSERT INTO rotamapa_private.billing_orders(id,cap_hash,email,name,slug,tier,cents,months,merchant,plan_id) VALUES((d->>'id')::uuid,d->>'capHash',lower(d->>'email'),left(d->>'name',150),d->>'slug',d->>'tier',(d->>'cents')::integer,(d->>'months')::integer,d->>'merchant',nullif(d->>'planId','')) RETURNING * INTO o;
  RETURN to_jsonb(o);
 ELSIF action='payment_order' THEN
  SELECT q.* INTO o FROM rotamapa_private.billing_orders q JOIN rotamapa_private.billing_payments p ON p.order_id=q.id WHERE p.id=d->>'paymentId';RETURN to_jsonb(o);
 END IF;
 SELECT * INTO o FROM rotamapa_private.billing_orders WHERE id=(d->>'id')::uuid FOR UPDATE;
 IF o.id IS NULL THEN IF action='get' THEN RETURN 'null'::jsonb;END IF;RAISE EXCEPTION 'Order not found';END IF;
 IF action='get' THEN RETURN to_jsonb(o);
 ELSIF action='reconcile_claim' THEN
  UPDATE rotamapa_private.billing_orders SET last_checked_at=now() WHERE id=o.id AND (last_checked_at IS NULL OR last_checked_at<now()-interval '30 seconds') RETURNING 1 INTO n;
  RETURN CASE WHEN n IS NOT NULL THEN to_jsonb(o) ELSE 'null'::jsonb END;
 ELSIF action='attach' THEN
  IF o.provider_id IS NOT NULL AND o.provider_id<>d->>'providerId' THEN RAISE EXCEPTION 'Provider binding conflict';END IF;
  UPDATE rotamapa_private.billing_orders SET provider_id=d->>'providerId',checkout_url=d->>'url' WHERE id=o.id;
 ELSIF action='subscription' THEN UPDATE rotamapa_private.billing_orders SET subscription_state=d->>'state' WHERE id=o.id;
 ELSIF action='payment' THEN
  IF (d->>'merchant') IS DISTINCT FROM o.merchant OR (d->>'currency') IS DISTINCT FROM 'BRL' OR (d->>'cents')::integer IS DISTINCT FROM o.cents THEN RAISE EXCEPTION 'Payment mismatch';END IF;
  at_time:=(d->>'paidAt')::timestamptz;updated:=(d->>'updatedAt')::timestamptz;
  IF at_time IS NULL OR updated IS NULL OR at_time>now()+interval '10 minutes' THEN RAISE EXCEPTION 'Invalid payment date';END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(d->>'paymentId',2081211));
  SELECT * INTO previous_payment FROM rotamapa_private.billing_payments WHERE id=d->>'paymentId' FOR UPDATE;
  IF previous_payment.id IS NOT NULL AND previous_payment.order_id<>o.id THEN RAISE EXCEPTION 'Payment already belongs to another order';END IF;
  IF previous_payment.id IS NOT NULL AND (previous_payment.provider_updated>updated OR previous_payment.status IN ('refunded','charged_back') AND d->>'status'='approved') THEN RETURN jsonb_build_object('ignored',true);END IF;
  INSERT INTO rotamapa_private.billing_payments VALUES(d->>'paymentId',o.id,d->>'status',at_time,at_time+make_interval(months=>o.months),updated)
  ON CONFLICT(id) DO UPDATE SET status=excluded.status,paid_at=excluded.paid_at,until_at=excluded.until_at,provider_updated=excluded.provider_updated;
  IF d->>'status'='approved' THEN PERFORM pg_advisory_xact_lock(2081210); INSERT INTO rotamapa_private.billing_mail(order_id) VALUES(o.id) ON CONFLICT DO NOTHING;PERFORM cron.alter_job(job_id:=(SELECT jobid FROM cron.job WHERE jobname='rotamapa-billing-mail-v1'),active:=true);END IF;
 ELSIF action='mail_claim' THEN
  UPDATE rotamapa_private.billing_mail SET state='sending',attempts=attempts+1,updated_at=now() WHERE order_id=o.id AND (state='pending' AND next_at<=now() OR state='sending' AND updated_at<now()-interval '2 minutes') AND EXISTS(SELECT 1 FROM rotamapa_private.billing_payments WHERE order_id=o.id AND status='approved' AND until_at>now()) RETURNING attempts INTO n;
  RETURN jsonb_build_object('send',n IS NOT NULL,'pending',EXISTS(SELECT 1 FROM rotamapa_private.billing_mail WHERE order_id=o.id AND state<>'sent'),'email',CASE WHEN n IS NOT NULL THEN o.email END,'name',CASE WHEN n IS NOT NULL THEN o.name END);
 ELSIF action='mail_resend' THEN
  UPDATE rotamapa_private.billing_mail SET state='pending',updated_at=now(),next_at=now() WHERE order_id=o.id AND state='sent' AND updated_at<now()-interval '1 minute';
 ELSIF action='mail_finish' THEN UPDATE rotamapa_private.billing_mail SET state=CASE WHEN (d->>'ok')::boolean THEN 'sent' ELSE 'pending' END,updated_at=now(),next_at=CASE WHEN (d->>'ok')::boolean THEN now() ELSE now()+interval '1 second'*least(21600,15*power(2,least(attempts,11))) END WHERE order_id=o.id;
 ELSIF action='status' THEN
  IF o.cap_hash IS DISTINCT FROM d->>'capHash' THEN RAISE EXCEPTION 'Order not found' USING ERRCODE='42501';END IF;
  SELECT jsonb_build_object('id',o.id,'slug',o.slug,'state',CASE WHEN max(until_at) FILTER(WHERE status='approved' AND paid_at<=now() AND until_at>now()) IS NOT NULL THEN 'approved' WHEN bool_or(status='approved') THEN 'expired' ELSE coalesce((array_agg(status ORDER BY provider_updated DESC))[1],'pending') END,'until',max(until_at) FILTER(WHERE status='approved'),'subscriptionState',o.subscription_state,'emailSent',EXISTS(SELECT 1 FROM rotamapa_private.billing_mail WHERE order_id=o.id AND state='sent')) INTO r FROM rotamapa_private.billing_payments WHERE order_id=o.id;
  RETURN r;
 ELSE RAISE EXCEPTION 'Unknown billing action';END IF;
 RETURN jsonb_build_object('ok',true);
END;$$;
REVOKE ALL ON FUNCTION rotamapa_private.billing_service(text,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION rotamapa_private.billing_service(text,jsonb) TO service_role;
CREATE FUNCTION public.rotamapa_billing_service(p_action text,p_data jsonb) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT rotamapa_private.billing_service(p_action,p_data)$$;
REVOKE ALL ON FUNCTION public.rotamapa_billing_service(text,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rotamapa_billing_service(text,jsonb) TO service_role;
CREATE FUNCTION rotamapa_private.billing_access() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid:=auth.uid();mail text;result jsonb;
BEGIN
 IF who IS NULL OR coalesce(auth.jwt()->>'is_anonymous','false')='true' THEN RAISE EXCEPTION 'Entre na sua conta.' USING ERRCODE='42501';END IF;
 SELECT lower(email) INTO mail FROM auth.users WHERE id=who AND email_confirmed_at IS NOT NULL;
 -- Never trust a payer email or editable JWT metadata to award access.
 IF mail IS NOT NULL THEN UPDATE rotamapa_private.billing_orders SET user_id=who WHERE user_id IS NULL AND email=mail;END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',o.id,'slug',o.slug,'subscriptionId',CASE WHEN months=1 THEN provider_id END,'subscriptionState',subscription_state,'createdAt',created_at,'until',(SELECT max(until_at) FROM rotamapa_private.billing_payments WHERE order_id=o.id AND status='approved'),'paymentState',(SELECT status FROM rotamapa_private.billing_payments WHERE order_id=o.id ORDER BY provider_updated DESC LIMIT 1),'active',EXISTS(SELECT 1 FROM rotamapa_private.billing_payments WHERE order_id=o.id AND status='approved' AND paid_at<=now() AND until_at>now())) ORDER BY created_at DESC),'[]'::jsonb) INTO result FROM (SELECT * FROM rotamapa_private.billing_orders WHERE user_id=who ORDER BY created_at DESC LIMIT 30)o;
 RETURN result;
END;$$;
REVOKE ALL ON FUNCTION rotamapa_private.billing_access() FROM public,anon;
GRANT EXECUTE ON FUNCTION rotamapa_private.billing_access() TO authenticated;
CREATE FUNCTION public.rotamapa_billing_access() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT rotamapa_private.billing_access()$$;
REVOKE ALL ON FUNCTION public.rotamapa_billing_access() FROM public,anon;
GRANT EXECUTE ON FUNCTION public.rotamapa_billing_access() TO authenticated;
CREATE OR REPLACE FUNCTION traxelo_private.portfolio_plan_access() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid:=auth.uid(); tier text; beta boolean; count_routes integer; count_portfolios integer;
 qa rotamapa_private.qa_accounts%rowtype; operator boolean; founder boolean:=false; pioneer boolean:=false; paid text; billing jsonb;
BEGIN
 IF who IS NULL OR coalesce(auth.jwt()->>'is_anonymous','false')='true' THEN
  RAISE EXCEPTION 'Entre na sua conta.' USING ERRCODE='42501';
 END IF;
 SELECT * INTO qa FROM rotamapa_private.qa_accounts WHERE user_id=who AND expires_at>now();
 SELECT plan INTO tier FROM public.traxelo_plan_grants WHERE user_id=who AND (expires_at IS NULL OR expires_at>now());
 billing:=rotamapa_private.billing_access();
 SELECT q.tier INTO paid FROM rotamapa_private.billing_orders q JOIN rotamapa_private.billing_payments p ON p.order_id=q.id WHERE q.user_id=who AND p.status='approved' AND p.paid_at<=now() AND p.until_at>now() ORDER BY CASE q.tier WHEN 'pro' THEN 2 ELSE 1 END DESC LIMIT 1;
 IF paid='pro' OR paid='plus' AND coalesce(tier,'free')='free' THEN tier:=paid;END IF;
 SELECT beta_pro AND EXISTS(SELECT 1 FROM auth.users u,rotamapa_private.billing_rollout r WHERE u.id=who AND u.created_at<r.started_at) INTO beta FROM public.traxelo_release_access WHERE singleton;
 tier:=coalesce(qa.plan,tier,CASE WHEN beta THEN 'pro' ELSE 'free' END);
 SELECT EXISTS(SELECT 1 FROM auth.users u JOIN public.traxelo_plan_grants g ON g.user_id=u.id
  WHERE u.id=who AND u.raw_app_meta_data->>'rotamapa_membership'='signature_founder'
  AND g.plan='pro' AND g.expires_at IS NULL) AND qa.user_id IS NULL INTO founder;
 SELECT EXISTS(SELECT 1 FROM rotamapa_private.insider_memberships WHERE user_id=who) AND qa.user_id IS NULL AND NOT founder INTO pioneer;
 IF pioneer THEN tier:='pro'; END IF;
 SELECT count(*) INTO count_routes FROM public.traxelo_workspace_items WHERE user_id=who AND kind='route' AND NOT deleted;
 SELECT count(*) INTO count_portfolios FROM public.rotamapa_portfolios p WHERE p.user_id=who AND NOT EXISTS(SELECT 1 FROM rotamapa_private.portfolio_lifecycle l WHERE l.user_id=p.user_id AND l.portfolio_id=p.id AND l.state='deleted');
 SELECT EXISTS(SELECT 1 FROM rotamapa_private.qa_operators WHERE user_id=who) INTO operator;
 RETURN jsonb_build_object('plan',tier,'signature',founder,'insider',pioneer,'paymentsEnabled',true,'billing',billing,
  'beta',coalesce(beta,false) AND paid IS NULL AND qa.user_id IS NULL AND NOT founder AND NOT pioneer,
  'routeLimit',CASE tier WHEN 'free' THEN 3 WHEN 'plus' THEN 20 ELSE NULL END,'routeCount',count_routes,
  'portfolioLimit',CASE tier WHEN 'free' THEN 1 WHEN 'plus' THEN 3 ELSE NULL END,'portfolioCount',count_portfolios,
  'qa',qa.user_id IS NOT NULL,'qaExpiresAt',qa.expires_at,'qaOperator',operator,'serverNow',now());
END;$$;
REVOKE ALL ON FUNCTION traxelo_private.portfolio_plan_access() FROM public,anon;
GRANT EXECUTE ON FUNCTION traxelo_private.portfolio_plan_access() TO authenticated;
CREATE FUNCTION rotamapa_private.billing_mail_tick() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE token text;
BEGIN
 IF NOT pg_try_advisory_xact_lock(2081210) THEN RETURN;END IF;
 IF NOT EXISTS(SELECT 1 FROM rotamapa_private.billing_mail m JOIN rotamapa_private.billing_payments p ON p.order_id=m.order_id WHERE m.state<>'sent' AND p.status='approved' AND p.until_at>now()) THEN
  PERFORM cron.alter_job(job_id:=(SELECT jobid FROM cron.job WHERE jobname='rotamapa-billing-mail-v1'),active:=false);RETURN;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM rotamapa_private.billing_mail WHERE state='pending' AND next_at<=now() OR state='sending' AND updated_at<now()-interval '2 minutes') THEN RETURN;END IF;
 IF EXISTS(SELECT 1 FROM rotamapa_private.billing_worker WHERE singleton AND ticket_hash IS NOT NULL AND expires_at>now()) THEN RETURN;END IF;
 token:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
 UPDATE rotamapa_private.billing_worker SET ticket_hash=encode(sha256(convert_to(token,'UTF8')),'hex'),expires_at=now()+interval '2 minutes' WHERE singleton;
 PERFORM net.http_post(url:='https://rotamapa.dougapps.com.br/api/billing-worker',body:=jsonb_build_object('ticket',token),headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=30000);
 DELETE FROM cron.job_run_details WHERE jobid=(SELECT jobid FROM cron.job WHERE jobname='rotamapa-billing-mail-v1') AND end_time<now()-interval '7 days';
END;$$;
REVOKE ALL ON FUNCTION rotamapa_private.billing_mail_tick() FROM public,anon,authenticated,service_role;
SELECT cron.schedule('rotamapa-billing-mail-v1','* * * * *','SELECT rotamapa_private.billing_mail_tick()');
SELECT cron.alter_job(job_id:=(SELECT jobid FROM cron.job WHERE jobname='rotamapa-billing-mail-v1'),active:=false);
NOTIFY pgrst,'reload schema';
COMMIT;
