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
        { type: "apn" },
      ]);
    if (url.includes("/api/commands/send?deviceId="))
      return Response.json([
        { id: 1, type: "positionSingle" },
        { id: 2, type: "custom" },
      ]);
    return new Response(null, { status: 202 });
  };
  const app = createApp({
    pool,
    request,
    config: {
      bffEnabled: false,
      traccarUrl: "http://test.invalid",
      dryRun: true,
    },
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
    const available = (token, deviceId = 7) =>
      fetch(
        "http://127.0.0.1:" +
          server.address().port +
          "/api/commands/send?deviceId=" +
          deviceId,
        { headers: token ? { Authorization: "Bearer " + token } : {} },
      );
    assert.equal((await available("")).status, 401);
    assert.equal((await available("client", 99)).status, 403);
    assert.deepEqual(
      (await (await available("client")).json()).map((command) => command.type),
      ["positionSingle"],
    );
    assert.equal((await (await available("admin")).json()).length, 2);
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
    assert.equal(
      (
        await send("client", {
          deviceId: 7,
          type: "setSpeedLimit",
          attributes: { speed: 80 },
        })
      ).status,
      403,
    );
    assert.equal(
      (await send("admin", { deviceId: 7, type: "apn", attributes: {} }))
        .status,
      200,
    );
    assert.equal(
      (
        await send("client", {
          deviceId: 7,
          type: "engineStop",
          attributes: {},
        })
      ).status,
      200,
    );
    assert(
      calls.some(
        (c) =>
          c.sql.includes("INSERT INTO tc_command_history") &&
          c.args[3] === "Fixture",
      ),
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
      3,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
