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
  if (process.argv.includes("--whatsapp-only")) {
    await whatsappQa(page, owner);
    assert.deepEqual(errors, []);
    return;
  }
  if (process.argv.includes("--help-only")) {
    await helpQa(page, owner);
    assert.deepEqual(errors, []);
    return;
  }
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
  const tileResponses = [];
  publicPage.on("response", (r) => {
    const url = new URL(r.url());
    if (
      /locationiq|openfreemap|openstreetmap|maptiler|cartocdn/.test(
        url.hostname,
      )
    )
      tileResponses.push({
        host: url.hostname,
        status: r.status(),
        request: r.request(),
      });
  });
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
  // Wait for viewport tiles, not merely a style JSON/marker. Vector providers
  // can mount the marker several seconds before drawing the basemap.
  await publicPage
    .waitForResponse(
      (r) =>
        /\/(?:\d+)\/(?:\d+)\/(?:\d+)(?:\.[a-z0-9]+)?$/i.test(
          new URL(r.url()).pathname,
        ) && r.ok(),
    )
    .catch(() =>
      assert(
        tileResponses.some(
          (r) =>
            r.status === 200 &&
            /\/(?:\d+)\/(?:\d+)\/(?:\d+)(?:\.[a-z0-9]+)?$/i.test(
              new URL(r.request.url()).pathname,
            ),
        ),
      ),
    );
  await publicPage.waitForTimeout(1200);
  await publicPage.screenshot({
    path: path.join(out, "mirror-vista-publica.png"),
  });
  if (process.argv.includes("--tiles-only")) {
    await publicPage
      .waitForResponse(
        (r) =>
          /locationiq|openfreemap|openstreetmap|maptiler|cartocdn/.test(
            new URL(r.url()).hostname,
          ) && r.ok(),
      )
      .catch(() => assert(tileResponses.some((r) => r.status === 200)));
    await publicPage.locator(".maplibregl-ctrl-zoom-in").click();
    const canvas = publicPage.locator(".maplibregl-canvas");
    const box = await canvas.boundingBox();
    await publicPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await publicPage.mouse.down();
    await publicPage.mouse.move(
      box.x + box.width / 2 + 40,
      box.y + box.height / 2 + 20,
    );
    await publicPage.mouse.up();
    await publicPage
      .getByRole("button", { name: /Vehículo Espejo QA/ })
      .click();
    await publicPage.waitForTimeout(1000);
    assert(tileResponses.some((r) => r.status === 200));
    assert(!tileResponses.some((r) => r.status === 403));
    for (const r of tileResponses) {
      const headers = await r.request.allHeaders();
      if (headers.referer) assert.equal(headers.referer, base + "/");
    }
    await publicPage.screenshot({
      path: path.join(out, "mirror-tiles-fix.png"),
    });
    const diagnostic = await publicContext.newPage();
    await diagnostic.setContent(
      '<h1>Espejo: diagnóstico de red local</h1><p>Respuestas reales del proveedor, sin URLs ni credenciales.</p><pre id="results"></pre>',
    );
    await diagnostic.locator("#results").evaluate(
      (el, rows) => {
        el.textContent = JSON.stringify(rows, null, 2);
      },
      tileResponses.map(({ host, status }) => ({ host, status })),
    );
    await diagnostic.screenshot({
      path: path.join(out, "mirror-tiles-consola.png"),
    });
    results.tiles = {
      responses: tileResponses.length,
      no403: true,
      originOnlyReferrer: true,
      zoomPanSelection: true,
    };
    assert.deepEqual(errors, []);
    return;
  }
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
  // Include widget checks with the full mirror regression when requested.
  if (process.argv.includes("--help")) await helpQa(page, owner);
  assert.deepEqual(errors, []);
}
async function helpQa(page, owner) {
  const fab = page.getByLabel("Abrir ayuda", { exact: true });
  await fab.waitFor();
  await page.screenshot({ path: path.join(out, "help-fab-cerrado.png") });
  await fab.click();
  const panel = page.getByRole("dialog", { name: "Centro de ayuda" });
  await panel.waitFor();
  await page
    .getByText("TypeError:", { exact: false })
    .count()
    .then((count) => assert.equal(count, 0));
  const search = panel.getByLabel("Buscar en ayuda");
  await page.waitForFunction(
    () =>
      document.activeElement?.getAttribute("aria-label") === "Buscar en ayuda",
  );
  assert(await search.evaluate((el) => el === document.activeElement));
  await page.screenshot({ path: path.join(out, "help-panel-abierto.png") });
  await page.locator(".maplibregl-ctrl-zoom-in").first().click();
  assert(await panel.isVisible());
  await search.fill("cortar motor");
  const question = panel.getByRole("button", {
    name: "¿Cómo envío el comando de corte de motor?",
  });
  await question.waitFor();
  assert((await panel.locator("mark").count()) > 0);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, "help-busqueda.png") });
  await question.click();
  await panel
    .locator("#help-answer-comandos-como-envio-el-comando-de-corte-de-motor")
    .getByText("[Contenido pendiente — Miguel editará]", { exact: true })
    .waitFor();
  await panel
    .getByLabel("No me sirvió: ¿Cómo envío el comando de corte de motor?", {
      exact: true,
    })
    .click();
  assert(
    await panel
      .getByRole("link", { name: "Hablar con soporte", exact: true })
      .isVisible(),
  );
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, "help-acordeon-abierto.png") });
  const support = panel.getByRole("link", {
    name: "Hablar con un asesor",
    exact: false,
  });
  const url = new URL(await support.getAttribute("href"));
  assert.equal(url.pathname, "/525612033478");
  assert(url.searchParams.get("text").includes("Cliente Espejo QA"));
  await owner.route("https://wa.me/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<p>QA: destino WhatsApp verificado; no se envió mensaje.</p>",
    }),
  );
  const popupPromise = owner.waitForEvent("page");
  await support.click();
  const popup = await popupPromise;
  await popup.close();
  await search.fill("zqvxnp0123456789");
  await panel
    .getByText("No encontramos nada con esa búsqueda", { exact: true })
    .waitFor();
  assert(await support.isVisible());
  assert(
    new URL(await support.getAttribute("href")).searchParams
      .get("text")
      .includes("zqvxnp0123456789"),
  );
  await owner.setOffline(true);
  await panel
    .getByText(/Sin conexión. Puedes consultar la ayuda guardada/)
    .waitFor();
  await owner.setOffline(false);
  await panel.getByLabel("Limpiar búsqueda").click();
  await panel.getByRole("button", { name: /Uso del Mapa/ }).focus();
  await page.keyboard.press("Enter");
  assert.equal(
    await panel
      .getByRole("button", { name: /Uso del Mapa/ })
      .getAttribute("aria-expanded"),
    "true",
  );
  await page.keyboard.press("Tab");
  assert(
    await page.evaluate(() => document.activeElement?.tagName === "BUTTON"),
  );
  await panel.getByRole("button", { name: /Envío de Comandos/ }).focus();
  await page.keyboard.press("Enter");
  assert.equal(
    await panel
      .getByRole("button", { name: /Uso del Mapa/ })
      .getAttribute("aria-expanded"),
    "false",
  );
  await page.keyboard.press("Escape");
  assert.equal(await panel.count(), 0);
  assert(
    await page
      .getByLabel("Abrir ayuda", { exact: true })
      .evaluate((el) => el === document.activeElement),
  );
  await page.getByLabel("Abrir ayuda", { exact: true }).click();
  await page.reload();
  await page.getByRole("dialog", { name: "Centro de ayuda" }).waitFor();
  await page.goto(base + "/settings/account");
  await page.getByRole("dialog", { name: "Centro de ayuda" }).waitFor();
  const accountLink = page
    .getByRole("dialog", { name: "Centro de ayuda" })
    .getByRole("link", { name: "Hablar con un asesor", exact: false });
  assert(
    new URL(await accountLink.getAttribute("href")).searchParams
      .get("text")
      .includes("/settings/account"),
  );
  await page.setViewportSize({ width: 375, height: 812 });
  const mobilePanel = page.getByRole("dialog", { name: "Centro de ayuda" });
  const bounds = await mobilePanel.boundingBox();
  assert.equal(Math.round(bounds.width), 375);
  assert(Math.abs(bounds.height - 812 * 0.85) < 2);
  await page.screenshot({ path: path.join(out, "help-mobile.png") });
  await page.goto(base + "/login");
  assert.equal(
    await page.getByLabel("Abrir ayuda", { exact: true }).count(),
    0,
  );
  assert.equal(
    await page.getByRole("dialog", { name: "Centro de ayuda" }).count(),
    0,
  );
  results.help = {
    search: true,
    feedback: true,
    supportUrl: true,
    noMessagesSent: true,
    outsideMapInteractive: true,
    escFocus: true,
    keyboardAccordions: true,
    offlineCacheAndMissingSearchSupport: true,
    persistsReloadNavigation: true,
    mobile375: true,
    hiddenOnLoginAndMirror: true,
  };
}
async function whatsappQa(page, owner) {
  await page.goto(base + "/settings/account");
  await page.getByRole("heading", { name: "Mi Cuenta", exact: true }).waitFor();
  assert.equal(
    await page.getByText("Estado de WhatsApp", { exact: true }).count(),
    0,
  );
  await page.screenshot({
    path: path.join(out, "whatsapp-status-non-admin.png"),
  });
  assert.equal(
    (await owner.request.get(base + "/api/admin/whatsapp/status")).status(),
    403,
  );
  assert.equal(
    (await owner.request.post(base + "/api/admin/whatsapp/reconnect")).status(),
    403,
  );
  const anonymous = await browser.newContext();
  assert.equal(
    (await anonymous.request.get(base + "/api/admin/whatsapp/status")).status(),
    401,
  );
  await anonymous.close();
  await pool.query(
    "UPDATE tc_users SET administrator=true WHERE id=$1 AND email=$2",
    [userId, email],
  );
  const admin = await browser.newContext({
    viewport: { width: 1500, height: 1100 },
  });
  assert.equal(
    (
      await admin.request.post(base + "/api/session", {
        form: { email, password },
      })
    ).status(),
    200,
  );
  const actual = await admin.request.get(base + "/api/admin/whatsapp/status");
  assert.equal(actual.status(), 200);
  assert.equal((await actual.json()).evolutionReachable, false);
  const p = await admin.newPage();
  await p.clock.install();
  await p.goto(base + "/settings/account");
  await p.getByText("Evolution no responde", { exact: true }).waitFor();
  await p
    .getByText("Estado de WhatsApp", { exact: true })
    .scrollIntoViewIfNeeded();
  await p.screenshot({
    path: path.join(out, "whatsapp-status-local-guard.png"),
  });
  let state = "open",
    statusCalls = 0,
    reconnectCalls = 0;
  // Explicit UI fixtures only: do not contact an actual Evolution session.
  const makeQr = createRequire(path.join(repo, "package.json"))(
    "qrcode-generator",
  );
  const code = makeQr(0, "M");
  code.addData("VIGILATEH LOCAL QA - NOT A WHATSAPP SESSION");
  code.make();
  const fixturePng = await p.evaluate(
    (data) =>
      new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = img.width;
          canvas.height = img.height;
          canvas.getContext("2d").drawImage(img, 0, 0);
          resolve(canvas.toDataURL("image/png"));
        };
        img.onerror = reject;
        img.src = data;
      }),
    code.createDataURL(8, 4),
  );
  await admin.route("**/api/admin/whatsapp/status", (route) => {
    statusCalls++;
    return route.fulfill({
      json: {
        state,
        number: "2382192708",
        instanceName: "vigilateh",
        lastCheck: new Date().toISOString(),
        evolutionReachable: true,
        message: state === "open" ? "Conectado" : "Desconectado",
      },
    });
  });
  await admin.route("**/api/admin/whatsapp/reconnect", (route) => {
    reconnectCalls++;
    return route.fulfill({ json: { qr: fixturePng, expiresIn: 60 } });
  });
  await p.reload();
  await p.getByText("Conectado", { exact: true }).waitFor();
  await p.evaluate(() => {
    const label = document.createElement("div");
    label.textContent =
      "QA LOCAL: estado y QR simulados; no es una sesión real";
    Object.assign(label.style, {
      position: "fixed",
      top: "0",
      right: "0",
      padding: "8px",
      background: "#fff3cd",
      color: "#0A192F",
      zIndex: 99999,
    });
    document.body.append(label);
  });
  await p
    .getByText("Estado de WhatsApp", { exact: true })
    .scrollIntoViewIfNeeded();
  await p.screenshot({ path: path.join(out, "whatsapp-status-connected.png") });
  state = "close";
  await p.getByLabel("Actualizar estado de WhatsApp").click();
  await p
    .getByText("Desconectado — los mensajes de alertas no se envían", {
      exact: true,
    })
    .waitFor();
  await p.screenshot({
    path: path.join(out, "whatsapp-status-disconnected.png"),
  });
  await p
    .getByRole("button", { name: "Reconectar WhatsApp", exact: true })
    .click();
  await p.getByAltText("Código QR para vincular WhatsApp").waitFor();
  await p.getByText(/Este código expira en/).waitFor();
  await p.screenshot({ path: path.join(out, "whatsapp-reconnect-modal.png") });
  const before = statusCalls;
  state = "open";
  await p
    .getByText("WhatsApp reconectado correctamente.", { exact: true })
    .waitFor({ timeout: 17000 });
  assert(statusCalls > before);
  assert.equal(
    await p.getByAltText("Código QR para vincular WhatsApp").count(),
    0,
  );
  state = "close";
  await p.getByLabel("Actualizar estado de WhatsApp").click();
  await p
    .getByRole("button", { name: "Reconectar WhatsApp", exact: true })
    .click();
  await p.getByAltText("Código QR para vincular WhatsApp").waitFor();
  const generated = reconnectCalls;
  const refreshedQr = p.waitForResponse((r) =>
    r.url().endsWith("/api/admin/whatsapp/reconnect"),
  );
  await p.clock.fastForward(45000);
  await refreshedQr;
  await p.waitForFunction(() =>
    document.querySelector('img[alt="Código QR para vincular WhatsApp"]'),
  );
  assert(reconnectCalls > generated);
  await p.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const hiddenCalls = statusCalls;
  await p.clock.fastForward(30000);
  assert.equal(statusCalls, hiddenCalls);
  await p.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await p.waitForResponse((r) =>
    r.url().endsWith("/api/admin/whatsapp/status"),
  );
  await p.getByRole("button", { name: "Cerrar", exact: true }).click();
  await p.goto(base + "/login");
  const unmounted = statusCalls;
  await p.clock.fastForward(30000);
  assert.equal(statusCalls, unmounted);
  results.whatsapp = {
    nonAdminHiddenAnd403: true,
    anonymous401: true,
    realLocalGuardUnknown: true,
    uiStatesAndQrFixtures: true,
    autoCloseWithin15s: true,
    qrRefresh45s: true,
    hiddenPauseAndUnmountCleanup: true,
    reconnectCalls,
  };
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
