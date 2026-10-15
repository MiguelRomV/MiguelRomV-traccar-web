import { tenantFailure } from "./tenant.js";
const cache = new Map();
let nextNominatim = 0,
  nominatimQueue = Promise.resolve();
const valid = (p) =>
  Number.isFinite(p.lat) &&
  Number.isFinite(p.lng) &&
  Math.abs(p.lat) <= 90 &&
  Math.abs(p.lng) <= 180;
export async function searchGeorouteAddress(
  query,
  {
    lat = 18.46,
    lng = -97.39,
    explicit = false,
    key,
    request = fetch,
    diagnostics,
  } = {},
) {
  const q = String(query || "").trim();
  if (q.length < 3 || q.length > 160 || !valid({ lat, lng }))
    throw tenantFailure(400, "invalid_address_search");
  const cacheKey = JSON.stringify([
    q.toLocaleLowerCase("es-MX"),
    lat.toFixed(2),
    lng.toFixed(2),
    explicit,
  ]);
  if (cache.get(cacheKey)?.until > Date.now()) return cache.get(cacheKey).items;
  let items = [];
  const ask = async (provider, url, headers = {}) => {
    try {
      const r = await request(url, {
        headers,
        signal: AbortSignal.timeout(5000),
        redirect: "error",
      });
      diagnostics?.push({ provider, status: r.status });
      return r.ok ? await r.json() : null;
    } catch {
      diagnostics?.push({ provider, status: "connection_error" });
      return null;
    }
  };
  if (key) {
    const params = new URLSearchParams({
      key,
      countrySet: "MX",
      language: "es-MX",
      lat: String(lat),
      lon: String(lng),
      limit: "6",
    });
    const d = await ask(
      "TomTom",
      `https://api.tomtom.com/search/2/search/${encodeURIComponent(q)}.json?${params}`,
    );
    items = (d?.results || []).map((r) => ({
      lat: r.position?.lat,
      lng: r.position?.lon,
      label: r.address?.freeformAddress,
      provider: "TomTom",
      group: "Direcciones",
    }));
  } else diagnostics?.push({ provider: "TomTom", status: "not_configured" });
  if (!items.length) {
    const params = new URLSearchParams({
      q,
      lat: String(lat),
      lon: String(lng),
      limit: "8",
      countrycode: "MX",
    });
    const d = await ask("Photon", "https://photon.komoot.io/api/?" + params);
    items = (d?.features || [])
      .filter(
        (f) =>
          f.geometry?.type === "Point" &&
          String(f.properties?.countrycode || "").toUpperCase() === "MX",
      )
      .map((f) => ({
        lat: f.geometry.coordinates[1],
        lng: f.geometry.coordinates[0],
        label: [
          ...new Set(
            [
              f.properties.name,
              [f.properties.street, f.properties.housenumber]
                .filter(Boolean)
                .join(" "),
              f.properties.postcode,
              f.properties.city,
              f.properties.state,
            ].filter(Boolean),
          ),
        ].join(", "),
        provider: "Photon · OpenStreetMap",
        group: "Direcciones",
      }));
  }
  // The public Nominatim service forbids autocomplete. Use only explicit searches.
  if (!items.length && explicit) {
    const queued = nominatimQueue.then(async () => {
      await new Promise((resolve) =>
        setTimeout(resolve, Math.max(0, nextNominatim - Date.now())),
      );
      nextNominatim = Date.now() + 1000;
      const params = new URLSearchParams({
        q,
        format: "jsonv2",
        addressdetails: "1",
        countrycodes: "mx",
        limit: "6",
        viewbox: `${lng - 1},${lat + 1},${lng + 1},${lat - 1}`,
      });
      return ask(
        "Nominatim",
        "https://nominatim.openstreetmap.org/search?" + params,
        {
          "User-Agent": "VigilaTeh/1.0 (https://vigilateh.duckdns.org)",
          "Accept-Language": "es-MX",
        },
      );
    });
    nominatimQueue = queued.then(
      () => undefined,
      () => undefined,
    );
    const d = await queued;
    items = (Array.isArray(d) ? d : []).map((r) => ({
      lat: Number(r.lat),
      lng: Number(r.lon),
      label: r.display_name,
      provider: "Nominatim · OpenStreetMap",
      group: "Direcciones",
    }));
  }
  items = items
    .filter((p) => valid(p) && typeof p.label === "string")
    .slice(0, 8);
  if (cache.size >= 200) cache.delete(cache.keys().next().value);
  cache.set(cacheKey, { items, until: Date.now() + 60000 });
  return items;
}
