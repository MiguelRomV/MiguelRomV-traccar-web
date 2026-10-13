BEGIN;
CREATE TABLE IF NOT EXISTS tc_user_push_tokens (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES tc_users(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  platform TEXT NOT NULL DEFAULT 'android',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ DEFAULT NOW(),
  invalid BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS idx_push_user_active ON tc_user_push_tokens(user_id) WHERE NOT invalid;
ALTER TABLE tc_user_push_tokens OWNER TO traccar;
ALTER SEQUENCE tc_user_push_tokens_id_seq OWNER TO traccar;
-- Persistent per-user registration audit also serializes the hourly quota across restarts.
CREATE TABLE IF NOT EXISTS tc_app_device_registrations (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES tc_users(id) ON DELETE CASCADE,
  device_id INT UNIQUE REFERENCES tc_devices(id) ON DELETE SET NULL,
  unique_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  tracking_config JSONB NOT NULL DEFAULT '{"interval":60000,"distance":50,"priority":"HIGH_ACCURACY"}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_app_registration_rate ON tc_app_device_registrations(user_id,created_at);
ALTER TABLE tc_app_device_registrations OWNER TO traccar;
ALTER SEQUENCE tc_app_device_registrations_id_seq OWNER TO traccar;
COMMIT;
