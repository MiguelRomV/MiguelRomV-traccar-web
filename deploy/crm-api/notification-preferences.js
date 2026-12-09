import { parseAttributes, tenantFailure as fail } from "./tenant.js";
import { writeAuditEvent, requestAudit } from "./audit-writer.js";
export const systemEventTypes = [
  "ignitionOn",
  "ignitionOff",
  "deviceOnline",
  "deviceOffline",
  "geofenceEnter",
  "geofenceExit",
  "alarm",
  "commandResult",
];
const marker = "vigilateh-system-v2";
const positive = (v) => {
  if (!Number.isSafeInteger(v) || v < 1)
    throw fail(400, "invalid_notification_devices");
  return v;
};
const array = (v) => {
  try {
    const a = typeof v === "string" ? JSON.parse(v) : v;
    return Array.isArray(a) ? a.map(Number).filter(Number.isSafeInteger) : [];
  } catch {
    return [];
  }
};
const notification = (n) => ({
  id: n.id,
  type: n.type,
  always: n.always,
  notificators: n.notificators,
  description: n.description || "",
  calendarId: n.calendarid || null,
  commandId: n.commandid || null,
  attributes: parseAttributes(n.attributes),
});

export function createServiceCallWithSessionFallback(traccar, service) {
  const credentials = new WeakMap();
  return async (req, path, options) => {
    let state = credentials.get(req);
    if (!state) {
      state = { headers: service(req) };
      credentials.set(req, state);
    }
    try {
      return await traccar(path, state.headers, options);
    } catch (error) {
      if (
        error?.upstreamStatus !== 401 ||
        state.headers === req.auth ||
        !req.auth ||
        !Object.keys(req.auth).length
      )
        throw error;
      state.headers = req.auth;
      return traccar(path, state.headers, options);
    }
  };
}

export function registerNotificationPreferences(
  app,
  { pool, access, authenticate, traccar, service, rate },
) {
  const traccarWithService = createServiceCallWithSessionFallback(
    traccar,
    service,
  );
  const available = async (req) => {
    const devices =
      req.tenantContext.isSuperAdmin && service
        ? await traccarWithService(req, "/api/devices")
        : await traccar("/api/devices", req.auth);
    const assigned =
      req.tenantContext.role === "MANAGER" && !req.tenantContext.isSuperAdmin
        ? new Set(await access.assignedDeviceIds(req))
        : null;
    return devices.filter(
      (d) =>
        req.tenantContext.isSuperAdmin ||
        (Number(parseAttributes(d.attributes).tenant_id) ===
          req.tenantContext.tenantId &&
          (!assigned || assigned.has(d.id))),
    );
  };
  const read = async (req, conn = pool) => {
    const devices = await available(req),
      allowed = new Set(devices.map((d) => d.id));
    const rows = (
      await conn.query(
        "SELECT n.*,COALESCE((SELECT json_agg(dn.deviceid) FROM tc_device_notification dn WHERE dn.notificationid=n.id),'[]') AS device_links,EXISTS(SELECT 1 FROM tc_user_notification un WHERE un.notificationid=n.id AND un.userid=$1) AS linked FROM tc_notifications n WHERE COALESCE(NULLIF(n.attributes,''),'{}')::jsonb->>'ownerUserId'=$1::text AND COALESCE(NULLIF(n.attributes,''),'{}')::jsonb->>'managedBy'=$2 OR (COALESCE(NULLIF(n.attributes,''),'{}')::jsonb->>'vigilateh'='true' AND COALESCE(NULLIF(n.attributes,''),'{}')::jsonb->>'managedBy' IS DISTINCT FROM $2 AND EXISTS(SELECT 1 FROM tc_user_notification un WHERE un.notificationid=n.id AND un.userid=$1)) ORDER BY n.id",
        [req.user.id, marker],
      )
    ).rows.filter((n) => systemEventTypes.includes(n.type));
    const matrix = {};
    for (const n of rows.filter(
      (n) => parseAttributes(n.attributes).managedBy !== marker,
    ))
      for (const did of array(parseAttributes(n.attributes).deviceIds))
        if (allowed.has(did)) {
          matrix[did] ||= {};
          matrix[did][n.type] = true;
        }
    for (const n of rows.filter(
      (n) => parseAttributes(n.attributes).managedBy === marker,
    )) {
      const a = parseAttributes(n.attributes),
        enabled = new Set(array(a.deviceIds));
      for (const did of array(a.configuredDeviceIds))
        if (allowed.has(did)) {
          matrix[did] ||= {};
          matrix[did][n.type] =
            n.linked && enabled.has(did) && array(n.device_links).includes(did);
        }
    }
    return { devices, rows, matrix };
  };
  app.get("/api/notification-preferences", authenticate, async (req, res) => {
    const c = await read(req);
    res
      .set("Cache-Control", "no-store")
      .json({ matrix: c.matrix, eventTypes: systemEventTypes });
  });
  app.post("/api/notification-preferences", authenticate, async (req, res) => {
    if (req.user.readonly) throw fail(403, "Notifications are read-only");
    const targets = req.body.devices;
    if (!Array.isArray(targets) || !targets.length || targets.length > 500)
      throw fail(400, "invalid_notification_devices");
    const seen = new Set();
    for (const d of targets) {
      positive(d?.deviceId);
      if (
        seen.has(d.deviceId) ||
        !Array.isArray(d.events) ||
        d.events.length > systemEventTypes.length ||
        new Set(d.events).size !== d.events.length ||
        d.events.some((t) => !systemEventTypes.includes(t))
      )
        throw fail(400, "invalid_notification_events");
      seen.add(d.deviceId);
    }
    rate(req, "notification-save:" + req.user.id, 12, 60000);
    const conn = await pool.connect(),
      undo = [];
    let locked = false;
    const call = (path, method, body) =>
      traccarWithService(req, path, {
        method,
        headers: { "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    const permission = async (body, add) => {
      const device = body.deviceId !== undefined,
        table = device ? "tc_device_notification" : "tc_user_notification",
        column = device ? "deviceid" : "userid",
        uid = device ? body.deviceId : body.userId;
      const exists =
        (
          await pool.query(
            `SELECT 1 FROM ${table} WHERE ${column}=$1 AND notificationid=$2`,
            [uid, body.notificationId],
          )
        ).rowCount > 0;
      if (exists === add) return;
      await call("/api/permissions", add ? "POST" : "DELETE", body);
      undo.push(() => call("/api/permissions", add ? "DELETE" : "POST", body));
    };
    try {
      await conn.query("SELECT pg_advisory_lock(74008,$1)", [req.user.id]);
      locked = true;
      await conn.query("BEGIN");
      const current = await read(req, conn),
        byId = new Map(current.devices.map((d) => [d.id, d]));
      for (const d of targets)
        if (!byId.has(d.deviceId)) throw fail(403, "Device access denied");
      const matrix = structuredClone(current.matrix);
      for (const d of targets)
        matrix[d.deviceId] = Object.fromEntries(
          systemEventTypes.map((t) => [t, d.events.includes(t)]),
        );
      const groups = new Map();
      for (const [key] of Object.entries(matrix)) {
        const d = byId.get(Number(key));
        if (!d) continue;
        const tid = Number(
          parseAttributes(d.attributes).tenant_id ||
            parseAttributes(d.attributes).tenantId,
        );
        if (!Number.isSafeInteger(tid) || tid < 1)
          throw fail(400, "assign_company_first");
        if (!groups.has(tid)) groups.set(tid, []);
        groups.get(tid).push(d.id);
      }
      for (const tid of [...groups.keys()].sort((a, b) => a - b)) {
        const tenant = (
          await conn.query(
            "SELECT status FROM tc_tenants WHERE id=$1 FOR SHARE",
            [tid],
          )
        ).rows[0];
        if (tenant?.status !== "active") throw fail(403, "tenant_suspended");
        const ids = groups.get(tid);
        const actual = (
          await conn.query(
            "SELECT id,attributes FROM tc_devices WHERE id=ANY($1::int[]) FOR SHARE",
            [ids],
          )
        ).rows;
        if (
          actual.length !== ids.length ||
          actual.some(
            (d) => Number(parseAttributes(d.attributes).tenant_id) !== tid,
          )
        )
          throw fail(409, "device_tenant_changed");
        for (const d of actual) await access.device(req, d.id, conn);
        for (const type of systemEventTypes) {
          const existing = current.rows.filter((n) => {
            const a = parseAttributes(n.attributes);
            return (
              a.managedBy === marker &&
              Number(a.tenant_id) === tid &&
              n.type === type
            );
          });
          if (existing.length > 1)
            throw fail(409, "duplicate_notification_config");
          const old = existing[0],
            enabled = ids.filter((id) => matrix[id]?.[type]);
          const body = {
            type,
            always: false,
            notificators: "web,firebase",
            description: "VigilaTeh · Alertas del sistema",
            attributes: {
              vigilateh: "true",
              managedBy: marker,
              ownerUserId: req.user.id,
              tenant_id: tid,
              configuredDeviceIds: ids,
              deviceIds: enabled,
            },
          };
          let n;
          if (old) {
            n = await call("/api/notifications/" + old.id, "PUT", {
              ...notification(old),
              ...body,
            });
            undo.push(() =>
              call("/api/notifications/" + old.id, "PUT", notification(old)),
            );
            n ||= { id: old.id };
          } else {
            n = await call("/api/notifications", "POST", body);
            undo.push(() => call("/api/notifications/" + n.id, "DELETE"));
          }
          await permission({ userId: req.user.id, notificationId: n.id }, true);
          const linked = (
            await pool.query(
              "SELECT deviceid FROM tc_device_notification WHERE notificationid=$1",
              [n.id],
            )
          ).rows.map((d) => d.deviceid);
          for (const did of linked)
            if (!enabled.includes(did))
              await permission({ deviceId: did, notificationId: n.id }, false);
          for (const did of enabled)
            await permission({ deviceId: did, notificationId: n.id }, true);
        }
      }
      // Migrate only this actor's legacy preferences; shared records and other users remain intact.
      for (const n of current.rows)
        if (parseAttributes(n.attributes).managedBy !== marker && n.linked)
          await permission(
            { userId: req.user.id, notificationId: n.id },
            false,
          );
      await writeAuditEvent(
        conn,
        requestAudit(req, "notification.configure", {
          entityType: "user",
          entityId: req.user.id,
          after: { deviceCount: targets.length, events: systemEventTypes },
        }),
      );
      const verified = (await read(req, conn)).matrix;
      for (const d of targets)
        for (const type of systemEventTypes)
          if (Boolean(verified[d.deviceId]?.[type]) !== d.events.includes(type))
            throw fail(502, "notification_verification_failed");
      await conn.query("COMMIT");
      undo.length = 0;
      res.json({
        matrix: verified,
        eventTypes: systemEventTypes,
      });
    } catch (error) {
      await conn.query("ROLLBACK");
      let failed = false;
      for (const restore of undo.reverse())
        await restore().catch(() => {
          failed = true;
        });
      if (failed) throw fail(503, "notification_rollback_failed");
      throw error;
    } finally {
      if (locked)
        await conn.query("SELECT pg_advisory_unlock(74008,$1)", [req.user.id]);
      conn.release();
    }
  });
}

export async function systemNotificationAllowed(
  pool,
  userId,
  deviceId,
  type,
  geofenceId,
) {
  if (!systemEventTypes.includes(type)) return true;
  if (
    ["geofenceEnter", "geofenceExit"].includes(type) &&
    geofenceId &&
    (
      await pool.query(
        "SELECT 1 FROM tc_notifications WHERE attributes::jsonb->>'managedBy'='vigilateh-geofence-v1' AND attributes::jsonb->>'geofenceId'=$1 LIMIT 1",
        [String(geofenceId)],
      )
    ).rowCount
  )
    return true;
  const result = await pool.query(
    `SELECT NOT EXISTS(SELECT 1 FROM tc_notifications c WHERE c.attributes::jsonb->>'managedBy'='vigilateh-system-v2' AND c.attributes::jsonb->>'ownerUserId'=$1::text AND COALESCE(c.attributes::jsonb->'configuredDeviceIds','[]'::jsonb) @> to_jsonb(ARRAY[$2::int])) OR EXISTS(SELECT 1 FROM tc_notifications n JOIN tc_user_notification un ON un.notificationid=n.id JOIN tc_device_notification dn ON dn.notificationid=n.id WHERE n.attributes::jsonb->>'managedBy'='vigilateh-system-v2' AND n.attributes::jsonb->>'ownerUserId'=$1::text AND un.userid=$1::int AND dn.deviceid=$2::int AND n.type=$3) AS allowed`,
    [userId, deviceId, type],
  );
  return result.rows[0]?.allowed === true;
}
