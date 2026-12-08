export async function billingDeliveryStatus(config, request = fetch) {
  const configured = Boolean(
    config.evolutionUrl &&
    config.evolutionApiKey &&
    config.evolutionInstance &&
    config.notifyTransport,
  );
  const whatsapp = {
    configured,
    available: false,
    state: "unknown",
    reason: configured ? "connection" : "configuration",
  };
  if (config.dryRun) whatsapp.reason = "simulation";
  else if (configured) {
    try {
      const response = await request(
        config.evolutionUrl.replace(/\/$/, "") +
          "/instance/connectionState/" +
          encodeURIComponent(config.evolutionInstance),
        {
          headers: { apikey: config.evolutionApiKey },
          signal: AbortSignal.timeout(5000),
          redirect: "error",
        },
      );
      if (response.ok) {
        const body = await response.json();
        const state =
          body?.instance?.state || body?.instance?.status || body?.state;
        whatsapp.state = ["open", "close", "connecting"].includes(state)
          ? state
          : "unknown";
        whatsapp.available = state === "open";
        whatsapp.reason = whatsapp.available ? null : "connection";
      }
    } catch {
      /* Return a safe state; never expose upstream URLs or keys. */
    }
  }
  return {
    dryRun: config.dryRun === true,
    whatsapp,
    email: {
      configured: Boolean(config.emailConfigured && config.notifyTransport),
      available: Boolean(config.emailConfigured && config.notifyTransport),
    },
  };
}
