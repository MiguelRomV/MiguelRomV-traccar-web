import { timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import { parseAttributes, tenantFailure as fail } from "./tenant.js";
import { writeAuditEvent, requestAudit } from "./audit-writer.js";
import {
  serviceState,
  serviceExpiry,
  mexicoDay,
  reminderMessages,
} from "./service-policy.js";
const id = (v) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < 1) throw fail(400, "invalid_id");
  return n;
};
const secure = (a, b) => {
  const x = Buffer.from(a || ""),
    y = Buffer.from(b || "");
  return x.length === y.length && timingSafeEqual(x, y);
};
export async function helpSupport(pool) {
  try {
    return (
      (
        await pool.query(
          "SELECT support_whatsapp,support_hours,support_email FROM tc_help_settings WHERE id=1",
        )
      ).rows[0] || {}
    );
  } catch (e) {
    if (e.code === "42P01") return {};
    throw e;
  }
}
export async function enqueueServiceDelivery(
  conn,
  { userId, tenantId, reminderId = null, type, key, payload },
) {
  return (
    (
      await conn.query(
        "INSERT INTO tc_service_delivery(user_id,tenant_id,reminder_id,event_type,event_key,payload) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(event_key) DO NOTHING RETURNING id",
        [userId, tenantId, reminderId, type, key, JSON.stringify(payload)],
      )
    ).rows[0]?.id || null
  );
}
export async function recordServicePayment(conn, req, userId, expirationTime) {
  const uid = id(userId),
    date =
      typeof expirationTime === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(expirationTime)
        ? expirationTime + "T12:00:00-06:00"
        : expirationTime;
  if (
    typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T/.test(date) ||
    !mexicoDay(date) ||
    mexicoDay(date) < mexicoDay()
  )
    throw fail(400, "invalid_service_expiration");
  const calendar = date.slice(0, 10);
  if (new Date(calendar + "T12:00:00Z").toISOString().slice(0, 10) !== calendar)
    throw fail(400, "invalid_service_expiration");
  const expiry = new Date(date).toISOString(),
    current = (
      await conn.query(
        "SELECT u.*,m.tenant_id FROM tc_users u JOIN tc_tenant_members m ON m.user_id=u.id WHERE u.id=$1 FOR UPDATE OF u",
        [uid],
      )
    ).rows[0];
  if (!current) throw fail(404, "User not found");
  if (parseAttributes(current.attributes).is_super_admin === true)
    throw fail(403, "protected_user");
  const previous = serviceState(current),
    attrs = {
      ...parseAttributes(current.attributes),
      serviceBillingManaged: true,
      serviceExpirationTime: expiry,
      suspended: false,
    };
  await conn.query(
    "UPDATE tc_users SET expirationtime=NULL,attributes=$2 WHERE id=$1",
    [uid, JSON.stringify(attrs)],
  );
  await conn.query(
    "UPDATE tc_billing_subscriptions SET due_date=$2,status='active',suspended=false,updated_at=NOW() WHERE user_id=$1",
    [uid, mexicoDay(expiry)],
  );
  const deliveryId = previous.suspended
    ? await enqueueServiceDelivery(conn, {
        userId: uid,
        tenantId: current.tenant_id,
        type: "reactivated",
        key: `reactivated:${uid}:${expiry}`,
        payload: {
          message: reminderMessages.reactivated,
          expirationTime: expiry,
        },
      })
    : null;
  await writeAuditEvent(
    conn,
    requestAudit(req, "service.reactivate", {
      tenantId: current.tenant_id,
      entityType: "user",
      entityId: uid,
      entityLabel: current.name,
      before: {
        expirationTime: serviceExpiry(current),
        suspended: previous.suspended,
      },
      after: { expirationTime: expiry, suspended: false },
    }),
  );
  return { ok: true, expirationTime: expiry, suspended: false, deliveryId };
}
export async function serviceDryRun(pool, { now = new Date() } = {}) {
  const conn = await pool.connect();
  try {
    await conn.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const users = (
      await conn.query(
        "SELECT u.id,u.name,u.expirationtime,u.attributes,m.tenant_id FROM tc_users u JOIN tc_tenant_members m ON m.user_id=u.id JOIN tc_tenants t ON t.id=m.tenant_id WHERE NOT u.disabled AND u.id<>15 AND NOT EXISTS(SELECT 1 FROM tc_tenants owned WHERE owned.owner_user_id=u.id) AND t.status='active' AND COALESCE(NULLIF(u.attributes,''),'{}')::jsonb->>'is_super_admin' IS DISTINCT FROM 'true' ORDER BY u.id",
      )
    ).rows;
    const reminders = [],
      suspendible = [];
    for (const user of users) {
      const state = serviceState(user, now),
        row = {
          userId: user.id,
          name: user.name,
          tenantId: user.tenant_id,
          dueDate: state.dueDate,
        };
      if (state.reminderType && !state.suspended)
        reminders.push({ ...row, type: state.reminderType });
      if (
        state.suspended &&
        parseAttributes(user.attributes).suspended !== true
      )
        suspendible.push(row);
    }
    await conn.query("COMMIT");
    return {
      dryRun: true,
      today: serviceState({}, now).today,
      eligibleUsers: users.length,
      reminderCount: reminders.length,
      suspendibleCount: suspendible.length,
      reminders,
      suspendible,
      writes: 0,
      messages: 0,
      pushes: 0,
    };
  } catch (error) {
    await conn.query("ROLLBACK");
    throw error;
  } finally {
    conn.release();
  }
}
export async function generateServiceReminders(
  pool,
  { mode = "reminders", now = new Date() } = {},
) {
  if (!["reminders", "suspend"].includes(mode))
    throw new Error("invalid_service_job_mode");
  const conn = await pool.connect();
  try {
    await conn.query("BEGIN");
    await conn.query("SELECT pg_advisory_xact_lock(74011,1)");
    const users = (
      await conn.query(
        "SELECT u.*,m.tenant_id FROM tc_users u JOIN tc_tenant_members m ON m.user_id=u.id JOIN tc_tenants t ON t.id=m.tenant_id WHERE NOT u.disabled AND u.id<>15 AND NOT EXISTS(SELECT 1 FROM tc_tenants owned WHERE owned.owner_user_id=u.id) AND t.status='active' AND COALESCE(NULLIF(u.attributes,''),'{}')::jsonb->>'is_super_admin' IS DISTINCT FROM 'true' FOR UPDATE OF u",
      )
    ).rows;
    let inserted = 0,
      suspended = 0;
    for (const user of users) {
      const state = serviceState(user, now),
        attrs = parseAttributes(user.attributes);
      let type = mode === "reminders" ? state.reminderType : null;
      if (mode === "suspend" && state.suspended && attrs.suspended !== true) {
        await conn.query("UPDATE tc_users SET attributes=$2 WHERE id=$1", [
          user.id,
          JSON.stringify({ ...attrs, suspended: true }),
        ]);
        await conn.query(
          "UPDATE tc_billing_subscriptions SET suspended=true,status='suspended',updated_at=NOW() WHERE user_id=$1",
          [user.id],
        );
        type = "suspended";
        suspended++;
        await writeAuditEvent(
          conn,
          requestAudit({}, "service.suspend", {
            tenantId: user.tenant_id,
            entityType: "user",
            entityId: user.id,
            entityLabel: user.name,
            before: { suspended: false },
            after: { suspended: true, expirationTime: state.expirationTime },
          }),
        );
      }
      if (!type || (mode === "reminders" && state.suspended)) continue;
      const row = (
        await conn.query(
          "INSERT INTO tc_service_reminders(user_id,tenant_id,reminder_type,sent_on) VALUES($1,$2,$3,$4) ON CONFLICT(user_id,reminder_type,sent_on) DO NOTHING RETURNING id",
          [user.id, user.tenant_id, type, state.today],
        )
      ).rows[0];
      if (row) {
        inserted++;
        await enqueueServiceDelivery(conn, {
          userId: user.id,
          tenantId: user.tenant_id,
          reminderId: row.id,
          type: type === "suspended" ? "suspended" : "reminder",
          key: `reminder:${row.id}`,
          payload: {
            reminderType: type,
            message: reminderMessages[type],
            expirationTime: state.expirationTime,
          },
        });
      }
    }
    await conn.query("COMMIT");
    return { inserted, suspended };
  } catch (e) {
    await conn.query("ROLLBACK");
    throw e;
  } finally {
    conn.release();
  }
}
export async function deliverServicePending(pool, config, request = fetch) {
  const pending = (
    await pool.query(
      "SELECT id FROM tc_service_delivery WHERE status='pending' ORDER BY id LIMIT 200",
    )
  ).rows;
  let sent = 0,
    queued = 0,
    failed = 0;
  const deadline = Date.now() + 60000;
  for (const item of pending) {
    if (Date.now() > deadline) break;
    const job = (
      await pool.query(
        "UPDATE tc_service_delivery SET status='processing',attempts=attempts+1 WHERE id=$1 AND status='pending' RETURNING *",
        [item.id],
      )
    ).rows[0];
    if (!job) continue;
    try {
      const tokens = (
        await pool.query(
          "SELECT p.token FROM tc_user_push_tokens p JOIN tc_users u ON u.id=p.user_id JOIN tc_tenant_members m ON m.user_id=u.id WHERE p.user_id=$1 AND m.tenant_id=$2 AND NOT p.invalid AND NOT u.disabled",
          [job.user_id, job.tenant_id],
        )
      ).rows;
      if (tokens.length && config.pushSender) {
        const result = await config.pushSender(
          tokens.map(({ token }) => ({
            token,
            notification: {
              title: "VigilaTeh · Servicio",
              body: job.payload.message,
            },
            data: { type: job.event_type, serviceDeliveryId: String(job.id) },
            android: {
              priority: "high",
              notification: {
                channelId: "vigilateh_alerts",
                sound: "default",
                icon: "ic_vigilateh",
                tag: "vigilateh-service-" + job.id,
              },
            },
          })),
        );
        if (result.invalidTokens?.length)
          await pool.query(
            "UPDATE tc_user_push_tokens SET invalid=true WHERE token=ANY($1::text[])",
            [result.invalidTokens],
          );
        if (result.sent > 0) {
          await pool.query(
            "UPDATE tc_service_delivery SET status='sent',channel='push',sent_at=NOW() WHERE id=$1",
            [job.id],
          );
          sent++;
          continue;
        }
      }
      if (!config.serviceToken) throw new Error("service_token_missing");
      await pool.query(
        "UPDATE tc_service_delivery SET status='pending_whatsapp',channel='whatsapp' WHERE id=$1",
        [job.id],
      );
      const response = await request(
        config.serviceNotificationsUrl ||
          "http://127.0.0.1:5678/webhook/vigilateh-service-notifications",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + config.serviceToken,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ deliveryId: job.id }),
          signal: AbortSignal.timeout(20000),
        },
      );
      if (!response.ok) throw new Error("n8n_http_" + response.status);
      const current = (
        await pool.query("SELECT status FROM tc_service_delivery WHERE id=$1", [
          job.id,
        ])
      ).rows[0];
      if (current.status === "sent") sent++;
      else queued++;
    } catch (e) {
      const ambiguous =
        e.name === "TimeoutError" ||
        e.name === "AbortError" ||
        e instanceof TypeError;
      await pool.query(
        "UPDATE tc_service_delivery SET status=$2,last_error=$3 WHERE id=$1 AND status NOT IN ('sent','unknown')",
        [
          job.id,
          ambiguous ? "unknown" : "failed",
          ambiguous
            ? "delivery_uncertain_no_automatic_retry"
            : /^n8n_http_\d{3}$/.test(e.message)
              ? e.message
              : "service_delivery_failed",
        ],
      );
      failed++;
    }
  }
  return { sent, queued, failed };
}
export function registerServiceBilling(
  app,
  { pool, access, authenticate, transaction, config, rate },
) {
  app.get("/api/me", authenticate, async (req, res) =>
    res.set("Cache-Control", "no-store").json({
      id: req.user.id,
      name: req.user.name,
      ...serviceState({
        ...req.user,
        owner_user_id: req.tenantContext?.tenant?.owner_user_id,
      }),
      support: await helpSupport(pool),
    }),
  );
  app.get("/api/me/reminders", authenticate, async (req, res) =>
    res.set("Cache-Control", "no-store").json({
      items: (
        await pool.query(
          "SELECT id,reminder_type,sent_on,acknowledged_at FROM tc_service_reminders WHERE user_id=$1 AND sent_on=(timezone('America/Mexico_City',now()))::date AND acknowledged_at IS NULL ORDER BY id",
          [req.user.id],
        )
      ).rows.map((r) => ({
        ...r,
        message: reminderMessages[r.reminder_type],
      })),
    }),
  );
  app.post("/api/me/reminders/ack", authenticate, async (req, res) => {
    const row = (
      await pool.query(
        "UPDATE tc_service_reminders SET acknowledged_at=COALESCE(acknowledged_at,NOW()) WHERE id=$1 AND user_id=$2 AND sent_on=(timezone('America/Mexico_City',now()))::date RETURNING id",
        [id(req.body.id), req.user.id],
      )
    ).rows[0];
    if (!row) throw fail(404, "reminder_not_found");
    res.json({ ok: true });
  });
  app.post(
    "/api/admin/payments/:userId",
    authenticate,
    access.requireTenantAdmin,
    async (req, res) => {
      if (req.user.readonly) throw fail(403, "readonly");
      if (Object.keys(req.body).some((k) => k !== "expirationTime"))
        throw fail(400, "invalid_payment_fields");
      rate(req, "service-payment", 20, 60000);
      const uid = id(req.params.userId);
      await access.member(req, uid);
      const result = await transaction((conn) =>
        recordServicePayment(conn, req, uid, req.body.expirationTime),
      );
      await config.refreshServiceUser?.(uid);
      config.invalidateUser?.(uid);
      config.dispatchServiceNotifications?.();
      res.json(result);
    },
  );
  app.post("/api/internal/service-whatsapp", async (req, res) => {
    if (
      !config.serviceToken ||
      !secure(req.get("Authorization"), "Bearer " + config.serviceToken)
    )
      throw fail(401, "Authentication required");
    if (req.body.probe === true && Object.keys(req.body).length === 1)
      return res.json({ ok: true, probe: true });
    const did = id(req.body.deliveryId);
    rate(req, "notify:service:" + did, 10, 60000);
    const prior = (
      await pool.query("SELECT status FROM tc_service_delivery WHERE id=$1", [
        did,
      ])
    ).rows[0];
    if (prior?.status === "sent")
      return res.json({ sent: true, duplicate: true });
    const job = (
      await pool.query(
        "UPDATE tc_service_delivery SET status='delivering' WHERE id=$1 AND status='pending_whatsapp' RETURNING *",
        [did],
      )
    ).rows[0];
    if (!job) throw fail(409, "delivery_not_pending");
    try {
      const user = (
        await pool.query(
          "SELECT u.phone FROM tc_users u JOIN tc_tenant_members m ON m.user_id=u.id WHERE u.id=$1 AND m.tenant_id=$2 AND NOT u.disabled",
          [job.user_id, job.tenant_id],
        )
      ).rows[0];
      if (!user?.phone) throw fail(409, "service_phone_missing");
      const result = await config.tenantWhatsapp.sendWhatsApp(
        job.tenant_id,
        user.phone,
        job.payload.message,
        { fallbackPrincipal: true },
      );
      if (!result.sent) throw fail(503, "service_whatsapp_not_sent");
      await pool.query(
        "UPDATE tc_service_delivery SET status='sent',sent_at=NOW(),last_error=NULL WHERE id=$1",
        [did],
      );
      res.json({ sent: true });
    } catch (e) {
      await pool.query(
        "UPDATE tc_service_delivery SET status='unknown',last_error='whatsapp_delivery_not_confirmed' WHERE id=$1 AND status<>'sent'",
        [did],
      );
      throw e;
    }
  });
}

export async function refreshNativeServiceUser(
  pool,
  config,
  userId,
  request = fetch,
) {
  const uid = id(userId),
    row = (
      await pool.query("SELECT attributes FROM tc_users WHERE id=$1", [uid])
    ).rows[0];
  if (!row || parseAttributes(row.attributes).serviceBillingManaged !== true)
    return;
  if (!config.serviceToken) throw fail(503, "Service account not configured");
  const headers = {
      Authorization: "Bearer " + config.serviceToken,
      "Content-Type": "application/json",
    },
    url = config.traccarUrl.replace(/\/$/, "") + "/api/users/" + uid;
  const original = await request(
    config.traccarUrl.replace(/\/$/, "") + "/api/users",
    {
      headers,
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!original.ok) throw fail(502, "native_service_refresh_failed");
  const users = await original.json(),
    user = users.find((u) => u.id === uid);
  if (!user) throw fail(404, "User not found");
  const updated = await request(url, {
    method: "PUT",
    headers,
    body: JSON.stringify({
      ...user,
      expirationTime: null,
      attributes: parseAttributes(row.attributes),
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!updated.ok) throw fail(502, "native_service_refresh_failed");
}
