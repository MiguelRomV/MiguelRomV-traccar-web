BEGIN;
CREATE TABLE IF NOT EXISTS tc_command_history (
 id BIGSERIAL PRIMARY KEY, user_id INT REFERENCES tc_users(id) ON DELETE SET NULL,
 device_id INT REFERENCES tc_devices(id) ON DELETE SET NULL,
 command_text TEXT NOT NULL, sent_by TEXT NOT NULL,
 method TEXT CHECK(method IN ('gprs','sms','api')),
 status TEXT CHECK(status IN ('sent','success','failed','pending')), response TEXT, created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_command_history_device ON tc_command_history(device_id,created_at DESC);
COMMIT;
