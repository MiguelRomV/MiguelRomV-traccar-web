import { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import ContentCopyOutlined from "@mui/icons-material/ContentCopyOutlined";
import WhatsApp from "@mui/icons-material/WhatsApp";
import CheckCircle from "@mui/icons-material/CheckCircle";
import PauseCircle from "@mui/icons-material/PauseCircle";
import SectionLayout from "../common/components/v2/SectionLayout";
import PageHeader from "../common/components/v2/PageHeader";
import Card from "../common/components/v2/Card";
import SettingsMenu from "../settings/components/SettingsMenu";
import { useToast } from "../common/components/v2/Toast";
import { api } from "../settings/v2/api";

export default function MobileDevicePage() {
  const user = useSelector((s) => s.session.user);
  const [androidId, setAndroidId] = useState("");
  const [status, setStatus] = useState(null),
    [active, setActive] = useState(false);
  const [showId, setShowId] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const toast = useToast();
  const readActive = async () =>
    setActive((await window.VigilaTehBridge?.isTrackingActive?.()) === true);
  useEffect(() => {
    let mounted = true,
      timer,
      activeTimer;
    const load = async () => {
      try {
        const bridge = window.VigilaTehBridge;
        const id = await bridge?.getAndroidId?.();
        if (!mounted) return;
        if (!id) {
          setError("Abre esta sección desde la app VigilaTeh.");
          return;
        }
        setAndroidId(id);
        const refresh = async () => {
          try {
            const value = await api(
              `/api/app/device-status?androidId=${encodeURIComponent(id)}`,
            );
            const tracking = (await bridge.isTrackingActive?.()) === true;
            if (!mounted) return;
            setStatus(value);
            setActive(tracking);
            setError("");
            const key = `mobileDevicePromptShownAt:${user.id}:${id}`;
            if (!value.registered && !sessionStorage.getItem(key)) {
              sessionStorage.setItem(key, String(Date.now()));
              setShowId(true);
            }
          } catch (e) {
            if (mounted) setError(e.message);
          }
        };
        await refresh();
        if (mounted) {
          timer = setInterval(refresh, 300000);
          activeTimer = setInterval(async () => {
            const value = await bridge
              .isTrackingActive?.()
              .catch?.(() => false);
            if (mounted) setActive(value === true);
          }, 5000);
        }
      } catch {
        if (mounted)
          setError(
            "No se pudo consultar el dispositivo. Reabre la app e intenta de nuevo.",
          );
      }
    };
    load();
    return () => {
      mounted = false;
      clearInterval(timer);
      clearInterval(activeTimer);
    };
  }, [user.id]);
  const trackingAction = async () => {
    setBusy(true);
    try {
      if (active) {
        await window.VigilaTehBridge.revokeTracking();
        setActive(false);
        toast("Rastreo detenido. Consentimiento revocado.");
      } else {
        await window.VigilaTehBridge.requestTrackingPermission();
        await readActive();
        toast("Confirma el consentimiento y los permisos en la app.", "info");
      }
    } catch {
      setError("No se pudo cambiar el rastreo. Revisa los permisos en la app.");
    } finally {
      setBusy(false);
    }
  };
  const registered = status?.registered === true;
  const title = !status
    ? "Mi dispositivo móvil"
    : registered
      ? active
        ? "Dispositivo activo"
        : "Rastreo detenido"
      : "Dispositivo sin registrar";
  const share = `Hola, este es el Android ID de mi dispositivo para registrarlo en VigilaTeh: ${androidId}`;
  return (
    <SectionLayout title="Ajustes" menu={<SettingsMenu />}>
      <Box
        sx={{ p: { xs: 2, md: 4 }, maxWidth: 720, mx: "auto", width: "100%" }}
      >
        <PageHeader
          title={title}
          subtitle="Consulta y controla el rastreo de este celular."
        />
        <Card>
          <Stack spacing={3}>
            {error && <Alert severity="info">{error}</Alert>}
            {androidId && !status && !error && (
              <Typography>Consultando dispositivo…</Typography>
            )}
            {registered && (
              <>
                <Stack direction="row" spacing={1} alignItems="center">
                  {active ? (
                    <CheckCircle color="success" />
                  ) : (
                    <PauseCircle color="warning" />
                  )}
                  <Typography variant="h2">
                    {active ? "Rastreando" : "Rastreo detenido"}
                  </Typography>
                </Stack>
                <Typography>
                  <strong>Dispositivo:</strong>{" "}
                  {status.deviceName || "Dispositivo móvil"}
                </Typography>
                <Typography>
                  <strong>Empresa:</strong>{" "}
                  {status.tenantName || "Sin información"}
                </Typography>
                <Typography>
                  <strong>Registrado:</strong>{" "}
                  {status.registeredAt
                    ? new Date(status.registeredAt).toLocaleString("es-MX")
                    : "Sin información"}
                </Typography>
                <Button
                  variant={active ? "outlined" : "contained"}
                  color={active ? "error" : "primary"}
                  disabled={busy}
                  onClick={trackingAction}
                >
                  {active ? "Detener rastreo" : "Reactivar rastreo"}
                </Button>
              </>
            )}
            {status && !registered && (
              <Alert severity="info">
                Tu celular aún no está registrado. Comparte el ID con tu
                administrador.
              </Alert>
            )}
            {androidId && (
              <Button onClick={() => setShowId((value) => !value)}>
                {showId
                  ? "Ocultar ID del dispositivo"
                  : "Ver ID del dispositivo"}
              </Button>
            )}
            {androidId && showId && (
              <>
                <Typography
                  component="div"
                  aria-label="Android ID"
                  sx={{
                    fontFamily: "monospace",
                    p: 2,
                    bgcolor: "background.default",
                    borderRadius: 2,
                    overflowWrap: "anywhere",
                    textAlign: "center",
                    fontSize: 22,
                  }}
                >
                  {androidId}
                </Typography>
                <Button
                  variant="contained"
                  startIcon={<ContentCopyOutlined />}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(androidId);
                      toast("ID copiado");
                    } catch {
                      toast("No se pudo copiar el ID", "error");
                    }
                  }}
                >
                  Copiar ID
                </Button>
                <Button
                  component="a"
                  href={`https://wa.me/?text=${encodeURIComponent(share)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  startIcon={<WhatsApp />}
                  variant="outlined"
                >
                  Compartir por WhatsApp
                </Button>
              </>
            )}
            {androidId && (
              <Typography variant="caption" color="text.secondary">
                Puedes revocar tu consentimiento en cualquier momento. El
                rastreo requiere asignación, consentimiento y permisos de
                ubicación.
              </Typography>
            )}
          </Stack>
        </Card>
      </Box>
    </SectionLayout>
  );
}
