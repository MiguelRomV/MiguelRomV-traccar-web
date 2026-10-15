import { createHash } from "node:crypto";
import { tenantFailure as fail } from "./tenant.js";
import { writeAuditEvent, requestAudit } from "./audit-writer.js";
const id = (value) => {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1) throw fail(400, "invalid_help_id");
  return n;
};
const strict = (body, keys) => {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).some((k) => !keys.includes(k))
  )
    throw fail(400, "invalid_help_fields");
};
const str = (value, max, required = false) => {
  if (
    typeof value !== "string" ||
    value.length > max ||
    (required && !value.trim())
  )
    throw fail(400, "invalid_help_text");
  return value.trim();
};
const order = (n) => {
  if (!Number.isInteger(n) || n < 0 || n > 100000)
    throw fail(400, "invalid_help_order");
};
const auditRow = (row) =>
  row?.answer !== undefined
    ? {
        ...row,
        answer_sha256: createHash("sha256").update(row.answer).digest("hex"),
      }
    : row;
export const helpSettingFields = [
  "support_whatsapp",
  "support_hours",
  "support_email",
];
export function validateHelpSettings(body) {
  strict(body, helpSettingFields);
  const next = {};
  for (const key of Object.keys(body))
    next[key] = str(body[key] ?? "", key === "support_hours" ? 200 : 254);
  if (
    next.support_whatsapp &&
    !/^\+?[1-9]\d{7,14}$/.test(next.support_whatsapp)
  )
    throw fail(400, "invalid_support_phone");
  if (
    next.support_email &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.support_email)
  )
    throw fail(400, "invalid_support_email");
  return next;
}
export function registerHelpContent(
  app,
  { pool, access, authenticate, transaction, rate },
) {
  app.get("/api/help/content", async (req, res) => {
    rate(req, "help-public", 60, 60000);
    const conn = await pool.connect();
    try {
      await conn.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const categories = (
          await conn.query(
            "SELECT * FROM tc_help_categories WHERE active ORDER BY order_index,id",
          )
        ).rows,
        questions = (
          await conn.query(
            "SELECT q.* FROM tc_help_questions q JOIN tc_help_categories c ON c.id=q.category_id WHERE q.active AND c.active AND NULLIF(btrim(q.answer),'') IS NOT NULL AND btrim(q.answer) NOT ILIKE '[Contenido pendiente%' ORDER BY q.order_index,q.id",
          )
        ).rows,
        settings =
          (
            await conn.query(
              "SELECT support_whatsapp,support_hours,support_email,updated_at FROM tc_help_settings WHERE id=1",
            )
          ).rows[0] || {};
      await conn.query("COMMIT");
      const payload = {
        categories: categories
          .filter((c) => questions.some((q) => q.category_id === c.id))
          .map((c) => ({
            id: c.seed_key || "category-" + c.id,
            name: c.name,
            icon: c.icon,
            order: c.order_index,
            active: true,
            questions: questions
              .filter((q) => q.category_id === c.id)
              .map((q) => ({
                id: q.seed_key || "question-" + q.id,
                question: q.question,
                answer: q.answer,
                keywords: q.keywords,
                order: q.order_index,
                active: true,
              })),
          })),
        settings,
      };
      const etag =
        '"' +
        createHash("sha256").update(JSON.stringify(payload)).digest("hex") +
        '"';
      res.set("Cache-Control", "no-cache").set("ETag", etag);
      if ((req.get("If-None-Match") || "").split(/\s*,\s*/).includes(etag))
        return res.status(304).end();
      res.json(payload);
    } catch (e) {
      await conn.query("ROLLBACK");
      throw e;
    } finally {
      conn.release();
    }
  });
  app.use("/api/super/help", authenticate, access.requireSuperAdmin);
  const adminList = async () => ({
    categories: (
      await pool.query(
        "SELECT * FROM tc_help_categories ORDER BY order_index,id",
      )
    ).rows,
    questions: (
      await pool.query(
        "SELECT * FROM tc_help_questions ORDER BY category_id,order_index,id",
      )
    ).rows,
    settings:
      (await pool.query("SELECT * FROM tc_help_settings WHERE id=1")).rows[0] ||
      {},
  });
  app.get("/api/super/help/categories", async (_req, res) =>
    res.set("Cache-Control", "no-store").json(await adminList()),
  );
  app.get("/api/super/help/categories/:id", async (req, res) => {
    const row = (
      await pool.query("SELECT * FROM tc_help_categories WHERE id=$1", [
        id(req.params.id),
      ])
    ).rows[0];
    if (!row) throw fail(404, "help_not_found");
    res.json({
      ...row,
      questions: (
        await pool.query(
          "SELECT * FROM tc_help_questions WHERE category_id=$1 ORDER BY order_index,id",
          [row.id],
        )
      ).rows,
    });
  });
  const guardWrite = (req) => {
    if (req.user.readonly) throw fail(403, "readonly");
    rate(req, "help-edit", 120, 60000);
  };
  const record = (conn, req, action, kind, before, after) =>
    writeAuditEvent(
      conn,
      requestAudit(req, action, {
        entityType: kind,
        entityId: after?.id || before?.id,
        entityLabel:
          after?.name || after?.question || before?.name || before?.question,
        before: auditRow(before),
        after: auditRow(after),
      }),
    );
  for (const kind of ["categories", "questions"]) {
    const category = kind === "categories",
      table = category ? "tc_help_categories" : "tc_help_questions",
      keys = category
        ? ["name", "icon", "order_index", "active"]
        : [
            "category_id",
            "question",
            "answer",
            "keywords",
            "order_index",
            "active",
          ];
    for (const method of ["post", "patch"]) {
      app[method](
        "/api/super/help/" + kind + (method === "patch" ? "/:id" : ""),
        async (req, res) => {
          guardWrite(req);
          strict(req.body, keys);
          if (!Object.keys(req.body).length)
            throw fail(400, "invalid_help_fields");
          const result = await transaction(async (conn) => {
            await conn.query("SELECT pg_advisory_xact_lock(74012,1)");
            const before =
              method === "patch"
                ? (
                    await conn.query(
                      `SELECT * FROM ${table} WHERE id=$1 FOR UPDATE`,
                      [id(req.params.id)],
                    )
                  ).rows[0]
                : null;
            if (method === "patch" && !before)
              throw fail(404, "help_not_found");
            const next = {
              active: true,
              order_index: 0,
              icon: null,
              answer: "",
              keywords: [],
              ...before,
              ...req.body,
            };
            order(next.order_index);
            if (typeof next.active !== "boolean")
              throw fail(400, "invalid_help_active");
            if (category) {
              next.name = str(next.name, 128, true);
              if (next.icon !== null) next.icon = str(next.icon, 64);
              if (
                next.active &&
                (
                  await conn.query(
                    "SELECT count(*)::int AS n FROM tc_help_categories WHERE active AND id<>$1",
                    [before?.id || 0],
                  )
                ).rows[0].n >= 30
              )
                throw fail(409, "help_category_limit");
            } else {
              next.category_id = id(next.category_id);
              if (
                !(
                  await conn.query(
                    "SELECT 1 FROM tc_help_categories WHERE id=$1",
                    [next.category_id],
                  )
                ).rowCount
              )
                throw fail(400, "invalid_help_category");
              next.question = str(next.question, 500, true);
              next.answer = str(next.answer, 16000);
              if (
                !Array.isArray(next.keywords) ||
                next.keywords.length > 30 ||
                next.keywords.some(
                  (k) => typeof k !== "string" || k.length > 80,
                )
              )
                throw fail(400, "invalid_help_keywords");
              if (
                next.active &&
                (
                  await conn.query(
                    "SELECT count(*)::int AS n FROM tc_help_questions WHERE category_id=$1 AND active AND id<>$2",
                    [next.category_id, before?.id || 0],
                  )
                ).rows[0].n >= 100
              )
                throw fail(409, "help_question_limit");
            }
            const values = keys.map((k) =>
              k === "keywords" ? JSON.stringify(next[k]) : next[k],
            );
            const row =
              method === "post"
                ? (
                    await conn.query(
                      `INSERT INTO ${table}(${keys.join(",")}) VALUES(${keys.map((_, i) => "$" + (i + 1)).join(",")}) RETURNING *`,
                      values,
                    )
                  ).rows[0]
                : (
                    await conn.query(
                      `UPDATE ${table} SET ${keys.map((k, i) => k + "=$" + (i + 1)).join(",")},updated_at=NOW() WHERE id=$${values.length + 1} RETURNING *`,
                      [...values, before.id],
                    )
                  ).rows[0];
            await record(
              conn,
              req,
              `help.${category ? "category" : "question"}.${method === "post" ? "create" : "edit"}`,
              category ? "help_category" : "help_question",
              before,
              row,
            );
            return row;
          });
          res.status(method === "post" ? 201 : 200).json(result);
        },
      );
    }
    app.delete("/api/super/help/" + kind + "/:id", async (req, res) => {
      guardWrite(req);
      strict(req.body, ["hard", "confirm"]);
      if (req.body.hard !== undefined && typeof req.body.hard !== "boolean")
        throw fail(400, "invalid_help_delete");
      if (req.body.hard === true && req.body.confirm !== "ELIMINAR")
        throw fail(400, "explicit_delete_confirmation_required");
      await transaction(async (conn) => {
        await conn.query("SELECT pg_advisory_xact_lock(74012,1)");
        const before = (
          await conn.query(`SELECT * FROM ${table} WHERE id=$1 FOR UPDATE`, [
            id(req.params.id),
          ])
        ).rows[0];
        if (!before) throw fail(404, "help_not_found");
        if (req.body.hard === true)
          await conn.query(`DELETE FROM ${table} WHERE id=$1`, [before.id]);
        else
          await conn.query(
            `UPDATE ${table} SET active=false,updated_at=NOW() WHERE id=$1`,
            [before.id],
          );
        await record(
          conn,
          req,
          `help.${category ? "category" : "question"}.delete`,
          category ? "help_category" : "help_question",
          before,
          { id: before.id, active: false, hard: req.body.hard === true },
        );
      });
      res.status(204).end();
    });
  }
  app.patch("/api/super/help/settings", async (req, res) => {
    guardWrite(req);
    const input = validateHelpSettings(req.body);
    if (!Object.keys(input).length) throw fail(400, "invalid_help_fields");
    const result = await transaction(async (conn) => {
      const before = (
        await conn.query("SELECT * FROM tc_help_settings WHERE id=1 FOR UPDATE")
      ).rows[0];
      const keys = Object.keys(input),
        values = Object.values(input);
      const after = (
        await conn.query(
          `UPDATE tc_help_settings SET ${keys.map((k, i) => k + "=$" + (i + 1)).join(",")},updated_at=NOW() WHERE id=1 RETURNING *`,
          values,
        )
      ).rows[0];
      await record(
        conn,
        req,
        "help.settings.edit",
        "help_settings",
        before,
        after,
      );
      return after;
    });
    res.json(result);
  });
  app.patch("/api/super/help/reorder", async (req, res) => {
    guardWrite(req);
    strict(req.body, ["categories", "questions"]);
    await transaction(async (conn) => {
      await conn.query("SELECT pg_advisory_xact_lock(74012,1)");
      for (const kind of ["categories", "questions"]) {
        const rows = req.body[kind] || [];
        if (
          !Array.isArray(rows) ||
          rows.length > 3000 ||
          new Set(rows.map((r) => r.id)).size !== rows.length
        )
          throw fail(400, "invalid_help_order");
        for (const row of rows) {
          strict(row, ["id", "order_index"]);
          order(row.order_index);
          const result = await conn.query(
            `UPDATE ${kind === "categories" ? "tc_help_categories" : "tc_help_questions"} SET order_index=$2,updated_at=NOW() WHERE id=$1 RETURNING id`,
            [id(row.id), row.order_index],
          );
          if (!result.rowCount) throw fail(404, "help_not_found");
        }
      }
      await record(conn, req, "help.reorder", "help_content", null, {
        id: 1,
        ...req.body,
      });
    });
    res.json({ ok: true });
  });
}
