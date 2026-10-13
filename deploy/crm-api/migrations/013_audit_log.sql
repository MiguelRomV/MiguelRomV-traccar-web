BEGIN;
CREATE TABLE IF NOT EXISTS tc_audit_log (
 id BIGSERIAL PRIMARY KEY, action TEXT NOT NULL, entity_type TEXT NOT NULL,
 entity_id INT, from_tenant INT, to_tenant INT,
 performed_by INT REFERENCES tc_users(id), performed_at TIMESTAMPTZ DEFAULT NOW(), details JSONB NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON tc_audit_log(entity_type,entity_id,performed_at DESC);
ALTER TABLE tc_audit_log OWNER TO traccar;
ALTER SEQUENCE tc_audit_log_id_seq OWNER TO traccar;
ALTER TABLE tc_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE tc_audit_log FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON tc_audit_log;
CREATE POLICY tenant_isolation ON tc_audit_log USING (
 current_setting('app.is_super_admin',true)='true' OR
 from_tenant=NULLIF(current_setting('app.tenant_id',true),'')::int OR to_tenant=NULLIF(current_setting('app.tenant_id',true),'')::int
) WITH CHECK (
 current_setting('app.is_super_admin',true)='true' OR
 from_tenant=NULLIF(current_setting('app.tenant_id',true),'')::int OR to_tenant=NULLIF(current_setting('app.tenant_id',true),'')::int
);
COMMIT;
