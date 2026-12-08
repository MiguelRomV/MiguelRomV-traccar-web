const { chromium } = require(process.env.PLAYWRIGHT_MODULE);
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const assert = require("node:assert/strict");
(async () => {
  const { createApp } = await import(
    pathToFileURL(path.resolve("deploy/crm-api/api.js"))
  );
  const audits = [];
  const app = createApp({
    pool: {
      query: async (sql, args) => {
        audits.push({ sql, args });
        return { rows: [], rowCount: 0 };
      },
    },
    config: { bffEnabled: false, traccarUrl: "http://fixture.invalid" },
    request: async () =>
      Response.json({ id: 777, name: "Cliente QA", administrator: false }),
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const url = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  try {
    const context = await browser.newContext();
    await context.addCookies([{ name: "JSESSIONID", value: "qa-only", url }]);
    const page = await context.newPage();
    await page.goto(url + "/api/crm/health");
    const result = await page.evaluate(async () => {
      const r = await fetch("/api/commands/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceId: 1,
          type: "setSpeedLimit",
          attributes: { speed: 80 },
        }),
      });
      return { status: r.status, body: await r.json() };
    });
    assert.equal(result.status, 403);
    assert(audits.some((a) => a.sql.includes("tc_login_audit")));
    await page.setContent(
      `<style>body{font:18px system-ui;background:#f5f7fa;padding:48px}main{background:white;border-radius:16px;padding:32px}pre{background:#f5f7fa;padding:24px}</style><main><h1>Gateway de comandos · 403 confirmado</h1><p>Sesión cliente QA · upstream aislado, sin comandos a GPS reales</p><pre>POST /api/commands/send\n{"deviceId":1,"type":"setSpeedLimit"}\n\n${JSON.stringify(result, null, 2)}</pre><p>Denegación auditada. Petición ejecutada en Chrome contra el handler real.</p></main>`,
    );
    await page.screenshot({
      path: "docs/screenshots/refactor-v2-extra/gateway-commands-403.png",
    });
    console.log(
      JSON.stringify({
        passed: true,
        status: result.status,
        fixtureUpstream: true,
        realCommands: 0,
      }),
    );
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
