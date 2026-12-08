import { useEffect, useState } from "react";
import { Alert, Button, Stack, TextField, Typography } from "@mui/material";
import RestartAlt from "@mui/icons-material/RestartAlt";
import StopCircleOutlined from "@mui/icons-material/StopCircleOutlined";
import Modal from "../../common/components/v2/Modal";

export default function ModalCommandConfirmation({
  command,
  devices,
  onCancel,
  onConfirm,
  disabled,
}) {
  const [confirmation, setConfirmation] = useState("");
  useEffect(() => setConfirmation(""), [command]);
  const stop = command?.type === "engineStop";
  const resume = command?.type === "engineResume";
  const title = stop
    ? "Confirmar apagado de motor"
    : resume
      ? "Confirmar restablecimiento de motor"
      : "Confirmar comando";
  return (
    <Modal
      open={Boolean(command)}
      onClose={disabled ? undefined : onCancel}
      title={title}
      actions={
        <>
          <Button onClick={onCancel} disabled={disabled}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            color={stop ? "error" : "primary"}
            disabled={disabled || (stop && confirmation !== "CONFIRMAR")}
            onClick={onConfirm}
          >
            Enviar comando
          </Button>
        </>
      }
    >
      <Stack spacing={2}>
        {(stop || resume) &&
          (stop ? (
            <StopCircleOutlined color="error" sx={{ fontSize: 40 }} />
          ) : (
            <RestartAlt color="primary" sx={{ fontSize: 40 }} />
          ))}
        <Alert severity={stop ? "error" : "info"}>
          Vehículo {devices.map((d) => d.name).join(", ")}.{" "}
          {stop
            ? "Escribe CONFIRMAR para autorizar el apagado."
            : resume
              ? "Se restaurará la alimentación del motor."
              : "Confirma el envío al vehículo seleccionado."}
        </Alert>
        {stop && (
          <TextField
            autoFocus
            fullWidth
            label="Escribe CONFIRMAR"
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
          />
        )}
        {command?.type === "positionSingle" && (
          <Typography>Se solicitará la ubicación actual del GPS.</Typography>
        )}
        {command?.type === "rebootDevice" && (
          <Typography>
            El GPS se reiniciará y puede desconectarse temporalmente.
          </Typography>
        )}
        {command &&
          ![
            "engineStop",
            "engineResume",
            "positionSingle",
            "rebootDevice",
          ].includes(command.type) && (
            <Typography
              component="pre"
              sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
            >
              {JSON.stringify(command, null, 2)}
            </Typography>
          )}
      </Stack>
    </Modal>
  );
}
