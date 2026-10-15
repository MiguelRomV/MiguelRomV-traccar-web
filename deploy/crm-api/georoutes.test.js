import test from "node:test";
import assert from "node:assert/strict";
import {
  autoCheckpoints,
  metres,
  nearestOnRoute,
  scheduleWindow,
} from "./georoute-geometry.js";
import { advanceRoute } from "./georoute-state.js";
import { routeInput, calculateRoute } from "./georoutes.js";
import { searchRouteAddresses } from "../../src/common/util/georouteGeocoder.js";
const start = new Date("2026-10-14T14:00:00Z"),
  coords = [
    [-97.4, 18.4],
    [-97.3, 18.4],
  ],
  route = {
    revision: 1,
    schedule: { days: [3], startTime: "08:00", endTime: "18:00" },
    origin_lat: 18.4,
    origin_lng: -97.4,
    destination_lat: 18.4,
    destination_lng: -97.3,
    route_geometry: { type: "LineString", coordinates: coords },
    checkpoints: autoCheckpoints(coords),
    expected_duration_min: 120,
    tolerance_min: 30,
    deviation_radius_m: 200,
  };
const position = (id, lat, lng, time) => ({
  id,
  latitude: lat,
  longitude: lng,
  fixTime: time.toISOString(),
  valid: true,
});
test("Address search falls back on a rejected key, caches results and does not keep retrying it", async () => {
  const calls = [],
    request = async (value) => {
      const url = new URL(value);
      calls.push(url.hostname);
      return url.hostname === "api.tomtom.com"
        ? new Response("", { status: 403 })
        : Response.json({
            features: [
              {
                geometry: { type: "Point", coordinates: [-97.4, 18.4] },
                properties: { name: "Ciudad QA", country: "México" },
              },
            ],
          });
    };
  const results = await searchRouteAddresses(
    "Ciudad QA uno",
    "qa-rejected-key",
    undefined,
    request,
  );
  assert.equal(results[0].lat, 18.4);
  assert.equal(results[0].provider, "Photon · OpenStreetMap");
  await searchRouteAddresses(
    "Ciudad QA uno",
    "qa-rejected-key",
    undefined,
    request,
  );
  assert.equal(calls.length, 2);
  await searchRouteAddresses(
    "Ciudad QA dos",
    "qa-rejected-key",
    undefined,
    request,
  );
  assert.equal(calls.filter((h) => h === "api.tomtom.com").length, 1);
});
test("Deviation cooldown persists through resume; another alert is allowed after ten minutes", () => {
  let r = advanceRoute(route, null, position(1, 18.4, -97.4, start), start),
    time = new Date(+start + 60000);
  r = advanceRoute(route, r.state, position(2, 18.41, -97.39, time), time);
  time = new Date(+start + 11 * 60000);
  r = advanceRoute(route, r.state, position(3, 18.41, -97.39, time), time);
  assert(
    r.events.some((e) => e.type === "deviated" && !e.metadata.alertSuppressed),
  );
  time = new Date(+start + 12 * 60000);
  r = advanceRoute(route, r.state, position(4, 18.4, -97.38, time), time);
  time = new Date(+start + 13 * 60000);
  r = advanceRoute(route, r.state, position(5, 18.41, -97.39, time), time);
  assert(
    r.events.some((e) => e.type === "deviated" && e.metadata.alertSuppressed),
  );
});
test("Georoute geometry: distances, nearest segment and five checkpoints by accumulated distance", () => {
  assert(metres({ lat: 18.4, lng: -97.4 }, { lat: 18.4, lng: -97.3 }) > 10000);
  assert(nearestOnRoute({ lat: 18.4, lng: -97.35 }, coords).distance < 1);
  assert(nearestOnRoute({ lat: 18.41, lng: -97.35 }, coords).distance > 1000);
  assert.equal(route.checkpoints.length, 5);
  assert(Math.abs(route.checkpoints[0].lng + 97.38) < 0.00001);
});
test("Schedules use Mexico City ISO weekdays, midnight windows and excluded days", () => {
  assert(scheduleWindow(route.schedule, start).active);
  assert(!scheduleWindow({ ...route.schedule, days: [4] }, start).active);
  const overnight = { days: [3], startTime: "22:00", endTime: "02:00" };
  assert(scheduleWindow(overnight, new Date("2026-10-15T07:00:00Z")).active);
  assert(!scheduleWindow(overnight, new Date("2026-10-15T09:00:00Z")).active);
});
test("Simulated route starts, suppresses repeated deviations, resumes and arrives with checkpoints", () => {
  let r = advanceRoute(route, null, position(1, 18.4, -97.4, start), start);
  assert(r.events.some((e) => e.type === "started"));
  const off = new Date(+start + 60000);
  r = advanceRoute(route, r.state, position(2, 18.41, -97.39, off), off);
  assert(
    r.events.some((e) => e.type === "deviated" && !e.metadata.alertSuppressed),
  );
  const again = new Date(+start + 120000);
  r = advanceRoute(route, r.state, position(3, 18.41, -97.39, again), again);
  assert(!r.events.some((e) => e.type === "deviated"));
  const back = new Date(+start + 180000);
  r = advanceRoute(route, r.state, position(4, 18.4, -97.38, back), back);
  assert(r.events.some((e) => e.type === "resumed"));
  for (let i = 1; i < 5; i++) {
    const cp = route.checkpoints[i],
      time = new Date(+start + (i + 3) * 60000);
    r = advanceRoute(
      route,
      r.state,
      position(i + 4, cp.lat, cp.lng, time),
      time,
    );
  }
  assert.equal(r.state.status, "arrived");
  assert.equal(r.state.hits.length, 5);
  assert(
    !advanceRoute(
      route,
      r.state,
      position(99, 18.4, -97.3, new Date(+start + 600000)),
      new Date(+start + 600000),
    ).events.length,
  );
});
test("Late and timeout events occur once; stale data cannot start a route or cause deviation", () => {
  const stale = position(1, 18.4, -97.4, new Date(+start - 360000));
  assert(!advanceRoute(route, null, stale, start).events.length);
  const short = { ...route, expected_duration_min: 1, tolerance_min: 1 };
  let r = advanceRoute(short, null, position(1, 18.4, -97.4, start), start);
  const late = new Date(+start + 180000);
  r = advanceRoute(short, r.state, position(2, 18.4, -97.39, late), late);
  assert(r.events.some((e) => e.type === "late"));
  assert(
    !advanceRoute(short, r.state, null, new Date(+late + 60000)).events.some(
      (e) => e.type === "late",
    ),
  );
  const end = new Date("2026-10-15T00:01:00Z");
  r = advanceRoute(short, r.state, null, end);
  assert(r.events.some((e) => e.type === "timeout"));
  assert(
    !advanceRoute(short, r.state, null, new Date(+end + 60000)).events.length,
  );
});
test("OSRM validates geometry, uses GeoJSON and fails clearly without inventing a route", async () => {
  const input = routeInput({
    name: "QA",
    origin: { lat: 18.4, lng: -97.4 },
    destination: { lat: 18.4, lng: -97.3 },
  });
  const result = await calculateRoute(input, async (url) => {
    assert(url.startsWith("https://router.project-osrm.org/route/v1/driving/"));
    assert(url.includes("geometries=geojson"));
    return Response.json({
      code: "Ok",
      routes: [
        { geometry: route.route_geometry, duration: 600, distance: 10000 },
      ],
    });
  });
  assert.equal(result.expectedDurationMin, 10);
  assert.equal(result.checkpoints.length, 5);
  await assert.rejects(
    calculateRoute(input, async () => new Response("", { status: 503 })),
    /osrm_unavailable/,
  );
  await assert.rejects(
    calculateRoute(input, async () => Response.json({ code: "NoRoute" })),
    /osrm_no_route/,
  );
  assert.throws(
    () =>
      routeInput({
        ...input,
        schedule: { days: [3], startTime: "25:00", endTime: "00:00" },
      }),
    /schedule/,
  );
});
