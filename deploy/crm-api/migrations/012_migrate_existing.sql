BEGIN;
DO $$ DECLARE tid INT; gid INT; BEGIN
 IF NOT EXISTS(SELECT 1 FROM tc_users WHERE id=1 AND administrator) THEN
  RAISE EXCEPTION 'Expected Miguel user 1 administrator; abort';
 END IF;
 UPDATE tc_users SET attributes=(COALESCE(NULLIF(attributes,''),'{}')::jsonb||'{"is_super_admin":true}')::text WHERE id=1;
 SELECT id,root_group_id INTO tid,gid FROM tc_tenants WHERE owner_user_id=1;
 IF tid IS NULL THEN
  INSERT INTO tc_groups(name,attributes) VALUES('VigilaTeh Principal','{}') RETURNING id INTO gid;
  INSERT INTO tc_tenants(name,owner_user_id,root_group_id,evolution_instance,contact_email,contact_phone)
   SELECT 'VigilaTeh Principal',id,gid,'vigilateh',email,phone FROM tc_users WHERE id=1 RETURNING id INTO tid;
 END IF;
 UPDATE tc_groups SET attributes=(COALESCE(NULLIF(attributes,''),'{}')::jsonb||jsonb_build_object('tenant_id',tid))::text WHERE id=gid;
 INSERT INTO tc_user_group(userid,groupid) VALUES(1,gid) ON CONFLICT DO NOTHING;
 INSERT INTO tc_tenant_members(tenant_id,user_id,role)
  SELECT tid,id,CASE WHEN id=1 THEN 'ADMIN' WHEN COALESCE(NULLIF(attributes,''),'{}')::jsonb->>'role'='MANAGER' THEN 'MANAGER' ELSE 'VIEWER' END
  FROM tc_users WHERE id=1 OR NOT administrator ON CONFLICT(user_id) DO NOTHING;
 UPDATE tc_users u SET attributes=(COALESCE(NULLIF(u.attributes,''),'{}')::jsonb||jsonb_build_object('tenant_id',m.tenant_id,'tenant_role',m.role))::text FROM tc_tenant_members m WHERE m.user_id=u.id;
 UPDATE tc_devices SET attributes=(COALESCE(NULLIF(attributes,''),'{}')::jsonb||jsonb_build_object('tenant_id',tid))::text,groupid=COALESCE(groupid,gid)
  WHERE NOT (COALESCE(NULLIF(attributes,''),'{}')::jsonb ? 'tenant_id');
 INSERT INTO tc_tenant_billing_settings(tenant_id,reminders_enabled,days_before,days_after,message_template)
  SELECT tid,reminders_enabled,days_before,days_after,message_template FROM tc_billing_settings WHERE id=1 ON CONFLICT DO NOTHING;
END $$;
UPDATE tc_billing_subscriptions x SET tenant_id=m.tenant_id FROM tc_tenant_members m WHERE x.user_id=m.user_id AND x.tenant_id IS NULL;
UPDATE tc_billing_payments x SET tenant_id=m.tenant_id FROM tc_tenant_members m WHERE x.user_id=m.user_id AND x.tenant_id IS NULL;
UPDATE tc_billing_reminders x SET tenant_id=m.tenant_id FROM tc_tenant_members m WHERE x.user_id=m.user_id AND x.tenant_id IS NULL;
UPDATE tc_mirror_tokens x SET tenant_id=m.tenant_id FROM tc_tenant_members m WHERE x.creator_user_id=m.user_id AND x.tenant_id IS NULL;
UPDATE tc_command_history x SET tenant_id=(COALESCE(NULLIF(d.attributes,''),'{}')::jsonb->>'tenant_id')::int FROM tc_devices d WHERE x.device_id=d.id AND x.tenant_id IS NULL;
UPDATE tc_user_push_tokens x SET tenant_id=m.tenant_id FROM tc_tenant_members m WHERE x.user_id=m.user_id AND x.tenant_id IS NULL;
UPDATE tc_login_audit x SET tenant_id=m.tenant_id FROM tc_tenant_members m WHERE x.user_id=m.user_id AND x.tenant_id IS NULL;
CREATE OR REPLACE FUNCTION vigilateh_assign_tenant() RETURNS trigger LANGUAGE plpgsql AS $$
 DECLARE payload JSONB; uid INT; did INT; tid INT;
 BEGIN
  payload=to_jsonb(NEW);
  uid=COALESCE((payload->>'user_id')::int,(payload->>'creator_user_id')::int);
  did=(payload->>'device_id')::int;
  IF did IS NOT NULL THEN SELECT (COALESCE(NULLIF(attributes,''),'{}')::jsonb->>'tenant_id')::int INTO tid FROM tc_devices WHERE id=did; END IF;
  IF tid IS NULL AND uid IS NOT NULL THEN SELECT tenant_id INTO tid FROM tc_tenant_members WHERE user_id=uid; END IF;
  IF NEW.tenant_id IS NULL THEN NEW.tenant_id=COALESCE(tid,NULLIF(current_setting('app.tenant_id',true),'')::int); END IF;
  RETURN NEW;
 END $$;
ALTER FUNCTION vigilateh_assign_tenant() OWNER TO traccar;
DO $$ DECLARE tab TEXT; BEGIN
 FOREACH tab IN ARRAY ARRAY['tc_billing_subscriptions','tc_billing_payments','tc_billing_reminders','tc_mirror_tokens','tc_command_history','tc_user_push_tokens','tc_login_audit'] LOOP
  EXECUTE format('DROP TRIGGER IF EXISTS tenant_on_insert ON %I',tab);
  EXECUTE format('CREATE TRIGGER tenant_on_insert BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION vigilateh_assign_tenant()',tab);
 END LOOP;
 FOREACH tab IN ARRAY ARRAY['tc_billing_subscriptions','tc_billing_payments','tc_billing_reminders','tc_mirror_tokens','tc_command_history','tc_user_push_tokens','tc_login_audit','tc_tenant_billing_settings','tc_tenant_audit'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tab);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',tab);
  EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I',tab);
  EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (current_setting(''app.is_super_admin'',true)=''true'' OR tenant_id=NULLIF(current_setting(''app.tenant_id'',true),'''')::int) WITH CHECK (current_setting(''app.is_super_admin'',true)=''true'' OR tenant_id=NULLIF(current_setting(''app.tenant_id'',true),'''')::int)',tab);
 END LOOP;
END $$;
COMMIT;
