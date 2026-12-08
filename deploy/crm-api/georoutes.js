import { searchGeorouteAddress } from "./georoute-search.js";
import {
  visibleRouteGeofences,
  resolveRouteGeofencePoints,
} from "./georoute-geofences.js";
import { registerGeorouteCopy } from "./georoute-copy.js";
import { tenantFailure as fail, parseAttributes } from "./tenant.js";
import { writeAuditEvent, requestAudit } from "./audit-writer.js";
import { autoCheckpoints, nearestOnRoute } from "./georoute-geometry.js";
const id = (v) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < 1) throw fail(400, "invalid_id");
  return n;
};
const number = (v, min, max) => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max)
    throw fail(400, "invalid_georoute_fields");
  return v;
};
const integer = (v, min, max) => {
  number(v, min, max);
  if (!Number.isInteger(v)) throw fail(400, "invalid_georoute_fields");
  return v;
};
const text = (v, max, required = false) => {
  if (typeof v !== "string" || v.length > max || (required && !v.trim()))
    throw fail(400, "invalid_georoute_fields");
  return v.trim();
};
export function routeInput(body) {
  const point = (p) => {
    if (!p || typeof p !== "object") throw fail(400, "invalid_georoute_fields");
    return {
      lat: number(p.lat ?? (p.geofenceId ? 0 : undefined), -90, 90),
      lng: number(p.lng ?? (p.geofenceId ? 0 : undefined), -180, 180),
      label: text(p.label || "", 500),
      ...(p.geofenceId != null ? { geofenceId: id(p.geofenceId) } : {}),
    };
  };
  const waypoints = body.waypoints || [];
  if (!Array.isArray(waypoints) || waypoints.length > 20)
    throw fail(400, "invalid_georoute_waypoints");
  let schedule = body.schedule || null;
  if (schedule) {
    if (
      !Array.isArray(schedule.days) ||
      !schedule.days.length ||
      schedule.days.length > 7 ||
      schedule.days.some((d) => !Number.isInteger(d) || d < 1 || d > 7) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(schedule.startTime) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(schedule.endTime) ||
      schedule.startTime === schedule.endTime
    )
      throw fail(400, "invalid_georoute_schedule");
    schedule = {
      days: [...new Set(schedule.days)],
      startTime: schedule.startTime,
      endTime: schedule.endTime,
      timeZone: "America/Mexico_City",
    };
  }
  const deviceIds = body.deviceIds || [];
  if (!Array.isArray(deviceIds) || deviceIds.length > 500)
    throw fail(400, "invalid_georoute_devices");
  return {
    name: text(body.name || "Vista previa", 160, true),
    origin: point(body.origin),
    destination: point(body.destination),
    waypoints: waypoints.map(point),
    expectedDurationMin:
      body.expectedDurationMin == null
        ? null
        : integer(body.expectedDurationMin, 1, 10080),
    toleranceMin: integer(body.toleranceMin ?? 30, 0, 1440),
    deviationRadiusM: integer(body.deviationRadiusM ?? 200, 10, 10000),
    schedule,
    deviceIds: [...new Set(deviceIds.map(id))],
    checkpoints: body.checkpoints,
  };
}
export async function calculateRoute(
  input,
  request = fetch,
  base = "https://router.project-osrm.org",
) {
  const coords = [input.origin, ...input.waypoints, input.destination]
    .map((p) => `${p.lng},${p.lat}`)
    .join(";");
  let response;
  try {
    response = await request(
      base.replace(/\/$/, "") +
        `/route/v1/driving/${coords}?overview=full&geometries=geojson`,
      { signal: AbortSignal.timeout(12000), redirect: "error" },
    );
  } catch {
    throw fail(503, "osrm_unavailable");
  }
  if (!response.ok) throw fail(503, "osrm_unavailable");
  let data;
  try {
    data = await response.json();
  } catch {
    throw fail(502, "osrm_invalid_response");
  }
  const route = data.routes?.[0],
    geometry = route?.geometry;
  if (
    data.code !== "Ok" ||
    geometry?.type !== "LineString" ||
    !Array.isArray(geometry.coordinates) ||
    geometry.coordinates.length < 2 ||
    geometry.coordinates.length > 50000 ||
    geometry.coordinates.some(
      (c) =>
        !Array.isArray(c) ||
        c.length !== 2 ||
        !Number.isFinite(c[0]) ||
        !Number.isFinite(c[1]) ||
        Math.abs(c[0]) > 180 ||
        Math.abs(c[1]) > 90,
    ) ||
    !Number.isFinite(route.duration) ||
    !Number.isFinite(route.distance) ||
    route.distance < 10
  )
    throw fail(422, "osrm_no_route");
  let checkpoints = input.checkpoints;
  if (checkpoints == null) checkpoints = autoCheckpoints(geometry.coordinates);
  else {
    if (!Array.isArray(checkpoints) || checkpoints.length > 100)
      throw fail(400, "invalid_georoute_checkpoints");
    checkpoints = checkpoints.map((p, i) => {
      const lat = number(p.lat, -90, 90),
        lng = number(p.lng, -180, 180);
      return {
        lat,
        lng,
        label: text(p.label || `Control ${i + 1}`, 160),
        radius: integer(p.radius ?? 150, 10, 5000),
        fraction: nearestOnRoute({ lat, lng }, geometry.coordinates).progress,
      };
    });
  }
  return {
    routeGeometry: geometry,
    checkpoints,
    expectedDurationMin:
      input.expectedDurationMin || Math.max(1, Math.ceil(route.duration / 60)),
    distanceM: route.distance,
    durationSeconds: route.duration,
  };
}
export function registerGeoroutes(
  app,
  { pool, access, authenticate, request, config, rate },
) {
  app.use("/api/georoutes", authenticate, access.requireManagerOrAdmin);
  const visibleIds = (req) =>
    req.tenantContext.role === "MANAGER" && !req.tenantContext.isSuperAdmin
      ? access.assignedDeviceIds(req)
      : Promise.resolve(null);
  const get = async (req, conn = pool, lock = false) => {
    const row = (
      await conn.query(
        "SELECT * FROM tc_georoutes WHERE id=$1" + (lock ? " FOR UPDATE" : ""),
        [id(req.params.id)],
      )
    ).rows[0];
    if (
      !row ||
      (req.tenantContext.role === "MANAGER" &&
        !req.tenantContext.isSuperAdmin &&
        row.created_by !== req.user.id &&
        row.client_user_id !== req.user.id)
    )
      throw fail(404, "georoute_not_found");
    return row;
  };
  const validateDevices = async (req, conn, tid, ids) => {
    if (req.tenantContext.role === "MANAGER" && !req.tenantContext.isSuperAdmin)
      for (const did of ids) await access.device(req, did, conn);
    const rows = (
      await conn.query(
        "SELECT id,attributes FROM tc_devices WHERE id=ANY($1::int[]) FOR SHARE",
        [ids],
      )
    ).rows;
    if (
      rows.length !== ids.length ||
      rows.some((d) => Number(parseAttributes(d.attributes).tenant_id) !== tid)
    )
      throw fail(400, "georoute_device_outside_tenant");
  };
  const setDevices = async (req, conn, row, ids) => {
    await validateDevices(req, conn, row.tenant_id, ids);
    await conn.query("DELETE FROM tc_georoute_devices WHERE route_id=$1", [
      row.id,
    ]);
    for (const did of ids)
      await conn.query(
        "INSERT INTO tc_georoute_devices(route_id,device_id,tenant_id) VALUES($1,$2,$3)",
        [row.id, did, row.tenant_id],
      );
    await conn.query(
      'UPDATE tc_georoute_runs SET state=state||\'{"finished":true,"status":"unassigned"}\'::jsonb WHERE route_id=$1 AND NOT device_id=ANY($2::int[])',
      [row.id, ids],
    );
  };
  const audit = (req, conn, action, row, before, after) =>
    writeAuditEvent(
      conn,
      requestAudit(req, action, {
        tenantId: row.tenant_id,
        entityType: "georoute",
        entityId: row.id,
        entityLabel: row.name,
        before,
        after,
      }),
    );
  const tx = async (fn) => {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      const result = await fn(c);
      await c.query("COMMIT");
      return result;
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  };
  const routing = async (req, input) => {
    rate(req, "georoute-osrm:" + req.user.id, 30, 60000);
    const tid = req.tenantContext.isSuperAdmin
      ? id(
          req.routeTenantId ||
            req.body.tenantId ||
            req.query.tenantId ||
            req.tenantContext.tenantId,
        )
      : access.resolveTenantId(req);
    const resolved = await resolveRouteGeofencePoints(
      pool,
      input,
      tid,
      req.tenantContext.isSuperAdmin ? null : req.user.id,
    );
    Object.assign(input, resolved);
    const computed = await calculateRoute(input, request, config.osrmUrl);
    for (const p of input.waypoints.filter((p) => p.geofenceId))
      computed.checkpoints.push({
        ...p,
        radius: 25,
        fraction: nearestOnRoute(p, computed.routeGeometry.coordinates)
          .progress,
        generated: true,
      });
    computed.checkpoints.sort((a, b) => (a.fraction || 0) - (b.fraction || 0));
    return computed;
  };
  registerGeorouteCopy(app, { pool, access, get, tx });
  app.get("/api/georoutes/search", async (req, res) => {
    rate(req, "georoute-search:" + req.user.id, 30, 60000);
    const items = await searchGeorouteAddress(req.query.q, {
      lat: Number(req.query.lat ?? 18.46),
      lng: Number(req.query.lng ?? -97.39),
      explicit: req.query.explicit === "1",
      key: config.tomTomKey,
      request,
    });
    res.set("Cache-Control", "private, max-age=60").json({ items });
  });
  app.get("/api/georoutes/geofences", async (req, res) => {
    const tid = req.tenantContext.isSuperAdmin
      ? id(req.query.tenantId || req.tenantContext.tenantId)
      : access.resolveTenantId(req);
    const items = await visibleRouteGeofences(
      pool,
      tid,
      req.tenantContext.isSuperAdmin ? null : req.user.id,
    );
    res.set("Cache-Control", "no-store").json({
      items: items.map(({ shape, ...item }) => {
        void shape;
        return item;
      }),
    });
  });
  app.get("/api/georoutes/options", async (req, res) => {
    const tid = access.resolveTenantId(req),
      ids =
        req.tenantContext.role === "MANAGER" && !req.tenantContext.isSuperAdmin
          ? await access.assignedDeviceIds(req)
          : null;
    const devices = (
      await pool.query(
        "SELECT id,name,COALESCE(NULLIF(attributes,''),'{}')::jsonb AS attributes FROM tc_devices WHERE attributes::jsonb->>'tenant_id'=$1 AND ($2::int[] IS NULL OR id=ANY($2)) ORDER BY name",
        [String(tid), ids],
      )
    ).rows;
    res.json({
      tenantId: tid,
      tenants: [
        { id: tid, name: req.tenantContext.tenant?.name || "Mi empresa" },
      ],
      devices,
    });
  });
  app.post("/api/georoutes/preview", async (req, res) =>
    res.json(await routing(req, routeInput(req.body))),
  );
  app.get("/api/georoutes", async (req, res) => {
    const tid =
      req.tenantContext.isSuperAdmin && req.query.tenantId
        ? id(req.query.tenantId)
        : null;
    const rows = (
      await pool.query(
        `SELECT r.*,t.name AS tenant_name,(SELECT count(*)::int FROM tc_georoute_devices rd JOIN tc_devices d ON d.id=rd.device_id WHERE rd.route_id=r.id AND d.attributes::jsonb->>'tenant_id'=r.tenant_id::text AND ($3::int[] IS NULL OR d.id=ANY($3))) AS device_count,
    (SELECT count(*)::int FROM (SELECT DISTINCT ON(device_id) state FROM tc_georoute_runs WHERE route_id=r.id AND ($3::int[] IS NULL OR device_id=ANY($3)) ORDER BY device_id,updated_at DESC) latest WHERE latest.state->>'status' IN ('on_route','deviated','late') AND NOT COALESCE((latest.state->>'finished')::boolean,false)) AS in_transit_count,
    (SELECT count(*)::int FROM tc_georoute_events e WHERE e.route_id=r.id AND ($3::int[] IS NULL OR e.device_id=ANY($3)) AND e.event_type='deviated' AND e.occurred_at>NOW()-interval '7 days' AND COALESCE((e.metadata->>'alertSuppressed')::boolean,false)=false) AS deviation_count,
    (SELECT json_build_object('type',e.event_type,'at',e.occurred_at) FROM tc_georoute_events e WHERE e.route_id=r.id AND ($3::int[] IS NULL OR e.device_id=ANY($3)) ORDER BY occurred_at DESC,id DESC LIMIT 1) AS last_event
    FROM tc_georoutes r JOIN tc_tenants t ON t.id=r.tenant_id WHERE ($1::int IS NULL OR r.tenant_id=$1) AND ($2::int IS NULL OR r.created_by=$2 OR r.client_user_id=$2) ORDER BY r.active DESC,r.name,r.id`,
        [
          tid,
          req.tenantContext.role === "MANAGER" &&
          !req.tenantContext.isSuperAdmin
            ? req.user.id
            : null,
          await visibleIds(req),
        ],
      )
    ).rows;
    res.set("Cache-Control", "no-store").json({ items: rows });
  });
  app.get("/api/georoutes/:id", async (req, res) => {
    const row = await get(req),
      visible = await visibleIds(req);
    const devices = (
      await pool.query(
        `SELECT d.id,d.name,run.state AS route_state FROM tc_georoute_devices rd JOIN tc_devices d ON d.id=rd.device_id
  LEFT JOIN LATERAL(SELECT state FROM tc_georoute_runs WHERE route_id=rd.route_id AND device_id=d.id ORDER BY updated_at DESC LIMIT 1) run ON true
  WHERE rd.route_id=$1 AND d.attributes::jsonb->>'tenant_id'=$2 AND ($3::int[] IS NULL OR d.id=ANY($3)) ORDER BY d.name`,
        [row.id, String(row.tenant_id), visible],
      )
    ).rows;
    const events = (
      await pool.query(
        "SELECT * FROM tc_georoute_events WHERE route_id=$1 AND occurred_at>NOW()-interval '7 days' AND ($2::int[] IS NULL OR device_id=ANY($2)) ORDER BY occurred_at DESC,id DESC LIMIT 500",
        [row.id, visible],
      )
    ).rows;
    const historyTotal = Number(
      (
        await pool.query(
          "SELECT count(*)::int AS total FROM tc_georoute_events WHERE route_id=$1 AND occurred_at>NOW()-interval '7 days' AND ($2::int[] IS NULL OR device_id=ANY($2))",
          [row.id, visible],
        )
      ).rows[0].total,
    );
    res.set("Cache-Control", "no-store").json({
      route: row,
      devices,
      events,
      historyLimit: 500,
      historyDays: 7,
      historyTotal,
    });
  });
  app.get("/api/georoutes/:id/events", async (req, res) => {
    const row = await get(req),
      offset = integer(Number(req.query.offset || 0), 0, 1000000),
      limit = integer(Number(req.query.limit || 100), 1, 500);
    const items = (
      await pool.query(
        "SELECT *,count(*) OVER()::int AS total FROM tc_georoute_events WHERE route_id=$1 AND occurred_at>NOW()-interval '7 days' AND ($4::int[] IS NULL OR device_id=ANY($4)) ORDER BY occurred_at DESC,id DESC LIMIT $2 OFFSET $3",
        [row.id, limit, offset, await visibleIds(req)],
      )
    ).rows;
    res.json({ items, total: items[0]?.total || 0, limit, offset });
  });
  app.post("/api/georoutes", async (req, res) => {
    const input = routeInput(req.body);
    if (!req.body.name?.trim()) throw fail(400, "invalid_georoute_fields");
    const tid = req.tenantContext.isSuperAdmin
        ? id(req.body.tenantId || req.tenantContext.tenantId)
        : access.resolveTenantId(req),
      computed = await routing(req, input);
    const row = await tx(async (c) => {
      const tenant = (
        await c.query("SELECT status FROM tc_tenants WHERE id=$1 FOR SHARE", [
          tid,
        ])
      ).rows[0];
      if (tenant?.status !== "active") throw fail(403, "tenant_suspended");
      const row = (
        await c.query(
          `INSERT INTO tc_georoutes(tenant_id,created_by,name,origin_lat,origin_lng,origin_label,destination_lat,destination_lng,destination_label,waypoints,route_geometry,checkpoints,expected_duration_min,tolerance_min,deviation_radius_m,schedule) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *`,
          [
            tid,
            req.user.id,
            input.name,
            input.origin.lat,
            input.origin.lng,
            input.origin.label,
            input.destination.lat,
            input.destination.lng,
            input.destination.label,
            JSON.stringify(input.waypoints),
            JSON.stringify(computed.routeGeometry),
            JSON.stringify(computed.checkpoints),
            computed.expectedDurationMin,
            input.toleranceMin,
            input.deviationRadiusM,
            JSON.stringify(input.schedule),
          ],
        )
      ).rows[0];
      await c.query(
        "UPDATE tc_georoutes SET origin_geofence_id=$2,dest_geofence_id=$3 WHERE id=$1",
        [
          row.id,
          input.origin.geofenceId || null,
          input.destination.geofenceId || null,
        ],
      );
      row.origin_geofence_id = input.origin.geofenceId || null;
      row.dest_geofence_id = input.destination.geofenceId || null;
      await setDevices(req, c, row, input.deviceIds);
      await audit(req, c, "georoute.create", row, null, {
        ...input,
        ...computed,
      });
      return row;
    });
    res.status(201).json(row);
  });
  const draft = (r) => ({
    name: r.name,
    origin: {
      lat: Number(r.origin_lat),
      lng: Number(r.origin_lng),
      label: r.origin_label,
      geofenceId: r.origin_geofence_id,
    },
    destination: {
      lat: Number(r.destination_lat),
      lng: Number(r.destination_lng),
      label: r.destination_label,
      geofenceId: r.dest_geofence_id,
    },
    waypoints: r.waypoints,
    expectedDurationMin: r.expected_duration_min,
    toleranceMin: r.tolerance_min,
    deviationRadiusM: r.deviation_radius_m,
    schedule: r.schedule,
    checkpoints: r.checkpoints.every((cp) => cp.generated)
      ? undefined
      : r.checkpoints,
  });
  const edit = async (req, res) => {
    const old = await get(req);
    if (!old.active) throw fail(409, "georoute_inactive");
    req.routeTenantId = old.tenant_id;
    const input = routeInput({ ...draft(old), ...req.body }),
      computed = await routing(req, input);
    const row = await tx(async (c) => {
      const tenant = (
        await c.query("SELECT status FROM tc_tenants WHERE id=$1 FOR SHARE", [
          old.tenant_id,
        ])
      ).rows[0];
      if (tenant?.status !== "active") throw fail(403, "tenant_suspended");
      const current = await get(req, c, true);
      if (
        req.tenantContext.role === "MANAGER" &&
        !req.tenantContext.isSuperAdmin &&
        !Object.hasOwn(req.body, "deviceIds")
      )
        for (const d of (
          await c.query(
            "SELECT device_id FROM tc_georoute_devices WHERE route_id=$1",
            [old.id],
          )
        ).rows)
          await access.device(req, d.device_id, c);
      if (current.revision !== old.revision || !current.active)
        throw fail(409, "georoute_changed");
      const row = (
        await c.query(
          `UPDATE tc_georoutes SET name=$2,origin_lat=$3,origin_lng=$4,origin_label=$5,destination_lat=$6,destination_lng=$7,destination_label=$8,waypoints=$9,route_geometry=$10,checkpoints=$11,expected_duration_min=$12,tolerance_min=$13,deviation_radius_m=$14,schedule=$15,revision=revision+1,updated_at=NOW() WHERE id=$1 AND revision=$16 RETURNING *`,
          [
            old.id,
            input.name,
            input.origin.lat,
            input.origin.lng,
            input.origin.label,
            input.destination.lat,
            input.destination.lng,
            input.destination.label,
            JSON.stringify(input.waypoints),
            JSON.stringify(computed.routeGeometry),
            JSON.stringify(computed.checkpoints),
            computed.expectedDurationMin,
            input.toleranceMin,
            input.deviationRadiusM,
            JSON.stringify(input.schedule),
            old.revision,
          ],
        )
      ).rows[0];
      if (!row) throw fail(409, "georoute_changed");
      await c.query(
        "UPDATE tc_georoutes SET origin_geofence_id=$2,dest_geofence_id=$3 WHERE id=$1",
        [
          row.id,
          input.origin.geofenceId || null,
          input.destination.geofenceId || null,
        ],
      );
      row.origin_geofence_id = input.origin.geofenceId || null;
      row.dest_geofence_id = input.destination.geofenceId || null;
      if (Object.hasOwn(req.body, "deviceIds"))
        await setDevices(req, c, row, input.deviceIds);
      await audit(req, c, "georoute.edit", row, old, { ...input, ...computed });
      return row;
    });
    res.json(row);
  };
  app.patch("/api/georoutes/:id", edit);
  app.post("/api/georoutes/:id/recalculate", edit);
  app.post("/api/georoutes/:id/devices", async (req, res) => {
    if (!Array.isArray(req.body.deviceIds) || req.body.deviceIds.length > 500)
      throw fail(400, "invalid_georoute_devices");
    const ids = [...new Set(req.body.deviceIds.map(id))],
      old = await get(req);
    await tx(async (c) => {
      const tenant = (
        await c.query("SELECT status FROM tc_tenants WHERE id=$1 FOR SHARE", [
          old.tenant_id,
        ])
      ).rows[0];
      if (tenant?.status !== "active") throw fail(403, "tenant_suspended");
      const row = await get(req, c, true);
      if (!row.active) throw fail(409, "georoute_inactive");
      await c.query("SELECT id FROM tc_georoutes WHERE id=$1 FOR UPDATE", [
        row.id,
      ]);
      await setDevices(req, c, row, ids);
      await audit(req, c, "georoute.assign", row, null, { deviceIds: ids });
    });
    res.json({ deviceIds: ids });
  });
  app.delete("/api/georoutes/:id", async (req, res) => {
    const old = await get(req);
    await tx(async (c) => {
      await c.query("SELECT id FROM tc_tenants WHERE id=$1 FOR SHARE", [
        old.tenant_id,
      ]);
      const row = await get(req, c, true);
      await c.query(
        "UPDATE tc_georoutes SET active=false,updated_at=NOW() WHERE id=$1",
        [row.id],
      );
      await audit(
        req,
        c,
        "georoute.delete",
        row,
        { active: row.active },
        { active: false },
      );
    });
    res.json({ active: false });
  });
}
