import { parseAttributes, tenantFailure as failure } from "./tenant.js";
import { writeAuditEvent, requestAudit } from "./audit-writer.js";

const id = (value) => {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1) throw failure(400, "invalid_id");
  return n;
};
const deviceTenant = (value) => {
  const attrs = parseAttributes(value);
  const tenant = Number(attrs.tenant_id || attrs.tenantId);
  return Number.isSafeInteger(tenant) && tenant > 0 ? tenant : null;
};
const json = (method, body) => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
export function registerSuperManagement(
  app,
  { pool, access, authenticate, traccar, service, transaction, invalidateUser },
) {
  app.use("/api/super", authenticate, access.requireSuperAdmin);
  app.get("/api/super/users", async (req, res) => {
    const search = req.query.search || "",
      role = req.query.role || "",
      state = req.query.state || "";
    if (
      typeof search !== "string" ||
      search.length > 200 ||
      !["", "SUPER_ADMIN", "ADMIN", "MANAGER", "VIEWER"].includes(role) ||
      !["", "active", "suspended", "pending"].includes(state)
    )
      throw failure(400, "invalid_filter");
    const tenant = req.query.tenantId ? id(req.query.tenantId) : null;
    const offset = Number(req.query.offset || 0);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1000000)
      throw failure(400, "invalid_offset");
    const result = await pool.query(
      `SELECT x.*,count(*) OVER()::int AS total FROM (
      SELECT u.id,u.name,u.email,u.phone,m.tenant_id,t.name AS tenant_name,t.owner_user_id=u.id AS is_owner,
       (u.administrator AND m.user_id IS NULL AND COALESCE(NULLIF(u.attributes,''),'{}')::jsonb->>'is_super_admin' IS DISTINCT FROM 'true') AS is_internal,
       CASE WHEN COALESCE(NULLIF(u.attributes,''),'{}')::jsonb->>'is_super_admin'='true' THEN 'SUPER_ADMIN' ELSE COALESCE(m.role,COALESCE(NULLIF(u.attributes,''),'{}')::jsonb->>'tenant_role',CASE WHEN u.administrator THEN 'ADMIN' ELSE 'VIEWER' END) END AS role,
       CASE WHEN u.disabled OR t.status<>'active' THEN 'suspended' WHEN COALESCE(NULLIF(u.attributes,''),'{}')::jsonb->>'force_password_change'='true' THEN 'pending' ELSE 'active' END AS state,
       (SELECT max(created_at) FROM tc_login_audit WHERE user_id=u.id AND success) AS last_login
      FROM tc_users u LEFT JOIN tc_tenant_members m ON m.user_id=u.id LEFT JOIN tc_tenants t ON t.id=m.tenant_id
      WHERE NOT COALESCE((COALESCE(NULLIF(u.attributes,''),'{}')::jsonb->>'vigilatehDeleted')::boolean,false)
       AND NOT COALESCE((COALESCE(NULLIF(u.attributes,''),'{}')::jsonb->>'deleted')::boolean,false)
    ) x WHERE (name ILIKE $1 OR email ILIKE $1) AND ($2::int IS NULL OR tenant_id=$2) AND ($3='' OR role=$3) AND ($4='' OR state=$4) ORDER BY name,id LIMIT 20 OFFSET $5`,
      ["%" + search + "%", tenant, role, state, offset],
    );
    res.set("Cache-Control", "no-store").json({
      items: result.rows.map(({ total, ...row }) => {
        void total;
        return row;
      }),
      total: result.rows[0]?.total || 0,
    });
  });
  app.delete("/api/super/users/:id", async (req, res) => {
    const uid = id(req.params.id),
      undo = [],
      auth = service(req);
    if (req.body.confirmation !== "ELIMINAR")
      throw failure(400, "confirmation_required");
    try {
      await transaction(async (conn) => {
        await conn.query("SELECT pg_advisory_xact_lock(74004,$1)", [uid]);
        const row = (
          await conn.query(
            "SELECT u.id,u.attributes,u.administrator,m.tenant_id,EXISTS(SELECT 1 FROM tc_tenants WHERE owner_user_id=u.id) AS is_owner FROM tc_users u LEFT JOIN tc_tenant_members m ON m.user_id=u.id WHERE u.id=$1",
            [uid],
          )
        ).rows[0];
        if (!row) throw failure(404, "user_not_found");
        if (
          uid === req.user.id ||
          row.is_owner ||
          (row.administrator && !row.tenant_id) ||
          parseAttributes(row.attributes).is_super_admin === true
        )
          throw failure(400, "protected_user_cannot_delete");
        const original = (await traccar("/api/users", auth)).find(
          (u) => u.id === uid,
        );
        if (!original) throw failure(404, "user_not_found");
        await traccar(
          "/api/users/" + uid,
          auth,
          json("PUT", {
            ...original,
            disabled: true,
            attributes: {
              ...original.attributes,
              deleted: true,
              vigilatehDeleted: true,
            },
          }),
        );
        undo.push(() =>
          traccar("/api/users/" + uid, auth, json("PUT", original)),
        );
        for (const [table, fields] of [
          ["tc_user_device", ["userid", "deviceid", "deviceId"]],
          ["tc_user_group", ["userid", "groupid", "groupId"]],
          ["tc_user_user", ["userid", "manageduserid", "managedUserId"]],
        ]) {
          const links = (
            await conn.query(
              `SELECT * FROM ${table} WHERE userid=$1${table === "tc_user_user" ? " OR manageduserid=$1" : ""}`,
              [uid],
            )
          ).rows;
          for (const link of links) {
            const permission = {
              userId: link[fields[0]],
              [fields[2]]: link[fields[1]],
            };
            await traccar("/api/permissions", auth, json("DELETE", permission));
            undo.push(() =>
              traccar("/api/permissions", auth, json("POST", permission)),
            );
          }
        }
        await conn.query("DELETE FROM tc_tenant_members WHERE user_id=$1", [
          uid,
        ]);
        await conn.query(
          "UPDATE tc_mirror_tokens SET revoked=true,revoked_at=NOW(),updated_at=NOW() WHERE creator_user_id=$1 AND NOT revoked",
          [uid],
        );
        await conn.query(
          "INSERT INTO tc_session_revocations(user_id,epoch,revoked_at) VALUES($1,1,NOW()) ON CONFLICT(user_id) DO UPDATE SET epoch=tc_session_revocations.epoch+1,revoked_at=NOW()",
          [uid],
        );
        await writeAuditEvent(
          conn,
          requestAudit(req, "user.delete", {
            tenantId: row.tenant_id,
            userId: uid,
            before: { disabled: original.disabled },
            after: { deleted: true, disabled: true, devicesPreserved: true },
          }),
        );
      });
      undo.length = 0;
      invalidateUser?.(uid);
      res.json({ deleted: true, devicesPreserved: true });
    } catch (error) {
      let failed = false;
      for (const restore of undo.reverse())
        await restore().catch(() => {
          failed = true;
        });
      if (failed) throw failure(503, "user_delete_rollback_failed");
      throw error;
    }
  });
  const destination = async (conn, sourceId, targetId, users, devices) => {
    if (sourceId === targetId) throw failure(400, "same_tenant");
    const rows = (
      await conn.query(
        "SELECT * FROM tc_tenants WHERE id=ANY($1::int[]) ORDER BY id FOR UPDATE",
        [[sourceId, targetId]],
      )
    ).rows;
    const target = rows.find((t) => t.id === targetId);
    if (!target || target.status !== "active")
      throw failure(400, "target_tenant_unavailable");
    if (!target.root_group_id || !target.owner_user_id)
      throw failure(409, "target_tenant_incomplete");
    const usage = (
      await conn.query(
        "SELECT (SELECT count(*) FROM tc_tenant_members m JOIN tc_users u ON u.id=m.user_id WHERE m.tenant_id=$1 AND NOT COALESCE((COALESCE(NULLIF(u.attributes,''),'{}')::jsonb->>'vigilatehDeleted')::boolean,false))::int AS users,(SELECT count(*) FROM tc_devices WHERE COALESCE(NULLIF(attributes,''),'{}')::jsonb->>'tenant_id'=$2)::int AS devices",
        [targetId, String(targetId)],
      )
    ).rows[0];
    if (
      usage.users + users > target.max_users ||
      usage.devices + devices > target.max_devices
    )
      throw failure(400, "quota_exceeded");
    return target;
  };
  const move = async (req, type) => {
    const entityId = id(req.params.id),
      targetId = id(req.body.targetTenantId),
      undo = [],
      affected = new Set();
    const auth = service(req);
    const mutate = async (path, options, restore) => {
      const value = await traccar(path, auth, options);
      undo.push(restore);
      return value;
    };
    try {
      const result = await transaction(async (conn) => {
        await conn.query("SELECT pg_advisory_xact_lock($1,$2)", [
          type === "user" ? 74004 : 74003,
          entityId,
        ]);
        let sourceId, membership, user, userSnapshot, deviceIds;
        if (type === "user") {
          membership = (
            await conn.query(
              "SELECT m.*,u.attributes,u.disabled,t.owner_user_id FROM tc_tenant_members m JOIN tc_users u ON u.id=m.user_id JOIN tc_tenants t ON t.id=m.tenant_id WHERE m.user_id=$1",
              [entityId],
            )
          ).rows[0];
          if (!membership) throw failure(404, "user_not_found");
          if (
            membership.owner_user_id === entityId ||
            parseAttributes(membership.attributes).is_super_admin === true
          )
            throw failure(400, "protected_user_cannot_move");
          sourceId = membership.tenant_id;
          deviceIds = (
            await conn.query(
              "SELECT deviceid FROM tc_user_device WHERE userid=$1",
              [entityId],
            )
          ).rows.map((d) => d.deviceid);
          userSnapshot = (await traccar("/api/users", auth)).find(
            (u) => u.id === entityId,
          );
          if (!userSnapshot) throw failure(404, "user_not_found");
        } else {
          const device = await access.device(req, entityId, conn);
          sourceId = deviceTenant(device.attributes);
          deviceIds = [entityId];
        }
        if (type === "user")
          for (const deviceId of [...deviceIds].sort((a, b) => a - b))
            await conn.query("SELECT pg_advisory_xact_lock(74003,$1)", [
              deviceId,
            ]);
        const target = await destination(
          conn,
          sourceId,
          targetId,
          type === "user" ? 1 : 0,
          deviceIds.length,
        );
        const snapshots = (await traccar("/api/devices?all=true", auth)).filter(
          (d) => deviceIds.includes(d.id),
        );
        if (
          snapshots.length !== deviceIds.length ||
          snapshots.some((d) => deviceTenant(d.attributes) !== sourceId)
        )
          throw failure(409, "device_ownership_conflict");
        if (type === "user") {
          const attrs = {
            ...userSnapshot.attributes,
            tenant_id: targetId,
            tenant_role: membership.role,
          };
          const disabled =
            attrs.tenant_suspended === true
              ? attrs.tenant_disabled_before === true
              : userSnapshot.disabled;
          delete attrs.tenant_suspended;
          delete attrs.tenant_disabled_before;
          const groups = (
            await conn.query(
              "SELECT groupid FROM tc_user_group WHERE userid=$1",
              [entityId],
            )
          ).rows;
          for (const g of groups)
            await mutate(
              "/api/permissions",
              json("DELETE", { userId: entityId, groupId: g.groupid }),
              () =>
                traccar(
                  "/api/permissions",
                  auth,
                  json("POST", { userId: entityId, groupId: g.groupid }),
                ),
            );
          const links = (
            await conn.query(
              "SELECT userid,manageduserid FROM tc_user_user WHERE userid=$1 OR manageduserid=$1",
              [entityId],
            )
          ).rows;
          for (const link of links)
            await mutate(
              "/api/permissions",
              json("DELETE", {
                userId: link.userid,
                managedUserId: link.manageduserid,
              }),
              () =>
                traccar(
                  "/api/permissions",
                  auth,
                  json("POST", {
                    userId: link.userid,
                    managedUserId: link.manageduserid,
                  }),
                ),
            );
          user = await mutate(
            "/api/users/" + entityId,
            json("PUT", {
              ...userSnapshot,
              attributes: attrs,
              disabled,
              administrator: false,
              userLimit: membership.role === "ADMIN" ? target.max_users : 0,
            }),
            () =>
              traccar(
                "/api/users/" + entityId,
                auth,
                json("PUT", userSnapshot),
              ),
          );
          await conn.query(
            "UPDATE tc_tenant_members SET tenant_id=$2 WHERE user_id=$1",
            [entityId, targetId],
          );
          await mutate(
            "/api/permissions",
            json("POST", {
              userId: target.owner_user_id,
              managedUserId: entityId,
            }),
            () =>
              traccar(
                "/api/permissions",
                auth,
                json("DELETE", {
                  userId: target.owner_user_id,
                  managedUserId: entityId,
                }),
              ),
          );
          if (membership.role === "ADMIN")
            await mutate(
              "/api/permissions",
              json("POST", { userId: entityId, groupId: target.root_group_id }),
              () =>
                traccar(
                  "/api/permissions",
                  auth,
                  json("DELETE", {
                    userId: entityId,
                    groupId: target.root_group_id,
                  }),
                ),
            );
          for (const table of [
            "tc_billing_subscriptions",
            "tc_billing_payments",
            "tc_billing_reminders",
            "tc_user_push_tokens",
            "tc_login_audit",
          ])
            await conn.query(
              `UPDATE ${table} SET tenant_id=$2 WHERE user_id=$1`,
              [entityId, targetId],
            );
          await conn.query(
            "UPDATE tc_mirror_tokens SET revoked=true,revoked_at=NOW(),updated_at=NOW() WHERE creator_user_id=$1 AND NOT revoked",
            [entityId],
          );
          affected.add(entityId);
          affected.add(target.owner_user_id);
        }
        const updated = [];
        for (const snapshot of snapshots) {
          const permissions = (
            await conn.query(
              "SELECT userid FROM tc_user_device WHERE deviceid=$1",
              [snapshot.id],
            )
          ).rows;
          for (const p of permissions) {
            affected.add(p.userid);
            await mutate(
              "/api/permissions",
              json("DELETE", { userId: p.userid, deviceId: snapshot.id }),
              () =>
                traccar(
                  "/api/permissions",
                  auth,
                  json("POST", { userId: p.userid, deviceId: snapshot.id }),
                ),
            );
          }
          const device = await mutate(
            "/api/devices/" + snapshot.id,
            json("PUT", {
              ...snapshot,
              groupId: target.root_group_id,
              attributes: {
                ...snapshot.attributes,
                tenant_id: targetId,
                tenantId: targetId,
              },
            }),
            () =>
              traccar(
                "/api/devices/" + snapshot.id,
                auth,
                json("PUT", snapshot),
              ),
          );
          for (const uid of new Set([
            target.owner_user_id,
            ...(type === "user" ? [entityId] : []),
          ]))
            await mutate(
              "/api/permissions",
              json("POST", { userId: uid, deviceId: snapshot.id }),
              () =>
                traccar(
                  "/api/permissions",
                  auth,
                  json("DELETE", { userId: uid, deviceId: snapshot.id }),
                ),
            );
          await conn.query(
            "UPDATE tc_command_history SET tenant_id=$2 WHERE device_id=$1",
            [snapshot.id, targetId],
          );
          await conn.query(
            "UPDATE tc_mirror_tokens SET revoked=true,revoked_at=NOW(),updated_at=NOW() WHERE NOT revoked AND id IN (SELECT token_id FROM tc_mirror_devices WHERE device_id=$1)",
            [snapshot.id],
          );
          updated.push(device);
        }
        affected.add(target.owner_user_id);
        await writeAuditEvent(
          conn,
          requestAudit(req, type + ".move", {
            entityType: type,
            entityId,
            tenantId: targetId,
            fromTenantId: sourceId,
            toTenantId: targetId,
            before: { tenantId: sourceId },
            after: { tenantId: targetId, deviceIds },
          }),
        );
        for (const row of (
          await conn.query(
            "SELECT user_id FROM tc_tenant_members WHERE tenant_id=ANY($1::int[])",
            [[sourceId, targetId]],
          )
        ).rows)
          affected.add(row.user_id);
        return {
          fromTenantId: sourceId,
          toTenantId: targetId,
          ...(type === "user"
            ? { user, devices: updated }
            : { device: updated[0] }),
        };
      });
      undo.length = 0;
      for (const uid of affected) invalidateUser?.(uid);
      return result;
    } catch (error) {
      let failed = false;
      for (const restore of undo.reverse())
        try {
          await restore();
        } catch {
          failed = true;
        }
      if (failed) throw failure(503, "move_rollback_failed");
      throw error;
    }
  };
  app.post("/api/super/devices/:id/move-tenant", async (req, res) =>
    res.json(await move(req, "device")),
  );
  app.post("/api/super/users/:id/move-tenant", async (req, res) =>
    res.json(await move(req, "user")),
  );
}
