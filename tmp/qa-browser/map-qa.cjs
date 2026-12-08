const {
  chromium,
} = require("C:/Users/Miguel/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const output = path.resolve("docs/screenshots/adjustments-20261205");
let browser;
async function main() {
  browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
    args: [
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    locale: "es-MX",
  });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.stack);
  });
  await page.route("**/api/**", (route) => route.fulfill({ json: [] }));
  await page.route("https://tile.openstreetmap.org/**", (route) =>
    route.fulfill({
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5u0AAAAASUVORK5CYII=",
        "base64",
      ),
    }),
  );
  await page.goto("http://127.0.0.1:3001/tmp/qa-browser/map-fixture.html");
  const noSelection = page.getByRole("button", {
    name: "Selecciona un vehículo para abrir Street View",
    exact: true,
  });
  await noSelection.click();
  await page
    .getByRole("alert")
    .filter({ hasText: "Selecciona un vehículo para abrir Street View" })
    .waitFor();
  await page.screenshot({
    path: path.join(output, "map-streetview-no-selection.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Seleccionar posición QA" }).click();
  let popupUrl;
  await page.exposeFunction("recordOpen", (url) => {
    popupUrl = url;
  });
  await page.evaluate(() => {
    window.open = (url, target, features) => {
      window.__qaOpenOptions = { target, features };
      window.recordOpen(url);
    };
  });
  await page
    .getByRole("button", { name: "Abrir Google Street View", exact: true })
    .click();
  await page.waitForFunction(() => Boolean(window.__qaOpenOptions));
  assert.equal(
    popupUrl,
    "https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=18.437,-97.37748",
  );
  assert.deepEqual(await page.evaluate(() => window.__qaOpenOptions), {
    target: "_blank",
    features: "noopener,noreferrer",
  });
  const buttons = await page
    .locator(".maplibregl-ctrl-top-right button")
    .evaluateAll((elements) =>
      elements.map((e) => e.getAttribute("aria-label") || e.title),
    );
  assert.ok(!buttons.some((label) => /buscar|search/i.test(label)));
  await page
    .getByRole("button", { name: "Capas del Mapa", exact: true })
    .click();
  await page
    .getByRole("menuitem", { name: "Google Híbrido", exact: true })
    .waitFor();
  await page.screenshot({
    path: path.join(output, "map-google-hybrid-selector.png"),
    fullPage: true,
  });
  const maxZoom = await page.evaluate(() => window.__qaMap.getMaxZoom());
  assert.equal(maxZoom, 22);
  const nativeZoom = await page.evaluate(async () => {
    const browserModule = "/src/map/core/mapStyles.js";
    const { buildMapStyles } = await import(browserModule);
    return Object.fromEntries(
      buildMapStyles()
        .filter((s) =>
          ["esriSatellite", "googleSatellite", "googleHybrid"].includes(s.id),
        )
        .map((s) => [s.id, s.style.sources.custom.maxzoom]),
    );
  });
  assert.deepEqual(nativeZoom, {
    esriSatellite: 18,
    googleSatellite: 18,
    googleHybrid: 18,
  });
  assert.deepEqual(errors, []);
  const result = { passed: true, popupUrl, maxZoom, nativeZoom, buttons };
  fs.writeFileSync(
    path.join(output, "map-qa.json"),
    JSON.stringify(result, null, 2),
  );
  console.log(JSON.stringify(result));
}
main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close();
  });
