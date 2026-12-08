import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { auditActions } from "./audit-actions.js";

const sensitive =
  /password|passwd|token|secret|authorization|cookie|apikey|api_key|credential|hash(ed)?password|totp|^pin$|^salt$|^data$|^qr|pairing|header|key$/i;
export function sanitizeAudit(value, depth = 0) {
  if (value instanceof Date) return value.toISOString();
  if (depth > 8) return "[límite]";
  if (value == null || typeof value === "boolean" || typeof value === "number")
    return value;
  if (typeof value === "string")
    return value
      .replace(/Bearer\s+\S+/gi, "[credencial]")
      .replace(
        /([?&](?:key|token|access_token|apikey)=)[^&\s]+/gi,
        "$1[oculto]",
      )
      .slice(0, 4000);
  if (Array.isArray(value))
    return value.slice(0, 100).map((v) => sanitizeAudit(v, depth + 1));
  return Object.fromEntries(
    Object.entries(value)
      .filter(([k]) => !sensitive.test(k))
      .slice(0, 100)
      .map(([k, v]) => {
        if (k === "attributes" && typeof v === "string") {
          try {
            v = JSON.parse(v);
          } catch {
            v = "[atributos no válidos]";
          }
        }
        return [k, sanitizeAudit(v, depth + 1)];
      }),
  );
}
export const legacyAuditAction = {
  user_created: "user.create",
  user_edited: "user.edit",
  user_deleted: "user.delete",
  user_suspended: "user.disable",
  user_resumed: "user.enable",
  tenant_created: "tenant.create",
  tenant_edited: "tenant.edit",
  tenant_suspended: "tenant.suspend",
  tenant_active: "tenant.resume",
  tenant_cancelled: "tenant.delete",
  move_device: "device.move",
  move_user: "user.move",
  device_created: "device.create",
  device_deleted: "device.delete",
  device_assigned: "device.assign",
  password_reset: "auth.password.reset",
  password_changed: "auth.password.change",
  tenant_invoice_created: "invoice.create",
  tenant_invoice_paid: "payment.register",
  tenant_invited: "tenant.invite",
  tenant_whatsapp_connect: "whatsapp.connect",
  tenant_whatsapp_logout: "whatsapp.disconnect",
  tenant_whatsapp_disconnect: "whatsapp.disconnect",
  tenant_whatsapp_get: "whatsapp.status",
  tenant_whatsapp_test: "whatsapp.test",
};
export async function writeAuditEvent(db, event) {
  const action = legacyAuditAction[event.action] || event.action,
    definition = auditActions[action];
  if (!definition) throw new Error("unknown_audit_action");
  const clean = sanitizeAudit(event);
  const value = {
    actor_id: null,
    actor_name: "Sistema",
    actor_role: "SYSTEM",
    actor_type: "sistema",
    result: "exito",
    ...clean,
    action,
    action_label: definition.label,
    category: definition.category,
    severity: event.severity || definition.severity,
  };
  const result = await db.query("SELECT append_audit_event($1::jsonb) AS id", [
    JSON.stringify(value),
  ]);
  return result.rows[0].id;
}
export function requestAudit(req, action, metadata = {}) {
  if (action !== "audit.intent" && action !== "command.request")
    req.auditRecorded = true;
  const tenant = Object.hasOwn(metadata, "tenantId")
    ? metadata.tenantId
    : (req.tenantContext?.tenantId ?? null);
  const type =
    metadata.entityType ||
    (action.startsWith("device")
      ? "device"
      : action.startsWith("tenant")
        ? "tenant"
        : action.startsWith("invoice")
          ? "invoice"
          : action.startsWith("payment")
            ? "payment"
            : "user");
  return {
    action,
    actor_id: req.user?.id || null,
    actor_name: req.user?.name || "Sistema",
    actor_role: req.tenantContext?.isSuperAdmin
      ? "SUPER_ADMIN"
      : req.tenantContext?.auditSupport === true
        ? "SUPPORT"
        : req.tenantContext?.role || "SYSTEM",
    actor_type: req.user ? "usuario" : "sistema",
    tenant_id: tenant,
    entity_type: type,
    entity_id: String(
      metadata.entityId ??
        metadata.deviceId ??
        metadata.userId ??
        metadata.invoiceId ??
        tenant ??
        "",
    ),
    entity_label: metadata.entityLabel || null,
    source_tenant_id: Object.hasOwn(metadata, "fromTenantId")
      ? metadata.fromTenantId
      : tenant,
    target_tenant_id: Object.hasOwn(metadata, "toTenantId")
      ? metadata.toTenantId
      : tenant,
    before: metadata.before || null,
    after: metadata.after || metadata,
    result: metadata.result || "exito",
    reason: metadata.reason || req.body?.reason || null,
    error_message: metadata.error || null,
    ip: isIP(req.ip || "") ? req.ip : null,
    user_agent: String(req.headers?.["user-agent"] || "").slice(0, 500),
    session_id:
      req.auditSessionId ||
      req.bffKey?.slice(0, 32) ||
      (req.headers?.authorization || req.cookies?.JSESSIONID
        ? createHash("sha256")
            .update(
              req.headers.authorization ||
                `JSESSIONID=${req.cookies.JSESSIONID}`,
            )
            .digest("hex")
            .slice(0, 32)
        : null),
  };
}
