import test from "node:test";
import assert from "node:assert/strict";
import { createApp, deviceType } from "./api.js";

const fixture = async (dryRun = true) => {
  const calls = [];
  const deliveries = [];
  const pool = {
    query: async (sql, args) => {
      calls.push({ sql, args });
      return {
        rows: sql.includes("count(*)") ? [{ count: "0" }] : [{ id: 1 }],
        rowCount: 1,
      };
    },
  };
  const request = async (url, options) => {
    if (new URL(url).hostname === "evolution.invalid")
      return Response.json({ instance: { state: "open" } });
    const token = options.headers.Authorization;
    const user =
      token === "Bearer admin"
        ? { id: 1, name: "Test admin", administrator: true }
        : { id: 2, name: "Test client", administrator: false };
    if (token === "Bearer invalid") return new Response("{}", { status: 401 });
    return Response.json(
      new URL(url).pathname === "/api/session"
        ? user
        : url.endsWith("/api/devices")
          ? [{ id: 3 }]
          : url.endsWith("/api/users")
            ? [
                {
                  id: 2,
                  name: "Test client",
                  email: "test@example.invalid",
                  phone: "+525550100100",
                  administrator: false,
                },
              ]
            : [],
    );
  };
  const app = createApp({
    pool,
    request,
    config: {
      bffEnabled: false,
      traccarUrl: "http://test.invalid",
      dryRun,
      evolutionUrl: "http://evolution.invalid",
      evolutionApiKey: "fixture",
      evolutionInstance: "vigilateh",
      emailConfigured: true,
      notifyTransport: async (message) => deliveries.push(message),
      serviceToken: "fixture",
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  return {
    calls,
    deliveries,
    url: "http://127.0.0.1:" + server.address().port,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
};
test("Admin authorization: anonymous 401, client 403, admin 200, invalid 401", async () => {
  const f = await fixture();
  try {
    for (const [token, expected] of [
      ["", 401],
      ["client", 403],
      ["admin", 200],
      ["invalid", 401],
    ]) {
      const r = await fetch(f.url + "/api/billing/plans", {
        headers: token ? { Authorization: "Bearer " + token } : {},
      });
      assert.equal(r.status, expected);
    }
  } finally {
    await f.close();
  }
});
test("Audit identity comes from validated session, body cannot impersonate", async () => {
  const f = await fixture();
  try {
    const r = await fetch(f.url + "/api/billing/auth/log-success", {
      method: "POST",
      headers: {
        Authorization: "Bearer client",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ user_id: 999 }),
    });
    assert.equal(r.status, 201);
    assert.equal(f.calls.at(-1).args[0], 2);
  } finally {
    await f.close();
  }
});
test("Command history enforces device access and RAW admin role", async () => {
  const f = await fixture();
  try {
    const headers = {
      Authorization: "Bearer client",
      "Content-Type": "application/json",
    };
    for (const body of [{ device_id: 99 }, { device_id: 3, type: "custom" }]) {
      const r = await fetch(f.url + "/api/commands/history", {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
      assert.equal(r.status, 403);
    }
    const r = await fetch(f.url + "/api/commands/history?deviceId=99", {
      headers,
    });
    assert.equal(r.status, 403);
  } finally {
    await f.close();
  }
});
test("Device parser identifies common platforms", () => {
  assert.equal(deviceType("Windows NT"), "Windows");
  assert.equal(deviceType("Android"), "Android");
  assert.equal(deviceType("iPhone"), "iOS");
});

test("DRY_RUN suppresses transport; configured transport uses fake adapter and client rate limit", async () => {
  for (const dryRun of [true, false]) {
    const f = await fixture(dryRun);
    try {
      for (let i = 0; i < 4; i++) {
        const r = await fetch(f.url + "/api/billing/clients/2/notify", {
          method: "POST",
          headers: {
            Authorization: "Bearer admin",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            channel: i % 2 ? "email" : "whatsapp",
            message: "Synthetic test",
          }),
        });
        assert.equal(r.status, i === 3 ? 429 : 200);
      }
      assert.equal(f.deliveries.length, dryRun ? 0 : 3);
    } finally {
      await f.close();
    }
  }
});

test("Malformed bodies and fractional offsets rejected", async () => {
  const f = await fixture();
  try {
    const body = await fetch(f.url + "/api/billing/auth/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "[]",
    });
    assert.equal(body.status, 400);
    const r = await fetch(f.url + "/api/commands/history?offset=0.5", {
      headers: { Authorization: "Bearer client" },
    });
    assert.equal(r.status, 400);
  } finally {
    await f.close();
  }
});
