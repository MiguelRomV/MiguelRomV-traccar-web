import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { registerAccountRoutes } from "./accounts.js";

const failure = (status, message) =>
  Object.assign(new Error(message), { status });
async function fixture() {
  const users = new Map([
    [
      1,
      {
        id: 1,
        name: "Super QA",
        email: "super@example.invalid",
        administrator: true,
        userLimit: -1,
        attributes: {
          is_super_admin: true,
          tenant_id: 1,
          tenant_role: "ADMIN",
        },
      },
    ],
    [
      21,
      {
        id: 21,
        name: "Owner QA",
        email: "owner@example.invalid",
        administrator: false,
        userLimit: 50,
        attributes: { tenant_id: 2, tenant_role: "ADMIN" },
      },
    ],
    [
      22,
      {
        id: 22,
        name: "Viewer QA",
        email: "viewer@example.invalid",
        administrator: false,
        attributes: { tenant_id: 2, tenant_role: "VIEWER" },
      },
    ],
    [
      23,
      {
        id: 23,
        name: "Additional Admin QA",
        email: "additional@example.invalid",
        administrator: false,
        attributes: { tenant_id: 2, tenant_role: "ADMIN" },
      },
    ],
    [
      31,
      {
        id: 31,
        name: "Other tenant QA",
        email: "other@example.invalid",
        attributes: { tenant_id: 3, tenant_role: "ADMIN" },
      },
    ],
  ]);
  const members = new Map(
    [...users].map(([uid, user]) => [
      uid,
      {
        tenantId: user.attributes.tenant_id,
        role: user.attributes.tenant_role,
        rootGroupId: user.attributes.tenant_id * 10,
      },
    ]),
  );
  const calls = [];
  const control = { quota: false, membershipFailure: false };
  let sequence = 100;
  const pool = {
    query: async (sql, values) => {
      calls.push({ sql, values });
      if (sql.includes("lower(email)"))
        return {
          rows: [],
          rowCount: [...users.values()].some(
            (user) => user.email === values[0] && user.id !== values[1],
          )
            ? 1
            : 0,
        };
      if (sql.startsWith("SELECT owner_user_id"))
        return { rows: [{ owner_user_id: values[0] === 1 ? 1 : 21 }] };
      if (sql.startsWith("INSERT INTO tc_tenant_members")) {
        if (control.membershipFailure) throw new Error("fixture DB failure");
        members.set(values[1], {
          tenantId: values[0],
          role: values[2],
          rootGroupId: values[0] * 10,
        });
      }
      if (sql.startsWith("UPDATE tc_tenant_members"))
        members.get(values[1]).role = values[2];
      if (sql.includes("tc_app_device_registrations"))
        return {
          rows: [
            {
              user_id: 22,
              device_id: 201,
              uniqueid: "android-0123456789abcdef",
            },
          ],
        };
      if (sql.includes("tc_session_registry")) return { rows: [{}] };
      return { rows: [], rowCount: 0 };
    },
  };
  const traccar = async (url, auth, options = {}) => {
    const parsed = new URL(url, "http://fixture.invalid");
    const body = options.body ? JSON.parse(options.body) : undefined;
    const method = options.method || "GET";
    calls.push({ url, auth, method, body });
    if (parsed.pathname === "/api/users" && method === "GET")
      return [...users.values()].map((value) => ({
        ...value,
        attributes: { ...value.attributes },
      }));
    if (parsed.pathname === "/api/users" && method === "POST") {
      const user = { ...body, id: ++sequence };
      users.set(user.id, user);
      return { ...user, totpKey: "do-not-return" };
    }
    if (parsed.pathname.startsWith("/api/users/") && method === "PUT") {
      const uid = Number(parsed.pathname.split("/").pop());
      users.set(uid, { ...body, id: uid });
      return users.get(uid);
    }
    if (parsed.pathname.startsWith("/api/users/") && method === "DELETE") {
      users.delete(Number(parsed.pathname.split("/").pop()));
      return null;
    }
    if (parsed.pathname === "/api/devices")
      return [
        { id: 201, attributes: { tenant_id: 2 } },
        ...(parsed.searchParams.has("userId")
          ? []
          : [{ id: 301, attributes: { tenant_id: 3 } }]),
      ];
    if (parsed.pathname === "/api/permissions") return null;
    throw new Error("Unexpected native fixture URL");
  };
  const access = {
    resolveTenantId: (req) => req.tenantContext.tenantId,
    member: async (req, uid) => {
      const member = members.get(uid);
      if (
        !member ||
        (!req.tenantContext.isSuperAdmin &&
          member.tenantId !== req.tenantContext.tenantId)
      )
        throw failure(404, "User not found");
      return { ...member };
    },
    quota: async (req, tenantId, kind, conn) => {
      assert.equal(conn, pool);
      assert.equal(kind, "users");
      assert.equal(tenantId, req.tenantContext.tenantId);
      calls.push({ quota: tenantId });
      if (control.quota) throw failure(400, "quota_users_exceeded");
      return { owner_user_id: 21, root_group_id: 20 };
    },
    filterUsers: async (req, values) =>
      req.tenantContext.isSuperAdmin
        ? values
        : values.filter(
            (user) =>
              members.get(user.id)?.tenantId === req.tenantContext.tenantId,
          ),
    device: async (_req, deviceId) => ({
      id: deviceId,
      attributes: JSON.stringify({ tenant_id: deviceId === 201 ? 2 : 3 }),
    }),
  };
  const app = express();
  app.use(express.json());
  const authenticate = (req, _res, next) => {
    req.user = users.get(req.get("X-Super") ? 1 : 21);
    req.auth = { Authorization: "Bearer session-fixture" };
    req.tenantContext = {
      tenantId: req.get("X-Super") ? 1 : 2,
      isSuperAdmin: Boolean(req.get("X-Super")),
    };
    next();
  };
  registerAccountRoutes(app, {
    pool,
    authenticate,
    admin: (_req, _res, next) => next(),
    traccar,
    id: (value) => {
      const id = Number(value);
      if (!Number.isSafeInteger(id) || id < 1) throw failure(400, "Invalid id");
      return id;
    },
    text: (value) => String(value ?? "").trim(),
    pageArgs: () => ({ limit: 100, offset: 0 }),
    date: (value) => value,
    failure,
    transaction: async (fn) => {
      const previous = new Map(
        [...members].map(([uid, member]) => [uid, { ...member }]),
      );
      try {
        return await fn(pool);
      } catch (error) {
        members.clear();
        for (const [uid, member] of previous) members.set(uid, member);
        throw error;
      }
    },
    request: async () => Response.json(users.get(21)),
    config: { multiTenantEnabled: true, traccarUrl: "http://fixture.invalid" },
    rate: () => {},
    tenantAccess: access,
    service: () => ({ Authorization: "Bearer service-fixture" }),
  });
  app.use((error, _req, res, _next) => {
    void _next;
    res
      .status(error.status || 500)
      .json({ error: error.status ? error.message : "Internal error" });
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  const call = (path, body, method = "PUT", superAdmin = false) =>
    fetch(base + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(superAdmin ? { "X-Super": "true" } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return {
    calls,
    control,
    users,
    members,
    call,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test("Tenant user list is scoped, includes mobile registration, and blocks other tenant edits before native access", async () => {
  const f = await fixture();
  try {
    const result = await (
      await f.call("/api/admin/users", undefined, "GET")
    ).json();
    assert.deepEqual(
      result.items.map((user) => user.id),
      [21, 22, 23],
    );
    assert.deepEqual(result.items.find((user) => user.id === 22).mobileDevice, {
      id: 201,
      uniqueId: "android-0123456789abcdef",
    });
    assert.equal(
      result.items.find((user) => user.id === 21).mobileDevice,
      null,
    );
    f.calls.length = 0;
    assert.equal(
      (await f.call("/api/admin/users/31", { name: "Denied" })).status,
      404,
    );
    assert(!f.calls.some((call) => call.url));
  } finally {
    await f.close();
  }
});

test("Creation locks quota before native write, forces role/tenant without global admin, and grants group only to ADMIN", async () => {
  const f = await fixture();
  try {
    const create = (role) =>
      f.call(
        "/api/admin/users",
        {
          name: "QA new",
          email: "created-" + role.toLowerCase() + "@example.invalid",
          phone: "+525550100100",
          password: "StrongQA123!",
          role,
          administrator: true,
          tenant_id: 3,
          attributes: { is_super_admin: true },
        },
        "POST",
      );
    const response = await create("VIEWER");
    assert.equal(response.status, 201);
    const user = await response.json();
    assert.equal(user.administrator, false);
    assert.equal(user.userLimit, 0);
    assert.equal(user.deviceReadonly, true);
    assert.equal(user.attributes.tenant_id, 2);
    assert.equal(user.attributes.is_super_admin, undefined);
    assert.equal(user.password, undefined);
    assert.equal(user.totpKey, undefined);
    assert.equal(f.members.get(user.id).tenantId, 2);
    const creation = f.calls.findIndex(
      (call) => call.url === "/api/users" && call.method === "POST",
    );
    assert(f.calls.findIndex((call) => call.quota) < creation);
    assert.equal(
      f.calls[creation].auth.Authorization,
      "Bearer service-fixture",
    );
    assert(
      f.calls.some(
        (call) =>
          call.body?.managedUserId === user.id && call.body.userId === 21,
      ),
    );
    assert(!f.calls.some((call) => call.body?.groupId));
    f.calls.length = 0;
    const admin = await (await create("ADMIN")).json();
    assert.equal(admin.administrator, false);
    assert.equal(admin.userLimit, 50);
    assert(
      f.calls.some(
        (call) => call.body?.userId === admin.id && call.body.groupId === 20,
      ),
    );
  } finally {
    await f.close();
  }
});

test("Quota or database failure never leaves an unmanaged newly created account", async () => {
  const f = await fixture();
  try {
    const body = {
      name: "QA",
      email: "new@example.invalid",
      password: "StrongQA123!",
      role: "VIEWER",
    };
    f.control.quota = true;
    assert.equal((await f.call("/api/admin/users", body, "POST")).status, 400);
    assert(
      !f.calls.some(
        (call) => call.method === "POST" && call.url === "/api/users",
      ),
    );
    f.control.quota = false;
    f.control.membershipFailure = true;
    assert.equal((await f.call("/api/admin/users", body, "POST")).status, 500);
    assert.equal(f.users.size, 5);
    assert(
      f.calls.some(
        (call) => call.method === "DELETE" && call.url === "/api/users/101",
      ),
    );
    assert.equal(f.members.has(101), false);
  } finally {
    await f.close();
  }
});

test("Owner/self/super cannot be deleted, suspended, or demoted; Miguel retains native administrator fields", async () => {
  const f = await fixture();
  try {
    assert.equal(
      (await f.call("/api/admin/users/21", { role: "VIEWER" })).status,
      400,
    );
    assert.equal(
      (await f.call("/api/admin/users/21", {}, "DELETE", true)).status,
      400,
    );
    assert.equal(
      (await f.call("/api/admin/users/21/suspend", {}, "POST", true)).status,
      400,
    );
    assert.equal(
      (await f.call("/api/admin/users/1", { role: "VIEWER" }, "PUT", true))
        .status,
      400,
    );
    const response = await f.call(
      "/api/admin/users/1",
      { name: "Super changed QA" },
      "PUT",
      true,
    );
    assert.equal(response.status, 200);
    const user = await response.json();
    assert.equal(user.administrator, true);
    assert.equal(user.userLimit, -1);
    assert.equal(user.attributes.is_super_admin, true);
    assert.equal(user.attributes.tenant_id, 1);
  } finally {
    await f.close();
  }
});

test("Demoting additional ADMIN removes root group; cross-tenant vehicle sharing is denied even for super", async () => {
  const f = await fixture();
  try {
    assert.equal(
      (await f.call("/api/admin/users/23", { role: "MANAGER" })).status,
      200,
    );
    assert.equal(f.users.get(23).administrator, false);
    assert.equal(f.users.get(23).userLimit, 0);
    assert.equal(f.members.get(23).role, "MANAGER");
    assert(
      f.calls.some(
        (call) =>
          call.method === "DELETE" &&
          call.body?.userId === 23 &&
          call.body.groupId === 20,
      ),
    );
    f.calls.length = 0;
    const response = await f.call(
      "/api/admin/users/22/permissions",
      { devices: [{ id: 301, canCommand: true }] },
      "POST",
      true,
    );
    assert.equal(response.status, 403);
    assert(!f.calls.some((call) => call.url === "/api/permissions"));
  } finally {
    await f.close();
  }
});

test("Own password change clears only the required-change flag and preserves tenant role", async () => {
  const f = await fixture();
  try {
    f.users.get(21).attributes.force_password_change = true;
    const response = await f.call(
      "/api/account/password",
      { currentPassword: "OldQA123!", password: "NewStrongQA123!" },
      "POST",
    );
    assert.equal(response.status, 200);
    assert.equal(f.users.get(21).attributes.force_password_change, false);
    assert.equal(f.users.get(21).attributes.tenant_role, "ADMIN");
    assert.equal(f.users.get(21).attributes.tenant_id, 2);
  } finally {
    await f.close();
  }
});
