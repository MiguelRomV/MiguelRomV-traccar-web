export async function api(path, body, method) {
  const response = await fetch(path, {
    method: method || (body === undefined ? "GET" : "POST"),
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const value = await response.json().catch(() => ({}));
    throw new Error(value.error || "No se pudo completar la operación.");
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
  user.administrator
    ? "Administrador"
    : user.attributes?.role === "MANAGER"
      ? "Manager"
      : "Viewer";
