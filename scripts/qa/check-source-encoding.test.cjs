const { test } = require("node:test");
const assert = require("node:assert/strict");
const { inspect } = require("../check-source-encoding.cjs");

test("accepts accented Spanish and legitimate Portuguese, French and emoji", () => {
  assert.deepEqual(
    inspect(Buffer.from("Vehículos · CONFIGURAÇÃO · âge · naïve · 🚗")),
    [],
  );
});
test("rejects invalid UTF-8, BOM, replacement characters and C1 controls", () => {
  for (const buffer of [
    Buffer.from([255]),
    Buffer.from([239, 187, 191, 65]),
    Buffer.from("\ufffd"),
    Buffer.from("\u0081"),
  ]) {
    assert.ok(inspect(buffer).length > 0);
  }
});
test("rejects Latin-1 and Windows-1252 corruption, including lost mirror accent", () => {
  for (const text of [
    "sesi\u00c3\u00b3n",
    "Veh\u00ef\u00bf\u00bdculos",
    "\u00e2\u20ac\u2122",
    "veh\u00c3culo",
    "\u00f0\u0178\u0161\u2014",
  ]) {
    assert.ok(inspect(Buffer.from(text)).length > 0);
  }
});
