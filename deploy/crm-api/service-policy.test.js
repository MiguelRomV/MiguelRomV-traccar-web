import test from "node:test";
import assert from "node:assert/strict";
import {
  serviceState,
  serviceNativeUser,
  serviceGuard,
  mexicoDay,
} from "./service-policy.js";
test("Service timeline uses Mexico dates, full grace day and suspension at D+2 midnight", () => {
  const user = { expirationTime: "2026-10-16T05:59:59Z", attributes: {} };
  for (const [day, type] of [
    [12, "3d"],
    [13, "2d"],
    [14, "1d"],
    [15, "today"],
    [16, "grace"],
  ])
    assert.equal(
      serviceState(user, new Date(`2026-10-${day}T18:00:00Z`)).reminderType,
      type,
    );
  assert.equal(
    serviceState(user, new Date("2026-10-17T05:59:59Z")).suspended,
    false,
  );
  assert.equal(
    serviceState(user, new Date("2026-10-17T06:00:00Z")).suspended,
    true,
  );
  assert.equal(mexicoDay("2026-10-16T05:59:59Z"), "2026-10-15");
  const native = serviceNativeUser(user);
  assert.equal(native.expirationTime, null);
  assert.equal(
    serviceState(native, new Date("2026-10-17T06:00:00Z")).suspended,
    true,
  );
  assert.equal(
    serviceState(
      { ...user, attributes: { is_super_admin: true } },
      new Date("2026-10-17T06:00:00Z"),
    ).suspended,
    false,
  );
});
test("Suspended sessions may read me/help/logout only and cannot clear billing fields through native payload", () => {
  for (const path of [
    "/api/me",
    "/api/me/reminders/ack",
    "/api/help/content",
    "/api/session",
  ])
    assert.doesNotThrow(() =>
      serviceGuard({ path, tenantContext: { suspended: true } }),
    );
  for (const path of [
    "/api/devices",
    "/api/commands/send",
    "/api/admin/payments/1",
    "/api/session/token",
  ])
    assert.throws(
      () => serviceGuard({ path, tenantContext: { suspended: true } }),
      { status: 403, code: "SUSPENDED" },
    );
  const original = {
    expirationTime: null,
    attributes: {
      serviceBillingManaged: true,
      serviceExpirationTime: "2026-10-16T05:59:59Z",
      suspended: true,
    },
  };
  assert.equal(serviceNativeUser(original).attributes.suspended, true);
  assert.equal(
    serviceNativeUser(original).attributes.serviceExpirationTime,
    "2026-10-16T05:59:59.000Z",
  );
});
