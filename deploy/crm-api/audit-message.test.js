import test from "node:test";
import assert from "node:assert/strict";
import { formatAuditAlert } from "./audit-message.js";
test("Audit alerts describe business events and severity without exposing opaque rule codes", () => {
  const event = {
    actor_name: "Miguel QA",
    tenant_name: "Empresa QA",
    entity_label: "Moto QA",
    source_name: "Origen QA",
    target_name: "Destino QA",
    occurred_at: "2026-10-15T13:00:00Z",
    severity: "critico",
    after: { amount: 1250, folio: "QA-001" },
  };
  const move = formatAuditAlert(
    { rule: "device.move" },
    { ...event, action: "device.move" },
  );
  assert(move.includes("🔴 VigilaTeh — ALERTA CRÍTICA"));
  assert(move.includes("Moto QA de Origen QA a Destino QA"));
  assert(move.includes("Registrado por: Miguel QA"));
  assert(move.includes("07:00"));
  const finance = formatAuditAlert(
    { rule: "finance_missing_folio_or_amount" },
    event,
  );
  assert(finance.includes("sin folio o monto"));
  assert(!finance.includes("finance_missing_folio_or_amount"));
  const invoice = formatAuditAlert(
    { rule: "invoice.create" },
    { ...event, action: "invoice.create", severity: "aviso" },
  );
  assert(invoice.startsWith("🟡"));
  assert(invoice.includes("QA-001 por $1,250.00"));
  assert(
    formatAuditAlert(
      { rule: "tenant.create" },
      { ...event, action: "tenant.create", severity: "info" },
    ).startsWith("🔵"),
  );
  assert(
    formatAuditAlert({ rule: "chain_integrity" }, {}).includes(
      "Contacta al soporte inmediatamente",
    ),
  );
  for (const rule of [
    "user.delete",
    "user.disable",
    "tenant.suspend",
    "command.engine.cut",
    "payment.register",
    "auth.login.failed",
  ])
    assert(
      !formatAuditAlert({ rule }, { ...event, action: rule }).includes(rule),
    );
});
