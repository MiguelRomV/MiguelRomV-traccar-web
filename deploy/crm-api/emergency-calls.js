import {
  createHash,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import { Buffer } from "node:buffer";
import { WebSocket, WebSocketServer } from "ws";
import { normalizePhone } from "./billing-reminders.js";
import { serviceState } from "./service-policy.js";

const fail = (status, message) => Object.assign(new Error(message), { status });
const events = new Set(["ignitionOn", "batteryDisconnect"]);
const hash = (value) => createHash("sha256").update(value).digest("hex");
const positive = (value) => {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1)
    throw fail(400, "invalid_emergency_call_id");
  return number;
};
const time = (value) => {
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value))
    throw fail(400, "invalid_emergency_call_time");
  return value;
};
const phone = (value, optional = false) => {
  if (optional && (value == null || String(value).trim() === "")) return null;
  try {
    return normalizePhone(value);
  } catch {
    throw fail(400, "invalid_emergency_call_phone");
  }
};
const dateOf = (value) => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
};
const inWatchWindow = (at, start, end) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "America/Mexico_City",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(at)
      .map((part) => [part.type, part.value]),
  );
  const current = Number(parts.hour) * 60 + Number(parts.minute);
  const [startHour, startMinute] = start.slice(0, 5).split(":").map(Number);
  const [endHour, endMinute] = end.slice(0, 5).split(":").map(Number);
  const from = startHour * 60 + startMinute,
    to = endHour * 60 + endMinute;
  if (from === to) return false;
  return from < to
    ? current >= from && current < to
    : current >= from || current < to;
};
const eventMatches = (configured, event) => {
  if (configured === "ignitionOn") return event.type === "ignitionOn";
  const alarm = String(event.attributes?.alarm || event.attributes?.type || "");
  return (
    event.type === "batteryDisconnect" ||
    (event.type === "alarm" &&
      /power.?cut|battery.?disconnect|battery.?removed/i.test(alarm))
  );
};
const constantTimeEqual = (left, right) => {
  if (typeof left !== "string" || typeof right !== "string") return false;
  const a = Buffer.from(left),
    b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
};
const bridgeSocketPath = "/api/emergency-calls/bridge/socket";

export function createEmergencyCallService({ pool, rate }) {
  const sockets = new Map();
  const pendingPairRates = new Map();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });

  const bridgeViews = async (tenantId) => {
    const result = await pool.query(
      "SELECT b.tenant_id,t.name AS tenant_name,b.sender_number,b.is_online,b.last_connection_at,b.last_seen_at FROM tc_emergency_call_bridges b JOIN tc_tenants t ON t.id=b.tenant_id WHERE ($1::int IS NULL OR b.tenant_id=$1) ORDER BY t.name,b.tenant_id",
      [tenantId || null],
    );
    return result.rows.map((row) => ({
      tenantId: row.tenant_id,
      tenantName: row.tenant_name,
      senderNumber: row.sender_number,
      online: Boolean(
        row.is_online &&
        sockets.has(row.tenant_id) &&
        Date.now() - Date.parse(row.last_seen_at || 0) < 90000,
      ),
      lastConnection: row.last_connection_at,
      lastSeen: row.last_seen_at,
    }));
  };

  const sendNext = async (tenantId) => {
    const socket = sockets.get(tenantId);
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    const client = await pool.connect();
    let job;
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(775011,$1)", [tenantId]);
      await client.query(
        "UPDATE tc_emergency_call_history SET status=CASE WHEN attempts>=max_attempts THEN 'failed' ELSE 'pending' END,failure_reason='bridge_reconnected',not_before=NOW(),updated_at=NOW(),completed_at=CASE WHEN attempts>=max_attempts THEN NOW() ELSE completed_at END WHERE tenant_id=$1 AND status='in_progress' AND updated_at<NOW()-INTERVAL '2 minutes'",
        [tenantId],
      );
      const active = await client.query(
        "SELECT id FROM tc_emergency_call_history WHERE tenant_id=$1 AND status='in_progress' LIMIT 1 FOR UPDATE",
        [tenantId],
      );
      if (active.rowCount) {
        await client.query("COMMIT");
        return;
      }
      const next = await client.query(
        "SELECT id,device_id,device_name,event_type,primary_phone,backup_phone,attempts,max_attempts FROM tc_emergency_call_history WHERE tenant_id=$1 AND status='pending' AND not_before<=NOW() ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED",
        [tenantId],
      );
      job = next.rows[0];
      if (!job) {
        await client.query("COMMIT");
        return;
      }
      const attempt = job.attempts + 1;
      const destination =
        job.backup_phone && attempt > job.max_attempts - 2
          ? job.backup_phone
          : job.primary_phone;
      await client.query(
        "UPDATE tc_emergency_call_history SET status='in_progress',attempts=$2,updated_at=NOW() WHERE id=$1",
        [job.id, attempt],
      );
      await client.query("COMMIT");
      socket.send(
        JSON.stringify({
          type: "call",
          alertId: String(job.id),
          deviceId: job.device_id,
          deviceName: job.device_name,
          event: job.event_type,
          destination,
          attempt,
          maxAttempts: job.max_attempts,
          retryDelaySeconds: 10,
        }),
      );
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  };

  const finishAttempt = async (tenantId, message) => {
    const alertId = positive(message.alertId),
      attempt = positive(message.attempt),
      duration = Number(message.durationSeconds);
    if (!Number.isFinite(duration) || duration < 0 || duration > 7200)
      throw fail(400, "invalid_call_result");
    const client = await pool.connect();
    let row;
    let nextDelay = 0;
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(775011,$1)", [tenantId]);
      row = (
        await client.query(
          "SELECT id,attempts,max_attempts,status FROM tc_emergency_call_history WHERE id=$1 AND tenant_id=$2 FOR UPDATE",
          [alertId, tenantId],
        )
      ).rows[0];
      if (!row || row.status !== "in_progress" || row.attempts !== attempt)
        throw fail(409, "call_job_state_changed");
      const terminalError = [
        "call_start_failed",
        "call_monitor_unavailable",
      ].includes(message.error);
      const answered = message.answered === true && duration >= 6;
      if (answered) {
        await client.query(
          "UPDATE tc_emergency_call_history SET status='answered',failure_reason=NULL,updated_at=NOW(),completed_at=NOW() WHERE id=$1",
          [alertId],
        );
      } else if (terminalError) {
        await client.query(
          "UPDATE tc_emergency_call_history SET status='failed',failure_reason=$2,updated_at=NOW(),completed_at=NOW() WHERE id=$1",
          [alertId, message.error],
        );
      } else if (attempt < row.max_attempts) {
        nextDelay = 10000;
        await client.query(
          "UPDATE tc_emergency_call_history SET status='pending',failure_reason='no_answer',not_before=NOW()+INTERVAL '10 seconds',updated_at=NOW() WHERE id=$1",
          [alertId],
        );
      } else {
        await client.query(
          "UPDATE tc_emergency_call_history SET status='failed',failure_reason='attempts_exhausted',updated_at=NOW(),completed_at=NOW() WHERE id=$1",
          [alertId],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
    const timer = setTimeout(
      () => void sendNext(tenantId).catch(() => {}),
      nextDelay,
    );
    timer.unref?.();
    if (!nextDelay) await sendNext(tenantId).catch(() => {});
  };

  const authenticateSocket = async (token) => {
    if (typeof token !== "string" || token.length < 32 || token.length > 128)
      return null;
    const result = await pool.query(
      "SELECT tenant_id FROM tc_emergency_call_bridges WHERE socket_token_hash=$1 AND socket_token_hash IS NOT NULL",
      [hash(token)],
    );
    return result.rows[0]?.tenant_id || null;
  };

  const handleClient = (socket, request) => {
    let tenantId = null,
      authenticated = false;
    const authTimer = setTimeout(
      () => socket.close(4401, "authentication_required"),
      10000,
    );
    authTimer.unref?.();
    socket.on("message", async (data) => {
      let message;
      try {
        message = JSON.parse(data.toString());
      } catch {
        socket.close(4400, "invalid_message");
        return;
      }
      try {
        if (!authenticated) {
          if (message.type !== "authenticate")
            throw fail(4401, "authentication_required");
          const address = request.socket.remoteAddress || "unknown";
          rate?.({ ip: address }, "emergency-bridge-auth", 10, 60000);
          tenantId = await authenticateSocket(message.token);
          if (!tenantId) throw fail(4401, "invalid_bridge_token");
          authenticated = true;
          clearTimeout(authTimer);
          const previous = sockets.get(tenantId);
          if (previous && previous !== socket)
            previous.close(4001, "replaced_by_new_connection");
          sockets.set(tenantId, socket);
          await pool.query(
            "UPDATE tc_emergency_call_bridges SET is_online=true,last_connection_at=NOW(),last_seen_at=NOW(),updated_at=NOW() WHERE tenant_id=$1",
            [tenantId],
          );
          socket.send(JSON.stringify({ type: "ready", tenantId }));
          await sendNext(tenantId);
          return;
        }
        if (message.type === "heartbeat") {
          await pool.query(
            "UPDATE tc_emergency_call_bridges SET last_seen_at=NOW(),updated_at=NOW() WHERE tenant_id=$1",
            [tenantId],
          );
          socket.send(JSON.stringify({ type: "heartbeat_ack" }));
        } else if (message.type === "call_result") {
          await finishAttempt(tenantId, message);
        } else {
          throw fail(400, "unsupported_bridge_message");
        }
      } catch (error) {
        if (error.status === 4401) socket.close(4401, error.message);
        else
          socket.send(
            JSON.stringify({
              type: "error",
              code: error.message || "bridge_request_failed",
            }),
          );
      }
    });
    socket.on("close", () => {
      clearTimeout(authTimer);
      if (tenantId && sockets.get(tenantId) === socket) {
        sockets.delete(tenantId);
        void pool.query(
          "UPDATE tc_emergency_call_bridges SET is_online=false,updated_at=NOW() WHERE tenant_id=$1",
          [tenantId],
        );
      }
    });
    socket.on("error", () => {});
  };

  const handleUpgrade = (request, socket, head) => {
    let pathname;
    try {
      pathname = new URL(request.url, "http://bridge.local").pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (pathname !== bridgeSocketPath) return false;
    if (request.headers.origin) {
      try {
        if (new URL(request.headers.origin).host !== request.headers.host) {
          socket.destroy();
          return true;
        }
      } catch {
        socket.destroy();
        return true;
      }
    }
    wss.handleUpgrade(request, socket, head, (client) =>
      handleClient(client, request),
    );
    return true;
  };

  const createPairingCode = async (tenantId, actorId) => {
    const code = "VT-" + String(randomInt(0, 1000000)).padStart(6, "0");
    const result = await pool.query(
      "UPDATE tc_emergency_call_bridges SET pairing_code_hash=$2,pairing_code_expires_at=NOW()+INTERVAL '10 minutes',configured_by=$3,updated_at=NOW() WHERE tenant_id=$1 RETURNING tenant_id",
      [tenantId, hash(code), actorId],
    );
    if (!result.rowCount) throw fail(404, "bridge_not_configured");
    return { code, expiresInSeconds: 600 };
  };

  const pair = async (req, res) => {
    const address = req.ip || req.socket.remoteAddress || "unknown",
      now = Date.now(),
      recent = (pendingPairRates.get(address) || []).filter(
        (at) => now - at < 60000,
      );
    if (recent.length >= 6) throw fail(429, "pair_rate_limited");
    recent.push(now);
    pendingPairRates.set(address, recent);
    if (pendingPairRates.size > 10000)
      for (const [key, attempts] of pendingPairRates)
        if (!attempts.some((at) => now - at < 60000))
          pendingPairRates.delete(key);
    const code = String(req.body?.code || "")
      .trim()
      .toUpperCase();
    if (!/^VT-\d{6}$/.test(code)) throw fail(400, "invalid_pairing_code");
    const socketToken = randomBytes(32).toString("base64url");
    const result = await pool.query(
      "UPDATE tc_emergency_call_bridges SET pairing_code_hash=NULL,pairing_code_expires_at=NULL,socket_token_hash=$2,is_online=false,updated_at=NOW() WHERE pairing_code_hash=$1 AND pairing_code_expires_at>NOW() RETURNING tenant_id",
      [hash(code), hash(socketToken)],
    );
    if (!result.rowCount) throw fail(401, "pairing_code_invalid_or_expired");
    const previous = sockets.get(result.rows[0].tenant_id);
    if (previous) previous.close(4001, "bridge_repaired");
    res.status(201).json({
      socketToken,
      tenantId: result.rows[0].tenant_id,
      socketPath: bridgeSocketPath,
      heartbeatSeconds: 30,
    });
  };

  const enqueueEvent = async (event) => {
    const deviceId = positive(event.deviceId),
      occurredAt = dateOf(event.eventTime || event.serverTime || new Date());
    if (!occurredAt) throw fail(400, "invalid_event_time");
    if (
      Date.now() - occurredAt.getTime() > 10 * 60 * 1000 ||
      occurredAt.getTime() > Date.now() + 5 * 60 * 1000
    )
      return { queued: false, reason: "stale_event" };
    const attrs =
      event.attributes &&
      typeof event.attributes === "object" &&
      !Array.isArray(event.attributes)
        ? event.attributes
        : {};
    const candidates = (
      await pool.query(
        "WITH RECURSIVE permitted(user_id,group_id) AS (SELECT ug.userid,g.id FROM tc_user_group ug JOIN tc_groups g ON g.id=ug.groupid UNION SELECT p.user_id,g.id FROM tc_groups g JOIN permitted p ON g.groupid=p.group_id) SELECT c.manager_user_id,c.tenant_id,c.device_id,c.primary_phone,c.backup_phone,c.watch_start::text,c.watch_end::text,c.events,d.name AS device_name,t.status AS tenant_status,u.attributes AS user_attributes,u.expirationtime FROM tc_emergency_call_configs c JOIN tc_devices d ON d.id=c.device_id JOIN tc_tenants t ON t.id=c.tenant_id JOIN tc_users u ON u.id=c.manager_user_id JOIN tc_tenant_members m ON m.user_id=c.manager_user_id AND m.tenant_id=c.tenant_id AND m.role='MANAGER' WHERE c.device_id=$1 AND c.enabled=true AND u.disabled=false AND COALESCE(NULLIF(d.attributes,''),'{}')::jsonb->>'tenant_id'=c.tenant_id::text AND (EXISTS(SELECT 1 FROM tc_user_device ud WHERE ud.userid=c.manager_user_id AND ud.deviceid=d.id) OR d.groupid IN(SELECT group_id FROM permitted WHERE user_id=c.manager_user_id))",
        [deviceId],
      )
    ).rows;
    const matches = candidates.filter((row) =>
      row.events.some((type) =>
        eventMatches(type, { type: event.type, attributes: attrs }),
      ),
    );
    const outcomes = [];
    for (const row of matches) {
      const activeUser = !serviceState({
        id: row.manager_user_id,
        attributes: row.user_attributes,
        expirationTime: row.expirationtime,
      }).suspended;
      if (
        row.tenant_status !== "active" ||
        !activeUser ||
        !inWatchWindow(occurredAt, row.watch_start, row.watch_end)
      ) {
        outcomes.push({
          queued: false,
          deviceId,
          reason:
            row.tenant_status !== "active"
              ? "tenant_suspended"
              : !activeUser
                ? "subscription_inactive"
                : "outside_watch_window",
        });
        continue;
      }
      const key = String(
        event.eventId ||
          hash(
            JSON.stringify([
              deviceId,
              event.type,
              occurredAt.toISOString(),
              attrs.alarm || "",
            ]),
          ),
      );
      const client = await pool.connect();
      let inserted;
      try {
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock(775012,$1)", [
          deviceId,
        ]);
        const cooldown = await client.query(
          "SELECT 1 FROM tc_emergency_call_history WHERE device_id=$1 AND created_at>NOW()-INTERVAL '15 minutes' AND (attempts>0 OR status IN ('pending','in_progress','answered')) LIMIT 1",
          [deviceId],
        );
        if (cooldown.rowCount) {
          await client.query("COMMIT");
          outcomes.push({ queued: false, deviceId, reason: "cooldown" });
          continue;
        }
        const bridge = await client.query(
          "SELECT is_online,last_seen_at FROM tc_emergency_call_bridges WHERE tenant_id=$1 AND is_online=true AND last_seen_at>NOW()-INTERVAL '90 seconds'",
          [row.tenant_id],
        );
        const online = bridge.rowCount > 0 && sockets.has(row.tenant_id);
        inserted = await client.query(
          "INSERT INTO tc_emergency_call_history(tenant_id,manager_user_id,device_id,device_name,event_type,event_key,primary_phone,backup_phone,status,attempts,max_attempts,failure_reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,0,5,$10) ON CONFLICT(event_key) DO NOTHING RETURNING id",
          [
            row.tenant_id,
            row.manager_user_id,
            deviceId,
            row.device_name,
            event.type,
            key,
            row.primary_phone,
            row.backup_phone,
            online ? "pending" : "failed",
            online ? null : "bridge_offline",
          ],
        );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
      if (!inserted?.rowCount)
        outcomes.push({ queued: false, deviceId, reason: "duplicate_event" });
      else if (inserted.rowCount && sockets.has(row.tenant_id)) {
        outcomes.push({
          queued: true,
          deviceId,
          alertId: String(inserted.rows[0].id),
        });
        await sendNext(row.tenant_id).catch(() => {});
      } else
        outcomes.push({ queued: false, deviceId, reason: "bridge_offline" });
    }
    return { queued: outcomes.some((item) => item.queued), outcomes };
  };

  const enqueueTest = async (tenantId, userId) => {
    const target = (
      await pool.query("SELECT phone FROM tc_users WHERE id=$1", [userId])
    ).rows[0]?.phone;
    const destination = phone(target);
    const bridge = await pool.query(
      "SELECT is_online,last_seen_at FROM tc_emergency_call_bridges WHERE tenant_id=$1",
      [tenantId],
    );
    if (!bridge.rowCount || !bridge.rows[0].is_online || !sockets.has(tenantId))
      throw fail(409, "bridge_offline");
    const result = await pool.query(
      "INSERT INTO tc_emergency_call_history(tenant_id,manager_user_id,event_type,event_key,primary_phone,status,max_attempts) VALUES($1,$2,'test',$3,$4,'pending',1) RETURNING id",
      [
        tenantId,
        userId,
        "test:" + randomBytes(16).toString("hex"),
        destination,
      ],
    );
    await sendNext(tenantId);
    return { queued: true, alertId: String(result.rows[0].id) };
  };

  return {
    bridgeViews,
    createPairingCode,
    enqueueEvent,
    enqueueTest,
    handleUpgrade,
    pair,
  };
}

export function registerEmergencyCallRoutes(
  app,
  { pool, access, authenticate, rate, config, emergencyCalls },
) {
  const manager = (req, write = false) => {
    if (req.tenantContext?.role !== "MANAGER")
      throw fail(403, "manager_required");
    if (write && req.user?.readonly) throw fail(403, "read_only_user");
  };
  const admin = (req, write = false) => {
    if (!req.tenantContext?.isSuperAdmin && req.tenantContext?.role !== "ADMIN")
      throw fail(403, "admin_required");
    if (write && req.user?.readonly) throw fail(403, "read_only_user");
  };
  const targetTenant = async (req, value) => {
    if (req.tenantContext?.isSuperAdmin) {
      const tenantId = positive(value),
        tenant = (
          await pool.query("SELECT id,status FROM tc_tenants WHERE id=$1", [
            tenantId,
          ])
        ).rows[0];
      if (!tenant) throw fail(404, "tenant_not_found");
      if (tenant.status !== "active") throw fail(403, "tenant_suspended");
      return tenantId;
    }
    if (!Number.isSafeInteger(req.tenantContext?.tenantId))
      throw fail(403, "tenant_context_required");
    if (value != null && Number(value) !== req.tenantContext.tenantId)
      throw fail(403, "tenant_access_denied");
    return access.resolveTenantId(req);
  };

  app.get("/api/emergency-calls/config", authenticate, async (req, res) => {
    manager(req);
    const tenantId = positive(req.tenantContext.tenantId),
      deviceIds = await access.assignedDeviceIds(req),
      devices = deviceIds.length
        ? (
            await pool.query(
              "SELECT id,name FROM tc_devices WHERE id=ANY($1::int[]) ORDER BY name,id",
              [deviceIds],
            )
          ).rows
        : [],
      rows = deviceIds.length
        ? (
            await pool.query(
              "SELECT device_id,enabled,primary_phone,backup_phone,to_char(watch_start,'HH24:MI') AS watch_start,to_char(watch_end,'HH24:MI') AS watch_end,events FROM tc_emergency_call_configs WHERE manager_user_id=$1 AND device_id=ANY($2::int[])",
              [req.user.id, deviceIds],
            )
          ).rows
        : [],
      values = new Map(rows.map((row) => [row.device_id, row])),
      bridge = await pool.query(
        "SELECT is_online,last_seen_at FROM tc_emergency_call_bridges WHERE tenant_id=$1",
        [tenantId],
      );
    res.set("Cache-Control", "no-store").json({
      bridgeAvailable: Boolean(
        bridge.rows[0]?.is_online &&
        Date.now() - Date.parse(bridge.rows[0].last_seen_at || 0) < 90000,
      ),
      items: devices.map((device) => {
        const value = values.get(device.id);
        return {
          deviceId: device.id,
          deviceName: device.name,
          enabled: Boolean(value?.enabled),
          primaryPhone: value?.primary_phone || "",
          backupPhone: value?.backup_phone || "",
          watchStart: value?.watch_start || "23:00",
          watchEnd: value?.watch_end || "06:00",
          events: value?.events || ["ignitionOn"],
        };
      }),
    });
  });

  app.put("/api/emergency-calls/config", authenticate, async (req, res) => {
    manager(req, true);
    const tenantId = positive(req.tenantContext.tenantId),
      targets = req.body?.devices;
    if (!Array.isArray(targets) || !targets.length || targets.length > 500)
      throw fail(400, "invalid_emergency_call_devices");
    const assigned = new Set(await access.assignedDeviceIds(req)),
      seen = new Set(),
      validated = targets.map((item) => {
        const deviceId = positive(item?.deviceId);
        if (seen.has(deviceId) || !assigned.has(deviceId))
          throw fail(403, "device_access_denied");
        seen.add(deviceId);
        if (typeof item.enabled !== "boolean")
          throw fail(400, "invalid_emergency_call_enabled");
        const primaryPhone = phone(item.primaryPhone, !item.enabled),
          backupPhone = phone(item.backupPhone, true),
          start = time(item.watchStart),
          end = time(item.watchEnd),
          selectedEvents = item.events;
        if (
          !Array.isArray(selectedEvents) ||
          !selectedEvents.length ||
          selectedEvents.length > events.size ||
          new Set(selectedEvents).size !== selectedEvents.length ||
          selectedEvents.some((event) => !events.has(event))
        )
          throw fail(400, "invalid_emergency_call_events");
        if (backupPhone && primaryPhone === backupPhone)
          throw fail(400, "phones_must_be_different");
        if (item.enabled && start === end)
          throw fail(400, "watch_window_cannot_be_all_day");
        return {
          deviceId,
          enabled: item.enabled,
          primaryPhone,
          backupPhone,
          start,
          end,
          selectedEvents,
        };
      });
    rate(req, "emergency-call-config:" + req.user.id, 20, 60000);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const item of validated) {
        await access.device(req, item.deviceId, client);
        await client.query(
          "INSERT INTO tc_emergency_call_configs(manager_user_id,tenant_id,device_id,enabled,primary_phone,backup_phone,watch_start,watch_end,events,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7::time,$8::time,$9,NOW()) ON CONFLICT(manager_user_id,device_id) DO UPDATE SET tenant_id=EXCLUDED.tenant_id,enabled=EXCLUDED.enabled,primary_phone=EXCLUDED.primary_phone,backup_phone=EXCLUDED.backup_phone,watch_start=EXCLUDED.watch_start,watch_end=EXCLUDED.watch_end,events=EXCLUDED.events,updated_at=NOW()",
          [
            req.user.id,
            tenantId,
            item.deviceId,
            item.enabled,
            item.primaryPhone,
            item.backupPhone,
            item.start,
            item.end,
            item.selectedEvents,
          ],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
    await config.auditEvent?.(req, "emergency_calls.config.update", {
      result: "success",
      after: {
        deviceIds: validated.map((item) => item.deviceId),
        enabledCount: validated.filter((item) => item.enabled).length,
      },
    });
    res.json({ saved: validated.length });
  });

  app.get("/api/emergency-calls/bridges", authenticate, async (req, res) => {
    admin(req);
    let items;
    if (req.tenantContext?.isSuperAdmin)
      items = await emergencyCalls.bridgeViews(null);
    else
      items = await emergencyCalls.bridgeViews(
        positive(req.tenantContext.tenantId),
      );
    res.set("Cache-Control", "no-store").json({ items });
  });

  app.post("/api/emergency-calls/bridges", authenticate, async (req, res) => {
    admin(req, true);
    const tenantId = await targetTenant(req, req.body?.tenantId),
      senderNumber = phone(req.body?.senderNumber);
    await pool.query(
      "INSERT INTO tc_emergency_call_bridges(tenant_id,configured_by,sender_number) VALUES($1,$2,$3) ON CONFLICT(tenant_id) DO UPDATE SET configured_by=EXCLUDED.configured_by,sender_number=EXCLUDED.sender_number,updated_at=NOW()",
      [tenantId, req.user.id, senderNumber],
    );
    await config.auditEvent?.(req, "emergency_calls.bridge.configure", {
      result: "success",
      after: { tenantId },
    });
    const items = await emergencyCalls.bridgeViews(tenantId);
    res.json({ bridge: items[0] });
  });

  app.post(
    "/api/emergency-calls/bridges/pairing-code",
    authenticate,
    async (req, res) => {
      admin(req, true);
      const tenantId = await targetTenant(req, req.body?.tenantId),
        result = await emergencyCalls.createPairingCode(tenantId, req.user.id);
      await config.auditEvent?.(req, "emergency_calls.bridge.pairing_code", {
        result: "success",
        after: { tenantId },
      });
      res.set("Cache-Control", "no-store").json(result);
    },
  );

  app.post(
    "/api/emergency-calls/bridges/test",
    authenticate,
    async (req, res) => {
      admin(req, true);
      const tenantId = await targetTenant(req, req.body?.tenantId),
        result = await emergencyCalls.enqueueTest(tenantId, req.user.id);
      await config.auditEvent?.(req, "emergency_calls.bridge.test", {
        result: "success",
        after: { tenantId },
      });
      res.status(202).json(result);
    },
  );

  app.get("/api/emergency-calls/history", authenticate, async (req, res) => {
    const context = req.tenantContext;
    if (!context?.isSuperAdmin && !["ADMIN", "MANAGER"].includes(context?.role))
      throw fail(403, "manager_or_admin_required");
    const clauses = [],
      values = [];
    if (!context.isSuperAdmin) {
      values.push(context.tenantId);
      clauses.push(`h.tenant_id=$${values.length}`);
      if (context.role === "MANAGER") {
        values.push(await access.assignedDeviceIds(req));
        clauses.push(`h.device_id=ANY($${values.length}::int[])`);
        values.push(req.user.id);
        clauses.push(`h.manager_user_id=$${values.length}`);
      }
    } else if (req.query.tenantId) {
      values.push(positive(req.query.tenantId));
      clauses.push(`h.tenant_id=$${values.length}`);
    }
    if (req.query.deviceId) {
      const deviceId = positive(req.query.deviceId);
      if (
        context.role === "MANAGER" &&
        !(await access.assignedDeviceIds(req)).includes(deviceId)
      )
        throw fail(403, "device_access_denied");
      values.push(deviceId);
      clauses.push(`h.device_id=$${values.length}`);
    }
    const where = clauses.length ? "WHERE " + clauses.join(" AND ") : "";
    values.push(Math.min(100, positive(req.query.limit || 20)));
    const items = (
      await pool.query(
        `SELECT h.id,h.tenant_id AS "tenantId",h.manager_user_id AS "managerUserId",h.device_id AS "deviceId",h.device_name AS "deviceName",h.event_type AS event,h.status,h.attempts,h.max_attempts AS "maxAttempts",h.failure_reason AS "failureReason",h.created_at AS "createdAt",h.completed_at AS "completedAt" FROM tc_emergency_call_history h ${where} ORDER BY h.created_at DESC,h.id DESC LIMIT $${values.length}`,
        values,
      )
    ).rows;
    res.set("Cache-Control", "no-store").json({ items });
  });

  app.post("/api/emergency-calls/pair", async (req, res) => {
    await emergencyCalls.pair(req, res);
  });

  app.post("/api/internal/emergency-calls/event", async (req, res) => {
    const expected = config.emergencyCallsEventToken;
    if (!expected) throw fail(503, "emergency_event_source_not_configured");
    const authorization = req.headers.authorization || "",
      supplied = authorization.startsWith("Bearer ")
        ? authorization.slice(7)
        : "";
    if (!constantTimeEqual(hash(supplied), hash(expected)))
      throw fail(401, "invalid_event_source_token");
    rate(req, "emergency-event-source", 1000, 60000);
    const event = {
      eventId: req.body?.eventId,
      deviceId: req.body?.deviceId,
      deviceName: req.body?.deviceName,
      type: req.body?.type,
      eventTime: req.body?.eventTime,
      serverTime: req.body?.serverTime,
      attributes: req.body?.attributes,
    };
    if (typeof event.type !== "string" || event.type.length > 80)
      throw fail(400, "invalid_event_type");
    const result = await emergencyCalls.enqueueEvent(event);
    res.status(202).json(result);
  });
}
