import ResponsiveModal from "./v2/ResponsiveModal";
import { useEffect, useState } from "react";
import { Button } from "@mui/material";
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
    <ResponsiveModal
      open={open}
      title="Sesión cerrada"
      size="sm"
      footer={
        <>
          <Button onClick={() => window.location.assign("/login")}>
            Iniciar sesión
          </Button>
        </>
      }
    >
      Tu sesión fue cerrada desde otro dispositivo. Inicia sesión nuevamente.
    </ResponsiveModal>
  );
}
