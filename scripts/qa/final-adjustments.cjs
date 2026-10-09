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
  altitude: 1500 + i,
  course: 45,
  address: "Ruta de prueba local",
  attributes: { ignition: i % 30 >= 5 },
}));
const events = [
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
  let writes = 0;
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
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
            administrator: true,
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
  await page.routeWebSocket("**/api/socket", (socket) =>
    socket.send(
      JSON.stringify({ devices: [device], positions: [positions[0]] }),
    ),
  );
  await page.goto("http://localhost:3001/settings/devices");
  await page
    .getByRole("heading", { name: "Dispositivos", exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Editar apariencia" }).waitFor();
  await page.screenshot({
    path: path.join(output, "ajustes-dispositivos.png"),
  });
  await page.getByRole("button", { name: "Editar apariencia" }).click();
  assert.equal(
    await page
      .getByRole("radiogroup", { name: "Tipo de vehículo", exact: true })
      .getByRole("radio")
      .count(),
    13,
  );
  await page.getByRole("radio", { name: "Pickup", exact: true }).click();
  await page.getByRole("radio", { name: "Rojo", exact: true }).click();
  await page
    .getByRole("dialog")
    .screenshot({ path: path.join(output, "ajustes-editar-apariencia.png") });
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.equal(device.attributes.vehicleType, "pickup");
  assert.equal(device.attributes.vehicleColor, "#E53935");
  assert.equal(writes, 1);
  // Client-side navigation must retain the Redux update without reloading.
  await page.getByRole("button", { name: "Mapa", exact: true }).click();
  await page.waitForFunction(
    async () => {
      const { map } = await import("/src/map/core/MapView.jsx");
      return (
        map.isStyleLoaded() &&
        map
          .queryRenderedFeatures()
          .some(
            (f) =>
              f.properties.deviceId === 991 &&
              f.properties.vehicleType === "pickup" &&
              f.properties.vehicleColor === "#E53935",
          )
      );
    },
    null,
    { timeout: 45000 },
  );
  if (process.argv.includes("--replay")) {
    await page.goto(
      "http://localhost:3001/replay?" +
        new URLSearchParams({
          deviceId: "991",
          from: positions[0].fixTime,
          to: positions.at(-1).fixTime,
        }),
    );
    await page.getByText("Distancia total", { exact: true }).waitFor();
    await page
      .getByRole("slider", { name: "Progreso del recorrido" })
      .waitFor();
    await page.getByRole("button", { name: "Reproducir", exact: true }).click();
    await page.waitForFunction(
      () =>
        Number(
          document
            .querySelector('[aria-label="Progreso del recorrido"]')
            .getAttribute("aria-valuenow"),
        ) > 0,
    );
    await page.getByRole("button", { name: "Pausar", exact: true }).click();
    const progress = await page
      .getByRole("slider")
      .getAttribute("aria-valuenow");
    await page.getByRole("tab", { name: "Datos", exact: true }).click();
    assert.equal(
      await page.getByRole("slider").getAttribute("aria-valuenow"),
      progress,
    );
    await page.getByRole("tab", { name: "Eventos", exact: true }).click();
    await page.getByRole("tab", { name: "Gráfico", exact: true }).click();
    await page.screenshot({ path: path.join(output, "replay-v3.png") });
  }
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      passed: true,
      errors,
      interceptedSaves: writes,
      realBackendWrites: 0,
      syntheticData: true,
    }),
  );
  await browser.close();
})().catch(async (e) => {
  console.error(e);
  await browser?.close();
  process.exitCode = 1;
});
