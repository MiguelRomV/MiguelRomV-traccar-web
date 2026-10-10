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
await pool.query(
  "DELETE FROM tc_login_audit WHERE created_at < NOW()-INTERVAL '90 days'",
);
const timer = setInterval(
  () =>
    pool
      .query(
        "DELETE FROM tc_login_audit WHERE created_at < NOW()-INTERVAL '90 days'",
      )
      .catch(() => {}),
  86400000,
);
timer.unref();
const app = createApp({
  pool,
  config: {
    traccarUrl: (
      process.env.TRACCAR_URL || "http://vigilateh-local-traccar:8082"
    ).replace(/\/$/, ""),
    serviceToken: process.env.TRACCAR_SERVICE_TOKEN,
    serviceAdminEmail: process.env.SERVICE_ADMIN_EMAIL,
    serviceAdminPassword: process.env.SERVICE_ADMIN_PASSWORD,
    allowSessionAdminActions:
      process.env.ALLOW_SESSION_ADMIN_ACTIONS === "true",
    dryRun: process.env.DRY_RUN !== "false",
    notifyTransport: createNotifyTransport(process.env),
    onDryRunNotify: () =>
      console.log(
        "DRY_RUN notification accepted; recipient and content withheld",
      ),
    trustProxy: process.env.TRUST_PROXY || false,
  },
});
await app.locals.commandService.warm();
app.listen(Number(process.env.PORT || 8090), "0.0.0.0", () =>
  console.log("VigilaTeh sidecar ready"),
);
