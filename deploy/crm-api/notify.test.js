import test from "node:test";
import assert from "node:assert/strict";
import { createNotifyTransport } from "./notify.js";

test("Tenant-aware notification transport never falls back to a different sender", async () => {
  const calls = [];
  const env = {
    EVOLUTION_URL: "http://global.fixture",
    EVOLUTION_API_KEY: "global-secret",
    EVOLUTION_INSTANCE: "vigilateh",
  };
  const notify = createNotifyTransport(
    env,
    () => {
      throw new Error("global fallback forbidden");
    },
    {
      requireTenant: true,
      sendWhatsApp: async (...args) => {
        calls.push(args);
        return { sent: true };
      },
    },
  );
  await notify({
    channel: "whatsapp",
    tenantId: 2,
    client: { phone: "+525550100100" },
    message: "A",
  });
  await notify({
    channel: "whatsapp",
    client: { tenant_id: 3, phone: "+525550100101" },
    message: "B",
  });
  assert.deepEqual(calls, [
    [2, "+525550100100", "A"],
    [3, "+525550100101", "B"],
  ]);
  await assert.rejects(
    notify({
      channel: "whatsapp",
      client: { phone: "+525550100100" },
      message: "C",
    }),
    /Tenant context required/,
  );
  const unavailable = createNotifyTransport(env, fetch, {
    requireTenant: true,
  });
  await assert.rejects(
    unavailable({
      channel: "whatsapp",
      tenantId: 2,
      client: { phone: "+525550100100" },
      message: "D",
    }),
    /Tenant WhatsApp transport unavailable/,
  );
  assert.equal(calls.length, 2);
});
