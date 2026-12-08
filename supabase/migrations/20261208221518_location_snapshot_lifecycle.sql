-- Incident backups must disappear with an intentionally deleted client/wallet.
BEGIN;
ALTER TABLE rotamapa_private.location_repair_snapshots ADD CONSTRAINT location_snapshot_client_fk FOREIGN KEY(client_id) REFERENCES public.clients(id) ON DELETE CASCADE;
COMMIT;
