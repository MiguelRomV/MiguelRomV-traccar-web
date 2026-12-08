const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { parse, stringify } = require("wellknown");
const turfCircle = require("@turf/circle").default;
const gcoord = require("gcoord");

// Evaluate the actual map utility with real geometry libraries and a map stub;
// the browser-only MapView import is omitted so no DOM or WebGL is needed.
const source = fs.readFileSync(
  path.resolve(__dirname, "../../src/map/core/mapUtil.js"),
  "utf8",
);
const context = {
  parse,
  stringify,
  turfCircle,
  gcoord,
  map: {},
  structuredClone,
};
vm.createContext(context);
vm.runInContext(
  source.replace(/^import .*;\r?\n/gm, "").replace(/export const /g, "const ") +
    "\nthis.convert = geofenceToFeature;",
  context,
);
const convert = context.convert;
const circle = { id: 1, area: "CIRCLE (19.43 -99.14, 100)" };

test("Legacy geofence without attributes and theme still produces a usable feature", () => {
  const feature = convert(undefined, circle);
  assert.equal(feature.geometry.type, "Polygon");
  assert.equal(feature.properties.color, "#1E88FF");
  assert.equal(feature.properties.width, 2);
});
test("Theme fallback and explicit styles preserve zero opacity/width", () => {
  assert.equal(
    convert({ palette: { primary: { main: "#abcdef" } } }, circle).properties
      .color,
    "#abcdef",
  );
  const line = convert(
    {},
    {
      area: "LINESTRING (19.43 -99.14, 19.44 -99.13)",
      attributes: { color: "#123456", mapLineOpacity: 0, mapLineWidth: 0 },
    },
  );
  assert.equal(line.geometry.type, "LineString");
  assert.equal(line.properties.color, "#123456");
  assert.equal(line.properties.opacity, 0);
  assert.equal(line.properties.width, 0);
});
test("Missing or malformed areas are rejected before they reach MapLibre", () => {
  for (const item of [
    undefined,
    null,
    {},
    { area: "" },
    { area: "INVALID" },
    { area: "CIRCLE (NaN 0, 1)" },
    { area: "CIRCLE (0 0, -1)" },
    { area: "CIRCLE (91 0, 1)" },
  ])
    assert.equal(convert({}, item), null);
});
test("Legacy polygon coordinates retain latitude/longitude conversion", () => {
  const feature = convert(
    {},
    { area: "POLYGON ((19 -99, 19 -98, 20 -98, 19 -99))", attributes: null },
  );
  assert.equal(feature.geometry.type, "Polygon");
  assert.equal(feature.geometry.coordinates[0][0][0], -99);
  assert.equal(feature.geometry.coordinates[0][0][1], 19);
});
