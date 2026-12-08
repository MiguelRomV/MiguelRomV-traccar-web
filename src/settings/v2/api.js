import { getUserRole } from "../../common/auth/roles";

const errors = {
  osrm_unavailable:
    "OSRM no está disponible. Espera e intenta recalcular la ruta.",
  osrm_no_route:
    "No se encontró un recorrido por carretera entre estos puntos.",
  osrm_invalid_response:
    "El servicio de rutas devolvió datos inválidos. Intenta más tarde.",
  georoute_device_outside_tenant:
    "Solo puedes asignar vehículos de la empresa de esta georuta.",
  georoute_changed:
    "La georuta cambió en otra sesión. Recarga antes de editar.",
  invalid_georoute_fields:
    "Revisa los datos, coordenadas y límites de la georuta.",
  invalid_georoute_schedule:
    "Selecciona días válidos y un horario de inicio y fin diferente.",
  georoute_inactive: "Esta georuta está desactivada.",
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
  invalid_emergency_call_phone:
    "Revisa los teléfonos y usa formato internacional.",
  invalid_emergency_call_time: "Revisa el horario de vigilancia.",
  invalid_emergency_call_events: "Selecciona al menos un evento válido.",
  watch_window_cannot_be_all_day:
    "El inicio y fin del horario deben ser distintos.",
  bridge_not_configured: "Guarda primero el número de la SIM emisora.",
  bridge_offline: "El celular puente está desconectado.",
  pair_rate_limited: "Espera un minuto antes de intentar vincular otra vez.",
  pairing_code_invalid_or_expired: "El código venció o ya fue utilizado.",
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
    if (value.code === "SUSPENDED")
      window.dispatchEvent(new CustomEvent("vigilateh:suspended"));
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
