BEGIN;
CREATE TABLE IF NOT EXISTS tc_billing_plans (
 id SERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE,
 price NUMERIC(12,2) NOT NULL CHECK(price>=0), currency TEXT NOT NULL DEFAULT 'MXN',
 period TEXT NOT NULL CHECK(period IN ('monthly','annual')), vehicle_limit INT,
 description TEXT, active BOOLEAN DEFAULT true, created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS tc_billing_subscriptions (
 id SERIAL PRIMARY KEY, user_id INT UNIQUE REFERENCES tc_users(id) ON DELETE CASCADE,
 plan_id INT REFERENCES tc_billing_plans(id) ON DELETE SET NULL,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','pending','overdue','cancelled','suspended')),
 started_at DATE DEFAULT CURRENT_DATE, due_date DATE, last_payment_date DATE,
 suspended BOOLEAN DEFAULT false, notes TEXT, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS tc_billing_payments (
 id SERIAL PRIMARY KEY, user_id INT REFERENCES tc_users(id) ON DELETE CASCADE,
 subscription_id INT REFERENCES tc_billing_subscriptions(id) ON DELETE SET NULL,
 amount NUMERIC(12,2) NOT NULL CHECK(amount>0), currency TEXT DEFAULT 'MXN',
 method TEXT CHECK(method IN ('cash','transfer','card','other')), paid_at TIMESTAMPTZ DEFAULT NOW(), notes TEXT, created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_user ON tc_billing_payments(user_id,paid_at DESC);
CREATE TABLE IF NOT EXISTS tc_login_audit (
 id BIGSERIAL PRIMARY KEY, user_id INT REFERENCES tc_users(id) ON DELETE SET NULL,
 ip INET, user_agent TEXT, device_type TEXT, success BOOLEAN DEFAULT true, created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_login_audit_user ON tc_login_audit(user_id,created_at DESC);
INSERT INTO tc_billing_plans(name,price,period,vehicle_limit) VALUES
 ('Starter Mensual',299,'monthly',3),('Starter Anual',2990,'annual',3),
 ('Pro Mensual',599,'monthly',10),('Pro Anual',5990,'annual',10),
 ('Enterprise Mensual',1499,'monthly',50),('Enterprise Anual',14990,'annual',50)
ON CONFLICT(name) DO NOTHING;
COMMIT;
