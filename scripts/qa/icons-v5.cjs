const { chromium } = require(process.env.PLAYWRIGHT_MODULE);
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1600, height: 1050 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const output = path.resolve("docs/screenshots/refactor-v2-extra");
    await page.goto(
      "http://localhost:3001/src/resources/icons/vehicles/v3/preview.html",
    );
    await page.waitForFunction(
      () =>
        window.previewReady &&
        [...document.images].every((i) => i.complete && i.naturalWidth),
    );
    assert.equal(await page.locator(".tile").count(), 91);
    await page.screenshot({
      path: path.join(output, "icons-v5-grid.png"),
      fullPage: true,
    });
    const initial = await page.locator("#selected").getAttribute("src");
    await page.locator('[data-color="#E53935"]').click();
    assert.notEqual(
      await page.locator("#selected").getAttribute("src"),
      initial,
    );
    const manifest = JSON.parse(
      fs.readFileSync(
        "src/resources/icons/vehicles/v3/pack-manifest.json",
        "utf8",
      ),
    );
    let rows = "";
    for (const item of manifest.filter((i) => i.active)) {
      const original = fs.readFileSync(
        path.join(
          "C:/Users/Miguel/Downloads/svg-vehiculos-isometricos/svg",
          item.source,
        ),
        "utf8",
      );
      const integrated = fs.readFileSync(
        path.join("src/resources/icons/vehicles/v3", item.target),
        "utf8",
      );
      const base = /data-body-color="([^"]+)"/.exec(integrated)[1];
      const recolored = await page.evaluate(
        async ({ svg, base }) =>
          (
            await import(
              window.location.origin + "/src/map/core/vehicleColor.js"
            )
          ).applyVehicleColor(svg, base),
        { svg: integrated, base },
      );
      const paths = (s) =>
        [...s.matchAll(/<path\b[^>]*\bd="([^"]+)"/g)].map((m) => m[1]);
      assert.deepEqual(paths(original), paths(integrated));
      const paints = (s) =>
        [...s.matchAll(/\.paint-\w+\{fill:(#[\dA-F]{6})/gi)].map((m) =>
          m[1].toUpperCase(),
        );
      assert.deepEqual(paints(original), paints(recolored));
      const img = (s) =>
        `<img src="data:image/svg+xml;base64,${Buffer.from(s).toString("base64")}">`;
      rows += `<section><b>${item.target}</b>${img(original)}${img(recolored)}</section>`;
    }
    await page.setContent(
      `<style>body{font:16px system-ui;background:#f5f7fa;margin:32px}section{display:grid;grid-template-columns:200px 180px 180px;align-items:center;gap:24px;background:white;margin:8px;padding:12px;border-radius:12px}img{width:180px;height:180px;object-fit:contain}</style><h1>Pack original / integrado · geometría y paleta originales conservadas</h1>${rows}`,
    );
    await page.waitForFunction(() =>
      [...document.images].every((i) => i.complete && i.naturalWidth),
    );
    await page.screenshot({
      path: path.join(output, "icons-v5-comparison.png"),
      fullPage: true,
    });
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        passed: true,
        imported: 19,
        active: 13,
        cells: 91,
        geometryUnchanged: true,
        originalPalettePreserved: true,
        errors,
      }),
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
