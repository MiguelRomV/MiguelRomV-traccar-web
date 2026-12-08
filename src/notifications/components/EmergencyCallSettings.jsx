import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import fetchOrThrow from "../../common/util/fetchOrThrow";

const defaults = {
  enabled: false,
  primaryPhone: "",
  backupPhone: "",
  watchStart: "23:00",
  watchEnd: "06:00",
  events: ["ignitionOn"],
};
const eventLabels = {
  ignitionOn: "Encendido de motor",
  batteryDisconnect: "Desconexión de batería",
};
const statusLabels = {
  pending: "En espera",
  in_progress: "Llamando",
  answered: "Contestada",
  failed: "Fallida",
};

export default function EmergencyCallSettings({
  deviceId,
  selectedIds,
  multiple,
  readOnly,
}) {
  const [items, setItems] = useState([]),
    [history, setHistory] = useState([]),
    [bridgeAvailable, setBridgeAvailable] = useState(false),
    [form, setForm] = useState(defaults),
    [formDirty, setFormDirty] = useState(false),
    [loading, setLoading] = useState(true),
    [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const activeId = Number(deviceId);
  const current = useMemo(
    () => items.find((item) => item.deviceId === activeId),
    [activeId, items],
  );
  const load = useCallback(async () => {
    try {
      const [configuration, calls] = await Promise.all([
        fetchOrThrow("/api/emergency-calls/config"),
        fetchOrThrow("/api/emergency-calls/history?limit=8"),
      ]);
      setItems(configuration.items || []);
      setBridgeAvailable(configuration.bridgeAvailable === true);
      setHistory(calls.items || []);
      setError("");
    } catch (e) {
      setError(e.message || "No se pudo cargar la configuración de llamadas.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      if (document.visibilityState !== "hidden") void load();
    }, 30000);
    return () => clearInterval(timer);
  }, [load]);
  useEffect(() => {
    if (!formDirty)
      setForm(
        current
          ? { ...defaults, ...current, events: [...current.events] }
          : defaults,
      );
  }, [current, formDirty]);
  useEffect(() => setFormDirty(false), [deviceId]);
  const updateForm = (update) => {
    setForm((value) => (typeof update === "function" ? update(value) : update));
    setFormDirty(true);
  };

  const save = async () => {
    const targets = multiple && selectedIds.length ? selectedIds : [activeId];
    if (!targets.length || !Number.isSafeInteger(activeId) || activeId < 1)
      return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await fetchOrThrow("/api/emergency-calls/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          devices: targets.map((id) => ({ deviceId: id, ...form })),
        }),
      });
      setFormDirty(false);
      setNotice("Configuración guardada.");
      await load();
    } catch (e) {
      setError(e.message || "No se pudo guardar la configuración.");
    } finally {
      setSaving(false);
    }
  };
  const toggleEvent = (event) =>
    updateForm((value) => ({
      ...value,
      events: value.events.includes(event)
        ? value.events.filter((item) => item !== event)
        : [...value.events, event],
    }));

  if (loading) return <CircularProgress sx={{ m: 2 }} size={24} />;
  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      {error && <Alert severity="error">{error}</Alert>}
      {notice && <Alert severity="success">{notice}</Alert>}
      {!bridgeAvailable && (
        <Alert severity="warning">
          El servicio no está habilitado por tu distribuidor. Podrás guardar la
          regla y se activará cuando vincule su celular puente.
        </Alert>
      )}
      <Alert severity="info">
        Guarda el número emisor en tus contactos como “🚨 ALERTA VIGILATEH” y
        agrégalo a Favoritos para que pueda sonar durante No molestar.
      </Alert>
      {multiple && selectedIds.length > 1 && (
        <Typography variant="body2">
          Esta configuración se aplicará a {selectedIds.length} vehículos.
        </Typography>
      )}
      {!current && !multiple && (
        <Alert severity="info">
          Selecciona un vehículo para configurar la llamada.
        </Alert>
      )}
      <FormControlLabel
        control={
          <Switch
            checked={form.enabled}
            disabled={readOnly || saving}
            onChange={(event) =>
              updateForm((value) => ({
                ...value,
                enabled: event.target.checked,
              }))
            }
          />
        }
        label="Activar llamadas de emergencia"
      />
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
          gap: 2,
        }}
      >
        <TextField
          label="Teléfono principal"
          value={form.primaryPhone}
          disabled={readOnly || saving}
          onChange={(event) =>
            updateForm((value) => ({
              ...value,
              primaryPhone: event.target.value,
            }))
          }
          placeholder="+52 55 1234 5678"
          inputProps={{ inputMode: "tel", maxLength: 20 }}
        />
        <TextField
          label="Teléfono de respaldo (opcional)"
          value={form.backupPhone}
          disabled={readOnly || saving}
          onChange={(event) =>
            updateForm((value) => ({
              ...value,
              backupPhone: event.target.value,
            }))
          }
          placeholder="+52 55 8765 4321"
          inputProps={{ inputMode: "tel", maxLength: 20 }}
        />
        <TextField
          label="Inicio de vigilancia"
          type="time"
          value={form.watchStart}
          disabled={readOnly || saving}
          onChange={(event) =>
            updateForm((value) => ({
              ...value,
              watchStart: event.target.value,
            }))
          }
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <TextField
          label="Fin de vigilancia"
          type="time"
          value={form.watchEnd}
          disabled={readOnly || saving}
          onChange={(event) =>
            updateForm((value) => ({ ...value, watchEnd: event.target.value }))
          }
          slotProps={{ inputLabel: { shrink: true } }}
        />
      </Box>
      <Typography variant="subtitle2">
        Eventos que generan la llamada
      </Typography>
      <Stack direction={{ xs: "column", sm: "row" }}>
        {Object.entries(eventLabels).map(([event, label]) => (
          <FormControlLabel
            key={event}
            label={label}
            control={
              <Checkbox
                checked={form.events.includes(event)}
                disabled={readOnly || saving}
                onChange={() => toggleEvent(event)}
              />
            }
          />
        ))}
      </Stack>
      {!form.events.length && (
        <Alert severity="warning">
          Selecciona al menos un evento disparador.
        </Alert>
      )}
      <Typography variant="caption" color="text.secondary">
        La vigilancia usa la zona horaria America/Mexico_City. Se permiten hasta
        5 intentos y se aplica un enfriamiento de 15 minutos por vehículo.
      </Typography>
      <Button
        variant="contained"
        onClick={save}
        disabled={
          readOnly ||
          saving ||
          !form.events.length ||
          (!current && !multiple) ||
          (multiple && !selectedIds.length)
        }
      >
        {saving ? "GUARDANDO…" : "GUARDAR CONFIGURACIÓN"}
      </Button>
      {!!history.length && (
        <Box>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            Llamadas recientes
          </Typography>
          <Stack spacing={0.75}>
            {history.map((call) => (
              <Typography variant="body2" key={call.id}>
                {call.deviceName || "Prueba del puente"} ·{" "}
                {statusLabels[call.status] || call.status} · {call.attempts}/
                {call.maxAttempts}
              </Typography>
            ))}
          </Stack>
        </Box>
      )}
    </Stack>
  );
}
