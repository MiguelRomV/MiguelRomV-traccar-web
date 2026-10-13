import { Buffer } from "node:buffer";
import { timingSafeEqual } from "node:crypto";
import fs from "node:fs/promises";

const fail = (status, message) => Object.assign(new Error(message), { status });
const validId = (value) => {
  if (!Number.isSafeInteger(Number(value)) || Number(value) < 1)
    throw fail(400, "invalid_id");
  return Number(value);
};
const bounded = (value, max) => {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    throw fail(400, "invalid_text");
  return value.trim();
};
const equal = (actual, expected) => {
  const a = Buffer.from(actual || ""),
    b = Buffer.from(expected || "");
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
};
export async function createPushSender(config, warn = console.warn) {
  let messaging;
  const filename =
    config.firebaseServiceAccount || "/app/firebase-service-account.json";
  try {
    const account = JSON.parse(await fs.readFile(filename, "utf8"));
    const { initializeApp, cert } = await import("firebase-admin/app");
    const { getMessaging } = await import("firebase-admin/messaging");
    messaging = getMessaging(
      initializeApp({ credential: cert(account) }, "vigilateh-mobile"),
    );
  } catch {
    warn("Firebase service account unavailable; mobile push disabled.");
  }
  return async (messages) => {
    if (!messaging)
      return { sent: 0, reason: "no_service_account", invalidTokens: [] };
    let sent = 0;
    const invalidTokens = [];
    for (let i = 0; i < messages.length; i += 500) {
      const chunk = messages.slice(i, i + 500);
      const result = await messaging.sendEach(chunk);
      sent += result.successCount;
      result.responses.forEach((response, index) => {
        if (
          response.error?.code === "messaging/registration-token-not-registered"
        )
          invalidTokens.push(chunk[index].token);
      });
    }
    return { sent, invalidTokens };
  };
}
// Data-only control messages reach Android even when notification preferences are muted.
// The Android receiver checks the user, Android ID and assignment before starting.
export async function sendMobileDeviceLifecyclePush(
  pool,
  config,
  { userId, type, deviceId, androidId },
) {
  if (!["device_registered", "device_deleted"].includes(type))
    throw fail(400, "invalid_device_lifecycle");
  try {
    const rows = (
      await pool.query(
        "SELECT token FROM tc_user_push_tokens WHERE user_id=$1 AND NOT invalid",
        [validId(userId)],
      )
    ).rows;
    if (!config.pushSender) return { sent: 0, reason: "no_service_account" };
    const result = await config.pushSender(
      rows.map(({ token }) => ({
        token,
        data: {
          type,
          userId: String(userId),
          deviceId: String(deviceId),
          androidId,
          title: "VigilaTeh",
          body:
            type === "device_registered"
              ? "Tu administrador registró este celular."
              : "Tu administrador retiró el rastreo de este celular.",
        },
        android: { priority: "high", ttl: 300000 },
      })),
    );
    if (result.invalidTokens?.length)
      await pool.query(
        "UPDATE tc_user_push_tokens SET invalid=true WHERE token=ANY($1::text[])",
        [result.invalidTokens],
      );
    return {
      sent: result.sent,
      ...(result.reason ? { reason: result.reason } : {}),
    };
  } catch {
    config.onServiceWarning?.(
      "Mobile assignment push unavailable; polling will reconcile.",
    );
    return { sent: 0, reason: "push_unavailable" };
  }
}
export function registerMobileAppRoutes(
  app,
  {
    pool,
    authenticate,
    traccar,
    config,
    transaction,
    authorizeMobileUser,
    assertMobileDeviceQuota,
    audit = async () => {},
  },
) {
  const json = (method, body) => ({
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const serviceAuth = () => {
    if (!config.serviceToken) throw fail(503, "service_account_required");
    return { Authorization: "Bearer " + config.serviceToken };
  };
  const requireCookie = (req, _res, next) => {
    if (!/(?:^|;\s*)JSESSIONID=[^;\s]+/.test(req.headers.cookie || ""))
      return next(fail(401, "session_cookie_required"));
    next();
  };
  const androidIdValue = (value) => {
    if (typeof value !== "string" || !/^[a-fA-F0-9]{16}$/.test(value))
      throw fail(400, "invalid_android_id");
    return value.toLowerCase();
  };
  const mobileScope = async (req, userId, conn) => {
    if (!authorizeMobileUser || !assertMobileDeviceQuota)
      throw fail(503, "mobile_tenant_policy_unavailable");
    return authorizeMobileUser(req, userId, conn);
  };
  app.get("/api/app/version", async (_req, res) => {
    const data = JSON.parse(
      await fs.readFile(
        config.appVersionFile || new URL("./app-version.json", import.meta.url),
        "utf8",
      ),
    );
    const url = new URL(data.apkUrl);
    if (
      !Number.isSafeInteger(data.versionCode) ||
      data.versionCode < 1 ||
      !/^[a-f0-9]{64}$/.test(data.sha256) ||
      url.origin !== "https://vigilateh.duckdns.org" ||
      !url.pathname.startsWith("/apk/") ||
      typeof data.mandatory !== "boolean"
    )
      throw fail(503, "invalid_version_metadata");
    res.set("Cache-Control", "no-store").json(data);
  });
  app.post("/api/app/send-push", async (req, res) => {
    if (
      !equal(
        req.headers.authorization,
        config.serviceToken ? "Bearer " + config.serviceToken : "",
      )
    )
      throw fail(401, "invalid_service_token");
    const { userId, deviceId, data = {} } = req.body;
    if (Boolean(userId) === Boolean(deviceId))
      throw fail(400, "one_target_required");
    if (!data || typeof data !== "object" || Array.isArray(data))
      throw fail(400, "invalid_data");
    const title = bounded(req.body.title, 150),
      body = bounded(req.body.body, 2000);
    const payload = Object.fromEntries(
      Object.entries(data).map(([k, v]) => [bounded(k, 100), String(v)]),
    );
    if (
      Buffer.byteLength(
        JSON.stringify({ data: payload, notification: { title, body } }),
      ) > 3500
    )
      throw fail(400, "push_payload_too_large");
    const users = deviceId
      ? (
          await pool.query(
            `SELECT DISTINCT userid AS user_id FROM tc_user_device ud WHERE deviceid=$1
              AND ($2::text IS NULL OR EXISTS (
                SELECT 1 FROM tc_user_notification un JOIN tc_notifications n ON n.id=un.notificationid
                WHERE un.userid=ud.userid AND n.type=$2 AND n.calendarid IS NULL
                AND 'firebase'=ANY(string_to_array(n.notificators,','))
                AND (n.always OR EXISTS (SELECT 1 FROM tc_device_notification dn WHERE dn.notificationid=n.id AND dn.deviceid=$1)
                  OR EXISTS (WITH RECURSIVE device_groups AS (
                    SELECT groupid AS id FROM tc_devices WHERE id=$1
                    UNION SELECT g.groupid FROM tc_groups g JOIN device_groups dg ON g.id=dg.id WHERE g.groupid IS NOT NULL)
                    SELECT 1 FROM tc_group_notification gn WHERE gn.notificationid=n.id AND gn.groupid IN (SELECT id FROM device_groups)))
                AND (n.type<>'alarm' OR COALESCE(n.attributes::jsonb->>'alarms','')='' OR $3=ANY(string_to_array(n.attributes::jsonb->>'alarms',',')))
              ))`,
            [
              validId(deviceId),
              payload.rawType || payload.type || null,
              payload.alarm || "",
            ],
          )
        ).rows.map((row) => row.user_id)
      : [validId(userId)];
    if (!users.length) return res.json({ sent: 0 });
    const tokens = (
      await pool.query(
        "SELECT t.token,u.attributes FROM tc_user_push_tokens t JOIN tc_users u ON u.id=t.user_id WHERE t.user_id=ANY($1::int[]) AND NOT t.invalid AND NOT u.disabled",
        [users],
      )
    ).rows.filter((row) => {
      const attrs =
        typeof row.attributes === "string"
          ? JSON.parse(row.attributes || "{}")
          : row.attributes || {};
      if (
        attrs.notificationsEnabled === false ||
        attrs.notificationsEnabled === "false" ||
        attrs.pushEnabled === false ||
        attrs.pushEnabled === "false"
      )
        return false;
      if (
        Array.isArray(attrs.pushEvents) &&
        payload.type &&
        !attrs.pushEvents.includes(payload.type)
      )
        return false;
      if (
        Array.isArray(attrs.pushDevices) &&
        deviceId &&
        !attrs.pushDevices.map(Number).includes(Number(deviceId))
      )
        return false;
      return true;
    });
    const sender =
      config.pushSender ||
      (async () => ({
        sent: 0,
        reason: "no_service_account",
        invalidTokens: [],
      }));
    const result = await sender(
      tokens.map((row) => ({
        token: row.token,
        notification: { title, body },
        data: payload,
        android: {
          priority: "high",
          ttl: 3600000,
          notification: {
            channelId: "vigilateh_alerts",
            sound: "default",
            defaultVibrateTimings: true,
            priority: "high",
            icon: "ic_vigilateh",
            ...(/^[1-9][0-9]*$/.test(payload.eventId || "")
              ? { tag: "vigilateh-event-" + payload.eventId }
              : {}),
          },
        },
      })),
    );
    if (result.invalidTokens?.length)
      await pool.query(
        "UPDATE tc_user_push_tokens SET invalid=true WHERE token=ANY($1::text[])",
        [result.invalidTokens],
      );
    res.json({
      sent: result.sent,
      ...(result.reason ? { reason: result.reason } : {}),
    });
  });
  app.use("/api/app", requireCookie, authenticate);
  app.post("/api/app/register-push", async (req, res) => {
    if (req.body.platform !== "android") throw fail(400, "invalid_platform");
    const token = bounded(req.body.fcmToken, 4096);
    await pool.query(
      "INSERT INTO tc_user_push_tokens(user_id,token,platform,tenant_id) VALUES($1,$2,'android',$3) ON CONFLICT(token) DO UPDATE SET user_id=EXCLUDED.user_id,tenant_id=EXCLUDED.tenant_id,last_seen_at=NOW(),invalid=false",
      [req.user.id, token, req.tenantContext?.tenantId || null],
    );
    res.json({ ok: true });
  });
  app.post("/api/app/unregister-push", async (req, res) => {
    await pool.query(
      "DELETE FROM tc_user_push_tokens WHERE token=$1 AND user_id=$2",
      [bounded(req.body.fcmToken, 4096), req.user.id],
    );
    res.json({ ok: true });
  });
  app.get("/api/app/device-status", async (req, res) => {
    const androidId = androidIdValue(req.query.androidId);
    const row = (
      await pool.query(
        `SELECT d.id,d.uniqueid,d.name,a.created_at,t.name AS tenant_name,d.attributes::jsonb->>'tenant_id' AS tenant_id
       FROM tc_app_device_registrations a JOIN tc_devices d ON d.id=a.device_id
       JOIN tc_user_device p ON p.deviceid=d.id AND p.userid=a.user_id
       JOIN tc_tenant_members m ON m.user_id=a.user_id
       JOIN tc_tenants t ON t.id=m.tenant_id AND t.status='active' AND d.attributes::jsonb->>'tenant_id'=t.id::text
       WHERE a.user_id=$1 AND d.uniqueid=$2
       AND d.attributes::jsonb->>'mobileDevice'='true'`,
        [req.user.id, "android-" + androidId],
      )
    ).rows[0];
    res.set("Cache-Control", "no-store").json(
      row
        ? {
            registered: true,
            userId: req.user.id,
            deviceId: row.id,
            uniqueId: row.uniqueid,
            tenantId: row.tenant_id ? Number(row.tenant_id) : null,
            deviceName: row.name || "Dispositivo móvil",
            tenantName: row.tenant_name || null,
            registeredAt: row.created_at || null,
            traccarHost: "https://vigilateh.duckdns.org",
            osmandPath: "/osmand",
          }
        : { registered: false },
    );
  });
  app.post(
    "/api/admin/register-mobile-device",
    requireCookie,
    authenticate,
    async (req, res) => {
      const userId = validId(req.body.userId);
      const androidId = androidIdValue(req.body.androidId);
      const uniqueId = "android-" + androidId;
      let created;
      let granted;
      try {
        const result = await transaction(async (conn) => {
          await conn.query("SELECT pg_advisory_xact_lock(74004,$1)", [userId]);
          const scope = await mobileScope(req, userId, conn);
          await conn.query("SELECT pg_advisory_xact_lock(74001,hashtext($1))", [
            uniqueId,
          ]);
          await conn.query("SELECT pg_advisory_xact_lock(74002,$1)", [userId]);
          const existing = (
            await conn.query(
              "SELECT d.id,d.attributes FROM tc_devices d WHERE d.uniqueid=$1",
              [uniqueId],
            )
          ).rows[0];
          if (existing) {
            const attrs =
              typeof existing.attributes === "string"
                ? JSON.parse(existing.attributes || "{}")
                : existing.attributes || {};
            if (
              attrs.mobileDevice !== true ||
              Number(attrs.tenant_id) !== scope.tenantId
            )
              throw fail(409, "mobile_device_already_registered");
            if (
              (
                await conn.query(
                  "SELECT 1 FROM tc_app_device_registrations WHERE device_id=$1",
                  [existing.id],
                )
              ).rowCount
            )
              throw fail(409, "mobile_device_already_registered");
            const owner = (
              await conn.query(
                "SELECT owner_user_id FROM tc_tenants WHERE id=$1",
                [scope.tenantId],
              )
            ).rows[0]?.owner_user_id;
            if (
              (
                await conn.query(
                  "SELECT 1 FROM tc_user_device WHERE deviceid=$1 AND userid<>$2",
                  [existing.id, owner],
                )
              ).rowCount
            )
              throw fail(409, "mobile_device_already_registered");
          }
          const assigned = (
            await conn.query(
              `SELECT a.device_id FROM tc_app_device_registrations a JOIN tc_devices d ON d.id=a.device_id
           WHERE a.user_id=$1 AND d.attributes::jsonb->>'mobileDevice'='true'`,
              [userId],
            )
          ).rows;
          if (assigned.length)
            throw fail(409, "user_mobile_device_already_registered");
          if (!existing)
            await assertMobileDeviceQuota(req, scope.tenantId, conn);
          else {
            await conn.query(
              "SELECT id FROM tc_tenants WHERE id=$1 FOR UPDATE",
              [scope.tenantId],
            );
            const latest = (
              await conn.query(
                "SELECT attributes FROM tc_devices WHERE id=$1",
                [existing.id],
              )
            ).rows[0];
            const attrs =
              typeof latest?.attributes === "string"
                ? JSON.parse(latest.attributes || "{}")
                : latest?.attributes || {};
            if (Number(attrs.tenant_id) !== scope.tenantId)
              throw fail(409, "mobile_device_already_registered");
          }
          const user = (
            await conn.query(
              "SELECT name FROM tc_users WHERE id=$1 AND NOT disabled",
              [userId],
            )
          ).rows[0];
          if (!user) throw fail(404, "user_not_found");
          const device =
            existing ||
            (await traccar(
              "/api/devices",
              serviceAuth(),
              json("POST", {
                name: "Celular de " + user.name,
                uniqueId,
                category: "phone",
                ...(scope.rootGroupId ? { groupId: scope.rootGroupId } : {}),
                attributes: {
                  mobileDevice: true,
                  androidDevice: true,
                  tenant_id: scope.tenantId,
                },
              }),
            ));
          const deviceId = validId(device.id);
          if (!existing) created = deviceId;
          const hasPermission =
            (
              await conn.query(
                "SELECT 1 FROM tc_user_device WHERE userid=$1 AND deviceid=$2",
                [userId, deviceId],
              )
            ).rowCount > 0;
          if (!hasPermission) {
            await traccar(
              "/api/permissions",
              serviceAuth(),
              json("POST", { userId, deviceId }),
            );
            granted = { userId, deviceId };
          }
          await conn.query(
            "INSERT INTO tc_app_device_registrations(user_id,device_id,unique_id) VALUES($1,$2,$3)",
            [userId, deviceId, uniqueId],
          );
          return { deviceId, uniqueId, tenantId: scope.tenantId };
        });
        const newlyCreated = Boolean(created);
        created = null;
        granted = null;
        await audit(
          req,
          newlyCreated ? "device_created" : "device_registered",
          {
            tenantId: result.tenantId,
            deviceId: result.deviceId,
          },
        ).catch(() =>
          config.onServiceWarning?.("Mobile audit requires attention."),
        );
        const push = await sendMobileDeviceLifecyclePush(pool, config, {
          userId,
          type: "device_registered",
          deviceId: result.deviceId,
          androidId,
        });
        res.json({ ...result, push });
      } catch (error) {
        if (!created && granted)
          await traccar(
            "/api/permissions",
            serviceAuth(),
            json("DELETE", granted),
          ).catch(() =>
            config.onServiceWarning?.(
              "Mobile assignment cleanup requires attention.",
            ),
          );
        if (created) {
          try {
            await traccar("/api/devices/" + created, serviceAuth(), {
              method: "DELETE",
            });
          } catch {
            config.onServiceWarning?.(
              "Android device cleanup requires attention.",
            );
          }
        }
        throw error;
      }
    },
  );
  app.delete(
    "/api/admin/mobile-device/:userId",
    requireCookie,
    authenticate,
    async (req, res) => {
      const userId = validId(req.params.userId);
      const assignment = await transaction(async (conn) => {
        const scope = await mobileScope(req, userId, conn);
        await conn.query("SELECT pg_advisory_xact_lock(74002,$1)", [userId]);
        const rows = (
          await conn.query(
            `SELECT d.id,d.uniqueid FROM tc_app_device_registrations a JOIN tc_devices d ON d.id=a.device_id
         WHERE a.user_id=$1 AND d.attributes::jsonb->>'mobileDevice'='true'`,
            [userId],
          )
        ).rows;
        if (!rows.length) throw fail(404, "mobile_device_not_found");
        if (rows.length !== 1) throw fail(409, "multiple_mobile_devices");
        await traccar("/api/devices/" + rows[0].id, serviceAuth(), {
          method: "DELETE",
        });
        await conn.query(
          "DELETE FROM tc_app_device_registrations WHERE user_id=$1 AND unique_id=$2",
          [userId, rows[0].uniqueid],
        );
        return { ...rows[0], tenantId: scope.tenantId };
      });
      await audit(req, "device_deleted", {
        deviceId: assignment.id,
        tenantId: assignment.tenantId,
      }).catch(() =>
        config.onServiceWarning?.("Mobile audit requires attention."),
      );
      const push = await sendMobileDeviceLifecyclePush(pool, config, {
        userId,
        type: "device_deleted",
        deviceId: assignment.id,
        androidId: assignment.uniqueid.replace(/^android-/, ""),
      });
      res.json({ ok: true, push });
    },
  );
  const ownDevice = async (req) => {
    const selected = req.body?.deviceId || req.query.deviceId;
    const rows = (
      await pool.query(
        "SELECT a.device_id,a.tracking_config FROM tc_app_device_registrations a JOIN tc_user_device p ON p.deviceid=a.device_id AND p.userid=a.user_id WHERE a.user_id=$1 AND a.device_id IS NOT NULL" +
          (selected ? " AND a.device_id=$2" : ""),
        selected ? [req.user.id, validId(selected)] : [req.user.id],
      )
    ).rows;
    if (rows.length !== 1)
      throw fail(
        rows.length ? 400 : 404,
        rows.length ? "device_id_required" : "device_not_owned",
      );
    return rows[0];
  };
  app.get("/api/app/tracking-config", async (req, res) => {
    const row = await ownDevice(req);
    res.json(row.tracking_config);
  });
  app.patch("/api/app/tracking-config", async (req, res) => {
    const row = await ownDevice(req);
    const { interval, distance, priority } = req.body;
    if (
      !Number.isInteger(interval) ||
      interval < 15000 ||
      interval > 86400000 ||
      typeof distance !== "number" ||
      distance < 0 ||
      distance > 10000 ||
      !["HIGH_ACCURACY", "BALANCED", "LOW_POWER"].includes(priority)
    )
      throw fail(400, "invalid_tracking_config");
    const settings = { interval, distance, priority };
    await pool.query(
      "UPDATE tc_app_device_registrations SET tracking_config=$2::jsonb WHERE device_id=$1",
      [row.device_id, JSON.stringify(settings)],
    );
    res.json(settings);
  });
}
