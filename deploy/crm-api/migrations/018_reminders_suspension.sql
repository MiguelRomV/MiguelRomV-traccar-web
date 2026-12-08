BEGIN;
CREATE TABLE IF NOT EXISTS tc_service_reminders (
 id BIGSERIAL PRIMARY KEY,
 user_id INT NOT NULL REFERENCES tc_users(id) ON DELETE CASCADE,
 tenant_id INT REFERENCES tc_tenants(id) ON DELETE CASCADE,
 reminder_type TEXT NOT NULL CHECK(reminder_type IN('3d','2d','1d','today','grace','suspended')),
 sent_on DATE NOT NULL DEFAULT (timezone('America/Mexico_City',now()))::date,
 sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),acknowledged_at TIMESTAMPTZ,
 UNIQUE(user_id,reminder_type,sent_on)
);
CREATE INDEX IF NOT EXISTS idx_reminders_user ON tc_service_reminders(user_id,sent_at DESC);
CREATE TABLE IF NOT EXISTS tc_service_delivery (
 id BIGSERIAL PRIMARY KEY,user_id INT NOT NULL REFERENCES tc_users(id) ON DELETE CASCADE,
 tenant_id INT NOT NULL REFERENCES tc_tenants(id) ON DELETE CASCADE,
 reminder_id BIGINT REFERENCES tc_service_reminders(id) ON DELETE CASCADE,
 event_type TEXT NOT NULL CHECK(event_type IN('reminder','suspended','reactivated')),
 event_key TEXT NOT NULL UNIQUE,payload JSONB NOT NULL DEFAULT '{}',
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','processing','pending_whatsapp','delivering','sent','failed','unknown')),
 channel TEXT,attempts INT NOT NULL DEFAULT 0,last_error TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),sent_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_service_delivery_pending ON tc_service_delivery(id) WHERE status='pending';
DO $$ DECLARE tab TEXT; BEGIN
 FOREACH tab IN ARRAY ARRAY['tc_service_reminders','tc_service_delivery'] LOOP
  EXECUTE format('ALTER TABLE %I OWNER TO traccar',tab);
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tab);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',tab);
  EXECUTE format('DROP POLICY IF EXISTS service_scope ON %I',tab);
  EXECUTE format('CREATE POLICY service_scope ON %I USING(current_setting(''app.is_super_admin'',true)=''true'' OR tenant_id=NULLIF(current_setting(''app.tenant_id'',true),'''')::int) WITH CHECK(current_setting(''app.is_super_admin'',true)=''true'' OR tenant_id=NULLIF(current_setting(''app.tenant_id'',true),'''')::int)',tab);
 END LOOP;
END $$;
ALTER SEQUENCE tc_service_reminders_id_seq OWNER TO traccar;
ALTER SEQUENCE tc_service_delivery_id_seq OWNER TO traccar;
-- Preserve the service due date while allowing native authentication during
-- grace and suspension. The BFF enforces service access, never GPS ingestion.
UPDATE tc_users u SET attributes=(COALESCE(NULLIF(u.attributes,''),'{}')::jsonb || jsonb_build_object('serviceBillingManaged',true,'serviceExpirationTime',COALESCE(COALESCE(NULLIF(u.attributes,''),'{}')::jsonb->'serviceExpirationTime',to_jsonb(to_char(u.expirationtime AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))))::text,expirationtime=NULL
WHERE u.expirationtime IS NOT NULL AND EXISTS(SELECT 1 FROM tc_tenant_members m WHERE m.user_id=u.id)
AND COALESCE(NULLIF(u.attributes,''),'{}')::jsonb->>'is_super_admin' IS DISTINCT FROM 'true';
COMMIT;
