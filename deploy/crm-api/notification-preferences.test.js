import assert from "node:assert/strict";
import test from "node:test";
import { createServiceCallWithSessionFallback } from "./notification-preferences.js";

test("notification writes retry with the authenticated session after service-token 401", async () => {
  const calls = [];
  let serviceCalls = 0;
  const req = { auth: { Cookie: "JSESSIONID=active-session" } };
  const call = createServiceCallWithSessionFallback(
    async (path, headers, options) => {
      calls.push({ path, headers, method: options?.method });
      if (headers.Authorization === "Bearer stale-service-token") {
        throw Object.assign(new Error("unauthorized"), { upstreamStatus: 401 });
      }
      return { ok: true };
    },
    () => {
      serviceCalls += 1;
      return { Authorization: "Bearer stale-service-token" };
    },
  );

  await call(req, "/api/notifications", { method: "POST" });
  await call(req, "/api/permissions", { method: "POST" });

  assert.equal(serviceCalls, 1);
  assert.deepEqual(
    calls.map(({ path, headers }) => [path, headers]),
    [
      ["/api/notifications", { Authorization: "Bearer stale-service-token" }],
      ["/api/notifications", req.auth],
      ["/api/permissions", req.auth],
    ],
  );
});

test("notification writes do not retry service-token errors other than 401", async () => {
  let calls = 0;
  const req = { auth: { Cookie: "JSESSIONID=active-session" } };
  const call = createServiceCallWithSessionFallback(
    async () => {
      calls += 1;
      throw Object.assign(new Error("forbidden"), {
        upstreamStatus: 403,
      });
    },
    () => ({ Authorization: "Bearer service-token" }),
  );

  await assert.rejects(call(req, "/api/notifications"), /forbidden/);
  assert.equal(calls, 1);
});

test("notification writes do not retry when the selected credentials are the user session", async () => {
  let calls = 0;
  const req = { auth: { Cookie: "JSESSIONID=active-session" } };
  const call = createServiceCallWithSessionFallback(
    async () => {
      calls += 1;
      throw Object.assign(new Error("session expired"), {
        upstreamStatus: 401,
      });
    },
    () => req.auth,
  );

  await assert.rejects(call(req, "/api/notifications"), /session expired/);
  assert.equal(calls, 1);
});
