export async function billingRequest(path, body, method) {
  const response = await fetch("/api/billing" + path, {
    method: method || (body ? "POST" : "GET"),
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const error = new Error(
      "No se pudo completar la operación (" + response.status + ")",
    );
    error.status = response.status;
    throw error;
  }
  return response.json();
}
