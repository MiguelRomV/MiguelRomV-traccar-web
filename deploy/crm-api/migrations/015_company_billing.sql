BEGIN;
CREATE TABLE IF NOT EXISTS tc_tenant_invoices (
 id BIGSERIAL PRIMARY KEY,tenant_id INT NOT NULL REFERENCES tc_tenants(id),
 amount NUMERIC(12,2) NOT NULL CHECK(amount>0),currency TEXT NOT NULL DEFAULT 'MXN',
 description TEXT NOT NULL,due_date DATE NOT NULL,status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','paid')),
 created_by INT REFERENCES tc_users(id),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),paid_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_tenant_invoices ON tc_tenant_invoices(tenant_id,created_at DESC);
ALTER TABLE tc_tenant_invoices OWNER TO traccar;
ALTER SEQUENCE tc_tenant_invoices_id_seq OWNER TO traccar;
ALTER TABLE tc_tenant_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE tc_tenant_invoices FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON tc_tenant_invoices;
CREATE POLICY tenant_isolation ON tc_tenant_invoices USING(current_setting('app.is_super_admin',true)='true' OR tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::int) WITH CHECK(current_setting('app.is_super_admin',true)='true' OR tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::int);
COMMIT;
