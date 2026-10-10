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
  for (const [section, title, file] of [
    ["account", "Mi Cuenta", "cuenta"],
    ["devices", "Dispositivos", "dispositivos"],
    ["users", "Usuarios", "usuarios"],
  ]) {
    await page.setViewportSize({
      width: 1600,
      height: section === "account" ? 1600 : 1000,
    });
    await page.goto("http://localhost:3001/settings/" + section);
    await page.getByRole("heading", { name: title, exact: true }).waitFor();
    const sidebar = page.getByRole("complementary", { name: "Ajustes" });
    assert.equal(Math.round((await sidebar.boundingBox()).width), 240);
    assert.equal(await sidebar.getByRole("link").count(), 3);
    if (section === "users")
      await page
        .getByRole("cell", { name: "qa@example.test", exact: true })
        .waitFor();
    if (section === "devices")
      await page.getByRole("button", { name: "Editar apariencia" }).waitFor();
    await page.screenshot({
      path: path.join(output, "ajustes-" + file + "-v3.png"),
    });
    if (section === "users") {
      await page
        .getByRole("button", { name: "Nuevo usuario", exact: true })
        .click();
      await page
        .getByRole("dialog")
        .getByText("Datos básicos", { exact: true })
        .waitFor();
      await page.screenshot({
        path: path.join(output, "ajustes-usuarios-wizard-v3.png"),
      });
      await page.getByRole("button", { name: "Cancelar", exact: true }).click();
      await page.getByText("Suspendidos", { exact: true }).click();
      await page.waitForResponse(
        (r) =>
          r.url().includes("/api/admin/users?") &&
          r.url().includes("status=suspended"),
      );
    }
  }
  administrator = false;
  await page.goto("http://localhost:3001/settings/account");
  await page.getByRole("heading", { name: "Mi Cuenta", exact: true }).waitFor();
  assert.equal(
    await page
      .getByRole("complementary", { name: "Ajustes" })
      .getByRole("link")
      .count(),
    1,
  );
  assert.equal(writes, 0);
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      passed: true,
      sections: 3,
      wizard: true,
      roleVisibility: true,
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
