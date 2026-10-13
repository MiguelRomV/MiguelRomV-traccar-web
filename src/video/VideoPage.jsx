import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  FormControlLabel,
  IconButton,
  MenuItem,
  Slider,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import VideocamOutlined from "@mui/icons-material/VideocamOutlined";
import PlayCircleOutline from "@mui/icons-material/PlayCircleOutlined";
import PlayArrow from "@mui/icons-material/PlayArrowOutlined";
import Pause from "@mui/icons-material/PauseOutlined";
import Stop from "@mui/icons-material/StopOutlined";
import FastForward from "@mui/icons-material/FastForwardOutlined";
import FastRewind from "@mui/icons-material/FastRewindOutlined";
import InfoOutlined from "@mui/icons-material/InfoOutlined";
import PageHeader from "../common/components/v2/PageHeader";
import Card from "../common/components/v2/Card";
import FilterBar from "../common/components/v2/FilterBar";
import EmptyState from "../common/components/v2/EmptyState";
import Modal from "../common/components/v2/Modal";
import Tabs from "../common/components/v2/Tabs";
import Badge from "../common/components/v2/Badge";
import { api } from "../settings/v2/api";
const titles = {
  event: "Eventos de video",
  live: "Video en vivo",
  history: "Historial de video",
  setting: "Configuración de video",
};
const tabs = [
  { value: "event", label: "Eventos" },
  { value: "live", label: "En vivo" },
  { value: "history", label: "Historial" },
  { value: "setting", label: "Configuración" },
];
function Field({
  label,
  options,
  value,
  onChange,
  disabled = false,
  type = "text",
}) {
  return (
    <TextField
      fullWidth
      size="small"
      label={label}
      value={value}
      onChange={onChange}
      disabled={disabled}
      select={Boolean(options)}
      type={type}
      slotProps={{ inputLabel: { shrink: true } }}
    >
      {options?.map(([v, name]) => (
        <MenuItem key={v} value={v}>
          {name}
        </MenuItem>
      ))}
    </TextField>
  );
}
export default function VideoPage() {
  const navigate = useNavigate(),
    location = useLocation(),
    section =
      location.pathname.replace(/^\/settings/, "").split("/")[2] || "live";
  const [devices, setDevices] = useState([]),
    [device, setDevice] = useState(""),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all"),
    [grid, setGrid] = useState(2),
    [duration, setDuration] = useState("0"),
    [compatibility, setCompatibility] = useState(false),
    [modal, setModal] = useState(""),
    [error, setError] = useState(""),
    [eventTab, setEventTab] = useState("all"),
    [from, setFrom] = useState(() =>
      new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10),
    ),
    [to, setTo] = useState(() => new Date().toISOString().slice(0, 10)),
    [date, setDate] = useState(() => new Date().toISOString().slice(0, 10)),
    [period, setPeriod] = useState("24h"),
    [cursor, setCursor] = useState(0),
    [media, setMedia] = useState("all"),
    [eventType, setEventType] = useState("all"),
    [loading, setLoading] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/video/devices", { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error("No se pudo consultar cámaras.");
        return r.json();
      })
      .then(setDevices)
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    setDevice("");
    setError("");
  }, [section]);
  if (!titles[section]) return <Navigate to="/settings/video/live" replace />;
  const options = [
    ["", "Todos los dispositivos"],
    ...devices.map((d) => [String(d.id), d.name]),
  ];
  const query = async () => {
    setLoading(true);
    setError("");
    try {
      if (section === "event") {
        if (!from || !to || from > to)
          throw new Error("Revisa el rango de fechas.");
        await api(
          "/api/video/events?" +
            new URLSearchParams({
              from: from + "T00:00:00Z",
              to: to + "T23:59:59Z",
              ...(device ? { deviceId: device } : {}),
            }),
        );
      } else
        await api(
          "/api/video/history?" +
            new URLSearchParams({ deviceId: device, date, period }),
        );
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };
  const quickRange = (days) => {
    setFrom(new Date(Date.now() - days * 86400000).toISOString().slice(0, 10));
    setTo(new Date().toISOString().slice(0, 10));
  };
  const reset = () => {
    setDevice("");
    setMedia("all");
    setEventType("all");
    quickRange(7);
    setDate(new Date().toISOString().slice(0, 10));
  };
  const list = devices
    .filter((d) =>
      [d.name, d.uniqueId].some((v) =>
        String(v || "")
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
    )
    .filter((d) =>
      filter === "green"
        ? d.status === "online"
        : filter === "red"
          ? d.status !== "online"
          : true,
    );
  const deviceSidebar = (
    <Card sx={{ alignSelf: "start", position: { lg: "sticky" }, top: 24 }}>
      <FilterBar
        search={search}
        onSearch={setSearch}
        placeholder="Buscar nombre o IMEI"
      />
      <Button
        fullWidth
        variant="outlined"
        sx={{ mb: 2 }}
        onClick={() => setModal("groups")}
      >
        ＋ Añadir grupo
      </Button>
      <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", mb: 2 }}>
        {[
          ["all", "All"],
          ["green", "Verde"],
          ["red", "Rojo"],
          ["charts", "Gráficas"],
        ].map(([value, label]) => (
          <Chip
            size="small"
            key={value}
            label={label}
            variant={filter === value ? "filled" : "outlined"}
            color={filter === value ? "primary" : "default"}
            onClick={() => setFilter(value)}
          />
        ))}
      </Stack>
      {list.length ? (
        list.map((d) => (
          <Button
            key={d.id}
            fullWidth
            variant={device === String(d.id) ? "contained" : "text"}
            onClick={() => setDevice(String(d.id))}
          >
            {d.name}
          </Button>
        ))
      ) : (
        <EmptyState
          title="Sin dispositivos configurados"
          subtitle="Tus cámaras y grupos aparecerán aquí cuando estén conectados."
        />
      )}
    </Card>
  );
  const panelStyle = {
    display: "grid",
    gridTemplateColumns: { xs: "1fr", lg: "320px minmax(0,1fr)" },
    gap: 3,
    alignItems: "start",
  };
  return (
    <Box sx={{ p: { xs: 2, md: 5 } }}>
      <PageHeader
        title={titles[section]}
        subtitle="Una nueva perspectiva de tu operación"
        actions={<Badge label="Cámaras · Próximamente" tone="info" />}
      />
      <Tabs
        items={tabs}
        value={section}
        onChange={(value) => navigate("/settings/video/" + value)}
      />
      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}
      {section === "event" && (
        <Box sx={panelStyle}>
          <Card sx={{ position: { lg: "sticky" }, top: 24 }}>
            <Stack spacing={3}>
              <Tooltip title="Disponible próximamente">
                <span>
                  <Field
                    label="Modelo"
                    options={[["all", "Todos los modelos"]]}
                    value="all"
                    disabled
                  />
                </span>
              </Tooltip>
              <Field
                label="Dispositivo"
                options={options}
                value={device}
                onChange={(e) => setDevice(e.target.value)}
              />
              <Field
                label="Fotos / videos de evento"
                options={[
                  ["all", "Fotos y videos"],
                  ["photo", "Fotos"],
                  ["video", "Videos"],
                ]}
                value={media}
                onChange={(e) => setMedia(e.target.value)}
              />
              <Field
                label="Evento"
                options={[
                  ["all", "Todos los eventos"],
                  ["alarm", "Alarmas"],
                  ["motion", "Movimiento"],
                ]}
                value={eventType}
                onChange={(e) => setEventType(e.target.value)}
              />
              <Field
                label="Desde"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
              <Field
                label="Hasta"
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
              <Stack direction="row" spacing={1}>
                <Button size="small" onClick={() => quickRange(7)}>
                  Últimos 7 días
                </Button>
                <Button size="small" onClick={() => quickRange(30)}>
                  Últimos 30 días
                </Button>
              </Stack>
              <Button
                fullWidth
                variant="contained"
                disabled={loading}
                onClick={query}
              >
                Buscar
              </Button>
              <Button onClick={reset}>Reset</Button>
            </Stack>
          </Card>
          <Card>
            <Tabs
              items={[
                { value: "all", label: "Todos" },
                { value: "unread", label: "No leídos" },
                { value: "read", label: "Leídos" },
              ]}
              value={eventTab}
              onChange={setEventTab}
            />
            <Tooltip title="Sin eventos no leídos">
              <span>
                <Button disabled>Marcar como leído</Button>
              </span>
            </Tooltip>
            <EmptyState
              title="Sin archivos de eventos"
              subtitle="Configura cámaras para empezar a recibir eventos"
              action="Configurar cámara"
              onAction={() => navigate("/settings/video/setting")}
            />
          </Card>
        </Box>
      )}
      {section === "live" && (
        <Box sx={panelStyle}>
          {deviceSidebar}
          <Card>
            <Box
              sx={{
                display: "flex",
                gap: 2,
                alignItems: "center",
                flexWrap: "wrap",
                mb: 3,
              }}
            >
              <Box sx={{ minWidth: 200 }}>
                <Field
                  label="Duración de transmisión"
                  options={[
                    ["0", "No limitado"],
                    ["1", "1h"],
                    ["4", "4h"],
                    ["12", "12h"],
                  ]}
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                />
              </Box>
              <Tooltip title="La transmisión estará disponible cuando se integre una cámara compatible.">
                <InfoOutlined color="action" />
              </Tooltip>
              <FormControlLabel
                control={
                  <Switch
                    checked={compatibility}
                    onChange={(e) => setCompatibility(e.target.checked)}
                  />
                }
                label="Modo compatibilidad"
              />
              <Stack direction="row" spacing={0.5} sx={{ ml: "auto" }}>
                {[1, 2, 3, 4].map((n) => (
                  <Tooltip key={n} title={n + "×" + n}>
                    <Button
                      size="small"
                      variant={grid === n ? "contained" : "outlined"}
                      aria-label={"Cuadrícula " + n + " por " + n}
                      sx={{ minWidth: 44, px: 1 }}
                      onClick={() => setGrid(n)}
                    >
                      {n}×{n}
                    </Button>
                  </Tooltip>
                ))}
              </Stack>
            </Box>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: "repeat(" + grid + ",minmax(0,1fr))",
                gap: 1.5,
              }}
            >
              {Array.from({ length: grid * grid }, (_, i) => (
                <Box
                  key={i}
                  component="button"
                  aria-label={"Configurar cámara " + (i + 1)}
                  onClick={() => setModal("camera")}
                  sx={{
                    aspectRatio: "16/9",
                    minHeight: grid === 4 ? 96 : 140,
                    p: 2,
                    border: "1px solid #18283E",
                    borderRadius: "12px",
                    bgcolor: "#060D1A",
                    color: "#64748B",
                    cursor: "pointer",
                    display: "grid",
                    alignContent: "center",
                    justifyItems: "center",
                    gap: 1,
                    transition: "150ms ease-out",
                    "&:hover": {
                      borderColor: "primary.main",
                      color: "#94A3B8",
                    },
                  }}
                >
                  <PlayCircleOutline sx={{ fontSize: grid > 2 ? 28 : 40 }} />
                  <Typography variant="body2">Sin señal</Typography>
                </Box>
              ))}
            </Box>
          </Card>
        </Box>
      )}
      {section === "history" && (
        <Box sx={panelStyle}>
          <Card>
            <Stack spacing={3}>
              <Field
                label="Seleccionar dispositivo"
                options={options}
                value={device}
                onChange={(e) => setDevice(e.target.value)}
              />
              <Field
                label="Fecha"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
              <Button variant="contained" disabled={loading} onClick={query}>
                Buscar
              </Button>
              <Button onClick={reset}>Reset</Button>
            </Stack>
          </Card>
          <Card padding={0} sx={{ overflow: "hidden" }}>
            <Box
              sx={{
                aspectRatio: "16/9",
                bgcolor: "#060D1A",
                color: "#94A3B8",
                display: "grid",
                alignContent: "center",
                justifyItems: "center",
                gap: 2,
              }}
            >
              <VideocamOutlined sx={{ fontSize: 56, color: "#334155" }} />
              <Typography variant="h3">Sin video disponible</Typography>
            </Box>
            <Box
              sx={{
                p: 2,
                bgcolor: "#0B1628",
                color: "white",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 2,
              }}
            >
              <Typography variant="body2">Período de selección:</Typography>
              <TextField
                select
                size="small"
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                sx={{ minWidth: 90, bgcolor: "white", borderRadius: 1 }}
              >
                {["24h", "12h", "6h", "2h"].map((p) => (
                  <MenuItem key={p} value={p}>
                    {p}
                  </MenuItem>
                ))}
              </TextField>
              <Button
                sx={{ ml: "auto", color: "#93C5FD" }}
                onClick={() => setModal("tasks")}
              >
                Task center
              </Button>
            </Box>
            <Box sx={{ p: 3 }}>
              <Slider
                aria-label="Cursor de reproducción"
                min={0}
                max={24}
                step={0.25}
                value={cursor}
                onChange={(_, v) => setCursor(v)}
                marks={Array.from({ length: 13 }, (_, i) => ({
                  value: i * 2,
                  label: String(i * 2).padStart(2, "0") + ":00",
                }))}
                sx={{ "& .MuiSlider-markLabel": { fontSize: 10 } }}
              />
              <Stack
                direction="row"
                spacing={1}
                sx={{ alignItems: "center", justifyContent: "center", mt: 2 }}
              >
                {[
                  [FastRewind, "Retroceder"],
                  [PlayArrow, "Reproducir"],
                  [Pause, "Pausar"],
                  [Stop, "Detener"],
                  [FastForward, "Avanzar"],
                ].map(([Icon, label]) => (
                  <Tooltip key={label} title="Sin video disponible">
                    <span>
                      <IconButton aria-label={label} disabled>
                        <Icon />
                      </IconButton>
                    </span>
                  </Tooltip>
                ))}
                <Typography variant="body2" color="text.secondary">
                  ×1
                </Typography>
              </Stack>
            </Box>
          </Card>
        </Box>
      )}
      {section === "setting" && (
        <Box sx={panelStyle}>
          {deviceSidebar}
          <Card>
            <Box
              sx={{
                display: "flex",
                justifyContent: "space-between",
                gap: 2,
                mb: 3,
              }}
            >
              <Typography variant="h3">Configuración de video</Typography>
              <Button variant="outlined" onClick={() => setModal("templates")}>
                Gestión de plantillas
              </Button>
            </Box>
            {!device ? (
              <EmptyState
                title="Selecciona un dispositivo"
                subtitle="Asigna una cámara compatible para ver sus opciones de configuración."
              />
            ) : (
              <>
                <Alert severity="info" sx={{ mb: 3 }}>
                  Disponible en próxima versión
                </Alert>
                <Tooltip title="Disponible en próxima versión">
                  <Box
                    sx={{
                      display: "grid",
                      gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
                      gap: 3,
                    }}
                  >
                    {[
                      ["Resolución", "1080p", ["720p", "1080p", "2K", "4K"]],
                      ["FPS", "30", ["15", "24", "30", "60"]],
                      ["Calidad", "Alta", ["Baja", "Media", "Alta", "Máxima"]],
                      ["Guardar en", "SD", ["SD", "Nube", "Ambos"]],
                    ].map(([label, value, values]) => (
                      <Field
                        key={label}
                        label={label}
                        value={value}
                        options={values.map((v) => [v, v])}
                        disabled
                      />
                    ))}
                    <Field
                      label="Duración de segmentos (minutos)"
                      value="5"
                      disabled
                    />
                    <Box>
                      <Typography>Bitrate</Typography>
                      <Slider disabled value={50} />
                    </Box>
                    <FormControlLabel
                      control={<Checkbox disabled />}
                      label="Audio"
                    />
                  </Box>
                </Tooltip>
                <Button variant="contained" disabled sx={{ mt: 3 }}>
                  Guardar configuración
                </Button>
              </>
            )}
          </Card>
        </Box>
      )}
      <Modal
        open={Boolean(modal)}
        onClose={() => setModal("")}
        title={
          {
            camera: "Configura esta cámara",
            groups: "Añadir grupo",
            templates: "Gestión de plantillas",
            tasks: "Task center",
          }[modal] || "Video"
        }
        actions={<Button onClick={() => setModal("")}>Entendido</Button>}
      >
        <EmptyState
          title="Disponible próximamente"
          subtitle="La estructura está lista. La conexión de cámaras, almacenamiento y transmisión se integrará en una próxima versión."
        />
      </Modal>
    </Box>
  );
}
