import { parseAttributes } from "./tenant.js";
const camel = {
  uniqueid: "uniqueId",
  groupid: "groupId",
  positionid: "positionId",
  lastupdate: "lastUpdate",
  model: "model",
  contact: "contact",
  expirationtime: "expirationTime",
  deviceid: "deviceId",
  servertime: "serverTime",
  devicetime: "deviceTime",
  fixtime: "fixTime",
  network: "network",
};
const native = (row) =>
  Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      camel[key] || key,
      key === "attributes"
        ? parseAttributes(value)
        : key === "status" && typeof value === "string"
          ? value.trim()
          : value,
    ]),
  );
export async function globalMapSnapshot(pool, deviceIds = null) {
  const rows = (
    await pool.query(
      `SELECT to_jsonb(d) AS device,to_jsonb(p) AS position,t.id AS "tenantId",t.name AS "tenantName",t.owner_user_id AS "ownerUserId",u.name AS "ownerUserName",
 (SELECT string_agg(c.name,', ' ORDER BY c.name) FROM tc_user_device ud JOIN tc_users c ON c.id=ud.userid JOIN tc_tenant_members m ON m.user_id=c.id AND m.tenant_id=t.id WHERE ud.deviceid=d.id AND c.id<>t.owner_user_id AND NOT c.disabled AND m.role IN ('VIEWER','MANAGER')) AS "clientName",
 (SELECT min(occurred_at) FROM tc_audit_events a WHERE a.entity_type='device' AND a.entity_id=d.id::text AND a.action='device.create' AND a.result='exito') AS "auditCreatedAt"
 FROM tc_devices d LEFT JOIN tc_positions p ON p.id=d.positionid
 LEFT JOIN tc_tenants t ON t.id::text=COALESCE(COALESCE(NULLIF(d.attributes,''),'{}')::jsonb->>'tenant_id',COALESCE(NULLIF(d.attributes,''),'{}')::jsonb->>'tenantId') LEFT JOIN tc_users u ON u.id=t.owner_user_id WHERE ($1::int[] IS NULL OR d.id=ANY($1::int[])) ORDER BY d.id`,
      [deviceIds],
    )
  ).rows;
  return {
    globalSnapshot: true,
    devices: rows.map(({ device, position, ...meta }) => {
      void position;
      return {
        ...native(device),
        ...meta,
        createdAt:
          parseAttributes(device.attributes).registeredAt ||
          parseAttributes(device.attributes).createdAt ||
          meta.auditCreatedAt ||
          null,
      };
    }),
    positions: rows.filter((r) => r.position).map((r) => native(r.position)),
  };
}
export function registerGlobalMap(app, { authenticate, snapshot, traccar }) {
  app.get("/api/devices", authenticate, async (req, res) => {
    if (
      !req.tenantContext?.isSuperAdmin ||
      Object.keys(req.query).some((k) => k !== "all")
    )
      return res
        .set("Cache-Control", "no-store")
        .json(await traccar(req.originalUrl, req.auth));
    res.set("Cache-Control", "no-store").json((await snapshot()).devices);
  });
  app.get("/api/positions", authenticate, async (req, res, next) => {
    if (
      !req.tenantContext?.isSuperAdmin ||
      req.query.from ||
      req.query.to ||
      req.query.id
    )
      return next();
    const ids = [req.query.deviceId].flat().filter(Boolean).map(Number);
    res
      .set("Cache-Control", "no-store")
      .json(
        (await snapshot()).positions.filter(
          (p) => !ids.length || ids.includes(p.deviceId),
        ),
      );
  });
}
