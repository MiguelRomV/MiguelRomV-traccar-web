export async function fetchStreetImage(
  position,
  token,
  signal,
  timeoutMs = 10000,
) {
  const { latitude: lat, longitude: lng } = position || {};
  if (!Number.isFinite(lat) || !Number.isFinite(lng))
    return { status: "empty" };
  if (!token) return { status: "auth" };
  const params = new URLSearchParams({
    access_token: token,
    fields: "id,thumb_1024_url,captured_at,compass_angle,geometry",
    bbox: [lng - 0.002, lat - 0.002, lng + 0.002, lat + 0.002].join(","),
    limit: "1",
  });
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener("abort", cancel, { once: true });
  if (signal?.aborted) controller.abort();
  const timer = setTimeout(cancel, timeoutMs);
  try {
    const response = await fetch(
      `https://graph.mapillary.com/images?${params}`,
      {
        signal: controller.signal,
      },
    );
    if ([401, 403].includes(response.status)) return { status: "auth" };
    if (response.status === 429) return { status: "rate" };
    const data = await response.json();
    if ([4, 17, 32, 613].includes(data.error?.code)) return { status: "rate" };
    if (data.error?.code === 190) return { status: "auth" };
    if (!response.ok || data.error) return { status: "offline" };
    const image = data.data?.[0];
    return image?.thumb_1024_url
      ? { status: "ok", image }
      : { status: "empty" };
  } catch {
    return { status: signal?.aborted ? "cancelled" : "offline" };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}
