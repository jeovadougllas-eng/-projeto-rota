-- Preserve user-confirmed and address-validated business points independently of suggestion caches.
BEGIN;
SELECT cron.alter_job(job_id:=(SELECT jobid FROM cron.job WHERE jobname='rotamapa-google-cache-expiry'),active:=false);
CREATE TABLE rotamapa_private.location_repair_snapshots(
 client_id uuid NOT NULL,revision bigint NOT NULL,user_id uuid NOT NULL,portfolio_id uuid NOT NULL,
 data jsonb NOT NULL,latitude double precision,longitude double precision,captured_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(client_id,revision)
);
ALTER TABLE rotamapa_private.location_repair_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rotamapa_private.location_repair_snapshots FROM public,anon,authenticated,service_role;
INSERT INTO rotamapa_private.location_repair_snapshots(client_id,revision,user_id,portfolio_id,data,latitude,longitude)
 SELECT c.id,c.revision,c.user_id,c.portfolio_id,c.data,c.latitude,c.longitude FROM public.clients c
 WHERE c.deleted_at IS NULL AND coalesce(c.data->>'active','true')<>'false'
 AND NOT EXISTS(SELECT 1 FROM rotamapa_private.portfolio_lifecycle l WHERE l.user_id=c.user_id AND l.portfolio_id=c.portfolio_id)
 AND (c.data->>'locationVerification' IN ('manual_reviewed','automatic_housenumber') OR c.data ? 'googleExpiresAt');
CREATE FUNCTION rotamapa_private.location_is_confirmed(v jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE lat double precision;lon double precision;
BEGIN
 IF v->>'locationVerification' NOT IN ('manual_reviewed','automatic_housenumber') OR v->>'locationVerification' IS NULL THEN RETURN false;END IF;
 BEGIN lat:=(v->>'lat')::double precision;lon:=(v->>'lon')::double precision;EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN RETURN false;END;
 RETURN coalesce(lat BETWEEN -90 AND 90 AND lon BETWEEN -180 AND 180 AND NOT (lat=0 AND lon=0),false);
END;$$;
REVOKE ALL ON FUNCTION rotamapa_private.location_is_confirmed(jsonb) FROM public,anon,authenticated;
CREATE FUNCTION rotamapa_private.location_durable(v jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE result jsonb;entry record;
BEGIN
 IF v IS NULL THEN RETURN v;END IF;
 IF jsonb_typeof(v)='array' THEN SELECT coalesce(jsonb_agg(rotamapa_private.location_durable(value) ORDER BY n),'[]'::jsonb) INTO result FROM jsonb_array_elements(v) WITH ORDINALITY q(value,n);RETURN result;
 ELSIF jsonb_typeof(v)<>'object' THEN RETURN v;END IF;
 result:='{}';FOR entry IN SELECT key,value FROM jsonb_each(v) LOOP result:=result||jsonb_build_object(entry.key,rotamapa_private.location_durable(entry.value));END LOOP;
 IF rotamapa_private.location_is_confirmed(result) THEN
  IF result->>'locationSource' LIKE 'google%' AND NOT(result ? 'locationProvider') THEN result:=result||jsonb_build_object('locationProvider',result->>'locationSource');END IF;
  result:=(result-'googleDerived'-'googleExpiresAt')||jsonb_build_object('locationPersistenceVersion',1,'locationSource',CASE WHEN result->>'locationVerification'='manual_reviewed' THEN 'manual_confirmation' WHEN result->>'locationSource' LIKE 'google%' OR result->>'locationSource' IS NULL THEN 'verified_address' ELSE result->>'locationSource' END);
 END IF;RETURN result;
END;$$;
REVOKE ALL ON FUNCTION rotamapa_private.location_durable(jsonb) FROM public,anon,authenticated;
CREATE FUNCTION rotamapa_private.preserve_confirmed_location() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cleared timestamptz;saved timestamptz;k text;
BEGIN
 IF NEW.deleted_at IS NOT NULL OR coalesce(NEW.data->>'active','true')='false' THEN RETURN NEW;END IF;
 IF TG_OP='UPDATE' AND rotamapa_private.location_is_confirmed(OLD.data) AND NOT rotamapa_private.location_is_confirmed(NEW.data) AND (NEW.data->>'lat' IS NULL OR NEW.data->>'lon' IS NULL) THEN
  BEGIN cleared:=(NEW.data->>'locationClearedAt')::timestamptz;EXCEPTION WHEN others THEN cleared:=NULL;END;
  BEGIN saved:=coalesce(OLD.data->>'locationConfirmedAt',OLD.data->>'locationMatchedAt',OLD.created_at::text)::timestamptz;EXCEPTION WHEN others THEN saved:=OLD.created_at;END;
  IF cleared IS NULL OR cleared<=saved THEN
   FOREACH k IN ARRAY ARRAY['lat','lon','locationVerification','locationSource','locationConfirmedAt','locationMatchedAt','locationProvider','locationPersistenceVersion'] LOOP
    IF OLD.data ? k THEN NEW.data:=jsonb_set(NEW.data,ARRAY[k],OLD.data->k);END IF;
   END LOOP;
   NEW.latitude:=OLD.latitude;NEW.longitude:=OLD.longitude;
  ELSE NEW.latitude:=NULL;NEW.longitude:=NULL;END IF;
 END IF;
 NEW.data:=rotamapa_private.location_durable(NEW.data);
 IF rotamapa_private.location_is_confirmed(NEW.data) THEN NEW.latitude:=(NEW.data->>'lat')::double precision;NEW.longitude:=(NEW.data->>'lon')::double precision;END IF;
 RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION rotamapa_private.preserve_confirmed_location() FROM public,anon,authenticated;
CREATE TRIGGER aab_preserve_confirmed_location BEFORE INSERT OR UPDATE ON public.clients FOR EACH ROW EXECUTE FUNCTION rotamapa_private.preserve_confirmed_location();
-- Normalize only active records; preserve all business fields, identity, and current coordinates.
UPDATE public.clients c SET data=rotamapa_private.location_durable(c.data)
 WHERE c.deleted_at IS NULL AND coalesce(c.data->>'active','true')<>'false' AND rotamapa_private.location_is_confirmed(c.data)
 AND c.data IS DISTINCT FROM rotamapa_private.location_durable(c.data)
 AND NOT EXISTS(SELECT 1 FROM rotamapa_private.portfolio_lifecycle l WHERE l.user_id=c.user_id AND l.portfolio_id=c.portfolio_id);
CREATE OR REPLACE FUNCTION rotamapa_private.google_clean(value jsonb,cutoff timestamptz DEFAULT now()) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE result jsonb;entry record;expired boolean:=false;expiry timestamptz;
BEGIN
 IF value IS NULL THEN RETURN value;END IF;
 value:=rotamapa_private.location_durable(value);
 IF jsonb_typeof(value)='array' THEN SELECT coalesce(jsonb_agg(rotamapa_private.google_clean(v,cutoff) ORDER BY n),'[]'::jsonb) INTO result FROM jsonb_array_elements(value) WITH ORDINALITY x(v,n);RETURN result;
 ELSIF jsonb_typeof(value)<>'object' THEN RETURN value;END IF;
 result:='{}';FOR entry IN SELECT key,v FROM jsonb_each(value) x(key,v) LOOP result:=result||jsonb_build_object(entry.key,rotamapa_private.google_clean(entry.v,cutoff));END LOOP;
 IF value->>'googleDerived'='true' OR coalesce(value->>'locationVerification','')<>'manual_reviewed' AND coalesce(value->>'locationSource','')<>'manual_confirmation' AND (coalesce(value->>'locationSource',value->>'provider','') LIKE 'google%' OR value ? 'googleExpiresAt') THEN
  BEGIN expiry:=(value->>'googleExpiresAt')::timestamptz;EXCEPTION WHEN others THEN expiry:=NULL;END;
  expired:=expiry IS NULL OR expiry<=cutoff;
  IF expired THEN
   FOREACH entry.key IN ARRAY ARRAY['lat','lon','lng','latitude','longitude'] LOOP IF result ? entry.key THEN result:=jsonb_set(result,ARRAY[entry.key],'null');END IF;END LOOP;
   IF result ? 'locationVerification' THEN result:=jsonb_set(result,'{locationVerification}','"pending"');END IF;
  END IF;
 END IF;
 RETURN result;
END;$$;
REVOKE ALL ON FUNCTION rotamapa_private.google_clean(jsonb,timestamptz) FROM public,anon,authenticated;

-- Cleanup remains for unconfirmed provider suggestions only.
SELECT cron.alter_job(job_id:=(SELECT jobid FROM cron.job WHERE jobname='rotamapa-google-cache-expiry'),active:=true);
NOTIFY pgrst,'reload schema';
COMMIT;
