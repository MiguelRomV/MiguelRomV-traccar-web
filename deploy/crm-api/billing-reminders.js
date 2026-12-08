const failure = (status, message) =>
  Object.assign(new Error(message), { status });
export const normalizePhone = (phone) => {
  let value = String(phone || "")
    .trim()
    .replace(/[ ()+.-]/g, "");
  if (/^\d{10}$/.test(value)) value = "52" + value;
  if (!/^[1-9]\d{7,14}$/.test(value)) throw failure(400, "Teléfono inválido");
  return "+" + value;
};
export function validateSettings(body) {
  if (
    typeof body.reminders_enabled !== "boolean" ||
    !Number.isInteger(body.days_before) ||
    body.days_before < 1 ||
    body.days_before > 60 ||
    !Array.isArray(body.days_after) ||
    body.days_after.length > 2 ||
    body.days_after.some((n) => !Number.isInteger(n) || n < 1 || n > 60) ||
    new Set(body.days_after).size !== body.days_after.length
  )
    throw failure(
      400,
      "Revisa los días de recordatorio (1–60; máximo dos días después)",
    );
  if (
    typeof body.message_template !== "string" ||
    !body.message_template.trim() ||
    body.message_template.length > 2000 ||
    [...body.message_template.matchAll(/{{(.*?)}}/g)].some(
      (m) => !["nombre", "fecha"].includes(m[1].trim()),
    )
  )
    throw failure(
      400,
      "Usa una plantilla de hasta 2000 caracteres con {{nombre}} y {{fecha}}",
    );
  return {
    reminders_enabled: body.reminders_enabled,
    days_before: body.days_before,
    days_after: [...body.days_after].sort((a, b) => a - b),
    message_template: body.message_template.trim(),
  };
}
export function reminderType(daysUntil, settings) {
  if (daysUntil === 0) return "due_today";
  if (daysUntil === settings.days_before) return "upcoming_7d";
  const index = settings.days_after.indexOf(-daysUntil);
  return index < 0 ? null : ["overdue_3d", "overdue_7d"][index];
}
export function renderReminder(template, client) {
  const date = String(client.due_date)
    .slice(0, 10)
    .split("-")
    .reverse()
    .join("/");
  return template.replace(/{{\s*(nombre|fecha)\s*}}/g, (_m, key) =>
    key === "nombre" ? client.name : date,
  );
}
export function createBillingReminders({ pool, config }) {
  const tenantId = () => {
    if (!config.multiTenantEnabled) return null;
    const value = Number(config.getTenantId?.());
    if (!Number.isSafeInteger(value) || value < 1)
      throw failure(403, "tenant_context_required");
    return value;
  };
  const settings = async () => {
    const scope = tenantId();
    const row = (
      await pool.query(
        scope
          ? "SELECT * FROM tc_tenant_billing_settings WHERE tenant_id=$1"
          : "SELECT * FROM tc_billing_settings WHERE id=1",
        scope ? [scope] : undefined,
      )
    ).rows[0];
    if (!row) throw failure(503, "Configuración de recordatorios pendiente");
    return row;
  };
  const deliver = async (client, type, message, isTest = false) => {
    const phone = normalizePhone(client.phone);
    const scope = tenantId();
    if (scope && client.tenant_id != null && Number(client.tenant_id) !== scope)
      throw failure(403, "tenant_access_denied");
    if (config.dryRun) return { dryRun: true, sent: false };
    if (!config.notifyTransport)
      throw failure(503, "Servicio de envío no configurado");
    const conn = await pool.connect();
    let reserved;
    try {
      await conn.query("BEGIN");
      if (scope) {
        const tenant = (
          await conn.query(
            "SELECT id FROM tc_tenants WHERE id=$1 AND status='active'",
            [scope],
          )
        ).rows[0];
        if (!tenant) throw failure(403, "tenant_suspended");
        if (!isTest) {
          const member = await conn.query(
            "SELECT 1 FROM tc_tenant_members WHERE user_id=$1 AND tenant_id=$2",
            [client.user_id, scope],
          );
          if (!member.rowCount) throw failure(403, "tenant_access_denied");
        }
      }
      await conn.query("SELECT pg_advisory_xact_lock(762023,$1::integer)", [
        client.user_id,
      ]);
      const recent = await conn.query(
        "SELECT 1 FROM tc_billing_reminders WHERE user_id=$1 AND sent_at>NOW()-INTERVAL '24 hours'" +
          (scope ? " AND tenant_id=$2" : "") +
          " LIMIT 1",
        scope ? [client.user_id, scope] : [client.user_id],
      );
      if (recent.rowCount) {
        await conn.query("COMMIT");
        return { sent: false, reason: "rate_limited_24h" };
      }
      reserved = (
        await conn.query(
          scope
            ? "INSERT INTO tc_billing_reminders(user_id,subscription_id,reminder_type,due_date,is_test,success,error,tenant_id) VALUES($1,$2,$3,$4,$5,false,'Pendiente de confirmación de envío',$6) ON CONFLICT DO NOTHING RETURNING id"
            : "INSERT INTO tc_billing_reminders(user_id,subscription_id,reminder_type,due_date,is_test,success,error) VALUES($1,$2,$3,$4,$5,false,'Pendiente de confirmación de envío') ON CONFLICT DO NOTHING RETURNING id",
          [
            client.user_id,
            client.subscription_id || null,
            type,
            client.due_date,
            isTest,
            ...(scope ? [scope] : []),
          ],
        )
      ).rows[0];
      await conn.query("COMMIT");
      if (!reserved) return { sent: false, reason: "already_recorded" };
    } catch (error) {
      await conn.query("ROLLBACK");
      throw error;
    } finally {
      conn.release();
    }
    // Reserve before calling the transport. An ambiguous timeout must never cause a duplicate send.
    try {
      await config.notifyTransport({
        channel: "whatsapp",
        client: { ...client, phone },
        message,
        ...(scope ? { tenantId: scope } : {}),
      });
    } catch {
      await pool.query(
        "UPDATE tc_billing_reminders SET success=false,error=$2 WHERE id=$1",
        [
          reserved.id,
          "No se pudo confirmar la entrega; no se reintentará automáticamente.",
        ],
      );
      return { sent: false, failed: true };
    }
    await pool.query(
      "UPDATE tc_billing_reminders SET success=true,error=NULL WHERE id=$1",
      [reserved.id],
    );
    return { sent: true };
  };
  const run = async () => {
    const scope = tenantId();
    const current = await settings();
    if (!current.reminders_enabled) return { sent: 0, skipped: true };
    const lock = await pool.connect();
    let acquired = false;
    try {
      acquired = (
        await lock.query(
          scope
            ? "SELECT pg_try_advisory_lock(762024,$1::int) AS acquired"
            : "SELECT pg_try_advisory_lock(762024) AS acquired",
          scope ? [scope] : undefined,
        )
      ).rows[0].acquired;
      if (!acquired)
        return { sent: 0, skipped: true, reason: "run_in_progress" };
      const candidates = (
        await pool.query(
          "SELECT s.id AS subscription_id,s.user_id," +
            (scope ? "s.tenant_id," : "") +
            "to_char(s.due_date,'YYYY-MM-DD') AS due_date,(s.due_date-CURRENT_DATE)::int AS days_until,u.name,u.phone FROM tc_billing_subscriptions s JOIN tc_users u ON u.id=s.user_id" +
            (scope
              ? " JOIN tc_tenants t ON t.id=s.tenant_id AND t.status='active' JOIN tc_tenant_members m ON m.user_id=u.id AND m.tenant_id=s.tenant_id"
              : "") +
            " WHERE s.status IN ('active','overdue') AND NOT COALESCE(s.suspended,false) AND NOT COALESCE(u.disabled,false) AND NOT u.administrator AND u.phone IS NOT NULL AND (s.due_date=CURRENT_DATE+$1::int OR s.due_date=CURRENT_DATE OR (CURRENT_DATE-s.due_date)=ANY($2::int[]))" +
            (scope ? " AND s.tenant_id=$3" : "") +
            " ORDER BY s.user_id",
          [current.days_before, current.days_after, ...(scope ? [scope] : [])],
        )
      ).rows;
      const result = {
        sent: 0,
        failed: 0,
        skipped: 0,
        dryRun: config.dryRun === true,
      };
      for (const client of candidates) {
        if (!(await settings()).reminders_enabled) break;
        const type = reminderType(client.days_until, current);
        if (!type) {
          result.skipped++;
          continue;
        }
        let outcome;
        try {
          outcome = await deliver(
            client,
            type,
            renderReminder(current.message_template, client),
          );
        } catch (error) {
          if (error.status === 400) {
            result.failed++;
            continue;
          }
          throw error;
        }
        if (outcome.sent) result.sent++;
        else if (outcome.failed) result.failed++;
        else result.skipped++;
      }
      return result;
    } finally {
      if (acquired)
        await lock.query(
          scope
            ? "SELECT pg_advisory_unlock(762024,$1::int)"
            : "SELECT pg_advisory_unlock(762024)",
          scope ? [scope] : undefined,
        );
      lock.release();
    }
  };
  return { settings, deliver, run, tenantId };
}
export function registerBillingReminderRoutes(app, { pool, config, rate }) {
  const reminders = createBillingReminders({ pool, config });
  app.use(
    ["/api/billing/settings", "/api/billing/reminders"],
    (_req, res, next) => {
      res.set("Cache-Control", "no-store");
      next();
    },
  );
  app.get("/api/billing/settings", async (_req, res) =>
    res.json(await reminders.settings()),
  );
  app.put("/api/billing/settings", async (req, res) => {
    const value = validateSettings(req.body);
    const scope = reminders.tenantId();
    res.json(
      (
        await pool.query(
          scope
            ? "UPDATE tc_tenant_billing_settings SET reminders_enabled=$1,days_before=$2,days_after=$3::jsonb,message_template=$4,updated_at=NOW() WHERE tenant_id=$5 RETURNING *"
            : "UPDATE tc_billing_settings SET reminders_enabled=$1,days_before=$2,days_after=$3::jsonb,message_template=$4,updated_at=NOW() WHERE id=1 RETURNING *",
          [
            value.reminders_enabled,
            value.days_before,
            JSON.stringify(value.days_after),
            value.message_template,
            ...(scope ? [scope] : []),
          ],
        )
      ).rows[0],
    );
  });
  app.get("/api/billing/reminders", async (_req, res) => {
    const scope = reminders.tenantId();
    res.json(
      (
        await pool.query(
          "SELECT r.id,r.user_id,u.name,r.reminder_type,r.sent_at,r.success,r.error,r.due_date,r.is_test FROM tc_billing_reminders r JOIN tc_users u ON u.id=r.user_id" +
            (scope ? " WHERE r.tenant_id=$1" : "") +
            " ORDER BY r.sent_at DESC,r.id DESC LIMIT 20",
          scope ? [scope] : undefined,
        )
      ).rows,
    );
  });
  app.post("/api/billing/reminders/run", async (req, res) => {
    rate(req, "billing-reminders-run:" + req.user.id, 5, 60000);
    res.json(await reminders.run());
  });
  app.post("/api/billing/reminders/test", async (req, res) => {
    rate(req, "notify:billing-reminders-test:" + req.user.id, 3, 60000);
    const client = (
      await pool.query(
        "SELECT id AS user_id,name,phone,to_char(CURRENT_DATE,'YYYY-MM-DD') AS due_date FROM tc_users WHERE id=$1",
        [req.user.id],
      )
    ).rows[0];
    if (!client) throw failure(404, "Usuario no encontrado");
    if (!client.phone?.trim())
      throw failure(400, "Configura tu teléfono en Ajustes → Cuenta primero.");
    const scope = reminders.tenantId();
    if (scope) client.tenant_id = scope;
    const current = await reminders.settings();
    const outcome = await reminders.deliver(
      client,
      "due_today",
      "Prueba de recordatorio VigilaTeh.\n" +
        renderReminder(current.message_template, client),
      true,
    );
    if (outcome.reason)
      throw failure(
        429,
        "Ya hubo un intento de envío para este usuario en las últimas 24 horas.",
      );
    if (outcome.failed)
      throw failure(
        502,
        "No se pudo confirmar la entrega; revisa el historial.",
      );
    res.json({ ...outcome, accepted: outcome.sent === true });
  });
}
