import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import {
  createTenantWhatsappService,
  normalizeEvolutionQr,
  registerTenantWhatsappRoutes,
} from "./tenant-whatsapp.js";

const png =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aRf8AAAAASUVORK5CYII=";
const rows = () =>
  new Map([
    [
      1,
      {
        id: 1,
        owner_user_id: 1,
        status: "active",
        evolution_instance: "vigilateh",
        evolution_api_key: null,
        evolution_status: "open",
      },
    ],
    [
      2,
      {
        id: 2,
        owner_user_id: 21,
        status: "active",
        evolution_instance: "tenant-2-wa",
        evolution_api_key: "tenant-two-secret",
        evolution_status: "close",
      },
    ],
    [
      3,
      {
        id: 3,
        owner_user_id: 31,
        status: "suspended",
        evolution_instance: "tenant-3-wa",
        evolution_api_key: "tenant-three-secret",
      },
    ],
    [
      4,
      {
        id: 4,
        owner_user_id: 41,
        status: "active",
        evolution_instance: null,
        evolution_api_key: null,
      },
    ],
  ]);
function fixture() {
  const tenants = rows();
  const calls = [];
  const emergencyEvents = [];
  const state = {
    upstreamStatus: 200,
    connection: "close",
    exists: true,
    badQr: false,
    down: false,
    dryRun: false,
  };
  const config = {
    evolutionUrl: "http://evolution.fixture",
    evolutionInstance: "vigilateh",
    evolutionApiKey: "principal-global-secret",
    dryRun: false,
    serviceToken: "internal-service-token",
    emergencyCalls: {
      enqueueEvent: async (event) => emergencyEvents.push(event),
    },
  };
  const pool = {
    query: async (sql, values) => {
      if (sql.startsWith("SELECT NOT EXISTS"))
        return { rows: [{ allowed: true }] };
      if (sql.startsWith("SELECT id,status"))
        return {
          rows: tenants.has(values[0]) ? [{ ...tenants.get(values[0]) }] : [],
        };
      if (sql.startsWith("UPDATE tc_tenants SET evolution_status")) {
        tenants.get(values[0]).evolution_status = values[1];
        return { rows: [] };
      }
      if (sql.startsWith("UPDATE tc_tenants SET evolution_instance")) {
        const tenant = tenants.get(values[0]);
        tenant.evolution_instance ||= values[1];
        tenant.evolution_api_key ||= values[2];
        return { rows: [{ ...tenant }] };
      }
      if (sql.startsWith("SELECT phone FROM tc_users"))
        return { rows: [{ phone: "+525550100100" }] };
      if (sql.startsWith("SELECT u.phone")) {
        if (values[0] !== 21 || values[1] !== 201) return { rows: [] };
        return {
          rows: [
            {
              phone: "+525550100121",
              tenant_id: 2,
              attributes: {
                whatsappEnabled: true,
                whatsappExpiresAt: "2099-01-01T00:00:00Z",
                whatsappEvents: ["ignitionOn"],
                whatsappDevices: [201],
              },
            },
          ],
        };
      }
      throw new Error("Unexpected fixture query: " + sql);
    },
  };
  const request = async (url, options) => {
    calls.push({ url, options });
    assert(options.signal instanceof AbortSignal);
    assert.equal(options.redirect, "error");
    if (state.down) throw new Error("private-provider-url-and-key");
    if (state.upstreamStatus !== 200)
      return Response.json(
        { error: "private-upstream-secret" },
        { status: state.upstreamStatus },
      );
    if (url.includes("connectionState"))
      return state.exists
        ? Response.json({ instance: { state: state.connection } })
        : Response.json({}, { status: 404 });
    if (url.endsWith("/instance/create")) {
      state.exists = true;
      return Response.json({ qrcode: { base64: png } }, { status: 201 });
    }
    if (url.includes("/connect/"))
      return Response.json({
        base64: state.badQr ? "data:image/svg+xml;base64,bad" : png,
      });
    return Response.json({ accepted: true });
  };
  return {
    tenants,
    calls,
    emergencyEvents,
    state,
    config,
    pool,
    request,
    service: createTenantWhatsappService({ pool, config, request }),
  };
}

test("Geofence fallback uses principal only when tenant has no configured instance", async () => {
  const f = fixture();
  await assert.rejects(
    f.service.sendWhatsApp(4, "+525550100100", "No fallback"),
  );
  await f.service.sendWhatsApp(4, "+525550100100", "Geofence QA", {
    fallbackPrincipal: true,
  });
  assert(f.calls.at(-1).url.endsWith("/message/sendText/vigilateh"));
  await f.service.sendWhatsApp(2, "+525550100100", "Own instance", {
    fallbackPrincipal: true,
  });
  assert(f.calls.at(-1).url.endsWith("/message/sendText/tenant-2-wa"));
});
test("Tenant WhatsApp sender isolates instance keys, preserves principal environment credentials, and fails closed", async () => {
  const f = fixture();
  await f.service.sendWhatsApp(1, "+525550100100", "Principal");
  await f.service.sendWhatsApp(2, "+525550100121", "Tenant two");
  assert.equal(f.calls[0].options.headers.apikey, "principal-global-secret");
  assert(f.calls[0].url.endsWith("/sendText/vigilateh"));
  assert.equal(f.calls[1].options.headers.apikey, "tenant-two-secret");
  assert(f.calls[1].url.endsWith("/sendText/tenant-2-wa"));
  assert.deepEqual(JSON.parse(f.calls[1].options.body), {
    number: "525550100121",
    text: "Tenant two",
  });
  await assert.rejects(
    f.service.sendWhatsApp(null, "+525550100100", "QA"),
    /tenant_context_required/,
  );
  await assert.rejects(
    f.service.sendWhatsApp(3, "+525550100100", "QA"),
    /tenant_suspended/,
  );
  await assert.rejects(
    f.service.sendWhatsApp(4, "+525550100100", "QA"),
    /whatsapp_not_configured/,
  );
  await assert.rejects(
    f.service.sendWhatsApp(2, "bad-number", "QA"),
    /Teléfono inválido/,
  );
  assert.equal(f.calls.length, 2);
  f.config.dryRun = true;
  assert.deepEqual(await f.service.sendWhatsApp(2, "+525550100100", "QA"), {
    sent: false,
    accepted: false,
    dryRun: true,
  });
  assert.equal(f.calls.length, 2);
});

test("Existing connected instance never gets restarted or recreated; normalized status never discloses keys", async () => {
  const f = fixture();
  f.state.connection = "open";
  assert.deepEqual(await f.service.connect(1), {
    alreadyConnected: true,
    state: "open",
  });
  assert(f.calls.every(({ url }) => url.includes("connectionState")));
  const status = await f.service.status(2);
  assert.equal(status.state, "open");
  assert.equal(status.evolutionReachable, true);
  assert.equal(status.configured, true);
  assert(!JSON.stringify(status).includes("secret"));
  f.state.down = true;
  const down = await f.service.status(2);
  assert.equal(down.state, "disconnected");
  assert.equal(down.evolutionReachable, false);
  assert(!JSON.stringify(down).includes("private-provider"));
});

test("Missing instance gets an independent random key, one concurrent creation, and valid QR; unauthorized is never recreated", async () => {
  const f = fixture();
  f.state.exists = false;
  const [a, b] = await Promise.all([
    f.service.connect(4),
    f.service.connect(4),
  ]);
  assert.equal(a.qr, png);
  assert.deepEqual(a, b);
  const tenant = f.tenants.get(4);
  assert.equal(tenant.evolution_instance, "tenant-4-wa");
  assert.match(tenant.evolution_api_key, /^[a-f0-9]{64}$/);
  assert.notEqual(tenant.evolution_api_key, f.config.evolutionApiKey);
  const creates = f.calls.filter(({ url }) => url.endsWith("/instance/create"));
  assert.equal(creates.length, 1);
  assert.equal(creates[0].options.headers.apikey, "principal-global-secret");
  assert.equal(
    JSON.parse(creates[0].options.body).token,
    tenant.evolution_api_key,
  );
  assert.equal(tenant.evolution_status, "connecting");
  f.calls.length = 0;
  f.state.upstreamStatus = 403;
  await assert.rejects(f.service.connect(2), /whatsapp_connection_unavailable/);
  assert.equal(f.calls.length, 1);
  assert(!f.calls.some(({ url }) => url.endsWith("/instance/create")));
});

test("QR accepts only PNG, QR read never provisions, logout uses only its tenant key and rate limits are sanitized", async () => {
  const f = fixture();
  assert.equal(
    normalizeEvolutionQr({ qrcode: { base64: png.split(",")[1] } }),
    png,
  );
  for (const value of [
    "data:image/svg+xml;base64,bad",
    "data:image/png;base64,dGVzdA==",
    null,
  ])
    assert.throws(
      () => normalizeEvolutionQr({ base64: value }),
      /no_se_pudo_generar_qr/,
    );
  f.state.exists = false;
  await assert.rejects(f.service.qr(2), /whatsapp_connection_unavailable/);
  assert.equal(f.calls.length, 1);
  f.state.exists = true;
  f.calls.length = 0;
  assert.deepEqual(await f.service.disconnect(2), {
    disconnected: true,
    state: "close",
  });
  assert.equal(f.calls[0].options.method, "DELETE");
  assert.equal(f.calls[0].options.headers.apikey, "tenant-two-secret");
  f.state.upstreamStatus = 429;
  await assert.rejects(
    f.service.sendWhatsApp(2, "+525550100100", "QA"),
    (error) =>
      error.status === 429 && error.message === "whatsapp_rate_limited",
  );
});

async function appFixture() {
  const f = fixture();
  const app = express();
  app.use(express.json());
  const audits = [];
  const authenticate = (req, res, next) => {
    const who = req.get("X-Fixture-Role");
    if (!who) return res.status(401).json({ error: "login" });
    req.user = { id: 21, role: who };
    next();
  };
  registerTenantWhatsappRoutes(app, {
    ...f,
    authenticate,
    requireTenantAdmin: (req, res, next) =>
      req.user.role === "ADMIN"
        ? next()
        : res.status(403).json({ error: "admin required" }),
    resolveTenantId: () => 2,
    audit: async (_req, action, metadata) => audits.push({ action, metadata }),
  });
  app.use((error, _req, res, _next) => {
    void _next;
    res
      .status(error.status || 500)
      .json({ error: error.status ? error.message : "Internal error" });
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  return {
    ...f,
    audits,
    url: "http://127.0.0.1:" + server.address().port,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test("Tenant WhatsApp routes enforce admin context, never accept a test destination, and audit no secrets", async () => {
  const f = await appFixture();
  try {
    const route = f.url + "/api/admin/tenant/whatsapp";
    assert.equal((await fetch(route + "/status")).status, 401);
    assert.equal(
      (
        await fetch(route + "/status", {
          headers: { "X-Fixture-Role": "VIEWER" },
        })
      ).status,
      403,
    );
    const status = await fetch(route + "/status?tenantId=1", {
      headers: { "X-Fixture-Role": "ADMIN" },
    });
    assert.equal(status.status, 200);
    assert.equal(status.headers.get("cache-control"), "no-store");
    assert.equal((await status.json()).tenantId, 2);
    const response = await fetch(route + "/test", {
      method: "POST",
      headers: {
        "X-Fixture-Role": "ADMIN",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ tenantId: 1, phone: "+525550100999" }),
    });
    assert.equal(response.status, 200);
    const send = f.calls.find(({ url }) => url.includes("sendText"));
    assert.equal(JSON.parse(send.options.body).number, "525550100100");
    assert.equal(send.options.headers.apikey, "tenant-two-secret");
    assert(!JSON.stringify(f.audits).includes("secret"));
    assert(!JSON.stringify(f.audits).includes("52555"));
  } finally {
    await f.close();
  }
});

test("Internal notifications require exact service token and server relationships/preferences, never trust tenant or phone payload", async () => {
  const f = await appFixture();
  try {
    const post = (body, authorization = "Bearer internal-service-token") =>
      fetch(f.url + "/api/internal/tenant-whatsapp", {
        method: "POST",
        headers: {
          Authorization: authorization,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
    const body = {
      userId: 21,
      deviceId: 201,
      type: "ignitionOn",
      message: "QA",
      tenantId: 1,
      phone: "+525550100999",
    };
    assert.equal(
      (await post(body, "Bearer internal-service-token-wrong")).status,
      401,
    );
    assert.equal((await post({ ...body, userId: 31 })).status, 403);
    assert.equal((await post({ ...body, deviceId: 301 })).status, 403);
    assert.equal((await post({ ...body, type: "ignitionOff" })).status, 403);
    assert.equal(f.calls.length, 0);
    assert.equal((await post(body)).status, 200);
    assert.equal(f.calls.length, 1);
    assert(f.calls[0].url.endsWith("sendText/tenant-2-wa"));
    assert.equal(JSON.parse(f.calls[0].options.body).number, "525550100121");
    assert.equal(f.emergencyEvents.at(-1).type, "ignitionOn");

    const alarm = {
      ...body,
      type: "alarm",
      rawType: "alarm",
      alarm: "powerCut",
      eventId: 902,
      deviceName: "Vehículo QA",
      eventTime: "2026-12-08T05:30:00Z",
    };
    assert.equal((await post(alarm)).status, 403);
    assert.deepEqual(f.emergencyEvents.at(-1), {
      eventId: 902,
      deviceId: 201,
      deviceName: "Vehículo QA",
      type: "alarm",
      eventTime: "2026-12-08T05:30:00Z",
      attributes: { alarm: "powerCut" },
    });
    assert.equal(
      (
        await post({
          ...body,
          type: "batteryDisconnect",
          rawType: "batteryDisconnect",
          eventId: 903,
        })
      ).status,
      403,
    );
    assert.equal(f.emergencyEvents.at(-1).type, "batteryDisconnect");
  } finally {
    await f.close();
  }
});
