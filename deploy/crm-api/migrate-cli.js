import dotenv from "dotenv";
import process from "node:process";
import { Pool } from "pg";
import { migrate } from "./migrate.js";
dotenv.config({ path: process.env.ENV_FILE || ".env.local" });
const databaseUrl = new URL(process.env.DATABASE_URL);
if (
  !["/traccar_local", "/traccar_refactor_test"].includes(databaseUrl.pathname)
)
  throw new Error(
    "Local migration CLI refuses this database; production requires a separately reviewed procedure",
  );
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
try {
  await migrate(pool);
  console.log("Local migrations verified");
} finally {
  await pool.end();
}
