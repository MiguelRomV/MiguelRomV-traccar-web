import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./api.js";
const png =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aRf8AAAAASUVORK5CYII=";
async function fixture() {
  const controls = {
      state: "close",
      down: false,
      qr: png,
      postUnsupported: false,
    },
    calls = [];
  const app = createApp({
    pool: { query: async () => ({ rows: [] }) },
    config: {
      bffEnabled: false,
      traccarUrl: "http://traccar.fixture",
      evolutionUrl: "http://evolution.fixture",
      evolutionApiKey: "fixture-key",
      evolutionInstance: "vigilateh",
    },
    request: async (url, options) => {
      if (url.startsWith("http://traccar.fixture"))
        return Response.json({
          id: 1,
          administrator: options.headers.Authorization === "Bearer admin",
        });
      calls.push({ path: new URL(url).pathname, method: options.method });
      assert.equal(options.headers.apikey, "fixture-key");
      assert(options.signal instanceof AbortSignal);
      assert.equal(options.redirect, "error");
      if (controls.down) throw new DOMException("timeout", "TimeoutError");
      if (url.includes("connectionState"))
        return Response.json({ instance: { state: controls.state } });
      if (controls.postUnsupported && options.method === "POST")
        return Response.json({}, { status: 405 });
      return Response.json({ base64: controls.qr });
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  return {
    controls,
    calls,
    url: "http://127.0.0.1:" + server.address().port,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
test("WhatsApp requires admin, normalizes states, fails closed without disclosing upstream secrets", async () => {
  const f = await fixture();
  try {
    const get = (token) =>
      fetch(f.url + "/api/admin/whatsapp/status", {
        headers: token ? { Authorization: "Bearer " + token } : {},
      });
    assert.equal((await get()).status, 401);
    assert.equal((await get("client")).status, 403);
    assert.equal(
      (
        await fetch(f.url + "/api/admin/whatsapp/reconnect", {
          method: "POST",
          headers: { Authorization: "Bearer client" },
        })
      ).status,
      403,
    );
    assert.equal(f.calls.length, 0);
    for (const state of ["open", "close", "connecting", "unexpected"]) {
      f.controls.state = state;
      const r = await get("admin");
      assert.equal(r.status, 200);
      assert.equal(r.headers.get("cache-control"), "no-store");
      const body = await r.json();
      assert.equal(body.state, state === "unexpected" ? "unknown" : state);
      assert.equal(body.evolutionReachable, true);
      assert.equal(body.instanceName, "vigilateh");
      assert.equal(body.number, "2382192708");
      assert(!JSON.stringify(body).includes("fixture-key"));
    }
    f.controls.down = true;
    const body = await (await get("admin")).json();
    assert.equal(body.state, "unknown");
    assert.equal(body.evolutionReachable, false);
  } finally {
    await f.close();
  }
});
test("WhatsApp reconnect handles QR, already connected, GET compatibility, malformed payload and outage", async () => {
  const f = await fixture();
  try {
    const post = () =>
      fetch(f.url + "/api/admin/whatsapp/reconnect", {
        method: "POST",
        headers: { Authorization: "Bearer admin" },
      });
    let r = await post();
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { qr: png, expiresIn: 60 });
    f.controls.state = "open";
    assert.deepEqual(await (await post()).json(), { alreadyConnected: true });
    f.controls.state = "close";
    f.controls.postUnsupported = true;
    assert.equal((await post()).status, 200);
    assert(
      f.calls.some((c) => c.path.includes("/connect/") && c.method === "GET"),
    );
    f.controls.qr = "data:image/svg+xml;base64,invalid";
    r = await post();
    assert.equal(r.status, 502);
    assert.deepEqual(await r.json(), { error: "no_se_pudo_generar_qr" });
    f.controls.down = true;
    assert.equal((await post()).status, 502);
  } finally {
    await f.close();
  }
});
