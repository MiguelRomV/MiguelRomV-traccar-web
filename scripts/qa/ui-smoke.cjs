const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const fs = require("fs");
const fixture = JSON.parse(fs.readFileSync("work/test-fixture.json", "utf8"));
const out = require("path").resolve("docs/screenshots");
let activeBrowser;
(async () => {
  const browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
    args: [
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  });
  activeBrowser = browser;
  const context = await browser.newContext({
      viewport: { width: 1440, height: 960 },
      locale: "es-MX",
    }),
    page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto("http://127.0.0.1:3001/login");
  await page.locator("input[name=email]").fill(fixture.admin.email);
  await page.locator("input[name=password]").fill(fixture.password);
  await page.locator("button[type=submit]").click();
  await page.waitForURL("http://127.0.0.1:3001/");
  await page.locator("nav").first().waitFor();
  const menu = await page.locator("nav").first().locator("button").count();
  if (menu !== 8) throw Error("Admin menu expected 8, got " + menu);
  for (const route of [
    "/notifications",
    "/commands",
    "/billing",
    "/settings/preferences",
    "/reports/events",
    "/reports/geofences",
    "/reports/trips",
    "/replay",
  ]) {
    await page.goto("http://127.0.0.1:3001" + route);
    await page.locator("nav").first().waitFor();
    await page.waitForTimeout(1000);
    if (route === "/notifications")
      await page.getByTestId("notifications-layout").waitFor();
    if (route === "/commands")
      await page.getByTestId("commands-layout").waitFor();
    if (["/notifications", "/commands", "/billing"].includes(route))
      await page.screenshot({
        path: out + "/ui-" + route.slice(1) + ".png",
        fullPage: true,
      });
  }
  for (const [route, target] of [
    ["/crm", "/"],
    ["/dashboard", "/"],
    ["/language", "/"],
    ["/reports/route", "/replay"],
    ["/reports/logs", "/reports/events"],
  ]) {
    await page.goto("http://127.0.0.1:3001" + route);
    await page.waitForURL("http://127.0.0.1:3001" + target);
  }
  const adminKpis = await context.request.get(
    "http://127.0.0.1:3001/api/billing/kpis",
  );
  if (adminKpis.status() !== 200) throw Error("Admin KPIs not 200");
  const clientContext = await browser.newContext({
      viewport: { width: 1440, height: 960 },
      locale: "es-MX",
    }),
    clientPage = await clientContext.newPage();
  clientPage.on("pageerror", (e) => errors.push(e.message));
  await clientPage.goto("http://127.0.0.1:3001/login");
  await clientPage.locator("input[name=email]").fill(fixture.clients[0].email);
  await clientPage.locator("input[name=password]").fill(fixture.password);
  await clientPage.locator("button[type=submit]").click();
  await clientPage.waitForURL("http://127.0.0.1:3001/");
  await clientPage.locator("nav").first().waitFor();
  if ((await clientPage.locator("nav").first().locator("button").count()) !== 7)
    throw Error("Client menu expected 7");
  await clientPage.goto("http://127.0.0.1:3001/billing");
  await clientPage.waitForURL("http://127.0.0.1:3001/");
  if (
    (
      await clientContext.request.get("http://127.0.0.1:3001/api/billing/kpis")
    ).status() !== 403
  )
    throw Error("Client KPIs not 403");
  fs.writeFileSync(
    "work/ui-results.json",
    JSON.stringify({
      adminMenu: menu,
      clientMenu: 7,
      routes: true,
      billingIsolation: true,
      errors,
    }),
  );
  console.log(
    JSON.stringify({
      adminMenu: menu,
      clientMenu: 7,
      routes: true,
      billingIsolation: true,
      errorCount: errors.length,
      errors,
    }),
  );
  await browser.close();
})().catch(async (e) => {
  console.error("UI smoke failed:", e.message);
  await activeBrowser?.close();
  process.exitCode = 1;
});
