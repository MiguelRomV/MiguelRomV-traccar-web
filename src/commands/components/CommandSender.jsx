import { useState } from "react";
import {
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Alert,
  Box,
  Button,
  TextField,
  Tooltip,
  Tab,
  Tabs,
  Typography,
  Stack,
} from "@mui/material";
import StopCircleOutlined from "@mui/icons-material/StopCircleOutlined";
import RestartAlt from "@mui/icons-material/RestartAlt";
import LocationSearching from "@mui/icons-material/LocationSearching";
import PowerSettingsNew from "@mui/icons-material/PowerSettingsNew";
import ExpandMore from "@mui/icons-material/ExpandMore";
import Modal from "../../common/components/v2/Modal";
import EmptyState from "../../common/components/v2/EmptyState";
const quick = [
  ["engineStop", "Apagar Motor", "#E53935", StopCircleOutlined],
  ["engineResume", "Restablecer Motor", "#1E88FF", RestartAlt],
  ["positionSingle", "Localizar ahora / Ping", "#16A34A", LocationSearching],
  ["rebootDevice", "Reiniciar GPS", "#D97706", PowerSettingsNew],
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
    [pending, setPending] = useState(null),
    [confirmation, setConfirmation] = useState(""),
    [frequency, setFrequency] = useState("60"),
    [host, setHost] = useState(""),
    [port, setPort] = useState(""),
    [serverModal, setServerModal] = useState(false);
  const supported = (type) => types.includes(type);
  const offline = devices.some((d) => d.status !== "online");
  const prepare = (payload) => {
    setPending(payload);
    setConfirmation("");
  };
  if (!devices.length)
    return (
      <EmptyState
        title="Selecciona un vehículo"
        subtitle="Elige un vehículo de la lista para consultar acciones e historial."
      />
    );
  return (
    <Box sx={{ display: "grid", gap: 3 }}>
      <Alert severity="warning">
        El apagado de motor es una acción crítica. Úselo con precaución.
      </Alert>
      {admin && (
        <Tabs value={tab} onChange={(_, v) => setTab(v)}>
          <Tab label="Comandos Rápidos" />
          <Tab label="Personalizados" />
        </Tabs>
      )}
      {!admin || tab === 0 ? (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
            gap: 2,
          }}
        >
          {quick.map(([type, label, color, Icon]) => (
            <Tooltip
              key={type}
              title={
                !supported(type)
                  ? "No soportado por este dispositivo en Traccar 6.15.3"
                  : offline
                    ? "El vehículo está fuera de línea"
                    : label
              }
            >
              <span>
                <Button
                  fullWidth
                  variant="contained"
                  startIcon={<Icon sx={{ fontSize: 24 }} />}
                  sx={{
                    height: 72,
                    bgcolor: color,
                    justifyContent: "flex-start",
                    px: 3,
                    "&:hover": {
                      bgcolor: color,
                      filter: "brightness(.95)",
                      boxShadow: "0 4px 12px rgba(10,25,47,.16)",
                    },
                  }}
                  disabled={disabled || offline || !supported(type)}
                  onClick={() => prepare({ type, attributes: {} })}
                >
                  {label}
                </Button>
              </span>
            </Tooltip>
          ))}
        </Box>
      ) : (
        <>
          <Alert severity="error">
            Los comandos personalizados pueden desconfigurar el dispositivo.
          </Alert>
          <TextField
            label="Comando RAW"
            placeholder="Introduce el comando validado por el fabricante"
            multiline
            minRows={3}
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 2048 } }}
          />
          <Stack direction="row" spacing={2}>
            <Button
              variant="contained"
              disabled={
                disabled || offline || !raw.trim() || !supported("custom")
              }
              onClick={() =>
                prepare({
                  type: "custom",
                  attributes: { data: raw },
                  textChannel: false,
                })
              }
            >
              Enviar por GPRS
            </Button>
            <Tooltip
              title={textEnabled ? "Enviar SMS" : "SMS no está configurado"}
            >
              <span>
                <Button
                  variant="outlined"
                  disabled={
                    disabled ||
                    !textEnabled ||
                    !raw.trim() ||
                    !supported("custom")
                  }
                  onClick={() =>
                    prepare({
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
          </Stack>
        </>
      )}
      {admin && (
        <Accordion
          elevation={0}
          sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2 }}
        >
          <AccordionSummary expandIcon={<ExpandMore />}>
            <Typography fontWeight={600}>Configuraciones Avanzadas</Typography>
          </AccordionSummary>
          <AccordionDetails sx={{ display: "grid", gap: 3 }}>
            <Stack direction="row" spacing={2}>
              <TextField
                fullWidth
                type="number"
                label="Tiempo de reporte (segundos)"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value)}
              />
              <Button
                disabled={
                  disabled ||
                  offline ||
                  !supported("positionPeriodic") ||
                  !Number.isInteger(Number(frequency)) ||
                  Number(frequency) < 10 ||
                  Number(frequency) > 86400
                }
                onClick={() =>
                  prepare({
                    type: "positionPeriodic",
                    attributes: { frequency: Number(frequency) },
                  })
                }
              >
                Aplicar
              </Button>
            </Stack>
            <Tooltip title="Sin plantilla y unidad de velocidad validadas para este modelo">
              <span>
                <TextField disabled label="Velocidad máxima (km/h)" />
                <Button disabled>Aplicar</Button>
              </span>
            </Tooltip>
            <Tooltip title="Traccar no define una plantilla APN universal; requiere protocolo y modelo validados">
              <span>
                <Button disabled>Configurar APN</Button>
              </span>
            </Tooltip>
            <Button
              variant="outlined"
              disabled={disabled || offline || !supported("setConnection")}
              onClick={() => setServerModal(true)}
            >
              Configurar Servidor
            </Button>
          </AccordionDetails>
        </Accordion>
      )}
      <Modal
        open={serverModal}
        onClose={() => setServerModal(false)}
        title="Configurar servidor"
        actions={
          <>
            <Button onClick={() => setServerModal(false)}>Cancelar</Button>
            <Button
              disabled={
                !/^(?=.{1,253}$)[a-z\d]+(?:[.-][a-z\d]+)*$/i.test(host) ||
                !Number.isInteger(Number(port)) ||
                Number(port) < 1 ||
                Number(port) > 65535
              }
              onClick={() => {
                setServerModal(false);
                prepare({
                  type: "setConnection",
                  attributes: { server: host, port: Number(port) },
                });
              }}
            >
              Revisar comando
            </Button>
          </>
        }
      >
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            label="Host"
            value={host}
            onChange={(e) => setHost(e.target.value)}
          />
          <TextField
            label="Puerto"
            type="number"
            value={port}
            onChange={(e) => setPort(e.target.value)}
          />
        </Stack>
      </Modal>
      <Modal
        open={Boolean(pending)}
        onClose={() => setPending(null)}
        title={
          pending?.type === "engineStop"
            ? "Confirmar apagado de motor"
            : "Confirmar comando"
        }
        actions={
          <>
            <Button onClick={() => setPending(null)}>Cancelar</Button>
            <Button
              variant="contained"
              color={pending?.type === "engineStop" ? "error" : "primary"}
              disabled={
                pending?.type === "engineStop" && confirmation !== "CONFIRMAR"
              }
              onClick={() => {
                onSend(pending);
                setPending(null);
              }}
            >
              Enviar comando
            </Button>
          </>
        }
      >
        <Alert
          severity={pending?.type === "engineStop" ? "error" : "warning"}
          sx={{ mb: 2 }}
        >
          {devices.map((d) => d.name).join(", ")}.{" "}
          {pending?.type === "engineStop"
            ? "Escribe CONFIRMAR para autorizar el apagado."
            : "Verifica el vehículo y la configuración antes de continuar."}
        </Alert>
        {pending?.type === "engineStop" ? (
          <TextField
            fullWidth
            autoFocus
            label="Escribe CONFIRMAR"
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
          />
        ) : (
          <Box
            component="pre"
            sx={{
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              p: 2,
              bgcolor: "background.default",
              borderRadius: 2,
            }}
          >
            {JSON.stringify(pending, null, 2)}
          </Box>
        )}
      </Modal>
    </Box>
  );
}
