BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
-- Reserve a new permission: old free-form attributes must not grant it on upgrade.
CREATE TEMP TABLE untrusted_audit_support ON COMMIT DROP AS SELECT id FROM tc_users WHERE COALESCE(NULLIF(attributes,''),'{}')::jsonb ? 'audit_support' AND NOT EXISTS(SELECT 1 FROM schema_migrations WHERE name='016_audit_log_v2.sql');
UPDATE tc_users SET attributes=(COALESCE(NULLIF(attributes,''),'{}')::jsonb-'audit_support')::text WHERE id IN(SELECT id FROM untrusted_audit_support);
CREATE TABLE IF NOT EXISTS tc_audit_events (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), event_number BIGSERIAL UNIQUE NOT NULL,
 occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), actor_id INT REFERENCES tc_users(id),
 actor_name TEXT NOT NULL,actor_role TEXT NOT NULL,actor_type TEXT NOT NULL CHECK(actor_type IN('usuario','sistema','integracion','soporte_suplantando')),
 impersonated_by INT REFERENCES tc_users(id),tenant_id INT REFERENCES tc_tenants(id),
 action TEXT NOT NULL,action_label TEXT NOT NULL,category TEXT NOT NULL CHECK(category IN('acceso','usuarios','flota','comandos','finanzas','integraciones','configuracion','datos','auditoria')),
 entity_type TEXT,entity_id TEXT,entity_label TEXT,source_tenant_id INT,target_tenant_id INT,
 before JSONB,after JSONB,result TEXT NOT NULL CHECK(result IN('exito','fallo','denegado')),
 error_message TEXT,reason TEXT,ip INET,user_agent TEXT,session_id TEXT,
 severity TEXT NOT NULL CHECK(severity IN('info','aviso','critico')),prev_hash TEXT NOT NULL,hash TEXT NOT NULL,payload JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_occurred ON tc_audit_events(occurred_at DESC,event_number DESC);
CREATE INDEX IF NOT EXISTS idx_audit_tenant ON tc_audit_events(tenant_id,occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON tc_audit_events(actor_id,occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_v2_entity ON tc_audit_events(entity_type,entity_id,occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_action ON tc_audit_events(action,occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_severity ON tc_audit_events(severity,occurred_at DESC);
ALTER TABLE tc_audit_events OWNER TO traccar;
ALTER SEQUENCE tc_audit_events_event_number_seq OWNER TO traccar;
ALTER TABLE tc_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE tc_audit_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS audit_read ON tc_audit_events;
CREATE POLICY audit_read ON tc_audit_events FOR SELECT USING(current_setting('app.is_super_admin',true)='true' OR tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::int OR source_tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::int OR target_tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::int);
-- No UPDATE/DELETE policy, including for the forced-RLS table owner.
REVOKE ALL ON tc_audit_events FROM PUBLIC;
REVOKE UPDATE,DELETE,TRUNCATE ON tc_audit_events FROM traccar;
GRANT SELECT,INSERT ON tc_audit_events TO traccar;
CREATE OR REPLACE FUNCTION audit_reject_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF current_user<>'postgres' THEN RAISE EXCEPTION 'audit_events_append_only'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
DROP TRIGGER IF EXISTS audit_append_only ON tc_audit_events;
CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE ON tc_audit_events FOR EACH ROW EXECUTE FUNCTION audit_reject_mutation();
CREATE OR REPLACE FUNCTION append_audit_event(input JSONB) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e public.tc_audit_events; scope INT; BEGIN
 scope:=NULLIF(current_setting('app.tenant_id',true),'')::int;
 IF current_setting('app.is_super_admin',true) IS DISTINCT FROM 'true' AND
   (scope IS NULL OR NOT (scope=COALESCE((input->>'tenant_id')::int,-1) OR scope=COALESCE((input->>'source_tenant_id')::int,-1) OR scope=COALESCE((input->>'target_tenant_id')::int,-1)))
 THEN RAISE EXCEPTION 'audit_tenant_scope'; END IF;
 PERFORM pg_advisory_xact_lock(74005,1);
 SELECT * INTO e FROM jsonb_populate_record(NULL::public.tc_audit_events,input);
 e.id:=gen_random_uuid();e.event_number:=nextval('public.tc_audit_events_event_number_seq');
 e.occurred_at:=COALESCE(e.occurred_at,clock_timestamp());
 SELECT hash INTO e.prev_hash FROM public.tc_audit_events ORDER BY event_number DESC LIMIT 1;
 e.prev_hash:=COALESCE(e.prev_hash,'GENESIS');
 e.payload:=jsonb_set(to_jsonb(e)-'hash'-'payload','{occurred_at}',to_jsonb(e.occurred_at AT TIME ZONE 'UTC'));
 e.hash:=encode(public.digest(e.payload::text,'sha256'),'hex');
 INSERT INTO public.tc_audit_events SELECT e.*;
 RETURN e.id;
END $$;
ALTER FUNCTION append_audit_event(JSONB) OWNER TO postgres;
REVOKE ALL ON FUNCTION append_audit_event(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION append_audit_event(JSONB) TO traccar;
SELECT set_config('app.is_super_admin','true',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM untrusted_audit_support) THEN
 PERFORM append_audit_event(jsonb_build_object('actor_name','Sistema','actor_role','SYSTEM','actor_type','sistema','action','audit.migrate','action_label','Reserva segura de permiso de soporte','category','auditoria','result','exito','severity','info','after',jsonb_build_object('reservedPermission','audit_support','legacyAttributesCleared',(SELECT count(*) FROM untrusted_audit_support))));
 END IF;
END $$;
CREATE TABLE IF NOT EXISTS tc_audit_alert_dispatch (
 alert_key TEXT PRIMARY KEY,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),last_attempt TIMESTAMPTZ,
 channels JSONB NOT NULL DEFAULT '{}',details JSONB NOT NULL
);
REVOKE ALL ON tc_audit_alert_dispatch FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON tc_audit_alert_dispatch TO traccar;
COMMIT;
