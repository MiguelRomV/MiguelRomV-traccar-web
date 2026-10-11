import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  MenuItem,
  Slider,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import MirrorVehiclesPanel from "./MirrorVehiclesPanel";
import MirrorMap from "./MirrorMap";
import VehicleIcon3D from "../common/components/VehicleIcon3D";
import ReplayChart from "../other/replay/ReplayChart";
import { colors } from "../common/theme/v2/tokens";
import logo from "../resources/images/logo-vigilateh.png";
const localTime = (value) =>
  new Date(value - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
export default function MirrorViewPage() {
  const { token } = useParams();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [deviceId, setDeviceId] = useState(""),
    [tab, setTab] = useState("live"),
    [track, setTrack] = useState([]),
    [events, setEvents] = useState([]),
    [index, setIndex] = useState(0),
    [playing, setPlaying] = useState(false),
    [variable, setVariable] = useState("speed"),
    [from, setFrom] = useState(() => localTime(Date.now() - 2 * 3600000)),
    [to, setTo] = useState(() => localTime(Date.now()));
  useEffect(() => {
    setData(null);
    setError("");
    setTrack([]);
    setEvents([]);
    if (!/^[a-f0-9]{48}$/.test(token)) {
      setError("Enlace inválido o expirado");
      return undefined;
    }
    sessionStorage.setItem("vigilateh:mirror", token);
    const meta = document.createElement("meta");
    meta.name = "referrer";
    meta.content = "no-referrer";
    document.head.append(meta);
    let active = true;
    const controller = new AbortController();
    const load = async () => {
      try {
        const r = await fetch(`/api/mirror/${token}/public`, {
          credentials: "omit",
          signal: controller.signal,
          referrerPolicy: "no-referrer",
        });
        const body = await r.json();
        if (!active) return;
        if (!r.ok) {
          setData(null);
          setTrack([]);
          setEvents([]);
          setError(
            body.error === "mirror_revoked"
              ? "Enlace revocado"
              : body.error === "mirror_expired"
                ? "Enlace expirado"
                : "Enlace inválido o expirado",
          );
          return;
        }
        setData(body);
        setError("");
        setNotice("");
        setDeviceId((previous) =>
          body.devices.some((d) => d.id === Number(previous))
            ? previous
            : body.devices[0]?.id || "",
        );
      } catch (e) {
        if (active && e.name !== "AbortError")
          setNotice("No se pudo actualizar el enlace. Reintentando…");
      }
    };
    void load();
    const timer = setInterval(load, 10000);
    return () => {
      active = false;
      controller.abort();
      clearInterval(timer);
      meta.remove();
    };
  }, [token]);
  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(
      () =>
        setIndex((i) => {
          if (i >= track.length - 1) {
            setPlaying(false);
            return i;
          }
          return i + 1;
        }),
      700,
    );
    return () => clearInterval(timer);
  }, [playing, track.length]);
  useEffect(() => {
    if (!data) return undefined;
    const left = new Date(data.expiresAt) - Date.now();
    if (left > 2147483647) return undefined;
    const timer = setTimeout(
      () => {
        setData(null);
        setTrack([]);
        setEvents([]);
        setError("Enlace expirado");
      },
      Math.max(0, left),
    );
    return () => clearTimeout(timer);
  }, [data]);
  const query = async (kind) => {
    setNotice("");
    setPlaying(false);
    try {
      const params = new URLSearchParams({
        deviceId: String(deviceId),
        from: new Date(from).toISOString(),
        to: new Date(to).toISOString(),
      });
      const r = await fetch(`/api/mirror/${token}/${kind}?${params}`, {
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      const body = await r.json();
      if (!r.ok)
        throw new Error(
          r.status === 403
            ? "Este enlace no autoriza esa consulta."
            : "No se pudo consultar el rango (máximo 7 días).",
        );
      if (kind === "positions") {
        setTrack(body);
        setIndex(0);
        if (!body.length) setNotice("Sin posiciones en este rango.");
      } else setEvents(body);
    } catch (e) {
      setNotice(e.message);
    }
  };
  if (error)
    return (
      <Box sx={{ p: 4, textAlign: "center" }}>
        <Typography variant="h1">{error}</Typography>
        <Typography>Solicita un nuevo enlace a quien lo compartió.</Typography>
      </Box>
    );
  if (!data)
    return (
      <Box sx={{ p: 4 }}>
        <Typography>{notice || "Cargando enlace espejo…"}</Typography>
      </Box>
    );
  return (
    <Box
      sx={{
        height: "100dvh",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        bgcolor: colors.background,
        color: colors.text,
      }}
    >
      <Stack
        component="header"
        direction="row"
        alignItems="center"
        spacing={2}
        sx={{
          p: { xs: 1, md: 2 },
          flexShrink: 0,
          bgcolor: colors.surface,
          borderBottom: `1px solid ${colors.border}`,
          flexWrap: "wrap",
        }}
      >
        <img src={logo} width="40" height="40" alt="VigilaTeh" />
        <Typography variant="h2" sx={{ fontSize: { xs: 18, md: 28 } }}>
          VigilaTeh · {data.referenceName}
        </Typography>
        <Typography sx={{ ml: "auto" }}>
          Vence en{" "}
          {Math.max(0, Math.floor((new Date(data.expiresAt) - now) / 60000))}{" "}
          min
        </Typography>
      </Stack>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "1fr",
          flex: 1,
          minHeight: 0,
          position: "relative",
          overflow: "hidden",
          "@media (min-width:768px)": {
            gridTemplateColumns: "320px minmax(0,1fr)",
          },
        }}
      >
        <MirrorVehiclesPanel>
          <Typography variant="h3">Vehículos compartidos</Typography>
          {data.devices.map((d) => (
            <Button
              key={d.id}
              variant={Number(deviceId) === d.id ? "outlined" : "text"}
              onClick={() => {
                setDeviceId(d.id);
                setTrack([]);
                setEvents([]);
                setPlaying(false);
              }}
              sx={{ justifyContent: "flex-start", textAlign: "left" }}
            >
              <VehicleIcon3D
                type={d.attributes?.vehicleType || d.category}
                color={d.attributes?.vehicleColor}
                size={40}
              />
              <Box>
                <Typography>{d.name}</Typography>
                <Typography variant="caption">
                  {d.position
                    ? `${d.position.latitude.toFixed(5)}, ${d.position.longitude.toFixed(5)}`
                    : "Sin posición disponible"}
                  <br />
                  {d.lastUpdate
                    ? new Date(d.lastUpdate).toLocaleString()
                    : "Sin actualización"}
                </Typography>
              </Box>
            </Button>
          ))}
          {!data.devices.length && (
            <Typography>Sin vehículos disponibles.</Typography>
          )}
          <Tabs
            value={tab}
            onChange={(_e, v) => setTab(v)}
            variant="scrollable"
          >
            <Tab value="live" label="En vivo" />
            {data.permissions.showHistory && (
              <Tab value="history" label="Ver recorrido" />
            )}
            {data.permissions.showEvents && (
              <Tab value="events" label="Eventos" />
            )}
          </Tabs>
          {tab !== "live" && (
            <>
              <TextField
                label="Desde"
                type="datetime-local"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <TextField
                label="Hasta"
                type="datetime-local"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <Button
                disabled={!deviceId}
                variant="contained"
                onClick={() =>
                  query(tab === "history" ? "positions" : "events")
                }
              >
                Consultar
              </Button>
            </>
          )}
          {notice && <Alert severity="info">{notice}</Alert>}
          {tab === "events" &&
            events.map((e) => (
              <Typography key={e.id}>
                {e.type} {e.alarm} · {new Date(e.eventTime).toLocaleString()}
              </Typography>
            ))}
          {tab === "events" && !events.length && (
            <Typography>Sin eventos en el rango consultado.</Typography>
          )}
        </MirrorVehiclesPanel>
        <Box
          sx={{
            height: "100%",
            minHeight: 0,
            position: "relative",
          }}
        >
          <MirrorMap
            devices={data.devices}
            track={track}
            current={track[index]}
          />
          {tab === "history" && track.length > 0 && (
            <Box
              sx={{
                position: "absolute",
                bottom: 12,
                left: 12,
                right: 12,
                p: 2,
                bgcolor: colors.surface,
                borderRadius: 2,
                height: 260,
              }}
            >
              <Stack direction="row" spacing={2}>
                <Button onClick={() => setPlaying(!playing)}>
                  {playing ? "Pausar" : "Reproducir"}
                </Button>
                <TextField
                  select
                  size="small"
                  label="Variable"
                  value={variable}
                  onChange={(e) => setVariable(e.target.value)}
                >
                  {[
                    ["speed", "Velocidad"],
                    ["altitude", "Altitud"],
                    ["ignition", "Ignición"],
                  ].map(([v, l]) => (
                    <MenuItem key={v} value={v}>
                      {l}
                    </MenuItem>
                  ))}
                </TextField>
              </Stack>
              <Slider
                aria-label="Progreso del recorrido"
                min={0}
                max={Math.max(1, track.length - 1)}
                value={index}
                onChange={(_e, v) => setIndex(v)}
              />
              <Box sx={{ height: 170 }}>
                <ReplayChart
                  positions={track}
                  index={index}
                  variable={variable}
                  items={[]}
                  onSelect={setIndex}
                />
              </Box>
            </Box>
          )}
        </Box>
      </Box>
      <Typography
        component="footer"
        sx={{
          p: 1,
          textAlign: "center",
          display: { xs: "none", md: "block" },
          flexShrink: 0,
        }}
      >
        Enlace generado por {data.creatorName}. Vence el{" "}
        {new Date(data.expiresAt).toLocaleString()}.
      </Typography>
    </Box>
  );
}
