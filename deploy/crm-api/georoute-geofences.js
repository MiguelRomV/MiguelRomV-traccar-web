import { metres, nearestOnRoute, lineMeasure } from "./georoute-geometry.js";
import { parseAttributes, tenantFailure } from "./tenant.js";
export function geofenceShape(g) {
  const area = g?.area || "",
    attrs = parseAttributes(g?.attributes),
    circle =
      /^CIRCLE\s*\(\s*([-+\d.eE]+)\s+([-+\d.eE]+)\s*,\s*([-+\d.eE]+)\s*\)$/i.exec(
        area,
      );
  if (circle) {
    const shape = {
      type: "circle",
      lat: Number(circle[1]),
      lng: Number(circle[2]),
      radius: Number(circle[3]),
      floor: Number(attrs.floor) || 0,
      ceiling: Number(attrs.ceiling) || 0,
    };
    return Number.isFinite(shape.radius) &&
      shape.radius > 0 &&
      Math.abs(shape.lat) <= 90 &&
      Math.abs(shape.lng) <= 180
      ? shape
      : null;
  }
  const polygon = /^POLYGON\s*\(\(([^()]+)\)\)$/i.exec(area),
    line = /^LINESTRING\s*\(([^()]+)\)$/i.exec(area),
    match = polygon || line;
  if (!match) return null;
  const points = match[1]
    .split(",")
    .map((s) => s.trim().split(/\s+/).map(Number));
  if (
    points.length < (polygon ? 3 : 2) ||
    points.length > 10000 ||
    points.some(
      (p) =>
        p.length !== 2 ||
        !Number.isFinite(p[0]) ||
        !Number.isFinite(p[1]) ||
        Math.abs(p[0]) > 90 ||
        Math.abs(p[1]) > 180,
    )
  )
    return null;
  const coords = points.map(([lat, lng]) => [lng, lat]);
  let lat, lng;
  if (polygon) {
    let area2 = 0,
      x = 0,
      y = 0;
    for (let i = 0; i < coords.length; i++) {
      const a = coords[i],
        b = coords[(i + 1) % coords.length],
        cross = a[0] * b[1] - b[0] * a[1];
      area2 += cross;
      x += (a[0] + b[0]) * cross;
      y += (a[1] + b[1]) * cross;
    }
    if (Math.abs(area2) < 1e-12) return null;
    lng = x / (3 * area2);
    lat = y / (3 * area2);
  } else {
    const m = lineMeasure(coords);
    let half = m.total / 2;
    for (let i = 0; i < m.lengths.length; i++) {
      if (half <= m.lengths[i] || i === m.lengths.length - 1) {
        const f = m.lengths[i] ? half / m.lengths[i] : 0;
        lng = coords[i][0] + f * (coords[i + 1][0] - coords[i][0]);
        lat = coords[i][1] + f * (coords[i + 1][1] - coords[i][1]);
        break;
      }
      half -= m.lengths[i];
    }
  }
  return {
    type: polygon ? "polygon" : "line",
    lat,
    lng,
    coords,
    radius: Number(attrs.polylineDistance) || 25,
    floor: Number(attrs.floor) || 0,
    ceiling: Number(attrs.ceiling) || 0,
  };
}
export function insideGeofence(shape, point) {
  if (!shape) return false;
  if (
    (shape.floor && point.altitude < shape.floor) ||
    (shape.ceiling && point.altitude > shape.ceiling)
  )
    return false;
  if (shape.type === "circle") return metres(point, shape) <= shape.radius;
  if (shape.type === "line")
    return nearestOnRoute(point, shape.coords).distance <= shape.radius;
  if (nearestOnRoute(point, [...shape.coords, shape.coords[0]]).distance < 0.1)
    return true;
  let inside = false;
  for (
    let i = 0, j = shape.coords.length - 1;
    i < shape.coords.length;
    j = i++
  ) {
    const a = shape.coords[i],
      b = shape.coords[j];
    if (
      a[1] > point.lat !== b[1] > point.lat &&
      point.lng < ((b[0] - a[0]) * (point.lat - a[1])) / (b[1] - a[1]) + a[0]
    )
      inside = !inside;
  }
  return inside;
}
export async function visibleRouteGeofences(pool, tid, viewerId = null) {
  const rows = (
    await pool.query(
      `WITH RECURSIVE allowed_groups AS(SELECT g.id FROM tc_groups g JOIN tc_user_group ug ON ug.groupid=g.id WHERE ug.userid=$2 UNION SELECT g.id FROM tc_groups g JOIN allowed_groups p ON g.groupid=p.id)
    SELECT g.* FROM tc_geofences g WHERE (
      COALESCE(NULLIF(g.attributes,''),'{}')::jsonb->>'tenant_id'=$1::int::text OR (
        COALESCE(NULLIF(g.attributes,''),'{}')::jsonb->>'tenant_id' IS NULL AND EXISTS(SELECT 1 FROM tc_user_geofence ug JOIN tc_tenant_members m ON m.user_id=ug.userid WHERE ug.geofenceid=g.id AND m.tenant_id=$1)
        AND NOT EXISTS(SELECT 1 FROM tc_user_geofence ug JOIN tc_tenant_members m ON m.user_id=ug.userid WHERE ug.geofenceid=g.id AND m.tenant_id<>$1)))
      AND ($2::int IS NULL OR EXISTS(SELECT 1 FROM tc_user_geofence ug WHERE ug.geofenceid=g.id AND ug.userid=$2)
        OR EXISTS(SELECT 1 FROM tc_group_geofence gg WHERE gg.geofenceid=g.id AND gg.groupid IN(SELECT id FROM allowed_groups))
        OR EXISTS(SELECT 1 FROM tc_device_geofence dg JOIN tc_devices d ON d.id=dg.deviceid WHERE dg.geofenceid=g.id AND d.attributes::jsonb->>'tenant_id'=$1::int::text AND (EXISTS(SELECT 1 FROM tc_user_device ud WHERE ud.deviceid=d.id AND ud.userid=$2) OR d.groupid IN(SELECT id FROM allowed_groups)))) ORDER BY g.name`,
      [tid, viewerId],
    )
  ).rows;
  return rows.flatMap((g) => {
    const shape = geofenceShape(g);
    return shape
      ? [
          {
            id: g.id,
            geofenceId: g.id,
            label: g.name,
            lat: shape.lat,
            lng: shape.lng,
            shape,
            group: "Geocercas",
          },
        ]
      : [];
  });
}
export async function resolveRouteGeofencePoints(
  pool,
  input,
  tid,
  viewerId = null,
) {
  const visible = await visibleRouteGeofences(pool, tid, viewerId);
  const resolve = (point) => {
    if (point.geofenceId == null) return point;
    const g = visible.find((g) => g.id === point.geofenceId);
    if (!g) throw tenantFailure(403, "georoute_geofence_not_visible");
    return {
      ...point,
      lat: g.lat,
      lng: g.lng,
      label: g.label,
      geofenceShape: g.shape,
    };
  };
  return {
    ...input,
    origin: resolve(input.origin),
    destination: resolve(input.destination),
    waypoints: input.waypoints.map(resolve),
  };
}
