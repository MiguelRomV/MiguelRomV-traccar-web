import test from "node:test";
import assert from "node:assert/strict";
import process from "node:process";
import fs from "node:fs/promises";
import { Pool, types } from "pg";
import { createApp } from "./api.js";
import {
  createBillingReminders,
  normalizePhone,
  reminderType,
  renderReminder,
  validateSettings,
} from "./billing-reminders.js";
const settings = {
  reminders_enabled: true,
  days_before: 7,
  days_after: [3, 7],
  message_template: "Hola {{nombre}}, vence {{fecha}}",
};
test("Configured calendar rules, phone normalization and safe placeholders", () => {
  assert.deepEqual(
    [7, 0, -3, -7, 1].map((n) => reminderType(n, settings)),
    ["upcoming_7d", "due_today", "overdue_3d", "overdue_7d", null],
  );
  assert.equal(
    reminderType(-5, { ...settings, days_after: [2, 5] }),
    "overdue_7d",
  );
  assert.equal(normalizePhone("(555) 010-0100"), "+525550100100");
  assert.throws(() => normalizePhone("not-a-phone"));
  assert.equal(
    renderReminder(settings.message_template, {
      name: "QA",
      due_date: "2026-10-18",
    }),
    "Hola QA, vence 18/10/2026",
  );
  assert.throws(() => validateSettings({ ...settings, days_after: [3, 3] }));
  assert.throws(() =>
    validateSettings({ ...settings, message_template: "{{password}}" }),
  );
  assert.deepEqual(
    validateSettings({ ...settings, days_after: [7, 3] }).days_after,
    [3, 7],
  );
});
test(
  "Real PostgreSQL: disabled guard, four rules, concurrency, cycles, rate limit, failures and authorization",
  { skip: !process.env.REMINDERS_TEST_DB_URL },
  async () => {
    types.setTypeParser(1082, (value) => value);
    const pool = new Pool({
      connectionString: process.env.REMINDERS_TEST_DB_URL,
      options: "-c timezone=America/Mexico_City",
    });
    let server;
    try {
      await pool.query(
        "CREATE TABLE tc_users(id INT PRIMARY KEY,name TEXT,phone TEXT,administrator BOOLEAN DEFAULT false,disabled BOOLEAN DEFAULT false);CREATE TABLE tc_billing_subscriptions(id SERIAL PRIMARY KEY,user_id INT REFERENCES tc_users(id),due_date DATE,status TEXT DEFAULT 'active',suspended BOOLEAN DEFAULT false)",
      );
      const migration = await fs.readFile(
        new URL("./migrations/009_billing_reminders.sql", import.meta.url),
        "utf8",
      );
      await pool.query(migration);
      await pool.query(migration);
      assert.equal(
        (await pool.query("SELECT count(*)::int AS n FROM tc_billing_settings"))
          .rows[0].n,
        1,
      );
      await pool.query(
        "INSERT INTO tc_users(id,name,phone,administrator) VALUES(1,'QA admin','+525550100100',true),(2,'QA upcoming','+525550100101',false),(3,'QA today','+525550100102',false),(4,'QA overdue3','+525550100103',false),(5,'QA overdue7','+525550100104',false),(6,'QA ignored','+525550100105',false);INSERT INTO tc_billing_subscriptions(user_id,due_date) VALUES(2,CURRENT_DATE+7),(3,CURRENT_DATE),(4,CURRENT_DATE-3),(5,CURRENT_DATE-7),(6,CURRENT_DATE+2)",
      );
      const deliveries = [];
      const engine = createBillingReminders({
        pool,
        config: {
          dryRun: false,
          notifyTransport: async (value) => {
            deliveries.push(value);
          },
        },
      });
      assert.deepEqual(await engine.run(), { sent: 0, skipped: true });
      assert.equal(deliveries.length, 0);
      await pool.query("UPDATE tc_billing_settings SET reminders_enabled=true");
      const parallel = await Promise.all([engine.run(), engine.run()]);
      assert.equal(
        parallel.reduce((n, v) => n + v.sent, 0),
        4,
      );
      assert.equal(deliveries.length, 4);
      assert.equal((await engine.run()).sent, 0);
      assert.equal(deliveries.length, 4);
      assert.equal(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM tc_billing_reminders WHERE success",
          )
        ).rows[0].n,
        4,
      );
      const client = (
        await pool.query(
          "SELECT 2 AS user_id,1 AS subscription_id,'QA' AS name,'+525550100101' AS phone,to_char(CURRENT_DATE+8,'YYYY-MM-DD') AS due_date",
        )
      ).rows[0];
      assert.equal(
        (await engine.deliver(client, "upcoming_7d", "QA")).reason,
        "rate_limited_24h",
      );
      await pool.query(
        "UPDATE tc_billing_reminders SET sent_at=NOW()-INTERVAL '25 hours' WHERE user_id=2",
      );
      const cycle = await Promise.all([
        engine.deliver(client, "upcoming_7d", "QA"),
        engine.deliver(client, "upcoming_7d", "QA"),
      ]);
      assert.equal(cycle.filter((v) => v.sent).length, 1);
      assert.equal(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM tc_billing_reminders WHERE user_id=2",
          )
        ).rows[0].n,
        2,
      );
      const failing = createBillingReminders({
        pool,
        config: {
          dryRun: false,
          notifyTransport: async () => {
            throw new Error("private upstream details");
          },
        },
      });
      const fake = { ...client, user_id: 6, subscription_id: 5 };
      assert.equal(
        (await failing.deliver(fake, "due_today", "QA")).failed,
        true,
      );
      assert.equal(
        (await failing.deliver(fake, "due_today", "QA")).reason,
        "rate_limited_24h",
      );
      const failed = (
        await pool.query(
          "SELECT success,error FROM tc_billing_reminders WHERE user_id=6",
        )
      ).rows[0];
      assert.equal(failed.success, false);
      assert.ok(!failed.error.includes("private upstream"));
      const dry = createBillingReminders({
        pool,
        config: {
          dryRun: true,
          notifyTransport: () => {
            throw new Error("must not send");
          },
        },
      });
      assert.equal((await dry.deliver(fake, "due_today", "QA")).dryRun, true);
      const app = createApp({
        pool,
        config: {
          bffEnabled: false,
          dryRun: true,
          traccarUrl: "http://qa.invalid",
        },
        request: async (_url, options) =>
          Response.json({
            id: options.headers.Authorization === "Bearer admin" ? 1 : 2,
            administrator: options.headers.Authorization === "Bearer admin",
          }),
      });
      server = app.listen(0, "127.0.0.1");
      await new Promise((resolve) => server.once("listening", resolve));
      const url = "http://127.0.0.1:" + server.address().port;
      for (const [token, expected] of [
        ["", 401],
        ["client", 403],
        ["admin", 200],
      ]) {
        const response = await fetch(url + "/api/billing/settings", {
          headers: token ? { Authorization: "Bearer " + token } : {},
        });
        assert.equal(response.status, expected);
      }
      const response = await fetch(url + "/api/billing/reminders/test", {
        method: "POST",
        headers: {
          Authorization: "Bearer admin",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ user_id: 2, phone: "ignored" }),
      });
      assert.equal(response.status, 200);
      assert.equal((await response.json()).dryRun, true);
    } finally {
      if (server) await new Promise((resolve) => server.close(resolve));
      await pool.end();
    }
  },
);
