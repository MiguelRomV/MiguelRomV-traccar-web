import { serviceNativeUser, serviceExpiry } from "./service-policy.js";
import { isDeepStrictEqual } from "node:util";
import { parseAttributes, tenantFailure as failure } from "./tenant.js";

export function tenantNativeGuard({
  access,
  pool,
  traccar,
  service,
  transaction,
}) {
  return async (req, res, next) => {
    try {
      const context = req.tenantContext;
      if (!context || ["GET", "HEAD", "OPTIONS"].includes(req.method))
        return next();
      const path = req.path;
      if (!/^\/api\/(users|devices|groups|permissions)(?:\/|$)/.test(path))
        return next();
      const match = /^\/api\/(users|devices|groups)(?:\/(\d+))?$/.exec(path);
      const body = req.body || {};
      if (match?.[1] === "users" && req.method === "DELETE")
        throw failure(403, "use_user_soft_delete");
      if (
        match?.[1] === "devices" &&
        ["POST", "PUT"].includes(req.method) &&
        (body.attributes?.mobileDevice === true ||
          body.attributes?.androidDevice === true ||
          String(body.uniqueId || "").startsWith("android-"))
      )
        throw failure(400, "mobile_tracking_removed");
      if (
        context.isSuperAdmin &&
        !(match?.[1] === "devices" && req.method === "POST")
      ) {
        if (match?.[1] === "devices" && req.method === "PUT") {
          const original = await access.device(req, Number(match[2]));
          body.attributes = {
            ...body.attributes,
            tenant_id: parseAttributes(original.attributes).tenant_id,
          };
        }
        if (match?.[1] === "users" && req.method === "PUT")
          req.body = serviceNativeUser(body);
        return next();
      }
      const json = (payload) => ({
        method: req.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (match?.[1] === "users") {
        if (req.method !== "PUT" || Number(match[2]) !== req.user.id)
          throw failure(403, "use_tenant_user_management");
        const current = (
          await pool.query(
            "SELECT attributes,administrator,userlimit,devicelimit,readonly,devicereadonly,limitcommands,disablereports,disabled FROM tc_users WHERE id=$1",
            [req.user.id],
          )
        ).rows[0];
        const attrs = parseAttributes(current.attributes),
          updated = body.attributes || {};
        for (const field of [
          "is_super_admin",
          "tenant_id",
          "tenant_role",
          "tenant_suspended",
          "tenant_disabled_before",
          "force_password_change",
          "role",
          "allowExport",
          "vigilatehScopedCommands",
          "vigilatehGeofenceEdit",
          "vigilatehDeleted",
          "deleted",
          "audit_support",
          "suspended",
          "serviceBillingManaged",
          "serviceExpirationTime",
          "vigilatehSuspended",
          "vigilatehDisabledBeforeSuspension",
        ]) {
          if (field === "audit_support") {
            if ((updated[field] === true) !== (attrs[field] === true))
              throw failure(403, "protected_user_attribute");
            continue;
          }
          if (!isDeepStrictEqual(updated[field], attrs[field]))
            throw failure(403, "protected_user_attribute");
        }
        for (const [apiField, dbField] of Object.entries({
          administrator: "administrator",
          userLimit: "userlimit",
          deviceLimit: "devicelimit",
          readonly: "readonly",
          deviceReadonly: "devicereadonly",
          limitCommands: "limitcommands",
          disableReports: "disablereports",
          disabled: "disabled",
        }))
          if (body[apiField] !== current[dbField])
            throw failure(403, "protected_user_privilege");
        if (
          body.expirationTime !== req.user.expirationTime &&
          body.expirationTime !== serviceExpiry(req.user)
        )
          throw failure(403, "protected_user_privilege");
        req.body = serviceNativeUser({
          ...body,
          expirationTime: serviceExpiry(req.user),
        });
        return next();
      }
      if (!context.isSuperAdmin && context.role !== "ADMIN")
        throw failure(403, "admin required");
      if (path === "/api/permissions") {
        const targets = ["deviceId", "groupId", "managedUserId"].filter(
          (key) => body[key] !== undefined,
        );
        if (targets.length !== 1 || Object.keys(body).length !== 2)
          throw failure(403, "unsupported_permission_scope");
        if (!["POST", "DELETE"].includes(req.method))
          throw failure(405, "method_not_allowed");
        if (body.userId) await access.member(req, Number(body.userId));
        if (body.managedUserId)
          await access.member(req, Number(body.managedUserId));
        if (body.deviceId) await access.device(req, Number(body.deviceId));
        if (body.groupId) {
          const g = (
            await pool.query("SELECT attributes FROM tc_groups WHERE id=$1", [
              Number(body.groupId),
            ])
          ).rows[0];
          if (
            Number(parseAttributes(g?.attributes).tenant_id) !==
            context.tenantId
          )
            throw failure(403, "tenant_access_denied");
        }
        if (
          !body.userId ||
          (!body.deviceId && !body.groupId && !body.managedUserId)
        )
          throw failure(403, "unsupported_permission_scope");
        return next();
      }
      if (match?.[1] === "devices") {
        const did = Number(match[2]);
        if (req.method === "DELETE")
          throw failure(403, "use_admin_device_delete");
        if (req.method === "POST" && !match[2]) {
          let created;
          try {
            created = await transaction(async (conn) => {
              const t = await access.quota(
                req,
                context.tenantId,
                "devices",
                conn,
              );
              const row = await traccar(
                "/api/devices",
                service(req),
                json({
                  ...body,
                  groupId: t.root_group_id,
                  attributes: {
                    ...body.attributes,
                    tenant_id: context.tenantId,
                  },
                }),
              );
              created = row;
              await traccar("/api/permissions", service(req), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  userId: t.owner_user_id,
                  deviceId: row.id,
                }),
              });
              return row;
            });
          } catch (error) {
            if (created)
              await traccar("/api/devices/" + created.id, service(req), {
                method: "DELETE",
              }).catch(() => {});
            throw error;
          }
          return res.status(201).json(created);
        }
        if (req.method === "PUT" && did) {
          await access.device(req, did);
          if (body.id !== undefined && Number(body.id) !== did)
            throw failure(400, "id_mismatch");
          if (body.groupId) {
            const g = (
              await pool.query("SELECT attributes FROM tc_groups WHERE id=$1", [
                body.groupId,
              ])
            ).rows[0];
            if (
              Number(parseAttributes(g?.attributes).tenant_id) !==
              context.tenantId
            )
              throw failure(403, "tenant_access_denied");
          }
          body.attributes = {
            ...body.attributes,
            tenant_id: context.tenantId,
          };
          body.groupId = body.groupId || context.tenant.root_group_id;
          return next();
        }
        throw failure(405, "method_not_allowed");
      }
      if (match?.[1] === "groups") {
        if (match[2]) {
          const gid = Number(match[2]);
          const g = (
            await pool.query("SELECT attributes FROM tc_groups WHERE id=$1", [
              gid,
            ])
          ).rows[0];
          if (
            Number(parseAttributes(g?.attributes).tenant_id) !==
            context.tenantId
          )
            throw failure(404, "Group not found");
          if (gid === context.tenant.root_group_id && req.method === "DELETE")
            throw failure(400, "tenant_root_group_required");
        }
        if (body.groupId) {
          const parent = (
            await pool.query("SELECT attributes FROM tc_groups WHERE id=$1", [
              body.groupId,
            ])
          ).rows[0];
          if (
            Number(parseAttributes(parent?.attributes).tenant_id) !==
            context.tenantId
          )
            throw failure(403, "tenant_access_denied");
        }
        body.attributes = { ...body.attributes, tenant_id: context.tenantId };
        return next();
      }
      throw failure(405, "method_not_allowed");
    } catch (error) {
      next(error);
    }
  };
}
