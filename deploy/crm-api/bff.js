import { serviceGuard, serviceUserView } from "./service-policy.js";
import { nativeDeviceRequest } from "./device-scope.js";
import { createHash } from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";
import { publicMirrorPath } from "./mirror.js";
import { Buffer } from "node:buffer";
import { isIP } from "node:net";
import cookieParser from "cookie-parser";
import httpProxy from "http-proxy";
import { createProxyMiddleware, fixRequestBody } from "http-proxy-middleware";

const failure = (status, error) => Object.assign(new Error(error), { status });
const hash = (credential) =>
  createHash("sha256").update(credential).digest("hex");
const cookieOptions = (config) => ({
  httpOnly: true,
  secure: config.production === true,
  sameSite: "lax",
  maxAge: 30 * 86400000,
  path: "/",
});
const epochValue = (value) =>
  typeof value === "string" && /^(0|[1-9]\d*)$/.test(value) ? value : null;
const sessionCookie = (headers) =>
  /(?:^|[,;]\s*)(JSESSIONID=[^;,\s]+)/i.exec(
    headers.get("set-cookie") || "",
  )?.[1];

export function createBff({ pool, config, request = fetch }) {
  const loginRates = new Map();
  const cache = new Map(),
    activeSockets = new Map();
  const parseCookies = cookieParser();
  const cookies = (req) =>
    new Promise((resolve, reject) =>
      parseCookies(req, {}, (error) => (error ? reject(error) : resolve())),
    );
  const credentials = (req) => {
    const header = req.headers.cookie || "";
    for (const name of ["JSESSIONID", "vigilateh_epoch"])
      if (
        header.split(";").filter((c) => c.trim().startsWith(name + "="))
          .length > 1
      )
        throw failure(400, "ambiguous_cookie");
    if (req.headers.authorization?.startsWith("Bearer "))
      return {
        key: req.headers.authorization,
        headers: { Authorization: req.headers.authorization },
      };
    const value = req.cookies?.JSESSIONID;
    if (!value || /[\s;,\r\n]/.test(value)) return null;
    return {
      key: "JSESSIONID=" + value,
      headers: { Cookie: "JSESSIONID=" + value },
    };
  };
  const userFromSession = async (req) => {
    const auth = credentials(req);
    if (!auth) return null;
    const key = hash(auth.key),
      cached = cache.get(key);
    if (cached?.expires > Date.now()) return { user: cached.user, auth, key };
    let response;
    try {
      const suffix = auth.headers.Authorization
        ? "?token=" + encodeURIComponent(auth.headers.Authorization.slice(7))
        : "";
      response = await request(config.traccarUrl + "/api/session" + suffix, {
        headers: auth.headers,
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      throw failure(503, "auth_check_failed");
    }
    if (response.status === 401) {
      cache.delete(key);
      return null;
    }
    if (!response.ok) throw failure(503, "auth_check_failed");
    const user = await response.json();
    if (!Number.isSafeInteger(user?.id)) return null;
    if (user.disabled) {
      if (config.tenantAccess) await config.tenantAccess.resolve(user);
      return null;
    }
    if (cache.size >= 10000) cache.delete(cache.keys().next().value);
    cache.set(key, { user, expires: Date.now() + 60000 });
    return { user, auth, key };
  };
  const epochFor = async (userId) => {
    const result = await pool.query(
      "SELECT COALESCE(r.epoch,0)::text AS epoch,u.disabled FROM tc_users u LEFT JOIN tc_session_revocations r ON r.user_id=u.id WHERE u.id=$1",
      [userId],
    );
    if (!result.rows[0] || result.rows[0].disabled)
      throw failure(401, "no_session");
    return String(result.rows[0].epoch);
  };
  const grantFor = async (key, userId) =>
    (
      await pool.query(
        "SELECT epoch::text AS epoch FROM tc_bff_sessions WHERE session_hash=$1 AND user_id=$2 AND expires_at>NOW()",
        [key, userId],
      )
    ).rows[0];
  const bind = async (key, userId, epoch) => {
    await pool.query(
      "INSERT INTO tc_bff_sessions(session_hash,user_id,epoch) VALUES($1,$2,$3) ON CONFLICT(session_hash) DO UPDATE SET epoch=EXCLUDED.epoch,expires_at=NOW()+INTERVAL '30 days'",
      [key, userId, epoch],
    );
  };
  const authorize = async (req) => {
    await cookies(req);
    const session = await userFromSession(req);
    if (!session) throw failure(401, "no_session");
    if (config.tenantAccess) {
      req.tenantContext = await config.tenantAccess.resolve(session.user);
      serviceGuard(req);
      const path = req.path || new URL(req.url, "http://bff.local").pathname;
      if (
        req.tenantContext.passwordChangeRequired &&
        !/^\/api\/(?:account\/password|me(?:\/|$)|help\/content$|session$)/.test(
          path,
        )
      )
        throw failure(403, "password_change_required");
    }
    const epoch = await epochFor(session.user.id);
    const grant = await grantFor(session.key, session.user.id);
    if (
      epochValue(req.cookies.vigilateh_epoch) !== epoch ||
      String(grant?.epoch) !== epoch
    )
      throw failure(401, "session_revoked");
    req.user = session.user;
    req.auth = session.auth.headers;
    req.bffEpoch = epoch;
    req.bffKey = session.key;
    return session;
  };
  const sendError = (res, error) => {
    const status = error.status || 503;
    if (status === 401)
      res.clearCookie("vigilateh_epoch", cookieOptions(config));
    res.status(status).json({
      error: error.status ? error.message : "auth_check_failed",
      ...(error.code ? { code: error.code } : {}),
      ...(error.message === "session_revoked"
        ? { message: "Tu sesión fue cerrada desde otro dispositivo." }
        : {}),
    });
  };
  const sameOrigin = (req) => {
    if (!req.headers.origin) return true; // Non-browser API clients still require credentials/epoch.
    try {
      return new URL(req.headers.origin).host === req.headers.host;
    } catch {
      return false;
    }
  };
  const closeSockets = (userId) => {
    const sockets = activeSockets.get(userId) || new Set();
    for (const entry of sockets) {
      entry.socket.destroy();
      entry.upstream?.destroy();
    }
    activeSockets.delete(userId);
    return sockets.size;
  };
  const sessionRoute = async (req, res) => {
    if (req.method === "POST") {
      if (!sameOrigin(req)) throw failure(403, "invalid_origin");
      const key = req.ip || req.socket.remoteAddress;
      const now = Date.now();
      if (loginRates.size >= 10000)
        for (const [k, v] of loginRates)
          if (v.expires <= now) loginRates.delete(k);
      if (loginRates.size >= 10000 && !loginRates.has(key))
        throw failure(429, "login_rate_limited");
      const rate = loginRates.get(key);
      if (rate && rate.expires > now) {
        if (++rate.count > 10) throw failure(429, "login_rate_limited");
      } else loginRates.set(key, { count: 1, expires: now + 60000 });
      // Login bodies are the only proxy payload buffered, bounded to 32 KiB.
      const parts = [];
      let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        if (length > 32768) throw failure(413, "login_too_large");
        parts.push(chunk);
      }
      let response;
      try {
        response = await request(config.traccarUrl + "/api/session", {
          method: "POST",
          body: Buffer.concat(parts),
          headers: {
            "Content-Type":
              req.headers["content-type"] ||
              "application/x-www-form-urlencoded",
          },
          signal: AbortSignal.timeout(10000),
          redirect: "manual",
        });
      } catch {
        throw failure(503, "auth_check_failed");
      }
      if (!response.ok) {
        await config.auditEvent?.(req, "auth.login.failed", {
          result: "fallo",
          error: "Credenciales rechazadas",
        });
        res.status(response.status);
        const challenge = response.headers.get("www-authenticate");
        if (challenge) res.set("WWW-Authenticate", challenge);
        return res.send(await response.text());
      }
      const user = await response.json(),
        cookie = sessionCookie(response.headers);
      if (!cookie || !Number.isSafeInteger(user?.id) || user.disabled)
        throw failure(503, "invalid_upstream_session");
      if (config.tenantAccess)
        req.tenantContext = await config.tenantAccess.resolve(user);
      req.user = user;
      req.auditSessionId = hash(cookie).slice(0, 32);
      await config.auditEvent?.(req, "auth.login.success", { userId: user.id });
      const epoch = await epochFor(user.id);
      await bind(hash(cookie), user.id, epoch);
      const { maxAge: _maxAge, ...loginCookieOptions } = cookieOptions(config);
      void _maxAge;
      res.cookie(
        "JSESSIONID",
        cookie.slice("JSESSIONID=".length),
        loginCookieOptions,
      );
      res.cookie("vigilateh_epoch", epoch, cookieOptions(config));
      return res.json(serviceUserView(user));
    }
    const session = await userFromSession(req);
    if (!session) throw failure(401, "no_session");
    req.user = session.user;
    req.auditSessionId = session.key.slice(0, 32);
    if (config.tenantAccess)
      req.tenantContext = await config.tenantAccess.resolve(session.user);
    const epoch = await epochFor(session.user.id),
      grant = await grantFor(session.key, session.user.id);
    // Bootstrap pre-BFF sessions only before the user's first revocation.
    // An old or unknown session cannot mint the current epoch after revocation.
    if (!grant && epoch === "0") {
      await config.auditEvent?.(req, "auth.login.success", {
        userId: session.user.id,
        after: { method: "session_bootstrap" },
      });
      await bind(session.key, session.user.id, epoch);
    } else if (String(grant?.epoch) !== epoch)
      throw failure(401, "session_revoked");
    if (
      req.cookies.vigilateh_epoch != null &&
      epochValue(req.cookies.vigilateh_epoch) !== epoch
    )
      throw failure(401, "session_revoked");
    res.cookie("vigilateh_epoch", epoch, cookieOptions(config));
    return res.json(serviceUserView(session.user));
  };
  const middleware = async (req, res, next) => {
    if (!/^\/api(?:\/|$)/i.test(req.path)) return next();
    try {
      if (
        !req.path.startsWith("/api") ||
        req.path.includes("%") ||
        req.path.includes("\\") ||
        req.path.includes("//")
      )
        throw failure(404, "ambiguous_api_path");
      await cookies(req);
      if (req.method === "GET" && publicMirrorPath(req.path)) return next();
      if (Number(req.headers["content-length"]) > 10 * 1024 * 1024)
        throw failure(413, "payload_too_large");
      if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && !sameOrigin(req))
        throw failure(403, "invalid_origin");
      if (req.path === "/api/session" && ["GET", "POST"].includes(req.method))
        return await sessionRoute(req, res);
      const publicGet = [
        "/api/server",
        "/api/help/content",
        "/api/app/version",
        "/api/health",
        "/api/crm/health",
        "/api/billing/health",
      ];
      if (
        (req.method === "GET" || req.method === "HEAD") &&
        publicGet.includes(req.path)
      )
        return next();
      if (req.method === "POST" && req.path === "/api/billing/auth/check")
        return next();
      // Internal push authenticates its service bearer in its own handler.
      if (
        req.method === "POST" &&
        [
          "/api/app/send-push",
          "/api/emergency-calls/pair",
          "/api/internal/emergency-calls/event",
          "/api/internal/tenant-whatsapp",
          "/api/internal/service-whatsapp",
        ].includes(req.path)
      )
        return next();
      await authorize(req);
      if (
        (req.path === "/api/admin/whatsapp" ||
          req.path.startsWith("/api/admin/whatsapp/")) &&
        req.user.administrator !== true
      )
        throw failure(403, "administrator_required");
      if (
        req.path === "/api/billing/auth/revoke-others" &&
        req.method === "POST"
      ) {
        // Atomic epoch + current grant + audit. Serialize concurrent revokes.
        const conn = await pool.connect(req.tenantContext);
        let epoch;
        try {
          await conn.query("BEGIN");
          const result = await conn.query(
            "INSERT INTO tc_session_revocations(user_id,epoch,revoked_at) VALUES($1,1,NOW()) ON CONFLICT(user_id) DO UPDATE SET epoch=tc_session_revocations.epoch+1,revoked_at=NOW() WHERE tc_session_revocations.epoch=$2 RETURNING epoch::text AS epoch",
            [req.user.id, req.bffEpoch],
          );
          if (!result.rows[0]) throw failure(401, "session_revoked");
          epoch = String(result.rows[0].epoch);
          await conn.query(
            "UPDATE tc_bff_sessions SET epoch=$2 WHERE session_hash=$1",
            [req.bffKey, epoch],
          );
          await conn.query(
            "INSERT INTO tc_login_audit(user_id,user_agent,ip,device_type,success) VALUES($1,$2,$3,'revoke_others',true)",
            [
              req.user.id,
              String(req.headers["user-agent"] || "").slice(0, 512),
              isIP(req.ip || "") ? req.ip : null,
            ],
          );
          await conn.query("COMMIT");
        } catch (error) {
          await conn.query("ROLLBACK");
          throw error;
        } finally {
          conn.release();
        }
        const closed = closeSockets(req.user.id);
        res.cookie("vigilateh_epoch", epoch, cookieOptions(config));
        return res.json({ success: true, epoch, sockets_closed: closed });
      }
      if (req.path === "/api/session" && req.method === "DELETE") {
        await config.auditEvent?.(req, "auth.logout", { userId: req.user.id });
        await pool.query("DELETE FROM tc_bff_sessions WHERE session_hash=$1", [
          req.bffKey,
        ]);
        cache.delete(req.bffKey);
        closeSockets(req.user.id);
        res.clearCookie("vigilateh_epoch", cookieOptions(config));
      }
      if (
        req.method === "GET" &&
        req.path.startsWith("/api/reports/") &&
        /csv|pdf|spreadsheet|excel|octet-stream/i.test(req.headers.accept || "")
      )
        await config.auditEvent?.(req, "data.export", {
          entityType: "report",
          entityId: req.path,
          after: {
            path: req.path,
            contentType: req.headers.accept,
            phase: "authorized_before_transfer",
          },
        });
      next();
    } catch (error) {
      if (error.status === 403 && config.auditEvent) {
        try {
          await config.auditEvent(req, "auth.access.denied", {
            result: "denegado",
            error: "Solicitud rechazada por control de acceso",
            after: { path: req.path, method: req.method },
          });
        } catch {
          config.onServiceWarning?.(
            "Denied request audit unavailable; request remains blocked.",
          );
        }
      }
      if (error.upstreamStatus) {
        error.status = error.upstreamStatus;
        error.message =
          error.upstreamStatus === 401
            ? "Invalid session"
            : error.upstreamStatus === 403
              ? "Traccar access denied"
              : error.upstreamStatus === 404
                ? "Traccar resource not found"
                : "Traccar request failed";
      }
      sendError(res, error);
    }
  };
  const proxy = createProxyMiddleware({
    target: config.traccarUrl,
    changeOrigin: false,
    ws: false,
    selfHandleResponse: false,
    proxyTimeout: 3600000,
    on: {
      proxyReq: (proxyReq, req, res) => {
        const native = nativeDeviceRequest(
          req.originalUrl,
          req.auth,
          req.tenantContext,
          config.serviceToken,
        );
        if (native.headers !== req.auth) {
          proxyReq.removeHeader("Cookie");
          proxyReq.setHeader("Authorization", native.headers.Authorization);
          proxyReq.path = native.route;
        }
        if (req.body !== undefined) fixRequestBody(proxyReq, req, res);
      },
      proxyRes: (upstream, req, res) => {
        const setCookies = upstream.headers["set-cookie"];
        if (!setCookies || !req.bffEpoch || req.method === "DELETE") return;
        // Traccar normally sets sessions only on login. Unexpected rotation must
        // not silently reauthorize a new credential; require explicit login.
        const rotated = setCookies.find(
          (c) =>
            c.startsWith("JSESSIONID=") && c.split(";")[0] !== req.auth?.Cookie,
        );
        if (rotated) {
          upstream.statusCode = 401;
          delete upstream.headers["set-cookie"];
          res.clearCookie("vigilateh_epoch", cookieOptions(config));
        } else {
          res.cookie("vigilateh_epoch", req.bffEpoch, cookieOptions(config));
          // http-proxy copies upstream headers after this event. Merge there
          // too, or its Set-Cookie would replace the epoch header on res.
          const current = res.getHeader("set-cookie");
          upstream.headers["set-cookie"] = [
            ...setCookies,
            ...[current]
              .flat()
              .filter((value) => value?.startsWith("vigilateh_epoch=")),
          ];
        }
      },
      error: (_error, _req, res) => {
        if (!res.headersSent)
          res.writeHead(502, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "traccar_unavailable" }));
      },
    },
  });
  const attach = (server, emergencyBridgeUpgrade) => {
    const globalWs = new WebSocketServer({ noServer: true, maxPayload: 4096 });
    const wsProxy = httpProxy.createProxyServer({
      target: config.traccarUrl,
      ws: true,
      changeOrigin: false,
    });
    wsProxy.on("error", (_error, _req, socket) => socket.destroy());
    wsProxy.on("proxyReqWs", (upstream, req, socket) =>
      upstream.on("upgrade", (_res, connection) => {
        if (socket.destroyed) connection.destroy();
        else req.bffSocket.upstream = connection;
      }),
    );
    server.on("upgrade", async (req, socket, head) => {
      try {
        const pathname = new URL(req.url, "http://bff.local").pathname;
        if (pathname === "/api/emergency-calls/bridge/socket") {
          if (
            !emergencyBridgeUpgrade ||
            emergencyBridgeUpgrade(req, socket, head) === false
          )
            throw failure(404, "not_found");
          return;
        }
        if (pathname !== "/api/socket") throw failure(404, "not_found");
        if (!sameOrigin(req)) throw failure(403, "invalid_origin");
        await authorize(req);
        const set = activeSockets.get(req.user.id) || new Set();
        if (set.size >= 10) throw failure(429, "socket_limit");
        const entry = { socket, req };
        req.bffSocket = entry;
        set.add(entry);
        activeSockets.set(req.user.id, set);
        socket.once("close", () => {
          set.delete(entry);
          entry.upstream?.destroy();
          if (!set.size) activeSockets.delete(req.user.id);
        });
        await authorize(req); // Close the validation/registration revocation race.
        if (
          !socket.destroyed &&
          (req.tenantContext?.isSuperAdmin ||
            req.tenantContext?.role === "MANAGER") &&
          config.globalMapSnapshot
        ) {
          globalWs.handleUpgrade(req, socket, head, (ws) => {
            const manager =
              req.tenantContext?.role === "MANAGER" &&
              !req.tenantContext?.isSuperAdmin;
            if (manager) {
              const upstream = new WebSocket(
                config.traccarUrl.replace(/^http/, "ws").replace(/\/$/, "") +
                  "/api/socket",
                { headers: req.auth, maxPayload: 1048576 },
              );
              entry.upstream = { destroy: () => upstream.terminate() };
              upstream.on("error", () =>
                ws.close(4000, "upstream_unavailable"),
              );
              upstream.on("close", () => ws.close(4000, "upstream_closed"));
              upstream.on("message", async (raw) => {
                try {
                  await authorize(req);
                  if (
                    req.tenantContext?.role !== "MANAGER" ||
                    req.tenantContext.isSuperAdmin
                  )
                    return ws.close(4000, "scope_changed");
                  const ids = new Set(
                    await config.tenantAccess.assignedDeviceIds(req),
                  );
                  const data = JSON.parse(raw.toString());
                  const events = (data.events || []).filter((e) =>
                    ids.has(e.deviceId),
                  );
                  if (events.length && ws.readyState === 1)
                    ws.send(JSON.stringify({ events }));
                } catch {
                  ws.close(4000, "session_or_data_unavailable");
                }
              });
              ws.once("close", () => upstream.terminate());
            }
            let busy = false;
            const publish = async () => {
              if (busy || ws.readyState !== 1 || ws.bufferedAmount > 1048576)
                return;
              busy = true;
              try {
                await authorize(req);
                if (
                  manager
                    ? req.tenantContext?.role !== "MANAGER" ||
                      req.tenantContext.isSuperAdmin
                    : !req.tenantContext?.isSuperAdmin
                )
                  return ws.close(4000, "scope_changed");
                ws.send(
                  JSON.stringify(
                    await (manager
                      ? config.managerMapSnapshot(req)
                      : config.globalMapSnapshot()),
                  ),
                );
              } catch {
                ws.close(4000, "session_or_data_unavailable");
              } finally {
                busy = false;
              }
            };
            const updates = setInterval(publish, 2000);
            updates.unref();
            ws.on("error", () => ws.terminate());
            ws.once("close", () => clearInterval(updates));
            void publish();
          });
        } else if (!socket.destroyed) wsProxy.ws(req, socket, head);
      } catch (error) {
        socket.end(
          `HTTP/1.1 ${error.status || 503} Rejected\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
        );
      }
    });
    const timer = setInterval(async () => {
      for (const set of activeSockets.values())
        for (const entry of set) {
          try {
            await authorize(entry.req);
          } catch {
            entry.socket.destroy();
            entry.upstream?.destroy();
          }
        }
    }, 15000);
    timer.unref();
    server.on("close", () => {
      clearInterval(timer);
      for (const userId of activeSockets.keys()) closeSockets(userId);
      wsProxy.close();
      globalWs.close();
    });
  };
  const invalidateUser = (uid) => {
    for (const [key, value] of cache)
      if (value.user.id === uid) cache.delete(key);
    closeSockets(uid);
  };
  return {
    middleware,
    proxy,
    attach,
    authorize,
    activeSockets,
    invalidateUser,
  };
}
