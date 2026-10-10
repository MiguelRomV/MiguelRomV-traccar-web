import test from "node:test";
import assert from "node:assert/strict";
import {
  buildReplayData,
  eventKind,
  nearestIndex,
} from "../../src/other/replay/replayData.js";
const start = Date.parse("2026-01-01T00:00:00Z");
const point = (i, speed, ignition) => ({
  id: i,
  fixTime: new Date(start + i * 60000).toISOString(),
  latitude: 19 + i * 0.001,
  longitude: -99,
  speed,
  attributes: { ignition },
});
test("Replay metrics track progress, movement time and stop entries", () => {
  const positions = [
    point(0, 0, false),
    point(1, 10, true),
    point(2, 20, true),
    point(3, 0, false),
  ];
  const { metrics, timeline } = buildReplayData(positions, []);
  assert.equal(metrics[0].distance, 0);
  assert.equal(metrics[0].maximum, 0);
  assert.equal(metrics[2].stops, 1);
  assert.equal(metrics[3].stops, 2);
  assert.equal(metrics[3].movingSeconds, 120);
  assert.equal(metrics[3].maximum, 37.04);
  assert(metrics[3].distance > metrics[1].distance);
  assert.equal(timeline.find((item) => item.kind === "moving").boundary, 3);
  assert.deepEqual(
    timeline
      .filter((item) => ["moving", "stopped"].includes(item.kind))
      .map((item) => [item.kind, item.start, item.end]),
    [
      ["stopped", 0, 0],
      ["moving", 1, 2],
      ["stopped", 3, 3],
    ],
  );
});
test("Timeline includes alerts and deduplicates ignition from telemetry and events", () => {
  const positions = [point(0, 0, false), point(1, 10, true)];
  const { timeline } = buildReplayData(positions, [
    { id: 1, type: "ignitionOn", eventTime: positions[1].fixTime },
    { id: 2, type: "alarm", eventTime: positions[0].fixTime },
  ]);
  assert.equal(timeline.filter((i) => i.kind === "ignition").length, 1);
  assert.equal(timeline.filter((i) => i.kind === "alert").length, 1);
});
test("Nearest index supports sparse data spanning more than 120 days", () => {
  const positions = [point(0, 0), point(180 * 1440, 0)];
  assert.equal(nearestIndex(positions, start + 170 * 86400000), 1);
  assert.equal(nearestIndex(positions, start - 86400000), 0);
  assert.equal(nearestIndex([], start), 0);
  assert.equal(buildReplayData([positions[0]], []).timeline.length, 1);
});
test("Unknown and connectivity events are excluded; relevant alerts remain", () => {
  const positions = [point(0, 0), point(1, 10)];
  const { timeline } = buildReplayData(
    positions,
    [
      "deviceUnknown",
      "deviceOnline",
      "deviceOffline",
      "customEvent",
      "alarm",
      "deviceOverspeed",
      "geofenceEnter",
    ].map((type, id) => ({ id, type, eventTime: positions[0].fixTime })),
  );
  assert.equal(timeline.filter((item) => item.kind === "alert").length, 3);
  assert(!timeline.some((item) => item.label === "deviceUnknown"));
  assert.equal(eventKind({ type: "deviceUnknown" }), null);
});
