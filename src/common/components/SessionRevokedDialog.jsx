import { useEffect, useState } from "react";
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
} from "@mui/material";
import { eventName } from "../util/sessionRevocation";

export default function SessionRevokedDialog() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let timer;
    const show = () => {
      setOpen(true);
      timer = setTimeout(() => window.location.assign("/login"), 3000);
    };
    window.addEventListener(eventName, show);
    return () => {
      window.removeEventListener(eventName, show);
      clearTimeout(timer);
    };
  }, []);
  return (
    <Dialog open={open} aria-labelledby="session-revoked-title">
      <DialogTitle id="session-revoked-title">Sesión cerrada</DialogTitle>
      <DialogContent>
        Tu sesión fue cerrada desde otro dispositivo. Inicia sesión nuevamente.
      </DialogContent>
      <DialogActions>
        <Button onClick={() => window.location.assign("/login")}>
          Iniciar sesión
        </Button>
      </DialogActions>
    </Dialog>
  );
}
