import test from "node:test";
import assert from "node:assert/strict";
import { privateValue } from "./audit-routes.js";
test("Audit masking preserves SQL timestamps while masking contacts", () => {
  const value = privateValue({
    occurred_at: new Date("2026-10-15T05:00:00Z"),
    before: {
      phone: "+525550100100",
      updated: new Date("2026-10-14T05:00:00Z"),
    },
  });
  assert.equal(value.occurred_at, "2026-10-15T05:00:00.000Z");
  assert.equal(value.before.updated, "2026-10-14T05:00:00.000Z");
  assert.equal(value.before.phone, "***0100");
});
