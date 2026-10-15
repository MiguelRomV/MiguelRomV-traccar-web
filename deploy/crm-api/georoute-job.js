import { geofenceShape } from "./georoute-geofences.js";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import dotenv from "dotenv";
import { advanceRoute } from "./georoute-state.js";
import { writeAuditEvent } from "./audit-writer.js";
import { parseAttributes, createTenantAccess } from "./tenant.js";
import { scheduleWindow } from "./georoute-geometry.js";
import { createTenantWhatsappService } from "./tenant-whatsapp.js";
import { createPushSender } from "./mobile-app.js";
const alertTypes = new Set([
  "deviated",
  "checkpoint_missed",
  "arrived",
  "late",
  "timeout",
]);
const labels = {
  started: "Ruta iniciada",
  deviated: "Desvío de georuta",
  checkpoint_hit: "Control visitado",
  checkpoint_missed: "Control omitido",
  arrived: "Llegada a destino",
  late: "Llegada atrasada",
  timeout: "Georuta fuera de horario",
  resumed: "Regreso a georuta",
};
export async function checkGeoroutes(pool, { now = new Date(), deliver } = {}) {
  const conn = await pool.connect();
  let acquired = false,
    total = 0;
  const audits = [];
  try {
    acquired = (
      await conn.query("SELECT pg_try_advisory_lock(74007,1) AS locked")
    ).rows[0].locked;
    if (!acquired) return { locked: true, events: 0 };
    await conn.query("BEGIN");
    await conn.query("SELECT set_config('app.is_super_admin','true',true)");
    const pairs = (
      await conn.query(
        `SELECT r.*,d.id AS device_id,d.name AS device_name,to_jsonb(p) AS position FROM tc_georoutes r JOIN tc_tenants t ON t.id=r.tenant_id AND t.status='active' JOIN tc_georoute_devices rd ON rd.route_id=r.id JOIN tc_devices d ON d.id=rd.device_id AND NOT d.disabled AND d.attributes::jsonb->>'tenant_id'=r.tenant_id::text LEFT JOIN tc_positions p ON p.id=d.positionid WHERE r.active ORDER BY r.id,d.id`,
      )
    ).rows;
    for (const pair of pairs) {
      const tenant = (
        await conn.query(
          "SELECT status FROM tc_tenants WHERE id=$1 FOR SHARE",
          [pair.tenant_id],
        )
      ).rows[0];
      if (tenant?.status !== "active") continue;
      const live = (
        await conn.query(
          "SELECT * FROM tc_georoutes WHERE id=$1 AND active FOR SHARE",
          [pair.id],
        )
      ).rows[0];
      if (!live) continue;
      Object.assign(pair, live);
      const device = (
        await conn.query(
          "SELECT attributes,disabled FROM tc_devices WHERE id=$1 FOR SHARE",
          [pair.device_id],
        )
      ).rows[0];
      if (
        !device ||
        device.disabled ||
        Number(parseAttributes(device.attributes).tenant_id) !== pair.tenant_id
      )
        continue;
      const key = scheduleWindow(pair.schedule, now).key + ":" + pair.revision;
      const prior = (
        await conn.query(
          "SELECT window_key,state FROM tc_georoute_runs WHERE route_id=$1 AND device_id=$2 ORDER BY (window_key=$3) DESC,updated_at DESC LIMIT 1 FOR UPDATE",
          [pair.id, pair.device_id, key],
        )
      ).rows[0];
      const gids = [
        pair.origin_geofence_id,
        pair.dest_geofence_id,
        ...pair.checkpoints.map((p) => p.geofenceId),
      ].filter(Boolean);
      const shapes = new Map();
      if (gids.length) {
        const gs = (
          await conn.query(
            "SELECT * FROM tc_geofences WHERE id=ANY($1::int[])",
            [gids],
          )
        ).rows;
        for (const g of gs) {
          const attrs = parseAttributes(g.attributes);
          if (!attrs.tenant_id || Number(attrs.tenant_id) === pair.tenant_id)
            shapes.set(g.id, geofenceShape(g));
        }
      }
      pair.originGeofence = shapes.get(pair.origin_geofence_id);
      pair.destinationGeofence = shapes.get(pair.dest_geofence_id);
      pair.checkpoints = pair.checkpoints.map((p) =>
        p.geofenceId ? { ...p, geofenceShape: shapes.get(p.geofenceId) } : p,
      );
      const p = pair.position
          ? { ...pair.position, fixTime: pair.position.fixtime }
          : null,
        result = advanceRoute(pair, prior?.state, p, now);
      for (const state of [result.expired, result.state].filter(Boolean))
        await conn.query(
          "INSERT INTO tc_georoute_runs(route_id,device_id,tenant_id,window_key,state,updated_at) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(route_id,device_id,window_key) DO UPDATE SET state=EXCLUDED.state,updated_at=EXCLUDED.updated_at",
          [
            pair.id,
            pair.device_id,
            pair.tenant_id,
            state.windowKey,
            JSON.stringify(state),
            now,
          ],
        );
      for (const event of result.events) {
        const metadata = {
          ...event.metadata,
          routeId: pair.id,
          deviceName: pair.device_name,
          routeName: pair.name,
        };
        const row = (
          await conn.query(
            "INSERT INTO tc_georoute_events(route_id,device_id,tenant_id,event_type,latitude,longitude,occurred_at,metadata) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
            [
              pair.id,
              pair.device_id,
              pair.tenant_id,
              event.type,
              event.latitude,
              event.longitude,
              now,
              JSON.stringify(metadata),
            ],
          )
        ).rows[0];
        audits.push({
          action: "georoute.event",
          actor_type: "sistema",
          tenant_id: pair.tenant_id,
          entity_type: "georoute",
          entity_id: String(pair.id),
          entity_label: pair.name,
          after: {
            eventId: row.id,
            type: event.type,
            deviceId: pair.device_id,
            ...metadata,
          },
        });
        if (alertTypes.has(event.type) && !event.metadata.alertSuppressed)
          await conn.query(
            "INSERT INTO tc_georoute_delivery(event_id,tenant_id) VALUES($1,$2)",
            [row.id, pair.tenant_id],
          );
        total++;
      }
    }
    for (const event of audits) await writeAuditEvent(conn, event);
    await conn.query("COMMIT");
    if (deliver) {
      await conn.query("BEGIN");
      await conn.query("SELECT set_config('app.is_super_admin','true',true)");
      const jobs = (
        await conn.query(
          `SELECT q.*,e.event_type,e.device_id,e.metadata,r.name,d.attributes AS device_attributes FROM tc_georoute_delivery q JOIN tc_georoute_events e ON e.id=q.event_id JOIN tc_georoutes r ON r.id=e.route_id JOIN tc_devices d ON d.id=e.device_id JOIN tc_tenants t ON t.id=q.tenant_id AND t.status='active' WHERE q.next_attempt_at<=$1 AND q.attempts<12 AND r.active AND d.attributes::jsonb->>'tenant_id'=q.tenant_id::text ORDER BY q.created_at LIMIT 10`,
          [now],
        )
      ).rows;
      await conn.query("COMMIT");
      const deadline = Date.now() + 45000;
      for (const job of jobs) {
        if (Date.now() > deadline) break;
        const channels = { ...job.channels };
        for (const channel of ["whatsapp", "push"]) {
          if (["sent", "skipped"].includes(channels[channel])) continue;
          if (Date.now() > deadline) break;
          try {
            const outcome = await deliver(channel, job, labels[job.event_type]);
            channels[channel] = outcome?.skipped ? "skipped" : "sent";
          } catch {
            channels[channel] = "pending";
          }
        }
        const terminal = ["whatsapp", "push"].every((c) =>
          ["sent", "skipped"].includes(channels[c]),
        );
        await conn.query("BEGIN");
        await conn.query("SELECT set_config('app.is_super_admin','true',true)");
        await conn.query(
          "UPDATE tc_georoute_delivery SET channels=$2,attempts=CASE WHEN $3 THEN 12 ELSE attempts+1 END,next_attempt_at=$4::timestamptz+interval '10 minutes' WHERE event_id=$1",
          [job.event_id, channels, terminal, now],
        );
        await conn.query("COMMIT");
      }
    }
    return { events: total, pairs: pairs.length };
  } catch (e) {
    await conn.query("ROLLBACK");
    throw e;
  } finally {
    if (acquired) await conn.query("SELECT pg_advisory_unlock(74007,1)");
    conn.release();
  }
}
async function deliveryScope(pool, job, deliver) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT set_config('app.is_super_admin','true',true)");
    const tenant = (
      await c.query("SELECT status FROM tc_tenants WHERE id=$1 FOR SHARE", [
        job.tenant_id,
      ])
    ).rows[0];
    const route = (
      await c.query("SELECT active FROM tc_georoutes WHERE id=$1 FOR SHARE", [
        job.metadata.routeId,
      ])
    ).rows[0];
    const device = (
      await c.query(
        "SELECT attributes,disabled FROM tc_devices WHERE id=$1 FOR SHARE",
        [job.device_id],
      )
    ).rows[0];
    const result =
      tenant?.status === "active" &&
      route?.active &&
      device &&
      !device.disabled &&
      Number(parseAttributes(device.attributes).tenant_id) === job.tenant_id
        ? await deliver(c)
        : { skipped: true };
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
export async function georouteTransport(pool, env = process.env) {
  const whatsapp = createTenantWhatsappService({
      pool,
      config: {
        evolutionUrl: env.EVOLUTION_URL,
        evolutionApiKey: env.EVOLUTION_API_KEY,
        evolutionInstance: env.EVOLUTION_INSTANCE || "vigilateh",
        dryRun: env.DRY_RUN !== "false",
      },
    }),
    push = await createPushSender({
      firebaseServiceAccount: env.FIREBASE_SERVICE_ACCOUNT,
    });
  return async (channel, job, label) =>
    deliveryScope(pool, job, async (conn) => {
      const users = (
        await conn.query(
          `SELECT DISTINCT u.id,u.phone,u.attributes FROM tc_users u JOIN tc_tenant_members m ON m.user_id=u.id AND m.tenant_id=$2 WHERE NOT u.disabled AND (EXISTS(SELECT 1 FROM tc_user_device ud WHERE ud.userid=u.id AND ud.deviceid=$1) OR u.id=(SELECT owner_user_id FROM tc_tenants WHERE id=$2))`,
          [job.device_id, job.tenant_id],
        )
      ).rows;
      const eligible = users.filter(
        (u) =>
          ![false, "false"].includes(
            parseAttributes(u.attributes).notificationsEnabled,
          ),
      );
      const body = `${label}: ${job.name} · ${job.metadata.deviceName}. Consulta Ajustes → Georutas.`;
      if (channel === "whatsapp") {
        const recipients = eligible.filter((u) => {
          const a = parseAttributes(u.attributes);
          return (
            a.whatsappEnabled === true &&
            Date.parse(a.whatsappExpiresAt) > Date.now() &&
            u.phone
          );
        });
        if (!recipients.length) return { skipped: true };
        for (const u of recipients) {
          const result = await whatsapp.sendWhatsApp(
            job.tenant_id,
            u.phone,
            body,
            { fallbackPrincipal: true },
          );
          if (!result.sent) throw new Error("whatsapp_dry_run");
        }
      } else {
        const ids = eligible
          .filter(
            (u) =>
              ![false, "false"].includes(
                parseAttributes(u.attributes).pushEnabled,
              ),
          )
          .map((u) => u.id);
        const tokens = (
          await conn.query(
            "SELECT token FROM tc_user_push_tokens WHERE user_id=ANY($1::int[]) AND NOT invalid",
            [ids],
          )
        ).rows;
        if (!tokens.length) return { skipped: true };
        const result = await push(
          tokens.map((t) => ({
            token: t.token,
            notification: { title: "VigilaTeh · Georutas", body },
            data: {
              type: "georoute." + job.event_type,
              routeId: String(job.metadata.routeId || ""),
              deviceId: String(job.device_id),
              georouteEventId: String(job.event_id),
            },
          })),
        );
        if (result.reason || result.sent === 0)
          throw new Error("push_unavailable");
      }
      return { sent: true };
    });
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  dotenv.config({ path: process.env.ENV_FILE || ".env.local", quiet: true });
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const access = createTenantAccess(pool),
      deliver = await georouteTransport(access.pool);
    console.log(
      JSON.stringify(
        await access.run({ isSuperAdmin: true }, () =>
          checkGeoroutes(pool, { deliver }),
        ),
      ),
    );
  } finally {
    await pool.end();
  }
}
