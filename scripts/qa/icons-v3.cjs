const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const root = path.resolve(__dirname, "../../src/resources/icons/vehicles/v2"),
  output = path.resolve(__dirname, "../../docs/screenshots/refactor-v2-extra");
let browser;
(async () => {
  browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  const page = await browser.newPage({
      viewport: { width: 1600, height: 1000 },
    }),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(
    "http://localhost:3001/src/resources/icons/vehicles/v2/preview.html",
  );
  await page.waitForFunction(() => window.previewReady);
  await page.waitForFunction(() =>
    [...document.querySelectorAll("img")].every(
      (i) => i.complete && i.naturalWidth > 0,
    ),
  );
  assert.equal(await page.locator(".tile").count(), 91);
  const before = await page.locator("#selected").getAttribute("src");
  await page.locator('[data-color="#E53935"]').click();
  assert.notEqual(await page.locator("#selected").getAttribute("src"), before);
  await page.screenshot({
    path: path.join(output, "icons-grid.png"),
    fullPage: true,
  });
  for (const row of await page.locator(".row").all())
    await row.screenshot({
      path: path.join(
        output,
        "icons-v3-" + (await row.getAttribute("data-type")) + ".png",
      ),
    });
  const types = ["sedan", "pickup", "moto-sport"];
  const cells = types
    .map((t) => {
      const image = (folder) =>
        "data:image/svg+xml;base64," +
        Buffer.from(
          fs
            .readFileSync(path.join(folder, t + ".svg"), "utf8")
            .replaceAll("currentColor", "#0A76C4"),
        ).toString("base64");
      return `<section><h2>${t}</h2><div><figure><img src="${image(process.env.ICONS_BEFORE)}"><figcaption>Antes</figcaption></figure><figure><img src="${image(root)}"><figcaption>Después</figcaption></figure></div></section>`;
    })
    .join("");
  await page.setContent(
    "<html><head><style>body{background:#f5f7fa;font:16px system-ui;color:#0a192f;padding:32px}main{display:flex;gap:24px}section{background:white;padding:20px;border-radius:12px;flex:1}section div{display:flex}figure{margin:0;text-align:center}img{width:200px;height:200px}h1{margin-bottom:32px}</style></head><body><h1>VigilaTeh · comparación de siluetas</h1><main>" +
      cells +
      "</main></body></html>",
  );
  await page.waitForFunction(() =>
    [...document.querySelectorAll("img")].every(
      (i) => i.complete && i.naturalWidth > 0,
    ),
  );
  await page.screenshot({ path: path.join(output, "icons-comparison.png") });
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      passed: true,
      types: 13,
      combinations: 91,
      recolor: true,
      errors,
    }),
  );
  await browser.close();
})().catch(async (e) => {
  console.error(e);
  await browser?.close();
  process.exitCode = 1;
});
