import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeAudit, requestAudit } from "./audit-writer.js";
import { detectAuditAlerts } from "./audit-verify.js";
import { auditDiff } from "../../src/super/auditDiff.js";

test("Audit session correlation ignores cookie order and revocation epoch without storing credentials", () => {
  const first = {
    headers: { cookie: "vigilateh_epoch=0; JSESSIONID=private" },
    cookies: { JSESSIONID: "private" },
  };
  const second = {
    headers: { cookie: "JSESSIONID=private; vigilateh_epoch=9" },
    cookies: { JSESSIONID: "private" },
  };
  const a = requestAudit(first, "auth.login.success").session_id;
  assert.equal(a, requestAudit(second, "auth.logout").session_id);
  assert.equal(a.length, 32);
  assert.equal(a.includes("private"), false);
  assert.equal(
    requestAudit({ headers: {} }, "auth.login.failed").session_id,
    null,
  );
});
test("Audit flattens nested attributes and aligns SQL/native names for before/after", () => {
  const rows = auditDiff(
    { uniqueid: "12345678", attributes: { vehicleColor: "#000000" } },
    {
      request: {
        uniqueId: "12345678",
        attributes: { vehicleColor: "#FFFFFF" },
      },
    },
  );
  assert.equal(rows.find((r) => r.field === "uniqueId").changed, false);
  assert.deepEqual(
    rows.find((r) => r.field === "attributes.vehicleColor"),
    {
      field: "attributes.vehicleColor",
      before: "#000000",
      after: "#FFFFFF",
      changed: true,
    },
  );
  assert.equal(
    sanitizeAudit({
      attributes: '{"apiKey":"secret","vehicleColor":"#FFFFFF"}',
    }).attributes.apiKey,
    undefined,
  );
});
test("Audit redacts nested credentials, custom command bodies and bearer URLs", () => {
  const clean = sanitizeAudit({
    password: "secret",
    qr: "secret",
    pairingCode: "secret",
    eventHeader: "secret",
    totpKey: "secret",
    when: new Date("2026-10-14T06:00:00Z"),
    salt: "salt",
    attributes: {
      data: "password command",
      vehicleColor: "#0A76C4",
      token: "secret",
    },
    before: { email: "a@example.invalid" },
    url: "https://example.invalid/?access_token=secret",
    header: "Bearer secret",
  });
  assert.equal(JSON.stringify(clean).includes("secret"), false);
  assert.equal(clean.attributes.vehicleColor, "#0A76C4");
  assert(clean.before.email);
  assert.equal(clean.when, "2026-10-14T06:00:00.000Z");
});
test("Audit alert thresholds, timezone, reason and financial requirements", () => {
  const now = new Date("2026-10-14T07:00:00Z"),
    base = {
      actor_id: 1,
      actor_role: "ADMIN",
      result: "exito",
      occurred_at: now.toISOString(),
      after: {},
    };
  const events = [
    ...Array.from({ length: 10 }, (_, i) => ({
      ...base,
      id: String(i),
      action: "device.move",
    })),
    { ...base, id: "cut", action: "command.engine.cut", reason: null },
    {
      ...base,
      id: "invoice",
      action: "invoice.create",
      after: { amount: 100 },
    },
    {
      ...base,
      id: "paid",
      action: "payment.register",
      after: { amount: 100, folio: "A1" },
    },
    { ...base, id: "super", actor_role: "SUPER_ADMIN", action: "user.edit" },
  ];
  const alerts = detectAuditAlerts(events, now);
  assert(alerts.some((a) => a.rule === "device_moves"));
  assert(alerts.some((a) => a.eventId === "cut"));
  assert(alerts.some((a) => a.eventId === "invoice"));
  assert(!alerts.some((a) => a.eventId === "paid"));
  assert(alerts.some((a) => a.eventId === "super"));
});
