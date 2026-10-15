import { parseAttributes, tenantFailure as fail } from "./tenant.js";
import { vehicleEditorTypes, vehicleEditorColors } from "./device-editor.js";
import { writeAuditEvent, requestAudit } from "./audit-writer.js";
const fields = new Set([
  "name",
  "vehicleType",
  "vehicleSize",
  "vehicleColor",
  "notes",
]);
export function managerPresentation(body) {
  if (
    !body ||
    Array.isArray(body) ||
    typeof body !== "object" ||
    !Object.keys(body).length ||
    Object.keys(body).some((k) => !fields.has(k))
  )
    throw fail(400, "manager_device_fields_not_allowed");
  if (
    body.name !== undefined &&
    (typeof body.name !== "string" ||
      !body.name.trim() ||
      body.name.length > 128)
  )
    throw fail(400, "invalid_device_name");
  if (
    body.notes !== undefined &&
    (typeof body.notes !== "string" || body.notes.length > 500)
  )
    throw fail(400, "invalid_device_notes");
  if (
    body.vehicleType !== undefined &&
    !vehicleEditorTypes.includes(body.vehicleType)
  )
    throw fail(400, "invalid_vehicle_type");
  if (
    body.vehicleColor !== undefined &&
    !vehicleEditorColors.includes(body.vehicleColor)
  )
    throw fail(400, "invalid_vehicle_color");
  if (
    body.vehicleSize !== undefined &&
    ![0.5, 0.75, 1, 1.25, 1.5].includes(body.vehicleSize)
  )
    throw fail(400, "invalid_vehicle_size");
  return body;
}
export function registerManagerDeviceEditor(
  app,
  { pool, access, authenticate, traccar, service, transaction },
) {
  const guard = (req, _res, next) =>
    next(
      !req.tenantContext?.isSuperAdmin && req.tenantContext?.role === "MANAGER"
        ? undefined
        : fail(403, "manager_required"),
    );
  const load = async (req, conn = pool) => {
    const did = Number(req.params.id);
    if (!Number.isSafeInteger(did) || did < 1) throw fail(400, "invalid_id");
    await access.device(req, did, conn);
    const d = (await traccar("/api/devices?id=" + did, service(req))).find(
      (d) => d.id === did,
    );
    if (!d) throw fail(404, "Device not found");
    return d;
  };
  app.get("/api/manager/devices/:id", authenticate, guard, async (req, res) =>
    res.set("Cache-Control", "no-store").json({ device: await load(req) }),
  );
  app.patch(
    "/api/manager/devices/:id",
    authenticate,
    guard,
    async (req, res) => {
      const body = managerPresentation(req.body);
      if (req.user.readonly || req.user.deviceReadonly)
        throw fail(403, "Device editing not permitted");
      let original,
        changed = false;
      const put = (d) =>
        traccar("/api/devices/" + d.id, service(req), {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(d),
        });
      try {
        const result = await transaction(async (conn) => {
          await conn.query("SELECT pg_advisory_xact_lock(74003,$1)", [
            Number(req.params.id),
          ]);
          original = await load(req, conn);
          const attrs = { ...parseAttributes(original.attributes) },
            next = { ...original, attributes: attrs };
          if (body.name !== undefined) next.name = body.name.trim();
          for (const key of [
            "vehicleType",
            "vehicleSize",
            "vehicleColor",
            "notes",
          ])
            if (body[key] !== undefined) attrs[key] = body[key];
          const updated = await put(next);
          changed = true;
          await access.device(req, original.id, conn);
          await writeAuditEvent(
            conn,
            requestAudit(req, "device.edit", {
              tenantId: req.tenantContext.tenantId,
              entityType: "device",
              entityId: original.id,
              entityLabel: next.name,
              before: { name: original.name, attributes: original.attributes },
              after: { name: next.name, attributes: attrs },
              reason: "Edición limitada de Manager",
            }),
          );
          return updated;
        });
        res.json({ device: result });
      } catch (error) {
        if (changed)
          await put(original).catch(() => {
            throw fail(503, "manager_device_rollback_failed");
          });
        throw error;
      }
    },
  );
}
