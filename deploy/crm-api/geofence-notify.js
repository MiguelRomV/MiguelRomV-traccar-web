import { managerGeofenceScope } from "./manager-geofences.js";
import { parseAttributes, tenantFailure as fail } from "./tenant.js";
import { writeAuditEvent, requestAudit } from "./audit-writer.js";
const positive = (v) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < 1) throw fail(400, "invalid_id");
  return n;
};
const marker = "vigilateh-geofence-v1";
export function registerGeofenceNotify(
  app,
  { pool, access, authenticate, traccar, service, config },
) {
  const context = async (req) => {
    const gid = positive(req.params.id);
    const manager =
      !req.tenantContext.isSuperAdmin && req.tenantContext.role === "MANAGER";
    const managerScope = manager
      ? await managerGeofenceScope(pool, access, req, gid, req.method !== "GET")
      : null;
    const g = (
      await pool.query(
        "SELECT id,name,attributes FROM tc_geofences WHERE id=$1",
        [gid],
      )
    ).rows[0];
    if (!g) throw fail(404, "geofence_not_found");
    const attr = parseAttributes(g.attributes);
    if (!req.tenantContext.isSuperAdmin) {
      if (
        attr.tenant_id &&
        Number(attr.tenant_id) !== req.tenantContext.tenantId
      )
        throw fail(404, "geofence_not_found");
      if (
        !manager &&
        !(
          await pool.query(
            "SELECT 1 FROM tc_user_geofence WHERE userid=$1 AND geofenceid=$2",
            [req.user.id, gid],
          )
        ).rowCount
      )
        throw fail(404, "geofence_not_found");
    }
    const owners = (
      await pool.query(
        "SELECT DISTINCT m.tenant_id FROM tc_user_geofence ug JOIN tc_tenant_members m ON m.user_id=ug.userid WHERE ug.geofenceid=$1",
        [gid],
      )
    ).rows;
    if (!attr.tenant_id && owners.length > 1)
      throw fail(409, "geofence_tenant_ambiguous");
    const tid = positive(
      attr.tenant_id || owners[0]?.tenant_id || req.tenantContext.tenantId,
    );
    if (!req.tenantContext.isSuperAdmin && tid !== req.tenantContext.tenantId)
      throw fail(404, "geofence_not_found");
    const devices = (
      await pool.query(
        "SELECT id,name FROM tc_devices WHERE COALESCE(NULLIF(attributes,''),'{}')::jsonb->>'tenant_id'=$1 ORDER BY name",
        [String(tid)],
      )
    ).rows.filter((d) => !managerScope || managerScope.assigned.has(d.id));
    const old = (
      await pool.query(
        "SELECT * FROM tc_notifications WHERE COALESCE(NULLIF(attributes,''),'{}')::jsonb->>'managedBy'=$1 AND COALESCE(NULLIF(attributes,''),'{}')::jsonb->>'geofenceId'=$2 AND COALESCE(NULLIF(attributes,''),'{}')::jsonb->>'tenant_id'=$3",
        [marker, String(gid), String(tid)],
      )
    ).rows;
    return { gid, tid, g, devices, old };
  };
  app.get(
    "/api/geofences/:id/notify-config",
    authenticate,
    access.requireManagerOrAdmin,
    async (req, res) => {
      const c = await context(req);
      res.set("Cache-Control", "no-store").json({
        tenantId: c.tid,
        availableDevices: c.devices,
        devices: (parseAttributes(c.old[0]?.attributes).devices || []).filter(
          (d) => c.devices.some((x) => x.id === d.deviceId),
        ),
      });
    },
  );
  app.post(
    "/api/geofences/:id/notify-config",
    authenticate,
    access.requireManagerOrAdmin,
    async (req, res) => {
      const c = await context(req),
        list = req.body.devices;
      const policy = (
        await pool.query(
          "SELECT can_geofence FROM tc_user_access_policy WHERE user_id=$1",
          [req.user.id],
        )
      ).rows[0];
      if (req.user.readonly || policy?.can_geofence === false)
        throw fail(403, "Geofence editing not permitted");
      if (!Array.isArray(list) || list.length > 500)
        throw fail(400, "invalid_notify_devices");
      const seen = new Set();
      for (const d of list) {
        if (!d || typeof d !== "object" || Array.isArray(d))
          throw fail(400, "invalid_notify_devices");
        d.deviceId = positive(d.deviceId);
        if (
          seen.has(d.deviceId) ||
          !c.devices.some((x) => x.id === d.deviceId) ||
          typeof d.onEnter !== "boolean" ||
          typeof d.onExit !== "boolean"
        )
          throw fail(400, "invalid_notify_devices");
        seen.add(d.deviceId);
      }
      const devices = list.map(({ deviceId, onEnter, onExit }) => ({
        deviceId,
        onEnter,
        onExit,
      }));
      await writeAuditEvent(
        pool,
        requestAudit(req, "audit.intent", {
          entityType: "geofence",
          entityId: c.gid,
          tenantId: c.tid,
          after: { action: "geofence.notify.configure", devices },
        }),
      );
      const conn = await pool.connect(),
        created = [],
        added = [],
        removed = [];
      const call = (path, method, body) =>
        traccar(path, service(req), {
          method,
          ...(body
            ? {
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
              }
            : {}),
        });
      try {
        await conn.query("BEGIN");
        await conn.query("SELECT pg_advisory_xact_lock(74006,$1)", [c.gid]);
        const tenant = (
          await conn.query(
            "SELECT status FROM tc_tenants WHERE id=$1 FOR SHARE",
            [c.tid],
          )
        ).rows[0];
        if (tenant?.status !== "active") throw fail(403, "tenant_suspended");
        const locked = (
          await conn.query(
            "SELECT id,attributes FROM tc_devices WHERE id=ANY($1::int[]) FOR SHARE",
            [devices.map((d) => d.deviceId)],
          )
        ).rows;
        if (
          locked.length !== devices.length ||
          locked.some(
            (d) => Number(parseAttributes(d.attributes).tenant_id) !== c.tid,
          )
        )
          throw fail(409, "device_tenant_changed");
        // Re-read after the lock: two admins cannot replace the same configuration concurrently.
        c.old = (
          await conn.query(
            "SELECT * FROM tc_notifications WHERE COALESCE(NULLIF(attributes,''),'{}')::jsonb->>'managedBy'=$1 AND COALESCE(NULLIF(attributes,''),'{}')::jsonb->>'geofenceId'=$2 AND COALESCE(NULLIF(attributes,''),'{}')::jsonb->>'tenant_id'=$3",
            [marker, String(c.gid), String(c.tid)],
          )
        ).rows;
        for (const [type, flag] of [
          ["geofenceEnter", "onEnter"],
          ["geofenceExit", "onExit"],
        ]) {
          const n = await call("/api/notifications", "POST", {
            type,
            always: false,
            notificators: "web,firebase",
            description: `${c.g.name}: ${flag === "onEnter" ? "entrada" : "salida"}`,
            attributes: {
              managedBy: marker,
              tenant_id: c.tid,
              geofenceId: c.gid,
              geofenceIds: String(c.gid),
              devices,
            },
          });
          created.push(n.id);
          for (const d of devices.filter((d) => d[flag])) {
            await call("/api/permissions", "POST", {
              deviceId: d.deviceId,
              notificationId: n.id,
            });
            if (
              !(
                await conn.query(
                  "SELECT 1 FROM tc_device_geofence WHERE deviceid=$1 AND geofenceid=$2",
                  [d.deviceId, c.gid],
                )
              ).rowCount
            ) {
              const permission = { deviceId: d.deviceId, geofenceId: c.gid };
              await call("/api/permissions", "POST", permission);
              added.push(permission);
            }
            const users = (
              await conn.query(
                "SELECT DISTINCT u.id FROM tc_users u JOIN tc_tenant_members m ON m.user_id=u.id AND m.tenant_id=$2 WHERE NOT u.disabled AND (EXISTS(SELECT 1 FROM tc_user_device ud WHERE ud.userid=u.id AND ud.deviceid=$1) OR u.id=(SELECT owner_user_id FROM tc_tenants WHERE id=$2) OR u.id=$3)",
                [d.deviceId, c.tid, req.user.id],
              )
            ).rows;
            for (const u of users)
              if (
                !(
                  await conn.query(
                    "SELECT 1 FROM tc_user_notification WHERE userid=$1 AND notificationid=$2",
                    [u.id, n.id],
                  )
                ).rowCount
              )
                await call("/api/permissions", "POST", {
                  userId: u.id,
                  notificationId: n.id,
                });
          }
        }
        for (const old of c.old) {
          const [ds, us] = await Promise.all([
            conn.query(
              "SELECT deviceid FROM tc_device_notification WHERE notificationid=$1",
              [old.id],
            ),
            conn.query(
              "SELECT userid FROM tc_user_notification WHERE notificationid=$1",
              [old.id],
            ),
          ]);
          await call("/api/notifications/" + old.id, "DELETE");
          removed.push({ old, ds: ds.rows, us: us.rows });
        }
        await writeAuditEvent(
          conn,
          requestAudit(req, "geofence.notify.configure", {
            tenantId: c.tid,
            entityType: "geofence",
            entityId: c.gid,
            entityLabel: c.g.name,
            before: {
              devices: parseAttributes(c.old[0]?.attributes).devices || [],
            },
            after: { devices },
          }),
        );
        await conn.query("COMMIT");
        res.json({ devices, notificationIds: created });
      } catch (error) {
        await conn.query("ROLLBACK");
        let failed = false;
        for (const nid of created)
          await call("/api/notifications/" + nid, "DELETE").catch(() => {
            failed = true;
          });
        for (const permission of added)
          await call("/api/permissions", "DELETE", permission).catch(() => {
            failed = true;
          });
        for (const { old, ds, us } of removed)
          try {
            const n = await call("/api/notifications", "POST", {
              type: old.type,
              always: old.always,
              notificators: old.notificators,
              description: old.description,
              calendarId: old.calendarid || 0,
              commandId: old.commandid || 0,
              attributes: parseAttributes(old.attributes),
            });
            for (const d of ds)
              await call("/api/permissions", "POST", {
                deviceId: d.deviceid,
                notificationId: n.id,
              });
            for (const u of us)
              await call("/api/permissions", "POST", {
                userId: u.userid,
                notificationId: n.id,
              });
          } catch {
            failed = true;
          }
        if (failed) {
          config.onServiceWarning?.(
            "Geofence notification compensation incomplete; review configuration.",
          );
          throw fail(500, "notify_config_rollback_failed");
        }
        throw error;
      } finally {
        conn.release();
      }
    },
  );
}
