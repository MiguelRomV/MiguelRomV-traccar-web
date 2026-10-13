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
export function registerMobileAppRoutes(
  app,
  { pool, authenticate, traccar, config, transaction },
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
      "INSERT INTO tc_user_push_tokens(user_id,token,platform) VALUES($1,$2,'android') ON CONFLICT(token) DO UPDATE SET user_id=EXCLUDED.user_id,last_seen_at=NOW(),invalid=false",
      [req.user.id, token],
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
  app.post("/api/app/register-device", async (req, res) => {
    if (req.user.readonly || req.user.deviceReadonly)
      throw fail(403, "device_creation_denied");
    const uid = req.user.id;
    const uniqueId = bounded(req.body.uniqueId, 128);
    const prefix = "android-" + uid + "-";
    if (
      !uniqueId.startsWith(prefix) ||
      !/^[A-Za-z0-9-]{8,64}$/.test(uniqueId.slice(prefix.length))
    )
      throw fail(400, "invalid_unique_id");
    if (req.body.platform !== "android") throw fail(400, "invalid_platform");
    const name = bounded(req.body.name, 128),
      model = bounded(req.body.model, 128);
    const osVersion = bounded(req.body.osVersion, 64),
      appVersion = bounded(req.body.appVersion, 32);
    let created;
    try {
      const deviceId = await transaction(async (conn) => {
        await conn.query("SELECT pg_advisory_xact_lock(74001,$1)", [uid]);
        const existing = (
          await conn.query(
            "SELECT d.id,a.user_id AS app_owner FROM tc_devices d LEFT JOIN tc_app_device_registrations a ON a.device_id=d.id WHERE d.uniqueid=$1",
            [uniqueId],
          )
        ).rows[0];
        if (existing) {
          const owners = (
            await conn.query(
              "SELECT userid FROM tc_user_device WHERE deviceid=$1",
              [existing.id],
            )
          ).rows;
          if (
            (existing.app_owner && existing.app_owner !== uid) ||
            (!existing.app_owner && owners.some((row) => row.userid !== uid))
          )
            throw fail(409, "device_owned_by_another_user");
          if (!owners.some((row) => row.userid === uid))
            throw fail(409, "device_not_assigned");
          if (!existing.app_owner)
            await conn.query(
              "INSERT INTO tc_app_device_registrations(user_id,device_id,unique_id) VALUES($1,$2,$3)",
              [uid, existing.id, uniqueId],
            );
          return existing.id;
        }
        const count = Number(
          (
            await conn.query(
              "SELECT count(*) FROM tc_user_device WHERE userid=$1",
              [uid],
            )
          ).rows[0].count,
        );
        if (
          Number.isInteger(req.user.deviceLimit) &&
          req.user.deviceLimit >= 0 &&
          count >= req.user.deviceLimit
        )
          throw fail(403, "device_limit_reached");
        const recent = Number(
          (
            await conn.query(
              "SELECT count(*) FROM tc_app_device_registrations WHERE user_id=$1 AND created_at>NOW()-INTERVAL '1 hour'",
              [uid],
            )
          ).rows[0].count,
        );
        if (recent >= 5) throw fail(429, "device_registration_rate_limit");
        const device = await traccar(
          "/api/devices",
          serviceAuth(),
          json("POST", {
            name,
            uniqueId,
            attributes: {
              androidDevice: true,
              model,
              os: osVersion,
              appVersion,
            },
          }),
        );
        created = validId(device.id);
        await traccar(
          "/api/permissions",
          serviceAuth(),
          json("POST", { userId: uid, deviceId: created }),
        );
        await conn.query(
          "INSERT INTO tc_app_device_registrations(user_id,device_id,unique_id) VALUES($1,$2,$3)",
          [uid, created, uniqueId],
        );
        return created;
      });
      res.json({
        deviceId,
        traccarHost: "https://vigilateh.duckdns.org",
        osmandPath: "/osmand",
      });
    } catch (error) {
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
  });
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
