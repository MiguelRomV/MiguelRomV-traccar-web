import { useEffect, useState } from "react";
import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import ContentCopyOutlined from "@mui/icons-material/ContentCopyOutlined";
import WhatsApp from "@mui/icons-material/WhatsApp";
import SectionLayout from "../common/components/v2/SectionLayout";
import PageHeader from "../common/components/v2/PageHeader";
import Card from "../common/components/v2/Card";
import { useToast } from "../common/components/v2/Toast";
import { api } from "../settings/v2/api";

export default function MobileDevicePage() {
  const [androidId, setAndroidId] = useState("");
  const [registered, setRegistered] = useState(false);
  const [error, setError] = useState("");
  const toast = useToast();
  useEffect(() => {
    let mounted = true;
    let timer;
    const load = async () => {
      try {
        const id = await window.VigilaTehBridge?.getAndroidId?.();
        if (!mounted) return;
        if (!id) {
          setError(
            "Abre esta pantalla desde la app de VigilaTeh en tu celular Android.",
          );
          return;
        }
        setAndroidId(id);
        const refresh = async () => {
          try {
            const value = await api(
              `/api/app/device-status?androidId=${encodeURIComponent(id)}`,
            );
            if (mounted) {
              setRegistered(value.registered === true);
              setError("");
            }
          } catch (e) {
            if (mounted) setError(e.message);
          }
        };
        await refresh();
        if (mounted) timer = setInterval(refresh, 300000);
      } catch {
        if (mounted)
          setError("No se pudo leer el ID del dispositivo. Actualiza la app.");
      }
    };
    load();
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);
  const share = `Hola, este es el Android ID de mi dispositivo para registrarlo en VigilaTeh: ${androidId}`;
  return (
    <SectionLayout title="Mi dispositivo móvil">
      <Box sx={{ p: { xs: 2, md: 4 }, maxWidth: 720, mx: "auto" }}>
        <PageHeader
          title="Mi dispositivo móvil"
          subtitle="Comparte este ID con tu administrador para registrar el celular."
        />
        <Card>
          <Stack spacing={3}>
            {error && <Alert severity="info">{error}</Alert>}
            {androidId && (
              <>
                <Alert severity={registered ? "success" : "info"}>
                  {registered
                    ? "Celular registrado. El rastreo se gestiona desde la app."
                    : "Tu celular aún no está registrado. Comparte el ID con tu administrador."}
                </Alert>
                <Typography
                  component="div"
                  sx={{
                    fontFamily: "monospace",
                    p: 2,
                    bgcolor: "background.default",
                    borderRadius: 2,
                    overflowWrap: "anywhere",
                    textAlign: "center",
                    fontSize: 22,
                  }}
                  aria-label="Android ID"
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
                  variant="outlined"
                  startIcon={<WhatsApp />}
                >
                  Compartir por WhatsApp
                </Button>
                <Typography variant="caption" color="text.secondary">
                  El rastreo solo se activa cuando el administrador registra
                  este dispositivo y has concedido el permiso de ubicación.
                </Typography>
              </>
            )}
          </Stack>
        </Card>
      </Box>
    </SectionLayout>
  );
}
