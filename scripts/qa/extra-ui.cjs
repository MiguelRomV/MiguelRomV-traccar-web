const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const fs = require("fs"),
  path = require("path"),
  assert = require("assert");
const fixture = JSON.parse(
  fs.readFileSync(process.env.FIXTURE_PATH || "work/test-fixture.json", "utf8"),
);
const output = path.resolve(
  __dirname,
  "../../docs/screenshots/refactor-v2-extra",
);
fs.mkdirSync(output, { recursive: true });
let browser;
(async () => {
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
    args: [
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  });
  const errors = [];
  async function context(user) {
    const ctx = await browser.newContext({
      viewport: { width: 1600, height: 1100 },
      locale: "es-MX",
    });
    const response = await ctx.request.post(
      "http://127.0.0.1:3001/api/session",
      { form: { email: user.email, password: fixture.password } },
    );
    assert.equal(response.status(), 200);
    const logged = await ctx.request.post(
      "http://127.0.0.1:3001/api/billing/auth/log-success",
      { data: {} },
    );
    assert.equal(logged.status(), 201);
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.route("**/api/commands/send", (route) =>
      route.fulfill({
        status: 503,
        json: { error: "Real commands prohibited during QA" },
      }),
    );
    return { ctx, page };
  }
  const { page } = await context(fixture.admin);
  async function shot(route, file, title) {
    await page.goto("http://127.0.0.1:3001" + route);
    await page
      .getByRole("heading", { name: title, exact: true, level: 1 })
      .waitFor();
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(output, file), fullPage: true });
  }
  await shot("/settings/account", "ajustes-cuenta.png", "Mi Cuenta");
  assert.equal(await page.locator("nav").first().locator("button").count(), 9);
  await shot("/settings/users", "ajustes-usuarios.png", "Usuarios");
  await page
    .getByRole("button", { name: "Nuevo usuario", exact: true })
    .click();
  await page.getByRole("dialog").waitFor();
  await page.screenshot({
    path: path.join(output, "ajustes-nuevo-usuario-paso1.png"),
  });
  await page
    .getByLabel("Nombre completo", { exact: true })
    .fill("Vista previa · Usuario");
  await page
    .getByLabel("Email", { exact: true })
    .fill("preview@example.invalid");
  await page.getByRole("button", { name: "Generar aleatoria" }).click();
  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  await page.getByText("Duración de la cuenta", { exact: true }).waitFor();
  await page.screenshot({
    path: path.join(output, "ajustes-nuevo-usuario-paso3.png"),
  });
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await shot("/commands", "comandos-admin.png", "Comandos");
  await page.route("**/api/commands/types?**", (route) =>
    route.fulfill({
      json: [
        "engineStop",
        "engineResume",
        "positionSingle",
        "rebootDevice",
        "custom",
        "positionPeriodic",
        "setConnection",
      ].map((type) => ({ type })),
    }),
  );
  await page.evaluate(async () => {
    const { default: store, devicesActions } = await import(
      "/src/store/" + "index.js"
    );
    store.dispatch(
      devicesActions.update(
        Object.values(store.getState().devices.items).map((d) => ({
          ...d,
          status: "online",
        })),
      ),
    );
  });
  const firstName = fixture.devices[0].name;
  await page.getByText(firstName, { exact: true }).first().click();
  await page
    .getByRole("button", { name: "Apagar Motor", exact: true })
    .waitFor();
  await page.screenshot({
    path: path.join(output, "comandos-admin.png"),
    fullPage: true,
    timeout: 15000,
    animations: "disabled",
  });
  await page.getByRole("button", { name: "Apagar Motor", exact: true }).click();
  await page.getByLabel("Escribe CONFIRMAR").waitFor();
  assert(
    await page
      .getByRole("button", { name: "Enviar comando", exact: true })
      .isDisabled(),
  );
  await page.screenshot({
    path: path.join(output, "comandos-apagar-modal.png"),
  });
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await shot("/reports/events", "reportes-nuevo.png", "Eventos");
  await shot("/notifications", "notificaciones-nuevo.png", "Notificaciones");
  await shot("/billing", "cobro-nuevo.png", "Cobro");
  if (!process.env.SKIP_REPLAY) {
    await page.goto("http://127.0.0.1:3001/replay");
    await page
      .getByRole("tab", { name: "Gráfico", exact: true })
      .waitFor({ timeout: 45000 });
    await page.locator("canvas.maplibregl-canvas").waitFor({ timeout: 45000 });
    await page.waitForTimeout(600);
    await page.screenshot({
      path: path.join(output, "replay-nuevo.png"),
      fullPage: true,
      timeout: 15000,
      animations: "disabled",
    });
  }
  if (!process.env.SKIP_VIDEO)
    for (const [tab, title] of [
      ["event", "Eventos de video"],
      ["live", "Video en vivo"],
      ["history", "Historial de video"],
      ["setting", "Configuración de video"],
    ])
      await shot("/video/" + tab, "video-" + tab + ".png", title);
  const { page: client } = await context(fixture.clients[0]);
  await client.route("**/api/commands/types?**", (route) =>
    route.fulfill({
      json: [
        "engineStop",
        "engineResume",
        "positionSingle",
        "rebootDevice",
      ].map((type) => ({ type })),
    }),
  );
  await client.goto("http://127.0.0.1:3001/commands");
  await client
    .getByRole("heading", { name: "Comandos", exact: true })
    .waitFor();
  await client.evaluate(async () => {
    const { default: store, devicesActions } = await import(
      "/src/store/" + "index.js"
    );
    store.dispatch(
      devicesActions.update(
        Object.values(store.getState().devices.items).map((d) => ({
          ...d,
          status: "online",
        })),
      ),
    );
  });
  await client.getByText(firstName, { exact: true }).first().click();
  assert.equal(
    await client
      .getByRole("tab", { name: "Personalizados", exact: true })
      .count(),
    0,
  );
  assert.equal(
    await client
      .getByText("Configuraciones Avanzadas", { exact: true })
      .count(),
    0,
  );
  await client.screenshot({
    path: path.join(output, "comandos-cliente.png"),
    fullPage: true,
  });
  assert.equal(
    await client.locator("nav").first().locator("button").count(),
    7,
  );
  assert.equal(
    (
      await client.request.get("http://127.0.0.1:3001/api/video/devices")
    ).status(),
    403,
  );
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      passed: true,
      errorCount: errors.length,
      screenshots: fs.readdirSync(output).length,
      realCommandsSent: 0,
    }),
  );
  await browser.close();
})().catch(async (error) => {
  console.error("Extra UI QA failed:", error.message);
  await browser?.close();
  process.exitCode = 1;
});
