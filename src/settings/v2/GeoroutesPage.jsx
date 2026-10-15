import { lineMeasure } from "../../../deploy/crm-api/georoute-geometry.js";
import { useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import {
  Alert,
  Box,
  Paper,
  Tabs,
  Tab,
  Button,
  Checkbox,
  Chip,
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  Tooltip,
} from "@mui/material";
import SectionLayout from "../../common/components/v2/SectionLayout";
import ManagementPanel from "../../common/components/v2/ManagementPanel";
import DataTable from "../../common/components/v2/DataTable";
import Modal from "../../common/components/v2/Modal";
import WizardStepper from "../../common/components/v2/WizardStepper";
import SettingsMenu from "../components/SettingsMenu";
import { useToast } from "../../common/components/v2/Toast";
import useCurrentRole from "../../common/auth/useCurrentRole";
import { api } from "./api";
import GeorouteAddress from "./GeorouteAddress";
import GeorouteMap from "./GeorouteMap";
const labels = {
  waiting: "Esperando inicio",
  on_route: "En ruta",
  started: "Inicio",
  deviated: "Desviado",
  checkpoint_hit: "Control visitado",
  checkpoint_missed: "Control omitido",
  arrived: "Llegó",
  late: "Tarde",
  timeout: "Fuera de horario",
  resumed: "Regresó a ruta",
  unassigned: "Sin asignación",
};
const steps = [
  "Origen y destino",
  "Recorrido",
  "Duración y tolerancia",
  "Horario",
  "Vehículos",
];
const blank = (tenantId) => ({
  tenantId,
  name: "",
  origin: { lat: "", lng: "", label: "" },
  destination: { lat: "", lng: "", label: "" },
  waypoints: [],
  expectedDurationMin: null,
  toleranceMin: 30,
  deviationRadiusM: 200,
  schedule: { days: [1, 2, 3, 4, 5], startTime: "08:00", endTime: "18:00" },
  deviceIds: [],
});
const draft = (r, ids) => ({
  tenantId: r.tenant_id,
  name: r.name,
  origin: {
    lat: Number(r.origin_lat),
    lng: Number(r.origin_lng),
    label: r.origin_label || "",
    geofenceId: r.origin_geofence_id,
  },
  destination: {
    lat: Number(r.destination_lat),
    lng: Number(r.destination_lng),
    label: r.destination_label || "",
    geofenceId: r.dest_geofence_id,
  },
  waypoints: r.waypoints,
  expectedDurationMin: r.expected_duration_min,
  toleranceMin: r.tolerance_min,
  deviationRadiusM: r.deviation_radius_m,
  schedule: r.schedule,
  deviceIds: ids,
});
const validPoint = (p) =>
  typeof p?.lat === "number" &&
  typeof p?.lng === "number" &&
  Math.abs(p.lat) <= 90 &&
  Math.abs(p.lng) <= 180;
export default function GeoroutesPage() {
  const { isSuperAdmin, role } = useCurrentRole(),
    user = useSelector((s) => s.session.user),
    toast = useToast();
  const [rows, setRows] = useState([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [editor, setEditor] = useState(null),
    [form, setForm] = useState(() => blank(user.attributes?.tenant_id)),
    [step, setStep] = useState(0),
    [busy, setBusy] = useState(false),
    [preview, setPreview] = useState(null),
    [previewing, setPreviewing] = useState(false),
    [previewError, setPreviewError] = useState(""),
    [previewTick, setPreviewTick] = useState(0),
    [adding, setAdding] = useState(false),
    [options, setOptions] = useState({ tenants: [], devices: [] }),
    [detail, setDetail] = useState(null),
    [deleting, setDeleting] = useState(null),
    [showInactive, setShowInactive] = useState(false),
    [routeSearch, setRouteSearch] = useState(""),
    [tenantFilter, setTenantFilter] = useState(""),
    [routeTab, setRouteTab] = useState(0),
    [detailTab, setDetailTab] = useState(0);
  const [geofences, setGeofences] = useState([]),
    [picking, setPicking] = useState(null),
    [newWaypoint, setNewWaypoint] = useState({ lat: "", lng: "", label: "" }),
    [copy, setCopy] = useState(null),
    [copyOptions, setCopyOptions] = useState({ tenants: [], clients: [] }),
    [copyWarnings, setCopyWarnings] = useState([]);
  useEffect(() => {
    if (!editor || !form.tenantId) return;
    let active = true;
    api("/api/georoutes/geofences?tenantId=" + form.tenantId)
      .then((v) => {
        if (active) setGeofences(v.items);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [editor, form.tenantId]);
  const chooseOnMap = (point) => {
    if (picking === "waypoint") setNewWaypoint(point);
    else setForm((current) => ({ ...current, [picking]: point }));
    setPicking(null);
  };
  const openCopy = async (route) => {
    try {
      const opts = await api("/api/georoutes/copy-options");
      setCopyOptions(opts);
      setCopy({
        sourceId: route.id,
        tenantId: route.tenant_id,
        clientId: "",
        name: route.name + " (copia)",
      });
    } catch (e) {
      setError(e.message);
    }
  };
  const saveCopy = async () => {
    setBusy(true);
    try {
      const result = await api("/api/georoutes/" + copy.sourceId + "/copy", {
        tenantId: Number(copy.tenantId),
        clientId: copy.clientId ? Number(copy.clientId) : null,
        name: copy.name,
      });
      setCopy(null);
      setCopyWarnings(result.warnings);
      setShowInactive(true);
      await refresh();
      await show(result.route.id);
      toast("Copia creada inactiva, sin vehículos.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const refresh = useCallback(async () => {
    try {
      setRows((await api("/api/georoutes")).items);
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const show = useCallback(async (id) => {
    try {
      setDetail(await api("/api/georoutes/" + id));
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    if (!detail?.route.id || editor || busy) return;
    const timer = setInterval(() => {
      void show(detail.route.id);
    }, 30000);
    return () => clearInterval(timer);
  }, [detail?.route.id, editor, busy, show]);
  const open = async (row) => {
    setBusy(true);
    setError("");
    try {
      const [opts, devices] =
        role === "MANAGER"
          ? await api("/api/georoutes/options").then((v) => [
              v,
              { items: v.devices },
            ])
          : await Promise.all([
              api("/api/admin/devices/options"),
              api(isSuperAdmin ? "/api/super/devices" : "/api/admin/devices"),
            ]);
      setOptions({ tenants: opts.tenants, devices: devices.items });
      if (row) {
        const current = await api("/api/georoutes/" + row.id);
        setForm(
          draft(
            current.route,
            current.devices.map((d) => d.id),
          ),
        );
      } else setForm(blank(opts.tenantId || opts.tenants[0]?.id));
      setPreview(null);
      setPreviewError("");
      setAdding(false);
      setStep(0);
      setPicking(null);
      setNewWaypoint({ lat: "", lng: "", label: "" });
      setEditor(row || { new: true });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (!editor || !validPoint(form.origin) || !validPoint(form.destination))
      return;
    let live = true;
    setPreviewing(true);
    const timer = setTimeout(async () => {
      try {
        const result = await api("/api/georoutes/preview", {
          tenantId: form.tenantId,
          origin: form.origin,
          destination: form.destination,
          waypoints: form.waypoints,
        });
        if (live) {
          setPreview(result);
          setPreviewError("");
        }
      } catch (e) {
        if (live) {
          setPreview(null);
          setPreviewError(e.message);
        }
      } finally {
        if (live) setPreviewing(false);
      }
    }, 500);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [
    editor,
    form.tenantId,
    form.origin,
    form.destination,
    form.waypoints,
    previewTick,
  ]);
  const save = async () => {
    setBusy(true);
    setPreviewError("");
    try {
      const row = await api(
        "/api/georoutes" + (editor.id ? "/" + editor.id : ""),
        form,
        editor.id ? "PATCH" : "POST",
      );
      setEditor(null);
      toast("Georuta guardada.");
      await refresh();
      await show(row.id);
    } catch (e) {
      setPreviewError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const recalculate = async (waypoints) => {
    const previous = detail;
    setDetail({ ...detail, route: { ...detail.route, waypoints } });
    setAdding(false);
    setBusy(true);
    try {
      const route = await api(`/api/georoutes/${detail.route.id}/recalculate`, {
        waypoints,
      });
      setDetail({ ...previous, route });
      toast("Recorrido recalculado.");
      await refresh();
    } catch (e) {
      setDetail({
        ...previous,
        route: { ...previous.route, waypoints: [...previous.route.waypoints] },
      });
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const allowed =
    step === 0
      ? Boolean(
          form.name.trim() &&
          form.tenantId &&
          validPoint(form.origin) &&
          validPoint(form.destination),
        )
      : step === 1
        ? Boolean(preview && !previewing)
        : step === 2
          ? Boolean(
              (form.expectedDurationMin == null ||
                form.expectedDurationMin >= 1) &&
              form.toleranceMin >= 0 &&
              form.deviationRadiusM >= 10,
            )
          : step === 3
            ? Boolean(
                !form.schedule ||
                (form.schedule.days.length &&
                  form.schedule.startTime !== form.schedule.endTime),
              )
            : true;
  const selectedDevices = options.devices.filter(
    (d) =>
      Number(d.attributes?.tenant_id || d.metadata?.tenant_id) ===
      Number(form.tenantId),
  );
  return (
    <SectionLayout title="Ajustes" menu={<SettingsMenu />} compactNavigation>
      <ManagementPanel
        sx={{
          bgcolor: "#F4F6F9",
          pt: 1.5,
          "&& .MuiPaper-root": {
            borderRadius: 1,
            boxShadow: "0 2px 6px rgba(10,25,47,.08)",
          },
          "&& .MuiTableHead-root .MuiTableCell-root": {
            bgcolor: "#EEF1F5",
            fontWeight: 600,
          },
          "&& .MuiTableCell-root": { px: 1, py: 0.75 },
          "& > :not(.MuiToolbar-root):not(.MuiDivider-root)": { mx: 1.5 },
        }}
      >
        <Stack
          direction={{ xs: "column", sm: "row" }}
          alignItems={{ sm: "center" }}
          gap={1}
        >
          <Typography component="h1" variant="h6">
            Georutas
          </Typography>
          <Tabs
            value={routeTab}
            onChange={(_e, v) => setRouteTab(v)}
            variant="scrollable"
            allowScrollButtonsMobile
            aria-label="Estado de georutas"
            sx={{
              minHeight: 36,
              "& .MuiTab-root": {
                minHeight: 30,
                minWidth: 0,
                px: 1.25,
                py: 0.5,
                mr: 1,
                borderRadius: 1,
                textTransform: "none",
                fontSize: 12,
              },
              "& .MuiTabs-indicator": { display: "none" },
            }}
          >
            <Tab
              sx={{ bgcolor: "#E0F2E9", color: "#256641" }}
              label={`Rutas Activas: ${loading ? "—" : rows.filter((r) => r.active).length}`}
            />
            <Tab
              sx={{ bgcolor: "#FFF3D4", color: "#896020" }}
              label={`En Tránsito: ${loading ? "—" : rows.reduce((n, r) => n + Number(r.in_transit_count || 0), 0)}`}
            />
            <Tab
              sx={{ bgcolor: "#FFF3D4", color: "#896020" }}
              label={`Alertas de Desviación: ${loading ? "—" : rows.reduce((n, r) => n + Number(r.deviation_count || 0), 0)}`}
            />
          </Tabs>
        </Stack>
        {error && <Alert severity="error">{error}</Alert>}
        {copyWarnings.length > 0 && (
          <Alert severity="warning" onClose={() => setCopyWarnings([])}>
            {copyWarnings.join(" ")}
          </Alert>
        )}
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "minmax(0,1fr)",
              md: "320px minmax(0,1fr)",
            },
            gap: 2,
            mt: 2,
          }}
        >
          <Stack
            component="aside"
            gap={1}
            sx={{
              minWidth: 0,
              p: 1.25,
              bgcolor: "white",
              border: "1px solid",
              borderColor: "divider",
              borderRadius: 1,
              alignSelf: "start",
            }}
          >
            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              gap={1}
              flexWrap="wrap"
            >
              <Typography
                fontWeight={600}
                sx={{ flex: "1 1 160px", minWidth: 0 }}
              >
                Gestión de Georutas
              </Typography>
              <Button
                size="small"
                variant="contained"
                disabled={busy}
                onClick={() => open()}
              >
                + Nueva georuta
              </Button>
            </Stack>
            <TextField
              size="small"
              label="Buscar georuta"
              value={routeSearch}
              onChange={(e) => setRouteSearch(e.target.value)}
            />
            {isSuperAdmin && (
              <TextField
                size="small"
                select
                label="Empresa"
                value={tenantFilter}
                onChange={(e) => setTenantFilter(e.target.value)}
              >
                <MenuItem value="">Todas las empresas</MenuItem>
                {[
                  ...new Map(
                    rows.map((r) => [r.tenant_id, r.tenant_name]),
                  ).entries(),
                ].map(([id, name]) => (
                  <MenuItem key={id} value={String(id)}>
                    {name}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={showInactive}
                  onChange={(e) => setShowInactive(e.target.checked)}
                />
              }
              label="Mostrar inactivas"
            />
            <Stack
              gap={1}
              sx={{
                maxHeight: { xs: 240, lg: "calc(100dvh - 330px)" },
                overflowY: "auto",
                pr: 0.5,
              }}
            >
              {loading && <Typography>Cargando georutas…</Typography>}
              {rows
                .filter(
                  (r) =>
                    (showInactive || r.active) &&
                    (!tenantFilter || String(r.tenant_id) === tenantFilter) &&
                    r.name.toLowerCase().includes(routeSearch.toLowerCase()) &&
                    (routeTab === 0 ||
                      (routeTab === 1 && Number(r.in_transit_count) > 0) ||
                      (routeTab === 2 && Number(r.deviation_count) > 0)),
                )
                .map((r) => (
                  <Paper
                    key={r.id}
                    variant="outlined"
                    sx={{
                      p: 1.5,
                      borderColor:
                        detail?.route.id === r.id ? "primary.main" : "divider",
                      bgcolor:
                        detail?.route.id === r.id
                          ? "#F0F7FF"
                          : "background.paper",
                    }}
                  >
                    <Stack
                      direction="row"
                      alignItems="center"
                      justifyContent="space-between"
                      gap={1}
                    >
                      <Typography
                        fontWeight={600}
                        sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}
                      >
                        {r.name}
                      </Typography>
                      <Chip
                        size="small"
                        color={r.active ? "success" : "default"}
                        label={r.active ? "Activa" : "Inactiva"}
                        sx={{ flexShrink: 0, alignSelf: "flex-start" }}
                      />
                    </Stack>
                    <Typography variant="caption" color="text.secondary">
                      {r.tenant_name}
                    </Typography>
                    <Tooltip
                      title={`${r.origin_lat}, ${r.origin_lng} → ${r.destination_lat}, ${r.destination_lng}`}
                    >
                      <Typography
                        variant="body2"
                        sx={{ mt: 1, overflowWrap: "anywhere" }}
                      >
                        {r.origin_label || "Origen sin etiqueta"} →{" "}
                        {r.destination_label || "Destino sin etiqueta"}
                      </Typography>
                    </Tooltip>
                    <Typography variant="caption">
                      {r.device_count ?? "—"} vehículos ·{" "}
                      {r.last_event
                        ? labels[r.last_event.type] || r.last_event.type
                        : "—"}
                      {r.last_event?.at &&
                        ` · ${new Date(r.last_event.at).toLocaleString("es-MX", { timeZone: "America/Mexico_City" })}`}
                    </Typography>
                    <Stack direction="row" flexWrap="wrap" gap={0.5}>
                      <Button
                        onClick={() => show(r.id)}
                        aria-label={`Ver ${r.name}`}
                      >
                        Ver
                      </Button>
                      <Button
                        disabled={!r.active || busy}
                        onClick={() => open(r)}
                      >
                        Editar
                      </Button>
                      {role !== "MANAGER" && (
                        <Button
                          onClick={() => openCopy(r)}
                          aria-label={"Copiar a… " + r.name}
                        >
                          Copiar a…
                        </Button>
                      )}
                      <Button
                        color="error"
                        disabled={!r.active || busy}
                        onClick={() => setDeleting(r)}
                      >
                        Desactivar
                      </Button>
                    </Stack>
                  </Paper>
                ))}
              {!loading && !rows.length && (
                <Typography>
                  No hay georutas. Crea la primera para comenzar.
                </Typography>
              )}
            </Stack>
            <Typography variant="caption" color="text.secondary">
              Alertas de desviación de los últimos 7 días.
            </Typography>
          </Stack>
          <Box sx={{ minWidth: 0 }}>
            {!detail && (
              <Paper variant="outlined" sx={{ p: 3 }}>
                <Typography variant="h6">Detalle de Ruta</Typography>
                <Typography color="text.secondary">
                  Selecciona una georuta de la lista.
                </Typography>
              </Paper>
            )}
            {!editor && detail && (
              <Stack
                gap={1}
                sx={{
                  p: 1.25,
                  bgcolor: "white",
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: 1,
                }}
              >
                <Stack
                  direction={{ xs: "column", sm: "row" }}
                  gap={1}
                  alignItems={{ sm: "center" }}
                  justifyContent="space-between"
                  flexWrap="wrap"
                >
                  <Typography
                    variant="h6"
                    sx={{
                      flex: "1 1 220px",
                      minWidth: 0,
                      overflowWrap: "anywhere",
                    }}
                  >
                    Detalle de Ruta: {detail.route.name}
                  </Typography>
                  <Button
                    variant="outlined"
                    disabled={!detail.route.active || busy}
                    onClick={() => open(detail.route)}
                  >
                    Editar Georuta
                  </Button>
                  {role !== "MANAGER" && (
                    <Button onClick={() => openCopy(detail.route)}>
                      Copiar a…
                    </Button>
                  )}
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  {(
                    lineMeasure(detail.route.route_geometry.coordinates).total /
                    1000
                  ).toLocaleString("es-MX", { maximumFractionDigits: 1 })}{" "}
                  km · Tolerancia {detail.route.tolerance_min} min ·{" "}
                  {detail.route.waypoints.length} waypoints · Radio{" "}
                  {detail.route.deviation_radius_m} m
                </Typography>
                <GeorouteMap
                  compact
                  geometry={detail.route.route_geometry}
                  checkpoints={detail.route.checkpoints}
                  waypoints={detail.route.waypoints}
                  origin={{
                    lat: Number(detail.route.origin_lat),
                    lng: Number(detail.route.origin_lng),
                  }}
                  destination={{
                    lat: Number(detail.route.destination_lat),
                    lng: Number(detail.route.destination_lng),
                  }}
                  adding={adding}
                  onToggleAdding={() => setAdding((v) => !v)}
                  onChange={
                    detail.route.active && !busy ? recalculate : undefined
                  }
                />
                <Tabs
                  value={detailTab}
                  onChange={(_e, v) => setDetailTab(v)}
                  variant="scrollable"
                  aria-label="Detalle de georuta"
                >
                  <Tab label="Historial de los últimos 7 días" />
                  <Tab label={`Vehículos (${detail.devices.length})`} />
                </Tabs>
                {detailTab === 1 && (
                  <Box>
                    {" "}
                    <DataTable
                      rows={detail.devices}
                      columns={[
                        { key: "name", label: "Vehículo" },
                        {
                          key: "state",
                          label: "Estado",
                          render: (d) => labels[d.route_state?.status] || "—",
                        },
                        {
                          key: "signal",
                          label: "Datos",
                          render: (d) =>
                            d.route_state?.dataStatus === "stale"
                              ? "Sin posición actual"
                              : "—",
                        },
                      ]}
                    />
                  </Box>
                )}
                <Box hidden={detailTab !== 0}>
                  <DataTable
                    rows={detail.events}
                    emptyTitle="Sin eventos en los últimos 7 días"
                    emptySubtitle=""
                    rowSx={(e) => ({
                      bgcolor:
                        e.event_type === "late"
                          ? "#FFF2DB"
                          : "background.paper",
                    })}
                    columns={[
                      {
                        key: "occurred_at",
                        label: "Fecha / hora",
                        render: (e) =>
                          new Date(e.occurred_at).toLocaleString("es-MX"),
                      },
                      {
                        key: "event_type",
                        label: "Evento",
                        render: (e) => (
                          <Chip
                            size="small"
                            label={labels[e.event_type] || e.event_type}
                            color={
                              [
                                "deviated",
                                "timeout",
                                "checkpoint_missed",
                              ].includes(e.event_type)
                                ? "error"
                                : e.event_type === "late"
                                  ? "warning"
                                  : e.event_type === "arrived"
                                    ? "success"
                                    : e.event_type === "checkpoint_hit"
                                      ? "default"
                                      : "info"
                            }
                          />
                        ),
                      },
                      {
                        key: "device",
                        label: "Vehículo",
                        render: (e) =>
                          e.metadata?.deviceName || "Dispositivo retirado",
                      },
                      {
                        key: "metadata",
                        label: "Detalle",
                        render: (e) =>
                          e.metadata?.label ||
                          e.metadata?.reason ||
                          (e.metadata?.distanceM != null
                            ? `${e.metadata.distanceM} m de la ruta`
                            : "—"),
                      },
                    ]}
                  />
                  <Typography variant="caption">
                    {detail.events.length} de{" "}
                    {detail.historyTotal ?? detail.events.length} eventos en los
                    últimos 7 días.
                  </Typography>
                  {detail.events.length < (detail.historyTotal || 0) && (
                    <Button
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          const result = await api(
                            `/api/georoutes/${detail.route.id}/events?offset=${detail.events.length}&limit=100`,
                          );
                          setDetail((current) => ({
                            ...current,
                            events: [...current.events, ...result.items],
                          }));
                        } catch (e) {
                          setError(e.message);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      Cargar más eventos
                    </Button>
                  )}
                </Box>
              </Stack>
            )}
          </Box>
        </Box>
        <Modal
          open={Boolean(editor)}
          onClose={() => {
            if (!busy) setEditor(null);
          }}
          title={editor?.id ? "Editar georuta" : "Nueva georuta"}
          size="lg"
          actions={
            <>
              <Button disabled={busy} onClick={() => setEditor(null)}>
                Cancelar
              </Button>
              {step > 0 && (
                <Button disabled={busy} onClick={() => setStep((s) => s - 1)}>
                  Atrás
                </Button>
              )}
              <Button
                variant="contained"
                disabled={busy || !allowed}
                onClick={() => (step === 4 ? save() : setStep((s) => s + 1))}
              >
                {step === 4 ? "Guardar georuta" : "Siguiente"}
              </Button>
            </>
          }
        >
          <WizardStepper activeStep={step} steps={steps} />
          <Stack gap={2}>
            {previewError && <Alert severity="error">{previewError}</Alert>}
            {step === 0 && (
              <>
                {isSuperAdmin && (
                  <TextField
                    select
                    label="Empresa"
                    value={form.tenantId || ""}
                    disabled={Boolean(editor?.id)}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        tenantId: Number(e.target.value),
                        deviceIds: [],
                      })
                    }
                  >
                    {options.tenants.map((t) => (
                      <MenuItem key={t.id} value={t.id}>
                        {t.name}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
                <TextField
                  label="Nombre de la georuta"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
                <GeorouteAddress
                  label="Origen"
                  geofences={geofences}
                  onPick={() => setPicking("origin")}
                  value={form.origin}
                  onChange={(origin) =>
                    setForm((current) => ({ ...current, origin }))
                  }
                />
                <GeorouteAddress
                  label="Destino"
                  geofences={geofences}
                  onPick={() => setPicking("destination")}
                  value={form.destination}
                  onChange={(destination) =>
                    setForm((current) => ({ ...current, destination }))
                  }
                />
              </>
            )}
            {step === 0 && picking && (
              <>
                <Typography>
                  Haz clic en el mapa para elegir{" "}
                  {picking === "origin" ? "el origen" : "el destino"}.
                </Typography>
                <GeorouteMap
                  geometry={preview?.routeGeometry}
                  checkpoints={[]}
                  waypoints={[]}
                  origin={form.origin}
                  destination={form.destination}
                  picking={picking}
                  onPick={chooseOnMap}
                />
              </>
            )}
            {step === 1 && (
              <>
                <GeorouteMap
                  geometry={preview?.routeGeometry}
                  checkpoints={preview?.checkpoints || []}
                  waypoints={form.waypoints}
                  origin={form.origin}
                  destination={form.destination}
                  picking={picking}
                  onPick={chooseOnMap}
                  adding={adding}
                  onToggleAdding={() => setAdding((v) => !v)}
                  onChange={(waypoints) => {
                    setAdding(false);
                    setForm((current) => ({ ...current, waypoints }));
                  }}
                  onEndpoint={(kind, point) =>
                    setForm((current) => ({ ...current, [kind]: point }))
                  }
                />
                <Button
                  disabled={previewing}
                  onClick={() => setPreviewTick((v) => v + 1)}
                >
                  {previewing ? "Calculando con OSRM…" : "Recalcular ruta"}
                </Button>
                {preview && (
                  <Typography>
                    {(preview.distanceM / 1000).toFixed(1)} km ·{" "}
                    {Math.ceil(preview.durationSeconds / 60)} min estimados ·{" "}
                    {preview.checkpoints.length} controles
                  </Typography>
                )}
                <GeorouteAddress
                  label="Punto de paso"
                  value={newWaypoint}
                  onChange={setNewWaypoint}
                  geofences={geofences}
                  onPick={() => setPicking("waypoint")}
                />
                <Button
                  disabled={!validPoint(newWaypoint)}
                  onClick={() => {
                    setForm((current) => ({
                      ...current,
                      waypoints: [...current.waypoints, newWaypoint],
                    }));
                    setNewWaypoint({ lat: "", lng: "", label: "" });
                  }}
                >
                  Agregar punto de paso
                </Button>
                {form.waypoints.map((p, i) => (
                  <Stack key={i} direction="row" gap={1}>
                    <Typography sx={{ flex: 1 }}>
                      P{i + 1}: {p.lat.toFixed(5)}, {p.lng.toFixed(5)}
                    </Typography>
                    <Button
                      color="error"
                      onClick={() =>
                        setForm({
                          ...form,
                          waypoints: form.waypoints.filter((_p, j) => j !== i),
                        })
                      }
                    >
                      Eliminar punto {i + 1}
                    </Button>
                  </Stack>
                ))}
              </>
            )}
            {step === 2 && (
              <>
                {[
                  ["expectedDurationMin", "Duración esperada (min)"],
                  ["toleranceMin", "Tolerancia (min)"],
                  ["deviationRadiusM", "Radio de desvío (m)"],
                ].map(([key, label]) => (
                  <TextField
                    key={key}
                    label={label}
                    type="number"
                    value={form[key] ?? ""}
                    helperText={
                      key === "expectedDurationMin"
                        ? "Vacío: usar estimación de OSRM."
                        : ""
                    }
                    onChange={(e) =>
                      setForm({
                        ...form,
                        [key]:
                          e.target.value === "" && key === "expectedDurationMin"
                            ? null
                            : Number(e.target.value),
                      })
                    }
                  />
                ))}
              </>
            )}
            {step === 3 && (
              <>
                <FormControlLabel
                  control={
                    <Switch
                      checked={Boolean(form.schedule)}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          schedule: e.target.checked ? blank().schedule : null,
                        })
                      }
                    />
                  }
                  label="Usar horario"
                />
                <Typography variant="caption">
                  America/Mexico_City. Un viaje esperado por ventana diaria;
                  admite horarios que cruzan medianoche.
                </Typography>
                {form.schedule && (
                  <>
                    <ToggleButtonGroup
                      value={form.schedule.days}
                      onChange={(_e, days) =>
                        setForm({
                          ...form,
                          schedule: { ...form.schedule, days },
                        })
                      }
                      sx={{ flexWrap: "wrap" }}
                    >
                      {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map(
                        (d, i) => (
                          <ToggleButton key={d} value={i + 1}>
                            {d}
                          </ToggleButton>
                        ),
                      )}
                    </ToggleButtonGroup>
                    <TextField
                      label="Hora de inicio"
                      type="time"
                      value={form.schedule.startTime}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          schedule: {
                            ...form.schedule,
                            startTime: e.target.value,
                          },
                        })
                      }
                    />
                    <TextField
                      label="Hora de fin"
                      type="time"
                      value={form.schedule.endTime}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          schedule: {
                            ...form.schedule,
                            endTime: e.target.value,
                          },
                        })
                      }
                    />
                  </>
                )}
              </>
            )}
            {step === 4 && (
              <>
                <Typography>Vehículos de la empresa seleccionada</Typography>
                <Button
                  onClick={() =>
                    setForm({
                      ...form,
                      deviceIds: selectedDevices.map((d) => d.id),
                    })
                  }
                >
                  Seleccionar todos
                </Button>
                {selectedDevices.map((d) => (
                  <FormControlLabel
                    key={d.id}
                    label={d.name}
                    control={
                      <Checkbox
                        checked={form.deviceIds.includes(d.id)}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            deviceIds: e.target.checked
                              ? [...form.deviceIds, d.id]
                              : form.deviceIds.filter((id) => id !== d.id),
                          })
                        }
                      />
                    }
                  />
                ))}
                <Alert severity="info">
                  Alertas a usuarios con acceso al vehículo y notificaciones
                  habilitadas. Los desvíos avisan como máximo cada 10 minutos.
                </Alert>
              </>
            )}
          </Stack>
        </Modal>
        <Modal
          open={!!copy}
          onClose={() => !busy && setCopy(null)}
          title="Copiar georuta a…"
          actions={
            <Button
              disabled={busy || !copy?.name.trim()}
              variant="contained"
              onClick={saveCopy}
            >
              Crear copia inactiva
            </Button>
          }
        >
          {copy && (
            <Stack gap={2}>
              <TextField
                label="Empresa destino"
                select
                value={copy.tenantId}
                onChange={(e) =>
                  setCopy({
                    ...copy,
                    tenantId: Number(e.target.value),
                    clientId: "",
                  })
                }
              >
                {copyOptions.tenants.map((t) => (
                  <MenuItem key={t.id} value={t.id}>
                    {t.name}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                label="Cliente destino"
                select
                value={copy.clientId}
                onChange={(e) => setCopy({ ...copy, clientId: e.target.value })}
              >
                <MenuItem value="">Sin cliente asignado</MenuItem>
                {copyOptions.clients
                  .filter((c) => c.tenant_id === Number(copy.tenantId))
                  .map((c) => (
                    <MenuItem key={c.id} value={c.id}>
                      {c.name}
                    </MenuItem>
                  ))}
              </TextField>
              <TextField
                label="Nombre de la copia"
                value={copy.name}
                onChange={(e) => setCopy({ ...copy, name: e.target.value })}
              />
              <Typography>
                Se creará inactiva y sin vehículos. No enviará alertas.
              </Typography>
              {error && <Alert severity="error">{error}</Alert>}
            </Stack>
          )}
        </Modal>
        <Modal
          open={Boolean(deleting)}
          onClose={() => setDeleting(null)}
          title="Desactivar georuta"
          actions={
            <>
              <Button disabled={busy} onClick={() => setDeleting(null)}>
                Cancelar
              </Button>
              <Button
                color="error"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await api("/api/georoutes/" + deleting.id, {}, "DELETE");
                    setDeleting(null);
                    setDetail(null);
                    await refresh();
                  } catch (e) {
                    setError(e.message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Desactivar
              </Button>
            </>
          }
        >
          <Typography>
            Se detendrá el seguimiento de {deleting?.name}. Su historial se
            conserva.
          </Typography>
        </Modal>
      </ManagementPanel>
    </SectionLayout>
  );
}
