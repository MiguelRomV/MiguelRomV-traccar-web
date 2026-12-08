import dotenv from "dotenv";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { createTenantAccess } from "./tenant.js";
import { createPushSender } from "./mobile-app.js";
import { createTenantWhatsappService } from "./tenant-whatsapp.js";
import {
  generateServiceReminders,
  deliverServicePending,
  refreshNativeServiceUser,
  serviceDryRun,
} from "./service-billing.js";
export async function serviceRuntime(pool) {
  const config = {
    serviceToken: process.env.TRACCAR_SERVICE_TOKEN,
    traccarUrl: process.env.TRACCAR_URL || "http://127.0.0.1:8082",
    serviceNotificationsUrl: process.env.SERVICE_NOTIFICATIONS_URL,
    pushSender: await createPushSender({
      firebaseServiceAccount: process.env.FIREBASE_SERVICE_ACCOUNT,
    }),
    evolutionUrl: process.env.EVOLUTION_URL,
    evolutionApiKey: process.env.EVOLUTION_API_KEY,
    evolutionInstance: process.env.EVOLUTION_INSTANCE || "vigilateh",
    dryRun: process.env.DRY_RUN !== "false",
  };
  config.tenantWhatsapp = createTenantWhatsappService({ pool, config });
  return config;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  dotenv.config({ path: process.env.ENV_FILE || ".env.local", quiet: true });
  const raw = new Pool({ connectionString: process.env.DATABASE_URL }),
    access = createTenantAccess(raw);
  try {
    const mode = process.argv[2] || "reminders",
      config = mode === "dry-run" ? null : await serviceRuntime(access.pool);
    const result = await access.run({ isSuperAdmin: true }, async () => {
      if (mode === "dry-run") return serviceDryRun(access.pool);
      if (mode === "sync") {
        const users = (
          await access.pool.query(
            "SELECT id FROM tc_users WHERE COALESCE(NULLIF(attributes,''),'{}')::jsonb->>'serviceBillingManaged'='true'",
          )
        ).rows;
        for (const u of users)
          await refreshNativeServiceUser(access.pool, config, u.id);
        return { synced: users.length };
      }
      if (!["reminders", "suspend", "deliver"].includes(mode))
        throw new Error("invalid_service_job_mode");
      const generated =
        mode === "deliver"
          ? {}
          : await generateServiceReminders(access.pool, { mode });
      return {
        ...generated,
        ...(await deliverServicePending(access.pool, config)),
      };
    });
    console.log(JSON.stringify(result));
    if (result.failed > 0) process.exitCode = 1;
  } finally {
    await raw.end();
  }
}
