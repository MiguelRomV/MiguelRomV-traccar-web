const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE ||
    "C:/Users/Miguel/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright",
);
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const output = path.resolve("docs/screenshots/adjustments-20261205");
fs.mkdirSync(output, { recursive: true });
const results = [];
let browser;
async function main() {
  browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  for (const width of [1440, 390]) {
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
      locale: "es-MX",
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const errors = [];
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    const expiry = new Date(Date.now() + 86400000).toISOString();
    const row = (id, properties = {}) => ({
      id,
      token: `fixture${id}`,
      referenceName: `Cliente QA ${id}`,
      expiresAt: expiry,
      revoked: false,
      vehicleCount: 1,
      groupCount: 0,
      creatorName: "QA local",
      clicks: 3,
      url: `https://example.test/mirror/fixture${id}`,
      ...properties,
    });
    const rows = [
      row(1),
      row(2),
      row(3, { expiresAt: "2020-01-01T00:00:00Z" }),
      row(4, { revoked: true }),
    ];
    let createBody;
    await context.route("**/api/**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/mirror/list")
        return route.fulfill({ json: rows });
      if (url.pathname === "/api/mirror/create") {
        createBody = route.request().postDataJSON();
        const created = row(5, createBody);
        rows.unshift(created);
        return route.fulfill({ status: 201, json: created });
      }
      throw new Error(`Unexpected fixture API: ${url.pathname}`);
    });
    await context.route("https://wa.me/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "WhatsApp fixture" }),
    );
    await page.goto("http://127.0.0.1:3001/tmp/qa-browser/mirror-fixture.html");
    await page.getByRole("button", { name: "Abrir fixture espejo" }).click();
    await page
      .getByRole("tab", { name: "Historial y Enlaces Activos (2)" })
      .waitFor();
    await page.getByLabel("Nombre de referencia / Cliente").fill("PRUEBA QA");
    const search = page.getByLabel("Buscar vehículo o grupo...");
    await search.fill("moto");
    assert.equal(
      await page.getByText("MOTO DT150 QA", { exact: true }).count(),
      1,
    );
    assert.equal(
      await page.getByText("CAMIONETA QA", { exact: true }).count(),
      0,
    );
    await search.fill("sin coincidencias");
    await page.getByText("No hay elementos que coincidan.").waitFor();
    await search.fill("");
    await page.getByRole("tab", { name: "Por Grupo", exact: true }).click();
    await search.fill("tehuacán");
    await page.getByText("Flota Tehuacán QA", { exact: true }).waitFor();
    await page.getByRole("tab", { name: "Por Vehículo", exact: true }).click();
    await search.fill("");
    await page
      .getByRole("button", { name: "Personalizado", exact: true })
      .click();
    await page.getByLabel("Vence el").fill("2027-01-01T12:00");
    await page.getByRole("button", { name: "7 días", exact: true }).click();
    assert.equal(await page.getByLabel("Vence el").count(), 0);
    await page.getByLabel("Mostrar historial de ruta").check();
    await page.getByLabel("Mostrar alertas y eventos").check();
    assert.equal(
      await page.getByLabel("Solo lectura (recomendado)").isDisabled(),
      true,
    );
    await page
      .getByRole("button", { name: "Generar Enlace Espejo", exact: true })
      .click();
    await page
      .getByText("¡Tu enlace espejo está listo!", { exact: true })
      .waitFor();
    assert.deepEqual(createBody.vehicleIds, [991]);
    assert.deepEqual(createBody.permissions, {
      readonly: true,
      showHistory: true,
      showEvents: true,
    });
    await page
      .getByRole("button", { name: "Copiar Enlace", exact: true })
      .click();
    await page
      .getByRole("button", { name: "¡Copiado!", exact: true })
      .waitFor();
    assert.equal(
      await page.evaluate(() => navigator.clipboard.readText()),
      "https://example.test/mirror/fixture5",
    );
    const whatsapp = page.getByRole("link", {
      name: "Compartir por WhatsApp",
      exact: true,
    });
    const shareUrl = new URL(await whatsapp.getAttribute("href"));
    assert.equal(shareUrl.hostname, "wa.me");
    assert.match(
      shareUrl.searchParams.get("text"),
      /PRUEBA QA: https:\/\/example.test\/mirror\/fixture5/,
    );
    const popupPromise = page.waitForEvent("popup");
    await whatsapp.click();
    const popup = await popupPromise;
    await popup.waitForLoadState();
    assert.match(popup.url(), /^https:\/\/wa.me\//);
    await popup.close();
    assert.equal(
      await page
        .locator("canvas, svg[aria-label*='QR'], [data-testid*='qr']")
        .count(),
      0,
    );
    await page.screenshot({
      path: path.join(output, `mirror-create-${width}.png`),
      fullPage: true,
    });
    const createOverflow = await page.evaluate(() => ({
      viewport: innerWidth,
      body: document.documentElement.scrollWidth,
      content: [
        ...document.querySelectorAll(
          '[data-testid="responsive-modal-content"]',
        ),
      ].map((e) => ({ width: e.clientWidth, scroll: e.scrollWidth })),
    }));
    assert.ok(createOverflow.body <= width, JSON.stringify(createOverflow));
    assert.ok(
      createOverflow.content.every((e) => e.scroll <= e.width + 1),
      JSON.stringify(createOverflow),
    );
    await page
      .getByRole("tab", { name: "Historial y Enlaces Activos (3)" })
      .click();
    await page
      .getByRole("columnheader", { name: "Referencia", exact: true })
      .waitFor();
    await page
      .getByRole("textbox", { name: "Buscar enlaces" })
      .fill("PRUEBA QA");
    assert.equal(await page.getByRole("row").count(), 2);
    await page.getByRole("textbox", { name: "Buscar enlaces" }).fill("");
    await page.screenshot({
      path: path.join(output, `mirror-history-${width}.png`),
      fullPage: true,
    });
    assert.equal(await page.getByText("Expirado", { exact: true }).count(), 1);
    assert.equal(await page.getByText("Revocado", { exact: true }).count(), 1);
    const historyOverflow = await page.evaluate(() => ({
      viewport: innerWidth,
      body: document.documentElement.scrollWidth,
      content: [
        ...document.querySelectorAll(
          '[data-testid="responsive-modal-content"]',
        ),
      ].map((e) => ({ width: e.clientWidth, scroll: e.scrollWidth })),
    }));
    assert.ok(historyOverflow.body <= width, JSON.stringify(historyOverflow));
    assert.ok(
      historyOverflow.content.every((e) => e.scroll <= e.width + 1),
      JSON.stringify(historyOverflow),
    );
    assert.deepEqual(errors, []);
    results.push({ width, passed: true, createOverflow, historyOverflow });
    await context.close();
  }
  fs.writeFileSync(
    path.join(output, "mirror-qa.json"),
    JSON.stringify(results, null, 2),
  );
  console.log(JSON.stringify(results));
}
main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close();
  });
