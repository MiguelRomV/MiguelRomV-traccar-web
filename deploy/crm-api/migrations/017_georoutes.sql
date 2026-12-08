BEGIN;
CREATE TABLE IF NOT EXISTS tc_georoutes (
 id SERIAL PRIMARY KEY,tenant_id INT NOT NULL REFERENCES tc_tenants(id) ON DELETE CASCADE,
 created_by INT REFERENCES tc_users(id) ON DELETE SET NULL,name TEXT NOT NULL,
 origin_lat DECIMAL(10,7) NOT NULL CHECK(origin_lat BETWEEN -90 AND 90),origin_lng DECIMAL(10,7) NOT NULL CHECK(origin_lng BETWEEN -180 AND 180),origin_label TEXT,
 destination_lat DECIMAL(10,7) NOT NULL CHECK(destination_lat BETWEEN -90 AND 90),destination_lng DECIMAL(10,7) NOT NULL CHECK(destination_lng BETWEEN -180 AND 180),destination_label TEXT,
 waypoints JSONB NOT NULL DEFAULT '[]',route_geometry JSONB NOT NULL,checkpoints JSONB NOT NULL DEFAULT '[]',
 expected_duration_min INT NOT NULL CHECK(expected_duration_min BETWEEN 1 AND 10080),tolerance_min INT NOT NULL DEFAULT 30 CHECK(tolerance_min BETWEEN 0 AND 1440),deviation_radius_m INT NOT NULL DEFAULT 200 CHECK(deviation_radius_m BETWEEN 10 AND 10000),
 schedule JSONB,active BOOLEAN NOT NULL DEFAULT true,revision INT NOT NULL DEFAULT 1,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(id,tenant_id)
);
CREATE INDEX IF NOT EXISTS idx_georoutes_tenant ON tc_georoutes(tenant_id) WHERE active;
CREATE TABLE IF NOT EXISTS tc_georoute_devices (
 route_id INT NOT NULL,device_id INT NOT NULL REFERENCES tc_devices(id) ON DELETE CASCADE,tenant_id INT NOT NULL,
 PRIMARY KEY(route_id,device_id),FOREIGN KEY(route_id,tenant_id) REFERENCES tc_georoutes(id,tenant_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS tc_georoute_events (
 id BIGSERIAL PRIMARY KEY,route_id INT NOT NULL,device_id INT REFERENCES tc_devices(id) ON DELETE SET NULL,tenant_id INT NOT NULL,
 event_type TEXT NOT NULL CHECK(event_type IN('started','deviated','checkpoint_hit','checkpoint_missed','arrived','late','timeout','resumed')),
 latitude DECIMAL(10,7),longitude DECIMAL(10,7),occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),metadata JSONB NOT NULL DEFAULT '{}',
 FOREIGN KEY(route_id,tenant_id) REFERENCES tc_georoutes(id,tenant_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_georoute_events ON tc_georoute_events(route_id,device_id,occurred_at DESC);
CREATE TABLE IF NOT EXISTS tc_georoute_runs (
 route_id INT NOT NULL,device_id INT NOT NULL REFERENCES tc_devices(id) ON DELETE CASCADE,tenant_id INT NOT NULL,window_key TEXT NOT NULL,
 state JSONB NOT NULL DEFAULT '{}',updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),PRIMARY KEY(route_id,device_id,window_key),
 FOREIGN KEY(route_id,tenant_id) REFERENCES tc_georoutes(id,tenant_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS tc_georoute_delivery (
 event_id BIGINT PRIMARY KEY REFERENCES tc_georoute_events(id) ON DELETE CASCADE,tenant_id INT NOT NULL REFERENCES tc_tenants(id),
 channels JSONB NOT NULL DEFAULT '{}',attempts INT NOT NULL DEFAULT 0,next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_georoute_delivery_pending ON tc_georoute_delivery(next_attempt_at) WHERE attempts<12;
DO $$ DECLARE tab TEXT; BEGIN
 FOREACH tab IN ARRAY ARRAY['tc_georoutes','tc_georoute_devices','tc_georoute_events','tc_georoute_runs','tc_georoute_delivery'] LOOP
  EXECUTE format('ALTER TABLE %I OWNER TO traccar',tab);
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tab);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',tab);
  EXECUTE format('DROP POLICY IF EXISTS georoute_scope ON %I',tab);
  EXECUTE format('CREATE POLICY georoute_scope ON %I USING(current_setting(''app.is_super_admin'',true)=''true'' OR tenant_id=NULLIF(current_setting(''app.tenant_id'',true),'''')::int) WITH CHECK(current_setting(''app.is_super_admin'',true)=''true'' OR tenant_id=NULLIF(current_setting(''app.tenant_id'',true),'''')::int)',tab);
 END LOOP;
END $$;
ALTER SEQUENCE tc_georoutes_id_seq OWNER TO traccar;
ALTER SEQUENCE tc_georoute_events_id_seq OWNER TO traccar;
COMMIT;
