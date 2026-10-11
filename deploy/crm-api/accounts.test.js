import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./api.js";

test("User contacts: admin only, unique email, optional reset, phone validation and own profile", async () => {
  const users = [
    {
      id: 1,
      name: "Admin QA",
      email: "admin@example.invalid",
      administrator: true,
      phone: "+525550100100",
      attributes: {},
    },
    {
      id: 2,
      name: "PRUEBA QA",
      email: "test@example.invalid",
      phone: "",
      attributes: { role: "VIEWER", preserve: true },
    },
  ];
  const writes = [];
  const pool = {
    query: async (sql, args) => {
      if (sql.includes("lower(email)")) {
        const duplicate = users.some(
          (u) => u.email.toLowerCase() === args[0] && u.id !== args[1],
        );
        return { rowCount: duplicate ? 1 : 0, rows: [] };
      }
      return { rowCount: 1, rows: [{}] };
    },
  };
  const request = async (url, options) => {
    const path = new URL(url).pathname;
    if (path === "/api/session")
      return Response.json(
        users[options.headers.Authorization === "Bearer admin" ? 0 : 1],
      );
    if (path === "/api/users" && options.method !== "POST")
      return Response.json(users);
    const value = JSON.parse(options.body);
    writes.push(value);
    const uid = path === "/api/users" ? 3 : Number(path.split("/").pop());
    const index = users.findIndex((u) => u.id === uid),
      next = { ...value, id: uid };
    if (index < 0) users.push(next);
    else users[index] = next;
    return Response.json({
      ...next,
      password: "not-returned",
      totpKey: "not-returned",
    });
  };
  const app = createApp({
    pool,
    request,
    config: { bffEnabled: false, traccarUrl: "http://qa.invalid" },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const call = (path, body, token = "admin", method = "PUT") =>
    fetch(base + path, {
      method,
      headers: {
        ...(token ? { Authorization: "Bearer " + token } : {}),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  try {
    assert.equal((await call("/api/admin/users/2", {}, "")).status, 401);
    assert.equal((await call("/api/admin/users/2", {}, "client")).status, 403);
    assert.equal(
      (await call("/api/admin/users/2", { email: "ADMIN@example.invalid" }))
        .status,
      409,
    );
    assert.equal(
      (await call("/api/admin/users/2", { email: "bad" })).status,
      400,
    );
    assert.equal(
      (await call("/api/admin/users/2", { phone: "+52 invalid" })).status,
      400,
    );
    assert.equal(
      (await call("/api/admin/users/2", { password: "weak" })).status,
      400,
    );
    let res = await call("/api/admin/users/2", {
      email: "NEW@example.invalid",
      phone: "+525550100101",
    });
    assert.equal(res.status, 200);
    let value = await res.json();
    assert.equal(value.email, "new@example.invalid");
    assert.equal(value.phone, "+525550100101");
    assert.equal(value.attributes.preserve, true);
    assert.ok(!("password" in value));
    assert.ok(!("totpKey" in value));
    assert.ok(!("password" in writes.at(-1)));
    res = await call("/api/admin/users/2", {
      email: "new@example.invalid",
      password: "StrongQA123!",
    });
    assert.equal(res.status, 200);
    assert.equal(writes.at(-1).phone, "+525550100101");
    assert.equal(writes.at(-1).password, "StrongQA123!");
    res = await call(
      "/api/admin/users",
      {
        name: "New QA",
        email: "third@example.invalid",
        phone: "+525550100102",
        password: "StrongQA123!",
        role: "VIEWER",
      },
      "admin",
      "POST",
    );
    assert.equal(res.status, 201);
    assert.equal((await res.json()).phone, "+525550100102");
    res = await call("/api/account/profile", {
      name: "Admin QA",
      phone: "+525550100103",
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).phone, "+525550100103");
  } finally {
    await new Promise((r) => server.close(r));
  }
});
