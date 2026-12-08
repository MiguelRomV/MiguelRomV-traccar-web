import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Stack,
  Typography,
} from "@mui/material";
import QrCode from "react-qr-code";
import Card from "../../common/components/v2/Card";
import SectionTitle from "../../common/components/v2/SectionTitle";
import Modal from "../../common/components/v2/Modal";
import { useToast } from "../../common/components/v2/Toast";
import { api } from "./api";

const endpoint = "/api/admin/tenant/whatsapp/";
const labels = {
  open: "Conectado",
  close: "Desconectado",
  disconnected: "Desconectado",
  connecting: "Conectando",
  unknown: "Sin verificar",
};
const qrValue = (value) => {
  const qr = value?.qr || value?.base64 || value?.qrcode;
  return typeof qr === "string"
    ? qr
    : qr?.base64 || qr?.code || value?.code || "";
};

export default function TenantWhatsappCard() {
  const [status, setStatus] = useState(null);
  const [modal, setModal] = useState("");
  const [qr, setQr] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const toast = useToast();
  const refresh = useCallback(async () => {
    try {
      const value = await api(endpoint + "status");
      setStatus(value);
      return value;
    } catch (e) {
      setError(e.message);
      return null;
    }
  }, []);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (document.visibilityState !== "hidden") void refresh();
    }, 30000);
    return () => clearInterval(timer);
  }, [refresh]);
  useEffect(() => {
    if (modal !== "qr") return undefined;
    let active = true;
    let pending = false;
    const poll = async () => {
      if (pending || document.visibilityState === "hidden") return;
      pending = true;
      try {
        const [value, code] = await Promise.all([
          api(endpoint + "status"),
          api(endpoint + "qr"),
        ]);
        if (!active) return;
        setStatus(value);
        if (value.state === "open") {
          setModal("");
          setQr("");
          toast("WhatsApp conectado");
        } else if (qrValue(code)) setQr(qrValue(code));
      } catch (e) {
        if (active) setError(e.message);
      } finally {
        pending = false;
      }
    };
    const timer = setInterval(poll, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [modal, toast]);
  const connect = async () => {
    setBusy(true);
    setError("");
    setQr("");
    try {
      const value = await api(endpoint + "connect", {});
      if (value.state === "open" || value.alreadyConnected) {
        setStatus(value);
        toast("WhatsApp ya está conectado");
      } else {
        setQr(qrValue(value));
        setModal("qr");
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const disconnect = async () => {
    setBusy(true);
    setError("");
    try {
      await api(endpoint + "disconnect", {});
      setModal("");
      await refresh();
      toast("WhatsApp desconectado");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const test = async () => {
    setBusy(true);
    setError("");
    try {
      const value = await api(endpoint + "test", {});
      if (value.dryRun)
        toast("Prueba simulada: no se envió ningún mensaje", "info");
      else if (value.sent || value.accepted)
        toast("Prueba aceptada para envío al teléfono de tu cuenta");
      else setError("No se confirmó el envío de la prueba.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const state = status?.state || "unknown";
  const imageQr = /^data:image\/(png|jpeg|webp);base64,/.test(qr);
  return (
    <Card>
      <SectionTitle title="Mi WhatsApp" />
      <Stack spacing={2}>
        {error && <Alert severity="error">{error}</Alert>}
        <Alert severity={state === "open" ? "success" : "info"}>
          {status ? labels[state] || "Sin verificar" : "Verificando conexión…"}
        </Alert>
        <Typography color="text.secondary">
          Conecta el número de tu empresa para enviar sus notificaciones y
          recordatorios.
        </Typography>
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Button variant="contained" disabled={busy} onClick={connect}>
            {state === "open" || state === "close" ? "Reconectar" : "Conectar"}
          </Button>
          <Button
            variant="outlined"
            color="error"
            disabled={busy || state !== "open"}
            onClick={() => setModal("disconnect")}
          >
            Desconectar
          </Button>
          <Button
            variant="outlined"
            disabled={busy || state !== "open"}
            onClick={test}
          >
            Enviar prueba
          </Button>
        </Stack>
        <Typography variant="caption" color="text.secondary">
          La prueba se envía a tu teléfono guardado en Ajustes → Cuenta.
        </Typography>
      </Stack>
      <Modal
        open={modal === "qr"}
        title="Conectar WhatsApp de mi empresa"
        onClose={() => {
          setModal("");
          setQr("");
        }}
        actions={
          <Button
            onClick={() => {
              setModal("");
              setQr("");
            }}
          >
            Cerrar
          </Button>
        }
      >
        <Stack spacing={2} alignItems="center">
          <Typography>
            En tu teléfono abre WhatsApp → Dispositivos vinculados → Vincular un
            dispositivo.
          </Typography>
          {error && <Alert severity="error">{error}</Alert>}
          <Box sx={{ p: 2, bgcolor: "#fff", width: "100%", maxWidth: 288 }}>
            {qr ? (
              imageQr ? (
                <Box
                  component="img"
                  src={qr}
                  alt="Código QR para conectar WhatsApp"
                  sx={{ width: "100%", display: "block" }}
                />
              ) : (
                <QrCode
                  value={qr}
                  size={256}
                  style={{ maxWidth: "100%", width: "100%", height: "auto" }}
                />
              )
            ) : (
              <Stack alignItems="center" spacing={2}>
                <CircularProgress />
                <Typography color="#0A192F">Esperando el código QR…</Typography>
              </Stack>
            )}
          </Box>
          <Typography variant="caption" color="text.secondary">
            El código se actualiza mientras este panel está abierto.
          </Typography>
        </Stack>
      </Modal>
      <Modal
        open={modal === "disconnect"}
        title="Desconectar WhatsApp"
        onClose={busy ? undefined : () => setModal("")}
        actions={
          <>
            <Button disabled={busy} onClick={() => setModal("")}>
              Cancelar
            </Button>
            <Button
              variant="contained"
              color="error"
              disabled={busy}
              onClick={disconnect}
            >
              {busy ? "Desconectando…" : "Desconectar"}
            </Button>
          </>
        }
      >
        <Alert severity="warning">
          Tu empresa dejará de enviar mensajes de WhatsApp hasta que vuelvas a
          conectarlo.
        </Alert>
      </Modal>
    </Card>
  );
}
