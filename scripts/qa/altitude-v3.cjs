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
  for (const missing of [false, true]) {
    if (missing)
      positions.forEach((p) => {
        p.altitude = 0;
      });
    await page.goto(
      "http://localhost:3001/replay?" +
        new URLSearchParams({
          deviceId: "991",
          from: positions[0].fixTime,
          to: positions.at(-1).fixTime,
        }),
    );
    await page.getByRole("tab", { name: "Gráfico", exact: true }).click();
    await page.getByRole("combobox", { name: "Variable", exact: true }).click();
    await page.getByRole("option", { name: "Altitud", exact: true }).click();
    if (missing) {
      await page
        .getByText("Este dispositivo no reporta datos de altitud.", {
          exact: true,
        })
        .waitFor();
      assert.equal(await page.locator(".recharts-wrapper").count(), 0);
    } else {
      await page.getByText("Máx: 1,845 m", { exact: true }).waitFor();
      await page
        .getByTestId("chart-metrics")
        .getByText(/Ascenso Acumulado: \+195 m/)
        .waitFor();
    }
    await page.screenshot({
      path: path.join(
        output,
        missing ? "replay-sin-altitud.png" : "replay-altitud-valida.png",
      ),
    });
  }
  assert.equal(writes, 0);
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      passed: true,
      validAndMissingAltitude: true,
      syntheticData: true,
      realBackendWrites: 0,
      errors,
    }),
  );
  await browser.close();
})().catch(async (e) => {
  console.error(e);
  await browser?.close();
  process.exitCode = 1;
});
