import {
  generateServiceReminders,
  deliverServicePending,
} from "./service-billing.js";
import { mexicoDay } from "./service-policy.js";
import { systemNotificationAllowed } from "./notification-preferences.js";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import fs from "node:fs/promises";
import process from "node:process";
import { Pool } from "pg";
import { createApp } from "./api.js";
import { parseAttributes } from "./tenant.js";
import { writeAuditEvent } from "./audit-writer.js";
import { verifyChain } from "./audit-routes.js";
import { monitorAudit } from "./audit-verify.js";
import { checkGeoroutes } from "./georoute-job.js";

const enabled = Boolean(
  process.env.TEST_TENANT_DATABASE_URL && process.env.TEST_TENANT_ADMIN_URL,
);
test(
  "Audit v2: concurrent chain, append-only RLS, masked export and preflight failure blocks mutation",
  { skip: !enabled },
  async () => {
    const f = await fixture(),
      access = f.app.locals.tenantAccess,
      ctx = await access.resolve(f.superTenant.owner);
    try {
      await access.run(ctx, () =>
        Promise.all(
          Array.from({ length: 15 }, (_, i) =>
            writeAuditEvent(access.pool, {
              action: "user.edit",
              actor_id: f.superTenant.owner.id,
              actor_name: "QA",
              actor_role: "SUPER_ADMIN",
              actor_type: "usuario",
              tenant_id: f.a.id,
              entity_type: "user",
              entity_id: String(f.a.client.id),
              after: {
                email: "client@example.invalid",
                phone: "+525550100100",
                password: "DO-NOT-STORE",
                i,
              },
            }),
          ),
        ),
      );
      const integrity = await access.run(ctx, () => verifyChain(access.pool));
      assert.equal(integrity.broken, 0);
      assert.equal(
        (
          await f.call(
            f.superTenant.owner.id,
            `/api/admin/users/${f.a.client.id}`,
            "PUT",
            {
              name: "QA scoped edit",
              email: f.a.client.email,
              phone: f.a.client.phone,
            },
          )
        ).status,
        200,
      );
      const principalView = await access.run(
        { tenantId: f.superTenant.id, isSuperAdmin: false },
        () =>
          access.pool.query(
            "SELECT id FROM tc_audit_events WHERE entity_id=$1 AND action IN('audit.intent','user.edit')",
            [String(f.a.client.id)],
          ),
      );
      assert.equal(principalView.rowCount, 0);
      const zoned = await access.pool.connect(ctx);
      try {
        await zoned.query("BEGIN");
        await zoned.query("SET LOCAL TIME ZONE 'America/Mexico_City'");
        await writeAuditEvent(zoned, {
          action: "user.edit",
          actor_id: f.superTenant.owner.id,
          actor_name: "QA",
          actor_role: "SUPER_ADMIN",
          actor_type: "usuario",
          tenant_id: f.a.id,
          entity_type: "user",
          entity_id: String(f.a.client.id),
          after: { email: "client@example.invalid" },
        });
        await zoned.query("COMMIT");
      } finally {
        zoned.release();
      }
      assert.equal(
        (await access.run(ctx, () => verifyChain(access.pool))).broken,
        0,
      );
      const list = await (
        await f.call(f.a.owner.id, "/api/admin/audit?limit=25")
      ).json();
      assert(list.items.length > 0);
      assert(list.items.every((e) => e.tenant_id === f.a.id));
      assert(
        list.items.every((e) => !JSON.stringify(e).includes("DO-NOT-STORE")),
      );
      const row = list.items.find((e) => e.action === "user.edit");
      assert(row.after.email.includes("***"));
      assert.equal(
        (await f.call(f.a.client.id, "/api/admin/audit")).status,
        403,
      );
      assert.equal(
        (
          await f.call(f.a.client.id, "/api/users/" + f.a.client.id, "PUT", {
            ...f.a.client,
            attributes: { ...f.a.client.attributes, audit_support: true },
          })
        ).status,
        403,
      );
      const financeId = await access.run(ctx, () =>
        writeAuditEvent(access.pool, {
          action: "invoice.create",
          actor_id: f.superTenant.owner.id,
          actor_name: "QA",
          actor_role: "SUPER_ADMIN",
          actor_type: "usuario",
          tenant_id: f.a.id,
          entity_type: "invoice",
          entity_id: "qa",
          after: { amount: 100, folio: "QA" },
        }),
      );
      await f.db.query(
        "UPDATE tc_users SET attributes=(COALESCE(NULLIF(attributes,''),'{}')::jsonb||'{\"audit_support\":true}'::jsonb)::text WHERE id=$1",
        [f.a.client.id],
      );
      const supportList = await (
        await f.call(f.a.client.id, "/api/admin/audit")
      ).json();
      assert(supportList.items.every((e) => e.category !== "finanzas"));
      assert.equal(
        (await f.call(f.a.client.id, "/api/admin/audit/" + financeId)).status,
        404,
      );
      const supportExport = await (
        await f.call(f.a.client.id, "/api/admin/audit/export", "POST", {
          format: "csv",
          filters: { category: "finanzas" },
        })
      ).json();
      assert.equal(supportExport.items.length, 0);
      assert.equal(
        (await f.call(f.b.owner.id, "/api/admin/audit/" + row.id)).status,
        404,
      );
      const exported = await (
        await f.call(f.a.owner.id, "/api/admin/audit/export", "POST", {
          format: "csv",
          filters: { action: "user.edit" },
        })
      ).json();
      assert(exported.csv.includes("reportId"));
      assert(exported.items.every((e) => e.action === "user.edit"));
      assert.equal(exported.meta.sha256.length, 64);
      assert(exported.csv.startsWith('"# '));
      assert.equal(
        createHash("sha256")
          .update(exported.csv.slice(exported.csv.indexOf("\r\n") + 2))
          .digest("hex"),
        exported.meta.sha256,
      );
      await access.run(ctx, async () => {
        await assert.rejects(
          access.pool.query(
            "UPDATE tc_audit_events SET actor_name='tamper' WHERE id=$1",
            [row.id],
          ),
        );
        await assert.rejects(
          access.pool.query("DELETE FROM tc_audit_events WHERE id=$1", [
            row.id,
          ]),
        );
        await assert.rejects(access.pool.query("TRUNCATE tc_audit_events"));
      });
      await f.db.query(
        "UPDATE tc_audit_events SET actor_name='operator corruption simulation' WHERE id=$1",
        [row.id],
      );
      assert(
        (await access.run(ctx, () => verifyChain(access.pool))).broken > 0,
      );
      await f.db.query(
        "UPDATE tc_audit_events SET actor_name='QA' WHERE id=$1",
        [row.id],
      );
      assert.equal(
        (await access.run(ctx, () => verifyChain(access.pool))).broken,
        0,
      );
      await f.db.query(
        `CREATE OR REPLACE FUNCTION qa_audit_fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.actor_id=${f.superTenant.owner.id} THEN RAISE EXCEPTION 'qa_audit_failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER qa_audit_fault BEFORE INSERT ON tc_audit_events FOR EACH ROW EXECUTE FUNCTION qa_audit_fault()`,
      );
      const count = f.writes.length;
      assert.equal(
        (
          await f.call(
            f.superTenant.owner.id,
            `/api/super/users/${f.a.client.id}`,
            "DELETE",
            { confirmation: "ELIMINAR" },
          )
        ).status,
        503,
      );
      assert.equal(f.writes.length, count);
      assert.equal(
        (
          await f.db.query("SELECT disabled FROM tc_users WHERE id=$1", [
            f.a.client.id,
          ])
        ).rows[0].disabled,
        false,
      );
    } finally {
      await f.db.query(
        "DROP TRIGGER IF EXISTS qa_audit_fault ON tc_audit_events; DROP FUNCTION IF EXISTS qa_audit_fault()",
      );
      await f.close();
    }
  },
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
      assert.equal(
        (await f.call(uid, `/api/users/${target}`, "DELETE")).status,
        403,
      );
      const list = await (
        await f.call(
          uid,
          "/api/super/users?search=" + encodeURIComponent(f.marker),
        )
      ).json();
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
  model: row.model,
  phone: row.phone,
  groupId: row.groupid,
  disabled: row.disabled,
  status: (row.status || "online").trim(),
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
  await db.query(
    "CREATE SEQUENCE IF NOT EXISTS qa_fixture_blocks START 150000",
  );
  let serial =
    Number(
      (await db.query("SELECT nextval('qa_fixture_blocks') AS id")).rows[0].id,
    ) * 200;
  const nextId = () => ++serial;
  const created = {
    users: new Set(),
    groups: new Set(),
    devices: new Set(),
    tenants: new Set(),
    plans: new Set(),
    notifications: new Set(),
    geofences: new Set(),
    positions: new Set(),
  };
  const passwords = new Map();
  const writes = [];
  const control = { failNextDevicePermission: false, failOsrm: false };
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
    if (parsed.hostname === "router.project-osrm.org") {
      if (control.failOsrm) return new Response("", { status: 503 });
      const coordinates = path
        .split("/")
        .at(-1)
        .split(";")
        .map((p) => p.split(",").map(Number));
      return Response.json({
        code: "Ok",
        routes: [
          {
            geometry: { type: "LineString", coordinates },
            distance: 12000,
            duration: 900,
          },
        ],
      });
    }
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
    if (path === "/api/groups" && method === "GET")
      return Response.json(
        (
          await db.query(
            'SELECT g.id,g.name,g.groupid AS "groupId",g.attributes FROM tc_groups g WHERE $1::boolean OR EXISTS(SELECT 1 FROM tc_user_group ug WHERE ug.groupid=g.id AND ug.userid=$2)',
            [service, caller || -1],
          )
        ).rows,
      );
    if (path === "/api/geofences" && method === "POST") {
      assert(service);
      const gid = nextId();
      created.geofences.add(gid);
      await db.query(
        "INSERT INTO tc_geofences(id,name,area,description,attributes) VALUES($1,$2,$3,$4,$5)",
        [
          gid,
          body.name,
          body.area,
          body.description || "",
          JSON.stringify(body.attributes || {}),
        ],
      );
      return Response.json({ ...body, id: gid }, { status: 201 });
    }
    if (/^\/api\/geofences\/\d+$/.test(path) && method === "PUT") {
      assert(service);
      const gid = Number(path.split("/").pop());
      await db.query(
        "UPDATE tc_geofences SET name=$2,area=$3,description=$4,attributes=$5 WHERE id=$1",
        [
          gid,
          body.name,
          body.area,
          body.description || "",
          JSON.stringify(body.attributes || {}),
        ],
      );
      return Response.json({ ...body, id: gid });
    }
    if (/^\/api\/geofences\/\d+$/.test(path) && method === "DELETE") {
      assert(service);
      const gid = Number(path.split("/").pop());
      await db.query("DELETE FROM tc_user_geofence WHERE geofenceid=$1", [gid]);
      await db.query("DELETE FROM tc_device_geofence WHERE geofenceid=$1", [
        gid,
      ]);
      await db.query("DELETE FROM tc_geofences WHERE id=$1", [gid]);
      return new Response(null, { status: 204 });
    }
    if (path === "/api/commands/types" && method === "GET")
      return Response.json(
        [
          "engineStop",
          "engineResume",
          "positionSingle",
          "custom",
          "rebootDevice",
        ].map((type) => ({ type })),
      );
    if (path === "/api/commands/send" && method === "POST")
      return Response.json({ accepted: true });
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
        "UPDATE tc_devices SET name=$2,uniqueid=$3,groupid=$4,attributes=$5,phone=$6,model=$7 WHERE id=$1",
        [
          did,
          body.name,
          body.uniqueId,
          body.groupId,
          JSON.stringify(body.attributes),
          body.phone,
          body.model,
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
    if (path === "/api/notifications" && method === "POST") {
      assert(service);
      const nid = nextId();
      created.notifications.add(nid);
      await db.query(
        'INSERT INTO tc_notifications(id,type,"always",notificators,description,attributes) VALUES($1,$2,$3,$4,$5,$6)',
        [
          nid,
          body.type,
          body.always,
          body.notificators,
          body.description,
          JSON.stringify(body.attributes),
        ],
      );
      return Response.json({ ...body, id: nid }, { status: 201 });
    }
    if (/^\/api\/notifications\/\d+$/.test(path) && method === "PUT") {
      assert(service);
      const nid = Number(path.split("/").pop());
      await db.query(
        'UPDATE tc_notifications SET type=$2,"always"=$3,notificators=$4,description=$5,attributes=$6 WHERE id=$1',
        [
          nid,
          body.type,
          body.always,
          body.notificators,
          body.description || "",
          JSON.stringify(body.attributes),
        ],
      );
      return Response.json({ ...body, id: nid });
    }
    if (/^\/api\/notifications\/\d+$/.test(path) && method === "DELETE") {
      const nid = Number(path.split("/").pop());
      await db.query(
        "DELETE FROM tc_device_notification WHERE notificationid=$1",
        [nid],
      );
      await db.query(
        "DELETE FROM tc_user_notification WHERE notificationid=$1",
        [nid],
      );
      await db.query("DELETE FROM tc_notifications WHERE id=$1", [nid]);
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
      if (body.notificationId || body.geofenceId) {
        const table = body.notificationId
          ? body.deviceId
            ? "tc_device_notification"
            : "tc_user_notification"
          : body.deviceId
            ? "tc_device_geofence"
            : "tc_user_geofence";
        const first = body.deviceId ? "deviceid" : "userid",
          second = body.notificationId ? "notificationid" : "geofenceid";
        if (method === "DELETE")
          await db.query(
            `DELETE FROM ${table} WHERE ${first}=$1 AND ${second}=$2`,
            [
              body.deviceId || body.userId,
              body.notificationId || body.geofenceId,
            ],
          );
        else
          await db.query(
            `INSERT INTO ${table}(${first},${second}) VALUES($1,$2) ON CONFLICT DO NOTHING`,
            [
              body.deviceId || body.userId,
              body.notificationId || body.geofenceId,
            ],
          );
        return new Response(null, { status: 204 });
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
    const cleanup = await db.connect();
    await cleanup.query("SET session_replication_role=replica");
    try {
      const nids = [...created.notifications],
        geoids = [...created.geofences];
      await cleanup.query(
        "DELETE FROM tc_user_notification WHERE notificationid=ANY($1::int[]) OR userid=ANY($2::int[])",
        [nids, uids],
      );
      await cleanup.query(
        "DELETE FROM tc_device_notification WHERE notificationid=ANY($1::int[]) OR deviceid=ANY($2::int[])",
        [nids, dids],
      );
      await cleanup.query(
        "DELETE FROM tc_device_geofence WHERE geofenceid=ANY($1::int[]) OR deviceid=ANY($2::int[])",
        [geoids, dids],
      );
      await cleanup.query(
        "DELETE FROM tc_user_geofence WHERE geofenceid=ANY($1::int[]) OR userid=ANY($2::int[])",
        [geoids, uids],
      );
      await cleanup.query(
        "DELETE FROM tc_notifications WHERE id=ANY($1::int[])",
        [nids],
      );
      await cleanup.query("DELETE FROM tc_geofences WHERE id=ANY($1::int[])", [
        geoids,
      ]);
      for (const row of (
        await cleanup.query(
          "SELECT id FROM tc_tenants WHERE name LIKE $1 OR owner_user_id=ANY($2::int[])",
          [marker + "%", uids],
        )
      ).rows)
        created.tenants.add(row.id);
      const tids = [...created.tenants];
      for (const table of [
        "tc_georoute_delivery",
        "tc_georoute_events",
        "tc_georoute_runs",
        "tc_georoute_devices",
        "tc_georoutes",
      ])
        await cleanup.query(
          `DELETE FROM ${table} WHERE tenant_id=ANY($1::int[])`,
          [tids],
        );
      await cleanup.query(
        "DELETE FROM tc_tenant_members WHERE user_id=ANY($1::int[]) OR tenant_id=ANY($2::int[])",
        [uids, tids],
      );
      await cleanup.query(
        "DELETE FROM tc_audit_events WHERE tenant_id=ANY($1::int[]) OR source_tenant_id=ANY($1::int[]) OR target_tenant_id=ANY($1::int[]) OR actor_id=ANY($2::int[])",
        [tids, uids],
      );
      await cleanup.query(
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
        await cleanup.query(
          `DELETE FROM ${table} WHERE tenant_id=ANY($1::int[])`,
          [tids],
        );
      await cleanup.query("DELETE FROM tc_tenants WHERE id=ANY($1::int[])", [
        tids,
      ]);
      await cleanup.query(
        "DELETE FROM tc_user_user WHERE userid=ANY($1::int[]) OR manageduserid=ANY($1::int[])",
        [uids],
      );
      await cleanup.query(
        "DELETE FROM tc_user_device WHERE userid=ANY($1::int[]) OR deviceid=ANY($2::int[])",
        [uids, dids],
      );
      await cleanup.query(
        "DELETE FROM tc_user_group WHERE userid=ANY($1::int[]) OR groupid=ANY($2::int[])",
        [uids, gids],
      );
      await cleanup.query("DELETE FROM tc_devices WHERE id=ANY($1::int[])", [
        dids,
      ]);
      await cleanup.query(
        "DELETE FROM tc_positions WHERE id=ANY($1::bigint[])",
        [[...created.positions]],
      );
      await cleanup.query("DELETE FROM tc_groups WHERE id=ANY($1::int[])", [
        gids,
      ]);
      await cleanup.query("DELETE FROM tc_users WHERE id=ANY($1::int[])", [
        uids,
      ]);
      await cleanup.query(
        "DELETE FROM tc_billing_plans WHERE id=ANY($1::int[])",
        [[...created.plans]],
      );
    } finally {
      await cleanup.query("SET session_replication_role=origin");
      cleanup.release();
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
          sendWhatsApp: async (...args) => {
            control.serviceWhatsappCalls ||= [];
            control.serviceWhatsappCalls.push(args);
            return { sent: true };
          },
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
      serviceCall: (body, token = "qa-service-key") =>
        fetch(base + "/api/internal/service-whatsapp", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        }),
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}

test(
  "Georoutes: tenant CRUD, forced RLS, assignments, OSRM errors and durable simulation",
  { skip: !enabled },
  async () => {
    const f = await fixture();
    try {
      const payload = {
        name: f.marker + "-route",
        origin: { lat: 18.4, lng: -97.4, label: "Origen QA" },
        destination: { lat: 18.4, lng: -97.3, label: "Destino QA" },
        waypoints: [],
        deviceIds: [f.a.device.id],
        schedule: null,
        expectedDurationMin: 10,
        toleranceMin: 2,
        deviationRadiusM: 200,
      };
      assert.equal(
        (await f.call(f.a.client.id, "/api/georoutes", "POST", payload)).status,
        403,
      );
      assert.equal(
        (
          await f.call(f.a.owner.id, "/api/georoutes", "POST", {
            ...payload,
            deviceIds: [f.b.device.id],
          })
        ).status,
        400,
      );
      const response = await f.call(
        f.a.owner.id,
        "/api/georoutes",
        "POST",
        payload,
      );
      assert.equal(response.status, 201, await response.clone().text());
      const r = await response.json();
      assert.equal(r.checkpoints.length, 5);
      assert.equal(
        (await f.call(f.b.owner.id, "/api/georoutes/" + r.id)).status,
        404,
      );
      assert.equal(
        (
          await f.call(f.b.owner.id, "/api/georoutes/" + r.id, "PATCH", {
            name: "foreign",
          })
        ).status,
        404,
      );
      const other = await (
        await f.call(f.b.owner.id, "/api/georoutes", "POST", {
          ...payload,
          deviceIds: [f.b.device.id],
        })
      ).json();
      const list = await (await f.call(f.a.owner.id, "/api/georoutes")).json();
      assert(list.items.some((x) => x.id === r.id));
      assert(!list.items.some((x) => x.id === other.id));
      const global = await (
        await f.call(f.superTenant.owner.id, "/api/georoutes")
      ).json();
      assert(global.items.some((x) => x.id === other.id));
      assert.equal(
        (
          await f.call(f.a.owner.id, `/api/georoutes/${r.id}/devices`, "POST", {
            deviceIds: [f.b.device.id],
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await f.call(
            f.a.owner.id,
            `/api/georoutes/${r.id}/recalculate`,
            "POST",
            { waypoints: [{ lat: 18.4, lng: -97.35, label: "Paso" }] },
          )
        ).status,
        200,
      );
      f.control.failOsrm = true;
      assert.equal(
        (await f.call(f.a.owner.id, "/api/georoutes/preview", "POST", payload))
          .status,
        503,
      );
      f.control.failOsrm = false;
      const now = new Date(),
        deliveries = [];
      const fix = async (lat, lng, time) => {
        const pid = (
          await f.db.query(
            "INSERT INTO tc_positions(deviceid,protocol,servertime,devicetime,fixtime,valid,latitude,longitude,altitude,speed,course,attributes) VALUES($1,'qa',$2,$2,$2,true,$3,$4,0,0,0,'{}') RETURNING id",
            [f.a.device.id, time, lat, lng],
          )
        ).rows[0].id;
        f.created.positions.add(pid);
        await f.db.query("UPDATE tc_devices SET positionid=$2 WHERE id=$1", [
          f.a.device.id,
          pid,
        ]);
      };
      await fix(18.4, -97.4, now);
      await checkGeoroutes(f.raw, {
        now,
        deliver: async (...args) => {
          deliveries.push(args[0]);
          return { sent: true };
        },
      });
      const off = new Date(+now + 60000);
      await fix(18.41, -97.39, off);
      await checkGeoroutes(f.raw, {
        now: off,
        deliver: async (...args) => {
          deliveries.push(args[0]);
          return { sent: true };
        },
      });
      assert(deliveries.includes("whatsapp") && deliveries.includes("push"));
      const again = new Date(+now + 120000);
      await fix(18.41, -97.39, again);
      await checkGeoroutes(f.raw, { now: again });
      assert.equal(
        (
          await f.db.query(
            "SELECT id FROM tc_georoute_events WHERE route_id=$1 AND event_type='deviated'",
            [r.id],
          )
        ).rowCount,
        1,
      );
      assert.equal(
        (
          await f.db.query(
            "SELECT id FROM tc_audit_events WHERE entity_type='georoute' AND entity_id=$1 AND action='georoute.event'",
            [String(r.id)],
          )
        ).rowCount,
        2,
      );
      const details = await (
        await f.call(f.a.owner.id, "/api/georoutes/" + r.id)
      ).json();
      assert(details.events.some((e) => e.event_type === "deviated"));
      assert.equal(details.devices[0].route_state.status, "deviated");
      const ctx = await f.app.locals.tenantAccess.resolve(f.a.owner);
      assert.equal(
        (
          await f.app.locals.tenantAccess.run(ctx, () =>
            f.app.locals.tenantAccess.pool.query(
              "SELECT id FROM tc_georoutes WHERE id=$1",
              [other.id],
            ),
          )
        ).rowCount,
        0,
      );
      await f.db.query(
        "REVOKE EXECUTE ON FUNCTION append_audit_event(jsonb) FROM traccar",
      );
      try {
        assert.equal(
          (
            await f.call(f.a.owner.id, "/api/georoutes", "POST", {
              ...payload,
              name: f.marker + "-no-audit",
            })
          ).status,
          500,
        );
        assert.equal(
          (
            await f.db.query("SELECT id FROM tc_georoutes WHERE name=$1", [
              f.marker + "-no-audit",
            ])
          ).rowCount,
          0,
        );
      } finally {
        await f.db.query(
          "GRANT EXECUTE ON FUNCTION append_audit_event(jsonb) TO traccar",
        );
      }
      assert.equal(
        (await f.call(f.a.owner.id, "/api/georoutes/" + r.id, "DELETE", {}))
          .status,
        200,
      );
      assert.equal(
        (
          await f.db.query("SELECT active FROM tc_georoutes WHERE id=$1", [
            r.id,
          ])
        ).rows[0].active,
        false,
      );
      assert(
        (
          await f.db.query(
            "SELECT 1 FROM tc_georoute_events WHERE route_id=$1",
            [r.id],
          )
        ).rowCount > 0,
      );
    } finally {
      await f.close();
    }
  },
);

test(
  "Audit critical alerts: four simulated events persist and dispatch to Super recipients locally",
  { skip: !enabled },
  async () => {
    const f = await fixture(),
      ids = [],
      messages = [];
    try {
      const access = f.app.locals.tenantAccess;
      for (const action of [
        "device.move",
        "user.delete",
        "tenant.create",
        "audit.chain.broken",
      ])
        ids.push(
          await access.run({ isSuperAdmin: true }, () =>
            writeAuditEvent(access.pool, {
              action,
              tenant_id: f.a.id,
              actor_id: f.superTenant.owner.id,
              actor_name: "Super QA local",
              actor_role: "SUPER_ADMIN",
              actor_type: "usuario",
              result: action.startsWith("audit.") ? "fallo" : "exito",
              reason: "Simulación local sin cambios reales",
              after: { simulated: true },
            }),
          ),
        );
      await monitorAudit(f.raw, {
        env: {},
        notify: async (message) => {
          messages.push(message.message);
        },
      });
      const queued = (
        await f.db.query(
          "SELECT details FROM tc_audit_alert_dispatch WHERE details->>'eventId'=ANY($1::text[])",
          [ids],
        )
      ).rows;
      assert.equal(queued.length, 4);
      assert.equal(
        (
          await f.db.query(
            "SELECT id FROM tc_audit_events WHERE action='audit.alert' AND after->>'eventId'=ANY($1::text[])",
            [ids],
          )
        ).rowCount,
        4,
      );
      for (const label of [
        "Se movió el vehículo",
        "Se eliminó al usuario",
        "Se creó la empresa",
        "cadena de hash",
      ])
        assert(
          messages.some((m) => m.includes(label)),
          label,
        );
    } finally {
      // Isolated fixture only: remove our auxiliary system records before normal tenant cleanup.
      await f.db.query(
        "DELETE FROM tc_audit_alert_dispatch WHERE details->>'eventId'=ANY($1::text[])",
        [ids],
      );
      await f.db.query(
        "DELETE FROM tc_audit_events WHERE action='audit.alert' AND after->>'eventId'=ANY($1::text[])",
        [ids],
      );
      await f.close();
    }
  },
);

test(
  "Geofence notifications: scope, native geofence filter, device/direction permissions and compensation",
  { skip: !enabled },
  async () => {
    const f = await fixture();
    try {
      const gid = (
        await f.db.query(
          "INSERT INTO tc_geofences(name,area,attributes) VALUES($1,'CIRCLE (18.4 -97.4, 100)',$2) RETURNING id",
          [f.marker, JSON.stringify({ tenant_id: f.a.id })],
        )
      ).rows[0].id;
      f.created.geofences.add(gid);
      await f.db.query(
        "INSERT INTO tc_user_geofence(userid,geofenceid) VALUES($1,$2)",
        [f.a.owner.id, gid],
      );
      const endpoint = `/api/geofences/${gid}/notify-config`,
        payload = {
          devices: [{ deviceId: f.a.device.id, onEnter: true, onExit: false }],
        };
      assert.equal(
        (await f.call(f.a.client.id, endpoint, "POST", payload)).status,
        403,
      );
      assert.equal(
        (await f.call(f.b.owner.id, endpoint, "POST", payload)).status,
        404,
      );
      assert.equal(
        (
          await f.call(f.a.owner.id, endpoint, "POST", {
            devices: [{ deviceId: f.b.device.id, onEnter: true, onExit: true }],
          })
        ).status,
        400,
      );
      const saved = await f.call(f.a.owner.id, endpoint, "POST", payload);
      assert.equal(saved.status, 200, await saved.clone().text());
      const body = await saved.json();
      assert.equal(body.notificationIds.length, 2);
      const native = (
        await f.db.query(
          "SELECT type,attributes FROM tc_notifications WHERE id=ANY($1::int[]) ORDER BY type",
          [body.notificationIds],
        )
      ).rows;
      assert(
        native.every(
          (n) => JSON.parse(n.attributes).geofenceIds === String(gid),
        ),
      );
      const links = (
        await f.db.query(
          "SELECT n.type,d.deviceid FROM tc_notifications n JOIN tc_device_notification d ON d.notificationid=n.id WHERE n.id=ANY($1::int[])",
          [body.notificationIds],
        )
      ).rows;
      assert.deepEqual(links, [
        { type: "geofenceEnter", deviceid: f.a.device.id },
      ]);
      await f.db.query(
        "UPDATE tc_users SET attributes=(attributes::jsonb||$2::jsonb)::text WHERE id=$1",
        [
          f.a.client.id,
          JSON.stringify({
            whatsappEnabled: true,
            whatsappExpiresAt: "2099-01-01T00:00:00Z",
            whatsappEvents: ["geofenceEnter", "geofenceExit"],
            whatsappDevices: [f.a.device.id],
          }),
        ],
      );
      const workflow = JSON.parse(
        await fs.readFile(
          new URL("../n8n/whatsapp-workflow.json", import.meta.url),
          "utf8",
        ),
      );
      const recipientQuery = workflow.nodes.find(
        (n) => n.name === "Get Recipients",
      ).parameters.query;
      assert(
        (
          await f.db.query(recipientQuery, [
            f.a.device.id,
            "geofenceEnter",
            String(gid),
          ])
        ).rows.some((u) => u.id === f.a.client.id),
      );
      assert(
        !(
          await f.db.query(recipientQuery, [
            f.a.device.id,
            "geofenceExit",
            String(gid),
          ])
        ).rows.some((u) => u.id === f.a.client.id),
      );
      f.control.failNextDevicePermission = true;
      assert.equal(
        (
          await f.call(f.a.owner.id, endpoint, "POST", {
            devices: [
              { deviceId: f.a.device.id, onEnter: false, onExit: true },
            ],
          })
        ).status,
        502,
      );
      assert.deepEqual(
        (await (await f.call(f.a.owner.id, endpoint)).json()).devices,
        payload.devices,
      );
      assert.equal(
        (await f.call(f.a.owner.id, endpoint, "POST", { devices: [] })).status,
        200,
      );
      assert.deepEqual(
        (await (await f.call(f.a.owner.id, endpoint)).json()).devices,
        [],
      );
    } finally {
      await f.close();
    }
  },
);

test(
  "Real PostgreSQL and HTTP: multi-tenant isolation, quotas, suspension, manual onboarding and native escalation",
  { skip: !enabled },
  async (t) => {
    const f = await fixture();
    try {
      await t.test(
        "Global map includes foreign companies and metadata without native administrator privileges",
        async () => {
          const list = await (
            await f.call(f.superTenant.owner.id, "/api/devices")
          ).json();
          const device = list.find((d) => d.id === f.b.device.id);
          assert.equal(device.tenantId, f.b.id);
          assert.equal(device.ownerUserId, f.b.owner.id);
          assert.equal(device.clientName, f.b.client.name);
          assert(device.uniqueId);
          const normal = await f.call(f.a.owner.id, "/api/devices");
          assert.equal(normal.status, 200);
          assert(!(await normal.json()).some((d) => d.id === f.b.device.id));
        },
      );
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
  "Manager cannot create or edit devices, even for managed users",
  { skip: !enabled },
  async () => {
    const f = await fixture();
    try {
      await f.db.query(
        "UPDATE tc_tenant_members SET role='MANAGER' WHERE user_id=$1",
        [f.a.client.id],
      );
      for (const [path, method, body] of [
        [
          "/api/admin/devices",
          "POST",
          { name: "Forbidden QA", uniqueId: "123456789012345" },
        ],
        ["/api/admin/devices/options", "GET"],
        ["/api/admin/devices/" + f.a.device.id, "PATCH", { name: "Forbidden" }],
        ["/api/devices/" + f.a.device.id, "PUT", { name: "Forbidden" }],
      ])
        assert.equal(
          (await f.call(f.a.client.id, path, method, body)).status,
          403,
        );
      assert.equal(
        (await f.call(f.a.client.id, "/api/admin/tenant/quota")).status,
        200,
      );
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
            x.action === "device.move" &&
            x.entity_id === String(a.device.id) &&
            x.source_tenant_id === a.id &&
            x.target_tenant_id === b.id,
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
          await f.raw.query(
            "SELECT 1 FROM tc_audit_events WHERE entity_id=$1",
            [a.device.id],
          )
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
            "SELECT 1 FROM tc_audit_events WHERE action='user.move' AND entity_id=$1",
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
          "SELECT source_tenant_id AS from_tenant,target_tenant_id AS to_tenant FROM tc_audit_events WHERE entity_id=$1 AND action='device.move' AND result='exito' ORDER BY event_number DESC",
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
        own.items.every(
          (i) => i.source_tenant_id === a.id || i.target_tenant_id === a.id,
        ),
      );
      const filtered = await (
        await f.call(
          superId,
          `/api/super/audit?tenantId=${a.id}&action=auth.password.reset&result=exito`,
        )
      ).json();
      assert.equal(filtered.kpis.integrity.algorithm, "SHA-256");
      assert.equal(filtered.kpis.integrity.scope, "global_chain");
      assert.equal(filtered.kpis.integrity.broken, 0);
      assert(filtered.kpis.integrity.total > 0);
      assert.equal(filtered.items.length, 1);
      assert.equal(filtered.items[0].entity_id, String(a.client.id));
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

test(
  "Device editor: full fields, immutable IMEI, tenant scope and audit",
  { skip: !enabled },
  async () => {
    const f = await fixture();
    try {
      const path = "/api/admin/devices/" + f.a.device.id;
      assert.equal((await f.call(f.b.owner.id, path)).status, 404);
      assert.equal((await f.call(f.superTenant.owner.id, path)).status, 200);
      const updated = await f.call(f.a.owner.id, path, "PATCH", {
        name: "Edited QA",
        phone: "5550100100",
        model: "VL110C",
        notes: "QA only",
        vehicleType: "pickup",
        vehicleColor: "#43A047",
        vehicleSize: 1.5,
        groupId: f.a.group.id,
        assignedClientId: f.a.client.id,
      });
      assert.equal(updated.status, 200, await updated.clone().text());
      const device = (await updated.json()).device;
      assert.equal(device.name, "Edited QA");
      assert.equal(device.model, "VL110C");
      assert.equal(device.phone, "5550100100");
      assert.equal(device.attributes.vehicleSize, 1.5);
      assert.equal(device.attributes.tenant_id, f.a.id);
      assert.equal(
        (
          await f.call(f.a.owner.id, path, "PATCH", {
            uniqueId: "999999999999",
          })
        ).status,
        400,
      );
      assert.equal(
        (await f.call(f.a.owner.id, path, "PATCH", { groupId: f.b.group.id }))
          .status,
        403,
      );
      assert.equal(
        (
          await f.call(f.a.owner.id, path, "PATCH", {
            assignedClientId: f.b.client.id,
          })
        ).status,
        404,
      );
      assert.equal(
        (await f.call(f.a.owner.id, path, "PATCH", { notes: "x".repeat(501) }))
          .status,
        400,
      );
      assert.equal(
        (
          await f.call(f.a.owner.id, path, "PATCH", {
            attributes: { tenant_id: f.b.id },
          })
        ).status,
        400,
      );
      assert(
        (
          await f.db.query(
            "SELECT id FROM tc_audit_events WHERE action='device.edit' AND entity_id=$1",
            [String(f.a.device.id)],
          )
        ).rowCount > 0,
      );
    } finally {
      await f.close();
    }
  },
);

test(
  "Notification preferences: all eight events, exact native permissions, tenant scope and compensation",
  { skip: !enabled },
  async () => {
    const f = await fixture();
    const all = [
        "ignitionOn",
        "ignitionOff",
        "deviceOnline",
        "deviceOffline",
        "geofenceEnter",
        "geofenceExit",
        "alarm",
        "commandResult",
      ],
      path = "/api/notification-preferences";
    try {
      const old = await f.call(f.a.owner.id, "/api/permissions", "POST", {
        deviceId: f.a.device.id,
        notificationId: 999,
      });
      assert.equal(old.status, 403);
      assert.equal((await old.json()).error, "unsupported_permission_scope");
      const result = await f.call(f.a.owner.id, path, "POST", {
        devices: [{ deviceId: f.a.device.id, events: all }],
      });
      assert.equal(result.status, 200, await result.clone().text());
      const m = (await result.json()).matrix;
      for (const type of all) assert.equal(m[f.a.device.id][type], true);
      const links = (
        await f.db.query(
          "SELECT n.type,n.notificators FROM tc_notifications n JOIN tc_user_notification un ON un.notificationid=n.id JOIN tc_device_notification dn ON dn.notificationid=n.id WHERE n.attributes::jsonb->>'managedBy'='vigilateh-system-v2' AND un.userid=$1 AND dn.deviceid=$2",
          [f.a.owner.id, f.a.device.id],
        )
      ).rows;
      assert.equal(links.length, 8);
      assert(links.every((n) => n.notificators === "web,firebase"));
      assert.equal(
        (
          await f.call(f.a.owner.id, path, "POST", {
            devices: [{ deviceId: f.b.device.id, events: all }],
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await f.call(f.a.owner.id, path, "POST", {
            devices: [{ deviceId: f.a.device.id, events: ["invalid"] }],
          })
        ).status,
        400,
      );
      assert.equal(
        await systemNotificationAllowed(
          f.db,
          f.a.owner.id,
          f.a.device.id,
          "ignitionOn",
        ),
        true,
      );
      const off = await f.call(f.a.owner.id, path, "POST", {
        devices: [{ deviceId: f.a.device.id, events: [] }],
      });
      assert.equal(off.status, 200);
      assert.equal(
        await systemNotificationAllowed(
          f.db,
          f.a.owner.id,
          f.a.device.id,
          "ignitionOn",
        ),
        false,
      );
      const offMatrix = (await off.json()).matrix;
      assert(all.every((t) => offMatrix[f.a.device.id][t] === false));
      f.control.failNextDevicePermission = true;
      const failed = await f.call(f.a.owner.id, path, "POST", {
        devices: [{ deviceId: f.a.device.id, events: all }],
      });
      assert.equal(failed.status, 502);
      const restored = await (await f.call(f.a.owner.id, path)).json();
      assert(all.every((t) => restored.matrix[f.a.device.id][t] === false));
      assert(
        (
          await f.db.query(
            "SELECT id FROM tc_audit_events WHERE action='notification.configure' AND entity_id=$1",
            [String(f.a.owner.id)],
          )
        ).rowCount > 0,
      );
    } finally {
      await f.close();
    }
  },
);

test(
  "Manager permissions: own device scope, own georoutes, geofences, quick commands, mirrors and audited export",
  { skip: !enabled },
  async () => {
    const f = await fixture(),
      uid = f.a.client.id;
    try {
      await f.db.query(
        "UPDATE tc_tenant_members SET role='MANAGER' WHERE user_id=$1",
        [uid],
      );
      await f.db.query(
        "INSERT INTO tc_user_device(userid,deviceid) VALUES($1,$2) ON CONFLICT DO NOTHING",
        [uid, f.a.device.id],
      );
      const access = f.app.locals.tenantAccess,
        context = await access.resolve(f.a.client);
      assert.deepEqual(
        await access.assignedDeviceIds({
          user: { id: uid },
          tenantContext: context,
        }),
        [f.a.device.id],
      );
      const options = await (
        await f.call(uid, "/api/georoutes/options")
      ).json();
      assert.deepEqual(
        options.devices.map((d) => d.id),
        [f.a.device.id],
      );
      for (const path of [
        "/api/commands/types?deviceId=" + f.b.device.id,
        "/api/commands/history?deviceId=" + f.b.device.id,
      ])
        assert.equal((await f.call(uid, path)).status, 404);
      const types = await (
        await f.call(uid, "/api/commands/types?deviceId=" + f.a.device.id)
      ).json();
      assert.deepEqual(
        types.map((t) => t.type),
        ["engineStop", "engineResume", "positionSingle"],
      );
      for (const type of ["custom", "rebootDevice", "setConnection"])
        assert.equal(
          (
            await f.call(uid, "/api/commands/send", "POST", {
              deviceId: f.a.device.id,
              type,
              attributes: { data: "QA only" },
            })
          ).status,
          403,
        );
      await f.db.query("UPDATE tc_devices SET status='online' WHERE id=$1", [
        f.a.device.id,
      ]);
      const positionCommand = await f.call(uid, "/api/commands/send", "POST", {
        deviceId: f.a.device.id,
        type: "positionSingle",
        attributes: {},
      });
      assert.equal(
        positionCommand.status,
        200,
        await positionCommand.clone().text(),
      );
      for (const path of [
        "/api/admin/users",
        "/api/super/audit",
        "/api/billing/kpis",
        "/api/admin/tenant/whatsapp/status",
      ])
        assert.equal((await f.call(uid, path)).status, 403);
      const payload = {
        name: "Manager route QA",
        origin: { lat: 18.4, lng: -97.4 },
        destination: { lat: 18.42, lng: -97.38 },
        deviceIds: [f.a.device.id],
      };
      const admin = await f.call(
        f.a.owner.id,
        "/api/georoutes",
        "POST",
        payload,
      );
      assert.equal(admin.status, 201);
      const adminRoute = await admin.json();
      assert.equal(
        (await f.call(uid, "/api/georoutes/" + adminRoute.id)).status,
        404,
      );
      const create = await f.call(uid, "/api/georoutes", "POST", payload);
      assert.equal(create.status, 201, await create.clone().text());
      const route = await create.json();
      assert(
        (await (await f.call(uid, "/api/georoutes")).json()).items.every(
          (r) => r.created_by === uid,
        ),
      );
      assert.equal(
        (
          await f.call(uid, "/api/georoutes/" + route.id, "PATCH", {
            name: "Own route edited",
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await f.call(uid, "/api/georoutes/" + route.id + "/devices", "POST", {
            deviceIds: [f.b.device.id],
          })
        ).status,
        404,
      );
      const geo = await f.call(uid, "/api/geofences", "POST", {
        name: "Manager geo QA",
        area: "CIRCLE (18.4 -97.4, 100)",
        deviceIds: [f.a.device.id],
      });
      assert.equal(geo.status, 201, await geo.clone().text());
      const g = await geo.json();
      assert(
        (await (await f.call(uid, "/api/geofences")).json()).some(
          (x) => x.id === g.id,
        ),
      );
      assert.equal(
        (
          await f.call(uid, "/api/geofences/" + g.id, "PUT", {
            ...g,
            name: "Manager geo edited",
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await f.call(
            uid,
            "/api/geofences/" + g.id + "/notify-config",
            "POST",
            {
              devices: [
                { deviceId: f.a.device.id, onEnter: true, onExit: false },
              ],
            },
          )
        ).status,
        200,
      );
      assert.equal(
        (
          await f.call(uid, "/api/geofences/" + g.id, "PUT", {
            ...g,
            deviceIds: [f.b.device.id],
          })
        ).status,
        404,
      );
      const mirror = {
        referenceName: "Manager QA",
        vehicleIds: [f.a.device.id],
        groupIds: [],
        expiresAt: new Date(Date.now() + 7200000).toISOString(),
        permissions: { readonly: true, showHistory: true, showEvents: true },
      };
      assert.equal(
        (await f.call(uid, "/api/mirror/create", "POST", mirror)).status,
        201,
      );
      assert.equal(
        (
          await f.call(uid, "/api/mirror/create", "POST", {
            ...mirror,
            vehicleIds: [f.b.device.id],
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await f.call(uid, "/api/reports/export-audit", "POST", {
            format: "pdf",
            title: "QA",
            filename: "qa.pdf",
            rows: 1,
          })
        ).status,
        200,
      );
      assert(
        (
          await f.db.query(
            "SELECT id FROM tc_audit_events WHERE action='data.export' AND actor_id=$1",
            [uid],
          )
        ).rowCount > 0,
      );
      assert.equal(
        (await f.call(uid, "/api/geofences/" + g.id, "DELETE")).status,
        204,
      );
      await f.db.query(
        "DELETE FROM tc_user_device WHERE userid=$1 AND deviceid=$2",
        [uid, f.a.device.id],
      );
      const revoked = await (
        await f.call(uid, "/api/georoutes/" + route.id)
      ).json();
      assert.deepEqual(revoked.devices, []);
      assert.equal(
        (
          await f.call(uid, "/api/georoutes/" + route.id, "PATCH", {
            name: "Revoked access",
          })
        ).status,
        404,
      );
      const group = (
        await f.db.query("SELECT groupid FROM tc_devices WHERE id=$1", [
          f.a.device.id,
        ])
      ).rows[0].groupid;
      await f.db.query(
        "INSERT INTO tc_user_group(userid,groupid) VALUES($1,$2) ON CONFLICT DO NOTHING",
        [uid, group],
      );
      assert.deepEqual(
        (
          await (await f.call(uid, "/api/georoutes/options")).json()
        ).devices.map((d) => d.id),
        [f.a.device.id],
      );
      assert.equal(
        (
          await f.call(uid, "/api/notification-preferences", "POST", {
            devices: [{ deviceId: f.a.device.id, events: ["ignitionOn"] }],
          })
        ).status,
        200,
      );
      assert.equal(
        (await f.call(uid, "/api/georoutes/" + route.id, "DELETE")).status,
        200,
      );
    } finally {
      await f.close();
    }
  },
);

test(
  "Manager limited editor: assigned-only presentation, strict extras, audit and native writes blocked",
  { skip: !enabled },
  async () => {
    const f = await fixture(),
      uid = f.a.client.id,
      path = "/api/manager/devices/" + f.a.device.id;
    try {
      await f.db.query(
        "UPDATE tc_tenant_members SET role='MANAGER' WHERE user_id=$1",
        [uid],
      );
      await f.db.query(
        "INSERT INTO tc_user_device(userid,deviceid) VALUES($1,$2) ON CONFLICT DO NOTHING",
        [uid, f.a.device.id],
      );
      const original = (
        await f.db.query(
          "SELECT uniqueid,model,phone,groupid,attributes FROM tc_devices WHERE id=$1",
          [f.a.device.id],
        )
      ).rows[0];
      for (const field of [
        "uniqueId",
        "model",
        "phone",
        "groupId",
        "assignedClientId",
        "tenant_id",
        "attributes",
      ]) {
        const response = await f.call(uid, path, "PATCH", {
          name: "QA",
          [field]: "forbidden",
        });
        assert.equal(response.status, 400, await response.clone().text());
      }
      assert.equal(
        (
          await f.call(uid, "/api/manager/devices/" + f.b.device.id, "PATCH", {
            name: "Not owned",
          })
        ).status,
        404,
      );
      assert.equal(
        (await f.call(f.a.owner.id, path, "PATCH", { name: "Wrong endpoint" }))
          .status,
        403,
      );
      const response = await f.call(uid, path, "PATCH", {
        name: "Manager limited QA",
        vehicleType: "pickup",
        vehicleSize: 1.5,
        vehicleColor: "#E53935",
        notes: "Only these fields",
      });
      assert.equal(response.status, 200, await response.clone().text());
      const after = (
        await f.db.query(
          "SELECT name,uniqueid,model,phone,groupid,attributes FROM tc_devices WHERE id=$1",
          [f.a.device.id],
        )
      ).rows[0];
      for (const key of ["uniqueid", "model", "phone", "groupid"])
        assert.equal(after[key], original[key]);
      assert.equal(after.name, "Manager limited QA");
      const attrs = JSON.parse(after.attributes);
      assert.equal(attrs.tenant_id, JSON.parse(original.attributes).tenant_id);
      assert.equal(attrs.vehicleSize, 1.5);
      for (const method of ["POST", "PUT", "DELETE"])
        assert.equal(
          (
            await f.call(uid, "/api/devices/" + f.a.device.id, method, {
              name: "Bypass",
            })
          ).status,
          403,
        );
      assert(
        (
          await f.db.query(
            "SELECT id FROM tc_audit_events WHERE actor_id=$1 AND action='device.edit' AND entity_id=$2",
            [uid, String(f.a.device.id)],
          )
        ).rowCount > 0,
      );
    } finally {
      await f.close();
    }
  },
);

test(
  "Service billing: daily dedup, own acknowledgement, D+2 suspension, atomic payment and push fallback",
  { skip: !enabled },
  async () => {
    const f = await fixture(),
      uid = f.a.client.id,
      access = f.app.locals.tenantAccess;
    try {
      const today = mexicoDay(),
        date = (delta) =>
          new Date(Date.parse(today + "T12:00:00Z") + delta * 86400000)
            .toISOString()
            .slice(0, 10),
        attrs = {
          ...(f.a.client.attributes || {}),
          serviceBillingManaged: true,
          serviceExpirationTime: date(3) + "T18:00:00Z",
        };
      await f.db.query(
        "UPDATE tc_users SET expirationtime=NULL,attributes=$2 WHERE id=$1",
        [uid, JSON.stringify(attrs)],
      );
      await access.run({ isSuperAdmin: true }, () =>
        generateServiceReminders(access.pool),
      );
      await access.run({ isSuperAdmin: true }, () =>
        generateServiceReminders(access.pool),
      );
      const rows = (
        await f.db.query(
          "SELECT id,reminder_type FROM tc_service_reminders WHERE user_id=$1",
          [uid],
        )
      ).rows;
      assert.equal(rows.length, 1);
      assert.equal(rows[0].reminder_type, "3d");
      assert.equal(
        (
          await f.call(f.b.client.id, "/api/me/reminders/ack", "POST", {
            id: rows[0].id,
          })
        ).status,
        404,
      );
      assert.equal(
        (await f.call(uid, "/api/me/reminders/ack", "POST", { id: rows[0].id }))
          .status,
        200,
      );
      assert.equal(
        (await (await f.call(uid, "/api/me/reminders")).json()).items.length,
        0,
      );
      await f.db.query(
        "INSERT INTO tc_user_push_tokens(user_id,token,platform,tenant_id) VALUES($1,$2,'android',$3)",
        [uid, f.marker + "-service-token", f.a.id],
      );
      let push = 0,
        fallback = 0;
      const config = {
        serviceToken: "qa-service-key",
        pushSender: async (messages) => {
          push += messages.length;
          return { sent: messages.length, invalidTokens: [] };
        },
      };
      const request = async (_url, init) => {
        fallback++;
        const body = JSON.parse(init.body);
        await f.db.query(
          "UPDATE tc_service_delivery SET status='sent',sent_at=NOW() WHERE id=$1",
          [body.deliveryId],
        );
        return new Response(JSON.stringify({ sent: true }), { status: 200 });
      };
      await access.run({ isSuperAdmin: true }, () =>
        deliverServicePending(access.pool, config, request),
      );
      assert(push > 0);
      assert.equal(
        (
          await f.db.query(
            "SELECT status FROM tc_service_delivery WHERE user_id=$1 AND event_type='reminder'",
            [uid],
          )
        ).rows[0].status,
        "sent",
      );
      await f.db.query(
        "UPDATE tc_user_push_tokens SET invalid=true WHERE user_id=$1",
        [uid],
      );
      attrs.serviceExpirationTime = date(-2) + "T18:00:00Z";
      await f.db.query("UPDATE tc_users SET attributes=$2 WHERE id=$1", [
        uid,
        JSON.stringify(attrs),
      ]);
      const blocked = await f.call(uid, "/api/devices");
      assert.equal(blocked.status, 403);
      assert.equal((await blocked.json()).code, "SUSPENDED");
      assert.equal(
        (await (await f.call(uid, "/api/me")).json()).suspended,
        true,
      );
      await access.run({ isSuperAdmin: true }, () =>
        generateServiceReminders(access.pool, { mode: "suspend" }),
      );
      const suspended = (
        await f.db.query(
          "SELECT disabled,expirationtime,attributes FROM tc_users WHERE id=$1",
          [uid],
        )
      ).rows[0];
      assert.equal(suspended.disabled, false);
      assert.equal(suspended.expirationtime, null);
      assert.equal(JSON.parse(suspended.attributes).suspended, true);
      await access.run({ isSuperAdmin: true }, () =>
        deliverServicePending(access.pool, config, request),
      );
      assert(fallback > 0);
      assert.equal(
        (
          await f.call(f.b.owner.id, "/api/admin/payments/" + uid, "POST", {
            expirationTime: date(30),
          })
        ).status,
        404,
      );
      const payment = await f.call(
        f.a.owner.id,
        "/api/admin/payments/" + uid,
        "POST",
        { expirationTime: date(30) },
      );
      assert.equal(payment.status, 200, await payment.clone().text());
      const active = (
        await f.db.query(
          "SELECT disabled,expirationtime,attributes FROM tc_users WHERE id=$1",
          [uid],
        )
      ).rows[0];
      assert.equal(active.disabled, false);
      assert.equal(active.expirationtime, null);
      assert.equal(JSON.parse(active.attributes).suspended, false);
      assert.equal(
        mexicoDay(JSON.parse(active.attributes).serviceExpirationTime),
        date(30),
      );
      assert.equal(
        (await (await f.call(uid, "/api/me")).json()).suspended,
        false,
      );
      assert.equal(
        (
          await f.db.query(
            "SELECT count(*)::int AS count FROM tc_service_delivery WHERE user_id=$1 AND event_type='reactivated'",
            [uid],
          )
        ).rows[0].count,
        1,
      );
    } finally {
      await f.close();
    }
  },
);

test(
  "Help DB: public active content, Super CRUD, RLS, reorder, soft/hard deletion and audit",
  { skip: !enabled },
  async () => {
    const f = await fixture();
    let categoryId, originalSettings;
    try {
      const root = f.superTenant.owner.id,
        path = "/api/super/help/",
        get = async () =>
          await (await f.call(root, path + "categories")).json();
      originalSettings = (await get()).settings;
      assert.equal(
        (await f.call(f.a.owner.id, path + "categories")).status,
        403,
      );
      const created = await f.call(root, path + "categories", "POST", {
        name: f.marker,
        icon: "commands",
        active: true,
        order_index: 200,
      });
      assert.equal(created.status, 201, await created.clone().text());
      categoryId = (await created.json()).id;
      const question = await f.call(root, path + "questions", "POST", {
        category_id: categoryId,
        question: "Pregunta QA",
        answer: "**Texto** <img src=x onerror=alert(1)>",
        keywords: ["cortar motor"],
        order_index: 0,
        active: true,
      });
      assert.equal(question.status, 201, await question.clone().text());
      const qid = (await question.json()).id;
      assert.equal(
        (
          await f.call(root, path + "reorder", "PATCH", {
            categories: [{ id: categoryId, order_index: 199 }],
            questions: [{ id: qid, order_index: 4 }],
          })
        ).status,
        200,
      );
      const publicValue = await (
        await f.call(null, "/api/help/content")
      ).json();
      assert(
        publicValue.categories.some(
          (c) =>
            c.name === f.marker &&
            c.questions.some((q) => q.question === "Pregunta QA"),
        ),
      );
      assert.equal(
        (
          await f.call(f.a.owner.id, path + "questions/" + qid, "PATCH", {
            answer: "no",
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await f.call(root, path + "questions/" + qid, "PATCH", {
            unexpected: true,
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await f.call(root, path + "questions/" + qid, "DELETE", {
            hard: true,
          })
        ).status,
        400,
      );
      assert.equal(
        (await f.call(root, path + "questions/" + qid, "DELETE", {})).status,
        204,
      );
      assert.equal(
        (
          await f.db.query("SELECT active FROM tc_help_questions WHERE id=$1", [
            qid,
          ])
        ).rows[0].active,
        false,
      );
      assert(
        !(
          await (await f.call(null, "/api/help/content")).json()
        ).categories.some((c) => c.name === f.marker),
      );
      assert.equal(
        (
          await f.call(root, path + "questions/" + qid, "PATCH", {
            active: true,
            answer: "Actualizada",
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await f.call(root, path + "categories/" + categoryId, "PATCH", {
            active: false,
          })
        ).status,
        200,
      );
      assert(
        !(
          await (await f.call(null, "/api/help/content")).json()
        ).categories.some((c) => c.name === f.marker),
      );
      assert.equal(
        (
          await f.call(root, path + "settings", "PATCH", {
            support_whatsapp: "invalid",
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await f.call(root, path + "settings", "PATCH", {
            support_hours: "Horario QA",
          })
        ).status,
        200,
      );
      assert.equal(
        (await (await f.call(null, "/api/help/content")).json()).settings
          .support_hours,
        "Horario QA",
      );
      const context = await f.app.locals.tenantAccess.resolve(f.a.owner);
      await f.app.locals.tenantAccess.run(context, async () => {
        const blocked = await f.app.locals.tenantAccess.pool.query(
          "UPDATE tc_help_settings SET support_hours='BYPASS' WHERE id=1 RETURNING id",
        );
        assert.equal(blocked.rowCount, 0);
      });
      const records = await f.db.query(
        "SELECT action FROM tc_audit_events WHERE entity_id=$1 AND action LIKE 'help.%'",
        [String(categoryId)],
      );
      assert(records.rowCount >= 2);
      assert.equal(
        (
          await f.call(root, path + "categories/" + categoryId, "DELETE", {
            hard: true,
            confirm: "ELIMINAR",
          })
        ).status,
        204,
      );
      categoryId = null;
      assert.equal(
        (await f.db.query("SELECT 1 FROM tc_help_questions WHERE id=$1", [qid]))
          .rowCount,
        0,
      );
    } finally {
      if (categoryId)
        await f.db.query("DELETE FROM tc_help_categories WHERE id=$1", [
          categoryId,
        ]);
      if (originalSettings)
        await f.db.query(
          "UPDATE tc_help_settings SET support_whatsapp=$1,support_hours=$2,support_email=$3 WHERE id=1",
          [
            originalSettings.support_whatsapp,
            originalSettings.support_hours,
            originalSettings.support_email,
          ],
        );
      await f.close();
    }
  },
);

test(
  "Service delivery: signed probe sends nothing, tenant recipient is resolved server-side and retry deduplicates",
  { skip: !enabled },
  async () => {
    const f = await fixture();
    try {
      assert.equal(
        (await f.serviceCall({ probe: true }, "invalid")).status,
        401,
      );
      assert.equal((await f.serviceCall({ probe: true })).status, 200);
      assert.equal(f.control.serviceWhatsappCalls?.length || 0, 0);
      const row = (
        await f.db.query(
          "INSERT INTO tc_service_delivery(user_id,tenant_id,event_type,event_key,payload,status) VALUES($1,$2,'reactivated',$3,$4,'pending_whatsapp') RETURNING id",
          [
            f.a.client.id,
            f.a.id,
            f.marker,
            JSON.stringify({ message: "QA no real transmission" }),
          ],
        )
      ).rows[0];
      assert.equal(
        (await f.serviceCall({ deliveryId: row.id, phone: "+525550999999" }))
          .status,
        200,
      );
      assert.equal(f.control.serviceWhatsappCalls.length, 1);
      assert.equal(f.control.serviceWhatsappCalls[0][0], f.a.id);
      assert.equal(f.control.serviceWhatsappCalls[0][1], f.a.client.phone);
      assert.equal((await f.serviceCall({ deliveryId: row.id })).status, 200);
      assert.equal(f.control.serviceWhatsappCalls.length, 1);
    } finally {
      await f.close();
    }
  },
);

test(
  "Help live: ETag 304, edits invalidate, blank/pending answers and empty categories stay private",
  { skip: !enabled },
  async () => {
    const f = await fixture();
    let cid;
    try {
      const root = f.superTenant.owner.id,
        p = "/api/super/help/";
      const c = await f.call(root, p + "categories", "POST", {
        name: f.marker,
        active: true,
        order_index: 0,
      });
      assert.equal(c.status, 201);
      cid = (await c.json()).id;
      const q = await f.call(root, p + "questions", "POST", {
        category_id: cid,
        question: "Live QA",
        answer: "[Contenido pendiente — QA]",
        keywords: [],
        active: true,
        order_index: 0,
      });
      assert.equal(q.status, 201);
      const qid = (await q.json()).id;
      const before = await f.call(null, "/api/help/content");
      assert.equal(before.headers.get("cache-control"), "no-cache");
      const etag = before.headers.get("etag");
      assert(etag);
      assert(
        !(await before.json()).categories.some((c) => c.name === f.marker),
      );
      assert.equal(
        (await fetch(before.url, { headers: { "If-None-Match": etag } }))
          .status,
        304,
      );
      assert.equal(
        (
          await f.call(root, p + "questions/" + qid, "PATCH", {
            answer: "Respuesta real",
          })
        ).status,
        200,
      );
      const changed = await fetch(before.url, {
        headers: { "If-None-Match": etag },
      });
      assert.equal(changed.status, 200);
      assert.notEqual(changed.headers.get("etag"), etag);
      assert(
        (await changed.json()).categories.some((c) => c.name === f.marker),
      );
      assert.equal(
        (await f.call(root, p + "questions/" + qid, "PATCH", { answer: "  " }))
          .status,
        200,
      );
      assert(
        !(
          await (await f.call(null, "/api/help/content")).json()
        ).categories.some((c) => c.name === f.marker),
      );
    } finally {
      if (cid)
        await f.db.query("DELETE FROM tc_help_categories WHERE id=$1", [cid]);
      await f.close();
    }
  },
);

test(
  "Audit KPI invariant: reset presets match table totals, enum filters and inclusive Mexico dates",
  { skip: !enabled },
  async () => {
    const f = await fixture();
    try {
      for (const [action, result] of [
        ["command.request", "fallo"],
        ["device.edit", "exito"],
        ["service.suspend", "exito"],
      ])
        await f.app.locals.tenantAccess.run({ isSuperAdmin: true }, () =>
          writeAuditEvent(f.app.locals.tenantAccess.pool, {
            action,
            result,
            tenant_id: f.a.id,
            actor_id: f.a.owner.id,
            entity_type: "qa",
            entity_id: f.marker,
          }),
        );
      const day = mexicoDay(new Date()),
        base = "/api/super/audit?from=" + day + "&to=" + day;
      for (const key of [
        "today",
        "fleet",
        "critical",
        "failed",
        "suspensions",
      ]) {
        const response = await f.call(
          f.superTenant.owner.id,
          base + "&kpi=" + key,
        );
        assert.equal(response.status, 200, await response.clone().text());
        const value = await response.json();
        assert.equal(
          value.total,
          value.kpis[key],
          key + " must match filtered total",
        );
      }
      for (const [key, value] of [
        ["category", "flota"],
        ["severity", "critico"],
        ["result", "fallo"],
      ]) {
        const response = await f.call(
          f.superTenant.owner.id,
          base + "&" + key + "=" + value,
        );
        assert.equal(response.status, 200);
        const rows = (await response.json()).items;
        assert(rows.length > 0);
        assert(rows.every((r) => r[key] === value));
      }
      assert.equal(
        (await f.call(f.superTenant.owner.id, base + "&severity=Crítico"))
          .status,
        400,
      );
      const dayResponse = await f.call(
        f.a.owner.id,
        "/api/admin/audit?from=" + day + "&to=" + day,
      );
      assert.equal(dayResponse.status, 200);
      assert((await dayResponse.json()).total > 0);
    } finally {
      await f.close();
    }
  },
);

test(
  "Georoute final: scoped geofences, inactive copies without vehicles, forbidden cross-tenant Admin and RLS",
  { skip: !enabled },
  async () => {
    const f = await fixture();
    try {
      const gid = (
        await f.db.query(
          "INSERT INTO tc_geofences(name,area,attributes) VALUES($1,'CIRCLE (18.4 -97.4, 500)',$2) RETURNING id",
          [f.marker, JSON.stringify({ tenant_id: f.a.id })],
        )
      ).rows[0].id;
      f.created.geofences.add(gid);
      await f.db.query(
        "INSERT INTO tc_user_geofence(userid,geofenceid) VALUES($1,$2)",
        [f.a.owner.id, gid],
      );
      const opts = await f.call(f.a.owner.id, "/api/georoutes/geofences");
      assert.equal(opts.status, 200, await opts.clone().text());
      assert((await opts.json()).items.some((g) => g.id === gid));
      const foreign = await f.call(
        f.b.owner.id,
        "/api/georoutes/geofences?tenantId=" + f.a.id,
      );
      assert.equal(foreign.status, 200);
      assert(!(await foreign.json()).items.some((g) => g.id === gid));
      const response = await f.call(f.a.owner.id, "/api/georoutes", "POST", {
        name: f.marker,
        origin: { geofenceId: gid, lat: 0, lng: 0 },
        destination: { lat: 18.4, lng: -97.3, label: "Destino QA" },
        waypoints: [{ lat: 0, lng: 0, geofenceId: gid }],
        schedule: null,
        deviceIds: [],
        expectedDurationMin: 30,
      });
      assert.equal(response.status, 201, await response.clone().text());
      const source = await response.json();
      assert.equal(source.origin_geofence_id, gid);
      assert.equal(Number(source.origin_lat), 18.4);
      assert(source.checkpoints.some((p) => p.geofenceId === gid));
      assert.equal(
        (
          await f.call(
            f.a.owner.id,
            "/api/georoutes/" + source.id + "/copy",
            "POST",
            { tenantId: f.b.id },
          )
        ).status,
        403,
      );
      assert.equal(
        (
          await f.call(
            f.a.owner.id,
            "/api/georoutes/" + source.id + "/copy",
            "POST",
            { tenantId: f.a.id, clientId: f.b.client.id },
          )
        ).status,
        403,
      );
      await f.db.query(
        "UPDATE tc_tenant_members SET role='MANAGER' WHERE user_id=$1",
        [f.a.client.id],
      );
      assert.equal(
        (
          await f.call(
            f.a.client.id,
            "/api/georoutes/" + source.id + "/copy",
            "POST",
            { tenantId: f.a.id },
          )
        ).status,
        403,
      );
      const own = await f.call(
        f.a.owner.id,
        "/api/georoutes/" + source.id + "/copy",
        "POST",
        { tenantId: f.a.id, clientId: f.a.client.id, name: "Copia QA" },
      );
      assert.equal(own.status, 201, await own.clone().text());
      const ownRow = (await own.json()).route;
      assert.equal(ownRow.active, false);
      assert.equal(ownRow.client_user_id, f.a.client.id);
      const crossed = await f.call(
        f.superTenant.owner.id,
        "/api/georoutes/" + source.id + "/copy",
        "POST",
        { tenantId: f.b.id, clientId: f.b.client.id },
      );
      assert.equal(crossed.status, 201, await crossed.clone().text());
      const cross = await crossed.json();
      assert.equal(cross.route.active, false);
      assert.equal(cross.route.origin_geofence_id, null);
      assert.equal(Number(cross.route.origin_lat), 18.4);
      assert(cross.warnings.length > 0);
      assert(!cross.route.waypoints.some((p) => p.geofenceId));
      for (const rid of [ownRow.id, cross.route.id]) {
        assert.equal(
          (
            await f.db.query(
              "SELECT 1 FROM tc_georoute_devices WHERE route_id=$1",
              [rid],
            )
          ).rowCount,
          0,
        );
        assert.equal(
          (
            await f.db.query(
              "SELECT 1 FROM tc_georoute_events WHERE route_id=$1",
              [rid],
            )
          ).rowCount,
          0,
        );
      }
      const access = f.app.locals.tenantAccess,
        ctx = await access.resolve(f.a.owner);
      assert.equal(
        (
          await access.run(ctx, () =>
            access.pool.query("SELECT id FROM tc_georoutes WHERE id=$1", [
              cross.route.id,
            ]),
          )
        ).rowCount,
        0,
      );
      assert(
        (
          await f.db.query(
            "SELECT 1 FROM tc_audit_events WHERE action='georoute.copy' AND entity_id=$1",
            [String(cross.route.id)],
          )
        ).rowCount > 0,
      );
    } finally {
      await f.close();
    }
  },
);
