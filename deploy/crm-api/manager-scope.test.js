import test from "node:test";
import assert from "node:assert/strict";
import { registerManagerScope } from "./manager-scope.js";
import { getUserRole, MANAGER, canRole } from "../../src/common/auth/roles.js";
const run = async (path, method = "GET", query = {}, opts = {}) => {
  let middleware,
    value,
    error,
    passed = false;
  registerManagerScope(
    {
      // Express middleware registration stub.
      // eslint-disable-next-line @eslint-react/no-unnecessary-use-prefix
      use: (fn) => {
        middleware = fn;
      },
    },
    {
      pool: {
        query: async (sql) => ({
          rows: sql.includes("SELECT id FROM tc_devices")
            ? [{ id: 99 }]
            : [{ id: 1 }],
        }),
      },
      access: {
        assignedDeviceIds: async () => [1],
        device: async (_req, id) => {
          if (id !== 1)
            throw Object.assign(new Error("device_not_found"), { status: 404 });
        },
      },
      traccar: async () =>
        opts.native || [
          { id: 1, deviceId: 1 },
          { id: 99, deviceId: 99 },
        ],
    },
  );
  await middleware(
    {
      path,
      originalUrl: path,
      method,
      query,
      body: {},
      user: { id: 7 },
      tenantContext: { role: "MANAGER" },
      ...opts.req,
    },
    {
      json: (v) => {
        value = v;
      },
    },
    (e) => {
      error = e;
      passed = !e;
    },
  );
  return { value, error, passed };
};
test("Manager native scope filters results and rejects group reports containing an unassigned GPS", async () => {
  assert.deepEqual(
    (await run("/api/devices")).value.map((d) => d.id),
    [1],
  );
  assert.deepEqual(
    (await run("/api/events")).value.map((d) => d.deviceId),
    [1],
  );
  assert.equal(
    (await run("/api/reports/route", "GET", { groupId: "1" })).error.status,
    404,
  );
  assert.equal(
    (await run("/api/reports/route", "GET", { deviceId: "1" })).passed,
    true,
  );
  assert.equal(
    (await run("/api/reports/route", "GET", { deviceId: "99" })).error.status,
    404,
  );
  assert.equal((await run("/api/devices/1", "PUT")).error.status, 403);
  assert.equal((await run("/api/devices/99")).error.status, 404);
  assert.equal((await run("/api/billing/kpis")).error.status, 403);
  assert.deepEqual(
    (
      await run(
        "/api/commands",
        "GET",
        {},
        {
          native: [
            { type: "engineResume" },
            { type: "custom" },
            { type: "engineStop", textChannel: true },
          ],
        },
      )
    ).value,
    [{ type: "engineResume" }],
  );
});
test("Tenant Manager role overrides native administrator UI and exposes only operational sections", () => {
  const role = getUserRole({
    administrator: true,
    attributes: { tenant_role: "MANAGER" },
  });
  assert.equal(role, MANAGER);
  for (const action of ["reports", "georoutes", "geofences", "commands"])
    assert.equal(canRole(role, action), true);
  for (const action of ["devices", "users", "billing", "tenant"])
    assert.equal(canRole(role, action), false);
});
