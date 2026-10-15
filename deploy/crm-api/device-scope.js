// Elevation is limited to native device operations after DB-backed role resolution.
export function nativeDeviceRequest(route, headers, context, serviceToken) {
  if (
    context?.isSuperAdmin !== true ||
    !/^\/api\/(devices|positions|events|reports|commands)(?:[/?]|$)/.test(route)
  )
    return { route, headers };
  if (!serviceToken)
    throw Object.assign(new Error("Service account not configured"), {
      status: 503,
    });
  return {
    route: route === "/api/devices" ? "/api/devices?all=true" : route,
    headers: { Authorization: "Bearer " + serviceToken },
  };
}
