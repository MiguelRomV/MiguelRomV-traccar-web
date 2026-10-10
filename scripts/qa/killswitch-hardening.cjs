/* eslint import-x/no-unresolved: off -- /src imports execute in Vite browser QA. */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const output = path.resolve(
  __dirname,
  "../../docs/screenshots/refactor-v2-extra",
);
fs.mkdirSync(output, { recursive: true });
const device = {
  id: 991,
  name: "Vehículo QA",
  uniqueId: "QA-991",
  category: "car",
  status: "online",
  attributes: { retainedAttribute: "keep" },
};
const base = Date.parse("2026-10-08T08:00:00-06:00");
const positions = Array.from({ length: 120 }, (_, i) => ({
  id: 1000 + i,
  deviceId: 991,
  latitude: 19.43 + i * 0.00005,
  longitude: -99.14 + i * 0.0001,
  fixTime: new Date(base + i * 60000).toISOString(),
  deviceTime: new Date(base + i * 60000).toISOString(),
  serverTime: new Date(base + i * 60000).toISOString(),
  valid: true,
  speed: i % 30 < 5 ? 0 : 15 + (i % 20),
  altitude:
    i <= 20
      ? 1700 - i * 2.5
      : i <= 60
        ? 1650 + (i - 20) * 4.875
        : i <= 100
          ? 1845 - (i - 60) * 4.5
          : 1665,
  course: 45,
  address: "Ruta de prueba local",
  attributes: { ignition: i % 30 >= 5 },
}));
const events = [
  {
    id: 2,
    deviceId: 991,
    positionId: 1030,
    type: "deviceUnknown",
    eventTime: positions[30].fixTime,
    attributes: {},
  },
  {
    id: 1,
    deviceId: 991,
    positionId: 1045,
    type: "alarm",
    eventTime: positions[45].fixTime,
    attributes: { alarm: "overspeed" },
  },
];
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
  const page = await browser.newPage({
    viewport: { width: 1600, height: 1000 },
    locale: "es-MX",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  let writes = 0;
  let administrator = true;
  const rangeQueries = [];
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.pathname === "/api/positions" && url.searchParams.has("from"))
      rangeQueries.push(Object.fromEntries(url.searchParams));
    if (req.method() === "PUT" && url.pathname === "/api/devices/991") {
      const updated = req.postDataJSON();
      assert.equal(updated.attributes.retainedAttribute, "keep");
      Object.assign(device, updated);
      writes += 1;
      return route.fulfill({ json: device });
    }
    assert.equal(req.method(), "GET", "No real backend mutations allowed");
    if (url.pathname === "/api/server") return route.continue();
    const json =
      url.pathname === "/api/session"
        ? {
            id: 999,
            name: "QA local",
            email: "qa@example.test",
            administrator,
            latitude: positions[0].latitude,
            longitude: positions[0].longitude,
            zoom: 15,
            attributes: {
              map: "osm",
              activeMapStyles: "osm",
              mapCluster: false,
            },
          }
        : url.pathname === "/api/devices"
          ? [device]
          : url.pathname === "/api/positions"
            ? url.searchParams.has("from")
              ? positions
              : [positions[0]]
            : url.pathname === "/api/reports/events"
              ? events
              : url.pathname === "/api/billing/clients"
                ? {
                    items: [
                      {
                        userId: 777,
                        name: "Cliente QA",
                        email: "qa@example.test",
                        status: "active",
                        vehicleCount: 1,
                        suspended: false,
                      },
                      {
                        userId: 778,
                        name: "Cliente suspendido QA",
                        email: "suspended@example.test",
                        status: "suspended",
                        vehicleCount: 1,
                        suspended: true,
                      },
                    ],
                    page: 1,
                    total: 2,
                    pages: 1,
                  }
                : url.pathname === "/api/billing/kpis"
                  ? {
                      mrr: 100,
                      active_clients: 1,
                      overdue_invoices: 0,
                      upcoming_due: 0,
                    }
                  : url.pathname === "/api/admin/users"
                    ? {
                        items: [
                          {
                            id: 999,
                            name: "QA local",
                            email: "qa@example.test",
                            administrator: true,
                            attributes: { role: "ADMIN" },
                            vehicleCount: 1,
                            state: "active",
                          },
                        ],
                        total: 1,
                      }
                    : url.pathname === "/api/account"
                      ? {
                          agent: "Chrome/130 Windows",
                          sessions: { items: [], total: 0 },
                          session: { first_seen: new Date().toISOString() },
                        }
                      : [];
    return route.fulfill({ json });
  });
  await page.routeWebSocket("**/api/socket", (socket) => {
    const send = () =>
      socket.send(
        JSON.stringify({ devices: [device], positions: [positions[0]] }),
      );
    send();
    const timer = setInterval(send, 1000);
    timer.unref();
    socket.onClose(() => clearInterval(timer));
  });
  await page.goto("http://localhost:3001/billing");
  await page.getByLabel("Suspender Cliente QA", { exact: true }).waitFor();
  await page.getByLabel("Suspender Cliente QA", { exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  if (process.argv.includes("--before")) {
    console.log(
      JSON.stringify({
        modalPresent: true,
        typedConfirmation: await dialog
          .getByLabel("Escribe CONFIRMAR para proceder")
          .count(),
        expectedTitle: await dialog
          .getByText("¿Suspender cuenta de Cliente QA?", { exact: true })
          .count(),
      }),
    );
  } else {
    await dialog
      .getByText("¿Suspender cuenta de Cliente QA?", { exact: true })
      .waitFor();
    const button = dialog.getByRole("button", {
      name: "Suspender cuenta",
      exact: true,
    });
    assert(await button.isDisabled());
    await dialog
      .getByLabel("Escribe CONFIRMAR para proceder")
      .fill("CONFIRMAR");
    assert(await button.isEnabled());
    await page.screenshot({
      path: path.join(output, "killswitch-suspend.png"),
    });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.screenshot({ path: path.join(output, "killswitch-mobile.png") });
    assert((await dialog.boundingBox()).width <= 343);
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page
      .getByLabel("Suspender Cliente suspendido QA", { exact: true })
      .click();
    await dialog
      .getByRole("button", { name: "Reactivar cuenta", exact: true })
      .waitFor();
    assert.equal(await dialog.getByRole("textbox").count(), 0);
    await page.screenshot({
      path: path.join(output, "killswitch-reactivar.png"),
    });
    assert.deepEqual(errors, []);
    assert.equal(writes, 0);
    console.log(
      JSON.stringify({
        passed: true,
        desktop: true,
        mobile375: true,
        syntheticData: true,
        realBackendWrites: 0,
      }),
    );
  }
  await browser.close();
})().catch(async (e) => {
  console.error(e);
  await browser?.close();
  process.exitCode = 1;
});
