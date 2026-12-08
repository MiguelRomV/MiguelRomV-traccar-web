import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./api.js";
test("Video stubs are admin only and never report footage available", async () => {
  const app = createApp({
    pool: { query: async () => ({ rows: [], rowCount: 0 }) },
    config: { bffEnabled: false, traccarUrl: "http://test.invalid" },
    request: async (_url, options) =>
      Response.json({
        id: 1,
        administrator: options.headers.Authorization === "Bearer admin",
      }),
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  try {
    for (const [path, expected] of [
      ["devices", []],
      ["events", { items: [], total: 0 }],
      ["history", { segments: [], available: false }],
      ["settings/7", {}],
    ]) {
      for (const [token, status] of [
        ["", 401],
        ["client", 403],
        ["admin", 200],
      ]) {
        const response = await fetch(
          "http://127.0.0.1:" + server.address().port + "/api/video/" + path,
          { headers: token ? { Authorization: "Bearer " + token } : {} },
        );
        assert.equal(response.status, status);
        if (status === 200) assert.deepEqual(await response.json(), expected);
      }
    }
    for (const [token, status] of [
      ["client", 403],
      ["admin", 501],
    ]) {
      const response = await fetch(
        "http://127.0.0.1:" + server.address().port + "/api/video/settings/7",
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
          },
          body: "{}",
        },
      );
      assert.equal(response.status, status);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
