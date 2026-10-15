import useCurrentRole from "../../common/auth/useCurrentRole";
import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useDispatch } from "react-redux";
import {
  Alert,
  Button,
  Checkbox,
  FormControlLabel,
  Stack,
  Switch,
  TextField,
  Typography,
  CircularProgress,
} from "@mui/material";
import SectionLayout from "../../common/components/v2/SectionLayout";
import ManagementPanel, {
  ManagementHeader,
} from "../../common/components/v2/ManagementPanel";
import SettingsMenu from "../components/SettingsMenu";
import { api } from "./api";
import { geofencesActions } from "../../store";
export default function GeofencePage() {
  const manager = useCurrentRole().role === "MANAGER";
  const { id } = useParams(),
    navigate = useNavigate(),
    dispatch = useDispatch();
  const [item, setItem] = useState({ name: "", area: "", attributes: {} }),
    [available, setAvailable] = useState([]),
    [devices, setDevices] = useState([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(Boolean(id)),
    [busy, setBusy] = useState(false),
    [saved, setSaved] = useState("");
  useEffect(() => {
    let live = true;
    setLoading(Boolean(id));
    if (!id && manager)
      api("/api/georoutes/options")
        .then((v) => {
          if (live) {
            setAvailable(v.devices);
            setDevices(
              v.devices.map((d) => ({
                deviceId: d.id,
                onEnter: false,
                onExit: false,
              })),
            );
          }
        })
        .catch((e) => {
          if (live) setError(e.message);
        });
    if (id)
      (async () => {
        try {
          const [g, c] = await Promise.all([
            api("/api/geofences/" + id),
            api("/api/geofences/" + id + "/notify-config"),
          ]);
          if (live) {
            setItem(g);
            setAvailable(c.availableDevices);
            setDevices(c.devices);
            setError("");
          }
        } catch (e) {
          if (live) setError(e.message);
        } finally {
          if (live) setLoading(false);
        }
      })();
    return () => {
      live = false;
    };
  }, [id, manager]);
  const save = async () => {
    setBusy(true);
    setError("");
    setSaved("");
    let geofenceSaved = false;
    try {
      const result = await api(
        "/api/geofences" + (id ? "/" + id : ""),
        manager && !id
          ? { ...item, deviceIds: devices.map((d) => d.deviceId) }
          : item,
        id ? "PUT" : "POST",
      );
      geofenceSaved = true;
      dispatch(geofencesActions.update([result]));
      await api(`/api/geofences/${result.id}/notify-config`, { devices });
      setSaved("Geocerca y notificaciones guardadas.");
      if (!id) navigate("/settings/geofence/" + result.id, { replace: true });
    } catch (e) {
      setError(
        (geofenceSaved
          ? "Geocerca guardada; falta guardar las notificaciones. "
          : "") + e.message,
      );
    } finally {
      setBusy(false);
    }
  };
  const update = (deviceId, patch) =>
    setDevices((current) =>
      current.map((d) => (d.deviceId === deviceId ? { ...d, ...patch } : d)),
    );
  return (
    <SectionLayout title="Ajustes" menu={<SettingsMenu />}>
      <ManagementPanel>
        <ManagementHeader title={id ? "Editar geocerca" : "Nueva geocerca"} />
        <Stack gap={2} sx={{ pb: 3 }}>
          {error && <Alert severity="error">{error}</Alert>}
          {saved && <Alert severity="success">{saved}</Alert>}
          {loading ? (
            <CircularProgress />
          ) : (
            <>
              <TextField
                label="Nombre"
                value={item.name}
                onChange={(e) => setItem({ ...item, name: e.target.value })}
              />
              <TextField
                label="Descripción"
                value={item.description || ""}
                onChange={(e) =>
                  setItem({ ...item, description: e.target.value })
                }
              />
              <TextField
                label="Área (WKT)"
                multiline
                minRows={2}
                value={item.area}
                onChange={(e) => setItem({ ...item, area: e.target.value })}
              />
              <Button onClick={() => navigate("/geofences")}>
                Dibujar o ajustar en el mapa
              </Button>
              <Typography variant="h6">Notificaciones</Typography>
              <Typography variant="body2">
                Las notificaciones se enviarán por WhatsApp y push (según la
                configuración del usuario).
              </Typography>
              {!id && (
                <Alert severity="info">
                  Dibuja primero la geocerca en el mapa y regresa a su edición
                  para seleccionar los vehículos.
                </Alert>
              )}
              <Stack direction="row" gap={1}>
                <Button
                  onClick={() =>
                    setDevices(
                      available.map((d) => ({
                        deviceId: d.id,
                        onEnter: true,
                        onExit: true,
                      })),
                    )
                  }
                >
                  Seleccionar todos
                </Button>
                <Button onClick={() => setDevices([])}>Ninguno</Button>
              </Stack>
              {available.map((d) => {
                const selected = devices.find((x) => x.deviceId === d.id);
                return (
                  <Stack
                    key={d.id}
                    direction={{ xs: "column", sm: "row" }}
                    alignItems={{ sm: "center" }}
                    sx={{ borderBottom: 1, borderColor: "divider", py: 1 }}
                  >
                    <FormControlLabel
                      sx={{ flex: 1 }}
                      control={
                        <Checkbox
                          checked={Boolean(selected)}
                          onChange={(e) =>
                            setDevices((current) =>
                              e.target.checked
                                ? [
                                    ...current,
                                    {
                                      deviceId: d.id,
                                      onEnter: true,
                                      onExit: true,
                                    },
                                  ]
                                : current.filter((x) => x.deviceId !== d.id),
                            )
                          }
                        />
                      }
                      label={d.name}
                    />
                    <FormControlLabel
                      control={
                        <Switch
                          disabled={!selected}
                          checked={selected?.onEnter || false}
                          onChange={(e) =>
                            update(d.id, { onEnter: e.target.checked })
                          }
                        />
                      }
                      label="Entrada"
                    />
                    <FormControlLabel
                      control={
                        <Switch
                          disabled={!selected}
                          checked={selected?.onExit || false}
                          onChange={(e) =>
                            update(d.id, { onExit: e.target.checked })
                          }
                        />
                      }
                      label="Salida"
                    />
                  </Stack>
                );
              })}
              <Stack
                direction="row"
                gap={1}
                sx={{
                  position: "sticky",
                  bottom: 0,
                  bgcolor: "background.paper",
                  py: 1,
                }}
              >
                <Button onClick={() => navigate("/geofences")}>Volver</Button>
                <Button
                  variant="contained"
                  disabled={busy || !item.name.trim() || !item.area.trim()}
                  onClick={save}
                >
                  Guardar
                </Button>
              </Stack>
            </>
          )}
        </Stack>
      </ManagementPanel>
    </SectionLayout>
  );
}
