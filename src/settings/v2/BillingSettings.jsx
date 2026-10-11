import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  FormControlLabel,
  Paper,
  Skeleton,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { billingRequest } from "../../billing/api";
export default function BillingSettings() {
  const [settings, setSettings] = useState(null),
    [after, setAfter] = useState("3,7"),
    [history, setHistory] = useState([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [feedback, setFeedback] = useState(""),
    [saved, setSaved] = useState("");
  const loadHistory = async () =>
    setHistory(await billingRequest("/reminders"));
  useEffect(() => {
    let active = true;
    Promise.all([billingRequest("/settings"), billingRequest("/reminders")])
      .then(([value, items]) => {
        if (!active) return;
        setSettings(value);
        setAfter(value.days_after.join(","));
        setHistory(items);
        setSaved(
          JSON.stringify([
            value.reminders_enabled,
            value.days_before,
            value.days_after.join(","),
            value.message_template,
          ]),
        );
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  const dirty =
    settings &&
    saved !==
      JSON.stringify([
        settings.reminders_enabled,
        settings.days_before,
        after,
        settings.message_template,
      ]);
  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const value = await billingRequest(
        "/settings",
        {
          reminders_enabled: settings.reminders_enabled,
          days_before: Number(settings.days_before),
          days_after: after.trim()
            ? after.split(",").map((v) => Number(v.trim()))
            : [],
          message_template: settings.message_template,
        },
        "PUT",
      );
      setSettings(value);
      setAfter(value.days_after.join(","));
      setSaved(
        JSON.stringify([
          value.reminders_enabled,
          value.days_before,
          value.days_after.join(","),
          value.message_template,
        ]),
      );
      setFeedback("Configuración guardada");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const test = async () => {
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const result = await billingRequest("/reminders/test", {});
      setFeedback(
        result.dryRun
          ? "Prueba simulada: no se envió ningún mensaje."
          : "Prueba enviada. Revisa WhatsApp en el teléfono de tu cuenta.",
      );
    } catch (e) {
      setError(e.message);
    } finally {
      await loadHistory().catch((e) => setError(e.message));
      setBusy(false);
    }
  };
  return (
    <Stack spacing={3}>
      {error && <Alert severity="error">{error}</Alert>}
      {feedback && <Alert severity="info">{feedback}</Alert>}
      {!settings ? (
        !error && <Skeleton variant="rounded" height={280} />
      ) : (
        <Paper variant="outlined" sx={{ p: { xs: 2, md: 3 } }}>
          <Box component="form" onSubmit={save}>
            <Stack spacing={2}>
              <Typography variant="h6">Recordatorios de pago</Typography>
              <FormControlLabel
                control={
                  <Switch
                    checked={settings.reminders_enabled}
                    disabled={busy}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        reminders_enabled: e.target.checked,
                      })
                    }
                  />
                }
                label="Activar recordatorios de pago"
              />
              <Typography variant="body2" color="text.secondary">
                Se revisan las suscripciones por vencer, el día de vencimiento y
                los días posteriores elegidos. Máximo un intento por usuario
                cada 24 horas.
              </Typography>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <TextField
                  type="number"
                  label="Días antes"
                  value={settings.days_before}
                  disabled={busy}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      days_before: Number(e.target.value),
                    })
                  }
                  slotProps={{ htmlInput: { min: 1, max: 60, required: true } }}
                />
                <TextField
                  label="Días después"
                  value={after}
                  disabled={busy}
                  onChange={(e) => setAfter(e.target.value)}
                  helperText="Hasta dos días separados por coma, por ejemplo: 3,7"
                />
              </Stack>
              <TextField
                label="Plantilla del mensaje"
                multiline
                minRows={3}
                value={settings.message_template}
                disabled={busy}
                onChange={(e) =>
                  setSettings({ ...settings, message_template: e.target.value })
                }
                helperText="Puedes usar {{nombre}} y {{fecha}}. Guarda los cambios antes de enviar una prueba."
                slotProps={{ htmlInput: { maxLength: 2000, required: true } }}
              />
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <Button
                  variant="contained"
                  type="submit"
                  disabled={busy || !dirty}
                >
                  Guardar configuración
                </Button>
                <Button
                  variant="outlined"
                  onClick={test}
                  disabled={busy || dirty}
                >
                  Enviar prueba a mi número
                </Button>
              </Stack>
              <Alert severity="info">
                La prueba usa el teléfono guardado en tu cuenta y también cuenta
                para el límite de 24 horas. La programación diaria se habilita
                por separado.
              </Alert>
            </Stack>
          </Box>
        </Paper>
      )}
      <Box>
        <Typography variant="h6" sx={{ mb: 1 }}>
          Últimos 20 recordatorios
        </Typography>
        <TableContainer component={Paper} variant="outlined">
          <Table size="small" aria-label="Historial de recordatorios">
            <TableHead>
              <TableRow>
                {["Fecha", "Usuario", "Motivo", "Estado"].map((h) => (
                  <TableCell key={h}>{h}</TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {history.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    {new Date(item.sent_at).toLocaleString("es-MX")}
                  </TableCell>
                  <TableCell>{item.name}</TableCell>
                  <TableCell>
                    {item.is_test
                      ? "Prueba"
                      : item.reminder_type === "due_today"
                        ? "Vence hoy"
                        : item.reminder_type === "upcoming_7d"
                          ? "Por vencer"
                          : "Vencido"}
                  </TableCell>
                  <TableCell>
                    <Typography
                      variant="body2"
                      color={item.success ? "success.main" : "error.main"}
                    >
                      {item.success ? "Enviado" : "No confirmado"}
                    </Typography>
                    {item.error && (
                      <Typography variant="caption">{item.error}</Typography>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {!history.length && (
                <TableRow>
                  <TableCell colSpan={4}>
                    Todavía no hay envíos registrados.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Box>
    </Stack>
  );
}
