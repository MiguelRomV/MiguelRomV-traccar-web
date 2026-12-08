import { buildMapStyles } from "../map/core/mapStyles.js";

export function mirrorMapStyle(server = {}) {
  server ??= {};
  const options = { ...server.attributes, customMapUrl: server.mapUrl };
  const styles = buildMapStyles(options);
  const active =
    options.activeMapStyles ||
    "locationIqStreets,locationIqDark,openFreeMap,esriSatellite,esriStreets";
  const selected = styles.find(
    (s) =>
      s.id === (server.map || "locationIqStreets") &&
      s.available &&
      active.includes(s.id),
  );
  // Google protocol and non-WGS84 styles require the authenticated MapView's
  // adapters. Public links fall back to a shared, keyless WGS84 style.
  return selected &&
    !selected.coordinateSystem &&
    !JSON.stringify(selected.style).includes("google://")
    ? selected
    : styles.find((s) => s.id === "openFreeMap");
}

export const mirrorTileRequest = (url) => ({
  url,
  referrerPolicy: "origin",
  credentials: "omit",
});
