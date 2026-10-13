import test from "node:test";
import assert from "node:assert/strict";
import { registerMobileAppRoutes, createPushSender } from "./mobile-app.js";
import express from "express";

async function fixture(overrides = {}) {
  const calls = [],
    sent = [],
    tokens = [
      { token: "valid-token", attributes: {} },
      { token: "muted-token", attributes: { notificationsEnabled: false } },
    ];
  const user = { id: 7, deviceLimit: -1, ...overrides.user };
  const query = async (sql, args) => {
    calls.push({ sql, args });
    if (overrides.query) {
      const result = await overrides.query(sql, args);
      if (result) return result;
    }
    if (sql.includes("SELECT DISTINCT userid"))
      return { rows: [{ user_id: 7 }] };
    if (sql.includes("SELECT t.token")) return { rows: tokens };
    if (sql.includes("SELECT d.id")) return { rows: overrides.existing || [] };
    if (sql.includes("SELECT userid"))
      return { rows: overrides.owners || [{ userid: 7 }] };
    if (sql.includes("count(*)"))
      return {
        rows: [
          {
            count: sql.includes("created_at>")
              ? overrides.recent || 0
              : overrides.count || 0,
          },
        ],
      };
    if (sql.includes("SELECT a.device_id"))
      return {
        rows: [
          {
            device_id: 12,
            tracking_config: {
              interval: 60000,
              distance: 50,
              priority: "HIGH_ACCURACY",
            },
          },
        ],
      };
    return { rows: [], rowCount: 0 };
  };
  const app = express();
  app.use(express.json());
  registerMobileAppRoutes(app, {
    pool: { query },
    config: {
      serviceToken: "internal-test",
      ...(overrides.noSender
        ? {}
        : {
            pushSender: async (messages) => {
              sent.push(...messages);
              return { sent: messages.length, invalidTokens: ["bad-token"] };
            },
          }),
    },
    authenticate: (req, _res, next) => {
      req.user = user;
      req.auth = { Cookie: "JSESSIONID=fixture" };
      next();
    },
    traccar: async (path, auth, options) => {
      calls.push({ path, auth, options });
      return path === "/api/devices" ? { id: 12 } : null;
    },
    transaction: async (action) => action({ query }),
  });
  app.use((error, _req, res, _next) => {
    void _next;
    res.status(error.status || 500).json({ error: error.message });
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  return {
    calls,
    sent,
    user,
    async request(path, body, headers = {}, method = "POST") {
      const response = await fetch(
        "http://127.0.0.1:" + server.address().port + "/api/app/" + path,
        {
          method,
          headers: { "Content-Type": "application/json", ...headers },
          ...(body ? { body: JSON.stringify(body) } : {}),
        },
      );
      return { status: response.status, body: await response.json() };
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
const device = {
  uniqueId: "android-7-1234567890abcdef",
  name: "Fixture",
  model: "Test",
  platform: "android",
  osVersion: "14",
  appVersion: "1.0.0",
};
const cookie = { Cookie: "JSESSIONID=fixture" };
const internal = { Authorization: "Bearer internal-test" };
test("mobile endpoints require cookie; unregister cannot delete another user's token", async () => {
  const f = await fixture();
  try {
    assert.equal(
      (
        await f.request("register-push", {
          fcmToken: "fixture",
          platform: "android",
        })
      ).status,
      401,
    );
    assert.equal(
      (await f.request("unregister-push", { fcmToken: "fixture" }, cookie))
        .status,
      200,
    );
    assert.deepEqual(f.calls.find((c) => c.sql?.startsWith("DELETE")).args, [
      "fixture",
      7,
    ]);
  } finally {
    await f.close();
  }
});
test("register validates owner prefix, quota, readonly and existing ownership", async () => {
  for (const [override, payload, expected] of [
    [{}, { ...device, uniqueId: "android-8-1234567890abcdef" }, 400],
    [{ user: { deviceLimit: 1 }, count: 1 }, device, 403],
    [{ user: { readonly: true } }, device, 403],
    [{ recent: 5 }, device, 429],
    [{ existing: [{ id: 12, app_owner: 8 }] }, device, 409],
    [{ existing: [{ id: 12 }], owners: [{ userid: 8 }] }, device, 409],
  ]) {
    const f = await fixture(override);
    try {
      assert.equal(
        (await f.request("register-device", payload, cookie)).status,
        expected,
      );
      assert.equal(f.calls.filter((c) => c.path === "/api/devices").length, 0);
    } finally {
      await f.close();
    }
  }
});
test("device registration assigns permissions; retries are idempotent", async () => {
  const f = await fixture();
  try {
    const response = await f.request("register-device", device, cookie);
    assert.equal(response.status, 200);
    assert.equal(response.body.deviceId, 12);
    assert.equal(response.body.osmandPath, "/osmand");
    assert.ok(f.calls.some((c) => c.sql?.includes("pg_advisory_xact_lock")));
    const permission = f.calls.find((c) => c.path === "/api/permissions");
    assert.deepEqual(JSON.parse(permission.options.body), {
      userId: 7,
      deviceId: 12,
    });
  } finally {
    await f.close();
  }
  const retry = await fixture({
    existing: [{ id: 12, app_owner: 7 }],
    recent: 5,
  });
  try {
    assert.equal(
      (await retry.request("register-device", device, cookie)).status,
      200,
    );
    assert.equal(retry.calls.filter((c) => c.path).length, 0);
  } finally {
    await retry.close();
  }
});
test("creation failure compensates only newly created device", async () => {
  const f = await fixture({
    query: async (sql) => {
      if (sql.startsWith("INSERT INTO tc_app_device"))
        throw Error("database failure");
    },
  });
  try {
    assert.equal(
      (await f.request("register-device", device, cookie)).status,
      500,
    );
    assert.ok(
      f.calls.some(
        (c) => c.path === "/api/devices/12" && c.options.method === "DELETE",
      ),
    );
  } finally {
    await f.close();
  }
});
test("internal push rejects session credentials and ambiguous targets", async () => {
  const f = await fixture();
  try {
    assert.equal(
      (
        await f.request(
          "send-push",
          { userId: 7, title: "Test", body: "Test" },
          cookie,
        )
      ).status,
      401,
    );
    assert.equal(
      (
        await f.request(
          "send-push",
          { userId: 7, deviceId: 12, title: "Test", body: "Test" },
          internal,
        )
      ).status,
      400,
    );
  } finally {
    await f.close();
  }
});
test("push resolves device recipients, honors muted preference and invalidates dead tokens", async () => {
  const f = await fixture();
  try {
    const response = await f.request(
      "send-push",
      {
        deviceId: 12,
        title: "Test",
        body: "Ignition",
        data: { type: "ignitionOn" },
      },
      internal,
    );
    assert.deepEqual(response.body, { sent: 1 });
    assert.equal(f.sent.length, 1);
    assert.equal(f.sent[0].token, "valid-token");
    assert.equal(f.sent[0].android.priority, "high");
    assert.deepEqual(f.sent[0].notification, {
      title: "Test",
      body: "Ignition",
    });
    assert.equal(f.sent[0].android.notification.channelId, "vigilateh_alerts");
    assert.equal(f.sent[0].android.notification.sound, "default");
    assert.equal(f.sent[0].android.notification.priority, "high");
    assert.ok(f.calls.some((c) => c.sql?.includes("SET invalid=true")));
  } finally {
    await f.close();
  }
});
test("missing Firebase account degrades without failing requests", async () => {
  const messages = [];
  const sender = await createPushSender(
    { firebaseServiceAccount: "Z:/nonexistent-account.json" },
    (value) => messages.push(value),
  );
  assert.equal(messages.length, 1);
  assert.deepEqual(await sender([]), {
    sent: 0,
    reason: "no_service_account",
    invalidTokens: [],
  });
  const f = await fixture({ noSender: true });
  try {
    assert.deepEqual(
      (
        await f.request(
          "send-push",
          { userId: 7, title: "Test", body: "Test" },
          internal,
        )
      ).body,
      { sent: 0, reason: "no_service_account" },
    );
  } finally {
    await f.close();
  }
});
test("tracking config rejects invalid intervals and persists only owned device", async () => {
  const f = await fixture();
  try {
    assert.equal(
      (
        await f.request(
          "tracking-config",
          { interval: 1, distance: 50, priority: "HIGH_ACCURACY" },
          cookie,
          "PATCH",
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await f.request(
          "tracking-config",
          { interval: 60000, distance: 50, priority: "HIGH_ACCURACY" },
          cookie,
          "PATCH",
        )
      ).status,
      200,
    );
    assert.equal(
      f.calls.find((c) => c.sql?.startsWith("UPDATE tc_app_device")).args[0],
      12,
    );
  } finally {
    await f.close();
  }
});
