import http from "node:http";
import { Buffer } from "node:buffer";
import { randomUUID, createHash } from "node:crypto";
import { WebSocketServer } from "ws";
import ExcelJS from "exceljs";
import { createApp } from "./api.js";

export async function bffFixture(configOverrides = {}) {
  const sessions = new Map(),
    grants = new Map(),
    epochs = new Map(),
    audits = [];
  const controls = {
    authUnavailable: false,
    disabled: false,
    dbUnavailable: false,
  };
  const query = async (sql, args = []) => {
    if (controls.dbUnavailable) throw new Error("QA database unavailable");
    if (sql.includes("SELECT COALESCE(r.epoch"))
      return {
        rows: [
          {
            epoch: String(epochs.get(args[0]) || 0),
            disabled: controls.disabled,
          },
        ],
      };
    if (sql.startsWith("SELECT epoch::text"))
      return {
        rows: grants.has(args[0])
          ? [{ epoch: String(grants.get(args[0]).epoch) }]
          : [],
      };
    if (sql.startsWith("INSERT INTO tc_bff_sessions")) {
      grants.set(args[0], { userId: args[1], epoch: String(args[2]) });
      return { rows: [] };
    }
    if (sql.startsWith("INSERT INTO tc_session_revocations")) {
      if (String(epochs.get(args[0]) || 0) !== args[1]) return { rows: [] };
      const value = (epochs.get(args[0]) || 0) + 1;
      epochs.set(args[0], value);
      return { rows: [{ epoch: String(value) }] };
    }
    if (sql.startsWith("UPDATE tc_bff_sessions")) {
      grants.get(args[0]).epoch = String(args[1]);
      return { rows: [] };
    }
    if (sql.startsWith("DELETE FROM tc_bff_sessions")) {
      grants.delete(args[0]);
      return { rows: [] };
    }
    if (sql.includes("tc_login_audit")) {
      audits.push(args);
      return { rows: [] };
    }
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return { rows: [] };
    return { rows: [], rowCount: 0 };
  };
  const pool = { query, connect: async () => ({ query, release() {} }) };
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet("QA").addRow(["Vehículo", "Distancia"]);
  const xlsx = Buffer.from(await workbook.xlsx.writeBuffer());
  const user = {
    id: 1,
    name: "Cliente BFF QA",
    administrator: false,
    attributes: {},
    latitude: 19.43,
    longitude: -99.14,
    zoom: 12,
  };
  const upstream = http.createServer(async (req, res) => {
    const pathname = new URL(req.url, "http://fixture.local").pathname;
    const reply = (status, data, headers = {}) => {
      res.writeHead(status, { "Content-Type": "application/json", ...headers });
      res.end(JSON.stringify(data));
    };
    if (pathname === "/api/session") {
      if (controls.authUnavailable)
        return reply(503, { error: "fixture_unavailable" });
      if (req.method === "POST") {
        for await (const _chunk of req) void _chunk;
        const key = "JSESSIONID=" + randomUUID();
        sessions.set(key, user);
        return reply(200, user, { "Set-Cookie": key + "; Path=/; HttpOnly" });
      }
      const key = req.headers.cookie
        ?.split(";")
        .map((s) => s.trim())
        .find((s) => s.startsWith("JSESSIONID="));
      if (req.method === "DELETE") {
        sessions.delete(key);
        return reply(204, null);
      }
      return sessions.has(key)
        ? reply(200, user)
        : reply(401, { error: "no_session" });
    }
    if (pathname === "/api/events/900")
      return reply(200, {
        privileged: req.headers.authorization === "Bearer qa-service",
        cookieForwarded: Boolean(req.headers.cookie),
      });
    if (pathname === "/api/devices")
      return reply(200, [{ id: 7, name: "Vehículo BFF QA" }]);
    if (pathname === "/api/forbidden-data")
      return reply(403, { error: "device_scope_denied" });
    if (pathname === "/api/missing-data")
      return reply(404, { error: "resource_missing" });
    if (pathname === "/api/upstream-server-error")
      return reply(500, { error: "internal_failure" });
    if (pathname === "/api/server") return reply(200, { attributes: {} });
    if (pathname === "/api/cookie-refresh") {
      const cookie = req.headers.cookie
        .split(";")
        .map((c) => c.trim())
        .find((c) => c.startsWith("JSESSIONID="));
      return reply(
        200,
        { refreshed: true },
        { "Set-Cookie": cookie + "; Path=/; HttpOnly" },
      );
    }
    if (pathname.startsWith("/api/reports/")) {
      res.writeHead(200, {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": "attachment; filename=qa.xlsx",
      });
      return res.end(xlsx);
    }
    if (pathname.endsWith(".m3u8")) {
      res.writeHead(200, { "Content-Type": "application/vnd.apple.mpegurl" });
      res.write("#EXTM3U\n");
      return setTimeout(() => res.end("#EXTINF:2,\nsegment.ts\n"), 50);
    }
    if (pathname.endsWith(".ts")) {
      res.writeHead(200, { "Content-Type": "video/mp2t" });
      return res.end(Buffer.from([0x47, 0, 1, 2, 3]));
    }
    if (req.method !== "GET") {
      const data = [];
      for await (const chunk of req) data.push(chunk);
      const body = Buffer.concat(data);
      return reply(200, {
        length: body.length,
        sha256: createHash("sha256").update(body).digest("hex"),
        host: req.headers.host,
        contentType: req.headers["content-type"],
      });
    }
    return reply(404, { error: "not_found" });
  });
  const upstreamWs = new WebSocketServer({
    server: upstream,
    path: "/api/socket",
  });
  controls.broadcast = (value) => {
    for (const socket of upstreamWs.clients) socket.send(JSON.stringify(value));
  };
  upstreamWs.on("connection", (socket) => {
    socket.send(JSON.stringify({ devices: [{ id: 7, name: "QA" }] }));
    socket.on("message", (message) => socket.send(message));
  });
  upstream.listen(0, "127.0.0.1");
  await new Promise((r) => upstream.once("listening", r));
  const app = createApp({
    pool,
    config: {
      traccarUrl: "http://127.0.0.1:" + upstream.address().port,
      dryRun: true,
      ...configOverrides,
    },
  });
  const server = http.createServer(app);
  app.locals.bff.attach(server);
  server.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const url = "http://127.0.0.1:" + server.address().port;
  const login = async () => {
    const response = await fetch(url + "/api/session", {
      method: "POST",
      body: new URLSearchParams({
        email: "qa@example.test",
        password: "fixture-only",
      }),
    });
    return response.headers
      .getSetCookie()
      .map((s) => s.split(";")[0])
      .join("; ");
  };
  return {
    app,
    url,
    login,
    controls,
    audits,
    xlsx,
    grants,
    epochs,
    async close() {
      for (const set of app.locals.bff.activeSockets.values())
        for (const e of set) e.socket.destroy();
      for (const client of upstreamWs.clients) client.terminate();
      await new Promise((r) => server.close(r));
      await new Promise((r) => upstream.close(r));
    },
  };
}
