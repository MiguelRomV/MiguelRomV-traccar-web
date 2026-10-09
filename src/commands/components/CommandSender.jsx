import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Tab,
  Tabs,
  TextField,
  Tooltip,
} from "@mui/material";
const quick = [
  ["engineStop", "Apagar motor"],
  ["engineResume", "Restablecer motor"],
  ["positionSingle", "Localizar ahora"],
  ["rebootDevice", "Reiniciar GPS"],
];
export default function CommandSender({
  types = [],
  devices = [],
  admin,
  textEnabled,
  disabled,
  onSend,
}) {
  const [tab, setTab] = useState(0),
    [raw, setRaw] = useState(""),
    [pending, setPending] = useState(),
    [confirmation, setConfirmation] = useState(""),
    [frequency, setFrequency] = useState("60"),
    [server, setServer] = useState(""),
    [port, setPort] = useState("");
  const supported = (type) => devices.length > 0 && types.includes(type);
  const send = (payload) => {
    if (payload.type === "engineStop") {
      setPending(payload);
      setConfirmation("");
    } else onSend(payload);
  };
  const phrase =
    devices.length === 1 ? devices[0].name : "APAGAR " + devices.length;
  const configure = (payload) => {
    if (
      window.confirm(
        "Cambiar esta configuración puede afectar la conexión del GPS. ¿Continuar?",
      )
    )
      onSend(payload);
  };
  return (
    <Box sx={{ display: "grid", gap: 2 }}>
      <Alert severity="warning">
        El apagado de motor es una acción crítica. Úselo con precaución.
      </Alert>
      <Tabs value={tab} onChange={(_e, v) => setTab(v)}>
        <Tab label="Rápidos" />
        <Tab label="Personalizados" />
      </Tabs>
      {tab === 0 ? (
        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
          {quick.map(([type, label]) => (
            <Tooltip
              key={type}
              title={
                supported(type)
                  ? label
                  : "El protocolo no admite este comando en todos los vehículos seleccionados"
              }
            >
              <span>
                <Button
                  variant="contained"
                  color={type === "engineStop" ? "error" : "primary"}
                  disabled={disabled || !supported(type)}
                  onClick={() => send({ type, attributes: {} })}
                >
                  {label}
                </Button>
              </span>
            </Tooltip>
          ))}
        </Box>
      ) : (
        <>
          <TextField
            label="Comando RAW"
            multiline
            value={raw}
            disabled={!admin}
            onChange={(e) => setRaw(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 2048 } }}
          />
          {!admin && (
            <Alert severity="info">
              RAW disponible solo para administradores.
            </Alert>
          )}
          <Box sx={{ display: "flex", gap: 1 }}>
            <Button
              disabled={
                disabled || !admin || !raw.trim() || !supported("custom")
              }
              onClick={() =>
                send({
                  type: "custom",
                  attributes: { data: raw },
                  textChannel: false,
                })
              }
            >
              Enviar por GPRS
            </Button>
            <Tooltip
              title={textEnabled ? "Enviar por SMS" : "SMS no está configurado"}
            >
              <span>
                <Button
                  disabled={
                    disabled ||
                    !admin ||
                    !textEnabled ||
                    !raw.trim() ||
                    !supported("custom")
                  }
                  onClick={() =>
                    send({
                      type: "custom",
                      attributes: { data: raw },
                      textChannel: true,
                    })
                  }
                >
                  Enviar por SMS
                </Button>
              </span>
            </Tooltip>
          </Box>
        </>
      )}
      <Box sx={{ display: "grid", gap: 1 }}>
        <TextField
          type="number"
          label="Tiempo de reporte (segundos)"
          value={frequency}
          onChange={(e) => setFrequency(e.target.value)}
        />
        <Tooltip
          title={
            supported("positionPeriodic")
              ? "Plantilla nativa del protocolo"
              : "Sin plantilla compatible"
          }
        >
          <span>
            <Button
              disabled={
                disabled ||
                !supported("positionPeriodic") ||
                !Number.isInteger(Number(frequency)) ||
                Number(frequency) < 10 ||
                Number(frequency) > 86400
              }
              onClick={() =>
                configure({
                  type: "positionPeriodic",
                  attributes: { frequency: Number(frequency) },
                })
              }
            >
              Configurar tiempo de reporte
            </Button>
          </span>
        </Tooltip>
        <Tooltip title="No hay una plantilla validada por modelo">
          <span>
            <Button disabled>Velocidad máxima</Button>
            <Button disabled>Configurar APN</Button>
          </span>
        </Tooltip>
        <TextField
          label="Servidor (nombre de host)"
          value={server}
          onChange={(e) => setServer(e.target.value)}
        />
        <TextField
          type="number"
          label="Puerto"
          value={port}
          onChange={(e) => setPort(e.target.value)}
        />
        <Tooltip
          title={
            supported("setConnection")
              ? "Plantilla nativa del protocolo"
              : "Sin plantilla compatible"
          }
        >
          <span>
            <Button
              disabled={
                disabled ||
                !supported("setConnection") ||
                !/^(?=.{1,253}$)[a-z\d]+(?:[.-][a-z\d]+)*$/i.test(server) ||
                !Number.isInteger(Number(port)) ||
                Number(port) < 1 ||
                Number(port) > 65535
              }
              onClick={() =>
                configure({
                  type: "setConnection",
                  attributes: { server, port: Number(port) },
                })
              }
            >
              Configurar servidor
            </Button>
          </span>
        </Tooltip>
      </Box>
      <Dialog open={Boolean(pending)} onClose={() => setPending(undefined)}>
        <DialogTitle>Confirmar apagado de motor</DialogTitle>
        <DialogContent>
          <Alert severity="error">
            {devices.length} vehículo(s). Escribe exactamente: {phrase}
          </Alert>
          <TextField
            autoFocus
            fullWidth
            label="Confirmación"
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPending(undefined)}>Cancelar</Button>
          <Button
            color="error"
            disabled={confirmation !== phrase}
            onClick={() => {
              onSend(pending);
              setPending(undefined);
            }}
          >
            Confirmar apagado
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
