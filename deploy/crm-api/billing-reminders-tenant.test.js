import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import {
  createBillingReminders,
  registerBillingReminderRoutes,
} from "./billing-reminders.js";

function fixture() {
  const control = {
    tenantId: 2,
    enabled: false,
    active: true,
    fail: false,
    recent: false,
  };
  const queries = [];
  const deliveries = [];
  const settings = {
    tenant_id: 2,
    reminders_enabled: false,
    days_before: 7,
    days_after: [3, 7],
    message_template: "Hola {{nombre}}, vence {{fecha}}",
  };
  const pool = {
    query: async (sql, params) => {
      queries.push({ sql, params });
      if (sql.includes("SELECT * FROM tc_tenant_billing_settings"))
        return { rows: [{ ...settings, reminders_enabled: control.enabled }] };
      if (sql.startsWith("SELECT id FROM tc_tenants"))
        return { rows: control.active ? [{ id: params[0] }] : [] };
      if (sql.includes("SELECT 1 FROM tc_tenant_members"))
        return {
          rowCount: params[0] === 22 && params[1] === 2 ? 1 : 0,
          rows: [],
        };
      if (sql.includes("SELECT 1 FROM tc_billing_reminders"))
        return { rowCount: control.recent ? 1 : 0, rows: [] };
      if (sql.startsWith("INSERT INTO tc_billing_reminders"))
        return { rows: [{ id: 99 }] };
      if (sql.includes("pg_try_advisory_lock"))
        return { rows: [{ acquired: true }] };
      if (sql.startsWith("SELECT s.id AS subscription_id"))
        return {
          rows: [
            {
              user_id: 22,
              subscription_id: 4,
              tenant_id: 2,
              phone: "+525550100122",
              due_date: "2026-10-19",
              days_until: 7,
              name: "QA client",
            },
          ],
        };
      if (sql.startsWith("SELECT id AS user_id"))
        return {
          rows: [
            {
              user_id: 21,
              phone: "+525550100121",
              due_date: "2026-10-12",
              name: "QA admin",
            },
          ],
        };
      if (sql.startsWith("UPDATE tc_tenant_billing_settings"))
        return { rows: [{ ...settings, reminders_enabled: params[0] }] };
      return { rows: [], rowCount: 0 };
    },
    connect: async () => ({ query: pool.query, release: () => {} }),
  };
  const config = {
    multiTenantEnabled: true,
    getTenantId: () => control.tenantId,
    dryRun: false,
    notifyTransport: async (value) => {
      deliveries.push(value);
      if (control.fail) throw new Error("private-provider-secret");
    },
  };
  const reminders = createBillingReminders({ pool, config });
  return { control, queries, deliveries, settings, pool, config, reminders };
}

test("Tenant reminders settings never fall back to global configuration; disabled daily run stays inactive", async () => {
  const f = fixture();
  const settings = await f.reminders.settings();
  assert.equal(settings.tenant_id, 2);
  assert.deepEqual(f.queries[0].params, [2]);
  assert(
    !f.queries.some(({ sql }) => sql.includes("FROM tc_billing_settings")),
  );
  assert.deepEqual(await f.reminders.run(), { sent: 0, skipped: true });
  assert.equal(f.deliveries.length, 0);
  assert(!f.queries.some(({ sql }) => sql.includes("pg_try_advisory_lock")));
  f.control.tenantId = null;
  await assert.rejects(f.reminders.settings(), /tenant_context_required/);
});

test("Tenant daily run locks independently, scopes candidates/membership/reservation, and passes tenant to sender", async () => {
  const f = fixture();
  f.control.enabled = true;
  assert.deepEqual(await f.reminders.run(), {
    sent: 1,
    failed: 0,
    skipped: 0,
    dryRun: false,
  });
  assert.equal(f.deliveries.length, 1);
  assert.equal(f.deliveries[0].tenantId, 2);
  assert.equal(f.deliveries[0].client.tenant_id, 2);
  const candidates = f.queries.find(({ sql }) => sql.startsWith("SELECT s.id"));
  assert(candidates.sql.includes("s.tenant_id=$3"));
  assert(candidates.sql.includes("t.status='active'"));
  assert(candidates.sql.includes("m.tenant_id=s.tenant_id"));
  assert.deepEqual(candidates.params, [7, [3, 7], 2]);
  const lock = f.queries.find(({ sql }) =>
    sql.includes("pg_try_advisory_lock"),
  );
  assert(lock.sql.includes("762024,$1::int"));
  assert.deepEqual(lock.params, [2]);
  const reservation = f.queries.find(({ sql }) =>
    sql.startsWith("INSERT INTO tc_billing_reminders"),
  );
  assert(reservation.sql.includes("tenant_id"));
  assert.equal(reservation.params[5], 2);
  const membership = f.queries.find(({ sql }) =>
    sql.includes("SELECT 1 FROM tc_tenant_members"),
  );
  assert.deepEqual(membership.params, [22, 2]);
});

test("Tenant mismatch, foreign member, suspended tenant and ambiguous delivery do not cause cross-tenant or duplicate sends", async () => {
  const f = fixture();
  const client = {
    user_id: 22,
    tenant_id: 2,
    due_date: "2026-10-19",
    phone: "+525550100122",
  };
  await assert.rejects(
    f.reminders.deliver({ ...client, tenant_id: 3 }, "upcoming_7d", "QA"),
    /tenant_access_denied/,
  );
  await assert.rejects(
    f.reminders.deliver({ ...client, user_id: 32 }, "upcoming_7d", "QA"),
    /tenant_access_denied/,
  );
  f.control.active = false;
  await assert.rejects(
    f.reminders.deliver(client, "upcoming_7d", "QA"),
    /tenant_suspended/,
  );
  assert.equal(f.deliveries.length, 0);
  f.control.active = true;
  f.control.fail = true;
  assert.deepEqual(await f.reminders.deliver(client, "upcoming_7d", "QA"), {
    sent: false,
    failed: true,
  });
  f.control.recent = true;
  assert.equal(
    (await f.reminders.deliver(client, "upcoming_7d", "QA")).reason,
    "rate_limited_24h",
  );
  assert.equal(f.deliveries.length, 1);
  assert(!JSON.stringify(f.queries).includes("private-provider-secret"));
});

test("Tenant reminder routes scope settings/history and test sends to the logged-in user's DB phone", async () => {
  const f = fixture();
  const app = express();
  app.use(express.json(), (req, _res, next) => {
    req.user = { id: 21 };
    next();
  });
  registerBillingReminderRoutes(app, { ...f, rate: () => {} });
  app.use((error, _req, res, _next) => {
    void _next;
    res
      .status(error.status || 500)
      .json({ error: error.status ? error.message : "Internal error" });
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    const update = await fetch(base + "/api/billing/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reminders_enabled: false,
        days_before: 7,
        days_after: [3, 7],
        message_template: "Hola {{nombre}}",
      }),
    });
    assert.equal(update.status, 200);
    const query = f.queries.find(({ sql }) =>
      sql.startsWith("UPDATE tc_tenant_billing_settings"),
    );
    assert.equal(query.params[4], 2);
    await fetch(base + "/api/billing/reminders");
    const history = f.queries.find(({ sql }) => sql.startsWith("SELECT r.id"));
    assert(history.sql.includes("WHERE r.tenant_id=$1"));
    assert.deepEqual(history.params, [2]);
    const response = await fetch(base + "/api/billing/reminders/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenant_id: 3,
        user_id: 32,
        phone: "+525550100999",
      }),
    });
    assert.equal(response.status, 200);
    assert.equal(f.deliveries[0].tenantId, 2);
    assert.equal(f.deliveries[0].client.phone, "+525550100121");
    assert.equal(f.deliveries[0].client.user_id, 21);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
