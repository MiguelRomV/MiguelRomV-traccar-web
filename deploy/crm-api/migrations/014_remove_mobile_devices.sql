BEGIN;
CREATE TEMP TABLE retired_mobile_devices ON COMMIT DROP AS
 SELECT id FROM tc_devices WHERE COALESCE(NULLIF(attributes,''),'{}')::jsonb->>'mobileDevice'='true';
INSERT INTO tc_audit_log(action,entity_type,entity_id,from_tenant,to_tenant,details)
 SELECT 'device_deleted','device',d.id,t.id,t.id,jsonb_build_object('reason','mobile_tracking_removed')
 FROM tc_devices d JOIN retired_mobile_devices retired ON retired.id=d.id
 LEFT JOIN tc_tenants t ON t.id::text=COALESCE(COALESCE(NULLIF(d.attributes,''),'{}')::jsonb->>'tenant_id',COALESCE(NULLIF(d.attributes,''),'{}')::jsonb->>'tenantId');
UPDATE tc_mirror_tokens SET revoked=true,revoked_at=NOW(),updated_at=NOW()
 WHERE id IN (SELECT token_id FROM tc_mirror_devices WHERE device_id IN(SELECT id FROM retired_mobile_devices));
UPDATE tc_devices SET positionid=NULL WHERE id IN(SELECT id FROM retired_mobile_devices);
DO $$ DECLARE ref RECORD; BEGIN
 FOR ref IN SELECT c.conrelid::regclass AS tab,a.attname AS col FROM pg_constraint c
 JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1]
 WHERE c.contype='f' AND c.confrelid='tc_devices'::regclass AND c.conrelid<>'tc_devices'::regclass
 ORDER BY c.conrelid::regclass::text LOOP
  EXECUTE format('DELETE FROM %s WHERE %I IN(SELECT id FROM retired_mobile_devices)',ref.tab,ref.col);
 END LOOP;
END $$;
DELETE FROM tc_app_device_registrations WHERE device_id IN(SELECT id FROM retired_mobile_devices);
DELETE FROM tc_devices WHERE id IN(SELECT id FROM retired_mobile_devices);
-- FCM alert tokens are intentionally retained.
COMMIT;
