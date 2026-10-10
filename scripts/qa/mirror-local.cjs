// Local integration only. Creates and removes its own temporary user/device.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { createRequire } = require("node:module");
const sidecar = createRequire(
  path.resolve(__dirname, "../../deploy/crm-api/package.json"),
);
const dotenv = sidecar("dotenv");

const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const repo = path.resolve(__dirname, "../..");
const out = path.join(repo, "docs/screenshots/refactor-v2-extra");
const env = dotenv.parse(
  fs.readFileSync(path.join(repo, "deploy/crm-api/.env.local")),
);
const database = new URL(env.DATABASE_URL);
assert.equal(
  database.pathname,
  "/traccar_local",
  "QA must use the isolated local DB",
);
database.hostname = "127.0.0.1";
database.port = "55432";
// This local container has no published PG port. Keep it isolated; use stdin.
const pool = {
  async query(sql, args = []) {
    const rendered = sql.replace(/\$(\d+)/g, (_match, i) => {
      const value = args[Number(i) - 1];
      return typeof value === "number"
        ? String(value)
        : "'" + String(value).replaceAll("'", "''") + "'";
    });
    const statement = /RETURNING/i.test(rendered)
      ? rendered
      : rendered + " RETURNING id";
    const result = execFileSync(
      "docker",
      [
        "exec",
        "-i",
        "vigilateh-local-pg",
        "psql",
        "-U",
        "postgres",
        "-d",
        "traccar_local",
        "-Atq",
        "-v",
        "ON_ERROR_STOP=1",
      ],
      {
        input:
          "WITH qa AS (" +
          statement +
          ") SELECT COALESCE(json_agg(qa),'[]') FROM qa;",
        encoding: "utf8",
        stdio: ["pipe", "pipe", "pipe"],
      },
    );
    return { rows: JSON.parse(result.trim()) };
  },
  async end() {},
};
const base = "http://localhost:3001";
let browser, userId, deviceId;
const password = crypto.randomBytes(30).toString("base64url");
const email = "hardening-" + crypto.randomUUID() + "@example.test";
const results = {};
async function run() {
  fs.mkdirSync(out, { recursive: true });
  const salt = crypto.randomBytes(24),
    digest = crypto
      .pbkdf2Sync(password, salt, 200000, 24, "sha256")
      .toString("hex")
      .toUpperCase();
  userId = (
    await pool.query(
      "INSERT INTO tc_users(name,email,hashedpassword,salt,administrator,readonly,disabled,devicelimit,userlimit,attributes) VALUES($1,$2,$3,$4,false,false,false,2,0,$5) RETURNING id",
      [
        "Cliente Espejo QA",
        email,
        "PBKDF2WithHmacSHA256$200000$" + digest,
        salt.toString("hex").toUpperCase(),
        JSON.stringify({ role: "MANAGER", map: "osm", activeMapStyles: "osm" }),
      ],
    )
  ).rows[0].id;
  browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  const owner = await browser.newContext({
    viewport: { width: 1600, height: 1000 },
  });
  assert.equal(
    (
      await owner.request.post(base + "/api/session", {
        form: { email, password },
      })
    ).status(),
    200,
  );
  const created = await owner.request.post(base + "/api/devices", {
    data: {
      name: "Vehículo Espejo QA",
      uniqueId: "qa-" + crypto.randomUUID(),
      category: "car",
      attributes: { vehicleType: "sedan", vehicleColor: "#0A76C4" },
    },
  });
  assert.equal(created.status(), 200);
  deviceId = (await created.json()).id;
  for (let i = 0; i < 12; i++) {
    const time = new Date(Date.now() - (15 - i) * 60000).toISOString();
    await pool.query(
      "INSERT INTO tc_positions(protocol,deviceid,devicetime,fixtime,valid,latitude,longitude,altitude,speed,course,attributes) VALUES('qa',$1,$2,$2,true,$3,$4,1700,15,45,$5)",
      [
        deviceId,
        time,
        19.43 + i * 0.001,
        -99.14 + i * 0.001,
        JSON.stringify({ ignition: true }),
      ],
    );
  }
  const page = await owner.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base + "/");
  await page.getByLabel("Crear cuenta espejo de la selección").waitFor();
  await page
    .getByRole("checkbox", { name: "Vehículo Espejo QA", exact: true })
    .check();
  await page.getByLabel("Crear cuenta espejo de la selección").click();
  const modal = page
    .getByRole("dialog")
    .filter({ hasText: "Cuentas Espejo y Enlaces Temporales" });
  await modal
    .getByLabel("Nombre de referencia / Cliente")
    .fill("Rastreo Cliente QA");
  assert(
    await modal
      .getByRole("checkbox", { name: "Vehículo Espejo QA", exact: true })
      .isChecked(),
  );
  await page.screenshot({ path: path.join(out, "mirror-modal-crear.png") });
  const createResponse = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/mirror/create") && r.request().method() === "POST",
  );
  await modal
    .getByRole("button", { name: "GENERAR Y COMPARTIR ENLACE" })
    .click();
  const response = await createResponse;
  assert.equal(response.status(), 201);
  const mirror = await response.json();
  assert(mirror.url.startsWith(base + "/mirror/"), "Local URL must stay local");
  await modal.getByText("Activo (Vence en", { exact: false }).waitFor();
  await page.addStyleTag({
    content:
      '[data-sensitive="mirror-url"]{color:transparent!important;text-shadow:0 0 9px #64748b!important}',
  });
  await page.screenshot({ path: path.join(out, "mirror-historial.png") });
  const publicContext = await browser.newContext({
      viewport: { width: 1500, height: 960 },
    }),
    publicPage = await publicContext.newPage();
  const forbidden = [];
  publicPage.on("request", (r) => {
    const p = new URL(r.url()).pathname;
    if (p === "/api/session" || p === "/api/devices" || p === "/api/socket")
      forbidden.push(p);
  });
  publicPage.on("pageerror", (e) => errors.push(e.message));
  for (let i = 0; i < 2; i++) {
    await publicPage.goto(mirror.url);
    await publicPage
      .getByRole("heading", { name: "VigilaTeh · Rastreo Cliente QA" })
      .waitFor();
    await publicPage.reload();
    await publicPage
      .getByRole("heading", { name: "VigilaTeh · Rastreo Cliente QA" })
      .waitFor();
  }
  await publicPage.locator(".maplibregl-marker").waitFor();
  await publicPage.waitForTimeout(1200);
  await publicPage.screenshot({
    path: path.join(out, "mirror-vista-publica.png"),
  });
  assert.equal(await publicPage.getByLabel("Abrir ayuda").count(), 0);
  assert.equal((await publicContext.cookies()).length, 0);
  await publicContext.close();
  const reopened = await browser.newContext(),
    again = await reopened.newPage();
  await again.goto(mirror.url);
  await again
    .getByRole("heading", { name: "VigilaTeh · Rastreo Cliente QA" })
    .waitFor();
  const list = await (
    await owner.request.get(base + "/api/mirror/list")
  ).json();
  assert(list.find((t) => t.id === mirror.id).clicks >= 5);
  assert.equal(
    (
      await reopened.request.get(
        base +
          `/api/mirror/${mirror.token}/positions?deviceId=${deviceId + 10000}`,
      )
    ).status(),
    403,
  );
  assert.equal(
    (await reopened.request.get(base + "/api/devices")).status(),
    401,
  );
  assert.equal(
    (
      await reopened.request.get(
        base + `/api/mirror/${mirror.token}/events?deviceId=${deviceId}`,
      )
    ).status(),
    403,
  );
  assert.equal(
    (
      await reopened.request.post(base + "/api/mirror/create", { data: {} })
    ).status(),
    401,
  );
  assert.equal(
    (
      await owner.request.post(base + "/api/mirror/create", {
        data: {
          referenceName: "Foreign",
          vehicleIds: [deviceId + 10000],
          groupIds: [],
          expiresAt: new Date(Date.now() + 7200000).toISOString(),
          permissions: {
            readonly: true,
            showHistory: false,
            showEvents: false,
          },
        },
      })
    ).status(),
    403,
  );
  const allowed = await (
    await owner.request.post(base + "/api/mirror/create", {
      data: {
        referenceName: "Historial QA",
        vehicleIds: [deviceId],
        groupIds: [],
        expiresAt: new Date(Date.now() + 7200000).toISOString(),
        permissions: { readonly: true, showHistory: true, showEvents: true },
      },
    })
  ).json();
  const historyPage = await reopened.newPage();
  await historyPage.goto(allowed.url);
  await historyPage.getByRole("tab", { name: "Ver recorrido" }).click();
  await historyPage
    .getByRole("button", { name: "Consultar", exact: true })
    .click();
  await historyPage
    .getByRole("button", { name: "Reproducir", exact: true })
    .waitFor();
  await historyPage
    .getByRole("button", { name: "Reproducir", exact: true })
    .click();
  await historyPage
    .getByRole("button", { name: "Pausar", exact: true })
    .waitFor();
  await historyPage.getByRole("tab", { name: "Eventos", exact: true }).click();
  await historyPage
    .getByRole("button", { name: "Consultar", exact: true })
    .click();
  results.publicReplay = true;
  await modal.getByLabel("Revocar enlace Rastreo Cliente QA").click();
  await page
    .getByRole("dialog")
    .filter({ hasText: "Revocar enlace espejo" })
    .getByRole("button", { name: "Revocar enlace", exact: true })
    .click();
  await again.reload();
  await again
    .getByRole("heading", { name: "Enlace revocado", exact: true })
    .waitFor();
  await again.screenshot({ path: path.join(out, "mirror-revocado.png") });
  await pool.query(
    "UPDATE tc_mirror_tokens SET expires_at=NOW()-INTERVAL '1 second' WHERE id=$1 AND creator_user_id=$2",
    [allowed.id, userId],
  );
  await historyPage.reload();
  await historyPage
    .getByRole("heading", { name: "Enlace expirado", exact: true })
    .waitFor();
  await historyPage.screenshot({ path: path.join(out, "mirror-expirado.png") });
  assert.deepEqual(forbidden, []);
  assert.deepEqual(errors, []);
  results.anonymousReopenAndReload = true;
  results.revocationAndExpiry = true;
  results.zeroSessionRequests = true;
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();
  // The per-vehicle context menu uses the same modal.
  await page
    .locator('span[class*="vehicleIcon"]')
    .first()
    .click({ button: "right" });
  await page
    .getByRole("menuitem", { name: "Crear cuenta espejo", exact: true })
    .click();
  assert(
    await modal
      .getByRole("checkbox", { name: "Vehículo Espejo QA", exact: true })
      .isChecked(),
  );
  await modal.getByRole("button", { name: "Cerrar", exact: true }).click();
  await page
    .getByLabel("Crear cuenta espejo del vehículo", { exact: true })
    .click();
  assert(
    await modal
      .getByRole("checkbox", { name: "Vehículo Espejo QA", exact: true })
      .isChecked(),
  );
  await modal.getByRole("button", { name: "Cerrar", exact: true }).click();
  results.shareEntryPoints = true;
  // Additional widget checks are included once Task 3 is implemented.
  if (process.argv.includes("--help")) await helpQa(page, owner);
}
async function helpQa() {
  throw new Error("Help QA not installed yet");
}
(async () => {
  try {
    await run();
  } finally {
    await browser?.close();
    if (deviceId) {
      await pool.query("DELETE FROM tc_positions WHERE deviceid=$1", [
        deviceId,
      ]);
      await pool.query(
        "DELETE FROM tc_devices WHERE id=$1 AND uniqueid LIKE 'qa-%'",
        [deviceId],
      );
    }
    if (userId) {
      await pool.query("DELETE FROM tc_login_audit WHERE user_id=$1", [userId]);
      await pool.query("DELETE FROM tc_users WHERE id=$1 AND email=$2", [
        userId,
        email,
      ]);
    }
    await pool.end();
  }
  console.log(JSON.stringify({ ...results, temporaryQaCleanup: true }));
})().catch((e) => {
  console.error(e.message.replace(/[a-f0-9]{48,}/g, "[redacted]"));
  process.exitCode = 1;
});
