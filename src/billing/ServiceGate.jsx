import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from "@mui/material";
import Loader from "../common/components/Loader";
import fetchOrThrow from "../common/util/fetchOrThrow";
export default function ServiceGate({ children }) {
  const [service, setService] = useState(null),
    [reminders, setReminders] = useState([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const response = await fetchOrThrow("/api/me"),
        value = await response.json();
      setService(value);
      setError("");
      if (!value.suspended) {
        const r = await fetchOrThrow("/api/me/reminders");
        setReminders((await r.json()).items || []);
      } else setReminders([]);
    } catch (e) {
      setError(
        e.status === 401
          ? "Tu sesión terminó. Vuelve a iniciar sesión."
          : "No pudimos verificar tu servicio. Revisa tu conexión.",
      );
    }
  }, []);
  useEffect(() => {
    void load();
    const timer = setInterval(load, 60000),
      suspended = () => {
        setService((s) => ({ ...s, suspended: true }));
        void load();
      };
    window.addEventListener("vigilateh:suspended", suspended);
    return () => {
      clearInterval(timer);
      window.removeEventListener("vigilateh:suspended", suspended);
    };
  }, [load]);
  const logout = async () => {
    setBusy(true);
    try {
      await fetchOrThrow("/api/session", { method: "DELETE" });
      window.location.assign("/login");
    } catch {
      setError("No pudimos cerrar la sesión. Intenta de nuevo.");
      setBusy(false);
    }
  };
  const support = service?.support || {},
    phone = String(support.support_whatsapp || "").replace(/\D/g, ""),
    contact = phone
      ? "https://wa.me/" +
        phone +
        "?text=" +
        encodeURIComponent(
          "Hola, necesito ayuda para reactivar mi servicio VigilaTeh.",
        )
      : null;
  if (!service)
    return error ? (
      <Stack gap={2} sx={{ p: 3 }}>
        <Alert severity="warning">{error}</Alert>
        <Button onClick={load}>Reintentar</Button>
        <Button onClick={logout}>Cerrar sesión</Button>
      </Stack>
    ) : (
      <Loader />
    );
  if (service.suspended)
    return (
      <Box
        sx={{
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          bgcolor: "#F4F6F9",
          p: 2,
          boxSizing: "border-box",
        }}
      >
        <Stack
          spacing={2}
          sx={{ maxWidth: 520, p: 3, bgcolor: "white", borderRadius: 2 }}
        >
          <Typography variant="h5">
            Tu servicio está suspendido por falta de pago
          </Typography>
          <Typography>Contacta a soporte para reactivar tu cuenta.</Typography>
          {error && <Alert severity="warning">{error}</Alert>}
          {contact && (
            <Button
              variant="contained"
              href={contact}
              target="_blank"
              rel="noopener noreferrer"
            >
              Contactar soporte por WhatsApp
            </Button>
          )}
          {support.support_email && (
            <Button href={"mailto:" + support.support_email}>
              Enviar email a soporte
            </Button>
          )}
          <Button disabled={busy} onClick={logout}>
            Cerrar sesión
          </Button>
        </Stack>
      </Box>
    );
  const reminder = reminders[0];
  return (
    <>
      {children}
      <Dialog
        open={Boolean(reminder)}
        disableEscapeKeyDown
        maxWidth="sm"
        fullWidth
        aria-labelledby="service-reminder-title"
      >
        <DialogTitle id="service-reminder-title">
          Recordatorio de tu servicio
        </DialogTitle>
        <DialogContent>
          <Typography>{reminder?.message}</Typography>
          {error && <Alert severity="warning">{error}</Alert>}
        </DialogContent>
        <DialogActions sx={{ flexWrap: "wrap", p: 2 }}>
          {reminder?.reminder_type === "grace" && contact && (
            <Button href={contact} target="_blank" rel="noopener noreferrer">
              Contactar soporte
            </Button>
          )}
          <Button
            variant="contained"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await fetchOrThrow("/api/me/reminders/ack", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ id: reminder.id }),
                });
                setReminders((list) =>
                  list.filter((r) => r.id !== reminder.id),
                );
              } catch {
                setError(
                  "No pudimos guardar la confirmación. Intenta de nuevo.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            Entendido
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
