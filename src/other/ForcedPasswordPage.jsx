import { useState } from "react";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import Card from "../common/components/v2/Card";
import PasswordStrength from "../settings/v2/PasswordStrength";
import { api, strongPassword } from "../settings/v2/api";
import { sessionActions } from "../store";

export default function ForcedPasswordPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/account/password", {
        currentPassword: current,
        password,
      });
      const user = await api("/api/session");
      dispatch(sessionActions.updateUser(user));
      window.VigilaTehBridge?.refreshDeviceStatus?.()?.catch?.(() => {});
      setCurrent("");
      setPassword("");
      setConfirmation("");
      navigate("/", { replace: true });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Box
      sx={{
        minHeight: "100dvh",
        bgcolor: "background.default",
        p: 2,
        display: "grid",
        placeItems: "center",
      }}
    >
      <Card sx={{ width: "100%", maxWidth: 480, boxSizing: "border-box" }}>
        <Stack component="form" onSubmit={submit} spacing={2}>
          <Typography variant="h2" component="h1">
            Cambia tu contraseña temporal
          </Typography>
          <Typography color="text.secondary">
            Antes de entrar a VigilaTeh, elige una contraseña que solo tú
            conozcas.
          </Typography>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            autoFocus
            required
            label="Contraseña temporal"
            type="password"
            autoComplete="current-password"
            value={current}
            disabled={busy}
            onChange={(e) => setCurrent(e.target.value)}
          />
          <TextField
            required
            label="Nueva contraseña"
            type="password"
            autoComplete="new-password"
            value={password}
            disabled={busy}
            onChange={(e) => setPassword(e.target.value)}
          />
          <PasswordStrength value={password} />
          <TextField
            required
            label="Confirmar nueva contraseña"
            type="password"
            autoComplete="new-password"
            value={confirmation}
            disabled={busy}
            onChange={(e) => setConfirmation(e.target.value)}
            error={Boolean(confirmation) && password !== confirmation}
          />
          <Button
            type="submit"
            variant="contained"
            disabled={
              busy ||
              !current ||
              !strongPassword(password) ||
              current === password ||
              password !== confirmation
            }
          >
            {busy ? "Guardando…" : "Guardar contraseña y entrar"}
          </Button>
        </Stack>
      </Card>
    </Box>
  );
}
