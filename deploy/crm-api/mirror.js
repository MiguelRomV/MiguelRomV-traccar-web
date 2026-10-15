import { serviceState } from "./service-policy.js";
import { randomBytes } from "node:crypto";
import { isIP } from "node:net";

const tokenPattern = /^[a-f0-9]{48}$/;
export const publicMirrorPath = (path) =>
  /^\/api\/mirror\/[a-f0-9]{48}\/(public|positions|events)$/.test(path);
const parse = (value) => {
  try {
    return typeof value === "string" ? JSON.parse(value) : value || {};
  } catch {
    return {};
  }
};
const utc = (value) =>
  typeof value === "string" && !/(Z|[+-]\d{2}:?\d{2})$/.test(value)
    ? value + "Z"
    : value;
const position = (p) =>
  p && {
    id: p.id,
    deviceId: p.deviceid,
    latitude: p.latitude,
    longitude: p.longitude,
    altitude: p.altitude,
    speed: p.speed,
    course: p.course,
    valid: p.valid,
    fixTime: utc(p.fixtime),
    deviceTime: utc(p.devicetime),
    serverTime: utc(p.servertime),
    address: p.address,
    attributes: Object.fromEntries(
      Object.entries(parse(p.attributes)).filter(([key]) =>
        ["ignition", "alarm", "distance", "totalDistance"].includes(key),
      ),
    ),
  };

export function registerMirrorRoutes(
  app,
  { pool, authenticate, traccar, transaction, id, text, failure, rate, config },
) {
  const ids = (value) => {
    if (!Array.isArray(value) || value.length > 100)
      throw failure(400, "invalid_selection");
    return [...new Set(value.map(id))];
  };
  const safeUrl = (req, token) => {
    const origin =
      config.publicOrigin || `${req.protocol}://${req.get("host")}`;
    return new URL("/mirror/" + token, origin).href;
  };
  const dto = (row, req) => ({
    id: row.id,
    token: row.token,
    referenceName: row.reference_name,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    isExpired: new Date(row.expires_at) <= new Date(),
    revoked: row.revoked,
    permissions: row.permissions,
    vehicleCount: Number(row.vehicle_count || 0),
    groupCount: Number(row.group_count || 0),
    clicks: Number(row.clicks || 0),
    lastAccess: row.last_access,
    creatorName: row.creator_name,
    url: safeUrl(req, row.token),
  });
  app.post("/api/mirror/create", authenticate, async (req, res) => {
    rate(req, "mirror:create", 20, 60000);
    const referenceName = text(req.body.referenceName, 160);
    if (!referenceName) throw failure(400, "reference_required");
    const vehicleIds = ids(req.body.vehicleIds || []),
      groupIds = ids(req.body.groupIds || []);
    const expiresAt = new Date(req.body.expiresAt);
    if (
      !Number.isFinite(expiresAt.getTime()) ||
      expiresAt <= new Date() ||
      expiresAt > Date.now() + 366 * 86400000
    )
      throw failure(400, "invalid_expiry_max_366_days");
    const input = req.body.permissions;
    if (
      !input ||
      ["readonly", "showHistory", "showEvents"].some(
        (k) => typeof input[k] !== "boolean",
      )
    )
      throw failure(400, "invalid_permissions");
    // All public capabilities are read-only, regardless of creator UI preference.
    const permissions = {
      readonly: true,
      showHistory: input.showHistory,
      showEvents: input.showEvents,
    };
    const [devices, groups] = await Promise.all([
      traccar("/api/devices", req.auth),
      traccar("/api/groups", req.auth),
    ]);
    if (
      vehicleIds.some((v) => !devices.some((d) => d.id === v)) ||
      groupIds.some((g) => !groups.some((v) => v.id === g))
    )
      throw failure(403, "no_access_to_selection");
    const scope = new Set(groupIds);
    for (let n = 0; n < groups.length; n++)
      for (const g of groups) if (scope.has(g.groupId)) scope.add(g.id);
    const selected = [
      ...new Set([
        ...vehicleIds,
        ...devices.filter((d) => scope.has(d.groupId)).map((d) => d.id),
      ]),
    ];
    if (!selected.length || selected.length > 100)
      throw failure(400, "select_1_to_100_vehicles");
    if (
      req.tenantContext?.role === "MANAGER" &&
      !req.tenantContext.isSuperAdmin
    )
      for (const did of selected) await config.tenantAccess.device(req, did);
    const token = randomBytes(24).toString("hex");
    const row = await transaction(async (c) => {
      const result = await c.query(
        "INSERT INTO tc_mirror_tokens(token,creator_user_id,reference_name,expires_at,permissions) VALUES($1,$2,$3,$4,$5) RETURNING *",
        [token, req.user.id, referenceName, expiresAt, permissions],
      );
      for (const deviceId of selected)
        await c.query(
          "INSERT INTO tc_mirror_devices(token_id,device_id) VALUES($1,$2)",
          [result.rows[0].id, deviceId],
        );
      for (const groupId of groupIds)
        await c.query(
          "INSERT INTO tc_mirror_groups(token_id,group_id) VALUES($1,$2)",
          [result.rows[0].id, groupId],
        );
      return result.rows[0];
    });
    res
      .set("Cache-Control", "no-store")
      .status(201)
      .json(
        dto(
          {
            ...row,
            vehicle_count: selected.length,
            group_count: groupIds.length,
            creator_name: req.user.name,
          },
          req,
        ),
      );
  });
  app.get("/api/mirror/list", authenticate, async (req, res) => {
    const { rows } = await pool.query(
      "SELECT t.*,u.name AS creator_name,(SELECT count(*) FROM tc_mirror_devices d WHERE d.token_id=t.id) AS vehicle_count,(SELECT count(*) FROM tc_mirror_groups g WHERE g.token_id=t.id) AS group_count,(SELECT count(*) FROM tc_mirror_access_log a WHERE a.token_id=t.id) AS clicks,(SELECT max(accessed_at) FROM tc_mirror_access_log a WHERE a.token_id=t.id) AS last_access FROM tc_mirror_tokens t JOIN tc_users u ON u.id=t.creator_user_id WHERE t.creator_user_id=$1 ORDER BY t.created_at DESC LIMIT 500",
      [req.user.id],
    );
    res.set("Cache-Control", "no-store").json(rows.map((row) => dto(row, req)));
  });
  app.post("/api/mirror/:token/revoke", authenticate, async (req, res) => {
    if (!tokenPattern.test(req.params.token))
      throw failure(404, "mirror_invalid");
    const result = await pool.query(
      "UPDATE tc_mirror_tokens SET revoked=true,revoked_at=COALESCE(revoked_at,NOW()),updated_at=NOW() WHERE token=$1 AND creator_user_id=$2 RETURNING id",
      [req.params.token, req.user.id],
    );
    if (!result.rows.length)
      throw failure(404, "mirror_not_found_or_not_owner");
    res.json({ success: true });
  });
  const read = async (req, res) => {
    res.set({
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow",
    });
    rate(req, "mirror:public", 240, 60000);
    if (!tokenPattern.test(req.params.token))
      throw failure(404, "mirror_invalid");
    const { rows } = await pool.query(
      "SELECT t.*,u.name AS creator_name,u.disabled AS creator_disabled,u.expirationtime AS creator_expiration,u.attributes AS creator_attributes FROM tc_mirror_tokens t JOIN tc_users u ON u.id=t.creator_user_id WHERE t.token=$1",
      [req.params.token],
    );
    const row = rows[0];
    if (!row) throw failure(404, "mirror_invalid");
    if (
      row.revoked ||
      row.creator_disabled ||
      serviceState({
        attributes: row.creator_attributes,
        expirationTime: row.creator_expiration,
      }).suspended ||
      (row.creator_expiration && new Date(row.creator_expiration) <= new Date())
    )
      throw failure(404, "mirror_revoked");
    if (config.multiTenantEnabled) {
      const tenant = (
        await pool.query("SELECT status FROM tc_tenants WHERE id=$1", [
          row.tenant_id,
        ])
      ).rows[0];
      if (!tenant || tenant.status !== "active")
        throw failure(404, "mirror_revoked");
    }
    if (new Date(row.expires_at) <= new Date())
      throw failure(404, "mirror_expired");
    // Snapshot selected at creation; additionally enforce creator's current direct/group access.
    const devices = await pool.query(
      "WITH RECURSIVE allowed_groups AS (SELECT g.id FROM tc_groups g JOIN tc_user_group ug ON ug.groupid=g.id WHERE ug.userid=$2 UNION SELECT g.id FROM tc_groups g JOIN allowed_groups p ON g.groupid=p.id) SELECT d.id,d.name,d.uniqueid,d.lastupdate,d.status,d.category,d.attributes,p.payload FROM tc_mirror_devices md JOIN tc_devices d ON d.id=md.device_id JOIN tc_users u ON u.id=$2 LEFT JOIN LATERAL (SELECT row_to_json(pos) AS payload FROM tc_positions pos WHERE pos.deviceid=d.id ORDER BY pos.fixtime DESC LIMIT 1) p ON true WHERE md.token_id=$1 AND ((COALESCE(NULLIF(u.attributes,''),'{}')::jsonb->>'is_super_admin'='true' OR (u.administrator AND NOT EXISTS(SELECT 1 FROM tc_tenant_members m WHERE m.user_id=u.id))) OR EXISTS(SELECT 1 FROM tc_user_device ud WHERE ud.userid=$2 AND ud.deviceid=d.id) OR d.groupid IN (SELECT id FROM allowed_groups)) ORDER BY d.name,d.id",
      [row.id, row.creator_user_id],
    );
    if (config.multiTenantEnabled) {
      const active = new Set(
        (
          await pool.query("SELECT id FROM tc_tenants WHERE status='active'")
        ).rows.map((t) => t.id),
      );
      devices.rows = devices.rows.filter((device) =>
        active.has(Number(parse(device.attributes).tenant_id)),
      );
    }
    return { row, devices: devices.rows };
  };
  app.get("/api/mirror/:token/public", async (req, res) => {
    const { row, devices } = await read(req, res);
    await pool.query(
      "INSERT INTO tc_mirror_access_log(token_id,ip,user_agent) VALUES($1,$2,$3)",
      [
        row.id,
        isIP(req.ip || "") ? req.ip : null,
        String(req.headers["user-agent"] || "").slice(0, 512),
      ],
    );
    const groups = await pool.query(
      "SELECT g.id,g.name FROM tc_mirror_groups mg JOIN tc_groups g ON g.id=mg.group_id WHERE mg.token_id=$1",
      [row.id],
    );
    res.json({
      referenceName: row.reference_name,
      creatorName: row.creator_name,
      expiresAt: row.expires_at,
      permissions: row.permissions,
      groups: groups.rows,
      devices: devices.map((d) => ({
        id: d.id,
        name: d.name,
        uniqueId: d.uniqueid,
        lastUpdate: d.lastupdate,
        status: d.status,
        category: d.category,
        attributes: Object.fromEntries(
          Object.entries(parse(d.attributes)).filter(([k]) =>
            ["vehicleType", "vehicleColor", "vehicleSize"].includes(k),
          ),
        ),
        position: position(d.payload),
      })),
    });
  });
  const range = (req) => {
    const from = new Date(req.query.from),
      to = new Date(req.query.to);
    if (
      !Number.isFinite(from.getTime()) ||
      !Number.isFinite(to.getTime()) ||
      from >= to ||
      to - from > 7 * 86400000
    )
      throw failure(400, "range_required_max_7_days");
    return [from, to];
  };
  app.get("/api/mirror/:token/positions", async (req, res) => {
    const { row, devices } = await read(req, res),
      deviceId = id(req.query.deviceId);
    const device = devices.find((d) => d.id === deviceId);
    if (!device) throw failure(403, "no_access_to_device");
    if (!row.permissions.showHistory) {
      if (req.query.from || req.query.to)
        throw failure(403, "history_not_allowed");
      return res.json(device.payload ? [position(device.payload)] : []);
    }
    const [from, to] = range(req);
    const result = await pool.query(
      "SELECT * FROM tc_positions WHERE deviceid=$1 AND fixtime BETWEEN $2 AND $3 ORDER BY fixtime,id LIMIT 10000",
      [deviceId, from, to],
    );
    res.json(result.rows.map(position));
  });
  app.get("/api/mirror/:token/events", async (req, res) => {
    const { row, devices } = await read(req, res),
      deviceId = id(req.query.deviceId);
    if (!row.permissions.showEvents || !devices.some((d) => d.id === deviceId))
      throw failure(403, "events_not_allowed");
    const [from, to] = range(req);
    const result = await pool.query(
      "SELECT id,type,eventtime,deviceid,positionid,attributes FROM tc_events WHERE deviceid=$1 AND eventtime BETWEEN $2 AND $3 ORDER BY eventtime DESC LIMIT 1000",
      [deviceId, from, to],
    );
    res.json(
      result.rows.map((e) => ({
        id: e.id,
        type: e.type,
        eventTime: e.eventtime,
        deviceId: e.deviceid,
        positionId: e.positionid,
        alarm: parse(e.attributes).alarm,
      })),
    );
  });
}
