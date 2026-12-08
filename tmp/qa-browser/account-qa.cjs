const {
  chromium,
} = require("C:/Users/Miguel/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  try {
    for (const role of ["SUPER_ADMIN", "ADMIN", "MANAGER", "VIEWER"]) {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
      });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("**/api/**", (route) =>
        route.fulfill({
          json: route.request().url().endsWith("/api/account")
            ? {
                ip: "198.51.100.17",
                agent: "Windows Chrome/130",
                createdAt: "2026-01-01",
                sessions: { items: [] },
              }
            : [],
        }),
      );
      await page.goto(
        `http://127.0.0.1:3002/tmp/qa-browser/account-fixture.html?role=${role}`,
      );
      await page.getByText("qa@example.invalid", { exact: true }).waitFor();
      await page
        .getByText(
          {
            SUPER_ADMIN: "Super Admin",
            ADMIN: "Administrador",
            MANAGER: "Manager",
            VIEWER: "Viewer",
          }[role],
          { exact: true },
        )
        .waitFor();
      assert.equal(
        await page
          .getByRole("button", { name: "Editar perfil", exact: true })
          .count(),
        ["SUPER_ADMIN", "ADMIN"].includes(role) ? 1 : 0,
      );
      assert.equal(
        await page
          .getByRole("button", { name: "Cambiar contraseña", exact: true })
          .count(),
        role === "VIEWER" ? 0 : 1,
      );
      assert.equal(
        await page
          .getByRole("button", { name: "Cerrar otras sesiones", exact: true })
          .count(),
        role === "VIEWER" ? 0 : 1,
      );
      assert.equal(
        await page.getByText("Zona de peligro", { exact: true }).count(),
        0,
      );
      assert.equal(
        await page.getByRole("button", { name: "Video", exact: true }).count(),
        1,
      );
      await page.screenshot({
        path: `tmp/account-${role}.png`,
        fullPage: true,
      });
      await page.getByRole("button", { name: "Video", exact: true }).click();
      await page.getByText("Cámaras · Próximamente", { exact: true }).waitFor();
      assert(page.url().includes("/settings/video"));
      assert.equal(await page.locator('nav [aria-current="page"]').count(), 1);
      await page.screenshot({ path: `tmp/video-${role}.png`, fullPage: true });
      assert.deepEqual(errors, []);
      console.log(`${role}: cuenta, permisos y Video OK`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
