import { getUserRole } from "../../common/auth/roles";

const errors = {
  geofence_tenant_ambiguous:
    "Esta geocerca se comparte entre empresas. Configura una copia por empresa.",
  notify_config_rollback_failed:
    "No se pudo restaurar toda la configuración. Revisa las notificaciones antes de reintentar.",
  device_tenant_changed:
    "Un vehículo cambió de empresa. Actualiza la lista antes de guardar.",
  same_tenant: "Elige una empresa diferente.",
  target_tenant_unavailable: "La empresa destino no está activa.",
  target_tenant_incomplete:
    "La empresa destino no tiene su administrador o grupo raíz configurado.",
  quota_exceeded:
    "La empresa destino no tiene cuota suficiente para este movimiento.",
  protected_user_cannot_move:
    "No se puede mover al propietario de una empresa ni al Súper Admin.",
  device_ownership_conflict:
    "Hay dispositivos con una asignación incompatible. Revisa sus permisos antes de mover.",
  move_rollback_failed:
    "No se pudo completar la restauración del movimiento. Contacta al administrador antes de reintentar.",
  quota_users_exceeded: "Has alcanzado la cuota de usuarios de tu empresa.",
  quota_devices_exceeded: "Has alcanzado la cuota de vehículos de tu empresa.",
  tenant_suspended: "Esta empresa está suspendida. Contacta con tu proveedor.",
  smtp_not_configured:
    "La invitación por email está pendiente: el servicio de correo no está configurado.",
  whatsapp_not_configured: "WhatsApp no está configurado para esta empresa.",
  whatsapp_connection_unavailable:
    "No se pudo conectar con WhatsApp. Intenta más tarde.",
  whatsapp_rate_limited:
    "Espera un momento antes de volver a consultar WhatsApp.",
};

export async function api(path, body, method) {
  const response = await fetch(path, {
    method: method || (body === undefined ? "GET" : "POST"),
    credentials: "include",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const value = await response.json().catch(() => ({}));
    throw new Error(
      errors[value.error] ||
        value.error ||
        "No se pudo completar la operación.",
    );
  }
  return response.status === 204 ? null : response.json();
}
export const passwordRules = (value) => [
  { label: "8 caracteres o más", valid: value.length >= 8 },
  { label: "Al menos una mayúscula", valid: /[A-Z]/.test(value) },
  { label: "Al menos un número", valid: /\d/.test(value) },
];
export const strongPassword = (value) =>
  passwordRules(value).every((r) => r.valid);
export const roleLabel = (user) =>
  ({
    SUPER_ADMIN: "Súper Admin",
    ADMIN: "Administrador",
    MANAGER: "Manager",
    VIEWER: "Viewer",
  })[getUserRole(user)];
