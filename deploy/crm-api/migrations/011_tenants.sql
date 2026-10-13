BEGIN;
CREATE TABLE IF NOT EXISTS tc_tenants (
 id SERIAL PRIMARY KEY, name TEXT NOT NULL,
 owner_user_id INT UNIQUE REFERENCES tc_users(id) ON DELETE RESTRICT,
 root_group_id INT UNIQUE REFERENCES tc_groups(id) ON DELETE RESTRICT,
 contact_email TEXT, contact_phone TEXT, license_type TEXT NOT NULL DEFAULT 'standard',
 max_users INT NOT NULL DEFAULT 50 CHECK(max_users>=1),
 max_devices INT NOT NULL DEFAULT 50 CHECK(max_devices>=1),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','cancelled')),
 evolution_instance TEXT UNIQUE, evolution_api_key TEXT,
 evolution_status TEXT NOT NULL DEFAULT 'disconnected' CHECK(evolution_status IN ('open','close','connecting','disconnected')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), suspended_at TIMESTAMPTZ, notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_tenants_status ON tc_tenants(status);
CREATE TABLE IF NOT EXISTS tc_tenant_members (
 tenant_id INT NOT NULL REFERENCES tc_tenants(id) ON DELETE CASCADE,
 user_id INT NOT NULL UNIQUE REFERENCES tc_users(id) ON DELETE CASCADE,
 role TEXT NOT NULL DEFAULT 'VIEWER' CHECK(role IN ('ADMIN','MANAGER','VIEWER')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(tenant_id,user_id)
);
CREATE TABLE IF NOT EXISTS tc_tenant_billing_settings (
 tenant_id INT PRIMARY KEY REFERENCES tc_tenants(id) ON DELETE CASCADE,
 reminders_enabled BOOLEAN NOT NULL DEFAULT false,
 days_before INT NOT NULL DEFAULT 7 CHECK(days_before BETWEEN 1 AND 60),
 days_after JSONB NOT NULL DEFAULT '[3,7]',
 message_template TEXT NOT NULL DEFAULT 'Hola {{nombre}}, tu servicio VigilaTeh vence el {{fecha}}. Para renovar responde a este mensaje.',
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS tc_tenant_audit (
 id BIGSERIAL PRIMARY KEY, tenant_id INT REFERENCES tc_tenants(id),
 actor_user_id INT REFERENCES tc_users(id), action TEXT NOT NULL,
 metadata JSONB NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ DECLARE tab TEXT; BEGIN
 FOREACH tab IN ARRAY ARRAY['tc_billing_subscriptions','tc_billing_payments','tc_billing_reminders','tc_mirror_tokens','tc_command_history','tc_user_push_tokens','tc_login_audit'] LOOP
  EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS tenant_id INT REFERENCES tc_tenants(id)',tab);
  EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I(tenant_id)',tab||'_tenant_idx',tab);
 END LOOP;
END $$;
ALTER TABLE tc_tenants OWNER TO traccar;
ALTER TABLE tc_tenant_members OWNER TO traccar;
ALTER TABLE tc_tenant_billing_settings OWNER TO traccar;
ALTER TABLE tc_tenant_audit OWNER TO traccar;
ALTER SEQUENCE tc_tenants_id_seq OWNER TO traccar;
ALTER SEQUENCE tc_tenant_audit_id_seq OWNER TO traccar;
COMMIT;
