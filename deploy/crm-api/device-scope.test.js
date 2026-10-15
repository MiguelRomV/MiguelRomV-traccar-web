import { globalMapSnapshot } from "./map-tenancy.js";
import test from "node:test";
import assert from "node:assert/strict";
import { nativeDeviceRequest } from "./device-scope.js";
test("Super access uses privileged native credentials only for device routes", () => {
  const auth = { Cookie: "JSESSIONID=qa" };
  for (const path of [
    "/api/devices",
    "/api/commands/types?deviceId=900",
    "/api/events/1",
    "/api/reports/route?deviceId=900",
    "/api/positions?deviceId=900&from=2026-10-15",
  ]) {
    const value = nativeDeviceRequest(
      path,
      auth,
      { isSuperAdmin: true },
      "qa-service",
    );
    assert.deepEqual(value.headers, { Authorization: "Bearer qa-service" });
    assert.equal(
      value.route,
      path === "/api/devices" ? path + "?all=true" : path,
    );
    assert.equal(
      nativeDeviceRequest(
        path,
        auth,
        { role: "ADMIN", isSuperAdmin: false },
        "qa-service",
      ).headers,
      auth,
    );
    assert.equal(
      nativeDeviceRequest(path, auth, { role: "MANAGER" }, "qa-service")
        .headers,
      auth,
    );
  }
  for (const path of [
    "/api/session",
    "/api/users",
    "/api/permissions",
    "/api/devices-malicious",
  ])
    assert.equal(
      nativeDeviceRequest(path, auth, { isSuperAdmin: true }, "qa-service")
        .headers,
      auth,
    );
  assert.throws(
    () =>
      nativeDeviceRequest("/api/events", auth, { isSuperAdmin: true }, null),
    { status: 503 },
  );
});

test("Global SQL map snapshot normalizes CHAR status padding", async () => {
  const value = await globalMapSnapshot({
    query: async () => ({
      rows: [
        {
          device: { id: 1, status: "online  ", attributes: "{}" },
          position: null,
        },
      ],
    }),
  });
  assert.equal(value.devices[0].status, "online");
});
