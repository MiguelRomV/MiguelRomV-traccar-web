import { randomBytes } from "node:crypto";
import { sendMobileDeviceLifecyclePush } from "./mobile-app.js";
import { parseAttributes, tenantFailure as failure } from "./tenant.js";

const safeTenant = ({ evolution_api_key: _secret, ...tenant }) => {
  void _secret;
  return tenant;
};
const integer = (value, fallback) => {
  const n = Number(value ?? fallback);
  if (!Number.isSafeInteger(n) || n < 1 || n > 100000)
    throw failure(400, "Invalid quota/id");
  return n;
};
const name = (value) => {
  if (typeof value !== "string" || !value.trim() || value.length > 160)
    throw failure(400, "Name required");
  return value.trim();
};
const email = (value) => {
  if (
    typeof value !== "string" ||
    value.length > 254 ||
    !/^\S+@\S+\.\S+$/.test(value)
  )
    throw failure(400, "Invalid email");
  return value.trim().toLowerCase();
};
const phone = (value) => {
  if (!value) return null;
  if (typeof value !== "string" || !/^\+?[1-9]\d{7,14}$/.test(value))
    throw failure(400, "Invalid phone");
  return value;
};
export function registerTenantRoutes(
  app,
  {
    pool,
    access,
    authenticate,
    traccar,
    service,
    transaction,
    config,
    invalidateUser,
  },
) {
  const auth = access.requireTenantAdmin;
  const admin = access.requireSuperAdmin;
  const listSql =
    "SELECT t.*,u.name AS owner_name,u.email AS owner_email,(SELECT count(*)::int FROM tc_tenant_members m JOIN tc_users member ON member.id=m.user_id WHERE m.tenant_id=t.id AND NOT COALESCE((COALESCE(NULLIF(member.attributes,''),'{}')::jsonb->>'vigilatehDeleted')::boolean,false)) AS used_users,(SELECT count(*)::int FROM tc_devices d WHERE COALESCE(NULLIF(d.attributes,''),'{}')::jsonb->>'tenant_id'=t.id::text) AS used_devices FROM tc_tenants t LEFT JOIN tc_users u ON u.id=t.owner_user_id";
  const read = async (tid) => {
    const row = (await pool.query(listSql + " WHERE t.id=$1", [tid])).rows[0];
    if (!row) throw failure(404, "tenant_not_found");
    return row;
  };
  const quota = async (tid) => {
    const t = await read(tid);
    return {
      used_users: t.used_users,
      max_users: t.max_users,
      used_devices: t.used_devices,
      max_devices: t.max_devices,
    };
  };
  app.use("/api/super", authenticate, admin);
  app.get("/api/super/dashboard", async (_req, res) => {
    const t = (
      await pool.query(
        "SELECT count(*)::int AS total_tenants,count(*) FILTER(WHERE status='active')::int AS active_tenants,count(*) FILTER(WHERE status='suspended')::int AS suspended_tenants FROM tc_tenants",
      )
    ).rows[0];
    const u = (
      await pool.query(
        "SELECT count(*)::int AS total_users FROM tc_tenant_members m JOIN tc_users u ON u.id=m.user_id WHERE NOT COALESCE((COALESCE(NULLIF(u.attributes,''),'{}')::jsonb->>'vigilatehDeleted')::boolean,false)",
      )
    ).rows[0];
    const d = (
      await pool.query(
        "SELECT count(*)::int AS total_devices FROM tc_devices WHERE COALESCE(NULLIF(attributes,''),'{}')::jsonb ? 'tenant_id'",
      )
    ).rows[0];
    const m = (
      await pool.query(
        "SELECT COALESCE(sum(CASE WHEN p.period='annual' THEN p.price/12 ELSE p.price END) FILTER(WHERE s.status='active' AND NOT s.suspended),0)::numeric(12,2) AS mrr FROM tc_billing_subscriptions s LEFT JOIN tc_billing_plans p ON p.id=s.plan_id",
      )
    ).rows[0];
    res.json({ ...t, ...u, ...d, ...m });
  });
  app.get("/api/super/tenants", async (_req, res) => {
    const rows = (
      await pool.query(listSql + " ORDER BY t.created_at DESC,t.id DESC")
    ).rows;
    res.json({ items: rows.map(safeTenant), total: rows.length });
  });
  app.post("/api/super/tenants", async (req, res) => {
    const company = name(req.body.name),
      ownerEmail = email(req.body.owner_email || req.body.email),
      maxUsers = integer(req.body.max_users, 50),
      maxDevices = integer(req.body.max_devices, 50);
    const contactEmail = req.body.contact_email
        ? email(req.body.contact_email)
        : ownerEmail,
      contactPhone = phone(req.body.contact_phone);
    const ownerName = req.body.owner_name ? name(req.body.owner_name) : company;
    const password = "A7" + randomBytes(12).toString("base64url").slice(0, 10);
    let createdUser, createdGroup;
    let result;
    try {
      result = await transaction(async (conn) => {
        if (
          (
            await conn.query("SELECT 1 FROM tc_users WHERE lower(email)=$1", [
              ownerEmail,
            ])
          ).rowCount
        )
          throw failure(409, "email_already_exists");
        const tenant = (
          await conn.query(
            "INSERT INTO tc_tenants(name,contact_email,contact_phone,max_users,max_devices,license_type) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
            [
              company,
              contactEmail,
              contactPhone,
              maxUsers,
              maxDevices,
              String(req.body.license_type || "standard").slice(0, 64),
            ],
          )
        ).rows[0];
        const attrs = {
          tenant_id: tenant.id,
          tenant_role: "ADMIN",
          role: "ADMIN",
          force_password_change: true,
          createdAt: new Date().toISOString(),
        };
        createdUser = await traccar("/api/users", service(req), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: ownerName,
            email: ownerEmail,
            phone: contactPhone || "",
            password,
            administrator: false,
            userLimit: maxUsers,
            deviceLimit: maxDevices,
            deviceReadonly: false,
            readonly: false,
            disabled: false,
            attributes: attrs,
          }),
        });
        createdGroup = await traccar("/api/groups", service(req), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: company,
            attributes: { tenant_id: tenant.id },
          }),
        });
        await traccar("/api/permissions", service(req), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: createdUser.id,
            groupId: createdGroup.id,
          }),
        });
        await conn.query(
          "UPDATE tc_tenants SET owner_user_id=$2,root_group_id=$3,evolution_instance=$4,evolution_api_key=$5 WHERE id=$1",
          [
            tenant.id,
            createdUser.id,
            createdGroup.id,
            "tenant-" + tenant.id + "-wa",
            randomBytes(24).toString("hex"),
          ],
        );
        await conn.query(
          "INSERT INTO tc_tenant_members(tenant_id,user_id,role) VALUES($1,$2,'ADMIN')",
          [tenant.id, createdUser.id],
        );
        await conn.query(
          "INSERT INTO tc_tenant_billing_settings(tenant_id) VALUES($1)",
          [tenant.id],
        );
        return tenant.id;
      });
    } catch (error) {
      if (createdGroup)
        await traccar("/api/groups/" + createdGroup.id, service(req), {
          method: "DELETE",
        }).catch(() => {});
      if (createdUser)
        await traccar("/api/users/" + createdUser.id, service(req), {
          method: "DELETE",
        }).catch(() => {});
      throw error;
    }
    let invitationSent = false;
    if (config.emailConfigured && config.notifyTransport) {
      try {
        await config.notifyTransport({
          channel: "email",
          tenantId: result,
          client: { email: ownerEmail, tenant_id: result },
          message: `Tu empresa ${company} ya está disponible en VigilaTeh.\nUsuario: ${ownerEmail}\nContraseña temporal: ${password}\n${config.publicOrigin || "https://vigilateh.duckdns.org"}\nCambia la contraseña al iniciar sesión.`,
        });
        invitationSent = true;
      } catch {
        invitationSent = false;
      }
    }
    await access.audit(req, "tenant_invited", {
      tenantId: result,
      invited_at: new Date().toISOString(),
      method: invitationSent ? "smtp" : "manual",
    });
    res
      .status(201)
      .set("Cache-Control", "no-store")
      .json({
        tenant: safeTenant(await read(result)),
        invitation_sent: invitationSent,
        ...(!invitationSent
          ? {
              invitation: {
                method: "manual",
                email: ownerEmail,
                temporaryPassword: password,
              },
            }
          : {}),
      });
  });
  app.get("/api/super/tenants/:id", async (req, res) => {
    const tid = integer(req.params.id);
    const t = await read(tid);
    const users = (
      await pool.query(
        "SELECT u.id,u.name,u.email,u.phone,u.disabled,m.role FROM tc_users u JOIN tc_tenant_members m ON m.user_id=u.id WHERE m.tenant_id=$1 ORDER BY u.name",
        [tid],
      )
    ).rows;
    const devices = (
      await pool.query(
        "SELECT id,name,uniqueid AS \"uniqueId\",category,status FROM tc_devices WHERE COALESCE(NULLIF(attributes,''),'{}')::jsonb->>'tenant_id'=$1 ORDER BY name",
        [String(tid)],
      )
    ).rows;
    const payments = (
      await pool.query(
        "SELECT id,amount,currency,paid_at,method FROM tc_billing_payments WHERE tenant_id=$1 ORDER BY paid_at DESC LIMIT 20",
        [tid],
      )
    ).rows;
    res.json({ tenant: safeTenant(t), users, devices, payments });
  });
  app.patch("/api/super/tenants/:id", async (req, res) => {
    const tid = integer(req.params.id),
      old = await read(tid);
    const maxUsers = integer(req.body.max_users, old.max_users),
      maxDevices = integer(req.body.max_devices, old.max_devices);
    if (maxUsers < old.used_users || maxDevices < old.used_devices)
      throw failure(400, "quota_below_current_usage");
    const row = (
      await pool.query(
        "UPDATE tc_tenants SET name=$2,max_users=$3,max_devices=$4,notes=$5 WHERE id=$1 RETURNING *",
        [
          tid,
          req.body.name === undefined ? old.name : name(req.body.name),
          maxUsers,
          maxDevices,
          req.body.notes === undefined
            ? old.notes
            : String(req.body.notes).slice(0, 4000),
        ],
      )
    ).rows[0];
    const owner = (await traccar("/api/users", service(req))).find(
      (u) => u.id === old.owner_user_id,
    );
    if (owner && !owner.administrator)
      await traccar("/api/users/" + owner.id, service(req), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...owner,
          userLimit: maxUsers,
          deviceLimit: maxDevices,
        }),
      });
    await access.audit(req, "tenant_edited", { tenantId: tid });
    res.json({ tenant: safeTenant(row) });
  });
  const changeStatus = async (req, res, status) => {
    const tid = integer(req.params.id),
      t = await read(tid);
    if (t.owner_user_id === req.user.id)
      throw failure(400, "cannot_suspend_own_tenant");
    if (t.status === "cancelled" && status === "active")
      throw failure(400, "tenant_cancelled");
    await transaction(async (conn) => {
      await conn.query("SELECT id FROM tc_tenants WHERE id=$1 FOR UPDATE", [
        tid,
      ]);
      await conn.query(
        "UPDATE tc_tenants SET status=$2,suspended_at=CASE WHEN $2='active' THEN NULL ELSE NOW() END WHERE id=$1",
        [tid, status],
      );
      const users = (
        await conn.query(
          "SELECT u.id,u.disabled,u.attributes FROM tc_users u JOIN tc_tenant_members m ON m.user_id=u.id WHERE m.tenant_id=$1 FOR UPDATE OF u",
          [tid],
        )
      ).rows;
      for (const u of users) {
        const attrs = parseAttributes(u.attributes);
        if (status === "active") {
          const disabled = attrs.tenant_disabled_before === true;
          delete attrs.tenant_disabled_before;
          attrs.tenant_suspended = false;
          await conn.query(
            "UPDATE tc_users SET disabled=$2,attributes=$3 WHERE id=$1",
            [u.id, disabled, JSON.stringify(attrs)],
          );
        } else {
          if (attrs.tenant_suspended !== true)
            attrs.tenant_disabled_before = u.disabled === true;
          attrs.tenant_suspended = true;
          await conn.query(
            "UPDATE tc_users SET disabled=true,attributes=$2 WHERE id=$1",
            [u.id, JSON.stringify(attrs)],
          );
        }
        invalidateUser?.(u.id);
      }
    });
    await access.audit(req, "tenant_" + status, { tenantId: tid });
    res.json({ tenant: safeTenant(await read(tid)) });
  };
  app.post("/api/super/tenants/:id/suspend", (req, res) =>
    changeStatus(req, res, "suspended"),
  );
  app.post("/api/super/tenants/:id/resume", (req, res) =>
    changeStatus(req, res, "active"),
  );
  app.delete("/api/super/tenants/:id", (req, res) =>
    changeStatus(req, res, "cancelled"),
  );
  app.use("/api/admin/tenant", authenticate, (req, res, next) =>
    req.method === "GET" &&
    req.path === "/quota" &&
    req.tenantContext?.role === "MANAGER"
      ? next()
      : auth(req, res, next),
  );
  app.get("/api/admin/tenant/me", async (req, res) => {
    const tid = access.resolveTenantId(req);
    res.json({ tenant: safeTenant(await read(tid)), quota: await quota(tid) });
  });
  app.patch("/api/admin/tenant/me", async (req, res) => {
    const tid = access.resolveTenantId(req),
      old = await read(tid);
    const row = (
      await pool.query(
        "UPDATE tc_tenants SET name=$2,contact_email=$3,contact_phone=$4 WHERE id=$1 RETURNING *",
        [
          tid,
          req.body.name === undefined ? old.name : name(req.body.name),
          req.body.contact_email === undefined
            ? old.contact_email
            : email(req.body.contact_email),
          req.body.contact_phone === undefined
            ? old.contact_phone
            : phone(req.body.contact_phone),
        ],
      )
    ).rows[0];
    res.json({ tenant: safeTenant(row) });
  });
  app.get("/api/admin/tenant/quota", async (req, res) =>
    res.json(
      await quota(
        req.tenantContext.isSuperAdmin && req.query.tenantId
          ? integer(req.query.tenantId)
          : access.resolveTenantId(req),
      ),
    ),
  );
  app.all(
    ["/api/admin/tenant/users", "/api/admin/tenant/users/:id"],
    (req, _res, next) => {
      req.url =
        "/api/admin/users" +
        (req.params.id ? "/" + req.params.id : "") +
        (req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "");
      next();
    },
  );
  app.delete("/api/admin/devices/:id", authenticate, auth, async (req, res) => {
    const did = integer(req.params.id),
      device = await access.device(req, did),
      attrs = parseAttributes(device.attributes);
    const recipients =
      attrs.mobileDevice === true
        ? (
            await pool.query(
              "SELECT user_id,unique_id FROM tc_app_device_registrations WHERE device_id=$1",
              [did],
            )
          ).rows
        : [];
    await traccar("/api/devices/" + did, service(req), { method: "DELETE" });
    const pushed = await Promise.allSettled(
      recipients.map((u) =>
        sendMobileDeviceLifecyclePush(pool, config, {
          userId: u.user_id,
          type: "device_deleted",
          deviceId: did,
          androidId: u.unique_id.replace(/^android-/, ""),
        }),
      ),
    );
    await access.audit(req, "device_deleted", {
      tenantId: Number(attrs.tenant_id) || req.tenantContext.tenantId,
      deviceId: did,
    });
    res.json({
      deleted: true,
      pushDelivered: pushed.filter((p) => p.status === "fulfilled").length,
    });
  });
}
