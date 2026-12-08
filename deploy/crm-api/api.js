import { registerHelpContent } from "./help-content.js";
import {
  registerServiceBilling,
  recordServicePayment,
  refreshNativeServiceUser,
} from "./service-billing.js";
import {
  serviceGuard,
  serviceNativeUser,
  serviceUserView,
} from "./service-policy.js";
import { registerManagerDeviceEditor } from "./manager-device-editor.js";
import { registerManagerGeofences } from "./manager-geofences.js";
import { registerManagerScope, managerQuickTypes } from "./manager-scope.js";
import { registerNotificationPreferences } from "./notification-preferences.js";
import {
  createEmergencyCallService,
  registerEmergencyCallRoutes,
} from "./emergency-calls.js";
import { nativeDeviceRequest } from "./device-scope.js";
import { createTenantAccess } from "./tenant.js";
import { registerGeoroutes } from "./georoutes.js";
import { registerGeofenceNotify } from "./geofence-notify.js";
import { globalMapSnapshot, registerGlobalMap } from "./map-tenancy.js";
import { registerAuditRoutes } from "./audit-routes.js";
import { writeAuditEvent, requestAudit } from "./audit-writer.js";
import { auditHttp } from "./audit-http.js";
import { registerDeviceManagementRoutes } from "./device-management.js";
import { registerMasterAdmin } from "./master-admin.js";
import { registerSuperManagement } from "./super-management.js";
import { registerTenantRoutes } from "./tenant-routes.js";
import { tenantNativeGuard } from "./tenant-native.js";
import { registerTenantWhatsappRoutes } from "./tenant-whatsapp.js";
import { registerMobileAppRoutes } from "./mobile-app.js";
import {
  registerBillingReminderRoutes,
  normalizePhone,
} from "./billing-reminders.js";
import { billingDeliveryStatus } from "./billing-delivery.js";
import { createBff } from "./bff.js";
import { registerMirrorRoutes, publicMirrorPath } from "./mirror.js";
import { registerWhatsappRoutes } from "./whatsapp.js";
import { createCommandService } from "./command-service.js";
import express from "express";
import { createHash } from "node:crypto";
import { registerAccountRoutes } from "./accounts.js";
import { isIP } from "node:net";

const failure = (status, message) =>
  Object.assign(new Error(message), { status });
const id = (value) => {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1)
    throw failure(400, "Invalid id");
  return parsed;
};
const text = (value, max = 1000) => {
  if (typeof value !== "string" || value.length > max)
    throw failure(400, "Invalid text");
  return value.trim();
};
const pageArgs = (query) => {
  const offset = Number(query.offset || 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1000000)
    throw failure(400, "Invalid offset");
  return { limit: Math.min(100, id(query.limit || 20)), offset };
};
const statuses = ["active", "pending", "overdue", "cancelled", "suspended"];
const date = (value) => {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    throw failure(400, "Invalid date");
  return value;
};
export const deviceType = (agent) =>
  /android/i.test(agent)
    ? "Android"
    : /iphone|ipad/i.test(agent)
      ? "iOS"
      : /windows/i.test(agent)
        ? "Windows"
        : /macintosh|mac os/i.test(agent)
          ? "Mac"
          : /linux/i.test(agent)
            ? "Linux"
            : "Unknown";
export const mrrExpression =
  "COALESCE(SUM(CASE WHEN p.period='annual' THEN p.price/12 ELSE p.price END) FILTER (WHERE s.status='active' AND NOT s.suspended),0)::numeric(12,2)";

export function createApp({ pool, config, request = fetch }) {
  const tenantAccess = config.multiTenantEnabled
    ? createTenantAccess(pool)
    : null;
  if (tenantAccess) {
    pool = tenantAccess.pool;
    config = {
      ...config,
      tenantAccess,
      getTenantId: () => tenantAccess.current()?.tenantId,
    };
  }
  const app = express();
  if (tenantAccess)
    config.globalMapSnapshot = () =>
      tenantAccess.run({ isSuperAdmin: true }, () => globalMapSnapshot(pool));
  if (tenantAccess)
    config.managerMapSnapshot = async (req) =>
      tenantAccess.run(req.tenantContext, async () =>
        globalMapSnapshot(pool, await tenantAccess.assignedDeviceIds(req)),
      );
  app.locals.tenantAccess = tenantAccess;
  if (tenantAccess)
    config.auditEvent = (req, action, metadata = {}) =>
      tenantAccess.run(req.tenantContext || { isSuperAdmin: true }, () =>
        writeAuditEvent(pool, requestAudit(req, action, metadata)),
      );
  const commandService = createCommandService({
    config,
    request,
    warn: config.onServiceWarning,
  });
  app.locals.commandService = commandService;
  app.disable("x-powered-by");
  app.set("case sensitive routing", true);
  const bff =
    config.bffEnabled === false ? null : createBff({ pool, config, request });
  app.locals.bff = bff;
  if (bff) app.use(bff.middleware);
  app.set("trust proxy", config.trustProxy || false);
  const parseJson = express.json({ limit: "32kb" });
  const parseNotificationJson = express.json({ limit: "256kb" });
  app.use((req, res, next) => {
    if (req.path.startsWith("/api/super/help/"))
      return parseNotificationJson(req, res, next);
    if (req.path === "/api/reports/export-audit")
      return parseJson(req, res, next);
    if (req.path === "/api/notification-preferences")
      return parseNotificationJson(req, res, next);
    if (
      /^\/api\/(billing|commands|account|admin|manager|me|help|video|geofences|georoutes|notification-preferences|emergency-calls|mirror|app|super|internal|devices|users|groups|permissions)(?:\/|$)/.test(
        req.path,
      )
    )
      return parseJson(req, res, next);
    next();
  });
  app.use((req, _res, next) => {
    if (
      req.body != null &&
      (typeof req.body !== "object" || Array.isArray(req.body))
    )
      return next(failure(400, "Invalid body"));
    // Leave unparsed proxy/upload streams untouched.
    if (
      /^\/api\/(billing|commands|account|admin|manager|me|help|video|geofences|georoutes|notification-preferences|emergency-calls|mirror|app|super|internal|devices|users|groups|permissions)(?:\/|$)/.test(
        req.path,
      )
    )
      req.body ||= {};
    next();
  });
  const rates = new Map();
  const rate = (req, key, limit, interval) => {
    const now = Date.now();
    if (rates.size > 10000)
      for (const [k, v] of rates) if (v.expires <= now) rates.delete(k);
    const k = key.startsWith("notify:") ? key : req.ip + ":" + key;
    const entry = rates.get(k);
    if (entry && entry.expires > now) {
      if (++entry.count > limit) throw failure(429, "Too many requests");
    } else rates.set(k, { count: 1, expires: now + interval });
  };
  const credentials = (req) => {
    if (req.headers.authorization?.startsWith("Bearer "))
      return { Authorization: req.headers.authorization };
    const cookie = req.headers.cookie
      ?.split(";")
      .find((v) => v.trim().startsWith("JSESSIONID="));
    return cookie ? { Cookie: cookie.trim() } : {};
  };
  const traccar = async (route, headers, options = {}) => {
    const native = nativeDeviceRequest(
      route,
      headers,
      tenantAccess?.current(),
      config.serviceToken,
    );
    if (
      tenantAccess &&
      /^\/api\/users(?:\/\d+)?$/.test(route) &&
      ["POST", "PUT"].includes(options.method) &&
      typeof options.body === "string"
    )
      options = {
        ...options,
        body: JSON.stringify(serviceNativeUser(JSON.parse(options.body))),
      };
    const response = await request(config.traccarUrl + native.route, {
      ...options,
      headers: { ...native.headers, ...options.headers },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok)
      throw Object.assign(
        failure(
          response.status === 401 ? response.status : 502,
          `Traccar request failed (HTTP ${response.status})`,
        ),
        { upstreamStatus: response.status },
      );
    if (route === "/api/commands/send") return { accepted: true };
    const value = response.status === 204 ? null : await response.json();
    return tenantAccess && /^\/api\/users(?:\/\d+)?(?:\?|$)/.test(route)
      ? Array.isArray(value)
        ? value.map(serviceUserView)
        : serviceUserView(value)
      : value;
  };
  const authenticate = async (req, _res, next) => {
    try {
      if (bff && req.user) return next();
      req.auth = credentials(req);
      if (!Object.keys(req.auth).length)
        throw failure(401, "Authentication required");
      const sessionPath = req.auth.Authorization
        ? "/api/session?token=" +
          encodeURIComponent(req.auth.Authorization.slice(7))
        : "/api/session";
      req.user = await traccar(sessionPath, req.auth);
      if (!req.user || !Number.isSafeInteger(req.user.id))
        throw failure(401, "Invalid session");
      if (tenantAccess)
        req.tenantContext = await tenantAccess.resolve(req.user);
      else if (req.user.disabled) throw failure(401, "Invalid session");
      next();
    } catch (e) {
      next(e.upstreamStatus === 401 ? failure(401, "Invalid session") : e);
    }
  };
  const scopeAdmin = (req) =>
    tenantAccess
      ? req.tenantContext?.isSuperAdmin === true ||
        req.tenantContext?.role === "ADMIN"
      : req.user.administrator === true;
  const admin = (req, _res, next) =>
    next(scopeAdmin(req) ? undefined : failure(403, "Administrator required"));
  const service = (req) => {
    if (config.serviceToken)
      return { Authorization: "Bearer " + config.serviceToken };
    if (config.allowSessionAdminActions && req.user.administrator)
      return req.auth;
    throw failure(503, "Service account not configured");
  };
  const billingUsers = async (req) => {
    const all = await traccar("/api/users", service(req));
    if (!tenantAccess) return all;
    const scoped = await tenantAccess.filterUsers(req, all);
    const owners = new Set(
      (await pool.query("SELECT owner_user_id FROM tc_tenants")).rows.map(
        (row) => row.owner_user_id,
      ),
    );
    return scoped.filter((user) => !owners.has(user.id));
  };
  const clientUser = async (req, userId) => {
    const users = await billingUsers(req);
    const user = users.find((u) => u.id === userId);
    if (!user) throw failure(404, "Client not found");
    if (user.administrator)
      throw failure(400, "Administrator is not a billing client");
    if (tenantAccess) {
      const membership = await tenantAccess.member(req, userId);
      user.tenant_id = membership.tenantId;
    }
    return user;
  };
  const setDisabled = async (req, userId, suspended) => {
    const user = await clientUser(req, userId);
    const attributes = { ...user.attributes };
    if (suspended && !attributes.vigilatehSuspended)
      attributes.vigilatehDisabledBeforeSuspension = Boolean(user.disabled);
    const disabled =
      suspended || Boolean(attributes.vigilatehDisabledBeforeSuspension);
    attributes.vigilatehSuspended = suspended;
    if (!suspended) delete attributes.vigilatehDisabledBeforeSuspension;
    await traccar("/api/users/" + userId, service(req), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...user, disabled, attributes }),
    });
  };
  const transaction = async (action) => {
    const conn = await pool.connect();
    try {
      await conn.query("BEGIN");
      const result = await action(conn);
      await conn.query("COMMIT");
      return result;
    } catch (e) {
      await conn.query("ROLLBACK");
      throw e;
    } finally {
      conn.release();
    }
  };

  if (tenantAccess) {
    app.use((req, res, next) => {
      const publicPath = [
        "/api/server",
        "/api/help/content",
        "/api/session",
        "/api/app/version",
        "/api/health",
        "/api/crm/health",
        "/api/billing/health",
        "/api/billing/auth/check",
        "/api/app/send-push",
        "/api/emergency-calls/pair",
        "/api/internal/emergency-calls/event",
        "/api/internal/tenant-whatsapp",
        "/api/internal/service-whatsapp",
      ];
      if (!req.path.startsWith("/api/")) return next();
      if (publicPath.includes(req.path) || publicMirrorPath(req.path))
        return tenantAccess.run({ isSuperAdmin: true }, next);
      return authenticate(req, res, (error) => {
        if (error) return next(error);
        tenantAccess
          .resolve(req.user)
          .then((context) => {
            req.tenantContext = context;
            serviceGuard(req);
            if (
              context.passwordChangeRequired &&
              !/^\/api\/(?:account\/password$|me(?:\/|$))/.test(req.path)
            )
              return next(failure(403, "password_change_required"));
            tenantAccess.run(context, next);
          })
          .catch(next);
      });
    });
    app.use(auditHttp({ pool, onWarning: config.onServiceWarning }));
    config.invalidateUser = bff?.invalidateUser;
    config.refreshServiceUser = (uid) =>
      refreshNativeServiceUser(pool, config, uid, request);
    registerManagerScope(app, { pool, access: tenantAccess, traccar });
    registerHelpContent(app, {
      pool,
      access: tenantAccess,
      authenticate,
      transaction,
      rate,
    });
    registerServiceBilling(app, {
      pool,
      access: tenantAccess,
      authenticate,
      transaction,
      config,
      rate,
    });
    registerGlobalMap(app, {
      authenticate,
      snapshot: config.globalMapSnapshot,
      traccar,
    });
    registerNotificationPreferences(app, {
      pool,
      access: tenantAccess,
      authenticate,
      traccar,
      service,
      rate,
    });
    const emergencyCalls = createEmergencyCallService({ pool, rate });
    app.locals.emergencyCalls = emergencyCalls;
    config.emergencyCalls = emergencyCalls;
    registerEmergencyCallRoutes(app, {
      pool,
      access: tenantAccess,
      authenticate,
      rate,
      config,
      emergencyCalls,
    });
    registerManagerDeviceEditor(app, {
      pool,
      access: tenantAccess,
      authenticate,
      traccar,
      service,
      transaction,
    });
    registerManagerGeofences(app, {
      pool,
      access: tenantAccess,
      authenticate,
      traccar,
      service,
    });
    registerGeofenceNotify(app, {
      pool,
      access: tenantAccess,
      authenticate,
      traccar,
      service,
      config,
    });
    registerGeoroutes(app, {
      pool,
      access: tenantAccess,
      authenticate,
      request,
      config,
      rate,
    });
    registerTenantRoutes(app, {
      pool,
      access: tenantAccess,
      authenticate,
      traccar,
      service,
      transaction,
      config,
      invalidateUser: bff?.invalidateUser,
    });
    registerAuditRoutes(app, { pool, access: tenantAccess, authenticate });
    registerTenantWhatsappRoutes(app, {
      pool,
      config,
      service: config.tenantWhatsapp,
      authenticate,
      requireTenantAdmin: tenantAccess.requireTenantAdmin,
      resolveTenantId: tenantAccess.resolveTenantId,
      rate,
      audit: tenantAccess.audit,
    });
    registerDeviceManagementRoutes(app, {
      pool,
      access: tenantAccess,
      authenticate,
      traccar,
      service,
      transaction,
      config,
    });
    registerMasterAdmin(app, {
      pool,
      access: tenantAccess,
      authenticate,
      traccar,
      service,
      transaction,
      invalidateUser: bff?.invalidateUser,
    });
    registerSuperManagement(app, {
      pool,
      access: tenantAccess,
      authenticate,
      traccar,
      service,
      transaction,
      invalidateUser: bff?.invalidateUser,
      config,
    });
    app.use(
      tenantNativeGuard({
        access: tenantAccess,
        pool,
        traccar,
        service,
        transaction,
      }),
    );
  }
  registerMobileAppRoutes(app, {
    pool,
    authenticate,
    traccar,
    config,
    transaction,
  });
  registerWhatsappRoutes(app, {
    authenticate,
    admin: tenantAccess ? tenantAccess.requireSuperAdmin : admin,
    config,
    request,
    rate,
  });
  registerMirrorRoutes(app, {
    pool,
    authenticate,
    traccar,
    transaction,
    id,
    text,
    failure,
    rate,
    config,
  });
  registerAccountRoutes(app, {
    pool,
    authenticate,
    admin,
    tenantAccess,
    service,
    traccar,
    id,
    text,
    pageArgs,
    date,
    failure,
    transaction,
    request,
    config,
    rate,
  });
  app.get(
    ["/api/health", "/api/billing/health", "/api/crm/health"],
    (_req, res) => res.json({ ok: true, dryRun: config.dryRun }),
  );
  app.post("/api/billing/auth/check", async (req, res) => {
    rate(req, "auth", 10, 60000);
    const username = text(req.body.username, 254).toLowerCase();
    const result = await pool.query(
      "SELECT 1 FROM tc_users u JOIN tc_billing_subscriptions s ON s.user_id=u.id WHERE lower(u.email)=$1 AND s.suspended=true",
      [username],
    );
    if (result.rowCount)
      return res.status(403).json({
        allow: false,
        error: "account_suspended",
        message: "Tu cuenta ha vencido. Contacta soporte.",
      });
    res.json({ allow: true });
  });
  app.post("/api/billing/auth/log-success", authenticate, async (req, res) => {
    rate(req, "audit", 20, 60000);
    const agent = String(req.headers["user-agent"] || "").slice(0, 512);
    const address = req.ip?.replace(/^::ffff:/, "");
    await pool.query(
      "INSERT INTO tc_login_audit(user_id,ip,user_agent,device_type,session_key) VALUES($1,$2,$3,$4,$5)",
      [
        req.user.id,
        isIP(address) ? address : null,
        agent,
        deviceType(agent),
        createHash("sha256").update(JSON.stringify(req.auth)).digest("hex"),
      ],
    );
    res.status(201).json({ ok: true });
  });
  app.use("/api/billing", authenticate, admin);
  registerBillingReminderRoutes(app, { pool, config, rate });
  app.get("/api/billing/plans", async (_req, res) =>
    res.json(
      (
        await pool.query(
          "SELECT * FROM tc_billing_plans WHERE active ORDER BY price",
        )
      ).rows,
    ),
  );
  app.get("/api/billing/kpis", async (req, res) => {
    const result = await pool.query(
      `SELECT ${mrrExpression} AS mrr, COUNT(*) FILTER(WHERE s.status='active')::int AS active_clients, COUNT(*) FILTER(WHERE s.status='overdue')::int AS overdue_invoices, COUNT(*) FILTER(WHERE s.due_date BETWEEN CURRENT_DATE AND CURRENT_DATE+7)::int AS upcoming_due FROM tc_billing_subscriptions s LEFT JOIN tc_billing_plans p ON p.id=s.plan_id`,
    );
    const users = await billingUsers(req);
    res.json({
      ...result.rows[0],
      total_clients: users.filter((u) => !u.administrator).length,
    });
  });
  app.get("/api/billing/clients", async (req, res) => {
    const limit = Math.min(100, id(req.query.limit || 20));
    const page = id(req.query.page || 1);
    const search = String(req.query.search || "")
      .slice(0, 254)
      .toLowerCase();
    const availableUsers = await billingUsers(req);
    const users = availableUsers.filter(
      (u) =>
        !u.administrator &&
        [u.name, u.email, u.phone].some((v) =>
          String(v || "")
            .toLowerCase()
            .includes(search),
        ),
    );
    const subscriptions = (
      await pool.query(
        "SELECT s.*, p.name AS plan, p.price, p.period FROM tc_billing_subscriptions s LEFT JOIN tc_billing_plans p ON p.id=s.plan_id",
      )
    ).rows;
    const audit = (
      await pool.query(
        "SELECT DISTINCT ON(user_id) user_id,created_at,host(ip) AS ip,device_type FROM tc_login_audit ORDER BY user_id,created_at DESC",
      )
    ).rows;
    const devices = await traccar("/api/devices?all=true", service(req));
    // Traccar returns per-user device permissions with userId; do not infer ownership from all=true.
    const counts = await Promise.all(
      users.map(async (u) => [
        u.id,
        (await traccar("/api/devices?userId=" + u.id, service(req))).length,
      ]),
    );
    void devices;
    let items = users.map((u) => {
      const s = subscriptions.find((v) => v.user_id === u.id) || {
        status: "pending",
        suspended: false,
      };
      const a = audit.find((v) => v.user_id === u.id);
      return {
        ...s,
        userId: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        vehicleCount: counts.find((v) => v[0] === u.id)?.[1] || 0,
        lastLogin: a?.created_at,
        lastIp: a?.ip,
        lastDevice: a?.device_type,
      };
    });
    const filter = req.query.status;
    if (filter === "upcoming")
      items = items.filter(
        (v) =>
          v.due_date &&
          new Date(v.due_date) >= new Date(new Date().toDateString()) &&
          new Date(v.due_date) <= new Date(Date.now() + 7 * 86400000),
      );
    else if (filter)
      items = items.filter((v) =>
        filter === "suspended" ? v.suspended : v.status === filter,
      );
    const total = items.length;
    res.json({
      items: items.slice((page - 1) * limit, page * limit),
      total,
      page,
      limit,
      pages: Math.ceil(total / limit),
    });
  });
  app.put("/api/billing/clients/:userId", async (req, res) => {
    const userId = id(req.params.userId);
    await clientUser(req, userId);
    const body = req.body;
    if (body.suspended !== undefined)
      throw failure(400, "Use suspend/unsuspend actions");
    if (body.status !== undefined && !statuses.includes(body.status))
      throw failure(400, "Invalid status");
    if (body.status === "suspended") throw failure(400, "Use suspend action");
    if (body.due_date !== undefined && body.due_date !== null)
      date(body.due_date);
    if (body.notes !== undefined) text(body.notes);
    if (body.plan_id !== undefined) {
      const plan = await pool.query(
        "SELECT id FROM tc_billing_plans WHERE id=$1 AND active",
        [id(body.plan_id)],
      );
      if (!plan.rowCount) throw failure(400, "Invalid plan");
    }
    const result = await transaction(async (c) => {
      await c.query(
        "INSERT INTO tc_billing_subscriptions(user_id,status) VALUES($1,$2) ON CONFLICT(user_id) DO NOTHING",
        [userId, "pending"],
      );
      const current = (
        await c.query(
          "SELECT * FROM tc_billing_subscriptions WHERE user_id=$1 FOR UPDATE",
          [userId],
        )
      ).rows[0];
      if (current.suspended && body.status === "active")
        throw failure(400, "Use unsuspend action");
      return (
        await c.query(
          "UPDATE tc_billing_subscriptions SET plan_id=$2,status=$3,due_date=$4,notes=$5,updated_at=NOW() WHERE user_id=$1 RETURNING *",
          [
            userId,
            body.plan_id ?? current.plan_id,
            body.status ?? current.status,
            body.due_date === undefined ? current.due_date : body.due_date,
            body.notes ?? current.notes,
          ],
        )
      ).rows[0];
    });
    res.json(result);
  });
  app.post("/api/billing/clients/:userId/payment", async (req, res) => {
    const userId = id(req.params.userId);
    await clientUser(req, userId);
    const { amount, method, notes = "" } = req.body;
    if (
      typeof amount !== "string" ||
      !/^\d{1,10}(\.\d{1,2})?$/.test(amount) ||
      !/[1-9]/.test(amount) ||
      !["cash", "transfer", "card", "other"].includes(method)
    )
      throw failure(400, "Invalid payment");
    text(notes);
    const result = await transaction(async (c) => {
      const s = (
        await c.query(
          "SELECT s.*,p.period FROM tc_billing_subscriptions s JOIN tc_billing_plans p ON p.id=s.plan_id WHERE s.user_id=$1 FOR UPDATE OF s",
          [userId],
        )
      ).rows[0];
      if (!s) throw failure(409, "Assign a plan first");
      if (["cancelled", "pending"].includes(s.status))
        throw failure(409, "Activate subscription before recording payment");
      await c.query(
        "INSERT INTO tc_billing_payments(user_id,subscription_id,amount,method,notes) VALUES($1,$2,$3::numeric,$4,$5)",
        [userId, s.id, amount, method, notes],
      );
      const updated = (
        await c.query(
          "UPDATE tc_billing_subscriptions SET due_date=(GREATEST(COALESCE(due_date,(timezone('America/Mexico_City',now()))::date),(timezone('America/Mexico_City',now()))::date)+CASE WHEN $2='annual' THEN INTERVAL '12 months' ELSE INTERVAL '1 month' END)::date,last_payment_date=(timezone('America/Mexico_City',now()))::date,status='active',suspended=false,updated_at=NOW() WHERE user_id=$1 RETURNING *",
          [userId, s.period],
        )
      ).rows[0];
      if (tenantAccess)
        await recordServicePayment(
          c,
          req,
          userId,
          updated.due_date instanceof Date
            ? `${updated.due_date.getFullYear()}-${String(updated.due_date.getMonth() + 1).padStart(2, "0")}-${String(updated.due_date.getDate()).padStart(2, "0")}`
            : String(updated.due_date).slice(0, 10),
        );
      else if (s.suspended) await setDisabled(req, userId, false);
      return updated;
    });
    if (tenantAccess) {
      await config.refreshServiceUser(userId);
      config.invalidateUser?.(userId);
      config.dispatchServiceNotifications?.();
    }
    res.json(result);
  });
  app.post("/api/billing/clients/:userId/extend", async (req, res) => {
    const userId = id(req.params.userId);
    await clientUser(req, userId);
    const days = req.body.days;
    if (!Number.isInteger(days) || days < 1 || days > 365)
      throw failure(400, "Invalid days");
    const result = await pool.query(
      "UPDATE tc_billing_subscriptions SET due_date=COALESCE(due_date,CURRENT_DATE)+$2::int,updated_at=NOW() WHERE user_id=$1 RETURNING *",
      [userId, days],
    );
    if (!result.rowCount) throw failure(404, "Subscription not found");
    res.json(result.rows[0]);
  });
  for (const action of ["suspend", "unsuspend"])
    app.post("/api/billing/clients/:userId/" + action, async (req, res) => {
      const userId = id(req.params.userId);
      const suspended = action === "suspend";
      await transaction(async (c) => {
        const s = await c.query(
          "SELECT id FROM tc_billing_subscriptions WHERE user_id=$1 FOR UPDATE",
          [userId],
        );
        if (!s.rowCount) throw failure(404, "Subscription not found");
        await setDisabled(req, userId, suspended);
        await c.query(
          "UPDATE tc_billing_subscriptions SET suspended=$2,status=$3,updated_at=NOW() WHERE user_id=$1",
          [userId, suspended, suspended ? "suspended" : "active"],
        );
      });
      res.json({ ok: true });
    });
  const deliveryFor = async (req) => {
    if (!tenantAccess) return billingDeliveryStatus(config, request);
    const state = await config.tenantWhatsapp.status(
      tenantAccess.resolveTenantId(req),
    );
    return {
      dryRun: config.dryRun,
      whatsapp: {
        configured: state.configured,
        available: state.state === "open",
        state: state.state,
      },
      email: {
        configured: config.emailConfigured,
        available: config.emailConfigured,
      },
    };
  };
  app.get("/api/billing/delivery", async (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json(await deliveryFor(req));
  });
  app.post("/api/billing/clients/:userId/notify", async (req, res) => {
    const userId = id(req.params.userId);
    const client = await clientUser(req, userId);
    const { channel, message } = req.body;
    if (!["whatsapp", "email"].includes(channel))
      throw failure(400, "Invalid channel");
    if (!text(message, 2000)) throw failure(400, "Escribe un mensaje");
    if (channel === "whatsapp") {
      if (!client.phone?.trim())
        throw failure(
          400,
          "Este cliente no tiene teléfono configurado. Edítalo primero.",
        );
      client.phone = normalizePhone(client.phone);
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(client.email || ""))
      throw failure(400, "Este cliente no tiene un email válido.");
    rate(req, "notify:" + userId, 3, 3600000);
    if (config.dryRun) {
      config.onDryRunNotify?.();
      return res.json({ dryRun: true, accepted: true, channel });
    }
    if (!config.notifyTransport)
      throw failure(503, "El servicio de envío no está configurado.");
    const delivery = await deliveryFor(req);
    if (!delivery[channel].configured)
      throw failure(
        503,
        channel === "whatsapp"
          ? "La conexión con WhatsApp no está configurada. Verifica en Ajustes → Cuenta."
          : "El envío por email no está configurado.",
      );
    if (!delivery[channel].available)
      throw failure(
        503,
        "Evolution no disponible. Verifica en Ajustes → Cuenta.",
      );
    try {
      await config.notifyTransport({
        channel,
        client,
        message,
        tenantId: client.tenant_id || tenantAccess?.resolveTenantId(req),
      });
    } catch {
      throw failure(
        502,
        channel === "whatsapp"
          ? "No se pudo confirmar el envío por WhatsApp. Revisa Ajustes → Cuenta antes de reintentar."
          : "No se pudo confirmar el envío por email.",
      );
    }
    res.json({ dryRun: false, accepted: true, channel });
  });
  app.get("/api/billing/audit/:userId", async (req, res) => {
    const userId = id(req.params.userId);
    await clientUser(req, userId);
    const { limit, offset } = pageArgs(req.query);
    const items = (
      await pool.query(
        "SELECT id,created_at,host(ip) AS ip,device_type,success FROM tc_login_audit WHERE user_id=$1 ORDER BY created_at DESC,id DESC LIMIT $2 OFFSET $3",
        [userId, limit, offset],
      )
    ).rows;
    const total = Number(
      (
        await pool.query(
          "SELECT count(*) FROM tc_login_audit WHERE user_id=$1",
          [userId],
        )
      ).rows[0].count,
    );
    res.json({ items, total, limit, offset });
  });
  const quickTypes = new Set([
    "engineStop",
    "engineResume",
    "positionSingle",
    "rebootDevice",
  ]);
  app.get("/api/commands/types", authenticate, async (req, res) => {
    if (req.query.deviceId)
      await tenantAccess?.device(req, id(req.query.deviceId));
    const types = await traccar(req.originalUrl, req.auth);
    res.json(
      scopeAdmin(req)
        ? types
        : types.filter((c) => managerQuickTypes.has(c.type) && !c.textChannel),
    );
  });
  app.post("/api/reports/export-audit", authenticate, async (req, res) => {
    if (tenantAccess)
      await new Promise((resolve, reject) =>
        tenantAccess.requireManagerOrAdmin(req, res, (e) =>
          e ? reject(e) : resolve(),
        ),
      );
    if (req.user.attributes?.allowExport === false || req.user.disableReports)
      throw failure(403, "Export not permitted");
    if (!["pdf", "xlsx", "csv"].includes(req.body?.format))
      throw failure(400, "invalid_export_format");
    rate(req, "report-export:" + req.user.id, 30, 60000);
    await tenantAccess?.audit(req, "data.export", {
      entityType: "report",
      entityId: text(req.body.title || "Reporte", 200),
      after: {
        format: req.body.format,
        filename: text(req.body.filename || "", 180),
        rows: Number(req.body.rows) || 0,
        phase: "authorized_before_download",
      },
    });
    res.json({ ok: true });
  });
  app.get("/api/commands/send", authenticate, async (req, res) => {
    const deviceId = id(req.query.deviceId);
    const devices = await traccar("/api/devices", req.auth);
    if (!devices.some((device) => device.id === deviceId))
      throw failure(403, "Device access denied");
    const commands = await traccar(
      "/api/commands/send?deviceId=" + deviceId,
      req.auth,
    );
    res.json(
      scopeAdmin(req)
        ? commands
        : commands.filter(
            (command) =>
              managerQuickTypes.has(command.type) && !command.textChannel,
          ),
    );
  });
  app.post("/api/commands/send", authenticate, async (req, res) => {
    const deviceId = id(req.body.deviceId),
      type = text(req.body.type, 64);
    const manager =
      req.tenantContext?.role === "MANAGER" && !req.tenantContext.isSuperAdmin;
    const advanced =
      !(manager ? managerQuickTypes : quickTypes).has(type) ||
      Boolean(req.body.textChannel);
    if (advanced && !scopeAdmin(req)) {
      await pool.query(
        "INSERT INTO tc_login_audit(user_id,device_type,success,user_agent) VALUES($1,$2,false,$3)",
        [
          req.user.id,
          deviceType(String(req.headers["user-agent"] || "")),
          "Blocked advanced command",
        ],
      );
      throw failure(403, "Advanced commands require administrator");
    }
    if (req.user.readonly || req.user.limitCommands)
      throw failure(403, "Commands not permitted");
    const devices = await traccar("/api/devices", req.auth);
    const device = devices.find((d) => d.id === deviceId);
    if (!device || device.disabled) throw failure(403, "Device access denied");
    if (!scopeAdmin(req)) {
      const access = await pool.query(
        "SELECT TRUE AS scoped,p.can_command AS global_commands,a.can_command FROM tc_user_access_policy p LEFT JOIN tc_user_device_access a ON a.user_id=p.user_id AND a.device_id=$2 WHERE p.user_id=$1",
        [req.user.id, deviceId],
      );
      if (
        access.rows[0]?.scoped === true &&
        (!access.rows[0].global_commands || !access.rows[0].can_command)
      )
        throw failure(403, "Device is read-only");
    }
    if (!req.body.textChannel && device.status !== "online")
      throw failure(409, "Device is offline");
    if (
      advanced &&
      ![
        "custom",
        "positionPeriodic",
        "setConnection",
        "setSpeedLimit",
        "apn",
        "server",
      ].includes(type)
    )
      throw failure(400, "Unsupported advanced command");
    const attributes = req.body.attributes || {};
    if (typeof attributes !== "object" || Array.isArray(attributes))
      throw failure(400, "Invalid attributes");
    if (type === "custom") text(attributes.data, 2048);
    if (
      type === "positionPeriodic" &&
      (!Number.isInteger(attributes.frequency) ||
        attributes.frequency < 10 ||
        attributes.frequency > 86400)
    )
      throw failure(400, "Invalid frequency");
    if (
      type === "setConnection" &&
      (!/^(?=.{1,253}$)[a-z\d]+(?:[.-][a-z\d]+)*$/i.test(
        attributes.server || "",
      ) ||
        !Number.isInteger(attributes.port) ||
        attributes.port < 1 ||
        attributes.port > 65535)
    )
      throw failure(400, "Invalid server");
    if (
      type === "setSpeedLimit" &&
      (!Number.isFinite(attributes.speed) ||
        attributes.speed <= 0 ||
        attributes.speed > 200)
    )
      throw failure(400, "Invalid speed");
    const types = await traccar(
      "/api/commands/types?deviceId=" +
        deviceId +
        "&textChannel=" +
        Boolean(req.body.textChannel),
      req.auth,
    );
    if (!types.some((t) => t.type === type))
      throw failure(400, "Command not supported by device");
    if (tenantAccess)
      await tenantAccess.audit(req, "command.request", {
        deviceId,
        entityType: "device",
        entityLabel: device.name,
        after: { type, phase: "authorized_before_send" },
      });
    const saved = await pool.query(
      "INSERT INTO tc_command_history(user_id,device_id,command_text,sent_by,method,status) VALUES($1,$2,$3,$4,$5,'pending') RETURNING id",
      [
        req.user.id,
        deviceId,
        type === "custom" ? attributes.data : type,
        String(req.user.name || "User").slice(0, 254),
        req.body.textChannel ? "sms" : "gprs",
      ],
    );
    try {
      await commandService.send(traccar, req.auth, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceId,
          type,
          textChannel: Boolean(req.body.textChannel),
          attributes: { ...attributes, noQueue: true },
        }),
      });
      await pool.query(
        "UPDATE tc_command_history SET status='sent' WHERE id=$1",
        [saved.rows[0].id],
      );
      if (tenantAccess)
        await tenantAccess.audit(
          req,
          {
            engineStop: "command.engine.cut",
            engineResume: "command.engine.restore",
            deviceReboot: "command.reboot",
          }[type] || "command.execute",
          {
            deviceId,
            entityType: "device",
            entityLabel: device.name,
            after: { type, historyId: saved.rows[0].id, status: "sent" },
          },
        );
      res.json({ historyId: saved.rows[0].id, status: "sent" });
    } catch (e) {
      await pool.query(
        "UPDATE tc_command_history SET status='failed' WHERE id=$1",
        [saved.rows[0].id],
      );
      if (tenantAccess)
        await tenantAccess.audit(req, "command.execute", {
          deviceId,
          entityType: "device",
          result: "fallo",
          error: "No se confirmó el envío",
          after: { type, historyId: saved.rows[0].id },
        });
      throw e;
    }
  });

  app.use("/api/commands/history", authenticate);
  app.use("/api/video", authenticate, admin);
  app.get("/api/video/devices", (_req, res) => res.json([]));
  app.get("/api/video/events", (_req, res) =>
    res.json({ items: [], total: 0 }),
  );
  app.get("/api/video/history", (_req, res) =>
    res.json({ segments: [], available: false }),
  );
  app.get("/api/video/settings/:deviceId", async (req, res) => {
    if (tenantAccess) await tenantAccess.device(req, id(req.params.deviceId));
    id(req.params.deviceId);
    res.json({});
  });
  app.put("/api/video/settings/:deviceId", async (req, res) => {
    if (tenantAccess) await tenantAccess.device(req, id(req.params.deviceId));
    id(req.params.deviceId);
    res.status(501).json({ error: "Video configuration is not implemented" });
  });
  const allowedDevices = (req) => traccar("/api/devices", req.auth);
  app.post("/api/commands/history", async (req, res) => {
    const deviceId = id(req.body.device_id);
    if (!(await allowedDevices(req)).some((d) => d.id === deviceId))
      throw failure(403, "Device access denied");
    if (req.body.type === "custom" && !scopeAdmin(req))
      throw failure(403, "RAW requires admin");
    const commandText = text(req.body.command_text, 2048),
      response = text(req.body.response || "", 2048);
    if (
      !["gprs", "sms", "api"].includes(req.body.method) ||
      !["sent", "success", "failed", "pending"].includes(req.body.status)
    )
      throw failure(400, "Invalid history");
    const result = await pool.query(
      "INSERT INTO tc_command_history(user_id,device_id,command_text,sent_by,method,status,response) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id",
      [
        req.user.id,
        deviceId,
        commandText,
        String(req.user.name || "User").slice(0, 254),
        req.body.method,
        req.body.status,
        response,
      ],
    );
    res.status(201).json(result.rows[0]);
  });
  app.patch("/api/commands/history/:id", async (req, res) => {
    const historyId = id(req.params.id);
    const row = (
      await pool.query(
        "SELECT user_id,device_id FROM tc_command_history WHERE id=$1",
        [historyId],
      )
    ).rows[0];
    if (!row) throw failure(404, "History not found");
    if (
      !(await allowedDevices(req)).some((d) => d.id === row.device_id) ||
      (row.user_id !== req.user.id && !scopeAdmin(req))
    )
      throw failure(403, "History access denied");
    if (!["sent", "success", "failed", "pending"].includes(req.body.status))
      throw failure(400, "Invalid status");
    await pool.query("UPDATE tc_command_history SET status=$2 WHERE id=$1", [
      historyId,
      req.body.status,
    ]);
    res.json({ ok: true });
  });
  app.get("/api/commands/history", async (req, res) => {
    let ids = (await allowedDevices(req)).map((d) => d.id);
    if (req.query.deviceId) {
      const selected = id(req.query.deviceId);
      if (!ids.includes(selected)) throw failure(403, "Device access denied");
      ids = [selected];
    }
    const { limit, offset } = pageArgs(req.query);
    const items = (
      await pool.query(
        "SELECT * FROM tc_command_history WHERE device_id=ANY($1::int[]) AND ($4::boolean OR user_id=$5) ORDER BY created_at DESC,id DESC LIMIT $2 OFFSET $3",
        [ids, limit, offset, scopeAdmin(req), req.user.id],
      )
    ).rows;
    const total = Number(
      (
        await pool.query(
          "SELECT count(*) FROM tc_command_history WHERE device_id=ANY($1::int[]) AND ($2::boolean OR user_id=$3)",
          [ids, scopeAdmin(req), req.user.id],
        )
      ).rows[0].count,
    );
    res.json({ items, total, limit, offset });
  });
  if (bff)
    app.use((req, res, next) =>
      req.path.startsWith("/api/") ? bff.proxy(req, res, next) : next(),
    );
  app.use((_req, res) => res.status(404).json({ error: "Not found" }));
  app.use(async (error, req, res, _next) => {
    void _next;
    if (
      tenantAccess &&
      error.status === 403 &&
      req.user &&
      !req.auditRecorded
    ) {
      try {
        await tenantAccess.audit(req, "auth.access.denied", {
          result: "denegado",
          after: { path: req.path, method: req.method },
        });
      } catch {
        config.onServiceWarning?.(
          "Denied request audit unavailable; request remains blocked.",
        );
      }
    }
    return res.status(error.status || 500).json({
      error: error.status ? error.message : "Internal server error",
      ...(error.code ? { code: error.code } : {}),
    });
  });
  return app;
}
