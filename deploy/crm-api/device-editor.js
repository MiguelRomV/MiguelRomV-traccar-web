import { parseAttributes, tenantFailure as fail } from "./tenant.js";
import { writeAuditEvent, requestAudit } from "./audit-writer.js";
const positive = (v) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < 1) throw fail(400, "invalid_id");
  return n;
};
const string = (v, max, required = false) => {
  if (typeof v !== "string" || v.length > max || (required && !v.trim()))
    throw fail(400, "invalid_device_fields");
  return v.trim();
};
const json = (method, body) => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const types = [
  "sedan",
  "pickup",
  "moto-sport",
  "moto-box",
  "truck-box",
  "truck-dump",
  "bus",
  "truck-trailer",
  "crane",
  "excavator",
  "bulldozer",
  "grader",
  "mining-truck",
];
const colors = [
  "#0A76C4",
  "#E53935",
  "#43A047",
  "#FB8C00",
  "#546E7A",
  "#212121",
  "#ECEFF1",
];
export function registerDeviceEditor(
  app,
  { pool, access, authenticate, traccar, service, transaction },
) {
  const load = async (req, conn = pool) => {
    const did = positive(req.params.id),
      d = await access.device(req, did, conn),
      tid = Number(
        parseAttributes(d.attributes).tenant_id ||
          parseAttributes(d.attributes).tenantId,
      );
    if (!tid) throw fail(400, "assign_company_first");
    const device = (await traccar("/api/devices?id=" + did, service(req))).find(
      (d) => d.id === did,
    );
    if (!device) throw fail(404, "Device not found");
    const linked = (
      await conn.query(
        "SELECT u.id FROM tc_user_device p JOIN tc_users u ON u.id=p.userid JOIN tc_tenant_members m ON m.user_id=u.id WHERE p.deviceid=$1 AND m.tenant_id=$2 AND m.role IN ('VIEWER','MANAGER') AND NOT u.disabled ORDER BY u.id",
        [did, tid],
      )
    ).rows.map((u) => u.id);
    return {
      device,
      tid,
      did,
      assignedClientId: linked.includes(
        Number(device.attributes?.assignedClientId),
      )
        ? Number(device.attributes.assignedClientId)
        : linked[0] || null,
    };
  };
  app.get(
    "/api/admin/devices/:id",
    authenticate,
    access.requireTenantAdmin,
    async (req, res) =>
      res.set("Cache-Control", "no-store").json(await load(req)),
  );
  app.patch(
    "/api/admin/devices/:id",
    authenticate,
    access.requireTenantAdmin,
    async (req, res) => {
      if (req.user.readonly || req.user.deviceReadonly)
        throw fail(403, "Device editing not permitted");
      const body = req.body,
        allowed = new Set([
          "name",
          "uniqueId",
          "phone",
          "model",
          "groupId",
          "assignedClientId",
          "vehicleType",
          "vehicleColor",
          "vehicleSize",
          "notes",
        ]);
      if (!body || Object.keys(body).some((k) => !allowed.has(k)))
        throw fail(400, "invalid_device_fields");
      const did = positive(req.params.id),
        undo = [];
      let updated;
      await writeAuditEvent(
        pool,
        requestAudit(req, "audit.intent", {
          entityType: "device",
          entityId: did,
          after: { action: "device.edit" },
        }),
      );
      try {
        updated = await transaction(async (conn) => {
          if (body.assignedClientId)
            await conn.query("SELECT pg_advisory_xact_lock(74004,$1)", [
              positive(body.assignedClientId),
            ]);
          await conn.query("SELECT pg_advisory_xact_lock(74003,$1)", [did]);
          const current = await load(req, conn),
            { device, tid } = current;
          const tenant = (
            await conn.query(
              "SELECT owner_user_id,root_group_id,status FROM tc_tenants WHERE id=$1 FOR UPDATE",
              [tid],
            )
          ).rows[0];
          if (!tenant || tenant.status !== "active")
            throw fail(403, "tenant_suspended");
          if (body.uniqueId !== undefined && body.uniqueId !== device.uniqueId)
            throw fail(400, "unique_id_immutable");
          const attrs = { ...parseAttributes(device.attributes) },
            next = { ...device, attributes: attrs };
          for (const [key, max] of [
            ["name", 128],
            ["phone", 64],
            ["model", 128],
          ])
            if (body[key] !== undefined)
              next[key] = string(body[key], max, key === "name");
          if (body.notes !== undefined) attrs.notes = string(body.notes, 500);
          if (body.vehicleType !== undefined) {
            if (!types.includes(body.vehicleType))
              throw fail(400, "invalid_vehicle_type");
            attrs.vehicleType = body.vehicleType;
          }
          if (body.vehicleColor !== undefined) {
            if (!colors.includes(body.vehicleColor))
              throw fail(400, "invalid_vehicle_color");
            attrs.vehicleColor = body.vehicleColor;
          }
          if (body.vehicleSize !== undefined) {
            if (![0.5, 0.75, 1, 1.25, 1.5].includes(body.vehicleSize))
              throw fail(400, "invalid_vehicle_size");
            attrs.vehicleSize = body.vehicleSize;
          }
          if (body.groupId !== undefined) {
            const gid = body.groupId === 0 ? 0 : positive(body.groupId);
            if (gid) {
              const g = (
                await conn.query(
                  "SELECT attributes FROM tc_groups WHERE id=$1",
                  [gid],
                )
              ).rows[0];
              if (!g || Number(parseAttributes(g.attributes).tenant_id) !== tid)
                throw fail(403, "group_outside_tenant");
            }
            next.groupId = gid;
          }
          let assigned = current.assignedClientId;
          if (Object.hasOwn(body, "assignedClientId")) {
            assigned =
              body.assignedClientId === null || body.assignedClientId === ""
                ? null
                : positive(body.assignedClientId);
            if (assigned) {
              const m = await access.member(req, assigned, conn);
              if (m.tenantId !== tid || !["VIEWER", "MANAGER"].includes(m.role))
                throw fail(403, "client_outside_tenant");
              if (
                !(
                  await conn.query(
                    "SELECT 1 FROM tc_users WHERE id=$1 AND NOT disabled",
                    [assigned],
                  )
                ).rowCount
              )
                throw fail(400, "assigned_user_unavailable");
            }
            attrs.assignedClientId = assigned;
          }
          // Do not hold tc_devices row locks: Traccar writes through its own DB connection.
          const result = await traccar(
            "/api/devices/" + did,
            service(req),
            json("PUT", next),
          );
          undo.push(() =>
            traccar("/api/devices/" + did, service(req), json("PUT", device)),
          );
          if (
            Object.hasOwn(body, "assignedClientId") &&
            assigned !== current.assignedClientId
          ) {
            const old = (
              await conn.query(
                "SELECT userid FROM tc_user_device WHERE deviceid=$1 AND userid<>$2",
                [did, tenant.owner_user_id],
              )
            ).rows;
            for (const p of old) {
              await traccar(
                "/api/permissions",
                service(req),
                json("DELETE", { userId: p.userid, deviceId: did }),
              );
              undo.push(() =>
                traccar(
                  "/api/permissions",
                  service(req),
                  json("POST", { userId: p.userid, deviceId: did }),
                ),
              );
            }
            if (assigned) {
              await traccar(
                "/api/permissions",
                service(req),
                json("POST", { userId: assigned, deviceId: did }),
              );
              undo.push(() =>
                traccar(
                  "/api/permissions",
                  service(req),
                  json("DELETE", { userId: assigned, deviceId: did }),
                ),
              );
            }
            await conn.query(
              "UPDATE tc_mirror_tokens SET revoked=true,revoked_at=NOW(),updated_at=NOW() WHERE NOT revoked AND id IN(SELECT token_id FROM tc_mirror_devices WHERE device_id=$1)",
              [did],
            );
          }
          await writeAuditEvent(
            conn,
            requestAudit(req, "device.edit", {
              tenantId: tid,
              entityType: "device",
              entityId: did,
              entityLabel: next.name,
              before: device,
              after: next,
            }),
          );
          return result;
        });
        undo.length = 0;
        res.json({ device: updated });
      } catch (error) {
        let failed = false;
        for (const restore of undo.reverse())
          await restore().catch(() => {
            failed = true;
          });
        if (failed) throw fail(503, "device_edit_rollback_failed");
        throw error;
      }
    },
  );
}

export { types as vehicleEditorTypes, colors as vehicleEditorColors };
