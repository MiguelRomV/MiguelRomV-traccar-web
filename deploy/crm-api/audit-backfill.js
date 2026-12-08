import process from "node:process";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import dotenv from "dotenv";
import {
  writeAuditEvent,
  legacyAuditAction,
  sanitizeAudit,
} from "./audit-writer.js";
import { auditActions } from "./audit-actions.js";
export async function backfillAudit(pool) {
  const conn = await pool.connect();
  try {
    await conn.query("BEGIN");
    await conn.query("SELECT set_config('app.is_super_admin','true',true)");
    await conn.query("SELECT pg_advisory_xact_lock(74005,1)");
    const old = (
      await conn.query(
        "SELECT a.*,u.name AS actor_name,COALESCE(NULLIF(u.attributes,''),'{}')::jsonb->>'is_super_admin' AS is_super FROM tc_audit_log a LEFT JOIN tc_users u ON u.id=a.performed_by WHERE NOT EXISTS(SELECT 1 FROM tc_audit_events e WHERE e.after->>'legacy_audit_id'=a.id::text) ORDER BY a.performed_at,a.id",
      )
    ).rows;
    for (const row of old) {
      const mapped = legacyAuditAction[row.action] || row.action;
      await writeAuditEvent(conn, {
        action: auditActions[mapped] ? mapped : "audit.migrate",
        occurred_at: row.performed_at.toISOString(),
        actor_id: row.performed_by,
        actor_name: row.actor_name || "Sistema",
        actor_role:
          row.is_super === "true"
            ? "SUPER_ADMIN"
            : row.performed_by
              ? "LEGACY"
              : "SYSTEM",
        actor_type: row.performed_by ? "usuario" : "sistema",
        tenant_id: row.to_tenant || row.from_tenant,
        source_tenant_id: row.from_tenant,
        target_tenant_id: row.to_tenant,
        entity_type: row.entity_type,
        entity_id: String(row.entity_id),
        after: {
          ...sanitizeAudit(row.details || {}),
          legacy_audit_id: String(row.id),
          legacy_action: row.action,
        },
        reason:
          "Migrado del historial anterior; no se inventa before/after ausente",
      });
    }
    if (
      !old.length &&
      !(await conn.query("SELECT 1 FROM tc_audit_events LIMIT 1")).rowCount
    )
      await writeAuditEvent(conn, {
        action: "audit.migrate",
        actor_type: "sistema",
        after: { migration: "016_audit_log_v2.sql", phase: "initialized" },
        reason: "Inicio del historial de auditoría v2",
      });
    await conn.query("COMMIT");
    return { imported: old.length };
  } catch (e) {
    await conn.query("ROLLBACK");
    throw e;
  } finally {
    conn.release();
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  dotenv.config({ path: process.env.ENV_FILE || ".env.local", quiet: true });
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    console.log(JSON.stringify(await backfillAudit(pool)));
  } finally {
    await pool.end();
  }
}
