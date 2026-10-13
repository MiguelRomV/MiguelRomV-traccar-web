import { isIP } from "node:net";
import { createHash } from "node:crypto";
export function registerAccountRoutes(
  app,
  {
    pool,
    authenticate,
    admin,
    traccar,
    id,
    text,
    pageArgs,
    date,
    failure,
    transaction,
    request,
    config,
    rate,
    tenantAccess,
    service,
  },
) {
  const json = (body) => ({
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const getUser = async (req, userId) => {
    if (config.multiTenantEnabled) {
      if (!tenantAccess) throw failure(503, "tenant_policy_unavailable");
      await tenantAccess.member(req, userId);
    }
    const users = await traccar("/api/users", req.auth);
    const u = users.find((v) => v.id === userId);
    if (!u) throw failure(404, "User not found");
    return u;
  };
  const roleFields = (role) => {
    if (!["ADMIN", "MANAGER", "VIEWER"].includes(role))
      throw failure(400, "Invalid role");
    return {
      administrator: config.multiTenantEnabled ? false : role === "ADMIN",
      userLimit: config.multiTenantEnabled
        ? role === "ADMIN"
          ? 50
          : 0
        : role === "MANAGER"
          ? -1
          : 0,
      deviceReadonly: role === "VIEWER",
    };
  };
  const attributesOf = (value) => {
    try {
      return typeof value === "string"
        ? JSON.parse(value || "{}")
        : value || {};
    } catch {
      return {};
    }
  };
  const userScope = async (req, userId, conn) => {
    if (!config.multiTenantEnabled) return null;
    if (!tenantAccess) throw failure(503, "tenant_policy_unavailable");
    return tenantAccess.member(req, userId, conn);
  };
  const protectedUser = async (req, user) => {
    if (user.id === req.user.id || user.attributes?.is_super_admin === true)
      return true;
    if (!config.multiTenantEnabled) return false;
    const scope = await userScope(req, user.id);
    const tenant = (
      await pool.query("SELECT owner_user_id FROM tc_tenants WHERE id=$1", [
        scope.tenantId,
      ])
    ).rows[0];
    return tenant?.owner_user_id === user.id;
  };
  const validPassword = (value) => {
    if (typeof value !== "string" || value.length > 128)
      throw failure(400, "Invalid password");
    const v = value;
    if (v.length < 8 || !/[A-Z]/.test(v) || !/\d/.test(v))
      throw failure(400, "Password requirements not met");
    return v;
  };
  const validPhone = (value) => {
    const phone = text(value ?? "", 16);
    if (phone && !/^\+?[1-9]\d{7,14}$/.test(phone))
      throw failure(
        400,
        "Teléfono inválido. Usa formato internacional, por ejemplo +52 y diez dígitos.",
      );
    return phone;
  };
  const validEmail = async (value, uid = 0) => {
    const email = text(value, 254).toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) throw failure(400, "Email inválido");
    const duplicate = await pool.query(
      "SELECT 1 FROM tc_users WHERE lower(email)=$1 AND id<>$2 LIMIT 1",
      [email, uid],
    );
    if (duplicate.rowCount)
      throw failure(409, "Ya existe un usuario con ese email");
    return email;
  };
  const audit = async (req, limit, offset) => {
    const result = await pool.query(
      "SELECT id,created_at,host(ip) AS ip,user_agent,device_type,success,session_key, count(*) OVER()::int AS total FROM tc_login_audit WHERE user_id=$1 AND created_at>=NOW()-INTERVAL '30 days' ORDER BY created_at DESC LIMIT $2 OFFSET $3",
      [req.user.id, limit, offset],
    );
    return {
      items: result.rows.map(({ session_key, ...row }) => ({
        ...row,
        current: session_key === req.sessionKey,
      })),
      total: result.rows[0]?.total || 0,
    };
  };
  app.use("/api/account", authenticate, async (req, _res, next) => {
    req.sessionKey = createHash("sha256")
      .update(JSON.stringify(req.auth))
      .digest("hex");
    req.sessionRecord = (
      await pool.query(
        "INSERT INTO tc_session_registry(session_key,user_id) VALUES($1,$2) ON CONFLICT(session_key) DO UPDATE SET last_seen=NOW() RETURNING first_seen,last_seen",
        [req.sessionKey, req.user.id],
      )
    ).rows[0];
    next();
  });
  app.get("/api/account", async (req, res) => {
    const address = req.ip?.replace(/^::ffff:/, "");
    const latest = await audit(req, 5, 0);

    res.json({
      user: req.user,
      createdAt: req.user.attributes?.createdAt || null,
      ip: isIP(address) ? address : null,
      agent: String(req.headers["user-agent"] || "").slice(0, 512),
      sessions: latest,
      session: req.sessionRecord,
      globalLogoutAvailable: false,
    });
  });
  app.get("/api/account/sessions", async (req, res) => {
    const { limit, offset } = pageArgs(req.query);
    res.json(await audit(req, limit, offset));
  });
  app.put("/api/account/profile", async (req, res) => {
    const name = text(req.body.name, 128);
    if (!name) throw failure(400, "Name required");
    const user = await traccar(
      "/api/users/" + req.user.id,
      req.auth,
      json({
        ...req.user,
        name,
        ...(req.body.phone === undefined
          ? {}
          : { phone: validPhone(req.body.phone) }),
      }),
    );
    res.json(user);
  });
  app.post("/api/account/password", async (req, res) => {
    rate(req, "password:" + req.user.id, 5, 60000);
    const password = validPassword(req.body.password);
    const current = req.body.currentPassword;
    if (typeof current !== "string" || current.length > 128 || !current)
      throw failure(400, "Current password required");
    const verified = await request(config.traccarUrl + "/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ email: req.user.email, password: current }),
      signal: AbortSignal.timeout(10000),
    });
    if (!verified.ok)
      throw failure(400, "Current password could not be verified");
    const verifiedUser = await verified.json();
    if (verifiedUser.id !== req.user.id)
      throw failure(400, "Current password could not be verified");
    await traccar(
      "/api/users/" + req.user.id,
      req.auth,
      json({
        ...req.user,
        password,
        ...(config.multiTenantEnabled
          ? {
              attributes: {
                ...req.user.attributes,
                force_password_change: false,
              },
            }
          : {}),
      }),
    );
    res.json({ ok: true });
  });
  app.post("/api/account/revoke-other-sessions", (_req, res) =>
    res.status(501).json({
      error:
        "Global session revocation requires a gateway covering REST and WebSocket; not available in this version.",
    }),
  );
  app.all(
    ["/api/geofences", "/api/geofences/:id"],
    authenticate,
    async (req, res) => {
      if (req.params.id) id(req.params.id);
      if (req.method !== "GET" && !req.user.administrator) {
        const policy = (
          await pool.query(
            "SELECT can_geofence FROM tc_user_access_policy WHERE user_id=$1",
            [req.user.id],
          )
        ).rows[0];
        if (req.user.readonly || policy?.can_geofence === false)
          throw failure(403, "Geofence editing not permitted");
      }
      if (!["GET", "POST", "PUT", "DELETE"].includes(req.method))
        throw failure(405, "Method not permitted");
      const result = await traccar(req.originalUrl, req.auth, {
        method: req.method,
        ...(req.method === "GET"
          ? {}
          : {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(req.body),
            }),
      });
      if (result === null) return res.status(204).end();
      res.json(result);
    },
  );
  app.use("/api/admin/users", authenticate, admin);
  app.get("/api/admin/users", async (req, res) => {
    const { limit, offset } = pageArgs(req.query);
    const search = String(req.query.search || "")
      .slice(0, 128)
      .toLowerCase();
    const filter = String(req.query.status || "");
    let users = await traccar("/api/users", req.auth);
    if (config.multiTenantEnabled)
      users = await tenantAccess.filterUsers(req, users);
    const subs = (
      await pool.query(
        "SELECT user_id,due_date,status,suspended,plan_id FROM tc_billing_subscriptions",
      )
    ).rows;
    const counts = (
      await pool.query(
        "SELECT userid AS user_id,count(*)::int AS count FROM tc_user_device GROUP BY userid",
      )
    ).rows;
    const mobiles = config.multiTenantEnabled
      ? (
          await pool.query(
            "SELECT a.user_id,d.id AS device_id,d.uniqueid FROM tc_app_device_registrations a JOIN tc_devices d ON d.id=a.device_id WHERE COALESCE(NULLIF(d.attributes,''),'{}')::jsonb->>'mobileDevice'='true' AND a.user_id=ANY($1::int[])",
            [users.map((user) => user.id)],
          )
        ).rows
      : [];
    const mobileDevices = new Map(
      mobiles.map((mobile) => [
        mobile.user_id,
        { id: mobile.device_id, uniqueId: mobile.uniqueid },
      ]),
    );
    const today = new Date().toISOString().slice(0, 10),
      soon = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const list = users
      .map((u) => ({
        ...u,
        password: undefined,
        totpKey: undefined,
        subscription: subs.find((s) => s.user_id === u.id),
        vehicleCount: counts.find((c) => c.user_id === u.id)?.count || 0,
        ...(config.multiTenantEnabled
          ? {
              mobileDevice: mobileDevices.get(u.id) || null,
            }
          : {}),
      }))
      .filter(
        (u) =>
          !u.attributes?.vigilatehDeleted &&
          [u.name, u.email].some((v) =>
            String(v || "")
              .toLowerCase()
              .includes(search),
          ),
      )
      .map((u) => ({
        ...u,
        state: u.disabled
          ? "suspended"
          : u.expirationTime && u.expirationTime.slice(0, 10) < today
            ? "overdue"
            : u.expirationTime && u.expirationTime.slice(0, 10) <= soon
              ? "upcoming"
              : "active",
      }))
      .filter((u) => !filter || u.state === filter);
    res.json({ items: list.slice(offset, offset + limit), total: list.length });
  });
  app.post("/api/admin/users", async (req, res) => {
    const name = text(req.body.name, 128),
      email = await validEmail(req.body.email),
      phone = validPhone(req.body.phone),
      password = validPassword(req.body.password);
    if (!name || !/^\S+@\S+\.\S+$/.test(email))
      throw failure(400, "Invalid name/email");
    const role = text(req.body.role, 16),
      fields = roleFields(role);
    if (config.multiTenantEnabled) {
      if (!tenantAccess || !service)
        throw failure(503, "tenant_policy_unavailable");
      const tenantId = tenantAccess.resolveTenantId(req);
      let created;
      try {
        const user = await transaction(async (conn) => {
          const tenant = await tenantAccess.quota(req, tenantId, "users", conn);
          const auth = service(req);
          const value = await traccar("/api/users", auth, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name,
              email,
              phone,
              password,
              ...fields,
              limitCommands: true,
              disabled: true,
              disableReports: true,
              attributes: {
                role,
                tenant_role: role,
                tenant_id: tenantId,
                createdAt: new Date().toISOString(),
                vigilatehProvisioning: true,
              },
            }),
          });
          created = id(value.id);
          await conn.query(
            "INSERT INTO tc_tenant_members(tenant_id,user_id,role) VALUES($1,$2,$3)",
            [tenantId, created, role],
          );
          if (tenant.owner_user_id && tenant.owner_user_id !== created)
            await traccar("/api/permissions", auth, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                userId: tenant.owner_user_id,
                managedUserId: created,
              }),
            });
          if (role === "ADMIN" && tenant.root_group_id)
            await traccar("/api/permissions", auth, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                userId: created,
                groupId: tenant.root_group_id,
              }),
            });
          return value;
        });
        return res
          .status(201)
          .json({ ...user, password: undefined, totpKey: undefined });
      } catch (error) {
        if (created)
          await traccar("/api/users/" + created, service(req), {
            method: "DELETE",
          }).catch(() =>
            config.onServiceWarning?.(
              "Tenant user provisioning cleanup requires attention.",
            ),
          );
        throw error;
      }
    }
    const user = await traccar("/api/users", req.auth, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        email,
        phone,
        password,
        ...fields,
        limitCommands: true,
        disabled: true,
        disableReports: true,
        attributes: {
          role,
          createdAt: new Date().toISOString(),
          vigilatehProvisioning: true,
        },
      }),
    });
    const secured = await traccar(
      "/api/users/" + user.id,
      req.auth,
      json({ ...user, disabled: true }),
    );
    res
      .status(201)
      .json({ ...secured, password: undefined, totpKey: undefined });
  });
  app.put("/api/admin/users/:id", async (req, res) => {
    const uid = id(req.params.id),
      user = await getUser(req, uid);
    const name =
        req.body.name === undefined ? user.name : text(req.body.name, 128),
      role =
        req.body.role ||
        (user.administrator
          ? "ADMIN"
          : user.attributes?.tenant_role || user.attributes?.role || "VIEWER");
    if (!name) throw failure(400, "Name required");
    const email =
      req.body.email === undefined
        ? user.email
        : await validEmail(req.body.email, uid);
    const phone =
      req.body.phone === undefined ? user.phone : validPhone(req.body.phone);
    const password =
      req.body.password === undefined
        ? undefined
        : validPassword(req.body.password);
    if (uid === req.user.id && role !== "ADMIN")
      throw failure(400, "Cannot remove own administrator role");
    if (
      config.multiTenantEnabled &&
      role !== "ADMIN" &&
      (await protectedUser(req, user))
    )
      throw failure(400, "Cannot remove protected administrator role");
    const expirationTime =
      req.body.expirationDate === null
        ? null
        : req.body.expirationDate
          ? date(req.body.expirationDate) + "T23:59:59Z"
          : user.expirationTime;
    const scope = await userScope(req, uid);
    const fields = roleFields(role);
    if (config.multiTenantEnabled && user.attributes?.is_super_admin === true) {
      fields.administrator = user.administrator;
      fields.userLimit = user.userLimit;
      fields.deviceReadonly = user.deviceReadonly;
    }
    const update = () =>
      traccar(
        "/api/users/" + uid,
        req.auth,
        json({
          ...user,
          name,
          email,
          phone,
          ...(password === undefined ? {} : { password }),
          ...fields,
          expirationTime,
          attributes: {
            ...user.attributes,
            role,
            ...(scope ? { tenant_id: scope.tenantId, tenant_role: role } : {}),
          },
        }),
      );
    let updated;
    let groupPermissionChanged = false;
    if (scope) {
      try {
        await transaction(async (conn) => {
          await userScope(req, uid, conn);
          await conn.query(
            "UPDATE tc_tenant_members SET role=$3 WHERE tenant_id=$1 AND user_id=$2",
            [scope.tenantId, uid, role],
          );
          updated = await update();
          if (
            scope.rootGroupId &&
            scope.role !== role &&
            (scope.role === "ADMIN" || role === "ADMIN")
          ) {
            if (!service) throw failure(503, "tenant_policy_unavailable");
            await traccar("/api/permissions", service(req), {
              method: role === "ADMIN" ? "POST" : "DELETE",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ userId: uid, groupId: scope.rootGroupId }),
            });
            groupPermissionChanged = true;
          }
        });
      } catch (error) {
        if (updated)
          await traccar(
            "/api/users/" + uid,
            service ? service(req) : req.auth,
            json(user),
          ).catch(() =>
            config.onServiceWarning?.(
              "Tenant user role rollback requires attention.",
            ),
          );
        if (groupPermissionChanged)
          await traccar("/api/permissions", service(req), {
            method: scope.role === "ADMIN" ? "POST" : "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userId: uid, groupId: scope.rootGroupId }),
          }).catch(() =>
            config.onServiceWarning?.(
              "Tenant group permission rollback requires attention.",
            ),
          );
        throw error;
      }
    } else updated = await update();
    res.json({ ...updated, password: undefined, totpKey: undefined });
  });
  app.get("/api/admin/users/:id/permissions", async (req, res) => {
    const uid = id(req.params.id);
    const user = await getUser(req, uid);
    const devices = await traccar("/api/devices?userId=" + uid, req.auth);
    if (config.multiTenantEnabled) {
      const scope = await userScope(req, uid);
      for (const device of devices) {
        const row = await tenantAccess.device(req, device.id);
        if (Number(attributesOf(row.attributes).tenant_id) !== scope.tenantId)
          throw failure(403, "Device access denied");
      }
    }
    const access = (
      await pool.query(
        "SELECT device_id,can_command FROM tc_user_device_access WHERE user_id=$1",
        [uid],
      )
    ).rows;
    res.json({
      devices: devices.map((d) => ({
        id: d.id,
        canCommand:
          access.find((a) => a.device_id === d.id)?.can_command || false,
      })),
      global: {
        commands: !user.limitCommands,
        reports: !user.disableReports,
        geofences: user.attributes?.vigilatehGeofenceEdit ?? !user.readonly,
        export: user.attributes?.allowExport !== false,
      },
    });
  });
  app.post("/api/admin/users/:id/permissions", async (req, res) => {
    const uid = id(req.params.id),
      user = await getUser(req, uid);
    if (!Array.isArray(req.body.devices) || req.body.devices.length > 1000)
      throw failure(400, "Invalid device list");
    const permitted = await traccar("/api/devices", req.auth);
    const ids = new Set(),
      assigned = req.body.devices.map((d) => {
        const deviceId = id(d.id);
        if (ids.has(deviceId) || !permitted.some((p) => p.id === deviceId))
          throw failure(400, "Invalid device assignment");
        ids.add(deviceId);
        return { id: deviceId, canCommand: d.canCommand === true };
      });
    if (config.multiTenantEnabled) {
      const scope = await userScope(req, uid);
      for (const device of assigned) {
        const row = await tenantAccess.device(req, device.id);
        if (Number(attributesOf(row.attributes).tenant_id) !== scope.tenantId)
          throw failure(403, "Device access denied");
      }
    }
    const current = await traccar("/api/devices?userId=" + uid, req.auth);
    const linked = [],
      unlinked = [];
    try {
      for (const d of assigned)
        if (!current.some((c) => c.id === d.id)) {
          await traccar("/api/permissions", req.auth, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userId: uid, deviceId: d.id }),
          });
          linked.push(d.id);
        }
      for (const d of current)
        if (!ids.has(d.id)) {
          await traccar("/api/permissions", req.auth, {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userId: uid, deviceId: d.id }),
          });
          unlinked.push(d.id);
        }
      const global = req.body.global || {};
      await traccar(
        "/api/users/" + uid,
        req.auth,
        json({
          ...user,
          limitCommands: global.commands !== true,
          disableReports: global.reports !== true,
          readonly: false,
          attributes: {
            ...user.attributes,
            vigilatehGeofenceEdit: global.geofences === true,
            allowExport: global.export === true,
            vigilatehScopedCommands: true,
          },
        }),
      );
      await transaction(async (c) => {
        await c.query(
          "INSERT INTO tc_user_access_policy(user_id,can_command,can_geofence,can_export) VALUES($1,$2,$3,$4) ON CONFLICT(user_id) DO UPDATE SET can_command=$2,can_geofence=$3,can_export=$4",
          [
            uid,
            req.body.global?.commands === true,
            req.body.global?.geofences === true,
            req.body.global?.export === true,
          ],
        );
        await c.query("DELETE FROM tc_user_device_access WHERE user_id=$1", [
          uid,
        ]);
        for (const d of assigned)
          await c.query(
            "INSERT INTO tc_user_device_access(user_id,device_id,can_command) VALUES($1,$2,$3)",
            [uid, d.id, d.canCommand],
          );
      });
    } catch (e) {
      for (const deviceId of linked)
        await traccar("/api/permissions", req.auth, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: uid, deviceId }),
        }).catch(() => {});
      for (const deviceId of unlinked)
        await traccar("/api/permissions", req.auth, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: uid, deviceId }),
        }).catch(() => {});
      throw e;
    }
    res.json({ ok: true });
  });
  app.post("/api/admin/users/:id/subscription", async (req, res) => {
    const uid = id(req.params.id),
      user = await getUser(req, uid),
      planId = id(req.body.planId);
    const plan = (
      await pool.query(
        "SELECT id FROM tc_billing_plans WHERE id=$1 AND active",
        [planId],
      )
    ).rows[0];
    if (!plan) throw failure(400, "Invalid plan");
    const due =
        req.body.expirationDate === null ? null : date(req.body.expirationDate),
      notes = text(req.body.notes || "", 2000);
    await transaction(async (c) => {
      await c.query(
        "INSERT INTO tc_billing_subscriptions(user_id,plan_id,due_date,status,notes) VALUES($1,$2,$3,'active',$4) ON CONFLICT(user_id) DO UPDATE SET plan_id=$2,due_date=$3,status='active',notes=$4,updated_at=NOW()",
        [uid, planId, due, notes],
      );
      await traccar(
        "/api/users/" + uid,
        req.auth,
        json({
          ...user,
          disabled: user.attributes?.vigilatehProvisioning
            ? false
            : user.disabled,
          expirationTime: due ? due + "T23:59:59Z" : null,
          attributes: { ...user.attributes, vigilatehProvisioning: false },
        }),
      );
    });
    res.json({ ok: true });
  });
  app.post("/api/admin/users/:id/extend", async (req, res) => {
    const uid = id(req.params.id),
      user = await getUser(req, uid),
      days = id(req.body.days);
    if (days > 3650) throw failure(400, "Too many days");
    const expirationTime = new Date(
      Math.max(Date.now(), Date.parse(user.expirationTime) || 0) +
        days * 86400000,
    ).toISOString();
    await transaction(async (c) => {
      await traccar(
        "/api/users/" + uid,
        req.auth,
        json({ ...user, expirationTime }),
      );
      await c.query(
        "UPDATE tc_billing_subscriptions SET due_date=$2,updated_at=NOW() WHERE user_id=$1",
        [uid, expirationTime.slice(0, 10)],
      );
    });
    res.json({ ok: true, expirationTime });
  });
  app.post("/api/admin/users/:id/suspend", async (req, res) => {
    const uid = id(req.params.id),
      user = await getUser(req, uid);
    if (uid === req.user.id)
      throw failure(400, "Cannot suspend current account");
    const disabled = req.body.disabled !== false;
    if (
      disabled &&
      config.multiTenantEnabled &&
      (await protectedUser(req, user))
    )
      throw failure(400, "Cannot suspend protected administrator");
    await traccar("/api/users/" + uid, req.auth, json({ ...user, disabled }));
    await pool.query(
      "UPDATE tc_billing_subscriptions SET suspended=$2,status=$3,updated_at=NOW() WHERE user_id=$1",
      [uid, disabled, disabled ? "suspended" : "active"],
    );
    res.json({ ok: true });
  });
  app.delete("/api/admin/users/:id", async (req, res) => {
    const uid = id(req.params.id),
      user = await getUser(req, uid);
    if (uid === req.user.id)
      throw failure(400, "Cannot delete current account");
    if (config.multiTenantEnabled && (await protectedUser(req, user)))
      throw failure(400, "Cannot delete protected administrator");
    await traccar(
      "/api/users/" + uid,
      req.auth,
      json({
        ...user,
        disabled: true,
        attributes: { ...user.attributes, vigilatehDeleted: true },
      }),
    );
    await pool.query(
      "UPDATE tc_billing_subscriptions SET suspended=true,status='cancelled',updated_at=NOW() WHERE user_id=$1",
      [uid],
    );
    res.json({ ok: true });
  });
}
