import test from "node:test";
import assert from "node:assert/strict";
import { createCommandService } from "./command-service.js";

test("Service login is shared, cached and refreshed only after authentication rejection", async () => {
  let logins = 0,
    sends = 0;
  const service = createCommandService({
    config: {
      traccarUrl: "http://fixture.invalid",
      serviceAdminEmail: "service@example.test",
      serviceAdminPassword: "fixture-only",
    },
    request: async () => {
      logins++;
      return Response.json(
        { administrator: true },
        {
          headers: {
            "Set-Cookie": `JSESSIONID=service-${logins}; Path=/; HttpOnly`,
          },
        },
      );
    },
  });
  await Promise.all([service.warm(), service.warm()]);
  assert.equal(logins, 1);
  const headers = [];
  const forward = async (route, auth) => {
    headers.push(auth);
    sends++;
    if (sends === 1)
      throw Object.assign(new Error("expired"), { upstreamStatus: 401 });
    return { accepted: true };
  };
  await service.send(forward, { Cookie: "JSESSIONID=caller" }, {});
  assert.equal(logins, 2);
  assert.equal(headers[0].Cookie, "JSESSIONID=service-1");
  assert.equal(headers[1].Cookie, "JSESSIONID=service-2");
  await assert.rejects(
    service.send(
      async () => {
        throw new Error("timeout");
      },
      {},
      {},
    ),
  );
  assert.equal(logins, 2);
});
test("Missing service configuration uses explicit caller fallback; invalid configured service fails closed", async () => {
  const warnings = [];
  const service = createCommandService({
    config: {},
    warn: (s) => warnings.push(s),
  });
  await service.send(
    async (_, auth) => assert.equal(auth.Cookie, "JSESSIONID=caller"),
    { Cookie: "JSESSIONID=caller" },
    {},
  );
  assert.equal(warnings.length, 1);
  const invalid = createCommandService({
    config: {
      traccarUrl: "http://fixture.invalid",
      serviceAdminEmail: "service@example.test",
      serviceAdminPassword: "fixture-only",
    },
    request: async () => new Response(null, { status: 401 }),
  });
  await assert.rejects(invalid.warm(), { status: 503 });
});
