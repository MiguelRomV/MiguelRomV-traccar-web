import { Buffer } from "node:buffer";

const instanceName = "vigilateh",
  number = "2382192708";
const stateOf = (body) => {
  const state = body?.instance?.state || body?.instance?.status || body?.state;
  return ["open", "close", "connecting"].includes(state) ? state : "unknown";
};
export function registerWhatsappRoutes(
  app,
  { authenticate, admin, config, request, rate },
) {
  const call = async (action, method = "GET") => {
    if (
      !config.evolutionUrl ||
      !config.evolutionApiKey ||
      (config.evolutionInstance && config.evolutionInstance !== instanceName)
    )
      throw new Error("configuration");
    const response = await request(
      config.evolutionUrl.replace(/\/$/, "") +
        "/instance/" +
        action +
        "/" +
        instanceName,
      {
        method,
        headers: { apikey: config.evolutionApiKey },
        signal: AbortSignal.timeout(5000),
        redirect: "error",
      },
    );
    if (!response.ok)
      throw Object.assign(new Error("upstream"), {
        upstreamStatus: response.status,
      });
    return response.json();
  };
  app.use("/api/admin/whatsapp", authenticate, admin, (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.get("/api/admin/whatsapp/status", async (req, res) => {
    rate(req, "whatsapp-status:" + req.user.id, 30, 60000);
    let state = "unknown",
      evolutionReachable = false;
    try {
      state = stateOf(await call("connectionState"));
      evolutionReachable = true;
    } catch {
      /* No upstream response, URL or key is exposed. */
    }
    res.json({
      state,
      number,
      instanceName,
      lastCheck: new Date().toISOString(),
      evolutionReachable,
      message: {
        open: "Conectado",
        close: "Desconectado",
        connecting: "Conectando...",
        unknown: "No se pudo verificar",
      }[state],
    });
  });
  app.post("/api/admin/whatsapp/reconnect", async (req, res) => {
    rate(req, "whatsapp-reconnect:" + req.user.id, 5, 60000);
    try {
      if (stateOf(await call("connectionState")) === "open")
        return res.json({ alreadyConnected: true });
      let body;
      try {
        body = await call("connect", "POST");
      } catch (e) {
        // Evolution's official v2 router uses GET. Support the requested POST
        // adapter only when the upstream explicitly rejects that method/path.
        if (![404, 405].includes(e.upstreamStatus)) throw e;
        body = await call("connect");
      }
      if (stateOf(body) === "open") return res.json({ alreadyConnected: true });
      const qr = body?.base64 || body?.qrcode?.base64;
      if (
        typeof qr !== "string" ||
        qr.length > 1500000 ||
        !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(qr)
      )
        throw new Error("invalid QR");
      if (
        Buffer.from(qr.split(",")[1], "base64")
          .subarray(0, 8)
          .toString("hex") !== "89504e470d0a1a0a"
      )
        throw new Error("invalid PNG");
      return res.json({ qr, expiresIn: 60 });
    } catch {
      return res.status(502).json({ error: "no_se_pudo_generar_qr" });
    }
  });
}
