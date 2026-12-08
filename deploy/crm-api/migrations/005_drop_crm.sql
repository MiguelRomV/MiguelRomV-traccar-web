-- MANUAL ONLY: never run automatically on service startup.
-- Requires prior CSV export and explicit approval outside the local refactor DB.
BEGIN;
DO $$ BEGIN
 IF EXISTS (
 SELECT 1 FROM pg_constraint c
 JOIN pg_class source ON source.oid=c.conrelid
 JOIN pg_class target ON target.oid=c.confrelid
 WHERE c.contype='f' AND source.relname IN ('tc_users','tc_devices','tc_positions','tc_events')
 AND target.relname LIKE 'tc_crm_%'
 ) THEN RAISE EXCEPTION 'Tracking table references CRM: refusing drop'; END IF;
END $$;
DROP TABLE IF EXISTS tc_crm_invoices,tc_crm_reminders,tc_crm_tickets,tc_crm_deals,tc_crm_messages,tc_crm_client_devices,tc_crm_clients CASCADE;
CREATE TABLE IF NOT EXISTS schema_migrations(name TEXT PRIMARY KEY,applied_at TIMESTAMPTZ DEFAULT NOW());
INSERT INTO schema_migrations(name) VALUES('005_drop_crm.sql') ON CONFLICT DO NOTHING;
COMMIT;
