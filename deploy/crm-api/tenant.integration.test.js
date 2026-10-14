import test from "node:test";
import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import process from "node:process";
import { Pool } from "pg";
import { createApp } from "./api.js";
import { parseAttributes } from "./tenant.js";

const enabled = Boolean(
  process.env.TEST_TENANT_DATABASE_URL && process.env.TEST_TENANT_ADMIN_URL,
);
test(
  "Global devices includes other tenants and orphan GPS without map session permissions",
  { skip: !enabled },
  async () => {
    const f = await fixture();
    try {
      const uid = f.superTenant.owner.id;
      await f.db.query("DELETE FROM tc_tenant_members WHERE user_id=$1", [uid]);
      const response = await f.call(uid, "/api/super/devices");
      assert.equal(response.status, 200);
      const data = await response.json();
      assert(data.items.some((d) => d.id === f.a.device.id));
      assert(data.items.some((d) => d.id === f.b.device.id));
      assert(
        data.items.find((d) => d.id === f.a.device.id).metadata.tenant_name,
      );
      const filtered = await (
        await f.call(uid, `/api/super/devices?tenantId=${f.b.id}`)
      ).json();
      assert(filtered.items.every((d) => d.attributes.tenant_id === f.b.id));
      assert.equal(
        (await f.call(f.a.owner.id, "/api/super/devices")).status,
        403,
      );
    } finally {
      await f.close();
    }
  },
);
const userJson = (row) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  phone: row.phone,
  administrator: row.administrator,
  disabled: row.disabled,
  userLimit: row.userlimit,
  deviceLimit: row.devicelimit,
  deviceReadonly: row.devicereadonly,
  readonly: row.readonly,
  limitCommands: row.limitcommands,
  disableReports: row.disablereports,
  expirationTime: row.expirationtime?.toISOString() || null,
  attributes: parseAttributes(row.attributes),
});
test(
  "Global users spans tenants; soft delete revokes access without deleting GPS",
  { skip: !enabled },
  async () => {
    const f = await fixture();
    try {
      const uid = f.superTenant.owner.id,
        target = f.a.client.id;
      const list = await (await f.call(uid, "/api/super/users")).json();
      assert(list.items.some((u) => u.id === f.a.client.id));
      assert(list.items.some((u) => u.id === f.b.client.id));
      assert.equal(
        (
          await f.call(f.b.owner.id, `/api/super/users/${target}`, "DELETE", {
            confirmation: "ELIMINAR",
          })
        ).status,
        403,
      );
      assert.equal(
        (await f.call(uid, `/api/super/users/${target}`, "DELETE", {})).status,
        400,
      );
      assert.equal(
        (
          await f.call(uid, `/api/super/users/${f.a.owner.id}`, "DELETE", {
            confirmation: "ELIMINAR",
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await f.call(uid, `/api/super/users/${target}`, "DELETE", {
            confirmation: "ELIMINAR",
          })
        ).status,
        200,
      );
      const row = (
        await f.db.query(
          "SELECT disabled,attributes FROM tc_users WHERE id=$1",
          [target],
        )
      ).rows[0];
      assert.equal(row.disabled, true);
      assert.equal(parseAttributes(row.attributes).deleted, true);
      assert.equal(
        (
          await f.db.query("SELECT 1 FROM tc_tenant_members WHERE user_id=$1", [
            target,
          ])
        ).rowCount,
        0,
      );
      assert.equal(
        (
          await f.db.query("SELECT 1 FROM tc_devices WHERE id=$1", [
            f.a.device.id,
          ])
        ).rowCount,
        1,
      );
      assert.equal(
        (
          await f.db.query("SELECT 1 FROM tc_user_device WHERE userid=$1", [
            target,
          ])
        ).rowCount,
        0,
      );
      assert.equal((await f.call(target, "/api/admin/devices")).status, 401);
    } finally {
      await f.close();
    }
  },
);
const deviceJson = (row) => ({
  id: row.id,
  name: row.name,
  uniqueId: row.uniqueid,
  groupId: row.groupid,
  disabled: row.disabled,
  status: row.status || "online",
  attributes: parseAttributes(row.attributes),
});

async function fixture() {
  const raw = new Pool({
    connectionString: process.env.TEST_TENANT_DATABASE_URL,
    max: 15,
  });
  const db = new Pool({
    connectionString: process.env.TEST_TENANT_ADMIN_URL,
    max: 15,
  });
  const marker = "tenant-http-qa-" + randomUUID();
  let serial = randomInt(50000, 90000);
  const nextId = () => ++serial;
  const created = {
    users: new Set(),
    groups: new Set(),
    devices: new Set(),
    tenants: new Set(),
    plans: new Set(),
  };
  const passwords = new Map();
  const writes = [];
  const control = { failNextDevicePermission: false };
  let server;
  const createUser = async (body) => {
    const id = nextId();
    await db.query(
      "INSERT INTO tc_users(id,name,email,phone,administrator,disabled,attributes,userlimit,devicelimit,devicereadonly,readonly,limitcommands,disablereports) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)",
      [
        id,
        body.name || marker,
        body.email || `${marker}-${id}@example.invalid`,
        body.phone || "+525550100100",
        body.administrator === true,
        body.disabled === true,
        JSON.stringify(body.attributes || {}),
        body.userLimit ?? 0,
        body.deviceLimit ?? -1,
        body.deviceReadonly === true,
        body.readonly === true,
        body.limitCommands === true,
        body.disableReports === true,
      ],
    );
    created.users.add(id);
    passwords.set(id, body.password || "QAFixture123!");
    return userJson(
      (await db.query("SELECT * FROM tc_users WHERE id=$1", [id])).rows[0],
    );
  };
  const createGroup = async (body) => {
    const id = nextId();
    await db.query(
      "INSERT INTO tc_groups(id,name,groupid,attributes) VALUES($1,$2,$3,$4)",
      [
        id,
        body.name || marker,
        body.groupId || null,
        JSON.stringify(body.attributes || {}),
      ],
    );
    created.groups.add(id);
    return { id, ...body };
  };
  const createDevice = async (body) => {
    const id = nextId();
    await db.query(
      "INSERT INTO tc_devices(id,name,uniqueid,groupid,attributes,category,status) VALUES($1,$2,$3,$4,$5,$6,'online')",
      [
        id,
        body.name || marker,
        body.uniqueId || `${marker}-${id}`,
        body.groupId || null,
        JSON.stringify(body.attributes || {}),
        body.category || "car",
      ],
    );
    created.devices.add(id);
    return deviceJson(
      (await db.query("SELECT * FROM tc_devices WHERE id=$1", [id])).rows[0],
    );
  };
  const native = async (url, options = {}) => {
    const parsed = new URL(url),
      path = parsed.pathname,
      method = options.method || "GET";
    assert.equal(parsed.origin, "http://traccar.tenant.fixture");
    const authorization =
      options.headers?.Authorization || options.headers?.authorization || "";
    const service = authorization === "Bearer qa-service-key";
    const caller = Number(authorization.match(/^Bearer qa-user-(\d+)$/)?.[1]);
    const body =
      options.body &&
      typeof options.body === "string" &&
      options.headers?.["Content-Type"] === "application/json"
        ? JSON.parse(options.body)
        : {};
    if (method !== "GET")
      writes.push({ path, method, ...(body.id ? { id: body.id } : {}) });
    if (path === "/api/session") {
      let uid = caller;
      if (method === "POST") {
        const form = new URLSearchParams(options.body);
        const row = (
          await db.query("SELECT id FROM tc_users WHERE lower(email)=$1", [
            form.get("email"),
          ])
        ).rows[0];
        uid = row?.id;
        if (!uid || passwords.get(uid) !== form.get("password"))
          return Response.json({}, { status: 401 });
      }
      const row = (
        await db.query("SELECT * FROM tc_users WHERE id=$1", [uid || -1])
      ).rows[0];
      return row
        ? Response.json(userJson(row))
        : Response.json({}, { status: 401 });
    }
    if (path === "/api/users" && method === "GET")
      return Response.json(
        (await db.query("SELECT * FROM tc_users ORDER BY id")).rows.map(
          userJson,
        ),
      );
    if (path === "/api/users" && method === "POST") {
      assert(
        service,
        "Native creation requires service credentials after quota guard",
      );
      return Response.json(await createUser(body), { status: 201 });
    }
    if (/^\/api\/users\/\d+$/.test(path) && method === "PUT") {
      const uid = Number(path.split("/").pop());
      await db.query(
        "UPDATE tc_users SET name=$2,email=$3,phone=$4,administrator=$5,disabled=$6,attributes=$7,userlimit=$8,devicelimit=$9,devicereadonly=$10,readonly=$11,limitcommands=$12,disablereports=$13,expirationtime=$14 WHERE id=$1",
        [
          uid,
          body.name,
          body.email,
          body.phone,
          body.administrator,
          body.disabled,
          JSON.stringify(body.attributes || {}),
          body.userLimit,
          body.deviceLimit,
          body.deviceReadonly,
          body.readonly,
          body.limitCommands,
          body.disableReports,
          body.expirationTime,
        ],
      );
      if (body.password) passwords.set(uid, body.password);
      return Response.json(
        userJson(
          (await db.query("SELECT * FROM tc_users WHERE id=$1", [uid])).rows[0],
        ),
      );
    }
    if (/^\/api\/users\/\d+$/.test(path) && method === "DELETE") {
      await db.query(
        "DELETE FROM tc_user_user WHERE userid=$1 OR manageduserid=$1",
        [Number(path.split("/").pop())],
      );
      await db.query("DELETE FROM tc_users WHERE id=$1", [
        Number(path.split("/").pop()),
      ]);
      return new Response(null, { status: 204 });
    }
    if (path === "/api/groups" && method === "POST")
      return Response.json(await createGroup(body), { status: 201 });
    if (/^\/api\/groups\/\d+$/.test(path) && method === "DELETE") {
      const gid = Number(path.split("/").pop());
      await db.query("DELETE FROM tc_user_group WHERE groupid=$1", [gid]);
      await db.query("DELETE FROM tc_groups WHERE id=$1", [gid]);
      return new Response(null, { status: 204 });
    }
    if (path === "/api/devices" && method === "POST") {
      assert(
        service,
        "Native device creation requires service credentials after quota guard",
      );
      return Response.json(await createDevice(body), { status: 201 });
    }
    if (path === "/api/devices" && method === "GET") {
      const target = parsed.searchParams.has("userId")
        ? Number(parsed.searchParams.get("userId"))
        : caller;
      const values =
        service && !parsed.searchParams.has("userId")
          ? (await db.query("SELECT * FROM tc_devices ORDER BY id")).rows
          : (
              await db.query(
                "SELECT DISTINCT d.* FROM tc_devices d LEFT JOIN tc_user_device ud ON ud.deviceid=d.id LEFT JOIN tc_user_group ug ON ug.groupid=d.groupid WHERE ud.userid=$1 OR ug.userid=$1 ORDER BY d.id",
                [target || -1],
              )
            ).rows;
      return Response.json(values.map(deviceJson));
    }
    if (/^\/api\/devices\/\d+$/.test(path) && method === "PUT") {
      const did = Number(path.split("/").pop());
      await db.query(
        "UPDATE tc_devices SET name=$2,uniqueid=$3,groupid=$4,attributes=$5 WHERE id=$1",
        [
          did,
          body.name,
          body.uniqueId,
          body.groupId,
          JSON.stringify(body.attributes),
        ],
      );
      return Response.json(
        deviceJson(
          (await db.query("SELECT * FROM tc_devices WHERE id=$1", [did]))
            .rows[0],
        ),
      );
    }
    if (/^\/api\/devices\/\d+$/.test(path) && method === "DELETE") {
      const did = Number(path.split("/").pop());
      await db.query("DELETE FROM tc_user_device WHERE deviceid=$1", [did]);
      await db.query("DELETE FROM tc_devices WHERE id=$1", [did]);
      return new Response(null, { status: 204 });
    }
    if (path === "/api/permissions") {
      if (
        body.deviceId &&
        method === "POST" &&
        control.failNextDevicePermission
      ) {
        control.failNextDevicePermission = false;
        return Response.json(
          { error: "Fixture permission failure" },
          { status: 500 },
        );
      }
      const [table, column, value] = body.deviceId
        ? ["tc_user_device", "deviceid", body.deviceId]
        : body.groupId
          ? ["tc_user_group", "groupid", body.groupId]
          : ["tc_user_user", "manageduserid", body.managedUserId];
      if (method === "DELETE")
        await db.query(
          `DELETE FROM ${table} WHERE userid=$1 AND ${column}=$2`,
          [body.userId, value],
        );
      else
        await db.query(
          `INSERT INTO ${table}(userid,${column}) VALUES($1,$2) ON CONFLICT DO NOTHING`,
          [body.userId, value],
        );
      return new Response(null, { status: 204 });
    }
    return Response.json(
      { error: "Unsupported native fixture route" },
      { status: 404 },
    );
  };
  const makeTenant = async (label, superAdmin = false) => {
    const tenant = (
      await db.query(
        "INSERT INTO tc_tenants(name,max_users,max_devices,evolution_instance,evolution_api_key) VALUES($1,50,50,$2,$3) RETURNING *",
        [`${marker}-${label}`, `${marker}-${label}-wa`, "qa-secret-" + label],
      )
    ).rows[0];
    created.tenants.add(tenant.id);
    const owner = await createUser({
      name: `${marker}-${label}-owner`,
      administrator: superAdmin,
      userLimit: 50,
      attributes: {
        is_super_admin: superAdmin,
        tenant_id: tenant.id,
        tenant_role: "ADMIN",
        role: "ADMIN",
      },
    });
    const group = await createGroup({
      name: `${marker}-${label}-group`,
      attributes: { tenant_id: tenant.id },
    });
    await db.query(
      "UPDATE tc_tenants SET owner_user_id=$2,root_group_id=$3 WHERE id=$1",
      [tenant.id, owner.id, group.id],
    );
    await db.query(
      "INSERT INTO tc_tenant_members(tenant_id,user_id,role) VALUES($1,$2,'ADMIN')",
      [tenant.id, owner.id],
    );
    await db.query(
      "INSERT INTO tc_tenant_billing_settings(tenant_id) VALUES($1)",
      [tenant.id],
    );
    await db.query("INSERT INTO tc_user_group(userid,groupid) VALUES($1,$2)", [
      owner.id,
      group.id,
    ]);
    return { id: tenant.id, owner, group };
  };
  const close = async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    const uids = [...created.users],
      dids = [...created.devices],
      gids = [...created.groups];
    try {
      for (const row of (
        await db.query(
          "SELECT id FROM tc_tenants WHERE name LIKE $1 OR owner_user_id=ANY($2::int[])",
          [marker + "%", uids],
        )
      ).rows)
        created.tenants.add(row.id);
      const tids = [...created.tenants];
      await db.query(
        "DELETE FROM tc_audit_log WHERE from_tenant=ANY($1::int[]) OR to_tenant=ANY($1::int[])",
        [tids],
      );
      for (const table of [
        "tc_tenant_invoices",
        "tc_billing_reminders",
        "tc_billing_payments",
        "tc_billing_subscriptions",
        "tc_command_history",
        "tc_login_audit",
        "tc_mirror_tokens",
        "tc_tenant_audit",
      ])
        await db.query(`DELETE FROM ${table} WHERE tenant_id=ANY($1::int[])`, [
          tids,
        ]);
      await db.query("DELETE FROM tc_tenants WHERE id=ANY($1::int[])", [tids]);
      await db.query(
        "DELETE FROM tc_user_user WHERE userid=ANY($1::int[]) OR manageduserid=ANY($1::int[])",
        [uids],
      );
      await db.query(
        "DELETE FROM tc_user_device WHERE userid=ANY($1::int[]) OR deviceid=ANY($2::int[])",
        [uids, dids],
      );
      await db.query(
        "DELETE FROM tc_user_group WHERE userid=ANY($1::int[]) OR groupid=ANY($2::int[])",
        [uids, gids],
      );
      await db.query("DELETE FROM tc_devices WHERE id=ANY($1::int[])", [dids]);
      await db.query("DELETE FROM tc_groups WHERE id=ANY($1::int[])", [gids]);
      await db.query("DELETE FROM tc_users WHERE id=ANY($1::int[])", [uids]);
      await db.query("DELETE FROM tc_billing_plans WHERE id=ANY($1::int[])", [
        [...created.plans],
      ]);
    } finally {
      await Promise.all([raw.end(), db.end()]);
    }
  };
  try {
    const superTenant = await makeTenant("super", true),
      a = await makeTenant("a"),
      b = await makeTenant("b");
    for (const tenant of [a, b]) {
      const client = await createUser({
        name: `${marker}-client-${tenant.id}`,
        attributes: {
          tenant_id: tenant.id,
          tenant_role: "VIEWER",
          role: "VIEWER",
        },
      });
      tenant.client = client;
      await db.query(
        "INSERT INTO tc_tenant_members(tenant_id,user_id,role) VALUES($1,$2,'VIEWER')",
        [tenant.id, client.id],
      );
      const device = await createDevice({
        name: `${marker}-device-${tenant.id}`,
        groupId: tenant.group.id,
        attributes: { tenant_id: tenant.id },
      });
      tenant.device = device;
      await db.query(
        "INSERT INTO tc_user_device(userid,deviceid) VALUES($1,$2),($3,$2)",
        [tenant.owner.id, device.id, client.id],
      );
      const plan = (
        await db.query(
          "INSERT INTO tc_billing_plans(name,price,period) VALUES($1,$2,'monthly') RETURNING id",
          [`${marker}-plan-${tenant.id}`, tenant === a ? "101.00" : "202.00"],
        )
      ).rows[0];
      created.plans.add(plan.id);
      await db.query(
        "INSERT INTO tc_billing_subscriptions(user_id,plan_id,due_date,status,tenant_id) VALUES($1,$2,CURRENT_DATE+7,'active',$3)",
        [client.id, plan.id, tenant.id],
      );
      await db.query(
        "INSERT INTO tc_command_history(user_id,device_id,command_text,sent_by,method,status,tenant_id) VALUES($1,$2,'QA history','QA','api','success',$3)",
        [tenant.owner.id, device.id, tenant.id],
      );
    }
    a.disabledClient = await createUser({
      name: `${marker}-disabled`,
      disabled: true,
      attributes: { tenant_id: a.id, tenant_role: "VIEWER" },
    });
    await db.query(
      "INSERT INTO tc_tenant_members(tenant_id,user_id,role) VALUES($1,$2,'VIEWER')",
      [a.id, a.disabledClient.id],
    );
    const app = createApp({
      pool: raw,
      request: native,
      config: {
        multiTenantEnabled: true,
        bffEnabled: false,
        production: false,
        publicOrigin: "http://tenant.fixture.invalid",
        traccarUrl: "http://traccar.tenant.fixture",
        serviceToken: "qa-service-key",
        dryRun: true,
        emailConfigured: false,
        notifyTransport: async () => {
          throw new Error("Unexpected real message attempt in tenant fixture");
        },
        tenantWhatsapp: {
          status: async () => ({
            state: "open",
            configured: true,
            evolutionReachable: true,
          }),
        },
      },
    });
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const base = "http://127.0.0.1:" + server.address().port;
    const call = (uid, path, method = "GET", body) =>
      fetch(base + path, {
        method,
        headers: {
          Authorization: "Bearer qa-user-" + uid,
          "Content-Type": "application/json",
          ...(path.startsWith("/api/")
            ? { Cookie: "JSESSIONID=qa-mobile-cookie" }
            : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    return {
      app,
      raw,
      db,
      superTenant,
      a,
      b,
      created,
      marker,
      writes,
      control,
      call,
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}

test(
  "Real PostgreSQL and HTTP: multi-tenant isolation, quotas, suspension, manual onboarding and native escalation",
  { skip: !enabled },
  async (t) => {
    const f = await fixture();
    try {
      await t.test(
        "Forced RLS isolates reads and rejects foreign inserts even when the application role owns tables",
        async () => {
          const access = f.app.locals.tenantAccess;
          assert.equal(
            (await access.pool.query("SELECT id FROM tc_billing_subscriptions"))
              .rowCount,
            0,
          );
          const context = await access.resolve(f.a.owner);
          await access.run(context, async () => {
            const rows = (
              await access.pool.query(
                "SELECT user_id,tenant_id FROM tc_billing_subscriptions",
              )
            ).rows;
            assert(rows.some((row) => row.user_id === f.a.client.id));
            assert(rows.every((row) => row.tenant_id === f.a.id));
            await assert.rejects(
              access.pool.query(
                "INSERT INTO tc_billing_reminders(user_id,reminder_type,due_date,tenant_id) VALUES($1,'due_today',CURRENT_DATE,$2)",
                [f.b.client.id, f.b.id],
              ),
              (error) => error.code === "42501",
            );
          });
        },
      );
      await t.test(
        "SUPER reads tenant registry; ADMIN sees only its users, billing, command history and cannot cross-edit",
        async () => {
          assert.equal(
            (await f.call(f.a.owner.id, "/api/super/tenants")).status,
            403,
          );
          const registry = await f.call(
            f.superTenant.owner.id,
            "/api/super/tenants",
          );
          assert.equal(registry.status, 200);
          const tenants = await registry.json();
          assert(tenants.items.some((row) => row.id === f.a.id));
          assert(
            tenants.items.every((row) => row.evolution_api_key === undefined),
          );
          const userResponse = await f.call(f.a.owner.id, "/api/admin/users");
          assert.equal(userResponse.status, 200);
          const users = await userResponse.json();
          assert(users.items.some((row) => row.id === f.a.client.id));
          assert(
            users.items.every(
              (row) => Number(row.attributes.tenant_id) === f.a.id,
            ),
          );
          const billingResponse = await f.call(
            f.a.owner.id,
            "/api/billing/clients",
          );
          assert.equal(billingResponse.status, 200);
          const billing = await billingResponse.json();
          assert(billing.items.some((row) => row.userId === f.a.client.id));
          assert(!billing.items.some((row) => row.userId === f.b.client.id));
          const kpiResponse = await f.call(f.a.owner.id, "/api/billing/kpis");
          assert.equal(kpiResponse.status, 200);
          const kpis = await kpiResponse.json();
          assert.equal(Number(kpis.mrr), 101);
          const historyResponse = await f.call(
            f.a.owner.id,
            "/api/commands/history",
          );
          assert.equal(historyResponse.status, 200);
          const history = await historyResponse.json();
          assert(history.items.some((row) => row.device_id === f.a.device.id));
          assert(history.items.every((row) => row.tenant_id === f.a.id));
          assert.equal(
            (
              await f.call(
                f.a.owner.id,
                "/api/admin/users/" + f.b.client.id,
                "PUT",
                { name: "denied" },
              )
            ).status,
            404,
          );
          assert.equal(
            (
              await f.call(
                f.a.owner.id,
                "/api/billing/clients/" + f.b.client.id,
                "PUT",
                { notes: "denied" },
              )
            ).status,
            404,
          );
          assert.equal(
            (
              await f.call(
                f.a.owner.id,
                "/api/admin/devices/" + f.b.device.id,
                "DELETE",
              )
            ).status,
            404,
          );
          const alias = await f.call(f.a.owner.id, "/api/admin/tenant/users");
          assert.equal(alias.status, 200);
          assert(
            (await alias.json()).items.every(
              (row) => Number(row.attributes.tenant_id) === f.a.id,
            ),
          );
        },
      );
      await t.test(
        "Concurrent creates honor user/device limits and force tenant ownership without administrator escalation",
        async () => {
          await f.db.query(
            "UPDATE tc_tenants SET max_users=4,max_devices=2 WHERE id=$1",
            [f.a.id],
          );
          const userRequests = await Promise.all(
            [1, 2].map((index) =>
              f.call(f.a.owner.id, "/api/admin/users", "POST", {
                name: f.marker + "-new-" + index,
                email: f.marker + "-new-" + index + "@example.invalid",
                password: "StrongFixture123!",
                role: "VIEWER",
                administrator: true,
                attributes: { tenant_id: f.b.id, is_super_admin: true },
              }),
            ),
          );
          assert.deepEqual(
            userRequests.map((response) => response.status).sort(),
            [201, 400],
          );
          const createdUser = await userRequests
            .find((response) => response.status === 201)
            .json();
          assert.equal(createdUser.administrator, false);
          assert.equal(createdUser.attributes.tenant_id, f.a.id);
          assert.equal(createdUser.attributes.is_super_admin, undefined);
          assert.equal(
            (
              await f.db.query(
                "SELECT count(*)::int AS n FROM tc_tenant_members WHERE tenant_id=$1",
                [f.a.id],
              )
            ).rows[0].n,
            4,
          );
          const deviceRequests = await Promise.all(
            [1, 2].map((index) =>
              f.call(f.a.owner.id, "/api/devices", "POST", {
                name: f.marker + "-new-device-" + index,
                uniqueId: f.marker + "-new-device-" + index,
                groupId: f.b.group.id,
                attributes: { tenant_id: f.b.id },
              }),
            ),
          );
          assert.deepEqual(
            deviceRequests.map((response) => response.status).sort(),
            [201, 400],
          );
          const device = await deviceRequests
            .find((response) => response.status === 201)
            .json();
          assert.equal(device.attributes.tenant_id, f.a.id);
          assert.equal(device.groupId, f.a.group.id);
          assert.equal(
            (
              await f.db.query(
                "SELECT count(*)::int AS n FROM tc_devices WHERE attributes::jsonb->>'tenant_id'=$1",
                [String(f.a.id)],
              )
            ).rows[0].n,
            2,
          );
        },
      );
      await t.test(
        "Device permission failure compensates native creation without leaving an orphan",
        async () => {
          const uniqueId = f.marker + "-permission-failure";
          f.control.failNextDevicePermission = true;
          const response = await f.call(f.b.owner.id, "/api/devices", "POST", {
            name: uniqueId,
            uniqueId,
          });
          assert.equal(response.status, 502);
          assert.equal(
            (
              await f.db.query("SELECT id FROM tc_devices WHERE uniqueid=$1", [
                uniqueId,
              ])
            ).rowCount,
            0,
          );
        },
      );
      await t.test(
        "SUPER device creation keeps its current tenant/root group and honors its quota",
        async () => {
          await f.db.query("UPDATE tc_tenants SET max_devices=1 WHERE id=$1", [
            f.superTenant.id,
          ]);
          const response = await f.call(
            f.superTenant.owner.id,
            "/api/devices",
            "POST",
            {
              name: f.marker + "-super-device",
              uniqueId: f.marker + "-super-device",
              groupId: f.b.group.id,
              attributes: { tenant_id: f.b.id },
            },
          );
          assert.equal(response.status, 201);
          const body = await response.json();
          assert.equal(body.groupId, f.superTenant.group.id);
          assert.equal(body.attributes.tenant_id, f.superTenant.id);
          const second = await f.call(
            f.superTenant.owner.id,
            "/api/devices",
            "POST",
            {
              name: f.marker + "-super-over-quota",
              uniqueId: f.marker + "-super-over-quota",
            },
          );
          assert.equal(second.status, 400);
        },
      );
      await t.test(
        "Native writes cannot change protected privileges, share other tenants, delete roots or bypass admin device deletion",
        async () => {
          const body = { ...f.a.owner, administrator: true };
          for (const [key, value] of [
            ["limitCommands", true],
            ["readonly", true],
            ["deviceReadonly", true],
            ["disableReports", true],
            ["expirationTime", "2099-01-01T00:00:00Z"],
          ]) {
            const response = await f.call(
              f.a.owner.id,
              "/api/users/" + f.a.owner.id,
              "PUT",
              { ...f.a.owner, [key]: value },
            );
            assert.equal(
              response.status,
              403,
              "Protected native flag must require tenant account management: " +
                key,
            );
          }
          assert.equal(
            (
              await f.call(f.a.owner.id, "/api/permissions", "POST", {
                userId: f.a.client.id,
                deviceId: f.a.device.id,
                unsupportedPermissionKey: true,
              })
            ).status,
            403,
          );
          assert.equal(
            (
              await f.call(
                f.a.owner.id,
                "/api/users/" + f.a.owner.id,
                "PUT",
                body,
              )
            ).status,
            403,
          );
          assert.equal(
            (
              await f.call(f.a.owner.id, "/api/users/" + f.a.owner.id, "PUT", {
                ...f.a.owner,
                attributes: { ...f.a.owner.attributes, is_super_admin: true },
              })
            ).status,
            403,
          );
          assert.equal(
            (
              await f.call(f.a.owner.id, "/api/permissions", "POST", {
                userId: f.a.client.id,
                deviceId: f.b.device.id,
              })
            ).status,
            404,
          );
          assert.equal(
            (
              await f.call(
                f.a.owner.id,
                "/api/groups/" + f.a.group.id,
                "DELETE",
              )
            ).status,
            400,
          );
          assert.equal(
            (
              await f.call(
                f.a.owner.id,
                "/api/devices/" + f.a.device.id,
                "DELETE",
              )
            ).status,
            403,
          );
        },
      );
      await t.test(
        "Suspension blocks current sessions immediately and resume preserves previously disabled users",
        async () => {
          assert.equal(
            (
              await f.call(
                f.superTenant.owner.id,
                "/api/super/tenants/" + f.a.id + "/suspend",
                "POST",
                {},
              )
            ).status,
            200,
          );
          for (const route of [
            "/api/admin/tenant/quota",
            "/api/admin/users",
            "/api/billing/kpis",
            "/api/commands/history",
          ])
            assert.equal(
              (await f.call(f.a.owner.id, route)).status,
              403,
              "Suspended tenant must be rejected on every protected request",
            );
          const disabled = (
            await f.db.query(
              "SELECT disabled,attributes FROM tc_users WHERE id=$1",
              [f.a.owner.id],
            )
          ).rows[0];
          assert.equal(disabled.disabled, true);
          assert.equal(
            parseAttributes(disabled.attributes).tenant_suspended,
            true,
          );
          assert.equal(
            (
              await f.call(
                f.superTenant.owner.id,
                "/api/super/tenants/" + f.a.id + "/resume",
                "POST",
                {},
              )
            ).status,
            200,
          );
          assert.equal(
            (
              await f.db.query("SELECT disabled FROM tc_users WHERE id=$1", [
                f.a.owner.id,
              ])
            ).rows[0].disabled,
            false,
          );
          assert.equal(
            (
              await f.db.query("SELECT disabled FROM tc_users WHERE id=$1", [
                f.a.disabledClient.id,
              ])
            ).rows[0].disabled,
            true,
          );
          assert.equal(
            (await f.call(f.a.owner.id, "/api/admin/tenant/quota")).status,
            200,
          );
        },
      );
      await t.test(
        "Manual onboarding creates independent active owner, 12-character temporary password and mandatory first change",
        async () => {
          const response = await f.call(
            f.superTenant.owner.id,
            "/api/super/tenants",
            "POST",
            {
              name: f.marker + "-onboarding",
              owner_name: "QA invited owner",
              owner_email: f.marker + "-invited@example.invalid",
              contact_phone: "+525550100199",
            },
          );
          assert.equal(response.status, 201);
          assert.equal(response.headers.get("cache-control"), "no-store");
          const body = await response.json();
          f.created.tenants.add(body.tenant.id);
          assert.equal(body.tenant.max_users, 50);
          assert.equal(body.tenant.max_devices, 50);
          assert.equal(body.tenant.evolution_api_key, undefined);
          assert.equal(body.invitation_sent, false);
          assert.equal(body.invitation.method, "manual");
          assert.equal(body.invitation.temporaryPassword.length, 12);
          assert(
            /[A-Z]/.test(body.invitation.temporaryPassword) &&
              /\d/.test(body.invitation.temporaryPassword),
            "Temporary password must satisfy uppercase and digit requirements",
          );
          const owner = (
            await f.db.query("SELECT * FROM tc_users WHERE id=$1", [
              body.tenant.owner_user_id,
            ])
          ).rows[0];
          assert.equal(owner.administrator, false);
          assert.equal(owner.disabled, false);
          assert.equal(
            parseAttributes(owner.attributes).force_password_change,
            true,
          );
          assert.equal(
            (await f.call(owner.id, "/api/admin/tenant/quota")).status,
            403,
          );
          const changed = await f.call(
            owner.id,
            "/api/account/password",
            "POST",
            {
              currentPassword: body.invitation.temporaryPassword,
              password: "ChangedFixture123!",
            },
          );
          assert.equal(changed.status, 200);
          const refreshedSession = await f.call(owner.id, "/api/account");
          assert.equal(refreshedSession.status, 200);
          assert.equal(
            (await refreshedSession.json()).user.attributes
              .force_password_change,
            false,
          );
          assert.equal(
            parseAttributes(
              (
                await f.db.query(
                  "SELECT attributes FROM tc_users WHERE id=$1",
                  [owner.id],
                )
              ).rows[0].attributes,
            ).force_password_change,
            false,
          );
          assert.equal(
            (await f.call(owner.id, "/api/admin/tenant/quota")).status,
            200,
          );
        },
      );
    } finally {
      await f.close();
    }
  },
);

test(
  "Device creation: manager scope, tenant isolation, unique ID, quotas, compensation and mobile registration",
  { skip: !enabled },
  async () => {
    const f = await fixture();
    const payload = (extra = {}) => ({
      name: "QA creación",
      uniqueId: String(randomInt(10000000, 90000000)),
      category: "moto-sport",
      color: "#0A76C4",
      iconSize: 1.5,
      phone: "+525550100100",
      model: "VL110C",
      notes: "QA",
      ...extra,
    });
    try {
      const { a, b } = f;
      assert.equal(
        (await f.call(b.client.id, "/api/admin/devices", "POST", payload()))
          .status,
        403,
      );
      await f.db.query(
        "UPDATE tc_tenant_members SET role='MANAGER' WHERE user_id=$1",
        [a.client.id],
      );
      await f.db.query("UPDATE tc_users SET disabled=false WHERE id=$1", [
        a.disabledClient.id,
      ]);
      const manager = a.client.id,
        subordinate = a.disabledClient.id;
      const noScope = await f.call(
        manager,
        "/api/admin/devices",
        "POST",
        payload({ assignedUserId: subordinate }),
      );
      assert.equal(noScope.status, 403);
      await f.db.query(
        "INSERT INTO tc_user_user(userid,manageduserid) VALUES($1,$2)",
        [manager, subordinate],
      );
      const options = await (
        await f.call(manager, "/api/admin/devices/options")
      ).json();
      assert(options.users.some((u) => u.id === subordinate));
      assert(!options.users.some((u) => u.tenant_id === b.id));
      assert(options.groups.every((g) => g.tenant_id === a.id));
      assert.equal(
        (await f.call(manager, "/api/admin/tenant/quota")).status,
        200,
      );
      assert.equal((await f.call(manager, "/api/admin/tenant/me")).status, 403);
      for (const extra of [
        { assignedUserId: b.client.id },
        { tenantId: b.id },
        { groupId: b.group.id },
      ])
        assert.equal(
          (await f.call(manager, "/api/admin/devices", "POST", payload(extra)))
            .status,
          403,
        );
      for (const extra of [
        { name: "x".repeat(61) },
        { uniqueId: "short" },
        { phone: "invalid" },
        { category: "unsupported" },
        { color: "red" },
        { iconSize: 2 },
        { notes: "x".repeat(501) },
      ])
        assert.equal(
          (await f.call(manager, "/api/admin/devices", "POST", payload(extra)))
            .status,
          400,
        );
      const value = payload({ assignedUserId: subordinate });
      const created = await f.call(
        manager,
        "/api/admin/devices",
        "POST",
        value,
      );
      assert.equal(created.status, 200);
      const { device } = await created.json();
      assert.equal(device.attributes.tenant_id, a.id);
      assert.equal(device.attributes.vehicleSize, 1.5);
      assert.equal(device.attributes.createdBy, manager);
      assert.equal(device.groupId, a.group.id);
      assert.equal(
        (
          await f.db.query(
            "SELECT 1 FROM tc_user_device WHERE userid=$1 AND deviceid=$2",
            [subordinate, device.id],
          )
        ).rowCount,
        1,
      );
      assert.equal(
        (
          await (
            await f.call(
              manager,
              "/api/admin/devices/check-uniqueid?uniqueId=" + value.uniqueId,
            )
          ).json()
        ).exists,
        true,
      );
      assert.equal(
        (await f.call(manager, "/api/admin/devices", "POST", value)).status,
        409,
      );
      const listed = await (await f.call(manager, "/api/admin/devices")).json();
      assert(listed.items.some((d) => d.id === device.id));
      assert(listed.items.every((d) => d.attributes.tenant_id === a.id));
      const unassigned = await (
        await f.call(manager, "/api/admin/devices", "POST", payload())
      ).json();
      assert(
        !(
          await (await f.call(manager, "/api/admin/devices")).json()
        ).items.some((d) => d.id === unassigned.device.id),
      );
      assert(
        (
          await (await f.call(a.owner.id, "/api/admin/devices")).json()
        ).items.some((d) => d.id === unassigned.device.id),
      );
      const cross = await f.call(
        f.superTenant.owner.id,
        "/api/admin/devices",
        "POST",
        payload({ assignedUserId: b.client.id }),
      );
      assert.equal(cross.status, 200);
      assert.equal((await cross.json()).device.attributes.tenant_id, b.id);
      const before = Number(
        (
          await f.db.query(
            "SELECT count(*) FROM tc_devices WHERE attributes::jsonb->>'tenant_id'=$1",
            [String(a.id)],
          )
        ).rows[0].count,
      );
      await f.db.query("UPDATE tc_tenants SET max_devices=$2 WHERE id=$1", [
        a.id,
        before + 1,
      ]);
      const race = await Promise.all([
        f.call(manager, "/api/admin/devices", "POST", payload()),
        f.call(manager, "/api/admin/devices", "POST", payload()),
      ]);
      assert.deepEqual(race.map((r) => r.status).sort(), [200, 400]);
      const quota = await race.find((r) => r.status === 400).json();
      assert.equal(quota.error, "quota_devices_exceeded");
      assert.equal(quota.used, before + 1);
      assert.equal(quota.max, before + 1);
      await f.db.query("UPDATE tc_tenants SET max_devices=50 WHERE id=$1", [
        a.id,
      ]);
      f.control.failNextDevicePermission = true;
      const failed = payload();
      assert.equal(
        (await f.call(a.owner.id, "/api/admin/devices", "POST", failed)).status,
        502,
      );
      assert.equal(
        (
          await f.db.query("SELECT 1 FROM tc_devices WHERE uniqueid=$1", [
            failed.uniqueId,
          ])
        ).rowCount,
        0,
      );
      assert.equal(
        (
          await f.call(
            manager,
            "/api/admin/devices",
            "POST",
            payload({
              mobileDevice: true,
              uniqueId: "android-a1b2c3d4e5f60123",
            }),
          )
        ).status,
        400,
      );
      const currentCount = Number(
        (
          await f.db.query(
            "SELECT count(*) FROM tc_devices WHERE attributes::jsonb->>'tenant_id'=$1",
            [String(a.id)],
          )
        ).rows[0].count,
      );
      const seeds = await f.db.query(
        "INSERT INTO tc_devices(name,uniqueid,groupid,attributes) SELECT $1::text,$1::text||'-'||i,$2,$3 FROM generate_series(1,$4::int) i RETURNING id",
        [
          f.marker + "-quota",
          a.group.id,
          JSON.stringify({ tenant_id: a.id }),
          50 - currentCount,
        ],
      );
      seeds.rows.forEach((row) => f.created.devices.add(row.id));
      const fiftyFirst = await f.call(
        a.owner.id,
        "/api/admin/devices",
        "POST",
        payload(),
      );
      assert.equal(fiftyFirst.status, 400);
      assert.deepEqual(await fiftyFirst.json(), {
        error: "quota_devices_exceeded",
        used: 50,
        max: 50,
      });
    } finally {
      await f.close();
    }
  },
);

test(
  "Super management: scoped users, protected owners, device moves, quotas and compensating rollback",
  { skip: !enabled },
  async () => {
    const f = await fixture();
    const { a, b } = f,
      uid = f.superTenant.owner.id;
    try {
      assert.equal((await f.call(a.owner.id, "/api/super/users")).status, 403);
      assert.equal((await f.call(a.client.id, "/api/super/audit")).status, 403);
      const mirror = await f.db.query(
        "INSERT INTO tc_mirror_tokens(token,creator_user_id,reference_name,expires_at,permissions,tenant_id) VALUES($1,$2,'Move QA',NOW()+interval '2 hours','{}',$3) RETURNING id",
        [
          randomUUID().replaceAll("-", "") + "0123456789abcdef",
          a.owner.id,
          a.id,
        ],
      );
      await f.db.query(
        "INSERT INTO tc_mirror_devices(token_id,device_id) VALUES($1,$2)",
        [mirror.rows[0].id, a.device.id],
      );
      const list = await (
        await f.call(uid, `/api/super/users?tenantId=${a.id}&role=VIEWER`)
      ).json();
      assert(list.items.some((u) => u.id === a.client.id));
      assert(list.items.every((u) => u.tenant_id === a.id));
      assert(
        list.items.every(
          (u) => !("attributes" in u) && !("hashedpassword" in u),
        ),
      );
      assert.equal(
        (
          await f.call(
            uid,
            `/api/super/users/${a.owner.id}/move-tenant`,
            "POST",
            { targetTenantId: b.id },
          )
        ).status,
        400,
      );
      await f.db.query("UPDATE tc_tenants SET max_devices=1 WHERE id=$1", [
        b.id,
      ]);
      const move = () =>
        f.call(uid, `/api/super/devices/${a.device.id}/move-tenant`, "POST", {
          targetTenantId: b.id,
        });
      assert.equal((await (await move()).json()).error, "quota_exceeded");
      await f.db.query("UPDATE tc_tenants SET max_devices=50 WHERE id=$1", [
        b.id,
      ]);
      f.control.failNextDevicePermission = true;
      assert.equal((await move()).status, 502);
      let device = (
        await f.db.query("SELECT * FROM tc_devices WHERE id=$1", [a.device.id])
      ).rows[0];
      assert.equal(parseAttributes(device.attributes).tenant_id, a.id);
      assert.equal(device.groupid, a.group.id);
      assert.equal(
        (
          await f.db.query(
            "SELECT 1 FROM tc_user_device WHERE userid=$1 AND deviceid=$2",
            [a.client.id, a.device.id],
          )
        ).rowCount,
        1,
      );
      const response = await move();
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.equal(result.device.attributes.tenant_id, b.id);
      assert.equal(result.device.attributes.tenantId, b.id);
      assert.equal(result.device.groupId, b.group.id);
      assert.equal(
        (
          await f.db.query(
            "SELECT 1 FROM tc_user_device WHERE userid=$1 AND deviceid=$2",
            [a.client.id, a.device.id],
          )
        ).rowCount,
        0,
      );
      assert.equal(
        (
          await f.db.query(
            "SELECT 1 FROM tc_user_device WHERE userid=$1 AND deviceid=$2",
            [b.owner.id, a.device.id],
          )
        ).rowCount,
        1,
      );
      assert.equal(
        (
          await f.db.query(
            "SELECT tenant_id FROM tc_command_history WHERE device_id=$1",
            [a.device.id],
          )
        ).rows[0].tenant_id,
        b.id,
      );
      const audit = await (await f.call(uid, "/api/super/audit")).json();
      assert(
        audit.items.some(
          (x) =>
            x.action === "move_device" &&
            x.entity_id === a.device.id &&
            x.from_tenant === a.id &&
            x.to_tenant === b.id,
        ),
      );
      assert.equal((await move()).status, 400);
      assert.equal(
        (
          await f.db.query("SELECT revoked FROM tc_mirror_tokens WHERE id=$1", [
            mirror.rows[0].id,
          ])
        ).rows[0].revoked,
        true,
      );
      assert.equal(
        (
          await f.raw.query("SELECT 1 FROM tc_audit_log WHERE entity_id=$1", [
            a.device.id,
          ])
        ).rowCount,
        0,
      );
    } finally {
      await f.close();
    }
  },
);
test(
  "Moving user preserves assigned devices and billing, removes old access and records audit",
  { skip: !enabled },
  async () => {
    const f = await fixture();
    const { a, b } = f,
      uid = f.superTenant.owner.id;
    try {
      const response = await f.call(
        uid,
        `/api/super/users/${a.client.id}/move-tenant`,
        "POST",
        { targetTenantId: b.id },
      );
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.equal(result.devices.length, 1);
      assert.equal(result.user.attributes.tenant_id, b.id);
      assert.equal(
        (
          await f.db.query(
            "SELECT tenant_id FROM tc_tenant_members WHERE user_id=$1",
            [a.client.id],
          )
        ).rows[0].tenant_id,
        b.id,
      );
      assert.equal(
        (
          await f.db.query(
            "SELECT tenant_id FROM tc_billing_subscriptions WHERE user_id=$1",
            [a.client.id],
          )
        ).rows[0].tenant_id,
        b.id,
      );
      const perms = (
        await f.db.query(
          "SELECT userid FROM tc_user_device WHERE deviceid=$1",
          [a.device.id],
        )
      ).rows
        .map((x) => x.userid)
        .sort((x, y) => x - y);
      assert.deepEqual(
        perms,
        [a.client.id, b.owner.id].sort((x, y) => x - y),
      );
      assert.equal(
        (
          await f.db.query(
            "SELECT 1 FROM tc_audit_log WHERE action='move_user' AND entity_id=$1",
            [a.client.id],
          )
        ).rowCount,
        1,
      );
      assert.equal(
        (
          await f.call(a.owner.id, `/api/admin/users/${a.client.id}`, "PUT", {
            name: "Forbidden edit",
          })
        ).status,
        404,
      );
    } finally {
      await f.close();
    }
  },
);
test(
  "Super can move legacy device without tenant; audit preserves null source",
  { skip: !enabled },
  async () => {
    const f = await fixture();
    try {
      await f.db.query("UPDATE tc_devices SET attributes='{}' WHERE id=$1", [
        f.a.device.id,
      ]);
      const listed = await (
        await f.call(f.superTenant.owner.id, "/api/admin/devices")
      ).json();
      assert(
        listed.items
          .find((d) => d.id === f.a.device.id)
          .metadata.assigned_clients.includes(f.a.client.name),
      );
      assert.equal(
        (
          await f.call(
            f.a.owner.id,
            `/api/super/devices/${f.a.device.id}/move-tenant`,
            "POST",
            { targetTenantId: f.b.id },
          )
        ).status,
        403,
      );
      const response = await f.call(
        f.superTenant.owner.id,
        `/api/super/devices/${f.a.device.id}/move-tenant`,
        "POST",
        { targetTenantId: f.b.id },
      );
      assert.equal(response.status, 200);
      assert.equal((await response.json()).fromTenantId, null);
      const audit = (
        await f.db.query(
          "SELECT from_tenant,to_tenant FROM tc_audit_log WHERE entity_id=$1 AND action='move_device'",
          [f.a.device.id],
        )
      ).rows[0];
      assert.equal(audit.from_tenant, null);
      assert.equal(audit.to_tenant, f.b.id);
    } finally {
      await f.close();
    }
  },
);

test(
  "Master settings: scoped audit, reset password, client assignment and company billing",
  { skip: !enabled },
  async () => {
    const f = await fixture();
    const { a, b } = f,
      superId = f.superTenant.owner.id;
    try {
      assert.equal(
        (await f.call(a.owner.id, "/api/super/company-billing")).status,
        403,
      );
      const invoice = await f.call(
        superId,
        "/api/super/company-billing",
        "POST",
        {
          tenantId: a.id,
          amount: 19.99,
          description: "Licencia QA",
          dueDate: "2026-12-01",
        },
      );
      assert.equal(invoice.status, 201);
      const invoiceId = (await invoice.json()).invoice.id;
      const listed = await (
        await f.call(superId, "/api/super/company-billing")
      ).json();
      assert(listed.invoices.some((i) => i.id === invoiceId));
      assert.equal(
        (
          await f.call(
            superId,
            `/api/super/company-billing/${invoiceId}/pay`,
            "POST",
            {},
          )
        ).status,
        200,
      );
      const reset = await f.call(
        superId,
        `/api/super/users/${a.client.id}/reset-password`,
        "POST",
        {},
      );
      assert.equal(reset.status, 200);
      const secret = await reset.json();
      assert.equal(secret.temporaryPassword.length, 12);
      assert.equal(
        parseAttributes(
          (
            await f.db.query("SELECT attributes FROM tc_users WHERE id=$1", [
              a.client.id,
            ])
          ).rows[0].attributes,
        ).force_password_change,
        true,
      );
      assert.equal(
        (
          await f.db.query(
            "SELECT epoch FROM tc_session_revocations WHERE user_id=$1",
            [a.client.id],
          )
        ).rows[0].epoch,
        "1",
      );
      assert.equal(
        (
          await f.call(
            a.owner.id,
            `/api/super/users/${b.client.id}/reset-password`,
            "POST",
            {},
          )
        ).status,
        403,
      );
      assert.equal(
        (
          await f.call(
            a.owner.id,
            `/api/admin/devices/${a.device.id}/assign-client`,
            "POST",
            { userId: b.client.id },
          )
        ).status,
        404,
      );
      assert.equal(
        (
          await f.call(
            a.owner.id,
            `/api/admin/devices/${a.device.id}/assign-client`,
            "POST",
            { userId: a.client.id },
          )
        ).status,
        200,
      );
      assert.equal(
        (
          await f.call(
            b.owner.id,
            `/api/admin/devices/${a.device.id}/assign-client`,
            "POST",
            { userId: b.client.id },
          )
        ).status,
        404,
      );
      const own = await (
        await f.call(a.owner.id, `/api/admin/audit?tenantId=${b.id}`)
      ).json();
      assert(own.items.length);
      assert(
        own.items.every((i) => i.from_tenant === a.id || i.to_tenant === a.id),
      );
      const filtered = await (
        await f.call(
          superId,
          `/api/super/audit?tenantId=${a.id}&action=password_reset`,
        )
      ).json();
      assert.equal(filtered.items.length, 1);
      assert.equal(filtered.items[0].entity_id, a.client.id);
      assert.equal(
        (
          await f.call(
            a.owner.id,
            "/api/app/device-status?androidId=a1b2c3d4e5f60123",
          )
        ).status,
        404,
      );
    } finally {
      await f.close();
    }
  },
);

test(
  "Mobile cleanup migration removes only mobile devices and retains FCM alert tokens",
  { skip: !enabled },
  async () => {
    const f = await fixture();
    const client = await f.db.connect();
    try {
      await client.query("BEGIN");
      const mobile = (
        await client.query(
          "INSERT INTO tc_devices(name,uniqueid,attributes) VALUES($1,$2,$3) RETURNING id",
          [
            f.marker + "-mobile",
            f.marker + "-android",
            JSON.stringify({ mobileDevice: true }),
          ],
        )
      ).rows[0];
      await client.query(
        "INSERT INTO tc_user_device(userid,deviceid) VALUES($1,$2)",
        [f.a.client.id, mobile.id],
      );
      await client.query(
        "INSERT INTO tc_app_device_registrations(user_id,device_id,unique_id) VALUES($1,$2,$3)",
        [f.a.client.id, mobile.id, f.marker + "-android"],
      );
      await client.query(
        "INSERT INTO tc_user_push_tokens(user_id,token,tenant_id) VALUES($1,$2,$3)",
        [f.a.client.id, f.marker + "-push", f.a.id],
      );
      const sql = await fs.readFile(
        new URL("./migrations/014_remove_mobile_devices.sql", import.meta.url),
        "utf8",
      );
      await client.query(sql.replace(/^BEGIN;/, "").replace(/COMMIT;\s*$/, ""));
      assert.equal(
        (
          await client.query("SELECT 1 FROM tc_devices WHERE id=$1", [
            mobile.id,
          ])
        ).rowCount,
        0,
      );
      assert.equal(
        (
          await client.query("SELECT 1 FROM tc_devices WHERE id=$1", [
            f.a.device.id,
          ])
        ).rowCount,
        1,
      );
      assert.equal(
        (
          await client.query(
            "SELECT 1 FROM tc_user_push_tokens WHERE token=$1",
            [f.marker + "-push"],
          )
        ).rowCount,
        1,
      );
      assert.equal(
        (
          await client.query(
            "SELECT 1 FROM tc_app_device_registrations WHERE device_id=$1",
            [mobile.id],
          )
        ).rowCount,
        0,
      );
    } finally {
      await client.query("ROLLBACK");
      client.release();
      await f.close();
    }
  },
);

test(
  "Concurrent user move and password reset keep native attributes and membership aligned",
  { skip: !enabled },
  async () => {
    const f = await fixture();
    try {
      const uid = f.a.client.id,
        superId = f.superTenant.owner.id;
      const responses = await Promise.all([
        f.call(superId, `/api/super/users/${uid}/reset-password`, "POST", {}),
        f.call(superId, `/api/super/users/${uid}/move-tenant`, "POST", {
          targetTenantId: f.b.id,
        }),
      ]);
      assert.deepEqual(
        responses.map((r) => r.status),
        [200, 200],
      );
      const user = (
        await f.db.query("SELECT attributes FROM tc_users WHERE id=$1", [uid])
      ).rows[0];
      assert.equal(parseAttributes(user.attributes).tenant_id, f.b.id);
      assert.equal(
        parseAttributes(user.attributes).force_password_change,
        true,
      );
      assert.equal(
        (
          await f.db.query(
            "SELECT tenant_id FROM tc_tenant_members WHERE user_id=$1",
            [uid],
          )
        ).rows[0].tenant_id,
        f.b.id,
      );
    } finally {
      await f.close();
    }
  },
);
