#!/usr/bin/env bash
# Synthetic data, network-disabled disposable Postgres. net and cron are local stubs.
set -euo pipefail
cd "$(dirname "$0")/.."
docker_local() { env -u DOCKER_HOST -u DOCKER_CONTEXT -u DOCKER_TLS -u DOCKER_TLS_VERIFY -u DOCKER_CERT_PATH docker --host=unix:///var/run/docker.sock "$@"; }
container="rotamapa-durable-location-test-$$"
trap 'docker_local rm -fv "$container" >/dev/null 2>&1 || true' EXIT
docker_local run -d --name "$container" --network none --tmpfs /var/lib/postgresql/data:rw,size=256m -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16@sha256:f9a7b9ebf6f56201f949db745e47bc423c0f0f8294bafe991cc10bf74b029657 >/dev/null
for attempt in {1..30}; do
 if docker_local logs "$container" 2>&1 | grep -q 'init process complete' && docker_local exec "$container" pg_isready -U postgres >/dev/null 2>&1; then break; fi
 if ! docker_local inspect -f '{{.State.Running}}' "$container" | grep -q true; then docker_local logs "$container";exit 1;fi
 sleep 1
done
docker_local exec "$container" psql -U postgres -v ON_ERROR_STOP=1 -c 'CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;'
for file in test-db/portfolios-base.sql test-db/company-queue-base.sql test-db/durable-location-base.sql supabase/migrations/20261208215856_durable_confirmed_client_locations.sql supabase/migrations/20261208221518_location_snapshot_lifecycle.sql test-db/durable-locations.sql; do
 docker_local exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 < "$file"
done
