const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "../../src/resources/icons/vehicles/v2");
const output = path.resolve(
  __dirname,
  "../../docs/screenshots/refactor-v2-extra",
);
let browser;
(async () => {
  browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  const page = await browser.newPage({
    viewport: { width: 1600, height: 1050 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(
    "http://localhost:3001/src/resources/icons/vehicles/v2/preview.html",
  );
  await page.waitForFunction(
    () =>
      window.previewReady &&
      [...document.images].every((i) => i.complete && i.naturalWidth),
  );
  assert.equal(await page.locator(".tile").count(), 91);
  await page.screenshot({
    path: path.join(output, "icons-grid-v4.png"),
    fullPage: true,
  });
  for (const row of await page.locator(".row").all())
    await row.screenshot({
      path: path.join(
        output,
        `icons-v4-${await row.getAttribute("data-type")}.png`,
      ),
    });
  const old = await page.locator("#selected").getAttribute("src");
  await page.locator('[data-color="#E53935"]').click();
  assert.notEqual(await page.locator("#selected").getAttribute("src"), old);
  const reference =
    "data:image/png;base64," +
    fs.readFileSync(process.env.ICONS_REFERENCE).toString("base64");
  const icons = fs
    .readdirSync(root)
    .filter((f) => f.endsWith(".svg"))
    .map((f, i) => {
      const svg = fs.readFileSync(path.join(root, f), "utf8");
      assert.ok(
        (svg.match(/<path /g) || []).length >= 40 &&
          (svg.match(/<path /g) || []).length <= 70,
      );
      assert.ok(
        svg.includes('id="body-fill"') && svg.includes('viewBox="0 0 100 100"'),
      );
      const color = ["#0A76C4", "#E53935", "#FB8C00", "#546E7A"][i % 4];
      return `<figure><img src="data:image/svg+xml;base64,${Buffer.from(svg.replaceAll("currentColor", color)).toString("base64")}"><figcaption>${f.replace(".svg", "")}</figcaption></figure>`;
    })
    .join("");
  await page.setContent(
    `<html><head><style>body{margin:24px;background:#eee;font:16px system-ui;color:#0a192f}main{display:grid;grid-template-columns:1fr 1fr;gap:24px}.reference{width:100%;margin-top:40px}.grid{display:grid;grid-template-columns:repeat(4,1fr)}figure{margin:0;text-align:center}figure img{width:160px;height:160px}figcaption{font-size:12px}h2{font-size:20px}</style></head><body><h1>Referencia de Miguel y SVG v4 · comparación de acabado</h1><main><section><h2>Referencia adjunta</h2><img class="reference" src="${reference}"></section><section><h2>Vectores recolorables · 13 tipos</h2><div class="grid">${icons}</div></section></main></body></html>`,
  );
  await page.waitForFunction(() =>
    [...document.images].every((i) => i.complete && i.naturalWidth),
  );
  await page.screenshot({
    path: path.join(output, "icons-comparison-v4.png"),
    fullPage: true,
  });
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      passed: true,
      types: 13,
      colors: 7,
      paths: "40–70",
      errors,
    }),
  );
  await browser.close();
})().catch(async (e) => {
  console.error(e);
  await browser?.close();
  process.exitCode = 1;
});
