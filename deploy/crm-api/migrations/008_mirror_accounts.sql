BEGIN;
CREATE TABLE IF NOT EXISTS tc_mirror_tokens (
 id SERIAL PRIMARY KEY, token VARCHAR(64) UNIQUE NOT NULL,
 creator_user_id INT NOT NULL REFERENCES tc_users(id) ON DELETE CASCADE,
 reference_name TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL,
 permissions JSONB NOT NULL DEFAULT '{"readonly":true,"showHistory":false,"showEvents":false}',
 revoked BOOLEAN NOT NULL DEFAULT false, revoked_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mirror_tokens_token ON tc_mirror_tokens(token);
CREATE INDEX IF NOT EXISTS idx_mirror_tokens_creator ON tc_mirror_tokens(creator_user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS tc_mirror_devices (
 id SERIAL PRIMARY KEY, token_id INT NOT NULL REFERENCES tc_mirror_tokens(id) ON DELETE CASCADE,
 device_id INT NOT NULL REFERENCES tc_devices(id) ON DELETE CASCADE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(token_id,device_id)
);
CREATE TABLE IF NOT EXISTS tc_mirror_groups (
 id SERIAL PRIMARY KEY, token_id INT NOT NULL REFERENCES tc_mirror_tokens(id) ON DELETE CASCADE,
 group_id INT NOT NULL REFERENCES tc_groups(id) ON DELETE CASCADE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(token_id,group_id)
);
CREATE TABLE IF NOT EXISTS tc_mirror_access_log (
 id BIGSERIAL PRIMARY KEY, token_id INT NOT NULL REFERENCES tc_mirror_tokens(id) ON DELETE CASCADE,
 ip INET, user_agent TEXT, accessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mirror_access_token ON tc_mirror_access_log(token_id,accessed_at DESC);
COMMIT;
