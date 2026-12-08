import { formatAuditAlert } from "./audit-message.js";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import dotenv from "dotenv";
import { verifyChain } from "./audit-routes.js";
import { writeAuditEvent } from "./audit-writer.js";
import { createNotifyTransport } from "./notify.js";

export function detectAuditAlerts(events, now = new Date()) {
  const hour = now.getTime() - 3600000,
    recent = events.filter((e) => new Date(e.occurred_at).getTime() >= hour),
    alerts = [];
  const groups = new Map();
  for (const e of recent) {
    const immediate = {
      "device.move": "Movimiento de dispositivo",
      "user.delete": "Eliminación de usuario",
      "tenant.create": "Creación de empresa",
      "audit.chain.broken": "Rotura de cadena",
      "audit.integrity.failed": "Rotura de cadena",
    };
    if (
      immediate[e.action] &&
      (e.result === "exito" || e.action.startsWith("audit.")) &&
      e.after?.rule !== "chain_integrity"
    )
      alerts.push({
        key: "event:" + e.id,
        rule: e.action,
        label: immediate[e.action],
        eventId: e.id,
        actorId: e.actor_id,
      });
    const key = e.actor_id || e.ip || "anonymous";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
    const h = Number(
        new Intl.DateTimeFormat("en-GB", {
          hour: "2-digit",
          hourCycle: "h23",
          timeZone: "America/Mexico_City",
        }).format(new Date(e.occurred_at)),
      ),
      outside = h >= 22 || h < 6;
    let rule;
    const financial = e.after || {},
      financialRequest = financial.request || financial.changes || {},
      amount = Number(financial.amount ?? financialRequest.amount),
      folio =
        financial.folio || financialRequest.folio || financialRequest.reference;
    if (e.action === "command.engine.cut" && (outside || !e.reason))
      rule = "engine_cut_hours_or_reason";
    else if (
      e.actor_role === "SUPER_ADMIN" &&
      outside &&
      !e.action.startsWith("audit.")
    )
      rule = "super_admin_outside_hours";
    else if (e.action.startsWith("auth.impersonate")) rule = "impersonation";
    else if (
      ["invoice.create", "payment.register"].includes(e.action) &&
      e.result === "exito" &&
      (!folio || !Number.isFinite(amount) || amount <= 0)
    )
      rule = "finance_missing_folio_or_amount";
    if (rule)
      alerts.push({
        key: rule + ":" + e.id,
        rule,
        eventId: e.id,
        actorId: e.actor_id,
      });
  }
  for (const [actor, items] of groups) {
    for (const [rule, matching, threshold] of [
      [
        "device_moves",
        items.filter((e) => e.action === "device.move" && e.result === "exito"),
        10,
      ],
      [
        "mass_disable_delete",
        items.filter(
          (e) =>
            e.result === "exito" &&
            [
              "user.disable",
              "user.delete",
              "tenant.suspend",
              "tenant.delete",
            ].includes(e.action),
        ),
        5,
      ],
      [
        "login_failures",
        items.filter(
          (e) =>
            e.action === "auth.login.failed" &&
            new Date(e.occurred_at).getTime() >= now.getTime() - 600000,
        ),
        5,
      ],
    ])
      if (
        matching.length >= (rule === "device_moves" ? threshold : threshold + 1)
      )
        alerts.push({
          key: rule + ":" + actor + ":" + matching[0].id,
          rule,
          count: matching.length,
          actorId: matching[0].actor_id,
        });
  }
  return alerts;
}
export async function monitorAudit(
  pool,
  { verifyOnly = false, notify, env = process.env } = {},
) {
  const conn = await pool.connect();
  try {
    await conn.query("BEGIN");
    await conn.query("SELECT set_config('app.is_super_admin','true',true)");
    const integrity = await verifyChain(conn);
    const events = (
      await conn.query(
        "SELECT * FROM tc_audit_events WHERE occurred_at>NOW()-interval '1 hour' ORDER BY event_number",
      )
    ).rows;
    const alerts = verifyOnly ? [] : detectAuditAlerts(events);
    if (integrity.broken && !verifyOnly)
      alerts.push({
        key: "chain:" + integrity.broken_signature,
        rule: "chain_integrity",
        ...integrity,
      });
    if (!verifyOnly) {
      const freshIps = (
        await conn.query(
          "SELECT e.id,e.actor_id FROM tc_audit_events e WHERE actor_role='SUPER_ADMIN' AND ip IS NOT NULL AND occurred_at>NOW()-interval '1 hour' AND NOT action LIKE 'audit.%' AND NOT EXISTS(SELECT 1 FROM tc_audit_events old WHERE old.actor_id=e.actor_id AND old.ip=e.ip AND old.event_number<e.event_number)",
        )
      ).rows;
      alerts.push(
        ...freshIps.map((e) => ({
          key: "new_ip:" + e.id,
          rule: "super_admin_new_ip",
          eventId: e.id,
          actorId: e.actor_id,
        })),
      );
    }
    for (const alert of alerts) {
      const inserted = await conn.query(
        "INSERT INTO tc_audit_alert_dispatch(alert_key,details) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING alert_key",
        [alert.key, alert],
      );
      if (inserted.rowCount)
        await writeAuditEvent(conn, {
          action:
            alert.rule === "chain_integrity"
              ? "audit.chain.broken"
              : "audit.alert",
          actor_type: "sistema",
          after: alert,
        });
    }
    await conn.query("COMMIT");
    if (!verifyOnly && notify) {
      const pending = (
        await pool.query(
          "SELECT * FROM tc_audit_alert_dispatch WHERE last_attempt IS NULL OR (last_attempt<NOW()-interval '1 hour' AND (channels->>'whatsapp' IS DISTINCT FROM 'sent' OR channels->>'email' IS DISTINCT FROM 'sent' OR channels->>'nova' IS DISTINCT FROM 'sent')) ORDER BY created_at LIMIT 5",
        )
      ).rows;
      const recipients = (
        await pool.query(
          "SELECT email,phone FROM tc_users WHERE NOT disabled AND COALESCE(NULLIF(attributes,''),'{}')::jsonb->>'is_super_admin'='true'",
        )
      ).rows;
      const deadline = Date.now() + 60000;
      for (const alert of pending) {
        if (Date.now() > deadline) break;
        let source = {};
        await conn.query("BEGIN");
        await conn.query("SELECT set_config('app.is_super_admin','true',true)");
        if (
          /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
            alert.details.eventId || "",
          )
        )
          source =
            (
              await conn.query(
                "SELECT e.*,t.name AS tenant_name,s.name AS source_name,d.name AS target_name FROM tc_audit_events e LEFT JOIN tc_tenants t ON t.id=e.tenant_id LEFT JOIN tc_tenants s ON s.id=e.source_tenant_id LEFT JOIN tc_tenants d ON d.id=e.target_tenant_id WHERE e.id=$1",
                [alert.details.eventId],
              )
            ).rows[0] || {};
        if (!source.actor_name && alert.details.actorId)
          source = {
            ...source,
            ...(
              await conn.query(
                "SELECT u.name AS actor_name,t.name AS tenant_name FROM tc_users u LEFT JOIN tc_tenant_members m ON m.user_id=u.id LEFT JOIN tc_tenants t ON t.id=m.tenant_id WHERE u.id=$1",
                [alert.details.actorId],
              )
            ).rows[0],
          };
        await conn.query("COMMIT");
        const message = formatAuditAlert(alert, source);
        const channels = { ...alert.channels };
        for (const channel of ["whatsapp", "email"]) {
          if (Date.now() > deadline) {
            channels[channel] = "pending_budget";
            continue;
          }
          if (channels[channel] === "sent") continue;
          if (!recipients.length) {
            channels[channel] = "pending_recipient";
            continue;
          }
          if (channel === "email" && !env.SMTP_HOST) {
            channels[channel] = "pending_smtp";
            continue;
          }
          try {
            for (const client of recipients) {
              if (Date.now() > deadline) throw new Error("delivery_budget");
              await notify({
                channel,
                client,
                message,
              });
            }
            channels[channel] = "sent";
          } catch {
            channels[channel] = "pending_transport";
          }
        }
        if (channels.nova !== "sent") {
          if (!env.NOVA_WEBHOOK_URL) channels.nova = "pending_configuration";
          else if (Date.now() > deadline) channels.nova = "pending_budget";
          else
            try {
              const endpoint = new URL(env.NOVA_WEBHOOK_URL);
              if (
                endpoint.protocol !== "https:" &&
                !(
                  endpoint.protocol === "http:" &&
                  ["127.0.0.1", "localhost"].includes(endpoint.hostname)
                )
              )
                throw new Error("invalid_webhook");
              const response = await fetch(endpoint, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  ...(env.NOVA_WEBHOOK_SECRET
                    ? { Authorization: "Bearer " + env.NOVA_WEBHOOK_SECRET }
                    : {}),
                },
                body: JSON.stringify({
                  type: "audit.critical",
                  alertId: alert.alert_key,
                  details: alert.details,
                }),
                signal: AbortSignal.timeout(10000),
                redirect: "error",
              });
              if (!response.ok) throw new Error("webhook_unavailable");
              channels.nova = "sent";
            } catch {
              channels.nova = "pending_transport";
            }
        }
        await pool.query(
          "UPDATE tc_audit_alert_dispatch SET last_attempt=NOW(),channels=$2 WHERE alert_key=$1",
          [alert.alert_key, channels],
        );
      }
    }
    return { ...integrity, alerts: alerts.length };
  } catch (error) {
    await conn.query("ROLLBACK");
    throw error;
  } finally {
    conn.release();
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  dotenv.config({ path: process.env.ENV_FILE || ".env.local", quiet: true });
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const result = await monitorAudit(pool, {
      verifyOnly: process.argv.includes("--verify-only"),
      notify: createNotifyTransport(process.env),
    });
    console.log(JSON.stringify(result));
    if (result.broken) process.exitCode = 2;
  } finally {
    await pool.end();
  }
}
