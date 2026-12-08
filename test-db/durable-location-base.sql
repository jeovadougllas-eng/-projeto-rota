ALTER TABLE public.clients ADD COLUMN latitude double precision,ADD COLUMN longitude double precision,ADD COLUMN created_at timestamptz DEFAULT now();
INSERT INTO cron.job(jobname) VALUES('rotamapa-google-cache-expiry');
CREATE FUNCTION rotamapa_private.google_clean(value jsonb,cutoff timestamptz DEFAULT now()) RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT value$$;
UPDATE public.clients SET data='{"id":"old","name":"Cliente preservado","lat":-5.8,"lon":-35.2,"locationVerification":"automatic_housenumber","locationSource":"google_places","googleDerived":true,"googleExpiresAt":"2020-01-01T00:00:00Z","locationMatchedAt":"2019-12-01T00:00:00Z","notes":"Preservar"}',latitude=-5.8,longitude=-35.2;
