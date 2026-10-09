import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./api.js";
test("Commands gateway rejects advanced client / offline / foreign device and records accepted send", async () => {
  const calls = [],
    upstream = [];
  const pool = {
    query: async (sql, args) => {
      calls.push({ sql, args });
      return { rows: [{ id: 42 }], rowCount: 1 };
    },
  };
  const request = async (url, options) => {
    upstream.push({ url, options });
    const admin = options.headers.Authorization === "Bearer admin";
    if (url.includes("/api/session"))
      return Response.json({
        id: admin ? 1 : 2,
        administrator: admin,
        name: "Fixture",
      });
    if (url.endsWith("/api/devices"))
      return Response.json([
        { id: 7, status: "online" },
        { id: 8, status: "offline" },
      ]);
    if (url.includes("/api/commands/types"))
      return Response.json([
        { type: "engineStop" },
        { type: "positionSingle" },
        { type: "custom" },
      ]);
    return new Response(null, { status: 202 });
  };
  const app = createApp({
    pool,
    request,
    config: { traccarUrl: "http://test.invalid", dryRun: true },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const send = (token, body) =>
    fetch("http://127.0.0.1:" + server.address().port + "/api/commands/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(body),
    });
  try {
    assert.equal(
      (await send("", { deviceId: 7, type: "engineStop" })).status,
      401,
    );
    assert.equal(
      (
        await send("client", {
          deviceId: 7,
          type: "custom",
          attributes: { data: "RAW" },
        })
      ).status,
      403,
    );
    assert(
      calls.some((c) => c.sql.includes("tc_login_audit") && c.args[0] === 2),
    );
    assert.equal(
      (await send("client", { deviceId: 99, type: "engineStop" })).status,
      403,
    );
    assert.equal(
      (await send("client", { deviceId: 8, type: "engineStop" })).status,
      409,
    );
    const accepted = await send("client", {
      deviceId: 7,
      type: "positionSingle",
      attributes: {},
    });
    assert.equal(accepted.status, 200);
    assert.equal((await accepted.json()).historyId, 42);
    assert(calls.some((c) => c.sql.includes("status='sent'")));
    assert.equal(
      upstream.filter((c) => c.url.endsWith("/api/commands/send")).length,
      1,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
