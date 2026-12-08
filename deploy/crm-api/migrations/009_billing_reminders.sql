BEGIN;
CREATE TABLE IF NOT EXISTS tc_billing_settings (
 id SERIAL PRIMARY KEY CHECK (id=1),
 reminders_enabled BOOLEAN NOT NULL DEFAULT false,
 days_before INT NOT NULL DEFAULT 7 CHECK(days_before BETWEEN 1 AND 60),
 days_after JSONB NOT NULL DEFAULT '[3,7]' CHECK(jsonb_typeof(days_after)='array'),
 message_template TEXT NOT NULL DEFAULT 'Hola {{nombre}}, tu servicio VigilaTeh vence el {{fecha}}. Para renovar responde a este mensaje.',
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO tc_billing_settings(id,reminders_enabled) VALUES(1,false) ON CONFLICT(id) DO NOTHING;
CREATE TABLE IF NOT EXISTS tc_billing_reminders (
 id SERIAL PRIMARY KEY,
 user_id INT NOT NULL REFERENCES tc_users(id) ON DELETE CASCADE,
 subscription_id INT REFERENCES tc_billing_subscriptions(id) ON DELETE CASCADE,
 reminder_type TEXT NOT NULL CHECK(reminder_type IN ('upcoming_7d','due_today','overdue_3d','overdue_7d')),
 sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), success BOOLEAN NOT NULL DEFAULT false, error TEXT,
 due_date DATE NOT NULL,
 is_test BOOLEAN NOT NULL DEFAULT false,
 -- Include the billing cycle so next month's renewal receives its reminders too.
 UNIQUE NULLS NOT DISTINCT(user_id,subscription_id,reminder_type,due_date,is_test)
);
CREATE INDEX IF NOT EXISTS idx_billing_reminders_user_time ON tc_billing_reminders(user_id,sent_at DESC);
COMMIT;
