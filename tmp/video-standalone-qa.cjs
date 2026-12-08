const {
  chromium,
} = require("C:/Users/Miguel/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const assert = require("node:assert/strict");
(async () => {
  const base = process.env.QA_URL || "http://127.0.0.1:3002";
  const browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  try {
    for (const role of ["SUPER_ADMIN", "ADMIN", "MANAGER", "VIEWER"]) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 1000 },
        serviceWorkers: "block",
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.routeWebSocket("**/api/socket", () => {});
      await page.route("**/api/**", (route) => {
        const path = new URL(route.request().url()).pathname;
        const user = {
          id: 991,
          name: "Usuario QA",
          email: "qa@example.invalid",
          attributes: {
            language: "es",
            tenant_role: role,
            is_super_admin: role === "SUPER_ADMIN",
          },
        };
        const data =
          path === "/api/server"
            ? {
                version: "6.15.3",
                attributes: { language: "es" },
                registration: false,
              }
            : path === "/api/session"
              ? user
              : path === "/api/me"
                ? { role, suspended: false, support: {} }
                : path === "/api/me/reminders"
                  ? { items: [] }
                  : [];
        return route.fulfill({ json: data });
      });
      await page.goto(base + "/video");
      await page
        .getByRole("heading", { name: "Video en vivo", exact: true })
        .waitFor();
      assert.equal(
        await page.locator('aside[aria-label="Ajustes"]').count(),
        0,
      );
      await page.getByText("Cámaras · Próximamente", { exact: true }).waitFor();
      for (const [tab, path] of [
        ["Eventos", "event"],
        ["Historial", "history"],
        ["Configuración", "setting"],
        ["En vivo", "live"],
      ]) {
        await page.getByRole("tab", { name: tab, exact: true }).click();
        assert.equal(new URL(page.url()).pathname, "/video/" + path);
      }
      await page.goto(base + "/settings/video/history?source=legacy");
      await page
        .getByRole("heading", { name: "Historial de video", exact: true })
        .waitFor();
      assert.equal(new URL(page.url()).pathname, "/video/history");
      assert.equal(new URL(page.url()).search, "?source=legacy");
      await page.reload();
      await page
        .getByRole("heading", { name: "Historial de video", exact: true })
        .waitFor();
      assert.equal(
        await page.locator('aside[aria-label="Ajustes"]').count(),
        0,
      );
      await page.screenshot({ path: "tmp/video-standalone-" + role + ".png" });
      assert.deepEqual(errors, []);
      console.log(
        role +
          ": ruta real, pestañas, recarga, enlace anterior y ancho sin Ajustes OK",
      );
      await context.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
