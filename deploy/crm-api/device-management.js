import { parseAttributes, tenantFailure as failure } from "./tenant.js";
import { sendMobileDeviceLifecyclePush } from "./mobile-app.js";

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
const sizes = [0.5, 0.75, 1, 1.25, 1.5];
const number = (value) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw failure(400, "invalid_id");
  return id;
};
const text = (value, max, required = false) => {
  if (value === undefined || value === null) value = "";
  if (
    typeof value !== "string" ||
    value.length > max ||
    (required && !value.trim())
  )
    throw failure(400, "invalid_device_fields");
  return value.trim();
};
const unique = (value) => {
  if (
    typeof value !== "string" ||
    !(/^[a-zA-Z0-9]{8,20}$/.test(value) || /^android-[a-f0-9]{16}$/.test(value))
  )
    throw failure(400, "invalid_unique_id");
  return value;
};

export function registerDeviceManagementRoutes(
  app,
  { pool, access, authenticate, traccar, service, transaction, config },
) {
  const authorize = (req, _res, next) =>
    next(
      req.tenantContext?.isSuperAdmin ||
        ["ADMIN", "MANAGER"].includes(req.tenantContext?.role)
        ? undefined
        : failure(403, "device_creation_forbidden"),
    );
  const manager = (req) =>
    !req.tenantContext.isSuperAdmin && req.tenantContext.role === "MANAGER";
  const managed = async (req, uid, conn = pool) => {
    if (
      manager(req) &&
      uid !== req.user.id &&
      !(
        await conn.query(
          "SELECT 1 FROM tc_user_user WHERE userid=$1 AND manageduserid=$2",
          [req.user.id, uid],
        )
      ).rowCount
    )
      throw failure(403, "user_outside_manager_scope");
  };
  const scope = async (req, body, conn = pool) => {
    const assigned = body.assignedUserId ? number(body.assignedUserId) : null;
    if (assigned) await managed(req, assigned, conn);
    const membership = assigned
      ? await access.member(req, assigned, conn)
      : null;
    const tid = req.tenantContext.isSuperAdmin
      ? number(
          body.tenantId || membership?.tenantId || req.tenantContext.tenantId,
        )
      : access.resolveTenantId(req);
    if (
      (body.tenantId && number(body.tenantId) !== tid) ||
      (membership && membership.tenantId !== tid)
    )
      throw failure(403, "tenant_access_denied");
    return { tid, assigned };
  };
  app.use("/api/admin/devices", authenticate, (req, res, next) =>
    req.method === "DELETE" ? next() : authorize(req, res, next),
  );
  app.get("/api/admin/devices/check-uniqueid", async (req, res) => {
    const value = unique(req.query.uniqueId);
    res.set("Cache-Control", "no-store").json({
      exists:
        (
          await pool.query("SELECT 1 FROM tc_devices WHERE uniqueid=$1", [
            value,
          ])
        ).rowCount > 0,
    });
  });
  app.get("/api/admin/devices/options", async (req, res) => {
    const users = (
      await pool.query(
        "SELECT u.id,u.name,u.email,m.tenant_id FROM tc_users u JOIN tc_tenant_members m ON m.user_id=u.id JOIN tc_tenants t ON t.id=m.tenant_id WHERE t.status='active' AND NOT u.disabled AND NOT COALESCE((COALESCE(NULLIF(u.attributes,''),'{}')::jsonb->>'vigilatehDeleted')::boolean,false) ORDER BY u.name",
      )
    ).rows;
    const available = [];
    for (const u of users) {
      if (
        !req.tenantContext.isSuperAdmin &&
        u.tenant_id !== req.tenantContext.tenantId
      )
        continue;
      if (
        manager(req) &&
        u.id !== req.user.id &&
        !(
          await pool.query(
            "SELECT 1 FROM tc_user_user WHERE userid=$1 AND manageduserid=$2",
            [req.user.id, u.id],
          )
        ).rowCount
      )
        continue;
      available.push(u);
    }
    const tenants = (
      await pool.query(
        "SELECT id,name,max_devices FROM tc_tenants WHERE status='active' ORDER BY name",
      )
    ).rows.filter(
      (t) =>
        req.tenantContext.isSuperAdmin || t.id === req.tenantContext.tenantId,
    );
    const ids = tenants.map((t) => String(t.id));
    const groups = (
      await pool.query(
        "SELECT id,name,(COALESCE(NULLIF(attributes,''),'{}')::jsonb->>'tenant_id')::int AS tenant_id FROM tc_groups WHERE COALESCE(NULLIF(attributes,''),'{}')::jsonb->>'tenant_id'=ANY($1::text[]) ORDER BY name",
        [ids],
      )
    ).rows;
    res.set("Cache-Control", "no-store").json({
      users: available,
      groups,
      tenants,
      tenantId: req.tenantContext.tenantId,
    });
  });
  app.get("/api/admin/devices", async (req, res) => {
    const ids = new Set(
      (
        await pool.query(
          "SELECT d.id FROM tc_devices d WHERE ($1::boolean OR COALESCE(NULLIF(d.attributes,''),'{}')::jsonb->>'tenant_id'=$2) AND ($3::boolean OR EXISTS(SELECT 1 FROM tc_user_device p WHERE p.deviceid=d.id AND (p.userid=$4 OR EXISTS(SELECT 1 FROM tc_user_user m WHERE m.userid=$4 AND m.manageduserid=p.userid))))",
          [
            req.tenantContext.isSuperAdmin,
            String(req.tenantContext.tenantId),
            !manager(req),
            req.user.id,
          ],
        )
      ).rows.map((d) => d.id),
    );
    const devices = (
      await traccar("/api/devices?all=true", service(req))
    ).filter((d) => ids.has(d.id));
    res.json({ items: devices, total: devices.length });
  });
  app.post("/api/admin/devices", async (req, res) => {
    let created;
    const body = req.body || {};
    const mobile = body.mobileDevice === true;
    const uid = unique(body.uniqueId);
    if (
      body.mobileDevice !== undefined &&
      typeof body.mobileDevice !== "boolean"
    )
      throw failure(400, "invalid_device_fields");
    if (mobile !== uid.startsWith("android-"))
      throw failure(400, "invalid_mobile_unique_id");
    const category = body.category;
    const color =
      typeof body.color === "string" ? body.color.toUpperCase() : "";
    const iconSize = body.iconSize ?? 1;
    if (
      !types.includes(category) ||
      !colors.includes(color) ||
      !sizes.includes(iconSize)
    )
      throw failure(400, "invalid_device_appearance");
    const deviceName = text(body.name, 60, true),
      phone = text(body.phone, 16),
      model = text(body.model, 128),
      notes = text(body.notes, 500);
    if (phone && !/^\+[1-9]\d{7,14}$/.test(phone))
      throw failure(400, "invalid_phone");
    let target;
    try {
      const device = await transaction(async (conn) => {
        if (body.assignedUserId)
          await conn.query("SELECT pg_advisory_xact_lock(74004,$1)", [
            number(body.assignedUserId),
          ]);
        target = await scope(req, body, conn);
        if (
          target.assigned &&
          !(
            await conn.query(
              "SELECT 1 FROM tc_users WHERE id=$1 AND NOT disabled",
              [target.assigned],
            )
          ).rowCount
        )
          throw failure(400, "assigned_user_unavailable");
        await conn.query("SELECT pg_advisory_xact_lock(74001,hashtext($1))", [
          uid,
        ]);
        if (mobile && target.assigned)
          await conn.query("SELECT pg_advisory_xact_lock(74002,$1)", [
            target.assigned,
          ]);
        const tenant = (
          await conn.query("SELECT * FROM tc_tenants WHERE id=$1 FOR UPDATE", [
            target.tid,
          ])
        ).rows[0];
        if (!tenant || tenant.status !== "active")
          throw failure(403, "tenant_suspended");
        const used = (
          await conn.query(
            "SELECT count(*)::int AS count FROM tc_devices WHERE COALESCE(NULLIF(attributes,''),'{}')::jsonb->>'tenant_id'=$1",
            [String(target.tid)],
          )
        ).rows[0].count;
        if (used >= tenant.max_devices)
          throw Object.assign(failure(400, "quota_devices_exceeded"), {
            used,
            max: tenant.max_devices,
          });
        if (
          (
            await conn.query("SELECT 1 FROM tc_devices WHERE uniqueid=$1", [
              uid,
            ])
          ).rowCount
        )
          throw failure(409, "duplicate_unique_id");
        if (
          mobile &&
          target.assigned &&
          (
            await conn.query(
              "SELECT 1 FROM tc_app_device_registrations a JOIN tc_devices d ON d.id=a.device_id WHERE a.user_id=$1 AND COALESCE(NULLIF(d.attributes,''),'{}')::jsonb->>'mobileDevice'='true'",
              [target.assigned],
            )
          ).rowCount
        )
          throw failure(409, "user_mobile_device_already_registered");
        const groupId = body.groupId
          ? number(body.groupId)
          : tenant.root_group_id;
        if (groupId) {
          const group = (
            await conn.query("SELECT attributes FROM tc_groups WHERE id=$1", [
              groupId,
            ])
          ).rows[0];
          if (
            !group ||
            Number(parseAttributes(group.attributes).tenant_id) !== target.tid
          )
            throw failure(403, "group_outside_tenant");
        }
        const json = (value) => ({
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(value),
        });
        created = await traccar(
          "/api/devices",
          service(req),
          json({
            name: deviceName,
            uniqueId: uid,
            category,
            phone,
            model,
            groupId,
            attributes: {
              vehicleType: category,
              vehicleColor: color,
              vehicleSize: iconSize,
              tenant_id: target.tid,
              tenantId: target.tid,
              mobileDevice: mobile,
              ...(mobile ? { androidDevice: true } : {}),
              notes,
              createdBy: req.user.id,
            },
          }),
        );
        for (const userId of new Set(
          [tenant.owner_user_id, target.assigned].filter(Boolean),
        ))
          await traccar(
            "/api/permissions",
            service(req),
            json({ userId, deviceId: created.id }),
          );
        if (mobile && target.assigned)
          await conn.query(
            "INSERT INTO tc_app_device_registrations(user_id,device_id,unique_id) VALUES($1,$2,$3)",
            [target.assigned, created.id, uid],
          );
        return created;
      });
      created = null; // Committed creation must survive a notification/audit failure.
      if (mobile && target.assigned)
        await sendMobileDeviceLifecyclePush(pool, config, {
          userId: target.assigned,
          type: "device_registered",
          deviceId: device.id,
          androidId: uid.slice(8),
        }).catch(() =>
          config.onServiceWarning?.(
            "Mobile lifecycle notification unavailable; polling remains active.",
          ),
        );
      await access
        .audit(
          {
            ...req,
            tenantContext: { ...req.tenantContext, tenantId: target.tid },
          },
          "device_created",
          { deviceId: device.id, assignedUserId: target.assigned },
        )
        .catch(() =>
          config.onServiceWarning?.("Device creation audit unavailable."),
        );
      res.status(200).json({ device });
    } catch (error) {
      if (created)
        await traccar("/api/devices/" + created.id, service(req), {
          method: "DELETE",
        }).catch(() =>
          config.onServiceWarning?.(
            "Device creation cleanup requires attention.",
          ),
        );
      if (error.message === "quota_devices_exceeded")
        return res
          .status(400)
          .json({ error: error.message, used: error.used, max: error.max });
      if (
        !created &&
        (error.upstreamStatus === 400 || error.upstreamStatus === 409) &&
        (await pool.query("SELECT 1 FROM tc_devices WHERE uniqueid=$1", [uid]))
          .rowCount
      )
        return res.status(409).json({ error: "duplicate_unique_id" });
      throw error;
    }
  });
}
