import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./api.js";
const future = () => new Date(Date.now() + 7200000).toISOString();
async function fixture() {
  const tokens = [],
    links = [],
    access = [];
  const controls = { access: true, disabled: false };
  const query = async (sql, args = []) => {
    if (sql.startsWith("INSERT INTO tc_mirror_tokens")) {
      const row = {
        id: tokens.length + 1,
        token: args[0],
        creator_user_id: args[1],
        reference_name: args[2],
        expires_at: args[3],
        permissions: args[4],
        created_at: new Date(),
        revoked: false,
      };
      tokens.push(row);
      return { rows: [row] };
    }
    if (sql.startsWith("INSERT INTO tc_mirror_devices")) {
      links.push({ tokenId: args[0], deviceId: args[1] });
      return { rows: [] };
    }
    if (sql.startsWith("INSERT INTO tc_mirror_groups")) return { rows: [] };
    if (sql.startsWith("UPDATE tc_mirror_tokens")) {
      const row = tokens.find(
        (t) => t.token === args[0] && t.creator_user_id === args[1],
      );
      if (row) row.revoked = true;
      return { rows: row ? [row] : [] };
    }
    if (sql.startsWith("SELECT t.*"))
      return {
        rows: sql.includes("WHERE t.token=")
          ? tokens
              .filter((t) => t.token === args[0])
              .map((t) => ({
                ...t,
                creator_name: "Cliente QA",
                creator_disabled: controls.disabled,
              }))
          : tokens
              .filter((t) => t.creator_user_id === args[0])
              .map((t) => ({
                ...t,
                vehicle_count: links.filter((l) => l.tokenId === t.id).length,
                clicks: access.filter((a) => a === t.id).length,
                creator_name: "Cliente QA",
              })),
      };
    if (sql.startsWith("WITH RECURSIVE"))
      return {
        rows: controls.access
          ? links
              .filter((l) => l.tokenId === args[0])
              .map((l) => ({
                id: l.deviceId,
                name: "QA",
                uniqueid: "local-only",
                attributes: '{"vehicleType":"sedan","secret":"never public"}',
                payload: {
                  id: 3,
                  deviceid: l.deviceId,
                  latitude: 19,
                  longitude: -99,
                  fixtime: "2026-10-10T08:00:00",
                  attributes: '{"ignition":true,"password":"not public"}',
                },
              }))
          : [],
      };
    if (sql.startsWith("INSERT INTO tc_mirror_access_log")) {
      access.push(args[0]);
      return { rows: [] };
    }
    if (sql.startsWith("SELECT g.id")) return { rows: [] };
    if (sql.startsWith("SELECT * FROM tc_positions"))
      return {
        rows: [
          {
            id: 3,
            deviceid: 7,
            latitude: 19,
            longitude: -99,
            attributes: '{"secret":"not public"}',
          },
        ],
      };
    if (sql.startsWith("SELECT id,type,eventtime"))
      return {
        rows: [
          {
            id: 4,
            type: "alarm",
            deviceid: 7,
            eventtime: new Date(),
            attributes: '{"alarm":"sos","secret":"not public"}',
          },
        ],
      };
    return { rows: [], rowCount: 0 };
  };
  const request = async (url, options) => {
    const cookie = options.headers.Cookie;
    if (url.endsWith("/api/session"))
      return Response.json(
        cookie === "JSESSIONID=client"
          ? { id: 1, name: "Cliente QA", attributes: {} }
          : { id: 2, name: "Otro", attributes: {} },
      );
    if (url.endsWith("/api/devices"))
      return Response.json([{ id: 7, name: "QA", groupId: 5 }]);
    if (url.endsWith("/api/groups"))
      return Response.json([{ id: 5, name: "Grupo QA" }]);
    return Response.json([]);
  };
  const pool = { query, connect: async () => ({ query, release() {} }) };
  const app = createApp({
    pool,
    request,
    config: {
      bffEnabled: false,
      traccarUrl: "http://fixture.local",
      publicOrigin: "http://localhost:3001",
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const url = "http://127.0.0.1:" + server.address().port;
  const create = (body = {}, cookie = "JSESSIONID=client") =>
    fetch(url + "/api/mirror/create", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: JSON.stringify({
        referenceName: "Temporal QA",
        vehicleIds: [7],
        groupIds: [],
        expiresAt: future(),
        permissions: { readonly: true, showHistory: false, showEvents: false },
        ...body,
      }),
    });
  return {
    url,
    create,
    tokens,
    links,
    access,
    controls,
    close: () => new Promise((r) => server.close(r)),
  };
}
test("Mirror create authenticates, rejects foreign scopes, persists selection and only creator may revoke/list", async () => {
  const f = await fixture();
  try {
    assert.equal((await f.create({}, null)).status, 401);
    assert.equal((await f.create({ vehicleIds: [8] })).status, 403);
    assert.equal((await f.create({ groupIds: [9] })).status, 403);
    const created = await f.create({ vehicleIds: [], groupIds: [5] });
    assert.equal(created.status, 201);
    const body = await created.json();
    assert.match(body.token, /^[a-f0-9]{48}$/);
    assert.equal(f.links[0].deviceId, 7);
    assert(body.url.startsWith("http://localhost:3001/mirror/"));
    assert.equal(
      (
        await fetch(f.url + `/api/mirror/${body.token}/revoke`, {
          method: "POST",
          headers: { Cookie: "JSESSIONID=other" },
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await (
          await fetch(f.url + "/api/mirror/list", {
            headers: { Cookie: "JSESSIONID=other" },
          })
        ).json()
      ).length,
      0,
    );
    assert.equal(
      (
        await fetch(f.url + `/api/mirror/${body.token}/revoke`, {
          method: "POST",
          headers: { Cookie: "JSESSIONID=client" },
        })
      ).status,
      200,
    );
    assert.equal(
      (await fetch(f.url + `/api/mirror/${body.token}/public`)).status,
      404,
    );
  } finally {
    await f.close();
  }
});
test("Mirror public is reusable without cookies, audits accesses, filters fields and enforces expiry/history/events/device scope", async () => {
  const f = await fixture();
  try {
    const t = await (await f.create()).json(),
      base = f.url + `/api/mirror/${t.token}`;
    for (let i = 0; i < 3; i++) {
      const r = await fetch(base + "/public");
      assert.equal(r.status, 200);
      const b = await r.json();
      assert.equal(b.devices[0].position.attributes.password, undefined);
      assert.equal(b.devices[0].position.fixTime, "2026-10-10T08:00:00Z");
      assert.equal(b.devices[0].attributes.secret, undefined);
      assert.equal(r.headers.get("cache-control"), "no-store");
    }
    assert.equal(f.access.length, 3);
    assert.equal((await fetch(base + "/positions?deviceId=8")).status, 403);
    assert.equal(
      (
        await fetch(
          base + "/positions?deviceId=7&from=2026-10-08&to=2026-10-09",
        )
      ).status,
      403,
    );
    assert.equal((await fetch(base + "/positions?deviceId=7")).status, 200);
    assert.equal(
      (await fetch(base + "/events?deviceId=7&from=2026-10-08&to=2026-10-09"))
        .status,
      403,
    );
    f.tokens[0].permissions.showHistory = true;
    f.tokens[0].permissions.showEvents = true;
    assert.equal(
      (
        await fetch(
          base + "/positions?deviceId=7&from=2026-10-08&to=2026-10-09",
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await fetch(
          base + "/positions?deviceId=7&from=2026-01-01&to=2026-10-09",
        )
      ).status,
      400,
    );
    assert.equal(
      (await fetch(base + "/events?deviceId=7&from=2026-10-08&to=2026-10-09"))
        .status,
      200,
    );
    f.controls.access = false;
    assert.equal(
      (
        await fetch(
          base + "/positions?deviceId=7&from=2026-10-08&to=2026-10-09",
        )
      ).status,
      403,
    );
    f.controls.disabled = true;
    assert.equal((await fetch(base + "/public")).status, 404);
    f.controls.disabled = false;
    f.tokens[0].expires_at = new Date(Date.now() - 1);
    const expired = await fetch(base + "/public");
    assert.equal(expired.status, 404);
    assert.equal((await expired.json()).error, "mirror_expired");
    assert.equal(
      (await fetch(f.url + `/api/mirror/${"f".repeat(48)}/public`)).status,
      404,
    );
  } finally {
    await f.close();
  }
});
