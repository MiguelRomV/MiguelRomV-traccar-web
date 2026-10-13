import { createTransport } from "nodemailer";

export function createNotifyTransport(env, request = fetch, options = {}) {
  const smtp = env.SMTP_HOST
    ? createTransport({
        host: env.SMTP_HOST,
        port: Number(env.SMTP_PORT || 587),
        secure: env.SMTP_SECURE === "true",
        requireTLS: env.SMTP_SECURE !== "true",
        auth: env.SMTP_USER
          ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD }
          : undefined,
        connectionTimeout: 10000,
        socketTimeout: 10000,
        logger: false,
        debug: false,
      })
    : undefined;
  return async ({ channel, client, message, tenantId }) => {
    if (channel === "email") {
      if (
        !smtp ||
        !env.SMTP_FROM ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(client.email || "")
      )
        throw new Error("Email transport or recipient unavailable");
      await smtp.sendMail({
        from: env.SMTP_FROM,
        to: client.email,
        subject: "VigilaTeh · Aviso de servicio",
        text: message,
        disableFileAccess: true,
        disableUrlAccess: true,
      });
    } else {
      const scopedTenant = tenantId ?? client.tenant_id;
      if (options.sendWhatsApp) {
        if (scopedTenant == null)
          throw new Error("Tenant context required for WhatsApp delivery");
        return options.sendWhatsApp(scopedTenant, client.phone, message);
      }
      if (options.requireTenant)
        throw new Error("Tenant WhatsApp transport unavailable");
      if (
        !env.EVOLUTION_URL ||
        !env.EVOLUTION_API_KEY ||
        !/^\+[1-9]\d{7,14}$/.test(client.phone || "")
      )
        throw new Error("WhatsApp transport or recipient unavailable");
      const response = await request(
        env.EVOLUTION_URL.replace(/\/$/, "") +
          "/message/sendText/" +
          encodeURIComponent(env.EVOLUTION_INSTANCE || "vigilateh"),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: env.EVOLUTION_API_KEY,
          },
          body: JSON.stringify({
            number: client.phone.slice(1),
            text: message,
          }),
          signal: AbortSignal.timeout(10000),
        },
      );
      if (!response.ok) throw new Error("WhatsApp delivery failed");
    }
  };
}
