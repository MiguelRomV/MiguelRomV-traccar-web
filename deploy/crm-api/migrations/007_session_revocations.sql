BEGIN;
CREATE TABLE IF NOT EXISTS tc_session_revocations (
 user_id INT PRIMARY KEY REFERENCES tc_users(id) ON DELETE CASCADE,
 epoch BIGINT NOT NULL DEFAULT 0 CHECK(epoch >= 0),
 revoked_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_revocations_epoch ON tc_session_revocations(epoch);
-- Bind an epoch to the actual upstream credential, never trust a client integer alone.
-- Only a SHA256 fingerprint is stored; no cookies, tokens or passwords.
CREATE TABLE IF NOT EXISTS tc_bff_sessions (
 session_hash TEXT PRIMARY KEY,
 user_id INT NOT NULL REFERENCES tc_users(id) ON DELETE CASCADE,
 epoch BIGINT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '30 days'
);
CREATE INDEX IF NOT EXISTS idx_bff_sessions_user ON tc_bff_sessions(user_id);
COMMIT;
