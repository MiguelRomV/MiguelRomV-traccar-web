/* eslint import-x/no-unresolved: off -- /src imports execute in the Vite browser, not Node. */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const repo = path.resolve(__dirname, "../..");
const before = process.argv.includes("--before");
const output = path.join(repo, "docs/screenshots/refactor-v2-extra");
const devices = [1, 2].map((id) => ({
  id,
  name: `QA vehículo ${id}`,
  uniqueId: `QA-${id}`,
  status: "online",
  category: "car",
  attributes: {},
}));
const now = new Date().toISOString();
const positions = devices.map(({ id }) => ({
  id,
  deviceId: id,
  protocol: "osmand",
  latitude: 19.43 + id * 0.002,
  longitude: -99.14 + id * 0.002,
  fixTime: now,
  deviceTime: now,
  serverTime: now,
  valid: true,
  speed: 0,
  course: 0,
  attributes: {},
}));
const geofences = [
  {
    id: 1,
    name: "QA círculo legacy",
    area: "CIRCLE (19.434 -99.136, 250)",
    attributes: {},
  },
  {
    id: 2,
    name: "QA polígono",
    area: "POLYGON ((19.43 -99.14, 19.43 -99.13, 19.44 -99.13, 19.43 -99.14))",
    attributes: { color: "#22C55E", mapLineOpacity: 0 },
  },
];
let browser;
(async () => {
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: !process.env.HEADED,
    devtools: Boolean(process.env.HEADED),
    args: [
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  });
  const ctx = await browser.newContext({
    viewport: { width: 1500, height: 1000 },
    locale: "es-MX",
  });
  const page = await ctx.newPage();
  const errors = [],
    networkFailures = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
    console.log("Browser runtime:", error.stack);
  });
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
      console.log("Console:", message.text());
    }
  });
  page.on("requestfailed", (request) =>
    networkFailures.push({
      url: request.url().split("?")[0],
      error: request.failure()?.errorText,
    }),
  );
  await page.route("**/api/**", async (route) => {
    const endpoint = new URL(route.request().url()).pathname;
    assert.equal(
      route.request().method(),
      "GET",
      "QA must never mutate backend data",
    );
    if (endpoint === "/api/server") return route.continue();
    const json =
      endpoint === "/api/session"
        ? {
            id: 999,
            name: "QA mapa",
            email: "qa@example.invalid",
            administrator: true,
            attributes: {
              map: "osm",
              activeMapStyles: "osm",
              mapCluster: false,
            },
          }
        : endpoint === "/api/devices"
          ? devices
          : endpoint === "/api/positions"
            ? positions
            : endpoint === "/api/geofences"
              ? geofences
              : [];
    return route.fulfill({ status: 200, json });
  });
  await page.routeWebSocket("**/api/socket", (socket) => {
    socket.send(JSON.stringify({ devices, positions }));
  });
  if (before) {
    const original = execFileSync(
      "git",
      ["show", "f1ce621f:src/map/core/mapUtil.js"],
      { cwd: repo, encoding: "utf8" },
    );
    const originalFunction = original.slice(
      original.indexOf("export const geofenceToFeature"),
      original.indexOf("export const geometryToArea"),
    );
    await page.route("**/src/common/theme/v2/theme.js*", async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(
        /\s*geometry:\s*\{\s*main:\s*colors\.primary\s*\},?/,
        "",
      );
      await route.fulfill({ response, body });
    });
    await page.route("**/src/map/core/mapUtil.js*", async (route) => {
      const response = await route.fetch();
      const current = await response.text();
      const body =
        current.slice(0, current.indexOf("export const geofenceToFeature")) +
        originalFunction +
        current.slice(current.indexOf("export const geometryToArea"));
      await route.fulfill({ response, body });
    });
  }
  await page.goto("http://localhost:3001/");
  if (before) {
    await page.waitForFunction(
      () => document.body.innerText.includes("reading 'main'"),
      {},
      { timeout: 60000 },
    );
    assert(
      errors.some((message) => message.includes("reading 'main'")),
      "Original runtime crash must reproduce",
    );
    console.log(
      JSON.stringify({
        reproduced: true,
        cause: "palette.geometry undefined",
        errors,
      }),
    );
  } else {
    await page
      .getByText("QA vehículo 1", { exact: true })
      .first()
      .waitFor({ timeout: 45000 });
    await page.waitForFunction(
      async () => {
        const { map } = await import("/src/map/core/MapView.jsx");
        return (
          map.isStyleLoaded() &&
          map
            .queryRenderedFeatures()
            .some((feature) => feature.properties.deviceId)
        );
      },
      {},
      { timeout: 45000 },
    );
    const regression = await page.evaluate(async () => {
      const { default: createTheme } =
        await import("/src/common/theme/v2/theme.js");
      const { geofenceToFeature } = await import("/src/map/core/mapUtil.js");
      const theme = createTheme();
      const circle = { id: 91, area: "CIRCLE (19.43 -99.14, 100)" };
      const valid = geofenceToFeature(theme, circle);
      const fallback = geofenceToFeature(undefined, circle);
      const invalid = [
        undefined,
        {},
        { area: "" },
        { area: "INVALID" },
        { area: "CIRCLE (NaN 0, 1)" },
        { area: "CIRCLE (0 0, -1)" },
        { area: "CIRCLE (91 0, 1)" },
      ].map((item) => geofenceToFeature(theme, item));
      const line = geofenceToFeature(theme, {
        id: 92,
        area: "LINESTRING (19.43 -99.14, 19.44 -99.13)",
        attributes: { color: "#123456", mapLineOpacity: 0, mapLineWidth: 0 },
      });
      return {
        palette: [
          theme.palette.geometry.main,
          theme.palette.neutral.main,
          theme.palette.alwaysDark.main,
        ],
        valid: valid.geometry.type,
        fallback: fallback.properties.color,
        invalid,
        line,
      };
    });
    assert.equal(regression.valid, "Polygon");
    assert.equal(regression.fallback, "#1E88FF");
    assert(regression.palette.every(Boolean));
    assert(regression.invalid.every((item) => item === null));
    assert.equal(regression.line.geometry.type, "LineString");
    assert.equal(regression.line.properties.color, "#123456");
    assert.equal(regression.line.properties.opacity, 0);
    assert.equal(regression.line.properties.width, 0);
    await page.getByText("QA vehículo 1", { exact: true }).first().click();
    await page.waitForFunction(async () => {
      const { default: store } = await import("/src/store/index.js");
      return store.getState().devices.selectedId === 1;
    });
    await page.evaluate(async () => {
      const { map } = await import("/src/map/core/MapView.jsx");
      map.fitBounds(
        [
          [-99.14, 19.43],
          [-99.13, 19.44],
        ],
        {
          padding: { left: 460, right: 80, top: 100, bottom: 350 },
          maxZoom: 14,
          duration: 0,
        },
      );
      const { default: store, geofencesActions } =
        await import("/src/store/index.js");
      store.dispatch(
        geofencesActions.update([
          {
            id: 3,
            name: "QA sin attributes",
            area: "CIRCLE (19.433 -99.137, 80)",
          },
          { id: 4, area: "INVALID" },
        ]),
      );
    });
    const canvas = page.locator("canvas.maplibregl-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.move(
      bounds.x + bounds.width / 2,
      bounds.y + bounds.height / 2,
    );
    await page.mouse.wheel(0, -150);
    await page.mouse.down();
    await page.mouse.move(
      bounds.x + bounds.width / 2 + 40,
      bounds.y + bounds.height / 2 + 25,
      { steps: 8 },
    );
    await page.mouse.up();
    await page.waitForTimeout(2500);
    await page.getByRole("button", { name: "Geocerca", exact: true }).click();
    await page.getByRole("button", { name: "Círculo", exact: true }).waitFor();
    await page.getByRole("button", { name: "Cancelar", exact: true }).click();
    const visibleFeatures = await page.waitForFunction(
      async () => {
        const { map } = await import("/src/map/core/MapView.jsx");
        const features = map.queryRenderedFeatures();
        const vehicles = features.filter(
          (feature) => feature.properties.deviceId,
        ).length;
        const geofences = features.filter((feature) =>
          String(feature.properties.name || "").startsWith("QA "),
        ).length;
        return vehicles && geofences ? { vehicles, geofences } : false;
      },
      {},
      { timeout: 45000 },
    );
    const rendered = await visibleFeatures.jsonValue();
    await page.screenshot({
      path: path.join(output, "mapa-geocercas-fix.png"),
      fullPage: true,
    });
    assert(rendered.vehicles > 0);
    assert(rendered.geofences > 0);
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        passed: true,
        regression,
        rendered,
        errors,
        networkFailures,
        syntheticData: true,
        backendWrites: 0,
      }),
    );
  }
  if (process.env.KEEP_OPEN)
    await new Promise((resolve) => process.stdin.once("data", resolve));
  await browser.close();
})().catch(async (error) => {
  console.error(error.stack);
  await browser?.close();
  process.exitCode = 1;
});
