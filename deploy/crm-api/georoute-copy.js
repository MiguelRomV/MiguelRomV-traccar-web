import { tenantFailure as fail } from "./tenant.js";
import { visibleRouteGeofences } from "./georoute-geofences.js";
import { writeAuditEvent, requestAudit } from "./audit-writer.js";
const id = (v) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < 1) throw fail(400, "invalid_id");
  return n;
};
export function registerGeorouteCopy(app, { pool, access, get, tx }) {
  app.get(
    "/api/georoutes/copy-options",
    access.requireTenantAdmin,
    async (req, res) => {
      const tid = req.tenantContext.isSuperAdmin
        ? null
        : req.tenantContext.tenantId;
      const tenants = (
        await pool.query(
          "SELECT id,name FROM tc_tenants WHERE status='active' AND ($1::int IS NULL OR id=$1) ORDER BY name",
          [tid],
        )
      ).rows;
      const clients = (
        await pool.query(
          "SELECT u.id,u.name,m.tenant_id FROM tc_users u JOIN tc_tenant_members m ON m.user_id=u.id JOIN tc_tenants t ON t.id=m.tenant_id WHERE NOT u.disabled AND t.status='active' AND u.id<>15 AND COALESCE(NULLIF(u.attributes,''),'{}')::jsonb->>'is_super_admin' IS DISTINCT FROM 'true' AND ($1::int IS NULL OR m.tenant_id=$1) ORDER BY u.name LIMIT 1000",
          [tid],
        )
      ).rows;
      res.set("Cache-Control", "no-store").json({ tenants, clients });
    },
  );
  app.post(
    "/api/georoutes/:id/copy",
    access.requireTenantAdmin,
    async (req, res) => {
      if (req.user.readonly) throw fail(403, "readonly");
      if (
        Object.keys(req.body).some(
          (k) => !["tenantId", "clientId", "name"].includes(k),
        )
      )
        throw fail(400, "invalid_georoute_fields");
      const tid = id(req.body.tenantId || req.tenantContext.tenantId);
      if (!req.tenantContext.isSuperAdmin && tid !== req.tenantContext.tenantId)
        throw fail(403, "georoute_copy_outside_tenant");
      const source = await get(req),
        clientId = req.body.clientId == null ? null : id(req.body.clientId),
        name = String(req.body.name || source.name + " (copia)").trim();
      if (!name || name.length > 160)
        throw fail(400, "invalid_georoute_fields");
      const result = await tx(async (c) => {
        const tenant = (
          await c.query(
            "SELECT id FROM tc_tenants WHERE id=$1 AND status='active' FOR SHARE",
            [tid],
          )
        ).rows[0];
        if (!tenant) throw fail(403, "tenant_suspended");
        if (
          clientId &&
          !(
            await c.query(
              "SELECT 1 FROM tc_tenant_members m JOIN tc_users u ON u.id=m.user_id WHERE m.tenant_id=$1 AND m.user_id=$2 AND NOT u.disabled FOR SHARE",
              [tid, clientId],
            )
          ).rowCount
        )
          throw fail(403, "georoute_copy_client_outside_tenant");
        const visible = new Set(
            (await visibleRouteGeofences(c, tid, clientId)).map((g) => g.id),
          ),
          warnings = [];
        const keep = (gid, label) => {
          if (gid && !visible.has(Number(gid))) {
            warnings.push(
              label +
                ": se conservaron coordenadas; la geocerca no es visible en el destino.",
            );
            return null;
          }
          return gid || null;
        };
        const origin = keep(source.origin_geofence_id, "Origen"),
          dest = keep(source.dest_geofence_id, "Destino");
        const waypoints = source.waypoints.map((p) => {
          const gid = keep(p.geofenceId, p.label || "Punto de paso");
          const next = { ...p };
          if (!gid) {
            delete next.geofenceId;
            delete next.geofenceShape;
          }
          return next;
        });
        const checkpoints = source.checkpoints.map((p) => {
          const next = { ...p };
          if (p.geofenceId && !visible.has(Number(p.geofenceId))) {
            delete next.geofenceId;
            delete next.geofenceShape;
          }
          return next;
        });
        const row = (
          await c.query(
            `INSERT INTO tc_georoutes(tenant_id,created_by,client_user_id,name,origin_lat,origin_lng,origin_label,destination_lat,destination_lng,destination_label,waypoints,route_geometry,checkpoints,expected_duration_min,tolerance_min,deviation_radius_m,schedule,active,origin_geofence_id,dest_geofence_id)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,false,$18,$19) RETURNING *`,
            [
              tid,
              req.user.id,
              clientId,
              name,
              source.origin_lat,
              source.origin_lng,
              source.origin_label,
              source.destination_lat,
              source.destination_lng,
              source.destination_label,
              JSON.stringify(waypoints),
              JSON.stringify(source.route_geometry),
              JSON.stringify(checkpoints),
              source.expected_duration_min,
              source.tolerance_min,
              source.deviation_radius_m,
              JSON.stringify(source.schedule),
              origin,
              dest,
            ],
          )
        ).rows[0];
        await writeAuditEvent(
          c,
          requestAudit(req, "georoute.copy", {
            tenantId: tid,
            sourceTenantId: source.tenant_id,
            targetTenantId: tid,
            entityType: "georoute",
            entityId: row.id,
            entityLabel: name,
            before: { sourceRouteId: source.id },
            after: { clientId, active: false, deviceIds: [], warnings },
          }),
        );
        return { route: row, warnings };
      });
      res.status(201).json(result);
    },
  );
}
