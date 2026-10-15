import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  IconButton,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableRow,
  TextField,
  Typography,
  Collapse,
  Drawer,
  Paper,
  useMediaQuery,
} from "@mui/material";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";
import DataTable from "../common/components/v2/DataTable";

import { api } from "../settings/v2/api";
import useCurrentRole from "../common/auth/useCurrentRole";
import { auditActions } from "../../deploy/crm-api/audit-actions.js";
import { auditDiff } from "./auditDiff";
const categories = {
  acceso: "Acceso",
  usuarios: "Usuarios",
  flota: "Flota",
  comandos: "Comandos",
  finanzas: "Finanzas",
  integraciones: "Integraciones",
  configuracion: "Configuración",
  datos: "Datos",
  auditoria: "Auditoría",
};
const results = { exito: "Éxito", fallo: "Fallo", denegado: "Denegado" },
  severity = { info: "Info", aviso: "Aviso", critico: "Crítico" };
const dateValue = (v) => {
  const parsed =
    typeof v === "string" || typeof v === "number" || v instanceof Date
      ? new Date(v)
      : null;
  return parsed && Number.isFinite(parsed.getTime()) ? parsed : null;
};
const date = (v) =>
  dateValue(v)?.toLocaleString("es-MX", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "America/Mexico_City",
  }) || "Fecha no disponible";
const categoryColors = {
  acceso: "#1565C0",
  usuarios: "#C62828",
  flota: "#E65100",
  comandos: "#6A1B9A",
  finanzas: "#2E7D32",
  integraciones: "#00796B",
  configuracion: "#546E7A",
  auditoria: "#37474F",
  datos: "#546E7A",
};
const badgeColor = (r) =>
  r.action?.startsWith("tenant.")
    ? "#0A192F"
    : categoryColors[r.category] || "#546E7A";
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export default function AuditEvents() {
  const mobile = useMediaQuery("(max-width: 767px)"),
    [filtersOpen, setFiltersOpen] = useState(false);
  const { isSuperAdmin } = useCurrentRole(),
    [params, setParams] = useSearchParams();
  const prefix = isSuperAdmin ? "/api/super/audit" : "/api/admin/audit",
    encoded = params.toString();
  const filters = useMemo(
    () =>
      Object.fromEntries(
        [
          "kpi",
          "tenantId",
          "category",
          "action",
          "actorId",
          "result",
          "severity",
          "entity",
          "entityType",
          "from",
          "to",
          "search",
        ].map((k) => [k, new URLSearchParams(encoded).get("audit_" + k) || ""]),
      ),
    [encoded],
  );
  const limit = Number(params.get("audit_limit") || 25),
    page = Number(params.get("audit_page") || 0);
  const [data, setData] = useState({ items: [], total: 0, kpis: {} }),
    [actors, setActors] = useState([]),
    [tenants, setTenants] = useState([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [detail, setDetail] = useState(null),
    [busy, setBusy] = useState(false);
  const change = (key, value) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        value
          ? next.set("audit_" + key, String(value))
          : next.delete("audit_" + key);
        if (key !== "page") next.delete("audit_page");
        if (key === "category") next.delete("audit_action");
        return next;
      },
      { replace: true },
    );
  useEffect(() => {
    let active = true;
    api(prefix + "/options")
      .then((v) => {
        if (active) setActors(v.actors);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    if (isSuperAdmin)
      api("/api/super/tenants")
        .then((v) => {
          if (active) setTenants(v.items);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    return () => {
      active = false;
    };
  }, [prefix, isSuperAdmin]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    const timer = setTimeout(
      () =>
        api(
          prefix +
            "?" +
            new URLSearchParams({
              ...filters,
              limit: String(limit),
              offset: String(page * limit),
            }),
        )
          .then((v) => {
            if (active) {
              setData(v);
              setError("");
            }
          })
          .catch((e) => {
            if (active) setError(e.message);
          })
          .finally(() => {
            if (active) setLoading(false);
          }),
      200,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [filters, limit, page, prefix]);
  const open = async (id) => {
    try {
      setError("");
      setDetail(await api(prefix + "/" + id));
    } catch (e) {
      setError(e.message);
    }
  };
  const preset = (days, category) => {
    const end = today(),
      start = new Date(end + "T12:00:00Z");
    start.setUTCDate(start.getUTCDate() - days + 1);
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("audit_from", start.toISOString().slice(0, 10));
        next.set("audit_to", end);
        next.delete("audit_page");
        if (category) next.set("audit_category", category);
        return next;
      },
      { replace: true },
    );
  };
  const applyKpi = (kind) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const key of [...next.keys()])
          if (key.startsWith("audit_") && key !== "audit_limit")
            next.delete(key);
        next.set("audit_kpi", kind);
        next.set("audit_from", today());
        next.set("audit_to", today());
        return next;
      },
      { replace: true },
    );
  const exportFile = async (format) => {
    setBusy(true);
    try {
      const report = await api(prefix + "/export", { format, filters });
      if (format === "csv") {
        const url = URL.createObjectURL(
            new Blob([report.csv], { type: "text/csv;charset=utf-8" }),
          ),
          a = document.createElement("a");
        a.href = url;
        a.download = `auditoria-${report.meta.reportId}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        const { jsPDF } = await import("jspdf"),
          { default: autoTable } = await import("jspdf-autotable"),
          pdf = new jsPDF({ orientation: "landscape" });
        pdf.setFontSize(14);
        pdf.text("VigilaTeh · Auditoría", 14, 14);
        pdf.setFontSize(8);
        pdf.text(`Reporte ${report.meta.reportId} · ${report.meta.at}`, 14, 21);
        pdf.text(
          `Exportado por ${report.meta.exportedBy} · Total ${report.meta.total}`,
          14,
          26,
        );
        autoTable(pdf, {
          startY: 32,
          head: [
            [
              "Fecha",
              "Acción",
              "Entidad",
              "Empresa",
              "Ejecutor",
              "Resultado",
              "Severidad",
            ],
          ],
          body: report.items.map((e) => [
            date(e.occurred_at),
            e.action_label,
            e.entity_label || e.entity_id,
            e.tenant_name || "—",
            e.actor_name,
            results[e.result],
            severity[e.severity],
          ]),
          styles: { fontSize: 7 },
          didDrawPage: () => {
            pdf.setTextColor(225);
            pdf.setFontSize(40);
            pdf.text("VIGILATEH · AUDITORÍA", 80, 140, { angle: 25 });
            pdf.setTextColor(0);
            pdf.setFontSize(6);
            pdf.text(report.meta.sha256, 14, 205);
          },
        });
        pdf.save(`auditoria-${report.meta.reportId}.pdf`);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const e = detail?.event,
    fields = auditDiff(e?.before, e?.after);
  const select = (key, label, choices) => (
    <TextField
      key={key}
      select
      label={label}
      value={filters[key]}
      onChange={(ev) => change(key, ev.target.value)}
    >
      <MenuItem value="">Todas</MenuItem>
      {Object.entries(choices).map(([k, v]) => (
        <MenuItem key={k} value={k}>
          {v}
        </MenuItem>
      ))}
    </TextField>
  );
  return (
    <Stack
      spacing={2}
      sx={{
        bgcolor: "#F4F6F9",
        p: { xs: 1.5, md: 2 },
        pr: { xs: 1.5, md: e ? "350px" : 2 },
        "&& .MuiPaper-root": {
          borderRadius: 1,
          boxShadow: "0 2px 6px rgba(10,25,47,.08)",
        },
        "&& .MuiTableHead-root .MuiTableCell-root": {
          bgcolor: "#EEF1F5",
          fontWeight: 600,
        },
        "& .MuiTableCell-root": { py: 1, px: 1.25 },
        "& .MuiInputBase-root": { fontSize: 13 },
      }}
    >
      <Box>
        <Typography
          variant="h5"
          sx={{ fontWeight: 700, fontSize: { xs: 20, md: 24 } }}
        >
          Auditoría del Sistema{isSuperAdmin ? " (Súper Admin)" : ""}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Registro inmutable (append-only) de seguridad, accesos, finanzas y
          flotas. Verificación de integridad SHA-256 activa.
        </Typography>
      </Box>
      {error && <Alert severity="error">{error}</Alert>}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "repeat(2,minmax(0,1fr))",
            md: "repeat(4,minmax(0,1fr))",
          },
          gap: 1,
        }}
      >
        {[
          ["today", "Eventos de hoy", () => applyKpi("today")],
          ["fleet", "Cambios de flota hoy", () => applyKpi("fleet")],
        ].map(([key, label, click]) => (
          <Button
            key={key}
            variant="outlined"
            onClick={click}
            sx={{
              display: "block",
              textAlign: "left",
              p: 1.5,
              bgcolor: "#F5F8FC",
              color: "text.primary",
              borderColor: "divider",
            }}
          >
            <Typography
              component="span"
              variant="caption"
              sx={{ display: "block", color: "text.secondary" }}
            >
              {label}
            </Typography>
            <Typography
              component="span"
              variant="h4"
              sx={{ display: "block", mt: 0.5 }}
            >
              {data.kpis[key] ?? "—"}
            </Typography>
            {key === "today" && (
              <Typography component="span" variant="caption">
                {Number(data.kpis.previous) > 0 &&
                Number.isFinite(data.kpis.today)
                  ? `${(((data.kpis.today - data.kpis.previous) / data.kpis.previous) * 100).toFixed(1)}% vs ayer`
                  : "— vs ayer"}
              </Typography>
            )}
          </Button>
        ))}
        <Paper variant="outlined" sx={{ p: 1.5, bgcolor: "#F5F8FC" }}>
          <Typography variant="caption" color="text.secondary">
            Críticos / Fallidos / Suspensiones
          </Typography>
          <Stack spacing={0.5} sx={{ mt: 0.5 }}>
            <Button
              size="small"
              color="error"
              sx={{ justifyContent: "space-between" }}
              onClick={() => applyKpi("critical")}
            >
              Críticos <strong>{data.kpis.critical ?? "—"}</strong>
            </Button>
            <Button
              size="small"
              color="warning"
              sx={{ justifyContent: "space-between" }}
              onClick={() => applyKpi("failed")}
            >
              Fallidos <strong>{data.kpis.failed ?? "—"}</strong>
            </Button>
            <Button
              size="small"
              sx={{ justifyContent: "space-between" }}
              onClick={() => applyKpi("suspensions")}
            >
              Suspensiones <strong>{data.kpis.suspensions ?? "—"}</strong>
            </Button>
          </Stack>
        </Paper>
        <Paper variant="outlined" sx={{ p: 1.5, bgcolor: "#F5F8FC" }}>
          <Typography variant="caption" color="text.secondary">
            Integridad BD
          </Typography>
          <Box sx={{ my: 1 }}>
            <Chip
              size="small"
              color={
                data.kpis.integrity?.broken > 0
                  ? "error"
                  : data.kpis.integrity?.broken === 0 &&
                      data.kpis.integrity?.total > 0
                    ? "success"
                    : "default"
              }
              label={
                data.kpis.integrity?.broken > 0
                  ? "SHA-256 · Alerta"
                  : data.kpis.integrity?.broken === 0 &&
                      data.kpis.integrity?.total > 0
                    ? "SHA-256 · Validada"
                    : data.kpis.integrity?.total === 0
                      ? "Sin registros"
                      : "—"
              }
            />
          </Box>
          <Typography component="div" variant="caption" color="text.secondary">
            {data.kpis.integrity
              ? `${data.kpis.integrity.total} registros · ${data.kpis.integrity.broken} fallos · ${data.kpis.integrity.scope === "global_chain" ? "Cadena global verificada" : "Registros de la empresa"}`
              : "Sin verificación disponible"}
          </Typography>
        </Paper>
      </Box>
      {mobile && (
        <Button
          variant="outlined"
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen((v) => !v)}
        >
          {filtersOpen ? "Ocultar filtros" : "Mostrar filtros"}
        </Button>
      )}
      <Collapse in={!mobile || filtersOpen}>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "repeat(5,minmax(0,1fr))" },
            gap: 1.5,
          }}
        >
          {isSuperAdmin &&
            select(
              "tenantId",
              "Empresa",
              Object.fromEntries(tenants.map((t) => [t.id, t.name])),
            )}
          {select("category", "Categoría", categories)}
          {select(
            "action",
            "Acción",
            Object.fromEntries(
              Object.entries(auditActions)
                .filter(
                  ([, v]) =>
                    !filters.category || v.category === filters.category,
                )
                .map(([k, v]) => [k, v.label]),
            ),
          )}
          <Autocomplete
            options={actors}
            getOptionLabel={(v) => `${v.name} · ${v.role}`}
            value={actors.find((a) => String(a.id) === filters.actorId) || null}
            onChange={(_, v) => change("actorId", v?.id || "")}
            renderInput={(props) => <TextField {...props} label="Ejecutor" />}
          />
          {select("result", "Resultado", results)}
          {select("severity", "Severidad", severity)}
          <TextField
            label="Entidad (IMEI, placa o ID)"
            value={filters.entity}
            onChange={(ev) => change("entity", ev.target.value)}
          />
          <TextField
            label="Buscar en auditoría"
            value={filters.search}
            onChange={(ev) => change("search", ev.target.value)}
          />
          {["from", "to"].map((k) => (
            <TextField
              key={k}
              type="date"
              label={k === "from" ? "Desde" : "Hasta"}
              value={filters[k]}
              onChange={(ev) => change(k, ev.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
            />
          ))}
        </Box>
      </Collapse>
      <Stack direction="row" gap={1} sx={{ flexWrap: "wrap" }}>
        {filters.kpi && (
          <Chip
            label={
              {
                today: "Eventos de hoy",
                fleet: "Cambios de flota",
                critical: "Críticos",
                failed: "Fallidos",
                suspensions: "Suspensiones",
              }[filters.kpi]
            }
            onDelete={() => change("kpi", "")}
          />
        )}
        <Button onClick={() => preset(1)}>Hoy</Button>
        <Button onClick={() => preset(7)}>7 días</Button>
        <Button onClick={() => preset(30)}>30 días</Button>
        <Button
          onClick={() =>
            setParams(
              (prev) => {
                const next = new URLSearchParams(prev);
                for (const key of [...next.keys()])
                  if (key.startsWith("audit_")) next.delete(key);
                return next;
              },
              { replace: true },
            )
          }
        >
          Limpiar filtros
        </Button>
        <Button disabled={busy} onClick={() => exportFile("csv")}>
          Exportar CSV
        </Button>
        <Button disabled={busy} onClick={() => exportFile("pdf")}>
          Exportar PDF
        </Button>
        <TextField
          select
          size="small"
          label="Por página"
          value={limit}
          onChange={(ev) => change("limit", ev.target.value)}
        >
          {[25, 50, 100].map((n) => (
            <MenuItem key={n} value={n}>
              {n}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      <DataTable
        rowSx={(row) => ({
          bgcolor:
            {
              flota: "#FFF3DE",
              usuarios: "#FFF6CC",
              comandos: "#FCE3E7",
              finanzas: "#E0F2E9",
              acceso: "#E8F1FD",
              empresas: "#EAF0F8",
            }[row.category] || "background.paper",
        })}
        rows={data.items}
        total={data.total}
        page={page}
        pageSize={limit}
        onPageChange={(v) => change("page", v)}
        loading={loading}
        emptyTitle="Sin eventos coincidentes"
        columns={[
          {
            key: "occurred_at",
            label: "Fecha / hora",
            sortable: true,
            render: (r) => date(r.occurred_at || r.created_at),
          },
          {
            key: "action",
            label: "Acción",
            render: (r) => (
              <Chip
                size="small"
                label={r.action_label || r.action}
                sx={{ bgcolor: badgeColor(r), color: "white" }}
              />
            ),
          },
          {
            key: "entity",
            label: "Entidad",
            render: (r) => (
              <>
                <Typography variant="body2">
                  {r.entity_label ||
                    `${r.entity_type || "—"} #${r.entity_id || "—"}`}
                </Typography>
                <Typography
                  component="div"
                  variant="caption"
                  color="text.secondary"
                >
                  ID: {r.entity_id || "—"}
                </Typography>
                {r.source_tenant_id !== r.target_tenant_id && (
                  <Typography component="div" variant="caption">
                    {r.source_name || "Sin empresa"} →{" "}
                    {r.target_name || "Sin empresa"}
                  </Typography>
                )}
              </>
            ),
          },
          {
            key: "movement",
            label: "Movimiento",
            render: (r) =>
              r.source_tenant_id !== r.target_tenant_id
                ? `${r.source_name || "Sin empresa"} → ${r.target_name || "Sin empresa"}`
                : "—",
          },
          { key: "tenant_name", label: "Empresa" },
          {
            key: "actor",
            label: "Ejecutor",
            render: (r) => (
              <>
                <Typography variant="body2">{r.actor_name}</Typography>
                <Typography variant="caption">{r.actor_role}</Typography>
              </>
            ),
          },
          {
            key: "result",
            label: "Resultado",
            render: (r) => (
              <Chip
                size="small"
                label={results[r.result]}
                color={
                  r.result === "exito"
                    ? "success"
                    : r.result === "denegado"
                      ? "warning"
                      : "error"
                }
              />
            ),
          },
          {
            key: "severity",
            label: "Severidad",
            render: (r) => (
              <Chip
                size="small"
                label={severity[r.severity]}
                color={
                  r.severity === "critico"
                    ? "error"
                    : r.severity === "aviso"
                      ? "warning"
                      : "default"
                }
              />
            ),
          },
          {
            key: "detail",
            label: "Detalle",
            render: (r) => (
              <IconButton
                aria-label="Ver detalle del evento"
                onClick={() => open(r.id)}
              >
                <VisibilityOutlined />
              </IconButton>
            ),
          },
        ]}
      />
      <Drawer
        open={Boolean(e)}
        variant={mobile ? "temporary" : "persistent"}
        onClose={() => setDetail(null)}
        anchor={mobile ? "bottom" : "right"}
        slotProps={{
          paper: {
            sx: {
              width: mobile ? "100%" : 330,
              maxWidth: "100%",
              maxHeight: mobile ? "90dvh" : "100dvh",
              p: 2,
              boxSizing: "border-box",
            },
          },
        }}
      >
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          sx={{
            position: "sticky",
            top: 0,
            bgcolor: "background.paper",
            zIndex: 1,
            pb: 2,
          }}
        >
          <Typography variant="h6">Inspección de Evento</Typography>
          <Button onClick={() => setDetail(null)}>Cerrar</Button>
        </Stack>
        {e && (
          <Stack spacing={2}>
            <Stack direction="row" gap={1} sx={{ flexWrap: "wrap" }}>
              <Typography sx={{ overflowWrap: "anywhere" }}>
                ID: {e.id}
              </Typography>
              <Button
                onClick={() =>
                  navigator.clipboard
                    .writeText(e.id)
                    .catch(() => setError("No se pudo copiar"))
                }
              >
                Copiar ID
              </Button>
            </Stack>
            <Typography variant="subtitle2">Contexto Técnico</Typography>
            <Typography>
              UTC:{" "}
              {dateValue(e.occurred_at || e.created_at)?.toISOString() ||
                "Fecha no disponible"}{" "}
              · Local: {date(e.occurred_at)}
            </Typography>
            <Typography>
              {e.actor_name} · {e.actor_role} · {e.actor_type}
            </Typography>
            <Typography sx={{ overflowWrap: "anywhere" }}>
              IP: {e.ip || "—"} · Sesión: {e.session_id || "—"}
            </Typography>
            <Typography sx={{ overflowWrap: "anywhere" }}>
              Navegador: {e.user_agent || "—"}
            </Typography>
            <Alert severity={e.integrity_ok ? "success" : "error"}>
              Integrity Check · Firma Hash:{" "}
              {e.integrity_ok ? "Validada" : "No validada"}
            </Alert>
            <Typography>
              Motivo: {e.reason || "—"} · Resultado: {results[e.result]} ·
              Error: {e.error_message || "—"}
            </Typography>
            <Typography variant="subtitle2">
              Valores Modificados (Antes → Después)
            </Typography>
            <Box sx={{ overflowX: "auto" }}>
              <Table size="small">
                <TableBody>
                  <TableRow>
                    <TableCell>Campo</TableCell>
                    <TableCell>Antes</TableCell>
                    <TableCell>Después</TableCell>
                  </TableRow>
                  {fields.map((row) => (
                    <TableRow
                      key={row.field}
                      sx={row.changed ? { bgcolor: "action.hover" } : undefined}
                    >
                      <TableCell>{row.field}</TableCell>
                      <TableCell
                        sx={{ overflowWrap: "anywhere", maxWidth: 260 }}
                      >
                        {JSON.stringify(row.before)}
                      </TableCell>
                      <TableCell
                        sx={{ overflowWrap: "anywhere", maxWidth: 260 }}
                      >
                        {JSON.stringify(row.after)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
            <Button
              onClick={() => {
                setParams(
                  (prev) => {
                    const next = new URLSearchParams(prev);
                    next.set("audit_entity", e.entity_id || "");
                    next.set("audit_entityType", e.entity_type || "");
                    next.delete("audit_page");
                    return next;
                  },
                  { replace: true },
                );
                setDetail(null);
              }}
            >
              Ver historial de esta entidad
            </Button>
            <Typography variant="h6">Eventos relacionados</Typography>
            {detail.related.map((r) => (
              <Button
                key={r.id}
                onClick={() => open(r.id)}
                sx={{ justifyContent: "flex-start", textAlign: "left" }}
              >
                {date(r.occurred_at)} · {r.action_label}
              </Button>
            ))}
          </Stack>
        )}
      </Drawer>
    </Stack>
  );
}
