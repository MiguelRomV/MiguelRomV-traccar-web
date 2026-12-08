import { serviceState } from "./service-policy.js";
import { AsyncLocalStorage } from "node:async_hooks";
import { writeAuditEvent, requestAudit } from "./audit-writer.js";

export const tenantFailure = (status, message) =>
  Object.assign(new Error(message), { status });
export const parseAttributes = (value) => {
  try {
    return typeof value === "string" ? JSON.parse(value || "{}") : value || {};
  } catch {
    return {};
  }
};
export function createTenantAccess(rawPool) {
  const storage = new AsyncLocalStorage();
  const current = () => storage.getStore();
  const settings = async (conn, context = current()) => {
    await conn.query(
      "SELECT set_config('app.tenant_id',$1,true),set_config('app.is_super_admin',$2,true)",
      [String(context?.tenantId || ""), String(context?.isSuperAdmin === true)],
    );
  };
  const scopedPool = {
    async query(sql, params) {
      const conn = await rawPool.connect();
      try {
        await conn.query("BEGIN");
        await settings(conn);
        const value = await conn.query(sql, params);
        await conn.query("COMMIT");
        return value;
      } catch (error) {
        await conn.query("ROLLBACK");
        throw error;
      } finally {
        conn.release();
      }
    },
    async connect(contextOverride) {
      const conn = await rawPool.connect(),
        context = contextOverride || current();
      return {
        async query(sql, params) {
          const value = await conn.query(sql, params);
          if (/^\s*BEGIN\b/i.test(String(sql))) await settings(conn, context);
          return value;
        },
        release: () => conn.release(),
      };
    },
  };
  const resolve = async (user) => {
    const result = await rawPool.query(
      "SELECT u.id,u.disabled,u.attributes,u.expirationtime,m.tenant_id,m.role,t.status AS tenant_status,t.root_group_id,t.owner_user_id,t.max_users,t.max_devices,t.name FROM tc_users u LEFT JOIN tc_tenant_members m ON m.user_id=u.id LEFT JOIN tc_tenants t ON t.id=m.tenant_id WHERE u.id=$1",
      [user.id],
    );
    const row = result.rows[0];
    if (!row) throw tenantFailure(401, "no_session");
    const attrs = parseAttributes(row.attributes),
      isSuperAdmin = attrs.is_super_admin === true;
    if (
      !isSuperAdmin &&
      (attrs.tenant_suspended === true ||
        (row.tenant_status && row.tenant_status !== "active"))
    )
      throw tenantFailure(403, "tenant_suspended");
    if (row.disabled) throw tenantFailure(401, "no_session");
    if (!isSuperAdmin && !row.tenant_id)
      throw tenantFailure(403, "tenant_membership_required");
    user.attributes = {
      ...user.attributes,
      ...attrs,
      audit_support: attrs.audit_support === true,
      ...(row.tenant_id
        ? { tenant_id: row.tenant_id, tenant_role: row.role }
        : {}),
    };
    return {
      isSuperAdmin,
      suspended: serviceState(row).suspended,
      auditSupport: attrs.audit_support === true,
      passwordChangeRequired: attrs.force_password_change === true,
      tenantId: row.tenant_id,
      role: row.role,
      tenant: row.tenant_id
        ? {
            id: row.tenant_id,
            name: row.name,
            status: row.tenant_status,
            root_group_id: row.root_group_id,
            owner_user_id: row.owner_user_id,
            max_users: row.max_users,
            max_devices: row.max_devices,
          }
        : null,
    };
  };
  const requireSuperAdmin = (req, _res, next) =>
    next(
      req.tenantContext?.isSuperAdmin
        ? undefined
        : tenantFailure(403, "super_admin required"),
    );
  const requireTenantAdmin = (req, _res, next) =>
    next(
      req.tenantContext?.isSuperAdmin || req.tenantContext?.role === "ADMIN"
        ? undefined
        : tenantFailure(403, "admin required"),
    );
  const requireManagerOrAdmin = (req, _res, next) =>
    next(
      req.tenantContext?.isSuperAdmin ||
        ["ADMIN", "MANAGER"].includes(req.tenantContext?.role)
        ? undefined
        : tenantFailure(403, "manager_or_admin_required"),
    );
  const assignedDeviceIds = async (req, conn = rawPool) =>
    (
      await conn.query(
        `WITH RECURSIVE permitted AS(SELECT g.id FROM tc_groups g JOIN tc_user_group ug ON ug.groupid=g.id WHERE ug.userid=$1 UNION SELECT g.id FROM tc_groups g JOIN permitted p ON g.groupid=p.id) SELECT d.id FROM tc_devices d WHERE COALESCE(NULLIF(d.attributes,''),'{}')::jsonb->>'tenant_id'=$2 AND (EXISTS(SELECT 1 FROM tc_user_device ud WHERE ud.userid=$1 AND ud.deviceid=d.id) OR d.groupid IN(SELECT id FROM permitted)) ORDER BY d.id`,
        [req.user.id, String(req.tenantContext.tenantId)],
      )
    ).rows.map((d) => d.id);
  const resolveTenantId = (req) => {
    const tid = req.tenantContext?.tenantId;
    if (!Number.isSafeInteger(tid))
      throw tenantFailure(403, "tenant_context_required");
    return tid;
  };
  const member = async (req, userId, conn = rawPool) => {
    const row = (
      await conn.query(
        "SELECT m.*,t.root_group_id,t.status FROM tc_tenant_members m JOIN tc_tenants t ON t.id=m.tenant_id WHERE m.user_id=$1",
        [userId],
      )
    ).rows[0];
    if (
      !row ||
      (!req.tenantContext?.isSuperAdmin &&
        row.tenant_id !== req.tenantContext?.tenantId)
    )
      throw tenantFailure(404, "User not found");
    if (row.status !== "active") throw tenantFailure(403, "tenant_suspended");
    return {
      tenantId: row.tenant_id,
      rootGroupId: row.root_group_id,
      role: row.role,
    };
  };
  const device = async (req, deviceId, conn = rawPool) => {
    const row = (
      await conn.query(
        "SELECT id,attributes,groupid FROM tc_devices WHERE id=$1",
        [deviceId],
      )
    ).rows[0];
    const tid = Number(parseAttributes(row?.attributes).tenant_id);
    if (
      !row ||
      (!req.tenantContext?.isSuperAdmin && tid !== req.tenantContext?.tenantId)
    )
      throw tenantFailure(404, "Device not found");
    if (
      !req.tenantContext?.isSuperAdmin &&
      req.tenantContext?.role === "MANAGER" &&
      !(await assignedDeviceIds(req, conn)).includes(deviceId)
    )
      throw tenantFailure(404, "Device not found");
    return row;
  };
  const quota = async (req, tenantId, kind, conn) => {
    const t = (
      await conn.query("SELECT * FROM tc_tenants WHERE id=$1 FOR UPDATE", [
        tenantId,
      ])
    ).rows[0];
    if (!t || t.status !== "active")
      throw tenantFailure(403, "tenant_suspended");
    if (
      !req.tenantContext?.isSuperAdmin &&
      tenantId !== req.tenantContext?.tenantId
    )
      throw tenantFailure(403, "tenant_access_denied");
    const count =
      kind === "users"
        ? (
            await conn.query(
              "SELECT count(*)::int AS count FROM tc_tenant_members m JOIN tc_users u ON u.id=m.user_id WHERE m.tenant_id=$1 AND NOT COALESCE((COALESCE(NULLIF(u.attributes,''),'{}')::jsonb->>'vigilatehDeleted')::boolean,false)",
              [tenantId],
            )
          ).rows[0].count
        : (
            await conn.query(
              "SELECT count(*)::int AS count FROM tc_devices WHERE COALESCE(NULLIF(attributes,''),'{}')::jsonb->>'tenant_id'=$1",
              [String(tenantId)],
            )
          ).rows[0].count;
    if (count >= t[kind === "users" ? "max_users" : "max_devices"])
      throw tenantFailure(400, "quota_" + kind + "_exceeded");
    return t;
  };
  const filterUsers = async (req, users) => {
    if (req.tenantContext?.isSuperAdmin) return users;
    const ids = new Set(
      (
        await rawPool.query(
          "SELECT user_id FROM tc_tenant_members WHERE tenant_id=$1",
          [resolveTenantId(req)],
        )
      ).rows.map((x) => x.user_id),
    );
    return users.filter((u) => ids.has(u.id));
  };
  const audit = async (req, action, metadata = {}, conn = scopedPool) => {
    const result = await writeAuditEvent(
      conn,
      requestAudit(req, action, {
        before: req.auditBefore,
        after: { ...metadata, changes: req.body },
        ...metadata,
      }),
    );
    if (
      action === "user_edited" &&
      req.body?.role &&
      parseAttributes(req.auditBefore?.attributes).tenant_role !== req.body.role
    )
      await writeAuditEvent(
        conn,
        requestAudit(req, "user.role.change", {
          ...metadata,
          before: {
            role:
              parseAttributes(req.auditBefore?.attributes).tenant_role || null,
          },
          after: { role: req.body.role },
        }),
      );
    return result;
  };
  return {
    current,
    run: (context, fn) => storage.run(context, fn),
    pool: scopedPool,
    resolve,
    requireSuperAdmin,
    requireTenantAdmin,
    requireManagerOrAdmin,
    assignedDeviceIds,
    resolveTenantId,
    member,
    device,
    quota,
    filterUsers,
    audit,
  };
}
