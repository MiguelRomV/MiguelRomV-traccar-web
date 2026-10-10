const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
let browser;
(async () => {
  const types = [
    "sedan",
    "pickup",
    "moto-sport",
    "moto-box",
    "truck-box",
    "truck-dump",
    "bus",
    "truck-trailer",
    "crane",
    "excavator",
    "bulldozer",
    "grader",
    "mining-truck",
  ];
  const palette = [
    "#0A76C4",
    "#E53935",
    "#43A047",
    "#FB8C00",
    "#546E7A",
    "#212121",
    "#ECEFF1",
  ];
  const devices = types.map((type, i) => ({
    id: 2000 + i,
    name: `QA · ${type}`,
    uniqueId: `QA-${i}`,
    status: "online",
    category: "car",
    positionId: 3000 + i,
    lastUpdate: new Date().toISOString(),
    attributes: {
      vehicleType: type,
      vehicleColor: palette[i % 7],
      vehicleSize: 1.5,
    },
  }));
  const positions = devices.map((device, i) => ({
    id: 3000 + i,
    deviceId: device.id,
    latitude: 19.43 + (Math.floor(i / 5) - 1) * 0.004,
    longitude: -99.14 + ((i % 5) - 2) * 0.004,
    speed: 0,
    course: 0,
    valid: true,
    fixTime: device.lastUpdate,
    attributes: { ignition: false },
  }));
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
    viewport: { width: 1600, height: 1000 },
    locale: "es-MX",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    assert.equal(route.request().method(), "GET");
    if (url.pathname === "/api/server") return route.continue();
    return route.fulfill({
      json:
        url.pathname === "/api/session"
          ? {
              id: 999,
              name: "QA sintética",
              administrator: true,
              latitude: 19.43,
              longitude: -99.14,
              zoom: 15,
              attributes: {
                map: "osm",
                activeMapStyles: "osm",
                mapCluster: false,
              },
            }
          : url.pathname === "/api/devices"
            ? devices
            : url.pathname === "/api/positions"
              ? positions
              : [],
    });
  });
  await page.routeWebSocket("**/api/socket", (socket) =>
    socket.send(JSON.stringify({ devices, positions })),
  );
  await page.goto("http://localhost:3001/");
  await page.getByText("QA · mining-truck", { exact: true }).waitFor();
  await page.evaluate(async (points) => {
    const resource = performance
      .getEntriesByType("resource")
      .find((e) => /\/src\/store\/index.js/.test(e.name));
    const { default: store, sessionActions } = await import(resource.name);
    store.dispatch(sessionActions.updatePositions(points));
  }, positions);
  await page.waitForFunction(() =>
    performance
      .getEntriesByType("resource")
      .some((e) => e.name.includes("/src/map/core/MapView.jsx")),
  );
  await page.evaluate(async () => {
    const resource = performance
      .getEntriesByType("resource")
      .find((e) => e.name.includes("/src/map/core/MapView.jsx"));
    window.__qaMap = (await import(resource.name)).map;
  });
  await page.waitForFunction(
    () => {
      const map = window.__qaMap;
      const visible = new Set(
        map
          .queryRenderedFeatures()
          .filter((f) => f.properties.vehicleSize === 1.5)
          .map((f) => f.properties.vehicleType),
      );
      return map.isStyleLoaded() && visible.size === 13;
    },
    null,
    { timeout: 45000 },
  );
  await page.screenshot({
    path: path.resolve(
      __dirname,
      "../../docs/screenshots/refactor-v2-extra/mapa-13-iconos-v4.png",
    ),
  });
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      passed: true,
      visibleTypes: 13,
      factor: 1.5,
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
