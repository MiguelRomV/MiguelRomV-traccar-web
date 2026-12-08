const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const fs = require("fs");
(async () => {
  const browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  const page = await browser.newPage({
    viewport: { width: 1620, height: 1000 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto("http://127.0.0.1:4174/preview.html");
  await page.waitForFunction(() => window.previewReady);
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll("#grid img")).every(
      (i) => i.complete && i.naturalWidth > 0,
    ),
  );
  const count = await page.locator("#grid .tile").count();
  if (count !== 91) throw Error("Expected 91 icons");
  const before = await page.locator("#selected").getAttribute("src");
  await page.locator('[data-color="#E53935"]').click();
  if (before === (await page.locator("#selected").getAttribute("src")))
    throw Error("Recolor failed");
  fs.mkdirSync(require("path").resolve("docs/screenshots"), {
    recursive: true,
  });
  await page.screenshot({
    path: require("path").resolve("docs/screenshots/icons-v2-grid.png"),
    fullPage: true,
  });
  await page.locator("#grid").screenshot({
    path: require("path").resolve("docs/screenshots/icons-v2-detail.png"),
  });
  console.log(JSON.stringify({ count, recolor: true, errors }));
  await browser.close();
})();
