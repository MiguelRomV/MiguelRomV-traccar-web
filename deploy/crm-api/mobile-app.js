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
export function registerMobileAppRoutes(app, { pool, authenticate, config }) {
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
    const eventType = payload.rawType || payload.type;
    if (
      deviceId &&
      config.emergencyCalls &&
      ["ignitionOn", "batteryDisconnect", "alarm"].includes(eventType)
    ) {
      let attributes = { alarm: payload.alarm || "" };
      try {
        if (payload.attributes) attributes = JSON.parse(payload.attributes);
      } catch {
        // Keep the bounded alarm field; malformed optional attributes are ignored.
      }
      try {
        await config.emergencyCalls.enqueueEvent({
          eventId: payload.eventId,
          deviceId,
          type: eventType,
          eventTime: payload.eventTime || payload.serverTime,
          attributes,
        });
      } catch {
        config.onServiceWarning?.(
          "Emergency call event dispatch requires review.",
        );
      }
    }
    const users = deviceId
      ? (
          await pool.query(
            `WITH RECURSIVE device_groups AS(SELECT groupid AS id FROM tc_devices WHERE id=$1 UNION SELECT g.groupid FROM tc_groups g JOIN device_groups dg ON g.id=dg.id WHERE g.groupid IS NOT NULL), eligible AS(SELECT userid FROM tc_user_device WHERE deviceid=$1 UNION SELECT userid FROM tc_user_group WHERE groupid IN(SELECT id FROM device_groups))
              SELECT DISTINCT ud.userid AS user_id FROM eligible ud JOIN tc_users u ON u.id=ud.userid JOIN tc_tenant_members m ON m.user_id=u.id JOIN tc_tenants t ON t.id=m.tenant_id AND t.status='active' JOIN tc_devices d ON d.id=$1 WHERE COALESCE(NULLIF(d.attributes,''),'{}')::jsonb->>'tenant_id'=t.id::text
              AND ($2::text IS NULL OR EXISTS (
                SELECT 1 FROM tc_user_notification un JOIN tc_notifications n ON n.id=un.notificationid
                WHERE un.userid=ud.userid AND n.type=$2 AND n.calendarid IS NULL
                AND 'firebase'=ANY(string_to_array(n.notificators,','))
                AND (n.attributes::jsonb->>'managedBy' IS DISTINCT FROM 'vigilateh-system-v2' OR n.attributes::jsonb->>'ownerUserId'=ud.userid::text)
                AND (n.type NOT IN ('ignitionOn','ignitionOff','deviceOnline','deviceOffline','geofenceEnter','geofenceExit','alarm','commandResult') OR n.attributes::jsonb->>'managedBy' IN ('vigilateh-system-v2','vigilateh-geofence-v1') OR NOT EXISTS(SELECT 1 FROM tc_notifications cfg WHERE cfg.attributes::jsonb->>'managedBy'='vigilateh-system-v2' AND cfg.attributes::jsonb->>'ownerUserId'=ud.userid::text AND COALESCE(cfg.attributes::jsonb->'configuredDeviceIds','[]'::jsonb) @> to_jsonb(ARRAY[$1::int])))
                AND (n.type NOT IN ('geofenceEnter','geofenceExit') OR ((n.attributes::jsonb->>'geofenceIds' IS NULL OR $4=ANY(string_to_array(n.attributes::jsonb->>'geofenceIds',',')))
                  AND (n.attributes::jsonb->>'managedBy'='vigilateh-geofence-v1' OR NOT EXISTS(SELECT 1 FROM tc_notifications cfg WHERE cfg.attributes::jsonb->>'managedBy'='vigilateh-geofence-v1' AND cfg.attributes::jsonb->>'geofenceId'=$4))))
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
              payload.geofenceId || "",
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
}
