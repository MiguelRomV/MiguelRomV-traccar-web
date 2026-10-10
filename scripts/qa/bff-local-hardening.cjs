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
const ExcelJS = require("exceljs");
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
  const salt = crypto.randomBytes(24);
  const digest = crypto
    .pbkdf2Sync(password, salt, 200000, 24, "sha256")
    .toString("hex")
    .toUpperCase();
  const saved = await pool.query(
    "INSERT INTO tc_users(name,email,hashedpassword,salt,administrator,readonly,disabled,devicelimit,userlimit,attributes,latitude,longitude,zoom) VALUES($1,$2,$3,$4,true,false,false,1,0,$5,19.43,-99.14,12) RETURNING id",
    [
      "Hardening QA temporal",
      email,
      "PBKDF2WithHmacSHA256$200000$" + digest,
      salt.toString("hex").toUpperCase(),
      JSON.stringify({
        role: "ADMIN",
        map: "osm",
        activeMapStyles: "osm",
        mapCluster: false,
      }),
    ],
  );
  userId = saved.rows[0].id;
  browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
    args: ["--disable-dev-shm-usage"],
  });
  const a = await browser.newContext({
    viewport: { width: 1500, height: 960 },
  });
  const b = await browser.newContext({
    viewport: { width: 1500, height: 960 },
  });
  for (const context of [a, b]) {
    const login = await context.request.post(base + "/api/session", {
      form: { email, password },
    });
    assert.equal(login.status(), 200, "Traccar real login failed");
    const cookies = await context.cookies();
    assert(cookies.some((c) => c.name === "vigilateh_epoch" && c.httpOnly));
  }
  const created = await a.request.post(base + "/api/devices", {
    data: {
      name: "Vehículo QA temporal",
      uniqueId: "qa-" + crypto.randomUUID(),
      category: "car",
      attributes: { vehicleType: "sedan", vehicleColor: "#0A76C4" },
    },
  });
  assert.equal(created.status(), 200, "Create isolated QA device");
  deviceId = (await created.json()).id;
  const start = "2026-10-08T14:00:00Z",
    end = "2026-10-08T14:31:00Z";
  for (let i = 0; i < 30; i++) {
    const time = new Date(Date.parse(start) + i * 60000).toISOString();
    await pool.query(
      "INSERT INTO tc_positions(protocol,deviceid,devicetime,fixtime,valid,latitude,longitude,altitude,speed,course,attributes) VALUES('qa',$1,$2,$2,true,$3,$4,$5,15,45,$6)",
      [
        deviceId,
        time,
        19.43 + i * 0.0001,
        -99.14 + i * 0.0001,
        1700 + i,
        JSON.stringify({ ignition: true, distance: 15, totalDistance: i * 15 }),
      ],
    );
  }
  const devices = await a.request.get(base + "/api/devices");
  assert.equal(devices.status(), 200);
  assert((await devices.json()).some((d) => d.id === deviceId));
  results.realTraccarRest = true;
  const query = new URLSearchParams({
    deviceId: String(deviceId),
    from: start,
    to: end,
  });
  const positions = await a.request.get(base + "/api/positions?" + query);
  assert.equal(positions.status(), 200);
  assert.equal((await positions.json()).length, 30);
  results.realTraccarPositions = 30;
  const download = await a.request.get(base + "/api/reports/route?" + query, {
    headers: {
      Accept:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    },
  });
  assert.equal(download.status(), 200, "Native XLSX status");
  const xlsx = await download.body();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(xlsx);
  assert(workbook.worksheets.length > 0);
  results.realTraccarXlsx = {
    bytes: xlsx.length,
    sheets: workbook.worksheets.length,
    rows: workbook.worksheets[0].rowCount,
  };
  const pageA = await a.newPage(),
    pageB = await b.newPage();
  const errors = [];
  for (const page of [pageA, pageB])
    page.on("pageerror", (e) => errors.push(e.message));
  const sockets = { a: 0, b: 0, closedA: 0, closedB: 0 };
  for (const [page, key] of [
    [pageA, "a"],
    [pageB, "b"],
  ])
    page.on("websocket", (ws) => {
      if (ws.url().endsWith("/api/socket")) {
        ws.on("framereceived", () => {
          if (!ws.qaReceived) {
            ws.qaReceived = true;
            sockets[key]++;
          }
        });
        ws.on("close", () => sockets[key === "a" ? "closedA" : "closedB"]++);
      }
    });
  await Promise.all([
    pageA.goto(base + "/settings/account"),
    pageB.goto(base + "/settings/account"),
  ]);
  await pageA.getByRole("heading", { name: "Mi Cuenta" }).waitFor();
  await pageB.getByRole("heading", { name: "Mi Cuenta" }).waitFor();
  for (let i = 0; i < 20 && (!sockets.a || !sockets.b); i++)
    await pageA.waitForTimeout(500);
  assert(
    sockets.a && sockets.b,
    "Both browsers receive real Traccar WS frames",
  );
  await pageA.screenshot({ path: path.join(out, "bff-proxy-rest.png") });
  await pageA
    .getByRole("button", { name: "Cerrar otras sesiones", exact: true })
    .click();
  const dialog = pageA.getByRole("dialog");
  const responsePromise = pageA.waitForResponse(
    (r) =>
      r.url().endsWith("/api/billing/auth/revoke-others") &&
      r.request().method() === "POST",
  );
  const revokedAt = Date.now();
  await dialog
    .getByRole("button", { name: "Cerrar otras sesiones", exact: true })
    .click();
  const revokedResponse = await responsePromise;
  assert.equal(revokedResponse.status(), 200);
  results.revoke = await revokedResponse.json();
  await pageB
    .getByRole("dialog")
    .getByText(
      "Tu sesión fue cerrada desde otro dispositivo. Inicia sesión nuevamente.",
    )
    .waitFor();
  await pageB.waitForTimeout(250);
  const imageB = await pageB.screenshot();
  assert.equal((await b.request.get(base + "/api/devices")).status(), 401);
  await pageB.waitForURL("**/login", { timeout: 10000 });
  assert.equal((await a.request.get(base + "/api/devices")).status(), 200);
  for (let i = 0; i < 100 && sockets.a < 2; i++)
    await pageA.waitForTimeout(500);
  assert(
    sockets.a >= 2 && sockets.closedA >= 1 && sockets.closedB >= 1,
    "Current browser reconnects after both sockets close",
  );
  results.wsReconnectMs = Date.now() - revokedAt;
  assert(results.wsReconnectMs <= 60000);
  results.sockets = sockets;
  await pageA.evaluate(() => document.querySelector("main")?.scrollTo(0, 0));
  await pageA.screenshot({ path: path.join(out, "bff-ws-reconecta.png") });
  const imageA = await pageA.screenshot();
  const evidence = await a.newPage();
  await evidence.setViewportSize({ width: 1600, height: 650 });
  await evidence.setContent(
    `<html lang="es"><title>Revocación BFF local</title><style>body{font:18px Arial;background:#eef2f7;color:#0a192f}main{display:flex;gap:12px}section{width:50%}img{width:100%}</style><h1>Chrome · dos sesiones independientes · Traccar local real</h1><main><section><h2>A: vigente, WebSocket reconectado</h2><img src="data:image/png;base64,${imageA.toString("base64")}" /></section><section><h2>B: revocada, modal → login</h2><img src="data:image/png;base64,${imageB.toString("base64")}" /></section></main></html>`,
  );
  await evidence.screenshot({
    path: path.join(out, "bff-revocacion-2-navegadores.png"),
  });
  await evidence.setContent(
    `<h1>Reporte XLSX nativo · Traccar local → BFF → Chrome</h1><p>Usuario y dispositivo QA temporales. Telemetría sintética local: 30 posiciones.</p><p>HTTP ${download.status()} · ${xlsx.length} bytes · ${workbook.worksheets.length} hojas · ExcelJS abrió el archivo íntegro.</p><p>SHA-256: ${crypto.createHash("sha256").update(xlsx).digest("hex")}</p><pre>${JSON.stringify(workbook.worksheets[0].getSheetValues().slice(0, 9), null, 2)}</pre>`,
  );
  await evidence.screenshot({ path: path.join(out, "bff-descarga-xlsx.png") });
  await evidence.close();
  await pageA.goto(base + "/replay?" + query);
  await pageA.getByRole("tab", { name: "Gráfico" }).waitFor();
  await pageA.waitForFunction(
    () => document.querySelectorAll(".recharts-surface").length > 0,
    { timeout: 15000 },
  );
  await pageA.getByRole("button", { name: "Reproducir", exact: true }).click();
  await pageA.getByRole("button", { name: "Pausar", exact: true }).waitFor();
  await pageA.screenshot({ path: path.join(out, "bff-replay.png") });
  results.replay = true;
  await pageA.goto(base + "/video");
  await pageA.waitForTimeout(1500);
  const videoText = await pageA.locator("body").innerText();
  results.videoNoCamera =
    /Tus cámaras y grupos aparecerán aquí|La transmisión estará disponible cuando se integre una cámara compatible|La conexión de cámaras, almacenamiento y transmisión se integrará en una próxima versión/i.test(
      videoText,
    );
  assert(
    results.videoNoCamera,
    "Video must explicitly communicate unavailable camera integration",
  );
  await pageA.screenshot({ path: path.join(out, "bff-video-sin-camara.png") });
  fs.writeFileSync(
    path.join(out, "bff-local-results.json"),
    JSON.stringify(
      { ...results, pageErrors: errors, temporaryQaCleanup: true },
      null,
      2,
    ),
  );
  assert.deepEqual(errors, []);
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
  console.error(e.message);
  process.exitCode = 1;
});
