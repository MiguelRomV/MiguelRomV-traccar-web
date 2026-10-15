BEGIN;
ALTER TABLE tc_georoutes ADD COLUMN IF NOT EXISTS origin_geofence_id INT REFERENCES tc_geofences(id) ON DELETE SET NULL;
ALTER TABLE tc_georoutes ADD COLUMN IF NOT EXISTS dest_geofence_id INT REFERENCES tc_geofences(id) ON DELETE SET NULL;
ALTER TABLE tc_georoutes ADD COLUMN IF NOT EXISTS client_user_id INT;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='georoutes_client_tenant_fk') THEN
  ALTER TABLE tc_georoutes ADD CONSTRAINT georoutes_client_tenant_fk FOREIGN KEY(tenant_id,client_user_id) REFERENCES tc_tenant_members(tenant_id,user_id) ON DELETE SET NULL (client_user_id);
 END IF;
END $$;
ALTER TABLE tc_georoutes OWNER TO traccar;
ALTER TABLE tc_georoutes ENABLE ROW LEVEL SECURITY;
ALTER TABLE tc_georoutes FORCE ROW LEVEL SECURITY;
COMMIT;
