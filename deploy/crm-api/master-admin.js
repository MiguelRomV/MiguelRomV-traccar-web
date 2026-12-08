import { randomBytes } from "node:crypto";
import { writeAuditEvent, requestAudit } from "./audit-writer.js";
import { parseAttributes, tenantFailure as failure } from "./tenant.js";

const id = (v) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < 1) throw failure(400, "invalid_id");
  return n;
};
const json = (method, body) => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
export function registerMasterAdmin(
  app,
  { pool, access, authenticate, traccar, service, transaction, invalidateUser },
) {
  app.post(
    "/api/super/users/:id/reset-password",
    authenticate,
    access.requireSuperAdmin,
    async (req, res) => {
      const uid = id(req.params.id);
      const result = await transaction(async (conn) => {
        await conn.query("SELECT pg_advisory_xact_lock(74004,$1)", [uid]);
        const member = await access.member(req, uid, conn);
        const user = (await traccar("/api/users", service(req))).find(
          (u) => u.id === uid,
        );
        if (
          !user ||
          uid === req.user.id ||
          user.attributes?.is_super_admin === true
        )
          throw failure(400, "protected_user_cannot_reset");
        const password =
          "A7" + randomBytes(12).toString("base64url").slice(0, 10);
        await writeAuditEvent(
          conn,
          requestAudit(req, "auth.password.reset", {
            tenantId: member.tenantId,
            userId: uid,
            after: { force_password_change: true },
            reason: req.body.reason || "Restablecimiento por administrador",
          }),
        );
        await traccar(
          "/api/users/" + uid,
          service(req),
          json("PUT", {
            ...user,
            password,
            attributes: { ...user.attributes, force_password_change: true },
          }),
        );
        await conn.query(
          "INSERT INTO tc_session_revocations(user_id,epoch,revoked_at) VALUES($1,1,NOW()) ON CONFLICT(user_id) DO UPDATE SET epoch=tc_session_revocations.epoch+1,revoked_at=NOW()",
          [uid],
        );
        return { email: user.email, temporaryPassword: password };
      });
      invalidateUser?.(uid);
      res.set("Cache-Control", "no-store").json(result);
    },
  );
  app.post(
    "/api/admin/devices/:id/assign-client",
    authenticate,
    access.requireTenantAdmin,
    async (req, res) => {
      const did = id(req.params.id),
        uid = req.body.userId ? id(req.body.userId) : null,
        undo = [];
      const auth = service(req);
      try {
        const result = await transaction(async (conn) => {
          if (uid)
            await conn.query("SELECT pg_advisory_xact_lock(74004,$1)", [uid]);
          await conn.query("SELECT pg_advisory_xact_lock(74003,$1)", [did]);
          const d = await access.device(req, did, conn),
            attrs = parseAttributes(d.attributes),
            tid = Number(attrs.tenant_id || attrs.tenantId);
          if (!tid) throw failure(400, "assign_company_first");
          const tenant = (
            await conn.query(
              "SELECT owner_user_id FROM tc_tenants WHERE id=$1 FOR UPDATE",
              [tid],
            )
          ).rows[0];
          if (!tenant) throw failure(404, "tenant_not_found");
          if (uid) {
            const m = await access.member(req, uid, conn);
            if (m.tenantId !== tid) throw failure(403, "tenant_access_denied");
            const active = (
              await conn.query(
                "SELECT 1 FROM tc_users WHERE id=$1 AND NOT disabled",
                [uid],
              )
            ).rowCount;
            if (!active) throw failure(400, "assigned_user_unavailable");
          }
          const old = (
            await conn.query(
              "SELECT userid FROM tc_user_device WHERE deviceid=$1 AND userid<>$2",
              [did, tenant.owner_user_id],
            )
          ).rows;
          for (const p of old) {
            await traccar(
              "/api/permissions",
              auth,
              json("DELETE", { userId: p.userid, deviceId: did }),
            );
            undo.push(() =>
              traccar(
                "/api/permissions",
                auth,
                json("POST", { userId: p.userid, deviceId: did }),
              ),
            );
          }
          if (uid && uid !== tenant.owner_user_id) {
            await traccar(
              "/api/permissions",
              auth,
              json("POST", { userId: uid, deviceId: did }),
            );
            undo.push(() =>
              traccar(
                "/api/permissions",
                auth,
                json("DELETE", { userId: uid, deviceId: did }),
              ),
            );
          }
          await conn.query(
            "UPDATE tc_mirror_tokens SET revoked=true,revoked_at=NOW(),updated_at=NOW() WHERE NOT revoked AND id IN(SELECT token_id FROM tc_mirror_devices WHERE device_id=$1)",
            [did],
          );
          return {
            tenantId: tid,
            deviceId: did,
            userId: uid,
            affected: old.map((p) => p.userid),
          };
        });
        undo.length = 0;
        for (const user of [...result.affected, uid].filter(Boolean))
          invalidateUser?.(user);
        await access.audit(req, "device_assigned", {
          tenantId: result.tenantId,
          deviceId: did,
          userId: uid,
        });
        res.json({ ok: true });
      } catch (error) {
        let failed = false;
        for (const restore of undo.reverse())
          await restore().catch(() => {
            failed = true;
          });
        if (failed) throw failure(503, "assignment_rollback_failed");
        throw error;
      }
    },
  );
  app.get(
    "/api/super/company-billing",
    authenticate,
    access.requireSuperAdmin,
    async (_req, res) => {
      const items = (
        await pool.query(
          `SELECT t.id,t.name,t.status,t.license_type,COALESCE(sum(i.amount),0) AS billed,COALESCE(sum(i.amount) FILTER(WHERE i.status='paid'),0) AS paid,COALESCE(sum(i.amount) FILTER(WHERE i.status='pending'),0) AS debt FROM tc_tenants t LEFT JOIN tc_tenant_invoices i ON i.tenant_id=t.id GROUP BY t.id ORDER BY t.name`,
        )
      ).rows;
      const invoices = (
        await pool.query(
          "SELECT i.*,t.name AS tenant_name FROM tc_tenant_invoices i JOIN tc_tenants t ON t.id=i.tenant_id ORDER BY i.created_at DESC LIMIT 100",
        )
      ).rows;
      res.json({ items, invoices });
    },
  );
  app.post(
    "/api/super/company-billing",
    authenticate,
    access.requireSuperAdmin,
    async (req, res) => {
      const tid = id(req.body.tenantId),
        amount = Number(req.body.amount),
        description = String(req.body.description || "").trim(),
        due = req.body.dueDate;
      if (
        !Number.isFinite(amount) ||
        amount <= 0 ||
        amount > 100000000 ||
        Math.abs(Math.round(amount * 100) - amount * 100) > 0.000001 ||
        !description ||
        description.length > 200 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(due || "") ||
        !Number.isFinite(Date.parse(due))
      )
        throw failure(400, "invalid_invoice");
      if (
        !(
          await pool.query(
            "SELECT 1 FROM tc_tenants WHERE id=$1 AND status<>'cancelled'",
            [tid],
          )
        ).rowCount
      )
        throw failure(400, "target_tenant_unavailable");
      const invoice = await transaction(async (conn) => {
        const created = (
          await conn.query(
            "INSERT INTO tc_tenant_invoices(tenant_id,amount,description,due_date,created_by) VALUES($1,$2,$3,$4,$5) RETURNING *",
            [tid, amount, description, due, req.user.id],
          )
        ).rows[0];
        await access.audit(
          req,
          "tenant_invoice_created",
          {
            tenantId: tid,
            invoiceId: created.id,
            after: {
              amount,
              folio: req.body.folio || null,
              description,
              dueDate: due,
            },
            entityType: "invoice",
            entityId: created.id,
          },
          conn,
        );
        return created;
      });
      res.status(201).json({ invoice });
    },
  );
  app.post(
    "/api/super/company-billing/:id/pay",
    authenticate,
    access.requireSuperAdmin,
    async (req, res) => {
      await transaction(async (conn) => {
        const row = (
          await conn.query(
            "UPDATE tc_tenant_invoices SET status='paid',paid_at=NOW() WHERE id=$1 AND status='pending' RETURNING id,tenant_id,amount",
            [id(req.params.id)],
          )
        ).rows[0];
        if (!row) throw failure(404, "invoice_not_found");
        await access.audit(
          req,
          "tenant_invoice_paid",
          {
            tenantId: row.tenant_id,
            invoiceId: row.id,
            entityType: "invoice",
            entityId: row.id,
            before: { status: "pending" },
            after: {
              status: "paid",
              amount: row.amount,
              folio: req.body.folio || null,
            },
          },
          conn,
        );
      });
      res.json({ ok: true });
    },
  );
}
