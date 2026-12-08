import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export async function migrate(pool) {
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock(762021)");
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ DEFAULT NOW())",
    );
    for (const name of [
      "003_billing.sql",
      "004_command_history.sql",
      "006_user_access.sql",
      "007_session_revocations.sql",
      "008_mirror_accounts.sql",
      "009_billing_reminders.sql",
      "010_push_tokens.sql",
      "011_tenants.sql",
      "012_migrate_existing.sql",
      "013_audit_log.sql",
      "015_company_billing.sql",
      "016_audit_log_v2.sql",
      "017_georoutes.sql",
      "018_reminders_suspension.sql",
      "019_help_content.sql",
      "020_georoute_geofences_copy.sql",
      "021_emergency_calls.sql",
    ]) {
      const prior = await client.query(
        "SELECT 1 FROM schema_migrations WHERE name=$1",
        [name],
      );
      if (prior.rowCount) continue;
      const sql = await fs.readFile(
        path.join(
          path.dirname(fileURLToPath(import.meta.url)),
          "migrations",
          name,
        ),
        "utf8",
      );
      // The migration owns BEGIN/COMMIT; register inside that same transaction.
      await client.query(
        sql.replace(
          /COMMIT;\s*$/,
          "INSERT INTO schema_migrations(name) VALUES ('" +
            name +
            "'); COMMIT;",
        ),
      );
    }
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.query("SELECT pg_advisory_unlock(762021)");
    client.release();
  }
}
