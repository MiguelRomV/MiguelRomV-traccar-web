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
  const user = {
    id: 7,
    administrator: true,
    deviceLimit: -1,
    ...overrides.user,
  };
  const query = async (sql, args) => {
    calls.push({ sql, args });
    if (overrides.query) {
      const result = await overrides.query(sql, args);
      if (result) return result;
    }
    if (sql.includes("SELECT DISTINCT userid"))
      return { rows: [{ user_id: 7 }] };
    if (sql.includes("SELECT t.token")) return { rows: tokens };
    if (sql.includes("SELECT token FROM tc_user_push_tokens"))
      return { rows: [{ token: "valid-token" }] };
    if (sql.includes("SELECT name FROM tc_users"))
      return { rows: [{ name: "Fixture" }] };
    if (sql.includes("SELECT d.id,d.uniqueid"))
      return { rows: overrides.assignments || [] };
    if (sql.includes("SELECT d.id")) return { rows: overrides.existing || [] };
    if (sql.includes("SELECT a.device_id") && !sql.includes("tracking_config"))
      return { rows: overrides.assigned || [] };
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
              if (overrides.pushFailure)
                throw Error("push provider unavailable");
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
    authorizeMobileUser: async (req, userId) => {
      if (!req.user.administrator)
        throw Object.assign(Error("admin_required"), { status: 403 });
      if (userId !== 7)
        throw Object.assign(Error("user_outside_tenant"), { status: 404 });
      return { tenantId: 4, rootGroupId: 9 };
    },
    assertMobileDeviceQuota: async (_req, tenantId) => {
      calls.push({ quotaTenant: tenantId });
      if (overrides.quota)
        throw Object.assign(Error("quota_devices_exceeded"), { status: 400 });
    },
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
        "http://127.0.0.1:" +
          server.address().port +
          (path.startsWith("/") ? path : "/api/app/" + path),
        {
          method,
          headers: { "Content-Type": "application/json", ...headers },
          ...(body ? { body: JSON.stringify(body) } : {}),
        },
      );
      return {
        status: response.status,
        body: response.headers.get("content-type")?.includes("application/json")
          ? await response.json()
          : await response.text(),
      };
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
const device = { userId: 7, androidId: "1234567890abcdef" };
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
test("legacy self-registration route is absent", async () => {
  const f = await fixture();
  try {
    assert.equal(
      (await f.request("register-device", device, cookie)).status,
      404,
    );
  } finally {
    await f.close();
  }
});
test("manual registration enforces role, tenant, Android ID, quota and duplicates", async () => {
  for (const [override, payload, expected] of [
    [{}, { ...device, androidId: "invalid" }, 400],
    [{ user: { administrator: false } }, device, 403],
    [{}, { ...device, userId: 8 }, 404],
    [{ quota: true }, device, 400],
    [{ existing: [{ id: 12 }] }, device, 409],
    [{ assigned: [{ device_id: 13 }] }, device, 409],
  ]) {
    const f = await fixture(override);
    try {
      assert.equal(
        (await f.request("/api/admin/register-mobile-device", payload, cookie))
          .status,
        expected,
      );
      assert.equal(f.calls.filter((c) => c.path === "/api/devices").length, 0);
    } finally {
      await f.close();
    }
  }
});
test("manual registration assigns phone device to tenant/user and pushes data-only", async () => {
  const f = await fixture();
  try {
    const response = await f.request(
      "/api/admin/register-mobile-device",
      device,
      cookie,
    );
    assert.equal(response.status, 200);
    assert.equal(response.body.deviceId, 12);
    assert.equal(response.body.uniqueId, "android-1234567890abcdef");
    assert.equal(response.body.tenantId, 4);
    assert.ok(f.calls.some((c) => c.sql?.includes("pg_advisory_xact_lock")));
    assert.equal(f.calls.find((c) => c.quotaTenant).quotaTenant, 4);
    const create = JSON.parse(
      f.calls.find((c) => c.path === "/api/devices").options.body,
    );
    assert.deepEqual(create.attributes, {
      mobileDevice: true,
      androidDevice: true,
      tenant_id: 4,
    });
    assert.equal(create.groupId, 9);
    assert.equal(create.category, "phone");
    assert.deepEqual(
      JSON.parse(
        f.calls.find((c) => c.path === "/api/permissions").options.body,
      ),
      { userId: 7, deviceId: 12 },
    );
    assert.equal(f.sent[0].data.type, "device_registered");
    assert.equal(f.sent[0].data.androidId, device.androidId);
    assert.equal(f.sent[0].data.userId, "7");
    assert.equal(f.sent[0].notification, undefined);
  } finally {
    await f.close();
  }
});
test("creation failure compensates newly created device", async () => {
  const f = await fixture({
    query: async (sql) => {
      if (sql.startsWith("INSERT INTO tc_app_device"))
        throw Error("database failure");
    },
  });
  try {
    assert.equal(
      (await f.request("/api/admin/register-mobile-device", device, cookie))
        .status,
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
test("push outage preserves the committed assignment for polling recovery", async () => {
  const f = await fixture({ pushFailure: true });
  try {
    const response = await f.request(
      "/api/admin/register-mobile-device",
      device,
      cookie,
    );
    assert.equal(response.status, 200);
    assert.equal(response.body.push.reason, "push_unavailable");
    assert.equal(
      f.calls.filter((c) => c.options?.method === "DELETE").length,
      0,
    );
  } finally {
    await f.close();
  }
});
test("device-status is cookie authenticated and scoped to current user plus permission", async () => {
  const f = await fixture({
    assignments: [
      { id: 12, uniqueid: "android-" + device.androidId, tenant_id: "4" },
    ],
  });
  try {
    const path = "device-status?androidId=" + device.androidId;
    assert.equal((await f.request(path, null, {}, "GET")).status, 401);
    const result = await f.request(path, null, cookie, "GET");
    assert.equal(result.body.registered, true);
    assert.equal(result.body.deviceId, 12);
    assert.equal(result.body.userId, 7);
    const q = f.calls.find((c) => c.sql?.includes("SELECT d.id,d.uniqueid"));
    assert.deepEqual(q.args, [7, "android-" + device.androidId]);
    assert.ok(q.sql.includes("JOIN tc_user_device"));
  } finally {
    await f.close();
  }
  const absent = await fixture();
  try {
    assert.deepEqual(
      (
        await absent.request(
          "device-status?androidId=" + device.androidId,
          null,
          cookie,
          "GET",
        )
      ).body,
      { registered: false },
    );
  } finally {
    await absent.close();
  }
});
test("delete-mobile-device checks tenant and sends deletion lifecycle", async () => {
  const f = await fixture({
    assignments: [{ id: 12, uniqueid: "android-" + device.androidId }],
  });
  try {
    assert.equal(
      (await f.request("/api/admin/mobile-device/8", null, cookie, "DELETE"))
        .status,
      404,
    );
    assert.equal(
      (await f.request("/api/admin/mobile-device/7", null, cookie, "DELETE"))
        .status,
      200,
    );
    assert.ok(
      f.calls.some(
        (c) => c.path === "/api/devices/12" && c.options.method === "DELETE",
      ),
    );
    assert.equal(f.sent[0].data.type, "device_deleted");
    assert.equal(f.sent[0].data.androidId, device.androidId);
    assert.equal(f.sent[0].notification, undefined);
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
