// Credentials and the service session stay in process memory only.
export function createCommandService({
  config,
  request = fetch,
  warn = console.warn,
}) {
  let cookie,
    expires = 0,
    pending,
    warned = false;
  const configured = Boolean(
    config.serviceAdminEmail && config.serviceAdminPassword,
  );
  const refresh = async () => {
    if (!pending)
      pending = (async () => {
        const response = await request(config.traccarUrl + "/api/session", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            email: config.serviceAdminEmail,
            password: config.serviceAdminPassword,
          }),
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok)
          throw Object.assign(new Error("Service authentication unavailable"), {
            status: 503,
          });
        const user = await response.json();
        const match = /(?:^|[,;]\s*)(JSESSIONID=[^;,\s]+)/i.exec(
          response.headers.get("set-cookie") || "",
        );
        if (!user.administrator || !match)
          throw Object.assign(new Error("Invalid service session"), {
            status: 503,
          });
        cookie = match[1];
        expires = Date.now() + 6 * 3600000;
      })().finally(() => {
        pending = null;
      });
    await pending;
  };
  const headers = async (fallback, force = false) => {
    if (!configured) {
      if (!warned) {
        warn(
          "command_service_fallback: service account absent; using validated caller credentials",
        );
        warned = true;
      }
      return fallback;
    }
    if (force || !cookie || Date.now() >= expires) await refresh();
    return { Cookie: cookie };
  };
  return {
    warm: async () => {
      if (configured) await refresh();
    },
    async send(forward, fallback, options) {
      try {
        return await forward(
          "/api/commands/send",
          await headers(fallback),
          options,
        );
      } catch (error) {
        // A 401 means Traccar rejected authentication before executing the command.
        // Never retry transport errors: delivery may already have happened.
        if (!configured || error.upstreamStatus !== 401) throw error;
        return forward(
          "/api/commands/send",
          await headers(fallback, true),
          options,
        );
      }
    },
  };
}
