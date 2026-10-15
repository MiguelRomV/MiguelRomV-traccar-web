import { parseAttributes, tenantFailure as fail } from "./tenant.js";
import { writeAuditEvent, requestAudit } from "./audit-writer.js";
const positive = (v) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < 1) throw fail(400, "invalid_id");
  return n;
};
const json = (method, body) => ({
  method,
  headers: { "Content-Type": "application/json" },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
const dto = (g) => ({
  id: g.id,
  name: g.name,
  description: g.description || "",
  area: g.area,
  calendarId: g.calendarid || 0,
  attributes: parseAttributes(g.attributes),
});
export async function managerGeofenceScope(
  pool,
  access,
  req,
  gid,
  write = false,
) {
  const g = (await pool.query("SELECT * FROM tc_geofences WHERE id=$1", [gid]))
    .rows[0];
  if (!g) throw fail(404, "geofence_not_found");
  const attrs = parseAttributes(g.attributes);
  if (attrs.tenant_id && Number(attrs.tenant_id) !== req.tenantContext.tenantId)
    throw fail(404, "geofence_not_found");
  const linked = (
    await pool.query(
      "SELECT d.id,COALESCE(NULLIF(d.attributes,''),'{}')::jsonb->>'tenant_id' AS tenant_id FROM tc_device_geofence dg JOIN tc_devices d ON d.id=dg.deviceid WHERE dg.geofenceid=$1",
      [gid],
    )
  ).rows;
  const assigned = new Set(await access.assignedDeviceIds(req, pool));
  if (
    !linked.some((d) => assigned.has(d.id)) ||
    linked.some((d) => Number(d.tenant_id) !== req.tenantContext.tenantId)
  )
    throw fail(404, "geofence_not_found");
  if (write && linked.some((d) => !assigned.has(d.id)))
    throw fail(403, "shared_geofence_outside_manager_scope");
  if (write) {
    const cfg = (
      await pool.query(
        "SELECT attributes FROM tc_notifications WHERE attributes::jsonb->>'managedBy'='vigilateh-geofence-v1' AND attributes::jsonb->>'geofenceId'=$1",
        [String(gid)],
      )
    ).rows;
    for (const n of cfg)
      if (
        (parseAttributes(n.attributes).devices || []).some(
          (d) => !assigned.has(d.deviceId),
        )
      )
        throw fail(403, "shared_geofence_outside_manager_scope");
  }
  return { g, deviceIds: linked.map((d) => d.id), assigned };
}
export function registerManagerGeofences(
  app,
  { pool, access, authenticate, traccar, service },
) {
  app.all(
    ["/api/geofences", "/api/geofences/:id"],
    authenticate,
    async (req, res, next) => {
      if (
        req.tenantContext?.isSuperAdmin ||
        req.tenantContext?.role !== "MANAGER"
      )
        return next();
      if (req.method === "GET") {
        if (req.params.id)
          return res.json(
            dto(
              (
                await managerGeofenceScope(
                  pool,
                  access,
                  req,
                  positive(req.params.id),
                )
              ).g,
            ),
          );
        const ids = await access.assignedDeviceIds(req);
        const rows = (
          await pool.query(
            "SELECT DISTINCT g.* FROM tc_geofences g JOIN tc_device_geofence dg ON dg.geofenceid=g.id WHERE dg.deviceid=ANY($1::int[]) ORDER BY g.name",
            [ids],
          )
        ).rows;
        const visible = [];
        for (const g of rows)
          try {
            await managerGeofenceScope(pool, access, req, g.id);
            visible.push(dto(g));
          } catch (e) {
            if (e.status !== 404) throw e;
          }
        return res.json(visible);
      }
      if (!["POST", "PUT", "DELETE"].includes(req.method))
        throw fail(405, "method_not_allowed");
      const policy = (
        await pool.query(
          "SELECT can_geofence FROM tc_user_access_policy WHERE user_id=$1",
          [req.user.id],
        )
      ).rows[0];
      if (req.user.readonly || policy?.can_geofence === false)
        throw fail(403, "Geofence editing not permitted");
      const did = req.params.id ? positive(req.params.id) : null,
        conn = await pool.connect(),
        undo = [];
      let locked = false;
      const call = (path, method, body) =>
        traccar(path, service(req), json(method, body));
      try {
        await conn.query("SELECT pg_advisory_lock(74006,$1)", [
          did || req.user.id,
        ]);
        locked = true;
        await conn.query("BEGIN");
        const prior = did
          ? await managerGeofenceScope(conn, access, req, did, true)
          : null;
        if (req.method === "DELETE") {
          await writeAuditEvent(
            conn,
            requestAudit(req, "geofence.delete", {
              entityType: "geofence",
              entityId: did,
              tenantId: req.tenantContext.tenantId,
              before: dto(prior.g),
            }),
          );
          await call("/api/geofences/" + did, "DELETE");
          await conn.query("COMMIT");
          return res.status(204).end();
        }
        const input = req.body;
        if (
          typeof input.name !== "string" ||
          !input.name.trim() ||
          input.name.length > 128 ||
          typeof input.area !== "string" ||
          !input.area ||
          input.area.length > 24000 ||
          typeof (input.description || "") !== "string" ||
          String(input.description || "").length > 1000
        )
          throw fail(400, "invalid_geofence_fields");
        const ids =
          input.deviceIds === undefined
            ? prior?.deviceIds || (await access.assignedDeviceIds(req, conn))
            : input.deviceIds;
        if (
          !Array.isArray(ids) ||
          !ids.length ||
          ids.length > 500 ||
          new Set(ids).size !== ids.length
        )
          throw fail(400, "select_assigned_devices");
        for (const id of ids) await access.device(req, positive(id), conn);
        const body = {
          name: input.name.trim(),
          area: input.area,
          description: input.description || "",
          calendarId: prior?.g.calendarid || 0,
          attributes: {
            ...parseAttributes(input.attributes),
            tenant_id: req.tenantContext.tenantId,
            createdBy: prior
              ? parseAttributes(prior.g.attributes).createdBy
              : req.user.id,
          },
        };
        const g = await call(
          "/api/geofences" + (did ? "/" + did : ""),
          did ? "PUT" : "POST",
          { ...(did ? { id: did } : {}), ...body },
        );
        undo.push(() =>
          did
            ? call("/api/geofences/" + did, "PUT", dto(prior.g))
            : call("/api/geofences/" + g.id, "DELETE"),
        );
        for (const id of ids)
          if (!prior?.deviceIds.includes(id)) {
            await call("/api/permissions", "POST", {
              deviceId: id,
              geofenceId: g.id,
            });
            undo.push(() =>
              call("/api/permissions", "DELETE", {
                deviceId: id,
                geofenceId: g.id,
              }),
            );
          }
        for (const id of prior?.deviceIds || [])
          if (!ids.includes(id)) {
            await call("/api/permissions", "DELETE", {
              deviceId: id,
              geofenceId: g.id,
            });
            undo.push(() =>
              call("/api/permissions", "POST", {
                deviceId: id,
                geofenceId: g.id,
              }),
            );
          }
        if (
          !(
            await conn.query(
              "SELECT 1 FROM tc_user_geofence WHERE userid=$1 AND geofenceid=$2",
              [req.user.id, g.id],
            )
          ).rowCount
        ) {
          await call("/api/permissions", "POST", {
            userId: req.user.id,
            geofenceId: g.id,
          });
          undo.push(() =>
            call("/api/permissions", "DELETE", {
              userId: req.user.id,
              geofenceId: g.id,
            }),
          );
        }
        await writeAuditEvent(
          conn,
          requestAudit(req, did ? "geofence.edit" : "geofence.create", {
            entityType: "geofence",
            entityId: g.id,
            entityLabel: g.name,
            tenantId: req.tenantContext.tenantId,
            before: prior ? dto(prior.g) : null,
            after: { ...body, deviceIds: ids },
          }),
        );
        await conn.query("COMMIT");
        undo.length = 0;
        res.status(did ? 200 : 201).json(g);
      } catch (error) {
        await conn.query("ROLLBACK");
        let failed = false;
        for (const restore of undo.reverse())
          await restore().catch(() => {
            failed = true;
          });
        if (failed) throw fail(503, "geofence_rollback_failed");
        throw error;
      } finally {
        if (locked)
          await conn.query("SELECT pg_advisory_unlock(74006,$1)", [
            did || req.user.id,
          ]);
        conn.release();
      }
    },
  );
}
