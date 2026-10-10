import { useState } from "react";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
  Typography,
} from "@mui/material";
import WarningAmberOutlined from "@mui/icons-material/WarningAmberOutlined";
import CheckCircleOutline from "@mui/icons-material/CheckCircleOutlined";
import { colors, radii, shadows } from "../common/theme/v2/tokens";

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
    <Dialog
      open
      onClose={saving ? undefined : onClose}
      fullWidth
      maxWidth={false}
      slotProps={{
        backdrop: {
          sx: { bgcolor: colors.overlay, backdropFilter: "blur(4px)" },
        },
        paper: {
          sx: {
            width: "calc(100% - 32px)",
            m: 2,
            maxWidth: 480,
            borderRadius: `${radii.modal}px`,
            boxShadow: shadows.lg,
          },
        },
      }}
    >
      <Box sx={{ px: 3, pt: 3 }}>
        <Icon
          sx={{
            fontSize: 48,
            color: suspending ? colors.error : colors.success,
          }}
        />
      </Box>
      <DialogTitle component="h2" sx={{ pt: 2, fontSize: 24, fontWeight: 600 }}>
        {suspending
          ? `¿Suspender cuenta de ${client.name}?`
          : `¿Reactivar cuenta de ${client.name}?`}
      </DialogTitle>
      <DialogContent>
        <Typography color="text.secondary" sx={{ mb: suspending ? 3 : 0 }}>
          {suspending
            ? "El usuario no podrá iniciar sesión. Los GPS seguirán enviando datos y el historial quedará intacto."
            : "La cuenta recuperará el acceso si no tiene otra restricción. Los datos e historial se conservan."}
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
      </DialogContent>
      <DialogActions sx={{ p: 3, gap: 1, flexWrap: "wrap" }}>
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
      </DialogActions>
    </Dialog>
  );
}
