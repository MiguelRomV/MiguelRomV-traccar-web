import { requestAudit, writeAuditEvent } from "./audit-writer.js";
import { parseAttributes } from "./tenant.js";

const classify = (req) => {
  const p = req.path,
    m = req.method;
  if (["GET", "HEAD", "OPTIONS"].includes(m)) return null;
  if (/^\/api\/super\/tenants\/\d+\/whatsapp\/(connect|disconnect)$/.test(p))
    return p.endsWith("disconnect")
      ? "whatsapp.disconnect"
      : "whatsapp.connect";
  if (p === "/api/session/token")
    return m === "DELETE" ? "apikey.revoke" : "apikey.create";
  if (/^\/api\/users\/\d+$/.test(p) && req.body?.totpKey !== undefined)
    return req.body.totpKey ? "auth.2fa.enable" : "auth.2fa.disable";
  if (/^\/api\/users(?:\/\d+)?$/.test(p))
    return m === "POST"
      ? "user.create"
      : m === "DELETE"
        ? "user.delete"
        : "user.edit";
  if (/^\/api\/super\/tenants(?:\/\d+)?$/.test(p))
    return m === "POST"
      ? "tenant.create"
      : m === "DELETE"
        ? "tenant.delete"
        : "tenant.edit";
  if (/^\/api\/super\/tenants\/\d+\/(suspend|resume)$/.test(p))
    return p.endsWith("suspend") ? "tenant.suspend" : "tenant.resume";
  if (/^\/api\/(admin|super)\/users(?:\/\d+)?$/.test(p))
    return m === "POST"
      ? "user.create"
      : m === "DELETE"
        ? "user.delete"
        : "user.edit";
  if (/^\/api\/admin\/users\/\d+\/suspend$/.test(p))
    return req.body.disabled ? "user.disable" : "user.enable";
  if (/^\/api\/super\/(users|devices)\/\d+\/move-tenant$/.test(p))
    return p.includes("/users/") ? "user.move" : "device.move";
  if (/^\/api\/super\/users\/\d+\/reset-password$/.test(p))
    return "auth.password.reset";
  if (/^\/api\/(admin\/)?devices(?:\/\d+)?$/.test(p))
    return m === "POST"
      ? "device.create"
      : m === "DELETE"
        ? "device.delete"
        : "device.edit";
  if (/^\/api\/admin\/devices\/\d+\/assign-client$/.test(p))
    return "device.assign";
  if (p === "/api/account/password") return "auth.password.change";
  if (p === "/api/admin/tenant/me") return "tenant.edit";
  if (p === "/api/super/company-billing") return "invoice.create";
  if (
    /^\/api\/super\/company-billing\/\d+\/pay$/.test(p) ||
    /^\/api\/billing\/clients\/\d+\/payment$/.test(p)
  )
    return "payment.register";
  if (/^\/api\/billing\/clients\/\d+\/extend$/.test(p))
    return "subscription.extend";
  if (
    /^\/api\/(admin\/whatsapp|admin\/tenant\/whatsapp)\/(connect|reconnect|disconnect|logout)$/.test(
      p,
    )
  )
    return p.endsWith("logout") || p.endsWith("disconnect")
      ? "whatsapp.disconnect"
      : "whatsapp.connect";
  return null;
};
export function auditHttp({ pool, onWarning }) {
  return async (req, res, next) => {
    const action = classify(req);
    if (!action || !req.user) return next();
    const entityId = req.path.match(/\/(\d+)(?:\/|$)/)?.[1] || null;
    const entityType =
      req.path.includes("/tenants/") ||
      req.path.startsWith("/api/admin/tenant/")
        ? "tenant"
        : req.path.includes("/company-billing/")
          ? "invoice"
          : action.startsWith("device")
            ? "device"
            : action.startsWith("tenant")
              ? "tenant"
              : action.startsWith("invoice")
                ? "invoice"
                : action.startsWith("whatsapp")
                  ? "integration"
                  : "user";
    let before = null,
      tenantId = req.tenantContext.isSuperAdmin
        ? null
        : req.tenantContext.tenantId;
    try {
      if (
        entityId &&
        ["user", "device", "tenant", "invoice"].includes(entityType)
      ) {
        const table = {
          user: "tc_users",
          device: "tc_devices",
          tenant: "tc_tenants",
          invoice: "tc_tenant_invoices",
        }[entityType];
        before =
          (
            await pool.query(`SELECT * FROM ${table} WHERE id=$1`, [
              Number(entityId),
            ])
          ).rows[0] || null;
        if (before) {
          const tenant =
            entityType === "user"
              ? (
                  await pool.query(
                    "SELECT tenant_id FROM tc_tenant_members WHERE user_id=$1",
                    [Number(entityId)],
                  )
                ).rows[0]?.tenant_id
              : entityType === "tenant"
                ? before.id
                : entityType === "invoice"
                  ? before.tenant_id
                  : Number(
                      parseAttributes(before.attributes).tenant_id ||
                        parseAttributes(before.attributes).tenantId,
                    );
          if (req.tenantContext.isSuperAdmin) tenantId = tenant || null;
          else if (tenant !== req.tenantContext.tenantId) before = null;
        }
      } else if (
        req.tenantContext.isSuperAdmin &&
        Number.isSafeInteger(Number(req.body?.tenantId)) &&
        Number(req.body.tenantId) > 0
      ) {
        tenantId =
          (
            await pool.query("SELECT id FROM tc_tenants WHERE id=$1", [
              Number(req.body.tenantId),
            ])
          ).rows[0]?.id || null;
      }
      // Durable preflight. If the audit service cannot write, no mutation handler runs.
      await writeAuditEvent(
        pool,
        requestAudit(req, "audit.intent", {
          entityType,
          entityId,
          tenantId,
          after: { requestedAction: action, phase: "before_handler" },
        }),
      );
    } catch {
      return next(
        Object.assign(new Error("audit_unavailable_action_not_executed"), {
          status: 503,
        }),
      );
    }
    const original = res.json.bind(res);
    req.auditBefore = before;
    res.json = (body) => {
      res.json = original;
      if (req.auditRecorded && res.statusCode < 400) return original(body);
      writeAuditEvent(
        pool,
        requestAudit(req, action, {
          entityType,
          entityId,
          tenantId,
          before,
          after: { request: req.body, response: body },
          result:
            res.statusCode >= 400
              ? res.statusCode === 403
                ? "denegado"
                : "fallo"
              : "exito",
          error: res.statusCode >= 400 ? body?.error : null,
        }),
      )
        .then(() => original(body))
        .catch(() => {
          onWarning?.("Audit completion unavailable; durable intent retained.");
          original({ ...body, auditPending: true });
        });
      return res;
    };
    // Native proxy streams do not use res.json. The durable intent is already stored.
    res.once("finish", () => {
      if (!req.auditRecorded)
        writeAuditEvent(
          pool,
          requestAudit(req, action, {
            entityType,
            entityId,
            tenantId,
            before,
            after: { request: req.body, httpStatus: res.statusCode },
            result:
              res.statusCode < 400
                ? "exito"
                : res.statusCode === 403
                  ? "denegado"
                  : "fallo",
          }),
        ).catch(() =>
          onWarning?.(
            "Audit native completion unavailable; durable intent retained.",
          ),
        );
    });
    return next();
  };
}
