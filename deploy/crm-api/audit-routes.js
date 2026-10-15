import { createHash, randomUUID } from "node:crypto";
import { auditActions } from "./audit-actions.js";
import { writeAuditEvent, requestAudit } from "./audit-writer.js";
import { tenantFailure as failure } from "./tenant.js";

const mask = (v) =>
  typeof v === "string"
    ? v
        .replace(/([\w.+-])[\w.+-]*(@[^\s]+)/g, "$1***$2")
        .replace(/\+\d{8,15}/g, (m) => "***" + m.slice(-4))
    : v;
export function privateValue(value, key = "") {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((v) => privateValue(v, key));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, privateValue(v, k)]),
    );
  return /phone|telefono|teléfono/i.test(key) && typeof value === "string"
    ? "***" + value.replace(/\D/g, "").slice(-4)
    : mask(value);
}
const supportFields = new Set([
  "name",
  "email",
  "phone",
  "role",
  "tenant_id",
  "tenantId",
  "deviceId",
  "deviceIds",
  "userId",
  "disabled",
  "deleted",
  "status",
  "type",
  "vehicleType",
  "vehicleColor",
  "vehicleSize",
  "groupId",
  "request",
  "response",
  "changes",
  "attributes",
]);
function supportValue(value) {
  if (Array.isArray(value)) return value.map(supportValue);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(([k]) => supportFields.has(k))
        .map(([k, v]) => [k, supportValue(v)]),
    );
  return value;
}
const present = (req, row) => {
  if (req.tenantContext.isSuperAdmin) return row;
  const masked = privateValue(row);
  if (!req.auditSupport || Array.isArray(masked)) return masked;
  return {
    ...masked,
    before: supportValue(masked.before),
    after: supportValue(masked.after),
    reason: null,
    error_message:
      masked.result === "exito"
        ? null
        : "Consulta al administrador para más detalle",
  };
};
export const integritySql =
  "e.hash=encode(digest(e.payload::text,'sha256'),'hex') AND e.payload=jsonb_set(to_jsonb(e)-'hash'-'payload','{occurred_at}',to_jsonb(e.occurred_at AT TIME ZONE 'UTC'))";
export async function verifyChain(db) {
  const invalid = `prev_hash<>expected OR NOT (${integritySql.replace("-'payload'", "-'payload'-'expected'")})`;
  const row = (
    await db.query(
      `WITH chain AS (SELECT e.*,lag(hash,1,'GENESIS') OVER(ORDER BY event_number) AS expected FROM tc_audit_events e) SELECT count(*)::int AS total,count(*) FILTER(WHERE ${invalid})::int AS broken,md5(COALESCE(string_agg(id::text,',' ORDER BY event_number) FILTER(WHERE ${invalid}),'')) AS broken_signature FROM chain e`,
    )
  ).rows[0];
  return row;
}
export const auditKpiPredicates = {
  today: "TRUE",
  fleet: "e.category='flota'",
  critical: "e.severity='critico'",
  failed: "e.result='fallo'",
  suspensions: "e.action IN('tenant.suspend','user.disable','service.suspend')",
};
const auditToday =
  "(e.occurred_at AT TIME ZONE 'America/Mexico_City')::date=(NOW() AT TIME ZONE 'America/Mexico_City')::date";
export function registerAuditRoutes(app, { pool, access, authenticate }) {
  const filters = (req) => {
    const q = req.query,
      where = [],
      values = [];
    const add = (sql, v) => {
      values.push(v);
      where.push(sql.replaceAll("?", `$${values.length}`));
    };
    if (req.auditSupport) where.push("e.category<>'finanzas'");
    if (!req.tenantContext.isSuperAdmin)
      add(
        "(e.tenant_id=? OR e.source_tenant_id=? OR e.target_tenant_id=?)",
        req.tenantContext.tenantId,
      );
    else if (q.tenantId) {
      if (!/^[1-9]\d*$/.test(q.tenantId)) throw failure(400, "invalid_filter");
      add(
        "(e.tenant_id=? OR e.source_tenant_id=? OR e.target_tenant_id=?)",
        Number(q.tenantId),
      );
    }
    for (const [key, column, allowed] of [
      [
        "category",
        "category",
        Array.from(new Set(Object.values(auditActions).map((a) => a.category))),
      ],
      ["action", "action", Object.keys(auditActions)],
      ["result", "result", ["exito", "fallo", "denegado"]],
      ["severity", "severity", ["info", "aviso", "critico"]],
    ]) {
      if (q[key]) {
        if (!allowed.includes(q[key])) throw failure(400, "invalid_filter");
        add(`e.${column}=?`, q[key]);
      }
    }
    if (q.kpi) {
      if (!Object.hasOwn(auditKpiPredicates, q.kpi))
        throw failure(400, "invalid_filter");
      where.push(auditKpiPredicates[q.kpi]);
    }
    if (q.actorId) {
      if (!/^[1-9]\d*$/.test(q.actorId)) throw failure(400, "invalid_filter");
      add("e.actor_id=?", Number(q.actorId));
    }
    for (const k of ["from", "to"])
      if (q[k]) {
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(q[k]) ||
          !Number.isFinite(Date.parse(q[k]))
        )
          throw failure(400, "invalid_filter");
        add(
          `e.occurred_at ${k === "from" ? ">=" : "<"} (?::date${k === "to" ? "+interval '1 day'" : ""}) AT TIME ZONE 'America/Mexico_City'`,
          q[k],
        );
      }
    if (q.entity) {
      if (q.entityType) {
        if (!/^[a-z_]{1,40}$/.test(q.entityType))
          throw failure(400, "invalid_filter");
        add("e.entity_type=?", q.entityType);
      }
      if (typeof q.entity !== "string" || q.entity.length > 200)
        throw failure(400, "invalid_filter");
      add("(e.entity_id=? OR e.entity_label ILIKE '%'||?||'%')", q.entity);
    }
    if (q.search) {
      if (typeof q.search !== "string" || q.search.length > 200)
        throw failure(400, "invalid_filter");
      add(
        "(e.action_label ILIKE '%'||?||'%' OR e.actor_name ILIKE '%'||?||'%' OR e.entity_label ILIKE '%'||?||'%' OR e.reason ILIKE '%'||?||'%')",
        q.search,
      );
    }
    return {
      where: where.length ? "WHERE " + where.join(" AND ") : "",
      values,
    };
  };
  const select = `SELECT e.*,t.name AS tenant_name,s.name AS source_name,d.name AS target_name,(${integritySql}) AS integrity_ok FROM tc_audit_events e LEFT JOIN tc_tenants t ON t.id=e.tenant_id LEFT JOIN tc_tenants s ON s.id=e.source_tenant_id LEFT JOIN tc_tenants d ON d.id=e.target_tenant_id`;
  for (const prefix of ["/api/super/audit", "/api/admin/audit"]) {
    app.use(prefix, authenticate, (req, res, next) => {
      req.auditSupport =
        !req.tenantContext.isSuperAdmin &&
        req.tenantContext.auditSupport === true;
      if (prefix.includes("/super/"))
        return access.requireSuperAdmin(req, res, next);
      return req.auditSupport && req.tenantContext.tenantId
        ? next()
        : access.requireTenantAdmin(req, res, next);
    });
    app.get(prefix + "/options", async (req, res) => {
      const actors = (
        await pool.query(
          "SELECT DISTINCT actor_id AS id,actor_name AS name,actor_role AS role FROM tc_audit_events WHERE actor_id IS NOT NULL ORDER BY actor_name LIMIT 500",
        )
      ).rows;
      res
        .set("Cache-Control", "no-store")
        .json({ actors: present(req, actors), actions: auditActions });
    });
    app.get(prefix, async (req, res) => {
      const f = filters(req),
        limit = Number(req.query.limit || 25),
        offset = Number(req.query.offset || 0);
      if (
        ![25, 50, 100].includes(limit) ||
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        offset > 1000000
      )
        throw failure(400, "invalid_page");
      const total = (
        await pool.query(
          `SELECT count(*)::int AS total FROM tc_audit_events e ${f.where}`,
          f.values,
        )
      ).rows[0].total;
      const items = (
        await pool.query(
          `${select} ${f.where} ORDER BY e.occurred_at DESC,e.event_number DESC LIMIT $${f.values.length + 1} OFFSET $${f.values.length + 2}`,
          [...f.values, limit, offset],
        )
      ).rows;
      const scope = filters({
        ...req,
        query: req.tenantContext.isSuperAdmin
          ? { tenantId: req.query.tenantId }
          : {},
      });
      const kpis = (
        await pool.query(
          `SELECT count(*) FILTER(WHERE ${auditToday})::int AS today,
    count(*) FILTER(WHERE e.occurred_at>=date_trunc('day',NOW() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City'-interval '1 day' AND e.occurred_at<date_trunc('day',NOW() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City')::int AS previous,
    ${["fleet", "critical", "failed", "suspensions"].map((key) => `count(*) FILTER(WHERE ${auditToday} AND ${auditKpiPredicates[key]})::int AS ${key}`).join(",")}
    FROM tc_audit_events e ${scope.where}`,
          scope.values,
        )
      ).rows[0];
      kpis.integrity = req.tenantContext.isSuperAdmin
        ? {
            ...(await verifyChain(pool)),
            scope: "global_chain",
            algorithm: "SHA-256",
          }
        : {
            ...(
              await pool.query(
                `SELECT count(*)::int AS total,count(*) FILTER(WHERE NOT (${integritySql}))::int AS broken FROM tc_audit_events e ${scope.where}`,
                scope.values,
              )
            ).rows[0],
            scope: "visible_records",
            algorithm: "SHA-256",
          };
      await writeAuditEvent(
        pool,
        requestAudit(req, "audit.read", {
          after: { filters: req.query, total },
        }),
      );
      res.set("Cache-Control", "no-store").json({
        items: items.map(({ payload, ...row }) => {
          void payload;
          return present(req, row);
        }),
        total,
        kpis,
      });
    });
    app.post(prefix + "/export", async (req, res) => {
      const query = { ...req.query, ...req.body.filters };
      const f = filters({ ...req, query });
      const rows = (
        await pool.query(
          `${select} ${f.where} ORDER BY e.occurred_at DESC,e.event_number DESC LIMIT 10001`,
          f.values,
        )
      ).rows;
      if (rows.length > 10000)
        throw failure(413, "audit_export_narrow_filters");
      const reportId = randomUUID(),
        at = new Date().toISOString(),
        format = req.body.format;
      if (!["csv", "pdf"].includes(format))
        throw failure(400, "invalid_format");
      const items = rows.map(({ payload, ...row }) => {
        void payload;
        return present(req, row);
      });
      const quote = (v) =>
        '"' +
        String(v ?? "")
          .replace(/^\s*[=+@-]/, "'$&")
          .replaceAll('"', '""') +
        '"';
      const columns = [
        "id",
        "occurred_at",
        "action_label",
        "entity_label",
        "tenant_name",
        "actor_name",
        "actor_role",
        "result",
        "severity",
        "hash",
      ];
      const content = [
        columns.join(","),
        ...items.map((row) => columns.map((k) => quote(row[k])).join(",")),
      ].join("\r\n");
      const sha256 = createHash("sha256").update(content).digest("hex");
      const meta = {
        reportId,
        at,
        exportedBy: req.user.name,
        filters: query,
        total: items.length,
        sha256,
      };
      await writeAuditEvent(
        pool,
        requestAudit(req, "audit.export", {
          entityType: "report",
          entityId: reportId,
          after: meta,
        }),
      );
      res.set("Cache-Control", "no-store").json({
        meta,
        items,
        csv: `"# ${JSON.stringify(meta).replaceAll('"', '""')}"\r\n${content}`,
      });
    });
    app.get(prefix + "/:id", async (req, res) => {
      if (!/^[a-f\d-]{36}$/i.test(req.params.id))
        throw failure(400, "invalid_id");
      const row = (
        await pool.query(
          select +
            " WHERE e.id=$1" +
            (req.auditSupport ? " AND e.category<>'finanzas'" : ""),
          [req.params.id],
        )
      ).rows[0];
      if (!row) throw failure(404, "audit_event_not_found");
      const related = (
        await pool.query(
          `${select} WHERE e.id<>$1 AND ((e.entity_type=$2 AND e.entity_id=$3 AND e.entity_id<>'') OR (e.session_id=$4 AND e.session_id IS NOT NULL)) ${req.auditSupport ? "AND e.category<>'finanzas'" : ""} ORDER BY e.occurred_at DESC,e.event_number DESC LIMIT 100`,
          [row.id, row.entity_type, row.entity_id, row.session_id],
        )
      ).rows;
      const clean = ({ payload, ...v }) => {
        void payload;
        return present(req, v);
      };
      res
        .set("Cache-Control", "no-store")
        .json({ event: clean(row), related: related.map(clean) });
    });
  }
}
