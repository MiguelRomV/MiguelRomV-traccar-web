import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useSelector } from "react-redux";
import dayjs from "dayjs";
import {
  Alert,
  Box,
  Button,
  Collapse,
  FormControl,
  IconButton,
  InputLabel,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Slider,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";
import PlayArrowOutlined from "@mui/icons-material/PlayArrowOutlined";
import PauseOutlined from "@mui/icons-material/PauseOutlined";
import StopOutlined from "@mui/icons-material/StopOutlined";
import RouteOutlined from "@mui/icons-material/RouteOutlined";
import SpeedOutlined from "@mui/icons-material/SpeedOutlined";
import TimerOutlined from "@mui/icons-material/TimerOutlined";
import LocalParkingOutlined from "@mui/icons-material/LocalParkingOutlined";
import TuneOutlined from "@mui/icons-material/TuneOutlined";
import ResponsiveModal from "../common/components/v2/ResponsiveModal";
import MapView from "../map/core/MapView";
import MapRoutePath from "../map/MapRoutePath";
import MapPositionMarkers from "../map/MapPositionMarkers";
import MapCamera from "../map/MapCamera";
import MapGeofence from "../map/MapGeofence";
import MapOverlay from "../map/overlay/MapOverlay";
import fetchOrThrow from "../common/util/fetchOrThrow";
import DataTable from "../common/components/v2/DataTable";
import { colors, radii, shadows } from "../common/theme/v2/tokens";
import {
  vehicleDataUrl,
  normalizeVehicleSize,
  normalizeVehicleColor,
} from "../map/core/vehicleIcons";
import ReplayTimeline from "./replay/ReplayTimeline";
import ReplayChart from "./replay/ReplayChart";
import ReplayMarkers from "./replay/ReplayMarkers";
import {
  buildReplayData,
  durationLabel,
  nearestIndex,
} from "./replay/replayData";

const cardStyle = {
  position: "absolute",
  zIndex: 3,
  bgcolor: "background.paper",
  borderRadius: `${radii.card}px`,
  boxShadow: shadows.md,
  border: "1px solid",
  borderColor: "divider",
  overflow: "hidden",
};
const emptyMetrics = { distance: 0, maximum: 0, movingSeconds: 0, stops: 0 };
const units = { speed: "Velocidad", altitude: "Altitud", ignition: "Ignición" };

export default function ReplayPage() {
  const theme = useTheme(),
    desktop = useMediaQuery(theme.breakpoints.up("md"));
  const [params, setParams] = useSearchParams(),
    devices = useSelector((s) => s.devices.items),
    selected = useSelector((s) => s.devices.selectedId);
  const [vehicleId, setVehicleId] = useState(
    Number(params.get("deviceId")) || selected || "",
  );
  const [period, setPeriod] = useState(params.get("from") ? "custom" : "today");
  const [customFrom, setCustomFrom] = useState(() =>
    dayjs(params.get("from") || undefined)
      .startOf(params.get("from") ? "minute" : "day")
      .format("YYYY-MM-DDTHH:mm"),
  );
  const [customTo, setCustomTo] = useState(() =>
    dayjs(params.get("to") || undefined).format("YYYY-MM-DDTHH:mm"),
  );
  const [positions, setPositions] = useState([]),
    [events, setEvents] = useState([]),
    [index, setIndex] = useState(0),
    [playing, setPlaying] = useState(false),
    [rate, setRate] = useState(1),
    [tab, setTab] = useState("chart"),
    [variable, setVariable] = useState("speed");
  const [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [extended, setExtended] = useState(false),
    [filtersOpen, setFiltersOpen] = useState(false),
    [eventFilter, setEventFilter] = useState("all"),
    [minimumSpeed, setMinimumSpeed] = useState(0),
    [version, setVersion] = useState(0);
  const timerRef = useRef();
  const deviceId = Number(params.get("deviceId")),
    from = params.get("from"),
    to = params.get("to");
  useEffect(() => {
    if (!deviceId || !from || !to) return;
    const start = Date.parse(from),
      end = Date.parse(to);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) {
      setError("Revisa las fechas del período");
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setPlaying(false);
    setPositions([]);
    setEvents([]);
    setIndex(0);
    (async () => {
      const allPositions = new Map(),
        allEvents = new Map();
      // Native Traccar queries remain compatible with historical ranges beyond 120 days.
      for (let cursor = start; cursor <= end;) {
        const until = Math.min(end, cursor + 31 * 86400000);
        const query = new URLSearchParams({
          deviceId,
          from: new Date(cursor).toISOString(),
          to: new Date(until).toISOString(),
        });
        const options = {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        };
        const responses = await Promise.all([
          fetchOrThrow(`/api/positions?${query}`, options),
          fetchOrThrow(`/api/reports/events?${query}`, options),
        ]);
        const [points, messages] = await Promise.all(
          responses.map((r) => r.json()),
        );
        for (const point of points) allPositions.set(point.id, point);
        for (const event of messages) allEvents.set(event.id, event);
        if (until === end) break;
        cursor = until;
      }
      if (!controller.signal.aborted) {
        setPositions(
          [...allPositions.values()].sort(
            (a, b) => Date.parse(a.fixTime) - Date.parse(b.fixTime),
          ),
        );
        setEvents([...allEvents.values()]);
      }
    })()
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [deviceId, from, to, version]);
  useEffect(() => {
    clearInterval(timerRef.current);
    if (playing && index < positions.length - 1)
      timerRef.current = setInterval(
        () => setIndex((i) => Math.min(i + 1, positions.length - 1)),
        500 / rate,
      );
    return () => clearInterval(timerRef.current);
  }, [index, playing, rate, positions.length]);
  useEffect(() => {
    if (index >= positions.length - 1) setPlaying(false);
  }, [index, positions.length]);
  const show = () => {
    const now = dayjs();
    let start, end;
    if (period === "today") {
      start = now.startOf("day");
      end = now.endOf("day");
    } else if (period === "yesterday") {
      start = now.subtract(1, "day").startOf("day");
      end = now.subtract(1, "day").endOf("day");
    } else if (period === "custom") {
      start = dayjs(customFrom);
      end = dayjs(customTo);
    } else {
      start = now.subtract(Number(period.replace("last", "")), "day");
      end = now;
    }
    if (
      !vehicleId ||
      !start.isValid() ||
      !end.isValid() ||
      end.isBefore(start)
    ) {
      setError("Selecciona un vehículo y un rango de fechas válido");
      return;
    }
    if (
      deviceId === Number(vehicleId) &&
      from === start.toISOString() &&
      to === end.toISOString()
    )
      setVersion((v) => v + 1);
    else
      setParams(
        {
          deviceId: String(vehicleId),
          from: start.toISOString(),
          to: end.toISOString(),
        },
        { replace: true },
      );
    setExtended(false);
    setFiltersOpen(false);
  };
  const data = useMemo(
    () => buildReplayData(positions, events),
    [positions, events],
  );
  const items = useMemo(
    () =>
      data.timeline.filter(
        (item) => eventFilter === "all" || item.kind === eventFilter,
      ),
    [data.timeline, eventFilter],
  );
  const metrics = data.metrics[index] || emptyMetrics,
    current = positions[index];
  const seek = (i) => {
    setIndex(i);
    setPlaying(false);
  };
  const rows = useMemo(
    () =>
      positions
        .map((p, i) => ({ ...p, routeIndex: i }))
        .filter((p) => p.speed * 1.852 >= minimumSpeed),
    [positions, minimumSpeed],
  );
  const rowIndex = rows.findIndex((row) => row.routeIndex >= index),
    page = Math.max(0, Math.floor(rowIndex / 20));
  const left = desktop ? `calc(${theme.dimensions.sideNavWidth} + 16px)` : 12;
  const mapPadding = useMemo(
    () =>
      desktop
        ? { top: 32, left: 352, right: 32, bottom: 365 }
        : { top: 80, left: 20, right: 20, bottom: 20 },
    [desktop],
  );
  const statCards = [
    {
      label: "Distancia total",
      value: `${metrics.distance.toFixed(2)} km`,
      Icon: RouteOutlined,
    },
    {
      label: "Velocidad Máx",
      value: `${metrics.maximum.toFixed(0)} km/h`,
      Icon: SpeedOutlined,
    },
    {
      label: "Tiempo en ruta",
      value: durationLabel(metrics.movingSeconds),
      Icon: TimerOutlined,
    },
    { label: "Detenciones", value: metrics.stops, Icon: LocalParkingOutlined },
  ];
  const playbackControls = (
    <Stack direction="row" sx={{ alignItems: "center" }}>
      <IconButton
        aria-label={playing ? "Pausar" : "Reproducir"}
        disabled={!positions.length || loading}
        onClick={() => {
          if (!playing && index >= positions.length - 1) setIndex(0);
          setPlaying(!playing);
        }}
      >
        {playing ? <PauseOutlined /> : <PlayArrowOutlined />}
      </IconButton>
      <IconButton
        aria-label="Detener"
        onClick={() => {
          setPlaying(false);
          setIndex(0);
        }}
      >
        <StopOutlined />
      </IconButton>
      <FormControl size="small" sx={{ width: 76 }}>
        <Select
          inputProps={{ "aria-label": "Velocidad de reproducción" }}
          value={rate}
          onChange={(e) => setRate(e.target.value)}
        >
          {[1, 2, 4, 8, 16].map((r) => (
            <MenuItem key={r} value={r}>
              x{r}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
    </Stack>
  );
  return (
    <Box
      sx={{
        height: "100%",
        position: "relative",
        overflow: "hidden",
        "& .MuiButton-root, & .MuiIconButton-root": {
          minHeight: 44,
          minWidth: 44,
        },
      }}
    >
      <Box
        data-testid="replay-map"
        sx={{
          position: desktop ? "absolute" : "fixed",
          top: 0,
          left: 0,
          right: 0,
          bottom: desktop ? 0 : "calc(min(30dvh, 260px) + 120px)",
          "& .maplibregl-ctrl button": {
            width: desktop ? undefined : 44,
            height: desktop ? undefined : 44,
          },
        }}
      >
        <MapView styleId="osm">
          <MapOverlay />
          <MapGeofence />
          <MapRoutePath
            positions={positions}
            color={colors.primary}
            width={4}
          />
          <ReplayMarkers
            positions={positions}
            events={events}
            current={current}
            deviceName={devices[deviceId]?.name}
            vehicleSize={normalizeVehicleSize(
              devices[deviceId]?.attributes?.vehicleSize,
            )}
            onSelect={seek}
          />
          {current && (
            <MapPositionMarkers positions={[current]} showTitles={false} />
          )}
          <MapCamera positions={positions} padding={mapPadding} />
        </MapView>
      </Box>
      <Paper
        elevation={0}
        sx={{
          ...cardStyle,
          position: "fixed",
          left,
          top: desktop ? 16 : 8,
          width: desktop ? 320 : "calc(100% - 76px)",
          bottom: desktop ? 16 : "auto",
          overflowY: desktop ? "hidden" : "auto",
          maxHeight: desktop ? "calc(100% - 32px)" : "min(55dvh, 440px)",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <Stack
          direction="row"
          sx={{
            px: 2,
            py: desktop ? 2 : 0.5,
            flexShrink: 0,
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Typography
            component="h1"
            variant="h3"
            sx={{ fontSize: desktop ? undefined : 18 }}
          >
            Repetición de ruta
          </Typography>
          <IconButton
            aria-label={
              desktop
                ? "Filtro extendido"
                : filtersOpen
                  ? "Ocultar filtros"
                  : "Mostrar filtros"
            }
            aria-expanded={desktop ? undefined : filtersOpen}
            aria-controls={desktop ? undefined : "replay-filters"}
            onClick={() =>
              desktop ? setExtended(true) : setFiltersOpen((v) => !v)
            }
          >
            <TuneOutlined sx={{ fontSize: 20 }} />
          </IconButton>
        </Stack>
        <Collapse
          in={desktop || filtersOpen}
          id="replay-filters"
          sx={{ minHeight: 0, overflowY: "auto" }}
        >
          <Box sx={{ p: 2, pt: 0 }}>
            <Stack spacing={1.5}>
              {!desktop && (
                <Button variant="outlined" onClick={() => setExtended(true)}>
                  Filtro extendido
                </Button>
              )}
              <FormControl size="small" fullWidth>
                <InputLabel>Vehículo</InputLabel>
                <Select
                  label="Vehículo"
                  inputProps={{ "aria-label": "Vehículo" }}
                  value={vehicleId}
                  onChange={(e) => setVehicleId(e.target.value)}
                >
                  {Object.values(devices).map((d) => (
                    <MenuItem key={d.id} value={d.id}>
                      <Stack
                        direction="row"
                        spacing={1}
                        sx={{ alignItems: "center" }}
                      >
                        <Box
                          component="img"
                          alt=""
                          src={vehicleDataUrl(
                            d.attributes?.vehicleType || d.category,
                            d.attributes?.vehicleColor,
                          )}
                          sx={{
                            width:
                              28 *
                              normalizeVehicleSize(d.attributes?.vehicleSize),
                            height:
                              28 *
                              normalizeVehicleSize(d.attributes?.vehicleSize),
                            flexShrink: 0,
                          }}
                        />
                        <Box
                          component="span"
                          aria-label={`Color ${normalizeVehicleColor(d.attributes?.vehicleColor)}`}
                          sx={{
                            width: 10,
                            height: 10,
                            borderRadius: "50%",
                            bgcolor: normalizeVehicleColor(
                              d.attributes?.vehicleColor,
                            ),
                            border: "1px solid #CBD5E1",
                            flexShrink: 0,
                          }}
                        />
                        <span>{d.name}</span>
                      </Stack>
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl size="small" fullWidth>
                <InputLabel>Filtro</InputLabel>
                <Select
                  label="Filtro"
                  inputProps={{ "aria-label": "Filtro" }}
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                >
                  {[
                    { value: "today", label: "Hoy" },
                    { value: "yesterday", label: "Ayer" },
                    { value: "last7", label: "Últimos 7 días" },
                    { value: "last30", label: "Últimos 30 días" },
                    { value: "custom", label: "Rango personalizado" },
                  ].map((option) => (
                    <MenuItem key={option.value} value={option.value}>
                      {option.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              {period === "custom" && (
                <Button size="small" onClick={() => setExtended(true)}>
                  {dayjs(customFrom).format("DD/MM/YY HH:mm")} —{" "}
                  {dayjs(customTo).format("DD/MM/YY HH:mm")}
                </Button>
              )}
              <Button
                fullWidth
                variant="contained"
                startIcon={<VisibilityOutlined sx={{ fontSize: 20 }} />}
                disabled={!vehicleId || loading}
                onClick={show}
              >
                {loading ? "Cargando…" : "Mostrar"}
              </Button>
            </Stack>
            {error && (
              <Alert severity="error" sx={{ mt: 1 }}>
                {error}
              </Alert>
            )}
            {loading && <LinearProgress sx={{ mt: 1 }} />}
          </Box>
          <Box
            sx={{
              px: 2,
              pb: 2,
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: 1,
              flexShrink: 0,
            }}
          >
            {statCards.map(({ label, value, Icon }) => (
              <Box
                key={label}
                sx={{
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: 2,
                  p: 1.25,
                  bgcolor: "background.paper",
                }}
              >
                <Icon
                  sx={{
                    color: "primary.main",
                    fontSize: 20,
                    mb: 0.5,
                    display: "block",
                  }}
                />
                <Typography
                  variant="caption"
                  color="text.secondary"
                  display="block"
                  sx={{ letterSpacing: 0, display: "block" }}
                >
                  {label}
                </Typography>
                <Typography
                  sx={{
                    fontWeight: 700,
                    fontVariantNumeric: "tabular-nums",
                    width: "100%",
                    minWidth: 0,
                    minHeight: 28,
                    textAlign: "left",
                    whiteSpace: "nowrap",
                    fontSize: "clamp(12px, 1.15vw, 18px)",
                  }}
                >
                  {value}
                </Typography>
              </Box>
            ))}
          </Box>
          <Typography variant="subtitle2" sx={{ px: 2, pb: 1 }}>
            Timeline de eventos
          </Typography>
          <ReplayTimeline
            positions={positions}
            items={items}
            index={index}
            onSelect={seek}
          />
        </Collapse>
      </Paper>
      <Paper
        data-testid="replay-chart-panel"
        elevation={0}
        sx={{
          ...cardStyle,
          position: "fixed",
          left: desktop ? `calc(${theme.dimensions.sideNavWidth} + 352px)` : 12,
          right: desktop ? 16 : 12,
          bottom: desktop ? 16 : 120,
          height: desktop ? "min(330px, 42vh)" : "min(30dvh, 260px)",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <Stack
          direction="row"
          sx={{
            px: 1,
            alignItems: "center",
            flexWrap: desktop ? "wrap" : "nowrap",
            gap: 1,
            borderBottom: "1px solid",
            borderColor: "divider",
            flexShrink: 0,
          }}
        >
          <Tabs
            value={tab}
            onChange={(_, value) => setTab(value)}
            variant={desktop ? "standard" : "fullWidth"}
            sx={{
              flex: 1,
              minWidth: 0,
              "& .MuiTab-root": {
                minWidth: 0,
                minHeight: 44,
                px: desktop ? 2 : 0.5,
                fontSize: desktop ? undefined : 12,
              },
            }}
          >
            <Tab value="chart" label="Gráfico" />
            <Tab value="data" label="Datos" />
            <Tab value="events" label="Eventos" />
          </Tabs>
          <FormControl
            size="small"
            sx={{ minWidth: desktop ? 120 : 102, my: 0.5 }}
          >
            <InputLabel>Variable</InputLabel>
            <Select
              label="Variable"
              inputProps={{ "aria-label": "Variable" }}
              value={variable}
              onChange={(e) => setVariable(e.target.value)}
            >
              {Object.entries(units).map(([value, label]) => (
                <MenuItem key={value} value={value}>
                  {label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          {desktop && playbackControls}
        </Stack>
        {desktop && (
          <Stack
            direction="row"
            spacing={2}
            sx={{ px: 2, flexShrink: 0, alignItems: "center" }}
          >
            <Slider
              aria-label="Progreso del recorrido"
              min={0}
              max={Math.max(1, positions.length - 1)}
              value={index}
              disabled={!positions.length}
              onChange={(_, value) => seek(value)}
              size="small"
            />
            <Typography variant="caption" noWrap sx={{ minWidth: 64 }}>
              {positions.length
                ? `${Math.round((index / Math.max(1, positions.length - 1)) * 100)}%`
                : "0%"}
            </Typography>
          </Stack>
        )}
        <Box
          sx={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            overflowX: "hidden",
            pb: 1,
          }}
        >
          <Box
            sx={{
              height: "100%",
              minHeight: tab === "chart" && !desktop ? 260 : undefined,
            }}
          >
            {tab === "chart" && (
              <ReplayChart
                positions={positions}
                index={index}
                variable={variable}
                items={data.timeline}
                onSelect={(time) => seek(nearestIndex(positions, time))}
              />
            )}
            {tab === "data" && (
              <DataTable
                rows={rows.slice(page * 20, page * 20 + 20)}
                total={rows.length}
                page={page}
                onPageChange={(p) => seek(rows[p * 20].routeIndex)}
                onRowClick={(row) => seek(row.routeIndex)}
                rowSx={(row) => ({
                  cursor: "pointer",
                  bgcolor:
                    row.routeIndex === index ? "action.selected" : undefined,
                })}
                emptyTitle="Sin posiciones"
                columns={[
                  {
                    key: "fixTime",
                    label: "Fecha/Hora",
                    render: (p) => new Date(p.fixTime).toLocaleString(),
                  },
                  {
                    key: "speed",
                    label: "Velocidad",
                    render: (p) => `${(p.speed * 1.852).toFixed(1)} km/h`,
                  },
                  {
                    key: "address",
                    label: "Dirección",
                    render: (p) => p.address || "Sin dirección",
                  },
                  {
                    key: "latitude",
                    label: "Lat",
                    render: (p) => p.latitude.toFixed(5),
                  },
                  {
                    key: "longitude",
                    label: "Lon",
                    render: (p) => p.longitude.toFixed(5),
                  },
                ]}
              />
            )}
            {tab === "events" && (
              <ReplayTimeline
                positions={positions}
                items={items}
                index={index}
                onSelect={seek}
              />
            )}
          </Box>
        </Box>
      </Paper>
      {!desktop && (
        <Paper
          data-testid="replay-playback"
          elevation={3}
          sx={{
            position: "fixed",
            left: 0,
            right: 0,
            bottom: 56,
            height: 64,
            zIndex: 5,
            display: "flex",
            alignItems: "center",
            px: 1,
            gap: 1,
            borderTop: "1px solid",
            borderColor: "divider",
          }}
        >
          {playbackControls}
          <Slider
            aria-label="Progreso del recorrido"
            min={0}
            max={Math.max(1, positions.length - 1)}
            value={index}
            disabled={!positions.length}
            onChange={(_, value) => seek(value)}
            size="small"
            sx={{ mx: 1, minWidth: 40 }}
          />
          <Typography variant="caption" sx={{ minWidth: 32 }}>
            {positions.length
              ? `${Math.round((index / Math.max(1, positions.length - 1)) * 100)}%`
              : "0%"}
          </Typography>
        </Paper>
      )}
      <ResponsiveModal
        open={extended}
        onClose={() => setExtended(false)}
        size="sm"
        title="Filtro extendido"
        footer={
          <>
            <Button onClick={() => setExtended(false)}>Cerrar</Button>
            <Button
              variant="contained"
              disabled={!vehicleId || loading}
              onClick={show}
            >
              Mostrar
            </Button>
          </>
        }
      >
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField
            label="Desde"
            type="datetime-local"
            value={customFrom}
            onChange={(e) => {
              setCustomFrom(e.target.value);
              setPeriod("custom");
            }}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            label="Hasta"
            type="datetime-local"
            value={customTo}
            onChange={(e) => {
              setCustomTo(e.target.value);
              setPeriod("custom");
            }}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <FormControl>
            <InputLabel>Eventos del timeline</InputLabel>
            <Select
              label="Eventos del timeline"
              inputProps={{ "aria-label": "Eventos del timeline" }}
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value)}
            >
              {[
                { value: "all", label: "Todos" },
                { value: "moving", label: "En ruta" },
                { value: "stopped", label: "Detenido" },
                { value: "alert", label: "Alertas" },
                { value: "ignition", label: "Ignición ON/OFF" },
              ].map((o) => (
                <MenuItem key={o.value} value={o.value}>
                  {o.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            label="Velocidad mínima en tabla (km/h)"
            type="number"
            value={minimumSpeed}
            onChange={(e) =>
              setMinimumSpeed(Math.max(0, Number(e.target.value) || 0))
            }
          />
          <Alert severity="info">
            Se consulta el período completo en bloques de hasta 31 días,
            incluidos rangos mayores de 120 días. Los filtros de eventos y tabla
            conservan el recorrido original.
          </Alert>
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </ResponsiveModal>
    </Box>
  );
}
