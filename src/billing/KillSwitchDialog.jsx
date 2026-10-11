import { useState } from "react";
import { Box, Button, TextField, Typography } from "@mui/material";
import WarningAmberOutlined from "@mui/icons-material/WarningAmberOutlined";
import CheckCircleOutline from "@mui/icons-material/CheckCircleOutlined";
import ResponsiveModal from "../common/components/v2/ResponsiveModal";
import { colors } from "../common/theme/v2/tokens";

export default function KillSwitchDialog({
  client,
  action,
  saving,
  onClose,
  onConfirm,
}) {
  const [confirmation, setConfirmation] = useState("");
  const suspending = action === "suspend";
  const allowed = !saving && (!suspending || confirmation === "CONFIRMAR");
  const Icon = suspending ? WarningAmberOutlined : CheckCircleOutline;
  return (
    <ResponsiveModal
      open
      onClose={saving ? undefined : onClose}
      size="sm"
      title={
        suspending
          ? `¿Suspender cuenta de ${client.name}?`
          : `¿Reactivar cuenta de ${client.name}?`
      }
      footer={
        <>
          <Button
            variant="outlined"
            color="inherit"
            disabled={saving}
            onClick={onClose}
          >
            Cancelar
          </Button>
          <Button
            variant="contained"
            color={suspending ? "error" : "success"}
            disabled={!allowed}
            onClick={() => {
              if (allowed) onConfirm();
            }}
          >
            {suspending ? "Suspender cuenta" : "Reactivar cuenta"}
          </Button>
        </>
      }
    >
      <Box sx={{ px: 3, pt: 3 }}>
        <Icon
          sx={{
            fontSize: 48,
            color: suspending ? colors.error : colors.success,
          }}
        />
      </Box>
      <Typography color="text.secondary" sx={{ mb: suspending ? 3 : 0 }}>
        {suspending
          ? "El usuario no podrÃ¡ iniciar sesiÃ³n. Los GPS seguirÃ¡n enviando datos y el historial quedarÃ¡ intacto."
          : "La cuenta recuperarÃ¡ el acceso si no tiene otra restricciÃ³n. Los datos e historial se conservan."}
      </Typography>
      {suspending && (
        <TextField
          fullWidth
          autoFocus
          label="Escribe CONFIRMAR para proceder"
          value={confirmation}
          disabled={saving}
          onChange={(e) => setConfirmation(e.target.value)}
        />
      )}
    </ResponsiveModal>
  );
}
