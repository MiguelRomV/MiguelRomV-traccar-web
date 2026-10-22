import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { WebSocket } from "ws";
import { Buffer } from "node:buffer";
import ExcelJS from "exceljs";
import { bffFixture } from "./bff-fixture.js";
const openSocket = (url, cookie) =>
  new Promise((resolve, reject) => {
    const ws = new WebSocket(url.replace("http:", "ws:") + "/api/socket", {
      headers: cookie ? { Cookie: cookie } : {},
    });
    ws.once("open", () => resolve(ws));
    ws.once("error", reject);
  });

test(
  "Super map WebSocket sends global snapshots and closes when Super scope is revoked",
  { timeout: 10000 },
  async () => {
    let superRole = true,
      version = 0;
    const f = await bffFixture({
      tenantAccess: { resolve: async () => ({ isSuperAdmin: superRole }) },
      globalMapSnapshot: async () => ({
        globalSnapshot: true,
        devices: [{ id: 900, tenantId: 7, name: "Global QA" }],
        positions: [{ deviceId: 900, latitude: ++version, longitude: 0 }],
      }),
    });
    try {
      const ws = await openSocket(f.url, await f.login());
      const read = () =>
        new Promise((resolve) =>
          ws.once("message", (data) => resolve(JSON.parse(data))),
        );
      const first = await read();
      assert.equal(first.devices[0].tenantId, 7);
      const second = await read();
      assert(second.positions[0].latitude > first.positions[0].latitude);
      superRole = false;
      await new Promise((resolve) => ws.once("close", resolve));
      assert.equal(ws.readyState, 3);
    } finally {
      await f.close();
    }
  },
);

test("BFF epoch binds credentials, rejects missing/stale/forged cookies and cannot refresh revoked session", async () => {
  const f = await bffFixture();
  try {
    const a = await f.login(),
      b = await f.login();
    const get = (cookie) =>
      fetch(f.url + "/api/devices", { headers: { Cookie: cookie } });
    assert.equal(
      (await get(a.replace(/; vigilateh_epoch=\d+/, ""))).status,
      401,
    );
    assert.equal((await get(a)).status, 200);
    assert.equal(
      (await fetch(f.url + "/api/admin/whatsapp/status")).status,
      401,
    );
    assert.equal(
      (
        await fetch(f.url + "/api/admin/whatsapp/status", {
          headers: { Cookie: a },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(f.url + "/api/admin/whatsapp/reconnect", {
          method: "POST",
          headers: { Cookie: a },
        })
      ).status,
      403,
    );
    const revoked = await fetch(f.url + "/api/billing/auth/revoke-others", {
      method: "POST",
      headers: { Cookie: a },
    });
    assert.equal(revoked.status, 200);
    assert.equal((await revoked.json()).epoch, "1");
    const current = a.replace("vigilateh_epoch=0", "vigilateh_epoch=1");
    assert.equal((await get(current)).status, 200);
    assert.equal((await get(b)).status, 401);
    assert.equal(
      (await get(b.replace("vigilateh_epoch=0", "vigilateh_epoch=1"))).status,
      401,
    );
    assert.equal(
      (await fetch(f.url + "/api/session", { headers: { Cookie: b } })).status,
      401,
    );
    assert.equal(
      (
        await fetch(f.url + "/api/session", {
          headers: { Cookie: b.split(";")[0] },
        })
      ).status,
      401,
    );
    assert.equal((await get(await f.login())).status, 200);
    assert.equal(f.audits.length, 1);
    assert.equal((await fetch(f.url + "/api/session/anything")).status, 401);
    assert.equal(
      (await fetch(f.url + `/api/mirror/${"a".repeat(48)}/public`)).status,
      404,
    );
    assert.equal((await fetch(f.url + "/api/mirror/list")).status, 401);
    assert.equal(
      (
        await fetch(f.url + `/api/mirror/${"a".repeat(48)}/public`, {
          method: "POST",
        })
      ).status,
      401,
    );
    assert.equal(
      (await fetch(f.url + "/API/commands/send", { method: "POST" })).status,
      404,
    );
  } finally {
    await f.close();
  }
});
test("WebSocket upgrade rejects missing/old epoch; revoke closes active sockets and current caller reconnects", async () => {
  const f = await bffFixture();
  try {
    const a = await f.login(),
      b = await f.login();
    await assert.rejects(openSocket(f.url, a.split(";")[0]));
    const wsA = await openSocket(f.url, a),
      wsB = await openSocket(f.url, b);
    const closed = Promise.all([
      new Promise((r) => wsA.once("close", r)),
      new Promise((r) => wsB.once("close", r)),
    ]);
    const r = await fetch(f.url + "/api/billing/auth/revoke-others", {
      method: "POST",
      headers: { Cookie: a },
    });
    assert.equal((await r.json()).sockets_closed, 2);
    await closed;
    await assert.rejects(openSocket(f.url, b));
    const current = await openSocket(
      f.url,
      a.replace("vigilateh_epoch=0", "vigilateh_epoch=1"),
    );
    current.terminate();
  } finally {
    await f.close();
  }
});
test("Transparent REST, XLSX integrity, HLS first chunk, segment and binary/multipart/JSON uploads", async () => {
  const f = await bffFixture();
  try {
    const cookie = await f.login();
    const headers = { Cookie: cookie };
    const refreshed = await fetch(f.url + "/api/cookie-refresh", { headers });
    assert.equal(refreshed.status, 200);
    assert(
      refreshed.headers
        .getSetCookie()
        .some((c) => c.startsWith("vigilateh_epoch=0;")),
    );
    assert(
      refreshed.headers.getSetCookie().some((c) => c.startsWith("JSESSIONID=")),
    );
    assert.equal(
      (await (await fetch(f.url + "/api/devices", { headers })).json())[0].id,
      7,
    );
    const download = await fetch(f.url + "/api/reports/trips", { headers });
    const buffer = Buffer.from(await download.arrayBuffer());
    assert.deepEqual(buffer, f.xlsx);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    assert.equal(workbook.worksheets[0].getCell("A1").value, "Vehículo");
    const stream = await fetch(f.url + "/api/stream/1/1/live.m3u8", {
      headers,
    });
    const reader = stream.body.getReader();
    assert.equal(
      new TextDecoder().decode((await reader.read()).value),
      "#EXTM3U\n",
    );
    await reader.cancel();
    assert.equal(
      (
        await fetch(f.url + "/api/stream/1/1/segment.ts", { headers })
      ).headers.get("content-type"),
      "video/mp2t",
    );
    for (const type of [
      "application/octet-stream",
      "application/json",
      "multipart/form-data; boundary=QA",
    ]) {
      const body =
        type === "application/json"
          ? Buffer.from(JSON.stringify({ data: "X".repeat(70000) }))
          : Buffer.alloc(70000, 88);
      const response = await fetch(f.url + "/api/server/file/qa", {
        method: "POST",
        headers: { ...headers, "Content-Type": type },
        body,
      });
      assert.equal(response.status, 200);
      const actual = await response.json();
      assert.equal(actual.length, body.length);
      assert.equal(
        actual.sha256,
        createHash("sha256").update(body).digest("hex"),
      );
    }
  } finally {
    await f.close();
  }
});
test("DB/Traccar outages fail closed with 503, exact public routes and origin guard", async () => {
  const f = await bffFixture();
  try {
    const cookie = await f.login();
    f.controls.authUnavailable = true;
    assert.equal(
      (await fetch(f.url + "/api/devices", { headers: { Cookie: cookie } }))
        .status,
      503,
    );
    assert.equal((await fetch(f.url + "/api/crm/health")).status, 200);
    assert.equal(
      (
        await fetch(f.url + "/api/session", {
          method: "POST",
          headers: { Origin: "https://other.invalid" },
        })
      ).status,
      403,
    );
    f.controls.authUnavailable = false;
    f.controls.dbUnavailable = true;
    assert.equal(
      (await fetch(f.url + "/api/devices", { headers: { Cookie: cookie } }))
        .status,
      503,
    );
    await assert.rejects(openSocket(f.url, cookie));
    f.controls.dbUnavailable = false;
    f.controls.disabled = true;
    assert.equal(
      (await fetch(f.url + "/api/devices", { headers: { Cookie: cookie } }))
        .status,
      401,
    );
  } finally {
    await f.close();
  }
});

test("Concurrent revocation only accepts the still-current session; cookie ambiguity and public-method bypass rejected", async () => {
  const f = await bffFixture();
  try {
    const a = await f.login(),
      b = await f.login();
    const responses = await Promise.all(
      [a, b].map((cookie) =>
        fetch(f.url + "/api/billing/auth/revoke-others", {
          method: "POST",
          headers: { Cookie: cookie },
        }),
      ),
    );
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 401]);
    assert.equal(f.epochs.get(1), 1);
    const fresh = await f.login();
    assert.equal(
      (
        await fetch(f.url + "/api/devices", {
          headers: { Cookie: fresh + "; vigilateh_epoch=1" },
        })
      ).status,
      400,
    );
    assert.equal(
      (await fetch(f.url + "/api/server", { method: "PUT" })).status,
      401,
    );
    assert.equal(
      (
        await fetch(f.url + "/api/" + encodeURIComponent("{".repeat(2000)), {
          headers: { Cookie: fresh },
        })
      ).status,
      404,
    );
    assert.equal(
      (await fetch(f.url + "/api/devices", { headers: { Cookie: fresh } }))
        .status,
      200,
    );
  } finally {
    await f.close();
  }
});

test("BFF exposes only public app version; session gates remain on mobile endpoints", async () => {
  const f = await bffFixture();
  try {
    const version = await fetch(f.url + "/api/app/version");
    assert.equal(version.status, 200);
    const metadata = await version.json();
    assert.match(metadata.sha256, /^[a-f0-9]{64}$/);
    for (const route of [
      "register-device",
      "register-push",
      "unregister-push",
      "send-push",
    ]) {
      const response = await fetch(f.url + "/api/app/" + route, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      assert.equal(response.status, 401, route);
    }
    const cookie = await f.login();
    const denied = await fetch(f.url + "/api/app/send-push", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(denied.status, 401);
    const result = await fetch(f.url + "/api/app/register-push", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        fcmToken: "fixture-push-token",
        platform: "android",
      }),
    });
    assert.equal(result.status, 200);
  } finally {
    await f.close();
  }
});

test("Upstream data 403/404/500 are preserved as endpoint errors, not session revocation", async () => {
  for (const [path, expected] of [
    ["forbidden-data", 403],
    ["missing-data", 404],
    ["upstream-server-error", 500],
  ]) {
    const f = await bffFixture();
    try {
      const cookie = await f.login();
      const response = await fetch(f.url + "/api/" + path, {
        headers: { Cookie: cookie },
      });
      assert.equal(response.status, expected);
      assert.notEqual((await response.json()).error, "no_session");
      assert.equal(
        (await fetch(f.url + "/api/devices", { headers: { Cookie: cookie } }))
          .status,
        200,
      );
    } finally {
      await f.close();
    }
  }
});

test("Super native event proxy elevates after role resolution; regular roles retain their session", async () => {
  let isSuperAdmin = true;
  const f = await bffFixture({
    serviceToken: "qa-service",
    tenantAccess: { resolve: async () => ({ isSuperAdmin }) },
  });
  try {
    const cookie = await f.login();
    let res = await fetch(f.url + "/api/events/900", {
      headers: { Cookie: cookie },
    });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), {
      privileged: true,
      cookieForwarded: false,
    });
    isSuperAdmin = false;
    res = await fetch(f.url + "/api/events/900", {
      headers: { Cookie: cookie },
    });
    assert.deepEqual(await res.json(), {
      privileged: false,
      cookieForwarded: true,
    });
  } finally {
    await f.close();
  }
});

test(
  "Manager WebSocket filters native events and removes revoked devices from snapshots",
  { timeout: 10000 },
  async () => {
    let assigned = [7],
      role = "MANAGER";
    const f = await bffFixture({
      tenantAccess: {
        resolve: async () => ({ role, isSuperAdmin: false }),
        assignedDeviceIds: async () => assigned,
      },
      globalMapSnapshot: async () => {
        throw new Error("must not use global data");
      },
      managerMapSnapshot: async () => ({
        globalSnapshot: true,
        devices: assigned.map((id) => ({ id })),
        positions: [],
      }),
    });
    try {
      const ws = await openSocket(f.url, await f.login());
      const read = () =>
        new Promise((resolve) =>
          ws.once("message", (data) => resolve(JSON.parse(data))),
        );
      assert.deepEqual((await read()).devices, [{ id: 7 }]);
      const events = read();
      f.controls.broadcast({
        events: [
          { id: 1, deviceId: 7 },
          { id: 2, deviceId: 99 },
        ],
        logs: [{ deviceId: 99 }],
        devices: [{ id: 99 }],
      });
      assert.deepEqual((await events).events, [{ id: 1, deviceId: 7 }]);
      assigned = [];
      assert.deepEqual((await read()).devices, []);
      role = "VIEWER";
      await new Promise((resolve) => ws.once("close", resolve));
    } finally {
      await f.close();
    }
  },
);

test("Suspended users can authenticate but the BFF rejects protected APIs with SUSPENDED", async () => {
  const f = await bffFixture({
    tenantAccess: {
      resolve: async () => ({ role: "VIEWER", tenantId: 1, suspended: true }),
    },
  });
  try {
    const cookie = await f.login();
    assert(cookie.includes("JSESSIONID="));
    const response = await fetch(f.url + "/api/devices", {
      headers: { Cookie: cookie },
    });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, "SUSPENDED");
    const session = await fetch(f.url + "/api/session", {
      headers: { Cookie: cookie },
    });
    assert.equal(session.status, 200);
    assert.equal(
      (
        await fetch(f.url + "/api/session", {
          method: "DELETE",
          headers: { Cookie: cookie },
        })
      ).status,
      204,
    );
  } finally {
    await f.close();
  }
});
