import test from "node:test";
import assert from "node:assert/strict";
import { managerPresentation } from "./manager-device-editor.js";
test("Manager presentation accepts only the five editable fields", () => {
  const body = {
    name: "Moto",
    vehicleType: "moto-sport",
    vehicleSize: 1.25,
    vehicleColor: "#0A76C4",
    notes: "Visible",
  };
  assert.equal(managerPresentation(body), body);
  for (const field of [
    "uniqueId",
    "model",
    "phone",
    "groupId",
    "assignedClientId",
    "tenant_id",
    "attributes",
    "disabled",
  ]) {
    assert.throws(
      () => managerPresentation({ ...body, [field]: "forbidden" }),
      { status: 400 },
    );
  }
  for (const body of [
    {},
    { name: " " },
    { vehicleSize: 2 },
    { vehicleColor: "red" },
    { notes: "x".repeat(501) },
    [],
  ])
    assert.throws(() => managerPresentation(body), { status: 400 });
});
