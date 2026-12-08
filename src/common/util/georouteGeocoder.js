const rejectedKeys = new Set(),
  cache = new Map();
export async function searchRouteAddresses(
  query,
  key,
  signal,
  request = fetch,
) {
  const normalized = query.trim(),
    cacheKey = normalized.toLocaleLowerCase("es-MX"),
    cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < 300000) return cached.items;
  let items = [];
  if (key && !rejectedKeys.has(key)) {
    try {
      const params = new URLSearchParams({
          key,
          typeahead: "true",
          limit: "5",
          language: "es-MX",
          countrySet: "MX",
        }),
        r = await request(
          `https://api.tomtom.com/search/2/search/${encodeURIComponent(normalized)}.json?${params}`,
          { signal },
        );
      if ([401, 403, 429].includes(r.status)) rejectedKeys.add(key);
      if (r.ok) {
        const data = await r.json();
        items = (data.results || []).map((p) => ({
          lat: p.position.lat,
          lng: p.position.lon,
          label: p.address.freeformAddress,
          provider: "TomTom",
        }));
      }
    } catch (e) {
      if (e.name === "AbortError") throw e;
    }
  }
  if (!items.length) {
    const base =
      import.meta.env?.VITE_PHOTON_URL || "https://photon.komoot.io/api/";
    const url = new URL(base);
    url.searchParams.set("q", normalized);
    url.searchParams.set("limit", "5");
    const r = await request(url, { signal });
    if (!r.ok) throw new Error("address_search_unavailable");
    const data = await r.json();
    items = (data.features || [])
      .filter((f) => f.geometry?.type === "Point")
      .map((f) => {
        const p = f.properties || {};
        return {
          lng: f.geometry.coordinates[0],
          lat: f.geometry.coordinates[1],
          label: [
            ...new Set(
              [
                p.name,
                [p.street, p.housenumber].filter(Boolean).join(" "),
                p.city,
                p.state,
                p.country,
              ].filter(Boolean),
            ),
          ].join(", "),
          provider: "Photon · OpenStreetMap",
        };
      });
  }
  if (cache.size >= 200) cache.delete(cache.keys().next().value);
  cache.set(cacheKey, { items, at: Date.now() });
  return items;
}
