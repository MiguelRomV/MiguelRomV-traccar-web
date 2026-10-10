import test from "node:test";
import assert from "node:assert/strict";
import {
  buildChartData,
  chartValue,
} from "../../src/other/replay/chartData.js";
const point = (i, altitude, ignition = true) => ({
  fixTime: new Date(i * 60000).toISOString(),
  altitude,
  speed: i,
  attributes: { ignition },
});
test("Altitude uses real elevations, cumulative ascent/descent and missing readings", () => {
  const positions = [
    point(0, 1650),
    point(1, 1845),
    point(2, 1665),
    point(3, null),
    point(4, 1720),
  ];
  const data = buildChartData(positions, "altitude");
  assert.equal(data.ascent, 195);
  assert.equal(data.descent, 180);
  assert.equal(data.minimum.value, 1650);
  assert.equal(data.maximum.value, 1845);
  assert.equal(chartValue(point(0, 0), "altitude"), null);
  assert.equal(chartValue(point(0, undefined), "altitude"), null);
  assert.equal(chartValue(point(0, "1720"), "altitude"), null);
  assert.equal(buildChartData([], "altitude").minimum, null);
});
test("Reduction preserves narrow peaks and valleys across large routes", () => {
  const positions = Array.from({ length: 10000 }, (_, i) =>
    point(i, i === 5001 ? 1845 : i === 5002 ? 1650 : 1720),
  );
  const data = buildChartData(positions, "altitude");
  assert(data.data.some((p) => p.value === 1845));
  assert(data.data.some((p) => p.value === 1650));
  assert(data.data.length < 2100);
});
test("Speed average excludes unknown and ignition duration follows prior state", () => {
  const positions = [
    point(0, 0, false),
    point(1, 0, true),
    point(2, 0, true),
    point(3, 0, undefined),
  ];
  const data = buildChartData(positions, "ignition");
  assert.equal(data.offSeconds, 60);
  assert.equal(data.onSeconds, 120);
  assert.equal(buildChartData(positions, "speed").average, 1.5 * 1.852);
});

test("Zero altitude is missing; negative elevations remain valid and gaps do not add climbing", () => {
  const data = buildChartData(
    [point(0, 0), point(1, null), point(2, undefined)],
    "altitude",
  );
  assert.equal(data.validCount, 0);
  assert.equal(data.minimum, null);
  const mixed = buildChartData(
    [point(0, -10), point(1, 0), point(2, 20)],
    "altitude",
  );
  assert.equal(mixed.validCount, 2);
  assert.equal(mixed.minimum.value, -10);
  assert.equal(mixed.ascent, 0);
});
