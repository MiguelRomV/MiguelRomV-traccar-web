import test from "node:test";
import assert from "node:assert/strict";
import { buildMapStyles } from "../../src/map/core/mapStyles.js";
import {
  mirrorMapStyle,
  mirrorTileRequest,
} from "../../src/mirror/mapStyle.js";
test("Public map uses the main map's server provider and origin-only requests", () => {
  const server = { map: "osm", attributes: { activeMapStyles: "osm" } };
  assert.deepEqual(
    mirrorMapStyle(server).style,
    buildMapStyles().find((s) => s.id === "osm").style,
  );
  assert.equal(mirrorMapStyle({}).id, "locationIqStreets");
  assert.equal(
    mirrorMapStyle({
      map: "mapTilerBasic",
      attributes: {
        activeMapStyles: "mapTilerBasic",
        mapTilerKey: "fixture-public-key",
      },
    }).id,
    "mapTilerBasic",
  );
  assert.equal(
    mirrorMapStyle({
      map: "custom",
      mapUrl: "https://example.test/{z}/{x}/{y}.png",
      attributes: { activeMapStyles: "custom" },
    }).id,
    "custom",
  );
  assert.deepEqual(
    mirrorTileRequest("https://tile.openstreetmap.org/1/0/0.png"),
    {
      url: "https://tile.openstreetmap.org/1/0/0.png",
      referrerPolicy: "origin",
      credentials: "omit",
    },
  );
});

test("Public map handles server still loading", () => {
  assert.doesNotThrow(() => mirrorMapStyle(null));
  assert.equal(mirrorMapStyle(null).id, mirrorMapStyle({}).id);
});
