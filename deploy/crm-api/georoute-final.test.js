import test from "node:test";
import assert from "node:assert/strict";
import { searchGeorouteAddress } from "./georoute-search.js";
import { geofenceShape, insideGeofence } from "./georoute-geofences.js";
import { advanceRoute } from "./georoute-state.js";
test("Search fallback restricts Mexico, hides keys and caches; Nominatim requires explicit action", async () => {
  const calls = [];
  const request = async (url, opts) => {
    const u = new URL(url);
    calls.push({ u, opts });
    if (u.hostname === "api.tomtom.com")
      return new Response("", { status: 403 });
    return Response.json({
      features: [
        {
          geometry: { type: "Point", coordinates: [-97.4, 18.4] },
          properties: { name: "San Diego QA", countrycode: "MX" },
        },
        {
          geometry: { type: "Point", coordinates: [-117, 32] },
          properties: { name: "USA QA", countrycode: "US" },
        },
      ],
    });
  };
  const items = await searchGeorouteAddress("San Diego QA 1", {
    key: "fake-key",
    request,
  });
  assert.equal(items.length, 1);
  assert(!JSON.stringify(items).includes("fake-key"));
  assert.equal(calls[1].u.searchParams.get("countrycode"), "MX");
  await searchGeorouteAddress("San Diego QA 1", { key: "fake-key", request });
  assert.equal(calls.length, 2);
  const hosts = [];
  const empty = async (url) => {
    const u = new URL(url);
    hosts.push(u.hostname);
    return u.hostname.includes("nominatim")
      ? Response.json([{ lat: "18.4", lon: "-97.4", display_name: "QA MX" }])
      : Response.json({ features: [] });
  };
  assert.deepEqual(
    await searchGeorouteAddress("Sin datos QA", { request: empty }),
    [],
  );
  assert.equal(hosts.includes("nominatim.openstreetmap.org"), false);
  assert.equal(
    (
      await searchGeorouteAddress("Sin datos QA", {
        request: empty,
        explicit: true,
      })
    ).length,
    1,
  );
});
test("Nominatim is serial and starts at most one request per second", async () => {
  const starts = [];
  const request = async (url, opts) => {
    if (new URL(url).hostname.includes("nominatim")) {
      starts.push(Date.now());
      assert(opts.headers["User-Agent"].includes("VigilaTeh"));
      return Response.json([]);
    }
    return Response.json({ features: [] });
  };
  await Promise.all(
    ["Rate QA uno", "Rate QA dos"].map((q) =>
      searchGeorouteAddress(q, { request, explicit: true }),
    ),
  );
  assert(starts[1] - starts[0] >= 990);
});
test("Traccar circle, polygon centroid and polyline corridor are supported", () => {
  const circle = geofenceShape({
    area: "CIRCLE (18.4 -97.4, 100)",
    attributes: "{}",
  });
  assert(insideGeofence(circle, { lat: 18.4, lng: -97.4 }));
  assert(!insideGeofence(circle, { lat: 18.5, lng: -97.4 }));
  const polygon = geofenceShape({
    area: "POLYGON ((18.4 -97.4,18.4 -97.3,18.5 -97.3,18.5 -97.4,18.4 -97.4))",
    attributes: "{}",
  });
  assert(Math.abs(polygon.lat - 18.45) < 1e-6);
  assert(insideGeofence(polygon, { lat: 18.45, lng: -97.35 }));
  assert(!insideGeofence(polygon, { lat: 18.55, lng: -97.35 }));
  const line = geofenceShape({
    area: "LINESTRING (18.4 -97.4,18.4 -97.3)",
    attributes: "{}",
  });
  assert.equal(line.radius, 25);
  assert(insideGeofence(line, { lat: 18.4, lng: -97.35 }));
  assert(!insideGeofence(line, { lat: 18.41, lng: -97.35 }));
  assert.equal(geofenceShape({ area: "invalid" }), null);
});
test("Route start and arrival use fence entry/departure instead of center radius", () => {
  const start = new Date("2026-10-14T14:00:00Z"),
    route = {
      revision: 1,
      schedule: { days: [3], startTime: "08:00", endTime: "18:00" },
      origin_lat: 18.4,
      origin_lng: -97.4,
      destination_lat: 18.4,
      destination_lng: -97.3,
      route_geometry: {
        type: "LineString",
        coordinates: [
          [-97.4, 18.4],
          [-97.3, 18.4],
        ],
      },
      checkpoints: [],
      expected_duration_min: 120,
      tolerance_min: 30,
      deviation_radius_m: 200,
      origin_geofence_id: 1,
      dest_geofence_id: 2,
      originGeofence: geofenceShape({ area: "CIRCLE (18.4 -97.4, 1000)" }),
      destinationGeofence: geofenceShape({ area: "CIRCLE (18.4 -97.3, 1000)" }),
    };
  const pos = (id, lng) => ({
    id,
    latitude: 18.4,
    longitude: lng,
    fixTime: new Date(+start + id * 1000).toISOString(),
    valid: true,
  });
  let result = advanceRoute(
    route,
    null,
    pos(1, -97.395),
    new Date(+start + 1000),
  );
  assert(result.events.some((e) => e.type === "started"));
  result = advanceRoute(
    route,
    result.state,
    pos(2, -97.35),
    new Date(+start + 2000),
  );
  assert(result.state.hasDeparted);
  result = advanceRoute(
    route,
    result.state,
    pos(3, -97.305),
    new Date(+start + 3000),
  );
  assert(result.events.some((e) => e.type === "arrived"));
});
