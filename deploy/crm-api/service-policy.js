const attributes = (user) =>
  typeof user?.attributes === "string"
    ? JSON.parse(user.attributes || "{}")
    : user?.attributes || {};
export const mexicoDay = (input = new Date()) => {
  const date = new Date(input);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Mexico_City",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
};
export const serviceExpiry = (user) =>
  attributes(user).serviceExpirationTime ||
  user?.expirationTime ||
  user?.expirationtime ||
  null;
export const serviceExempt = (user) =>
  attributes(user).is_super_admin === true ||
  Number(user?.id) === 15 ||
  (user?.owner_user_id != null &&
    Number(user.owner_user_id) === Number(user.id));
export function serviceState(user, now = new Date()) {
  const attrs = attributes(user),
    expiry = serviceExpiry(user),
    day = mexicoDay(now),
    due = expiry ? mexicoDay(expiry) : null;
  const offset =
    due && day
      ? Math.round(
          (Date.parse(day + "T00:00:00Z") - Date.parse(due + "T00:00:00Z")) /
            86400000,
        )
      : null;
  const suspended =
    !serviceExempt(user) &&
    due !== null &&
    (attrs.suspended === true || (offset !== null && offset >= 2));
  return {
    suspended,
    expirationTime: expiry,
    dueDate: due,
    today: day,
    reminderType: serviceExempt(user)
      ? null
      : { "-3": "3d", "-2": "2d", "-1": "1d", 0: "today", 1: "grace" }[
          offset
        ] || null,
  };
}
export function serviceNativeUser(user) {
  const attrs = { ...attributes(user) };
  if (attrs.is_super_admin === true) return user;
  const expiry = user.expirationTime || attrs.serviceExpirationTime;
  if (!expiry) return user;
  if (!mexicoDay(expiry))
    throw Object.assign(new Error("invalid_service_expiration"), {
      status: 400,
    });
  return {
    ...user,
    expirationTime: null,
    attributes: {
      ...attrs,
      serviceBillingManaged: true,
      serviceExpirationTime: new Date(expiry).toISOString(),
    },
  };
}
export const serviceUserView = (user) =>
  user && { ...user, expirationTime: serviceExpiry(user) };
export function serviceGuard(req) {
  if (
    req.tenantContext?.suspended &&
    !/^\/api\/(me(?:\/|$)|help\/content$|session$)/.test(
      req.path || new URL(req.url, "http://bff.local").pathname,
    )
  )
    throw Object.assign(
      new Error("Tu servicio está suspendido por falta de pago"),
      { status: 403, code: "SUSPENDED" },
    );
}
export const reminderMessages = {
  "3d": "Te faltan 3 días para el vencimiento de tu servicio. Recuerda realizar tu pago a tiempo.",
  "2d": "Faltan 2 días para el vencimiento de tu servicio. Recuerda realizar tu pago a tiempo.",
  "1d": "Falta 1 día para el vencimiento de tu servicio. Recuerda realizar tu pago a tiempo.",
  today: "Tu servicio vence hoy.",
  grace:
    "Tu servicio venció. Hoy es tu último día para realizar el pago antes de la suspensión.",
  suspended:
    "Tu servicio está suspendido por falta de pago. Contacta a soporte para reactivar tu cuenta.",
  reactivated: "Tu servicio ha sido reactivado.",
};
