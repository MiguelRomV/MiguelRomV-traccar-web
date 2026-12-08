import test from "node:test";
import assert from "node:assert/strict";
import { billingDeliveryStatus } from "./billing-delivery.js";
import { createApp } from "./api.js";
test("Delivery status distinguishes missing config, simulation, connection state and outages without secrets", async () => {
  const config = {
    dryRun: false,
    evolutionUrl: "http://qa.invalid",
    evolutionApiKey: "private-fixture",
    evolutionInstance: "vigilateh",
    notifyTransport: async () => {},
  };
  assert.equal(
    (await billingDeliveryStatus({ dryRun: false })).whatsapp.reason,
    "configuration",
  );
  let calls = 0;
  assert.equal(
    (
      await billingDeliveryStatus({ ...config, dryRun: true }, () => {
        calls++;
      })
    ).dryRun,
    true,
  );
  assert.equal(calls, 0);
  for (const state of ["open", "close", "connecting"]) {
    const value = await billingDeliveryStatus(config, async () =>
      Response.json({ instance: { state } }),
    );
    assert.equal(value.whatsapp.available, state === "open");
    assert.ok(!JSON.stringify(value).includes(config.evolutionApiKey));
  }
  const down = await billingDeliveryStatus(config, async () => {
    throw Error("private upstream response");
  });
  assert.equal(down.whatsapp.available, false);
  assert.equal(down.whatsapp.state, "unknown");
});
test("Missing client phone and missing current admin phone return actionable errors, never call transport", async () => {
  let sent = 0;
  const app = createApp({
    pool: {
      query: async () => ({
        rows: [{ user_id: 1, name: "Admin QA", phone: null }],
        rowCount: 1,
      }),
    },
    config: {
      bffEnabled: false,
      traccarUrl: "http://qa.invalid",
      dryRun: false,
      serviceToken: "fixture",
      notifyTransport: async () => {
        sent++;
      },
    },
    request: async (url) =>
      Response.json(
        new URL(url).pathname === "/api/session"
          ? { id: 1, administrator: true }
          : [{ id: 2, name: "Client QA", administrator: false, phone: "" }],
      ),
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    for (const [path, body, message] of [
      [
        "/api/billing/clients/2/notify",
        { channel: "whatsapp", message: "QA" },
        "Este cliente no tiene teléfono configurado. Edítalo primero.",
      ],
      [
        "/api/billing/reminders/test",
        {},
        "Configura tu teléfono en Ajustes → Cuenta primero.",
      ],
    ]) {
      const res = await fetch(base + path, {
        method: "POST",
        headers: {
          Authorization: "Bearer admin",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      assert.equal(res.status, 400);
      assert.equal((await res.json()).error, message);
    }
    assert.equal(sent, 0);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
