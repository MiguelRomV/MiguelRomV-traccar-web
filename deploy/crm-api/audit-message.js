import { auditActions } from "./audit-actions.js";
const value = (v, fallback = "no registrado") =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, 180) : fallback;
const amount = (v) =>
  Number.isFinite(Number(v)) && v !== null && v !== ""
    ? Number(v).toLocaleString("es-MX", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    : "importe no disponible";
export function formatAuditAlert(alert, event = {}) {
  const details = alert.details || alert,
    rule = details.rule || event.action,
    action = event.action || rule,
    after = event.after || {},
    request = after.request || after.changes || {},
    entity = value(
      event.entity_label,
      "#" + value(String(event.entity_id || "")),
    ),
    company = value(event.tenant_name),
    actor = value(event.actor_name, "Sistema"),
    source = value(event.source_name, "Sin empresa"),
    target = value(event.target_name, "Sin empresa");
  const messages = {
    "device.move": `Se movió el vehículo ${entity} de ${source} a ${target}.`,
    "user.delete": `Se eliminó al usuario ${entity} de la empresa ${company}.`,
    "user.disable": `Se deshabilitó al usuario ${entity}.`,
    "tenant.create": `Se creó la empresa ${value(event.entity_label, company)}.`,
    "tenant.suspend": `Se suspendió la empresa ${value(event.entity_label, company)}.`,
    "command.engine.cut": `Se envió corte de motor al vehículo ${entity}.`,
    "audit.chain.broken":
      "La cadena de hash de auditoría está rota. Contacta al soporte inmediatamente.",
    "payment.register": `Se registró un pago de $${amount(after.amount ?? request.amount)} para ${company}.`,
    "invoice.create": `Se creó la factura ${value(after.folio || request.folio || request.reference)} por $${amount(after.amount ?? request.amount)}.`,
    "auth.login.failed": `Intento de inicio de sesión fallido para ${value(event.actor_name, event.entity_label || "usuario no identificado")} desde IP ${value(event.ip)}.`,
  };
  const rules = {
    finance_missing_folio_or_amount:
      "Se intentó crear una factura o registrar un pago sin folio o monto. Revisión requerida.",
    chain_integrity: messages["audit.chain.broken"],
    engine_cut_hours_or_reason:
      messages["command.engine.cut"] +
      " La operación fue fuera de horario o no tiene motivo registrado.",
    super_admin_outside_hours:
      "Se registró actividad del Súper Admin fuera del horario habitual.",
    impersonation: "Se registró una suplantación de sesión para soporte.",
    device_moves: `Se detectaron ${details.count || "varios"} movimientos de vehículos entre empresas en una hora.`,
    mass_disable_delete: `Se detectaron ${details.count || "varias"} bajas o suspensiones en una hora.`,
    login_failures: `Se detectaron ${details.count || "varios"} intentos de inicio de sesión fallidos en diez minutos.`,
    super_admin_new_ip: `El Súper Admin inició sesión desde una IP nueva: ${value(event.ip)}.`,
  };
  const description =
    rules[rule] ||
    messages[action] ||
    auditActions[action]?.label ||
    "Se detectó una actividad que requiere revisión.";
  const severity = [
    "chain_integrity",
    "finance_missing_folio_or_amount",
    "engine_cut_hours_or_reason",
    "mass_disable_delete",
    "login_failures",
  ].includes(rule)
    ? "critico"
    : event.severity || auditActions[action]?.severity || "aviso";
  const date = new Date(event.occurred_at || alert.created_at || Date.now()),
    time = Number.isFinite(date.getTime())
      ? date.toLocaleString("es-MX", {
          timeZone: "America/Mexico_City",
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        })
      : "Fecha no disponible";
  if (severity === "critico")
    return `🔴 VigilaTeh — ALERTA CRÍTICA\n\n${description}\nRegistrado por: ${actor}\nEmpresa: ${company}\nFecha: ${time}\n\n⚠️ Requiere revisión manual.\nVer detalle en Ajustes → Auditoría.`;
  if (severity === "aviso")
    return `🟡 VigilaTeh — Aviso\n\n${description}\nRegistrado por: ${actor}\nEmpresa: ${company}\n\nVer detalle en Ajustes → Auditoría.`;
  return `🔵 VigilaTeh\n\n${description}\nPor: ${actor}`;
}
