import { tenantFailure as fail } from "./tenant.js";
export const managerQuickTypes = new Set([
  "engineStop",
  "engineResume",
  "positionSingle",
]);
export function registerManagerScope(app, { pool, access, traccar }) {
  app.use(async (req, res, next) => {
    if (
      req.tenantContext?.isSuperAdmin ||
      req.tenantContext?.role !== "MANAGER"
    )
      return next();
    try {
      const p = req.path,
        read = ["GET", "HEAD", "OPTIONS"].includes(req.method);
      if (
        !read &&
        !/^\/api\/(me(?:\/|$)|manager\/devices\/\d+$|account(?:\/|$)|users\/\d+$|commands\/(send|history)(?:\/|$)|mirror(?:\/|$)|geofences(?:\/|$)|georoutes(?:\/|$)|notification-preferences$|reports\/export-audit$|app\/(register-push|unregister-push)$|session$)/.test(
          p,
        )
      )
        throw fail(403, "manager_operation_forbidden");
      if (
        p.startsWith("/api/admin/devices") ||
        p.startsWith("/api/super/") ||
        p.startsWith("/api/billing/") ||
        p.startsWith("/api/crm/") ||
        p.startsWith("/api/admin/users") ||
        p.startsWith("/api/admin/tenant/whatsapp")
      )
        throw fail(403, "manager_operation_forbidden");
      if (
        (/^\/api\/devices(?:\/|$)/.test(p) && !read) ||
        (/^\/api\/groups(?:\/|$)/.test(p) && !read) ||
        (p === "/api/permissions" && !read)
      )
        throw fail(403, "manager_operation_forbidden");
      if (/^\/api\/users(?:\/|$)/.test(p) && p !== "/api/users/" + req.user.id)
        throw fail(403, "manager_operation_forbidden");
      if (p.startsWith("/api/notifications") && !read)
        throw fail(403, "use_notification_preferences");
      if (
        /^\/api\/(positions|events|reports)(?:\/|$)/.test(p) &&
        !read &&
        p !== "/api/reports/export-audit"
      )
        throw fail(403, "manager_operation_forbidden");
      if (
        /^\/api\/commands(?:\/|$)/.test(p) &&
        !/^\/api\/commands\/(send|types|history)(?:\/|$)/.test(p)
      ) {
        if (!read) throw fail(403, "advanced_commands_require_admin");
        const value = await traccar(req.originalUrl, req.auth);
        if (Array.isArray(value))
          return res.json(
            value.filter(
              (c) => managerQuickTypes.has(c.type) && !c.textChannel,
            ),
          );
        if (!managerQuickTypes.has(value?.type) || value.textChannel)
          throw fail(403, "advanced_commands_require_admin");
        return res.json(value);
      }
      const nativeDevice = /^\/api\/devices\/(\d+)$/.exec(p);
      if (nativeDevice) await access.device(req, Number(nativeDevice[1]));
      const selected = [req.query.deviceId, req.body?.deviceId]
        .flat(2)
        .filter((v) => v !== undefined && v !== null && v !== "")
        .map(Number);
      if (selected.some((n) => !Number.isSafeInteger(n) || n < 1))
        throw fail(400, "invalid_id");
      if (selected.length)
        for (const did of selected) await access.device(req, did);
      if (p.startsWith("/api/reports/") && p !== "/api/reports/export-audit") {
        const gids = [req.query.groupId].flat().filter(Boolean).map(Number);
        if (!selected.length && !gids.length)
          throw fail(400, "select_assigned_devices");
        if (gids.length) {
          const allowed = (
            await pool.query(
              "WITH RECURSIVE allowed AS(SELECT g.id FROM tc_groups g JOIN tc_user_group ug ON ug.groupid=g.id WHERE ug.userid=$1 UNION SELECT g.id FROM tc_groups g JOIN allowed a ON g.groupid=a.id) SELECT id FROM allowed",
              [req.user.id],
            )
          ).rows.map((g) => g.id);
          if (
            gids.some((g) => !Number.isSafeInteger(g) || !allowed.includes(g))
          )
            throw fail(404, "group_not_found");
          const devices = (
            await pool.query(
              "WITH RECURSIVE selected AS(SELECT id FROM tc_groups WHERE id=ANY($1::int[]) UNION SELECT g.id FROM tc_groups g JOIN selected s ON g.groupid=s.id) SELECT id FROM tc_devices WHERE groupid IN(SELECT id FROM selected)",
              [gids],
            )
          ).rows;
          for (const d of devices) await access.device(req, d.id);
        }
      }
      if (read && p === "/api/groups") {
        const allowed = (
          await pool.query(
            "WITH RECURSIVE permitted AS(SELECT g.id FROM tc_groups g JOIN tc_user_group ug ON ug.groupid=g.id WHERE ug.userid=$1 UNION SELECT g.id FROM tc_groups g JOIN permitted p ON g.groupid=p.id) SELECT id FROM permitted UNION SELECT groupid AS id FROM tc_devices WHERE id=ANY($2::int[])",
            [req.user.id, await access.assignedDeviceIds(req)],
          )
        ).rows.map((g) => g.id);
        return res.json(
          (await traccar(req.originalUrl, req.auth)).filter((g) =>
            allowed.includes(g.id),
          ),
        );
      }
      if (read && p === "/api/devices") {
        const ids = new Set(await access.assignedDeviceIds(req));
        return res.json(
          (await traccar(req.originalUrl, req.auth)).filter((d) =>
            ids.has(d.id),
          ),
        );
      }
      if (
        read &&
        (/^\/api\/positions(?:\/|$)/.test(p) ||
          /^\/api\/events(?:\/|$)/.test(p))
      ) {
        const ids = new Set(await access.assignedDeviceIds(req)),
          value = await traccar(req.originalUrl, req.auth);
        if (Array.isArray(value))
          return res.json(value.filter((v) => ids.has(v.deviceId)));
        if (!ids.has(value?.deviceId)) throw fail(404, "event_not_found");
        return res.json(value);
      }
      next();
    } catch (error) {
      next(error);
    }
  });
}
