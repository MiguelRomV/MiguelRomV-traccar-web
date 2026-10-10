import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  IconButton,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import Refresh from "@mui/icons-material/Refresh";
import Card from "../../common/components/v2/Card";
import SectionTitle from "../../common/components/v2/SectionTitle";
import Modal from "../../common/components/v2/Modal";
import { useToast } from "../../common/components/v2/Toast";
import { colors } from "../../common/theme/v2/tokens";

const endpoint = "/api/admin/whatsapp/";
export default function WhatsappStatusCard() {
  const toast = useToast(),
    [status, setStatus] = useState(null),
    [busy, setBusy] = useState(false),
    [modal, setModal] = useState(false),
    [qr, setQr] = useState(null),
    [error, setError] = useState(""),
    [now, setNow] = useState(() => Date.now());
  const statusRequestRef = useRef(null),
    qrRequestRef = useRef(null),
    modalRef = useRef(false);
  const close = useCallback(() => {
    modalRef.current = false;
    setModal(false);
    setQr(null);
    qrRequestRef.current?.abort();
  }, []);
  const refresh = useCallback(async () => {
    if (statusRequestRef.current) return;
    const controller = new AbortController();
    statusRequestRef.current = controller;
    try {
      const r = await fetch(endpoint + "status", { signal: controller.signal });
      if (!r.ok) throw new Error("status unavailable");
      const value = await r.json();
      if (controller.signal.aborted) return;
      setStatus(value);
      if (value.state === "open" && modalRef.current) {
        close();
        toast("WhatsApp reconectado correctamente.");
      }
    } catch (e) {
      if (e.name !== "AbortError")
        setStatus({
          state: "unknown",
          evolutionReachable: false,
          lastCheck: new Date().toISOString(),
        });
    } finally {
      if (statusRequestRef.current === controller)
        statusRequestRef.current = null;
    }
  }, [close, toast]);
  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== "hidden") void refresh();
    };
    check();
    const timer = setInterval(check, 15000),
      clock = setInterval(() => setNow(Date.now()), 1000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      clearInterval(clock);
      document.removeEventListener("visibilitychange", check);
      statusRequestRef.current?.abort();
      qrRequestRef.current?.abort();
    };
  }, [refresh]);
  const generate = useCallback(async () => {
    qrRequestRef.current?.abort();
    const controller = new AbortController();
    qrRequestRef.current = controller;
    setBusy(true);
    setError("");
    setQr(null);
    try {
      const r = await fetch(endpoint + "reconnect", {
        method: "POST",
        signal: controller.signal,
      });
      if (!r.ok) throw new Error("QR unavailable");
      const value = await r.json();
      if (!modalRef.current || controller.signal.aborted) return;
      if (value.alreadyConnected) {
        close();
        void refresh();
        return;
      }
      if (!value.qr?.startsWith("data:image/png;base64,"))
        throw new Error("QR unavailable");
      setQr({
        image: value.qr,
        expiresAt:
          Date.now() + Math.min(60, Number(value.expiresIn) || 60) * 1000,
      });
      setNow(Date.now());
    } catch (e) {
      if (e.name !== "AbortError" && modalRef.current)
        setError(
          "No se pudo generar el código. Verifica que Evolution esté corriendo.",
        );
    } finally {
      if (qrRequestRef.current === controller) {
        qrRequestRef.current = null;
        setBusy(false);
      }
    }
  }, [close, refresh]);
  useEffect(() => {
    if (!modal || !qr) return undefined;
    const timer = setTimeout(() => {
      if (document.visibilityState !== "hidden") void generate();
    }, 45000);
    const resume = () => {
      if (
        document.visibilityState !== "hidden" &&
        Date.now() >= qr.expiresAt - 15000
      )
        void generate();
    };
    document.addEventListener("visibilitychange", resume);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [modal, qr, generate]);
  const state = status?.state || "unknown",
    reachable = status?.evolutionReachable;
  const tone =
    {
      open: colors.success,
      close: colors.error,
      connecting: colors.warning,
      unknown: colors.muted,
    }[state] || colors.muted;
  const label = !status
    ? "Verificando..."
    : !reachable
      ? "Evolution no responde"
      : {
          open: "Conectado",
          close: "Desconectado — los mensajes de alertas no se envían",
          connecting: "Conectando...",
          unknown: "No se pudo verificar",
        }[state];
  const remaining = qr
    ? Math.max(0, Math.ceil((qr.expiresAt - now) / 1000))
    : 0;
  return (
    <Card>
      <SectionTitle
        title="Estado de WhatsApp"
        action={
          <IconButton
            aria-label="Actualizar estado de WhatsApp"
            onClick={() => void refresh()}
          >
            <Refresh />
          </IconButton>
        }
      />
      <Stack direction="row" spacing={2} sx={{ alignItems: "center", my: 2 }}>
        <Tooltip
          title={
            reachable === false
              ? "No se pudo consultar Evolution en 5 segundos o su configuración no está disponible."
              : label
          }
        >
          <Box
            aria-label={label}
            sx={{
              width: 20,
              height: 20,
              borderRadius: "50%",
              bgcolor: tone,
              flexShrink: 0,
              animation:
                state === "connecting"
                  ? "whatsapp-pulse 1.2s ease-in-out infinite"
                  : undefined,
              "@keyframes whatsapp-pulse": { "50%": { opacity: 0.35 } },
            }}
          />
        </Tooltip>
        <Box>
          <Typography sx={{ fontWeight: 600 }}>{label}</Typography>
          <Typography>Número: 2382192708</Typography>
          <Typography>Instancia: vigilateh</Typography>
          <Typography variant="caption">
            Última verificación:{" "}
            {status?.lastCheck
              ? `hace ${Math.max(0, Math.floor((now - new Date(status.lastCheck)) / 1000))} segundos`
              : "pendiente"}
          </Typography>
        </Box>
      </Stack>
      {state !== "open" && (
        <Button
          variant={state === "close" ? "contained" : "outlined"}
          color={state === "close" ? "error" : "primary"}
          onClick={() => {
            modalRef.current = true;
            setModal(true);
            void generate();
          }}
        >
          Reconectar WhatsApp
        </Button>
      )}
      {state === "unknown" && (
        <Button sx={{ ml: 1 }} onClick={() => void refresh()}>
          Reintentar
        </Button>
      )}
      <Modal
        open={modal}
        onClose={close}
        title="Reconectar WhatsApp"
        size="sm"
        actions={<Button onClick={close}>Cerrar</Button>}
      >
        <Typography sx={{ mb: 2 }}>
          Abre WhatsApp en el celular del número 2382192708. Ve a Dispositivos
          vinculados → Vincular dispositivo → Escanea este código.
        </Typography>
        {busy && (
          <Stack sx={{ alignItems: "center", p: 3 }}>
            <CircularProgress />
            <Typography>Generando código…</Typography>
          </Stack>
        )}
        {error && (
          <Alert
            severity="error"
            action={<Button onClick={() => void generate()}>Reintentar</Button>}
          >
            {error}
          </Alert>
        )}
        {qr && remaining > 0 && (
          <Box sx={{ textAlign: "center" }}>
            <img
              src={qr.image}
              alt="Código QR para vincular WhatsApp"
              width="300"
              height="300"
              style={{ maxWidth: "100%", height: "auto" }}
            />
            <Typography>Este código expira en {remaining} segundos</Typography>
            <Typography variant="caption">
              El código se actualiza automáticamente cada 45 segundos.
            </Typography>
          </Box>
        )}
        {qr && remaining === 0 && (
          <Alert
            severity="warning"
            action={
              <Button onClick={() => void generate()}>Actualizar código</Button>
            }
          >
            El código expiró. Genera uno nuevo para continuar.
          </Alert>
        )}
      </Modal>
    </Card>
  );
}
