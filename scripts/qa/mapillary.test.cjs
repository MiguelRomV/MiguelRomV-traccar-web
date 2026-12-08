const test = require("node:test");
const assert = require("node:assert/strict");
const helper = import("../../src/map/control/mapillary.js");
const position = { latitude: 18.43, longitude: -97.38 };

test("Mapillary requests the specified bbox and image fields", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => {
    const parsed = new URL(url);
    assert.equal(parsed.hostname, "graph.mapillary.com");
    assert.equal(parsed.searchParams.get("limit"), "1");
    assert.equal(parsed.searchParams.get("access_token"), "qa-token");
    assert.deepEqual(parsed.searchParams.get("bbox").split(",").map(Number), [
      -97.38 - 0.002,
      18.43 - 0.002,
      -97.38 + 0.002,
      18.43 + 0.002,
    ]);
    return Response.json({
      data: [
        { id: "123", thumb_1024_url: "https://example.invalid/photo.jpg" },
      ],
    });
  });
  assert.equal(
    (await (await helper).fetchStreetImage(position, "qa-token")).status,
    "ok",
  );
});

test("empty coverage and absent token are explicit", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ data: [] }));
  const { fetchStreetImage } = await helper;
  assert.equal((await fetchStreetImage(position, "qa-token")).status, "empty");
  assert.equal((await fetchStreetImage(position, "")).status, "auth");
});

test("401, 403 and OAuth 190 are token errors", async (t) => {
  const { fetchStreetImage } = await helper;
  for (const status of [401, 403, 400]) {
    const mock = t.mock.method(globalThis, "fetch", async () =>
      Response.json({ error: { code: 190 } }, { status }),
    );
    assert.equal((await fetchStreetImage(position, "qa-token")).status, "auth");
    mock.mock.restore();
  }
});

test("rate limits are distinct so the UI can retain its cached image", async (t) => {
  const { fetchStreetImage } = await helper;
  for (const [status, code] of [
    [429, 0],
    [400, 4],
    [400, 613],
  ]) {
    const mock = t.mock.method(globalThis, "fetch", async () =>
      Response.json({ error: { code } }, { status }),
    );
    assert.equal((await fetchStreetImage(position, "qa-token")).status, "rate");
    mock.mock.restore();
  }
});

test("timeout and cancellation settle without leaking request details", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    (_url, { signal }) =>
      new Promise((_resolve, reject) => {
        const abort = () => reject(new DOMException("Aborted", "AbortError"));
        if (signal.aborted) abort();
        else signal.addEventListener("abort", abort, { once: true });
      }),
  );
  const { fetchStreetImage } = await helper;
  assert.equal(
    (await fetchStreetImage(position, "qa-token", undefined, 5)).status,
    "offline",
  );
  const controller = new AbortController();
  controller.abort();
  assert.equal(
    (await fetchStreetImage(position, "qa-token", controller.signal)).status,
    "cancelled",
  );
});
