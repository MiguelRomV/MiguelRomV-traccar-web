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
  await page.goto("http://localhost:3001/settings/devices");
  await page
    .getByRole("heading", { name: "Dispositivos", exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Editar apariencia" }).waitFor();
  // Seed only telemetry in the synthetic session. Appearance must still come
  // from the UI's intercepted PUT and Redux update, never from this fixture.
  await page.evaluate(async (point) => {
    const resource = performance
      .getEntriesByType("resource")
      .find((e) => /\/src\/store\/index.js/.test(e.name));
    const { default: store, sessionActions } = await import(resource.name);
    store.dispatch(sessionActions.updatePositions([point]));
  }, positions[0]);
  await page.screenshot({
    path: path.join(output, "ajustes-dispositivos-v4.png"),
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
  const sizeSlider = page.getByRole("slider", { name: /Tamaño del icono/ });
  assert.equal(await sizeSlider.getAttribute("aria-valuenow"), "2");
  await sizeSlider.press("End");
  await page.getByText("Tamaño: Muy grande (1.5×)", { exact: true }).waitFor();
  assert.equal(
    await page
      .getByAltText("Vista previa: Pickup")
      .evaluate((el) => el.getBoundingClientRect().width),
    180,
  );
  await page
    .getByRole("dialog")
    .screenshot({ path: path.join(output, "ajustes-tamano-icono.png") });
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.equal(device.attributes.vehicleType, "pickup");
  assert.equal(device.attributes.vehicleColor, "#E53935");
  assert.equal(writes, 1);
  assert.equal(device.attributes.vehicleSize, 1.5);
  // Client-side navigation must retain the Redux update without reloading.
  await page.getByRole("button", { name: "Mapa", exact: true }).click();
  await page.evaluate(async () => {
    const resource = performance
      .getEntriesByType("resource")
      .find((e) => e.name.includes("/src/map/core/MapView.jsx"));
    if (!resource) throw new Error("Visible map module not loaded");
    window.__qaMap = (await import(resource.name)).map;
  });
  await page.waitForFunction(
    () => {
      const map = window.__qaMap;
      return (
        map.isStyleLoaded() &&
        map
          .queryRenderedFeatures()
          .some(
            (f) =>
              f.properties.deviceId === 991 &&
              f.properties.vehicleType === "pickup" &&
              f.properties.vehicleColor === "#E53935" &&
              f.properties.vehicleSize === 1.5,
          )
      );
    },
    null,
    { timeout: 45000 },
  );
  const sizeHandle = await page.waitForFunction(
    () => {
      const map = window.__qaMap;
      const layer = map
        .getStyle()
        ?.layers.find(
          (l) =>
            Array.isArray(l.layout?.["icon-image"]) &&
            JSON.stringify(l.layout["icon-image"]).includes("vehicle-"),
        );
      if (!layer || !map.hasImage("vehicle-v3-pickup-E53935")) return false;
      window.__qaMap = map;
      return map.getLayoutProperty(layer.id, "icon-size");
    },
    null,
    { timeout: 45000 },
  );
  const iconSize = await sizeHandle.jsonValue();
  assert.deepEqual(iconSize, [
    "*",
    0.625,
    ["coalesce", ["get", "vehicleSize"], 1],
  ]);
  await page.screenshot({ path: path.join(output, "mapa-iconos-grandes.png") });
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
    assert.equal(
      await page.getByText("deviceUnknown", { exact: true }).count(),
      0,
    );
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
    await page
      .getByRole("button", { name: /^En ruta / })
      .first()
      .click();
    assert.equal(
      await page.getByRole("slider").getAttribute("aria-valuenow"),
      "5",
    );
    await page.getByRole("slider").press("End");
    assert.equal(
      await page.getByRole("slider").getAttribute("aria-valuenow"),
      "119",
    );
    await page.getByRole("combobox", { name: "Variable", exact: true }).click();
    await page.getByRole("option", { name: "Altitud", exact: true }).click();
    await page
      .getByTestId("chart-metrics")
      .getByText(/Ascenso Acumulado: \+195 m/)
      .waitFor();
    await page
      .getByTestId("chart-metrics")
      .getByText(/Descenso Acumulado: -230 m/)
      .waitFor();
    await page.getByText("Máx: 1,845 m", { exact: true }).waitFor();
    await page.getByText("Mín: 1,650 m", { exact: true }).waitFor();
    assert(
      (
        await page
          .locator(".recharts-yAxis .recharts-cartesian-axis-tick-value")
          .allTextContents()
      ).every(
        (t) => t.includes("m") && Number(t.replace(/[^\d.]/g, "")) > 1200,
      ),
    );
    await page.screenshot({ path: path.join(output, "replay-altitud-v2.png") });
    const chartBounds = await page.locator(".recharts-wrapper").boundingBox();
    await page.mouse.move(
      chartBounds.x + chartBounds.width * 0.5,
      chartBounds.y + chartBounds.height * 0.5,
    );
    await page
      .locator(".recharts-tooltip-item-value")
      .filter({ hasText: /\d.* m$/ })
      .waitFor();
    await page.getByRole("combobox", { name: "Variable", exact: true }).click();
    await page.getByRole("option", { name: "Ignición", exact: true }).click();
    await page.getByRole("combobox", { name: "Variable", exact: true }).click();
    await page.getByRole("option", { name: "Velocidad", exact: true }).click();
    await page.evaluate(async () => {
      const resource = performance
        .getEntriesByType("resource")
        .find((e) => e.name.includes("/src/map/core/MapView.jsx"));
      window.__qaMap = (await import(resource.name)).map;
    });
    await page.waitForFunction(
      () => {
        const map = window.__qaMap;
        const f = map.queryRenderedFeatures();
        return (
          f.some((x) => x.properties.label === "A") &&
          f.some((x) => x.properties.label === "B")
        );
      },
      null,
      { timeout: 30000 },
    );
    for (let i = 0; i < 6; i += 1)
      await page.getByRole("slider").press("PageDown");
    assert.equal(
      await page.getByRole("slider").getAttribute("aria-valuenow"),
      "59",
    );
    await page.waitForFunction(
      (point) => {
        const map = window.__qaMap;
        return map
          .queryRenderedFeatures()
          .some(
            (f) =>
              f.layer.id.endsWith("-current") &&
              Math.abs(f.geometry.coordinates[0] - point.longitude) <
                0.000001 &&
              Math.abs(f.geometry.coordinates[1] - point.latitude) < 0.000001,
          );
      },
      positions[59],
      { timeout: 30000 },
    );
    if (!process.argv.includes("--skip-hover")) {
      const screen = await page.evaluate(async (point) => {
        const map = window.__qaMap;
        const xy = map.project([point.longitude, point.latitude]);
        return { x: xy.x, y: xy.y };
      }, positions[59]);
      const canvasBounds = await page
        .locator(".maplibregl-canvas")
        .boundingBox();
      await page.mouse.move(
        screen.x + canvasBounds.x,
        screen.y + canvasBounds.y,
      );
      await page
        .locator(".maplibregl-popup")
        .getByText(/Vehículo QA/)
        .waitFor();
      await page.locator(".maplibregl-popup").getByText(/km\/h/).waitFor();
      await page
        .locator(".maplibregl-popup")
        .getByText("Ruta de prueba local", { exact: true })
        .waitFor();
      await page.screenshot({ path: path.join(output, "replay-popup-v4.png") });
      await page.mouse.move(1500, 550);
      await page.locator(".maplibregl-popup").waitFor({ state: "hidden" });
      await page.evaluate(() => {
        const map = window.__qaMap;
        map.zoomTo(map.getZoom() + 0.25, { duration: 0 });
        map.panBy([35, 15], { duration: 0 });
      });
      const moved = await page.evaluate((point) => {
        const xy = window.__qaMap.project([point.longitude, point.latitude]);
        return { x: xy.x, y: xy.y };
      }, positions[59]);
      await page.mouse.move(moved.x + canvasBounds.x, moved.y + canvasBounds.y);
      await page
        .locator(".maplibregl-popup")
        .getByText(/Vehículo QA/)
        .waitFor();
      await page.mouse.move(1500, 550);
      await page.locator(".maplibregl-popup").waitFor({ state: "hidden" });
    }
    await page.screenshot({ path: path.join(output, "replay-v4.png") });
    rangeQueries.length = 0;
    await page
      .getByRole("button", { name: "Filtro extendido", exact: true })
      .click();
    await page.getByLabel("Desde", { exact: true }).fill("2026-05-01T08:00");
    const finalEvents = page.waitForResponse(
      (response) =>
        response.url().includes("/api/reports/events?") &&
        new URL(response.url()).searchParams.get("to") ===
          positions.at(-1).fixTime,
    );
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Mostrar", exact: true })
      .click();
    await finalEvents;
    await page.waitForFunction(
      () => !document.body.innerText.includes("Cargando…"),
    );
    console.log(JSON.stringify({ longRangeChunks: rangeQueries.length }));
    assert(
      rangeQueries.length >= 6,
      "Long range must be chunked, never truncated to 120 days",
    );
    assert.equal(
      Date.parse(rangeQueries[0].from),
      Date.parse("2026-05-01T08:00:00-06:00"),
    );
    assert.equal(rangeQueries.at(-1).to, positions.at(-1).fixTime);
    await page
      .getByRole("button", { name: "Reproducir", exact: true })
      .waitFor();
  }
  administrator = false;
  await page.goto("http://localhost:3001/settings/devices");
  await page.waitForURL("http://localhost:3001/");
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      passed: true,
      errors,
      interceptedSaves: writes,
      realBackendWrites: 0,
      syntheticData: true,
      tooltipVerified:
        process.argv.includes("--replay") &&
        !process.argv.includes("--skip-hover"),
    }),
  );
  await browser.close();
})().catch(async (e) => {
  console.error(e);
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await page.screenshot({ path: path.join(output, "qa-map-diagnostic.png") });
    console.log(
      await page.evaluate(() => ({
        text: document.body.innerText.slice(0, 300),
        styleLoaded: window.__qaMap?.isStyleLoaded(),
        layers: window.__qaMap?.getStyle()?.layers?.length,
        rendered: window.__qaMap
          ?.queryRenderedFeatures()
          .filter((f) => f.properties.deviceId)
          .map((f) => f.properties),
      })),
    );
  }
  await browser?.close();
  process.exitCode = 1;
});
