import { systemNotificationAllowed } from "./notification-preferences.js";
import { Buffer } from "node:buffer";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { normalizePhone } from "./billing-reminders.js";

const failure = (status, message) =>
  Object.assign(new Error(message), { status });
const tenantIdOf = (value) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1)
    throw failure(400, "tenant_context_required");
  return id;
};
const stateOf = (body) => {
  const state = body?.instance?.state || body?.instance?.status || body?.state;
  return ["open", "close", "connecting"].includes(state)
    ? state
    : "disconnected";
};
export const normalizeEvolutionQr = (body) => {
  let qr = body?.base64 || body?.qrcode?.base64;
  if (typeof qr !== "string" || qr.length > 1500000)
    throw failure(502, "no_se_pudo_generar_qr");
  if (!qr.startsWith("data:")) qr = "data:image/png;base64," + qr;
  if (
    !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(qr) ||
    Buffer.from(qr.split(",")[1], "base64").subarray(0, 8).toString("hex") !==
      "89504e470d0a1a0a"
  )
    throw failure(502, "no_se_pudo_generar_qr");
  return qr;
};

// Tenant credentials stay on the server. Only the principal instance may use
// the pre-existing environment key, so migrating never logs it out or rotates it.
export function createTenantWhatsappService({ pool, config, request = fetch }) {
  const load = async (tenantId) => {
    const row = (
      await pool.query(
        "SELECT id,status,owner_user_id,evolution_instance,evolution_api_key,evolution_status FROM tc_tenants WHERE id=$1",
        [tenantIdOf(tenantId)],
      )
    ).rows[0];
    if (!row) throw failure(404, "tenant_not_found");
    if (row.status !== "active") throw failure(403, "tenant_suspended");
    return row;
  };
  const keyOf = (tenant) =>
    tenant.evolution_api_key ||
    (tenant.evolution_instance === config.evolutionInstance
      ? config.evolutionApiKey
      : null);
  const configured = (tenant) =>
    Boolean(config.evolutionUrl && tenant.evolution_instance && keyOf(tenant));
  const remember = async (tenantId, state) => {
    await pool.query("UPDATE tc_tenants SET evolution_status=$2 WHERE id=$1", [
      tenantId,
      state,
    ]);
  };
  const call = async (tenant, path, method = "GET", body, master = false) => {
    const key = master ? config.evolutionApiKey : keyOf(tenant);
    if (!config.evolutionUrl || !key || (!master && !tenant.evolution_instance))
      throw failure(503, "whatsapp_not_configured");
    let response;
    try {
      response = await request(config.evolutionUrl.replace(/\/$/, "") + path, {
        method,
        headers: {
          apikey: key,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(10000),
        redirect: "error",
      });
    } catch {
      throw failure(502, "whatsapp_connection_unavailable");
    }
    if (!response.ok) {
      const error = failure(
        response.status === 429 ? 429 : 502,
        response.status === 429
          ? "whatsapp_rate_limited"
          : "whatsapp_connection_unavailable",
      );
      error.upstreamStatus = response.status;
      throw error;
    }
    try {
      return await response.json();
    } catch {
      throw failure(502, "whatsapp_invalid_response");
    }
  };
  const pathFor = (action, tenant) =>
    "/instance/" + action + "/" + encodeURIComponent(tenant.evolution_instance);
  const provisionCredentials = async (tenant) => {
    if (tenant.evolution_instance && keyOf(tenant)) return tenant;
    // A single UPDATE with COALESCE prevents parallel connects from replacing
    // one another's keys. Existing names/keys are never silently overwritten.
    const principal = tenant.evolution_instance === config.evolutionInstance;
    if (principal) throw failure(503, "whatsapp_not_configured");
    return (
      (
        await pool.query(
          "UPDATE tc_tenants SET evolution_instance=COALESCE(NULLIF(evolution_instance,''),$2),evolution_api_key=COALESCE(NULLIF(evolution_api_key,''),$3) WHERE id=$1 AND status='active' RETURNING id,status,owner_user_id,evolution_instance,evolution_api_key,evolution_status",
          [
            tenant.id,
            "tenant-" + tenant.id + "-wa",
            randomBytes(32).toString("hex"),
          ],
        )
      ).rows[0] ||
      (() => {
        throw failure(403, "tenant_suspended");
      })()
    );
  };
  const status = async (tenantId) => {
    const tenant = await load(tenantId);
    let state = "disconnected";
    let evolutionReachable = false;
    if (configured(tenant)) {
      try {
        state = stateOf(await call(tenant, pathFor("connectionState", tenant)));
        evolutionReachable = true;
        await remember(tenant.id, state);
      } catch {
        // Report a safe unavailable state; no URL, provider body, or key escapes.
      }
    }
    return {
      tenantId: tenant.id,
      instanceName: tenant.evolution_instance || null,
      state,
      configured: configured(tenant),
      evolutionReachable,
      lastCheck: new Date().toISOString(),
      message: {
        open: "Conectado",
        close: "Desconectado",
        connecting: "Conectando…",
        disconnected: evolutionReachable
          ? "Desconectado"
          : "No se pudo verificar",
      }[state],
    };
  };
  const connections = new Map();
  const connectOnce = async (tenantId, createMissing) => {
    let tenant = await load(tenantId);
    if (createMissing) tenant = await provisionCredentials(tenant);
    if (!configured(tenant)) throw failure(503, "whatsapp_not_configured");
    let created;
    try {
      if (
        stateOf(await call(tenant, pathFor("connectionState", tenant))) ===
        "open"
      ) {
        await remember(tenant.id, "open");
        return { alreadyConnected: true, state: "open" };
      }
    } catch (error) {
      // Never create a different instance after authentication errors/timeouts.
      if (!createMissing || error.upstreamStatus !== 404) throw error;
      created = await call(
        tenant,
        "/instance/create",
        "POST",
        {
          instanceName: tenant.evolution_instance,
          token: keyOf(tenant),
          qrcode: true,
          integration: "WHATSAPP-BAILEYS",
        },
        true,
      );
    }
    const body =
      created?.qrcode?.base64 || created?.base64
        ? created
        : await call(tenant, pathFor("connect", tenant));
    if (stateOf(body) === "open") {
      await remember(tenant.id, "open");
      return { alreadyConnected: true, state: "open" };
    }
    const qr = normalizeEvolutionQr(body);
    await remember(tenant.id, "connecting");
    return { qr, expiresIn: 60, state: "connecting" };
  };
  const connect = (tenantId, createMissing = true) => {
    const id = tenantIdOf(tenantId);
    if (connections.has(id)) return connections.get(id);
    const pending = connectOnce(id, createMissing).finally(() =>
      connections.delete(id),
    );
    connections.set(id, pending);
    return pending;
  };
  const disconnect = async (tenantId) => {
    const tenant = await load(tenantId);
    await call(tenant, pathFor("logout", tenant), "DELETE");
    await remember(tenant.id, "close");
    return { disconnected: true, state: "close" };
  };
  const sendWhatsApp = async (
    tenantId,
    phone,
    message,
    { fallbackPrincipal = false } = {},
  ) => {
    const recipient = normalizePhone(phone);
    if (typeof message !== "string" || !message.trim() || message.length > 4000)
      throw failure(400, "whatsapp_invalid_message");
    let tenant = await load(tenantId);
    if (fallbackPrincipal && !configured(tenant))
      tenant = {
        ...tenant,
        evolution_instance: config.evolutionInstance,
        evolution_api_key: config.evolutionApiKey,
      };
    if (config.dryRun === true)
      return { sent: false, accepted: false, dryRun: true };
    await call(
      tenant,
      "/message/sendText/" +
        encodeURIComponent(tenant.evolution_instance || ""),
      "POST",
      {
        number: recipient.slice(1),
        text: message,
      },
    );
    return { sent: true, accepted: true };
  };
  return {
    status,
    connect,
    qr: (id) => connect(id, false),
    disconnect,
    sendWhatsApp,
  };
}

const equalSecret = (actual, expected) => {
  if (typeof actual !== "string" || typeof expected !== "string" || !expected)
    return false;
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};
const arrayOf = (value) => {
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? value : [];
};

export function registerTenantWhatsappRoutes(
  app,
  {
    service,
    pool,
    config,
    authenticate,
    requireTenantAdmin,
    resolveTenantId,
    rate = () => {},
    audit = async () => {},
  },
) {
  if (!service || !authenticate || !requireTenantAdmin || !resolveTenantId)
    throw new Error("Tenant WhatsApp authentication dependencies required");
  const base = "/api/admin/tenant/whatsapp";
  app.use(base, authenticate, requireTenantAdmin, async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    req.whatsappTenantId = tenantIdOf(await resolveTenantId(req));
    next();
  });
  app.get(base + "/status", async (req, res) => {
    rate(req, "tenant-whatsapp-status:" + req.whatsappTenantId, 30, 60000);
    res.json(await service.status(req.whatsappTenantId));
  });
  for (const [action, method] of [
    ["connect", "post"],
    ["qr", "get"],
    ["disconnect", "post"],
  ]) {
    app[method](base + "/" + action, async (req, res) => {
      rate(
        req,
        "tenant-whatsapp-" + action + ":" + req.whatsappTenantId,
        action === "qr" ? 20 : 5,
        60000,
      );
      const result = await service[action](req.whatsappTenantId);
      if (action !== "qr")
        await audit(req, "tenant_whatsapp_" + action, {
          tenantId: req.whatsappTenantId,
        });
      res.json(result);
    });
  }
  app.post(base + "/test", async (req, res) => {
    rate(
      req,
      "notify:tenant-whatsapp-test:" + req.whatsappTenantId + ":" + req.user.id,
      3,
      3600000,
    );
    // Destination is always the authenticated admin's stored number, never body.phone.
    const user = (
      await pool.query(
        "SELECT phone FROM tc_users WHERE id=$1 AND NOT COALESCE(disabled,false)",
        [req.user.id],
      )
    ).rows[0];
    if (!user?.phone?.trim())
      throw failure(400, "Configura tu teléfono en Ajustes → Cuenta primero.");
    const result = await service.sendWhatsApp(
      req.whatsappTenantId,
      user.phone,
      "Prueba de WhatsApp de tu empresa en VigilaTeh.",
    );
    await audit(req, "tenant_whatsapp_test", {
      tenantId: req.whatsappTenantId,
      sent: result.sent,
    });
    res.json(result);
  });

  // n8n is the sole service caller. Resolve both the tenant and recipient from
  // server-owned relationships; a supplied tenantId/phone can never redirect it.
  app.post("/api/internal/tenant-whatsapp", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (
      !equalSecret(
        req.get("Authorization"),
        "Bearer " + (config.serviceToken || ""),
      ) ||
      !config.serviceToken
    )
      throw failure(401, "Authentication required");
    const userId = tenantIdOf(req.body.userId);
    const deviceId = tenantIdOf(req.body.deviceId);
    rate(req, "notify:tenant-event:" + userId + ":" + deviceId, 30, 60000);
    const user = (
      await pool.query(
        "SELECT u.phone,COALESCE(NULLIF(u.attributes,''),'{}')::jsonb AS attributes,t.id AS tenant_id FROM tc_users u JOIN tc_devices d ON d.id=$2 JOIN tc_tenant_members m ON m.user_id=u.id JOIN tc_tenants t ON t.id=m.tenant_id WHERE u.id=$1 AND (EXISTS(SELECT 1 FROM tc_user_device ud WHERE ud.userid=u.id AND ud.deviceid=$2) OR EXISTS(WITH RECURSIVE ancestors AS(SELECT groupid AS id FROM tc_devices WHERE id=$2 UNION SELECT g.groupid FROM tc_groups g JOIN ancestors a ON g.id=a.id WHERE g.groupid IS NOT NULL) SELECT 1 FROM tc_user_group ug WHERE ug.userid=u.id AND ug.groupid IN(SELECT id FROM ancestors))) AND COALESCE(NULLIF(d.attributes,''),'{}')::jsonb->>'tenant_id'=t.id::text AND t.status='active' AND NOT COALESCE(u.disabled,false)",
        [userId, deviceId],
      )
    ).rows[0];
    if (!user) throw failure(403, "Notification access denied");
    const eventType = req.body.rawType || req.body.type;
    if (
      config.emergencyCalls &&
      ["ignitionOn", "batteryDisconnect", "alarm"].includes(eventType)
    ) {
      const attributes =
        req.body.attributes &&
        typeof req.body.attributes === "object" &&
        !Array.isArray(req.body.attributes)
          ? { ...req.body.attributes }
          : {};
      if (typeof req.body.alarm === "string")
        attributes.alarm = req.body.alarm.slice(0, 100);
      try {
        await config.emergencyCalls.enqueueEvent({
          eventId: req.body.eventId,
          deviceId,
          deviceName:
            typeof req.body.deviceName === "string"
              ? req.body.deviceName.slice(0, 150)
              : undefined,
          type: eventType,
          eventTime: req.body.eventTime,
          attributes,
        });
      } catch {
        config.onServiceWarning?.(
          "Emergency call event dispatch requires review.",
        );
      }
    }
    if (["geofenceEnter", "geofenceExit"].includes(req.body.type)) {
      const gid = tenantIdOf(req.body.geofenceId);
      const managed = (
        await pool.query(
          "SELECT id FROM tc_notifications WHERE attributes::jsonb->>'managedBy'='vigilateh-geofence-v1' AND attributes::jsonb->>'geofenceId'=$1 AND attributes::jsonb->>'tenant_id'=$2",
          [String(gid), String(user.tenant_id)],
        )
      ).rows;
      if (
        managed.length &&
        !(
          await pool.query(
            "SELECT 1 FROM tc_notifications n JOIN tc_device_notification dn ON dn.notificationid=n.id JOIN tc_user_notification un ON un.notificationid=n.id WHERE n.id=ANY($1::int[]) AND n.type=$2 AND dn.deviceid=$3 AND un.userid=$4",
            [managed.map((n) => n.id), req.body.type, deviceId, userId],
          )
        ).rowCount
      )
        throw failure(403, "geofence_notification_not_enabled");
    }
    const rawType =
      req.body.rawType ||
      { engineCutSent: "commandResult", engineCutRestored: "commandResult" }[
        req.body.type
      ] ||
      req.body.type;
    if (
      !(await systemNotificationAllowed(
        pool,
        userId,
        deviceId,
        rawType,
        req.body.geofenceId,
      ))
    )
      throw failure(403, "system_notification_not_enabled");
    const attrs = user.attributes || {};
    if (
      attrs.tenant_suspended === true ||
      attrs.whatsappEnabled !== true ||
      !Number.isFinite(Date.parse(attrs.whatsappExpiresAt)) ||
      Date.parse(attrs.whatsappExpiresAt) <= Date.now() ||
      !arrayOf(attrs.whatsappEvents).includes(req.body.type) ||
      !arrayOf(attrs.whatsappDevices).map(Number).includes(deviceId)
    )
      throw failure(403, "Notification not enabled");
    res.json(
      await service.sendWhatsApp(user.tenant_id, user.phone, req.body.message, {
        fallbackPrincipal: ["geofenceEnter", "geofenceExit"].includes(
          req.body.type,
        ),
      }),
    );
  });
}
