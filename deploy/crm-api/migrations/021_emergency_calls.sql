BEGIN;

CREATE TABLE IF NOT EXISTS tc_emergency_call_bridges (
  tenant_id INT PRIMARY KEY REFERENCES tc_tenants(id) ON DELETE CASCADE,
  configured_by INT REFERENCES tc_users(id) ON DELETE SET NULL,
  sender_number TEXT NOT NULL,
  pairing_code_hash TEXT,
  pairing_code_expires_at TIMESTAMPTZ,
  socket_token_hash TEXT,
  is_online BOOLEAN NOT NULL DEFAULT false,
  last_connection_at TIMESTAMPTZ,
  last_seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS tc_emergency_call_pair_code_idx
  ON tc_emergency_call_bridges(pairing_code_hash)
  WHERE pairing_code_hash IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS tc_emergency_call_socket_token_idx
  ON tc_emergency_call_bridges(socket_token_hash)
  WHERE socket_token_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS tc_emergency_call_configs (
  manager_user_id INT NOT NULL REFERENCES tc_users(id) ON DELETE CASCADE,
  tenant_id INT NOT NULL REFERENCES tc_tenants(id) ON DELETE CASCADE,
  device_id INT NOT NULL REFERENCES tc_devices(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT false,
  primary_phone TEXT,
  backup_phone TEXT,
  watch_start TIME NOT NULL DEFAULT '23:00',
  watch_end TIME NOT NULL DEFAULT '06:00',
  events TEXT[] NOT NULL DEFAULT ARRAY['ignitionOn']::TEXT[],
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(manager_user_id, device_id),
  CHECK(events <@ ARRAY['ignitionOn','batteryDisconnect']::TEXT[]),
  CHECK(backup_phone IS NULL OR backup_phone IS DISTINCT FROM primary_phone)
);
CREATE INDEX IF NOT EXISTS tc_emergency_call_configs_device_idx
  ON tc_emergency_call_configs(tenant_id, device_id) WHERE enabled;

CREATE TABLE IF NOT EXISTS tc_emergency_call_history (
  id BIGSERIAL PRIMARY KEY,
  tenant_id INT NOT NULL REFERENCES tc_tenants(id) ON DELETE CASCADE,
  manager_user_id INT REFERENCES tc_users(id) ON DELETE SET NULL,
  device_id INT REFERENCES tc_devices(id) ON DELETE SET NULL,
  device_name TEXT,
  event_type TEXT NOT NULL,
  event_key TEXT NOT NULL UNIQUE,
  primary_phone TEXT NOT NULL,
  backup_phone TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','in_progress','answered','failed')),
  attempts INT NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
  max_attempts INT NOT NULL DEFAULT 5 CHECK(max_attempts BETWEEN 1 AND 5),
  failure_reason TEXT,
  not_before TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS tc_emergency_call_queue_idx
  ON tc_emergency_call_history(tenant_id, status, not_before, id);
CREATE INDEX IF NOT EXISTS tc_emergency_call_cooldown_idx
  ON tc_emergency_call_history(device_id, manager_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS tc_emergency_call_history_scope_idx
  ON tc_emergency_call_history(tenant_id, manager_user_id, created_at DESC);

ALTER TABLE tc_emergency_call_bridges OWNER TO traccar;
ALTER TABLE tc_emergency_call_configs OWNER TO traccar;
ALTER TABLE tc_emergency_call_history OWNER TO traccar;
COMMIT;
