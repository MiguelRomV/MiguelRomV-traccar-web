import { createTenantAccess } from "./tenant.js";
import { deliverServicePending } from "./service-billing.js";
import { createTenantWhatsappService } from "./tenant-whatsapp.js";
import { createPushSender } from "./mobile-app.js";
import http from "node:http";
import dotenv from "dotenv";
import process from "node:process";
import { Pool, types } from "pg";
import { createApp } from "./api.js";
import { migrate } from "./migrate.js";
import { createNotifyTransport } from "./notify.js";

dotenv.config({ path: process.env.ENV_FILE || ".env.local" });
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL required");
types.setTypeParser(1082, (value) => value);
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  options: "-c timezone=America/Mexico_City",
});
if (process.env.RUN_MIGRATIONS === "true") await migrate(pool);
const purgeAudit = async () => {
  const conn = await pool.connect();
  try {
    await conn.query("BEGIN");
    await conn.query("SELECT set_config('app.is_super_admin','true',true)");
    await conn.query(
      "DELETE FROM tc_login_audit WHERE created_at < NOW()-INTERVAL '90 days'",
    );
    await conn.query("COMMIT");
  } catch (error) {
    await conn.query("ROLLBACK");
    throw error;
  } finally {
    conn.release();
  }
};
await purgeAudit();
await pool.query("DELETE FROM tc_bff_sessions WHERE expires_at<=NOW()");
const timer = setInterval(() => {
  purgeAudit().catch(() => {});
  pool
    .query("DELETE FROM tc_bff_sessions WHERE expires_at<=NOW()")
    .catch(() => {});
}, 86400000);
timer.unref();
const runtimeConfig = {
  osrmUrl: process.env.OSRM_URL || "https://router.project-osrm.org",
  multiTenantEnabled: process.env.MULTI_TENANT_ENABLED !== "false",
  pushSender: await createPushSender({
    firebaseServiceAccount: process.env.FIREBASE_SERVICE_ACCOUNT,
  }),
  appVersionFile: process.env.APP_VERSION_FILE,
  production: process.env.NODE_ENV === "production",
  publicOrigin: process.env.PUBLIC_ORIGIN,
  evolutionUrl: process.env.EVOLUTION_URL,
  evolutionApiKey: process.env.EVOLUTION_API_KEY,
  evolutionInstance: process.env.EVOLUTION_INSTANCE || "vigilateh",
  traccarUrl: (
    process.env.TRACCAR_URL || "http://vigilateh-local-traccar:8082"
  ).replace(/\/$/, ""),
  serviceToken: process.env.TRACCAR_SERVICE_TOKEN,
  emergencyCallsEventToken: process.env.EMERGENCY_CALLS_EVENT_TOKEN,
  serviceAdminEmail: process.env.SERVICE_ADMIN_EMAIL,
  serviceAdminPassword: process.env.SERVICE_ADMIN_PASSWORD,
  allowSessionAdminActions: process.env.ALLOW_SESSION_ADMIN_ACTIONS === "true",
  dryRun: process.env.DRY_RUN !== "false",
  notifyTransport: createNotifyTransport(process.env),
  emailConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM),
  onDryRunNotify: () =>
    console.log(
      "DRY_RUN notification accepted; recipient and content withheld",
    ),
  trustProxy: process.env.TRUST_PROXY || false,
};
runtimeConfig.tenantWhatsapp = createTenantWhatsappService({
  pool,
  config: runtimeConfig,
});
runtimeConfig.notifyTransport = createNotifyTransport(process.env, fetch, {
  sendWhatsApp: runtimeConfig.tenantWhatsapp.sendWhatsApp,
  requireTenant: true,
});
const serviceAccess = createTenantAccess(pool);
let serviceDeliveryBusy = false;
runtimeConfig.tomTomKey = process.env.TOMTOM_API_KEY;
runtimeConfig.serviceNotificationsUrl = process.env.SERVICE_NOTIFICATIONS_URL;
runtimeConfig.dispatchServiceNotifications = () => {
  if (serviceDeliveryBusy) return;
  serviceDeliveryBusy = true;
  void serviceAccess
    .run({ isSuperAdmin: true }, () =>
      deliverServicePending(serviceAccess.pool, runtimeConfig),
    )
    .catch(() => console.warn("Service notification queue requires review"))
    .finally(() => {
      serviceDeliveryBusy = false;
    });
};
const app = createApp({ pool, config: runtimeConfig });
await app.locals.commandService.warm();
const server = http.createServer(app);
app.locals.bff.attach(server, app.locals.emergencyCalls?.handleUpgrade);
server.listen(Number(process.env.PORT || 8090), "0.0.0.0", () =>
  console.log("VigilaTeh sidecar ready"),
);
